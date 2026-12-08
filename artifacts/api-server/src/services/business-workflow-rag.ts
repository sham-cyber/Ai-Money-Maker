import { readFile } from "node:fs/promises";
import path from "node:path";

export type BusinessWorkflowPolicyChunk = {
  chunk_id: string;
  document_type: "workflow_policy";
  index_group: "company_rag_workflow";
  page: string;
  routes?: string[];
  owner_questions: string[];
  flow: string;
  prompt_context?: string;
  source_refs: string[];
  company_fact_claims: false;
  implementation_status?: string;
};

export const MIN_WORKFLOW_CHUNK_WORDS = 25;

export class BusinessWorkflowRAGError extends Error {
  constructor(
    readonly kind: "invalid_output",
    message: string,
  ) {
    super(message);
    this.name = "BusinessWorkflowRAGError";
  }
}

let chunksPromise: Promise<BusinessWorkflowPolicyChunk[]> | undefined;

async function readChunkFiles(): Promise<string[]> {
  const fileNames = [
    "business-flow-chunks.jsonl",
    "business-flow-100-chunks.jsonl",
  ];
  const roots = [
    path.resolve(process.cwd(), "artifacts/invoice-followup/rag"),
    path.resolve(import.meta.dirname, "../../invoice-followup/rag"),
    path.resolve(import.meta.dirname, "../../../invoice-followup/rag"),
  ];
  for (const root of roots) {
    try {
      return await Promise.all(
        fileNames.map((fileName) => readFile(path.join(root, fileName), "utf8")),
      );
    } catch (error) {
      if (
        typeof error !== "object" ||
        error === null ||
        !("code" in error) ||
        error.code !== "ENOENT"
      ) {
        throw error;
      }
    }
  }
  throw new Error("Main business workflow RAG files were not found.");
}

async function loadChunks(): Promise<BusinessWorkflowPolicyChunk[]> {
  const files = await readChunkFiles();
  const sourceRows = files.flatMap((text) =>
    text
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as BusinessWorkflowPolicyChunk),
  );
  const compactRows = sourceRows
    .filter((row) => /^working-\d{3}$/u.test(row.chunk_id))
    .sort((left, right) => Number(left.chunk_id.slice(8)) - Number(right.chunk_id.slice(8)));
  if (
    compactRows.length !== 100 ||
    compactRows.some((row, index) => row.chunk_id !== `working-${String(index + 1).padStart(3, "0")}`)
  ) {
    throw new BusinessWorkflowRAGError(
      "invalid_output",
      "The 100 short workflow statements must be complete before they can be grouped.",
    );
  }

  const groupedRows: BusinessWorkflowPolicyChunk[] = [];
  for (let decadeStart = 0; decadeStart < compactRows.length; decadeStart += 10) {
    const decade = compactRows.slice(decadeStart, decadeStart + 10);
    for (const [start, end] of [[0, 3], [3, 6], [6, 10]] as const) {
      const group = decade.slice(start, end);
      const firstNumber = decadeStart + start + 1;
      const lastNumber = decadeStart + end;
      groupedRows.push({
        chunk_id: `working-${String(firstNumber).padStart(3, "0")}-${String(lastNumber).padStart(3, "0")}`,
        document_type: "workflow_policy",
        index_group: "company_rag_workflow",
        page: group.map((row) => row.page).join(" · "),
        routes: [...new Set(group.flatMap((row) => row.routes ?? []))],
        owner_questions: [...new Set(group.flatMap((row) => row.owner_questions))],
        flow: group.map((row) => row.flow.trim()).join(" "),
        prompt_context: group.map((row) => row.prompt_context?.trim()).filter(Boolean).join(" "),
        source_refs: [...new Set(group.flatMap((row) => row.source_refs))],
        company_fact_claims: false,
        implementation_status: [...new Set(group.map((row) => row.implementation_status).filter(Boolean))].join("; "),
      });
    }
  }
  const rows = [
    ...sourceRows.filter((row) => !/^working-\d{3}$/u.test(row.chunk_id)),
    ...groupedRows,
  ];
  const ids = new Set(rows.map((row) => row.chunk_id));
  const wordCounts = rows.map((row) => row.flow.trim().split(/\s+/u).filter(Boolean).length);
  if (
    rows.length === 0 ||
    wordCounts.some((count) => count < MIN_WORKFLOW_CHUNK_WORDS) ||
    rows.some((row) =>
      row.document_type !== "workflow_policy" ||
      row.index_group !== "company_rag_workflow" ||
      row.company_fact_claims !== false ||
      !row.chunk_id ||
      !row.flow ||
      !row.page ||
      !Array.isArray(row.owner_questions) ||
      !Array.isArray(row.source_refs)
    ) ||
    ids.size !== rows.length
  ) {
    throw new BusinessWorkflowRAGError(
      "invalid_output",
      `Main business workflow RAG contains a chunk shorter than ${MIN_WORKFLOW_CHUNK_WORDS} words or invalid policy metadata.`,
    );
  }
  return rows;
}

export async function getBusinessWorkflowPolicyChunks(): Promise<BusinessWorkflowPolicyChunk[]> {
  chunksPromise ??= loadChunks();
  return chunksPromise;
}

function terms(value: string): Set<string> {
  return new Set(
    value.toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(/\s+/u)
      .filter((part) => part.length > 2),
  );
}

export async function retrieveBusinessWorkflowPolicies(
  query: string,
  limit = 1,
  candidates?: BusinessWorkflowPolicyChunk[],
): Promise<BusinessWorkflowPolicyChunk[]> {
  const allChunks = await getBusinessWorkflowPolicyChunks();
  const chunks = candidates ?? allChunks;
  const queryTerms = [...terms(query)];
  if (queryTerms.length === 0) return [];
  const documents = chunks.map((chunk) =>
    terms([
        chunk.page,
        ...chunk.owner_questions,
        chunk.flow,
        chunk.chunk_id,
      ].join(" ")),
  );
  const documentFrequency = new Map<string, number>();
  for (const document of documents) {
    for (const term of queryTerms) {
      if (document.has(term)) {
        documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
      }
    }
  }
  const ranked = chunks.map((chunk, index) => {
    const document = documents[index]!;
    const score = queryTerms.reduce((total, term) => {
      if (!document.has(term)) return total;
      const frequency = documentFrequency.get(term) ?? 0;
      const inverseFrequency = Math.log(1 + (chunks.length - frequency + 0.5) / (frequency + 0.5));
      return total + inverseFrequency;
    }, 0);
    return { chunk, score, index };
  });
  return ranked
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, Math.max(1, Math.min(2, limit)))
    .map(({ chunk }) => chunk);
}

export function formatWorkflowPolicyForPrompt(
  chunks: BusinessWorkflowPolicyChunk[],
): string {
  return chunks
    .map((chunk) =>
      `[${chunk.document_type}:${chunk.chunk_id}] ${chunk.prompt_context || chunk.flow}`,
    )
    .join("\n");
}
