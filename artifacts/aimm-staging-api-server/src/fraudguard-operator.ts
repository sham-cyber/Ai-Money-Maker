// Operator-only command. Never imported by the web server, and never run at
// startup. No SIE/SDK/provider imports. No approval route exists in the app.
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHmac, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { inspectReceiverTarget, HEALTH_PATH, ANOMALY_PATH } from "./fraudguard-config";
import { claimOfflineTrial, TRIAL_POLICY } from "./fraudguard-offline";

export async function consumePermission(
  dir: string, approval: string, event: boolean, now = Date.now(),
) {
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(approval)) throw new Error("A unique operator approval identifier of 16–100 safe characters is required.");
  await mkdir(dir, { recursive: true });
  // Fail closed on contention or stale lock; never delete another process's
  // lock, reset the ledger or retry automatically.
  const lockPath = path.join(dir, "operator-ledger.lock");
  const lock = await open(lockPath, "wx", 0o600);
  try {
    const ledgerPath = path.join(dir, "operator-ledger.json");
    let previous = null;
    try { previous = JSON.parse(await readFile(ledgerPath, "utf8")); }
    catch (error: any) { if (error.code !== "ENOENT") throw new Error("Ledger is unreadable; stop without sending."); }
    if (previous !== null && (
      typeof previous.date !== "string" || !Number.isInteger(previous.attempts) ||
      !Number.isInteger(previous.events) || previous.attempts < 0 || previous.events < 0 ||
      !Array.isArray(previous.consumedApprovals) ||
      !previous.consumedApprovals.every((id: unknown) => typeof id === "string") ||
      (previous.lastAttemptAt !== null && !Number.isFinite(previous.lastAttemptAt))
    )) throw new Error("Ledger is invalid; stop without sending.");
    if (previous?.consumedApprovals.includes(approval)) throw new Error("Approval was already consumed; do not retry.");
    const claim = claimOfflineTrial(previous, now, approval);
    if (event && !claim.allowed) throw new Error(`Sender stopped: ${claim.reason}`);
    const state = event ? claim.state : {
      ...(previous ?? claimOfflineTrial(null, now, null).state),
      consumedApprovals: [...(previous?.consumedApprovals ?? []), approval],
    };
    const temp = `${ledgerPath}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(state), { mode: 0o600 });
    await rename(temp, ledgerPath); // Persisted BEFORE any network request.
    return { attempts: state.attempts, countedEvents: state.events, istDate: state.date };
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

// Real transport is callable ONLY by the explicit operator entry below.
// The 2s timer destroys the socket; the independent 3s timer also ends waiting.
export function pinnedHttpsRequest(
  target: string, method: "GET" | "POST", bearer: string | null, body?: string,
): Promise<{ status: number; requestId: string | null; safeMessage: string }> {
  const url = new URL(target);
  if (!inspectReceiverTarget(url.origin).baseUrl ||
      ![HEALTH_PATH, ANOMALY_PATH].includes(url.pathname) ||
      url.search || url.hash || url.username || url.password ||
      (method === "GET" && url.pathname !== HEALTH_PATH) ||
      (method === "POST" && url.pathname !== ANOMALY_PATH)) {
    throw new Error("Unapproved request target.");
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    let primary: ReturnType<typeof setTimeout>;
    let backup: ReturnType<typeof setTimeout>;
    const finish = (error?: Error, result?: { status: number; requestId: string | null; safeMessage: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(primary); clearTimeout(backup);
      if (error) reject(error); else resolve(result!);
    };
    const request = https.request(url, {
      method, agent: false, rejectUnauthorized: true,
      headers: {
        Accept: "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {}),
      },
    }, response => {
      // Do not collect arbitrary response content or follow any redirect.
      response.resume();
      response.once("error", () => finish(new Error("response_error_no_retry")));
      response.once("end", () => {
        const status = response.statusCode ?? 0;
        const rawId = response.headers["x-request-id"] ?? response.headers["request-id"];
        const requestId = typeof rawId === "string" && /^[A-Za-z0-9_.:-]{1,120}$/.test(rawId) && rawId !== bearer ? rawId : null;
        finish(undefined, {
          status, requestId,
          safeMessage: status === 202 ? "HTTP accepted; dashboard storage is not yet verified."
            : status >= 300 && status < 400 ? "Redirect refused; no retry."
            : status >= 200 && status < 300 ? "HTTP success; key and company verification require receiver evidence."
            : "HTTP rejected or failed; no retry. Response body intentionally omitted.",
        });
      });
    });
    request.once("error", () => finish(new Error("request_failed_or_primary_timeout_no_retry")));
    primary = setTimeout(() => request.destroy(new Error("primary_timeout")), TRIAL_POLICY.primaryAbortMs);
    backup = setTimeout(() => {
      request.destroy();
      finish(new Error("backup_timeout_no_retry"));
    }, TRIAL_POLICY.backupStopMs);
    if (body) request.write(body);
    request.end();
  });
}

async function main() {
  const directory = path.resolve(import.meta.dirname, "../../../.local/aimm-staging-checks");
  const args = process.argv.slice(2);
  const readArg = (name: string) => args[args.indexOf(name) + 1];
  const event = args.includes("--one-synthetic-anomaly");
  const health = args.includes("--get-health-only");
  if (event === health || !args.includes("--explicit-operator-approval") || !args.includes("--approval-id")) {
    throw new Error("Locked. Requires separate explicit operator approval, a single action and a unique approval ID. No request made.");
  }
  const target = inspectReceiverTarget(process.env.STAGING_FRAUDGUARD_RECEIVER_URL);
  if (!target.baseUrl) throw new Error(target.issue!);
  const sender = process.env.STAGING_FRAUDGUARD_CLIENT_KEY?.trim();
  const hmac = process.env.STAGING_FRAUDGUARD_PROFILE_HMAC_KEY?.trim();
  if (event) {
    if (!sender || !hmac || /[\r\n]/.test(sender)) throw new Error("Dedicated staging sender/HMAC setup is missing or invalid.");
    if (!args.includes("--receiver-readiness-file")) throw new Error("Confirmed company receiver readiness is required; health alone is insufficient.");
    const confirmed = JSON.parse(await readFile(readArg("--receiver-readiness-file"), "utf8"));
    if (confirmed.host !== new URL(target.baseUrl).host ||
        confirmed.contract60Seconds !== true || confirmed.enabled !== true ||
        confirmed.senderKeyVerified !== true || confirmed.companyVerified !== true ||
        typeof confirmed.remainingEvents !== "number" || confirmed.remainingEvents < 1 ||
        !Number.isFinite(Date.parse(confirmed.checkedAt)) ||
        Date.now() - Date.parse(confirmed.checkedAt) < 0 ||
        Date.now() - Date.parse(confirmed.checkedAt) > 15 * 60000) {
      throw new Error("Receiver readiness is missing, stale or unsuitable. No request made.");
    }
  }
  const approval = readArg("--approval-id");
  const counters = await consumePermission(directory, approval, event);
  const url = `${target.baseUrl}${event ? ANOMALY_PATH : HEALTH_PATH}`;
  const payload = event ? JSON.stringify({
    event_id: randomUUID(), timestamp: new Date().toISOString(),
    source_app: "ai_money_maker", window_seconds: 60, anomaly_type: "call_velocity",
    provider: "sie", profile_ref: createHmac("sha256", hmac!).update("staging-synthetic-fixture").digest("hex"),
    observed_value: 15, owner_baseline: 5, observed_to_baseline_multiplier: 3,
  }) : undefined;
  // The event is synthetic; provider="sie" is a metadata label, not a model call.
  const report = {
    timestamp: new Date().toISOString(), target: url, method: event ? "POST" : "GET",
    ...counters, sendingEnabledAfter: false, retries: 0,
    dashboardVerified: false, outcome: "failed_or_unknown",
    httpStatus: null as number | null, requestId: null as string | null,
    safeMessage: "No retry; permission remains consumed.",
  };
  try {
    const result = await pinnedHttpsRequest(url, event ? "POST" : "GET", event ? sender! : null, payload);
    report.httpStatus = result.status; report.requestId = result.requestId;
    report.safeMessage = result.safeMessage;
    report.outcome = result.status >= 200 && result.status < 300 ? "http_success_only" : "http_rejected";
  } catch { /* Never log errors that could contain credentials or request data. */ }
  const output = path.join(directory, "last-operator-result.json");
  await writeFile(output, JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
}
if (import.meta.url.startsWith("file:") && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error("Operator check stopped safely. Check local configuration, unique permission, date limits and confirmed receiver readiness. No automatic retry.");
    process.exitCode = 1;
  });
}
