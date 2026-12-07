import { randomUUID } from "node:crypto";
import type { BossCommand, BossHit, BossView } from "@workspace/aimm-staging-contracts";

export type StoredBoss = Omit<BossView, "ai" | "environment" | "externalDelivery"> & {
  vault: { cipher: string; pinHash: string; model: string } | null;
  aiState: {
    startedAt: number; enabledUntil: number; totalSeconds: number; sessionId: string;
    requests: number[]; pinFailures: number; pinLockedUntil: number; lastFailure: string;
  };
};
export class BossError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
const roles = ["finance", "sales", "hr", "production", "marketing"];
export function freshBoss(): StoredBoss {
  return {
    revision: 0,
    settings: { businessName: "My business", mode: "core", schedulingEnabled: false,
      workingDays: [1, 2, 3, 4, 5, 6], startHour: 10, endHour: 18, maxSalesCycles: 3, dailyAiRequestCap: 0 },
    managers: [], records: [], reports: [], actions: [], finances: [], plans: [],
    watches: [], briefs: [], analyses: [], intakes: [], audit: [], vault: null,
    aiState: { startedAt: 0, enabledUntil: 0, totalSeconds: 0, sessionId: "", requests: [],
      pinFailures: 0, pinLockedUntil: 0, lastFailure: "" },
  };
}
export function bossDate(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, minute: Number(p.hour) * 60 + Number(p.minute),
    weekday: new Date(`${date}T12:00:00+05:30`).getUTCDay() };
}
export function audit(state: StoredBoss, action: string, entityId: string, now: Date) {
  if (state.audit.length >= 10000) throw new BossError(409, "Audit storage limit reached. Export and archive before adding records.");
  state.revision++;
  state.audit.push({ id: randomUUID(), at: now.toISOString(), action, entityId });
}
function find<T extends { id: string }>(rows: T[], id: string): T {
  const row = rows.find(x => x.id === id);
  if (!row) throw new BossError(404, "Record not found in this business.");
  return row;
}
function evidence(state: StoredBoss, ids: string[]) {
  for (const id of ids) {
    const row = [...state.records, ...state.reports].find(x => x.id === id);
    if (!row || !row.reviewed) throw new BossError(409, "Every source must be a reviewed record in this business.");
  }
}
function createAction(state: StoredBoss, input: Omit<BossView["actions"][number],
  "id" | "createdAt" | "status" | "approvedAt" | "deliveredAt">, now: Date) {
  if (state.actions.length >= 2000) throw new BossError(409, "Action limit reached; export and archive first.");
  const row = { ...input, id: randomUUID(), createdAt: now.toISOString(),
    status: "draft" as const, approvedAt: null, deliveredAt: null };
  state.actions.push(row);
  audit(state, "draft_created", row.id, now);
}
export function runBossClock(state: StoredBoss, now: Date) {
  for (const watch of state.watches.filter(w => w.status === "active")) {
    const pending = state.actions.some(a => a.managerId === watch.managerId && a.kind === "sales_checkpoint"
      && ["draft", "approved"].includes(a.status));
    const consent = state.managers.some(m => m.id === watch.managerId && m.consent);
    if (!consent || now.getTime() >= Date.parse(watch.endsAt)
      || (watch.cycles >= state.settings.maxSalesCycles && !pending)) {
      watch.status = consent ? "expired" : "stopped";
      for (const a of state.actions.filter(a => a.managerId === watch.managerId && a.kind === "sales_checkpoint"
        && ["draft", "approved"].includes(a.status))) a.status = "cancelled";
      audit(state, consent ? "watch_expired" : "watch_stopped_no_consent", watch.id, now);
    }
  }
  const { date, minute, weekday } = bossDate(now);
  if (!state.settings.schedulingEnabled || !state.settings.workingDays.includes(weekday)) return;
  const inHours = minute >= state.settings.startHour * 60 && minute < state.settings.endHour * 60;
  // Create today's request only within the 10:00 minute; never backfill late sends.
  if (inHours && minute === 600) {
    for (const manager of state.managers.filter(m => m.consent)) {
      if (!state.actions.some(a => a.managerId === manager.id && a.date === date && a.kind === "daily_request")) {
        createAction(state, { managerId: manager.id, date, kind: "daily_request", evidenceIds: [],
          text: `Good morning ${manager.name}. Please share today's ${manager.role} report, key figures, problems and support needed. This is an AI-assisted request prepared for review.` }, now);
      }
    }
  }
  for (const request of state.actions.filter(a => a.date === date && a.kind === "daily_request"
    && a.status === "delivery_recorded" && a.deliveredAt)) {
    const received = state.reports.some(r => r.managerId === request.managerId && r.date === date);
    if (received) {
      for (const reminder of state.actions.filter(a => a.managerId === request.managerId
        && a.date === date && a.kind === "reminder" && ["draft", "approved"].includes(a.status))) {
        reminder.status = "cancelled"; audit(state, "reminder_cancelled_by_reply", reminder.id, now);
      }
    } else if (inHours && now.getTime() - Date.parse(request.deliveredAt!) >= 15 * 60000
      && state.managers.some(m => m.id === request.managerId && m.consent)
      && !state.actions.some(a => a.managerId === request.managerId && a.date === date && a.kind === "reminder")) {
      createAction(state, { managerId: request.managerId, date, kind: "reminder", evidenceIds: [],
        text: "Please share the pending daily report or tell us when it will be ready. Thank you." }, now);
    }
  }
  for (const watch of state.watches.filter(w => w.status === "active")) {
    if (now.getTime() >= Date.parse(watch.endsAt)) {
      watch.status = "expired"; audit(state, "watch_expired", watch.id, now); continue;
    }
    if (!inHours || now.getTime() < Date.parse(watch.nextAt)) continue;
    if (!state.managers.some(m => m.id === watch.managerId && m.consent)) {
      watch.status = "stopped"; audit(state, "watch_stopped_no_consent", watch.id, now); continue;
    }
    // Never stack a second unresolved request, queue catch-up floods or auto-send.
    const pending = state.actions.some(a => a.managerId === watch.managerId
      && a.kind === "sales_checkpoint" && ["draft", "approved"].includes(a.status));
    if (!pending) {
      createAction(state, { managerId: watch.managerId, date, kind: "sales_checkpoint", evidenceIds: [],
        text: `Please update progress for: ${watch.issue}. Target: ${watch.target} ${watch.unit}. Include evidence and blockers.` }, now);
      watch.cycles++; watch.nextAt = new Date(now.getTime() + 2 * 3600000).toISOString();
      audit(state, "sales_checkpoint_planned", watch.id, now);
    }
  }
}
export function applyBossCommand(state: StoredBoss, cmd: BossCommand, now: Date) {
  const p = cmd.payload;
  if (state.records.length + state.reports.length + state.plans.length >= 3000
    && ["record_save", "report_save", "plan_save"].includes(cmd.action))
    throw new BossError(409, "Business-record limit reached. Export and archive first.");
  switch (cmd.action) {
    case "settings":
      state.settings = cmd.payload;
      if (!cmd.payload.schedulingEnabled) {
        for (const w of state.watches.filter(w => w.status === "active")) w.status = "stopped";
        for (const a of state.actions.filter(a => ["daily_request", "reminder", "sales_checkpoint"].includes(a.kind)
          && ["draft", "approved"].includes(a.status))) a.status = "cancelled";
      }
      break;
    case "manager_save": {
      const q = cmd.payload;
      const existing = q.id ? find(state.managers, q.id) : null;
      if (state.managers.some(m => m.role === q.role && m.id !== q.id))
        throw new BossError(409, "Each department has one assigned manager.");
      if (!existing && state.managers.length >= roles.length) throw new BossError(409, "Five manager departments are supported.");
      if (existing) Object.assign(existing, q);
      else state.managers.push({ ...q, id: randomUUID() });
      if (!q.consent && q.id) {
        for (const a of state.actions.filter(a => a.managerId === q.id && ["draft", "approved"].includes(a.status))) a.status = "cancelled";
        for (const w of state.watches.filter(w => w.managerId === q.id && w.status === "active")) w.status = "stopped";
      }
      break;
    }
    case "manager_delete": {
      find(state.managers, cmd.payload.id);
      if (state.reports.some(r => r.managerId === cmd.payload.id)
        || state.actions.some(a => a.managerId === cmd.payload.id)
        || state.plans.some(a => a.managerId === cmd.payload.id)
        || state.watches.some(a => a.managerId === cmd.payload.id)
        || state.briefs.some(a => a.managerId === cmd.payload.id))
        throw new BossError(409, "Manager has history. Revoke consent instead of deleting audit references.");
      state.managers = state.managers.filter(m => m.id !== cmd.payload.id); break;
    }
    case "record_save": {
      const q = cmd.payload;
      if (q.id) {
        const row = find(state.records, q.id);
        const inUse = [...state.finances.flatMap(f => f.sourceIds), ...state.plans.flatMap(f => f.evidenceIds),
          ...state.actions.flatMap(f => f.evidenceIds), ...state.briefs.flatMap(f => f.evidenceIds),
          ...state.analyses.flatMap(f => f.evidenceIds)].includes(q.id);
        if (inUse) throw new BossError(409, "Referenced evidence is immutable. Add a correction as a new record.");
        Object.assign(row, { title: q.title, text: q.text, date: q.date, role: q.role, reviewed: q.reviewed });
      } else state.records.push({ id: randomUUID(), title: q.title, text: q.text, date: q.date,
        role: q.role, reviewed: q.reviewed, classification: "business_record", createdAt: now.toISOString() });
      break;
    }
    case "record_delete": {
      const q = cmd.payload;
      find(state.records, q.id);
      if ([...state.finances.flatMap(f => f.sourceIds), ...state.plans.flatMap(f => f.evidenceIds),
        ...state.actions.flatMap(f => f.evidenceIds), ...state.briefs.flatMap(f => f.evidenceIds),
        ...state.analyses.flatMap(f => f.evidenceIds)].includes(q.id))
        throw new BossError(409, "Referenced evidence cannot be removed; retain it and add a correction.");
      state.records = state.records.filter(r => r.id !== q.id); break;
    }
    case "report_save": {
      const q = cmd.payload;
      find(state.managers, q.managerId);
      // Append revisions so an older cited report is never silently overwritten.
      state.reports.push({ ...q, id: randomUUID(), createdAt: now.toISOString(), updatedAt: now.toISOString() });
      for (const a of state.actions.filter(a => a.managerId === q.managerId && a.date === q.date
        && a.kind === "reminder" && ["draft", "approved"].includes(a.status))) a.status = "cancelled";
      break;
    }
    case "action_create": {
      const q = cmd.payload; const manager = find(state.managers, q.managerId);
      if (!manager.consent) throw new BossError(409, "Manager consent is required.");
      evidence(state, q.evidenceIds);
      createAction(state, q, now); break;
    }
    case "action_approve":
    case "action_cancel":
    case "action_delivery": {
      const row = find(state.actions, cmd.payload.id);
      if (cmd.action === "action_cancel") {
        if (row.status === "delivery_recorded") throw new BossError(409, "Cannot undo recorded delivery.");
        row.status = "cancelled"; break;
      }
      const manager = find(state.managers, row.managerId);
      if (!manager.consent) throw new BossError(409, "Manager consent has been removed.");
      if (cmd.action === "action_approve") {
        if (row.status !== "draft") throw new BossError(409, "Only a draft can be approved.");
        row.status = "approved"; row.approvedAt = now.toISOString();
      } else {
        if (row.status !== "approved") throw new BossError(409, "Only an approved action can have manually confirmed delivery.");
        row.status = "delivery_recorded"; row.deliveredAt = now.toISOString();
      }
      break;
    }
    case "finance_save": {
      const q = cmd.payload;
      evidence(state, q.sourceIds);
      if (q.sourceIds.some(id => [...state.records, ...state.reports].find(r => r.id === id)?.date !== q.date))
        throw new BossError(409, "Financial evidence must match the reporting date.");
      state.finances.push({ ...q, id: randomUUID(), createdAt: now.toISOString() }); break;
    }
    case "plan_save": {
      const q = cmd.payload; find(state.managers, q.managerId); evidence(state, q.evidenceIds);
      if (Date.parse(q.deadline) <= now.getTime()) throw new BossError(400, "Choose a future review deadline.");
      state.plans.push({ ...q, id: randomUUID(), status: "proposed", createdAt: now.toISOString() }); break;
    }
    case "plan_approve": {
      const row = find(state.plans, cmd.payload.id);
      if (row.status !== "proposed") throw new BossError(409, "Only a proposed plan can be approved.");
      evidence(state, row.evidenceIds); row.status = "approved"; break;
    }
    case "plan_resolve": {
      const row = find(state.plans, cmd.payload.id);
      if (row.status !== "approved") throw new BossError(409, "Approve a plan before recording resolution.");
      row.status = "resolved"; break;
    }
    case "watch_start": {
      const q = cmd.payload; const manager = find(state.managers, q.managerId);
      if (manager.role !== "sales" || !manager.consent) throw new BossError(409, "Assign a consenting Sales manager first.");
      if (state.watches.some(w => w.managerId === q.managerId && w.status === "active"))
        throw new BossError(409, "This manager already has an active watch.");
      const clock = bossDate(now), end = bossDate(new Date(q.endsAt));
      if (clock.date !== end.date || Date.parse(q.endsAt) <= now.getTime()
        || end.minute > state.settings.endHour * 60 || clock.minute < state.settings.startHour * 60
        || !state.settings.workingDays.includes(clock.weekday))
        throw new BossError(400, "Watch must start during a working day and end today within approved business hours.");
      state.watches.push({ id: randomUUID(), managerId: q.managerId, issue: q.issue, target: q.target, unit: q.unit,
        latestValue: null, cycles: 0, nextAt: new Date(now.getTime() + 2 * 3600000).toISOString(),
        endsAt: q.endsAt, status: "active" }); break;
    }
    case "watch_update": {
      const q = cmd.payload; const row = find(state.watches, q.id); evidence(state, [q.sourceId]);
      if (row.status !== "active") throw new BossError(409, "This watch is no longer active.");
      if ([...state.records, ...state.reports].find(r => r.id === q.sourceId)?.date !== bossDate(now).date)
        throw new BossError(409, "Progress evidence must be from today.");
      const progressSource = state.records.find(r => r.id === q.sourceId);
      const reportSource = state.reports.find(r => r.id === q.sourceId);
      if (progressSource ? progressSource.role !== "sales" : reportSource?.managerId !== row.managerId)
        throw new BossError(409, "Progress evidence must concern Sales and this manager.");
      row.latestValue = q.value;
      if (q.value >= row.target) {
        row.status = "recovered";
        for (const a of state.actions.filter(a => a.managerId === row.managerId
          && a.kind === "sales_checkpoint" && ["draft", "approved"].includes(a.status))) a.status = "cancelled";
      }
      break;
    }
    case "watch_stop": {
      const watch = find(state.watches, cmd.payload.id); watch.status = "stopped";
      for (const a of state.actions.filter(a => a.managerId === watch.managerId && a.kind === "sales_checkpoint"
        && ["draft", "approved"].includes(a.status))) a.status = "cancelled";
      break;
    }
    case "brief_save": {
      const q = cmd.payload, finance = find(state.finances, q.financeId);
      if (!finance.reviewed || !finance.costsComplete || finance.revenueMinor >= finance.costsMinor)
        throw new BossError(409, "Only reviewed, complete negative-profit evidence creates a loss brief.");
      evidence(state, finance.sourceIds); find(state.managers, q.managerId);
      if (state.briefs.some(b => b.financeId === q.financeId)) throw new BossError(409, "This financial record already has a recovery brief.");
      if (Date.parse(q.deadline) <= now.getTime()) throw new BossError(400, "Choose a future review deadline.");
      state.briefs.push({ ...q, id: randomUUID(), lossMinor: finance.costsMinor - finance.revenueMinor,
        evidenceIds: finance.sourceIds, status: "draft", ownerDecision: "", createdAt: now.toISOString() }); break;
    }
    case "brief_submit": {
      const row = find(state.briefs, cmd.payload.id);
      if (row.status !== "draft") throw new BossError(409, "Only a draft brief can be submitted.");
      row.status = "awaiting_owner"; break;
    }
    case "brief_decide": {
      const row = find(state.briefs, cmd.payload.id);
      if (row.status !== "awaiting_owner") throw new BossError(409, "Submit the brief before recording the owner's decision.");
      row.ownerDecision = cmd.payload.decision; row.status = "decided"; break;
    }
    case "stop":
      state.settings.schedulingEnabled = false;
      for (const w of state.watches.filter(w => w.status === "active")) w.status = "stopped";
      for (const a of state.actions.filter(a => ["draft", "approved"].includes(a.status))) a.status = "cancelled";
      break;
    case "tick": runBossClock(state, now); break;
    case "vault_save":
    case "vault_delete":
    case "ai_enable":
    case "ai_disable": throw new BossError(500, "AI commands must use the protected guard handler.");
  }
  const entityId = "id" in p && typeof p.id === "string" ? p.id : "";
  audit(state, cmd.action, entityId, now);
}
export function searchBoss(state: StoredBoss, query: string): BossHit[] {
  // Only explicit reviewed business records/reports: no policy/document loader.
  const terms = [...new Set(query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].filter(t => t.length > 1);
  const latestReports = state.reports.filter((r, i, all) => !all.slice(i + 1).some(n =>
    n.managerId === r.managerId && n.date === r.date));
  const docs: BossHit[] = [
    ...state.records.filter(r => r.reviewed && r.classification === "business_record").map(r =>
      ({ id: r.id, title: r.title, text: r.text, date: r.date, sourceType: "record" as const, score: 0 })),
    ...latestReports.filter(r => r.reviewed).map(r => ({ id: r.id,
      title: `${state.managers.find(m => m.id === r.managerId)?.role || "Manager"} report`,
      text: r.text, date: r.date, sourceType: "report" as const, score: 0 })),
  ];
  return docs.map(d => {
    const content = `${d.title} ${d.text} ${d.date}`.toLocaleLowerCase();
    return { ...d, score: terms.reduce((n, t) => n + (content.includes(t) ? 1 : 0), 0) };
  }).filter(d => d.score > 0).sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
    .slice(0, 6).map(d => ({ ...d, text: d.text.slice(0, 2400) }));
}
export function closeBossAi(state: StoredBoss, now: number) {
  if (state.aiState.startedAt) {
    state.aiState.totalSeconds += Math.max(0, Math.min(now, state.aiState.enabledUntil) - state.aiState.startedAt) / 1000;
  }
  state.aiState.startedAt = 0; state.aiState.enabledUntil = 0; state.aiState.sessionId = "";
}
export function publicBossView(state: StoredBoss, executionApproved = false, now = Date.now()): BossView {
  if (!state.vault || !executionApproved || state.aiState.enabledUntil <= now) closeBossAi(state, now);
  const { vault, aiState, ...view } = state;
  const today = bossDate(new Date(now)).date;
  return { ...view, ai: { enabled: Boolean(aiState.enabledUntil > now && vault && executionApproved), configured: Boolean(vault),
    pinConfigured: Boolean(vault?.pinHash), model: vault?.model || "",
    requestsRemaining: Math.max(0, 5 - aiState.requests.filter(t => t > now - 3600000).length),
    enabledUntil: aiState.enabledUntil > now ? new Date(aiState.enabledUntil).toISOString() : null,
    totalUsageSeconds: aiState.totalSeconds + (aiState.startedAt ? Math.max(0, Math.min(now, aiState.enabledUntil) - aiState.startedAt) / 1000 : 0),
    executionApproved, dailyRequestsUsed: aiState.requests.filter(t => bossDate(new Date(t)).date === today).length,
    dailyRequestsLimit: state.settings.dailyAiRequestCap,
    reason: !executionApproved ? "Operator approval is OFF. No paid AI request can start."
      : !vault ? "Save your own SIE key and Boss model before enabling AI."
      : aiState.lastFailure || "PIN-protected AI; two-minute window, no retries or fallback." },
  environment: "protected_staging", externalDelivery: "disabled" };
}
