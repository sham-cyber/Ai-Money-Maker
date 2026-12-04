import { createHmac } from "node:crypto";
import {
  db,
  fraudGuardAnomalyOwnerState,
  fraudGuardAnomalyWindows,
} from "@workspace/db";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import {
  classifyFraudGuardUsageWindow,
  FRAUDGUARD_ANOMALY_POLICY,
  getFraudGuardUsageWindowStart,
  type FraudGuardAnomalySignal,
  type FraudGuardUsageWindow,
} from "./fraudguard-anomaly-policy";

const BASELINE_WINDOW_LIMIT =
  (7 * 24 * 60 * 60_000) / FRAUDGUARD_ANOMALY_POLICY.windowMs;

export type FraudGuardAnomalyObservation = {
  ownerId: string;
  hmacKey: string;
  startedAt: Date;
  usage: { inputTokens: number; outputTokens: number } | null;
};

export type FraudGuardAnomalySummary = {
  profileRef: string;
  windowStartedAt: Date;
  signal: FraudGuardAnomalySignal;
  usage: FraudGuardUsageWindow;
};

function createOwnerReference(ownerId: string, hmacKey: string): string {
  return createHmac("sha256", hmacKey)
    .update("ai-money-maker:fraudguard-anomaly-owner:v1\0")
    .update(ownerId)
    .digest("hex");
}

function toUsageWindow(row: {
  callCount: number;
  inputTokens: number;
  outputTokens: number;
}): FraudGuardUsageWindow {
  return {
    callCount: row.callCount,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
  };
}

export async function recordFraudGuardAnomalyObservation(
  observation: FraudGuardAnomalyObservation,
  onAnomaly?: (summary: FraudGuardAnomalySummary) => Promise<void>,
): Promise<void> {
  const ownerRef = createOwnerReference(observation.ownerId, observation.hmacKey);
  const windowStartedAt = getFraudGuardUsageWindowStart(observation.startedAt);
  const observedAt = new Date();
  const inputTokens = observation.usage?.inputTokens ?? 0;
  const outputTokens = observation.usage?.outputTokens ?? 0;
  const retentionStart = new Date(
    observedAt.getTime() -
      FRAUDGUARD_ANOMALY_POLICY.retentionDays * 24 * 60 * 60_000,
  );
  const baselineStart = new Date(
    observedAt.getTime() -
      FRAUDGUARD_ANOMALY_POLICY.baselineDays * 24 * 60 * 60_000,
  );

  const triggered = await db.transaction(async (tx) => {
    const [current] = await tx
      .insert(fraudGuardAnomalyWindows)
      .values({
        ownerRef,
        windowStartedAt,
        callCount: 1,
        inputTokens,
        outputTokens,
      })
      .onConflictDoUpdate({
        target: [
          fraudGuardAnomalyWindows.ownerRef,
          fraudGuardAnomalyWindows.windowStartedAt,
        ],
        set: {
          callCount: sql`${fraudGuardAnomalyWindows.callCount} + 1`,
          inputTokens: sql`${fraudGuardAnomalyWindows.inputTokens} + ${inputTokens}`,
          outputTokens: sql`${fraudGuardAnomalyWindows.outputTokens} + ${outputTokens}`,
          updatedAt: observedAt,
        },
      })
      .returning();

    if (!current) return { signals: [], usage: null };

    const previousRows = await tx
      .select({
        callCount: fraudGuardAnomalyWindows.callCount,
        inputTokens: fraudGuardAnomalyWindows.inputTokens,
        outputTokens: fraudGuardAnomalyWindows.outputTokens,
      })
      .from(fraudGuardAnomalyWindows)
      .where(
        and(
          eq(fraudGuardAnomalyWindows.ownerRef, ownerRef),
          gte(fraudGuardAnomalyWindows.windowStartedAt, baselineStart),
          lt(fraudGuardAnomalyWindows.windowStartedAt, windowStartedAt),
        ),
      )
      .orderBy(desc(fraudGuardAnomalyWindows.windowStartedAt))
      .limit(BASELINE_WINDOW_LIMIT);

    const signals = classifyFraudGuardUsageWindow(
      toUsageWindow(current),
      previousRows.map(toUsageWindow),
    );

    let alertSignals: FraudGuardAnomalySignal[] = [];
    if (signals.length > 0 && !current.alertedAt) {
      await tx
        .insert(fraudGuardAnomalyOwnerState)
        .values({ ownerRef })
        .onConflictDoNothing();

      const [ownerState] = await tx
        .select()
        .from(fraudGuardAnomalyOwnerState)
        .where(eq(fraudGuardAnomalyOwnerState.ownerRef, ownerRef))
        .for("update");
      const canAlert =
        !ownerState?.lastAlertAt ||
        observedAt.getTime() - ownerState.lastAlertAt.getTime() >=
          FRAUDGUARD_ANOMALY_POLICY.suppressionMs;

      if (canAlert) {
        await tx
          .update(fraudGuardAnomalyWindows)
          .set({ signals, alertedAt: observedAt, updatedAt: observedAt })
          .where(
            and(
              eq(fraudGuardAnomalyWindows.ownerRef, ownerRef),
              eq(fraudGuardAnomalyWindows.windowStartedAt, windowStartedAt),
            ),
          );
        await tx
          .update(fraudGuardAnomalyOwnerState)
          .set({ lastAlertAt: observedAt, updatedAt: observedAt })
          .where(eq(fraudGuardAnomalyOwnerState.ownerRef, ownerRef));
        alertSignals = signals;
      }
    }

    await tx
      .delete(fraudGuardAnomalyWindows)
      .where(
        and(
          eq(fraudGuardAnomalyWindows.ownerRef, ownerRef),
          lt(fraudGuardAnomalyWindows.windowStartedAt, retentionStart),
        ),
      );

    return {
      signals: alertSignals,
      usage: toUsageWindow(current),
    };
  });

  if (triggered.signals.length > 0) {
    logger.warn(
      {
        signals: triggered.signals,
        windowMinutes:
          FRAUDGUARD_ANOMALY_POLICY.windowMs / 60_000,
      },
      "FraudGuard anomaly summary threshold crossed",
    );
    if (triggered.usage) {
      for (const signal of triggered.signals) {
        await onAnomaly?.({
          profileRef: ownerRef,
          windowStartedAt,
          signal,
          usage: triggered.usage,
        });
      }
    }
  }
}
