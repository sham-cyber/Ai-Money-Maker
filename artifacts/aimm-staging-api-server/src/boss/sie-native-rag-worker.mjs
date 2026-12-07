// One bounded, no-retry SIE native encode/score/extract comparison.
// Uses the SDK's published MessagePack wire helpers, but deliberately sends
// one HTTPS request per operation instead of the SDK retry wrapper.
import https from "node:https";
import { packMessage, unpackMessage, SDK_VERSION } from "@superlinked/sie-sdk";
import { rankEmbeddings, rankRerank, gstCandidates } from "./sie-native-rag-core.mjs";

const MAX_RESPONSE_BYTES = 512 * 1024;
const safeNumber = value => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};
const safeId = value => typeof value === "string" && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value) ? value : null;

function requestOnce(operation, path, body, key) {
  const started = performance.now();
  return new Promise(resolve => {
    const encoded = packMessage(body);
    const request = https.request({
      hostname: "api.superlinked.com",
      port: 443,
      path,
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/msgpack",
        "Content-Type": "application/msgpack",
        "X-SIE-SDK-Version": SDK_VERSION,
        "Content-Length": encoded.byteLength,
      },
    }, response => {
      const headersMs = Math.round(performance.now() - started);
      let bytes = 0;
      const parts = [];
      response.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > MAX_RESPONSE_BYTES) request.destroy(new Error("response_limit"));
        else parts.push(chunk);
      });
      response.once("end", () => {
        const status = response.statusCode || 0;
        const id = response.headers["x-request-id"];
        const result = {
          operation,
          httpStatus: status,
          requestId: safeId(Array.isArray(id) ? id[0] : id),
          responseHeadersMs: headersMs,
          elapsedMs: Math.round(performance.now() - started),
          inputTokens: safeNumber(response.headers["x-sie-units-input-tokens"]),
          outputTokens: safeNumber(response.headers["x-sie-units-output-tokens"]),
          credits: safeNumber(response.headers["x-sie-credits-debited-decimal"] ?? response.headers["x-sie-credits-debited"]),
        };
        if (status !== 200) {
          result.errorCode = "provider_rejected";
          try {
            const errorBody = JSON.parse(Buffer.concat(parts).toString("utf8"));
            if (typeof errorBody.error?.code === "string" && /^[A-Z0-9_.:-]{1,100}$/.test(errorBody.error.code))
              result.errorCode = errorBody.error.code;
          } catch { /* Never expose raw error bodies. */ }
          resolve({ metadata: result });
          return;
        }
        try {
          result.body = unpackMessage(Buffer.concat(parts));
          result.outcome = "completed";
          resolve({ metadata: result, body: result.body });
        } catch {
          result.errorCode = "invalid_msgpack_response";
          resolve({ metadata: result });
        }
      });
    });
    const timer = setTimeout(() => request.destroy(new Error("operation_timeout")), 6500);
    request.once("close", () => clearTimeout(timer));
    request.once("error", () => {
      clearTimeout(timer);
      resolve({ metadata: {
        operation, httpStatus: null, requestId: null,
        responseHeadersMs: null, elapsedMs: Math.round(performance.now() - started),
        inputTokens: null, outputTokens: null, credits: null, errorCode: "network_or_timeout",
      } });
    });
    request.end(encoded);
  });
}

function embeddingValues(body, submittedCount) {
  const rows = body?.items;
  if (!Array.isArray(rows) || rows.length !== submittedCount) throw new Error("embedding_shape_invalid");
  return rows.map(row => {
    const values = row?.dense?.values ?? row?.dense;
    if (!Array.isArray(values) && !(values instanceof Float32Array)) throw new Error("dense_vector_missing");
    const vector = Array.from(values);
    if (!vector.length || vector.some(value => !Number.isFinite(value))) throw new Error("dense_vector_invalid");
    return vector;
  });
}

process.once("message", async input => {
  if (!input || typeof input.key !== "string" || input.key.length < 1
    || typeof input.query !== "string" || !Array.isArray(input.documents)
    || input.documents.length < 1 || input.documents.length > 6
    || input.documents.some(doc => typeof doc?.id !== "string" || typeof doc?.text !== "string" || doc.text.length > 5000)) {
    process.exit(1); return;
  }
  const { query, documents, key } = input;
  const ids = documents.map(doc => doc.id);
  const began = performance.now();
  const jobs = [
    requestOnce("semantic_search_encode", "/v1/encode/BAAI%2Fbge-m3", {
      items: [{ id: "query", text: query }, ...documents.map(doc => ({ id: doc.id, text: doc.text }))],
      params: { output_types: ["dense"] },
    }, key),
    requestOnce("rerank_score", "/v1/score/Qwen%2FQwen3-Reranker-0.6B", {
      query: { text: query }, items: documents.map(doc => ({ id: doc.id, text: doc.text })),
    }, key),
    requestOnce("gstin_extract", "/v1/extract/urchade%2Fgliner_multi-v2.1", {
      items: documents.map(doc => ({ id: doc.id, text: doc.text })),
      params: { labels: ["GSTIN"], instruction: "Extract only an explicitly printed Indian GSTIN. Do not infer or invent one." },
    }, key),
  ];
  const outcomes = await Promise.all(jobs);
  const metadata = outcomes.map(({ metadata: row, body }) => {
    const usage = body?.usage || {};
    const version = usage.rate_book_version;
    return {
      operation: row.operation,
      httpStatus: row.httpStatus,
      requestId: row.requestId,
      responseHeadersMs: row.responseHeadersMs,
      elapsedMs: row.elapsedMs,
      inputTokens: safeNumber(usage.input_tokens) ?? row.inputTokens,
      outputTokens: safeNumber(usage.output_tokens) ?? row.outputTokens,
      credits: safeNumber(usage.credits_charged_decimal ?? usage.credits_charged) ?? row.credits,
      rateBookVersion: typeof version === "string" && /^[a-zA-Z0-9_.:-]{1,100}$/.test(version) ? version : null,
      errorCode: row.errorCode || null,
      outcome: row.outcome || null,
    };
  });
  const result = { metadata, elapsedMs: Math.round(performance.now() - began) };
  try {
    const [encoded, reranked, extracted] = outcomes;
    for (const outcome of outcomes) if (outcome.metadata.httpStatus !== 200 || !outcome.body)
      throw new Error("provider_operation_failed");
    const vectors = embeddingValues(encoded.body, documents.length + 1);
    const semanticScores = rankEmbeddings(vectors, ["query", ...ids]);
    const rerankRows = Array.isArray(reranked.body?.scores) ? reranked.body.scores : [];
    const rerankScores = rankRerank(rerankRows, ids);
    const candidates = gstCandidates(extracted.body, documents);
    result.semanticSearch = semanticScores;
    result.rerank = rerankScores;
    result.extraction = {
      candidates,
      gstin: candidates.find(item => item.sourceSupported)?.candidate || null,
      status: candidates.some(item => item.sourceSupported) ? "found_in_checked_sources" : "not_found_in_checked_sources",
      note: "This is extraction from the supplied public pages, not a live GST registry lookup.",
    };
    result.outcome = "three_native_operations_completed";
  } catch (error) {
    result.outcome = "operation_failed_no_retry";
    result.safeError = /^[a-z_]+$/.test(error.message) ? error.message : "operation_failed_no_retry";
  }
  process.send?.(result, () => process.exit(0));
});

setTimeout(() => process.exit(1), 10000).unref();
