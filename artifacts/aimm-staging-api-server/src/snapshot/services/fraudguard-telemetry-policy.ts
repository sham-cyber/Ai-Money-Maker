export const FRAUDGUARD_SENDER_LIMITS = {
  minimumIntervalMs: 2_000,
  requestTimeoutMs: 3_000,
  dailyEventLimit: 10,
  dailyPacingIntervalMs: 8_640_000,
  dailyHardStopAttempts: 15,
  timeZone: "Asia/Kolkata",
} as const;

export type FraudGuardAdmission =
  | { allowed: true; attemptCount: number }
  | { allowed: false; reason: "daily_limit" | "hard_stop"; attemptCount: number };

export function shouldEnterFraudGuardPipeline(input: {
  ownerId: string | undefined;
  masterSwitchEnabled: boolean;
  configurationReady: boolean;
  ownerEventsStopped: boolean;
  senderKeyRejected: boolean;
}): boolean {
  return (
    Boolean(input.ownerId?.trim()) &&
    input.masterSwitchEnabled &&
    input.configurationReady &&
    !input.ownerEventsStopped &&
    !input.senderKeyRejected
  );
}

export function getFraudGuardUsageDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: FRAUDGUARD_SENDER_LIMITS.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) {
    throw new Error("Could not determine the FraudGuard sender usage date");
  }
  return `${year}-${month}-${day}`;
}

export function decideFraudGuardAdmission(
  previousAttempts: number,
  alreadyHardStopped: boolean,
): FraudGuardAdmission {
  if (!Number.isSafeInteger(previousAttempts) || previousAttempts < 0) {
    throw new Error("FraudGuard attempt count must be a nonnegative integer");
  }

  if (alreadyHardStopped) {
    return {
      allowed: false,
      reason: "hard_stop",
      attemptCount: previousAttempts,
    };
  }

  const attemptCount = previousAttempts + 1;
  if (attemptCount >= FRAUDGUARD_SENDER_LIMITS.dailyHardStopAttempts) {
    return { allowed: false, reason: "hard_stop", attemptCount };
  }
  if (attemptCount > FRAUDGUARD_SENDER_LIMITS.dailyEventLimit) {
    return { allowed: false, reason: "daily_limit", attemptCount };
  }
  return { allowed: true, attemptCount };
}

export function scheduleFraudGuardEvent(
  lastScheduledAt: Date | null,
  now: Date,
): { scheduledAt: Date; waitMs: number } {
  const pacingIntervalMs = Math.max(
    FRAUDGUARD_SENDER_LIMITS.minimumIntervalMs,
    FRAUDGUARD_SENDER_LIMITS.dailyPacingIntervalMs,
  );
  const earliest = lastScheduledAt
    ? lastScheduledAt.getTime() + pacingIntervalMs
    : now.getTime();
  const scheduledAt = new Date(Math.max(now.getTime(), earliest));
  return {
    scheduledAt,
    waitMs: Math.max(0, scheduledAt.getTime() - now.getTime()),
  };
}
