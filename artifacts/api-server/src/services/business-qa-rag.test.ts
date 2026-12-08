import assert from "node:assert/strict";
import test from "node:test";
import { BusinessQaChunkInput } from "@workspace/api-zod";
import {
  formatOwnerQaChunks,
  retrieveOwnerQaChunks,
  type OwnerQaChunk,
} from "./business-qa-rag";

const entries: OwnerQaChunk[] = [
  {
    id: 12,
    question: "How is GSTIN checked?",
    answer: "Use an approved official source.",
    createdAt: new Date("2026-12-08T04:00:00Z"),
  },
  {
    id: 13,
    question: "What does Supervisor do?",
    answer: "It reviews reports and recommends.",
    createdAt: new Date("2026-12-08T04:01:00Z"),
  },
];

test("private owner Q&A retrieval ranks matching entries locally", () => {
  const matches = retrieveOwnerQaChunks("GSTIN official source", entries, 2);
  assert.equal(matches[0]?.id, 12);
  assert.match(formatOwnerQaChunks(matches), /^Owner-approved Q&A guidance/u);
});

test("owner Q&A retrieval returns no entry for unrelated text", () => {
  assert.deepEqual(retrieveOwnerQaChunks("quasar ceramics", entries), []);
});

test("saving Q&A requires explicit approval and a complete 100-character limit", () => {
  const valid = BusinessQaChunkInput.safeParse({
    question: "GST?",
    answer: "Unknown",
    confirmApproved: true,
  });
  assert.equal(valid.success, true);

  const missingApproval = BusinessQaChunkInput.safeParse({
    question: "GST?",
    answer: "Unknown",
  });
  assert.equal(missingApproval.success, false);

  const tooLong = BusinessQaChunkInput.safeParse({
    question: "What is " + "x".repeat(85) + "?",
    answer: "Unknown",
    confirmApproved: true,
  });
  assert.equal(tooLong.success, false);
});
