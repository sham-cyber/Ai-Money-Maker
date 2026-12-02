import assert from "node:assert/strict";
import test from "node:test";
import { scenarios, simulateScenario } from "./scenarios.mjs";

test("mock suite covers every registered Ai Money Maker route", () => {
  const routes = scenarios.map((scenario) => scenario.route);
  assert.equal(routes.length, 19);
  assert.equal(new Set(routes).size, routes.length);
  for (const scenario of scenarios) {
    assert.ok(scenario.page);
    assert.ok(scenario.workflow);
    assert.ok(scenario.input);
    assert.ok(scenario.action);
    assert.ok(scenario.proof);
  }
});

test("mock scenarios never call SIE or trigger external side effects", () => {
  for (const scenario of scenarios) {
    const result = simulateScenario(scenario);
    assert.equal(result.mode, "MOCK");
    assert.equal(result.status, "SIMULATED");
    assert.equal(result.sieCalls, 0);
    assert.equal(result.externalSideEffects, 0);
    assert.equal(result.recordsChanged, 0);
  }
});
