import {
  LM,
  SKELETON_CONNECTIONS,
  type BoundingBox,
  type Landmark,
  type PoseLandmarks,
  type StabilizationResult,
} from '@/types/pose';

const LONG_BONE_PAIRS: ReadonlyArray<[number, number]> = [
  [LM.LEFT_SHOULDER, LM.LEFT_HIP],
  [LM.RIGHT_SHOULDER, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.LEFT_KNEE],
  [LM.RIGHT_HIP, LM.RIGHT_KNEE],
  [LM.LEFT_KNEE, LM.LEFT_ANKLE],
  [LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
];

const VISIBILITY_THRESHOLD = 0.5;
const MIN_BONE_LENGTH_RATIO = 0.05; // Exempt side-view foreshortened short bones (shoulder/hip width)
const MAX_BONE_JUMP_RATIO = 0.55; // Reject sudden >55% long-bone length spike between frames

function dist2D(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function getVisibility(lm: Landmark | undefined): number {
  if (!lm) return 0;
  return lm.visibility ?? lm.presence ?? 1;
}

export function computeBoundingBox(landmarks: PoseLandmarks): BoundingBox {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  let valid = 0;

  for (let i = 11; i < Math.min(landmarks.length, 33); i++) {
    const lm = landmarks[i];
    if (getVisibility(lm) < 0.25) continue;
    minX = Math.min(minX, lm.x);
    minY = Math.min(minY, lm.y);
    maxX = Math.max(maxX, lm.x);
    maxY = Math.max(maxY, lm.y);
    valid++;
  }

  if (valid === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, area: 0 };
  }

  const w = Math.max(0, maxX - minX);
  const h = Math.max(0, maxY - minY);
  return { minX, minY, maxX, maxY, area: w * h };
}

/**
 * Primary subject lock: picks the largest high-confidence person box,
 * automatically ignoring mirrors, posters, and distant background gym passersby.
 */
export function selectPrimaryPose(allPoses: PoseLandmarks[]): {
  pose: PoseLandmarks | null;
  box: BoundingBox | null;
} {
  if (!allPoses.length) return { pose: null, box: null };
  if (allPoses.length === 1) {
    return { pose: allPoses[0], box: computeBoundingBox(allPoses[0]) };
  }

  let bestPose: PoseLandmarks | null = null;
  let bestBox: BoundingBox | null = null;
  let bestScore = -1;

  for (const pose of allPoses) {
    const box = computeBoundingBox(pose);
    const centerPenalty = 1 - Math.min(0.35, Math.abs((box.minX + box.maxX) * 0.5 - 0.5) * 0.5);
    const score = box.area * centerPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestPose = pose;
      bestBox = box;
    }
  }

  return { pose: bestPose, box: bestBox };
}

export class PoseStabilizer {
  private lastValidPose: PoseLandmarks | null = null;
  private lastLongBoneLengths: number[] | null = null;
  private consecutiveJumpFrames = 0;

  reset(): void {
    this.lastValidPose = null;
    this.lastLongBoneLengths = null;
    this.consecutiveJumpFrames = 0;
  }

  stabilize(
    allPoses: PoseLandmarks[],
    requiredLandmarks: number[],
    isSideView: boolean,
  ): StabilizationResult {
    const detectedPersonCount = allPoses.length;
    const { pose, box } = selectPrimaryPose(allPoses);

    if (!pose || pose.length < 33 || !box) {
      return {
        landmarks: null,
        occludedBonePairs: [],
        frozen: true,
        freezeReason: '未检测到完整人体，请保持全身入镜',
        subjectBox: null,
        detectedPersonCount,
        minKeypointConfidence: 0,
      };
    }

    // 1. Mark all occluded bone segments (<0.5 visibility) for dashed gray rendering
    const occludedBonePairs: [number, number][] = [];
    for (const [a, b] of SKELETON_CONNECTIONS) {
      const va = getVisibility(pose[a]);
      const vb = getVisibility(pose[b]);
      const outOfBounds =
        pose[a].x < -0.05 || pose[a].x > 1.05 || pose[a].y < -0.05 || pose[a].y > 1.05 ||
        pose[b].x < -0.05 || pose[b].x > 1.05 || pose[b].y < -0.05 || pose[b].y > 1.05;
      if (va < VISIBILITY_THRESHOLD || vb < VISIBILITY_THRESHOLD || outOfBounds) {
        occludedBonePairs.push([a, b]);
      }
    }

    // 2. Check required landmarks (for side views, allow either left or right mirror chain)
    let minRequiredConf = 1;
    let missingSideChain = false;

    if (isSideView) {
      const leftVis = requiredLandmarks.map((idx) => getVisibility(pose[idx]));
      const rightVis = requiredLandmarks.map((idx) => {
        const rightIdx = idx % 2 === 1 ? idx + 1 : idx;
        return getVisibility(pose[rightIdx]);
      });
      const leftMin = Math.min(...leftVis);
      const rightMin = Math.min(...rightVis);
      minRequiredConf = Math.max(leftMin, rightMin);
      missingSideChain = minRequiredConf < VISIBILITY_THRESHOLD;
    } else {
      minRequiredConf = Math.min(...requiredLandmarks.map((idx) => getVisibility(pose[idx])));
      missingSideChain = minRequiredConf < VISIBILITY_THRESHOLD;
    }

    if (missingSideChain) {
      return {
        landmarks: pose,
        occludedBonePairs,
        frozen: true,
        freezeReason: '关键部位被遮挡或出画（如脚踝/膝盖缺失），数值已自动冻结防误报',
        subjectBox: box,
        detectedPersonCount,
        minKeypointConfidence: minRequiredConf,
      };
    }

    // 3. Long-bone length sudden jump gate (exempting foreshortened short bones < 5% body height)
    const bodyHeight = Math.max(0.12, box.maxY - box.minY);
    const currentLengths = LONG_BONE_PAIRS.map(([a, b]) => dist2D(pose[a], pose[b]));

    if (this.lastLongBoneLengths && this.lastValidPose) {
      let spikeCount = 0;
      for (let i = 0; i < currentLengths.length; i++) {
        const prev = this.lastLongBoneLengths[i];
        const curr = currentLengths[i];
        const ratioToHeight = Math.min(prev, curr) / bodyHeight;
        // Exempt short foreshortened projections in side view
        if (ratioToHeight < MIN_BONE_LENGTH_RATIO) continue;
        const relDiff = Math.abs(curr - prev) / Math.max(prev, 1e-4);
        if (relDiff > MAX_BONE_JUMP_RATIO) {
          spikeCount++;
        }
      }

      if (spikeCount >= 2 && this.consecutiveJumpFrames < 3) {
        this.consecutiveJumpFrames++;
        return {
          landmarks: this.lastValidPose,
          occludedBonePairs,
          frozen: true,
          freezeReason: '检测到骨骼瞬时跳变，质量门禁已拦截异常帧',
          subjectBox: box,
          detectedPersonCount,
          minKeypointConfidence: minRequiredConf,
        };
      }
    }

    this.consecutiveJumpFrames = 0;
    this.lastValidPose = pose;
    this.lastLongBoneLengths = currentLengths;

    return {
      landmarks: pose,
      occludedBonePairs,
      frozen: false,
      freezeReason: null,
      subjectBox: box,
      detectedPersonCount,
      minKeypointConfidence: minRequiredConf,
    };
  }
}
