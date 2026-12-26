import type { WorkoutPlan } from '@/types/exercise';

export const WORKOUT_PLANS: WorkoutPlan[] = [
  {
    id: 'lower_day',
    name: '下肢轰炸日',
    subtitle: '深蹲 → 硬拉 → 臀桥 → 弓步蹲',
    tag: '大肌群 · 碳水自动 +8%',
    steps: [
      { exerciseId: 'squat', targetReps: 8 },
      { exerciseId: 'deadlift', targetReps: 8 },
      { exerciseId: 'glute_bridge', targetReps: 10 },
      { exerciseId: 'lunge', targetReps: 8 },
    ],
  },
  {
    id: 'core_day',
    name: '核心雕刻日',
    subtitle: '平板支撑 → 卷腹 → 臀桥',
    tag: '核心抗伸展与稳定',
    steps: [
      { exerciseId: 'plank', targetHoldSec: 30 },
      { exerciseId: 'crunch', targetReps: 12 },
      { exerciseId: 'glute_bridge', targetReps: 10 },
    ],
  },
  {
    id: 'fatburn_day',
    name: '全身燃脂日',
    subtitle: '开合跳 → 深蹲 → 俯卧撑 → 平板支撑',
    tag: '高心率 HIIT 串联',
    steps: [
      { exerciseId: 'jumping_jack', targetReps: 15 },
      { exerciseId: 'squat', targetReps: 10 },
      { exerciseId: 'pushup', targetReps: 8 },
      { exerciseId: 'plank', targetHoldSec: 25 },
    ],
  },
];
