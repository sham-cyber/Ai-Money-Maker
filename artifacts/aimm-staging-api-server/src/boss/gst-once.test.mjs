import { test } from "node:test";
import assert from "node:assert/strict";
import { validateGstAnswer } from "./gst-once.mjs";
import { bossAnalyzeInputSchema } from "@workspace/aimm-staging-contracts";
import { fork } from "node:child_process";

test("missing GSTIN remains unknown, never a registration failure", () => {
  assert.deepEqual(validateGstAnswer('{"gstin":null,"source_url":null,"status":"not_found"}', []),
    { gstin: null, source_url: null, status: "not_found" });
});
test("invented GSTIN and unsupported sources are rejected", () => {
  assert.throws(() => validateGstAnswer('{"gstin":"27ABCDE1234F1Z5","source_url":"https://suanpowerindustries.com/","status":"found"}', []));
  assert.throws(() => validateGstAnswer('{"gstin":null,"source_url":null,"status":"not_found","question":"Give GST?"}', []));
});
test("owner instructions are accepted separately with a bounded size", () => {
  assert.equal(bossAnalyzeInputSchema.parse({ query: "GST number", instructions: "Return once and stop." }).instructions, "Return once and stop.");
  assert.equal(bossAnalyzeInputSchema.parse({ query: "GST number" }).instructions, "");
  assert.equal(bossAnalyzeInputSchema.safeParse({ query: "GST number", instructions: "x".repeat(1501) }).success, false);
});
test("worker refuses requests exceeding seven seconds before network access", async () => {
  const child = fork(new URL("./provider-worker.mjs", import.meta.url), [], { stdio: ["ignore", "ignore", "ignore", "ipc"], env: {} });
  const done = new Promise(resolve => child.once("exit", resolve));
  child.send({ key: "unused", model: "unused", messages: [], timeoutMs: 7001 });
  assert.equal(await done, 1);
});
test("independent worker backup exits at ten seconds without any provider request", { timeout: 15000 }, async () => {
  const started = Date.now();
  const child = fork(new URL("./provider-worker.mjs", import.meta.url), [], { stdio: ["ignore", "ignore", "ignore", "ipc"], env: {} });
  try {
    const done = new Promise(resolve => child.once("exit", resolve));
    assert.equal(await done, 1); // No message sent, so no request can be constructed.
    assert.ok(Date.now() - started >= 9500);
    assert.ok(Date.now() - started < 14000);
  } finally { child.kill(); }
});
