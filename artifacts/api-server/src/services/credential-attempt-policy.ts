export const OWNER_CREDENTIAL_MAX_FAILURES = 5;
export const OWNER_CREDENTIAL_LOCKOUT_MS = 15 * 60 * 1000;

export type CredentialAttemptDecision = {
  blocked: boolean;
  newlyLocked: boolean;
  nextFailures: number;
  nextLockedUntil: Date | null;
};

export function recordCredentialFailure(
  currentFailures: number,
  lockedUntil: Date | null,
  now: Date,
): CredentialAttemptDecision {
  if (lockedUntil && lockedUntil > now) {
    return {
      blocked: true,
      newlyLocked: false,
      nextFailures: currentFailures,
      nextLockedUntil: lockedUntil,
    };
  }

  const failures = Math.max(0, currentFailures) + 1;
  const newlyLocked = failures >= OWNER_CREDENTIAL_MAX_FAILURES;
  return {
    blocked: newlyLocked,
    newlyLocked,
    nextFailures: newlyLocked ? 0 : failures,
    nextLockedUntil: newlyLocked
      ? new Date(now.getTime() + OWNER_CREDENTIAL_LOCKOUT_MS)
      : null,
  };
}
