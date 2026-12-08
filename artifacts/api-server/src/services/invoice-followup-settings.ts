import { and, eq } from "drizzle-orm";
import {
  db,
  invoiceFollowupSettings,
  ownerApiCredentials,
} from "@workspace/db";
import type { Response } from "express";
import {
  getOwnerCredential,
  verifyOwnerAIPin,
} from "./owner-api-vault";
import {
  evaluateSIECallQuota,
  getSIEQuotaSnapshot,
  SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY,
  SIE_CALLS_PER_OWNER_PER_IST_DAY,
  type SIECallRequestTag,
  type SIEQuotaCategory,
  type SIEQuotaCategoryUsage,
  type SIEQuotaModelUsage,
} from "./sie-ai-guardrails";

export const AI_MASTER_OFF_MESSAGE =
  "Business AI is off. Turn it on from the Owner dashboard to use AI features.";
export const AI_ON_WINDOW_MS = 2 * 60 * 1000;
export const AI_HARD_STOP_MS = 3 * 60 * 1000;
export const AI_MODEL_LABELS = [
  "BAAI/bge-m3 · Encode workflow and product vectors",
  "BAAI/bge-reranker-v2-m3 · Score workflow and product candidates",
  "Qwen/Qwen3.5-4B · workflow answers and Supervisor/Boss review",
  "Qwen/Qwen3-4B-Instruct-2507 · existing text workflows (availability unverified)",
  "Qwen/Qwen3.5-4B · Supervisor/Boss text review",
  "zai-org/GLM-OCR · invoice images",
  "docling · PDFs",
  "urchade/gliner_multi-v2.1 · field extraction",
  "nvidia/parakeet-tdt-0.6b-v3 · speech",
] as const;
export {
  SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY,
  SIE_CALLS_PER_OWNER_PER_IST_DAY,
};

export class AIMasterActivationError extends Error {
  constructor(
    readonly kind: "pin" | "rate_limited" | "not_configured",
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AIMasterActivationError";
  }
}

export type AIMasterSettingState = {
  enabled: boolean;
  enabledUntil: Date | null;
  hardStopAt: Date | null;
  totalUsageSeconds: number;
  callsUsedToday: number;
  callsRemainingToday: number;
  callsPerDayLimit: number;
  hardStopCallsPerDayLimit: number;
  quotaDate: string;
  quotaResetAt: Date;
  modelUsage: SIEQuotaModelUsage[];
  categoryUsage: SIEQuotaCategoryUsage[];
};

export type SIECallQuotaState = {
  allowed: boolean;
  retryAfterSeconds: number;
  callsUsedToday: number;
  callsRemainingToday: number;
  callsPerDayLimit: number;
  hardStopCallsPerDayLimit: number;
  quotaDate: string;
  quotaResetAt: Date;
  modelUsage: SIEQuotaModelUsage[];
  categoryUsage: SIEQuotaCategoryUsage[];
  blockedCategory: SIEQuotaCategory | null;
};

export function shouldForceAIMasterOff(
  currentlyEnabled: boolean,
  hasSIECredential: boolean,
  timedOut: boolean,
): boolean {
  return currentlyEnabled && (!hasSIECredential || timedOut);
}

async function getOrCreateSetting(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  ownerId: string,
) {
  const [existing] = await tx
    .select()
    .from(invoiceFollowupSettings)
    .where(eq(invoiceFollowupSettings.ownerId, ownerId))
    .for("update")
    .limit(1);
  if (existing) return existing;
  const [created] = await tx
    .insert(invoiceFollowupSettings)
    .values({ ownerId, sieEnabled: false })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  const [afterConflict] = await tx
    .select()
    .from(invoiceFollowupSettings)
    .where(eq(invoiceFollowupSettings.ownerId, ownerId))
    .for("update")
    .limit(1);
  if (!afterConflict) throw new Error("Could not load the business AI setting.");
  return afterConflict;
}

function activeElapsedSeconds(
  startedAt: Date | null,
  endedAt: Date,
  enabledUntil: Date | null,
  hardStopAt: Date | null,
): number {
  if (!startedAt) return 0;
  const limit = Math.min(
    endedAt.getTime(),
    enabledUntil?.getTime() ?? startedAt.getTime(),
    hardStopAt?.getTime() ?? startedAt.getTime(),
  );
  return Math.max(0, Math.floor((limit - startedAt.getTime()) / 1000));
}

export async function getAIMasterState(
  ownerId: string,
): Promise<AIMasterSettingState> {
  return db.transaction(async (tx) => {
    const row = await getOrCreateSetting(tx, ownerId);
    const now = new Date();
    const quota = getSIEQuotaSnapshot(
      row.sieCallTimestamps ?? [],
      row.sieCallUsageLedger ?? [],
      now.getTime(),
    );
    const [sieCredential] = await tx
      .select({ id: ownerApiCredentials.id })
      .from(ownerApiCredentials)
      .where(
        and(
          eq(ownerApiCredentials.ownerId, ownerId),
          eq(ownerApiCredentials.provider, "sie"),
        ),
      )
      .limit(1);
    const hasSIECredential = Boolean(sieCredential);
    const timedOut =
      !row.aiEnabledUntil ||
      !row.aiHardStopAt ||
      row.aiEnabledUntil <= now ||
      row.aiHardStopAt <= now;
    if (shouldForceAIMasterOff(row.sieEnabled, hasSIECredential, timedOut)) {
      const usedSeconds = activeElapsedSeconds(
        row.aiSessionStartedAt,
        now,
        row.aiEnabledUntil,
        row.aiHardStopAt,
      );
      const [stopped] = await tx
        .update(invoiceFollowupSettings)
        .set({
          sieEnabled: false,
          aiEnabledUntil: null,
          aiHardStopAt: null,
          aiSessionStartedAt: null,
          aiTotalUsageSeconds: row.aiTotalUsageSeconds + usedSeconds,
          updatedAt: now,
        })
        .where(eq(invoiceFollowupSettings.ownerId, ownerId))
        .returning();
      return {
        enabled: false,
        enabledUntil: null,
        hardStopAt: null,
        totalUsageSeconds: stopped?.aiTotalUsageSeconds ?? row.aiTotalUsageSeconds,
        callsUsedToday: quota.callsUsedToday,
        callsRemainingToday: quota.callsRemainingToday,
        callsPerDayLimit: SIE_CALLS_PER_OWNER_PER_IST_DAY,
        hardStopCallsPerDayLimit: SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY,
        quotaDate: quota.quotaDate,
        quotaResetAt: quota.quotaResetAt,
        modelUsage: quota.modelUsage,
        categoryUsage: quota.categoryUsage,
      };
    }
    return {
      enabled: row.sieEnabled && hasSIECredential,
      enabledUntil: row.sieEnabled && hasSIECredential ? row.aiEnabledUntil : null,
      hardStopAt: row.sieEnabled && hasSIECredential ? row.aiHardStopAt : null,
      totalUsageSeconds: row.aiTotalUsageSeconds,
      callsUsedToday: quota.callsUsedToday,
      callsRemainingToday: quota.callsRemainingToday,
      callsPerDayLimit: SIE_CALLS_PER_OWNER_PER_IST_DAY,
      hardStopCallsPerDayLimit: SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY,
      quotaDate: quota.quotaDate,
      quotaResetAt: quota.quotaResetAt,
      modelUsage: quota.modelUsage,
      categoryUsage: quota.categoryUsage,
    };
  });
}

export async function getAIMasterEnabled(ownerId: string): Promise<boolean> {
  return (await getAIMasterState(ownerId)).enabled;
}

export const getSIEEnabled = getAIMasterEnabled;

export async function reserveSIECall(
  ownerId: string,
  requestedCalls = 1,
  nowMs = Date.now(),
  requestTags?: SIECallRequestTag[],
): Promise<SIECallQuotaState> {
  return db.transaction(async (tx) => {
    const row = await getOrCreateSetting(tx, ownerId);
    const quota = evaluateSIECallQuota(
      row.sieCallTimestamps ?? [],
      row.sieCallUsageLedger ?? [],
      nowMs,
      requestedCalls,
      requestTags,
    );
    await tx
      .update(invoiceFollowupSettings)
      .set({
        sieCallTimestamps: quota.recentCallTimestamps,
        sieCallUsageLedger: quota.recentCallRecords,
        updatedAt: new Date(nowMs),
      })
      .where(eq(invoiceFollowupSettings.ownerId, ownerId));
    return {
      allowed: quota.allowed,
      retryAfterSeconds: quota.retryAfterSeconds,
      callsUsedToday: quota.callsUsedToday,
      callsRemainingToday: quota.callsRemainingToday,
      callsPerDayLimit: SIE_CALLS_PER_OWNER_PER_IST_DAY,
      hardStopCallsPerDayLimit: SIE_CALLS_HARD_STOP_PER_OWNER_PER_IST_DAY,
      quotaDate: quota.quotaDate,
      quotaResetAt: quota.quotaResetAt,
      modelUsage: quota.modelUsage,
      categoryUsage: quota.categoryUsage,
      blockedCategory: quota.blockedCategory,
    };
  });
}

export async function requireSIECallAllowance(
  ownerId: string,
  res: Response,
  requestedCalls = 1,
  requestTags?: SIECallRequestTag[],
): Promise<boolean> {
  let quota: SIECallQuotaState;
  try {
    quota = await reserveSIECall(ownerId, requestedCalls, Date.now(), requestTags);
  } catch {
    res.status(500).json({
      error: "Could not check the SIE usage limit. No AI request was sent.",
    });
    return false;
  }
  if (quota.allowed) return true;
  res.setHeader("Retry-After", String(quota.retryAfterSeconds));
  res.status(429).json({
    error: `This account has reached its SIE allowance of ${quota.callsPerDayLimit} requests for ${quota.quotaDate} IST. It resets at midnight IST.`,
    retryAfterSeconds: quota.retryAfterSeconds,
    quotaDate: quota.quotaDate,
    quotaResetAt: quota.quotaResetAt.toISOString(),
    callsUsedToday: quota.callsUsedToday,
    callsRemainingToday: quota.callsRemainingToday,
    callsPerDayLimit: quota.callsPerDayLimit,
    hardStopCallsPerDayLimit: quota.hardStopCallsPerDayLimit,
    blockedCategory: quota.blockedCategory,
  });
  return false;
}

export async function setAIMasterEnabled(
  ownerId: string,
  enabled: boolean,
  pin?: string,
): Promise<AIMasterSettingState> {
  if (enabled) {
    if (!pin) {
      throw new AIMasterActivationError(
        "pin",
        "Enter your AI PIN to turn AI on.",
        403,
      );
    }
    const pinResult = await verifyOwnerAIPin(ownerId, pin);
    if (!pinResult.ok) {
      throw new AIMasterActivationError(
        pinResult.status === 429 ? "rate_limited" : "pin",
        pinResult.message,
        pinResult.status,
      );
    }
    const apiKey = await getOwnerCredential(ownerId, "sie");
    if (!apiKey) {
      throw new AIMasterActivationError(
        "not_configured",
        "Save your own SIE API key on the Owner API settings page before turning AI on.",
        409,
      );
    }
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    const row = await getOrCreateSetting(tx, ownerId);
    if (enabled) {
      await tx
        .update(invoiceFollowupSettings)
        .set({
          sieEnabled: true,
          aiSessionStartedAt: now,
          aiEnabledUntil: new Date(now.getTime() + AI_ON_WINDOW_MS),
          aiHardStopAt: new Date(now.getTime() + AI_HARD_STOP_MS),
          updatedAt: now,
        })
        .where(eq(invoiceFollowupSettings.ownerId, ownerId));
      return;
    }
    const usedSeconds = activeElapsedSeconds(
      row.aiSessionStartedAt,
      now,
      row.aiEnabledUntil,
      row.aiHardStopAt,
    );
    await tx
      .update(invoiceFollowupSettings)
      .set({
        sieEnabled: false,
        aiEnabledUntil: null,
        aiHardStopAt: null,
        aiSessionStartedAt: null,
        aiTotalUsageSeconds: row.aiTotalUsageSeconds + usedSeconds,
        updatedAt: now,
      })
      .where(eq(invoiceFollowupSettings.ownerId, ownerId));
  });
  return getAIMasterState(ownerId);
}

export async function deleteSIECredentialAndDisableAI(
  ownerId: string,
): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    const row = await getOrCreateSetting(tx, ownerId);
    const usedSeconds = activeElapsedSeconds(
      row.aiSessionStartedAt,
      now,
      row.aiEnabledUntil,
      row.aiHardStopAt,
    );
    await tx
      .update(invoiceFollowupSettings)
      .set({
        sieEnabled: false,
        aiEnabledUntil: null,
        aiHardStopAt: null,
        aiSessionStartedAt: null,
        aiTotalUsageSeconds: row.aiTotalUsageSeconds + usedSeconds,
        updatedAt: now,
      })
      .where(eq(invoiceFollowupSettings.ownerId, ownerId));
    await tx
      .delete(ownerApiCredentials)
      .where(
        and(
          eq(ownerApiCredentials.ownerId, ownerId),
          eq(ownerApiCredentials.provider, "sie"),
        ),
      );
  });
}

export const setSIEEnabled = setAIMasterEnabled;

export async function requireAIMasterEnabled(
  ownerId: string,
  res: Response,
): Promise<boolean> {
  try {
    if (await getAIMasterEnabled(ownerId)) return true;
  } catch {
    res.status(500).json({
      error: "Could not load the business AI setting. Try again.",
    });
    return false;
  }

  res.status(409).json({ error: AI_MASTER_OFF_MESSAGE });
  return false;
}
