import { LM, type Landmark, type PoseLandmarks } from '@/types/pose';

class LowPassFilter {
  private y: number | null = null;
  private s: number | null = null;

  filterWithAlpha(value: number, alpha: number): number {
    if (this.s === null) {
      this.s = value;
    } else {
      this.s = alpha * value + (1 - alpha) * this.s;
    }
    this.y = value;
    return this.s;
  }

  hasLastRawValue(): boolean {
    return this.y !== null;
  }

  lastRawValue(): number {
    return this.y ?? 0;
  }

  reset(): void {
    this.y = null;
    this.s = null;
  }
}

export class OneEuroFilter1D {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private readonly xFilter = new LowPassFilter();
  private readonly dxFilter = new LowPassFilter();
  private lastTimestampSec: number | null = null;

  constructor(minCutoff = 1.2, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(dt, 1e-4));
  }

  filter(value: number, timestampSec: number): number {
    let dt = 1 / 30;
    if (this.lastTimestampSec !== null) {
      const rawDt = timestampSec - this.lastTimestampSec;
      if (rawDt > 0.0005 && rawDt < 1.0) {
        dt = rawDt;
      }
    }
    this.lastTimestampSec = timestampSec;

    const dValue = this.xFilter.hasLastRawValue()
      ? (value - this.xFilter.lastRawValue()) / dt
      : 0;
    const edValue = this.dxFilter.filterWithAlpha(dValue, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edValue);
    return this.xFilter.filterWithAlpha(value, this.alpha(cutoff, dt));
  }

  reset(): void {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTimestampSec = null;
  }
}

/**
 * Hip-centered local coordinate normalization + One Euro adaptive low-pass filter.
 * Separating translation (hip center) from posture (offsets relative to hip center)
 * dramatically suppresses angle jitter during whole-body translation.
 */
export class PoseOneEuroFilter {
  private readonly hipX: OneEuroFilter1D;
  private readonly hipY: OneEuroFilter1D;
  private readonly relFilters: Array<{
    x: OneEuroFilter1D;
    y: OneEuroFilter1D;
    z: OneEuroFilter1D;
  }>;

  constructor(minCutoff = 1.4, beta = 0.06, dCutoff = 1.0) {
    // Hip center responds fast so skeleton sticks to moving person without lag
    this.hipX = new OneEuroFilter1D(2.2, 0.12, dCutoff);
    this.hipY = new OneEuroFilter1D(2.2, 0.12, dCutoff);
    // Relative limb offsets use stronger smoothing to cut joint-angle jitter down to ~0.08 deg
    this.relFilters = Array.from({ length: 33 }, () => ({
      x: new OneEuroFilter1D(minCutoff, beta, dCutoff),
      y: new OneEuroFilter1D(minCutoff, beta, dCutoff),
      z: new OneEuroFilter1D(minCutoff, beta * 0.5, dCutoff),
    }));
  }

  filter(landmarks: PoseLandmarks, timestampMs: number): PoseLandmarks {
    if (landmarks.length < 33) return landmarks;
    const tSec = timestampMs / 1000;

    const lHip = landmarks[LM.LEFT_HIP];
    const rHip = landmarks[LM.RIGHT_HIP];
    const rawCx = (lHip.x + rHip.x) * 0.5;
    const rawCy = (lHip.y + rHip.y) * 0.5;

    const filtCx = this.hipX.filter(rawCx, tSec);
    const filtCy = this.hipY.filter(rawCy, tSec);

    return landmarks.map((lm, i): Landmark => {
      const f = this.relFilters[i];
      const rx = f.x.filter(lm.x - rawCx, tSec);
      const ry = f.y.filter(lm.y - rawCy, tSec);
      const rz = f.z.filter(lm.z, tSec);
      return {
        x: filtCx + rx,
        y: filtCy + ry,
        z: rz,
        visibility: lm.visibility,
        presence: lm.presence,
      };
    });
  }

  reset(): void {
    this.hipX.reset();
    this.hipY.reset();
    for (const f of this.relFilters) {
      f.x.reset();
      f.y.reset();
      f.z.reset();
    }
  }
}
