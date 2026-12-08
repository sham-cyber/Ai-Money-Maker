import assert from "node:assert/strict";
import test from "node:test";
import {
  isBusinessAIOperationActive,
  releaseBusinessAIOperation,
  tryAcquireBusinessAIOperation,
} from "./business-ai-operation-lock";

test("one owner cannot overlap RAG, Supervisor, and product-index operations", () => {
  assert.equal(tryAcquireBusinessAIOperation("owner-a"), true);
  assert.equal(isBusinessAIOperationActive("owner-a"), true);
  assert.equal(tryAcquireBusinessAIOperation("owner-a"), false);
  assert.equal(tryAcquireBusinessAIOperation("owner-b"), true);
  releaseBusinessAIOperation("owner-a");
  assert.equal(isBusinessAIOperationActive("owner-a"), false);
  assert.equal(tryAcquireBusinessAIOperation("owner-a"), true);
  releaseBusinessAIOperation("owner-a");
  releaseBusinessAIOperation("owner-b");
});
