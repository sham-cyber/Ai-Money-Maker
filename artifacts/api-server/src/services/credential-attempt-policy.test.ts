import assert from "node:assert/strict";
import test from "node:test";
import {
  OWNER_CREDENTIAL_LOCKOUT_MS,
  OWNER_CREDENTIAL_MAX_FAILURES,
  recordCredentialFailure,
} from "./credential-attempt-policy";

test("owner PIN and password lockouts start on the fifth failed attempt for 15 minutes", () => {
  const now = new Date("2026-12-08T10:00:00.000Z");
  let failures = 0;
  let lockedUntil: Date | null = null;

  for (let attempt = 1; attempt < OWNER_CREDENTIAL_MAX_FAILURES; attempt += 1) {
    const decision = recordCredentialFailure(failures, lockedUntil, now);
    assert.equal(decision.blocked, false);
    assert.equal(decision.nextFailures, attempt);
    failures = decision.nextFailures;
    lockedUntil = decision.nextLockedUntil;
  }

  const lockout = recordCredentialFailure(failures, lockedUntil, now);
  assert.equal(lockout.blocked, true);
  assert.equal(lockout.newlyLocked, true);
  assert.equal(lockout.nextFailures, 0);
  assert.equal(
    lockout.nextLockedUntil?.getTime(),
    now.getTime() + OWNER_CREDENTIAL_LOCKOUT_MS,
  );
});

test("concurrent failures cannot clear an already active lockout", () => {
  const now = new Date("2026-12-08T10:00:00.000Z");
  const lockedUntil = new Date(now.getTime() + OWNER_CREDENTIAL_LOCKOUT_MS);
  const decision = recordCredentialFailure(0, lockedUntil, now);
  assert.equal(decision.blocked, true);
  assert.equal(decision.newlyLocked, false);
  assert.equal(decision.nextFailures, 0);
  assert.equal(decision.nextLockedUntil, lockedUntil);
});
