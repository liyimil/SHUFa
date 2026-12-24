import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import net from "node:net";
import path from "node:path";
import { Queue } from "bullmq";
import sharp from "sharp";

import { PrismaClient } from "../src/generated/prisma/client.js";

const root = path.resolve(import.meta.dirname, "../../..");
dotenv.config({ path: path.join(root, ".env") });
const apiBase = "http://127.0.0.1:3001/api/v1";
const nullEnvFile = process.platform === "win32" ? "NUL" : "/dev/null";
const pnpmExecutable = process.env.npm_execpath ? process.execPath : "pnpm";
const pnpmPrefix = process.env.npm_execpath ? [process.env.npm_execpath] : [];
const children = [];
const servers = new Set();
let objectStorageStopped = false;
let redisStopped = false;
let fixtureUserId;
let fixtureObjectKey;
let fixtureAnalysisId;
const fixtureRequestIds = [];

function createFixtureRequestId() {
  const id = `chaos_${randomBytes(16).toString("hex")}`;
  fixtureRequestIds.push(id);
  return id;
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
  }),
});
const s3 = new S3Client({
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  },
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
  region: process.env.S3_REGION ?? "local",
});

function redisConnection() {
  const url = new URL(process.env.REDIS_URL ?? "redis://localhost:6379");
  return {
    db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
    host: url.hostname,
    maxRetriesPerRequest: null,
    password: url.password || undefined,
    port: url.port ? Number(url.port) : 6379,
    username: url.username || undefined,
  };
}

function start(command, args, environment = process.env) {
  const child = spawn(command, args, {
    cwd: root,
    env: { ...environment, NODE_ENV: "development" },
    stdio: "inherit",
    windowsHide: true,
  });
  children.push(child);
  return child;
}

async function run(command, args, environment = process.env) {
  const child = start(command, args, environment);
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  children.splice(children.indexOf(child), 1);
  if (code !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited with code ${code}.`);
  }
}

function runCompose(args) {
  return run("docker", ["compose", "--env-file", nullEnvFile, ...args], {
    ...process.env,
    COMPOSE_DISABLE_ENV_FILE: "true",
  });
}

async function waitFor(check, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

async function waitForHealth() {
  await waitFor(async () => {
    try {
      return (await fetch(`${apiBase}/health`)).ok;
    } catch {
      return false;
    }
  }, "API health");
}

async function assertPortAvailable(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () =>
      reject(new Error(`Port ${port} is already in use.`)),
    );
    server.listen(port, "127.0.0.1", () => server.close(resolve));
  });
}

async function jsonRequest(pathname, options = {}) {
  const response = await fetch(`${apiBase}${pathname}`, options);
  const body = await response.json();
  return { body, response };
}

function bearerHeaders(token) {
  return {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };
}

async function sendAndDropResponse(pathname, token, body) {
  const serialized = JSON.stringify(body);
  const request = [
    `POST /api/v1${pathname} HTTP/1.1`,
    "Host: 127.0.0.1:3001",
    `Authorization: Bearer ${token}`,
    "Content-Type: application/json",
    `Content-Length: ${Buffer.byteLength(serialized)}`,
    "Connection: close",
    "",
    serialized,
  ].join("\r\n");
  await new Promise((resolve, reject) => {
    const socket = net.createConnection(3001, "127.0.0.1");
    socket.once("error", reject);
    socket.once("connect", () => {
      socket.write(request, () => {
        socket.destroy();
        resolve();
      });
    });
  });
}

async function createFixtureImage() {
  return sharp({
    create: {
      background: "white",
      channels: 3,
      height: 300,
      width: 300,
    },
  })
    .jpeg({ quality: 88 })
    .toBuffer();
}

async function reserveAndUpload(accessToken, image) {
  const input = {
    clientRequestId: createFixtureRequestId(),
    height: 300,
    mimeType: "image/jpeg",
    sizeBytes: image.byteLength,
    width: 300,
  };
  const upload = await jsonRequest("/uploads", {
    body: JSON.stringify(input),
    headers: bearerHeaders(accessToken),
    method: "POST",
  });
  if (upload.response.status !== 201) {
    throw new Error(
      `Fixture reservation failed with ${upload.response.status}.`,
    );
  }
  const put = await fetch(upload.body.uploadUrl, {
    body: image,
    headers: upload.body.requiredHeaders,
    method: "PUT",
  });
  if (!put.ok) throw new Error(`Fixture upload failed with ${put.status}.`);
  return { input, upload: upload.body };
}

async function stopObjectStorage() {
  await runCompose(["stop", "object-storage"]);
  objectStorageStopped = true;
}

async function startObjectStorage() {
  await runCompose(["start", "object-storage"]);
  objectStorageStopped = false;
  await waitFor(async () => {
    try {
      return (await fetch("http://127.0.0.1:9000/minio/health/ready")).ok;
    } catch {
      return false;
    }
  }, "object storage recovery");
}

async function stopRedis() {
  await runCompose(["stop", "redis"]);
  redisStopped = true;
}

async function startRedis() {
  await runCompose(["start", "redis"]);
  redisStopped = false;
  const connection = redisConnection();
  await waitFor(
    () =>
      new Promise((resolve) => {
        const socket = net.createConnection(connection.port, connection.host);
        socket.once("connect", () => {
          socket.destroy();
          resolve(true);
        });
        socket.once("error", () => resolve(false));
      }),
    "Redis recovery",
  );
}

async function listen(server, port) {
  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", onError);
      resolve();
    });
  });
  servers.add(server);
  return server;
}

async function stopServer(server) {
  if (!servers.delete(server)) return;
  await new Promise((resolve) => server.close(resolve));
}

async function stopChild(child) {
  const index = children.indexOf(child);
  if (child.exitCode === null) {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      child.once("exit", resolve);
      setTimeout(resolve, 5_000).unref();
    });
    if (child.exitCode === null) child.kill("SIGKILL");
  }
  if (index >= 0) children.splice(index, 1);
}

async function startHangingAiServer(port) {
  return listen(
    createServer(async (request) => {
      for await (const chunk of request) {
        // Consume the request while intentionally never sending a response.
        void chunk;
      }
    }),
    port,
  );
}

async function startMockAiServer(port) {
  let calls = 0;
  const server = createServer(async (request, response) => {
    for await (const chunk of request) {
      // Consume the multipart body before replying.
      void chunk;
    }
    if (request.method !== "POST" || request.url !== "/v1/image-quality") {
      response.writeHead(404).end();
      return;
    }
    calls += 1;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        findings: [],
        metrics: {
          blur_score: 120,
          brightness: 220,
          contrast: 70,
          edge_ink_ratio: 0,
          height: 300,
          ink_coverage: 0.2,
          width: 300,
        },
        status: "PASS",
        threshold_version: "quality-v1",
      }),
    );
  });
  await listen(server, port);
  return { calls: () => calls, server };
}

async function startDroppedCallbackProxy(port) {
  let resultCallbacks = 0;
  const server = createServer(async (request, response) => {
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const upstream = await fetch(`http://127.0.0.1:3001${request.url}`, {
        body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
        headers: {
          "content-type": request.headers["content-type"] ?? "application/json",
          "x-internal-token": request.headers["x-internal-token"] ?? "",
          "x-request-id": request.headers["x-request-id"] ?? "",
        },
        method: request.method,
      });
      const body = Buffer.from(await upstream.arrayBuffer());
      const isResult = request.url?.endsWith("/result") ?? false;
      if (isResult) resultCallbacks += 1;
      if (isResult && resultCallbacks === 1) {
        response.destroy();
        return;
      }
      response.writeHead(upstream.status, {
        "content-type":
          upstream.headers.get("content-type") ?? "application/json",
      });
      response.end(body);
    } catch {
      if (!response.headersSent) {
        response.writeHead(502, { "content-type": "application/json" });
      }
      response.end(JSON.stringify({ code: "PROXY_FAILURE" }));
    }
  });
  await listen(server, port);
  return { resultCallbacks: () => resultCallbacks, server };
}

async function runScenarios() {
  console.log("=== Failure and chaos verification ===");
  const session = await jsonRequest("/identity/anonymous", {
    method: "POST",
  });
  if (session.response.status !== 201) throw new Error("Session setup failed.");
  fixtureUserId = session.body.user.id;
  const accessToken = session.body.accessToken;
  const image = await createFixtureImage();
  const clientRequestId = createFixtureRequestId();
  const uploadInput = {
    clientRequestId,
    height: 300,
    mimeType: "image/jpeg",
    sizeBytes: image.byteLength,
    width: 300,
  };

  console.log("[1/8] dropped client response remains idempotently recoverable");
  await sendAndDropResponse("/uploads", accessToken, uploadInput);
  const persisted = await waitFor(
    () =>
      prisma.uploadSession.findUnique({
        where: { clientRequestId },
        select: { id: true, objectKey: true },
      }),
    "the server-side upload created after the connection was dropped",
  );
  const upload = await jsonRequest("/uploads", {
    body: JSON.stringify(uploadInput),
    headers: bearerHeaders(accessToken),
    method: "POST",
  });
  if (upload.response.status !== 201 || upload.body.uploadId !== persisted.id) {
    throw new Error("Retry did not recover the same upload session.");
  }
  fixtureObjectKey = persisted.objectKey;
  console.log("  PASS: retry returned the original upload session");

  console.log("[2/8] missing object fails safely and can be retried");
  const missing = await jsonRequest(`/uploads/${persisted.id}/complete`, {
    headers: bearerHeaders(accessToken),
    method: "POST",
  });
  if (
    missing.response.status !== 400 ||
    missing.body.code !== "UPLOAD_OBJECT_NOT_FOUND"
  ) {
    throw new Error("Missing upload object did not return the stable error.");
  }
  const put = await fetch(upload.body.uploadUrl, {
    body: image,
    headers: upload.body.requiredHeaders,
    method: "PUT",
  });
  if (!put.ok) throw new Error(`Fixture upload failed with ${put.status}.`);
  console.log("  PASS: state stayed pending and accepted the later object");

  console.log(
    "[3/8] object storage outage preserves pending state and recovers",
  );
  await stopObjectStorage();
  let storageUnavailable;
  const storageStartedAt = performance.now();
  try {
    storageUnavailable = await jsonRequest(
      `/uploads/${persisted.id}/complete`,
      {
        headers: bearerHeaders(accessToken),
        method: "POST",
        signal: AbortSignal.timeout(15_000),
      },
    );
  } finally {
    await startObjectStorage();
  }
  const storageElapsedMs = Math.round(performance.now() - storageStartedAt);
  const pendingAfterStorageFailure = await prisma.uploadSession.findUnique({
    where: { id: persisted.id },
    select: { artwork: { select: { status: true } } },
  });
  if (
    storageUnavailable.response.status !== 500 ||
    storageUnavailable.body.code !== "INTERNAL_ERROR" ||
    pendingAfterStorageFailure?.artwork.status !== "PENDING_UPLOAD" ||
    storageElapsedMs >= 15_000
  ) {
    throw new Error(
      "Object storage outage did not fail safely and recoverably.",
    );
  }
  console.log(
    `  PASS: sanitized failure in ${storageElapsedMs}ms; upload remained pending`,
  );

  console.log("[4/8] Redis outage fails within a bounded request and recovers");
  await stopRedis();
  const startedAt = performance.now();
  const unavailable = await jsonRequest(`/uploads/${persisted.id}/complete`, {
    headers: bearerHeaders(accessToken),
    method: "POST",
    signal: AbortSignal.timeout(5_000),
  });
  const elapsedMs = Math.round(performance.now() - startedAt);
  if (
    unavailable.response.status !== 503 ||
    unavailable.body.code !== "QUEUE_UNAVAILABLE" ||
    elapsedMs >= 5_000
  ) {
    throw new Error(
      `Redis outage was not bounded and sanitized (${unavailable.response.status}, ${elapsedMs}ms).`,
    );
  }
  await startRedis();
  const recovered = await jsonRequest(`/uploads/${persisted.id}/complete`, {
    headers: bearerHeaders(accessToken),
    method: "POST",
  });
  if (recovered.response.status !== 201) {
    throw new Error(
      `Redis recovery retry failed with ${recovered.response.status}.`,
    );
  }
  fixtureAnalysisId = recovered.body.analysisId;
  console.log(
    `  PASS: bounded failure in ${elapsedMs}ms; idempotent retry queued`,
  );

  console.log(
    "[5/8] hanging AI is timed out and reaches an honest terminal state",
  );
  const hangingAi = await startHangingAiServer(18_000);
  const worker = start(process.execPath, ["apps/worker/dist/index.js"], {
    ...process.env,
    AI_SERVICE_URL: "http://127.0.0.1:18000",
    WORKER_HTTP_TIMEOUT_MS: "750",
  });
  const failed = await waitFor(
    () =>
      prisma.artworkAnalysis
        .findUnique({
          where: { id: fixtureAnalysisId },
          select: { attempts: true, failureCode: true, status: true },
        })
        .then((analysis) => (analysis?.status === "FAILED" ? analysis : null)),
    "AI failure terminal callback",
    45_000,
  );
  const failedQueue = new Queue("artwork-analysis-v1", {
    connection: redisConnection(),
  });
  const failedJob = await failedQueue.getJob(fixtureAnalysisId);
  const workerAttempts = failedJob?.attemptsMade ?? 0;
  await failedQueue.close();
  if (failed.attempts !== 1 || !failed.failureCode || workerAttempts !== 4) {
    throw new Error("AI outage did not persist traceable failure evidence.");
  }
  await stopChild(worker);
  await stopServer(hangingAi);
  console.log(
    `  PASS: status=FAILED workerAttempts=${workerAttempts} failureCode=${failed.failureCode}`,
  );

  console.log("[6/8] dropped callback response is retried idempotently");
  const callbackFixture = await reserveAndUpload(accessToken, image);
  const callbackQueued = await jsonRequest(
    `/uploads/${callbackFixture.upload.uploadId}/complete`,
    { headers: bearerHeaders(accessToken), method: "POST" },
  );
  if (callbackQueued.response.status !== 201) {
    throw new Error("Callback fixture did not enqueue.");
  }
  const mockAi = await startMockAiServer(18_000);
  const callbackProxy = await startDroppedCallbackProxy(18_001);
  const callbackWorker = start(
    process.execPath,
    ["apps/worker/dist/index.js"],
    {
      ...process.env,
      AI_SERVICE_URL: "http://127.0.0.1:18000",
      API_BASE_URL: "http://127.0.0.1:18001",
      WORKER_HTTP_TIMEOUT_MS: "1000",
    },
  );
  const callbackResult = await waitFor(
    async () => {
      if (callbackProxy.resultCallbacks() < 2) return null;
      const analysis = await prisma.artworkAnalysis.findUnique({
        where: { id: callbackQueued.body.analysisId },
        select: { attempts: true, failureCode: true, status: true },
      });
      return analysis?.status === "PASSED" ? analysis : null;
    },
    "retried result callback",
    30_000,
  );
  if (
    callbackProxy.resultCallbacks() !== 2 ||
    mockAi.calls() !== 2 ||
    callbackResult.attempts !== 1 ||
    callbackResult.failureCode !== null
  ) {
    throw new Error("Dropped callback response was not retried idempotently.");
  }
  await stopChild(callbackWorker);
  await stopServer(callbackProxy.server);
  await stopServer(mockAi.server);
  console.log("  PASS: two callbacks produced one persisted analysis result");

  console.log("[7/8] a late contradictory callback cannot overwrite success");
  const lateFailure = await jsonRequest(
    `/internal/analyses/${callbackQueued.body.analysisId}/failure`,
    {
      body: JSON.stringify({
        failureCode: "QUALITY_ANALYSIS_FAILED",
        failureMessage: "late callback after a lost response",
      }),
      headers: {
        "content-type": "application/json",
        "x-internal-token": process.env.INTERNAL_WORKER_TOKEN,
        "x-request-id": callbackQueued.body.analysisId,
      },
      method: "POST",
    },
  );
  const afterLateFailure = await prisma.artworkAnalysis.findUnique({
    where: { id: callbackQueued.body.analysisId },
    select: { attempts: true, failureCode: true, status: true },
  });
  if (
    lateFailure.response.status !== 201 ||
    afterLateFailure?.status !== "PASSED" ||
    afterLateFailure.attempts !== 1 ||
    afterLateFailure.failureCode !== null
  ) {
    throw new Error("Late failure callback overwrote a successful analysis.");
  }
  console.log("  PASS: terminal success remained unchanged");

  console.log("[8/8] concurrent completion and cancellation have one winner");
  const raceFixture = await reserveAndUpload(accessToken, image);
  const [completion, cancellation] = await Promise.all([
    jsonRequest(`/uploads/${raceFixture.upload.uploadId}/complete`, {
      headers: bearerHeaders(accessToken),
      method: "POST",
    }),
    jsonRequest(`/uploads/${raceFixture.upload.uploadId}/cancel`, {
      headers: bearerHeaders(accessToken),
      method: "POST",
    }),
  ]);
  const successfulRequests = [completion, cancellation].filter(
    (result) => result.response.status === 201,
  );
  const racedUpload = await prisma.uploadSession.findUnique({
    where: { id: raceFixture.upload.uploadId },
    select: {
      artwork: { select: { analysis: { select: { id: true } }, status: true } },
    },
  });
  const completionWon = completion.response.status === 201;
  if (
    successfulRequests.length !== 1 ||
    !racedUpload ||
    (completionWon &&
      (racedUpload.artwork.status !== "PROCESSING" ||
        !racedUpload.artwork.analysis)) ||
    (!completionWon &&
      (racedUpload.artwork.status !== "DELETED" ||
        racedUpload.artwork.analysis !== null))
  ) {
    throw new Error(
      "Upload completion/cancellation race had an invalid state.",
    );
  }
  console.log(
    `  PASS: ${completionWon ? "completion" : "cancellation"} won; loser returned ${completionWon ? cancellation.response.status : completion.response.status}`,
  );
  console.log("=== Summary: 8/8 PASS ===");
}

async function stopChildren() {
  const running = children.filter((child) => child.exitCode === null);
  for (const child of running) child.kill("SIGTERM");
  await Promise.all(
    running.map(
      (child) =>
        new Promise((resolve) => {
          child.once("exit", resolve);
          setTimeout(resolve, 5_000).unref();
        }),
    ),
  );
  for (const child of running) {
    if (child.exitCode === null) child.kill("SIGKILL");
  }
}

async function cleanup() {
  if (redisStopped) await startRedis();
  if (objectStorageStopped) await startObjectStorage();
  await stopChildren();
  await Promise.all([...servers].map((server) => stopServer(server)));
  const fixtureUploads =
    fixtureUserId && fixtureRequestIds.length > 0
      ? await prisma.uploadSession.findMany({
          select: {
            artwork: {
              select: {
                analysis: { select: { id: true } },
                id: true,
                userId: true,
              },
            },
            objectKey: true,
          },
          where: {
            artwork: { userId: fixtureUserId },
            clientRequestId: { in: fixtureRequestIds },
          },
        })
      : [];
  const analysisIds = new Set(
    fixtureUploads
      .map((upload) => upload.artwork.analysis?.id)
      .filter((id) => id !== undefined),
  );
  if (fixtureAnalysisId) analysisIds.add(fixtureAnalysisId);
  if (analysisIds.size > 0) {
    const queue = new Queue("artwork-analysis-v1", {
      connection: redisConnection(),
    });
    for (const analysisId of analysisIds) {
      const job = await queue.getJob(analysisId);
      if (job) await job.remove();
    }
    await queue.close();
  }
  const objectKeys = new Set(fixtureUploads.map((upload) => upload.objectKey));
  if (fixtureObjectKey) objectKeys.add(fixtureObjectKey);
  for (const objectKey of objectKeys) {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: process.env.S3_BUCKET_PRIVATE ?? "calligraphy-private",
        Key: objectKey,
      }),
    );
  }
  const artworkIds = fixtureUploads.map((upload) => upload.artwork.id);
  if (artworkIds.length > 0) {
    await prisma.userArtwork.deleteMany({ where: { id: { in: artworkIds } } });
  }
  if (fixtureUserId) {
    await prisma.user.deleteMany({ where: { id: fixtureUserId } });
  }
  await prisma.$disconnect();
  s3.destroy();
}

async function main() {
  await Promise.all(
    [3_001, 18_000, 18_001].map((port) => assertPortAvailable(port)),
  );
  await runCompose(["up", "-d", "--wait"]);
  await run(pnpmExecutable, [
    ...pnpmPrefix,
    "--filter",
    "@calligraphy/api",
    "exec",
    "prisma",
    "migrate",
    "deploy",
    "--config",
    "prisma.config.ts",
  ]);
  const api = start(process.execPath, ["apps/api/dist/main.js"]);
  await waitForHealth(api);
  await runScenarios();
}

let failure;
try {
  await main();
} catch (error) {
  failure = error;
}
try {
  await cleanup();
} catch (cleanupError) {
  if (failure) {
    console.error("Cleanup also failed; inspect local test infrastructure.");
  } else {
    failure = cleanupError;
  }
}
if (failure) throw failure;
