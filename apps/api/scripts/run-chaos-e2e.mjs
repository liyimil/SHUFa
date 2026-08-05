import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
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
let redisStopped = false;
let fixtureUserId;
let fixtureObjectKey;
let fixtureAnalysisId;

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

async function runScenarios() {
  console.log("=== Failure and chaos verification ===");
  const session = await jsonRequest("/identity/anonymous", {
    method: "POST",
  });
  if (session.response.status !== 201) throw new Error("Session setup failed.");
  fixtureUserId = session.body.user.id;
  const accessToken = session.body.accessToken;
  const image = await createFixtureImage();
  const clientRequestId = `chaos_${randomBytes(16).toString("hex")}`;
  const uploadInput = {
    clientRequestId,
    height: 300,
    mimeType: "image/jpeg",
    sizeBytes: image.byteLength,
    width: 300,
  };

  console.log("[1/4] dropped client response remains idempotently recoverable");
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

  console.log("[2/4] missing object fails safely and can be retried");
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

  console.log("[3/4] Redis outage fails within a bounded request and recovers");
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
    "[4/4] unavailable AI exhausts retries into an honest terminal state",
  );
  const worker = start(process.execPath, ["apps/worker/dist/index.js"], {
    ...process.env,
    AI_SERVICE_URL: "http://127.0.0.1:18000",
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
    35_000,
  );
  if (failed.attempts < 1 || !failed.failureCode) {
    throw new Error("AI outage did not persist traceable failure evidence.");
  }
  worker.kill("SIGTERM");
  console.log(
    `  PASS: status=FAILED attempts=${failed.attempts} failureCode=${failed.failureCode}`,
  );
  console.log("=== Summary: 4/4 PASS ===");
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
  await stopChildren();
  const staleUploads = await prisma.uploadSession.findMany({
    select: {
      artwork: {
        select: { analysis: { select: { id: true } }, id: true, userId: true },
      },
      objectKey: true,
    },
    where: { clientRequestId: { startsWith: "chaos_" } },
  });
  const analysisIds = new Set(
    staleUploads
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
  const objectKeys = new Set(staleUploads.map((upload) => upload.objectKey));
  if (fixtureObjectKey) objectKeys.add(fixtureObjectKey);
  for (const objectKey of objectKeys) {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: process.env.S3_BUCKET_PRIVATE ?? "calligraphy-private",
        Key: objectKey,
      }),
    );
  }
  const artworkIds = staleUploads.map((upload) => upload.artwork.id);
  const userIds = new Set(staleUploads.map((upload) => upload.artwork.userId));
  if (fixtureUserId) userIds.add(fixtureUserId);
  if (artworkIds.length > 0) {
    await prisma.userArtwork.deleteMany({ where: { id: { in: artworkIds } } });
  }
  if (userIds.size > 0) {
    await prisma.user.deleteMany({ where: { id: { in: [...userIds] } } });
  }
  await prisma.$disconnect();
  s3.destroy();
}

async function main() {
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
