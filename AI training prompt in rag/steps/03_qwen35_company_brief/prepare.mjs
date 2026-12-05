import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const step = new URL("./", import.meta.url);
const prior = new URL("../02_company_brief/", import.meta.url);
const root = new URL("../../../", import.meta.url);
const catalogBytes = await readFile(new URL("model-list.json", prior), "utf8");
const catalog = JSON.parse(catalogBytes);
const model = "Qwen/Qwen3.5-4B";
if (catalog.httpStatus !== 200 || !catalog.models.some(row => row.name === model))
  throw new Error("Approved model is not in the saved catalog; no request made.");
const index = JSON.parse(await readFile(new URL("index.json", prior), "utf8"));
for (const source of index.sources) {
  const bytes = await readFile(new URL(source.file, root));
  if (createHash("sha256").update(bytes).digest("hex") !== source.sha256) throw new Error("Saved evidence changed.");
}
index.namespace = "suanpower-public-company-brief-step3-qwen35";
const input = JSON.parse(await readFile(new URL("request.json", prior), "utf8"));
input.model = model;
input.messages[0].content += " Answer directly with the requested JSON; do not include reasoning or commentary.";
input.inputWords = input.messages.map(m => m.content).join(" ").split(/\s+/u).length;
if (input.inputWords > 750) throw new Error("Input-word cap exceeded.");
input.modelCatalogSha256 = createHash("sha256").update(catalogBytes).digest("hex");
input.approval = "Owner explicitly approved one Qwen/Qwen3.5-4B inference request after the read-only catalog check.";
await writeFile(new URL("index.json", step), JSON.stringify(index, null, 2) + "\n");
await writeFile(new URL("request.json", step), JSON.stringify(input, null, 2) + "\n");
await writeFile(new URL("prompt.txt", step), await readFile(new URL("prompt.txt", prior), "utf8"));
console.log(`Prepared a new, separate ${model} request from saved evidence. No inference performed by preparation.`);
