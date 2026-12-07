import { z } from "zod/v4";

export const roleSchema = z.enum(["finance", "sales", "hr", "production", "marketing"]);
const short = z.string().trim().min(1).max(160);
const text = z.string().trim().min(1).max(12000);
const id = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
const money = z.number().int().min(0).max(1000000000000);
const hour = z.number().int().min(0).max(23);
const iso = z.iso.datetime();
const phone = z.string().max(16).refine(v => v === "" || /^\+[1-9]\d{7,14}$/.test(v), "Use an international +country-code number.");
export const bossSettingsSchema = z.object({
  businessName: short,
  mode: z.enum(["core", "royal"]),
  schedulingEnabled: z.boolean(),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  startHour: hour,
  endHour: z.number().int().min(1).max(24),
  maxSalesCycles: z.number().int().min(1).max(6),
  dailyAiRequestCap: z.number().int().min(0).max(10),
}).strict().refine(s => s.endHour > s.startHour, "End hour must be after start hour.");
export const bossManagerSchema = z.object({
  id, name: short, role: roleSchema, phone,
  consent: z.boolean(),
});
export const bossRecordSchema = z.object({
  id, title: short, text, date: day,
  role: roleSchema, reviewed: z.boolean(), createdAt: iso,
  classification: z.literal("business_record"),
});
export const bossReportSchema = z.object({
  id, managerId: id, date: day, text, reviewed: z.boolean(),
  createdAt: iso, updatedAt: iso,
});
export const bossActionSchema = z.object({
  id, managerId: id, date: day,
  kind: z.enum(["daily_request", "reminder", "explanation", "sales_checkpoint", "recovery"]),
  text, status: z.enum(["draft", "approved", "delivery_recorded", "cancelled"]),
  createdAt: iso, approvedAt: iso.nullable(), deliveredAt: iso.nullable(),
  evidenceIds: z.array(id),
});
export const bossFinanceSchema = z.object({
  id, date: day, revenueMinor: money, costsMinor: money,
  currency: z.literal("INR"), costsComplete: z.boolean(), reviewed: z.boolean(),
  sourceIds: z.array(id).min(1).max(20), createdAt: iso,
});
export const bossPlanSchema = z.object({
  id, managerId: id, issue: text, explanation: text, proposal: text,
  evidenceIds: z.array(id).min(1).max(20), deadline: iso,
  status: z.enum(["proposed", "approved", "resolved"]),
  createdAt: iso,
});
export const bossWatchSchema = z.object({
  id, managerId: id, issue: text, target: z.number().min(0).max(1e9),
  unit: short, latestValue: z.number().min(0).max(1e9).nullable(),
  cycles: z.number().int(), nextAt: iso, endsAt: iso,
  status: z.enum(["active", "recovered", "stopped", "expired"]),
});
export const bossBriefSchema = z.object({
  id, financeId: id, lossMinor: money, evidenceIds: z.array(id),
  causes: text, recoveryOptions: text, managerId: id,
  deadline: iso, decisionRequested: text,
  status: z.enum(["draft", "awaiting_owner", "decided"]),
  ownerDecision: z.string(), createdAt: iso,
});
export const bossAuditSchema = z.object({ id, at: iso, action: short, entityId: z.string() });
export const bossAnalysisSchema = z.object({
  id, question: text, summary: z.string(), evidenceIds: z.array(id),
  instructions: z.string().max(1500).optional(),
  questions: z.array(z.string()), model: short,
  status: z.enum(["running", "completed", "failed"]), createdAt: iso,
});
const website = z.url().max(2048).refine(value => {
  const u = new URL(value);
  return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash && (!u.port || u.port === "443");
}, "Use a public HTTPS page without credentials, query parameters or fragments.");
export const bossIntakeInputSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("search"), department: roleSchema,
    question: z.string().trim().min(2).max(200), url: website }).strict(),
  z.object({ mode: z.literal("manual"), department: roleSchema,
    question: z.string().trim().min(2).max(200),
    text: z.string().trim().min(1).max(1200), gstin: z.string().trim().regex(/^$|^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/),
    url: z.union([z.literal(""), website]),
  }).strict(),
]);
export const bossIntakeRowSchema = z.object({
  id, department: roleSchema, mode: z.enum(["manual", "search"]),
  question: z.string(), url: z.string(), brief: z.string(), gstin: z.string().nullable(),
  candidates: z.array(z.string()), sourceExcerpt: z.string(),
  status: z.enum(["pending", "manual", "source_unverified", "no_match", "timeout", "failed", "stopped"]),
  createdAt: iso, recordId: id.nullable(), note: z.string(),
});
export const bossViewSchema = z.object({
  revision: z.number().int(),
  settings: bossSettingsSchema,
  managers: z.array(bossManagerSchema),
  records: z.array(bossRecordSchema),
  reports: z.array(bossReportSchema),
  actions: z.array(bossActionSchema),
  finances: z.array(bossFinanceSchema),
  plans: z.array(bossPlanSchema),
  watches: z.array(bossWatchSchema),
  briefs: z.array(bossBriefSchema),
  analyses: z.array(bossAnalysisSchema),
  intakes: z.array(bossIntakeRowSchema).default([]),
  audit: z.array(bossAuditSchema),
  ai: z.object({
    enabled: z.boolean(), configured: z.boolean(), pinConfigured: z.boolean(),
    model: z.string(), requestsRemaining: z.number().int(),
    reason: z.string(), executionApproved: z.boolean(),
    enabledUntil: z.string().nullable(), totalUsageSeconds: z.number(),
    dailyRequestsUsed: z.number().int(), dailyRequestsLimit: z.number().int(),
  }),
  environment: z.literal("protected_staging"),
  externalDelivery: z.literal("disabled"),
});
const cmd = <T extends string, S extends z.ZodType>(action: T, payload: S) =>
  z.object({ action: z.literal(action), payload }).strict();
export const bossCommandSchema = z.discriminatedUnion("action", [
  cmd("settings", bossSettingsSchema),
  cmd("manager_save", z.object({ id: id.optional(), name: short, role: roleSchema, phone: phone.default(""), consent: z.boolean() }).strict()),
  cmd("manager_delete", z.object({ id }).strict()),
  cmd("record_save", z.object({
    id: id.optional(), title: short, text, date: day, role: roleSchema, reviewed: z.boolean(),
    classification: z.literal("business_record"), notPolicyOrTraining: z.literal(true),
  }).strict()),
  cmd("record_delete", z.object({ id }).strict()),
  cmd("report_save", z.object({ managerId: id, date: day, text, reviewed: z.boolean() }).strict()),
  cmd("action_create", z.object({
    managerId: id, date: day, kind: z.enum(["explanation", "recovery"]), text,
    evidenceIds: z.array(id).min(1).max(20),
  }).strict()),
  cmd("action_approve", z.object({ id }).strict()),
  cmd("action_cancel", z.object({ id }).strict()),
  cmd("action_delivery", z.object({ id, confirmedManually: z.literal(true) }).strict()),
  cmd("finance_save", z.object({
    date: day, revenueMinor: money, costsMinor: money, currency: z.literal("INR"),
    costsComplete: z.boolean(), reviewed: z.boolean(), sourceIds: z.array(id).min(1).max(20),
  }).strict()),
  cmd("plan_save", z.object({
    managerId: id, issue: text, explanation: text, proposal: text,
    evidenceIds: z.array(id).min(1).max(20), deadline: z.string().datetime({ offset: true }),
  }).strict()),
  cmd("plan_approve", z.object({ id }).strict()),
  cmd("plan_resolve", z.object({ id }).strict()),
  cmd("watch_start", z.object({
    managerId: id, issue: text, target: z.number().positive().max(1e9),
    unit: short, endsAt: z.string().datetime({ offset: true }),
    delegationApproved: z.literal(true),
  }).strict()),
  cmd("watch_update", z.object({ id, value: z.number().min(0).max(1e9), sourceId: id }).strict()),
  cmd("watch_stop", z.object({ id }).strict()),
  cmd("brief_save", z.object({
    financeId: id, causes: text, recoveryOptions: text, managerId: id,
    deadline: z.string().datetime({ offset: true }), decisionRequested: text,
  }).strict()),
  cmd("brief_submit", z.object({ id }).strict()),
  cmd("brief_decide", z.object({ id, decision: text }).strict()),
  cmd("vault_save", z.object({ sieKey: z.string().min(10).max(4096), model: short, pin: z.string().regex(/^\d{4,8}$/) }).strict()),
  cmd("vault_delete", z.object({ confirmed: z.literal(true) }).strict()),
  cmd("ai_enable", z.object({ pin: z.string().regex(/^\d{4,8}$/) }).strict()),
  cmd("ai_disable", z.object({}).strict()),
  cmd("stop", z.object({}).strict()),
  cmd("tick", z.object({}).strict()),
]);
export const bossSearchSchema = z.object({ query: z.string().trim().min(2).max(500) }).strict();
export const bossAnalyzeInputSchema = z.object({
  query: z.string().trim().min(2).max(500),
  instructions: z.string().trim().max(1500).default(""),
}).strict();
export const bossHitSchema = z.object({
  id, title: short, text: z.string(), sourceType: z.enum(["record", "report"]),
  date: day, score: z.number(),
});
export const bossSearchResultSchema = z.object({
  query: z.string(), hits: z.array(bossHitSchema),
  explanation: z.string(), modelCalled: z.literal(false),
});
export const bossAnalysisResultSchema = z.object({
  analysisId: id, summary: text, evidenceIds: z.array(id), questions: z.array(z.string()),
  sources: z.array(bossHitSchema), modelCalled: z.literal(true), status: z.literal("proposal_for_review"),
});
export const bossSessionSchema = z.object({
  configured: z.boolean(), authenticated: z.boolean(), environment: z.literal("protected_staging"),
  aiEnabled: z.literal(false), aiExecutionApproved: z.boolean(), externalDelivery: z.literal("disabled"),
});
export type BossView = z.infer<typeof bossViewSchema>;
export type BossCommand = z.infer<typeof bossCommandSchema>;
export type BossHit = z.infer<typeof bossHitSchema>;
export type BossIntakeInput = z.infer<typeof bossIntakeInputSchema>;
