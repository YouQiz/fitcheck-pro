import type { NutritionPlan, SessionRecord } from '@/types/session';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Generates and downloads a high-DPI sport-tech dark HUD training report PNG
 * directly via Canvas 2D (100% offline, zero external image CORS issues).
 */
export function exportReportCardPng(
  session: SessionRecord,
  nutrition: NutritionPlan,
): void {
  const W = 900;
  const H = 1180;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0B1220');
  bg.addColorStop(1, '#05080F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Top neon accent bar
  ctx.fillStyle = '#C6FF00';
  ctx.fillRect(48, 44, 100, 5);

  // Header
  ctx.fillStyle = '#C6FF00';
  ctx.font = '700 15px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('FITCHECK PRO · AI 生物力学训练复盘战报', 48, 78);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 42px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText(`${session.exerciseName} 训练报告`, 48, 130);

  const dateStr = new Date(session.createdAt).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 16px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText(`生成时间：${dateStr}   ·   100% 本地端侧推理（0 隐私上传）`, 48, 164);

  // Overall score badge on right
  ctx.save();
  roundRect(ctx, W - 210, 52, 162, 118, 16);
  ctx.fillStyle = 'rgba(198, 255, 0, 0.1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(198, 255, 0, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#C6FF00';
  ctx.font = '800 50px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${session.radar.overall || session.accuracy}`, W - 129, 116);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 14px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('综合动作评分', W - 129, 148);
  ctx.restore();

  // 2. KPI Cards row
  const kpis =
    session.kind === 'hold'
      ? [
          { label: '标准保持时长', value: `${session.standardHoldSec.toFixed(1)}s`, accent: '#C6FF00' },
          { label: '总计训练时长', value: `${session.holdSec.toFixed(1)}s`, accent: '#38BDF8' },
          { label: '稳定达标率', value: `${session.accuracy}%`, accent: '#C6FF00' },
          { label: '体态对称分', value: `${session.radar.symmetry}`, accent: '#A78BFA' },
        ]
      : [
          { label: '标准达标计次', value: `${session.standardReps} / ${session.totalReps}`, accent: '#C6FF00' },
          { label: '动作达标率', value: `${session.accuracy}%`, accent: '#38BDF8' },
          { label: '核心稳定度', value: `${session.radar.stability}`, accent: '#C6FF00' },
          { label: '体态对称分', value: `${session.radar.symmetry}`, accent: '#A78BFA' },
        ];

  const cardW = 190;
  kpis.forEach((k, idx) => {
    const x = 48 + idx * (cardW + 14);
    roundRect(ctx, x, 200, cardW, 102, 14);
    ctx.fillStyle = '#111A2B';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 14px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(k.label, x + 18, 232);

    ctx.fillStyle = k.accent;
    ctx.font = '800 30px "Inter", system-ui, sans-serif';
    ctx.fillText(k.value, x + 18, 278);
  });

  // 3. Left panel: 5-Dim Radar Chart; Right panel: Attribution & Telemetry Summary
  roundRect(ctx, 48, 330, 392, 370, 16);
  ctx.fillStyle = '#0E1726';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.stroke();

  ctx.fillStyle = '#F1F5F9';
  ctx.font = '700 18px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('五维生物力学雷达评估', 72, 368);

  const cx = 244;
  const cy = 532;
  const radius = 112;
  const dims = [
    { label: '幅度深度', val: session.radar.depth || session.accuracy },
    { label: '核心稳定', val: session.radar.stability || 85 },
    { label: '左右对称', val: session.radar.symmetry || 90 },
    { label: '节奏控制', val: session.radar.tempo || 85 },
    { label: '标准达标', val: session.radar.accuracy || session.accuracy },
  ];

  // Radar rings
  for (let ring = 1; ring <= 4; ring++) {
    const r = (radius * ring) / 4;
    ctx.beginPath();
    dims.forEach((_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / dims.length;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.stroke();
  }

  // Radar polygon
  ctx.beginPath();
  dims.forEach((d, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / dims.length;
    const r = radius * (Math.max(15, Math.min(100, d.val)) / 100);
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(198, 255, 0, 0.22)';
  ctx.fill();
  ctx.strokeStyle = '#C6FF00';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Radar labels
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 13px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.textAlign = 'center';
  dims.forEach((d, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / dims.length;
    const lx = cx + Math.cos(a) * (radius + 26);
    const ly = cy + Math.sin(a) * (radius + 20);
    ctx.fillText(`${d.label} ${d.val}`, lx, ly);
  });
  ctx.textAlign = 'left';

  // Right panel: Error Attribution + Rep Telemetry Curve
  roundRect(ctx, 460, 330, 392, 370, 16);
  ctx.fillStyle = '#0E1726';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.stroke();

  ctx.fillStyle = '#F1F5F9';
  ctx.font = '700 18px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('高频错因诊断与动作波形', 484, 368);

  if (session.topAttributionTags.length === 0) {
    roundRect(ctx, 484, 392, 344, 52, 10);
    ctx.fillStyle = 'rgba(198, 255, 0, 0.1)';
    ctx.fill();
    ctx.fillStyle = '#C6FF00';
    ctx.font = '600 15px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillText('✓ 本组无明显动作代偿，姿态非常标准！', 502, 424);
  } else {
    session.topAttributionTags.slice(0, 3).forEach((item, idx) => {
      const y = 392 + idx * 44;
      roundRect(ctx, 484, y, 344, 34, 8);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.fill();
      ctx.fillStyle = '#FBBF24';
      ctx.font = '600 14px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillText(`主要提示：${item.tag}（触发 ${item.count} 次）`, 498, y + 22);
    });
  }

  // Sparkline of all rep waveform points
  const allPts = session.repTelemetries.flatMap((r) => r.points);
  const plotX = 484;
  const plotY = 538;
  const plotW = 344;
  const plotH = 134;
  roundRect(ctx, plotX, plotY, plotW, plotH, 10);
  ctx.fillStyle = '#080D17';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
  ctx.stroke();

  if (allPts.length > 2) {
    const vals = allPts.map((p) => p.primaryValue);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(1, maxV - minV);

    ctx.beginPath();
    allPts.forEach((p, idx) => {
      const px = plotX + 12 + (idx / (allPts.length - 1)) * (plotW - 24);
      const py = plotY + plotH - 18 - ((p.primaryValue - minV) / span) * (plotH - 36);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Mark faulty points in crimson
    allPts.forEach((p, idx) => {
      if (!p.hasError) return;
      const px = plotX + 12 + (idx / (allPts.length - 1)) * (plotW - 24);
      const py = plotY + plotH - 18 - ((p.primaryValue - minV) / span) * (plotH - 36);
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#FF3B5C';
      ctx.fill();
    });
  } else {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 13px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillText('静态/短时测试波形已归档', plotX + 90, plotY + 72);
  }

  // 4. Bottom Nutrition Linkage Section
  roundRect(ctx, 48, 728, 804, 384, 16);
  ctx.fillStyle = '#0E1726';
  ctx.fill();
  ctx.strokeStyle = 'rgba(198, 255, 0, 0.25)';
  ctx.stroke();

  ctx.fillStyle = '#C6FF00';
  ctx.font = '700 18px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('今日训练 ↔ 离线营养联动配比（Mifflin-St Jeor）', 72, 768);

  const boostLabel =
    nutrition.carbBoostPercent > 0
      ? `已联动今日训练肌群（${nutrition.trainedMusclesToday.slice(0, 3).join(' / ')}）· 碳水自动 +${nutrition.carbBoostPercent}%`
      : '休息日基础营养配比';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 14px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText(
    `BMR ${nutrition.bmr} kcal  ·  TDEE ${nutrition.tdee} kcal  ·  目标 ${nutrition.targetCalories} kcal   |   ${boostLabel}`,
    72,
    798,
  );

  // Macro summary pills
  const macros = [
    { label: '蛋白质 Protein', val: `${nutrition.proteinG}g`, color: '#38BDF8' },
    { label: '碳水 Carbs', val: `${nutrition.carbsG}g`, color: '#C6FF00' },
    { label: '脂肪 Fat', val: `${nutrition.fatG}g`, color: '#F59E0B' },
  ];
  macros.forEach((m, i) => {
    const mx = 72 + i * 258;
    roundRect(ctx, mx, 820, 240, 62, 10);
    ctx.fillStyle = '#131F35';
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 13px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(m.label, mx + 16, 845);
    ctx.fillStyle = m.color;
    ctx.font = '800 22px "Inter", system-ui, sans-serif';
    ctx.fillText(m.val, mx + 16, 872);
  });

  // 4 meals compact grid
  nutrition.meals.forEach((meal, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const mx = 72 + col * 386;
    const my = 902 + row * 98;
    roundRect(ctx, mx, my, 370, 84, 10);
    ctx.fillStyle = '#09101C';
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 14px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(`${meal.name} (${meal.ratioPercent}%)  ·  ${meal.calories} kcal`, mx + 14, my + 26);

    const foodSummary = meal.foods.map((f) => `${f.name} ${f.grams}g`).join(' · ');
    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 12px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(foodSummary.slice(0, 42), mx + 14, my + 56);
  });

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px "Inter", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('FitCheck Pro · Pure Browser WASM + MediaPipe PoseLandmarker · Local Privacy First', 48, H - 24);

  // Trigger download
  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = `FitCheck-Pro-${session.exerciseId}-${Date.now()}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
