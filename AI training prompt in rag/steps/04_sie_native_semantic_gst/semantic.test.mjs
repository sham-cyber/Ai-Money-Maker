import test from "node:test";
import assert from "node:assert/strict";
import { cosine, gstCandidates, lexicalRank, rankEmbeddings, rankRerank } from "../../../artifacts/aimm-staging-api-server/src/boss/sie-native-rag-core.mjs";

test("embedding cosine ranks matching evidence first", () => {
  assert.deepEqual(rankEmbeddings([[1, 0], [0.9, 0.1], [0, 1]], ["q", "gst", "finance"])[0].id, "gst");
});
test("cosine rejects dimension mismatch", () => {
  assert.throws(() => cosine([1], [1, 2]));
});
test("reranker output is validated and sorted by rank", () => {
  assert.deepEqual(rankRerank([{ item_id: "b", rank: 1, score: 0.2 }, { item_id: "a", rank: 0, score: 0.9 }], ["a", "b"])[0].id, "a");
  assert.throws(() => rankRerank([{ item_id: "unknown", rank: 0, score: 1 }], ["a"]));
});
test("lexical baseline uses the exact same query and documents", () => {
  const rows = lexicalRank("GSTIN GST Suan Power", [
    { id: "finance", text: "No profit loss data." },
    { id: "gst", text: "GST invoices advertised; no GSTIN located." },
  ]);
  assert.equal(rows[0].id, "gst");
});
test("extractor candidates must be exact GSTIN strings present in cited source", () => {
  const source = [{ id: "gst", text: "GSTIN: 27ABCDE1234F1Z5" }];
  assert.equal(gstCandidates({ items: [{ entities: [{ label: "GSTIN", text: "27ABCDE1234F1Z5", score: 0.9 }] }] }, source)[0].sourceSupported, true);
  assert.equal(gstCandidates({ items: [{ entities: [{ label: "GSTIN", text: "27AAAAA1234A1Z1", score: 0.9 }] }] }, source)[0].sourceSupported, false);
});
