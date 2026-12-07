import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { randomBytes, randomUUID, generateKeyPairSync, createSign } from "node:crypto";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import path from "node:path";
import { freshBoss, applyBossCommand, runBossClock, publicBossView, searchBoss, closeBossAi } from "./engine.ts";
import { bossCommandSchema, bossViewSchema } from "@workspace/aimm-staging-contracts";
import { createBossRepository } from "./repository.ts";
import { sealBossKey, openBossKey, hashBossPin, verifyBossPin } from "./vault.ts";
import { reserveBossRequest, callBossOnce, bossExecutionApproved } from "./provider.ts";
import { verifyOfflineBossToken } from "./auth-verify.ts";

const now = new Date("2026-12-05T04:30:00Z"); // 10:00 IST, Saturday.
const at = minutes => new Date(now.getTime() + minutes * 60000);
function command(state, action, payload, time = now) {
  applyBossCommand(state, bossCommandSchema.parse({ action, payload }), time);
}
function manager(state, role = "sales", consent = true) {
  command(state, "manager_save", { name: `Synthetic ${role}`, role, consent });
  return state.managers.find(m => m.role === role);
}
function record(state, role = "sales", date = "2026-12-05", reviewed = true, text = "Sales orders increased to ten after quote follow-ups.") {
  command(state, "record_save", { title: "Synthetic business source", text, role, date, reviewed,
    classification: "business_record", notPolicyOrTraining: true });
  return state.records.at(-1);
}
test("private schemas reject arbitrary owner IDs, invalid dates and policy ingestion", () => {
  assert.equal(bossCommandSchema.safeParse({ action: "tick", payload: {}, ownerId: "another-owner" }).success, false);
  assert.equal(bossCommandSchema.safeParse({ action: "record_save", payload: {
    title: "Product rules", text: "Do not index", date: "2026-12-05", role: "sales",
    reviewed: true, classification: "policy", notPolicyOrTraining: false,
  } }).success, false);
  assert.equal(bossCommandSchema.safeParse({ action: "report_save", payload: {
    managerId: randomUUID(), date: "2026-02-31", text: "Invalid date", reviewed: true,
  } }).success, false);
});
test("10:00 creates five drafts once; missing report gets one reminder after confirmed delivery plus 15m", () => {
  const s = freshBoss(); s.settings.schedulingEnabled = true;
  for (const role of ["finance", "sales", "hr", "production", "marketing"]) manager(s, role);
  runBossClock(s, now); runBossClock(s, now);
  assert.equal(s.actions.length, 5); assert.ok(s.actions.every(a => a.status === "draft"));
  const missing = s.managers.find(m => m.role === "sales");
  const request = s.actions.find(a => a.managerId === missing.id);
  command(s, "action_approve", { id: request.id });
  command(s, "action_delivery", { id: request.id, confirmedManually: true });
  for (const m of s.managers.filter(m => m.id !== missing.id))
    command(s, "report_save", { managerId: m.id, date: "2026-12-05", text: "Synthetic report received", reviewed: true });
  runBossClock(s, at(14)); assert.equal(s.actions.length, 5);
  runBossClock(s, at(15)); runBossClock(s, at(15));
  assert.equal(s.actions.filter(a => a.kind === "reminder").length, 1);
  command(s, "report_save", { managerId: missing.id, date: "2026-12-05", text: "Report now supplied", reviewed: true }, at(16));
  assert.equal(s.actions.find(a => a.kind === "reminder").status, "cancelled");
});
test("unknown delivery, opt-out and late starts never create unsanctioned sends", () => {
  const s = freshBoss(); s.settings.schedulingEnabled = true;
  manager(s, "sales", false); runBossClock(s, now); assert.equal(s.actions.length, 0);
  manager(s, "finance"); runBossClock(s, at(1)); assert.equal(s.actions.length, 0);
  runBossClock(s, now); runBossClock(s, at(15));
  assert.equal(s.actions.length, 1); // Draft is not a confirmed delivery.
  assert.throws(() => command(s, "action_delivery", { id: s.actions[0].id, confirmedManually: true }), /approved/);
});
test("sales watches pace at two hours, suppress unresolved duplicates and recover using Sales evidence", () => {
  const s = freshBoss(); s.settings.schedulingEnabled = true;
  const m = manager(s);
  command(s, "watch_start", { managerId: m.id, issue: "Orders below target", target: 10, unit: "orders",
    endsAt: "2026-12-05T12:30:00Z", delegationApproved: true });
  runBossClock(s, at(119)); assert.equal(s.actions.length, 0);
  runBossClock(s, at(120)); assert.equal(s.actions.length, 1);
  runBossClock(s, at(240)); assert.equal(s.actions.length, 1);
  const wrongSource = record(s, "finance");
  assert.throws(() => command(s, "watch_update", { id: s.watches[0].id, value: 10, sourceId: wrongSource.id }, at(240)), /Sales/);
  const source = record(s);
  command(s, "watch_update", { id: s.watches[0].id, value: 10, sourceId: source.id }, at(240));
  assert.equal(s.watches[0].status, "recovered");
  assert.equal(s.actions[0].status, "cancelled");
  runBossClock(s, at(360)); assert.equal(s.actions.length, 1);
});
test("emergency stop disables scheduling, cancels drafts and stops watches", () => {
  const s = freshBoss(); s.settings.schedulingEnabled = true; const m = manager(s);
  runBossClock(s, now);
  command(s, "watch_start", { managerId: m.id, issue: "Test issue", target: 10, unit: "orders",
    endsAt: "2026-12-05T12:30:00Z", delegationApproved: true });
  command(s, "stop", {});
  assert.equal(s.settings.schedulingEnabled, false);
  assert.ok(s.actions.every(a => a.status === "cancelled"));
  assert.equal(s.watches[0].status, "stopped");
});
test("loss briefs need reviewed complete same-day evidence; no-loss does not escalate", () => {
  const s = freshBoss(), m = manager(s, "finance"), source = record(s, "finance");
  const finance = { date: "2026-12-05", revenueMinor: 10000000, costsMinor: 9000000,
    currency: "INR", reviewed: true, costsComplete: true, sourceIds: [source.id] };
  command(s, "finance_save", finance);
  const brief = { financeId: s.finances[0].id, causes: "Reported cost increase",
    recoveryOptions: "Review quotes; estimate impact before action.", managerId: m.id,
    deadline: "2026-12-05T12:30:00Z", decisionRequested: "Owner to review options, no spend authorized." };
  assert.throws(() => command(s, "brief_save", brief), /negative-profit/);
  command(s, "finance_save", { ...finance, costsMinor: 11000000 });
  command(s, "brief_save", { ...brief, financeId: s.finances[1].id });
  assert.equal(s.briefs[0].lossMinor, 1000000);
  command(s, "brief_submit", { id: s.briefs[0].id });
  command(s, "brief_decide", { id: s.briefs[0].id, decision: "Request more evidence before spending." });
  assert.equal(s.briefs[0].status, "decided");
  assert.throws(() => command(s, "record_delete", { id: source.id }), /Referenced/);
  assert.throws(() => command(s, "finance_save", { ...finance, date: "2026-12-04" }), /reporting date/);
});
test("retrieval includes reviewed records/latest reports only and never a policy file", () => {
  const s = freshBoss(), m = manager(s);
  record(s, "sales", "2026-12-05", false, "Unreviewed secret quote");
  record(s, "sales", "2026-12-05", true, "Reviewed sales quote requires follow-up.");
  command(s, "report_save", { managerId: m.id, date: "2026-12-05", text: "Obsolete report sales are zero", reviewed: true });
  command(s, "report_save", { managerId: m.id, date: "2026-12-05", text: "Current report sales are ten", reviewed: true });
  const hits = searchBoss(s, "sales quote");
  assert.ok(hits.length > 0);
  assert.ok(hits.every(h => !h.text.includes("Unreviewed") && !h.text.includes("Obsolete")));
  assert.equal(searchBoss(s, "impossible_missing_knowledge").length, 0);
});
test("atomic private repository isolates owners, persists writes and rolls back failures", async () => {
  await mkdir(path.resolve(import.meta.dirname, "../../../../.local"), { recursive: true });
  const directory = await mkdtemp(path.resolve(import.meta.dirname, "../../../../.local/boss-unit-"));
  let client = new PGlite(directory);
  const repository = createBossRepository(client);
  try {
    await repository.withBoss("synthetic-owner-a", s => { record(s); });
    assert.equal(await repository.withBoss("synthetic-owner-b", s => s.records.length), 0);
    assert.equal(await createBossRepository(client).withBoss("synthetic-owner-a", s => s.records.length), 1);
    await assert.rejects(() => repository.withBoss("synthetic-owner-a", s => { s.settings.businessName = "Must roll back"; throw new Error("intentional"); }));
    assert.equal(await repository.withBoss("synthetic-owner-a", s => s.settings.businessName), "My business");
    await assert.rejects(() => repository.withBoss("staging-owner", () => null), /Real authenticated/);
    await client.close(); client = new PGlite(directory);
    assert.equal(await createBossRepository(client).withBoss("synthetic-owner-a", s => s.records.length), 1);
  } finally { await client.close(); await rm(directory, { recursive: true, force: true }); }
});
test("encrypted vault and salted PIN checks never expose saved values in public views", async () => {
  const key = randomBytes(32), synthetic = "synthetic-not-a-provider-credential";
  const sealed = sealBossKey(synthetic, key);
  assert.notEqual(sealed, synthetic); assert.equal(openBossKey(sealed, key), synthetic);
  assert.throws(() => openBossKey(sealed, randomBytes(32)));
  const hashed = await hashBossPin("6248");
  assert.equal(await verifyBossPin("6248", hashed), true);
  assert.equal(await verifyBossPin("6249", hashed), false);
  const s = freshBoss(); s.vault = { cipher: sealed, pinHash: hashed, model: "synthetic/test-model" };
  const view = publicBossView(s);
  assert.equal(JSON.stringify(view).includes(sealed), false); assert.equal(JSON.stringify(view).includes(hashed), false);
  assert.equal(bossViewSchema.safeParse(view).success, true);
});
test("AI reservation enforces key, window, five/hour and dated daily cap; global OFF never calls a provider", async () => {
  const s = freshBoss(), time = now.getTime();
  assert.throws(() => reserveBossRequest(s, time), /missing/);
  s.vault = { cipher: "synthetic", pinHash: "synthetic", model: "synthetic/model" };
  s.aiState.startedAt = time; s.aiState.enabledUntil = time + 120000;
  assert.throws(() => reserveBossRequest(s, time), /budget/);
  s.settings.dailyAiRequestCap = 10;
  for (let i = 0; i < 5; i++) reserveBossRequest(s, time);
  assert.throws(() => reserveBossRequest(s, time), /Five/);
  s.aiState.requests = []; s.settings.dailyAiRequestCap = 1;
  reserveBossRequest(s, time); assert.throws(() => reserveBossRequest(s, time), /budget/);
  assert.throws(() => reserveBossRequest(s, time + 120001), /expired/);
  closeBossAi(s, time + 120001); assert.equal(s.aiState.enabledUntil, 0);
  assert.equal(bossExecutionApproved, false);
  await assert.rejects(() => callBossOnce("synthetic-owner", { key: "never-used", model: "never-used",
    mode: "core", question: "Do not call", sources: [], timeoutMs: 1 }), /OFF/);
});
test("offline authentication validates signed Clerk-shaped claims and rejects tampering, wrong origin and stale metadata", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const origin = "https://private-staging.example.invalid", issuer = "https://synthetic.clerk.accounts.dev";
  const seconds = Math.floor(Date.now() / 1000);
  const doc = { issuer, refreshedAt: Date.now(), keys: [{ kid: "test", pem: publicKey.export({ type: "spki", format: "pem" }) }] };
  function token(claims = {}) {
    const input = [Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test" })).toString("base64url"),
      Buffer.from(JSON.stringify({ iss: issuer, sub: "synthetic-owner-a", sid: "sess_synthetic",
        azp: origin, iat: seconds, nbf: seconds - 1, exp: seconds + 60, ...claims })).toString("base64url")].join(".");
    return `${input}.${createSign("RSA-SHA256").update(input).sign(privateKey).toString("base64url")}`;
  }
  assert.equal(await verifyOfflineBossToken(token(), origin, doc), "synthetic-owner-a");
  assert.equal(await verifyOfflineBossToken(token({ azp: "https://evil.invalid" }), origin, doc), null);
  assert.equal(await verifyOfflineBossToken(token({ exp: seconds - 10 }), origin, doc), null);
  assert.equal(await verifyOfflineBossToken(token({ iss: "https://evil.invalid" }), origin, doc), null);
  assert.equal(await verifyOfflineBossToken(token().slice(0, -20) + "tampered", origin, doc), null);
  assert.equal(await verifyOfflineBossToken(token(), origin, { ...doc, refreshedAt: Date.now() - 86400001 }), null);
});
test("dated AI budget resets at IST midnight, not 24 hours after the request", () => {
  const s = freshBoss(), before = Date.parse("2026-12-05T18:29:59Z"), after = Date.parse("2026-12-05T18:30:01Z");
  s.vault = { cipher: "synthetic", pinHash: "synthetic", model: "synthetic/model" };
  s.settings.dailyAiRequestCap = 1; s.aiState.startedAt = before; s.aiState.enabledUntil = before + 120000;
  reserveBossRequest(s, before);
  assert.throws(() => reserveBossRequest(s, before + 1), /budget/);
  reserveBossRequest(s, after);
  assert.equal(s.aiState.requests.length, 2);
});
test("disabled-day clock still expires a watch and cancels a pending checkpoint", () => {
  const s = freshBoss(); s.settings.schedulingEnabled = true; const m = manager(s);
  command(s, "watch_start", { managerId: m.id, issue: "Synthetic", target: 10, unit: "orders",
    endsAt: "2026-12-05T12:30:00Z", delegationApproved: true });
  runBossClock(s, at(120)); assert.equal(s.actions.length, 1);
  s.settings.schedulingEnabled = false;
  runBossClock(s, at(481));
  assert.equal(s.watches[0].status, "expired"); assert.equal(s.actions[0].status, "cancelled");
});
