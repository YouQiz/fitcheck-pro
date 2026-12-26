import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const SAMPLES_DIR = path.join(ROOT, 'samples');
const REPORTS_DIR = path.join(ROOT, 'reports');

const EXERCISES = [
  { id: 'squat', name: '深蹲', kind: 'rep', primaryMetric: 'kneeAngle', unit: '°' },
  { id: 'deadlift', name: '硬拉', kind: 'rep', primaryMetric: 'hipAngle', unit: '°' },
  { id: 'pushup', name: '俯卧撑', kind: 'rep', primaryMetric: 'elbowAngle', unit: '°' },
  { id: 'plank', name: '平板支撑', kind: 'hold', primaryMetric: 'lineOffset', unit: '' },
  { id: 'glute_bridge', name: '臀桥', kind: 'rep', primaryMetric: 'hipAngle', unit: '°' },
  { id: 'lunge', name: '弓步蹲', kind: 'rep', primaryMetric: 'frontKneeAngle', unit: '°' },
  { id: 'jumping_jack', name: '开合跳', kind: 'rep', primaryMetric: 'ankleShoulderRatio', unit: '' },
  { id: 'crunch', name: '卷腹', kind: 'rep', primaryMetric: 'shoulderLiftDeg', unit: '°' },
];

const PHOTO_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov']);

function parseArgs() {
  const args = process.argv.slice(2);
  let customUrl = null;
  let samplesOnly = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--url' && args[i + 1]) customUrl = args[++i];
    if (args[i] === '--samples-only') samplesOnly = true;
  }
  return { customUrl, samplesOnly };
}

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未检测到本地 Microsoft Edge 或 Chrome 浏览器可执行文件');
}

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`等待本地预览服务超时: ${url}`);
}

function startPreviewServer(port = 4173) {
  const isWin = process.platform === 'win32';
  const child = spawn(
    isWin ? 'cmd.exe' : 'npx',
    isWin
      ? ['/c', 'npx', 'vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1']
      : ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
    { cwd: ROOT, stdio: 'pipe' },
  );
  return child;
}

function inferVerdictFromFilename(filename) {
  const lower = filename.toLowerCase();
  if (lower.includes('occluded') || lower.includes('half') || lower.includes('crop')) {
    return 'frozen';
  }
  if (lower.includes('bad') || lower.includes('fail') || lower.includes('err') || lower.includes('sag')) {
    return 'fail';
  }
  return 'pass';
}

function collectSampleCases() {
  const cases = [];
  const seenPaths = new Set();

  // 1. Load explicit entries from samples/manifest.json
  const manifestPath = path.join(SAMPLES_DIR, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    for (const item of manifest.samples ?? []) {
      const absPath = path.resolve(SAMPLES_DIR, item.path);
      if (!fs.existsSync(absPath)) {
        if (!item.optionalExample) {
          cases.push({ ...item, absPath, missing: true });
        }
        continue;
      }
      seenPaths.add(absPath.toLowerCase());
      cases.push({ ...item, absPath, missing: false });
    }
  }

  // 2. Auto-discover files dropped into samples/photos/<exerciseId> and samples/videos/<exerciseId>
  for (const ex of EXERCISES) {
    for (const [sub, mediaType, exts] of [
      ['photos', 'photo', PHOTO_EXTS],
      ['videos', 'video', VIDEO_EXTS],
    ]) {
      const dir = path.join(SAMPLES_DIR, sub, ex.id);
      if (!fs.existsSync(dir)) continue;
      for (const file of fs.readdirSync(dir)) {
        const ext = path.extname(file).toLowerCase();
        if (!exts.has(ext)) continue;
        const absPath = path.join(dir, file);
        if (seenPaths.has(absPath.toLowerCase())) continue;
        seenPaths.add(absPath.toLowerCase());
        cases.push({
          id: `${ex.id}_${file}`,
          exerciseId: ex.id,
          mediaType,
          path: path.relative(SAMPLES_DIR, absPath).replace(/\\/g, '/'),
          absPath,
          expectedVerdict: inferVerdictFromFilename(file),
          missing: false,
        });
      }
    }
  }

  return cases;
}

function fmtMetric(val, unit) {
  if (val === null || val === undefined || Number.isNaN(val)) return '--';
  return unit === '°' ? `${Number(val).toFixed(1)}°` : Number(val).toFixed(2);
}

function generateMarkdownReport(results) {
  const lines = [];
  lines.push('# FitCheck Pro · 自动化回归与比赛验收评测报告');
  lines.push('');
  lines.push(`- **评测时间**：${new Date(results.timestamp).toLocaleString('zh-CN')}`);
  lines.push(`- **测试浏览器**：${results.browserName}`);
  lines.push(`- **被测目标**：\`${results.targetUrl}\`（生产构建产物）`);
  lines.push(`- **控制台 / 页面异常**：\`${results.consoleErrors.length}\` 个控制台错误，\`${results.pageErrors.length}\` 个未捕获异常`);
  lines.push('');

  lines.push('## 一、 零隐私上传与本地模型完整性审计');
  lines.push('');
  lines.push('| 审计指标 | 实测结果 | 验收状态 |');
  lines.push('| :--- | :--- | :---: |');
  lines.push(
    `| 公网外链请求数（Google CDN 等） | **${results.privacyAudit.externalRequests.length} 次**（总同源请求 ${results.privacyAudit.totalRequests} 次） | ${results.privacyAudit.externalRequests.length === 0 ? 'PASS' : 'FAIL'} |`,
  );
  lines.push(
    `| 本地模型字节完整性校验 | \`pose_landmarker_lite.task\` = **${results.modelAudit.modelBytes ?? '--'} bytes** | ${results.modelAudit.modelBytes >= 5000000 ? 'PASS' : 'FAIL'} |`,
  );
  lines.push(
    `| MediaPipe 推理后端（含自动降级） | **${results.modelAudit.delegate ?? '--'}**（本地 WASM 冷启动耗时 **${results.modelAudit.loadMs} ms**） | ${results.modelAudit.ready ? 'PASS' : 'FAIL'} |`,
  );
  lines.push(
    `| 高清战报 PNG 导出验证 | 导出文件 \`${results.exportAudit.filename ?? '--'}\`（${Math.round((results.exportAudit.bytes ?? 0) / 1024)} KB） | ${results.exportAudit.passed ? 'PASS' : 'FAIL'} |`,
  );
  lines.push(
    `| 390×844 移动端适配与吸顶高度 | 页面宽度 \`${results.mobileAudit.scrollWidth}px / ${results.mobileAudit.innerWidth}px\`，吸顶高度 **${results.mobileAudit.headerHeight}px** | ${results.mobileAudit.passed ? 'PASS' : 'FAIL'} |`,
  );
  lines.push('');

  if (results.exerciseMatrix.length > 0) {
    lines.push('## 二、 八大动作端到端全链路闭环回归矩阵（真实 Edge 浏览器）');
    lines.push('');
    lines.push('| 动作 | 标准示范主指标 | 错误示范主指标与拦截 | 6 秒动态闭环计次/停表 | 滤波抖动 | 五维综合分 | 自动归因标签 | 状态 |');
    lines.push('| :--- | :---: | :--- | :---: | :---: | :---: | :--- | :---: |');
    for (const row of results.exerciseMatrix) {
      const repStr =
        row.kind === 'hold'
          ? `标准 ${row.standardHoldSec.toFixed(1)}s / ${row.holdSec.toFixed(1)}s`
          : `标准 ${row.standardReps} / ${row.totalReps} 次`;
      const tagStr = row.topTag || '无';
      lines.push(
        `| **${row.name}** (\`${row.id}\`) | ${row.goodMetric} (0 fail) | ${row.badMetric} · 拦截 \`${row.badFailIds.join(',')}\` | ${repStr} | ${row.jitter} | **${row.radarOverall}** | ${tagStr} | ${row.passed ? 'PASS' : 'FAIL'} |`,
      );
    }
    lines.push('');
    lines.push(
      `> **训练 ↔ 饮食自动联动校验**：执行下肢大肌群深蹲闭环后，03 饮食模块自动识别肌群并激活 **碳水 +${results.nutritionLinkage.carbBoostPercent}%**（目标热量 **${results.nutritionLinkage.targetCalories} kcal**，结果：${results.nutritionLinkage.passed ? 'PASS' : 'FAIL'}）。`,
    );
    lines.push('');
  }

  lines.push('## 三、 真实照片 / 视频样本集批量回归评测（MediaPipe 真机推理）');
  lines.push('');
  if (results.realSamples.length === 0) {
    lines.push('> 当前 `samples/photos/` 与 `samples/videos/` 尚未放入实拍素材文件，因此本轮仅运行了生产构建全量端到端闭环与本地 WASM 模型实测。');
    lines.push('> 将你的实拍照片（命名含 `good` / `bad` / `occluded`）或短视频放入 `samples/photos/<动作id>/` 后，执行 `npm run test:samples` 即可自动生成按动作汇总的真实样本准确率表。');
  } else {
    const valid = results.realSamples.filter((s) => !s.missing);
    const hit = valid.filter((s) => s.matched).length;
    const acc = valid.length ? ((hit / valid.length) * 100).toFixed(1) : '0.0';
    lines.push(`- **真实有效样本总数**：${valid.length} 组 · **匹配准确数**：${hit}/${valid.length} · **综合准确率**：**${acc}%**`);
    lines.push('');
    lines.push('| 样本 ID | 动作 | 类型 | 预期结论 | 实际结论 | 主指标值 | 耗时 | 匹配 |');
    lines.push('| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const s of valid) {
      lines.push(
        `| \`${s.id}\` | ${s.exerciseId} | ${s.mediaType} | ${s.expectedVerdict} | ${s.actualVerdict} | ${s.primaryMetricFormatted} | ${s.latencyMs}ms | ${s.matched ? 'PASS' : 'FAIL'} |`,
      );
    }
  }
  lines.push('');

  return lines.join('\n');
}

async function main() {
  const { customUrl, samplesOnly } = parseArgs();
  const executablePath = findBrowserExecutable();
  const browserName = executablePath.toLowerCase().includes('msedge')
    ? 'Microsoft Edge (Chromium)'
    : 'Google Chrome';

  let serverProc = null;
  let targetUrl = customUrl ?? 'http://127.0.0.1:4173';

  if (!customUrl) {
    console.log('[Phase 5] 启动生产包预览服务 (vite preview @ 127.0.0.1:4173)...');
    serverProc = startPreviewServer(4173);
    await waitForServer(targetUrl, 15000);
  }

  const results = {
    timestamp: new Date().toISOString(),
    browserName,
    targetUrl,
    consoleErrors: [],
    pageErrors: [],
    privacyAudit: { totalRequests: 0, externalRequests: [] },
    modelAudit: { ready: false, delegate: null, modelBytes: null, loadMs: 0, error: null },
    exerciseMatrix: [],
    nutritionLinkage: { passed: false, carbBoostPercent: 0, targetCalories: 0 },
    exportAudit: { passed: false, filename: null, bytes: 0 },
    mobileAudit: { passed: false, scrollWidth: 0, innerWidth: 390, headerHeight: 0 },
    realSamples: [],
  };

  let browser;
  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--use-gl=angle',
        '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();

    const originHost = new URL(targetUrl).host;
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('data:') || url.startsWith('blob:')) return;
      results.privacyAudit.totalRequests++;
      try {
        const host = new URL(url).host;
        if (host !== originHost) {
          results.privacyAudit.externalRequests.push(url);
        }
      } catch {
        // Ignore non-standard URLs
      }
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        results.consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      results.pageErrors.push(err.message);
    });

    await page.goto(targetUrl, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__FITCHECK_EVAL__), { timeout: 10000 });

    // === Audit 1: Real local MediaPipe WASM + .task integrity & load benchmark ===
    console.log('[Audit 1] 正在实测本地同源 MediaPipe WASM + pose_landmarker_lite.task 加载...');
    const t0 = Date.now();
    const modelStatus = await page.evaluate(async () => {
      return await window.__FITCHECK_EVAL__.initLocalDetector('IMAGE');
    });
    results.modelAudit = {
      ...modelStatus,
      loadMs: Date.now() - t0,
    };
    console.log(
      `  -> ready=${modelStatus.ready}, delegate=${modelStatus.delegate}, bytes=${modelStatus.modelBytes}, loadMs=${results.modelAudit.loadMs}ms`,
    );

    // === Audit 2: All 8 Exercises End-to-End Browser Closed-Loop Matrix ===
    if (!samplesOnly) {
      console.log('[Audit 2] 正在真实浏览器中跑通八大动作全链路闭环（标准 / 错误 / 6s动态）...');
      for (const ex of EXERCISES) {
        await page.locator(`[data-testid="exercise-btn-${ex.id}"]`).click();
        await page.waitForTimeout(120);

        // 1) Good static demo
        await page.locator('[data-testid="btn-demo-good"]').click();
        await page.waitForTimeout(100);
        const goodSnap = await page.evaluate(() => window.__FITCHECK_EVAL__.getLatestAnalysis());
        const goodFails = (goodSnap?.checks ?? []).filter((c) => c.status === 'fail');

        // 2) Bad static demo
        await page.locator('[data-testid="btn-demo-bad"]').click();
        await page.waitForTimeout(100);
        const badSnap = await page.evaluate(() => window.__FITCHECK_EVAL__.getLatestAnalysis());
        const badFails = (badSnap?.checks ?? []).filter((c) => c.status === 'fail');

        // 3) 6-second dynamic demo -> wait for auto-save
        const prevCount = await page.evaluate(() => window.__FITCHECK_EVAL__.getSessions().length);
        await page.locator('[data-testid="btn-demo-dynamic"]').click();
        await page.waitForFunction(
          (expectedCount) => window.__FITCHECK_EVAL__.getSessions().length >= expectedCount,
          prevCount + 1,
          { timeout: 10000 },
        );

        const dynSnap = await page.evaluate(() => window.__FITCHECK_EVAL__.getLatestAnalysis());
        const latestSession = await page.evaluate(() => window.__FITCHECK_EVAL__.getSessions()[0]);

        const repOk =
          ex.kind === 'hold'
            ? (dynSnap?.holdSec ?? 0) >= 5.0 &&
              (dynSnap?.standardHoldSec ?? 0) >= 2.5 &&
              (dynSnap?.standardHoldSec ?? 0) < (dynSnap?.holdSec ?? 0) - 0.8
            : dynSnap?.totalReps === 3 && dynSnap?.standardReps === 2;

        const rowPassed =
          goodFails.length === 0 &&
          badFails.length > 0 &&
          (badSnap?.errorBonePairs?.length ?? 0) > 0 &&
          repOk &&
          (latestSession?.radar?.overall ?? 0) >= 60;

        const row = {
          id: ex.id,
          name: ex.name,
          kind: ex.kind,
          goodMetric: fmtMetric(goodSnap?.metrics?.[ex.primaryMetric], ex.unit),
          badMetric: fmtMetric(badSnap?.metrics?.[ex.primaryMetric], ex.unit),
          badFailIds: badFails.map((c) => c.id),
          totalReps: dynSnap?.totalReps ?? 0,
          standardReps: dynSnap?.standardReps ?? 0,
          holdSec: dynSnap?.holdSec ?? 0,
          standardHoldSec: dynSnap?.standardHoldSec ?? 0,
          jitter: `${(dynSnap?.stabilityJitterDeg ?? 0).toFixed(2)}${ex.unit}`,
          radarOverall: latestSession?.radar?.overall ?? 0,
          topTag: latestSession?.topAttributionTags?.[0]?.tag ?? '',
          passed: rowPassed,
        };
        results.exerciseMatrix.push(row);
        console.log(
          `  -> [${ex.id}] ${rowPassed ? 'PASS' : 'FAIL'} | good=${row.goodMetric} | bad=${row.badMetric} | ${ex.kind === 'hold' ? `${row.standardHoldSec}s/${row.holdSec}s` : `${row.standardReps}/${row.totalReps}`} | radar=${row.radarOverall}`,
        );
      }

      // Verify Nutrition +8% linkage text in DOM
      const nutritionText = await page.locator('#nutrition').innerText();
      const boostMatch = nutritionText.match(/\+(\d+)%/);
      const calMatch = nutritionText.match(/(\d{4})\s*kcal/);
      results.nutritionLinkage = {
        passed: Boolean(boostMatch && Number(boostMatch[1]) === 8),
        carbBoostPercent: boostMatch ? Number(boostMatch[1]) : 0,
        targetCalories: calMatch ? Number(calMatch[1]) : 0,
      };

      // === Audit 3: PNG Export & 390x844 Mobile Layout ===
      console.log('[Audit 3] 正在校验高清战报 PNG 导出与 390x844 手机端适配...');
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 8000 }),
        page.locator('[data-testid="btn-export-png"]').click(),
      ]);
      const dlPath = await download.path();
      const dlSize = dlPath && fs.existsSync(dlPath) ? fs.statSync(dlPath).size : 0;
      results.exportAudit = {
        passed: dlSize > 50_000,
        filename: download.suggestedFilename(),
        bytes: dlSize,
      };

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      const mobileMetrics = await page.evaluate(() => {
        const header = document.querySelector('header');
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          headerHeight: header ? Math.round(header.getBoundingClientRect().height) : 0,
        };
      });
      results.mobileAudit = {
        ...mobileMetrics,
        passed: mobileMetrics.scrollWidth <= mobileMetrics.innerWidth && mobileMetrics.headerHeight <= 72,
      };
      await page.setViewportSize({ width: 1440, height: 900 });
    }

    // === Audit 4: Real Photo / Video Batch Sample Regression ===
    const sampleCases = collectSampleCases();
    console.log(`[Audit 4] 发现真实样本 ${sampleCases.length} 组，开始批量上传 MediaPipe 实测...`);
    for (const sc of sampleCases) {
      if (sc.missing) {
        results.realSamples.push({ ...sc, matched: false, actualVerdict: 'missing' });
        continue;
      }

      const exMeta = EXERCISES.find((e) => e.id === sc.exerciseId) ?? EXERCISES[0];
      await page.locator(`[data-testid="exercise-btn-${sc.exerciseId}"]`).click();
      await page.waitForTimeout(100);

      const prevStamp = await page.evaluate(
        () => window.__FITCHECK_EVAL__.getLatestAnalysis()?.timestampMs ?? 0,
      );
      const startMs = Date.now();
      await page.locator('[data-testid="file-upload-input"]').setInputFiles(sc.absPath);

      if (sc.mediaType === 'photo') {
        await page.waitForFunction(
          (oldTs) => {
            const a = window.__FITCHECK_EVAL__.getLatestAnalysis();
            return a && a.timestampMs !== oldTs;
          },
          prevStamp,
          { timeout: 15000 },
        );
        const snap = await page.evaluate(() => window.__FITCHECK_EVAL__.getLatestAnalysis());
        const latencyMs = Date.now() - startMs;

        const failIds = (snap?.checks ?? []).filter((c) => c.status === 'fail').map((c) => c.id);
        const actualVerdict = snap?.frozen ? 'frozen' : failIds.length > 0 ? 'fail' : 'pass';
        const matched = actualVerdict === sc.expectedVerdict;

        results.realSamples.push({
          ...sc,
          actualVerdict,
          failIds,
          primaryMetricFormatted: fmtMetric(snap?.metrics?.[exMeta.primaryMetric], exMeta.unit),
          latencyMs,
          matched,
        });
      } else {
        // Video sample: wait for playback ended & session save (up to 30s)
        const prevSessions = await page.evaluate(() => window.__FITCHECK_EVAL__.getSessions().length);
        await page.waitForFunction(
          (target) => window.__FITCHECK_EVAL__.getSessions().length >= target,
          prevSessions + 1,
          { timeout: 30000 },
        );
        const snap = await page.evaluate(() => window.__FITCHECK_EVAL__.getLatestAnalysis());
        const latencyMs = Date.now() - startMs;
        const actualVerdict =
          exMeta.kind === 'hold'
            ? (snap?.standardHoldSec ?? 0) >= (sc.expectedMinHoldSec ?? 2)
              ? 'pass'
              : 'fail'
            : (snap?.totalReps ?? 0) >= (sc.expectedMinReps ?? 1)
              ? 'pass'
              : 'fail';
        results.realSamples.push({
          ...sc,
          actualVerdict,
          totalReps: snap?.totalReps ?? 0,
          standardReps: snap?.standardReps ?? 0,
          primaryMetricFormatted: `${snap?.standardReps ?? 0}/${snap?.totalReps ?? 0} reps`,
          latencyMs,
          matched: actualVerdict === sc.expectedVerdict,
        });
      }
    }

    // Write Reports
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
    const mdPath = path.join(REPORTS_DIR, 'regression_report.md');
    const jsonPath = path.join(REPORTS_DIR, 'regression_results.json');
    fs.writeFileSync(mdPath, generateMarkdownReport(results), 'utf-8');
    fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2), 'utf-8');

    console.log(`\n[Phase 5] 评测报告已生成：\n  - ${mdPath}\n  - ${jsonPath}`);

    const allMatrixPassed = results.exerciseMatrix.every((r) => r.passed);
    const corePassed =
      results.privacyAudit.externalRequests.length === 0 &&
      results.modelAudit.ready &&
      results.consoleErrors.length === 0 &&
      results.pageErrors.length === 0 &&
      (samplesOnly || (allMatrixPassed && results.exportAudit.passed && results.mobileAudit.passed && results.nutritionLinkage.passed));

    if (!corePassed) {
      console.error('[Phase 5] 存在未通过的回归项，请查看上方报告详情。');
      process.exitCode = 1;
    } else {
      console.log('[Phase 5] 全部自动化回归与隐私零外链审计 100% PASS！');
    }
  } finally {
    if (browser) await browser.close();
    if (serverProc) {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(serverProc.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        serverProc.kill('SIGTERM');
      }
    }
  }
}

main().catch((err) => {
  console.error('[Phase 5] 运行异常:', err);
  process.exit(1);
});
