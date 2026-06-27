import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nodeArgs = [
  path.join(rootDir, "scripts", "dev-api.mjs"),
  path.join(rootDir, "scripts", "dev-web.mjs"),
];

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required before running Augment dev.");
  console.error("Example: $env:DATABASE_URL = \"postgresql://postgres:postgres@localhost:5432/xananode_augment\"");
  process.exit(1);
}

const sharedEnv = {
  ...process.env,
  PORT: process.env.PORT ?? "8080",
};

const apiChild = spawn(process.execPath, [nodeArgs[0]], {
  cwd: rootDir,
  stdio: "inherit",
  env: sharedEnv,
});

const webChild = spawn(process.execPath, [nodeArgs[1]], {
  cwd: rootDir,
  stdio: "inherit",
  env: {
    ...sharedEnv,
    PORT: process.env.WEB_PORT ?? "5173",
  },
});

let shuttingDown = false;

const shutdown = (signal, exitCode = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;

  if (!apiChild.killed) apiChild.kill(signal);
  if (!webChild.killed) webChild.kill(signal);

  process.exit(exitCode);
};

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => shutdown(signal, 0));
}

apiChild.on("exit", (code) => {
  if ((code ?? 0) !== 0) {
    shutdown("SIGTERM", code ?? 1);
  }
});

webChild.on("exit", (code) => {
  if ((code ?? 0) !== 0) {
    shutdown("SIGTERM", code ?? 1);
  }
});