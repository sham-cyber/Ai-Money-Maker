import { readFile, writeFile, mkdir, open } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fork } from "node:child_process";
import { pathToFileURL } from "node:url";
const repo = new URL("../../../", import.meta.url);
const rag = new URL("AI training prompt in rag/", repo);
const step = new URL("./", import.meta.url);
const approved = process.argv.includes("--approved-one-comparison");
if (!approved || !process.env.SIE_API_KEY) throw new Error("Explicit approval and the configured SIE operator key are required.");
const input = JSON.parse(await readFile(new URL("request.json", step), "utf8"));
const index = JSON.parse(await readFile(new URL("index/step_01_suanpower.json", rag), "utf8"));
const source = await readFile(new URL("evidence/01_Suanpower_GST_finance_check.txt", rag), "utf8");
if (index.sourceSha256 !== input.sourceSha256 || createHash("sha256").update(source).digest("hex") !== input.sourceSha256)
  throw new Error("Saved evidence changed; no provider call made.");
const catalog = JSON.parse(await readFile(new URL("steps/02_company_brief/model-list.json", rag), "utf8"));
for (const model of Object.values(input.models))
  if (catalog.httpStatus !== 200 || !catalog.models.some(row => row.name === model && row.state === "available"))
    throw new Error("A model is absent from the saved catalog; no provider call made.");
const lockDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const guardDir = new URL(".local/aimm-staging-data/trials/", repo);
await mkdir(guardDir, { recursive: true });
const dailyLock = await open(new URL(`suanpower-native-rag-${lockDate}.once`, guardDir), "wx", 0o600);
await dailyLock.close();
const usageLock = await open(new URL("sie-native-rag-usage.lock", guardDir), "wx", 0o600);
let usageReserved = false;
try {
  const usageUrl = new URL("sie-native-rag-usage.json", guardDir);
  let usage = { attempts: [] };
  try { usage = JSON.parse(await readFile(usageUrl, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
  const now = Date.now();
  usage.attempts = Array.isArray(usage.attempts)
    ? usage.attempts.filter(ts => Number.isFinite(ts) && now - ts >= 0 && now - ts < 86400000) : [];
  const hourCount = usage.attempts.filter(ts => now - ts < 3600000).length;
  const dayCount = usage.attempts.filter(ts => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(ts)) === lockDate).length;
  if (hourCount + 3 > 5 || dayCount + 3 > 10)
    throw new Error("Local SIE operator request budget is exhausted; no call made.");
  usage.attempts.push(now, now, now);
  const temporary = new URL("sie-native-rag-usage.tmp", guardDir);
  await writeFile(temporary, JSON.stringify(usage), { mode: 0o600 });
  await (await import("node:fs/promises")).rename(temporary, usageUrl);
  usageReserved = true;
} finally {
  await usageLock.close();
  const { unlink } = await import("node:fs/promises");
  await unlink(new URL("sie-native-rag-usage.lock", guardDir));
}
const report = {
  timestamp: new Date().toISOString(),
  istDate: lockDate,
  target: "https://api.superlinked.com",
  query: input.query,
  models: input.models,
  baselineLexical: input.baselineLexical,
  providerRequestsReserved: 3,
  maxRequestsPerHour: 5,
  maxRequestsPerIstCalendarDate: 10,
  retries: 0,
  localOperatorBudgetReservation: usageReserved,
  budgetNote: "Durable local operator counters are separate from, and do not prove, the authenticated owner's in-app allowance.",
  timeoutMs: 7000,
  independentWorkerStopMs: 10000,
  result: null,
};
const persist = () => writeFile(new URL("result.json", step), JSON.stringify(report, null, 2) + "\n");
await persist();
const started = Date.now();
try {
  const result = await new Promise((resolve, reject) => {
    const child = fork(new URL("../../../artifacts/aimm-staging-api-server/src/boss/sie-native-rag-worker.mjs", import.meta.url), [], {
      env: { PATH: process.env.PATH }, stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    let done = false;
    const finish = (error, data) => {
      if (done) return;
      done = true; clearTimeout(timer); child.kill();
      if (error) reject(error); else resolve(data);
    };
    const timer = setTimeout(() => finish(new Error("seven_second_timeout")), 7000);
    child.once("message", data => finish(null, data));
    child.once("error", () => finish(new Error("worker_unavailable")));
    child.once("exit", () => { if (!done) finish(new Error("worker_stopped")); });
    child.send({ key: process.env.SIE_API_KEY, query: input.query, documents: input.documents });
  });
  report.result = result;
  report.outcome = result.outcome;
} catch {
  report.outcome = "stopped_timeout_or_worker_failure_no_retry";
}
report.elapsedMs = Date.now() - started;
report.stopped = true;
await persist();
const md = `# SIE-native GST retrieval comparison\n\n` +
  `Workflow: Compare local lexical retrieval with SIE semantic encoding, reranking and GSTIN extraction.\n` +
  `Input: The same saved Suan Power public evidence and GST question; no new web search or private records.\n` +
  `Action: Run one encode, one score and one extract request concurrently; stop with no retry.\n` +
  `Proof: See result.json for per-operation status, safe timing, lexical/semantic/rerank order, candidates and source validation.\n\n` +
  `## Guard and scope\n\n` +
  `- Models: ${Object.values(input.models).map(name => `\`${name}\``).join(", ")}.\n` +
  `- Request budget: 3 of 5 per hour and within a 10-request IST calendar-date ceiling. Durable one-run-per-date lock.\n` +
  `- Overall limits: 7-second parent timeout, 10-second independent worker stop, zero retries.\n` +
  `- Three provider operations can incur SIE credits; USD price is unknown. A local stop cannot guarantee provider-side cancellation.\n` +
  `- The extraction can only find a literal GSTIN in supplied sources. It is not a government registry lookup, and absence does not mean the company is unregistered.\n` +
  `- This is an isolated staging/operator comparison. It does not change Main, owner keys, the app AI switch, records, FraudGuard, Git or deployment.\n\n` +
  `## Result\n\n` +
  `${report.result?.result?.extraction?.gstin ? `GSTIN candidate: ${report.result.result.extraction.gstin}` : "No source-supported GSTIN established."}\n\n` +
  `Outcome: ${report.outcome}; elapsed: ${report.elapsedMs} ms; stopped: ${report.stopped}.\n`;
await writeFile(new URL("result.md", step), md);
console.log(JSON.stringify(report));
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  // Entry is intentionally one-shot; there is no retry branch.
}
