import { createHmac, timingSafeEqual } from "node:crypto";

export function isMetaWebhookSignatureValid(
  rawBody: Buffer,
  signature: string | undefined,
  appSecret: string,
): boolean {
  const match = /^sha256=([a-f0-9]{64})$/i.exec(signature ?? "");
  if (!match || !appSecret) {
    return false;
  }

  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  const received = Buffer.from(match[1], "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function isWebhookVerifyTokenValid(
  receivedToken: string,
  expectedToken: string,
): boolean {
  if (!receivedToken || !expectedToken) {
    return false;
  }
  const received = Buffer.from(receivedToken);
  const expected = Buffer.from(expectedToken);
  return received.length === expected.length && timingSafeEqual(received, expected);
}
