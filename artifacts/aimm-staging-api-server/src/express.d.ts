import type { logger } from "./snapshot/lib/logger";

declare global {
  namespace Express {
    interface Request {
      log: typeof logger;
    }
  }
}

export {};
