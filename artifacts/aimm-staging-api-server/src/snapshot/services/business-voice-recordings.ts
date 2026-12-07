import type { BusinessVoiceFeatures, BusinessVoiceRecording } from "@workspace/db";
import { BUSINESS_VOICE_DIFFERENCE_NOTE } from "./business-voice-analysis";

export function businessVoiceRecordingResponse(
  recording: BusinessVoiceRecording,
  managerName: string,
) {
  return {
    id: recording.id,
    managerId: recording.managerId,
    managerName,
    reportId: recording.reportId,
    kind: recording.kind,
    audioEndpoint: `/api/business/voice-recordings/${recording.id}/audio`,
    fileName: recording.fileName,
    contentType: recording.contentType,
    fileSizeBytes: recording.fileSizeBytes,
    consentConfirmed: recording.consentConfirmed,
    consentEvidence: recording.consentEvidence,
    isCurrentBaseline: recording.isCurrentBaseline,
    features: recording.features as BusinessVoiceFeatures,
    comparedToRecordingId: recording.comparedToRecordingId,
    voiceDifferencePercent: recording.voiceDifferencePercent,
    voiceDifferenceNote:
      recording.voiceDifferenceNote ??
      (recording.kind === "explanation"
        ? "Upload a saved baseline voice sample to compare these features."
        : BUSINESS_VOICE_DIFFERENCE_NOTE),
    transcript: recording.transcript,
    analysisStatus: recording.analysisStatus,
    createdAt: recording.createdAt.toISOString(),
  };
}
