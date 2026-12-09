import { createHash } from "node:crypto";
import type { BusinessWorkflowPolicyChunk } from "./business-workflow-rag";
import type { OwnerQaChunk } from "./business-qa-rag";
import type { BusinessProductRecord } from "./business-products";
import { buildBusinessProductChunk } from "./business-products";

export const BUSINESS_FIXED_ANSWER =
  "No exact saved answer is available for this question and current information. Please review the source before deciding.";

export function buildBusinessAnswerRequestHash(input: {
  ownerId: string;
  question: string;
  workflowChunks: BusinessWorkflowPolicyChunk[];
  ownerQaChunks: OwnerQaChunk[];
  products: BusinessProductRecord[];
}): string {
  const question = input.question
    .normalize("NFKC")
    .replace(/\s+/gu, " ")
    .trim()
    .toLocaleLowerCase("en-US");
  const sources = {
    workflows: input.workflowChunks
      .map((chunk) => ({
        id: chunk.chunk_id,
        text: [
          chunk.page,
          chunk.source_refs.join(", "),
          chunk.owner_questions.join("; "),
          chunk.flow,
        ].join("\n"),
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    ownerQa: input.ownerQaChunks
      .map((chunk) => ({
        id: chunk.id,
        question: chunk.question,
        answer: chunk.answer,
      }))
      .sort((left, right) => left.id - right.id),
    products: input.products
      .map((product) => ({
        id: product.id,
        text: buildBusinessProductChunk(product),
      }))
      .sort((left, right) => left.id - right.id),
  };

  return createHash("sha256")
    .update(JSON.stringify({
      version: 1,
      ownerId: input.ownerId,
      question,
      sources,
    }))
    .digest("hex");
}

export function hashBusinessAnswer(answer: string): string {
  return createHash("sha256")
    .update(answer.normalize("NFKC").trim())
    .digest("hex");
}

export function countBusinessAnswerWords(answer: string): number {
  return answer.trim().split(/\s+/u).filter(Boolean).length;
}

export function calculateBusinessAnswerByteSavings(answer: string, answerCode: number): {
  fixedAnswerBytes: number;
  dpCodeBytes: number;
  answerBytesSaved: number;
} {
  const fixedAnswerBytes = Buffer.byteLength(answer, "utf8");
  const dpCodeBytes = Buffer.byteLength(String(answerCode), "utf8");
  return {
    fixedAnswerBytes,
    dpCodeBytes,
    answerBytesSaved: Math.max(0, fixedAnswerBytes - dpCodeBytes),
  };
}
