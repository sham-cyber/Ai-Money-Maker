export const SIE_MESSAGE_WORD_LIMIT = 750;
export const SIE_MESSAGE_HARD_WORD_LIMIT = 1_000;
export const SIE_CALLS_PER_OWNER_PER_IST_DAY = 4;
export const SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY = 6;
export const SIE_IST_TIME_ZONE = "Asia/Kolkata";
const IST_DAY_MS = 24 * 60 * 60 * 1_000;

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
  callsUsedToday: number;
  callsRemainingToday: number;
  hardStopCallsRemainingToday: number;
  quotaDate: string;
  quotaResetAt: Date;
};

export type SIEQuotaSnapshot = Omit<SIEQuotaDecision, "allowed" | "retryAfterSeconds">;

function istDateKey(timestamp: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SIE_IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function istDayStart(timestamp: number): number {
  return new Date(`${istDateKey(timestamp)}T00:00:00+05:30`).getTime();
}

export function getSIEQuotaSnapshot(
  timestamps: number[],
  nowMs: number,
): SIEQuotaSnapshot {
  const quotaDate = istDateKey(nowMs);
  const recentCallTimestamps = timestamps
    .filter(
      (timestamp) =>
        Number.isFinite(timestamp) && istDateKey(timestamp) === quotaDate,
    )
    .sort((left, right) => left - right);
  const callsUsedToday = recentCallTimestamps.length;
  const quotaResetAt = new Date(istDayStart(nowMs) + IST_DAY_MS);
  return {
    recentCallTimestamps,
    callsUsedToday,
    callsRemainingToday: Math.max(
      0,
      SIE_CALLS_PER_OWNER_PER_IST_DAY - callsUsedToday,
    ),
    hardStopCallsRemainingToday: Math.max(
      0,
      SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY - callsUsedToday,
    ),
    quotaDate,
    quotaResetAt,
  };
}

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
  const snapshot = getSIEQuotaSnapshot(timestamps, nowMs);
  const requestedTotal = snapshot.callsUsedToday + requestedCalls;
  if (
    requestedTotal > SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY ||
    requestedTotal > SIE_CALLS_PER_OWNER_PER_IST_DAY
  ) {
    return {
      allowed: false,
      ...snapshot,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((snapshot.quotaResetAt.getTime() - nowMs) / 1_000),
      ),
    };
  }

  const recentCallTimestamps = [
    ...snapshot.recentCallTimestamps,
    ...Array.from({ length: requestedCalls }, () => nowMs),
  ];
  const callsUsedToday = recentCallTimestamps.length;
  return {
    allowed: true,
    recentCallTimestamps,
    retryAfterSeconds: 0,
    callsUsedToday,
    callsRemainingToday: Math.max(
      0,
      SIE_CALLS_PER_OWNER_PER_IST_DAY - callsUsedToday,
    ),
    hardStopCallsRemainingToday: Math.max(
      0,
      SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY - callsUsedToday,
    ),
    quotaDate: snapshot.quotaDate,
    quotaResetAt: snapshot.quotaResetAt,
  };
}
