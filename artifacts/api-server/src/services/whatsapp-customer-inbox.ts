import { getMetaApiFailure, type SafeMetaApiFailure } from "./meta-api-errors";
import { normalizeOwnerInboxBody, ownerInboxWordCount } from "./owner-inbox";

export const WHATSAPP_CUSTOMER_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WHATSAPP_CUSTOMER_REPLY_MAX_WORDS = 30;

export type OwnerWhatsAppCredentials = {
  accessToken: string;
  phoneNumberId: string;
};

export type WhatsAppConnectionStatus =
  | "connected"
  | "not_configured"
  | "invalid_credentials"
  | "reauthorize"
  | "unavailable"
  | "unreachable";

export function parseOwnerWhatsAppCredentials(
  secret: string | null,
): OwnerWhatsAppCredentials | null {
  if (!secret) return null;
  try {
    const value: unknown = JSON.parse(secret);
    if (
      typeof value !== "object" ||
      value === null ||
      !("accessToken" in value) ||
      typeof value.accessToken !== "string" ||
      value.accessToken.trim().length < 8 ||
      !("phoneNumberId" in value) ||
      typeof value.phoneNumberId !== "string" ||
      !/^\d{6,30}$/.test(value.phoneNumberId.trim())
    ) {
      return null;
    }
    return {
      accessToken: value.accessToken.trim(),
      phoneNumberId: value.phoneNumberId.trim(),
    };
  } catch {
    return null;
  }
}

export async function checkOwnerWhatsAppConnection(input: {
  credentials: OwnerWhatsAppCredentials;
  apiVersion: string;
  fetcher?: typeof fetch;
}): Promise<WhatsAppConnectionStatus> {
  if (!/^v\d+\.\d+$/.test(input.apiVersion)) return "unavailable";

  try {
    const response = await (input.fetcher ?? fetch)(
      `https://graph.facebook.com/${input.apiVersion}/${encodeURIComponent(input.credentials.phoneNumberId)}?fields=id`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${input.credentials.accessToken}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8_000),
      },
    );

    if (response.status === 401 || response.status === 403) {
      return "reauthorize";
    }
    if (!response.ok) return "unavailable";

    const payload: unknown = await response.json().catch(() => null);
    const phoneNumberId =
      typeof payload === "object" &&
      payload !== null &&
      "id" in payload &&
      typeof payload.id === "string"
        ? payload.id
        : "";

    return phoneNumberId === input.credentials.phoneNumberId
      ? "connected"
      : "unavailable";
  } catch {
    return "unreachable";
  }
}

export function normalizeCustomerReply(value: string): string {
  return normalizeOwnerInboxBody(value);
}

export function customerReplyWordCount(value: string): number {
  return ownerInboxWordCount(value);
}

export function isCustomerReplyWindowOpen(
  lastInboundAt: Date | null | undefined,
  now = new Date(),
): boolean {
  if (!lastInboundAt || Number.isNaN(lastInboundAt.getTime())) return false;
  const age = now.getTime() - lastInboundAt.getTime();
  return age >= 0 && age < WHATSAPP_CUSTOMER_REPLY_WINDOW_MS;
}

export type WhatsAppTextReplyResult =
  | { accepted: true; providerMessageId: string }
  | { accepted: false; failure: SafeMetaApiFailure | null };

export async function sendWhatsAppCustomerTextReply(input: {
  credentials: OwnerWhatsAppCredentials;
  customerPhone: string;
  body: string;
  apiVersion: string;
  fetcher?: typeof fetch;
}): Promise<WhatsAppTextReplyResult> {
  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher(
    `https://graph.facebook.com/${input.apiVersion}/${encodeURIComponent(input.credentials.phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.credentials.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: input.customerPhone,
        type: "text",
        text: { preview_url: false, body: input.body },
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  const failure = await getMetaApiFailure(response);
  if (failure) return { accepted: false, failure };

  const payload: unknown = await response.json().catch(() => null);
  const messages =
    typeof payload === "object" &&
    payload !== null &&
    "messages" in payload &&
    Array.isArray(payload.messages)
      ? payload.messages
      : [];
  const providerMessageId =
    typeof messages[0] === "object" &&
    messages[0] !== null &&
    "id" in messages[0] &&
    typeof messages[0].id === "string"
      ? messages[0].id
      : "";
  if (!response.ok || !providerMessageId) {
    return { accepted: false, failure: null };
  }
  return { accepted: true, providerMessageId };
}
