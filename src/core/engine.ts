import { EXERCISES, formatConditionTarget, resolveThreshold } from '@/config/exercises';
import { LM, type InferenceMode, type PoseLandmarks } from '@/types/pose';
import type {
  Condition,
  DifficultyLevel,
  ExerciseConfig,
  ExerciseId,
  PhaseRule,
} from '@/types/exercise';
import type { CheckEvaluation, FrameAnalysis } from '@/types/session';
import type { RepTelemetry } from '@/types/telemetry';
import { PoseOneEuroFilter } from './filter';
import { extractExerciseMetrics } from './geometry';
import { PoseStabilizer } from './stabilize';
import { TelemetryCollector } from './telemetry';

function evaluateCondition(
  condition: Condition,
  metrics: Record<string, number | null>,
  difficulty: DifficultyLevel,
): boolean | null {
  const value = metrics[condition.metric];
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const threshold = resolveThreshold(condition, difficulty);

  switch (condition.op) {
    case '<=':
      return value <= threshold;
    case '>=':
      return value >= threshold;
    case '<':
      return value < threshold;
    case '>':
      return value > threshold;
    case 'abs<=':
      return Math.abs(value) <= threshold;
  }
}

function matchPhase(
  rule: PhaseRule,
  metrics: Record<string, number | null>,
  difficulty: DifficultyLevel,
): boolean {
  if (rule.enter && rule.enter.length > 0) {
    return rule.enter.every((c) => evaluateCondition(c, metrics, difficulty) === true);
  }
  if (rule.enterAny && rule.enterAny.length > 0) {
    return rule.enterAny.some((c) => evaluateCondition(c, metrics, difficulty) === true);
  }
  return false;
}

function mapBonePairsForSide(
  pairs: [number, number][],
  activeSide: 'left' | 'right' | 'both',
  exerciseId: ExerciseId,
): [number, number][] {
  if (activeSide !== 'right' || exerciseId === 'jumping_jack') {
    return pairs;
  }
  // For lunge, config uses LEFT for front leg and RIGHT for back leg; flip if right leg is front
  if (exerciseId === 'lunge') {
    return pairs.map(([a, b]) => [
      a >= LM.LEFT_SHOULDER ? (a % 2 === 1 ? a + 1 : a - 1) : a,
      b >= LM.LEFT_SHOULDER ? (b % 2 === 1 ? b + 1 : b - 1) : b,
    ]);
  }
  // For single-side views, shift left indices (odd >= 11) to right (+1)
  return pairs.map(([a, b]) => [
    a >= LM.LEFT_SHOULDER && a % 2 === 1 ? a + 1 : a,
    b >= LM.LEFT_SHOULDER && b % 2 === 1 ? b + 1 : b,
  ]);
}

export class PoseEngine {
  private exerciseId: ExerciseId;
  private difficulty: DifficultyLevel;
  private mode: InferenceMode = 'LIVE';

  private readonly stabilizer = new PoseStabilizer();
  private readonly filter = new PoseOneEuroFilter();
  private readonly telemetry = new TelemetryCollector();

  // State machine variables
  private currentPhaseId: string;
  private candidatePhaseId: string | null = null;
  private candidateFrames = 0;

  private inActiveRep = false;
  private activeRepFrames = 0;
  private reachSatisfiedIds = new Set<string>();
  private holdFailedIds = new Set<string>();
  private warnTriggeredIds = new Set<string>();

  private totalReps = 0;
  private standardReps = 0;
  private lastRepCompletedMs = -Infinity;

  private holdSec = 0;
  private standardHoldSec = 0;
  private lastTimestampMs: number | null = null;

  // Attribution counters across the whole session (including hold exercises)
  private attributionCounts = new Map<string, number>();
  private lastAttributionLogMs = new Map<string, number>();

  constructor(exerciseId: ExerciseId = 'squat', difficulty: DifficultyLevel = 'standard') {
    this.exerciseId = exerciseId;
    this.difficulty = difficulty;
    this.currentPhaseId = EXERCISES[exerciseId].phases[0].id;
  }

  getConfig(): ExerciseConfig {
    return EXERCISES[this.exerciseId];
  }

  setExercise(exerciseId: ExerciseId): void {
    this.exerciseId = exerciseId;
    this.reset();
  }

  setDifficulty(difficulty: DifficultyLevel): void {
    this.difficulty = difficulty;
  }

  setMode(mode: InferenceMode): void {
    if (this.mode !== mode) {
      this.mode = mode;
      this.filter.reset();
      this.stabilizer.reset();
    }
  }

  reset(): void {
    this.stabilizer.reset();
    this.filter.reset();
    this.telemetry.reset();

    const config = this.getConfig();
    this.currentPhaseId = config.phases[0].id;
    this.candidatePhaseId = null;
    this.candidateFrames = 0;
    this.inActiveRep = false;
    this.activeRepFrames = 0;
    this.reachSatisfiedIds.clear();
    this.holdFailedIds.clear();
    this.warnTriggeredIds.clear();
    this.totalReps = 0;
    this.standardReps = 0;
    this.lastRepCompletedMs = -Infinity;
    this.holdSec = 0;
    this.standardHoldSec = 0;
    this.lastTimestampMs = null;
    this.attributionCounts.clear();
    this.lastAttributionLogMs.clear();
  }

  getTopAttributionTags(): Array<{ tag: string; count: number }> {
    return [...this.attributionCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([tag, count]) => ({ tag, count }));
  }

  private recordAttribution(tag: string, timestampMs: number, minIntervalMs = 0): void {
    if (minIntervalMs > 0) {
      const last = this.lastAttributionLogMs.get(tag) ?? -Infinity;
      if (timestampMs - last < minIntervalMs) return;
      this.lastAttributionLogMs.set(tag, timestampMs);
    }
    this.attributionCounts.set(tag, (this.attributionCounts.get(tag) ?? 0) + 1);
  }

  process(allPoses: PoseLandmarks[], timestampMs: number): FrameAnalysis {
    const config = this.getConfig();
    const stab = this.stabilizer.stabilize(
      allPoses,
      config.requiredLandmarks,
      config.view === 'side',
    );

    const dtSec =
      this.lastTimestampMs !== null && timestampMs > this.lastTimestampMs
        ? Math.min(0.25, (timestampMs - this.lastTimestampMs) / 1000)
        : 0;
    this.lastTimestampMs = timestampMs;

    // Handle frozen / occluded frame cleanly without outputting bogus pass/fail
    if (stab.frozen || !stab.landmarks) {
      return {
        timestampMs,
        exerciseId: this.exerciseId,
        landmarks: stab.landmarks,
        activeSide: config.view === 'front' ? 'both' : 'left',
        phaseId: this.currentPhaseId,
        phaseLabel: stab.landmarks ? '遮挡冻结' : '等待入镜',
        metrics: Object.fromEntries(config.metrics.map((m) => [m.id, null])),
        checks: config.checks.map((c) => {
          const metricDef = config.metrics.find((m) => m.id === c.condition.metric);
          return {
            id: c.id,
            label: c.label,
            mode: c.mode,
            status: 'frozen',
            currentValue: null,
            targetText: formatConditionTarget(c.condition, this.difficulty, metricDef?.unit ?? '°'),
            feedbackText: c.feedbackText,
            attributionTag: c.attributionTag,
            errorBonePairs: [],
          };
        }),
        errorBonePairs: [],
        occludedBonePairs: stab.occludedBonePairs,
        frozen: true,
        freezeReason: stab.freezeReason,
        subjectBox: stab.subjectBox,
        detectedPersonCount: stab.detectedPersonCount,
        totalReps: this.totalReps,
        standardReps: this.standardReps,
        holdSec: Number(this.holdSec.toFixed(1)),
        standardHoldSec: Number(this.standardHoldSec.toFixed(1)),
        isHoldingStandard: false,
        symmetryScore: 0,
        stabilityJitterDeg: 0,
        liveWave: this.telemetry.getLiveWave(),
        repTelemetries: this.telemetry.getReps(),
        radar: this.telemetry.computeRadar(config, 0),
        activeAlertText: stab.freezeReason,
        activeAlertSeverity: 'warn',
        justCompletedRep: null,
      };
    }

    // Apply One Euro filter ONLY in LIVE mode (IMAGE is deterministic; VIDEO skips double-smoothing)
    const activeLandmarks =
      this.mode === 'LIVE' ? this.filter.filter(stab.landmarks, timestampMs) : stab.landmarks;

    const geom = extractExerciseMetrics(this.exerciseId, activeLandmarks);

    // Extra anti-hallucination guard ("arm-as-leg" in cropped half-body videos)
    if (geom.armAsLegSuspected && config.category === 'lower') {
      return {
        timestampMs,
        exerciseId: this.exerciseId,
        landmarks: activeLandmarks,
        activeSide: geom.activeSide,
        phaseId: this.currentPhaseId,
        phaseLabel: '半身裁剪冻结',
        metrics: Object.fromEntries(config.metrics.map((m) => [m.id, null])),
        checks: config.checks.map((c) => {
          const metricDef = config.metrics.find((m) => m.id === c.condition.metric);
          return {
            id: c.id,
            label: c.label,
            mode: c.mode,
            status: 'frozen',
            currentValue: null,
            targetText: formatConditionTarget(c.condition, this.difficulty, metricDef?.unit ?? '°'),
            feedbackText: c.feedbackText,
            attributionTag: c.attributionTag,
            errorBonePairs: [],
          };
        }),
        errorBonePairs: [],
        occludedBonePairs: stab.occludedBonePairs,
        frozen: true,
        freezeReason: '检测到下肢出画或手臂误判风险，已自动冻结角度防漂移',
        subjectBox: stab.subjectBox,
        detectedPersonCount: stab.detectedPersonCount,
        totalReps: this.totalReps,
        standardReps: this.standardReps,
        holdSec: Number(this.holdSec.toFixed(1)),
        standardHoldSec: Number(this.standardHoldSec.toFixed(1)),
        isHoldingStandard: false,
        symmetryScore: geom.symmetryScore,
        stabilityJitterDeg: 0,
        liveWave: this.telemetry.getLiveWave(),
        repTelemetries: this.telemetry.getReps(),
        radar: this.telemetry.computeRadar(config, 0),
        activeAlertText: '下肢未完整入画，已冻结数值',
        activeAlertSeverity: 'warn',
        justCompletedRep: null,
      };
    }

    // Determine matched phase from declarative config
    let matchedPhase = config.phases.find((p) => matchPhase(p, geom.metrics, this.difficulty));
    if (!matchedPhase) {
      matchedPhase = config.phases.find((p) => p.id === this.currentPhaseId) ?? config.phases[0];
    }

    // Phase dwell debounce: IMAGE=1, VIDEO=1 (prevents missing valleys on low-fps uploads), LIVE=config.dwellFrames
    const requiredDwell = this.mode === 'LIVE' ? config.dwellFrames : 1;
    if (matchedPhase.id === this.currentPhaseId) {
      this.candidatePhaseId = null;
      this.candidateFrames = 0;
    } else if (this.candidatePhaseId === matchedPhase.id) {
      this.candidateFrames++;
      if (this.candidateFrames >= requiredDwell) {
        this.currentPhaseId = matchedPhase.id;
        this.candidatePhaseId = null;
        this.candidateFrames = 0;
      }
    } else {
      this.candidatePhaseId = matchedPhase.id;
      this.candidateFrames = 1;
      if (requiredDwell <= 1) {
        this.currentPhaseId = matchedPhase.id;
        this.candidatePhaseId = null;
        this.candidateFrames = 0;
      }
    }

    const activePhaseObj =
      config.phases.find((p) => p.id === this.currentPhaseId) ?? config.phases[0];
    const isPeakPhase = config.peakPhaseIds.includes(this.currentPhaseId);
    const isReturnPhase = config.returnPhaseIds.includes(this.currentPhaseId);

    // Evaluate all declarative checks on this frame
    const errorBoneSet = new Map<string, [number, number]>();
    const checkEvals: CheckEvaluation[] = [];
    let anyHoldFailedNow = false;
    let anyWarnNow = false;
    let urgentErrorText: string | null = null;
    let urgentWarnText: string | null = null;

    for (const check of config.checks) {
      const metricDef = config.metrics.find((m) => m.id === check.condition.metric);
      const val = geom.metrics[check.condition.metric] ?? null;
      const passedNow = evaluateCondition(check.condition, geom.metrics, this.difficulty);
      const targetText = formatConditionTarget(
        check.condition,
        this.difficulty,
        metricDef?.unit ?? '°',
      );
      const mappedBones = mapBonePairsForSide(check.errorBonePairs, geom.activeSide, this.exerciseId);

      let status: CheckEvaluation['status'] = 'pending';

      if (this.mode === 'IMAGE') {
        // Single-frame deterministic evaluation
        if (passedNow === null) {
          status = 'frozen';
        } else if (passedNow) {
          status = 'pass';
        } else {
          status = check.mode === 'warn' ? 'warn' : 'fail';
        }
      } else if (check.mode === 'reach') {
        if (passedNow === true) {
          this.reachSatisfiedIds.add(check.id);
          status = 'pass';
        } else if (this.reachSatisfiedIds.has(check.id)) {
          status = 'pass';
        } else if (this.inActiveRep && this.activeRepFrames > 4) {
          status = isPeakPhase ? 'fail' : 'pending';
        } else {
          status = 'pending';
        }
      } else if (check.mode === 'hold') {
        if (passedNow === true) {
          status = 'pass';
        } else if (passedNow === false) {
          status = 'fail';
          anyHoldFailedNow = true;
          if (this.inActiveRep || config.kind === 'hold') {
            this.holdFailedIds.add(check.id);
          }
        }
      } else {
        // warn mode
        if (passedNow === true) {
          status = 'pass';
        } else if (passedNow === false) {
          status = 'warn';
          anyWarnNow = true;
          if (this.inActiveRep) this.warnTriggeredIds.add(check.id);
        }
      }

      if (status === 'fail') {
        for (const pair of mappedBones) {
          errorBoneSet.set(`${pair[0]}-${pair[1]}`, pair);
        }
        if (!urgentErrorText) urgentErrorText = check.feedbackText;
      } else if (status === 'warn' && !urgentWarnText) {
        urgentWarnText = check.feedbackText;
      }

      checkEvals.push({
        id: check.id,
        label: check.label,
        mode: check.mode,
        status,
        currentValue: val !== null ? Number(val.toFixed(metricDef?.unit === '°' ? 1 : 3)) : null,
        targetText,
        feedbackText: check.feedbackText,
        attributionTag: check.attributionTag,
        errorBonePairs: status === 'fail' ? mappedBones : [],
      });
    }

    // Track rep state machine OR isometric hold stopwatch
    let justCompletedRep: RepTelemetry | null = null;
    let isHoldingStandard = false;

    const primaryVal = geom.metrics[config.primaryMetricId] ?? 0;
    const secondaryVal = config.secondaryMetricId
      ? (geom.metrics[config.secondaryMetricId] ?? undefined)
      : undefined;

    if (config.kind === 'hold') {
      isHoldingStandard = !anyHoldFailedNow;
      if (this.mode !== 'IMAGE') {
        this.holdSec += dtSec;
        if (isHoldingStandard) {
          this.standardHoldSec += dtSec;
        } else {
          for (const c of checkEvals) {
            if (c.status === 'fail') {
              this.recordAttribution(c.attributionTag, timestampMs, 1500);
            }
          }
        }
      }
    } else if (this.mode !== 'IMAGE') {
      if (!isReturnPhase) {
        if (!this.inActiveRep) {
          this.inActiveRep = true;
          this.activeRepFrames = 0;
          this.reachSatisfiedIds.clear();
          this.holdFailedIds.clear();
          this.warnTriggeredIds.clear();
        }
        this.activeRepFrames++;
        // Re-check reach on entry frame
        for (const c of config.checks) {
          if (c.mode === 'reach' && evaluateCondition(c.condition, geom.metrics, this.difficulty) === true) {
            this.reachSatisfiedIds.add(c.id);
          }
          if (c.mode === 'hold' && evaluateCondition(c.condition, geom.metrics, this.difficulty) === false) {
            this.holdFailedIds.add(c.id);
          }
        }
      } else if (this.inActiveRep) {
        const debounceMs = config.repDebounceMs ?? 280;
        const minFrames = this.mode === 'VIDEO' ? 1 : 2;
        if (
          this.activeRepFrames >= minFrames &&
          timestampMs - this.lastRepCompletedMs >= debounceMs
        ) {
          const failedIds: string[] = [];
          const failedTags: string[] = [];

          for (const c of config.checks) {
            if (c.mode === 'reach' && !this.reachSatisfiedIds.has(c.id)) {
              failedIds.push(c.id);
              failedTags.push(c.attributionTag);
            } else if (c.mode === 'hold' && this.holdFailedIds.has(c.id)) {
              failedIds.push(c.id);
              failedTags.push(c.attributionTag);
            }
          }

          const isStandard = failedIds.length === 0;
          this.totalReps++;
          if (isStandard) {
            this.standardReps++;
          } else {
            for (const tag of failedTags) {
              this.recordAttribution(tag, timestampMs);
            }
          }
          this.lastRepCompletedMs = timestampMs;
          justCompletedRep = this.telemetry.completeRep(
            this.totalReps,
            isStandard,
            failedIds,
            failedTags,
            timestampMs,
          );

          if (!isStandard) {
            const firstFail = config.checks.find((c) => failedIds.includes(c.id));
            if (firstFail) {
              urgentErrorText = firstFail.feedbackText;
              const mapped = mapBonePairsForSide(
                firstFail.errorBonePairs,
                geom.activeSide,
                this.exerciseId,
              );
              for (const pair of mapped) {
                errorBoneSet.set(`${pair[0]}-${pair[1]}`, pair);
              }
            }
          }
        }

        this.inActiveRep = false;
        this.activeRepFrames = 0;
        this.reachSatisfiedIds.clear();
        this.holdFailedIds.clear();
        this.warnTriggeredIds.clear();
      }
    }

    const jitter = this.telemetry.pushSample(
      timestampMs,
      primaryVal,
      secondaryVal,
      this.currentPhaseId,
      errorBoneSet.size > 0 || anyHoldFailedNow,
      geom.symmetryScore,
      this.inActiveRep,
      isPeakPhase,
      config.kind === 'hold',
      isHoldingStandard,
    );

    let activeAlertText: string | null = null;
    let activeAlertSeverity: FrameAnalysis['activeAlertSeverity'] = 'none';

    if (justCompletedRep) {
      if (justCompletedRep.isStandard) {
        activeAlertText = `第 ${justCompletedRep.repIndex} 次标准达标！保持节奏`;
        activeAlertSeverity = 'success';
      } else {
        activeAlertText = urgentErrorText ?? `第 ${justCompletedRep.repIndex} 次未达标：${justCompletedRep.failedTags[0] ?? '请调整动作'}`;
        activeAlertSeverity = 'error';
      }
    } else if (urgentErrorText) {
      activeAlertText = urgentErrorText;
      activeAlertSeverity = 'error';
    } else if (urgentWarnText && anyWarnNow) {
      activeAlertText = urgentWarnText;
      activeAlertSeverity = 'warn';
    } else if (this.mode === 'IMAGE' && checkEvals.every((c) => c.status === 'pass')) {
      activeAlertText = '标准姿态达标：各项生物力学指标处于安全区间';
      activeAlertSeverity = 'success';
    }

    return {
      timestampMs,
      exerciseId: this.exerciseId,
      landmarks: activeLandmarks,
      activeSide: geom.activeSide,
      phaseId: activePhaseObj.id,
      phaseLabel: activePhaseObj.label,
      metrics: geom.metrics,
      checks: checkEvals,
      errorBonePairs: [...errorBoneSet.values()],
      occludedBonePairs: stab.occludedBonePairs,
      frozen: false,
      freezeReason: null,
      subjectBox: stab.subjectBox,
      detectedPersonCount: stab.detectedPersonCount,
      totalReps: this.totalReps,
      standardReps: this.standardReps,
      holdSec: Number(this.holdSec.toFixed(1)),
      standardHoldSec: Number(this.standardHoldSec.toFixed(1)),
      isHoldingStandard,
      symmetryScore: geom.symmetryScore,
      stabilityJitterDeg: jitter,
      liveWave: this.telemetry.getLiveWave(),
      repTelemetries: this.telemetry.getReps(),
      radar: this.telemetry.computeRadar(config, jitter),
      activeAlertText,
      activeAlertSeverity,
      justCompletedRep,
    };
  }
}
