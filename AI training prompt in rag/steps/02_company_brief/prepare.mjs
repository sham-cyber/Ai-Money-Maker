import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const root = new URL("../../../", import.meta.url);
const step = new URL("./", import.meta.url);
const paths = [
  "AI training prompt in rag/evidence/01_Suanpower_GST_finance_check.txt",
  "SUANPOWER_COMPANY_BRIEF.txt",
];
const sources = await Promise.all(paths.map(async file => {
  const text = await readFile(new URL(file, root), "utf8");
  return { file, sha256: createHash("sha256").update(text).digest("hex"), text };
}));
const original = JSON.parse(await readFile(new URL("AI training prompt in rag/index/step_01_suanpower.json", root), "utf8"));
if (original.sourceSha256 !== sources[0].sha256) throw new Error("Step 1 evidence changed; reindex first.");
const documents = [...original.documents, {
  id: "suanpower-company-offerings",
  text: sources[1].text.split("\nFor the Boss workflow")[0].trim(),
  sources: ["https://suanpowerindustries.com/", "https://suanpowerindustries.com/industrial-services", "https://suanpowerindustries.com/ai-autodialer"],
}];
const postings = {};
for (const doc of documents) for (const term of new Set(doc.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []))
  (postings[term] ??= []).push(doc.id);
const query = "Suan Power Industries company products services GSTIN financial profit loss";
const ids = new Set((query.toLowerCase().match(/\w+/g) || []).flatMap(term => postings[term] || []));
const retrieved = documents.filter(doc => ids.has(doc.id));
const prompt = await readFile(new URL("prompt.txt", step), "utf8");
const messages = [
  { role: "system", content: "You are the Boss business assistant. Ground every claim in supplied evidence. No tools, invented identifiers or financial conclusions without accounts. Output one JSON object only. Stop after one answer." },
  { role: "user", content: JSON.stringify({ instructions: prompt, question: query, evidence: retrieved }) },
];
const words = messages.map(m => m.content).join(" ").trim().split(/\s+/u).length;
if (words > 750 || retrieved.length !== 3) throw new Error("Input cap or retrieval check failed.");
await writeFile(new URL("index.json", step), JSON.stringify({
  namespace: "suanpower-public-company-brief-step2",
  scope: "Local operator RAG step; not a private account index or model fine-tuning",
  checkedDate: "2026-12-05", sources: sources.map(({ text, ...metadata }) => metadata),
  documents, postings, query, retrievedIds: [...ids],
}, null, 2) + "\n");
await writeFile(new URL("request.json", step), JSON.stringify({
  model: "Qwen/Qwen3-4B-Instruct-2507", messages, inputWords: words,
  maxBriefWords: 250, maxCompletionTokens: 768, timeoutMs: 7000, backupStopMs: 10000,
  scope: "One explicitly approved staging operator call; no shared app-user key fallback",
}, null, 2) + "\n");
console.log(`Prepared Step 2: ${retrieved.length} source chunks, ${words} input words, 250-word brief cap. No provider request.`);
