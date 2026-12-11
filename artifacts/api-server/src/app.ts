import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
const requestBodyLimit = process.env["AUGMENT_BODY_LIMIT"] || "64mb";

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json({ limit: requestBodyLimit }));
app.use(express.urlencoded({ extended: true, limit: requestBodyLimit }));

app.use("/api", router);

function isPayloadTooLargeError(error: unknown): error is { type?: string; status?: number } {
  return Boolean(error) && typeof error === "object";
}

app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (isPayloadTooLargeError(error) && (error.type === "entity.too.large" || error.status === 413)) {
    logger.warn({ err: error, limit: requestBodyLimit }, "Augment request exceeded configured body size");
    res.status(413).json({
      error: "payload_too_large",
      message: `Incoming intake payload exceeded the ${requestBodyLimit} request limit.`
    });
    return;
  }
  next(error);
});

export default app;
