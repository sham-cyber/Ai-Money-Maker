import type { BusinessVoiceFeatures } from "@workspace/db";

export const BUSINESS_VOICE_DIFFERENCE_NOTE =
  "Descriptive change in estimated speech features compared with the saved baseline. It is not a stress, honesty, or deception score.";

function cappedDifference(
  current: number | null,
  baseline: number | null,
  scale: number,
): number | null {
  if (
    current === null ||
    baseline === null ||
    !Number.isFinite(current) ||
    !Number.isFinite(baseline)
  ) {
    return null;
  }
  return Math.min(1, Math.abs(current - baseline) / Math.max(scale, Math.abs(baseline)));
}

export function compareBusinessVoiceFeatures(
  current: BusinessVoiceFeatures,
  baseline: BusinessVoiceFeatures,
): number | null {
  const differences = [
    cappedDifference(current.speechRateWpm, baseline.speechRateWpm, 60),
    cappedDifference(current.silencePercent, baseline.silencePercent, 25),
    cappedDifference(current.longPauseCount, baseline.longPauseCount, 3),
    cappedDifference(current.medianPitchHz, baseline.medianPitchHz, 80),
    cappedDifference(
      current.pitchVariationPercent,
      baseline.pitchVariationPercent,
      25,
    ),
  ].filter((value): value is number => value !== null);

  if (differences.length < 2) return null;
  return Math.round(
    (differences.reduce((total, value) => total + value, 0) /
      differences.length) *
      100,
  );
}

export function estimateSpeechRate(
  transcript: string,
  voicedSeconds: number,
): number | null {
  if (!transcript.trim() || voicedSeconds < 1) return null;
  const words = transcript.trim().split(/\s+/).filter(Boolean).length;
  if (!words) return null;
  return Math.round((words / voicedSeconds) * 60);
}
