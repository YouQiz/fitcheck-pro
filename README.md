# FitCheck Pro · 纯前端 AI 健身动作纠错私教工作台

> **100% 本地浏览器推理（0 数据上传）· 33 关键点实时角度判定 · 单次波形回放与五维雷达 · 离线训练饮食闭环**

## 核心亮点

- **零隐私上传 + 国内秒开**：MediaPipe `PoseLandmarker` 模型（`pose_landmarker_lite.task`，5,777,746 字节）与 WASM 引擎全部同源内置，实测 0 公网外链请求、GPU 本地冷启动 ~407ms，WebGL 不可用自动降级 CPU。
- **零硬编码声明式生物力学引擎**：纯 TypeScript 双循环解耦架构（60 FPS Canvas 渲染与低频 React 状态桥接分离），通过 [exercises.ts](src/config/exercises.ts) 声明式驱动 **深蹲、硬拉、俯卧撑、平板支撑、臀桥、弓步蹲、开合跳、卷腹** 8 大动作与 `新手 / 标准 / 严格` 三档严格度，并内置「可解释规则透视面板」。
- **工程级质量门禁**：髋心局部坐标归一化 + One Euro 自适应滤波、多目标最大框锁定（屏蔽镜中人影与路人）、低置信度 `<0.5` 灰色虚线遮挡冻结、前置镜头 CSS 镜像与防镜像文字气泡解耦。
- **免摄像头 30 秒极速体验**：内置标准绿勾、错误标红与 30 FPS 固定步长「6 秒动态闭环演示」，不开摄像头也能完整跑通计次/停表、Recharts 动作波形回放、五维能力雷达图、高频错因归因标签、Mifflin-St Jeor 大肌群碳水 `+8%` 自动联动与高清战报 PNG 导出。

## 本地运行与自动化评测

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 运行 28 项 Vitest 核心算法单元测试
npm test

# 生产构建
npm run build

# 运行真实 Edge 浏览器全链路回归 + 零外链隐私审计 + 生成评测报告
npm run test:e2e
```

## 线上部署

仓库已内置 GitHub Pages 自动部署工作流（`.github/workflows/deploy-pages.yml`）及 Cloudflare Pages / Vercel 配置文件，详见 [DEPLOY.md](DEPLOY.md)。
