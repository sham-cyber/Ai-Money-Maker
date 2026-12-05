import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile, mkdtemp } from "node:fs/promises";
import path from "node:path";

async function moduleFrom(file) {
  const source = (await build({
    entryPoints: [file], bundle: true, write: false, format: "esm", platform: "node",
  })).outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
}
const base = "http://127.0.0.1:22870/aimm-staging/api/staging/fraudguard";

test("receiver allowlist normalizes slashes and rejects redirects, credentials and wrong paths", async () => {
  const { inspectReceiverTarget, APPROVED_HOST } = await moduleFrom("server/fraudguard-config.ts");
  for (const suffix of ["", "/", "/api/v2/anomalies", "/api/v2/anomalies/"]) {
    assert.equal(inspectReceiverTarget(`https://${APPROVED_HOST}${suffix}`).baseUrl, `https://${APPROVED_HOST}`);
  }
  for (const input of [
    `http://${APPROVED_HOST}`, "https://127.0.0.1",
    `https://${APPROVED_HOST}.evil.invalid`, `https://${APPROVED_HOST}:444`,
    `https://sentinel-user:sentinel-password@${APPROVED_HOST}/`,
    `https://${APPROVED_HOST}/?key=sentinel-key`, `https://${APPROVED_HOST}/#sentinel`,
    `https://${APPROVED_HOST}/api/v2/events`, `https://${APPROVED_HOST}/api//v2/anomalies`,
    `https://${APPROVED_HOST}/api/v2/../v2/anomalies`,
    `https://${APPROVED_HOST}/api/v2/%61nomalies`,
  ]) {
    const result = inspectReceiverTarget(input);
    assert.equal(result.baseUrl, null, input);
    assert.equal(JSON.stringify(result).includes("sentinel"), false);
  }
});

test("shared Main credentials are ignored and staging values are never serialized", async () => {
  const { localReadiness } = await moduleFrom("server/fraudguard-config.ts");
  const sharedOnly = localReadiness({
    FRAUDGUARD_ENABLED: "true", FRAUDGUARD_CLIENT_KEY: "shared-sentinel",
    FRAUDGUARD_PROFILE_HMAC_KEY: "shared-hmac-sentinel",
  });
  assert.ok(sharedOnly.credentials.every(c => !c.present));
  const configured = localReadiness({
    STAGING_FRAUDGUARD_RECEIVER_URL: "https://bifrost-fraud-detection-plugin.replit.app/",
    STAGING_FRAUDGUARD_CLIENT_KEY: "stage-sender-sentinel",
    STAGING_FRAUDGUARD_PROFILE_HMAC_KEY: "stage-hmac-sentinel",
    FRAUDGUARD_ENABLED: "true",
  });
  assert.ok(configured.credentials.every(c => c.present && !c.verified));
  assert.equal(configured.initialized, false);
  assert.equal(configured.canContactReceiver, false);
  assert.equal(configured.canSend, false);
  assert.equal(JSON.stringify(configured).includes("sentinel"), false);
  const launcher = await readFile("server/launch.mjs", "utf8");
  assert.equal(/process\.env\.FRAUDGUARD_(CLIENT_KEY|PROFILE_HMAC_KEY|RECEIVER_URL)/.test(launcher), false);
});

test("offline primary, backup, single-use, daily cap and calendar boundaries pass", async () => {
  const { makeOfflineProof } = await moduleFrom("server/fraudguard-offline.ts");
  const report = await makeOfflineProof();
  assert.equal(report.passed, true);
  assert.equal(report.checks.length, 10);
  assert.equal(report.receiverRequests, 0);
  assert.equal(report.providerCalls, 0);
  assert.equal(report.fixtureOnly, true);
});

test("operator ledger persists consumed permissions and prevents concurrent reuse without network", async () => {
  const { consumePermission, pinnedHttpsRequest } = await moduleFrom("server/fraudguard-operator.ts");
  const dir = await mkdtemp(path.resolve("../../.local/aimm-operator-test-"));
  const now = Date.parse("2026-12-05T04:00:00Z");
  const approval = "offline-operator-permission-1";
  const claims = await Promise.allSettled([
    consumePermission(dir, approval, true, now),
    consumePermission(dir, approval, true, now),
  ]);
  assert.equal(claims.filter(c => c.status === "fulfilled").length, 1);
  const ledger = JSON.parse(await readFile(path.join(dir, "operator-ledger.json"), "utf8"));
  assert.equal(ledger.attempts, 1);
  assert.equal(ledger.events, 1);
  // A new imported instance reads the file, not an in-memory allowance.
  await assert.rejects(consumePermission(dir, approval, true, now + 86400000), /consumed/);
  await assert.rejects(consumePermission(dir, "offline-operator-permission-2", true, now + 1), /paced/);
  await assert.rejects(consumePermission(dir, "short", true, now), /identifier/);
  assert.throws(() => pinnedHttpsRequest("https://external.invalid/api/v2/healthz", "GET", null), /Unapproved/);
  assert.throws(() => pinnedHttpsRequest("https://bifrost-fraud-detection-plugin.replit.app/api/v2/events", "POST", null), /Unapproved/);
});

test("running local preparation routes cannot become a health proxy or sender", async () => {
  const readiness = await (await fetch(base)).json();
  assert.equal(readiness.mode, "preparation_only");
  assert.equal(readiness.initialized, false);
  assert.equal(readiness.canContactReceiver, false);
  assert.equal(readiness.canSend, false);
  const response = await fetch(`${base}/offline-proof`, { method: "POST" });
  assert.equal(response.status, 200, await response.clone().text());
  const report = await response.json();
  assert.equal(report.passed, true);
  assert.equal(report.receiverRequests, 0);
  assert.equal(report.providerCalls, 0);
  const reloaded = await (await fetch(base)).json();
  assert.deepEqual(reloaded.lastProof, report);
  const override = await fetch(`${base}/offline-proof`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ receiverUrl: "https://external.invalid", send: true }),
  });
  assert.equal(override.status, 400);
  for (const method of ["GET", "POST"]) {
    for (const path of ["/send", "/health", "/approve"]) {
      const blocked = await fetch(`${base}${path}`, { method });
      assert.equal(blocked.status, 423, `${method} ${path}`);
    }
  }
});
