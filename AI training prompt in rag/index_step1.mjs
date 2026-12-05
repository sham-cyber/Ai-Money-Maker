// Local public-evidence index only; no embeddings, provider calls or app DB writes.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const root = new URL("./", import.meta.url);
const source = await readFile(new URL("evidence/01_Suanpower_GST_finance_check.txt", root), "utf8");
const documents = [
  { id: "suanpower-step1-gst", text: "Suan Power Industries advertises GST invoices on its website. No GSTIN was found in the homepage/contact content checked or focused search on 5 December 2026. GST registration is not verified; this does not establish that the business is unregistered.",
    sources: ["https://suanpowerindustries.com/", "https://suanpowerindustries.com/contact-us"] },
  { id: "suanpower-step1-finance", text: "No annual financial statements were found in the checked sources. Financial-year profit or loss remains unknown. The official GST help describes registration and taxpayer-profile searches, not a profit-and-loss statement.",
    sources: ["https://suanpowerindustries.com/", "https://tutorial.gst.gov.in/userguide/taxpayersdashboard/Search_Taxpayer.htm"] },
];
const postings = {};
for (const doc of documents) {
  for (const word of new Set(doc.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])) {
    (postings[word] ??= []).push(doc.id);
  }
}
const index = {
  namespace: "suanpower-public-step1",
  scope: "Local public-source index, NOT the authenticated application's private company index",
  sourceFile: "evidence/01_Suanpower_GST_finance_check.txt",
  sourceSha256: createHash("sha256").update(source).digest("hex"),
  sourceCheckedDate: "2026-12-05",
  review: "Public-source research only; not owner-reviewed financial records",
  excluded: ["prompts/", "product policies", "other companies", "private financial data"],
  documents, postings,
  sieExecution: "NOT RUN: operator gate OFF; no authenticated owner session available to this check",
};
await mkdir(new URL("index/", root), { recursive: true });
await writeFile(new URL("index/step_01_suanpower.json", root), JSON.stringify(index, null, 2) + "\n");
if (!postings.gstin?.includes("suanpower-step1-gst")) throw new Error("Retrieval check failed");
console.log("Indexed 2 public-evidence chunks. GSTIN retrieval passed. No SIE call or private app ingestion.");
