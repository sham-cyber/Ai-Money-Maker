import { test } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { freshBoss, publicBossView, searchBoss } from "./engine.ts";
import { createIntake, completeIntake, stopIntakeRows, websiteGeneration, stopWebsiteLookup, lookupWebsite } from "./website-intake.ts";
import { bossIntakeInputSchema, bossViewSchema } from "@workspace/aimm-staging-contracts";
import { exactWebsite, publicAddress, validGstin, pageBrief } from "./website-worker.mjs";
import { PGlite } from "@electric-sql/pglite";
import { createBossRepository } from "./repository.ts";

// Synthetic format/checksum fixture only; never a real-company registration claim.
const fixtureGst = "27AAPFU0939F1ZV";
const now = new Date("2026-12-05T09:00:00Z");
const input = { mode: "search", department: "finance", question: "Find GST number", url: "https://example.com/contact" };
test("only explicit public HTTPS pages qualify; private DNS answers are blocked", () => {
  for (const url of ["http://example.com","https://user:pass@example.com","https://127.0.0.1","https://2130706433",
    "https://[::1]","https://localhost","https://example.com:8443","https://example.com/?token=secret","https://example.com/#section"])
    assert.throws(() => exactWebsite(url));
  assert.equal(exactWebsite(input.url).href, input.url);
  for (const address of ["127.0.0.1","10.0.0.1","169.254.169.254","172.16.0.1","192.168.1.1",
    "100.64.0.1","198.18.0.1","224.0.0.1","::1","2001:db8::1"]) assert.equal(publicAddress(address), false);
  assert.equal(publicAddress("8.8.8.8"), true);
});
test("GST extraction is source-backed and checksum checked; scripts are not evidence", () => {
  assert.equal(validGstin(fixtureGst), true);
  const result = pageBrief(`<p>GSTIN: ${fixtureGst}</p><script>GSTIN: 27ABCDE1234F1Z5</script>`, "GST number", "finance");
  assert.equal(result.gstin, fixtureGst); assert.equal(result.candidates.length, 1);
  assert.ok(result.sourceExcerpt.includes(fixtureGst));
  assert.equal(result.status, "source_unverified");
  assert.equal(pageBrief("<p>GST invoices available</p>", "GST number", "finance").gstin, null);
});
test("question/department control the brief; no links are followed by parsing", () => {
  const result = pageBrief("<p>Packaging machine manufacturing and materials.</p><p>Hiring staff this month.</p><a href='https://other.example/'>External link</a>",
    "production machines", "production");
  assert.match(result.brief, /manufacturing/); assert.doesNotMatch(result.brief, /Hiring/);
});
test("manual and website rows fill only their selected department as unreviewed evidence", () => {
  const state = freshBoss();
  createIntake(state, { mode: "manual", department: "hr", question: "Staff availability",
    text: "Owner-supplied staffing note", gstin: "", url: "" }, now);
  const id = createIntake(state, input, now);
  completeIntake(state, id, { ...pageBrief(`<p>GSTIN ${fixtureGst}</p>`, input.question, "finance") }, now);
  assert.equal(state.intakes[0].department, "hr"); assert.equal(state.intakes[1].department, "finance");
  assert.equal(state.records.length, 2); assert.equal(state.records[1].reviewed, false);
  assert.equal(searchBoss(state, fixtureGst).length, 0); // A draft cannot silently become trusted RAG.
  assert.equal(state.finances.length, 0); assert.equal(state.analyses.length, 0);
  assert.equal(state.aiState.requests.length, 0);
  assert.equal(bossViewSchema.parse(publicBossView(state)).intakes.length, 2);
});
test("stop invalidates late results; expired/cancelled checks make no worker request", async () => {
  const state = freshBoss(), id = createIntake(state, input, now);
  stopIntakeRows(state);
  assert.equal(completeIntake(state, id, { status: "failed", note: "late" }, now), false);
  assert.equal(state.records.length, 0);
  const epoch = websiteGeneration("test-owner"); stopWebsiteLookup("test-owner");
  await assert.rejects(lookupWebsite("test-owner", input, epoch), /stopped before/);
  await assert.rejects(lookupWebsite("expired-owner", input, websiteGeneration("expired-owner"), Date.now() - 1), /deadline/);
});
test("website requests are bounded; schemas reject arbitrary owner identity", () => {
  const state = freshBoss();
  createIntake(state, input, now);
  assert.throws(() => createIntake(state, input, now), /pending/);
  stopIntakeRows(state);
  for (let i = 0; i < 2; i++) { createIntake(state, input, now); stopIntakeRows(state); }
  assert.throws(() => createIntake(state, input, now), /Three/);
  assert.equal(bossIntakeInputSchema.safeParse({ ...input, ownerId: "another-owner" }).success, false);
});
test("department rows persist and remain private to their owner", async () => {
  const db = new PGlite();
  try {
    const repository = createBossRepository(db);
    await repository.withBoss("owner-one", state => createIntake(state, {
      mode: "manual", department: "finance", question: "GST", text: "Private manually supplied note", gstin: "", url: "",
    }, now));
    assert.equal(await repository.withBoss("owner-one", state => state.intakes.length), 1);
    assert.equal(await repository.withBoss("owner-two", state => state.intakes.length), 0);
  } finally { await db.close(); }
});
test("website worker independently stops at ten seconds without a request", { timeout: 15000 }, async () => {
  const started = Date.now(), child = fork(new URL("./website-worker.mjs", import.meta.url), [], {
    env: {}, stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  try {
    assert.equal(await new Promise(resolve => child.once("exit", resolve)), 1);
    assert.ok(Date.now() - started >= 9500 && Date.now() - started < 14000);
  } finally { child.kill(); }
});
test("parent cancels a stalled worker at seven seconds without network access", { timeout: 11000 }, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "aimm-web-guard-"));
  const previous = process.env.AIMM_BOSS_DATA_DIR;
  try {
    // Local IPC-only fixture; deliberately incapable of making a web request.
    await writeFile(path.join(directory, "website-worker.mjs"), "process.on('message', () => {});");
    process.env.AIMM_BOSS_DATA_DIR = directory;
    const started = Date.now();
    await assert.rejects(lookupWebsite("stalled-offline-owner", input), /deadline reached/);
    assert.ok(Date.now() - started >= 6500 && Date.now() - started < 10000);
  } finally {
    if (previous === undefined) delete process.env.AIMM_BOSS_DATA_DIR;
    else process.env.AIMM_BOSS_DATA_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
