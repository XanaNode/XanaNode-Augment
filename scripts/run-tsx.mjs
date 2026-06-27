import { spawn } from "node:child_process";
import path from "node:path";

const [entry, ...rest] = process.argv.slice(2);

if (!entry) {
  console.error("Usage: node ./scripts/run-tsx.mjs <entry.ts> [...args]");
  process.exit(1);
}

const tsxCli = path.resolve("node_modules", ".pnpm", "tsx@4.21.0", "node_modules", "tsx", "dist", "cli.mjs");
const child = spawn(process.execPath, [tsxCli, entry, ...rest], {
  stdio: "inherit",
  cwd: process.cwd(),
  env: process.env
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
