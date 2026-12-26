import { LM } from '@/types/pose';
import type {
  Condition,
  DifficultyLevel,
  ExerciseCategory,
  ExerciseConfig,
  ExerciseId,
} from '@/types/exercise';

export const CATEGORY_LABELS: Record<'all' | ExerciseCategory, string> = {
  all: '全部动作',
  lower: '下肢力量',
  upper: '上肢推拉',
  core: '核心稳定',
  cardio: '有氧燃脂',
};

export const DIFFICULTY_META: Record<
  DifficultyLevel,
  { label: string; badge: string; desc: string }
> = {
  beginner: { label: '新手友好', badge: '宽松', desc: '适当放宽关节深度与偏移容差，建立正确动作模式' },
  standard: { label: '标准私教', badge: '推荐', desc: '基于百组真实样本校准的生物力学标准阈值' },
  strict: { label: '严格竞赛', badge: '硬核', desc: '收紧幅度与稳定度门限，冲击高标准动作质量' },
};

/**
 * Adjust a condition threshold based on difficulty.
 * `difficultyDelta` is always positive: beginner relaxes, strict tightens.
 */
export function resolveThreshold(condition: Condition, difficulty: DifficultyLevel): number {
  const delta = condition.difficultyDelta ?? 0;
  if (difficulty === 'standard' || delta === 0) return condition.value;

  const isUpperBound = condition.op === '<=' || condition.op === '<' || condition.op === 'abs<=';
  if (difficulty === 'beginner') {
    return isUpperBound ? condition.value + delta : condition.value - delta;
  }
  return isUpperBound ? condition.value - delta : condition.value + delta;
}

export function formatConditionTarget(
  condition: Condition,
  difficulty: DifficultyLevel,
  unit: '°' | 'ratio' | 'offset',
): string {
  const threshold = resolveThreshold(condition, difficulty);
  const rounded = unit === '°' ? `${Math.round(threshold)}°` : threshold.toFixed(2);
  if (condition.op === 'abs<=') return `±${rounded}`;
  return `${condition.op} ${rounded}`;
}

export const EXERCISES: Record<ExerciseId, ExerciseConfig> = {
  squat: {
    id: 'squat',
    name: '深蹲',
    enName: 'Squat',
    category: 'lower',
    kind: 'rep',
    view: 'side',
    viewHint: '建议侧面全身入镜（露出肩、髋、膝、踝）',
    primaryMuscles: ['股四头肌', '臀大肌', '腘绳肌'],
    isBigMuscleGroup: true,
    description: '下肢王牌复合动作，实时监控下蹲深度、正常踝背屈与躯干前倾安全区间。',
    primaryMetricId: 'kneeAngle',
    secondaryMetricId: 'torsoLean',
    requiredLandmarks: [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
    metrics: [
      { id: 'kneeAngle', label: '膝关节角', unit: '°', min: 50, max: 180, idealMin: 60, idealMax: 110, description: '髋-膝-踝夹角，底端 ≤ 110° 视为大腿接近水平' },
      { id: 'shinLean', label: '小腿前倾', unit: '°', min: 0, max: 70, idealMin: 0, idealMax: 45, description: '小腿相对竖直线的倾角，允许 ≤ 45° 正常踝背屈' },
      { id: 'torsoLean', label: '躯干前倾', unit: '°', min: 0, max: 90, idealMin: 0, idealMax: 65, description: '躯干相对竖直线的倾角，提示级放宽至 < 65°' },
      { id: 'hipAngle', label: '髋关节角', unit: '°', min: 40, max: 180, description: '肩-髋-膝夹角' },
    ],
    phases: [
      { id: 'standing', label: '站立准备', enter: [{ metric: 'kneeAngle', op: '>=', value: 150 }] },
      {
        id: 'descending',
        label: '下蹲控制',
        enter: [
          { metric: 'kneeAngle', op: '<', value: 150 },
          { metric: 'kneeAngle', op: '>', value: 118 },
        ],
      },
      { id: 'bottom', label: '蹲底蓄力', enter: [{ metric: 'kneeAngle', op: '<=', value: 118 }] },
    ],
    peakPhaseIds: ['bottom'],
    returnPhaseIds: ['standing'],
    dwellFrames: 2,
    checks: [
      {
        id: 'squat_depth',
        label: '下蹲深度',
        mode: 'reach',
        condition: { metric: 'kneeAngle', op: '<=', value: 110, difficultyDelta: 8 },
        errorBonePairs: [
          [LM.LEFT_HIP, LM.LEFT_KNEE],
          [LM.LEFT_KNEE, LM.LEFT_ANKLE],
        ],
        feedbackText: '再蹲深一点，大腿尽量与地面平行',
        attributionTag: '下蹲不够深',
      },
      {
        id: 'squat_shin',
        label: '小腿前倾控制',
        mode: 'hold',
        condition: { metric: 'shinLean', op: '<=', value: 45, difficultyDelta: 5 },
        errorBonePairs: [[LM.LEFT_KNEE, LM.LEFT_ANKLE]],
        feedbackText: '重心略微后移至足中，避免膝盖过度前冲',
        attributionTag: '小腿前倾过大',
      },
      {
        id: 'squat_torso',
        label: '躯干姿态提示',
        mode: 'warn',
        condition: { metric: 'torsoLean', op: '<', value: 65, difficultyDelta: 5 },
        errorBonePairs: [[LM.LEFT_SHOULDER, LM.LEFT_HIP]],
        feedbackText: '挺胸收紧核心，减少上半身过度前趴',
        attributionTag: '躯干前倾偏大',
      },
    ],
  },

  deadlift: {
    id: 'deadlift',
    name: '硬拉',
    enName: 'Deadlift',
    category: 'lower',
    kind: 'rep',
    view: 'side',
    viewHint: '建议侧面全身入镜，支持杠铃遮挡膝盖双条件兜底',
    primaryMuscles: ['竖脊肌', '臀大肌', '腘绳肌'],
    isBigMuscleGroup: true,
    description: '后链力量核心动作，起始位采用膝/髋 enterAny 双条件兜底，消除杠铃片遮挡死锁。',
    primaryMetricId: 'hipAngle',
    secondaryMetricId: 'kneeAngle',
    requiredLandmarks: [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
    metrics: [
      { id: 'hipAngle', label: '髋铰链角', unit: '°', min: 50, max: 180, idealMin: 65, idealMax: 135, description: '肩-髋-膝夹角，起始屈髋 ≤ 135°，顶部锁定 ≥ 165°' },
      { id: 'kneeAngle', label: '膝关节角', unit: '°', min: 70, max: 180, idealMin: 115, idealMax: 175, description: '髋-膝-踝夹角，顶部锁定需 ≥ 165°' },
      { id: 'torsoLean', label: '背部倾角', unit: '°', min: 0, max: 95, idealMin: 10, idealMax: 78, description: '防止背部过度水平导致腰椎剪切力过大' },
    ],
    phases: [
      {
        id: 'lockout',
        label: '顶部锁定',
        enter: [
          { metric: 'kneeAngle', op: '>=', value: 165 },
          { metric: 'hipAngle', op: '>=', value: 165 },
        ],
      },
      {
        id: 'setup',
        label: '屈髋起始位',
        enterAny: [
          { metric: 'kneeAngle', op: '<=', value: 140 },
          { metric: 'hipAngle', op: '<=', value: 135 },
        ],
      },
      {
        id: 'hinging',
        label: '发力拉起',
        enterAny: [
          { metric: 'hipAngle', op: '<', value: 165 },
          { metric: 'kneeAngle', op: '<', value: 165 },
        ],
      },
    ],
    peakPhaseIds: ['setup'],
    returnPhaseIds: ['lockout'],
    dwellFrames: 2,
    checks: [
      {
        id: 'deadlift_hinge',
        label: '屈髋到位',
        mode: 'reach',
        condition: { metric: 'hipAngle', op: '<=', value: 135, difficultyDelta: 8 },
        errorBonePairs: [
          [LM.LEFT_SHOULDER, LM.LEFT_HIP],
          [LM.LEFT_HIP, LM.LEFT_KNEE],
        ],
        feedbackText: '屈髋幅度再充分一些，臀部向后推',
        attributionTag: '屈髋幅度不足',
      },
      {
        id: 'deadlift_back',
        label: '背部中立控制',
        mode: 'hold',
        condition: { metric: 'torsoLean', op: '<=', value: 78, difficultyDelta: 6 },
        errorBonePairs: [[LM.LEFT_SHOULDER, LM.LEFT_HIP]],
        feedbackText: '锁定背阔肌，保持脊柱挺直切勿弓背',
        attributionTag: '背部过低/疑似弓背',
      },
    ],
  },

  pushup: {
    id: 'pushup',
    name: '俯卧撑',
    enName: 'Push-up',
    category: 'upper',
    kind: 'rep',
    view: 'side',
    viewHint: '建议侧面全身入镜（露出肩、肘、腕、髋、踝）',
    primaryMuscles: ['胸大肌', '肱三头肌', '三角肌前束'],
    isBigMuscleGroup: true,
    description: '经典上肢自重推力动作，全程追踪肘部屈曲峰值与核心塌腰/撅臀偏移。',
    primaryMetricId: 'elbowAngle',
    secondaryMetricId: 'hipSag',
    requiredLandmarks: [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST, LM.LEFT_HIP, LM.LEFT_ANKLE],
    metrics: [
      { id: 'elbowAngle', label: '肘关节角', unit: '°', min: 45, max: 180, idealMin: 60, idealMax: 90, description: '肩-肘-腕夹角，下放底端 ≤ 90° 达标' },
      { id: 'hipSag', label: '核心偏移', unit: 'offset', min: -0.25, max: 0.25, idealMin: -0.07, idealMax: 0.07, description: '髋部相对肩-踝连线的归一化偏移，正值塌腰、负值撅臀' },
      { id: 'bodyLineAngle', label: '身体直线角', unit: '°', min: 110, max: 180, description: '肩-髋-踝夹角参考值' },
    ],
    phases: [
      { id: 'top', label: '高位支撑', enter: [{ metric: 'elbowAngle', op: '>=', value: 145 }] },
      {
        id: 'lowering',
        label: '离心下放',
        enter: [
          { metric: 'elbowAngle', op: '<', value: 145 },
          { metric: 'elbowAngle', op: '>', value: 105 },
        ],
      },
      { id: 'bottom', label: '底端推起', enter: [{ metric: 'elbowAngle', op: '<=', value: 105 }] },
    ],
    peakPhaseIds: ['bottom'],
    returnPhaseIds: ['top'],
    dwellFrames: 2,
    checks: [
      {
        id: 'pushup_depth',
        label: '下放深度',
        mode: 'reach',
        condition: { metric: 'elbowAngle', op: '<=', value: 90, difficultyDelta: 10 },
        errorBonePairs: [
          [LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
          [LM.LEFT_ELBOW, LM.LEFT_WRIST],
        ],
        feedbackText: '胸部再下放贴近地面，肘关节达到90度',
        attributionTag: '下放深度不足',
      },
      {
        id: 'pushup_core',
        label: '全程核心稳定',
        mode: 'hold',
        condition: { metric: 'hipSag', op: 'abs<=', value: 0.07, difficultyDelta: 0.02 },
        errorBonePairs: [
          [LM.LEFT_SHOULDER, LM.LEFT_HIP],
          [LM.LEFT_HIP, LM.LEFT_ANKLE],
        ],
        feedbackText: '注意收紧核心与臀部，不要塌腰或撅臀',
        attributionTag: '身体塌腰/撅臀',
      },
    ],
  },

  plank: {
    id: 'plank',
    name: '平板支撑',
    enName: 'Plank',
    category: 'core',
    kind: 'hold',
    holdTargetSec: 30,
    view: 'side',
    viewHint: '建议侧面全身入镜，采用归一化垂直偏移抗侧拍透视误差',
    primaryMuscles: ['腹横肌', '腹直肌', '核心深层'],
    isBigMuscleGroup: false,
    description: '等长核心稳定训练。用肩-踝连线归一化垂直偏移 lineOffset (±0.16) 替代脆弱三点角，精准区分真塌腰与透视误差。',
    primaryMetricId: 'lineOffset',
    secondaryMetricId: 'bodyLineAngle',
    requiredLandmarks: [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_ANKLE],
    metrics: [
      { id: 'lineOffset', label: '髋部偏移量', unit: 'offset', min: -0.35, max: 0.35, idealMin: -0.16, idealMax: 0.16, description: '髋点相对肩-踝连线的归一化垂直偏移（±0.16 内稳定走表）' },
      { id: 'bodyLineAngle', label: '三点参考角', unit: '°', min: 110, max: 180, idealMin: 145, idealMax: 180, description: '侧拍透视下常为 145°–175°，仅作辅助提示' },
      { id: 'elbowAngle', label: '支撑肘角', unit: '°', min: 60, max: 180, description: '肘撑约 80°–105°，直臂撑约 165°–180°' },
    ],
    phases: [
      { id: 'holding', label: '标准走表中', enter: [{ metric: 'lineOffset', op: 'abs<=', value: 0.16 }] },
      {
        id: 'drifting',
        label: '姿态偏离停表',
        enterAny: [
          { metric: 'lineOffset', op: '>', value: 0.16 },
          { metric: 'lineOffset', op: '<', value: -0.16 },
        ],
      },
    ],
    peakPhaseIds: ['holding'],
    returnPhaseIds: [],
    dwellFrames: 2,
    checks: [
      {
        id: 'plank_offset',
        label: '核心直线保持',
        mode: 'hold',
        condition: { metric: 'lineOffset', op: 'abs<=', value: 0.16, difficultyDelta: 0.03 },
        errorBonePairs: [
          [LM.LEFT_SHOULDER, LM.LEFT_HIP],
          [LM.LEFT_HIP, LM.LEFT_ANKLE],
        ],
        feedbackText: '收紧核心摆正骨盆，不要塌腰或翘臀',
        attributionTag: '平板塌腰/撅臀',
      },
      {
        id: 'plank_angle_warn',
        label: '透视参考角提示',
        mode: 'warn',
        condition: { metric: 'bodyLineAngle', op: '>=', value: 145, difficultyDelta: 6 },
        errorBonePairs: [[LM.LEFT_SHOULDER, LM.LEFT_HIP]],
        feedbackText: '尽量拉长身体保持头肩髋踝一线',
        attributionTag: '身体略微弯曲',
      },
    ],
  },

  glute_bridge: {
    id: 'glute_bridge',
    name: '臀桥',
    enName: 'Glute Bridge',
    category: 'lower',
    kind: 'rep',
    view: 'side',
    viewHint: '建议侧面仰卧全身入镜',
    primaryMuscles: ['臀大肌', '腘绳肌', '核心稳定'],
    isBigMuscleGroup: true,
    description: '精准激活臀部后链，双重校验顶峰伸髋角度 ≥ 160° 与屈膝稳定性。',
    primaryMetricId: 'hipAngle',
    secondaryMetricId: 'kneeAngle',
    requiredLandmarks: [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
    metrics: [
      { id: 'hipAngle', label: '伸髋角度', unit: '°', min: 90, max: 185, idealMin: 160, idealMax: 180, description: '顶峰肩-髋-膝夹角 ≥ 160° 视为充分顶髋' },
      { id: 'kneeAngle', label: '屈膝角度', unit: '°', min: 45, max: 150, idealMin: 60, idealMax: 115, description: '脚跟靠近臀部保持 60°–115° 发力最佳' },
    ],
    phases: [
      { id: 'floor', label: '仰卧预备', enter: [{ metric: 'hipAngle', op: '<=', value: 136 }] },
      {
        id: 'lifting',
        label: '顶髋发力',
        enter: [
          { metric: 'hipAngle', op: '>', value: 136 },
          { metric: 'hipAngle', op: '<', value: 156 },
        ],
      },
      { id: 'top', label: '顶峰夹臀', enter: [{ metric: 'hipAngle', op: '>=', value: 156 }] },
    ],
    peakPhaseIds: ['top'],
    returnPhaseIds: ['floor'],
    dwellFrames: 2,
    checks: [
      {
        id: 'bridge_extension',
        label: '顶髋充分伸展',
        mode: 'reach',
        condition: { metric: 'hipAngle', op: '>=', value: 160, difficultyDelta: 6 },
        errorBonePairs: [
          [LM.LEFT_SHOULDER, LM.LEFT_HIP],
          [LM.LEFT_HIP, LM.LEFT_KNEE],
        ],
        feedbackText: '臀部再向上顶高一点，肩髋膝成直线',
        attributionTag: '顶髋高度不足',
      },
      {
        id: 'bridge_knee_stable',
        label: '屈膝角度稳定',
        mode: 'hold',
        condition: { metric: 'kneeAngle', op: '<=', value: 115, difficultyDelta: 8 },
        errorBonePairs: [[LM.LEFT_KNEE, LM.LEFT_ANKLE]],
        feedbackText: '双脚稍向臀部收回，减少大腿后侧代偿',
        attributionTag: '双脚站距偏远',
      },
    ],
  },

  lunge: {
    id: 'lunge',
    name: '弓步蹲',
    enName: 'Lunge',
    category: 'lower',
    kind: 'rep',
    view: 'side',
    viewHint: '建议侧面全身入镜，自动按膝部高度区分前后腿（不限朝向）',
    primaryMuscles: ['股四头肌', '臀大肌', '髋稳定肌'],
    isBigMuscleGroup: true,
    description: '单侧下肢力量与平衡动作，通过膝部 Y 坐标 minY/maxY 动态识别前后腿，无视左右朝向。',
    primaryMetricId: 'frontKneeAngle',
    secondaryMetricId: 'backKneeAngle',
    requiredLandmarks: [
      LM.LEFT_SHOULDER,
      LM.LEFT_HIP,
      LM.LEFT_KNEE,
      LM.LEFT_ANKLE,
      LM.RIGHT_KNEE,
      LM.RIGHT_ANKLE,
    ],
    metrics: [
      { id: 'frontKneeAngle', label: '前腿膝角', unit: '°', min: 60, max: 180, idealMin: 75, idealMax: 105, description: '高位膝（前腿）底端应 ≤ 105°' },
      { id: 'backKneeAngle', label: '后腿膝角', unit: '°', min: 60, max: 180, idealMin: 75, idealMax: 115, description: '低位膝（后腿）顺势下沉 ≤ 115°' },
      { id: 'torsoLean', label: '躯干直立度', unit: '°', min: 0, max: 60, idealMin: 0, idealMax: 28, description: '保持上半身垂直下沉' },
    ],
    phases: [
      { id: 'standing', label: '分腿准备', enter: [{ metric: 'frontKneeAngle', op: '>=', value: 148 }] },
      {
        id: 'lowering',
        label: '垂直下沉',
        enter: [
          { metric: 'frontKneeAngle', op: '<', value: 148 },
          { metric: 'frontKneeAngle', op: '>', value: 112 },
        ],
      },
      { id: 'bottom', label: '弓步底端', enter: [{ metric: 'frontKneeAngle', op: '<=', value: 112 }] },
    ],
    peakPhaseIds: ['bottom'],
    returnPhaseIds: ['standing'],
    dwellFrames: 2,
    checks: [
      {
        id: 'lunge_front_depth',
        label: '前腿屈膝深度',
        mode: 'reach',
        condition: { metric: 'frontKneeAngle', op: '<=', value: 105, difficultyDelta: 8 },
        errorBonePairs: [
          [LM.LEFT_HIP, LM.LEFT_KNEE],
          [LM.LEFT_KNEE, LM.LEFT_ANKLE],
        ],
        feedbackText: '重心再下沉一点，前腿屈膝接近90度',
        attributionTag: '弓步下蹲不够深',
      },
      {
        id: 'lunge_back_depth',
        label: '后膝顺势下沉',
        mode: 'reach',
        condition: { metric: 'backKneeAngle', op: '<=', value: 115, difficultyDelta: 10 },
        errorBonePairs: [
          [LM.RIGHT_HIP, LM.RIGHT_KNEE],
          [LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
        ],
        feedbackText: '后腿膝盖垂直向地面靠近，避免直腿后蹬',
        attributionTag: '后腿屈曲不足',
      },
      {
        id: 'lunge_torso',
        label: '躯干竖直提示',
        mode: 'warn',
        condition: { metric: 'torsoLean', op: '<=', value: 28, difficultyDelta: 6 },
        errorBonePairs: [[LM.LEFT_SHOULDER, LM.LEFT_HIP]],
        feedbackText: '挺直上半身，目视前方不要过度前倾',
        attributionTag: '弓步躯干前倾',
      },
    ],
  },

  jumping_jack: {
    id: 'jumping_jack',
    name: '开合跳',
    enName: 'Jumping Jack',
    category: 'cardio',
    kind: 'rep',
    view: 'front',
    viewHint: '建议正面全身入镜，内置 250ms 高频跳跃防连击去抖',
    primaryMuscles: ['心肺耐力', '三角肌', '小腿肌群'],
    isBigMuscleGroup: false,
    description: '全身高效燃脂有氧动作，追踪双踝/肩宽比值、举臂高度与左右肩平衡对称度。',
    primaryMetricId: 'ankleShoulderRatio',
    secondaryMetricId: 'wristLiftRatio',
    requiredLandmarks: [
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_WRIST,
      LM.RIGHT_WRIST,
      LM.LEFT_ANKLE,
      LM.RIGHT_ANKLE,
    ],
    metrics: [
      { id: 'ankleShoulderRatio', label: '踝距/肩宽比', unit: 'ratio', min: 0.2, max: 2.4, idealMin: 1.35, idealMax: 2.2, description: '双踝间距与双肩宽的比值，跳开需 ≥ 1.35' },
      { id: 'wristLiftRatio', label: '举臂高度比', unit: 'ratio', min: -0.8, max: 1.5, idealMin: 0.45, idealMax: 1.4, description: '手腕高出肩部的归一化高度，≥ 0.45 视为高举过头' },
      { id: 'shoulderTiltDeg', label: '双肩倾斜角', unit: '°', min: 0, max: 30, idealMin: 0, idealMax: 10, description: '监测跳跃过程中左右肩发力对称性' },
    ],
    phases: [
      { id: 'closed', label: '并脚收臂', enter: [{ metric: 'ankleShoulderRatio', op: '<=', value: 0.98 }] },
      {
        id: 'mid',
        label: '腾空转换',
        enter: [
          { metric: 'ankleShoulderRatio', op: '>', value: 0.98 },
          { metric: 'ankleShoulderRatio', op: '<', value: 1.30 },
        ],
      },
      { id: 'open', label: '开脚举臂', enter: [{ metric: 'ankleShoulderRatio', op: '>=', value: 1.30 }] },
    ],
    peakPhaseIds: ['open'],
    returnPhaseIds: ['closed'],
    dwellFrames: 1,
    repDebounceMs: 250,
    checks: [
      {
        id: 'jj_legs',
        label: '双脚跳开幅度',
        mode: 'reach',
        condition: { metric: 'ankleShoulderRatio', op: '>=', value: 1.35, difficultyDelta: 0.12 },
        errorBonePairs: [
          [LM.LEFT_HIP, LM.LEFT_ANKLE],
          [LM.RIGHT_HIP, LM.RIGHT_ANKLE],
        ],
        feedbackText: '双脚跳开幅度再大一点，明显宽于双肩',
        attributionTag: '开脚幅度偏小',
      },
      {
        id: 'jj_arms',
        label: '双臂举过头顶',
        mode: 'reach',
        condition: { metric: 'wristLiftRatio', op: '>=', value: 0.45, difficultyDelta: 0.15 },
        errorBonePairs: [
          [LM.LEFT_SHOULDER, LM.LEFT_WRIST],
          [LM.RIGHT_SHOULDER, LM.RIGHT_WRIST],
        ],
        feedbackText: '双臂尽量向上伸展至头顶上方',
        attributionTag: '举臂高度不足',
      },
      {
        id: 'jj_symmetry',
        label: '左右对称提示',
        mode: 'warn',
        condition: { metric: 'shoulderTiltDeg', op: '<=', value: 10, difficultyDelta: 3 },
        errorBonePairs: [[LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER]],
        feedbackText: '保持双肩水平对称起落',
        attributionTag: '左右发力不均',
      },
    ],
  },

  crunch: {
    id: 'crunch',
    name: '卷腹',
    enName: 'Crunch',
    category: 'core',
    kind: 'rep',
    view: 'side',
    viewHint: '建议侧面屈膝仰卧全身入镜',
    primaryMuscles: ['腹直肌', '核心前链'],
    isBigMuscleGroup: false,
    description: '精准孤立刺激腹直肌，同步监测肩胛抬起倾角与脚部防抬离借力偏移。',
    primaryMetricId: 'shoulderLiftDeg',
    secondaryMetricId: 'footLiftDelta',
    requiredLandmarks: [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
    metrics: [
      { id: 'shoulderLiftDeg', label: '肩部抬起角', unit: '°', min: 0, max: 75, idealMin: 32, idealMax: 65, description: '肩-髋连线相对地面的抬起角度，≥ 32° 视为有效卷腹' },
      { id: 'footLiftDelta', label: '脚部抬离偏移', unit: 'offset', min: -0.3, max: 0.3, idealMin: -0.1, idealMax: 0.1, description: '归一化踝-髋高度差变化，拦截甩腿借力' },
    ],
    phases: [
      { id: 'rest', label: '仰卧还原', enter: [{ metric: 'shoulderLiftDeg', op: '<=', value: 18 }] },
      {
        id: 'curling',
        label: '卷腹发力',
        enter: [
          { metric: 'shoulderLiftDeg', op: '>', value: 18 },
          { metric: 'shoulderLiftDeg', op: '<', value: 30 },
        ],
      },
      { id: 'peak', label: '腹肌顶峰', enter: [{ metric: 'shoulderLiftDeg', op: '>=', value: 30 }] },
    ],
    peakPhaseIds: ['peak'],
    returnPhaseIds: ['rest'],
    dwellFrames: 2,
    checks: [
      {
        id: 'crunch_lift',
        label: '肩胛卷起幅度',
        mode: 'reach',
        condition: { metric: 'shoulderLiftDeg', op: '>=', value: 32, difficultyDelta: 5 },
        errorBonePairs: [[LM.LEFT_SHOULDER, LM.LEFT_HIP]],
        feedbackText: '呼气收腹，把肩胛骨再向上卷起一点',
        attributionTag: '肩部卷起不足',
      },
      {
        id: 'crunch_feet',
        label: '双脚稳定防借力',
        mode: 'hold',
        condition: { metric: 'footLiftDelta', op: 'abs<=', value: 0.1, difficultyDelta: 0.03 },
        errorBonePairs: [[LM.LEFT_KNEE, LM.LEFT_ANKLE]],
        feedbackText: '双脚踩实地面，避免抬脚甩腿借力',
        attributionTag: '抬脚代偿借力',
      },
    ],
  },
};

export const EXERCISE_LIST: ExerciseConfig[] = Object.values(EXERCISES);
