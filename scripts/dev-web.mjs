import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDir = path.join(rootDir, "artifacts", "augment");
const resolveFromWeb = createRequire(path.join(webDir, "package.json"));
const vitePackageJsonPath = resolveFromWeb.resolve("vite/package.json");
const vitePackageJson = JSON.parse(fs.readFileSync(vitePackageJsonPath, "utf8"));
const viteBin = path.resolve(path.dirname(vitePackageJsonPath), vitePackageJson.bin.vite);

const child = spawn(process.execPath, [viteBin, "--config", "vite.config.ts", "--host", "0.0.0.0"], {
  cwd: webDir,
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: process.env.PORT ?? "5173",
  },
});

const forwardSignal = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => forwardSignal(signal));
}

child.on("exit", (code) => {
  process.exit(code ?? 0);
});