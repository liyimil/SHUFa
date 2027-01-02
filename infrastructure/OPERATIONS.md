# 部署与运维手册

## 发布前门禁

1. CI 的格式、静态检查、类型检查、测试和全部生产构建通过。
2. 在 Staging 空库执行 Prisma 迁移，并使用经过权利复核的内部测试内容走通上传、裁切、双人审核和发布。
3. Android 与 iOS 真机各完成一次“拍摄—确认—查字—对比—建议—再练—分享—撤销—删除”。
4. 内容、版权、隐私、未成年人规则和结构建议阈值分别由责任人签字。
5. 镜像以 Git 提交 SHA 标记；保留上一个已验证镜像及对应数据库迁移记录。

本地五类 Worker 联调可在仓库根目录执行 `pnpm e2e:worker:local`。该命令构建 API/Worker，启动并等待 Docker 基础设施、执行迁移，临时启动 API/Worker/AI，使用脚本生成的无版权几何夹具执行 19 项 E2E，并在成功或失败后清理临时应用进程；若 3001 或 8000 已被占用会直接拒绝运行。

## 生产配置

API 在 `NODE_ENV=production` 时会校验必需配置并拒绝示例 Secret。至少通过 Secret 管理服务注入：

- `DATABASE_URL`、`REDIS_URL`
- `JWT_SECRET`、`PHONE_HASH_PEPPER`、`INTERNAL_WORKER_TOKEN`、`ADMIN_ACCOUNTS_JSON`；Pepper 必须与签名密钥分离
- `PUBLIC_WEB_URL`、`API_BASE_URL`；API 进程配置客户端可达的 Web 和 API Origin，不带路径。Worker 的 API_BASE_URL 可独立配置为内部回调 Origin。
- `CORS_ORIGINS`；只允许逗号分隔的精确 HTTP/HTTPS Origin，不允许路径
- `WEB_CACHE_INVALIDATION_URL`、`WEB_CACHE_INVALIDATION_TOKEN`；URL 指向公开 Web 的 `/api/internal/catalog-cache`，Token 至少 32 位且仅供 API 与 Web 使用
- `S3_REGION`、`S3_BUCKET_PRIVATE`、`S3_BUCKET_PUBLIC`
- 云厂商使用静态密钥时的 S3 凭证；支持工作负载身份时不落盘静态密钥

Web 和后台的 `NEXT_PUBLIC_API_BASE_URL` 是构建参数。生产默认不公开 Swagger；临时诊断需显式设置 `ENABLE_API_DOCS=true`，结束后关闭。

### 短信验证码

生产 API 实例必须共享 `REDIS_URL` 和 `PHONE_HASH_PEPPER`。验证码有效期 5 分钟，错误 5 次锁定至过期或重新签发，核销后立即失效。Redis 不可用时返回 503，不降级为本地验证码。当前短信提供方只支持开发环境，生产仍禁止发送。

集成测试使用独立临时 Redis，将 `VERIFICATION_TEST_REDIS_URL` 指向该实例后执行 `pnpm --filter @calligraphy/api test`，确认没有跳过测试。禁止指向生产。

## 发布顺序

1. 备份数据库并记录当前镜像、迁移版本和对象存储版本策略。
2. 运行 `pnpm --filter @calligraphy/api prisma migrate deploy --config prisma.config.ts`。
3. 先滚动发布 AI 和 Worker，再发布 API，最后发布 Web 与后台。
4. 检查 `/api/v1/health`、AI `/health`，并用内部测试数据完成最小冒烟流程。
5. 观察错误率、队列积压、P95 延迟和对象存储错误；稳定后扩大流量。

迁移必须先在 Staging 和数据库副本验证。包含破坏性 schema 变更时采用“扩展—迁移数据—切换—收缩”，禁止把回滚寄托在直接降级数据库结构上。

## 回滚

- 应用故障：将流量切回上一提交 SHA 的镜像，保持向前兼容的数据库结构。
- Worker 故障：暂停消费者，保留 BullMQ 任务，修复后重放幂等任务。
- AI 故障：停止生成新建议；查字、手动确认和历史记录继续可用。
- 内容问题：后台下架 Glyph；API 归档并审计、删除公开衍生对象，再调用 Web 标签失效端点。重复下架可安全重试未完成的对象删除或缓存失效。
- 生产 CDN 必须配置对象删除后的 purge 或不缓存缺失的公开对象；供应商接入后用旧图片 URL 验证下架生效时间，不能只验证查字列表消失。
- 裁图、缩略图及原帖均存入拒绝匿名访问的私有桶，不能与公开桶同名。旧公开桶迁移按 [交接说明](../HANDOFF.md) 执行，先撤销旧链接并清缓存，核验原始摘要，不允许在网关失效时回退到公开桶。
- 停写后，在已生成 Prisma 客户端的受控环境用只读凭据执行 `pnpm --filter @calligraphy/api exec tsx scripts/audit-glyph-storage.mjs`。要求 DATABASE_URL、S3_ENDPOINT（路径式 HTTPS Origin，本地允许 HTTP）、两个桶名、两桶读取与旧桶列举权限。逐条核对登记键、WebP 解码、尺寸及 SHA-256，匿名请求仅读首字节且不跟随重定向；列举旧桶 content/glyphs/ 下未登记的当前对象数量。
- 另需两桶的 ListBucketVersions 权限。工具只读分页列举 content/glyphs/ 前缀的全部对象版本和删除标记，逐版本带 versionId 匿名请求首字节，不跟随重定向。privateHistory / legacyHistory 只输出汇总：versions（包括当前数据版本）、noncurrent、deleteMarkers、anonymousReads、unverified。版本请求只有 401/403 视作拒绝；404、重定向和不可安全定位的键均须复核。删除标记本身不含图像，不能据此认定旧版本已删除。版本很多时请在获准的维护窗口运行，留意请求费用和访问日志保留策略。
- 退出码 0 为本次非空清单未发现问题；1 为空、旧桶仍存在任一数据版本、私有版本可匿名读取或检查异常，按 assetId 和受控版本清单复核；2 为未能完成检查（包括分页信息缺失或循环），不得放行。MIGRATION_CANDIDATE 仅表示当前私有副本缺失且旧文件核对通过、匿名请求被拒；不得自动搬移。匿名返回 2xx 先隔离；非标准键、摘要或尺寸不符须人工复核。该检查不修改文件，不覆盖历史版本内容摘要、其他前缀、CDN、桶策略或权利审查。
- 本地发布前可运行 `pnpm content:unpublish:local`，用真实 API、Next 数据缓存和 MinIO 验证目录、详情及旧公开图片 URL 下架；脚本还会注入首次缓存失效 503，确认重复下架以单条审计安全完成失效重试。该结果不替代 CDN 验收。
- 分享撤销：API 不再签发私有图片 URL。已经签出的图片 URL 最长仍可能在 5 分钟内有效，生产 CDN 不得延长该响应缓存。

## 备份与恢复演练

- PostgreSQL：每日全量备份并启用时间点恢复；每月至少在隔离环境恢复一次，记录 RPO/RTO。
- 私有对象：启用版本控制、服务端加密和生命周期策略；删除流程先撤销业务访问，再按隐私保留策略物理清理。
- 公开内容：保留源资产和不可变衍生版本；误删恢复后校验 SHA-256 与数据库对象键。
- 演练证据包含开始/结束时间、恢复点、校验结果、偏差和责任人，不以“已开启备份”替代恢复验证。
- 本地可运行 `pnpm recovery:local`，只对随机命名的临时数据库和临时版本化 bucket 执行快照恢复、delete marker 恢复与 SHA-256 校验。2026-08-06 的结果和限制记录于 `docs/local-recovery-baseline.md`；该演练不接触现有业务库/bucket，也不能替代生产 PITR、云备份和批准后的 RPO/RTO。

## 用户作品删除队列

1. API 在一个数据库事务中把作品置为 `DELETION_PENDING`、撤销相关分享、清除图片分析和建议衍生数据，并创建 `artwork_deletion_tasks` 记录；从此不再签发该作品的下载地址。
2. API 将删除任务写入 `artwork-deletion-v1` 队列。`ARTWORK_DELETION_DELAY_SECONDS` 控制物理清理延迟，范围为 0～2592000 秒，默认 0；生产值必须由隐私保留策略批准。
3. Worker 对私有桶执行幂等对象删除，成功后通过内部令牌回调把任务和作品置为 `COMPLETED`/`DELETED`。BullMQ 最多重试 5 次；最终失败记录为 `FAILED`，作品仍保持不可访问。
4. 用户或客户端重复删除会把失败任务以递增的 `attemptNumber` 重新排队；旧一轮成功或失败回调不能覆盖新一轮状态。
5. 对象存储启用版本控制时，`DeleteObject` 只建立删除标记；必须同时配置经合规批准的非当前版本生命周期，才能在保留期后完成底层物理清理。

值班检查 `artwork_deletion_tasks` 中持续超过保留策略窗口的 `PENDING` 和全部 `FAILED` 任务，并同时核对 BullMQ 失败队列、对象键是否仍存在以及分享链接是否已撤销。不得为了重试把作品恢复为可访问状态。

## 用户图片上传安全

- 直传地址只写入私有桶，预约上限为 10 MB、单边 256～12000 像素、总计 4000 万像素，仅允许 JPEG、PNG 和 WebP。
- `/uploads/:uploadId/complete` 不信任客户端或对象元数据中的格式和尺寸；API 有界读取对象，用文件头识别真实格式、按方向核对宽高、拒绝多帧图片并强制完成解码。
- 长度、格式、尺寸、帧数、像素预算或解码失败时，待上传记录进入不可访问状态并删除对象，不得手工跳过校验或直接补发分析任务。
- Staging 必须分别用格式伪装、截断图、超大像素图、对象覆盖和并发完成/取消验证 S3 兼容行为，并确认失败对象不存在且 BullMQ 没有对应任务。

## 图片质检失败降级

- `artwork-analysis-v1` 在最后一次重试失败后必须调用内部失败端点；API 把分析置为 `FAILED`，不得长期停留在 `PENDING`/`PROCESSING`。
- 质检技术失败不等于图片质量通过。作品只开放手动确认、查字和本地对比，创建练习、再次练习及结构建议仍要求质量状态为 `PASSED`。
- 值班时按 analysis ID 关联 Worker 失败日志与数据库终态，检查失败回调是否成功；禁止直接把失败分析改成 `PASSED`。恢复服务后由用户重新拍摄，后续若增加显式重试必须创建可审计的新一轮任务。
- 迟到的成功与失败回调都不得覆盖先到达的终态；本地 8/8 演练已覆盖挂起 AI 超时、API 回调响应丢失和迟到相反回调，发布前仍需在 Staging 重复故障矩阵。

## 用户作品延迟物理删除

Worker 处理已排期的用户删除任务时，需要私有桶 GetBucketVersioning、ListBucketVersions 和用户原图 DeleteObject 权限；每个任务仅接受上传服务生成的 users/{UUID}/artworks/{UUID}/original.jpg、png 或 webp 键。非版本桶删除后也要复查无数据版本。若版本控制已启用或暂停，默认不允许永久清除版本，仍有数据时任务将报错，不能据此宣称已物理删除。

仅在负责人确认保留期限、删除范围、备份策略和不可逆风险后，给 Worker 的用户原图前缀授予 DeleteObjectVersion，并在 Worker 环境显式设置 ARTWORK_VERSION_PURGE=approved。先验证隔离演练，再重启和重试失败任务。先用删除标记隐藏当前版本，再清除精确键的数据版本，保留标记，复查无残留后才回调完成。不绕过对象锁或法定保留。关闭配置不能恢复已清除的数据。

取消上传和拒收无效图片时，API 也要查询版本状态、列举版本并复查清理结果。API 的 UPLOAD_VERSION_PURGE 默认 disabled，独立于 Worker；版本桶需单独审批并授权后才可设为 approved。清理失败时保持 DELETION_PENDING，修复权限后可重试取消，不能通过上传取消流程接管已完成上传或已有正式删除任务的作品。

取消不会使已签发的 PUT 地址立即失效。仅针对未完成且没有正式删除任务的已取消上传，重复取消会再次清理精确键，处理迟到写入。没有重试时不能假定对象已消失。勿在清理中切换桶版本策略。隔离演练 `pnpm recovery:local` 只在临时桶使用合成对象，重复清理后检查同前缀文件未被误删。

只读核查：构建 artwork-storage 包并生成 Prisma 客户端后，在受控环境执行 `pnpm --filter @calligraphy/api exec tsx scripts/audit-deleted-artworks.mjs`。配置只读 DATABASE_URL、S3_ENDPOINT、两个桶名和私有桶 ListBucketVersions 权限。逐条核对 DELETED 记录的用户与原图键，报告当前可见对象数 live、仅有历史版本的对象数 hiddenOnly、残留版本数 dataVersions 和签名期限尚未过去的记录数 unexpired。仅异常对象输出 artworkId 和版本统计，限制报告访问。退出码 1 表示有残留、上传期限未过或清单为空；2 表示检查不完整。应在签名及在途上传结束后定期重新检查，按受控流程复核异常；0 仅代表此次非空检查未发现问题，不覆盖后续写入、备份或跨区副本。工具不下载或删除图片。

### 取消后的迟到图片复查

默认不开启自动清理。先运行上面的只读核查，确认环境、数据库、私有桶和清理授权一一对应，再在单个常驻 API 实例设 CANCELLED_UPLOAD_SWEEP=enabled 并重启。不要在多个实例同时启用。它只处理已标记 DELETED、上传未完成、没有正式删除任务且签名过期至少五分钟的记录。上传键须与原图键、用户 ID 一致。每五分钟按会话 ID 检查最多 100 条，上一批未结束时跳过本轮，扫完后循环，重启时从头扫描。检查只列举版本，不下载图片；有残留时才按原取消授权清理。版本桶仍须独立审批 UPLOAD_VERSION_PURGE。禁用后重启停止后续扫描，不能撤回已完成的删除。

查看 cancelled_upload_sweep 的 checked / removed / failed 汇总，failed 非零会触发 ops:report 的 cancelled_upload_sweep_failed。先排查桶权限、对象锁、数据库连接及对象归属，再用只读核查定位记录。失败条目下一轮全量扫描重试。按历史记录总量预估完整轮询周期及列举费用，频繁重启可能造成尾部记录等待；本机制不保证固定删除时限，也不处理未完成首次清理的 DELETION_PENDING 或遗弃的 PENDING_UPLOAD。

## 日志与告警

在仓库根目录运行 `Get-Content -Encoding utf8 window.ndjson | node packages/observability/report.mjs`（Linux：`node packages/observability/report.mjs < window.ndjson`）。只把受控时间窗口内的 API、Worker、AI 应用 JSON 日志逐行传入，排除容器前缀、Uvicorn 访问日志和启动文本。每次最多十万条，建议由采集器按五分钟切窗，先校验日志来源、大小及服务心跳。输出一行聚合 JSON，不回显原文、ID、异常或路径。退出 0 表示已识别数据未触发规则，1 表示告警，2 表示无可用记录、数据损坏或窗口过大。未知事件计入 ignored；单服务缺失不会自动判为断流，不能以空指标证明健康。

当前为内部演练阈值：API/AI 出现 5xx、上传完成请求错误、队列生产错误、任务失败尝试、失败回调异常、识别请求错误即提示。单服务 401/403 达 10 次且占比至少 20%、识别成功响应中降级至少一半且样本至少 10 条、队列完成样本启动延迟 P95 超过 30 秒也提示。未启用识别试用时持续降级为预期现象。识别状态仅代表 AI 响应，不代表 API 已接受候选或实际命中。P95 用最近秩法；启动延迟从任务创建算至最后一次处理开始，含重试和退避，执行耗时只计最终成功尝试；缺计时的旧日志不计入 timed。失败次数不是最终失败的唯一任务数。收到删除或回调告警后用原受控日志核查对应任务终态和对象状态，不要直接重放删除操作。

API 返回 `X-Request-Id`，并输出不记录查询串、请求体、令牌、签名 URL 或图片内容的完成日志；公开分享路径中的持有者令牌固定显示为 `:shareToken`。五类 Worker 任务以稳定领域 UUID 作为 `X-Request-Id`，在 Worker 完成/失败日志、AI 请求与 API 回调日志中保持一致。AI 验证该头并只记录方法、固定路径、状态、耗时和关联 ID；非法值替换为随机 UUID。API 与 Worker 在记录异常、持久化失败原因或发送终态失败回调前，统一脱敏 URL、Bearer/JWT、常见凭据、用户对象键、邮箱、手机号和长不透明令牌，并限制诊断文本长度。脱敏器不能作为记录请求头、请求体或查询串的理由。

生产日志平台需要按 request/job/artwork/analysis ID 建立检索，并对以下情况告警：

- API 5xx、认证失败突增、上传完成失败
- Redis 断连、队列等待时间和失败任务数
- 作品删除任务失败、超过保留窗口仍为 `PENDING`，或数据库已 `DELETED` 但对象仍存在
- AI 超时、无效输出和建议生成失败
- 对象存储 4xx/5xx、数据库连接耗尽和磁盘/备份异常

真实 Staging、TLS、告警接收人、生产备份/PITR 恢复演练和滚动回退只有在云环境与负责人确定后才能验收。
