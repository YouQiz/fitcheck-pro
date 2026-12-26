# FitCheck Pro · 一键线上部署指南

本项目为 **100% 纯前端静态架构**（含同源本地化的 MediaPipe WASM 与 `pose_landmarker_lite.task` 模型，总产物约 39 MB，单文件最大 11.1 MB），**无需后端服务器**，只要部署到支持 HTTPS 的静态托管平台即可在电脑和手机浏览器直接打开并调用摄像头。

> **重要提示**：浏览器仅允许在 `https://` 或 `localhost` 环境下打开摄像头；下方所有托管平台均自带免费 HTTPS 证书。

---

## 方案一：Cloudflare Pages（推荐 · 全球 CDN + 免费不限流量）

已内置 `public/_headers`（配置 `.wasm` 正确 MIME 与 1 年强缓存）与 `public/_redirects`。

### 命令行一键发布（最快，30 秒上线）

```powershell
cd D:\dev\antigravity_download\fitcheck-pro
npm run deploy:cf
```

首次运行会弹出 Cloudflare 授权登录，完成后立即获得 `https://fitcheck-pro.pages.dev` 公网 HTTPS 链接（手机和电脑直接点开即可体验）。

### 或通过 GitHub 绑定自动发布

1. 将项目推送至 GitHub 仓库。
2. 登录 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
3. 构建参数填写：
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`

---

## 方案二：Vercel（一键部署 · 已内置 `vercel.json`）

已内置 `vercel.json`，自动为 `/mediapipe/wasm/*.wasm` 和 `*.task` 注入高速缓存头。

```powershell
cd D:\dev\antigravity_download\fitcheck-pro
npm run deploy:vercel
```

首次执行按提示登录 Vercel 即可一键上线，后续每次运行自动更新生产环境。

---

## 方案三：GitHub Pages（完全免费 · Push 自动部署）

已内置 `.github/workflows/deploy-pages.yml`，且代码层已通过 `import.meta.env.BASE_URL` 完成**子路径适配**（无需修改任何模型加载路径）：

1. 在 GitHub 新建仓库并推送本目录代码至 `main` 分支：
   ```powershell
   cd D:\dev\antigravity_download\fitcheck-pro
   git init
   git add .
   git commit -m "feat: FitCheck Pro initial release"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
2. 进入仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
3. 等待约 1 分钟工作流跑完，即可访问 `https://<你的用户名>.github.io/<仓库名>/`。

---

## 方案四：国内平台直传静态产物（Qoder Sites / 阿里云 ESA / 腾讯云 EdgeOne）

若参加国内高校赛事希望评委国内极速秒开，可直接本地打包后将 `dist/` 目录整体发布：

```powershell
cd D:\dev\antigravity_download\fitcheck-pro
npm run build
```

构建完成后，直接上传 `dist/` 文件夹即可（内含完整的 `dist/mediapipe/pose_landmarker_lite.task` 与 `dist/mediapipe/wasm/*`，公网访问 `0` 外部依赖请求）。
