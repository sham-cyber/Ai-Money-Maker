import { runApprovedBrief } from "../02_company_brief/run-once.mjs";
await runApprovedBrief({
  step: new URL("./", import.meta.url),
  lockName: "suanpower-qwen35-company-brief-step3.once",
  label: "Step 3 — Qwen3.5-4B GST and company situation",
  expectedModel: "Qwen/Qwen3.5-4B",
}).catch(() => {
  console.error("No new request started: approval/key/inputs missing or this one-shot request was already used. No retry.");
  process.exitCode = 1;
});
