// Deliberately has NO HTTP, SDK, SIE or environment imports.
// This is the offline safety harness, not a live sender.
export const TRIAL_POLICY = Object.freeze({
  primaryAbortMs: 2000, backupStopMs: 3000, maximumPerApproval: 1,
  dailyCap: 10, dailyAttemptStop: 15, dailyPacingMs: 8640000,
  timezone: "Asia/Kolkata", retries: 0, windowSeconds: 60,
});
type TrialState = {
  date: string; attempts: number; events: number; lastAttemptAt: number | null;
  consumedApprovals: string[];
};
export function istDate(now: number) {
  return new Date(now + 330 * 60000).toISOString().slice(0, 10);
}
// Run under one durable transaction before any future send, not after it.
// Approval identifiers remain consumed across date changes and failures.
export function claimOfflineTrial(
  previous: TrialState | null, now: number, approvalId: string | null,
) {
  const date = istDate(now);
  const state: TrialState = previous?.date === date ? structuredClone(previous) : {
    date, attempts: 0, events: 0, lastAttemptAt: null,
    consumedApprovals: [...(previous?.consumedApprovals ?? [])],
  };
  let reason = "claimed";
  if (!approvalId) reason = "approval_required";
  else if (state.consumedApprovals.includes(approvalId)) reason = "approval_already_consumed";
  else if (state.attempts >= TRIAL_POLICY.dailyAttemptStop) reason = "backup_attempt_stop";
  else if (state.events >= TRIAL_POLICY.dailyCap) reason = "daily_cap";
  else if (state.lastAttemptAt !== null && now - state.lastAttemptAt < TRIAL_POLICY.dailyPacingMs) reason = "paced_slot_not_due";
  if (reason !== "claimed") return { allowed: false, reason, state };
  state.consumedApprovals.push(approvalId!);
  state.attempts++;
  state.events++; // Count even a failed/timeout attempt; never retry it.
  state.lastAttemptAt = now;
  return { allowed: true, reason, state };
}

// An injectable timing harness: only fixtures call this in preparation mode.
// Primary abort at 2s; backup returns at 3s even when a mock ignores abort.
export async function runOfflineDeadline<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  schedule: typeof setTimeout = setTimeout,
  cancel: typeof clearTimeout = clearTimeout,
) {
  const controller = new AbortController();
  const primary = schedule(() => controller.abort(), TRIAL_POLICY.primaryAbortMs);
  let backup: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => operation(controller.signal)),
      new Promise<never>((_, reject) => {
        backup = schedule(() => {
          controller.abort();
          reject(new Error("backup_timeout"));
        }, TRIAL_POLICY.backupStopMs);
      }),
    ]);
  } finally {
    cancel(primary);
    if (backup !== undefined) cancel(backup);
  }
}

export async function makeOfflineProof() {
  const checks: Array<{ name: string; passed: boolean }> = [];
  const check = (name: string, passed: boolean) => checks.push({ name, passed });
  const now = Date.parse("2026-12-05T04:00:00Z");
  const denied = claimOfflineTrial(null, now, null);
  check("No approval means no attempt", !denied.allowed && denied.state.attempts === 0);
  const claimed = claimOfflineTrial(null, now, "offline-fixture-only");
  check("Permission is consumed before an attempt", claimed.allowed && claimed.state.attempts === 1 && claimed.state.events === 1);
  check("Failure cannot reuse permission", !claimOfflineTrial(claimed.state, now + 1, "offline-fixture-only").allowed);
  check("A new approval cannot skip daily pacing", !claimOfflineTrial(claimed.state, now + 1, "other-offline-fixture").allowed);
  check("Tenth counted event stops further attempts", claimOfflineTrial({ ...claimed.state, events: 10 }, now + TRIAL_POLICY.dailyPacingMs, "cap-fixture").reason === "daily_cap");
  check("Fifteenth attempt activates backup stop", claimOfflineTrial({ ...claimed.state, attempts: 15 }, now + TRIAL_POLICY.dailyPacingMs, "stop-fixture").reason === "backup_attempt_stop");
  const beforeMidnight = Date.parse("2026-12-05T18:29:59Z");
  const afterMidnight = beforeMidnight + 1000;
  check("Calendar date resets at IST midnight, not rolling 24h", istDate(beforeMidnight) === "2026-12-05" && istDate(afterMidnight) === "2026-12-06");
  check("Consumed permission stays consumed the next date", !claimOfflineTrial(claimed.state, now + 86400000, "offline-fixture-only").allowed);
  const timers: Array<{ delay: number; callback: () => void }> = [];
  const schedule = ((callback: () => void, delay: number) => {
    timers.push({ delay, callback });
    return timers.length;
  }) as unknown as typeof setTimeout;
  let signal: AbortSignal | undefined;
  const pending = runOfflineDeadline(s => {
    signal = s;
    return new Promise<never>(() => {});
  }, schedule, (() => {}) as typeof clearTimeout);
  await Promise.resolve();
  timers.find(t => t.delay === 2000)!.callback();
  check("Two-second primary abort is signaled", signal?.aborted === true);
  timers.find(t => t.delay === 3000)!.callback();
  let backupStopped = false;
  try { await pending; } catch (error) { backupStopped = error instanceof Error && error.message === "backup_timeout"; }
  check("Three-second backup stops waiting for a stuck fixture", backupStopped);
  return {
    checkedAt: new Date().toISOString(), fixtureOnly: true as const,
    passed: checks.every(c => c.passed), receiverRequests: 0 as const,
    providerCalls: 0 as const, checks,
  };
}
