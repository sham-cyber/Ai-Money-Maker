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
  SIE_CALLS_PER_OWNER_PER_HOUR,
  SIE_CALL_RATE_WINDOW_MS,
} from "./sie-ai-guardrails";

export const AI_MASTER_OFF_MESSAGE =
  "Business AI is off. Turn it on from the Owner dashboard to use AI features.";
export const AI_ON_WINDOW_MS = 2 * 60 * 1000;
export const AI_HARD_STOP_MS = 3 * 60 * 1000;
export const AI_MODEL_LABELS = [
  "Qwen/Qwen3-4B-Instruct-2507 · existing text workflows (availability unverified)",
  "Qwen/Qwen3.5-4B · Supervisor/Boss text review",
  "zai-org/GLM-OCR · invoice images",
  "docling · PDFs",
  "urchade/gliner_multi-v2.1 · field extraction",
  "nvidia/parakeet-tdt-0.6b-v3 · speech",
] as const;
export { SIE_CALLS_PER_OWNER_PER_HOUR };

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
  callsRemainingThisHour: number;
  callsPerHourLimit: number;
};

export type SIECallQuotaState = {
  allowed: boolean;
  retryAfterSeconds: number;
  callsRemainingThisHour: number;
  callsPerHourLimit: number;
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
    const recentCalls = (row.sieCallTimestamps ?? []).filter(
      (timestamp) => Number.isFinite(timestamp) && timestamp > now.getTime() - SIE_CALL_RATE_WINDOW_MS,
    ).length;
    const callsRemainingThisHour = Math.max(
      0,
      SIE_CALLS_PER_OWNER_PER_HOUR - recentCalls,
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
        callsRemainingThisHour,
        callsPerHourLimit: SIE_CALLS_PER_OWNER_PER_HOUR,
      };
    }
    return {
      enabled: row.sieEnabled && hasSIECredential,
      enabledUntil: row.sieEnabled && hasSIECredential ? row.aiEnabledUntil : null,
      hardStopAt: row.sieEnabled && hasSIECredential ? row.aiHardStopAt : null,
      totalUsageSeconds: row.aiTotalUsageSeconds,
      callsRemainingThisHour,
      callsPerHourLimit: SIE_CALLS_PER_OWNER_PER_HOUR,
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
): Promise<SIECallQuotaState> {
  return db.transaction(async (tx) => {
    const row = await getOrCreateSetting(tx, ownerId);
    const quota = evaluateSIECallQuota(
      row.sieCallTimestamps ?? [],
      nowMs,
      requestedCalls,
    );
    await tx
      .update(invoiceFollowupSettings)
      .set({
        sieCallTimestamps: quota.recentCallTimestamps,
        updatedAt: new Date(nowMs),
      })
      .where(eq(invoiceFollowupSettings.ownerId, ownerId));
    return {
      allowed: quota.allowed,
      retryAfterSeconds: quota.retryAfterSeconds,
      callsRemainingThisHour: Math.max(
        0,
        SIE_CALLS_PER_OWNER_PER_HOUR - quota.recentCallTimestamps.length,
      ),
      callsPerHourLimit: SIE_CALLS_PER_OWNER_PER_HOUR,
    };
  });
}

export async function requireSIECallAllowance(
  ownerId: string,
  res: Response,
  requestedCalls = 1,
): Promise<boolean> {
  let quota: SIECallQuotaState;
  try {
    quota = await reserveSIECall(ownerId, requestedCalls);
  } catch {
    res.status(500).json({
      error: "Could not check the SIE usage limit. No AI request was sent.",
    });
    return false;
  }
  if (quota.allowed) return true;
  res.setHeader("Retry-After", String(quota.retryAfterSeconds));
  res.status(429).json({
    error: `This account has reached its SIE limit of ${quota.callsPerHourLimit} calls per hour. Try again later.`,
    retryAfterSeconds: quota.retryAfterSeconds,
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
