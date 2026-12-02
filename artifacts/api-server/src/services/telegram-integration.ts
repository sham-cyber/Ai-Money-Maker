import {
  createHash,
  randomBytes,
} from "node:crypto";

const WEBHOOK_PATH = "/api/webhooks/telegram";

export class TelegramIntegrationError extends Error {
  constructor(
    readonly kind:
      | "not_configured"
      | "invalid_token"
      | "provider_error",
  ) {
    super(kind);
    this.name = "TelegramIntegrationError";
  }
}

export type TelegramBotProfile = {
  id: number;
  is_bot: boolean;
  first_name: string;
  username: string;
};

export function getTelegramWebhookUrl(): string {
  const explicitUrl = process.env.TELEGRAM_WEBHOOK_URL?.trim();
  if (explicitUrl) {
    try {
      const url = new URL(explicitUrl);
      if (
        url.protocol !== "https:" ||
        url.pathname !== WEBHOOK_PATH ||
        url.search ||
        url.hash ||
        url.username ||
        url.password
      ) {
        throw new TelegramIntegrationError("not_configured");
      }
      return url.toString();
    } catch (error) {
      if (error instanceof TelegramIntegrationError) {
        throw error;
      }
      throw new TelegramIntegrationError("not_configured");
    }
  }

  const domain = process.env.REPLIT_DOMAINS?.split(",")
    .map((value) => value.trim())
    .find(Boolean);
  if (!domain) {
    throw new TelegramIntegrationError("not_configured");
  }

  try {
    const url = new URL(domain.includes("://") ? domain : `https://${domain}`);
    if (
      url.protocol !== "https:" ||
      url.hostname === "localhost" ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    ) {
      throw new TelegramIntegrationError("not_configured");
    }
    return new URL(WEBHOOK_PATH, url.origin).toString();
  } catch (error) {
    if (error instanceof TelegramIntegrationError) {
      throw error;
    }
    throw new TelegramIntegrationError("not_configured");
  }
}

export function hashTelegramWebhookSecret(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

export function createTelegramWebhookSecret(): string {
  return randomBytes(32).toString("base64url");
}

export class TelegramApiError extends Error {
  constructor(readonly kind: "invalid_token" | "provider_error") {
    super(kind);
    this.name = "TelegramApiError";
  }
}

async function callTelegramApi<T>(
  token: string,
  method: string,
  payload?: Record<string, unknown>,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "content-type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new TelegramApiError("provider_error");
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new TelegramApiError("provider_error");
  }

  if (
    typeof result !== "object" ||
    result === null ||
    !("ok" in result) ||
    result.ok !== true ||
    !("result" in result)
  ) {
    const apiErrorCode =
      typeof result === "object" &&
      result !== null &&
      "error_code" in result &&
      typeof result.error_code === "number"
        ? result.error_code
        : response.status;
    throw new TelegramApiError(
      apiErrorCode === 401 || apiErrorCode === 404
        ? "invalid_token"
        : "provider_error",
    );
  }
  return result.result as T;
}

export async function getTelegramBotProfile(
  token: string,
): Promise<TelegramBotProfile> {
  if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(token)) {
    throw new TelegramApiError("invalid_token");
  }
  const profile = await callTelegramApi<TelegramBotProfile>(token, "getMe");
  if (
    !Number.isSafeInteger(profile.id) ||
    !profile.is_bot ||
    typeof profile.first_name !== "string" ||
    typeof profile.username !== "string" ||
    !/^[A-Za-z0-9_]{5,32}$/.test(profile.username)
  ) {
    throw new TelegramApiError("provider_error");
  }
  return profile;
}

export async function setTelegramWebhook(
  token: string,
  webhookSecret: string,
): Promise<void> {
  await callTelegramApi<boolean>(token, "setWebhook", {
    url: getTelegramWebhookUrl(),
    secret_token: webhookSecret,
    allowed_updates: ["message"],
    drop_pending_updates: false,
  });
}

export async function removeTelegramWebhook(token: string): Promise<void> {
  await callTelegramApi<boolean>(token, "deleteWebhook", {
    drop_pending_updates: false,
  });
}
