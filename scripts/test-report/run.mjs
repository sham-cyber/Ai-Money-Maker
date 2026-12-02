import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scenarios, simulateScenario } from "./scenarios.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outputDir = path.join(root, "generated-artifacts");
const appBaseUrl = process.env.APP_BASE_URL || "http://127.0.0.1:21589";
const apiBaseUrl = process.env.API_BASE_URL || "http://127.0.0.1:8080";
const generatedAt = new Date().toISOString();

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  return {
    command: [command, ...args].join(" "),
    exitCode: result.status ?? 1,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim(),
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const pageResults = [];
for (const scenario of scenarios) {
  let routeStatus = "NOT CHECKED";
  let routeDetail = "No app base URL response.";
  try {
    const response = await fetch(new URL(scenario.route, appBaseUrl), {
      redirect: "manual",
      signal: AbortSignal.timeout(8_000),
    });
    routeStatus = response.status >= 200 && response.status < 400 ? "PASS" : "FAIL";
    routeDetail = `HTTP ${response.status}; SPA route shell ${routeStatus.toLowerCase()}.`;
  } catch (error) {
    routeStatus = "UNAVAILABLE";
    routeDetail = error instanceof Error ? error.message : "Route request failed.";
  }
  const simulated = simulateScenario(scenario);
  pageResults.push({ scenario, simulated, routeStatus, routeDetail });
}

let apiHealth = { status: "UNAVAILABLE", detail: "Health endpoint was not checked." };
try {
  const response = await fetch(new URL("/api/healthz", apiBaseUrl), {
    signal: AbortSignal.timeout(5_000),
  });
  apiHealth = {
    status: response.ok ? "PASS" : "FAIL",
    detail: `HTTP ${response.status}`,
  };
} catch (error) {
  apiHealth = {
    status: "UNAVAILABLE",
    detail: error instanceof Error ? error.message : "API health request failed.",
  };
}

const checks = [
  {
    name: "Mock scenario contract tests",
    ...run("node", ["--test", "scripts/test-report/mock-scenarios.test.mjs"]),
  },
  {
    name: "API service tests",
    ...run("pnpm", ["--filter", "@workspace/api-server", "test"]),
  },
  {
    name: "Workspace typecheck",
    ...run("pnpm", ["run", "typecheck"]),
  },
  {
    name: "Ai Money Maker production build",
    ...run("pnpm", ["--filter", "@workspace/invoice-followup", "run", "build"], {
      ...process.env,
      PORT: process.env.PORT || "21589",
      BASE_PATH: "/",
    }),
  },
  {
    name: "API server production build",
    ...run("pnpm", ["--filter", "@workspace/api-server", "run", "build"]),
  },
];

const totalPassed = checks.filter((check) => check.exitCode === 0).length;
const pageRoutesPassed = pageResults.filter((result) => result.routeStatus === "PASS").length;
const mockScenariosSimulated = pageResults.length;
const apiServiceCheck = checks.find((check) => check.name === "API service tests");
const apiTestCount = apiServiceCheck?.output.match(/ℹ tests (\d+)/u)?.[1] ?? "see command output";

const markdown = [
  "# Ai Money Maker Test Report",
  "",
  `Generated: ${generatedAt}`,
  "",
  "## Summary",
  "",
  `- Page routes checked: ${pageRoutesPassed}/${pageResults.length} returned a successful SPA shell response.`,
  `- Mock scenarios simulated: ${mockScenariosSimulated}; SIE calls: 0; external side effects: 0; records changed: 0.`,
  `- API test cases reported by Node: ${apiTestCount}.`,
  `- Build/typecheck commands passed: ${totalPassed}/${checks.length}.`,
  `- API health: ${apiHealth.status} (${apiHealth.detail}).`,
  "",
  "## Test modes",
  "",
  "### Mock workflow test — simulated",
  "",
  "The 19 sample scenarios below validate the per-page workflow/input/action/proof format and verify that the mock runner makes no SIE calls, sends no messages or calls, and changes no records. The mock outputs are fixtures, not live AI results or proof of model accuracy.",
  "",
  "### Live SIE connectivity check — not run",
  "",
  "No live SIE request was made. It requires an authenticated owner, that owner's saved SIE key, the owner-controlled AI switch enabled with the PIN, and an explicit owner action. This report does not use a workspace-wide SIE key or claim a live model response.",
  "",
  "## Automated checks",
  "",
  ...checks.flatMap((check) => [
    `### ${check.name}: ${check.exitCode === 0 ? "PASS" : "FAIL"}`,
    "",
    `Command: \`${check.command}\``,
    "",
    `Exit code: ${check.exitCode}`,
    "",
  ]),
  "## Page-by-page mock scenarios",
  "",
  ...pageResults.flatMap(({ scenario, simulated, routeStatus, routeDetail }, index) => [
    `### ${index + 1}. ${scenario.page} (\`${scenario.route}\`)`,
    "",
    `- Route smoke: **${routeStatus}** — ${routeDetail}`,
    `- Workflow: ${simulated.workflow}`,
    `- Input: ${simulated.input}`,
    `- Action: ${simulated.action}`,
    `- Proof/result: ${simulated.proof}`,
    `- Mock safety: 0 SIE calls, 0 external side effects, 0 records changed.`,
    scenario.auth
      ? "- Coverage note: route shell only; authenticated interaction was not run in this browser session."
      : "- Coverage note: public route shell checked; no account or external action was used.",
    "",
  ]),
  "## Limits of this report",
  "",
  "- Route smoke checks confirm the app serves its SPA shell; they do not prove each protected screen's authenticated interaction.",
  "- Mock scenarios are deterministic examples. They do not call SIE and must not be presented as live AI output.",
  "- Live WhatsApp, Telegram, Instagram, YouTube, phone-call, payment, and SIE provider effects were not triggered by the mock run.",
  "- API health is checked separately from the managed workflow state; review workflow logs before treating this as deployment-ready.",
  "",
].join("\n");

const pdfHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Ai Money Maker Test Report</title><style>
@page { size: A4; margin: 17mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; color: #173b32; font: 11pt/1.45 Arial, sans-serif; }
h1 { font-size: 27pt; letter-spacing: -1px; margin: 0 0 8mm; }
h2 { font-size: 17pt; border-bottom: 2px solid #e98e2e; padding-bottom: 3mm; margin: 0 0 5mm; }
h3 { font-size: 14pt; margin: 0 0 4mm; }
p { margin: 0 0 3.5mm; }
.cover { display: block; }
.kicker { color: #1f74ad; text-transform: uppercase; letter-spacing: 2px; font-size: 9pt; font-weight: bold; }
.stamp { display: inline-block; border-radius: 20px; background: #fff0dd; color: #a65c1b; padding: 2mm 4mm; font-size: 9pt; font-weight: bold; }
.stats { display: grid; grid-template-columns: repeat(2,1fr); gap: 4mm; margin: 8mm 0; }
.stat { border: 1px solid #dfe6dc; border-radius: 4mm; padding: 5mm; }
.stat b { display: block; font-size: 20pt; color: #1f74ad; margin-bottom: 2mm; }
.notice { border-left: 4px solid #44986d; background: #f0f6ef; padding: 4mm; margin: 5mm 0; }
.page { page-break-before: always; break-before: page; }
.row { border: 1px solid #dfe6dc; border-radius: 3mm; margin: 3mm 0; padding: 4mm; }
.label { color: #1f74ad; font-weight: bold; display: block; font-size: 9pt; text-transform: uppercase; letter-spacing: .6px; margin-bottom: 1mm; }
.proof { background: #f0f6ef; border-left: 3px solid #44986d; padding: 3mm; margin-top: 4mm; }
.warn { color: #835c2b; background: #fff7e9; padding: 3mm; border-radius: 2mm; }
.small { color: #687b72; font-size: 9pt; }
.bar { height: 2mm; background: linear-gradient(90deg,#e98e2e 0 33%,#1f74ad 33% 66%,#44986d 66% 100%); border-radius: 2mm; margin: 5mm 0; }
</style></head><body>
<section class="cover">
  <div>
    <div class="kicker">Replit AI · Mock verification record</div>
    <h1>Ai Money Maker<br>Test Report</h1>
    <span class="stamp">MOCK RUN · NO LIVE PROVIDER CALLS</span>
    <div class="bar"></div>
    <p><b>Generated:</b> ${escapeHtml(generatedAt)}</p>
    <p>This report separates deterministic mock scenarios from real SIE testing. It is intended for hackathon review and does not claim that simulated results came from a live model.</p>
    <div class="stats">
      <div class="stat"><b>${pageRoutesPassed}/${pageResults.length}</b>page routes served the app shell</div>
      <div class="stat"><b>${mockScenariosSimulated}</b>mock scenarios recorded</div>
      <div class="stat"><b>${checks.filter((check) => check.exitCode === 0).length}/${checks.length}</b>build/test checks passed</div>
      <div class="stat"><b>0</b>SIE calls, external actions, or records changed by mock run</div>
    </div>
    <h3>Recorded build and test checks</h3>
    ${checks.map((check) => `<p><b>${escapeHtml(check.exitCode === 0 ? "PASS" : "FAIL")} · ${escapeHtml(check.name)}</b> — exit ${check.exitCode}</p>`).join("")}
    <p><b>API health:</b> ${escapeHtml(apiHealth.status)} — ${escapeHtml(apiHealth.detail)}</p>
    <div class="notice"><b>Live SIE check: not run.</b> It requires the signed-in owner's key, owner-enabled AI with PIN, and explicit action. No shared workspace key was used.</div>
  </div>
  <p class="small">App: Ai Money Maker · Source report: TEST_REPORT.md · Mock examples use synthetic values only.</p>
</section>
${pageResults.map(({ scenario, simulated, routeStatus, routeDetail }, index) => `<section class="page">
  <div class="kicker">Page ${index + 1} of ${pageResults.length} · ${escapeHtml(scenario.auth ? "Owner-protected" : "Public")}</div>
  <h2>${escapeHtml(scenario.page)}</h2>
  <p><b>Route:</b> <code>${escapeHtml(scenario.route)}</code></p>
  <div class="row"><span class="label">Workflow</span>${escapeHtml(simulated.workflow)}</div>
  <div class="row"><span class="label">Input</span>${escapeHtml(simulated.input)}</div>
  <div class="row"><span class="label">Action</span>${escapeHtml(simulated.action)}</div>
  <div class="proof"><span class="label">Proof / expected result</span>${escapeHtml(simulated.proof)}</div>
  <div class="row"><span class="label">Route smoke</span><b>${escapeHtml(routeStatus)}</b> — ${escapeHtml(routeDetail)}</div>
  <p class="small">Mock result is a fixture, not a live SIE response. Side effects: 0; records changed: 0.</p>
  <p class="warn">${scenario.auth ? "Authenticated page interactions were not run; this session did not sign in." : "Public page route checked without signing in."}</p>
</section>`).join("")}
</body></html>`;

await mkdir(outputDir, { recursive: true });
await writeFile(path.join(root, "TEST_REPORT.md"), markdown, "utf8");
const htmlPath = path.join(outputDir, "test-report.html");
const pdfPath = path.join(outputDir, "test.pdf");
await writeFile(htmlPath, pdfHtml, "utf8");

const chromium = process.env.CHROMIUM_BIN || "chromium";
const pdfResult = spawnSync(chromium, [
  "--headless",
  "--no-sandbox",
  "--disable-gpu",
  "--disable-dev-shm-usage",
  "--no-pdf-header-footer",
  `--print-to-pdf=${pdfPath}`,
  `file://${htmlPath}`,
], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 4 * 1024 * 1024,
});

if (pdfResult.status !== 0) {
  console.error(pdfResult.stderr || pdfResult.stdout || "Could not print the report PDF.");
  process.exitCode = 1;
} else {
  console.log(`Report written: TEST_REPORT.md`);
  console.log(`PDF written: generated-artifacts/test.pdf`);
  console.log(`Mock scenario records: ${mockScenariosSimulated}`);
  console.log(`Route smoke results: ${pageRoutesPassed}/${pageResults.length} passed`);
  console.log(`API health: ${apiHealth.status} (${apiHealth.detail})`);
  console.log(`Build/test checks passed: ${totalPassed}/${checks.length}`);
  if (
    totalPassed !== checks.length ||
    pageRoutesPassed !== pageResults.length ||
    apiHealth.status !== "PASS"
  ) {
    process.exitCode = 1;
  }
}
