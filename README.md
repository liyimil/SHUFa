# AI 辅助书法学习平台

> 当前以[安卓书法 App 目标](./ANDROID_GOAL.md)为准。下方多端计划与进度仅供历史参考，不作为本版验收依据。

本仓库用于实现“拍摄单字—识别确认—检索名家同字—对比—个性化建议—再次练习—记录与分享”的 MVP。

## AI / 开发者接手入口

继续开发前请按顺序阅读：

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

### Windows 安卓真机预览（无需 Expo Go）

新的 Android preview 工作流把 arm64-v8a 和 x86_64 打进同一 APK，沿用原下载名称。发布构建产物前，在 GitHub 托管的 Android 35 模拟器上冷启动，检查本地预览标题和两个取图入口，并检查首页未露出练习记录和收藏入口。首页截图单独保存在 `android-emulator-home`。此项不验证相机权限、实拍质量、联网链路或真机兼容性。

草稿测试在同一台一次性模拟器中生成分色图，用系统相册选取，收紧选框并右转，按实际截图像素检查方向，核对输出尺寸，开启米字格，强制重启核对草稿，再放弃并重启，验证相册文件字节不变。截图产物为 `android-draft-checks`，失败时也尝试保留现场。此用例只验证图片处理和草稿生命周期，不评价识别率或书法水平。

已登录 GitHub CLI 的开发者可执行 `pwsh -File scripts/get-android-preview.ps1 -RunId <构建编号> -ExpectedCommit <已核实的40位提交SHA>`。脚本核对仓库、工作流和提交，下载到 `build/android-preview/<构建编号>/` 并检查文件摘要。摘要用于发现传输损坏，不代替对提交和构建来源的信任。脚本不会自动安装。

加上 `-IncludeEvidence` 可同时取回同一次运行的模拟器首页、字库、习字、我的和作品复盘截图，并在有馆藏识字记录时列出候选结果。`-RunId` 填 GitHub Actions 运行链接末尾的长数字，不是「我的」页显示的预览版短编号。远端产物仅保留 3 天。

也可在 GitHub Actions 的 **Android preview** 成功任务里下载 `calligraphy-android-arm64`，解压后按 `SHA256SUMS` 校验 APK。仅使用自己信任的提交生成的包。构建产物保留三天，使用测试签名，不包含服务地址。可以拍照、从相册选字、裁切、开关米字格、恢复和清除草稿。米字格不会写入图片。未连接后端时不展示上传、收藏、历史和反馈入口。

安装依赖后，在 Android Studio 的 SDK Manager 勾选 Platform-Tools、Android SDK Platform 36、Build-Tools 36.0.0 和 NDK 27.1.12297006。用数据线连接手机，开启 USB 调试并确认电脑指纹。建议使用短英文路径检出仓库，避免 Windows 原生编译路径问题。

```powershell
pwsh -File scripts/android-preview.ps1 -CheckOnly
pwsh -File scripts/android-preview.ps1
```

SDK 在其他目录时追加 `-Sdk D:\Android\Sdk`。脚本只列设备、构建并验签，不自动安装。将输出的 APK 复制到手机后打开安装。该包内嵌 JS，默认使用调试签名，仅供内部测试。未设置 `EXPO_PUBLIC_API_BASE_URL` 时可预览选图和裁切；联网流程需在打包前配置手机可访问的 HTTPS API，并保证签名图片地址也能访问。

## 当前能力边界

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
