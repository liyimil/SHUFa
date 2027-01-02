import { spawn } from "node:child_process";
import console from "node:console";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

let args;
if (process.platform === "win32") {
  args = [
    path.join(webRoot, "node_modules", "next", "dist", "bin", "next"),
    "start",
    "--hostname",
    process.env.HOSTNAME ?? "127.0.0.1",
    "--port",
    process.env.PORT ?? "3100",
  ];
} else {
  await import("./prepare-standalone.mjs");
  args = [
    path.join(webRoot, ".next", "standalone", "apps", "web", "server.js"),
  ];
}

const child = spawn(process.execPath, args, {
  cwd: webRoot,
  env: process.env,
  stdio: "inherit",
  windowsHide: true,
});

let stopping = false;
function stop(signal) {
  if (stopping) return;
  stopping = true;
  if (child.exitCode === null) child.kill(signal);
}

process.once("SIGINT", () => stop("SIGINT"));
process.once("SIGTERM", () => stop("SIGTERM"));
child.once("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  if (code !== null) process.exitCode = code;
  else if (!stopping) {
    console.error(`Production Web exited from signal ${String(signal)}.`);
    process.exitCode = 1;
  }
});
