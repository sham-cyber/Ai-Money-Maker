import { createHash } from "node:crypto";

export type BusinessProductRecord = {
  id: number;
  name: string;
  category: string;
  spec: string;
  material: string;
  price: string;
  notes: string;
  createdAt?: Date;
  updatedAt?: Date;
};

export function buildBusinessProductChunk(product: BusinessProductRecord): string {
  return [
    `Product: ${product.name}`,
    `Category: ${product.category || "General"}`,
    `Spec: ${product.spec || "N/A"}`,
    `Material: ${product.material || "N/A"}`,
    `Price / MOQ: ${product.price || "N/A"}`,
    `Notes: ${product.notes || "N/A"}`,
  ].join(" | ").replace(/\s+/gu, " ").trim();
}

export function hashBusinessProductChunk(chunkText: string): string {
  return createHash("sha256").update(chunkText).digest("hex");
}

function terms(value: string): Set<string> {
  return new Set(
    value.toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(/\s+/u)
      .filter((term) => term.length > 1),
  );
}

export function retrieveOwnerProducts(
  query: string,
  products: BusinessProductRecord[],
  vectorReadyIds: ReadonlySet<number>,
  limit = 2,
): Array<BusinessProductRecord & { vectorReady: boolean }> {
  const queryTerms = terms(query);
  if (queryTerms.size === 0) return [];
  return products
    .map((product, index) => {
      const productTerms = terms([
        product.name,
        product.category,
        product.spec,
        product.material,
        product.price,
        product.notes,
      ].join(" "));
      const score = [...queryTerms].reduce(
        (total, term) => total + Number(productTerms.has(term)),
        0,
      );
      return { product, index, score, vectorReady: vectorReadyIds.has(product.id) };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, Math.max(1, Math.min(2, limit)))
    .map(({ product, vectorReady }) => ({ ...product, vectorReady }));
}
