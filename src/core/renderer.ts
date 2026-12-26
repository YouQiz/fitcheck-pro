import { EXERCISES } from '@/config/exercises';
import { LM, SKELETON_CONNECTIONS, type Landmark } from '@/types/pose';
import type { FrameAnalysis } from '@/types/session';

export interface RenderOptions {
  /** True when parent video+canvas container applies CSS scaleX(-1); drawPill un-mirrors text locally */
  mirrored: boolean;
  /** Draw dark sport-tech blueprint grid backdrop (used in Synthetic Demo modes with no video/photo) */
  drawSyntheticBackdrop: boolean;
  /** Optional subtitle pill inside synthetic viewport */
  demoBannerText?: string;
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/**
 * Draws a crisp label pill that stays readable even when the canvas parent is CSS scaleX(-1) mirrored.
 */
function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  accentColor: string,
  mirrored: boolean,
): void {
  ctx.save();
  ctx.font = '600 12px "Inter", "PingFang SC", system-ui, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 8;
  const boxW = metrics.width + padX * 2;
  const boxH = 22;

  ctx.translate(x, y);
  if (mirrored) {
    ctx.scale(-1, 1);
  }

  const rx = -boxW / 2;
  const ry = -boxH / 2;
  const r = 6;

  ctx.fillStyle = 'rgba(7, 11, 18, 0.86)';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.4;

  ctx.beginPath();
  ctx.moveTo(rx + r, ry);
  ctx.lineTo(rx + boxW - r, ry);
  ctx.quadraticCurveTo(rx + boxW, ry, rx + boxW, ry + r);
  ctx.lineTo(rx + boxW, ry + boxH - r);
  ctx.quadraticCurveTo(rx + boxW, ry + boxH, rx + boxW - r, ry + boxH);
  ctx.lineTo(rx + r, ry + boxH);
  ctx.quadraticCurveTo(rx, ry + boxH, rx, ry + boxH - r);
  ctx.lineTo(rx, ry + r);
  ctx.quadraticCurveTo(rx, ry, rx + r, ry);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#F3F7FF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}

function drawSyntheticBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  analysis: FrameAnalysis,
  banner?: string,
): void {
  // Deep obsidian radial glow
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  grad.addColorStop(0, '#121D31');
  grad.addColorStop(1, '#070B12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle sport-tech grid
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  const step = 32;
  for (let gx = 0; gx < w; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // Ground reference plane
  const groundY = h * 0.86;
  ctx.strokeStyle = 'rgba(198, 255, 0, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(w * 0.1, groundY);
  ctx.lineTo(w * 0.9, groundY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle biomechanical silhouette head ring if nose landmark exists
  if (analysis.landmarks?.[LM.NOSE]) {
    const nose = analysis.landmarks[LM.NOSE];
    ctx.strokeStyle = 'rgba(198, 255, 0, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(nose.x * w, nose.y * h, Math.max(14, Math.min(w, h) * 0.042), 0, Math.PI * 2);
    ctx.stroke();
  }

  if (banner) {
    ctx.font = '600 11px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(198, 255, 0, 0.72)';
    ctx.textAlign = 'left';
    ctx.fillText(banner, 16, 24);
  }
  ctx.restore();
}

export function renderPoseFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  analysis: FrameAnalysis | null,
  options: RenderOptions,
): void {
  ctx.clearRect(0, 0, width, height);

  if (!analysis) {
    if (options.drawSyntheticBackdrop) {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#0D1524');
      grad.addColorStop(1, '#070B12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    return;
  }

  if (options.drawSyntheticBackdrop) {
    drawSyntheticBackdrop(ctx, width, height, analysis, options.demoBannerText);
  }

  const lms = analysis.landmarks;
  if (!lms || lms.length < 33) return;

  const errorKeys = new Set(analysis.errorBonePairs.map(([a, b]) => pairKey(a, b)));
  const occludedKeys = new Set(analysis.occludedBonePairs.map(([a, b]) => pairKey(a, b)));

  // 1. Multi-person subject lock corner frame when >1 people detected
  if (analysis.subjectBox && analysis.detectedPersonCount > 1) {
    const { minX, minY, maxX, maxY } = analysis.subjectBox;
    const x1 = Math.max(8, minX * width - 12);
    const y1 = Math.max(8, minY * height - 12);
    const x2 = Math.min(width - 8, maxX * width + 12);
    const y2 = Math.min(height - 8, maxY * height + 12);
    const corner = 16;

    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2;
    const corners: Array<[number, number, number, number, number, number]> = [
      [x1, y1 + corner, x1, y1, x1 + corner, y1],
      [x2 - corner, y1, x2, y1, x2, y1 + corner],
      [x1, y2 - corner, x1, y2, x1 + corner, y2],
      [x2 - corner, y2, x2, y2, x2, y2 - corner],
    ];
    for (const [ax, ay, bx, by, cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Draw shoulder-ankle reference line for plank / pushup so offset is visually obvious
  if (analysis.exerciseId === 'plank' || analysis.exerciseId === 'pushup') {
    const o = analysis.activeSide === 'right' ? 1 : 0;
    const s = lms[LM.LEFT_SHOULDER + o];
    const a = lms[LM.LEFT_ANKLE + o];
    ctx.save();
    ctx.strokeStyle =
      errorKeys.size > 0 ? 'rgba(255, 59, 92, 0.55)' : 'rgba(198, 255, 0, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(s.x * width, s.y * height);
    ctx.lineTo(a.x * width, a.y * height);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Draw skeleton bones (normal lime / occluded gray dashed / error crimson glow)
  ctx.save();
  ctx.lineCap = 'round';
  for (const [aIdx, bIdx] of SKELETON_CONNECTIONS) {
    const a: Landmark = lms[aIdx];
    const b: Landmark = lms[bIdx];
    const key = pairKey(aIdx, bIdx);

    const isError = errorKeys.has(key);
    const isOccluded = occludedKeys.has(key);

    ctx.beginPath();
    ctx.moveTo(a.x * width, a.y * height);
    ctx.lineTo(b.x * width, b.y * height);

    if (isOccluded) {
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 0;
    } else if (isError) {
      ctx.setLineDash([]);
      ctx.strokeStyle = '#FF3B5C';
      ctx.lineWidth = 5;
      ctx.shadowColor = 'rgba(255, 59, 92, 0.85)';
      ctx.shadowBlur = 14;
    } else {
      ctx.setLineDash([]);
      ctx.strokeStyle = analysis.frozen ? '#64748B' : '#C6FF00';
      ctx.lineWidth = 3.2;
      ctx.shadowColor = analysis.frozen ? 'transparent' : 'rgba(198, 255, 0, 0.45)';
      ctx.shadowBlur = 8;
    }
    ctx.stroke();
  }
  ctx.restore();

  // 4. Draw key joints
  const keyJoints = [
    LM.LEFT_SHOULDER,
    LM.RIGHT_SHOULDER,
    LM.LEFT_ELBOW,
    LM.RIGHT_ELBOW,
    LM.LEFT_WRIST,
    LM.RIGHT_WRIST,
    LM.LEFT_HIP,
    LM.RIGHT_HIP,
    LM.LEFT_KNEE,
    LM.RIGHT_KNEE,
    LM.LEFT_ANKLE,
    LM.RIGHT_ANKLE,
  ];
  const errorJoints = new Set<number>();
  for (const [a, b] of analysis.errorBonePairs) {
    errorJoints.add(a);
    errorJoints.add(b);
  }

  for (const idx of keyJoints) {
    const pt = lms[idx];
    const vis = pt.visibility ?? 1;
    const isErr = errorJoints.has(idx);
    ctx.save();
    ctx.beginPath();
    ctx.arc(pt.x * width, pt.y * height, isErr ? 6 : 4.2, 0, Math.PI * 2);
    ctx.fillStyle = vis < 0.5 ? '#64748B' : isErr ? '#FF3B5C' : '#0B1220';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = vis < 0.5 ? '#94A3B8' : isErr ? '#FFF1F3' : '#C6FF00';
    ctx.stroke();
    ctx.restore();
  }

  // 5. Draw live biomechanical angle pill near primary joint (mirror-safe!)
  const config = EXERCISES[analysis.exerciseId];
  const primaryVal = analysis.metrics[config.primaryMetricId];
  const primaryDef = config.metrics.find((m) => m.id === config.primaryMetricId);

  if (primaryVal !== null && primaryVal !== undefined && primaryDef) {
    const o = analysis.activeSide === 'right' ? 1 : 0;
    let anchorIdx: number = LM.LEFT_KNEE + o;
    if (analysis.exerciseId === 'pushup') anchorIdx = LM.LEFT_ELBOW + o;
    else if (analysis.exerciseId === 'plank' || analysis.exerciseId === 'deadlift' || analysis.exerciseId === 'glute_bridge')
      anchorIdx = LM.LEFT_HIP + o;
    else if (analysis.exerciseId === 'crunch') anchorIdx = LM.LEFT_SHOULDER + o;
    else if (analysis.exerciseId === 'jumping_jack') anchorIdx = LM.NOSE;

    const anchor = lms[anchorIdx];
    const px = Math.max(66, Math.min(width - 66, anchor.x * width + 34));
    const py = Math.max(24, Math.min(height - 24, anchor.y * height - 18));

    const formatted =
      primaryDef.unit === '°'
        ? `${primaryDef.label} ${Math.round(primaryVal)}°`
        : `${primaryDef.label} ${primaryVal >= 0 && primaryDef.unit === 'offset' ? '+' : ''}${primaryVal.toFixed(2)}`;

    const pillColor =
      analysis.activeAlertSeverity === 'error'
        ? '#FF3B5C'
        : analysis.activeAlertSeverity === 'warn'
          ? '#F59E0B'
          : '#C6FF00';

    drawPill(ctx, px, py, formatted, pillColor, options.mirrored);
  }
}
