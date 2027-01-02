# 墨习 · Android 书法学习 App

> 当前以[安卓书法 App 目标](./ANDROID_GOAL.md)为准。下方多端计划与进度仅供历史参考，不作为本版验收依据。

从首页查「水」，比较文徵明与宋理宗的写法，选一字临摹，在「我的」复习。看帖、查字、收藏和练习记录都能离线使用，无需登录、拍照、上传或 Expo Go。拍字对比是「习字」里的可选工具。

## AI / 开发者接手入口

最新离线体验：[126 版安装、操作与模拟器截图](ANDROID_PREVIEW_126.md)。119 仍为已实测真机基线，126 尚待 vivo S15 覆盖升级验证。

1. [第三阶段任务 C1–C8](ANDROID_PHASE3.md) · [119 版回归基线](ANDROID_GOAL.md) · [可安装版本、截图及已验证范围](ANDROID_PREVIEW.md) · [真机验收记录](ANDROID_DEVICE.md)
2. [安卓开发交接](HANDOFF.md#android) · [离线原帖来源](apps/mobile/assets/SOURCES.md)
3. [Windows 安卓真机预览](#android-preview)（使用现成 APK 不需要本地 SDK）

## 历史多端工程

以下仅在追溯旧功能时参考。运行当前离线 APK 不需要启动这些服务：

1. [完整交接文档](HANDOFF.md)
2. [M0～M9 完整任务清单](TASK_CHECKLIST.md)
3. [当前项目状态](PROJECT_STATUS.md)
4. [实施目标与任务拆解](AI辅助书法学习产品-实施目标与任务拆解.md)

交接文档包含架构、历史工作、配置矩阵、运行命令、验证证据、外部阻塞、禁止误报事项和下一步执行顺序。当前开发分支为 `codex/openapi-client-errors`；不要在未检查 Secret、缓存和构建产物前直接全量暂存。

## 应用目录

- `apps/mobile`：React Native / Expo 移动端。
- `apps/web`：Next.js 公开查字与分享站点。
- `apps/admin`：Next.js 内容管理后台。
- `apps/api`：NestJS 模块化单体业务 API。
- `apps/worker`：异步任务 Worker。
- `apps/ai-service`：FastAPI AI 推理服务。
- `packages/domain-types`：不依赖运行平台的稳定领域类型。

## 本地要求

- Node.js 24 LTS
- pnpm 11
- Python 3.12
- uv 0.11.31
- Docker（数据库、Redis 与对象存储里程碑需要）

## 快速开始

```powershell
pnpm install --frozen-lockfile
if (!(Test-Path .env)) { Copy-Item .env.example .env }
pnpm typecheck
pnpm test
```

需要完整跨服务流程时，先启动 PostgreSQL、Redis 和 MinIO：

```powershell
docker compose up -d --wait
docker compose exec -T object-storage sh -ec 'mc alias set fixture http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" && mc mb --ignore-existing fixture/calligraphy-private fixture/calligraphy-public'
pnpm --filter @calligraphy/api db:generate
pnpm --filter @calligraphy/api db:migrate
pnpm --filter @calligraphy/api db:seed
```

默认本地覆盖配置只监听回环地址，PostgreSQL 使用 15432、Redis 使用 16379、MinIO 使用 9000。已有 `.env` 需自行核对端口、桶名和凭据。上述初始化不开放匿名读取。仅在隔离测试环境执行 `uv sync --directory apps/ai-service --locked --extra dev` 和 `pnpm e2e:worker:local`；脚本会写入测试数据、核对公开查字接口并消费队列，不能指向共享环境。

`db:migrate` 使用适合已有环境和 CI 的 `prisma migrate deploy`，不会创建迁移或要求开发库重置。只有在明确开发新 schema 迁移时才运行 `pnpm --filter @calligraphy/api db:migrate:dev`，并先确认它指向可重建的开发数据库。

基础设施启动后，可用 `pnpm recovery:local` 在随机临时数据库和临时版本化 bucket 中执行恢复演练；结果口径见[本地隔离恢复基线](docs/local-recovery-baseline.md)。

单独启动应用：

```powershell
pnpm --filter @calligraphy/api dev
pnpm --filter @calligraphy/worker dev
pnpm --filter @calligraphy/web dev
pnpm --filter @calligraphy/admin dev
pnpm --filter @calligraphy/mobile dev
```

AI 服务使用独立 Python 环境，具体命令见 `apps/ai-service/README.md`。

<a id="android-preview"></a>

## Windows 安卓真机预览（无需 Expo Go）

Android preview 工作流把 arm64-v8a 和 x86_64 打进同一 APK。在 GitHub 托管的 Android 35 模拟器中启用飞行模式、关闭 Wi-Fi，冷启动检查首页查字与临摹入口，再测试原帖选字、临写记录、收藏、重启、拒绝相机和相册选图。首页截图保存在 `android-emulator-home`。这不能替代真机拍摄与兼容性验收。

草稿测试在同一台一次性模拟器中生成分色图，用系统相册选取，收紧选框并右转，按实际截图像素检查方向，核对输出尺寸，开启米字格，强制重启核对草稿，再放弃并重启，验证相册文件字节不变。截图产物为 `android-draft-checks`，失败时也尝试保留现场。此用例只验证图片处理和草稿生命周期，不评价识别率或书法水平。

已登录 GitHub CLI 的开发者可执行 `pwsh -File scripts/get-android-preview.ps1 -RunId <构建编号> -ExpectedCommit <已核实的40位提交SHA>`。脚本核对仓库、工作流和提交，下载到 `build/android-preview/<构建编号>/` 并检查文件摘要。摘要用于发现传输损坏，不代替对提交和构建来源的信任。脚本不会自动安装。

加上 `-IncludeEvidence` 可同时取回同一次运行的模拟器首页、字库、习字、我的和作品复盘截图，并在有馆藏识字记录时列出候选结果。`-RunId` 填 GitHub Actions 运行链接末尾的长数字，不是「我的」页显示的预览版短编号。远端产物仅保留 3 天。

也可在 GitHub Actions 的 **Android preview** 成功任务里下载 `calligraphy-android-arm64`，解压后按 `SHA256SUMS` 校验 APK。仅使用自己信任的提交生成的包。预览包使用测试签名，不包含服务地址。「我的」里可查看本机收藏、临写记录和作品。离线版不上传，米字格不会写入图片。

仅本地编译时需要：安装依赖后，在 Android Studio 的 SDK Manager 勾选 Platform-Tools、Android SDK Platform 36、Build-Tools 36.0.0 和 NDK 27.1.12297006。建议使用短英文路径检出仓库，避免 Windows 原生编译路径问题。只有通过 ADB 调试时才需要开启 USB 调试。

```powershell
pwsh -File scripts/android-preview.ps1 -CheckOnly
pwsh -File scripts/android-preview.ps1
```

SDK 在其他目录时追加 `-Sdk D:\Android\Sdk`。脚本只列设备、构建并验签，不自动安装。将输出的 APK 复制到手机后打开安装。该包内嵌 JS，仅供内部测试。若签名冲突，请勿卸载含作品的版本。

## 历史联网方案的能力边界（不代表当前离线包）

App 的核心流程已接通；在毛笔字识别模型和真实评测集完成前，用户通过手动输入确认汉字。结构提示只使用可复核的重心和高宽比差异，不作艺术好坏判断。公开查询只返回 `PUBLISHED`、权利允许公开、未过授权期且非 AI 生成的范字。

真实名家内容必须通过后台的来源、权利、原图校验、裁切和双人审核流程。仓库不附带来历不明的“演示名家图”。

批量生产单字内容时请遵循[批量导入操作手册](docs/content-import-runbook.md)。

当前实现与外部阻塞见 `PROJECT_STATUS.md`，镜像、迁移、备份和回滚见 `infrastructure/OPERATIONS.md`。

隐私设置将产品存储、公开分享和模型训练拆开记录；后两项默认关闭。具体执行语义和仍待合规确认的事项见 `docs/decisions/0001-privacy-defaults.md`。

已保存作品的删除采用两阶段流程：API 先撤销练习图片访问和相关公开分享，再由可重试 Worker 删除私有对象并记录终态。生产环境的物理清理延迟由 `ARTWORK_DELETION_DELAY_SECONDS` 和对象存储非当前版本生命周期共同决定，具体值必须符合已批准的隐私保留策略。

## 设计约束

- PostgreSQL 是业务事实库，Redis 和对象存储不能成为业务状态的唯一来源。
- 名家、作品和出处只能来自经过审核的结构化数据。
- AI 服务不修改权限、发布和版权事实。
- MVP 保持模块化单体，除 AI 推理外不提前拆微服务。
