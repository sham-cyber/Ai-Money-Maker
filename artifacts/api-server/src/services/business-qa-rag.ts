export type OwnerQaChunk = {
  id: number;
  question: string;
  answer: string;
  createdAt: Date;
};

function terms(value: string): Set<string> {
  return new Set(
    value.toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(/\s+/u)
      .filter((term) => term.length > 2),
  );
}

export function retrieveOwnerQaChunks(
  query: string,
  chunks: OwnerQaChunk[],
  limit = 2,
): OwnerQaChunk[] {
  const queryTerms = [...terms(query)];
  if (queryTerms.length === 0 || chunks.length === 0) return [];
  const documents = chunks.map((chunk) => terms(`${chunk.question} ${chunk.answer}`));
  const documentFrequency = new Map<string, number>();
  for (const document of documents) {
    for (const term of queryTerms) {
      if (document.has(term)) {
        documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
      }
    }
  }
  return chunks
    .map((chunk, index) => {
      const document = documents[index]!;
      const score = queryTerms.reduce((total, term) => {
        if (!document.has(term)) return total;
        const frequency = documentFrequency.get(term) ?? 0;
        return total + Math.log(1 + (chunks.length - frequency + 0.5) / (frequency + 0.5));
      }, 0);
      return { chunk, score, index };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, Math.max(1, Math.min(2, limit)))
    .map(({ chunk }) => chunk);
}

export function formatOwnerQaChunks(chunks: OwnerQaChunk[]): string {
  return chunks
    .map((chunk) => `Owner-approved Q&A guidance: Q: ${chunk.question} A: ${chunk.answer}`)
    .join("\n");
}
