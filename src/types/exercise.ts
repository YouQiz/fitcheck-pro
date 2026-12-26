export type ExerciseCategory = 'lower' | 'upper' | 'core' | 'cardio';

export type ExerciseId =
  | 'squat'
  | 'deadlift'
  | 'pushup'
  | 'plank'
  | 'glute_bridge'
  | 'lunge'
  | 'jumping_jack'
  | 'crunch';

export type ExerciseKind = 'rep' | 'hold';
export type DifficultyLevel = 'beginner' | 'standard' | 'strict';
export type ConditionOp = '<=' | '>=' | '<' | '>' | 'abs<=';
export type CheckMode = 'reach' | 'hold' | 'warn';
export type ViewOrientation = 'side' | 'front';

export interface Condition {
  metric: string;
  op: ConditionOp;
  value: number;
  /** Offset applied per difficulty step: beginner (+1) relaxes, strict (-1) tightens */
  difficultyDelta?: number;
}

export interface MetricDefinition {
  id: string;
  label: string;
  unit: '°' | 'ratio' | 'offset';
  min: number;
  max: number;
  idealMin?: number;
  idealMax?: number;
  description: string;
}

export interface PhaseRule {
  id: string;
  label: string;
  /** All conditions must hold (AND) */
  enter?: Condition[];
  /** At least one condition must hold (OR) - e.g. deadlift start fallback when plate occludes knee */
  enterAny?: Condition[];
}

export interface FormCheck {
  id: string;
  label: string;
  mode: CheckMode;
  condition: Condition;
  errorBonePairs: [number, number][];
  feedbackText: string;
  attributionTag: string;
}

export interface ExerciseConfig {
  id: ExerciseId;
  name: string;
  enName: string;
  category: ExerciseCategory;
  kind: ExerciseKind;
  view: ViewOrientation;
  viewHint: string;
  primaryMuscles: string[];
  isBigMuscleGroup: boolean;
  description: string;
  primaryMetricId: string;
  secondaryMetricId?: string;
  /** Metrics computed by geometry engine for this exercise */
  metrics: MetricDefinition[];
  /** Key landmark indices required to avoid occlusion freeze */
  requiredLandmarks: number[];
  /** Ordered phase definitions; first is rest/start, last is peak/bottom */
  phases: PhaseRule[];
  /** Phase IDs representing peak/work region (triggers rep reach checks & telemetry) */
  peakPhaseIds: string[];
  /** Phase IDs representing start/top return region (completes a rep after visiting peak) */
  returnPhaseIds: string[];
  /** Consecutive frames needed to confirm phase transition in live mode */
  dwellFrames: number;
  /** Minimum ms between counted reps (e.g. 250ms for jumping jack) */
  repDebounceMs?: number;
  /** Target hold duration in seconds for isometric exercises */
  holdTargetSec?: number;
  checks: FormCheck[];
}

export interface WorkoutPlan {
  id: string;
  name: string;
  subtitle: string;
  tag: string;
  steps: Array<{
    exerciseId: ExerciseId;
    targetReps?: number;
    targetHoldSec?: number;
  }>;
}
