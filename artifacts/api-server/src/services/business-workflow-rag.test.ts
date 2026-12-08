import assert from "node:assert/strict";
import test from "node:test";
import {
  formatWorkflowPolicyForPrompt,
  getBusinessWorkflowPolicyChunks,
  MIN_WORKFLOW_CHUNK_WORDS,
  retrieveBusinessWorkflowPolicies,
} from "./business-workflow-rag";

test("workflow corpus groups short statements into at least 25-word retrieval chunks", async () => {
  const chunks = await getBusinessWorkflowPolicyChunks();
  assert.equal(chunks.length, 36);
  assert.equal(new Set(chunks.map((chunk) => chunk.chunk_id)).size, 36);
  assert.ok(chunks.every((chunk) =>
    chunk.flow.trim().split(/\s+/u).length >= MIN_WORKFLOW_CHUNK_WORDS,
  ));
  assert.ok(chunks.every((chunk) =>
    chunk.document_type === "workflow_policy" &&
    chunk.index_group === "company_rag_workflow" &&
    chunk.company_fact_claims === false,
  ));
});

test("GST and bill questions retrieve relevant guidance locally", async () => {
  const chunks = await getBusinessWorkflowPolicyChunks();
  const results = await retrieveBusinessWorkflowPolicies(
    "Check GSTIN bill and daily cumulative clearance limits.",
    2,
    chunks,
  );
  assert.equal(results[0]?.chunk_id, "main-india-gst-bill-review");
  assert.match(results[0]?.flow ?? "", /strictly below INR 10,000/u);
  assert.match(formatWorkflowPolicyForPrompt(results), /^\[workflow_policy:/u);
  assert.ok(results.every((chunk) => chunk.company_fact_claims === false));
});

test("local review questions find the matching app workflow chunk", async () => {
  const chunks = await getBusinessWorkflowPolicyChunks();
  const results = await retrieveBusinessWorkflowPolicies(
    "How does local semantic retrieval compare workflow labels?",
    1,
    chunks,
  );
  assert.equal(results[0]?.chunk_id, "working-071-073");
  assert.match(results[0]?.flow ?? "", /retrieval compares the question/u);
});

test("unknown local searches return no policy instead of inventing evidence", async () => {
  const results = await retrieveBusinessWorkflowPolicies("quasar ceramics");
  assert.deepEqual(results, []);
});
