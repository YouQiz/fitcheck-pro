import { LM, type Landmark, type PoseLandmarks } from '@/types/pose';
import type { ExerciseId } from '@/types/exercise';
import { getVisibility } from './stabilize';

const RAD_TO_DEG = 180 / Math.PI;

export function angle3Points(a: Landmark, b: Landmark, c: Landmark): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);
  if (mag1 < 1e-5 || mag2 < 1e-5) return 180;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
  return Math.acos(cos) * RAD_TO_DEG;
}

/** Angle of segment (from -> to) relative to vertical up-down axis, in [0, 90] or [0, 180] */
export function angleFromVertical(top: Landmark, bottom: Landmark): number {
  const dx = Math.abs(top.x - bottom.x);
  const dy = Math.abs(bottom.y - top.y);
  if (dx < 1e-5 && dy < 1e-5) return 0;
  return Math.atan2(dx, dy) * RAD_TO_DEG;
}

/** Angle of segment (a -> b) relative to horizontal ground line, in [0, 90] */
export function angleFromHorizontal(a: Landmark, b: Landmark): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  if (dx < 1e-5 && dy < 1e-5) return 0;
  return Math.atan2(dy, dx) * RAD_TO_DEG;
}

/**
 * Signed perpendicular offset of hip relative to the shoulder->ankle line,
 * normalized by shoulder-ankle length.
 * Positive = hip droops downward (sagging / 塌腰, since screen +y points down).
 * Negative = hip lifts upward (piking / 撅臀).
 */
export function computeHipLineOffset(
  shoulder: Landmark,
  hip: Landmark,
  ankle: Landmark,
): number {
  const lx = ankle.x - shoulder.x;
  const ly = ankle.y - shoulder.y;
  const len = Math.hypot(lx, ly);
  if (len < 1e-4) return 0;

  // Interpolate expected Y on shoulder-ankle line at hip's projection parameter t
  const t = Math.max(0, Math.min(1, ((hip.x - shoulder.x) * lx + (hip.y - shoulder.y) * ly) / (len * len)));
  const projX = shoulder.x + t * lx;
  const projY = shoulder.y + t * ly;
  const perpDist = Math.hypot(hip.x - projX, hip.y - projY);

  // Sign: if hip.y > projY (lower on screen = closer to floor), it's positive sag
  const sign = hip.y >= projY ? 1 : -1;
  return (sign * perpDist) / len;
}

/**
 * Selects the cleaner body side for side-view exercises with an anti-"arm-as-leg"
 * hallucination guard (checks ankle visibility and rejects cases where the detected
 * ankle collapses unrealistically close to the wrist/shoulder).
 */
export function pickActiveSide(landmarks: PoseLandmarks): {
  side: 'left' | 'right';
  offset: 0 | 1;
  armAsLegSuspected: boolean;
} {
  const scoreSide = (offset: 0 | 1) => {
    const s = landmarks[LM.LEFT_SHOULDER + offset];
    const h = landmarks[LM.LEFT_HIP + offset];
    const k = landmarks[LM.LEFT_KNEE + offset];
    const a = landmarks[LM.LEFT_ANKLE + offset];
    const w = landmarks[LM.LEFT_WRIST + offset];

    const vis = getVisibility(s) + getVisibility(h) + getVisibility(k) + getVisibility(a);
    const ankleWristDist = Math.hypot(a.x - w.x, a.y - w.y);
    const hipAnkleDist = Math.hypot(a.x - h.x, a.y - h.y);
    const armAsLeg = hipAnkleDist < 0.08 || (ankleWristDist < 0.045 && a.y < k.y);
    return { vis: armAsLeg ? vis * 0.35 : vis, armAsLeg };
  };

  const left = scoreSide(0);
  const right = scoreSide(1);

  if (right.vis > left.vis) {
    return { side: 'right', offset: 1, armAsLegSuspected: right.armAsLeg };
  }
  return { side: 'left', offset: 0, armAsLegSuspected: left.armAsLeg };
}

/**
 * Compute bilateral symmetry score (0 - 100) from shoulder level, hip level,
 * and knee height/flexion parity.
 */
export function computeSymmetryScore(
  landmarks: PoseLandmarks,
  view: 'side' | 'front',
): number {
  const ls = landmarks[LM.LEFT_SHOULDER];
  const rs = landmarks[LM.RIGHT_SHOULDER];
  const lh = landmarks[LM.LEFT_HIP];
  const rh = landmarks[LM.RIGHT_HIP];

  const shoulderTilt = angleFromHorizontal(ls, rs);
  const hipTilt = angleFromHorizontal(lh, rh);

  if (view === 'front') {
    const lk = angle3Points(lh, landmarks[LM.LEFT_KNEE], landmarks[LM.LEFT_ANKLE]);
    const rk = angle3Points(rh, landmarks[LM.RIGHT_KNEE], landmarks[LM.RIGHT_ANKLE]);
    const kneeDiff = Math.abs(lk - rk);
    const penalty = shoulderTilt * 1.8 + hipTilt * 1.8 + kneeDiff * 0.6;
    return Math.round(Math.max(45, Math.min(100, 100 - penalty)));
  }

  // Side view: shoulders & hips overlap horizontally; small vertical drift shows balanced alignment
  const shoulderDy = Math.abs(ls.y - rs.y);
  const hipDy = Math.abs(lh.y - rh.y);
  const penalty = (shoulderDy + hipDy) * 160;
  return Math.round(Math.max(60, Math.min(100, 99 - penalty)));
}

export interface GeometryResult {
  metrics: Record<string, number | null>;
  activeSide: 'left' | 'right' | 'both';
  sideOffset: 0 | 1;
  symmetryScore: number;
  armAsLegSuspected: boolean;
}

export function extractExerciseMetrics(
  exerciseId: ExerciseId,
  landmarks: PoseLandmarks,
): GeometryResult {
  const picked = pickActiveSide(landmarks);
  const o = picked.offset;

  const shoulder = landmarks[LM.LEFT_SHOULDER + o];
  const elbow = landmarks[LM.LEFT_ELBOW + o];
  const wrist = landmarks[LM.LEFT_WRIST + o];
  const hip = landmarks[LM.LEFT_HIP + o];
  const knee = landmarks[LM.LEFT_KNEE + o];
  const ankle = landmarks[LM.LEFT_ANKLE + o];

  const kneeAngle = angle3Points(hip, knee, ankle);
  const hipAngle = angle3Points(shoulder, hip, knee);
  const elbowAngle = angle3Points(shoulder, elbow, wrist);
  const bodyLineAngle = angle3Points(shoulder, hip, ankle);
  const torsoLean = angleFromVertical(shoulder, hip);
  const shinLean = angleFromVertical(knee, ankle);
  const lineOffset = computeHipLineOffset(shoulder, hip, ankle);

  if (exerciseId === 'jumping_jack') {
    const ls = landmarks[LM.LEFT_SHOULDER];
    const rs = landmarks[LM.RIGHT_SHOULDER];
    const lw = landmarks[LM.LEFT_WRIST];
    const rw = landmarks[LM.RIGHT_WRIST];
    const la = landmarks[LM.LEFT_ANKLE];
    const ra = landmarks[LM.RIGHT_ANKLE];

    const shoulderWidth = Math.max(0.06, Math.hypot(ls.x - rs.x, ls.y - rs.y));
    const ankleDist = Math.hypot(la.x - ra.x, la.y - ra.y);
    const ankleShoulderRatio = ankleDist / shoulderWidth;

    const shoulderY = (ls.y + rs.y) * 0.5;
    const wristY = (lw.y + rw.y) * 0.5;
    // Positive when wrists rise above shoulders (smaller y on screen)
    const wristLiftRatio = (shoulderY - wristY) / shoulderWidth;
    const shoulderTiltDeg = angleFromHorizontal(ls, rs);

    return {
      metrics: {
        ankleShoulderRatio,
        wristLiftRatio,
        shoulderTiltDeg,
      },
      activeSide: 'both',
      sideOffset: 0,
      symmetryScore: computeSymmetryScore(landmarks, 'front'),
      armAsLegSuspected: false,
    };
  }

  if (exerciseId === 'lunge') {
    // Dynamic front/back leg selection by knee Y coordinate (minY = higher front knee, maxY = lower back knee)
    const lKnee = landmarks[LM.LEFT_KNEE];
    const rKnee = landmarks[LM.RIGHT_KNEE];
    const leftAngle = angle3Points(landmarks[LM.LEFT_HIP], lKnee, landmarks[LM.LEFT_ANKLE]);
    const rightAngle = angle3Points(landmarks[LM.RIGHT_HIP], rKnee, landmarks[LM.RIGHT_ANKLE]);

    // Front leg knee is visually higher (smaller Y) during the lunge descent
    const leftIsFront = lKnee.y <= rKnee.y;
    const frontKneeAngle = leftIsFront ? leftAngle : rightAngle;
    const backKneeAngle = leftIsFront ? rightAngle : leftAngle;

    return {
      metrics: {
        frontKneeAngle,
        backKneeAngle,
        torsoLean,
        hipAngle,
      },
      activeSide: leftIsFront ? 'left' : 'right',
      sideOffset: leftIsFront ? 0 : 1,
      symmetryScore: computeSymmetryScore(landmarks, 'side'),
      armAsLegSuspected: picked.armAsLegSuspected,
    };
  }

  if (exerciseId === 'crunch') {
    const shoulderLiftDeg = angleFromHorizontal(shoulder, hip);
    const torsoLen = Math.max(0.08, Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y));
    // Normalized vertical elevation of ankle above hip baseline (ground-level feet stay near 0)
    const footLiftDelta = (hip.y - ankle.y) / torsoLen;

    return {
      metrics: {
        shoulderLiftDeg,
        footLiftDelta,
        hipAngle,
      },
      activeSide: picked.side,
      sideOffset: o,
      symmetryScore: computeSymmetryScore(landmarks, 'side'),
      armAsLegSuspected: picked.armAsLegSuspected,
    };
  }

  return {
    metrics: {
      kneeAngle,
      hipAngle,
      elbowAngle,
      bodyLineAngle,
      torsoLean,
      shinLean,
      lineOffset,
      hipSag: lineOffset,
    },
    activeSide: picked.side,
    sideOffset: o,
    symmetryScore: computeSymmetryScore(landmarks, 'side'),
    armAsLegSuspected: picked.armAsLegSuspected,
  };
}
