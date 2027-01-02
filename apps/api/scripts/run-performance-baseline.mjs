import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";

import { PrismaClient } from "../src/generated/prisma/client.js";

const root = path.resolve(import.meta.dirname, "../../..");
dotenv.config({ path: path.join(root, ".env") });
const apiBase = "http://127.0.0.1:3001/api/v1";
const nullEnvFile = process.platform === "win32" ? "NUL" : "/dev/null";
const pnpmExecutable = process.env.npm_execpath ? process.execPath : "pnpm";
const pnpmPrefix = process.env.npm_execpath ? [process.env.npm_execpath] : [];
const children = [];
const createdUserIds = new Set();

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
  }),
});

function start(command, args, environment = process.env, quiet = false) {
  const child = spawn(command, args, {
    cwd: root,
    env: { ...environment, NODE_ENV: "development" },
    stdio: quiet ? ["ignore", "ignore", "inherit"] : "inherit",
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

async function assertPortAvailable(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () =>
      reject(new Error(`Port ${port} is already in use.`)),
    );
    server.listen(port, "127.0.0.1", () => server.close(resolve));
  });
}

async function waitForHealth() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${apiBase}/health`)).ok) return;
    } catch {
      // The API may still be binding its port.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for API health.");
}

function percentile(sortedValues, fraction) {
  const index = Math.max(
    0,
    Math.min(
      sortedValues.length - 1,
      Math.ceil(sortedValues.length * fraction) - 1,
    ),
  );
  return sortedValues[index];
}

async function measureScenario({
  concurrency,
  count,
  name,
  request,
  targetP95,
}) {
  const durations = [];
  const failures = [];
  let nextIndex = 0;
  const startedAt = performance.now();

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (true) {
        const index = nextIndex++;
        if (index >= count) return;
        const requestStartedAt = performance.now();
        try {
          await request(index);
          durations.push(performance.now() - requestStartedAt);
        } catch (error) {
          failures.push(
            error instanceof Error ? error.message : "unknown error",
          );
        }
      }
    }),
  );

  const totalMs = performance.now() - startedAt;
  durations.sort((left, right) => left - right);
  if (failures.length > 0 || durations.length !== count) {
    throw new Error(
      `${name} had ${failures.length} failures; first=${failures[0] ?? "missing result"}.`,
    );
  }
  const result = {
    concurrency,
    count,
    maxMs: Math.round(durations.at(-1)),
    name,
    p50Ms: Math.round(percentile(durations, 0.5)),
    p95Ms: Math.round(percentile(durations, 0.95)),
    p99Ms: Math.round(percentile(durations, 0.99)),
    requestsPerSecond: Number((count / (totalMs / 1_000)).toFixed(1)),
    targetP95,
  };
  if (result.p95Ms >= targetP95) {
    throw new Error(
      `${name} P95 ${result.p95Ms}ms exceeded target ${targetP95}ms.`,
    );
  }
  return result;
}

async function expectJson(pathname, options, expectedStatus) {
  const response = await fetch(`${apiBase}${pathname}`, options);
  const body = await response.json();
  if (response.status !== expectedStatus) {
    throw new Error(`${pathname} returned ${response.status}.`);
  }
  return body;
}

async function runBaseline() {
  for (let index = 0; index < 20; index += 1) {
    await expectJson("/health", undefined, 200);
    await expectJson("/characters/%E6%B0%B8/glyphs", undefined, 200);
  }

  const session = await expectJson(
    "/identity/anonymous",
    { method: "POST" },
    201,
  );
  createdUserIds.add(session.user.id);
  const accessToken = session.accessToken;

  const scenarios = [];
  scenarios.push(
    await measureScenario({
      concurrency: 25,
      count: 1_000,
      name: "health",
      request: () => expectJson("/health", undefined, 200),
      targetP95: 500,
    }),
  );
  scenarios.push(
    await measureScenario({
      concurrency: 20,
      count: 500,
      name: "empty authorized catalog lookup",
      request: () => expectJson("/characters/%E6%B0%B8/glyphs", undefined, 200),
      targetP95: 1_000,
    }),
  );
  scenarios.push(
    await measureScenario({
      concurrency: 20,
      count: 500,
      name: "authenticated privacy read",
      request: () =>
        expectJson(
          "/privacy/preferences",
          { headers: { authorization: `Bearer ${accessToken}` } },
          200,
        ),
      targetP95: 500,
    }),
  );
  scenarios.push(
    await measureScenario({
      concurrency: 10,
      count: 200,
      name: "anonymous session write",
      request: async () => {
        const created = await expectJson(
          "/identity/anonymous",
          { method: "POST" },
          201,
        );
        createdUserIds.add(created.user.id);
      },
      targetP95: 500,
    }),
  );

  console.log("=== Local API performance and capacity baseline ===");
  console.log(
    "Environment: one API process, local PostgreSQL 17, Windows host",
  );
  for (const result of scenarios) {
    console.log(JSON.stringify(result));
  }
  console.log(
    `Total verified requests: ${scenarios.reduce((sum, item) => sum + item.count, 0)}`,
  );
  console.log(
    "Boundary: catalog is intentionally empty because no authorized seed content exists.",
  );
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
  await stopChildren();
  if (createdUserIds.size > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: [...createdUserIds] } },
    });
  }
  await prisma.$disconnect();
}

async function main() {
  await assertPortAvailable(3001);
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
  start(
    process.execPath,
    ["apps/api/dist/main.js"],
    { ...process.env, RATE_LIMIT_MAX: "100000", RATE_LIMIT_TTL_MS: "60000" },
    true,
  );
  await waitForHealth();
  await runBaseline();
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
  if (failure) console.error("Performance fixture cleanup also failed.");
  else failure = cleanupError;
}
if (failure) throw failure;
