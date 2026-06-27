import type { Server } from "node:http";
import app from "./app";
import { logServiceReady } from "./lib/substrate-service";

export interface AugmentServiceOptions {
  port?: number;
  host?: string;
}

export async function startAugmentService(options: AugmentServiceOptions = {}): Promise<Server> {
  const rawPort = options.port ?? Number(process.env["PORT"] || 8788);
  const host = options.host || process.env["HOST"] || "127.0.0.1";
  const port = Number(rawPort);

  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT value: "${rawPort}"`);
  }

  return await new Promise((resolve, reject) => {
    const server = app.listen(port, host, async (err?: Error) => {
      if (err) return reject(err);
      await logServiceReady(port, host);
      resolve(server);
    });
    server.on("error", reject);
  });
}
