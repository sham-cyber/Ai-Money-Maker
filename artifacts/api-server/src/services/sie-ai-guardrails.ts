import { AI_REQUEST_QUOTA_LIMITS } from "@workspace/api-zod";

export const SIE_MESSAGE_WORD_LIMIT = 750;
export const SIE_MESSAGE_HARD_WORD_LIMIT = 1_000;
export const SIE_CALLS_PER_OWNER_PER_IST_DAY =
  AI_REQUEST_QUOTA_LIMITS.global.dailyLimit;
export const SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY =
  AI_REQUEST_QUOTA_LIMITS.global.backupStop;
export const SIE_IST_TIME_ZONE = "Asia/Kolkata";
const IST_DAY_MS = 24 * 60 * 60 * 1_000;

export const SIE_QUOTA_CATEGORY_LIMITS = {
  supervisor: AI_REQUEST_QUOTA_LIMITS.categories.supervisor,
  boss: AI_REQUEST_QUOTA_LIMITS.categories.boss,
  owner_question: AI_REQUEST_QUOTA_LIMITS.categories.ownerQuestion,
  ocr: AI_REQUEST_QUOTA_LIMITS.categories.ocr,
  voice: AI_REQUEST_QUOTA_LIMITS.categories.voice,
} as const;

export type SIEQuotaCategory =
  | "supervisor"
  | "boss"
  | "owner_question"
  | "ocr"
  | "voice"
  | "rag"
  | "product_index"
  | "other";

export type SIECallUsageRecord = {
  timestamp: number;
  modelId: string;
  category: SIEQuotaCategory;
};

export type SIECallRequestTag = {
  modelId: string;
  category: SIEQuotaCategory;
};

export type SIEQuotaModelUsage = {
  modelId: string;
  callsUsedToday: number;
};

export type SIEQuotaCategoryUsage = {
  category: SIEQuotaCategory;
  callsUsedToday: number;
  dailyLimit: number;
  backupStop: number;
};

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
  recentCallRecords: SIECallUsageRecord[];
  retryAfterSeconds: number;
  callsUsedToday: number;
  callsRemainingToday: number;
  hardStopCallsRemainingToday: number;
  quotaDate: string;
  quotaResetAt: Date;
  modelUsage: SIEQuotaModelUsage[];
  categoryUsage: SIEQuotaCategoryUsage[];
  blockedCategory: SIEQuotaCategory | null;
};

export type SIEQuotaSnapshot = Omit<
  SIEQuotaDecision,
  "allowed" | "retryAfterSeconds" | "blockedCategory"
>;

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
  usageLedger: SIECallUsageRecord[],
  nowMs: number,
): SIEQuotaSnapshot {
  const quotaDate = istDateKey(nowMs);
  const recentCallTimestamps = timestamps
    .filter(
      (timestamp) =>
        Number.isFinite(timestamp) && istDateKey(timestamp) === quotaDate,
    )
    .sort((left, right) => left - right);
  const recentCallRecords = usageLedger
    .flatMap((entry): SIECallUsageRecord[] => {
      if (
        typeof entry !== "object" ||
        entry === null ||
        !Number.isFinite(entry.timestamp) ||
        typeof entry.modelId !== "string" ||
        ![
          "supervisor",
          "boss",
          "owner_question",
          "ocr",
          "voice",
          "rag",
          "product_index",
          "other",
        ].includes(entry.category)
      ) {
        return [];
      }
      return [{
        timestamp: entry.timestamp,
        modelId: entry.modelId,
        category: entry.category as SIEQuotaCategory,
      }];
    })
    .filter((entry) => istDateKey(entry.timestamp) === quotaDate)
    .sort((left, right) => left.timestamp - right.timestamp);
  const legacyCalls = Math.max(
    0,
    recentCallTimestamps.length - recentCallRecords.length,
  );
  for (const timestamp of recentCallTimestamps.slice(0, legacyCalls)) {
    recentCallRecords.push({
      timestamp,
      modelId: "legacy-unattributed",
      category: "other",
    });
  }
  recentCallRecords.sort((left, right) => left.timestamp - right.timestamp);
  const callsUsedToday = Math.max(
    recentCallTimestamps.length,
    recentCallRecords.length,
  );
  const modelCounts = new Map<string, number>();
  const categoryCounts = new Map<SIEQuotaCategory, number>();
  for (const record of recentCallRecords) {
    modelCounts.set(record.modelId, (modelCounts.get(record.modelId) ?? 0) + 1);
    categoryCounts.set(
      record.category,
      (categoryCounts.get(record.category) ?? 0) + 1,
    );
  }
  const categories: SIEQuotaCategory[] = [
    "supervisor",
    "boss",
    "owner_question",
    "ocr",
    "voice",
    "rag",
    "product_index",
    "other",
  ];
  const quotaResetAt = new Date(istDayStart(nowMs) + IST_DAY_MS);
  return {
    recentCallTimestamps,
    recentCallRecords,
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
    modelUsage: [...modelCounts]
      .map(([modelId, used]) => ({ modelId, callsUsedToday: used }))
      .sort((left, right) => left.modelId.localeCompare(right.modelId)),
    categoryUsage: categories.map((category) => {
      const limits = SIE_QUOTA_CATEGORY_LIMITS[
        category as keyof typeof SIE_QUOTA_CATEGORY_LIMITS
      ];
      return {
        category,
        callsUsedToday: categoryCounts.get(category) ?? 0,
        dailyLimit: limits?.dailyLimit ?? SIE_CALLS_PER_OWNER_PER_IST_DAY,
        backupStop: limits?.backupStop ?? SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY,
      };
    }),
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
  usageLedger: SIECallUsageRecord[],
  nowMs: number,
  requestedCalls = 1,
  requestTags: SIECallRequestTag[] = [],
): SIEQuotaDecision {
  if (!Number.isSafeInteger(requestedCalls) || requestedCalls < 1) {
    throw new Error("requestedCalls must be a positive integer.");
  }
  const tags = requestTags.length > 0
    ? requestTags
    : Array.from({ length: requestedCalls }, () => ({
        modelId: "unattributed",
        category: "other" as const,
      }));
  if (tags.length !== requestedCalls) {
    throw new Error("requestTags must contain one entry for every reserved SIE request.");
  }
  const snapshot = getSIEQuotaSnapshot(timestamps, usageLedger, nowMs);
  const requestedTotal = snapshot.callsUsedToday + requestedCalls;
  let blockedCategory: SIEQuotaCategory | null = null;
  if (
    requestedTotal > SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY ||
    requestedTotal > SIE_CALLS_PER_OWNER_PER_IST_DAY
  ) {
    blockedCategory = "other";
  }
  const currentByCategory = new Map(
    snapshot.categoryUsage.map((usage) => [usage.category, usage.callsUsedToday]),
  );
  for (const category of new Set(tags.map((tag) => tag.category))) {
    const limits = SIE_QUOTA_CATEGORY_LIMITS[
      category as keyof typeof SIE_QUOTA_CATEGORY_LIMITS
    ];
    if (!limits) continue;
    const requestedInCategory = tags.filter((tag) => tag.category === category).length;
    const categoryTotal = (currentByCategory.get(category) ?? 0) + requestedInCategory;
    if (
      categoryTotal > limits.dailyLimit ||
      categoryTotal > limits.backupStop
    ) {
      blockedCategory = category;
      break;
    }
  }
  if (blockedCategory) {
    return {
      allowed: false,
      ...snapshot,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((snapshot.quotaResetAt.getTime() - nowMs) / 1_000),
      ),
      blockedCategory,
    };
  }

  const recentCallTimestamps = [
    ...snapshot.recentCallTimestamps,
    ...Array.from({ length: requestedCalls }, () => nowMs),
  ];
  const recentCallRecords = [
    ...snapshot.recentCallRecords,
    ...tags.map((tag) => ({ timestamp: nowMs, ...tag })),
  ];
  const updated = getSIEQuotaSnapshot(
    recentCallTimestamps,
    recentCallRecords,
    nowMs,
  );
  return {
    allowed: true,
    retryAfterSeconds: 0,
    ...updated,
    blockedCategory: null,
  };
}
