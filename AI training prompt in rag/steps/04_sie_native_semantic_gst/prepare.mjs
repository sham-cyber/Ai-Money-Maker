import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const repo = new URL("../../../", import.meta.url);
const rag = new URL("AI training prompt in rag/", repo);
const out = new URL("./", import.meta.url);
const evidence = await readFile(new URL("evidence/01_Suanpower_GST_finance_check.txt", rag), "utf8");
const index = JSON.parse(await readFile(new URL("index/step_01_suanpower.json", rag), "utf8"));
if (createHash("sha256").update(evidence).digest("hex") !== index.sourceSha256) throw new Error("Evidence index is stale.");
const catalog = JSON.parse(await readFile(new URL("steps/02_company_brief/model-list.json", rag), "utf8"));
const required = ["BAAI/bge-m3", "Qwen/Qwen3-Reranker-0.6B", "urchade/gliner_multi-v2.1"];
if (catalog.httpStatus !== 200 || required.some(name => !catalog.models.some(model => model.name === name && model.state === "available")))
  throw new Error("A required model is not in the saved SIE catalog.");
const documents = index.documents;
const query = "Find the Suan Power Industries GSTIN from the checked public evidence. Return only an exact sourced number; otherwise say it was not found in these sources.";
const { lexicalRank } = await import(new URL("artifacts/aimm-staging-api-server/src/boss/sie-native-rag-core.mjs", repo));
const baseline = lexicalRank(query, documents);
const input = {
  query,
  namespace: index.namespace,
  sourceFile: index.sourceFile,
  sourceSha256: index.sourceSha256,
  sourceCheckedDate: index.sourceCheckedDate,
  scope: "Public Suan Power evidence only; no private tenant data, fresh web search, or official registry query.",
  models: {
    embedding: "BAAI/bge-m3",
    reranker: "Qwen/Qwen3-Reranker-0.6B",
    extractor: "urchade/gliner_multi-v2.1",
  },
  operations: [
    "encode query and source chunks for semantic search",
    "score the same source chunks with the reranker",
    "extract literal GSTIN candidates from the same source chunks",
  ],
  documents,
  baselineLexical: baseline,
  guard: {
    providerRequests: 3,
    maxProviderRequestsPerHour: 5,
    maxProviderRequestsPerIstCalendarDate: 10,
    parentTimeoutMs: 7000,
    independentWorkerStopMs: 10000,
    retries: 0,
  },
};
await mkdir(out, { recursive: true });
await writeFile(new URL("request.json", out), JSON.stringify(input, null, 2) + "\n");
console.log(`Prepared the same GST question and ${documents.length} source chunks for lexical-vs-SIE comparison. No provider request made.`);
