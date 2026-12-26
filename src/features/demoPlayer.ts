import { LM, type Landmark, type PoseLandmarks } from '@/types/pose';
import type { ExerciseId } from '@/types/exercise';

interface LimbPoseSpec {
  nose: [number, number];
  lShoulder: [number, number];
  rShoulder: [number, number];
  lElbow: [number, number];
  rElbow: [number, number];
  lWrist: [number, number];
  rWrist: [number, number];
  lHip: [number, number];
  rHip: [number, number];
  lKnee: [number, number];
  rKnee: [number, number];
  lAnkle: [number, number];
  rAnkle: [number, number];
}

function pt(x: number, y: number, z = 0, vis = 0.96): Landmark {
  return { x, y, z, visibility: vis, presence: vis };
}

function build33(spec: LimbPoseSpec): PoseLandmarks {
  const arr: PoseLandmarks = Array.from({ length: 33 }, () => pt(spec.nose[0], spec.nose[1], 0, 0.9));
  arr[LM.NOSE] = pt(spec.nose[0], spec.nose[1]);
  arr[LM.LEFT_EAR] = pt(spec.nose[0] - 0.015, spec.nose[1] - 0.005);
  arr[LM.RIGHT_EAR] = pt(spec.nose[0] + 0.015, spec.nose[1] - 0.005);

  arr[LM.LEFT_SHOULDER] = pt(spec.lShoulder[0], spec.lShoulder[1]);
  arr[LM.RIGHT_SHOULDER] = pt(spec.rShoulder[0], spec.rShoulder[1]);
  arr[LM.LEFT_ELBOW] = pt(spec.lElbow[0], spec.lElbow[1]);
  arr[LM.RIGHT_ELBOW] = pt(spec.rElbow[0], spec.rElbow[1]);
  arr[LM.LEFT_WRIST] = pt(spec.lWrist[0], spec.lWrist[1]);
  arr[LM.RIGHT_WRIST] = pt(spec.rWrist[0], spec.rWrist[1]);

  arr[LM.LEFT_HIP] = pt(spec.lHip[0], spec.lHip[1]);
  arr[LM.RIGHT_HIP] = pt(spec.rHip[0], spec.rHip[1]);
  arr[LM.LEFT_KNEE] = pt(spec.lKnee[0], spec.lKnee[1]);
  arr[LM.RIGHT_KNEE] = pt(spec.rKnee[0], spec.rKnee[1]);
  arr[LM.LEFT_ANKLE] = pt(spec.lAnkle[0], spec.lAnkle[1]);
  arr[LM.RIGHT_ANKLE] = pt(spec.rAnkle[0], spec.rAnkle[1]);

  // Heels & toes derived from ankles for clean foot rendering
  arr[LM.LEFT_HEEL] = pt(spec.lAnkle[0] - 0.018, spec.lAnkle[1] + 0.018);
  arr[LM.RIGHT_HEEL] = pt(spec.rAnkle[0] - 0.018, spec.rAnkle[1] + 0.018);
  arr[LM.LEFT_FOOT_INDEX] = pt(spec.lAnkle[0] + 0.042, spec.lAnkle[1] + 0.02);
  arr[LM.RIGHT_FOOT_INDEX] = pt(spec.rAnkle[0] + 0.042, spec.rAnkle[1] + 0.02);

  return arr;
}

/** Helper to build side-view symmetrical pose where right side sits subtly offset behind left */
function sidePose(p: {
  nose: [number, number];
  shoulder: [number, number];
  elbow: [number, number];
  wrist: [number, number];
  hip: [number, number];
  knee: [number, number];
  ankle: [number, number];
}): PoseLandmarks {
  const dx = 0.012;
  const dy = 0.005;
  return build33({
    nose: p.nose,
    lShoulder: p.shoulder,
    rShoulder: [p.shoulder[0] + dx, p.shoulder[1] + dy],
    lElbow: p.elbow,
    rElbow: [p.elbow[0] + dx, p.elbow[1] + dy],
    lWrist: p.wrist,
    rWrist: [p.wrist[0] + dx, p.wrist[1] + dy],
    lHip: p.hip,
    rHip: [p.hip[0] + dx, p.hip[1] + dy],
    lKnee: p.knee,
    rKnee: [p.knee[0] + dx, p.knee[1] + dy],
    lAnkle: p.ankle,
    rAnkle: [p.ankle[0] + dx, p.ankle[1] + dy],
  });
}

function lerpPose(a: PoseLandmarks, b: PoseLandmarks, t: number): PoseLandmarks {
  const clamped = Math.max(0, Math.min(1, t));
  // Smooth ease-in-out cubic for natural human movement velocity
  const e = clamped < 0.5 ? 2 * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
  return a.map((la, i) => {
    const lb = b[i];
    return {
      x: la.x + (lb.x - la.x) * e,
      y: la.y + (lb.y - la.y) * e,
      z: la.z + (lb.z - la.z) * e,
      visibility: la.visibility,
      presence: la.presence,
    };
  });
}

export interface ExerciseDemoPack {
  rest: PoseLandmarks;
  good: PoseLandmarks;
  bad: PoseLandmarks;
  badLabel: string;
}

const DEMO_PACKS: Record<ExerciseId, ExerciseDemoPack> = {
  squat: {
    // Standing: knee ~175 deg
    rest: sidePose({
      nose: [0.51, 0.14],
      shoulder: [0.49, 0.24],
      elbow: [0.54, 0.36],
      wrist: [0.60, 0.34],
      hip: [0.49, 0.49],
      knee: [0.50, 0.67],
      ankle: [0.49, 0.85],
    }),
    // Standard deep squat: knee ~88 deg, shin lean ~25 deg, torso lean ~33 deg
    good: sidePose({
      nose: [0.55, 0.30],
      shoulder: [0.48, 0.40],
      elbow: [0.59, 0.46],
      wrist: [0.68, 0.43],
      hip: [0.38, 0.63],
      knee: [0.57, 0.65],
      ankle: [0.49, 0.85],
    }),
    // Shallow squat: knee ~128 deg (fails squat_depth <= 110)
    bad: sidePose({
      nose: [0.55, 0.21],
      shoulder: [0.50, 0.31],
      elbow: [0.58, 0.41],
      wrist: [0.65, 0.39],
      hip: [0.43, 0.54],
      knee: [0.55, 0.67],
      ankle: [0.49, 0.85],
    }),
    badLabel: '错误示范：浅蹲（膝角约 128°，未达标）',
  },

  deadlift: {
    // Top lockout: knee ~174 deg, hip ~174 deg
    rest: sidePose({
      nose: [0.52, 0.14],
      shoulder: [0.49, 0.24],
      elbow: [0.51, 0.39],
      wrist: [0.52, 0.53],
      hip: [0.49, 0.49],
      knee: [0.50, 0.68],
      ankle: [0.49, 0.85],
    }),
    // Good hinge setup: hip ~112 deg, knee ~135 deg, torsoLean ~58 deg
    good: sidePose({
      nose: [0.62, 0.30],
      shoulder: [0.56, 0.38],
      elbow: [0.55, 0.54],
      wrist: [0.54, 0.68],
      hip: [0.38, 0.53],
      knee: [0.52, 0.68],
      ankle: [0.49, 0.85],
    }),
    // Bad deadlift: torso nearly horizontal ~85 deg (fails deadlift_back <= 78)
    bad: sidePose({
      nose: [0.68, 0.43],
      shoulder: [0.61, 0.47],
      elbow: [0.59, 0.61],
      wrist: [0.56, 0.74],
      hip: [0.36, 0.49],
      knee: [0.49, 0.67],
      ankle: [0.49, 0.85],
    }),
    badLabel: '错误示范：背部过度水平/弓背风险',
  },

  pushup: {
    // High plank top: elbow ~172 deg, straight hipSag ~0.01
    rest: sidePose({
      nose: [0.23, 0.45],
      shoulder: [0.29, 0.50],
      elbow: [0.28, 0.67],
      wrist: [0.28, 0.84],
      hip: [0.53, 0.66],
      knee: [0.67, 0.75],
      ankle: [0.80, 0.83],
    }),
    // Good bottom: elbow ~80 deg, hipSag ~0.01
    good: sidePose({
      nose: [0.22, 0.64],
      shoulder: [0.28, 0.69],
      elbow: [0.38, 0.70],
      wrist: [0.29, 0.84],
      hip: [0.54, 0.76],
      knee: [0.67, 0.79],
      ankle: [0.80, 0.83],
    }),
    // Bad pushup: sagging hips (hipSag ~ +0.14 > 0.07) + shallow elbow ~108 deg
    bad: sidePose({
      nose: [0.22, 0.57],
      shoulder: [0.29, 0.61],
      elbow: [0.36, 0.70],
      wrist: [0.29, 0.84],
      hip: [0.53, 0.81],
      knee: [0.67, 0.82],
      ankle: [0.80, 0.83],
    }),
    badLabel: '错误示范：核心塌腰 + 下放不足',
  },

  plank: {
    // Good plank (for plank rest === good)
    rest: sidePose({
      nose: [0.20, 0.58],
      shoulder: [0.27, 0.63],
      elbow: [0.26, 0.81],
      wrist: [0.16, 0.83],
      hip: [0.53, 0.72],
      knee: [0.67, 0.77],
      ankle: [0.81, 0.82],
    }),
    // Standard plank with realistic side-perspective slight bend (~164 deg, lineOffset ~0.04)
    good: sidePose({
      nose: [0.20, 0.58],
      shoulder: [0.27, 0.63],
      elbow: [0.26, 0.81],
      wrist: [0.16, 0.83],
      hip: [0.53, 0.73],
      knee: [0.67, 0.77],
      ankle: [0.81, 0.82],
    }),
    // True hip sag: lineOffset ~ +0.22 (clearly fails ±0.16 -> red alert & stops timer)
    bad: sidePose({
      nose: [0.20, 0.55],
      shoulder: [0.27, 0.60],
      elbow: [0.26, 0.81],
      wrist: [0.16, 0.83],
      hip: [0.53, 0.83],
      knee: [0.67, 0.83],
      ankle: [0.81, 0.82],
    }),
    badLabel: '错误示范：核心失守塌腰（lineOffset +0.22，停表报警）',
  },

  glute_bridge: {
    // Lying rest: hip ~122 deg, knee ~85 deg
    rest: sidePose({
      nose: [0.20, 0.76],
      shoulder: [0.28, 0.81],
      elbow: [0.40, 0.82],
      wrist: [0.52, 0.83],
      hip: [0.50, 0.82],
      knee: [0.66, 0.64],
      ankle: [0.74, 0.83],
    }),
    // Good top bridge: hip ~174 deg, knee ~86 deg
    good: sidePose({
      nose: [0.20, 0.77],
      shoulder: [0.28, 0.81],
      elbow: [0.40, 0.82],
      wrist: [0.52, 0.83],
      hip: [0.48, 0.67],
      knee: [0.66, 0.57],
      ankle: [0.74, 0.83],
    }),
    // Bad bridge: insufficient lift (hip ~142 deg < 160) & feet too far out (knee ~124 deg > 115)
    bad: sidePose({
      nose: [0.20, 0.77],
      shoulder: [0.28, 0.81],
      elbow: [0.40, 0.82],
      wrist: [0.52, 0.83],
      hip: [0.49, 0.775],
      knee: [0.67, 0.66],
      ankle: [0.90, 0.83],
    }),
    badLabel: '错误示范：顶髋未到位且脚站距过远',
  },

  lunge: {
    // Split stance standing: both knees ~165 deg
    rest: build33({
      nose: [0.50, 0.14],
      lShoulder: [0.49, 0.24],
      rShoulder: [0.51, 0.24],
      lElbow: [0.47, 0.37],
      rElbow: [0.53, 0.37],
      lWrist: [0.48, 0.48],
      rWrist: [0.52, 0.48],
      lHip: [0.49, 0.49],
      rHip: [0.51, 0.49],
      lKnee: [0.57, 0.67],
      rKnee: [0.42, 0.67],
      lAnkle: [0.63, 0.85],
      rAnkle: [0.34, 0.85],
    }),
    // Good lunge bottom: textbook 90° front knee (higher y=0.64) and 90° back knee (lower y=0.81)
    good: build33({
      nose: [0.50, 0.27],
      lShoulder: [0.49, 0.37],
      rShoulder: [0.51, 0.37],
      lElbow: [0.47, 0.49],
      rElbow: [0.53, 0.49],
      lWrist: [0.49, 0.58],
      rWrist: [0.51, 0.58],
      lHip: [0.48, 0.64],
      rHip: [0.50, 0.64],
      lKnee: [0.65, 0.64],
      rKnee: [0.48, 0.81],
      lAnkle: [0.65, 0.85],
      rAnkle: [0.30, 0.83],
    }),
    // Shallow lunge: front knee ~126 deg, back knee ~142 deg
    bad: build33({
      nose: [0.56, 0.20],
      lShoulder: [0.53, 0.30],
      rShoulder: [0.55, 0.30],
      lElbow: [0.51, 0.43],
      rElbow: [0.55, 0.43],
      lWrist: [0.52, 0.53],
      rWrist: [0.54, 0.53],
      lHip: [0.47, 0.54],
      rHip: [0.49, 0.54],
      lKnee: [0.61, 0.66],
      rKnee: [0.41, 0.72],
      lAnkle: [0.65, 0.85],
      rAnkle: [0.30, 0.85],
    }),
    badLabel: '错误示范：弓步浅蹲 + 后腿直蹬未下沉',
  },

  jumping_jack: {
    // Closed: feet together (ratio ~0.55), arms down (wristLift ~ -1.3)
    rest: build33({
      nose: [0.50, 0.16],
      lShoulder: [0.42, 0.26],
      rShoulder: [0.58, 0.26],
      lElbow: [0.39, 0.40],
      rElbow: [0.61, 0.40],
      lWrist: [0.39, 0.53],
      rWrist: [0.61, 0.53],
      lHip: [0.45, 0.51],
      rHip: [0.55, 0.51],
      lKnee: [0.45, 0.68],
      rKnee: [0.55, 0.68],
      lAnkle: [0.46, 0.85],
      rAnkle: [0.54, 0.85],
    }),
    // Open standard: ankles wide (ratio ~1.88 >= 1.35), arms overhead (wristLift ~ +0.88 >= 0.45)
    good: build33({
      nose: [0.50, 0.15],
      lShoulder: [0.42, 0.25],
      rShoulder: [0.58, 0.25],
      lElbow: [0.34, 0.16],
      rElbow: [0.66, 0.16],
      lWrist: [0.44, 0.08],
      rWrist: [0.56, 0.08],
      lHip: [0.45, 0.50],
      rHip: [0.55, 0.50],
      lKnee: [0.40, 0.68],
      rKnee: [0.60, 0.68],
      lAnkle: [0.35, 0.85],
      rAnkle: [0.65, 0.85],
    }),
    // Bad open: narrow legs (ratio ~1.12 < 1.35) & lazy arms (wristLift ~ +0.05 < 0.45)
    bad: build33({
      nose: [0.50, 0.16],
      lShoulder: [0.42, 0.27],
      rShoulder: [0.58, 0.25],
      lElbow: [0.34, 0.27],
      rElbow: [0.66, 0.25],
      lWrist: [0.28, 0.25],
      rWrist: [0.72, 0.24],
      lHip: [0.45, 0.50],
      rHip: [0.55, 0.50],
      lKnee: [0.43, 0.68],
      rKnee: [0.57, 0.68],
      lAnkle: [0.41, 0.85],
      rAnkle: [0.59, 0.85],
    }),
    badLabel: '错误示范：跳开幅度偏小且举臂高度不足',
  },

  crunch: {
    // Lying rest: shoulderLift ~6 deg, feet planted (footLiftDelta ~0.0)
    rest: sidePose({
      nose: [0.20, 0.76],
      shoulder: [0.28, 0.80],
      elbow: [0.22, 0.72],
      wrist: [0.20, 0.75],
      hip: [0.52, 0.82],
      knee: [0.66, 0.63],
      ankle: [0.78, 0.82],
    }),
    // Good crunch peak: shoulderLift ~42 deg >= 32, feet planted on floor
    good: sidePose({
      nose: [0.30, 0.55],
      shoulder: [0.35, 0.66],
      elbow: [0.38, 0.58],
      wrist: [0.31, 0.57],
      hip: [0.52, 0.82],
      knee: [0.66, 0.63],
      ankle: [0.78, 0.82],
    }),
    // Bad crunch: shallow lift (~22 deg) + feet kicked up off floor (footLiftDelta ~0.26 > 0.10)
    bad: sidePose({
      nose: [0.24, 0.68],
      shoulder: [0.30, 0.73],
      elbow: [0.31, 0.66],
      wrist: [0.26, 0.68],
      hip: [0.52, 0.82],
      knee: [0.65, 0.60],
      ankle: [0.77, 0.74],
    }),
    badLabel: '错误示范：卷起不足且抬脚甩腿借力',
  },
};

export const DYNAMIC_DEMO_DURATION_MS = 6000;

export function getDemoPack(exerciseId: ExerciseId): ExerciseDemoPack {
  return DEMO_PACKS[exerciseId];
}

/**
 * Samples a 6-second keyframe-interpolated pose sequence that drives the REAL PoseEngine:
 * - Rep exercises:
 *   0.0s - 2.0s: Rep 1 Standard (1/1)
 *   2.0s - 4.0s: Rep 2 Faulty Form (1/2 -> red highlight + attribution tag)
 *   4.0s - 6.0s: Rep 3 Corrected Standard (2/3)
 * - Hold exercise (Plank):
 *   0.0s - 2.0s: Standard Hold (timer running green)
 *   2.0s - 4.0s: Hip Sag Fault (red alert, timer pauses)
 *   4.0s - 6.0s: Corrected Standard Hold (timer resumes green)
 */
export function sampleDynamicDemoPose(
  exerciseId: ExerciseId,
  elapsedMs: number,
): { landmarks: PoseLandmarks; stageCaption: string } {
  const pack = DEMO_PACKS[exerciseId];
  const t = Math.max(0, Math.min(DYNAMIC_DEMO_DURATION_MS, elapsedMs));

  if (exerciseId === 'plank') {
    if (t < 1800) {
      return { landmarks: pack.good, stageCaption: '0–2s 标准平板支撑（实时绿灯走表）' };
    }
    if (t < 2200) {
      return {
        landmarks: lerpPose(pack.good, pack.bad, (t - 1800) / 400),
        stageCaption: '2s 核心松懈开始塌腰...',
      };
    }
    if (t < 3800) {
      return {
        landmarks: pack.bad,
        stageCaption: '2–4s 塌腰标红报警（计时自动暂停）',
      };
    }
    if (t < 4200) {
      return {
        landmarks: lerpPose(pack.bad, pack.good, (t - 3800) / 400),
        stageCaption: '4s 收紧核心纠正姿态...',
      };
    }
    return {
      landmarks: pack.good,
      stageCaption: '4–6s 恢复标准直线（绿灯继续计秒）',
    };
  }

  // Rep-based 3-cycle 6s showcase
  const cycleMs = 2000;
  const cycleIndex = Math.min(2, Math.floor(t / cycleMs));
  const localT = (t - cycleIndex * cycleMs) / cycleMs; // 0..1

  const target = cycleIndex === 1 ? pack.bad : pack.good;
  const caption =
    cycleIndex === 0
      ? '第 1 次：标准动作达标（计次 1/1）'
      : cycleIndex === 1
        ? `第 2 次：${pack.badLabel.replace('错误示范：', '')}（标红不加标准分 1/2）`
        : '第 3 次：即时纠正达标（计次 2/3）';

  // 0.00-0.12 rest, 0.12-0.46 descend to target, 0.46-0.58 hold peak, 0.58-0.90 return to rest, 0.90-1.0 rest
  if (localT < 0.12) {
    return { landmarks: pack.rest, stageCaption: caption };
  }
  if (localT < 0.46) {
    return {
      landmarks: lerpPose(pack.rest, target, (localT - 0.12) / 0.34),
      stageCaption: caption,
    };
  }
  if (localT < 0.58) {
    return { landmarks: target, stageCaption: caption };
  }
  if (localT < 0.90) {
    return {
      landmarks: lerpPose(target, pack.rest, (localT - 0.58) / 0.32),
      stageCaption: caption,
    };
  }
  return { landmarks: pack.rest, stageCaption: caption };
}
