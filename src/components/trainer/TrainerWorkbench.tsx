import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Code2,
  Dumbbell,
  FlipHorizontal2,
  Layers,
  PauseCircle,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  DIFFICULTY_META,
  EXERCISE_LIST,
  EXERCISES,
  formatConditionTarget,
} from '@/config/exercises';
import { LocalPoseDetector } from '@/core/detector';
import { PoseEngine } from '@/core/engine';
import { renderPoseFrame } from '@/core/renderer';
import {
  DYNAMIC_DEMO_DURATION_MS,
  getDemoPack,
  sampleDynamicDemoPose,
} from '@/features/demoPlayer';
import { voiceCoach } from '@/features/voiceCoach';
import { WORKOUT_PLANS } from '@/features/workoutPlans';
import { useAppStore } from '@/stores/useAppStore';
import type { DifficultyLevel, ExerciseCategory, ExerciseId } from '@/types/exercise';
import type { FrameAnalysis, InputSourceMode, SessionRecord } from '@/types/session';

declare global {
  interface Window {
    __FITCHECK_EVAL__?: {
      getLatestAnalysis: () => FrameAnalysis | null;
      getDetectorStatus: () => ReturnType<LocalPoseDetector['getStatus']>;
      initLocalDetector: (mode?: 'IMAGE' | 'VIDEO') => Promise<ReturnType<LocalPoseDetector['getStatus']>>;
      getSessions: () => SessionRecord[];
      getAttributionTags: () => Array<{ tag: string; count: number }>;
      triggerDemo: (kind: 'good' | 'bad' | 'dynamic') => void;
    };
  }
}

export interface TrainerWorkbenchHandle {
  triggerQuickDemo: (kind: 'good' | 'bad' | 'dynamic') => void;
}

const CATEGORIES: Array<'all' | ExerciseCategory> = ['all', 'lower', 'upper', 'core', 'cardio'];
const DIFFICULTIES: DifficultyLevel[] = ['beginner', 'standard', 'strict'];

export const TrainerWorkbench = forwardRef<TrainerWorkbenchHandle>(function TrainerWorkbench(
  _props,
  ref,
) {
  const exerciseId = useAppStore((s) => s.exerciseId);
  const categoryFilter = useAppStore((s) => s.categoryFilter);
  const difficulty = useAppStore((s) => s.difficulty);
  const sourceMode = useAppStore((s) => s.sourceMode);
  const mirrored = useAppStore((s) => s.mirrored);
  const facingMode = useAppStore((s) => s.facingMode);
  const showRulesInspector = useAppStore((s) => s.showRulesInspector);
  const analysis = useAppStore((s) => s.analysis);
  const demoStageCaption = useAppStore((s) => s.demoStageCaption);
  const activeWorkout = useAppStore((s) => s.activeWorkout);
  const detectorError = useAppStore((s) => s.detectorError);

  const setExerciseId = useAppStore((s) => s.setExerciseId);
  const setCategoryFilter = useAppStore((s) => s.setCategoryFilter);
  const setDifficulty = useAppStore((s) => s.setDifficulty);
  const setSourceMode = useAppStore((s) => s.setSourceMode);
  const toggleMirrored = useAppStore((s) => s.toggleMirrored);
  const toggleFacingMode = useAppStore((s) => s.toggleFacingMode);
  const toggleRulesInspector = useAppStore((s) => s.toggleRulesInspector);
  const setDetectorState = useAppStore((s) => s.setDetectorState);
  const setAnalysis = useAppStore((s) => s.setAnalysis);
  const addSession = useAppStore((s) => s.addSession);
  const startWorkoutPlan = useAppStore((s) => s.startWorkoutPlan);
  const advanceWorkoutStep = useAppStore((s) => s.advanceWorkoutStep);
  const exitWorkoutPlan = useAppStore((s) => s.exitWorkoutPlan);

  const [showPlanModal, setShowPlanModal] = useState(false);
  const [uploadMediaUrl, setUploadMediaUrl] = useState<string | null>(null);
  const [uploadMediaKind, setUploadMediaKind] = useState<'image' | 'video' | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Pure TS non-React high-FPS refs
  const engineRef = useRef<PoseEngine>(new PoseEngine(exerciseId, difficulty));
  const detectorRef = useRef<LocalPoseDetector>(new LocalPoseDetector());
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastUiPushRef = useRef<number>(0);
  const latestAnalysisRef = useRef<FrameAnalysis | null>(null);
  const sourceModeRef = useRef<InputSourceMode>(sourceMode);
  sourceModeRef.current = sourceMode;
  const mirroredRef = useRef<boolean>(mirrored);
  mirroredRef.current = mirrored;

  const config = EXERCISES[exerciseId];

  const filteredExercises = useMemo(
    () =>
      categoryFilter === 'all'
        ? EXERCISE_LIST
        : EXERCISE_LIST.filter((e) => e.category === categoryFilter),
    [categoryFilter],
  );

  const stopActiveLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setSavedToast(msg);
    window.setTimeout(() => setSavedToast(null), 3200);
  }, []);

  const buildSessionRecord = useCallback(
    (snap: FrameAnalysis, mode: InputSourceMode): SessionRecord => {
      const ex = EXERCISES[snap.exerciseId];
      const accuracy =
        ex.kind === 'hold'
          ? snap.holdSec > 0
            ? Math.round((snap.standardHoldSec / snap.holdSec) * 100)
            : 100
          : snap.totalReps > 0
            ? Math.round((snap.standardReps / snap.totalReps) * 100)
            : 0;

      return {
        id: `${snap.exerciseId}-${Date.now()}`,
        createdAt: Date.now(),
        exerciseId: snap.exerciseId,
        exerciseName: ex.name,
        kind: ex.kind,
        difficulty,
        sourceMode: mode,
        totalReps: snap.totalReps,
        standardReps: snap.standardReps,
        holdSec: snap.holdSec,
        standardHoldSec: snap.standardHoldSec,
        accuracy,
        primaryMuscles: ex.primaryMuscles,
        isBigMuscleGroup: ex.isBigMuscleGroup,
        topAttributionTags: engineRef.current.getTopAttributionTags(),
        radar: snap.radar,
        repTelemetries: snap.repTelemetries,
      };
    },
    [difficulty],
  );

  const saveCurrentSession = useCallback(
    (modeOverride?: InputSourceMode) => {
      const snap = latestAnalysisRef.current;
      if (!snap) return null;
      const ex = EXERCISES[snap.exerciseId];
      const hasWork =
        ex.kind === 'hold' ? snap.holdSec >= 1 : snap.totalReps >= 1;
      if (!hasWork) {
        showToast('尚无有效计次或保持时长，暂不保存');
        return null;
      }
      const record = buildSessionRecord(snap, modeOverride ?? sourceModeRef.current);
      addSession(record);
      showToast(`已保存「${ex.name}」训练记录并联动今日饮食配比`);
      return record;
    },
    [addSession, buildSessionRecord, showToast],
  );

  const ensureDetector = useCallback(
    async (mode: 'IMAGE' | 'VIDEO') => {
      const det = detectorRef.current;
      if (det.getStatus().ready) {
        await det.setRunningMode(mode);
        return true;
      }
      setDetectorState({ loading: true, error: null });
      const status = await det.init(mode);
      setDetectorState({
        ready: status.ready,
        loading: false,
        delegate: status.delegate,
        error: status.error,
      });
      return status.ready;
    },
    [setDetectorState],
  );

  const drawToCanvas = useCallback(
    (
      frame: FrameAnalysis,
      opts: { synthetic: boolean; banner?: string; mirrored?: boolean },
    ) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(320, Math.round(rect.width * dpr));
      const targetH = Math.max(240, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      renderPoseFrame(ctx, rect.width, rect.height, frame, {
        mirrored: Boolean(opts.mirrored),
        drawSyntheticBackdrop: opts.synthetic,
        demoBannerText: opts.banner,
      });
      ctx.restore();
    },
    [],
  );

  // Sync engine config & difficulty when changed
  useEffect(() => {
    engineRef.current.setDifficulty(difficulty);
  }, [difficulty]);

  useEffect(() => {
    stopActiveLoop();
    engineRef.current.setExercise(exerciseId);
    latestAnalysisRef.current = null;
    setSourceMode('idle');
    setUploadMediaUrl(null);
    setUploadMediaKind(null);
    setCameraError(null);

    // Automatically render standard demo preview on canvas so viewport is never blank!
    const pack = getDemoPack(exerciseId);
    engineRef.current.setMode('IMAGE');
    const preview = engineRef.current.process([pack.good], performance.now());
    latestAnalysisRef.current = preview;
    setAnalysis(preview, `预览：${EXERCISES[exerciseId].name} 标准姿态（点击工具栏即刻互动）`);
    window.requestAnimationFrame(() => {
      drawToCanvas(preview, {
        synthetic: true,
        banner: `STANDARD POSE PREVIEW · ${EXERCISES[exerciseId].enName.toUpperCase()}`,
      });
    });
  }, [exerciseId, drawToCanvas, setAnalysis, setSourceMode, stopActiveLoop]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopActiveLoop();
      voiceCoach.stop();
    };
  }, [stopActiveLoop]);

  // === DEMO MODE 1 & 2: Static Good / Bad Pose (Deterministic IMAGE mode) ===
  const runStaticDemo = useCallback(
    (kind: 'good' | 'bad') => {
      stopActiveLoop();
      setUploadMediaUrl(null);
      setUploadMediaKind(null);
      setCameraError(null);

      const exId = useAppStore.getState().exerciseId;
      const pack = getDemoPack(exId);
      engineRef.current.setExercise(exId);
      engineRef.current.setDifficulty(useAppStore.getState().difficulty);
      engineRef.current.setMode('IMAGE');

      const frame = engineRef.current.process(
        [kind === 'good' ? pack.good : pack.bad],
        performance.now(),
      );
      latestAnalysisRef.current = frame;
      const mode: InputSourceMode = kind === 'good' ? 'demo_good' : 'demo_bad';
      setSourceMode(mode);

      const caption =
        kind === 'good'
          ? `标准绿勾示范：${EXERCISES[exId].name} 各项指标全部达标`
          : pack.badLabel;
      setAnalysis(frame, caption);

      drawToCanvas(frame, {
        synthetic: true,
        banner:
          kind === 'good'
            ? `DEMO · STANDARD CHECK PASS (${EXERCISES[exId].enName.toUpperCase()})`
            : `DEMO · FAULT HIGHLIGHT (${EXERCISES[exId].enName.toUpperCase()})`,
      });

      if (kind === 'bad' && frame.activeAlertText) {
        voiceCoach.speak(frame.activeAlertText, 'immediate');
      } else if (kind === 'good') {
        voiceCoach.speak(`${EXERCISES[exId].name}标准示范，姿态达标`, 'immediate');
      }
    },
    [drawToCanvas, setAnalysis, setSourceMode, stopActiveLoop],
  );

  // === DEMO MODE 3: 6-Second Dynamic Keyframe Interpolation driving REAL PoseEngine ===
  const runDynamicDemo = useCallback(() => {
    stopActiveLoop();
    setUploadMediaUrl(null);
    setUploadMediaKind(null);
    setCameraError(null);

    const exId = useAppStore.getState().exerciseId;
    engineRef.current.setExercise(exId);
    engineRef.current.setDifficulty(useAppStore.getState().difficulty);
    engineRef.current.setMode('VIDEO'); // Deterministic frame-by-frame without filter lag
    setSourceMode('demo_dynamic');

    const startWall = performance.now();
    const STEP_MS = 33; // Fixed 30 FPS sub-stepping so low-FPS / throttled browsers never drop reps
    let simMs = 0;
    let lastSpokenRep = 0;
    let spokePlankFault = false;

    const tick = (now: number) => {
      const elapsed = Math.max(0, now - startWall);
      const targetMs = Math.min(elapsed, DYNAMIC_DEMO_DURATION_MS);

      let frame = latestAnalysisRef.current;
      let latestCaption = '';
      let completedInBatch = false;

      // Advance deterministic 30 FPS pose frames up to current wall time
      while (simMs <= targetMs) {
        const sample = sampleDynamicDemoPose(exId, simMs);
        latestCaption = sample.stageCaption;
        frame = engineRef.current.process([sample.landmarks], simMs);
        latestAnalysisRef.current = frame;

        if (frame.justCompletedRep && frame.justCompletedRep.repIndex > lastSpokenRep) {
          lastSpokenRep = frame.justCompletedRep.repIndex;
          completedInBatch = true;
          if (frame.justCompletedRep.isStandard) {
            voiceCoach.speak(`标准计次，${frame.standardReps}次`, 'milestone');
          } else if (frame.activeAlertText) {
            voiceCoach.speak(frame.activeAlertText, 'immediate');
          }
        } else if (
          exId === 'plank' &&
          !frame.isHoldingStandard &&
          !spokePlankFault &&
          simMs > 2100
        ) {
          spokePlankFault = true;
          if (frame.activeAlertText) voiceCoach.speak(frame.activeAlertText, 'immediate');
        }

        if (simMs === DYNAMIC_DEMO_DURATION_MS) break;
        simMs = Math.min(DYNAMIC_DEMO_DURATION_MS, simMs + STEP_MS);
        if (simMs > targetMs && targetMs < DYNAMIC_DEMO_DURATION_MS) break;
      }

      if (frame) {
        drawToCanvas(frame, {
          synthetic: true,
          banner: `6S LIVE STATE MACHINE DEMO · ${(targetMs / 1000).toFixed(1)}s / 6.0s`,
        });

        if (
          now - lastUiPushRef.current >= 80 ||
          completedInBatch ||
          targetMs >= DYNAMIC_DEMO_DURATION_MS
        ) {
          lastUiPushRef.current = now;
          setAnalysis(frame, latestCaption);
        }
      }

      if (targetMs < DYNAMIC_DEMO_DURATION_MS) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        if (frame) {
          setAnalysis(frame, '6 秒闭环演示完成！已自动生成波形、错误归因标签并联动下方饮食建议');
        }
        saveCurrentSession('demo_dynamic');
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [drawToCanvas, saveCurrentSession, setAnalysis, setSourceMode, stopActiveLoop]);

  useImperativeHandle(
    ref,
    () => ({
      triggerQuickDemo: (kind) => {
        document.getElementById('trainer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (kind === 'dynamic') runDynamicDemo();
        else runStaticDemo(kind);
      },
    }),
    [runDynamicDemo, runStaticDemo],
  );

  // Expose read-only regression evaluation bridge for Playwright automated sample benchmarking
  useEffect(() => {
    window.__FITCHECK_EVAL__ = {
      getLatestAnalysis: () => latestAnalysisRef.current,
      getDetectorStatus: () => detectorRef.current.getStatus(),
      initLocalDetector: async (mode = 'IMAGE') => {
        await ensureDetector(mode);
        return detectorRef.current.getStatus();
      },
      getSessions: () => useAppStore.getState().sessions,
      getAttributionTags: () => engineRef.current.getTopAttributionTags(),
      triggerDemo: (kind) => {
        if (kind === 'dynamic') runDynamicDemo();
        else runStaticDemo(kind);
      },
    };
    return () => {
      delete window.__FITCHECK_EVAL__;
    };
  }, [ensureDetector, runDynamicDemo, runStaticDemo]);

  // === LIVE CAMERA MODE ===
  const startCamera = useCallback(async () => {
    stopActiveLoop();
    setUploadMediaUrl(null);
    setUploadMediaKind(null);
    setCameraError(null);

    const ok = await ensureDetector('VIDEO');
    if (!ok) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode,
          width: { ideal: 960 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      engineRef.current.setExercise(useAppStore.getState().exerciseId);
      engineRef.current.setDifficulty(useAppStore.getState().difficulty);
      engineRef.current.setMode('LIVE');
      setSourceMode('camera');
      setAnalysis(null, '实时摄像头已开启 · 本地推理 0 数据上传');

      const loop = (now: number) => {
        if (!videoRef.current || videoRef.current.readyState < 2) {
          rafRef.current = requestAnimationFrame(loop);
          return;
        }
        const poses = detectorRef.current.detectVideoFrame(videoRef.current, now);
        const frame = engineRef.current.process(poses, now);
        latestAnalysisRef.current = frame;

        drawToCanvas(frame, {
          synthetic: false,
          mirrored: mirroredRef.current,
        });

        if (frame.justCompletedRep) {
          if (frame.justCompletedRep.isStandard) {
            voiceCoach.speak(`不错，标准第${frame.standardReps}次`, 'milestone');
          } else if (frame.activeAlertText) {
            voiceCoach.speak(frame.activeAlertText, 'correction');
          }
        } else if (frame.activeAlertSeverity === 'error' && frame.activeAlertText) {
          voiceCoach.speak(frame.activeAlertText, 'correction');
        }

        if (now - lastUiPushRef.current >= 95 || frame.justCompletedRep) {
          lastUiPushRef.current = now;
          setAnalysis(frame, null);
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '摄像头打开失败，请检查浏览器权限';
      setCameraError(msg);
      setSourceMode('idle');
    }
  }, [drawToCanvas, ensureDetector, facingMode, setAnalysis, setSourceMode, stopActiveLoop]);

  const stopCamera = useCallback(() => {
    saveCurrentSession('camera');
    stopActiveLoop();
    setSourceMode('idle');
  }, [saveCurrentSession, setSourceMode, stopActiveLoop]);

  // === UPLOAD PHOTO OR VIDEO ===
  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      stopActiveLoop();
      setCameraError(null);

      const url = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');

      if (isVideo) {
        const ok = await ensureDetector('VIDEO');
        if (!ok) return;

        setUploadMediaKind('video');
        setUploadMediaUrl(url);
        setSourceMode('video');

        engineRef.current.setExercise(useAppStore.getState().exerciseId);
        engineRef.current.setDifficulty(useAppStore.getState().difficulty);
        engineRef.current.setMode('VIDEO'); // Video mode: dwellFrames=1, no double smoothing

        window.setTimeout(async () => {
          const video = videoRef.current;
          if (!video) return;
          video.src = url;
          video.muted = true;
          video.playsInline = true;
          await video.play();

          let lastVideoTime = -1;
          const stepVideo = (now: number) => {
            if (!videoRef.current) return;
            if (videoRef.current.ended) {
              saveCurrentSession('video');
              setAnalysis(
                latestAnalysisRef.current,
                '本地视频逐帧状态机分析完成，已自动归档记录',
              );
              return;
            }
            if (
              videoRef.current.readyState >= 2 &&
              videoRef.current.currentTime !== lastVideoTime
            ) {
              lastVideoTime = videoRef.current.currentTime;
              const poses = detectorRef.current.detectVideoFrame(videoRef.current, now);
              const frame = engineRef.current.process(poses, now);
              latestAnalysisRef.current = frame;
              drawToCanvas(frame, { synthetic: false, mirrored: false });

              if (now - lastUiPushRef.current >= 90 || frame.justCompletedRep) {
                lastUiPushRef.current = now;
                setAnalysis(frame, `本地视频逐帧推理中 · ${videoRef.current.currentTime.toFixed(1)}s`);
              }
            }
            rafRef.current = requestAnimationFrame(stepVideo);
          };
          rafRef.current = requestAnimationFrame(stepVideo);
        }, 80);
      } else {
        const ok = await ensureDetector('IMAGE');
        if (!ok) return;

        setUploadMediaKind('image');
        setUploadMediaUrl(url);
        setSourceMode('photo');

        engineRef.current.setExercise(useAppStore.getState().exerciseId);
        engineRef.current.setDifficulty(useAppStore.getState().difficulty);
        engineRef.current.setMode('IMAGE'); // Deterministic single-frame IMAGE mode

        window.setTimeout(() => {
          const img = imgRef.current;
          if (!img) return;
          const runDetect = () => {
            const poses = detectorRef.current.detectImage(img);
            const frame = engineRef.current.process(poses, performance.now());
            latestAnalysisRef.current = frame;
            setAnalysis(frame, '本地静态照片单帧推理完成（IMAGE 确定性模式）');
            drawToCanvas(frame, { synthetic: false, mirrored: false });
          };
          if (img.complete) runDetect();
          else img.onload = runDetect;
        }, 80);
      }
    },
    [drawToCanvas, ensureDetector, saveCurrentSession, setAnalysis, setSourceMode, stopActiveLoop],
  );

  // Determine whether video+canvas wrapper should be CSS scaleX(-1) mirrored
  const applyMirrorCss = sourceMode === 'camera' && mirrored;

  const primaryMetricDef = config.metrics.find((m) => m.id === config.primaryMetricId);

  return (
    <section id="trainer" className="scroll-mt-28 space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs font-bold tracking-widest text-[#C6FF00] uppercase">
            01 · REALTIME POSE WORKBENCH
          </div>
          <h1 className="mt-1 text-xl font-extrabold text-white sm:text-2xl">
            实时 33 关键点 AI 动作纠错训练台
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            {config.viewHint} · 声明式几何状态机零硬编码驱动
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPlanModal(true)}
            className="flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-400/10 px-3 py-2 text-xs font-bold text-sky-300 transition hover:bg-sky-400/20"
          >
            <Layers className="h-3.5 w-3.5" />
            组合训练方案
          </button>

          <button
            type="button"
            onClick={toggleRulesInspector}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              showRulesInspector
                ? 'border-[#C6FF00]/50 bg-[#C6FF00]/15 text-[#C6FF00]'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            可解释规则透视
          </button>
        </div>
      </div>

      {/* Active Combo Workout Banner */}
      {activeWorkout && (
        <div className="hud-card-lime flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          {activeWorkout.finished ? (
            <div className="flex flex-1 flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-[#C6FF00]">
                  组合训练「{activeWorkout.plan.name}」全部完成！
                </div>
                <p className="text-xs text-slate-300">
                  已完成 {activeWorkout.completedRecords.length} 个动作记录，下方饮食建议已自动联动今日训练肌群。
                </p>
              </div>
              <button
                type="button"
                onClick={exitWorkoutPlan}
                className="rounded-lg bg-[#C6FF00] px-3 py-1.5 text-xs font-extrabold text-slate-950"
              >
                完成并关闭
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-md bg-[#C6FF00] px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                  {activeWorkout.plan.name}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {activeWorkout.plan.steps.map((st, i) => {
                    const ex = EXERCISES[st.exerciseId];
                    const isCur = i === activeWorkout.stepIndex;
                    const isDone = i < activeWorkout.stepIndex;
                    return (
                      <span
                        key={`${st.exerciseId}-${i}`}
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          isCur
                            ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/60'
                            : isDone
                              ? 'bg-emerald-500/15 text-emerald-300 line-through'
                              : 'bg-slate-900 text-slate-500'
                        }`}
                      >
                        {i + 1}.{ex.name}
                        {st.targetReps ? ` ${st.targetReps}次` : ` ${st.targetHoldSec}s`}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const rec = saveCurrentSession() ?? undefined;
                    advanceWorkoutStep(rec);
                  }}
                  className="rounded-lg bg-[#C6FF00] px-3 py-1.5 text-xs font-extrabold text-slate-950 transition hover:brightness-110"
                >
                  保存并进入下一动作 →
                </button>
                <button
                  type="button"
                  onClick={exitWorkoutPlan}
                  className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  退出组合
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Category & 8-Exercise Selector */}
      <div className="hud-card rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  categoryFilter === cat
                    ? 'bg-[#C6FF00] text-slate-950'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {/* 3-tier Difficulty Switcher */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
            {DIFFICULTIES.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setDifficulty(lvl)}
                title={DIFFICULTY_META[lvl].desc}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  difficulty === lvl
                    ? 'bg-sky-500/25 text-sky-300 ring-1 ring-sky-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {DIFFICULTY_META[lvl].label}
              </button>
            ))}
          </div>
        </div>

        {/* Exercise pills */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {filteredExercises.map((ex) => {
            const active = ex.id === exerciseId;
            return (
              <button
                key={ex.id}
                type="button"
                data-testid={`exercise-btn-${ex.id}`}
                onClick={() => setExerciseId(ex.id as ExerciseId)}
                className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6FF00] ${
                  active
                    ? 'border-[#C6FF00]/75 bg-[#C6FF00]/12 shadow-[0_0_16px_rgba(198,255,0,0.12)]'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className={`text-xs font-extrabold ${active ? 'text-[#C6FF00]' : 'text-white'}`}>
                    {ex.name}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {ex.kind === 'hold' ? '计秒' : '计次'}
                  </span>
                </div>
                <span className="mt-0.5 truncate text-[10px] text-slate-400">{ex.enName}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Sticky Workbench */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left: Viewport & Control Toolbar */}
        <div className="space-y-3 lg:col-span-7">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="btn-demo-good"
                onClick={() => runStaticDemo('good')}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  sourceMode === 'demo_good'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-emerald-500/50'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                示范照片
              </button>

              <button
                type="button"
                data-testid="btn-demo-bad"
                onClick={() => runStaticDemo('bad')}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  sourceMode === 'demo_bad'
                    ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-rose-500/50'
                }`}
              >
                <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
                错误示范
              </button>

              <button
                type="button"
                data-testid="btn-demo-dynamic"
                onClick={runDynamicDemo}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  sourceMode === 'demo_dynamic'
                    ? 'border-[#C6FF00] bg-[#C6FF00] text-slate-950'
                    : 'border-[#C6FF00]/50 bg-[#C6FF00]/15 text-[#C6FF00] hover:bg-[#C6FF00]/25'
                }`}
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                6 秒动态演示
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={fileInputRef}
                data-testid="file-upload-input"
                type="file"
                accept="image/*,video/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/50 hover:text-sky-300"
              >
                <Upload className="h-3.5 w-3.5" />
                照片/视频
              </button>

              {sourceMode === 'camera' ? (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="flex items-center gap-1.5 rounded-xl border border-rose-500/60 bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/30"
                >
                  <CameraOff className="h-3.5 w-3.5" />
                  停止并保存
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startCamera}
                  className="flex items-center gap-1.5 rounded-xl border border-sky-500/50 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-300 transition hover:bg-sky-500/25"
                >
                  <Camera className="h-3.5 w-3.5" />
                  开启摄像头
                </button>
              )}
            </div>
          </div>

          {/* Camera mirror/flip mini-controls when camera active */}
          {sourceMode === 'camera' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                <span>实时推理中（镜像视觉/几何已解耦）</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMirrored}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  {mirrored ? '镜像开' : '镜像关'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleFacingMode();
                    window.setTimeout(() => startCamera(), 80);
                  }}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  前后镜头
                </button>
                <button
                  type="button"
                  onClick={() => saveCurrentSession('camera')}
                  className="flex items-center gap-1 rounded-lg bg-[#C6FF00]/20 px-2.5 py-1 text-[11px] font-bold text-[#C6FF00] hover:bg-[#C6FF00]/30"
                >
                  <Save className="h-3.5 w-3.5" />
                  保存本组
                </button>
              </div>
            </div>
          )}

          {/* Main Video + Canvas Viewport */}
          <div className="hud-card hud-scanline relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#070B12]">
            {/* Shared mirror wrapper so <video> and <canvas> flip in lockstep */}
            <div
              className="relative h-full w-full"
              style={{
                transform: applyMirrorCss ? 'scaleX(-1)' : 'none',
              }}
            >
              <video
                ref={videoRef}
                playsInline
                muted
                className={`absolute inset-0 h-full w-full object-contain ${
                  sourceMode === 'camera' || uploadMediaKind === 'video' ? 'block' : 'hidden'
                }`}
              />
              {uploadMediaKind === 'image' && uploadMediaUrl && (
                <img
                  ref={imgRef}
                  src={uploadMediaUrl}
                  alt="上传训练姿态"
                  className="absolute inset-0 h-full w-full object-contain"
                />
              )}
              <canvas
                ref={canvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />
            </div>

            {/* Top-right Multi-person / Freeze Badges (outside mirror transform so never flipped!) */}
            <div className="pointer-events-none absolute top-3 right-3 flex flex-col items-end gap-1.5">
              {analysis && analysis.detectedPersonCount > 1 && (
                <span className="rounded-lg border border-sky-400/50 bg-slate-950/85 px-2.5 py-1 text-[11px] font-bold text-sky-300 backdrop-blur">
                  多目标过滤：已锁定最大主体 ({analysis.detectedPersonCount} 人)
                </span>
              )}
              {analysis?.frozen && (
                <span className="flex items-center gap-1 rounded-lg border border-amber-400/60 bg-amber-950/90 px-2.5 py-1 text-[11px] font-bold text-amber-200 backdrop-blur">
                  <PauseCircle className="h-3.5 w-3.5" />
                  质量门禁冻结
                </span>
              )}
            </div>

            {/* Bottom Alert / Stage Banner */}
            {(analysis?.activeAlertText || demoStageCaption || cameraError || detectorError) && (
              <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-col gap-1.5">
                {(cameraError || detectorError) && (
                  <div className="rounded-xl border border-rose-500/60 bg-rose-950/90 px-3 py-2 text-xs font-semibold text-rose-200 backdrop-blur">
                    {cameraError ?? detectorError}
                  </div>
                )}

                {analysis?.activeAlertText && (
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold backdrop-blur ${
                      analysis.activeAlertSeverity === 'error'
                        ? 'border-rose-500/70 bg-rose-950/90 text-rose-100'
                        : analysis.activeAlertSeverity === 'warn'
                          ? 'border-amber-500/70 bg-amber-950/90 text-amber-100'
                          : 'border-emerald-500/60 bg-emerald-950/85 text-emerald-100'
                    }`}
                  >
                    {analysis.activeAlertSeverity === 'error' ? (
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                    ) : analysis.activeAlertSeverity === 'warn' ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                    <span>{analysis.activeAlertText}</span>
                  </div>
                )}

                {demoStageCaption && (
                  <div className="flex items-center justify-between rounded-lg border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3 w-3 text-[#C6FF00]" />
                      {demoStageCaption}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {savedToast && (
            <div className="flex items-center gap-2 rounded-xl border border-[#C6FF00]/45 bg-[#C6FF00]/12 px-3.5 py-2 text-xs font-semibold text-[#C6FF00]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{savedToast}</span>
            </div>
          )}

          {/* Explainable Declarative Rules Inspector (Competition Differentiation!) */}
          {showRulesInspector && (
            <div className="hud-card rounded-2xl p-4 space-y-3 border-sky-500/30">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-sky-400" />
                  <h3 className="text-xs font-extrabold tracking-wider text-sky-300 uppercase">
                    声明式生物力学规则引擎透视（{config.id}.config · {DIFFICULTY_META[difficulty].label}）
                  </h3>
                </div>
                <span className="text-[11px] text-slate-400">零 if-else 硬编码 · 纯配置表驱动</span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-950/80 p-3 text-[11px] font-mono space-y-1">
                  <div className="font-sans font-bold text-slate-300">阶段状态机 (Phases)</div>
                  {config.phases.map((p) => {
                    const isCur = analysis?.phaseId === p.id;
                    const conds = p.enter ?? p.enterAny ?? [];
                    const logic = p.enterAny ? 'OR' : 'AND';
                    return (
                      <div
                        key={p.id}
                        className={`rounded px-2 py-1 ${
                          isCur ? 'bg-[#C6FF00]/15 text-[#C6FF00]' : 'text-slate-400'
                        }`}
                      >
                        {isCur ? '▶ ' : '· '}
                        {p.label}:{' '}
                        {conds.map((c) => `${c.metric} ${c.op} ${c.value}`).join(` ${logic} `)}
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl bg-slate-950/80 p-3 text-[11px] font-mono space-y-1">
                  <div className="font-sans font-bold text-slate-300">实时几何判据 (Checks)</div>
                  {config.checks.map((c) => {
                    const mDef = config.metrics.find((m) => m.id === c.condition.metric);
                    const cur = analysis?.metrics[c.condition.metric];
                    return (
                      <div key={c.id} className="text-slate-300">
                        <span className="text-sky-400">[{c.mode}]</span> {c.condition.metric}{' '}
                        {formatConditionTarget(c.condition, difficulty, mDef?.unit ?? '°')}{' '}
                        <span className="text-slate-500">
                          (当前:{' '}
                          {cur !== null && cur !== undefined
                            ? mDef?.unit === '°'
                              ? `${cur.toFixed(1)}°`
                              : cur.toFixed(3)
                            : '--'}
                          )
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Sticky Live HUD Telemetry Panel */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-5">
          {/* Primary Counter & Phase Card */}
          <div className="hud-card-lime rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Dumbbell className="h-4 w-4 text-[#C6FF00]" />
                  <span className="text-base font-extrabold text-white">{config.name}</span>
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                    {analysis?.phaseLabel ?? '待命'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{config.description}</p>
              </div>
            </div>

            {/* Big Telemetry Readout */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-center">
                <div className="text-[11px] text-slate-400">
                  {config.kind === 'hold' ? '标准计秒' : '标准 / 总计'}
                </div>
                <div className="mt-1 font-mono text-2xl font-extrabold text-[#C6FF00]">
                  {config.kind === 'hold'
                    ? `${(analysis?.standardHoldSec ?? 0).toFixed(1)}s`
                    : `${analysis?.standardReps ?? 0}/${analysis?.totalReps ?? 0}`}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-center">
                <div className="text-[11px] text-slate-400">左右对称度</div>
                <div className="mt-1 font-mono text-2xl font-extrabold text-sky-300">
                  {analysis && !analysis.frozen ? `${analysis.symmetryScore}` : '--'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-center">
                <div className="text-[11px] text-slate-400">滤波抖动</div>
                <div className="mt-1 font-mono text-xl font-extrabold text-white">
                  {analysis && !analysis.frozen
                    ? `${analysis.stabilityJitterDeg.toFixed(2)}${primaryMetricDef?.unit === '°' ? '°' : ''}`
                    : '--'}
                </div>
              </div>
            </div>

            {/* Live Biomechanical Metric Progress Bars */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-300">实时关节角度与偏移监测</div>
              {config.metrics.map((m) => {
                const rawVal = analysis?.metrics[m.id];
                const hasVal = rawVal !== null && rawVal !== undefined && !analysis?.frozen;
                const pct = hasVal
                  ? Math.max(0, Math.min(100, ((rawVal - m.min) / (m.max - m.min)) * 100))
                  : 0;

                const relatedCheck = analysis?.checks.find(
                  (c) => config.checks.find((cc) => cc.id === c.id)?.condition.metric === m.id,
                );
                const barColor =
                  relatedCheck?.status === 'fail'
                    ? 'bg-rose-500'
                    : relatedCheck?.status === 'warn'
                      ? 'bg-amber-400'
                      : 'bg-[#C6FF00]';

                return (
                  <div key={m.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{m.label}</span>
                      <span className="font-mono font-bold text-white">
                        {hasVal
                          ? m.unit === '°'
                            ? `${rawVal.toFixed(1)}°`
                            : `${rawVal >= 0 && m.unit === 'offset' ? '+' : ''}${rawVal.toFixed(2)}`
                          : '已冻结 / --'}
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      {m.idealMin !== undefined && m.idealMax !== undefined && (
                        <div
                          className="absolute top-0 bottom-0 bg-emerald-400/20"
                          style={{
                            left: `${Math.max(0, ((m.idealMin - m.min) / (m.max - m.min)) * 100)}%`,
                            width: `${Math.min(100, ((m.idealMax - m.idealMin) / (m.max - m.min)) * 100)}%`,
                          }}
                        />
                      )}
                      <div
                        className={`h-full rounded-full transition-all duration-100 ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Checklist Card */}
          <div className="hud-card rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-wider text-slate-300 uppercase">
                实时纠偏清单（reach / hold / warn）
              </h3>
              <span className="text-[11px] text-slate-500">
                主肌群：{config.primaryMuscles.slice(0, 2).join(' · ')}
              </span>
            </div>

            <div className="space-y-2">
              {(analysis?.checks ?? []).map((c) => {
                const styleMap = {
                  pass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200',
                  fail: 'border-rose-500/50 bg-rose-500/15 text-rose-200',
                  warn: 'border-amber-500/45 bg-amber-500/12 text-amber-200',
                  pending: 'border-slate-800 bg-slate-950/60 text-slate-300',
                  frozen: 'border-slate-700 bg-slate-900/70 text-slate-400',
                }[c.status];

                const badgeText = {
                  pass: '达标',
                  fail: '标红纠偏',
                  warn: '提示',
                  pending: '监测中',
                  frozen: '已冻结',
                }[c.status];

                return (
                  <div
                    key={c.id}
                    className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${styleMap}`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-bold">
                        <span>{c.label}</span>
                        <span className="rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px]">
                          目标 {c.targetText}
                        </span>
                      </div>
                      {(c.status === 'fail' || c.status === 'warn') && (
                        <p className="text-[11px] opacity-90">{c.feedbackText}</p>
                      )}
                    </div>
                    <span className="shrink-0 rounded-md bg-black/30 px-2 py-0.5 text-[11px] font-bold">
                      {badgeText}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Combo Workout Plan Modal */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="hud-card w-full max-w-lg rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-white">选择多动作组合训练</h3>
                <p className="text-xs text-slate-400">
                  按流程串联多个动作，练完自动汇总并触发大肌群营养碳水联动
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPlanModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {WORKOUT_PLANS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    startWorkoutPlan(p);
                    setShowPlanModal(false);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-left transition hover:border-[#C6FF00]/60 hover:bg-[#C6FF00]/5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-white">{p.name}</span>
                      <span className="rounded bg-[#C6FF00]/15 px-2 py-0.5 text-[10px] font-bold text-[#C6FF00]">
                        {p.tag}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{p.subtitle}</p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[#C6FF00] px-3 py-1.5 text-xs font-extrabold text-slate-950">
                    开始
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
});
