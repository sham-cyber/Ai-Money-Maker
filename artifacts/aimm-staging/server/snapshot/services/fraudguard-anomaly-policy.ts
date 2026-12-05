export const FRAUDGUARD_ANOMALY_POLICY = {
  windowMs: 60_000,
  minimumCalls: 5,
  minimumTokens: 10_000,
  baselineMultiplier: 3,
  baselineDays: 7,
  suppressionMs: 15 * 60_000,
  retentionDays: 30,
} as const;

export type FraudGuardUsageWindow = {
  callCount: number;
  inputTokens: number;
  outputTokens: number;
};

export type FraudGuardAnomalySignal = {
  type: "call_velocity" | "token_volume";
  observed: number;
  baseline: number;
  multiplier: number | null;
};

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[middle]!;
  return (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function classifyFraudGuardUsageWindow(
  current: FraudGuardUsageWindow,
  previousWindows: FraudGuardUsageWindow[],
): FraudGuardAnomalySignal[] {
  const callBaseline = median(
    previousWindows.map((window) => window.callCount).filter((count) => count > 0),
  );
  const tokenBaseline = median(
    previousWindows
      .map((window) => window.inputTokens + window.outputTokens)
      .filter((count) => count > 0),
  );
  const currentTokens = current.inputTokens + current.outputTokens;
  const signals: FraudGuardAnomalySignal[] = [];

  if (
    callBaseline > 0 &&
    current.callCount >= FRAUDGUARD_ANOMALY_POLICY.minimumCalls &&
    current.callCount >= callBaseline * FRAUDGUARD_ANOMALY_POLICY.baselineMultiplier
  ) {
    signals.push({
      type: "call_velocity",
      observed: current.callCount,
      baseline: callBaseline,
      multiplier: current.callCount / callBaseline,
    });
  }

  if (
    tokenBaseline > 0 &&
    currentTokens >= FRAUDGUARD_ANOMALY_POLICY.minimumTokens &&
    currentTokens >= tokenBaseline * FRAUDGUARD_ANOMALY_POLICY.baselineMultiplier
  ) {
    signals.push({
      type: "token_volume",
      observed: currentTokens,
      baseline: tokenBaseline,
      multiplier: currentTokens / tokenBaseline,
    });
  }

  return signals;
}

export function getFraudGuardUsageWindowStart(date: Date): Date {
  return new Date(
    Math.floor(date.getTime() / FRAUDGUARD_ANOMALY_POLICY.windowMs) *
      FRAUDGUARD_ANOMALY_POLICY.windowMs,
  );
}

export function extractProviderReportedSIEUsage(
  value: unknown,
): { inputTokens: number; outputTokens: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const usage = (value as { usage?: unknown }).usage;
  if (typeof usage !== "object" || usage === null) return null;

  const record = usage as Record<string, unknown>;
  const inputTokens = record.prompt_tokens;
  const outputTokens = record.completion_tokens;
  if (
    typeof inputTokens !== "number" ||
    typeof outputTokens !== "number" ||
    !Number.isSafeInteger(inputTokens) ||
    !Number.isSafeInteger(outputTokens) ||
    inputTokens < 0 ||
    outputTokens < 0 ||
    inputTokens > 100_000_000 ||
    outputTokens > 100_000_000
  ) {
    return null;
  }

  return { inputTokens, outputTokens };
}

export async function runSIEWithBestEffortObservation<T>(
  run: () => Promise<T>,
  observe: (result: T | undefined, error: unknown, startedAt: Date) => Promise<void>,
  schedule: (task: () => void) => void = (task) => setImmediate(task),
): Promise<T> {
  const startedAt = new Date();
  const observeLater = (result: T | undefined, error: unknown) => {
    try {
      schedule(() => {
        void observe(result, error, startedAt).catch(() => undefined);
      });
    } catch {
      // Scheduling failures are telemetry failures, never SIE failures.
    }
  };

  try {
    const result = await run();
    observeLater(result, undefined);
    return result;
  } catch (error) {
    observeLater(undefined, error);
    throw error;
  }
}
