export const SIE_MESSAGE_WORD_LIMIT = 750;
export const SIE_MESSAGE_HARD_WORD_LIMIT = 1_000;
export const SIE_CALLS_PER_OWNER_PER_HOUR = 5;
export const SIE_CALL_RATE_WINDOW_MS = 60 * 60 * 1_000;

export class SIEMessageLimitError extends Error {
  constructor(
    readonly wordCount: number,
    readonly direction: "inbound" | "outbound",
  ) {
    super(
      `${direction} message has ${wordCount} words; the hard limit is ${SIE_MESSAGE_HARD_WORD_LIMIT}.`,
    );
    this.name = "SIEMessageLimitError";
  }
}

export type SIEQuotaDecision = {
  allowed: boolean;
  recentCallTimestamps: number[];
  retryAfterSeconds: number;
};

export function countMessageWords(text: string): number {
  return text.trim().split(/\s+/u).filter(Boolean).length;
}

function wordsOf(text: string): string[] {
  return text.trim().split(/\s+/u).filter(Boolean);
}

/**
 * Keeps the source text intact in storage, but limits text sent to SIE.
 * Messages between 751 and 1,000 words are reduced to the working cap.
 */
export function prepareInboundSIEMessage(text: string): string {
  const words = wordsOf(text);
  if (words.length > SIE_MESSAGE_HARD_WORD_LIMIT) {
    throw new SIEMessageLimitError(words.length, "inbound");
  }
  if (words.length <= SIE_MESSAGE_WORD_LIMIT) return text.trim();
  return words.slice(0, SIE_MESSAGE_WORD_LIMIT).join(" ");
}

/**
 * Generated message text is capped to the working limit. An output beyond
 * the hard ceiling is rejected instead of silently accepted.
 */
export function prepareOutboundSIEMessage(text: string): string {
  const words = wordsOf(text);
  if (words.length > SIE_MESSAGE_HARD_WORD_LIMIT) {
    throw new SIEMessageLimitError(words.length, "outbound");
  }
  if (words.length <= SIE_MESSAGE_WORD_LIMIT) return text.trim();
  return words.slice(0, SIE_MESSAGE_WORD_LIMIT).join(" ");
}

export function evaluateSIECallQuota(
  timestamps: number[],
  nowMs: number,
  requestedCalls = 1,
): SIEQuotaDecision {
  if (!Number.isSafeInteger(requestedCalls) || requestedCalls < 1) {
    throw new Error("requestedCalls must be a positive integer.");
  }
  const cutoff = nowMs - SIE_CALL_RATE_WINDOW_MS;
  const recentCallTimestamps = timestamps
    .filter((timestamp) => Number.isFinite(timestamp) && timestamp > cutoff)
    .sort((left, right) => left - right);

  if (recentCallTimestamps.length + requestedCalls > SIE_CALLS_PER_OWNER_PER_HOUR) {
    const callsToExpire =
      recentCallTimestamps.length +
      requestedCalls -
      SIE_CALLS_PER_OWNER_PER_HOUR;
    const oldestAllowedAt =
      (recentCallTimestamps[callsToExpire - 1] ?? nowMs) +
      SIE_CALL_RATE_WINDOW_MS;
    return {
      allowed: false,
      recentCallTimestamps,
      retryAfterSeconds: Math.max(1, Math.ceil((oldestAllowedAt - nowMs) / 1_000)),
    };
  }

  return {
    allowed: true,
    recentCallTimestamps: [
      ...recentCallTimestamps,
      ...Array.from({ length: requestedCalls }, () => nowMs),
    ],
    retryAfterSeconds: 0,
  };
}
