import { Router } from "express";
import { randomUUID } from "node:crypto";
import { bossCommandSchema, bossSearchSchema, bossAnalyzeInputSchema, bossViewSchema, bossSearchResultSchema, bossIntakeInputSchema } from "@workspace/aimm-staging-contracts";
import { bossAuthConfigured, bossUser } from "./auth.ts";
import { withBoss, allBossOwners, encryptBossKey, hashBossPin, verifyBossPin, decryptBossKey } from "./store.ts";
import { applyBossCommand, audit, BossError, closeBossAi, publicBossView, runBossClock, searchBoss } from "./engine.ts";
import { bossExecutionApproved, callBossOnce, stopBossRequest, reserveBossRequest } from "./provider.ts";
import { logger } from "../snapshot/lib/logger";
import { createIntake, completeIntake, lookupWebsite, stopWebsiteLookup, stopIntakeRows, websiteGeneration } from "./website-intake.ts";

const router = Router();
const requestBudgets = new Map<string, { minute: number; count: number }>();
router.get("/private-boss/session", async (req, res) => {
  res.json({ configured: await bossAuthConfigured(), authenticated: Boolean(await bossUser(req)),
    environment: "protected_staging", aiEnabled: false, aiExecutionApproved: bossExecutionApproved, externalDelivery: "disabled" });
});
router.use("/private-boss", async (req, res, next) => {
  const userId = await bossUser(req);
  if (!userId) { res.status(401).json({ error: "Private sign-in is required. The shared staging identity grants no access." }); return; }
  if (req.method !== "GET") {
    const origin = req.get("origin");
    let sameOrigin = false;
    try { sameOrigin = Boolean(origin && new URL(origin).host === req.get("host")); } catch { /* deny malformed origin */ }
    if (!sameOrigin) {
      res.status(403).json({ error: "Same-origin browser request required." }); return;
    }
    if (!req.is("application/json")) { res.status(415).json({ error: "JSON request required." }); return; }
  }
  if (requestBudgets.size > 10000) {
    for (const [id, budget] of requestBudgets) if (budget.minute < Math.floor(Date.now() / 60000)) requestBudgets.delete(id);
  }
  const minute = Math.floor(Date.now() / 60000);
  const budget = requestBudgets.get(userId);
  if (budget?.minute === minute && budget.count >= 60) { res.status(429).json({ error: "Please wait before more workspace requests." }); return; }
  requestBudgets.set(userId, { minute, count: budget?.minute === minute ? budget.count + 1 : 1 });
  res.locals.bossOwner = userId;
  next();
});
router.get("/private-boss/workspace", async (_req, res) => {
  res.json(await withBoss(res.locals.bossOwner, state => {
    runBossClock(state, new Date());
    return bossViewSchema.parse(publicBossView(state, bossExecutionApproved));
  }));
});
router.post("/private-boss/command", async (req, res) => {
  const input = bossCommandSchema.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: input.error.issues[0]?.message || "Invalid command" }); return; }
  const command = input.data;
  if (command.action === "stop") stopWebsiteLookup(res.locals.bossOwner);
  if (command.action === "ai_enable" && !bossExecutionApproved) {
    res.status(423).json({ error: "Operator approval is OFF. No PIN can enable paid AI in this staging session." }); return;
  }
  if (["stop", "ai_disable", "vault_delete", "vault_save"].includes(command.action)) stopBossRequest(res.locals.bossOwner);
  // Secrets are never returned, copied into audit entries or sent to a provider.
  const vault = command.action === "vault_save" ? {
    cipher: await encryptBossKey(command.payload.sieKey),
    pinHash: await hashBossPin(command.payload.pin), model: command.payload.model,
  } : null;
  const result = await withBoss(res.locals.bossOwner, async state => {
    const now = new Date();
    if (["stop", "ai_disable", "vault_delete", "vault_save"].includes(command.action))
      for (const row of state.analyses.filter(a => a.status === "running")) row.status = "failed";
    if (command.action === "vault_save") {
      closeBossAi(state, now.getTime()); state.vault = vault; state.aiState.lastFailure = ""; audit(state, "vault_saved", "", now);
    } else if (command.action === "vault_delete") {
      closeBossAi(state, now.getTime()); state.vault = null; audit(state, "vault_deleted_ai_off", "", now);
    } else if (command.action === "ai_disable") {
      closeBossAi(state, now.getTime()); audit(state, "ai_disabled", "", now);
    } else if (command.action === "ai_enable") {
      if (state.aiState.pinLockedUntil > now.getTime()) return { error: "AI PIN is temporarily locked. Try again later." };
      if (!state.vault) return { error: "Save your own SIE key and model first." };
      // Failure counters commit even for an incorrect PIN; never throw/roll back.
      if (!(await verifyBossPin(command.payload.pin, state.vault.pinHash))) {
        state.aiState.pinFailures++;
        if (state.aiState.pinFailures >= 5) state.aiState.pinLockedUntil = now.getTime() + 30 * 60000;
        audit(state, "ai_pin_rejected", "", now);
        return { error: "AI PIN was not accepted." };
      }
      if (state.settings.dailyAiRequestCap === 0) return { error: "Approve a nonzero daily request budget first." };
      closeBossAi(state, now.getTime()); state.aiState.startedAt = now.getTime();
      state.aiState.enabledUntil = now.getTime() + 120000;
      state.aiState.sessionId = randomUUID();
      state.aiState.pinFailures = 0; state.aiState.pinLockedUntil = 0;
      state.aiState.lastFailure = "";
      audit(state, "ai_enabled_two_minutes", "", now);
    } else {
      if (command.action === "stop") { closeBossAi(state, now.getTime()); stopIntakeRows(state); }
      applyBossCommand(state, command, now);
    }
    return bossViewSchema.parse(publicBossView(state, bossExecutionApproved));
  });
  if ("error" in result) { res.status(403).json(result); return; }
  res.json(result);
});
router.post("/private-boss/search", async (req, res) => {
  const input = bossSearchSchema.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Enter a search question between 2 and 500 characters." }); return; }
  const hits = await withBoss(res.locals.bossOwner, state => searchBoss(state, input.data.query));
  res.json(bossSearchResultSchema.parse({
    query: input.data.query, hits, modelCalled: false,
    explanation: hits.length ? "Reviewed sources from your business only. Search results are evidence, not model-generated conclusions."
      : "No reviewed matching business evidence was found. No answer has been invented.",
  }));
});
router.post("/private-boss/website-intake", async (req, res) => {
  const parsed = bossIntakeInputSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid department intake." }); return; }
  const owner = res.locals.bossOwner, input = parsed.data;
  const generation = websiteGeneration(owner);
  const deadline = Date.now() + 7000;
  const id = await withBoss(owner, state => createIntake(state, input, new Date()));
  if (input.mode === "search") {
    try {
      const result = await lookupWebsite(owner, input, generation, deadline);
      await withBoss(owner, state => completeIntake(state, id, result, new Date()));
    } catch (error) {
      await withBoss(owner, state => completeIntake(state, id, {
        status: error instanceof BossError && error.status === 504 ? "timeout" : "failed",
        note: "Stopped without retry. The page was unavailable, unsafe, redirected, oversized or exceeded the 7-second limit. No other page or model was called.",
      }, new Date()));
    }
  }
  res.json(await withBoss(owner, state => bossViewSchema.parse(publicBossView(state, bossExecutionApproved))));
});
router.post("/private-boss/analyze", async (req, res) => {
  if (!bossExecutionApproved) {
    res.status(423).json({ error: "Operator approval is OFF. No request, retry or fallback was made.", code: "STAGING_AI_OFF", modelCalled: false }); return;
  }
  const input = bossAnalyzeInputSchema.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Enter a question between 2 and 500 characters." }); return; }
  const owner = res.locals.bossOwner;
  const request = await withBoss(owner, state => {
    const now = Date.now(), sources = searchBoss(state, input.data.query);
    if (!sources.length) throw new BossError(409, "No reviewed matching evidence. No model was called.");
    if (state.analyses.some(a => a.status === "running")) throw new BossError(409, "A request is already reserved. Stop it before starting another.");
    if (state.analyses.length >= 500) throw new BossError(409, "Analysis archive is full; export and archive before continuing.");
    reserveBossRequest(state, now);
    const analysisId = randomUUID();
    state.analyses.push({ id: analysisId, question: input.data.query, instructions: input.data.instructions, summary: "",
      evidenceIds: sources.map(s => s.id), questions: [], model: state.vault!.model, status: "running", createdAt: new Date(now).toISOString() });
    return { cipher: state.vault!.cipher, model: state.vault!.model, mode: state.settings.mode, sources,
      analysisId,
      sessionId: state.aiState.sessionId,
      timeoutMs: Math.min(state.aiState.enabledUntil - now, state.aiState.startedAt + 180000 - now) };
  });
  try {
    const result = await callBossOnce(owner, { ...request, key: await decryptBossKey(request.cipher), question: input.data.query, instructions: input.data.instructions });
    await withBoss(owner, state => {
      if (!state.vault || state.aiState.enabledUntil <= Date.now() || state.aiState.sessionId !== request.sessionId
        || state.analyses.find(a => a.id === request.analysisId)?.status !== "running")
        throw new BossError(423, "AI was stopped or expired; late result was not accepted.");
      const row = state.analyses.find(a => a.id === request.analysisId)!;
      Object.assign(row, result, { status: "completed" });
      closeBossAi(state, Date.now());
      audit(state, "sie_analysis_completed", request.analysisId, new Date());
    });
    res.json({ analysisId: request.analysisId, ...result, sources: request.sources, modelCalled: true, status: "proposal_for_review" });
  } catch (error) {
    await withBoss(owner, state => {
      if (state.aiState.sessionId === request.sessionId) {
        closeBossAi(state, Date.now()); state.aiState.lastFailure = "Last request stopped or failed; no retry or fallback.";
      }
      const row = state.analyses.find(a => a.id === request.analysisId); if (row) row.status = "failed";
      audit(state, "sie_analysis_stopped", "", new Date()); });
    throw error;
  }
});
router.use((err: unknown, _req: unknown, res: any, _next: unknown) => {
  if (err instanceof BossError) { res.status(err.status).json({ error: err.message }); return; }
  logger.error({ category: "private_boss_failure" }, "Protected Boss operation failed; details withheld.");
  res.status(500).json({ error: "Protected operation failed. No external action was made." });
});

export async function startBossDraftClock() {
  // A restart never resumes an AI session or replays an in-flight request.
  for (const owner of await allBossOwners()) await withBoss(owner, state => {
    closeBossAi(state, Date.now());
    stopIntakeRows(state);
    for (const row of state.analyses.filter(a => a.status === "running")) row.status = "failed";
  });
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const owner of await allBossOwners())
        await withBoss(owner, state => runBossClock(state, new Date()));
    } catch { logger.error({ category: "private_boss_clock" }, "Boss draft clock failed; no external delivery is possible."); }
    finally { busy = false; }
  }, 30000);
  timer.unref();
  return timer;
}
export default router;
