import { eq } from "drizzle-orm";
import { db, invoiceFollowupSettings } from "@workspace/db";
import type { Response } from "express";
import {
  getOwnerCredential,
  verifyOwnerAIPin,
} from "./owner-api-vault";

export const AI_MASTER_OFF_MESSAGE =
  "Business AI is off. Turn it on from the Owner dashboard to use AI features.";
export const AI_ON_WINDOW_MS = 2 * 60 * 1000;
export const AI_HARD_STOP_MS = 3 * 60 * 1000;
export const AI_MODEL_LABELS = [
  "Qwen/Qwen3-4B-Instruct-2507 · text",
  "zai-org/GLM-OCR · invoice images",
  "docling · PDFs",
  "urchade/gliner_multi-v2.1 · field extraction",
  "nvidia/parakeet-tdt-0.6b-v3 · speech",
] as const;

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
};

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
    const timedOut =
      !row.aiEnabledUntil ||
      !row.aiHardStopAt ||
      row.aiEnabledUntil <= now ||
      row.aiHardStopAt <= now;
    if (row.sieEnabled && timedOut) {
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
      };
    }
    return {
      enabled: row.sieEnabled,
      enabledUntil: row.sieEnabled ? row.aiEnabledUntil : null,
      hardStopAt: row.sieEnabled ? row.aiHardStopAt : null,
      totalUsageSeconds: row.aiTotalUsageSeconds,
    };
  });
}

export async function getAIMasterEnabled(ownerId: string): Promise<boolean> {
  return (await getAIMasterState(ownerId)).enabled;
}

export const getSIEEnabled = getAIMasterEnabled;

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
