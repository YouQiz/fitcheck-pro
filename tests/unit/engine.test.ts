import { describe, expect, it } from 'vitest';
import { EXERCISE_LIST } from '@/config/exercises';
import { PoseEngine } from '@/core/engine';
import { selectPrimaryPose } from '@/core/stabilize';
import {
  DYNAMIC_DEMO_DURATION_MS,
  getDemoPack,
  sampleDynamicDemoPose,
} from '@/features/demoPlayer';
import { LM, type PoseLandmarks } from '@/types/pose';

describe('PoseEngine declarative 8-exercise verification', () => {
  for (const config of EXERCISE_LIST) {
    it(`[${config.id}] static good demo passes all reach/hold checks`, () => {
      const engine = new PoseEngine(config.id, 'standard');
      engine.setMode('IMAGE');
      const pack = getDemoPack(config.id);
      const res = engine.process([pack.good], 100);

      expect(res.frozen).toBe(false);
      const failed = res.checks.filter((c) => c.status === 'fail');
      expect(failed, `Unexpected fails on ${config.id}: ${JSON.stringify(failed)}`).toHaveLength(0);
    });

    it(`[${config.id}] static bad demo triggers red error checks & error bones`, () => {
      const engine = new PoseEngine(config.id, 'standard');
      engine.setMode('IMAGE');
      const pack = getDemoPack(config.id);
      const res = engine.process([pack.bad], 100);

      expect(res.frozen).toBe(false);
      const failed = res.checks.filter((c) => c.status === 'fail');
      expect(failed.length, `Expected fail on ${config.id} bad demo`).toBeGreaterThan(0);
      expect(res.errorBonePairs.length).toBeGreaterThan(0);
    });

    it(`[${config.id}] 6-second dynamic demo completes closed loop accurately`, () => {
      const engine = new PoseEngine(config.id, 'standard');
      engine.setMode('VIDEO');

      let last = engine.process([getDemoPack(config.id).rest], 0);
      for (let t = 50; t <= DYNAMIC_DEMO_DURATION_MS; t += 50) {
        const { landmarks } = sampleDynamicDemoPose(config.id, t);
        last = engine.process([landmarks], t);
      }

      if (config.kind === 'hold') {
        expect(last.holdSec).toBeGreaterThan(5.0);
        expect(last.standardHoldSec).toBeGreaterThan(2.5);
        expect(last.standardHoldSec).toBeLessThan(last.holdSec - 1.0);
        expect(engine.getTopAttributionTags().length).toBeGreaterThan(0);
      } else {
        expect(last.totalReps).toBe(3);
        expect(last.standardReps).toBe(2);
        expect(last.repTelemetries).toHaveLength(3);
        expect(last.repTelemetries[0].isStandard).toBe(true);
        expect(last.repTelemetries[1].isStandard).toBe(false);
        expect(last.repTelemetries[2].isStandard).toBe(true);
        expect(engine.getTopAttributionTags().length).toBeGreaterThan(0);
      }
    });
  }

  it('freezes metrics when required lower-body keypoints are occluded (<0.5)', () => {
    const engine = new PoseEngine('squat', 'standard');
    engine.setMode('LIVE');
    const occluded: PoseLandmarks = getDemoPack('squat').good.map((lm, idx) =>
      idx === LM.LEFT_ANKLE || idx === LM.RIGHT_ANKLE ? { ...lm, visibility: 0.15 } : { ...lm },
    );
    const res = engine.process([occluded], 100);
    expect(res.frozen).toBe(true);
    expect(res.occludedBonePairs.length).toBeGreaterThan(0);
    expect(res.errorBonePairs).toHaveLength(0);
  });

  it('selectPrimaryPose locks onto foreground subject over distant mirror reflection', () => {
    const foreground = getDemoPack('squat').good;
    const tinyMirror = foreground.map((lm) => ({
      ...lm,
      x: 0.8 + (lm.x - 0.5) * 0.25,
      y: 0.2 + (lm.y - 0.5) * 0.25,
    }));
    const picked = selectPrimaryPose([tinyMirror, foreground]);
    expect(picked.pose).toBe(foreground);
  });
});
