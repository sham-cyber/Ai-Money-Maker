import type { BusinessVoiceFeatures } from "@workspace/api-client-react";

const ANALYSIS_SAMPLE_RATE = 8_000;
const FRAME_SIZE = 200;
const FRAME_HOP = 800;
const MIN_PITCH_LAG = 23;
const MAX_PITCH_LAG = 106;
const MAX_RECORDING_SECONDS = 300;

function percentile(sorted: number[], fraction: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle] ?? null
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function monoSamples(buffer: AudioBuffer): Float32Array {
  const mono = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel);
    for (let index = 0; index < samples.length; index += 1) {
      mono[index] = (mono[index] ?? 0) + (samples[index] ?? 0) / buffer.numberOfChannels;
    }
  }
  return mono;
}

function resampleTo8k(samples: Float32Array, sourceRate: number): Float32Array {
  const outputLength = Math.floor((samples.length * ANALYSIS_SAMPLE_RATE) / sourceRate);
  const output = new Float32Array(outputLength);
  const ratio = sourceRate / ANALYSIS_SAMPLE_RATE;
  for (let index = 0; index < outputLength; index += 1) {
    const start = Math.floor(index * ratio);
    const end = Math.max(start + 1, Math.floor((index + 1) * ratio));
    let total = 0;
    let count = 0;
    for (let cursor = start; cursor < Math.min(end, samples.length); cursor += 1) {
      total += samples[cursor] ?? 0;
      count += 1;
    }
    output[index] = count ? total / count : 0;
  }
  return output;
}

function estimatePitch(frame: Float32Array): number | null {
  let mean = 0;
  for (const sample of frame) mean += sample;
  mean /= frame.length;

  let energy = 0;
  for (const sample of frame) {
    const centered = sample - mean;
    energy += centered * centered;
  }
  if (energy < 0.00001) return null;

  let bestLag = 0;
  let bestCorrelation = 0;
  for (let lag = MIN_PITCH_LAG; lag <= MAX_PITCH_LAG; lag += 1) {
    let correlation = 0;
    for (let index = 0; index < frame.length - lag; index += 1) {
      correlation +=
        ((frame[index] ?? 0) - mean) *
        ((frame[index + lag] ?? 0) - mean);
    }
    const normalized = correlation / energy;
    if (normalized > bestCorrelation) {
      bestCorrelation = normalized;
      bestLag = lag;
    }
  }

  return bestLag && bestCorrelation >= 0.28
    ? ANALYSIS_SAMPLE_RATE / bestLag
    : null;
}

export async function analyzeBusinessVoiceFile(
  file: File,
): Promise<BusinessVoiceFeatures> {
  const AudioContextConstructor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextConstructor) {
    throw new Error("This browser cannot analyze audio locally.");
  }

  const context = new AudioContextConstructor();
  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const durationSeconds = buffer.duration;
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new Error("The audio file has no readable duration.");
    }
    if (durationSeconds > MAX_RECORDING_SECONDS) {
      throw new Error("Voice checks support recordings up to five minutes.");
    }

    const samples = resampleTo8k(monoSamples(buffer), buffer.sampleRate);
    const frameCount = Math.floor((samples.length - FRAME_SIZE) / FRAME_HOP) + 1;
    if (frameCount < 5) {
      throw new Error("The recording is too short to measure reliably.");
    }

    const rmsValues: number[] = [];
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
      const start = frameIndex * FRAME_HOP;
      let energy = 0;
      for (let offset = 0; offset < FRAME_SIZE; offset += 1) {
        const sample = samples[start + offset] ?? 0;
        energy += sample * sample;
      }
      rmsValues.push(Math.sqrt(energy / FRAME_SIZE));
    }
    const sortedRms = [...rmsValues].sort((a, b) => a - b);
    const voiceThreshold = Math.max(0.002, percentile(sortedRms, 0.95) * 0.045);
    const voiced = rmsValues.map((value) => value >= voiceThreshold);
    const silenceFrames = voiced.filter((value) => !value).length;
    const silencePercent = Math.min(
      100,
      Math.round((silenceFrames / frameCount) * 100),
    );
    const voicedSeconds = Math.max(
      0,
      Number((durationSeconds * (1 - silencePercent / 100)).toFixed(2)),
    );

    let longPauseCount = 0;
    for (let index = 0; index < voiced.length;) {
      if (voiced[index]) {
        index += 1;
        continue;
      }
      const start = index;
      while (index < voiced.length && !voiced[index]) index += 1;
      const internalPause =
        start > 0 && index < voiced.length && (index - start) * 0.1 >= 0.7;
      if (internalPause) longPauseCount += 1;
    }

    const pitches: number[] = [];
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
      if (!voiced[frameIndex]) continue;
      const start = frameIndex * FRAME_HOP;
      const pitch = estimatePitch(samples.subarray(start, start + FRAME_SIZE));
      if (pitch !== null && pitch >= 75 && pitch <= 350) pitches.push(pitch);
    }

    const medianPitchHz = median(pitches);
    let pitchVariationPercent: number | null = null;
    if (medianPitchHz !== null && pitches.length >= 3) {
      const variance =
        pitches.reduce((total, pitch) => total + (pitch - medianPitchHz) ** 2, 0) /
        pitches.length;
      pitchVariationPercent = Math.min(
        500,
        Math.round((Math.sqrt(variance) / medianPitchHz) * 100),
      );
    }

    return {
      durationSeconds: Number(durationSeconds.toFixed(2)),
      speechRateWpm: null,
      silencePercent,
      longPauseCount,
      medianPitchHz:
        medianPitchHz === null ? null : Math.round(medianPitchHz),
      pitchVariationPercent,
      voicedSeconds,
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}
