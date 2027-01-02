# 墨习 · 开发交接

<a id="android"></a>

## 当前只交付 Android

当前按[第三阶段 C1–C8](ANDROID_PHASE3.md)执行，[119 版 B1–B4 与 A1–A6](ANDROID_GOAL.md) 用作回归基线。先看[已核验 APK 与截图](ANDROID_PREVIEW_141.md)，再看[真机记录](ANDROID_DEVICE.md)。源码提交、GitHub 构建、已下载校验的包与手机实测是四件事；不得把新提交的功能写进旧包说明。不要把下方历史多端任务当作当前待办。

### 第三阶段接手顺序

最新验收优先看 [C6 缓存及 C8 迁移](ANDROID_PHASE3.md)：Android 35 已通过一次下载重启复用及清理、119 → 133 离线覆盖升级；均有日志和截图。未在真机升级。排队的 135–138 被新提交取代，[139](https://github.com/liyimil/SHUFa/actions/runs/53144810423) 和 141 的按字筛选模拟器回归通过。全屏直接临写为 141 后源码，需另验。真机升级前后用 [只读核验](ANDROID_DEVICE.md) 比较首次安装时间。

239f585：移动端全量 166 项，通过 165、跳过 1；API 导入相关 43 项通过。按[导入手册](docs/content-import-runbook.md)从双审一致项生成 14 列 CSV，预检和提交均核对原图摘要。普通模板没有此保护，勿将复核文件降级。无人工审核结果时停在候选阶段。

联网与缓存：[Android 35 缓存测试](https://github.com/liyimil/SHUFa/actions/runs/53143903450)使用仅限临时构建的联调编号和内置文徵明原图，预期 8 次目录/字图请求、1 次 JPEG 下载。检查重启重开、清理前后 517 KB → 0 B 和未命中提示。测试包不可交付，正式下载列表仍为空。预览任务 135 在排队时被包含其改动的 [136](https://github.com/liyimil/SHUFa/actions/runs/53143903544) 取代，不是已验收版本。

132 后源码（未做联网真机验收）：短句可选未收录字，释文导览也有联网查单字入口。复测「書」及「書，𠮷水」，确认只有点击联网才发送单字。用至少 6 条带图结果，选左图、翻页、联网并排、缩放、查看出处、返回、退后台；撤图后重试不得显示半组。详见 C5/C6。本地 157 项移动测试通过 156、跳过 1；本地 HTTPS 11 次请求通过，不能替代安卓测试。

1. 当前可复查的是[141 离线体验包与 42 张模拟器截图](ANDROID_PREVIEW_141.md)，开发机 `build/MoXi-Android-141.zip`。真机基线仍为 119。先检查本人草稿和签名；仅覆盖、不卸载、不清数据。项目内 ADB 可传 `-Sdk build/android-adb` 给 check-android-device.ps1。
2. 129 含首次引导、重点复习和前后台恢复。129 后源码新增五体在线筛选及后台书体继承，数据库迁移 026 未在用户环境执行。核对 Actions 的 head SHA 后再归档，不要直接用最高版本号。移动端测试 `pnpm --filter @calligraphy/mobile test` 和 `pnpm --filter @calligraphy/mobile typecheck`。
3. [内容复核](docs/phase3-collection.md)：批号 82199e5f40c3，31 图 1,423 处全部待审，原图及两份独立意见不要提交。需指定两位复核人，再按导入手册核对。APK 内置仍为 3 件 19 处，不能按候选数字宣传。
4. 未提供可信服务地址。联网预览需另配 Actions 变量 ANDROID_CATALOG_URL 并手动启用 catalog；默认离线。验证服务契约、授权、缓存和隐私后再考虑上线。不要为解决测试自动部署、付费或启用用户上传。

### 第二轮如何使用旧成果

- [原 PRD](AI辅助书法学习产品需求文档-PRD.md) 的「写一个字，找名家同字」保留在习字页。可通过本机识字或手动纠正，选原帖并排、叠加、再练；首页看帖和查字不用相机。沿用[技术选型](AI辅助书法学习产品-技术选型文档.md)的 React Native、Expo、TypeScript 和现有安卓打包流程，不另建客户端。
- 内容从[八件馆藏定位表](docs/seed-transcription-index.md)和[来源清单](apps/mobile/assets/SOURCES.md)继续积累。60 个候选字是找字线索，并非已发布原迹。112 版有 17 个原帖视窗；第二轮源码在同一文徵明图档上加「金」「自」，共 19 个视窗、18 个不同字。字形索引、测量基准、临写提示同步更新，旧作品 ID 和保存格式不变。
- 保留[原架构](AI辅助书法学习产品-系统架构文档.md)中来源可追溯、用户确认、建议有依据的约束。沿用 [App.tsx](apps/mobile/src/App.tsx) 的裁切与草稿流程。旧服务端异体检索、授权审核和[固定清单评测](apps/ai-service/README.md)保留为内容审核与评测工具；离线 APK 不连接这些服务，也不把几何测量或原帖提示计作个性化 AI 点评。旧配置按下方矩阵核对，不把服务端密钥打包到手机。
- 以 vivo S15 的 112 版实测为升级对照。真实手写质量待测；同源原帖匹配和印刷字识别不作手写命中率。

### 第二轮构建与回归记录

**交接起点：[119 / ca43fa6](https://github.com/liyimil/SHUFa/actions/runs/52905167929)**。开发机取 `build/MoXi-Android-119.zip`，或按[指南](ANDROID_PREVIEW.md)找独立 APK、摘要和 28 张截图。新机器在产物过期前可下载，过期后请向交接人取 ZIP。重新构建会更换版本号与摘要。

- [x] 复用 112 的本地存储、签名和内容；移动端 111 项通过，包含 19 个视窗逐一重算与匹配、白边与紧裁、空白拒识和导航。构造数据兼容性检查见真机表，不能替代实际升级。
- [x] Android 35 离线回归：118 的返回跳页已修复，两次返回分别恢复查字滚动位置和原帖选字。短句去重和返回、深底格线、短帖标题、首屏按钮、同字对照、重启、再练、拒绝相机后选图、作品复盘及删除均通过。四份馆藏匹配报告均为 shape，白边「水」改「永」清除旧推荐。
- [x] vivo S15 已从 112 覆盖到 119，默认字号 B1、原键盘短句输入、再练及冷启动均通过。测试收藏和记录已清理。含本次真机验收表的本地归档为 `build/MoXi-Android-119-vivo.zip`，原 ZIP 仍是升级前的文档快照，APK 相同。
- [ ] 后续另验：旧作品文件迁移、真实手写、实拍偏斜和教学建议质量。不要在个人手机上运行模拟器脚本、卸载、清数据或改变手机设置。

```powershell
pwsh -File scripts/package-android-preview.ps1 -RunId 52905167929 -ExpectedCommit ca43fa648d46861d2f1d9bad8de733955861eac4 -CheckOnly
```

以上需 gh 已登录；去掉 `-CheckOnly` 可在本地无同名 ZIP 时打包。历史版本如下。

读图限制：118 的 Android 35 模拟器使用 1080 × 2400、密度 360。切换米字格和田字格时对角线变化，横线仍有浅色和深色两层；「记一次练习」红色按钮在首屏纵坐标 1362–1469 像素处完整可见。该设备显示比例与 vivo S15 不同，不能替代真机默认字号验收。

- [114 / fc7e78d](https://github.com/liyimil/SHUFa/actions/runs/52883423869) 通过当时的 Android 35 离线脚本。已下载核验 81,023,925 字节的 APK，SHA-256 为 `b3cd0c1f014a2b9c8024fe1b1bf10cef81714ae62b7c8d58f24e5dbe3f1f8612`。四份匹配报告为梁启超「永」、文徵明「水」、宋理宗「水」及其白边对照，均为字形近似。未覆盖下一条的返回场景，不作为导航修复版。
- [118 / 4459fc4](https://github.com/liyimil/SHUFa/actions/runs/52884870910) 未通过，不交付。Android 35 已跑到：[短句候选](docs/android-118/draft-phrase-water.png) → 选「書」查看释文 → [返回后候选仍在](docs/android-118/draft-phrase-return.png)，[未收录提示](docs/android-118/draft-rare-search.png)、[米字格](docs/android-118/draft-song-practice.png)、[田字格](docs/android-118/draft-song-square.png)、[短帖标题和定位框](docs/android-118/draft-song-return.png)可见。不能把中断后的用例记为通过。
- 118 复现：从首页开文徵明原帖，查「天」，下滑后点「查看原帖位置」，[原字定位正确](docs/android-118/draft-wen-tian.png)，但系统返回[直接跳到首页](docs/android-118/draft-failure.png)。原因是导航遇到同名原帖页就截断栈。`ca43fa6` 将再次查看位置作为独立页面并按层保存来源。验收时第一次返回应恢复查字按钮的滚动位置（偏差小于 8 像素），第二次应回到原帖的「天」，不能靠补滑动通过。

| 目标    | 当前入口和验证重点                                                                                                                                                                                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 首页 | [index.ts](apps/mobile/index.ts) 注册 [Studio.tsx](apps/mobile/src/Studio.tsx)，四页和系统返回在 [navigation.ts](apps/mobile/src/navigation.ts)。App.tsx 仅作为拍字子页。检查首次打开不要求注册或授权。                                                                         |
| A2 查字 | [原帖来源](apps/mobile/assets/SOURCES.md) 对应三件作品、四张图、19 个范字视窗；[liang.ts](apps/mobile/src/liang.ts) 定义位置和观察提示。两套开源字体共覆盖 6763 字，不是 6763 个原帖字。[collection.ts](apps/mobile/src/collection.ts) 复用旧工程的静态释文索引，不需运行后台。 |
| A3 临写 | [study.ts](apps/mobile/src/study.ts) 校验本机记录。用「水」选宋理宗，切田字格后重启，核对字、书家与格子均保留。                                                                                                                                                                 |
| A4 复习 | Studio 将当前范字、格子、收藏和记录存入应用私有 study-v1.json。作品副本在 study-photos-v1，草稿与相册原图独立。检查再练、取消收藏、两次同字切换及删除后重启。不要通过卸载或清空用户数据处理升级失败。                                                                           |
| A5 拍字 | [DraftReference.tsx](apps/mobile/src/DraftReference.tsx) 使用 [本机识字模块](apps/mobile/modules/ink-reader) 给出可纠正候选；[ink.ts](apps/mobile/src/ink.ts) 只算墨迹宽高。原帖提示、几何测量和模型识字分开验收。没有证据证明能诊断笔法或达到教师水平。                        |
| A6 交付 | [操作说明](README.md#android-preview)。使用同一次成功运行的 APK、权限清单、截图与测试结果。真实照片、拍摄质量和真实手机交互仍需按真机表逐项记录，拒绝相机权限与允许后拍摄两种路径都要测。                                                                                       |

在仓库根目录使用 Node 24、pnpm 11.9.0。安装后不需要后端或云服务密钥：

```powershell
pnpm install --frozen-lockfile
pnpm --filter @calligraphy/mobile test
pnpm --filter @calligraphy/mobile typecheck
pnpm --filter @calligraphy/mobile build
gh run list --workflow android-preview.yml --limit 5
```

上面的 build 只导出 JS 和资源，不能替代 APK。原生构建见 [android-preview.yml](.github/workflows/android-preview.yml)。同一 PR 保留正在执行的任务和最新排队任务。用运行详情的 headSha 核实源提交。模拟器测试会创建合成图、改网络状态和重启应用，仅限一次性托管环境，不能对用户手机运行。

## 历史多端交接资料

> 当前以[安卓书法 App 目标](./ANDROID_GOAL.md)为准。下方多端计划与进度仅供历史参考，不作为本版验收依据。

> 在隔离测试环境执行 pnpm e2e:worker:local，查找日志「Synthetic mobile upload through first glyph bytes」。[CI 52426368591](https://github.com/liyimil/SHUFa/actions/runs/52426368591/job/162174780175) 在 2896e28 通过：20 次串行合成横线测试复用手机端 API，从申请上传至下载同字裁图并核对内容，P50/P95 为 1056/1143 ms，超过 5 秒 0 次。分段 P95：上传 104 ms、分析轮询 1011 ms、确认至下载 32 ms。含轮询和自动确认，不含登录、人工停顿、手机渲染或公网，不能据此认定真实首屏达标。

> 结构对比基准 benchmark_structure 复用建议评测清单。Windows AMD64 / Python 3.12.13 合成矩形偏移、近似重合、空白各一组，共 30 轮 90 次，P50 9.40 ms、P95 11.61 ms、约 106 次/秒、进程峰值 64,950,272 字节。仅验证计时，不是真实教师评审或线上数据。

> M1-10 新增离线 CPU 基准，命令见 apps/ai-service/README.md。Windows AMD64 / Python 3.12.13 合成冒烟：3 张线条参考图、1 张偏移横线重复 100 次，P50 4.59 ms、P95 6.10 ms、211 次/秒、进程峰值 65,191,936 字节。仅验证采集链路，不代表真实识别质量、生产容量或成本，不能作为采购依据。

> API 新增单实例定时复查 CANCELLED_UPLOAD_SWEEP，默认 disabled。启用前核对环境和清理范围，见 infrastructure/OPERATIONS.md「取消后的迟到图片复查」。不替代版本桶清理审批或只读审计。node-forge 已从 1.4.4 更新到 1.5.0，需按锁文件安装。

> 安卓离线包 build/android-preview/52323169824/calligraphy-preview.apk（f0ee997；SHA-256 D765DFCBE65A210B59E6F4BE9C43A153D753EE63548A25294EE0AC21072601DB）含拍摄对照图入口，模拟器已通过相册换图取消、替换和重启检查，未验收真机相机。取消上传重试可再次清理迟到对象；未重试的历史记录可用 scripts/audit-deleted-artworks.mjs 只读复查，详见运维手册。

> API 取消上传、拒收图片与 Worker 现共用 packages/artwork-storage。两服务都需要 GetBucketVersioning 和 ListBucketVersions；API 的 UPLOAD_VERSION_PURGE 与 Worker 的 ARTWORK_VERSION_PURGE 分开审批，均默认关闭。单独启动前先执行 `pnpm --filter @calligraphy/artwork-storage --filter @calligraphy/observability build`。仍需核查签名有效期内迟到写入。

> 用户作品删除 Worker 新增桶版本状态查询和版本列举要求。版本桶永久删除开关 ARTWORK_VERSION_PURGE 默认 disabled，未获批准不得开启；残留版本不能回调完成。见 infrastructure/OPERATIONS.md「用户作品延迟物理删除」。未运行生产删除或迁移。

> 存量裁图核查需要两桶的 ListBucketVersions 权限，现在会核查被删除标记隐藏的图像版本。旧桶仍有数据版本、私有版本匿名可读或结果不确定均不能放行。执行方法及退出码见 infrastructure/OPERATIONS.md。工具不会迁移或清除数据，未在生产环境执行。

> 安卓 52317913367 已通过双图像素、默认叠加、旋转 5° 和复位检查，截图在 build/android-preview/52317913367-screen。后续版本新增「拍摄对照图」及裁切用途提示，前述构建不含这个入口。实机复测：先保留草稿，拍摄对照图，拒绝相机权限后改走相册；确认裁切页明确提示保留原草稿。分别取消、更换对照图并重启，核对仅原草稿恢复。主按钮「重新拍摄」仍会替换草稿。

> 识别校准策略新增 maximum_unknown_acceptance。内部试用必须在验证集和独立测试集分别包含真实库外字并满足预先约定的误报率上限。无此证据的旧报告只能用于离线分析，不能启用服务。详见 apps/ai-service/README.md。

> 识别试用：见 apps/ai-service/README.md「受控试用」。AI_TRIAL_DIRECTORY 与 AI_TRIAL_APPROVAL 默认未配置，生产仍为手动确认。已接入经校准的参考库加载和到期降级，未提供真实授权库、独立测试报告或审批。合成图 FastAPI 测试仅验证流程。

> 可安装的双图离线 APK：build/android-preview/52314629565/calligraphy-preview.apk，提交 f42327ab1c88031eaa0c1ea4641fd7d0ea1e8bda，SHA-256 5E75D00A0BAC817C354C4CF7CA915BB7951E7C737FE39F71B1DF4A37B06CDA06。Android 35 模拟器完成合成图裁切、双图模式切换、重启恢复、删除和原图保留检查。旧测试滚动手势使叠图上移，不能作为默认对齐证据。后续测试改用边缘滚动并检查像素、旋转与复位；实体手机和联网仍待验收。

> 后台「原帖候选框任务 → 查找种子字」：输入单字跨帖定位，或选择馆藏版本列出候选。结果只读，不改动原帖标注。维护时同步更新 docs/seed-transcription-index.md 与 apps/admin/lib/seed-index.json，运行 pnpm --filter @calligraphy/admin test 核对。可用「園」检查文徵明楷书第 191 段和赵孟頫法帖第 44 段。定位后须另核对图档、原字和出处。

> 安卓预览：861e7a1 的 CI 52125061573 全部通过，离线包 52125061618 已校验 SHA-256：00AE787E5F9E8E3E54C7DBCF766832A475C43746A3FDD2B9E086B199AFFA6969。该包不含后续的本地双图对比。
>
> 本地双图复测请使用更新构建：保存第一张裁切草稿 → 从相册添加对照图 → 确认裁切 → 并排/叠加 → 移除或重启。只应恢复第一张。第二张仅临时缓存，替换、移除、组件卸载时尝试清理，强杀后可能由系统稍后回收。Android 重建时无法区分选图入口，若已有草稿，恢复的选图按对照图处理，避免覆盖。离线不调用识别或名家检索。

> **范字存储切换（优先于下文历史记录）**：现为 83 项契约。新 Worker 将裁图写入私有桶，分析也从私有桶读取。API 通过 `/api/v1/content/glyphs/{glyphId}/glyph.webp` 或同目录 thumbnail.webp 返回已发布且当前许可允许的图，读前后校验权限、核对 SHA-256，禁止缓存。API 进程的 API_BASE_URL 必须是手机和浏览器可达的 Origin；Worker 可单独使用内部 Origin。
>
> API 和后台需配套部署。编辑、审核、权利角色可在单字列表核对待审或已批准的私有裁图。通过审核需提交预览返回的 checksum（请求字段 cropChecksum）和 updatedAt（reviewedVersion）；旧客户端缺字段将被拒绝。版本变化后刷新并重新核对，勿将预览数据写入日志或本地缓存。
>
> 发布前还会核对最新审批审计的 approvedVersion 与 cropChecksum，并重读私有裁图。升级前已批准但尚未发布、缺少版本证据的记录，需由编辑核实并重新提交标注，再由另一账号复审；不要直接补写审计字段。已发布记录不会自动撤销，需单独核查历史数据。新发布审计通过 reviewAuditId 指向审批记录。
>
> 部署前暂停旧裁切任务，备份并按 glyph_assets 清点存量文件。先禁止旧公开桶匿名读取范字并清 CDN 缓存，按原键将核验过的裁图迁到私有桶，逐一比对尺寸、类型与摘要；非标准键、缺失或不匹配的文件隔离后重裁复审。不得复制用户作品或原帖到公开桶。同步升级 API 和 Worker，刷新 Web 目录缓存，复测未审、已发布、过期和下架链接；回滚时维持匿名拒绝。**代码不会迁移旧文件或修改云端策略**，迁移与存储审计未验收。旧公开链接可能已有客户端缓存。

> 交接版本：2026-08-06
> 仓库路径：`C:\Users\asus\Desktop\github\书法`  
> 当前目标：完成《AI辅助书法学习产品-实施目标与任务拆解》中的阶段 0 技术验证和阶段 1 MVP  
> 当前结论：核心工程闭环已实现并可本地构建；完整验收和公开上线尚未完成  
> 配套清单：`TASK_CHECKLIST.md`

## 0. 给下一位 AI 的第一段提示

不要从零重写，也不要先升级依赖。先把本文件、`TASK_CHECKLIST.md`、`PROJECT_STATUS.md`、PRD、架构、技术选型、实施任务和 `docs/decisions` 全部读完，然后以当前代码和命令输出为事实。

当前仓库最容易被误判的五件事：

1. 核心 App 流程已经有大量实现，不是只有脚手架。
2. “识别”目前依靠用户手动确认；没有毛笔字 Top-K 模型，不能声称识别已完成。
3. 目录、后台和权利门禁齐全，但仓库不含真实授权名家字库，不能把示例或任意网络图片当真迹。
4. 五个生产镜像已在 GitHub Actions Linux runner 和本机 Docker 29.6.2 构建通过；本地 PostgreSQL/Redis/MinIO 跨服务冒烟（17/17）、五类 Worker E2E（19/19）、故障演练（8/8）、内容下架失败恢复（5/5）、单 API 进程性能基线和隔离恢复（2/2）也已通过，但 Staging/生产运行链路仍未验收。
5. 当前功能分支为 `codex/openapi-client-errors`，实现提交 `3fc147d` 已推送并建立草稿 PR #1；继续开发应保留该分支上的契约、错误处理和离线草稿改动，不要退回旧 `main`。

M2-04、M2-16、M2-14、三端错误追踪、App 离线草稿、App 内精确框选/方向修正、M5 公开 Web、Node 依赖公告修复、M7-06 练习内切换参照、M3-11 Web Cookie 会话、M7-10 部件分析降级端点、M9-09 安全边界扩展、Docker 本地跨服务冒烟（17/17）和五类 Worker E2E（19/19）已完成。2026-08-06 又重新验证故障演练 8/8，完成缓存失效 503 后的重复下架恢复 5/5、单 API 进程性能容量基线、随机隔离 PostgreSQL/版本化 MinIO 恢复 2/2，并在本机实际构建五个生产镜像。文档中可本地执行的工程验证已跑完；下一步依赖 App 真机、真实授权内容/模型、Staging/CDN/云备份和责任人验收，不要用本地结果替代这些外部条件。

## 1. 产品目标与不能改变的边界

目标闭环：

```text
拍照/相册
  → 私有直传与图片安全准入
  → 图片质量检测
  → 识别候选或手动确认汉字
  → 检索经过审核且允许公开的名家同字
  → 并排/叠加对比
  → 可解释、可复核且不超过三条的结构建议
  → 再练一次
  → 历史、收藏、分享、反馈和删除
```

必须保持的产品原则：

- 名家、作品、版本、出处和权利只能来自审核后的结构化内容。
- AI 不得修改版权、发布、权限或用户授权事实。
- 没有可靠模型时必须允许手动确认，不能生成看似可信的候选字。
- 没有书法专家规则时只能输出可测量几何现象，不能宣称艺术评分、部件比例或主方向结论。
- 用户图片默认私有；分享必须主动创建，训练授权与公开分享、存储授权相互独立。
- 删除先撤销业务访问和分享，再由可重试 Worker 物理清理对象。
- PostgreSQL 是业务事实库；Redis 和对象存储不能成为唯一业务状态来源。

## 2. 文档阅读顺序

1. `AI辅助书法学习产品需求文档-PRD.md`：用户、范围、流程和验收目标。
2. `AI辅助书法学习产品-系统架构文档.md`：模块边界、数据流和安全设计。
3. `AI辅助书法学习产品-技术选型文档.md`：技术栈与选型理由。
4. `AI辅助书法学习产品-实施目标与任务拆解.md`：M0～M9 的权威任务定义。
5. `PROJECT_STATUS.md`：已经实现的工程闭环、验证基线和外部阻塞。
6. `TASK_CHECKLIST.md`：逐个任务的完成、部分完成和未完成状态。
7. `docs/decisions/0001`～`0008`：隐私、收藏、分享、版权、脱敏、图片安全、失败降级和 OpenAPI 决策。
8. `docs/dependency-security-baseline.md`：当前 Node 公告、精确版本覆盖和兼容性证据。
9. `infrastructure/OPERATIONS.md`：发布、迁移、回滚、备份、删除、告警和上线门禁。
10. `docs/content-import-runbook.md`：真实内容批量导入流程。

## 3. 仓库结构与职责

| 路径                     | 技术                                        | 职责                                                                         | 当前状态                                                              |
| ------------------------ | ------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `apps/mobile`            | Expo 57、React Native 0.86                  | 拍照、裁切、上传、确认、查字、对比、建议、再练、历史、收藏、分享、反馈、删除 | 核心工程流程、精确裁切和离线草稿已实现；无 Top-K 和真机验收           |
| `apps/web`               | Next.js 16、React 19                        | 公开查字、范字详情、分享页、OG/Metadata/JSON-LD                              | 功能、E2E、axe 与本地 Lighthouse 预算已完成；缺真实 CDN/设备验收      |
| `apps/admin`             | Next.js 16、React 19                        | 内容录入、权利、原图、预切分、框选、标注、导入、审核、发布、反馈、教师抽检   | 工程功能和生成类型已接入；缺真实内容操作验收                          |
| `apps/api`               | NestJS 11、Prisma 7、PostgreSQL             | 模块化单体业务事实和权限边界                                                 | 209 项测试通过；22 组迁移已在本地 PostgreSQL 17 验证                  |
| `apps/worker`            | Node 24、BullMQ、AWS S3 SDK                 | 质量、裁切、预切分、结构分析和物理删除任务                                   | 16 项测试通过；五类 Worker 端到端真实任务全通（19/19）                |
| `apps/ai-service`        | Python 3.12、FastAPI、OpenCV、NumPy、Pillow | 图片质量、裁切、预切分、归一化和几何结构比较                                 | `uv.lock`、mypy strict、23 项 pytest；没有 Top-K 模型和正式固定评测集 |
| `packages/api-contract`  | OpenAPI、openapi-typescript                 | 稳定 OpenAPI 和跨客户端类型                                                  | 81/81 个操作强类型，9 项契约测试                                      |
| `packages/observability` | TypeScript                                  | API/Worker 共用路径和诊断脱敏                                                | 3 项测试通过                                                          |
| `packages/domain-types`  | TypeScript                                  | 平台无关领域类型占位包                                                       | 可构建；暂无运行时测试和大规模复用                                    |

主要版本：Node 24、pnpm 11.9、TypeScript 5.9、Next 16.2、React 19.2、NestJS 11.1、Prisma 7.8、Expo 57、React Native 0.86、Python 3.12。

## 4. 已完成工作的完整摘要

### 4.1 移动端

- 相机/相册选择和权限拒绝提示；独立 App 工作台以原图像素坐标完成方形框选、拖动、按钮精确移动、边界缩放和 90° 方向修正。
- `expo-image-manipulator` 生成真实裁切结果后复制到 Expo 持久文档目录；最小元数据和稳定上传请求 ID 可离线恢复，替换、放弃、提交与损坏状态会清理，取消或失败不覆盖原草稿，避免依赖相册临时 URI 或重复提交。
- 匿名会话、SecureStore 持久化、Access/Refresh Token 轮换、撤销和旧 Access Token 会话升级。
- 带 `clientRequestId` 的上传预约、S3 签名直传、完成、取消、丢失响应重试和服务器清理提示。
- 图片质量轮询；`PASSED`、`NEEDS_RETAKE`、`FAILED` 均有终态处理。
- 质检技术失败时停止轮询，只开放手动确认、查字和本地对比，不允许进入结构建议。
- 单字确认、公开目录检索、书家/碑帖/书体筛选、范字详情和来源上下文。
- 并排对比；叠加对比支持移动、缩放、旋转、透明度和恢复默认。
- 中心线、外框和重心辅助线与 AI 几何参数一致。
- 创建练习、异步结构建议、失败终态、再练一次和前后尝试关联。
- 手机端弱网复测：首次练习分别在私有图片 PUT 成功后的完成确认和质检轮询阶段断网，等待重试按钮出现再强退重启。恢复网络后手动点击“重试确认上传”应复用原 uploadId，“重新查询质检结果”只读取原 artworkId。核对请求次数，不记录签名链接、令牌或原图。若服务端明确返回 UPLOAD_OBJECT_NOT_FOUND，下一次允许重新传图。换图后不得沿用上一张的进度。需配置后端，离线预览包不具备网络流程。
- 本地草稿 v2 使用 Expo 文件校验值（MD5）检测意外损坏，仅保存在本机，不作身份认证或抗篡改保证。v1 首次恢复建立基准，不重置进度时间；恢复时发现校验不符清除本地草稿，不影响系统相册或云端。
- 恢复边界：首次练习和复练沿用本机草稿，PENDING 绑定请求、用户和 API 地址，复练另存 practiceId、expectedGlyphId；重启后用户继续时先读取原练习，记录或范字编号不符、无法取得、旧版缺少范字编号时均不继续传输或自动改为首次练习。进度写入满 24 小时后下次恢复时清除，质检终态标记 SUBMITTED 后下次启动清除。放弃草稿不删除云端作品。PUT 中途、进度写盘前被杀或写盘失败不保证跨重启恢复。移动端测试含模拟两次重启，尚未完成联网真机强退验证。
- 安卓离线预览：[e825cb2 构建](https://github.com/liyimil/SHUFa/actions/runs/51957569557) 已在 Android 35 模拟器冷启动并检查首页，截图与 APK 分别位于本机 build/android-preview/51957569557-screen/emulator-home.png 和 build/android-preview/51957569557/calligraphy-preview.apk。APK SHA-256 为 D7AD8E093761296AD51DEF02B35E57F7CED82C6451C54ECECBC6BB6DB82C7CC6。只验证离线首页和取图入口，未验证实体手机、实拍和联网。
- 分享接口升级：POST /practices/:sessionId/shares 必传 expectedGlyphId 和按练习顺序排列的 expectedArtworkIds，缺少快照的旧客户端不能新建链接。同步升级 API 与联网客户端，停用旧写入进程。创建时锁定用户授权和练习，读取时复核授权；追加复练、改换范字、删除作品或撤回公开授权会撤销相关链接。已有旧链接无法还原最初分享范围，部署前由负责人评估是否批量撤销；本次未批量修改历史数据。已签发的图片地址仍有过期窗口。
- 分享预览须同时部署 Web 和 API。/shares/{token}/images/{sequence} 经 Web 转发到 API，返回去元数据 JPEG，不签发公开存储链接。禁缓存、禁止日志记录令牌。验收：同地址撤销前 200、撤销后 404；已下载副本无法收回。
- 换范字接口升级：PATCH /practices/:sessionId/glyph 需要新 glyphId、原 expectedGlyphId 和按展示顺序排列的 expectedArtworkIds；联网客户端和 API 配套发布。持有练习行锁时检查作品列表和原范字，旧页面不能覆盖另一端的新选择或清除新增作品的建议。列表一致且已是目标范字时只返回当前状态，不重置分析。旧版请求缺少快照时拒绝写入。
- 复练接口升级：联网客户端和 API 配套发布，POST /practices/:sessionId/attempts 必传 artworkId 和 expectedGlyphId。持有练习行锁后核对当前范字，防止恢复后到提交前发生换字。真机复测：另一设备分别在断网期间、质检后确认前切换范字，均不应追加次数；重新打开练习核对新范字再选图。
- 复练真机验收：重复上述两种断网操作，恢复后检查原字、范字及练习编号，确认后只追加一次。另测首次保存成功但收藏响应丢失：应显示已保存，点击“重试收藏范字”只重试收藏，不新增练习；此按钮状态仅保留在当前进程中。
- 首次或复练保存响应丢失时，使用原作品与原范字或复练会话重试。事务按作品、练习会话顺序加锁，已绑定作品只接受原字确认。提交 8dbeb7f 的 [Worker E2E 30/30](https://github.com/liyimil/SHUFa/actions/runs/51931594138/job/160561667535) 已验证并发首次与复练保存、空候选与有序候选、人工纠错及删除清理。
- 历史复盘复测：在同一记录中先点第 7 次，再点第 2 次，检查图片及可靠的结构变化均按 2 → 7 排列。跨记录同字只看原图，范字不可用或分析不可靠不显示变化数值。离线 APK 不覆盖此流程。
- 联网切换范字：用至少两个已发布同字范字和含两次作品的记录，检查取消不改数据、确认后练习序号不变、按新参照重算且旧辅助线不出现。模拟 PATCH 响应丢失，核对只发 GET 确认结果。切换记录应取消旧查询。结构提示轮询每轮最多 20 次、30 秒；超时或断网可点“重新查询结构提示”，不重新上传。当前移动端 65 项测试通过，尚需真机交互验收。
- 手机端建议反馈升级：API 与联网客户端需配套发布。练习返回 attempts[].analysis.id，新 STRUCTURE_ADVICE 工单使用 PracticeAnalysisRun + 该编号，服务端校验本人、作品可用且分析 READY；旧客户端的 PracticeSession 提交会被拒绝，需升级并刷新记录。既有工单保持原引用，不回填或推断轮次。切换后旧编号仅用于历史区分，不保证可以还原原始分析内容。
- 教师抽检升级：暂停旧版抽检写入，执行 202607180025_review_analysis_run 迁移，同步升级 API 与后台，刷新已打开的抽检表单。每轮分析单独记录审核意见；迁移前无法确定轮次的意见保留为历史（runId 为空），不算当前轮已审。旧轮次提交返回 404，请重新拉取样本。Worker E2E 在回滚事务中检查新轮待审、旧轮意见保留、过期提交拒绝和两条独立审计。
- 结构重算部署注意：API 和 Worker 的内部任务/回调均要求 runId（现有 PracticeAnalysisRun.id，无数据库变更）。升级前暂停新任务并排空旧队列，成套升级，不要混跑；缺少 runId 的旧回调会被拒绝。未完成记录可通过重新读取练习按当前 runId 入队。队列按本轮编号去重，不再按永久练习次数编号去重。Worker E2E 增加 A→B→A 后拒绝旧成功与失败回调、重新入队并要求 READY 的检查。
- 移动端删除复测：将最近作品加入历史对比，删除后检查预览、对比和练习列表立即移除相应图片；断开轮询、模拟重新排队失败，确认不误报物理删除。只有服务端返回匹配的 DELETED 才显示服务器原图已清理。重试入口仅保留在当前进程内；本机移除的是应用草稿，不会删除系统相册原件。仍需联网真机验收。
- 繁简异体：作品保留用户确认字，练习会话使用匹配到的规范字。查字、创建练习和异体再练共用 `resolvePublishedCharacter`。先查有合规公开范字的精确字；没有时需异体关系及同一规范字下公开范字的 observedCharacter 双重匹配。无候选或多义时不猜字，返回空结果。验收时需在授权数据环境核对精确命中、唯一映射、映射撤销、多义、筛选与再练；本地仓储测试和 Web 模拟接口不代表真实字库验收。
- 手机端再练复盘：同一练习记录最近两次均有可靠分析，且版本和范字参照指标一致时，展示相对范字的横纵重心偏移、宽高比偏差及方向变化。离线草稿不计算；低置信度不展示建议和数值，失败不提示继续等待。真机验收时用同一范字分别拍摄偏左、偏右的练习，核查方向、次数与原图一致，再检查换范字和分析失败时不沿用旧值。入口见 `apps/mobile/src/practice-review.ts`。
- 历史列表、同字筛选和任意两次同字作品并排复盘。
- 收藏、取消、分组、移动、上下排序、删除分组和从收藏进入练习。
- 主动分享、撤销分享、反馈提交/进度和作品删除终态轮询。
- 结构提示支持逐条评价：选择“有帮助”或“不准确”，可填 500 字以内说明，再点“提交反馈”。工单仍以 PracticeSession 校验归属，练习序号和提示维度写入 message，属于用户反馈而非服务端核验的标注；不自动进入评测集。真机验收需覆盖同一遍两条不同提示、下一遍独立提交、切换记录不带出草稿及“反馈处理进度”回查。
- 固定事件名、幂等事件 ID 和练习会话所有权约束的埋点。

### 4.2 公开 Web/H5

- 首页单字输入、编码汉字固定路由和服务端渲染。
- 书家、碑帖和书体筛选；固定 Glyph 详情 URL。
- 来源、权利署名、原帖页码/边界框上下文展示。
- 空结果和服务失败降级，不伪造相似字。
- Next 标签缓存；API 通过共享令牌调用内部失效端点。
- 动态 Metadata、Open Graph、Twitter Card 和无内部 ID 的 JSON-LD。
- 公开分享页面、撤销/过期失效页面。
- 分享 OG PNG 只使用不含用户图片地址的最小摘要。
- Playwright 通过受控合成 Mock API，在桌面 Chromium 和 Pixel 7 视口回归查字、筛选、详情、来源坐标、有效分享及同一 token 撤销失效；CI 失败时保留 trace、截图和视频。
- axe-core 在两种视口覆盖首页、App 引导、未筛选/已筛选单字页、详情、有效/撤销分享七种状态；Lighthouse 13 对生产构建的首页和单字页各运行三次并按中位数执行 3 秒首屏及 TTFB/TBT/CLS 预算，方法和基线见 `docs/web-performance-accessibility-baseline.md`。Linux/CI 使用 standalone，Windows 使用同一构建的 `next start`。
- 首页和静态 `/app` 引导页明确区分 Web 的公开查字/来源核验与 App 的拍摄、对比、建议、复练和记录能力；真实内测渠道没有验收前只显示“内测准备中”，不伪造下载按钮或商店链接。

### 4.3 内容管理后台

- 管理员账号使用 scrypt 哈希，角色为 `EDITOR`、`REVIEWER`、`RIGHTS`、`ADMIN`。
- 书家、作品、版本和权利记录的创建、更新、启停和审计。
- 主数据停用时级联归档公开内容，删除公开衍生物并失效 Web 缓存。
- 权利失效时精确归档受影响 Glyph，而不是无差别删除。
- 原图私有直传、SHA-256、已入库和进行中上传重复检测。
- 持久化预切分任务和候选框，Worker 失败终态。
- 五分钟私有原帖预览、缩放拖拽和像素级框选。
- 候选接受/驳回、规范字、观察字、异体类型、释文和标注人。
- CSV 模板、严格表头、BOM/引号处理、最多 200 行、逐行报告和零污染原子提交。
- 异步 Glyph 裁切、双人审核、发布权利门禁、纠错重裁、带原因下架。
- 不可变内容历史、字段差异和通过正常更新链路恢复前一版本。
- 反馈分派、用户可见处理说明、关闭和审计。
- 现代临摹（C 级）发布要求：权利记录填写许可名称，署名以“临摹者：姓名”开头，姓名应替换为经核验的实际署名。不要把参照书家填成临摹者。已有记录升级前逐条复核；移除许可或有效署名会触发下架及衍生图清理。字段格式校验不能代替授权凭证与人工核验。Web 详情、列表、分享摘要及 JSON-LD 要区分原作和临摹。
- 教师建议抽检、意见、审计和闭环漏斗。

### 4.4 API 与数据库

- 22 组顺序 Prisma 迁移，覆盖目录、用户作品、分析、审计、内容上传、练习分享、反馈、刷新会话、隐私、纠错、主数据生命周期、重复索引、预切分、标注、导入、上传幂等、事件、分析溯源、删除任务、收藏分组和质检终态失败。
- 公开目录严格过滤 `PUBLISHED`、有效公开权利、非 AI 生成、当前有效主数据。
- 上传限制：10 MB、JPEG/PNG/WebP、单边 256～12000、4000 万像素、单帧、完整解码。
- 完成上传时不信任客户端 MIME/尺寸；拒绝后清理私有对象且不进入队列。
- 练习和再次尝试必须绑定本人、质检通过、字符一致的作品和当前可公开范字。
- 建议结果持久化对象键、SHA-256、归一化、测量、模型和规则版本。
- 分享使用高熵令牌，数据库只存 SHA-256；公开摘要不签用户图片 URL。
- 删除在事务中撤销作品访问和分享，再创建可重试物理删除任务；旧 attempt 回调不能覆盖新一轮。
- 三维用户授权：存储、公开分享、模型训练，各自独立时间和审计。
- 反馈引用与写入在同一个可串行化事务内核对。识别与质检工单只引用本人未进入删除流程的作品；出处工单需要当前可公开的范字；普通产品建议不传引用。后台负责人不返回给普通用户。
- 结构提示与教师抽检、用户评分均核对范字公开状态、对象键、范字文件 SHA-256 和用户原图对象键。重新裁切沿用旧路径时仍能识别校验值变化。历史作品保留，无法核对的已完成分析在读取时映射为 FAILED / ANALYSIS_INPUT_CHANGED，读取不改写原记录，也不会自动重新分析。核对使用数据库登记的校验值，不能检测绕开入库流程的存储侧改写。
- 先部署 API 再更新 App。当前范字图片仍可用时，历史练习可点“按当前范字重新分析”。PATCH /practices/:sessionId/glyph 在原快照外携带按作品顺序排列的 refreshStaleRunIds。服务端加锁核对后仅删除失效轮次、清除对应建议并重新调度，保留作品和分享；旧请求不能覆盖新结果。响应丢失只读核对。范字下架时需改选可用参照。跨服务回归见 apps/api/scripts/worker-e2e.mjs 的 Same-reference refresh，另需联网真机验收。
- 业务事件只允许固定字段，没有任意自由文本；漏斗窗口最长 90 天。

### 4.5 Worker 与 AI

Worker 队列：

- `artwork-analysis-v1`：下载私有作品、调用质量服务、回调结果或最终失败。
- Glyph 裁切：调用 AI 裁切、上传不可变公开 WebP、回调尺寸和校验和。
- 原帖预切分：调用 AI、持久化版本化候选框和失败终态。
- 练习结构分析：下载用户和范字、调用几何比较、回调建议/溯源或失败。
- 作品删除：幂等删除私有对象，最多重试五次并回调终态。

AI HTTP 边界：

- `GET /health`
- `POST /v1/image-quality`
- `POST /v1/glyph-crop`
- `POST /v1/source-segmentation`
- `POST /v1/glyph-normalization`
- `POST /v1/structure-comparison`

AI 已提供 `/v1/glyph-recognition` 降级接口，但没有 Top-K 模型：它会安全解析图片并返回 `DEGRADED` 空候选，不得据此声称识别完成。`glyph-normalization-v1` 保持原比例放入 512×512 白底画布；`structure-measurement-v3` 输出外框、高宽比、重心、空间分布、置信度和异常。低置信度不输出动作建议；部件比例和主方向明确标为没有验证规则。

v3 在排除画布补白后检查原图四边。至少三边各有 80% 或更多像素落入深色前景时，标记 `DARK_BORDER`，置信度归零，不给动作建议。此规则只用于保守降级，不能据此判断作品一定是拓本，也无法排除所有带白边的深底图。先升级 API，再升级 AI 服务；保留 v2 回调兼容与历史记录，不混用两版结果计算前后变化。旧结果不自动重算，真实拓本仍需单独评测。

### 4.6 安全、隐私、版权与可观测性

- API 安全头、CORS、请求 ID、结构化完成日志和生产配置快速失败。
- 五类 Worker 任务把 analysis/attempt/segmentation/glyph/deletion UUID 作为同一 `X-Request-Id` 传给 AI 与 API 回调；AI 只记录方法、固定路径、状态、耗时和关联 ID，非法头会替换为新 UUID。
- CI 对中危以上 Node 依赖公告快速失败；2026-08-06 又精确修复 fast-uri、brace-expansion、PostCSS 和 Hono 新公告，当前基线为零；`pnpm-workspace.yaml` 的安全覆盖、公告和跨版本兼容证据见 `docs/dependency-security-baseline.md`。
- 共享脱敏器移除签名 URL、Bearer/JWT、常见凭据、用户对象键、邮箱、手机号和长 Token。
- 公开分享路径在日志中固定替换为 `:shareToken`，查询串不记录。
- 后台角色和内部 Worker Token 分开；用户数据操作验证所有权。
- 原图私有、公开衍生物与权利记录绑定；D 级 AI 生成内容不能公开。
- 8 份 ADR 记录关键决策：隐私默认值、收藏、分享卡、目录版权元数据、日志脱敏、上传准入、质检失败降级、OpenAPI 生成。

### 4.7 OpenAPI 和客户端契约

- `apps/api/src/openapi-document.ts` 是运行时 Swagger与静态生成共用入口。
- `apps/api/src/openapi-contract.ts` 在 Nest 路由扫描上补充真实 Schema。
- `apps/api/scripts/generate-openapi.mts` 稳定排序并写 `packages/api-contract/openapi.json`。
- `openapi-typescript` 生成 `packages/api-contract/src/generated.ts`。
- 已结构化 81/81：身份（含手机号和 Web Cookie 会话）、目录、上传、质检、隐私、练习（含切换范字）、收藏、分享、删除、反馈、埋点、健康和全部管理端操作。
- 管理端 38 个操作均具有请求/响应、鉴权、UUID/查询参数和 CSV 契约。
- Mobile 已消费身份、上传、质检、隐私、练习、收藏、删除、反馈和事件类型；Web 已消费目录类型。
- Admin 的响应、教师抽检和反馈请求已消费 `@calligraphy/api-contract` 生成类型。

## 5. 当前验证基线

最近一次已记录的全量验证：2026-08-06。结果：

| 范围          | 结果                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------- |
| API           | 209/209 Node 测试；类型和生产构建通过                                                               |
| API 契约      | 9/9；81 个操作均标记且有响应 Schema，后台鉴权、请求、参数与 CSV 契约通过                            |
| Worker        | 16/16；生产构建通过                                                                                 |
| Mobile        | 35/35；类型检查和 Expo Android 静态导出通过；自包含 APK 已在 Android Studio 模拟器安装启动          |
| Web           | 14/14 模块测试；桌面/Pixel 7 Chromium 4/4 含 axe E2E；首页/单字页 Lighthouse 三轮预算；生产构建通过 |
| Admin         | 11/11；Next.js standalone 构建通过                                                                  |
| AI            | locked 安装、Ruff、mypy strict（15 个文件）和 23 项 pytest 通过                                     |
| Observability | 3/3 脱敏测试                                                                                        |
| 镜像          | GitHub Actions Linux runner 与本机 Docker 29.6.2 中五个生产镜像全部构建通过；AI 运行层导入冒烟通过  |
| 全仓          | Prettier、ESLint、Node 中危以上依赖审计、Turbo 类型/测试/构建通过                                   |

历史上曾出现一次 `apps/api/test/app.e2e.test.ts` 子进程整体退出但没有失败断言；当前连续全量执行已通过 API 209/209。若复现，优先检查 Node 测试并发、资源和子进程退出原因，不要直接放宽业务断言。

## 6. 本地环境和启动方法

### Android 预览与真机验收

GitHub Actions 的 Android preview 构建 ARM64 离线包（无 API 地址），取包方法见 README。普通 CI 与 APK 构建分开；前者通过不等于 APK 已生成。仅使用测试作品，记录提交号、机型、系统版本和每项实际结果，不记录序列号或个人照片。

1. 断网冷启动，确认首页标记“本地预览”，无上传按钮；相册选图、旋转、裁切，开关米字格，确认原图不变。
2. 强制关闭后重启，检查草稿；另选图片后取消裁切，确认旧草稿仍在；放弃草稿再重启，应不再恢复。
3. 拒绝相机权限后改选相册。系统不再询问时，从提示打开设置授权，返回后主动重新拍照，不能自动触发相机。
4. Android 测试机可临时开启“不保留活动”，拍照或选图返回时检查是否只出现一次裁切页，取消时保留原草稿；完成后恢复原设置。此项及第 3 项需使用包含选图恢复改动的新包，不适用于首次离线构建 f097b09。
5. 联网闭环另用预先配置测试 API 的构建验证，不能以本地预览或几何测试夹具代替真机、真实模型和授权内容验收。

删除隐私修复：升级已有系统时，先应用迁移 023，再切换到包含删除时清空确认字逻辑的 API，旧 API 停止写入后应用迁移 024。024 在事务中清除待删除和已删除作品的确认字关联并增加检查约束，不删除共享字典。升级期间暂停删除写入，避免旧实例触发约束。新库可顺序执行全部 24 份迁移。隔离 PostgreSQL 17 已验证旧数据清理、正常作品保留和非法回写拒绝。新版 Worker E2E 还需在完整环境重新执行。

识别链路更新：先部署迁移 `202607180023_artwork_recognition`，再更新 API、Worker 和客户端。23 份迁移 SQL 已在隔离的 PostgreSQL 17 空库验证，不代表现有部署已迁移。旧记录的 `recognition` 为空，不回填。质检通过后 Worker 复用图片调用识别接口（3 秒超时）；API 在 `artwork_analyses.recognition` 保存结果，不修改用户确认字。当前 AI 返回 `DEGRADED`，超时或非法响应记为 `UNAVAILABLE`，两者均继续手动输入。只有将来模型返回 `AVAILABLE` 和 1–5 个不重复、置信度降序的汉字时才展示候选。真实模型、评测、真机点选仍需验证。

以下 Android 环境是历史快照。当前工作区复查未找到 SDK 和历史 APK，按 README 的 Windows 预览说明运行 `pwsh -File scripts/android-preview.ps1 -CheckOnly` 重新检查。

### 6.0 2026-07-26 Android 本地验证快照

- Android SDK：`C:\Users\asus\AppData\Local\Android\Sdk`；ADB 37.0.0，Java 17。
- 自包含内部测试 APK：`C:\sf\artifacts\calligraphy-universal-release-test.apk`，支持 `arm64-v8a` 与 `x86_64`，SHA-256 为 `8ADC8545E410C04F555D75D9F65AF5D492892F6573354484C94B817493B85E88`。
- APK 使用 Android Debug 证书和 v2 签名，只可用于内部设备验证，不能作为商店生产包。
- `emulator-5554` 已安装并冷启动 `com.calligraphy.learning/.MainActivity`；已人工验证首页、系统照片选择器、裁切移动/缩放/旋转、确认裁切后草稿状态。截图位于 `C:\sf\artifacts\calligraphy-*.png`。
- 实体 vivo 手机仍未出现在 `adb devices -l`；必须先在手机启用开发者选项、USB 调试，切换“传输文件”，并接受电脑 RSA 指纹授权。出现实体序列号后再安装上述 APK，不能把模拟器结果记作真机验收。
- Docker Desktop 已恢复；PostgreSQL 17、Redis 8、MinIO 均健康，22 组迁移无待执行项，17 项基础设施冒烟和 19 项五类 Worker E2E 已于 2026-07-26 再次通过。实体机到 API/Worker/AI 的完整闭环仍需手机 ADB 授权后验证。

### 6.1 必需工具

- Node.js 24+
- pnpm 11.9.0
- Python 3.12（必须 `<3.13`）
- Docker / Docker Compose：Docker 29.6.2 已安装；当前仓库中文路径下 Compose 已验证可直接运行

当前机器已有 `node_modules` 和 `.venv`，但交接者应以锁文件/配置重建，不依赖缓存目录。

### 6.2 安装

```powershell
Set-Location 'C:\Users\asus\Desktop\github\书法'
$env:CI='true'
$env:NODE_ENV='development'
pnpm install --frozen-lockfile
Copy-Item .env.example .env

Set-Location apps/ai-service
uv sync --locked --extra dev
Set-Location ..\..
```

本项目曾因 `NODE_ENV=production` 导致 pnpm 忽略开发依赖，因此执行开发命令前显式设为 `development`。

### 6.3 基础设施（需要 Docker）

```powershell
# 使用 ASCII 路径别名（中文路径导致 docker compose 报 project name must not be empty）
cd "C:\Users\asus\Desktop\github\shufa-junction"
# compose.override.yaml 将 PG 端口改为 15432、Redis 改为 16379，避免与和宠项目冲突
docker compose -f compose.yaml -f compose.override.yaml up -d
docker compose -f compose.yaml -f compose.override.yaml ps

# MinIO 桶初始化（通过 mc 容器执行）
docker run --rm --network calligraphy-learning_default `
  -e MC_HOST_local=http://calligraphy:change-me-now@object-storage:9000 `
  minio/mc:latest mb local/calligraphy-private --ignore-existing
docker run --rm --network calligraphy-learning_default `
  -e MC_HOST_local=http://calligraphy:change-me-now@object-storage:9000 `
  minio/mc:latest mb local/calligraphy-public --ignore-existing
docker run --rm --network calligraphy-learning_default `
  -e MC_HOST_local=http://calligraphy:change-me-now@object-storage:9000 `
  minio/mc:latest anonymous set download local/calligraphy-public
docker run --rm --network calligraphy-learning_default `
  -e MC_HOST_local=http://calligraphy:change-me-now@object-storage:9000 `
  minio/mc:latest anonymous set none local/calligraphy-private

# 数据库迁移和 Prisma Client 生成
pnpm --filter @calligraphy/api db:generate
pnpm --filter @calligraphy/api db:migrate
pnpm --filter @calligraphy/api db:seed

# 跨服务冒烟（PG + Redis + BullMQ + MinIO 私有/公开桶）
cd apps/api && npx tsx scripts/smoke-test.mjs

# 五类 Worker 端到端真实任务：自动构建、迁移、启动并清理 AI/API/Worker
cd ../..
pnpm e2e:worker:local

# 本地故障演练：断响应、MinIO/Redis 故障、AI 超时、回调丢失/迟到、完成/取消竞争
pnpm chaos:local

# 本地内容下架：API 可见性、Next 标签缓存、旧公开图片 URL
pnpm content:unpublish:local

# 单 API 进程本地性能容量基线
pnpm performance:local

# 随机隔离 PostgreSQL 快照恢复 + 版本化 MinIO 误删恢复
pnpm recovery:local
```

`db:migrate` 固定使用 `prisma migrate deploy`，适合已有本地库、CI 和部署环境；创建或开发新迁移才使用 `db:migrate:dev`，且只能指向允许重建的开发数据库。不要因 `migrate dev` 检测到历史迁移校验和变化而重置当前 `calligraphy` 数据库。

桶初始化已于 2026-07-23 完成：`calligraphy-private`（private）和 `calligraphy-public`（download）已创建并设置策略。17 项跨服务冒烟全绿：PG 34 表 / Redis PING / BullMQ 入队+取出+清空 / 私有桶预签名上传+下载+匿名拒绝 / 公开桶 SDK 上传+匿名读+删除。五类 Worker 端到端真实任务全通（19/19）：artwork-analysis（匿名上传→AI 质检→回调）、artwork-deletion（DELETE→S3 物理删除→回调并严格确认 `artworkStatus=DELETED`）、glyph-crop（DB+S3→AI 裁切→公开桶上传→回调）、source-segmentation（DB→AI 预切分→候选持久化→回调）、practice-structure（DB+S3→AI 几何比较→建议回调）。E2E 使用脚本动态生成的纯几何夹具，不依赖外部图片，也不冒充名家书法。`.env` 已配置于项目根目录，端口为 15432/16379/9000。

2026-08-06 本地故障演练 8/8 通过：丢失客户端响应后使用同一上传会话恢复；对象缺失返回稳定错误且补传后可继续；MinIO 停机返回脱敏 500 且上传保持待处理，恢复后可继续；Redis 停止时约 2.1 秒返回 `QUEUE_UNAVAILABLE`，恢复后以同一分析 ID 入队；挂起 AI 由 Worker HTTP 截止时间终止并在四次尝试后持久化 `FAILED`；API 已落库但回调响应丢失时，Worker 重试产生两次回调但只持久化一次结果；迟到的相反失败回调不覆盖成功终态；上传完成与取消并发只有一个赢家。内容下架真实链路 5/5 通过：预热 Next 数据缓存后注入首次失效 503，API 返回脱敏 500，但归档、单条审计和对象删除已落地；重复下架安全重试失效，API/Web/旧公开 URL 均在首次请求起 393 ms 内不可见。单 API 进程完成 2200 个请求且零失败：health P95 26 ms / 2178.1 RPS，空授权目录查询 P95 195 ms / 128.5 RPS，隐私读取 P95 89 ms / 280.1 RPS，匿名会话写入 P95 48 ms / 294.3 RPS。随机隔离 PostgreSQL 快照恢复保留 22 组迁移、35 张表（含夹具表）和 SHA-256，观测 RTO 1,093 ms、快照内 RPO 0 行；版本化 MinIO delete marker 恢复观测 RTO 22 ms、RPO 0 bytes。详细边界见 `docs/local-recovery-baseline.md`。这些都只是本机开发基线，不代表 Staging/生产容量、CDN 时延、PITR 或批准的 RPO/RTO。

### 6.4 启动顺序

```powershell
# 1. AI
uv run --project apps/ai-service uvicorn calligraphy_ai.main:app --app-dir apps/ai-service/src --reload --port 8000

# 2. API
pnpm --filter @calligraphy/api dev

# 3. Worker
pnpm --filter @calligraphy/worker dev

# 4. Web / Admin
pnpm --filter @calligraphy/web dev
pnpm --filter @calligraphy/admin dev

# 5. Mobile
pnpm --filter @calligraphy/mobile dev
```

默认端口：Web 3000、API 3001、Admin 3002、AI 8000、PostgreSQL 5432、Redis 6379、MinIO S3 9000、MinIO Console 9001。

开发环境 API 文档：`http://localhost:3001/api/docs`。健康检查：API `/api/v1/health`，AI `/health`。

### 6.5 全仓门禁

```powershell
$env:CI='true'
$env:NODE_ENV='development'
pnpm format:check
pnpm lint
pnpm contract:check
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @calligraphy/web exec playwright install chromium
pnpm --filter @calligraphy/web e2e

Set-Location apps/ai-service
uv run ruff format --check .
uv run ruff check .
uv run mypy
uv run pytest
```

Web 本地 `e2e` 会先生产构建，再由统一助手启动：Linux/CI 复制 standalone 静态资源并运行生成的 `server.js`，Windows 因符号链接权限限制使用 `next start` 加载同一生产构建。CI 已在全仓构建后调用 `e2e:ci`，不要在未构建 `.next` 时单独执行 `e2e:ci`。Mock API 仅监听 `127.0.0.1:3101`。

## 7. 配置矩阵

### 7.1 已有模板和代码支持

| 变量                                       | 消费方             | 用途                                  | 本地模板                       |
| ------------------------------------------ | ------------------ | ------------------------------------- | ------------------------------ |
| `NODE_ENV`、`APP_ENV`                      | 全局/API           | 环境和生产门禁                        | 有                             |
| `API_PORT`                                 | API                | 默认 3001                             | 有                             |
| `API_BASE_URL`                             | Worker、Web 服务端 | Worker 回调和 Web 访问 API Origin     | 有                             |
| `NEXT_PUBLIC_API_BASE_URL`                 | Web、Admin         | 浏览器 API 根路径/构建参数            | 有                             |
| `EXPO_PUBLIC_API_BASE_URL`                 | Mobile             | App API 根路径                        | 有                             |
| `DATABASE_URL`                             | API/Prisma         | PostgreSQL                            | 有                             |
| `POSTGRES_DB/USER/PASSWORD`                | Compose            | 本地 PostgreSQL                       | 有，仅开发值                   |
| `REDIS_URL`                                | API/Worker         | BullMQ 与 Redis                       | 有                             |
| `JWT_SECRET`                               | API                | 用户和后台签名                        | 有占位，生产必须替换为 32+ 位  |
| `PHONE_HASH_PEPPER`                        | API                | 手机号 HMAC 去标识化                  | 有占位，生产必须独立替换       |
| `ADMIN_ACCOUNTS_JSON`                      | API                | 后台账号、scrypt 哈希和角色           | 有无效占位；用哈希脚本生成     |
| `INTERNAL_WORKER_TOKEN`                    | API/Worker         | 内部回调                              | 有占位，生产必须替换           |
| `ARTWORK_DELETION_DELAY_SECONDS`           | API                | 物理删除延迟 0～2592000 秒            | 有，默认 0                     |
| `WEB_CACHE_INVALIDATION_URL/TOKEN`         | API/Web            | 目录标签失效                          | 有占位 Token                   |
| `PUBLIC_WEB_URL`                           | API/Web            | 分享链接和卡片 Origin                 | 有                             |
| `API_BASE_URL`（API 进程）                 | API                | 客户端可达的 API Origin，不含 /api/v1 | 替代旧的 PUBLIC_ASSET_BASE_URL |
| `CORS_ORIGINS`                             | API                | 允许的 Web/Admin Origin               | 有本地值，生产必须明确配置     |
| `S3_ENDPOINT/REGION/ACCESS_KEY/SECRET_KEY` | API/Worker         | S3 兼容存储                           | 有本地值                       |
| `S3_BUCKET_PRIVATE/PUBLIC`                 | API/Worker         | 私有用户图/公开内容图                 | 有                             |
| `MINIO_ROOT_USER/PASSWORD`                 | Compose            | MinIO 管理账号                        | 有开发值                       |
| `AI_SERVICE_URL`                           | Worker             | AI HTTP Origin                        | 有                             |
| `WORKER_HTTP_TIMEOUT_MS`                   | Worker             | AI/API 请求截止时间，250～120000      | 有，默认 15000                 |

生成后台密码：

```powershell
pnpm --filter @calligraphy/api admin:hash-password -- 'replace-with-a-strong-password'
```

把输出放入 `ADMIN_ACCOUNTS_JSON`，角色只能使用 `EDITOR`、`REVIEWER`、`RIGHTS`、`ADMIN`。

### 7.2 其他可选运行变量

| 变量              | 用途                     | 下一步                              |
| ----------------- | ------------------------ | ----------------------------------- |
| `ENABLE_API_DOCS` | 生产临时开启 Swagger     | 正常生产保持未设置/false            |
| `PORT`            | Next standalone 运行端口 | Dockerfile 已设置，不必放客户端环境 |

### 7.3 尚不存在、不能凭空填写的配置

- 没有 `.env` 中的真实 Secret；不得把 `.env.example` 占位值用于生产。
- 没有云 PostgreSQL、Redis、S3、CDN、短信、域名和 TLS 地址。
- 没有 Registry、镜像签名、制品保留和部署平台配置。
- 没有监控平台 DSN、指标后端、告警接收人和 on-call 配置。
- 没有备份存储、PITR、RPO/RTO 和对象非当前版本生命周期的批准值。
- 没有 iOS 签名、Apple/Google 商店、EAS、Android keystore 或内测渠道配置。
- 没有手机号短信供应商、微信登录、账号合并或未成年人监护配置。
- 没有模型文件、模型仓库、GPU、识别阈值或评测数据路径。
- 没有真实书家内容、版权文件、专业审核人账号和负责人名单。

### 7.4 生产 API 强制配置

`NODE_ENV=production` 时，API 会强制要求：

```text
ADMIN_ACCOUNTS_JSON
CORS_ORIGINS
DATABASE_URL
INTERNAL_WORKER_TOKEN
JWT_SECRET
PHONE_HASH_PEPPER
API_BASE_URL
PUBLIC_WEB_URL
REDIS_URL
S3_BUCKET_PRIVATE
S3_BUCKET_PUBLIC
S3_REGION
WEB_CACHE_INVALIDATION_TOKEN
WEB_CACHE_INVALIDATION_URL
```

`JWT_SECRET`、`PHONE_HASH_PEPPER`、`INTERNAL_WORKER_TOKEN`、`WEB_CACHE_INVALIDATION_TOKEN` 必须至少 32 位且不能包含占位片段。生产默认关闭 Swagger。

当前快速失败门禁仍有边界：它不能判断 S3 应使用静态凭证还是工作负载身份，也不能替 API 校验独立 Worker 进程的 `AI_SERVICE_URL`/`API_BASE_URL`。部署清单必须额外校验云身份与跨服务连通性；Worker 自身会在启动时拒绝缺少 `AI_SERVICE_URL`、`API_BASE_URL` 或 `INTERNAL_WORKER_TOKEN`，并拒绝超出范围的 `WORKER_HTTP_TIMEOUT_MS`。

## 8. 数据、示例内容和版权警告

`apps/api/prisma/seed.ts` 只能用于工程/本地数据结构验证。接手者必须检查 seed 内容的权利状态，不得把它宣传为真实名家真迹，也不得把其存在当作 M0-02/M0-03/M4-13 完成证据。

`apps/web/e2e/mock-api.mjs` 只包含明确标注的合成浏览器测试夹具和 `E2E TEST` 占位图；它不属于产品内容源，不得导入数据库、公开发布或作为版权/字库验收证据。

真实内容上线必须经过：

```text
来源候选与授权证据
  → 权利记录
  → 私有原图和 SHA-256
  → 机器预切分
  → 人工框选/文字/异体/释文
  → 第一人审核
  → 第二人复核
  → 权利门禁
  → 异步公开裁切
  → 发布
```

不得从网络搜索下载名家图片填库，除非用户提供可记录、可核验且允许目标用途的授权证据。

## 9. Git、生成文件和工作区注意事项

- 远端为 `https://github.com/liyimil/SHUFa.git`；当前 `codex/openapi-client-errors` 已推送并对应草稿 PR #1，新改动继续遵循 `CONTRIBUTING.md`，合并前不要直接写入 `main`。
- 提交前仍须检查 `.env`、`.venv`、`node_modules`、`.next`、`dist`、`.turbo`、临时 deploy 目录、Prisma 生成文件和真实图片是否被 `.gitignore` 覆盖。
- 当前存在 `.tmp-api-deploy`、`.tmp-worker-deploy`、`.ruff_cache`、`.turbo` 等本地产物；不要把它们当源码。
- `packages/api-contract/openapi.json` 和 `packages/api-contract/src/generated.ts` 是受版本控制的生成制品，不得手工修改或用 Prettier 改格式。
- 修改 API 契约后运行 `pnpm contract:generate`，再运行 `pnpm contract:check`。
- 现有代码和文档属于用户；不要用 `git reset --hard`、`git checkout --` 或批量删除来“清理”。

## 10. 下一位 AI 的明确实施顺序

### 10.1 第一批：客户端质量

- 在 Android/iOS 真机验证 App 裁切拖动、方向修正、大图内存、权限和弱网竞争状态；记录设备与系统版本。

### 10.2 第二批：工程可交接质量

- 按 `CONTRIBUTING.md` 在功能分支提交并通过 PR 评审。
- 保持 `X-Request-Id` 传播测试覆盖新增 Worker/AI 路径，并在真实 Staging 日志平台验证检索。

### 10.3 第三批：Docker 本地冒烟（Docker 29.6.2 已安装）

已完成项（2026-07-23）：

- [x] 初始化两个 S3 桶和桶策略，验证私有对象没有永久公开 URL（`calligraphy-private`=private, `calligraphy-public`=download，匿名 403/200 已验证）。
- [x] 在 PostgreSQL 17 执行 22 组迁移全部成功（端口 15432，Prisma `migrate deploy`）。
- [x] 启动 Redis（端口 16379），走通 BullMQ 入队/取出/清空。
- [x] 真实对象存储验证：私有桶预签名上传+HEAD+下载+内容比对+匿名拒绝+删除；公开桶 SDK 上传+匿名读+删除。
- [x] 五类 Worker 端到端真实任务全通（19/19）：artwork-analysis（匿名上传→AI 质检→回调）、artwork-deletion（DELETE→S3 物理删除→回调）、glyph-crop（DB+S3→AI 裁切→公开桶上传→回调）、source-segmentation（DB→AI 预切分→候选持久化→回调）、practice-structure（DB+S3→AI 几何比较→建议回调）。

仍需执行项：

- [x] 上传格式伪装、截断、超大像素和拒绝对象清理已有 API 自动测试；并发完成/取消已通过真实本地竞争演练。
- [x] 本地内容下架恢复 5/5：API 目录/详情、Next 标签缓存和 MinIO 旧公开图片 URL 均已真实验证失效；首次缓存失效 503 后重复下架保持单条审计并完成恢复。
- [ ] 在 Staging 验证真实 CDN 厂商 purge、TTL 和旧公开图片 URL 的失效时间。
- [x] 本地故障演练 8/8：断响应、缺失对象、MinIO/Redis 断连恢复、挂起 AI 超时、API 回调响应丢失、迟到相反回调和上传完成/取消竞争；Staging 故障矩阵仍属外部验收。
- [x] 走通五类 Worker 真实任务（质量分析/裁切/预切分/结构分析/物理删除）端到端（19/19 全通）。
- [x] 本机实际构建 API、Worker、AI、Web、Admin 五个生产镜像；AI 运行层完成应用导入冒烟。
- [x] 随机隔离 PostgreSQL 快照恢复和版本化 MinIO delete marker 恢复 2/2 通过；生产 PITR、云备份和批准目标仍属外部验收。

### 10.4 外部人员/数据到位后

- 从 [首批名家字库来源](docs/seed-glyph-sources.md) 的八件馆藏和 60 个候选字开始，逐图核对许可、标注并安排双人复核。
- 建立毛笔字 Top-K 模型、固定评测集、错误样本和真实阈值报告。离线字形基线可用 `calligraphy_ai.calibrate_recognition` 做分组隔离、验证集选阈值和留出集测试，操作见 `apps/ai-service/README.md`。当前只用几何夹具测流程，不能把阈值示例或测试通过当作真实精度。
- 让书法老师复核结构测量、建议规则、字符适用范围和禁用表达。
- 完成 Android/iOS 真机、弱网、低端机和商店内测；已有模拟器安装证据不能替代本项。
- 完成未成年人、隐私、版权、备份、告警、发布和回滚签字。

## 11. 已知缺口和禁止误报

以下均未完成：

- Top-K 毛笔字识别及其持久化。运行 `pnpm e2e:worker:local` 时，`tests/worker_fixture.py serve` 仅在测试进程的临时目录生成几何参考图、校准报告和限时配置，启动正常 FastAPI 入口，不再按图片字节指定返回值。分别验证拒识与有序候选、用户确认与更正、删除清理。生产镜像不包含该脚本；不能把几何集成测试当成真实毛笔字模型或精度验收。
- 真实授权种子字库和专业双人复核。
- 专业部件比例/主方向规则。
- App 真机、Staging/全链路性能和正式混沌报告；Web Lighthouse 与单 API 进程本地性能基线已经完成。
- Docker 本地跨服务冒烟已通过（17 项全绿：PG/Redis/BullMQ/MinIO 私有+公开桶），五类 Worker 端到端真实任务全通（19/19）；Staging、生产、域名/TLS 仍需云资源。
- 生产自动备份/WAL/PITR、云对象版本/跨区域恢复、正式 RPO/RTO 签字和监控告警平台；本地隔离恢复 2/2 不能替代这些项目。
- 生产短信供应商、实际投递验收、微信登录和未成年人方案仍待完成。生产验证码存储使用 Redis，开发和测试默认使用进程内存。
- App 商店内测和公测上线评审。

不要用下面这些替代完成证据：

- 不能用手动输入页面声称 Top-K 识别已完成。
- 不能用 seed 或后台工具声称真实种子字库已完成。
- 不能用单元测试声称真实 S3/Redis/PostgreSQL 已验收。（本地冒烟已通过 17 项，五类 Worker 端到端真实任务已全通 19/19，但仍不等同于 Staging/生产验收。）
- 不能用 Dockerfile 存在声称镜像成功；当前五个镜像已在 CI 和本机实际构建，但仍不能外推为 Registry、签名、部署或生产运行验收。
- 不能用运维手册或本地临时夹具恢复声称生产备份/PITR、滚动回退或告警已演练。
- 不能用通用几何建议声称书法专家规则已通过。
- 不能用 Android 静态导出或 Debug 证书 APK 声称 iOS/Android 内测包已正式发布。

## 12. 交接完成判定

下一位 AI 读完本文件后，应能回答：

- 项目为何先做 App，同时保留公开 Web 和内容后台。
- 六个应用和三个共享包分别做什么。
- 当前核心闭环哪些已实现、哪些是可靠降级。
- 为什么不能使用无来源书法图和不可验证 AI 结论。
- 如何配置、生成契约、运行测试和启动服务。
- 哪些配置已有模板，哪些必须由用户/云平台/专业人员提供。
- 为什么当前不能公开上线。
- 下一步为何依赖 App 真机、真实授权内容/模型、Staging/CDN/云恢复和责任人验收，而不是重构或换技术栈。

如果以上任何一点仍不清楚，先查本文列出的权威文件和代码，不要猜测。
