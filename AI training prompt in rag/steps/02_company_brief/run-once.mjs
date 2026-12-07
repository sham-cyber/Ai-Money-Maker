import { readFile, writeFile, mkdir, open } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fork } from "node:child_process";
import { pathToFileURL } from "node:url";

export function validateBrief(value, sources) {
  const answer = JSON.parse(value);
  const allowed = ["company","website","gstin","financial_status","brief","evidence_ids"];
  if (!answer || typeof answer !== "object" || Array.isArray(answer) ||
      Object.keys(answer).some(key => !allowed.includes(key)) ||
      answer.company !== "Suan Power Industries" || answer.website !== "https://suanpowerindustries.com" ||
      answer.financial_status !== "unknown" || typeof answer.brief !== "string" ||
      !answer.brief.trim() || answer.brief.trim().split(/\s+/u).length > 250 ||
      !Array.isArray(answer.evidence_ids) || !answer.evidence_ids.length ||
      answer.evidence_ids.some(id => !sources.some(doc => doc.id === id)) ||
      !(answer.gstin === null || (typeof answer.gstin === "string" &&
        /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(answer.gstin) &&
        sources.some(doc => doc.text.includes(answer.gstin)))))
    throw new Error("Unsupported GSTIN, word count, source reference or response structure.");
  return answer;
}
export async function runApprovedBrief({
  step = new URL("./", import.meta.url),
  lockName = "suanpower-company-brief-step2.once",
  label = "Step 2 — GST and company situation",
  expectedModel = "Qwen/Qwen3-4B-Instruct-2507",
} = {}) {
  if (!process.argv.includes("--approved-one-operator-call") || !process.env.SIE_API_KEY)
    throw new Error("Explicit one-call approval and configured operator SIE key required.");
  const root = new URL("../../../", import.meta.url);
  const input = JSON.parse(await readFile(new URL("request.json", step), "utf8"));
  if (input.model !== expectedModel || input.messages.map(m => m.content).join(" ").split(/\s+/u).length > 750)
    throw new Error("Model approval or input-word guard failed; no request made.");
  const index = JSON.parse(await readFile(new URL("index.json", step), "utf8"));
  for (const source of index.sources) {
    const bytes = await readFile(new URL(source.file, root));
    if (createHash("sha256").update(bytes).digest("hex") !== source.sha256) throw new Error("Evidence changed; prepare again.");
  }
  const directory = new URL(".local/aimm-staging-data/trials/", root);
  await mkdir(directory, { recursive: true });
  if (!/^[a-z0-9-]+\.once$/.test(lockName)) throw new Error("Invalid operator lock name.");
  const lock = await open(new URL(lockName, directory), "wx", 0o600);
  await lock.close();
  const report = {
    timestamp: new Date().toISOString(), modelRequested: input.model,
    target: "https://api.superlinked.com/v1/chat/completions",
    scope: `${label}: separate explicitly approved operator request, not automatic retry or model fallback`,
    providerAttempts: 1, retries: 0, timeoutMs: 7000, independentBackupMs: 10000,
    requestHash: createHash("sha256").update(JSON.stringify(input.messages)).digest("hex"),
    outcome: "reserved", httpStatus: null, requestId: null, errorCode: null,
    inputTokens: null, outputTokens: null, creditsCharged: null, dollarsUsed: null,
    responseHeadersMs: null, responseBodyMs: null,
    elapsedMeaning: "Total local reply wait including worker startup and validation; saved elapsedMs is not a request-per-hour rate.",
    dollarEvidence: "Unknown unless provider supplies a verifiable USD charge; credits are not assumed to be dollars.",
    answer: null, stopped: false, webSearches: 0, mainOrOwnerGateChanged: false,
  };
  const persist = () => writeFile(new URL("result.json", step), JSON.stringify(report, null, 2) + "\n");
  await persist();
  const started = Date.now();
  try {
    const message = await new Promise((resolve, reject) => {
      const child = fork(new URL("artifacts/aimm-staging-api-server/src/boss/provider-worker.mjs", root), [], {
        env: { PATH: process.env.PATH }, stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      let done = false;
      const finish = (error, data) => {
        if (done) return; done = true; clearTimeout(timer); child.kill();
        if (error) reject(error); else resolve(data);
      };
      const timer = setTimeout(() => finish(new Error("seven_second_timeout")), 7000);
      child.on("message", data => {
        if (data?.phase === "response_headers") {
          report.httpStatus = data.httpStatus;
          report.responseHeadersMs = data.responseHeadersMs;
          return;
        }
        finish(null, data);
      });
      child.once("error", () => finish(new Error("worker_unavailable")));
      child.once("exit", () => { if (!done) finish(new Error("worker_stopped")); });
      child.send({ key: process.env.SIE_API_KEY, model: input.model, messages: input.messages,
        mode: "royal", timeoutMs: 7000, captureTiming: true });
    });
    for (const key of ["httpStatus","requestId","errorCode","inputTokens","outputTokens","creditsCharged","responseHeadersMs","responseBodyMs"])
      report[key] = message[key] ?? null;
    if (message.error) report.outcome = /^[a-z_0-9]+$/.test(message.error) ? message.error : "provider_failed";
    else {
      report.answer = validateBrief(message.answer, index.documents);
      report.outcome = "completed_one_answer";
      report.answerWordCount = report.answer.brief.trim().split(/\s+/u).length;
    }
  } catch { report.outcome = "timeout_worker_or_validation_failure_no_retry"; }
  finally {
    report.elapsedMs = Date.now() - started; report.stopped = true;
    await persist();
    await writeFile(new URL("result.md", step),
      `Workflow: Index saved company evidence, inject the task prompt, request one brief and stop.\n` +
      `Input: Three public-source chunks; model requested ${report.modelRequested}; no new website search.\n` +
      `Output: ${report.answer ? "One validated source-grounded brief of at most 250 words." : "No validated SIE answer. GSTIN and financial condition remain unknown."}\n` +
      `Proof: HTTP ${report.httpStatus ?? "not received"}; outcome ${report.outcome}; one attempt, zero retries; stopped ${report.stopped}.\n\n` +
      `Timing: ${report.elapsedMs} ms total reply wait; ${report.responseHeadersMs ?? "unknown"} ms to response headers; ${report.responseBodyMs ?? "unknown"} ms to complete response body. If timed out, the final provider completion time is unknown.\n\n` +
      (report.errorCode ? `Provider error code: ${report.errorCode}. This is not a finding about the company's GST registration.\n\n` : "") +
      `# ${label}\n\n` +
      `Date: ${report.timestamp}\n\n${report.answer ? report.answer.brief : "SIE did not return a usable company brief. No model answer has been fabricated."}\n\n` +
      `GSTIN: ${report.answer?.gstin || "Unknown / not established"}.\n\n` +
      `Cost: ${report.creditsCharged ?? "unknown"} provider-reported credits; USD unknown, not verified zero.\n\n` +
      `Limits: 7-second parent cancellation, independent 10-second worker stop, no retry/search/fallback. See result.json for sanitized evidence.\n`);
    console.log(JSON.stringify(report));
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  runApprovedBrief().catch(() => { console.error("Step 2 not started: missing approval/key, changed inputs or existing one-shot lock. No retry."); process.exitCode = 1; });
