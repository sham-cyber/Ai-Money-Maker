import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldForceAIMasterOff } from "./invoice-followup-settings";

test("a missing SIE credential forces an active AI session off", () => {
  assert.equal(shouldForceAIMasterOff(true, false, false), true);
});

test("a valid SIE credential keeps a live AI session active", () => {
  assert.equal(shouldForceAIMasterOff(true, true, false), false);
});

test("the hard-stop still forces AI off when the SIE credential exists", () => {
  assert.equal(shouldForceAIMasterOff(true, true, true), true);
});

test("a missing SIE credential never turns an already-off AI session on", () => {
  assert.equal(shouldForceAIMasterOff(false, false, false), false);
});
