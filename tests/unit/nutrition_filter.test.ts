import { describe, expect, it } from 'vitest';
import { PoseOneEuroFilter } from '@/core/filter';
import { angle3Points } from '@/core/geometry';
import { stdDev } from '@/core/telemetry';
import { getDemoPack } from '@/features/demoPlayer';
import { computeNutritionPlan, DEFAULT_NUTRITION_PROFILE } from '@/features/nutrition';
import { LM } from '@/types/pose';
import type { SessionRecord } from '@/types/session';

describe('One Euro Filter & Hip-Centered Normalization', () => {
  it('suppresses joint-angle jitter during whole-body translation + pixel noise', () => {
    const base = getDemoPack('squat').good;
    const filter = new PoseOneEuroFilter();

    const rawAngles: number[] = [];
    const filteredAngles: number[] = [];

    for (let i = 0; i < 60; i++) {
      const tMs = i * 33;
      const shiftX = Math.sin(i * 0.12) * 0.04;
      const noise = ((i % 2 === 0 ? 1 : -1) * 0.008);

      const noisy = base.map((lm, idx) => ({
        ...lm,
        x: lm.x + shiftX + (idx === LM.LEFT_KNEE ? noise : 0),
        y: lm.y + (idx === LM.LEFT_KNEE ? -noise : 0),
      }));

      const smoothed = filter.filter(noisy, tMs);

      if (i >= 12) {
        rawAngles.push(
          angle3Points(noisy[LM.LEFT_HIP], noisy[LM.LEFT_KNEE], noisy[LM.LEFT_ANKLE]),
        );
        filteredAngles.push(
          angle3Points(smoothed[LM.LEFT_HIP], smoothed[LM.LEFT_KNEE], smoothed[LM.LEFT_ANKLE]),
        );
      }
    }

    const rawSd = stdDev(rawAngles);
    const filteredSd = stdDev(filteredAngles);
    expect(filteredSd).toBeLessThan(rawSd * 0.45);
  });
});

describe('Offline Mifflin-St Jeor Nutrition Linkage', () => {
  it('boosts carbs by +8% on big-muscle training days vs rest days', () => {
    const now = Date.now();
    const restPlan = computeNutritionPlan(DEFAULT_NUTRITION_PROFILE, [], now);

    const squatSession: SessionRecord = {
      id: 's1',
      createdAt: now,
      exerciseId: 'squat',
      exerciseName: '深蹲',
      kind: 'rep',
      difficulty: 'standard',
      sourceMode: 'demo_dynamic',
      totalReps: 3,
      standardReps: 2,
      holdSec: 0,
      standardHoldSec: 0,
      accuracy: 67,
      primaryMuscles: ['股四头肌', '臀大肌'],
      isBigMuscleGroup: true,
      topAttributionTags: [{ tag: '下蹲不够深', count: 1 }],
      radar: { depth: 80, stability: 95, symmetry: 95, tempo: 90, accuracy: 67, overall: 84 },
      repTelemetries: [],
    };

    const legDayPlan = computeNutritionPlan(DEFAULT_NUTRITION_PROFILE, [squatSession], now);

    expect(restPlan.carbBoostPercent).toBe(0);
    expect(legDayPlan.carbBoostPercent).toBe(8);
    expect(legDayPlan.hasBigMuscleTrainingToday).toBe(true);
    expect(legDayPlan.carbsG).toBeGreaterThan(restPlan.carbsG);
    expect(legDayPlan.meals).toHaveLength(4);
    expect(legDayPlan.meals.reduce((s, m) => s + m.ratioPercent, 0)).toBe(100);
  });
});
