import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import whatsappWebhookRouter from "./routes/whatsapp-webhook";
import telegramWebhookRouter from "./routes/telegram-webhook";
import { createApiInputGuards } from "./middlewares/api-input-guards";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";

const app: Express = express();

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
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(cors({ credentials: true, origin: true }));
app.use(
  "/api/webhooks/whatsapp",
  express.raw({ type: "application/json", limit: "1mb" }),
  whatsappWebhookRouter,
);
app.use(
  "/api/webhooks/telegram",
  express.json({ limit: "1mb" }),
  telegramWebhookRouter,
);
app.use(express.json({ limit: "8mb" }));
app.use(express.urlencoded({ extended: true, limit: "8mb" }));

app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

app.use("/api", createApiInputGuards());
app.use("/api", router);

app.use(
  (
    error: unknown,
    req: Request,
    res: Response,
    _next: NextFunction,
  ): void => {
    logger.error(
      {
        requestMethod: req.method,
        error:
          error instanceof Error
            ? { name: error.name, message: error.message }
            : "Unknown error",
      },
      "Unhandled API request error",
    );
    const isPayloadTooLarge =
      typeof error === "object" &&
      error !== null &&
      "type" in error &&
      error.type === "entity.too.large";
    res
      .status(isPayloadTooLarge ? 413 : 500)
      .json({
        error: isPayloadTooLarge
          ? "Request body is too large."
          : "An unexpected server error occurred.",
      });
  },
);

export default app;
