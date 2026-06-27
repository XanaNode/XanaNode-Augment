import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(rootDir, "artifacts", "api-server");
const buildScript = path.join(apiDir, "build.mjs");
const serverEntry = path.join(apiDir, "dist", "index.mjs");

const env = {
  ...process.env,
  PORT: process.env.PORT ?? "8080",
};

let activeChild = null;

const forwardSignal = (signal) => {
  if (activeChild && !activeChild.killed) {
    activeChild.kill(signal);
  }
};

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => forwardSignal(signal));
}

const buildChild = spawn(process.execPath, [buildScript], {
  cwd: apiDir,
  stdio: "inherit",
  env,
});

activeChild = buildChild;

buildChild.on("exit", (code) => {
  if (code !== 0) {
    process.exit(code ?? 1);
  }

  const serverChild = spawn(process.execPath, ["--enable-source-maps", serverEntry], {
    cwd: apiDir,
    stdio: "inherit",
    env,
  });

  activeChild = serverChild;

  serverChild.on("exit", (serverCode) => {
    process.exit(serverCode ?? 0);
  });
});