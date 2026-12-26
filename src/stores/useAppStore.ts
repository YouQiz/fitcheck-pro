import { create } from 'zustand';
import { DEFAULT_NUTRITION_PROFILE } from '@/features/nutrition';
import type {
  DifficultyLevel,
  ExerciseCategory,
  ExerciseId,
  WorkoutPlan,
} from '@/types/exercise';
import type { DelegateType } from '@/types/pose';
import type {
  FrameAnalysis,
  InputSourceMode,
  NutritionProfile,
  SessionRecord,
} from '@/types/session';

const SESSIONS_KEY = 'fitcheck.pro.sessions.v1';
const PROFILE_KEY = 'fitcheck.pro.nutrition.v1';

function loadSessions(): SessionRecord[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSessions(list: SessionRecord[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

function loadProfile(): NutritionProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_NUTRITION_PROFILE;
    return { ...DEFAULT_NUTRITION_PROFILE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_NUTRITION_PROFILE;
  }
}

function saveProfile(profile: NutritionProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota issues
  }
}

export interface ActiveWorkoutState {
  plan: WorkoutPlan;
  stepIndex: number;
  completedRecords: SessionRecord[];
  finished: boolean;
}

interface AppState {
  exerciseId: ExerciseId;
  categoryFilter: 'all' | ExerciseCategory;
  difficulty: DifficultyLevel;
  sourceMode: InputSourceMode;
  mirrored: boolean;
  facingMode: 'user' | 'environment';
  voiceEnabled: boolean;
  showRulesInspector: boolean;

  detectorReady: boolean;
  detectorLoading: boolean;
  detectorDelegate: DelegateType | null;
  detectorError: string | null;

  analysis: FrameAnalysis | null;
  demoStageCaption: string | null;

  sessions: SessionRecord[];
  lastDeletedSession: SessionRecord | null;
  inspectedSessionId: string | null;

  activeWorkout: ActiveWorkoutState | null;
  nutritionProfile: NutritionProfile;

  // Actions
  setExerciseId: (id: ExerciseId) => void;
  setCategoryFilter: (cat: 'all' | ExerciseCategory) => void;
  setDifficulty: (d: DifficultyLevel) => void;
  setSourceMode: (mode: InputSourceMode) => void;
  toggleMirrored: () => void;
  toggleFacingMode: () => void;
  toggleVoiceEnabled: () => void;
  toggleRulesInspector: () => void;

  setDetectorState: (patch: {
    ready?: boolean;
    loading?: boolean;
    delegate?: DelegateType | null;
    error?: string | null;
  }) => void;

  setAnalysis: (analysis: FrameAnalysis | null, demoCaption?: string | null) => void;

  addSession: (record: SessionRecord) => void;
  deleteSession: (id: string) => void;
  undoDeleteSession: () => void;
  setInspectedSessionId: (id: string | null) => void;

  startWorkoutPlan: (plan: WorkoutPlan) => void;
  advanceWorkoutStep: (completedRecord?: SessionRecord) => void;
  exitWorkoutPlan: () => void;

  updateNutritionProfile: (patch: Partial<NutritionProfile>) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  exerciseId: 'squat',
  categoryFilter: 'all',
  difficulty: 'standard',
  sourceMode: 'idle',
  mirrored: true,
  facingMode: 'user',
  voiceEnabled: true,
  showRulesInspector: false,

  detectorReady: false,
  detectorLoading: false,
  detectorDelegate: null,
  detectorError: null,

  analysis: null,
  demoStageCaption: null,

  sessions: typeof window !== 'undefined' ? loadSessions() : [],
  lastDeletedSession: null,
  inspectedSessionId: null,

  activeWorkout: null,
  nutritionProfile: typeof window !== 'undefined' ? loadProfile() : DEFAULT_NUTRITION_PROFILE,

  setExerciseId: (exerciseId) => set({ exerciseId, analysis: null, demoStageCaption: null }),
  setCategoryFilter: (categoryFilter) => set({ categoryFilter }),
  setDifficulty: (difficulty) => set({ difficulty }),
  setSourceMode: (sourceMode) => set({ sourceMode }),
  toggleMirrored: () => set((s) => ({ mirrored: !s.mirrored })),
  toggleFacingMode: () =>
    set((s) => ({
      facingMode: s.facingMode === 'user' ? 'environment' : 'user',
      mirrored: s.facingMode !== 'user', // Auto-unmirror rear camera, mirror front camera
    })),
  toggleVoiceEnabled: () => set((s) => ({ voiceEnabled: !s.voiceEnabled })),
  toggleRulesInspector: () => set((s) => ({ showRulesInspector: !s.showRulesInspector })),

  setDetectorState: (patch) =>
    set((s) => ({
      detectorReady: patch.ready ?? s.detectorReady,
      detectorLoading: patch.loading ?? s.detectorLoading,
      detectorDelegate: patch.delegate !== undefined ? patch.delegate : s.detectorDelegate,
      detectorError: patch.error !== undefined ? patch.error : s.detectorError,
    })),

  setAnalysis: (analysis, demoCaption) =>
    set((s) => ({
      analysis,
      demoStageCaption: demoCaption !== undefined ? demoCaption : s.demoStageCaption,
    })),

  addSession: (record) => {
    const next = [record, ...get().sessions].slice(0, 50);
    saveSessions(next);
    set({ sessions: next, inspectedSessionId: record.id });
  },

  deleteSession: (id) => {
    const target = get().sessions.find((s) => s.id === id) ?? null;
    const next = get().sessions.filter((s) => s.id !== id);
    saveSessions(next);
    set((s) => ({
      sessions: next,
      lastDeletedSession: target,
      inspectedSessionId: s.inspectedSessionId === id ? (next[0]?.id ?? null) : s.inspectedSessionId,
    }));
  },

  undoDeleteSession: () => {
    const deleted = get().lastDeletedSession;
    if (!deleted) return;
    const next = [deleted, ...get().sessions].sort((a, b) => b.createdAt - a.createdAt);
    saveSessions(next);
    set({ sessions: next, lastDeletedSession: null, inspectedSessionId: deleted.id });
  },

  setInspectedSessionId: (inspectedSessionId) => set({ inspectedSessionId }),

  startWorkoutPlan: (plan) =>
    set({
      activeWorkout: {
        plan,
        stepIndex: 0,
        completedRecords: [],
        finished: false,
      },
      exerciseId: plan.steps[0].exerciseId,
      analysis: null,
    }),

  advanceWorkoutStep: (completedRecord) => {
    const aw = get().activeWorkout;
    if (!aw) return;
    const nextCompleted = completedRecord
      ? [...aw.completedRecords, completedRecord]
      : aw.completedRecords;
    const nextIndex = aw.stepIndex + 1;
    if (nextIndex >= aw.plan.steps.length) {
      set({
        activeWorkout: {
          ...aw,
          completedRecords: nextCompleted,
          finished: true,
        },
      });
    } else {
      set({
        activeWorkout: {
          ...aw,
          stepIndex: nextIndex,
          completedRecords: nextCompleted,
        },
        exerciseId: aw.plan.steps[nextIndex].exerciseId,
        analysis: null,
      });
    }
  },

  exitWorkoutPlan: () => set({ activeWorkout: null }),

  updateNutritionProfile: (patch) => {
    const next = { ...get().nutritionProfile, ...patch };
    saveProfile(next);
    set({ nutritionProfile: next });
  },
}));
