# FitCheck Pro · 纯前端 AI 健身动作纠错私教工作台

<p align="center">
  <strong>100% 本地浏览器端推理（0 隐私上传）· 33 关键点实时角度判定 · 单次动作波形回放 · 五维雷达评估 · 离线训练饮食闭环</strong>
</p>

<p align="center">
  <a href="https://youqiz.github.io/fitcheck-pro/"><strong>在线体验（免登录 · 电脑/手机点开即用）</strong></a>
  ·
  <a href="docs/COMPETITION_SUBMISSION.md">参赛作品完整说明</a>
  ·
  <a href="reports/regression_report.md">自动化回归评测报告</a>
  ·
  <a href="DEPLOY.md">多平台部署指南</a>
</p>

---

## 30 秒快速体验（无需摄像头）

直接访问 **[https://youqiz.github.io/fitcheck-pro/](https://youqiz.github.io/fitcheck-pro/)**，点击页面顶部「**免摄像头 30 秒极速体验**」工具条即可跑通全链路：

1. **① 标准绿勾示范**：查看单帧确定性推理与全绿达标清单。
2. **② 错误标红报警**：直观看到浅蹲/塌腰时的红线发光高亮骨段、红色角度进度条与中文语音纠偏。
3. **③ 6 秒动态闭环演示**：30 FPS 固定步长插值驱动真实状态机，完整演示「标准计次 1/1 → 错误姿态标红不加标准分 1/2 → 纠正达标 2/3」→ 自动生成 **Recharts 波形回放与五维雷达** → 生成琥珀色**错误归因标签** → 自动联动 **03 饮食模块（大肌群训练日碳水 +8%）** → 一键导出**高清 PNG 训练复盘战报**。

---

## 核心特性与差异化亮点

| 维度 | 能力说明 |
| :--- | :--- |
| **100% 隐私与国内秒开** | 同源本地托管 `pose_landmarker_lite.task`（5,777,746 字节）与 MediaPipe WASM；实测 **0 次公网外链请求**，本地 GPU 冷启动 **407 ms**，WebGL 不可用时无缝降级 CPU。 |
| **零硬编码声明式引擎** | 所有动作阈值、相位转换（`enter` AND / `enterAny` OR）与校验模式（`reach` / `hold` / `warn`）统一沉淀在 [exercises.ts](src/config/exercises.ts)；支持 `新手 / 标准 / 严格` 三档切换及侧栏「**可解释规则透视**」。 |
| **八大动作 + 组合训练** | 覆盖下肢（深蹲、硬拉、臀桥、弓步蹲）、上肢（俯卧撑）、核心（平板支撑、卷腹）、有氧（开合跳），内置「下肢轰炸日 / 核心雕刻日 / 全身燃脂日」串联训练。 |
| **工程级质量门禁** | 髋心归一化 + One Euro 自适应滤波；`selectPrimaryPose` 锁定前景最大主体屏蔽镜中人影与路人；低置信度 `<0.5` 绘制灰色虚线并冻结数值；CSS `scaleX(-1)` 与局部反向缩放 `drawPill()` 彻底解耦自拍镜像。 |
| **波形遥测与战报闭环** | 记录每次动作的离心/向心耗时、峰谷角度与抖动标准差；支持点击单次计次复盘、五维能力雷达评估、Mifflin-St Jeor 离线饮食联动以及 Canvas 原生导出高清 PNG 复盘战报。 |

---

## 系统架构：高频 CV 与低频 UI 双循环解耦

```mermaid
flowchart TD
    Input["输入源: 摄像头 / 本地视频 / 照片 / 6秒关键帧演示"] --> Detector["core/detector.ts (同源本地 MediaPipe + GPU/CPU降级)"]
    Detector --> Stabilize["core/stabilize.ts (主目标锁定 + 低置信度遮挡冻结)"]
    Stabilize --> Filter["core/filter.ts (髋心局部归一化 + One Euro 滤波)"]
    Filter --> Engine["core/engine.ts + config/exercises.ts (声明式相位状态机)"]

    Engine -->|"30-60 FPS 直绘 Canvas"| Renderer["core/renderer.ts (红线高亮 / 灰色虚线 / 防镜像气泡)"]
    Engine -->|"单次动作采样"| Telemetry["core/telemetry.ts (峰谷波形 + 节奏 + 五维雷达)"]
    Engine -->|"3.5s/7s 节流播报"| Voice["features/voiceCoach.ts (Web Speech 中文语音)"]
    Engine -->|"~10 Hz 节流桥接"| Store["stores/useAppStore.ts (Zustand + localStorage)"]

    Store --> UI["React HUD / Recharts 波形与雷达图表"]
    Store --> Nutrition["features/nutrition.ts (Mifflin-St Jeor + 大肌群碳水 +8%)"]
    Store --> Report["features/reportCard.ts (Canvas 高清战报 PNG 导出)"]
```

---

## 自动化回归验收实测数据

基于 `Vitest`（核心算法单测）+ `Playwright + Microsoft Edge`（生产包端到端闭环回归，详见 [regression_report.md](reports/regression_report.md)）：

- **核心算法单元测试**：`28 / 28 PASS`（覆盖 8 大动作正反例与闭环计次、遮挡冻结、多目标锁定、One Euro 抑抖、饮食 `+8%` 联动）
- **隐私零外链审计**：公网外链请求 **`0` 次**（100% 本地同源），控制台错误 **`0`**，未捕获异常 **`0`**
- **本地模型与性能**：`pose_landmarker_lite.task` = `5,777,746 bytes`，GPU 冷启动 **`407 ms`**
- **移动端适配**：`390×844` 窄屏宽度 `390px / 390px` 零溢出，吸顶导航高度 **`62px`**
- **八大动作端到端实测**：

| 动作 | 标准示范主指标 | 错误拦截与标红 | 6 秒动态闭环 | 五维综合分 | 自动归因标签 | 状态 |
| :--- | :---: | :--- | :---: | :---: | :--- | :---: |
| **深蹲** (`squat`) | `74.2°` | `118.9°` (`squat_depth`) | `2 / 3` 次 | **86** | 下蹲不够深 | PASS |
| **硬拉** (`deadlift`) | `86.8°` | `58.7°` (`deadlift_back`) | `2 / 3` 次 | **90** | 背部过低/疑似弓背 | PASS |
| **俯卧撑** (`pushup`) | `63.0°` | `115.6°` (`pushup_depth, pushup_core`) | `2 / 3` 次 | **84** | 下放深度不足 | PASS |
| **平板支撑** (`plank`) | `0.01` | `0.20` (`plank_offset`) | `4.1s / 6.0s` | **88** | 平板塌腰/撅臀 | PASS |
| **臀桥** (`glute_bridge`) | `174.1°` | `156.9°` (`bridge_extension`) | `2 / 3` 次 | **86** | 顶髋高度不足 | PASS |
| **弓步蹲** (`lunge`) | `90.0°` | `142.5°` (`lunge_front/back_depth`) | `2 / 3` 次 | **85** | 弓步下蹲不够深 | PASS |
| **开合跳** (`jumping_jack`) | `1.88` | `1.12` (`jj_legs, jj_arms`) | `2 / 3` 次 | **86** | 开脚幅度偏小 | PASS |
| **卷腹** (`crunch`) | `43.3°` | `22.2°` (`crunch_lift, crunch_feet`) | `2 / 3` 次 | **84** | 肩部卷起不足 | PASS |

---

## 目录结构

```text
fitcheck-pro/
├── public/mediapipe/            # 同源内置 MediaPipe WASM 与 pose_landmarker_lite.task
├── src/
│   ├── types/                   # 严格 TypeScript 类型契约 (pose / exercise / telemetry / session)
│   ├── config/exercises.ts      # 8 大动作零硬编码声明式生物力学配置表
│   ├── core/                    # 框架无关纯 TS 视觉与分析核心 (detector / stabilize / filter / geometry / engine / telemetry / renderer)
│   ├── features/                # 演示插值引擎 / 中文节流语音 / 组合训练 / 离线营养 / PNG 战报导出
│   ├── stores/useAppStore.ts    # Zustand 低频节流桥接与 localStorage 持久化
│   └── components/              # 运动科技风暗色 HUD 组件 (trainer / analytics / nutrition / layout)
├── samples/                     # 真实照片与视频样本集目录及 manifest.json 规范
├── tests/
│   ├── unit/                    # Vitest 单元测试
│   └── regression/              # Playwright + Edge 自动化回归与隐私审计脚本
├── reports/                     # 自动生成的比赛验收回归报告 (.md / .json)
└── docs/                        # 参赛作品完整说明与答辩 PPT 大纲
```

---

## 本地运行与自动化评测

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 运行 28 项 Vitest 单元测试
npm test

# TypeScript 类型检查 + Vite 生产分包构建
npm run build

# 真实 Microsoft Edge 全链路回归 + 零外链隐私审计 + 刷新评测报告
npm run test:e2e

# 仅跑 samples/ 目录下的真实拍摄照片/视频批量样本回归
npm run test:samples
```

更多线上托管（GitHub Pages / Cloudflare Pages / Vercel / 国内静态托管）说明请参考 [DEPLOY.md](DEPLOY.md)。
