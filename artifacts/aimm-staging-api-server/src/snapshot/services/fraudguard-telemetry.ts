import {
  db,
  fraudGuardSenderDeliveryLog,
  fraudGuardSenderDailyUsage,
  fraudGuardSenderState,
  ownerApiSecuritySettings,
} from "@workspace/db";
import type {
  FraudGuard,
  FraudGuardDeliveryRecord,
  FraudGuardSendAdmission,
} from "@workspace/fraudguard-sdk";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import {
  decideFraudGuardAdmission,
  getFraudGuardUsageDateKey,
  scheduleFraudGuardEvent,
  shouldEnterFraudGuardPipeline,
} from "./fraudguard-telemetry-policy";
import {
  extractProviderReportedSIEUsage,
  runSIEWithBestEffortObservation,
} from "./fraudguard-anomaly-policy";
import { recordFraudGuardAnomalyObservation } from "./fraudguard-anomaly-monitor";

const REQUIRED_SETTINGS = [
  "FRAUDGUARD_RECEIVER_URL",
  "FRAUDGUARD_CLIENT_KEY",
  "FRAUDGUARD_PROFILE_HMAC_KEY",
] as const;

export type FraudGuardStatus = {
  sdkInstalled: true;
  enabled: boolean;
  masterSwitchEnabled: boolean;
  anomalyOnly: true;
  remoteDeliveryStatus: "paused_contract";
  senderKeyStatus: "missing" | "configured_unverified" | "rejected";
  missingSettings: string[];
  invalidSettings: string[];
};

type Environment = Record<string, string | undefined>;

let fraudGuard: FraudGuard | null = null;
let fraudGuardInitialization: Promise<FraudGuard | null> | null = null;
let senderKeyRejected = false;

async function reserveFraudGuardEvent(): Promise<FraudGuardSendAdmission> {
  const configuration = inspectFraudGuardConfiguration(process.env);
  if (
    !configuration.masterSwitchEnabled ||
    configuration.missingSettings.length ||
    configuration.invalidSettings.length ||
    senderKeyRejected
  ) {
    return { allowed: false, reason: "hard_stop" };
  }

  return db.transaction(async (tx) => {
    await tx
      .insert(fraudGuardSenderState)
      .values({ id: "global" })
      .onConflictDoNothing();
    const [senderState] = await tx
      .select()
      .from(fraudGuardSenderState)
      .where(eq(fraudGuardSenderState.id, "global"))
      .for("update");
    if (!senderState) throw new Error("FraudGuard sender state was not available");

    const now = new Date();
    const slot = scheduleFraudGuardEvent(senderState.lastScheduledAt, now);
    const usageDate = getFraudGuardUsageDateKey(now);

    await tx
      .insert(fraudGuardSenderDailyUsage)
      .values({ usageDate })
      .onConflictDoNothing();
    const [usage] = await tx
      .select()
      .from(fraudGuardSenderDailyUsage)
      .where(eq(fraudGuardSenderDailyUsage.usageDate, usageDate))
      .for("update");
    if (!usage) throw new Error("FraudGuard daily usage row was not available");

    if (usage.hardStopped) {
      return { allowed: false, reason: "hard_stop" };
    }

    const decision = decideFraudGuardAdmission(
      usage.eventAttempts,
      usage.hardStopped,
    );
    if (!decision.allowed) {
      await tx
        .update(fraudGuardSenderDailyUsage)
        .set({
          eventAttempts: decision.attemptCount,
          hardStopped: decision.reason === "hard_stop",
          updatedAt: new Date(),
        })
        .where(eq(fraudGuardSenderDailyUsage.usageDate, usageDate));
      return { allowed: false, reason: decision.reason };
    }

    if (slot.waitMs > 0) {
      await tx
        .update(fraudGuardSenderDailyUsage)
        .set({
          eventAttempts: decision.attemptCount,
          hardStopped: false,
          updatedAt: new Date(),
        })
        .where(eq(fraudGuardSenderDailyUsage.usageDate, usageDate));
      return { allowed: false, reason: "daily_limit" };
    }

    await tx
      .update(fraudGuardSenderDailyUsage)
      .set({
        eventAttempts: decision.attemptCount,
        hardStopped: false,
        updatedAt: new Date(),
      })
      .where(eq(fraudGuardSenderDailyUsage.usageDate, usageDate));
    await tx
      .update(fraudGuardSenderState)
      .set({ lastScheduledAt: slot.scheduledAt, updatedAt: new Date() })
      .where(eq(fraudGuardSenderState.id, "global"));

    return {
      allowed: true,
      waitMs: Math.max(0, slot.scheduledAt.getTime() - Date.now()),
    };
  });
}

export function inspectFraudGuardConfiguration(
  environment: Environment,
): Pick<
  FraudGuardStatus,
  "masterSwitchEnabled" | "missingSettings" | "invalidSettings"
> {
  const values = Object.fromEntries(
    REQUIRED_SETTINGS.map((name) => [name, environment[name]?.trim() ?? ""]),
  ) as Record<(typeof REQUIRED_SETTINGS)[number], string>;
  const masterSwitchEnabled =
    environment.FRAUDGUARD_ENABLED?.trim().toLowerCase() === "true";
  const missingSettings = REQUIRED_SETTINGS.filter((name) => !values[name]);
  const invalidSettings: string[] = [];

  if (
    values.FRAUDGUARD_PROFILE_HMAC_KEY &&
    Buffer.byteLength(values.FRAUDGUARD_PROFILE_HMAC_KEY, "utf8") < 32
  ) {
    invalidSettings.push("FRAUDGUARD_PROFILE_HMAC_KEY");
  }

  const receiverUrl = values.FRAUDGUARD_RECEIVER_URL;
  if (receiverUrl) {
    try {
      const parsed = new URL(receiverUrl);
      const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
      if (
        (parsed.protocol !== "https:" &&
          !(parsed.protocol === "http:" && localHost)) ||
        parsed.username ||
        parsed.password ||
        parsed.search ||
        parsed.hash ||
        !["", "/", "/api/v2/events", "/api/events"].includes(
          parsed.pathname.replace(/\/$/, ""),
        )
      ) {
        invalidSettings.push("FRAUDGUARD_RECEIVER_URL");
      }
    } catch {
      invalidSettings.push("FRAUDGUARD_RECEIVER_URL");
    }
  }

  return { masterSwitchEnabled, missingSettings, invalidSettings };
}

function hasUsableConfiguration(
  configuration: ReturnType<typeof inspectFraudGuardConfiguration>,
): boolean {
  return (
    configuration.masterSwitchEnabled &&
    configuration.missingSettings.length === 0 &&
    configuration.invalidSettings.length === 0
  );
}

async function getOwnerEventsStopped(ownerId: string): Promise<boolean | null> {
  try {
    const [settings] = await db
      .select({
        stopped: ownerApiSecuritySettings.fraudGuardEventsStopped,
      })
      .from(ownerApiSecuritySettings)
      .where(eq(ownerApiSecuritySettings.ownerId, ownerId))
      .limit(1);
    return settings?.stopped === true;
  } catch {
    return null;
  }
}

async function getClient(): Promise<FraudGuard | null> {
  const configuration = inspectFraudGuardConfiguration(process.env);
  if (!hasUsableConfiguration(configuration) || senderKeyRejected) {
    return null;
  }
  if (fraudGuard) return fraudGuard;
  if (fraudGuardInitialization) return fraudGuardInitialization;

  fraudGuardInitialization = (async () => {
    try {
      const { FraudGuard } = await import("@workspace/fraudguard-sdk");
      const client = new FraudGuard({
        receiverUrl: process.env.FRAUDGUARD_RECEIVER_URL!.trim(),
        clientKey: process.env.FRAUDGUARD_CLIENT_KEY!.trim(),
        profileHmacKey: process.env.FRAUDGUARD_PROFILE_HMAC_KEY!.trim(),
        maxConcurrent: 1,
        timeoutMs: 3_000,
        beforeSend: reserveFraudGuardEvent,
        onDeliveryError: (code, details) => {
          if (details?.httpStatus === 401 || details?.httpStatus === 403) {
            senderKeyRejected = true;
            logger.warn(
              { code, httpStatus: details.httpStatus },
              "FraudGuard sender authorization was rejected; telemetry is paused for this server process",
            );
            return;
          }
          if (details?.httpStatus) {
            logger.warn(
              { code, httpStatus: details.httpStatus },
              "FraudGuard event delivery failed",
            );
          } else {
            logger.debug({ code }, "FraudGuard event delivery failed");
          }
        },
        onDeliveryResult: async (result) => {
          if (result.outcome === "dropped") return;
          try {
            await db
              .insert(fraudGuardSenderDeliveryLog)
              .values(toDeliveryLogRow(result))
              .onConflictDoUpdate({
                target: fraudGuardSenderDeliveryLog.eventId,
                set: toDeliveryLogRow(result),
              });
          } catch (error) {
            logger.warn(
              {
                errorType: error instanceof Error ? error.name : "UnknownError",
              },
              "FraudGuard delivery diagnostic could not be stored",
            );
          }
        },
      });
      fraudGuard = client;
      return client;
    } catch (error) {
      logger.warn(
        { errorType: error instanceof Error ? error.name : "UnknownError" },
        "FraudGuard telemetry configuration could not be initialized",
      );
      return null;
    }
  })();
  const client = await fraudGuardInitialization;
  if (!client) fraudGuardInitialization = null;
  return client;
}

function toDeliveryLogRow(result: FraudGuardDeliveryRecord) {
  return {
    eventId: result.eventId,
    eventType: result.eventType,
    targetHost: result.targetHost,
    targetPath: result.targetPath,
    outcome: result.outcome,
    httpStatus: result.httpStatus ?? null,
    requestId: result.requestId ?? null,
    responseSummary: result.responseSummary ?? null,
    errorCode: result.errorCode ?? null,
    attemptedAt: new Date(result.attemptedAt),
  };
}

export function getFraudGuardStatus(owner?: {
  ownerId: string;
  ownerKeyConfigured: boolean;
  ownerEventsStopped: boolean;
}): FraudGuardStatus & { ownerEventsStopped: boolean } {
  const configuration = inspectFraudGuardConfiguration(process.env);
  const enabled =
    hasUsableConfiguration(configuration) && !senderKeyRejected;
  const senderKeyStatus: FraudGuardStatus["senderKeyStatus"] = senderKeyRejected
    ? "rejected"
    : configuration.missingSettings.includes("FRAUDGUARD_CLIENT_KEY")
      ? "missing"
      : "configured_unverified";

  return {
    sdkInstalled: true,
    enabled: enabled && owner?.ownerEventsStopped !== true,
    senderKeyStatus,
    anomalyOnly: true,
    remoteDeliveryStatus: "paused_contract",
    ownerEventsStopped: owner?.ownerEventsStopped ?? true,
    ...configuration,
  };
}

export async function withFraudGuardModelCall<T>(
  ownerId: string | undefined,
  model: string,
  run: () => Promise<T>,
): Promise<T> {
  const configuration = inspectFraudGuardConfiguration(process.env);
  if (
    !shouldEnterFraudGuardPipeline({
      ownerId,
      masterSwitchEnabled: configuration.masterSwitchEnabled,
      configurationReady:
        configuration.missingSettings.length === 0 &&
        configuration.invalidSettings.length === 0,
      ownerEventsStopped: false,
      senderKeyRejected,
    })
  ) {
    return run();
  }

  return runSIEWithBestEffortObservation(run, async (result, _error, startedAt) => {
    try {
      const currentConfiguration = inspectFraudGuardConfiguration(process.env);
      if (
        !shouldEnterFraudGuardPipeline({
          ownerId,
          masterSwitchEnabled: currentConfiguration.masterSwitchEnabled,
          configurationReady:
            currentConfiguration.missingSettings.length === 0 &&
            currentConfiguration.invalidSettings.length === 0,
          ownerEventsStopped: false,
          senderKeyRejected,
        })
      ) {
        return;
      }

      // This lookup and all following telemetry work happen after the SIE
      // result has returned, so owner-stop or database failures cannot delay it.
      if ((await getOwnerEventsStopped(ownerId!)) !== false) return;
      const hmacKey = process.env.FRAUDGUARD_PROFILE_HMAC_KEY?.trim();
      if (!hmacKey) return;

      await recordFraudGuardAnomalyObservation({
        ownerId: ownerId!,
        hmacKey,
        startedAt,
        usage: result === undefined ? null : extractProviderReportedSIEUsage(result),
      });
    } catch (error) {
      logger.debug(
        {
          errorType: error instanceof Error ? error.name : "UnknownError",
          model,
        },
        "FraudGuard anomaly observation failed; the SIE result was unaffected",
      );
    }
  });
}
