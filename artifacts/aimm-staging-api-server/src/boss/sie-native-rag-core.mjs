const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function cosine(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || !left.length ||
      [...left, ...right].some(value => !Number.isFinite(value))) throw new Error("Invalid embeddings.");
  let dot = 0, leftNorm = 0, rightNorm = 0;
  for (let i = 0; i < left.length; i++) {
    dot += left[i] * right[i]; leftNorm += left[i] * left[i]; rightNorm += right[i] * right[i];
  }
  return leftNorm && rightNorm ? dot / Math.sqrt(leftNorm * rightNorm) : 0;
}

export function rankEmbeddings(vectors, ids) {
  if (vectors.length !== ids.length || vectors.length < 2) throw new Error("Embedding count mismatch.");
  return vectors.slice(1).map((vector, i) => ({ id: ids[i + 1], cosine: cosine(vectors[0], vector) }))
    .sort((a, b) => b.cosine - a.cosine);
}

export function rankRerank(rows, ids) {
  if (!Array.isArray(rows) || rows.length !== ids.length ||
      rows.some(row => !ids.includes(row.item_id) || !Number.isFinite(row.rank) || !Number.isFinite(row.score)))
    throw new Error("Reranker returned an invalid result.");
  return rows.map(row => ({ id: row.item_id, score: row.score, rank: row.rank }))
    .sort((a, b) => a.rank - b.rank);
}

export function lexicalRank(query, docs) {
  const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].filter(term => term.length > 1);
  return docs.map(doc => ({ id: doc.id, lexicalOverlap: terms.filter(term =>
    `${doc.id} ${doc.text}`.toLowerCase().includes(term)).length,
  })).sort((a, b) => b.lexicalOverlap - a.lexicalOverlap || a.id.localeCompare(b.id));
}

export function gstCandidates(extraction, documents) {
  if (!Array.isArray(extraction?.items) || extraction.items.length !== documents.length)
    throw new Error("Extractor result count mismatch.");
  return extraction.items.flatMap((item, index) => (item.entities || []).flatMap(entity => {
    if (String(entity.label || "").toLowerCase().replaceAll(/[^a-z]/g, "") !== "gstin") return [];
    const candidate = String(entity.text || "").trim().toUpperCase();
    const valid = GSTIN.test(candidate);
    return [{
      documentId: documents[index].id,
      candidate: valid ? candidate : null,
      sourceSupported: valid && documents[index].text.includes(candidate),
      confidence: Number.isFinite(entity.score) ? entity.score : null,
    }];
  }));
}
