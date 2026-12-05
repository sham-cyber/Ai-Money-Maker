// One approved, read-only GET. No inference, retries, redirects or app changes.
import https from "node:https";
import { fork } from "node:child_process";
import { readFile, writeFile, mkdir, open } from "node:fs/promises";
const target = "https://api.superlinked.com/v1/models";
const step = new URL("./", import.meta.url);
const safeLabel = value => typeof value === "string" && /^[a-zA-Z0-9_./:+-]{1,160}$/.test(value) ? value : null;
if (process.argv.includes("--catalog-worker") && process.send) {
  let request;
  const finish = data => process.send(data, () => process.exit(0));
  process.once("disconnect", () => { request?.destroy(); process.exit(0); });
  process.once("message", ({ key }) => {
    if (typeof key !== "string" || !key) { finish({ outcome: "missing_key" }); return; }
    request = https.get(target, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } }, response => {
      let bytes = 0; const parts = [];
      response.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > 524288) { request.destroy(); finish({ outcome: "response_limit" }); return; }
        parts.push(chunk);
      });
      response.once("error", () => finish({ outcome: "response_failed" }));
      response.once("end", () => {
        const result = { httpStatus: response.statusCode || null,
          requestId: safeLabel(response.headers["x-request-id"]), outcome: "http_rejected", models: [] };
        try {
          const json = JSON.parse(Buffer.concat(parts).toString("utf8"));
          const list = json.models ?? json.data;
          if (response.statusCode === 200 && Array.isArray(list)) {
            result.models = list.slice(0, 1000).map(model => ({
              name: safeLabel(model.name) || safeLabel(model.id),
              aliases: Array.isArray(model.aliases) ? model.aliases.map(safeLabel).filter(Boolean) : [],
              task: safeLabel(model.task) || safeLabel(model.type),
              state: safeLabel(model.state) || safeLabel(model.status),
              capabilities: Array.isArray(model.capabilities) ? model.capabilities.map(safeLabel).filter(Boolean)
                : model.capabilities && typeof model.capabilities === "object"
                  ? Object.entries(model.capabilities).filter(([, value]) => value === true).map(([name]) => safeLabel(name)).filter(Boolean) : [],
            })).filter(model => model.name);
            result.outcome = "catalog_received";
          } else result.errorCode = safeLabel(json.error?.code);
        } catch { result.outcome = "non_json_or_invalid_catalog"; }
        finish(result);
      });
    });
    request.once("error", () => finish({ outcome: "connection_failed" }));
  });
  setTimeout(() => { request?.destroy(); process.exit(1); }, 10000).unref();
} else {
  if (!process.argv.includes("--approved-read-only") || !process.env.SIE_API_KEY)
    throw new Error("Read-only approval and configured SIE key required; no request made.");
  const directory = new URL("../../../.local/aimm-staging-data/trials/", import.meta.url);
  await mkdir(directory, { recursive: true });
  const lock = await open(new URL("model-list-step2.once", directory), "wx", 0o600);
  await lock.close();
  const report = { timestamp: new Date().toISOString(), target, method: "GET",
    requests: 1, inferenceCalls: 0, retries: 0, timeoutMs: 7000, backupStopMs: 10000,
    models: [], stopped: false, dollarUsage: "Not queried; no inference was requested." };
  const started = Date.now();
  try {
    Object.assign(report, await new Promise((resolve, reject) => {
      const child = fork(new URL(import.meta.url), ["--catalog-worker"], {
        env: { PATH: process.env.PATH }, stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      let done = false;
      const finish = (error, data) => {
        if (done) return; done = true; clearTimeout(timer); child.kill();
        if (error) reject(error); else resolve(data);
      };
      const timer = setTimeout(() => finish(new Error("timeout")), 7000);
      child.once("message", data => finish(null, data));
      child.once("error", () => finish(new Error("worker_failed")));
      child.once("exit", () => { if (!done) finish(new Error("worker_stopped")); });
      child.send({ key: process.env.SIE_API_KEY });
    }));
  } catch { report.outcome = "timeout_or_worker_failure"; }
  report.stopped = true; report.elapsedMs = Date.now() - started;
  const pending = JSON.parse(await readFile(new URL("request.json", step), "utf8"));
  report.requestedModel = pending.model;
  report.requestedModelListed = report.models.some(model => model.name === pending.model || model.aliases.includes(pending.model));
  await writeFile(new URL("model-list.json", step), JSON.stringify(report, null, 2) + "\n");
  await writeFile(new URL("model-list.md", step),
    `# Read-only Superlinked SIE model check\n\n` +
    `- Time: ${report.timestamp}\n- Target: GET ${target}\n- HTTP: ${report.httpStatus ?? "not received"}\n` +
    `- Outcome: ${report.outcome}; stopped: true.\n- Requests: 1; inference calls: 0; retries: 0.\n` +
    `- Previously requested model listed: ${report.requestedModelListed}.\n` +
    `- Listing is catalog evidence, not proof that a model is ready, available on this account, or free to execute.\n\n` +
    `| Model | Task | State | Aliases |\n| --- | --- | --- | --- |\n` +
    report.models.map(model => `| ${model.name} | ${model.task || "not reported"} | ${model.state || "not reported"} | ${model.aliases.join(", ")} |`).join("\n") +
    `\n\nNo model was selected, enabled or called. No keys, owner controls, app data, public Git or deployment were changed.\n`);
  console.log(JSON.stringify(report));
}
