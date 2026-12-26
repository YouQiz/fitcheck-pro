# FitCheck Pro 真实样本集与自动化回归测试指南

本目录用于存放真实拍摄或公开清洗后的健身照片与短视频素材，配合 `npm run test:e2e` / `npm run test:samples` 在真实 Microsoft Edge 浏览器中批量调用本地 MediaPipe PoseLandmarker 模型跑测，自动输出比赛答辩级别的准确率统计与调优报告 `reports/regression_report.md`。

## 一、 目录规范

```text
samples/
├── manifest.json            # 可选精确标注清单（支持指定预期失败项、预期计次、脏数据剔除说明）
├── photos/
│   ├── squat/               # 深蹲实拍照片（侧面全身）
│   ├── deadlift/            # 硬拉实拍照片（侧面全身）
│   ├── pushup/              # 俯卧撑实拍照片（侧面全身）
│   ├── plank/               # 平板支撑实拍照片（侧面全身）
│   ├── glute_bridge/        # 臀桥实拍照片（侧面仰卧）
│   ├── lunge/               # 弓步蹲实拍照片（侧面全身）
│   ├── jumping_jack/        # 开合跳实拍照片（正面全身）
│   └── crunch/              # 卷腹实拍照片（侧面仰卧）
└── videos/
    └── <exerciseId>/        # 各动作实拍短视频 (.mp4 / .webm)
```

## 二、 零配置自动发现命名规范

无需手改 `manifest.json`，直接把照片/视频丢进对应动作文件夹即可自动纳入评测：
- **标准正例**：文件名含 `good` 或 `pass`（如 `squat_good_01.jpg`）→ 预期 `0 fail`
- **错误反例**：文件名含 `bad` 或 `fail`（如 `plank_bad_sag_02.png`）→ 预期 `>= 1 fail` 且红线高亮
- **遮挡/半身门禁**：文件名含 `occluded` 或 `half`（如 `squat_half_crop_01.jpg`）→ 预期 `frozen = true`（不胡乱报红）

## 三、 运行批量回归与查看报告

```powershell
# 运行全套回归（隐私零外链审计 + 本地 WASM 校验 + 8大动作端到端闭环 + 真实样本批量跑测）
npm run test:e2e

# 仅跑真实样本目录（快速调优阈值时使用）
npm run test:samples
```

运行完成后，会自动更新：
- `reports/regression_report.md`（可直接摘录进比赛文档/答辩 PPT 的 Markdown 评测表）
- `reports/regression_results.json`（结构化原始数据，方便前后版本精度对比）
