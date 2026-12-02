import { getAuth } from "@clerk/express";
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  CloseBusinessDailyReportBody,
  CloseBusinessDailyReportParams,
  CloseBusinessDailyReportResponse,
  CreateBusinessManagerBody,
  CreateBusinessManagerResponse,
  DeactivateBusinessManagerParams,
  GetBusinessWorkspaceResponse,
  RecordBusinessReportCallOutcomeBody,
  RecordBusinessReportCallOutcomeParams,
  RecordBusinessReportCallOutcomeResponse,
  SendBusinessReportFollowupBody,
  SendBusinessReportFollowupParams,
  SendBusinessReportFollowupResponse,
  UpdateBusinessManagerBody,
  UpdateBusinessManagerParams,
  UpdateBusinessManagerResponse,
  UpdateBusinessSettingsBody,
  UpdateBusinessSettingsResponse,
} from "@workspace/api-zod";
import {
  businessDailyReports,
  businessManagers,
  businessSettings,
  businessVoiceRecordings,
  db,
} from "@workspace/db";
import { normalizeWhatsAppPhoneNumber } from "../services/invoice-followup-reminders";
import {
  getBusinessWhatsAppReadiness,
  sendBusinessReportFollowup,
} from "../services/business-report-automation";
import { businessVoiceRecordingResponse } from "../services/business-voice-recordings";
import { getOwnerCredential } from "../services/owner-api-vault";

const router = Router();

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to access your business reports." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/business", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function serializeManager(manager: typeof businessManagers.$inferSelect) {
  return {
    id: manager.id,
    name: manager.name,
    role: manager.role,
    phone: manager.phone,
    whatsappConsentConfirmed: manager.whatsappConsentConfirmed,
    consentGrantedAt: manager.consentGrantedAt,
    consentEvidence: manager.consentEvidence,
    active: manager.active,
    createdAt: manager.createdAt,
    updatedAt: manager.updatedAt,
  };
}

function serializeReport(
  report: typeof businessDailyReports.$inferSelect,
  manager: { name: string; role: string; phone: string },
) {
  return {
    id: report.id,
    managerId: report.managerId,
    managerName: manager.name,
    managerRole: manager.role,
    managerPhone: manager.phone,
    reportDate: report.reportDate,
    scheduledAt: report.scheduledAt,
    status: report.status,
    requestSentAt: report.requestSentAt,
    reminderSentAt: report.reminderSentAt,
    reportText: report.reportText,
    reportReceivedAt: report.reportReceivedAt,
    analysisStage: report.analysisStage,
    summary: report.summary,
    financialSignal: report.financialSignal,
    financialReason: report.financialReason,
    financialEvidenceRefs: report.financialEvidenceRefs,
    financialEvidence: report.financialEvidence,
    draftQuestion: report.draftQuestion,
    ownerQuestion: report.ownerQuestion,
    followupSentAt: report.followupSentAt,
    followupReplyText: report.followupReplyText,
    followupReplyReceivedAt: report.followupReplyReceivedAt,
    followupAssessment: report.followupAssessment,
    followupAssessmentNote: report.followupAssessmentNote,
    manualCallDurationSeconds: report.manualCallDurationSeconds,
    manualCallOutcome: report.manualCallOutcome,
    manualCallCompletedAt: report.manualCallCompletedAt,
    ownerNote: report.ownerNote,
    lastError: report.lastError,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  };
}

async function getOrCreateSettings(ownerId: string) {
  await db
    .insert(businessSettings)
    .values({ ownerId })
    .onConflictDoNothing({ target: businessSettings.ownerId });
  const [settings] = await db
    .select()
    .from(businessSettings)
    .where(eq(businessSettings.ownerId, ownerId))
    .limit(1);
  if (!settings) throw new Error("Business settings could not be loaded.");
  return settings;
}

function todayInIndia(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function createReplyCode(): string {
  return randomBytes(4).toString("hex").toUpperCase();
}

router.get("/business/workspace", async (_req: Request, res: Response) => {
  const ownerId = ownerIdFrom(res);
  const [settings, managerRows, reportRows, voiceRows] = await Promise.all([
    getOrCreateSettings(ownerId),
    db
      .select()
      .from(businessManagers)
      .where(eq(businessManagers.ownerId, ownerId))
      .orderBy(businessManagers.role, businessManagers.name),
    db
      .select({
        report: businessDailyReports,
        manager: {
          name: businessManagers.name,
          role: businessManagers.role,
          phone: businessManagers.phone,
        },
      })
      .from(businessDailyReports)
      .innerJoin(
        businessManagers,
        eq(businessManagers.id, businessDailyReports.managerId),
      )
      .where(eq(businessDailyReports.ownerId, ownerId))
      .orderBy(desc(businessDailyReports.reportDate), desc(businessDailyReports.updatedAt))
      .limit(100),
    db
      .select({
        recording: businessVoiceRecordings,
        managerName: businessManagers.name,
      })
      .from(businessVoiceRecordings)
      .innerJoin(
        businessManagers,
        eq(businessManagers.id, businessVoiceRecordings.managerId),
      )
      .where(eq(businessVoiceRecordings.ownerId, ownerId))
      .orderBy(desc(businessVoiceRecordings.createdAt))
      .limit(100),
  ]);
  const aiConfigured = Boolean(
    await getOwnerCredential(ownerId, "sie").catch(() => null),
  );

  const workspace = GetBusinessWorkspaceResponse.parse({
    today: todayInIndia(),
    settings: {
      aiAnalysisEnabled: settings.aiAnalysisEnabled,
      aiConfigured,
      updatedAt: settings.updatedAt,
    },
    readiness: await getBusinessWhatsAppReadiness(ownerId),
    managers: managerRows.map(serializeManager),
    reports: reportRows.map((row) =>
      serializeReport(row.report, row.manager),
    ),
    voiceRecordings: voiceRows.map((row) =>
      businessVoiceRecordingResponse(row.recording, row.managerName),
    ),
  });
  res.json(workspace);
});

router.patch(
  "/business/settings",
  async (req: Request, res: Response) => {
    const parsed = UpdateBusinessSettingsBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Choose whether SIE report analysis is on or off." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    if (
      parsed.data.aiAnalysisEnabled &&
      !(await getOwnerCredential(ownerId, "sie").catch(() => null))
    ) {
      res.status(503).json({
        error: "Save your own SIE API key in Owner → API settings first.",
      });
      return;
    }
    const now = new Date();
    const [settings] = await db
      .insert(businessSettings)
      .values({
        ownerId,
        aiAnalysisEnabled: parsed.data.aiAnalysisEnabled,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: businessSettings.ownerId,
        set: {
          aiAnalysisEnabled: parsed.data.aiAnalysisEnabled,
          updatedAt: now,
        },
      })
      .returning();
    const response = UpdateBusinessSettingsResponse.parse({
      aiAnalysisEnabled: settings.aiAnalysisEnabled,
      aiConfigured: Boolean(
        await getOwnerCredential(ownerId, "sie").catch(() => null),
      ),
      updatedAt: settings.updatedAt,
    });
    res.json(response);
  },
);

router.post("/business/managers", async (req: Request, res: Response) => {
  const parsed = CreateBusinessManagerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Complete the manager details and opt-in record." });
    return;
  }
  if (
    !parsed.data.whatsappConsentConfirmed ||
    new Date(parsed.data.consentGrantedAt).getTime() > Date.now()
  ) {
    res.status(400).json({
      error: "Record an existing WhatsApp opt-in before enabling daily requests.",
    });
    return;
  }
  const phone = normalizeWhatsAppPhoneNumber(parsed.data.phone);
  if (!phone) {
    res.status(400).json({ error: "Enter a valid WhatsApp phone number." });
    return;
  }
  const ownerId = ownerIdFrom(res);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const [manager] = await db
        .insert(businessManagers)
        .values({
          ownerId,
          name: parsed.data.name.trim(),
          role: parsed.data.role,
          phone,
          replyCode: createReplyCode(),
          whatsappConsentConfirmed: true,
          consentGrantedAt: new Date(parsed.data.consentGrantedAt),
          consentEvidence: parsed.data.consentEvidence.trim(),
          active: parsed.data.active,
        })
        .returning();
      const response = CreateBusinessManagerResponse.parse(
        serializeManager(manager),
      );
      res.status(201).json(response);
      return;
    } catch (error) {
      if (attempt === 3) {
        req.log.error({ err: error }, "Could not create business manager");
      }
    }
  }
  res.status(409).json({
    error: "The manager could not be added. Review the details and try again.",
  });
});

router.patch(
  "/business/managers/:managerId",
  async (req: Request, res: Response) => {
    const params = UpdateBusinessManagerParams.safeParse(req.params);
    const parsed = UpdateBusinessManagerBody.safeParse(req.body);
    if (!params.success || !parsed.success || !Object.keys(parsed.data ?? {}).length) {
      res.status(400).json({ error: "No valid manager changes were provided." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const changes = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.phone !== undefined) {
      const phone = normalizeWhatsAppPhoneNumber(parsed.data.phone);
      if (!phone) {
        res.status(400).json({ error: "Enter a valid WhatsApp phone number." });
        return;
      }
      changes.phone = phone;
    }
    if (parsed.data.whatsappConsentConfirmed === false) {
      changes.active = false;
    }
    const [current] = await db
      .select()
      .from(businessManagers)
      .where(
        and(
          eq(businessManagers.ownerId, ownerId),
          eq(businessManagers.id, params.data.managerId),
        ),
      )
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    const updatedConsent =
      parsed.data.whatsappConsentConfirmed ?? current.whatsappConsentConfirmed;
    const updatedActive = parsed.data.active ?? current.active;
    const grantedAt = parsed.data.consentGrantedAt
      ? new Date(parsed.data.consentGrantedAt)
      : current.consentGrantedAt;
    if (
      updatedActive &&
      (!updatedConsent || grantedAt.getTime() > Date.now())
    ) {
      res.status(400).json({
        error: "A manager must have a recorded WhatsApp opt-in before activation.",
      });
      return;
    }
    const [manager] = await db
      .update(businessManagers)
      .set({
        ...changes,
        ...(parsed.data.consentGrantedAt
          ? { consentGrantedAt: grantedAt }
          : {}),
      })
      .where(
        and(
          eq(businessManagers.ownerId, ownerId),
          eq(businessManagers.id, params.data.managerId),
        ),
      )
      .returning();
    res.json(UpdateBusinessManagerResponse.parse(serializeManager(manager)));
  },
);

router.delete(
  "/business/managers/:managerId",
  async (req: Request, res: Response) => {
    const params = DeactivateBusinessManagerParams.safeParse(req.params);
    if (!params.success) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const changed = await db
      .update(businessManagers)
      .set({ active: false, updatedAt: new Date() })
      .where(
        and(
          eq(businessManagers.ownerId, ownerId),
          eq(businessManagers.id, params.data.managerId),
        ),
      )
      .returning({ id: businessManagers.id });
    if (!changed.length) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    res.status(204).end();
  },
);

router.post(
  "/business/reports/:reportId/follow-up",
  async (req: Request, res: Response) => {
    const params = SendBusinessReportFollowupParams.safeParse(req.params);
    const parsed = SendBusinessReportFollowupBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Enter the approved follow-up question." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    if (!(await getBusinessWhatsAppReadiness(ownerId)).followupReady) {
      res.status(409).json({ error: "WhatsApp follow-up setup is not ready." });
      return;
    }
    const [row] = await db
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
          eq(businessDailyReports.ownerId, ownerId),
          eq(businessDailyReports.id, params.data.reportId),
        ),
      )
      .limit(1);
    if (!row) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    if (
      !row.report.reportReceivedAt ||
      row.report.followupSentAt ||
      !row.manager.active ||
      !row.manager.whatsappConsentConfirmed ||
      row.report.status === "closed"
    ) {
      res.status(409).json({
        error: "This report is not ready for a manager follow-up.",
      });
      return;
    }

    const question = parsed.data.question.trim();
    const [claimed] = await db
      .update(businessDailyReports)
      .set({
        status: "sending_followup",
        ownerQuestion: question,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(businessDailyReports.ownerId, ownerId),
          eq(businessDailyReports.id, params.data.reportId),
          inArray(businessDailyReports.status, [
            "needs_owner_review",
            "analysis_unavailable",
            "received",
          ]),
          isNull(businessDailyReports.followupSentAt),
        ),
      )
      .returning();
    if (!claimed) {
      res.status(409).json({ error: "A follow-up is already being sent." });
      return;
    }

    try {
      const providerMessageId = await sendBusinessReportFollowup(
        ownerId,
        {
          name: row.manager.name,
          phone: row.manager.phone,
          replyCode: row.manager.replyCode,
        },
        question,
      );
      const [updated] = await db
        .update(businessDailyReports)
        .set({
          status: "followup_sent",
          followupSentAt: new Date(),
          reportMessageIds: [
            ...claimed.reportMessageIds,
            `out:${providerMessageId}`,
          ],
          lastError: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(businessDailyReports.ownerId, ownerId),
            eq(businessDailyReports.id, params.data.reportId),
            eq(businessDailyReports.status, "sending_followup"),
          ),
        )
        .returning();
      if (!updated) {
        res.status(409).json({
          error: "The report changed while WhatsApp was sending the follow-up.",
        });
        return;
      }
      const response = SendBusinessReportFollowupResponse.parse(
        serializeReport(updated, {
          name: row.manager.name,
          role: row.manager.role,
          phone: row.manager.phone,
        }),
      );
      res.json(response);
    } catch (error) {
      req.log.warn(
        { businessReportId: params.data.reportId, errorName: error instanceof Error ? error.name : "UnknownError" },
        "Owner-approved WhatsApp manager follow-up failed",
      );
      const [updated] = await db
        .update(businessDailyReports)
        .set({
          status: "needs_owner_review",
          lastError:
            "WhatsApp did not confirm the message. Check the conversation before retrying.",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(businessDailyReports.ownerId, ownerId),
            eq(businessDailyReports.id, params.data.reportId),
            eq(businessDailyReports.status, "sending_followup"),
          ),
        )
        .returning();
      if (!updated) {
        res.status(409).json({ error: "The follow-up state changed while sending." });
        return;
      }
      res.status(502).json({
        error: "WhatsApp did not confirm the follow-up. Check the conversation before retrying.",
      });
    }
  },
);

router.post(
  "/business/reports/:reportId/call-outcome",
  async (req: Request, res: Response) => {
    const params = RecordBusinessReportCallOutcomeParams.safeParse(req.params);
    const parsed = RecordBusinessReportCallOutcomeBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Enter the manual call outcome." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [updated] = await db
      .update(businessDailyReports)
      .set({
        manualCallDurationSeconds: parsed.data.durationSeconds,
        manualCallOutcome: parsed.data.outcome.trim(),
        manualCallCompletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(businessDailyReports.ownerId, ownerId),
          eq(businessDailyReports.id, params.data.reportId),
          eq(businessDailyReports.status, "call_recommended"),
        ),
      )
      .returning();
    if (!updated) {
      res.status(404).json({ error: "A call-recommended report was not found." });
      return;
    }
    const [manager] = await db
      .select({
        name: businessManagers.name,
        role: businessManagers.role,
        phone: businessManagers.phone,
      })
      .from(businessManagers)
      .where(eq(businessManagers.id, updated.managerId))
      .limit(1);
    if (!manager) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    res.json(
      RecordBusinessReportCallOutcomeResponse.parse(
        serializeReport(updated, manager),
      ),
    );
  },
);

router.post(
  "/business/reports/:reportId/close",
  async (req: Request, res: Response) => {
    const params = CloseBusinessDailyReportParams.safeParse(req.params);
    const parsed = CloseBusinessDailyReportBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "The report could not be closed." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [updated] = await db
      .update(businessDailyReports)
      .set({
        status: "closed",
        ownerNote: parsed.data.ownerNote?.trim() || null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(businessDailyReports.ownerId, ownerId),
          eq(businessDailyReports.id, params.data.reportId),
        ),
      )
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    const [manager] = await db
      .select({
        name: businessManagers.name,
        role: businessManagers.role,
        phone: businessManagers.phone,
      })
      .from(businessManagers)
      .where(eq(businessManagers.id, updated.managerId))
      .limit(1);
    if (!manager) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }
    res.json(
      CloseBusinessDailyReportResponse.parse(
        serializeReport(updated, manager),
      ),
    );
  },
);

export default router;
