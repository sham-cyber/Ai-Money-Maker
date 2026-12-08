import { getAuth } from "@clerk/express";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { and, desc, eq } from "drizzle-orm";
import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import {
  CreateBusinessVoiceRecordingBody,
  CreateBusinessVoiceRecordingResponse,
  DeleteBusinessVoiceRecordingParams,
  RequestBusinessVoiceUploadUrlBody,
  RequestBusinessVoiceUploadUrlResponse,
} from "@workspace/api-zod";
import {
  businessDailyReports,
  businessManagers,
  businessSettings,
  businessVoiceRecordings,
  db,
  type BusinessVoiceFeatures,
} from "@workspace/db";
import { ObjectNotFoundError, ObjectStorageService } from "../lib/objectStorage";
import { AiCompanionSIEError } from "../services/ai-companion-sie";
import {
  compareBusinessVoiceFeatures,
  estimateSpeechRate,
} from "../services/business-voice-analysis";
import { businessVoiceRecordingResponse } from "../services/business-voice-recordings";
import { transcribeBusinessVoiceWithSIE } from "../services/business-report-sie";
import {
  getAIMasterEnabled,
  reserveSIECall,
  SIE_CALLS_PER_OWNER_PER_IST_DAY,
} from "../services/invoice-followup-settings";
import { getOwnerCredential } from "../services/owner-api-vault";

const router = Router();
const objectStorage = new ObjectStorageService();
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const SUPPORTED_CONTENT_TYPES = new Set([
  "audio/wav",
  "audio/mpeg",
  "audio/mp4",
  "audio/webm",
  "audio/aac",
  "audio/ogg",
]);

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to access private voice files." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/business/voice-uploads", requireUser);
router.use("/business/voice-recordings", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function ownerStorageScope(ownerId: string): string {
  return createHash("sha256").update(ownerId).digest("hex").slice(0, 32);
}

function safeFileName(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f/\\]/g, "_")
    .trim()
    .slice(0, 160);
}

function audioFormat(contentType: string): string {
  const formats: Record<string, string> = {
    "audio/wav": "wav",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/webm": "webm",
    "audio/aac": "aac",
    "audio/ogg": "ogg",
  };
  return formats[contentType] ?? "";
}

function isVoiceFeatures(value: unknown): value is BusinessVoiceFeatures {
  if (typeof value !== "object" || value === null) return false;
  const features = value as Record<string, unknown>;
  return (
    typeof features.durationSeconds === "number" &&
    Number.isFinite(features.durationSeconds) &&
    features.durationSeconds > 0 &&
    features.durationSeconds <= 300 &&
    (features.speechRateWpm === null ||
      (typeof features.speechRateWpm === "number" &&
        Number.isFinite(features.speechRateWpm) &&
        features.speechRateWpm >= 0 &&
        features.speechRateWpm <= 1_000)) &&
    typeof features.silencePercent === "number" &&
    Number.isFinite(features.silencePercent) &&
    features.silencePercent >= 0 &&
    features.silencePercent <= 100 &&
    Number.isInteger(features.longPauseCount) &&
    Number(features.longPauseCount) >= 0 &&
    (features.medianPitchHz === null ||
      (typeof features.medianPitchHz === "number" &&
        Number.isFinite(features.medianPitchHz) &&
        features.medianPitchHz >= 0 &&
        features.medianPitchHz <= 1_000)) &&
    (features.pitchVariationPercent === null ||
      (typeof features.pitchVariationPercent === "number" &&
        Number.isFinite(features.pitchVariationPercent) &&
        features.pitchVariationPercent >= 0 &&
        features.pitchVariationPercent <= 500)) &&
    typeof features.voicedSeconds === "number" &&
    Number.isFinite(features.voicedSeconds) &&
    features.voicedSeconds >= 0 &&
    features.voicedSeconds <= features.durationSeconds
  );
}

router.post(
  "/business/voice-uploads/request-url",
  async (req: Request, res: Response) => {
    const parsed = RequestBusinessVoiceUploadUrlBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "The audio file details are invalid." });
      return;
    }
    if (!SUPPORTED_CONTENT_TYPES.has(parsed.data.contentType)) {
      res.status(415).json({ error: "Choose a supported audio file." });
      return;
    }
    if (parsed.data.fileSizeBytes > MAX_AUDIO_BYTES) {
      res.status(413).json({ error: "Voice recordings must be 20 MB or smaller." });
      return;
    }

    const ownerId = ownerIdFrom(res);
    const [manager] = await db
      .select({ id: businessManagers.id })
      .from(businessManagers)
      .where(
        and(
          eq(businessManagers.ownerId, ownerId),
          eq(businessManagers.id, parsed.data.managerId),
        ),
      )
      .limit(1);
    if (!manager) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }

    try {
      const prefix = `business-voice/${ownerStorageScope(ownerId)}/${manager.id}`;
      const uploadURL = await objectStorage.getObjectEntityUploadURL(prefix);
      const response = RequestBusinessVoiceUploadUrlResponse.parse({
        uploadURL,
        objectPath: objectStorage.normalizeObjectEntityPath(uploadURL),
      });
      res.json(response);
    } catch (error) {
      req.log.error({ err: error }, "Could not create private voice upload URL");
      res.status(503).json({
        error: "Private audio storage is unavailable. The recording was not saved.",
      });
    }
  },
);

router.post(
  "/business/voice-recordings",
  async (req: Request, res: Response) => {
    const parsed = CreateBusinessVoiceRecordingBody.safeParse(req.body);
    if (!parsed.success || !isVoiceFeatures(parsed.data?.features)) {
      res.status(400).json({ error: "The recording or its audio measurements are invalid." });
      return;
    }
    const input = parsed.data;
    if (!SUPPORTED_CONTENT_TYPES.has(input.contentType)) {
      res.status(415).json({ error: "Choose a supported audio file." });
      return;
    }
    if (input.fileSizeBytes > MAX_AUDIO_BYTES) {
      res.status(413).json({ error: "Voice recordings must be 20 MB or smaller." });
      return;
    }
    if (
      (input.kind === "baseline" && input.reportId !== null) ||
      (input.kind === "explanation" && input.reportId === null)
    ) {
      res.status(400).json({
        error: "A baseline belongs to a manager; an explanation must belong to a report.",
      });
      return;
    }

    const ownerId = ownerIdFrom(res);
    const [manager] = await db
      .select()
      .from(businessManagers)
      .where(
        and(
          eq(businessManagers.ownerId, ownerId),
          eq(businessManagers.id, input.managerId),
        ),
      )
      .limit(1);
    if (!manager) {
      res.status(404).json({ error: "Manager not found." });
      return;
    }

    if (input.reportId !== null) {
      const [report] = await db
        .select({ id: businessDailyReports.id })
        .from(businessDailyReports)
        .where(
          and(
            eq(businessDailyReports.ownerId, ownerId),
            eq(businessDailyReports.id, input.reportId),
            eq(businessDailyReports.managerId, input.managerId),
          ),
        )
        .limit(1);
      if (!report) {
        res.status(404).json({ error: "Report not found for this manager." });
        return;
      }
    }

    const expectedPrefix =
      `/objects/business-voice/${ownerStorageScope(ownerId)}/${manager.id}/`;
    if (!input.objectPath.startsWith(expectedPrefix)) {
      res.status(403).json({ error: "This upload does not belong to your account." });
      return;
    }

    let objectFile;
    let actualSize = 0;
    try {
      objectFile = await objectStorage.getObjectEntityFile(input.objectPath);
      const [metadata] = await objectFile.getMetadata();
      actualSize = Number(metadata.size ?? 0);
      if (
        actualSize <= 0 ||
        actualSize > MAX_AUDIO_BYTES ||
        actualSize !== input.fileSizeBytes
      ) {
        res.status(actualSize > MAX_AUDIO_BYTES ? 413 : 400).json({
          error: "The uploaded audio size did not match its upload details.",
        });
        return;
      }
      if (
        typeof metadata.contentType === "string" &&
        metadata.contentType !== input.contentType
      ) {
        res.status(415).json({ error: "The uploaded audio format did not match." });
        return;
      }
    } catch (error) {
      if (error instanceof ObjectNotFoundError) {
        res.status(400).json({ error: "Upload the audio file before saving it." });
        return;
      }
      throw error;
    }

    const [baseline] =
      input.kind === "explanation"
        ? await db
            .select()
            .from(businessVoiceRecordings)
            .where(
              and(
                eq(businessVoiceRecordings.ownerId, ownerId),
                eq(businessVoiceRecordings.managerId, manager.id),
                eq(businessVoiceRecordings.kind, "baseline"),
                eq(businessVoiceRecordings.isCurrentBaseline, true),
              ),
            )
            .orderBy(desc(businessVoiceRecordings.createdAt))
            .limit(1)
        : [];
    const sanitizedName = safeFileName(input.fileName) || "voice-recording";
    let features = input.features;
    const difference =
      input.kind === "explanation" && baseline
        ? compareBusinessVoiceFeatures(features, baseline.features)
        : null;

    let recording;
    try {
      recording = await db.transaction(async (tx) => {
        if (input.kind === "baseline") {
          await tx
            .update(businessVoiceRecordings)
            .set({ isCurrentBaseline: false })
            .where(
              and(
                eq(businessVoiceRecordings.ownerId, ownerId),
                eq(businessVoiceRecordings.managerId, manager.id),
                eq(businessVoiceRecordings.kind, "baseline"),
                eq(businessVoiceRecordings.isCurrentBaseline, true),
              ),
            );
        }
        const [created] = await tx
          .insert(businessVoiceRecordings)
          .values({
            ownerId,
            managerId: manager.id,
            reportId: input.reportId,
            kind: input.kind,
            objectPath: input.objectPath,
            fileName: sanitizedName,
            contentType: input.contentType,
            fileSizeBytes: actualSize,
            consentConfirmed: input.consentConfirmed,
            consentEvidence: input.consentEvidence.trim(),
            consentAttestedAt: new Date(),
            isCurrentBaseline: input.kind === "baseline",
            features,
            comparedToRecordingId: baseline?.id ?? null,
            voiceDifferencePercent: difference,
            voiceDifferenceNote:
              input.kind === "explanation" && baseline
                ? "Estimated acoustic difference from this manager's saved baseline. This does not indicate stress, honesty, or deception."
                : null,
            analysisStatus: "uploaded",
          })
          .returning();
        return created;
      });
    } catch (error) {
      req.log.error({ err: error }, "Could not save private voice recording");
      res.status(409).json({
        error: "This recording could not be registered. Please try uploading it again.",
      });
      return;
    }

    if (!recording) {
      res.status(500).json({ error: "The recording could not be saved." });
      return;
    }

    const [settings] = await db
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.ownerId, ownerId))
      .limit(1);
    let aiMasterEnabled = false;
    let apiKey: string | null = null;
    if (settings?.aiAnalysisEnabled) {
      try {
        aiMasterEnabled = await getAIMasterEnabled(ownerId);
        apiKey = await getOwnerCredential(ownerId, "sie");
      } catch {
        req.log.warn("Business AI setting could not be checked; skipping transcription");
      }
    }
    let sieQuotaAvailable = false;
    if (settings?.aiAnalysisEnabled && aiMasterEnabled && apiKey) {
      try {
        sieQuotaAvailable = (await reserveSIECall(ownerId, 1, Date.now(), [
          {
            modelId: process.env.SIE_AUDIO_TRANSCRIPTION_MODEL?.trim() ||
              "nvidia/parakeet-tdt-0.6b-v3",
            category: "voice",
          },
        ])).allowed;
      } catch {
        req.log.warn("SIE usage limit could not be checked; skipping transcription");
      }
    }
    if (
      settings?.aiAnalysisEnabled &&
      aiMasterEnabled &&
      apiKey &&
      !sieQuotaAvailable
    ) {
      await db
        .update(businessVoiceRecordings)
        .set({
          analysisStatus: "analysis_unavailable",
          lastError: `The per-owner SIE allowance of ${SIE_CALLS_PER_OWNER_PER_IST_DAY} requests for the IST calendar day was reached or could not be checked. The private recording remains available for review.`,
        })
        .where(
          and(
            eq(businessVoiceRecordings.ownerId, ownerId),
            eq(businessVoiceRecordings.id, recording.id),
          ),
        );
    }
    if (
      settings?.aiAnalysisEnabled &&
      aiMasterEnabled &&
      apiKey &&
      sieQuotaAvailable
    ) {
      try {
        const [audio] = await objectFile.download();
        const transcription = await transcribeBusinessVoiceWithSIE({
          audio,
          format: audioFormat(input.contentType),
          apiKey,
          ownerId,
        });
        const actualDurationSeconds =
          transcription.durationMs === null
            ? features.durationSeconds
            : transcription.durationMs / 1_000;
        features = {
          ...features,
          durationSeconds: actualDurationSeconds,
          speechRateWpm: estimateSpeechRate(
            transcription.transcript,
            features.voicedSeconds,
          ),
        };
        const updatedDifference =
          input.kind === "explanation" && baseline
            ? compareBusinessVoiceFeatures(features, baseline.features)
            : null;
        const [updated] = await db
          .update(businessVoiceRecordings)
          .set({
            features,
            transcript: input.kind === "explanation" ? transcription.transcript : null,
            analysisStatus: "ready",
            voiceDifferencePercent: updatedDifference,
          })
          .where(
            and(
              eq(businessVoiceRecordings.ownerId, ownerId),
              eq(businessVoiceRecordings.id, recording.id),
            ),
          )
          .returning();
        if (updated) recording = updated;
      } catch (error) {
        const userMessage =
          error instanceof AiCompanionSIEError
            ? "SIE could not transcribe this recording. The private audio and measurable features were saved."
            : "Voice transcription is unavailable. The private audio and measurable features were saved.";
        req.log.warn({ err: error }, "SIE voice transcription was unavailable");
        const [updated] = await db
          .update(businessVoiceRecordings)
          .set({
            analysisStatus: "analysis_unavailable",
            lastError: userMessage,
          })
          .where(
            and(
              eq(businessVoiceRecordings.ownerId, ownerId),
              eq(businessVoiceRecordings.id, recording.id),
            ),
          )
          .returning();
        if (updated) recording = updated;
      }
    }

    const response = CreateBusinessVoiceRecordingResponse.parse(
      businessVoiceRecordingResponse(recording, manager.name),
    );
    res.status(201).json(response);
  },
);

router.get(
  "/business/voice-recordings/:recordingId/audio",
  async (req: Request, res: Response) => {
    const recordingId = Number(req.params.recordingId);
    if (!Number.isInteger(recordingId) || recordingId < 1) {
      res.status(404).json({ error: "Recording not found." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [recording] = await db
      .select()
      .from(businessVoiceRecordings)
      .where(
        and(
          eq(businessVoiceRecordings.ownerId, ownerId),
          eq(businessVoiceRecordings.id, recordingId),
        ),
      )
      .limit(1);
    if (!recording) {
      res.status(404).json({ error: "Recording not found." });
      return;
    }
    try {
      const objectFile = await objectStorage.getObjectEntityFile(recording.objectPath);
      const response = await objectStorage.downloadObject(objectFile, 0);
      res.status(response.status);
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.setHeader(
        "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(recording.fileName)}`,
      );
      if (response.body) {
        Readable.fromWeb(response.body as ReadableStream<Uint8Array>).pipe(res);
      } else {
        res.end();
      }
    } catch (error) {
      if (error instanceof ObjectNotFoundError) {
        res.status(404).json({ error: "Recording audio not found." });
        return;
      }
      req.log.error({ err: error }, "Could not stream private voice recording");
      res.status(500).json({ error: "Recording audio could not be opened." });
    }
  },
);

router.delete(
  "/business/voice-recordings/:recordingId",
  async (req: Request, res: Response) => {
    const params = DeleteBusinessVoiceRecordingParams.safeParse(req.params);
    if (!params.success) {
      res.status(404).json({ error: "Recording not found." });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const [recording] = await db
      .select()
      .from(businessVoiceRecordings)
      .where(
        and(
          eq(businessVoiceRecordings.ownerId, ownerId),
          eq(businessVoiceRecordings.id, params.data.recordingId),
        ),
      )
      .limit(1);
    if (!recording) {
      res.status(404).json({ error: "Recording not found." });
      return;
    }
    try {
      await objectStorage.deleteObjectEntity(recording.objectPath);
      await db.transaction(async (tx) => {
        await tx
          .update(businessVoiceRecordings)
          .set({
            comparedToRecordingId: null,
            voiceDifferencePercent: null,
            voiceDifferenceNote:
              "The baseline audio was deleted; this comparison is no longer available.",
          })
          .where(
            and(
              eq(businessVoiceRecordings.ownerId, ownerId),
              eq(businessVoiceRecordings.comparedToRecordingId, recording.id),
            ),
          );
        await tx
          .delete(businessVoiceRecordings)
          .where(
            and(
              eq(businessVoiceRecordings.ownerId, ownerId),
              eq(businessVoiceRecordings.id, recording.id),
            ),
          );
      });
      res.status(204).end();
    } catch (error) {
      req.log.error({ err: error }, "Could not delete private voice recording");
      res.status(500).json({
        error: "The recording could not be deleted. No database record was removed.",
      });
    }
  },
);

export default router;
