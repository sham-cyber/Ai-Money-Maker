import { test } from "node:test";
import assert from "node:assert/strict";
import { validateBrief } from "./run-once.mjs";
const sources = [{ id: "source", text: "Packaging offerings. GSTIN and financial accounts are unknown." }];
const answer = {
  company: "Suan Power Industries", website: "https://suanpowerindustries.com",
  gstin: null, financial_status: "unknown", evidence_ids: ["source"],
  brief: "Public sources describe packaging; financial condition remains unknown [source].",
};
test("unknown financial/GST data can remain explicitly unknown", () =>
  assert.equal(validateBrief(JSON.stringify(answer), sources).gstin, null));
test("a GSTIN absent from the sources is rejected", () =>
  assert.throws(() => validateBrief(JSON.stringify({ ...answer, gstin: "27AAPFU0939F1ZV" }), sources)));
test("a brief over 250 words is rejected without retry", () =>
  assert.throws(() => validateBrief(JSON.stringify({ ...answer, brief: "word ".repeat(251) }), sources)));
test("invented source IDs are rejected", () =>
  assert.throws(() => validateBrief(JSON.stringify({ ...answer, evidence_ids: ["invented"] }), sources)));
