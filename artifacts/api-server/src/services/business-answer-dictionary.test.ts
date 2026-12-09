import assert from "node:assert/strict";
import test from "node:test";
import { BusinessAnswerFeedbackInput } from "@workspace/api-zod";
import {
  buildBusinessAnswerRequestHash,
  calculateBusinessAnswerByteSavings,
  hashBusinessAnswer,
} from "./business-answer-dictionary";

const baseInput: Parameters<typeof buildBusinessAnswerRequestHash>[0] = {
  ownerId: "owner-a",
  question: "What is the GST process?",
  workflowChunks: [{
    chunk_id: "gst-check",
    page: "GST check",
    source_refs: ["src-a"],
    owner_questions: ["What is checked?"],
    flow: "Check the source and preserve unknown values.",
    document_type: "workflow_policy" as const,
    index_group: "company_rag_workflow",
    company_fact_claims: false,
  }],
  ownerQaChunks: [{
    id: 1,
    question: "How do I review?",
    answer: "Compare with the source.",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  }],
  products: [{
    id: 2,
    name: "Printed tape",
    category: "Packaging",
    spec: "48 mm",
    material: "BOPP",
    price: "₹10",
    notes: "Sample product",
  }],
};

test("answer request hash is stable for normalized question whitespace", () => {
  assert.equal(
    buildBusinessAnswerRequestHash(baseInput),
    buildBusinessAnswerRequestHash({
      ...baseInput,
      question: "  What is the GST   process? ",
    }),
  );
});

test("answer request hash is isolated by owner and current source content", () => {
  const original = buildBusinessAnswerRequestHash(baseInput);
  assert.notEqual(
    original,
    buildBusinessAnswerRequestHash({ ...baseInput, ownerId: "owner-b" }),
  );
  assert.notEqual(
    original,
    buildBusinessAnswerRequestHash({
      ...baseInput,
      products: [{ ...baseInput.products[0]!, price: "₹12" }],
    }),
  );
  assert.notEqual(
    original,
    buildBusinessAnswerRequestHash({
      ...baseInput,
      ownerQaChunks: [{ ...baseInput.ownerQaChunks[0]!, answer: "Use a new source." }],
    }),
  );
});

test("answer hash is stable for canonical Unicode text", () => {
  assert.equal(hashBusinessAnswer(" Approved "), hashBusinessAnswer("Approved"));
});

test("code reuse compares UTF-8 answer bytes with the numeric DP code", () => {
  const savings = calculateBusinessAnswerByteSavings("जीएसटी approved", 12);
  assert.equal(savings.fixedAnswerBytes, Buffer.byteLength("जीएसटी approved", "utf8"));
  assert.equal(savings.dpCodeBytes, 2);
  assert.equal(
    savings.answerBytesSaved,
    Buffer.byteLength("जीएसटी approved", "utf8") - 2,
  );
});

test("answer feedback accepts only the owner's OK or Not OK choices", () => {
  assert.equal(BusinessAnswerFeedbackInput.safeParse({ feedback: "ok" }).success, true);
  assert.equal(BusinessAnswerFeedbackInput.safeParse({ feedback: "not_ok" }).success, true);
  assert.equal(BusinessAnswerFeedbackInput.safeParse({ feedback: "maybe" }).success, false);
  assert.equal(BusinessAnswerFeedbackInput.safeParse({ feedback: "ok", ownerId: "forged" }).success, false);
});
