import type {
  ActivityLevel,
  FitnessGoal,
  MealPlan,
  NutritionPlan,
  NutritionProfile,
  SessionRecord,
} from '@/types/session';

const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
};

const GOAL_CALORIE_FACTOR: Record<FitnessGoal, number> = {
  cut: 0.85,
  maintain: 1.0,
  bulk: 1.1,
};

export const DEFAULT_NUTRITION_PROFILE: NutritionProfile = {
  gender: 'male',
  age: 21,
  heightCm: 175,
  weightKg: 68,
  activity: 'moderate',
  goal: 'maintain',
};

function isSameLocalDay(tsA: number, tsB: number): boolean {
  const a = new Date(tsA);
  const b = new Date(tsB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Offline Mifflin-St Jeor BMR/TDEE calculation with automatic today-training muscle linkage:
 * - Big muscle group trained today (e.g., Squat/Deadlift/Glute Bridge/Lunge/Push-up): +8% carbs
 * - Core/Cardio only trained today: +3% carbs
 * - Rest day: +0%
 * Splits daily targets across 4 practical meals (25% / 35% / 30% / 10%) with concrete food grams.
 */
export function computeNutritionPlan(
  profile: NutritionProfile,
  sessions: SessionRecord[],
  nowMs: number = Date.now(),
): NutritionPlan {
  const bmrRaw =
    10 * profile.weightKg +
    6.25 * profile.heightCm -
    5 * profile.age +
    (profile.gender === 'male' ? 5 : -161);
  const bmr = Math.round(Math.max(1100, bmrRaw));
  const tdee = Math.round(bmr * ACTIVITY_MULTIPLIER[profile.activity]);

  const todaySessions = sessions.filter((s) => isSameLocalDay(s.createdAt, nowMs));
  const trainedMuscleSet = new Set<string>();
  let hasBigMuscleTrainingToday = false;

  for (const s of todaySessions) {
    if (s.isBigMuscleGroup) hasBigMuscleTrainingToday = true;
    for (const m of s.primaryMuscles) trainedMuscleSet.add(m);
  }

  const carbBoostPercent = hasBigMuscleTrainingToday ? 8 : todaySessions.length > 0 ? 3 : 0;

  const baseTargetCalories = Math.round(tdee * GOAL_CALORIE_FACTOR[profile.goal]);
  const proteinPerKg = profile.goal === 'cut' ? 2.0 : profile.goal === 'bulk' ? 1.8 : 1.7;
  const proteinG = Math.round(profile.weightKg * proteinPerKg);
  const fatCalories = Math.round(baseTargetCalories * 0.25);
  const fatG = Math.round(fatCalories / 9);

  const remainingForCarbs = Math.max(400, baseTargetCalories - proteinG * 4 - fatG * 9);
  const baseCarbsG = Math.round(remainingForCarbs / 4);
  const carbsG = Math.round(baseCarbsG * (1 + carbBoostPercent / 100));
  const targetCalories = proteinG * 4 + carbsG * 4 + fatG * 9;

  const mealSpecs: Array<{
    id: MealPlan['id'];
    name: string;
    ratioPercent: number;
  }> = [
    { id: 'breakfast', name: '早餐 · 能量启动', ratioPercent: 25 },
    { id: 'lunch', name: '午餐 · 主力供能', ratioPercent: 35 },
    { id: 'dinner', name: '晚餐 · 肌肉修复', ratioPercent: 30 },
    { id: 'snack', name: '加餐 · 练后补给', ratioPercent: 10 },
  ];

  const meals: MealPlan[] = mealSpecs.map((spec) => {
    const f = spec.ratioPercent / 100;
    const mCal = Math.round(targetCalories * f);
    const mP = Math.round(proteinG * f);
    const mC = Math.round(carbsG * f);
    const mF = Math.round(fatG * f);

    const foods = buildMealFoods(spec.id, mP, mC, mF);
    return {
      id: spec.id,
      name: spec.name,
      ratioPercent: spec.ratioPercent,
      calories: mCal,
      proteinG: mP,
      carbsG: mC,
      fatG: mF,
      foods,
    };
  });

  return {
    bmr,
    tdee,
    targetCalories,
    carbBoostPercent,
    trainedMusclesToday: [...trainedMuscleSet],
    hasBigMuscleTrainingToday,
    proteinG,
    carbsG,
    fatG,
    meals,
  };
}

function buildMealFoods(
  mealId: MealPlan['id'],
  proteinG: number,
  carbsG: number,
  fatG: number,
): MealPlan['foods'] {
  if (mealId === 'breakfast') {
    const oatsG = Math.max(30, Math.round(carbsG * 1.45));
    const eggsCount = Math.max(1, Math.min(4, Math.round(proteinG / 12)));
    const milkMl = Math.max(200, Math.round((proteinG - eggsCount * 6.5) * 18));
    return [
      { name: '水煮鸡蛋', grams: eggsCount * 55, note: `约 ${eggsCount} 颗` },
      { name: '纯燕麦片 / 全麦吐司', grams: oatsG, note: '优质缓释碳水' },
      { name: '低脂纯牛奶', grams: Math.min(350, milkMl), note: '约 1 盒' },
    ];
  }

  if (mealId === 'lunch') {
    const riceG = Math.max(100, Math.round(carbsG * 3.5));
    const chickenG = Math.max(80, Math.round(proteinG * 3.8));
    const vegG = 200;
    return [
      { name: '熟米饭 / 杂粮饭', grams: riceG, note: '食堂约 1.5~2 份' },
      { name: '去皮鸡胸肉 / 瘦牛肉', grams: chickenG, note: '高蛋白主菜' },
      { name: '时令绿叶蔬菜（少油）', grams: vegG, note: `控制烹调油约 ${Math.max(8, Math.round(fatG * 0.5))}g` },
    ];
  }

  if (mealId === 'dinner') {
    const sweetPotatoG = Math.max(110, Math.round(carbsG * 4.0));
    const fishOrTofuG = Math.max(90, Math.round(proteinG * 4.2));
    return [
      { name: '蒸红薯 / 玉米 / 荞麦面', grams: sweetPotatoG, note: '低 GI 复合碳水' },
      { name: '巴沙鱼 / 虾仁 / 瘦肉', grams: fishOrTofuG, note: '易消化优质蛋白' },
      { name: '西兰花 / 菌菇拼盘', grams: 180, note: '补充膳食纤维' },
    ];
  }

  const bananaG = Math.max(80, Math.round(carbsG * 3.6));
  const yogurtG = Math.max(100, Math.round(proteinG * 9));
  return [
    { name: '香蕉 / 苹果', grams: Math.min(180, bananaG), note: '练后快速补糖原' },
    { name: '无糖希腊酸奶 / 乳清蛋白', grams: Math.min(220, yogurtG), note: '约 1 杯' },
    { name: '原味巴旦木', grams: Math.max(10, Math.min(25, Math.round(fatG * 1.4))), note: '优质不饱和脂肪' },
  ];
}
