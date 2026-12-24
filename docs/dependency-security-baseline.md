# Node 依赖安全基线

## 2026-12-24 本地复查

第二轮升级后，本地 pnpm 11.25.0 的完整 `pnpm audit` 报告 0 项已知漏洞，未忽略任何公告。API 和 Worker 同步使用 BullMQ 6.9.1，并显式安装 ioredis；通过上游队列升级引入 cron-parser 5，不强制替换 BullMQ 5 的解析器。升级 Metro 至 0.84.6，覆盖 glob 13、minimatch 10 和 zod 3 的解析版本。部署前须先排空旧队列并协调切换生产者与消费者，未验证跨版本混用。

回归：冻结锁文件安装、格式、Lint、类型检查、Android 资源导出及 305 项 Node 测试通过，零跳过。使用仅监听回环的隔离 Redis 8，将 `QUEUE_TEST_REDIS_URL` 和 `VERIFICATION_TEST_REDIS_URL` 同时设为该实例的地址后运行 `pnpm -r test`，覆盖并发重复任务、失败重试和验证码原子核销。完整 CI、真机运行及生产上线仍需独立验收。

### 第一轮升级记录

本地 pnpm 11.25.0 对锁文件的审计从 132 项降至 8 项（严重 0、高危 3、中危 5）。升级了 Next.js 16.4.5、Prisma 7.10.1、sharp 0.35.5 以及工作区的传递依赖。仍有 image-size、zod、minimatch、glob、cron-parser 公告。不要直接跨主版本强制覆盖：例如 BullMQ 5 使用 cron-parser 4 的 parseExpression 接口。CI 单独运行依赖审计和功能检查，两者均成功才通过 node；未降低 moderate 阈值。

以下是历史结果，不代表当前锁文件。

> 基线日期：2026-08-06
>
> 包管理器：pnpm 11.9.0

## 1. 处理结果

首次修复前 `pnpm audit` 报告 3 个高危、4 个中危公告。2026-08-06 复查又发现 `fast-uri <3.1.5`、`brace-expansion <5.0.9` 两个高危公告，以及 `postcss <=8.5.22`、`hono <4.12.34` 两个中危公告；精确更新后：

```text
pnpm security:audit
No known vulnerabilities found
```

CI 现在以 `moderate` 为最低失败等级，不忽略高危公告，也不依赖手工查看安装日志。

## 2. 精确修复

`sharp` 是 API 的直接依赖，`next` 是 Web 与 Admin 的直接依赖；其余是上游尚未更新范围的传递依赖。pnpm 11 的精确覆盖统一记录在根 `pnpm-workspace.yaml`，不使用宽泛的全包降级或审计忽略列表。

| 依赖                | 修复前            | 固定版本 | 受影响路径与原因                                                      |
| ------------------- | ----------------- | -------- | --------------------------------------------------------------------- |
| `js-yaml`           | 4.2.0             | 4.3.0    | OpenAPI 生成工具；修复合并键链二次复杂度拒绝服务                      |
| `fast-uri`          | 3.1.3/3.1.4       | 3.1.5    | Prisma 本地流工具的 AJV；修复主机解析差异及后续公告                   |
| `sharp`             | 0.34.5            | 0.35.3   | API 图片准入及 Next 图片栈；修复 libvips 公告并提供 NodeNext 类型导出 |
| `@hono/node-server` | 1.19.11           | 2.0.10   | Prisma 开发工具；覆盖静态路径和 WebSocket 内存泄漏公告                |
| `postcss`           | 8.4.31/8.5.19     | 8.5.23   | Next 构建链；修复 CSS 输出 XSS 及后续解析公告                         |
| `uuid`              | 7.0.3             | 11.1.1   | Expo 的 xcode 配置工具；修复带输出缓冲区时的边界检查缺失              |
| `brace-expansion`   | 2.1.2/5.0.7/5.0.8 | 5.0.9    | ESLint、Expo 与 OpenAPI 工具链；修复无界展开及后续拒绝服务公告        |
| `js-yaml`           | 5.2.1             | 5.2.2    | Nest Swagger；修复别名密集输入导致的拒绝服务                          |
| `valibot`           | 1.2.0             | 1.4.2    | Prisma 开发工具；修复正则校验导致的拒绝服务                           |
| `next`              | 16.2.10           | 16.2.11  | Web 与 Admin 直接依赖；修复上游公布的中高危服务端公告                 |
| `hono`              | 4.12.30           | 4.12.34  | 工具链传递依赖；修复畸形请求导致的拒绝服务公告                        |

对应的 GitHub Reviewed 公告：

- `GHSA-52cp-r559-cp3m`（js-yaml）
- `GHSA-v2hh-gcrm-f6hx`、`GHSA-7p8r-x3mc-p8w7`（fast-uri）
- `GHSA-f88m-g3jw-g9cj`（sharp/libvips）
- `GHSA-92pp-h63x-v22m`、`GHSA-frvp-7c67-39w9`、`GHSA-9mqv-5hh9-4cgg`（Hono Node Server）
- `GHSA-qx2v-qp2m-jg93`、`GHSA-fxqj-rqcc-2cmp`（PostCSS）
- `GHSA-w5hq-g745-h8pq`（uuid）
- `GHSA-mh99-v99m-4gvg`、`GHSA-rgw5-rvv9-x895`（brace-expansion）
- `GHSA-pm4m-ph32-ghv5`（js-yaml 5.x）
- `GHSA-5qjj-4xww-7phc`（valibot）
- `GHSA-8j4g-w8fx-2239`（hono）
- `GHSA-89xv-2m56-2m9x`、`GHSA-68g3-v927-f742`、`GHSA-4633-3j49-mh5q`、`GHSA-4c39-4ccg-62r3`、`GHSA-p9j2-gv94-2wf4`、`GHSA-q8wf-6r8g-63ch`、`GHSA-955p-x3mx-jcvp`、`GHSA-6gpp-xcg3-4w24`、`GHSA-m99w-x7hq-7vfj`（Next.js 16.2.11 修复组）

## 3. 兼容性证据

涉及主版本跨越的包不能只凭审计清零判定完成。本次执行了：

- Prisma 7.8 Client 生成和 schema 验证，确认 Hono 覆盖没有破坏 CLI 加载。
- API 严格类型检查、4 项图片完整解码测试和 9 项上传安全/状态测试，确认 sharp 0.35.3 的 NodeNext 类型与运行行为。
- Web/Admin Next.js 生产构建，确认 sharp 0.35 与 PostCSS 8.5；Docker/Linux 使用 standalone，Windows 生产验证使用 `next start`。
- Expo public config、xcode `generateUuid()` 兼容冒烟、35 项移动测试和 Android 静态导出，确认 uuid 11 的 CommonJS/v4 路径。
- 2026-07-26 定向回归：Web 14 项测试及 Next 16.2.11 生产构建、Admin 11 项测试及生产构建、Mobile 35 项测试及 Android 导出全部通过；`pnpm security:audit` 再次为零。
- 2026-08-06 定向回归：冻结锁文件安装和安全审计通过；API 209、Worker 16、Web 14、Mobile 35、Admin 11、契约 9、观测 3 项测试全部通过；Playwright/axe 4/4、Lighthouse 两页预算、17 项基础设施冒烟、19 项 Worker E2E、8 项混沌、5 项内容下架恢复、隔离恢复 2/2 和五个生产镜像构建均通过。
- 全仓格式、Lint、OpenAPI 漂移、类型、测试和构建。

本机没有 macOS/iOS 构建环境，因此 xcode 工具链仍需在真实 iOS 预构建/签名流程再次验证；当前证据不能替代 M9-04/M9-21。

## 4. 维护规则

- 这些覆盖是有明确公告与测试证据的临时安全回填。上游 Prisma、Next 或 Expo 接受安全版本后，应先移除相应覆盖、重新安装，再执行相同回归。
- 新增或修改覆盖必须给出旧版本、修复版本、公告和兼容性证据，不能用 `auditConfig.ignoreCves` 隐藏问题。
- 每次 PR 由 CI 运行 `pnpm security:audit`；若注册表新增中危以上公告，先判断路径与可达性，再修复或在交接文档记录无法解决的外部阻塞。
