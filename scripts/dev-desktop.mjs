import { spawn } from "node:child_process";
import process from "node:process";
import { createRequire } from "node:module";
import { createServer } from "vite";

const host = "127.0.0.1";
const fallbackPort = 5173;
const apiPort = process.env.PORT ?? "8080";

const require = createRequire(import.meta.url);
const electronBinary = require("electron");

let viteServer = null;
let electronProcess = null;
let apiProcess = null;
let shuttingDown = false;

async function closeProcesses(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  if (electronProcess && !electronProcess.killed) {
    electronProcess.kill();
  }

  if (apiProcess && !apiProcess.killed) {
    apiProcess.kill();
  }

  if (viteServer) {
    await viteServer.close();
  }

  process.exit(exitCode);
}

process.on("SIGINT", () => {
  void closeProcesses(0);
});

process.on("SIGTERM", () => {
  void closeProcesses(0);
});

try {
  apiProcess = spawn(process.execPath, ["./scripts/dev-api.mjs"], {
    stdio: "inherit",
    env: {
      ...process.env,
      PORT: apiPort,
    },
  });

  apiProcess.on("exit", (code) => {
    if (!shuttingDown) {
      void closeProcesses(code ?? 1);
    }
  });

  viteServer = await createServer({
    configFile: "./artifacts/augment/vite.config.ts",
    server: {
      host,
      port: fallbackPort,
      strictPort: false,
    },
    envFile: false,
    mode: "development",
  });

  await viteServer.listen();

  const address = viteServer.httpServer?.address();
  const port = typeof address === "object" && address ? address.port : fallbackPort;
  const devServerUrl = `http://${host}:${port}`;

  electronProcess = spawn(electronBinary, ["."], {
    stdio: "inherit",
    shell: false,
    env: {
      ...process.env,
      PORT: apiPort,
      VITE_DEV_SERVER_URL: devServerUrl,
      XN_AUGMENT_API_BASE_URL: `http://127.0.0.1:${apiPort}`,
    },
  });

  electronProcess.on("exit", (exitCode) => {
    void closeProcesses(exitCode ?? 0);
  });
} catch (error) {
  console.error(error);
  await closeProcesses(1);
}