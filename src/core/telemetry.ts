import type { ExerciseConfig } from '@/types/exercise';
import type { RadarScores, RepTelemetry, TelemetryPoint } from '@/types/telemetry';

const MAX_LIVE_WAVE_POINTS = 140;
const JITTER_WINDOW_SIZE = 12;

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export class TelemetryCollector {
  private liveWave: TelemetryPoint[] = [];
  private recentPrimary: number[] = [];
  private currentRepPoints: TelemetryPoint[] = [];
  private currentRepSymmetries: number[] = [];
  private currentRepJitters: number[] = [];
  private repStartMs: number | null = null;
  private peakReachMs: number | null = null;
  private reps: RepTelemetry[] = [];
  private allSymmetries: number[] = [];
  private holdFrameCount = 0;
  private holdStandardFrameCount = 0;

  reset(): void {
    this.liveWave = [];
    this.recentPrimary = [];
    this.currentRepPoints = [];
    this.currentRepSymmetries = [];
    this.currentRepJitters = [];
    this.repStartMs = null;
    this.peakReachMs = null;
    this.reps = [];
    this.allSymmetries = [];
    this.holdFrameCount = 0;
    this.holdStandardFrameCount = 0;
  }

  pushSample(
    tMs: number,
    primaryValue: number,
    secondaryValue: number | undefined,
    phaseId: string,
    hasError: boolean,
    symmetryScore: number,
    isActiveRep: boolean,
    isPeakPhase: boolean,
    isHoldExercise: boolean,
    isHoldingStandard: boolean,
  ): number {
    const point: TelemetryPoint = {
      tMs,
      primaryValue: Number(primaryValue.toFixed(2)),
      secondaryValue: secondaryValue !== undefined ? Number(secondaryValue.toFixed(3)) : undefined,
      phaseId,
      hasError,
    };

    this.liveWave.push(point);
    if (this.liveWave.length > MAX_LIVE_WAVE_POINTS) {
      this.liveWave.shift();
    }

    // Track local frame-to-frame delta jitter (measures smoothness/stability)
    this.recentPrimary.push(primaryValue);
    if (this.recentPrimary.length > JITTER_WINDOW_SIZE) {
      this.recentPrimary.shift();
    }
    const diffs: number[] = [];
    for (let i = 1; i < this.recentPrimary.length; i++) {
      diffs.push(this.recentPrimary[i] - this.recentPrimary[i - 1]);
    }
    // Second-order difference approximates vibration independent of smooth motion velocity
    const secondDiffs: number[] = [];
    for (let i = 1; i < diffs.length; i++) {
      secondDiffs.push(diffs[i] - diffs[i - 1]);
    }
    const jitter = secondDiffs.length >= 2 ? stdDev(secondDiffs) * 0.5 : 0;

    this.allSymmetries.push(symmetryScore);
    if (this.allSymmetries.length > 300) this.allSymmetries.shift();

    if (isHoldExercise) {
      this.holdFrameCount++;
      if (isHoldingStandard) this.holdStandardFrameCount++;
    }

    if (isActiveRep) {
      if (this.repStartMs === null) {
        this.repStartMs = tMs;
        this.peakReachMs = null;
        this.currentRepPoints = [];
        this.currentRepSymmetries = [];
        this.currentRepJitters = [];
      }
      if (isPeakPhase && this.peakReachMs === null) {
        this.peakReachMs = tMs;
      }
      this.currentRepPoints.push(point);
      this.currentRepSymmetries.push(symmetryScore);
      this.currentRepJitters.push(jitter);
    }

    return Number(jitter.toFixed(3));
  }

  completeRep(
    repIndex: number,
    isStandard: boolean,
    failedCheckIds: string[],
    failedTags: string[],
    tMs: number,
  ): RepTelemetry {
    const points = this.currentRepPoints.length > 0
      ? [...this.currentRepPoints]
      : this.liveWave.slice(-15);

    const startMs = this.repStartMs ?? (points[0]?.tMs ?? tMs - 1200);
    const durationMs = Math.max(250, Math.round(tMs - startMs));
    const eccentricMs = this.peakReachMs
      ? Math.max(120, Math.round(this.peakReachMs - startMs))
      : Math.round(durationMs * 0.55);
    const concentricMs = Math.max(120, durationMs - eccentricMs);

    const vals = points.map((p) => p.primaryValue);
    const minMetric = vals.length ? Math.min(...vals) : 0;
    const maxMetric = vals.length ? Math.max(...vals) : 0;

    const avgSym = this.currentRepSymmetries.length
      ? Math.round(
          this.currentRepSymmetries.reduce((a, b) => a + b, 0) / this.currentRepSymmetries.length,
        )
      : 92;

    const avgJitter = this.currentRepJitters.length
      ? Number(
          (
            this.currentRepJitters.reduce((a, b) => a + b, 0) / this.currentRepJitters.length
          ).toFixed(2),
        )
      : 0.12;

    const telemetry: RepTelemetry = {
      repIndex,
      isStandard,
      minMetric: Number(minMetric.toFixed(1)),
      maxMetric: Number(maxMetric.toFixed(1)),
      eccentricMs,
      concentricMs,
      durationMs,
      stabilityJitterDeg: avgJitter,
      symmetryScore: avgSym,
      failedCheckIds: [...new Set(failedCheckIds)],
      failedTags: [...new Set(failedTags)],
      points,
    };

    this.reps.push(telemetry);
    this.repStartMs = null;
    this.peakReachMs = null;
    this.currentRepPoints = [];
    this.currentRepSymmetries = [];
    this.currentRepJitters = [];
    return telemetry;
  }

  getLiveWave(): TelemetryPoint[] {
    return this.liveWave;
  }

  getReps(): RepTelemetry[] {
    return this.reps;
  }

  computeRadar(config: ExerciseConfig, currentJitter: number): RadarScores {
    const avgSym = this.allSymmetries.length
      ? Math.round(this.allSymmetries.reduce((a, b) => a + b, 0) / this.allSymmetries.length)
      : 90;

    // Stability maps low jitter (~0.08) -> 98, higher jitter (~3.0) -> 60
    const stability = Math.round(
      Math.max(52, Math.min(99, 99 - currentJitter * (config.primaryMetricId === 'lineOffset' ? 220 : 8))),
    );

    if (config.kind === 'hold') {
      const ratio = this.holdFrameCount > 0 ? this.holdStandardFrameCount / this.holdFrameCount : 1;
      const accuracy = Math.round(ratio * 100);
      const depth = Math.round(Math.min(100, 60 + ratio * 40));
      const tempo = Math.round(Math.min(100, 75 + ratio * 23));
      const overall = Math.round(
        depth * 0.2 + stability * 0.3 + avgSym * 0.15 + tempo * 0.1 + accuracy * 0.25,
      );
      return { depth, stability, symmetry: avgSym, tempo, accuracy, overall };
    }

    if (this.reps.length === 0) {
      return {
        depth: 0,
        stability,
        symmetry: avgSym,
        tempo: 0,
        accuracy: 0,
        overall: 0,
      };
    }

    const standardCount = this.reps.filter((r) => r.isStandard).length;
    const accuracy = Math.round((standardCount / this.reps.length) * 100);

    // Depth score: ratio of reps without reach-check failures
    const reachCheckIds = new Set(config.checks.filter((c) => c.mode === 'reach').map((c) => c.id));
    const depthHits = this.reps.filter(
      (r) => !r.failedCheckIds.some((id) => reachCheckIds.has(id)),
    ).length;
    const depth = Math.round(45 + (depthHits / this.reps.length) * 55);

    // Tempo score: rewards controlled reps (900ms - 4500ms, or 400ms - 1800ms for jumping jack)
    const idealMinMs = config.id === 'jumping_jack' ? 350 : 900;
    const idealMaxMs = config.id === 'jumping_jack' ? 1600 : 4500;
    const tempoHits = this.reps.filter(
      (r) => r.durationMs >= idealMinMs && r.durationMs <= idealMaxMs,
    ).length;
    const tempo = Math.round(62 + (tempoHits / this.reps.length) * 36);

    const overall = Math.round(
      depth * 0.25 + stability * 0.2 + avgSym * 0.15 + tempo * 0.15 + accuracy * 0.25,
    );

    return { depth, stability, symmetry: avgSym, tempo, accuracy, overall };
  }
}
