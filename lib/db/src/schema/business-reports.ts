import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const businessManagerRole = pgEnum("business_manager_role", [
  "finance",
  "sales",
  "hr",
  "production",
  "marketing",
]);

export const businessDailyReportStatus = pgEnum(
  "business_daily_report_status",
  [
    "scheduled",
    "awaiting_setup",
    "sending",
    "request_sent",
    "sending_reminder",
    "reminder_sent",
    "received",
    "analyzing",
    "analysis_unavailable",
    "needs_owner_review",
    "no_attention",
    "sending_followup",
    "followup_sent",
    "followup_reply_received",
    "call_recommended",
    "closed",
    "missed",
    "failed",
  ],
);

export const businessFinancialSignal = pgEnum("business_financial_signal", [
  "clear",
  "needs_review",
  "insufficient_data",
]);

export const businessFollowupAssessment = pgEnum(
  "business_followup_assessment",
  ["addressed", "needs_clarification", "insufficient_data"],
);

export const businessVoiceRecordingKind = pgEnum(
  "business_voice_recording_kind",
  ["baseline", "explanation"],
);

export const businessVoiceAnalysisStatus = pgEnum(
  "business_voice_analysis_status",
  ["uploaded", "ready", "analysis_unavailable"],
);

export type BusinessFinancialEvidence = {
  id: string;
  label: string;
  value: string;
};

export type BusinessVoiceFeatures = {
  durationSeconds: number;
  speechRateWpm: number | null;
  silencePercent: number;
  longPauseCount: number;
  medianPitchHz: number | null;
  pitchVariationPercent: number | null;
  voicedSeconds: number;
};

export const businessSettings = pgTable(
  "business_settings",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    aiAnalysisEnabled: boolean("ai_analysis_enabled").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("business_settings_owner_unique_idx").on(table.ownerId),
  ],
);

export const businessManagers = pgTable(
  "business_managers",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    role: businessManagerRole("role").notNull(),
    phone: varchar("phone", { length: 32 }).notNull(),
    replyCode: varchar("reply_code", { length: 8 }).notNull(),
    whatsappConsentConfirmed: boolean("whatsapp_consent_confirmed")
      .notNull()
      .default(false),
    consentGrantedAt: timestamp("consent_granted_at", {
      withTimezone: true,
    }).notNull(),
    consentEvidence: text("consent_evidence").notNull(),
    active: boolean("active").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("business_managers_owner_active_idx").on(
      table.ownerId,
      table.active,
    ),
    uniqueIndex("business_managers_reply_code_unique_idx").on(table.replyCode),
    index("business_managers_phone_active_idx").on(table.phone, table.active),
  ],
);

export const businessDailyReports = pgTable(
  "business_daily_reports",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    managerId: integer("manager_id")
      .notNull()
      .references(() => businessManagers.id, { onDelete: "cascade" }),
    reportDate: date("report_date", { mode: "string" }).notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    status: businessDailyReportStatus("status").notNull().default("scheduled"),
    requestSentAt: timestamp("request_sent_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    reportText: text("report_text").notNull().default(""),
    ownerReviewedAt: timestamp("owner_reviewed_at", { withTimezone: true }),
    reportMessageIds: text("report_message_ids")
      .array()
      .notNull()
      .default([]),
    reportReceivedAt: timestamp("report_received_at", { withTimezone: true }),
    analysisStage: varchar("analysis_stage", { length: 16 }),
    summary: text("summary"),
    financialSignal: businessFinancialSignal("financial_signal"),
    financialReason: text("financial_reason"),
    financialEvidenceRefs: jsonb("financial_evidence_refs")
      .$type<string[]>()
      .notNull()
      .default([]),
    financialEvidence: jsonb("financial_evidence")
      .$type<BusinessFinancialEvidence[]>()
      .notNull()
      .default([]),
    draftQuestion: text("draft_question"),
    ownerQuestion: text("owner_question"),
    followupSentAt: timestamp("followup_sent_at", { withTimezone: true }),
    followupReplyText: text("followup_reply_text").notNull().default(""),
    followupReplyMessageIds: text("followup_reply_message_ids")
      .array()
      .notNull()
      .default([]),
    followupReplyReceivedAt: timestamp("followup_reply_received_at", {
      withTimezone: true,
    }),
    followupAssessment: businessFollowupAssessment("followup_assessment"),
    followupAssessmentNote: text("followup_assessment_note"),
    manualCallDurationSeconds: integer("manual_call_duration_seconds"),
    manualCallOutcome: text("manual_call_outcome"),
    manualCallCompletedAt: timestamp("manual_call_completed_at", {
      withTimezone: true,
    }),
    ownerNote: text("owner_note"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("business_daily_reports_manager_day_unique_idx").on(
      table.managerId,
      table.reportDate,
    ),
    index("business_daily_reports_owner_day_idx").on(
      table.ownerId,
      table.reportDate,
    ),
    index("business_daily_reports_dispatch_idx").on(
      table.status,
      table.scheduledAt,
    ),
  ],
);

export const businessAgentReviews = pgTable(
  "business_agent_reviews",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    reviewDate: date("review_date", { mode: "string" }).notNull(),
    question: text("question").notNull(),
    sourceReportIds: integer("source_report_ids").array().notNull().default([]),
    policyChunkIds: jsonb("policy_chunk_ids").$type<string[]>().notNull().default([]),
    qaChunkIds: integer("qa_chunk_ids").array().notNull().default([]),
    supervisorSignal: varchar("supervisor_signal", { length: 16 }).notNull(),
    supervisorSummary: text("supervisor_summary").notNull(),
    recommendations: jsonb("recommendations").$type<string[]>().notNull().default([]),
    bossStatus: varchar("boss_status", { length: 24 }).notNull().default("not_needed"),
    bossSummary: text("boss_summary").notNull().default(""),
    bossQuestions: jsonb("boss_questions").$type<string[]>().notNull().default([]),
    model: varchar("model", { length: 160 }).notNull(),
    sieRequestCount: integer("sie_request_count").notNull().default(1),
    supervisorInputWords: integer("supervisor_input_words").notNull().default(0),
    supervisorOutputWords: integer("supervisor_output_words").notNull().default(0),
    bossInputWords: integer("boss_input_words").notNull().default(0),
    bossOutputWords: integer("boss_output_words").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("business_agent_reviews_owner_date_idx").on(
      table.ownerId,
      table.reviewDate,
      table.createdAt,
    ),
  ],
);

export const businessVoiceRecordings = pgTable(
  "business_voice_recordings",
  {
    id: serial("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    managerId: integer("manager_id")
      .notNull()
      .references(() => businessManagers.id, { onDelete: "cascade" }),
    reportId: integer("report_id").references(() => businessDailyReports.id, {
      onDelete: "cascade",
    }),
    kind: businessVoiceRecordingKind("kind").notNull(),
    objectPath: text("object_path").notNull(),
    fileName: varchar("file_name", { length: 160 }).notNull(),
    contentType: varchar("content_type", { length: 120 }).notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    consentConfirmed: boolean("consent_confirmed").notNull().default(false),
    consentEvidence: text("consent_evidence").notNull(),
    consentAttestedAt: timestamp("consent_attested_at", {
      withTimezone: true,
    }).notNull(),
    isCurrentBaseline: boolean("is_current_baseline").notNull().default(false),
    features: jsonb("features").$type<BusinessVoiceFeatures>().notNull(),
    comparedToRecordingId: integer("compared_to_recording_id"),
    voiceDifferencePercent: integer("voice_difference_percent"),
    voiceDifferenceNote: text("voice_difference_note"),
    transcript: text("transcript"),
    analysisStatus: businessVoiceAnalysisStatus("analysis_status")
      .notNull()
      .default("uploaded"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("business_voice_recordings_object_unique_idx").on(
      table.objectPath,
    ),
    index("business_voice_recordings_owner_manager_idx").on(
      table.ownerId,
      table.managerId,
      table.createdAt,
    ),
    index("business_voice_recordings_report_idx").on(
      table.ownerId,
      table.reportId,
    ),
    index("business_voice_recordings_baseline_idx").on(
      table.managerId,
      table.isCurrentBaseline,
    ),
  ],
);

export type BusinessManager = typeof businessManagers.$inferSelect;
export type NewBusinessManager = typeof businessManagers.$inferInsert;
export type BusinessDailyReport = typeof businessDailyReports.$inferSelect;
export type NewBusinessDailyReport = typeof businessDailyReports.$inferInsert;
export type BusinessAgentReview = typeof businessAgentReviews.$inferSelect;
export type NewBusinessAgentReview = typeof businessAgentReviews.$inferInsert;
export type BusinessVoiceRecording =
  typeof businessVoiceRecordings.$inferSelect;
export type NewBusinessVoiceRecording =
  typeof businessVoiceRecordings.$inferInsert;
