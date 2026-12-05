import assert from "node:assert/strict";
import test from "node:test";
import { assessBossFinance, planBossRoute } from "../src/lib/boss-mode.ts";

const enabled = { aiAuthorized: true, requestsRemaining: 1, bossBudgetApproved: true };
test("Both modes use Boss directly and retain successful results without another call", () => {
  for (const mode of ["core", "royal"]) {
    assert.equal(planBossRoute(mode, "not_started", enabled).route, "boss");
    assert.equal(planBossRoute(mode, "success", enabled).route, "complete");
  }
});
test("Every failure stops in both modes: no fallback or automatic retry", () => {
  for (const mode of ["core", "royal"])
    for (const failure of ["unavailable", "invalid_output", "timeout", "unauthorized", "rate_limited", "safety_block", "unknown"])
      assert.equal(planBossRoute(mode, failure, enabled).route, "blocked");
});
test("Neither mode bypasses authorization, request allowance or spending approval", () => {
  for (const mode of ["core", "royal"]) {
    assert.equal(planBossRoute(mode, "not_started", { ...enabled, aiAuthorized: false }).route, "blocked");
    assert.equal(planBossRoute(mode, "not_started", { ...enabled, bossBudgetApproved: false }).route, "blocked");
    for (const requestsRemaining of [0, -1, NaN, Infinity, 0.5])
      assert.equal(planBossRoute(mode, "not_started", { ...enabled, requestsRemaining }).route, "blocked");
  }
  assert.equal(planBossRoute("unknown", "not_started", enabled).route, "blocked");
});

const amount = { amountMinor: 10000000, currency: "INR", period: "reviewed-demo-period", sourceRef: "demo-source", reviewed: true };
const evidence = { revenue: amount, costs: { ...amount, amountMinor: 11000000 }, costsComplete: true, freshnessConfirmed: true };
test("Only reviewed source-backed loss requires a recovery brief to the owner", () => {
  const result = assessBossFinance(evidence);
  assert.equal(result.status, "loss");
  assert.equal(result.profitMinor, -1000000);
  assert.equal(result.ownerLossEscalation, true);
  assert.equal(result.financialDecisionsAllowed, false);
  assert.ok(result.requiredBrief.includes("owner decision requested"));
  assert.ok(result.requiredBrief.includes("recovery options and estimated costs"));
});
test("Profit and break-even do not trigger loss escalation or authorize financial actions", () => {
  for (const cost of [9000000, 10000000]) {
    const result = assessBossFinance({ ...evidence, costs: { ...amount, amountMinor: cost } });
    assert.equal(result.status, "no_loss");
    assert.equal(result.ownerLossEscalation, false);
    assert.equal(result.financialDecisionsAllowed, false);
  }
});
test("Missing, unreviewed, stale, invalid or incomparable evidence blocks decisions", () => {
  const invalidCases = [
    { ...evidence, costsComplete: false },
    { ...evidence, freshnessConfirmed: false },
    ...[
      { reviewed: false }, { sourceRef: " " }, { currency: "USD" }, { period: "another-period" },
      { amountMinor: NaN }, { amountMinor: Infinity }, { amountMinor: -1 }, { amountMinor: 0.5 },
      { amountMinor: Number.MAX_SAFE_INTEGER + 1 },
    ].flatMap(changes => [
      { ...evidence, costs: { ...evidence.costs, ...changes } },
      { ...evidence, revenue: { ...evidence.revenue, ...changes } },
    ]),
  ];
  for (const input of invalidCases) {
    const result = assessBossFinance(input);
    assert.equal(result.status, "unverified");
    assert.equal(result.ownerLossEscalation, false);
    assert.equal(result.financialDecisionsAllowed, false);
  }
});
