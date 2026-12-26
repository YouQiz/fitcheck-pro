import type { DifficultyLevel, ExerciseId } from './exercise';
import type { BoundingBox, PoseLandmarks } from './pose';
import type { RadarScores, RepTelemetry, TelemetryPoint } from './telemetry';

export type CheckStatus = 'pass' | 'fail' | 'warn' | 'pending' | 'frozen';

export interface CheckEvaluation {
  id: string;
  label: string;
  mode: 'reach' | 'hold' | 'warn';
  status: CheckStatus;
  currentValue: number | null;
  targetText: string;
  feedbackText: string;
  attributionTag: string;
  errorBonePairs: [number, number][];
}

export interface FrameAnalysis {
  timestampMs: number;
  exerciseId: ExerciseId;
  landmarks: PoseLandmarks | null;
  activeSide: 'left' | 'right' | 'both';
  phaseId: string;
  phaseLabel: string;
  metrics: Record<string, number | null>;
  checks: CheckEvaluation[];
  errorBonePairs: [number, number][];
  occludedBonePairs: [number, number][];
  frozen: boolean;
  freezeReason: string | null;
  subjectBox: BoundingBox | null;
  detectedPersonCount: number;
  /** Rep / hold counters */
  totalReps: number;
  standardReps: number;
  holdSec: number;
  standardHoldSec: number;
  isHoldingStandard: boolean;
  /** Quality & telemetry */
  symmetryScore: number;
  stabilityJitterDeg: number;
  liveWave: TelemetryPoint[];
  repTelemetries: RepTelemetry[];
  radar: RadarScores;
  /** Most urgent spoken/banner prompt on this frame */
  activeAlertText: string | null;
  activeAlertSeverity: 'none' | 'warn' | 'error' | 'success';
  /** New rep completed on this exact frame */
  justCompletedRep: RepTelemetry | null;
}

export type InputSourceMode = 'idle' | 'camera' | 'photo' | 'video' | 'demo_good' | 'demo_bad' | 'demo_dynamic';

export interface SessionRecord {
  id: string;
  createdAt: number;
  exerciseId: ExerciseId;
  exerciseName: string;
  kind: 'rep' | 'hold';
  difficulty: DifficultyLevel;
  sourceMode: InputSourceMode;
  totalReps: number;
  standardReps: number;
  holdSec: number;
  standardHoldSec: number;
  accuracy: number;
  primaryMuscles: string[];
  isBigMuscleGroup: boolean;
  topAttributionTags: Array<{ tag: string; count: number }>;
  radar: RadarScores;
  repTelemetries: RepTelemetry[];
}

export type FitnessGoal = 'cut' | 'maintain' | 'bulk';
export type Gender = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active';

export interface NutritionProfile {
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: FitnessGoal;
}

export interface MealFoodItem {
  name: string;
  grams: number;
  note?: string;
}

export interface MealPlan {
  id: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  name: string;
  ratioPercent: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  foods: MealFoodItem[];
}

export interface NutritionPlan {
  bmr: number;
  tdee: number;
  targetCalories: number;
  carbBoostPercent: number;
  trainedMusclesToday: string[];
  hasBigMuscleTrainingToday: boolean;
  proteinG: number;
  carbsG: number;
  fatG: number;
  meals: MealPlan[];
}
