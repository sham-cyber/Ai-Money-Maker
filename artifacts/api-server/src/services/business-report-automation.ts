import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  sql,
} from "drizzle-orm";
import {
  aiCompanionBankMessages,
  businessDailyReports,
  businessManagers,
  businessSettings,
  db,
  invoiceFollowupInvoices,
  type BusinessFinancialEvidence,
} from "@workspace/db";
import { logger } from "../lib/logger";
import { normalizeWhatsAppPhoneNumber } from "./invoice-followup-reminders";
import {
  getAIMasterEnabled,
  reserveSIECall,
  SIE_CALLS_PER_OWNER_PER_IST_DAY,
} from "./invoice-followup-settings";
import { getOwnerCredential } from "./owner-api-vault";
import {
  AiCompanionSIEError,
} from "./ai-companion-sie";
import {
  analyzeBusinessManagerReport,
  assessBusinessManagerReply,
} from "./business-report-sie";
import { SIEMessageLimitError } from "./sie-ai-guardrails";
import { getMetaApiFailure } from "./meta-api-errors";

const POLL_MS = 10_000;
const CLAIM_LIMIT = 10;
const REPORT_MAX_LENGTH = 8_000;
const ANALYSIS_STALE_MS = 5 * 60 * 1_000;

type BusinessWhatsAppConfig = {
  accessToken: string;
  phoneNumberId: string;
  language: string;
  apiVersion: string;
  reportTemplate: string;
  reminderTemplate: string;
  followupTemplate: string;
};

async function readWhatsAppConfig(ownerId: string) {
  let credentials: { accessToken: string; phoneNumberId: string } | null = null;
  const saved = await getOwnerCredential(ownerId, "whatsapp");
  if (saved) {
    try {
      const parsed: unknown = JSON.parse(saved);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "accessToken" in parsed &&
        typeof parsed.accessToken === "string" &&
        "phoneNumberId" in parsed &&
        typeof parsed.phoneNumberId === "string"
      ) {
        credentials = {
          accessToken: parsed.accessToken.trim(),
          phoneNumberId: parsed.phoneNumberId.trim(),
        };
      }
    } catch {
      credentials = null;
    }
  }
  const accessToken = credentials?.accessToken ?? "";
  const phoneNumberId = credentials?.phoneNumberId ?? "";
  const reportTemplate =
    process.env.WHATSAPP_BUSINESS_REPORT_TEMPLATE_NAME?.trim() ?? "";
  const reminderTemplate =
    process.env.WHATSAPP_BUSINESS_REMINDER_TEMPLATE_NAME?.trim() ?? "";
  const followupTemplate =
    process.env.WHATSAPP_BUSINESS_FOLLOWUP_TEMPLATE_NAME?.trim() ?? "";
  const apiVersion =
    process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || "v23.0";
  const missing: Array<
    | "credentials"
    | "report_template"
    | "reminder_template"
    | "followup_template"
  > = [];

  if (!accessToken || !phoneNumberId || !/^v\d+\.\d+$/.test(apiVersion)) {
    missing.push("credentials");
  }
  if (!reportTemplate) missing.push("report_template");
  if (!reminderTemplate) missing.push("reminder_template");
  if (!followupTemplate) missing.push("followup_template");
  if (!accessToken || !phoneNumberId || !/^v\d+\.\d+$/.test(apiVersion)) {
    return { config: null, missing };
  }
  return {
    config: {
      accessToken,
      phoneNumberId,
      language: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en",
      apiVersion,
      reportTemplate,
      reminderTemplate,
      followupTemplate,
    } satisfies BusinessWhatsAppConfig,
    missing,
  };
}

export async function getBusinessWhatsAppReadiness(ownerId: string) {
  const { config, missing } = await readWhatsAppConfig(ownerId);
  const dailyReady =
    config !== null &&
    Boolean(config.reportTemplate) &&
    Boolean(config.reminderTemplate);
  const followupReady = config !== null && Boolean(config.followupTemplate);
  let message = "WhatsApp manager reporting is ready.";
  if (!config) {
    message =
      "Manager messages are paused until WhatsApp credentials and approved templates are configured.";
  } else if (!dailyReady || !followupReady) {
    message =
      "Add the approved manager report, reminder, and follow-up templates before any message can send.";
  }
  return { dailyReady, followupReady, missing, message };
}

async function sendTemplate(
  ownerId: string,
  templateName: string,
  phone: string,
  parameters: string[],
): Promise<string> {
  const { config } = await readWhatsAppConfig(ownerId);
  if (!config) {
    throw new Error("WhatsApp credentials or approved templates are missing.");
  }
  const normalizedPhone = normalizeWhatsAppPhoneNumber(phone);
  if (!normalizedPhone) {
    throw new Error("The manager WhatsApp number is invalid.");
  }
  const response = await fetch(
    `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(config.phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: normalizedPhone,
        type: "template",
        template: {
          name: templateName,
          language: { code: config.language },
          components: [
            {
              type: "body",
              parameters: parameters.map((text) => ({ type: "text", text })),
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  const metaApiFailure = await getMetaApiFailure(response);
  if (metaApiFailure) {
    logger.warn(
      { operation: "business_manager_template", metaApiFailure },
      "WhatsApp Graph API request failed",
    );
    throw new Error("WhatsApp did not accept the approved manager template.");
  }
  const result = (await response.json()) as {
    messages?: Array<{ id?: string }>;
  };
  const messageId = result.messages?.[0]?.id;
  if (!messageId) {
    throw new Error("WhatsApp did not confirm the manager message.");
  }
  return messageId;
}

export async function sendBusinessReportFollowup(
  ownerId: string,
  manager: { name: string; phone: string; replyCode: string },
  question: string,
): Promise<string> {
  const { config } = await readWhatsAppConfig(ownerId);
  if (!config || !(await getBusinessWhatsAppReadiness(ownerId)).followupReady) {
    throw new Error("WhatsApp follow-up setup is not ready.");
  }
  return sendTemplate(ownerId, config.followupTemplate, manager.phone, [
    manager.name,
    `#${manager.replyCode}`,
    question,
  ]);
}

function todayInIndia(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function reportSchedule(date: string): Date {
  return new Date(`${date}T04:30:00.000Z`);
}

function currentMonthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

function formatInr(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

async function financialFacts(
  ownerId: string,
  today: string,
): Promise<BusinessFinancialEvidence[]> {
  const monthStart = currentMonthStart(today);
  const bankRows = await db
    .select({
      id: aiCompanionBankMessages.id,
      amount: aiCompanionBankMessages.amount,
      direction: aiCompanionBankMessages.direction,
    })
    .from(aiCompanionBankMessages)
    .where(
      and(
        eq(aiCompanionBankMessages.ownerId, ownerId),
        eq(aiCompanionBankMessages.status, "confirmed"),
        gte(aiCompanionBankMessages.transactionDate, monthStart),
        lte(aiCompanionBankMessages.transactionDate, today),
      ),
    )
    .limit(1_000);
  const bankInflow = bankRows
    .filter((row) => row.direction === "inflow")
    .reduce((total, row) => total + Number(row.amount ?? 0), 0);
  const bankOutflow = bankRows
    .filter((row) => row.direction === "outflow")
    .reduce((total, row) => total + Number(row.amount ?? 0), 0);

  const invoiceRows = await db
    .select({
      id: invoiceFollowupInvoices.id,
      totalAmount: invoiceFollowupInvoices.totalAmount,
      dueDate: invoiceFollowupInvoices.dueDate,
    })
    .from(invoiceFollowupInvoices)
    .where(
      and(
        eq(invoiceFollowupInvoices.ownerId, ownerId),
        eq(invoiceFollowupInvoices.status, "approved"),
        gte(invoiceFollowupInvoices.invoiceDate, monthStart),
        lte(invoiceFollowupInvoices.invoiceDate, today),
      ),
    )
    .limit(1_000);
  const invoiceTotal = invoiceRows.reduce(
    (total, row) => total + Number(row.totalAmount ?? 0),
    0,
  );
  const overdueRows = invoiceRows.filter(
    (row) => row.dueDate !== null && row.dueDate < today,
  );
  const overdueTotal = overdueRows.reduce(
    (total, row) => total + Number(row.totalAmount ?? 0),
    0,
  );

  return [
    {
      id: "confirmed_bank_inflow",
      label: `Owner-confirmed bank inflows since ${monthStart}`,
      value: `${formatInr(bankInflow)} across ${bankRows.filter((row) => row.direction === "inflow").length} entries`,
    },
    {
      id: "confirmed_bank_outflow",
      label: `Owner-confirmed bank outflows since ${monthStart}`,
      value: `${formatInr(bankOutflow)} across ${bankRows.filter((row) => row.direction === "outflow").length} entries`,
    },
    {
      id: "approved_invoice_total",
      label: `Owner-approved invoices dated ${monthStart} to ${today}`,
      value: `${formatInr(invoiceTotal)} across ${invoiceRows.length} invoices`,
    },
    {
      id: "approved_overdue_invoices",
      label: "Owner-approved invoices with past due dates",
      value: `${formatInr(overdueTotal)} across ${overdueRows.length} invoices`,
    },
    {
      id: "coverage_limit",
      label: "Coverage limitation",
      value:
        "This view includes only owner-confirmed bank entries and owner-approved invoices. It is not a complete ledger, bank connection, or verified financial statement.",
    },
  ];
}

async function ensureTodayReports(now: Date): Promise<void> {
  const reportDate = todayInIndia(now);
  const scheduledAt = reportSchedule(reportDate);
  const managers = await db
    .select()
    .from(businessManagers)
    .where(
      and(
        eq(businessManagers.active, true),
        eq(businessManagers.whatsappConsentConfirmed, true),
      ),
    );
  for (const manager of managers) {
    const { dailyReady } = await getBusinessWhatsAppReadiness(manager.ownerId);
    const alreadyMissed = scheduledAt.getTime() <= now.getTime();
    await db
      .insert(businessDailyReports)
      .values({
        ownerId: manager.ownerId,
        managerId: manager.id,
        reportDate,
        scheduledAt,
        status: alreadyMissed
          ? dailyReady
            ? "missed"
            : "failed"
          : dailyReady
            ? "scheduled"
            : "awaiting_setup",
        lastError: alreadyMissed
          ? "The 10:00 IST reporting time has passed. No late message was sent."
          : dailyReady
            ? null
            : "WhatsApp is not ready. No manager message has been sent.",
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({
        target: [
          businessDailyReports.managerId,
          businessDailyReports.reportDate,
        ],
      });
  }
}

async function claimReportRequests(now: Date) {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        report: businessDailyReports,
        manager: businessManagers,
      })
      .from(businessDailyReports)
      .innerJoin(
        businessManagers,
        eq(businessManagers.id, businessDailyReports.managerId),
      )
      .where(
        and(
          eq(businessDailyReports.status, "scheduled"),
          lte(businessDailyReports.scheduledAt, now),
          eq(businessManagers.active, true),
          eq(businessManagers.whatsappConsentConfirmed, true),
        ),
      )
      .orderBy(asc(businessDailyReports.scheduledAt))
      .limit(CLAIM_LIMIT)
      .for("update", { skipLocked: true });
    for (const row of rows) {
      await tx
        .update(businessDailyReports)
        .set({ status: "sending", updatedAt: now, lastError: null })
        .where(eq(businessDailyReports.id, row.report.id));
    }
    return rows;
  });
}

async function sendDailyRequests(now: Date): Promise<void> {
  await db
    .update(businessDailyReports)
    .set({ status: "scheduled", lastError: null, updatedAt: now })
    .where(
      and(
        eq(businessDailyReports.status, "awaiting_setup"),
        gte(businessDailyReports.scheduledAt, now),
      ),
    );
  await db
    .update(businessDailyReports)
    .set({
      status: "failed",
      lastError:
        "WhatsApp setup became ready after the 10:00 IST send time. No late message was sent.",
      updatedAt: now,
    })
    .where(
      and(
        eq(businessDailyReports.status, "awaiting_setup"),
        lte(businessDailyReports.scheduledAt, now),
        isNull(businessDailyReports.requestSentAt),
      ),
    );

  const rows = await claimReportRequests(now);
  for (const { report, manager } of rows) {
    try {
      const { config } = await readWhatsAppConfig(manager.ownerId);
      const readiness = await getBusinessWhatsAppReadiness(manager.ownerId);
      if (!config || !readiness.dailyReady) {
        await db
          .update(businessDailyReports)
          .set({
            status: "failed",
            lastError: "WhatsApp setup was incomplete at 10:00 IST. No manager message was sent.",
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(businessDailyReports.id, report.id),
              eq(businessDailyReports.status, "sending"),
            ),
          );
        continue;
      }
      const messageId = await sendTemplate(
        manager.ownerId,
        config.reportTemplate,
        manager.phone,
        [manager.name, `#${manager.replyCode}`],
      );
      await db
        .update(businessDailyReports)
        .set({
          status: "request_sent",
          requestSentAt: new Date(),
          reportMessageIds: [...report.reportMessageIds, `out:${messageId}`],
          updatedAt: new Date(),
          lastError: null,
        })
        .where(
          and(
            eq(businessDailyReports.id, report.id),
            eq(businessDailyReports.status, "sending"),
          ),
        );
    } catch (error) {
      await db
        .update(businessDailyReports)
        .set({
          status: "failed",
          lastError:
            "WhatsApp did not confirm the daily report request. Check the conversation before retrying.",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(businessDailyReports.id, report.id),
            eq(businessDailyReports.status, "sending"),
          ),
        );
      logger.warn(
        { businessReportId: report.id, errorName: error instanceof Error ? error.name : "UnknownError" },
        "Daily manager report request failed",
      );
    }
  }
}

async function sendDueReminders(now: Date): Promise<void> {
  const rows = await db
    .select({
      report: businessDailyReports,
      manager: businessManagers,
    })
    .from(businessDailyReports)
    .innerJoin(
      businessManagers,
      eq(businessManagers.id, businessDailyReports.managerId),
    )
    .where(
      and(
        eq(businessDailyReports.status, "request_sent"),
        lte(
          businessDailyReports.requestSentAt,
          new Date(now.getTime() - 15 * 60 * 1_000),
        ),
        isNull(businessDailyReports.reportReceivedAt),
        eq(businessManagers.active, true),
      ),
    )
    .orderBy(asc(businessDailyReports.requestSentAt))
    .limit(CLAIM_LIMIT);

  for (const { report, manager } of rows) {
    const { config } = await readWhatsAppConfig(manager.ownerId);
    const readiness = await getBusinessWhatsAppReadiness(manager.ownerId);
    if (!readiness.dailyReady || !config) {
      await db
        .update(businessDailyReports)
        .set({
          status: "failed",
          lastError:
            "The 10:15 IST reminder was not sent because WhatsApp setup is incomplete.",
          updatedAt: now,
        })
        .where(
          and(
            eq(businessDailyReports.id, report.id),
            eq(businessDailyReports.status, "request_sent"),
            isNull(businessDailyReports.reportReceivedAt),
          ),
        );
      continue;
    }

    const claimed = await db
      .update(businessDailyReports)
      .set({ status: "sending_reminder", updatedAt: now })
      .where(
        and(
          eq(businessDailyReports.id, report.id),
          eq(businessDailyReports.status, "request_sent"),
          isNull(businessDailyReports.reportReceivedAt),
        ),
      )
      .returning({ id: businessDailyReports.id });
    if (!claimed.length) continue;

    try {
      const messageId = await sendTemplate(
        manager.ownerId,
        config.reminderTemplate,
        manager.phone,
        [manager.name, `#${manager.replyCode}`],
      );
      await db
        .update(businessDailyReports)
        .set({
          status: "reminder_sent",
          reminderSentAt: new Date(),
          reportMessageIds: [...report.reportMessageIds, `out:${messageId}`],
          updatedAt: new Date(),
          lastError: null,
        })
        .where(
          and(
            eq(businessDailyReports.id, report.id),
            eq(businessDailyReports.status, "sending_reminder"),
          ),
        );
    } catch (error) {
      await db
        .update(businessDailyReports)
        .set({
          status: "failed",
          lastError:
            "WhatsApp did not confirm the 10:15 IST reminder. Check the conversation before retrying.",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(businessDailyReports.id, report.id),
            eq(businessDailyReports.status, "sending_reminder"),
          ),
        );
      logger.warn(
        { businessReportId: report.id, errorName: error instanceof Error ? error.name : "UnknownError" },
        "Daily manager reminder failed",
      );
    }
  }
}

async function claimReceivedReports(now: Date) {
  return db.transaction(async (tx) => {
    const staleBefore = new Date(now.getTime() - ANALYSIS_STALE_MS);
    await tx
      .update(businessDailyReports)
      .set({
        status: sqlStatusForPreviousStage(),
        analysisStage: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(businessDailyReports.status, "analyzing"),
          lte(businessDailyReports.updatedAt, staleBefore),
        ),
      );

    const rows = await tx
      .select()
      .from(businessDailyReports)
      .where(
        and(
          inArray(businessDailyReports.status, [
            "received",
            "followup_reply_received",
          ]),
          lte(businessDailyReports.updatedAt, now),
        ),
      )
      .orderBy(asc(businessDailyReports.updatedAt))
      .limit(CLAIM_LIMIT)
      .for("update", { skipLocked: true });
    for (const row of rows) {
      await tx
        .update(businessDailyReports)
        .set({
          status: "analyzing",
          analysisStage:
            row.status === "followup_reply_received" ? "followup" : "report",
          updatedAt: now,
        })
        .where(eq(businessDailyReports.id, row.id));
    }
    return rows.map((row) => ({
      ...row,
      analysisStage:
        row.status === "followup_reply_received" ? "followup" : "report",
    }));
  });
}

function sqlStatusForPreviousStage() {
  return sql`CASE WHEN ${businessDailyReports.analysisStage} = 'followup' THEN 'followup_reply_received'::business_daily_report_status ELSE 'received'::business_daily_report_status END`;
}

async function analyzeReceivedReports(now: Date): Promise<void> {
  const rows = await claimReceivedReports(now);
  for (const row of rows) {
    const [settings] = await db
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.ownerId, row.ownerId))
      .limit(1);
    let aiMasterEnabled = false;
    let apiKey: string | null = null;
    try {
      aiMasterEnabled = await getAIMasterEnabled(row.ownerId);
      apiKey = await getOwnerCredential(row.ownerId, "sie");
    } catch {
      await db
        .update(businessDailyReports)
        .set({
          status: "analysis_unavailable",
          lastError:
            "The business AI setting could not be checked. The report is saved without an AI conclusion.",
          analysisStage: null,
          updatedAt: new Date(),
        })
        .where(eq(businessDailyReports.id, row.id));
      continue;
    }
    if (!aiMasterEnabled || !settings?.aiAnalysisEnabled || !apiKey) {
      await db
        .update(businessDailyReports)
        .set({
          status: "analysis_unavailable",
          lastError: !aiMasterEnabled
            ? "Business AI is turned off. The report is saved without an AI conclusion."
            : !settings?.aiAnalysisEnabled
              ? "SIE report analysis is turned off. The report is saved without an AI conclusion."
              : "Save your own SIE API key in Owner API settings. The report is saved without an AI conclusion.",
          analysisStage: null,
          updatedAt: new Date(),
        })
        .where(eq(businessDailyReports.id, row.id));
      continue;
    }

    try {
      const [manager] = await db
        .select({ role: businessManagers.role })
        .from(businessManagers)
        .where(eq(businessManagers.id, row.managerId))
        .limit(1);
      if (!manager) throw new AiCompanionSIEError("processing_failed");
      if (row.analysisStage === "followup") {
        if (!row.ownerQuestion || !row.followupReplyText.trim()) {
          throw new AiCompanionSIEError("processing_failed");
        }
        const quota = await reserveSIECall(row.ownerId, 1, Date.now(), [
          { modelId: "Qwen/Qwen3-4B-Instruct-2507", category: "supervisor" },
        ]);
        if (!quota.allowed) {
          await db
            .update(businessDailyReports)
            .set({
              status: "analysis_unavailable",
              analysisStage: null,
              lastError: `The per-owner SIE allowance of ${SIE_CALLS_PER_OWNER_PER_IST_DAY} requests for the IST calendar day was reached. The reply remains available for manual review.`,
              updatedAt: new Date(),
            })
            .where(eq(businessDailyReports.id, row.id));
          continue;
        }
        const result = await assessBusinessManagerReply({
          ownerId: row.ownerId,
          role: manager.role,
          question: row.ownerQuestion,
          reply: row.followupReplyText,
          apiKey,
        });
        await db
          .update(businessDailyReports)
          .set({
            status:
              result.assessment === "needs_clarification"
                ? "call_recommended"
                : "needs_owner_review",
            followupAssessment: result.assessment,
            followupAssessmentNote: result.note,
            analysisStage: null,
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(businessDailyReports.id, row.id));
        continue;
      }

      const facts = await financialFacts(row.ownerId, todayInIndia(now));
      const quota = await reserveSIECall(row.ownerId, 1, Date.now(), [
        { modelId: "Qwen/Qwen3-4B-Instruct-2507", category: "supervisor" },
      ]);
      if (!quota.allowed) {
        await db
          .update(businessDailyReports)
          .set({
            status: "analysis_unavailable",
            analysisStage: null,
            lastError: `The per-owner SIE allowance of ${SIE_CALLS_PER_OWNER_PER_IST_DAY} requests for the IST calendar day was reached. The original report remains available for manual review.`,
            updatedAt: new Date(),
          })
          .where(eq(businessDailyReports.id, row.id));
        continue;
      }
      const result = await analyzeBusinessManagerReport({
        ownerId: row.ownerId,
        role: manager.role,
        reportText: row.reportText,
        financialFacts: facts,
        apiKey,
      });
      await db
        .update(businessDailyReports)
        .set({
          status:
            result.financialSignal === "clear"
              ? "no_attention"
              : "needs_owner_review",
          summary: result.summary,
          financialSignal: result.financialSignal,
          financialReason: result.financialReason,
          financialEvidenceRefs: result.financialEvidenceRefs,
          financialEvidence: facts.filter((fact) =>
            result.financialEvidenceRefs.includes(fact.id),
          ),
          draftQuestion: result.draftQuestion,
          analysisStage: null,
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(businessDailyReports.id, row.id));
    } catch (error) {
      logger.warn(
        {
          businessReportId: row.id,
          errorName: error instanceof Error ? error.name : "UnknownError",
        },
        "SIE manager report analysis failed",
      );
      await db
        .update(businessDailyReports)
        .set({
          status: "analysis_unavailable",
          analysisStage: null,
          lastError:
            error instanceof SIEMessageLimitError
              ? "The incoming or generated message exceeded the 1,000-word hard limit. The original report remains available for manual review."
              : "SIE could not produce a reliable result. The original manager report is still available for review.",
          updatedAt: new Date(),
        })
        .where(eq(businessDailyReports.id, row.id));
    }
  }
}

export async function handleBusinessManagerWhatsAppMessage(
  sender: string,
  text: string,
  messageId: string,
): Promise<boolean> {
  const candidates = await db
    .select()
    .from(businessManagers)
    .where(
      and(
        eq(businessManagers.phone, sender),
        eq(businessManagers.active, true),
        eq(businessManagers.whatsappConsentConfirmed, true),
      ),
    )
    .limit(20);
  if (!candidates.length) return false;

  const match = /^\s*#([A-F0-9]{8})\s+([\s\S]+)$/i.exec(text);
  const manager = match
    ? candidates.find(
        (candidate) => candidate.replyCode === match[1]?.toUpperCase(),
      )
    : undefined;
  if (!manager) {
    logger.warn(
      { candidates: candidates.length },
      "Manager WhatsApp reply was ambiguous or missing its reply code",
    );
    return true;
  }
  const reportText = (match?.[2] ?? text).trim().slice(0, REPORT_MAX_LENGTH);
  if (!reportText) return true;

  const [report] = await db
    .select()
    .from(businessDailyReports)
    .where(
      and(
        eq(businessDailyReports.managerId, manager.id),
        eq(businessDailyReports.reportDate, todayInIndia()),
      ),
    )
    .limit(1);
  if (!report || !report.requestSentAt || report.status === "closed") {
    logger.info(
      { managerId: manager.id },
      "Manager message received without a sent daily request",
    );
    return true;
  }

  const isFollowup = Boolean(report.followupSentAt && report.reportReceivedAt);
  const ids = isFollowup
    ? report.followupReplyMessageIds
    : report.reportMessageIds;
  if (ids.includes(messageId)) return true;

  if (isFollowup) {
    const nextText = [report.followupReplyText, reportText]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, REPORT_MAX_LENGTH);
    await db
      .update(businessDailyReports)
      .set({
        status: "followup_reply_received",
        followupReplyText: nextText,
        followupReplyMessageIds: [...ids, messageId],
        followupReplyReceivedAt: report.followupReplyReceivedAt ?? new Date(),
        analysisStage: null,
        updatedAt: new Date(),
        lastError: null,
      })
      .where(eq(businessDailyReports.id, report.id));
  } else {
    const nextText = [report.reportText, reportText]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, REPORT_MAX_LENGTH);
    await db
      .update(businessDailyReports)
      .set({
        status: "received",
        reportText: nextText,
        reportMessageIds: [...ids, messageId],
        reportReceivedAt: report.reportReceivedAt ?? new Date(),
        analysisStage: null,
        updatedAt: new Date(),
        lastError: null,
      })
      .where(eq(businessDailyReports.id, report.id));
  }
  return true;
}

let schedulerStarted = false;
let dispatchRunning = false;

export function startBusinessReportScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  const timer = setInterval(() => {
    if (dispatchRunning) return;
    dispatchRunning = true;
    void (async () => {
      const now = new Date();
      await ensureTodayReports(now);
      await sendDailyRequests(now);
      await sendDueReminders(new Date());
      await analyzeReceivedReports(new Date());
    })()
      .catch((error: unknown) => {
        logger.error(
          {
            error:
              error instanceof Error
                ? { name: error.name, message: error.message }
                : "Unknown error",
          },
          "Business report scheduler failed",
        );
      })
      .finally(() => {
        dispatchRunning = false;
      });
  }, POLL_MS);
  timer.unref();
}
