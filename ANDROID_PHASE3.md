# 墨习 · Android 第三阶段任务与验收

状态：已立项，尚未交付。以 [119 版实测](ANDROID_DEVICE.md) 为起点，保留 [A1–A6、B1–B4](ANDROID_GOAL.md) 的用户能力；五栏取代旧四栏，不要求保留旧布局。只做 Android；已有服务和审核工具为安卓供给内容，不新建其他客户端。

优先服务有一定基础、正在临帖的人。第一次打开能发现想看的作品；没带笔能读帖、查字和存字单；有笔能照着练，下一次知道从哪继续。拍照不占首页主入口。高级 AI 教学、账号同步、社区和机构另立阶段。

## 顺序与可体验节点

1. C1 先锁定数据兼容和回归用例。C2 视觉及导航与 C3 内容审核并行，不等 500 字齐备才看界面。
2. 第一包：C2 + C4 + C5 先用已有授权图走通「看帖 → 点水 → 两家对照 → 选宋理宗 → 临写 → 记录 → 再练」。在真机评审首屏和操作，不能把原型当终版。
3. 第二包：C6 接入已审核的增量内容，C7 完成学习流程。C3 持续分批验收；每批提供可复算的覆盖率和缺口。
4. 验收包：C8 汇总 C1–C7 的证据。各项打勾须附提交、测试或截图路径。图源、服务地址或人工审核未就绪时写明缺口，不以演示数据结项。

## 执行清单

### C1 · 复用和升级保护

- [x] 对照 [交接](HANDOFF.md#android)、[旧任务](TASK_CHECKLIST.md) 和 PRD、架构、技术选型，列出现有模块、配置、已验证状态与未采用原因。记录 119 包、签名、截图和移动端测试基线（见下）。
- [ ] 将 [study.ts](apps/mobile/src/study.ts) 的 face 0–4 映射到稳定的作品、版本、字位标识；同字不同出处不得合并。兼容 study-v1、作品、草稿、收藏、历史和格子，失败不覆盖原数据。用旧样本验证重复迁移、缺图和异常中断。

#### C1 核对记录

- [119 安装包和截图](ANDROID_PREVIEW.md) 对应 ca43fa6，SHA-256 与本地清单相符，APK v2 签名报告证书摘要 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`。保留相同包名和签名做覆盖升级。测试从 119 的 111 项增至 113 项，移动端类型检查通过。
- 沿用 PRD 的同字检索、选范字、对照与再练；拍摄改为可选。React Native、Expo、TypeScript 沿用现有工程，保留原架构的 Prisma 目录与来源审核。旧任务 M0-02、04、05 和 M1-04 的来源版本、独立复核人和真实评测缺口仍在，不能把旧索引直接发布。已有固定清单评测用于回归，不是教师意见。
- 119 使用 ANDROID_OFFLINE_PREVIEW=1，app.config.js 禁止同时设置 EXPO_PUBLIC_API_BASE_URL。保留离线检查；联网版复用 api.ts 的 fetchCatalog 和 CatalogRequest，实际服务可用性、公开地址与缓存授权待 C6 验证。暂不接入账号和上传，不要求用户填服务端密钥。
- [兼容测试](apps/mobile/test/notebook-upgrade.test.ts)：在正常保存时补充作品图档号、版本和字序，仍保留 face；草稿也按来源校验。构造的 13,545 个旧字形标识无碰撞，重复保存内容一致，缺图仍保留路径，临时文件过期或写入异常时不替换原文件。实际设备升级和文件系统中断恢复仍需验证。

### C2 · 博物馆风格与五栏

[122 版 / 8afdad1](https://github.com/liyimil/SHUFa/actions/runs/52915412486) Android 35 离线回归通过：[首屏](docs/android-122/emulator-home.png)、[碑帖入口](docs/android-122/draft-gallery.png)、[重启续练](docs/android-122/draft-resume-home.png)。本地 build/android-preview/52915412486/calligraphy-preview.apk，81,028,245 字节，SHA-256 为 `d7b818cf9ddcef77c9568f429b69488f6b1da9601c1d395c3c8a7bd2e04e85a1`，签名报告与 119 一致。不是全屏看帖或联网版；未在 vivo S15 上覆盖验证。

- [ ] 基于 Studio.tsx、navigation.ts 提炼排版、间距、色彩和控件。作品为主，浅纸底、墨色文字、朱色点缀。首页展示每日一帖、一字、继续临写和基于本机历史的复习入口，首次引导可跳过。
- [ ] 首页、碑帖、查字、习字、我的均有明确主操作。验证大字号、窄屏、底部安全区、空状态、键盘收起、系统返回、切页保留筛选与滚动；不展示空按钮或模拟个人统计。

### C3 · 授权内容生产与验收

进度见[原图与待核字位](docs/phase3-collection.md)：31 张候选图、20 件作品，全部已有局部定位，1,423 处待核，173 组具名跨书家同字线索。已支持离线比对两份复核表，未计入正式收录；佚名、传称不计入跨书家候选。

- [ ] 从 [来源清单](apps/mobile/assets/SOURCES.md) 的 3 件作品、19 个视窗、18 个不同字及 [8 件释文索引](docs/seed-transcription-index.md) 起步。优先补已有字的第二位书家，再按五体补缺。复用已有来源审核、切字、字图版本与存储校验流程。
- [ ] 每批记录馆藏号、原始链接、许可与缓存/分发范围、署名、书家、年代、书体、图档版本、字序、坐标、释文、复核状态。核对图字、裁边与定位；待审、撤权、存疑项不发布。仅释文或字体不得计作原迹。
- [ ] 达标：至少 10 位书家、20 件作品、500 个可临摹原帖单字样本，楷行草隶篆均有可用原迹，50 组同字跨书家对照。按作品和原字位置去重，不重复计缩放图、重裁或版本；另报不同汉字数。每组按一个字计，至少两位不同书家，异体关系需标注。附逐项清单和自动统计，人工复核独立记录。

### C4 · 独立碑帖馆

141 后源码：全屏选字后可直接临写，不自动记次数；系统返回重新打开原帖并定位到所选字位。下划线释文、选字按钮和点击原图共用定位逻辑；无坐标的释文不提供定位。已测导航连续往返 20 次，模拟器待验证直接临写后「永」的返回画面。

缓存原图复用全屏看帖手势，按独立尺寸适配横卷和竖轴，不挂载内置字位。退到后台卸载图片视图，返回时按保留的缩放和选字重新加载；不保证进程被杀后的恢复。已加入模拟器前后台切换、选字和截图差异检查，129 版内置原帖实测通过。增量清单仍为空，未验证非空缓存真机渲染。

开发记录：全屏看帖点选已定位的字，可原地收藏、取消收藏或加入字单，复用查字页同一套来源标识与保存逻辑。从字单返回时按选中字恢复原帖位置。新增模拟器用例核对梁启超「永」的出处、移出及返回定位，已通过 126 版 Android 35 离线模拟器验证。

- [ ] 支持朝代、书家、书体组合筛选，作品详情呈现作者、背景、特点与出处。复用 collection.ts、LiangImage、GlyphInspector 和已有坐标，区分原图、局部和仅释文。
- [ ] 高清长卷可缩放平移、复位、切换释文、点字看原位、收藏或加入字单。验收长卷和短帖的定位、返回、渐进加载、缺图与低内存恢复。

### C5 · 查字与对照

开发记录：查「水」或从原帖点入，选择「并排放大」同步缩放、平移两幅局部，关闭后仍可单独临写。展开「书家 · 书体」组合筛选本机原帖；不改变开源字体、释文及在线检索范围。来源优先级与交叉筛选有单测。模拟器用例新增 water-pair-zoom 截图和无结果恢复检查，已通过 126 版 Android 35 离线模拟器验证。现有可用双家示例仍仅「水」。

- [ ] 单字、短句去重与切换、书家和书体筛选、同字多家并排放大；可回到原帖并选定具体字位临写。结果标注出处，字体示范、释文线索、原帖分开显示。
- [ ] 复用 DraftReference、ink-reader、ink-shape、裁切和测量。保留可纠正候选及手动查字；复测白边、紧裁、空白、改字清旧提示。原帖观察提示、几何测量和模型识别分开表述，不虚构点评。

在线对照（132 后源码）：联网查单字后「选作对照左图」不取图，可跨页或换书体，点「联网并排 · 以此为右图」依次重新请求两张图。任一失败不显示半组；两图同步缩放，点「查看出处」读完整署名与授权。关大图保留左图选择，退入后台取消请求、清除显示中的图，收起结果或换字重置。不会实时检测已打开图片的授权变化，不保存在线图到作品集或离线库。安卓联网版待测。

在线临写（132 后源码）：单图「加载字图 · 全屏临写」与双图沿用放大画布，支持米字格、田字格、无格，格线跟随画布变换。打开出处后返回保留缩放和格线，关闭后重置；不写入字单、收藏、练习记录或本地网格偏好。待联网 APK 验证触控、字号和窄屏，以及退后台、断网、撤图行为。

### C6 · 按需联网，离线可用

[第二轮 Android 35 模拟器](https://github.com/liyimil/SHUFa/actions/runs/53142392342)（81c475e）通过。日志核对 3 次查字、5 次字图匿名 GET；[右图撤下](docs/android-catalog-2/draft-catalog-withdrawn.png)不显示半组，[取消慢查询后重查失败](docs/android-catalog-2/draft-catalog-retry.png)等待 10.5 秒仍保留错误，[离线对照](docs/android-catalog-2/draft-catalog-offline-fallback.png)可打开。仅隔离测试服务，截图中联调样本字段不代表真实作品定级。

[第三轮 Android 35 模拟器](https://github.com/liyimil/SHUFa/actions/runs/53143903450)（239f585）通过。8 次目录/字图 GET，1 次 JPEG。截图：[首次下载](docs/android-catalog-3/draft-catalog-download.png)、[冷启后本地重开](docs/android-catalog-3/draft-catalog-cache-reopen.png)、[517 KB](docs/android-catalog-3/draft-catalog-cache-size.png)、[清至 0 B](docs/android-catalog-3/draft-catalog-cache-clear.png)、[未命中提示](docs/android-catalog-3/draft-catalog-cache-miss.png)。仅 GitHub 临时构建重定向至回环服务，未修改正式下载清单。开发机另开 CMA_SCAN_CHECK=1 实测馆方 JPEG 与内存缓存复用，4 项通过。

[首轮 Android 35 联网模拟器](https://github.com/liyimil/SHUFa/actions/runs/53141810441)（5e60a28）通过。日志为 1 次查水和 3 次 WebP 匿名 GET。核对[结果](docs/android-catalog-1/draft-catalog-results.png)、[全屏单图](docs/android-catalog-1/draft-catalog-single.png)、[米字格放大](docs/android-catalog-1/draft-catalog-grid.png)、[双图](docs/android-catalog-1/draft-catalog-pair-left.png)、[同步放大](docs/android-catalog-1/draft-catalog-pair-zoom.png)与[出处](docs/android-catalog-1/draft-catalog-credits.png)。截图中的作品名和书体为模拟字段，不是馆藏依据；仅证明 Expo 在隔离的 HTTPS 下实际加载、显示和操作。未验证生产服务、真机或故障回退。

联网故障回退（134 后源码）：加载图片不再隐藏前面各条的操作区，所选范字旁可以直接取消加载、查看错误。Android catalog check 第 2 轮起扩为八次 GET：首查、单图、正常双图、右图撤下的双图、慢查询取消、重查 503。检查不展示半组、迟到响应不覆盖错误，仍可打开内置「水」并排放大。开发机可用 `node scripts/android-catalog-fixture.mjs check` 验证模拟服务响应顺序（仅本地 HTTP 随机端口，不跑 App）；实际 Android HTTPS 测试以工作流日志与截图为准。

[133 离线版](ANDROID_PREVIEW_133.md) 已通过 Android 35 回归、权限签名与截图打包检查。[CI 155](https://github.com/liyimil/SHUFa/actions/runs/53120148556) 通过 11 次匿名请求的 Node 联调。独立 Android catalog check 工作流在临时 x86_64 构建中只信任单次生成的证书，通过 adb reverse 连接 127.0.0.1:18443 的 HTTPS 测试服务。复用文徵明、宋理宗「水」局部，目录字段为模拟数据；预期一次查询及三次字图 GET。检查单图、双图可见笔画、放大、格线和署名，仅归档测试截图，不交付此包。与真实目录、真机及正式内容验收分开记录。

[131 离线体验包与 42 张截图](ANDROID_PREVIEW_131.md)已通过 Android 35 模拟器回归，签名与 119 一致，320 dp / 1.35 字号下查字提示已完整显示。未接入联网内容，未在 vivo S15 验证覆盖安装。

缓存验证：[ScanCache](apps/mobile/src/scan-cache.ts) 只接受构建清单中已批准的 CC0 馆藏号，固定馆方 HTTPS JPEG 地址、长度、类型和 SHA-256。独立于 no-store 字图接口。2026-12-31 在 apps/mobile 下设置 CMA_SCAN_CHECK=1 执行 `node --import tsx --test test/scan-cache.test.ts`，4 项通过。Node 实际下载梁启超左轴 428289 字节，与内置文件摘要一致，再不提供请求函数读取命中。测试使用隔离的内存文件表与模拟批准标记，不是内容双审或安卓联网证据。默认跳过真实网络用例。

安卓接入：[缓存目录](apps/mobile/src/scan-storage.ts) 使用 Paths.cache/museum-prints-v1，按摘要命名，与 Paths.document 个人作品及笔记隔离。[下载与管理](apps/mobile/src/ScanDownloads.tsx) 在「我的」显示缓存容量，有缓存时确认清理；联网目录版「碑帖」未筛选时列出获准增量原图。editions 当前为空，不向用户展示待审清单或提供重复下载。待验证真机 Expo 流式响应、非空缓存、异常中断与系统回收；模拟器新增空缓存检查。Metro 导出成功，@noble/hashes 的 crypto.js 有文件解析回退警告，需在 APK 检查运行时。

首轮开发：新增 [只读目录请求](apps/mobile/src/public-catalog.ts) 和 [在线结果面板](apps/mobile/src/OnlineLookup.tsx)，沿用 fetchCatalog 与 CatalogRequest。用户点查询才发单字 GET，点加载才请求对应范字图片，关闭、换字或超时取消请求。以服务端 canonicalCharacter 标出关联字，分开展示原作、拓本与现代临本。129 版接口仅支持 REGULAR，按每页 5 条在客户端分页；非服务端分页。现有 GlyphImageController 明确返回 private, no-store，不作为持久离线资源。

129 后源码：作品新增书体字段选择，单字及批量导入从原帖继承，公开目录支持楷行草隶篆。安卓端按返回书体本地筛选后分页，不增加查询次数。已用混合书体测试数据联调，尚无五体正式内容；上线前需执行 [026 增量迁移](apps/api/prisma/migrations/202607180026_catalog_script_styles/migration.sql)，核对旧客户端兼容后再发布非楷书记录。

配置与验证：只读构建使用 EXPO_PUBLIC_CATALOG_URL（可信 HTTPS 地址，以 /api/v1 结尾），不能同时提供 EXPO_PUBLIC_API_BASE_URL 或 ANDROID_OFFLINE_PREVIEW=1；须隔离已有开发 .env，避免启用旧上传流程。PR 与默认构建仍为离线版。测试已核对请求参数、目录与字图分开加载、拒绝跨来源与错误响应、构建权限配置。未核实真实线上端点，本机检查时 3001 无监听，未部署服务。待补真实 HTTPS 请求证据、支持授权离线下载的资源、联网 APK 权限与安装验证。

联网构建仅手动选择 workflow_dispatch 的 catalog，需管理员预置可信公开地址 ANDROID_CATALOG_URL（仓库变量当前未配置），无地址即失败。仅使用不含密钥的 URL。Windows 本地构建可显式传 `-CatalogUrl`。下载与打包脚本须传相同的 `-ExpectedCatalog`，检查手动触发、网络权限、地址报告，打包前指南须列明地址及 android.permission.INTERNET。未传参数仍拒绝联网包。119 版 CheckOnly 验证 44 个文件，指定联网参数反向验证已拒绝。预览机测试仍以断网启动为准，不证明在线目录可用。开发机默认 SDK 目录缺平台 36、构建工具 36、NDK 和平台工具；使用 GitHub 构建。

本地 HTTPS 复测：Node 24（支持 setDefaultCACertificates）、OpenSSL、已生成 Prisma 客户端，运行 `pnpm --filter @calligraphy/api exec tsx scripts/mobile-catalog-smoke.mts`。临时证书仅在独立测试进程信任，随机端口只绑定 127.0.0.1。API_BASE_URL 仅为源站，移动端在其后加 /api/v1。已通过 Nest 目录、PrismaCatalogRepository 映射和字图控制器到移动端请求的联调；六条结果分两页、取 WebP、跨页并排和撤图后重试、撤下拒绝、空结果、服务端行书筛选、慢请求换字，服务端收到十一次（CI 153 旧脚本为七次）无 Cookie、授权头及正文的 GET。本地默认使用内存数据，客户端用 Node fetch。

[CI 153 · worker-e2e 第 12 步](https://github.com/liyimil/SHUFa/actions/runs/53116975707/job/164483358764)（5b6e9e3）已在独立的 android_catalog_test 库执行迁移和 --postgres 模式。通过真实作品与字位仓储创建 6 条合成记录，逐条检查 PROCESSING 和继承书体；仅在隔离测试库模拟已发布状态，检查 HTTPS 查询五体、客户端分页、归档后服务端行书筛选和撤图拒绝。对象存储使用测试替身，不代表人工审核、正式发布、Expo 网络或用户数据库已验证。130 版 Gradle 插件解析失败，无可用 APK。

- [ ] 核实现有 apps/api/src/catalog、Prisma、字图接口与移动端 api.ts、CatalogRequest 的契约、配置和实际可用性。先接只读公开目录与高清图，不启用历史上传链路。用真实服务验证检索、分页、超时取消和过期响应；本地联调不等于公网可用。
- [ ] 内置内容、收藏、字单、记录和临写无网免登录可用。按需加载增量内容，标明联网范围，提供授权允许的缓存、容量和清理入口。模拟断网、重试、损坏、撤下和版本切换；清缓存不能删除作品或练习记录。
- [ ] 联网版限定可信 HTTPS 来源；线上检索明确发出什么，禁止自动上传照片、历史和字单。分别更新构建、下载、打包脚本和权限测试，119 离线规则继续有效。抓取测试请求核对边界；不把密钥打入 APK，付费、外部部署另行确认。

### C7 · 每日练习与复习

按字回看（8591cd2 后源码）：在「我的」全部记录、作品或所选日期内有两条以上记录时，可输入单字或短句按任一汉字筛选。每次显示 12 条，可继续加载。筛选不修改日历计数、收藏或历史；上一次同字作品按完整历史匹配，不限本页、当日或同一书家。切换范围、日期时清空筛选。单测覆盖跨月、跨批、删除重配和多字去重。模拟器待验：作品集粘贴「𠮷」应为空，清除后粘贴「山，水 山 書」应匹配两件「山」，清除后能继续放大对比。

重点复习：在「我的」练习记录中按原帖位置标记或取消。次日起首页优先推荐重点，其次收藏，再按间隔天数；当天练过的范字不推荐。重复记录共用同一位置标记，最后一条相关记录删除时清除标记。119 旧数据不需要预先写入字段。日历及升级单测通过，129 版模拟器重启后标记保留及取消已通过。

开发记录：每日任务沿用本地原帖轮换，支持换字、单独收藏、当天跳过和恢复；有上次选字时仍可独立进入今日任务。偏好只存本地日序、原帖来源标识和跳过状态，不写练习记录。完成状态按当天同一字位的记录计算。见 [每日任务测试](apps/mobile/test/daily-task.test.ts)，模拟器重启恢复用例已通过 126 版 Android 35 离线模拟器验证。

- [ ] 自定义字单可增删、排序、选具体范字、按顺序练习和断点续练。每日任务可调整或跳过；无笔可先收藏，不自动计为已练。
- [ ] 基于真实记录生成日历、练习天数和字数，按日期回看。作品集复用原图保护、历史同字放大对比和删除流程。按上次练习日期和用户标记推荐复习，解释推荐原因。
- [ ] 验证跨日、重复记录、删除后统计、离线重启、无作品与两次同字作品。用户能从复习返回同一范字，历史不随字单删除。

### C8 · Android 交付

[Android 35 断网覆盖升级](https://github.com/liyimil/SHUFa/actions/runs/53144810538)（e2c8f6b）通过。两包安装前逐一比对固定 SHA-256；119 → 133 仅 install -r，firstInstallTime 均为 2027-01-01 13:27:46。核对[升级前](docs/android-upgrade-119-133/draft-upgrade-before.png)、[升级后](docs/android-upgrade-119-133/draft-upgrade-after.png)收藏 1、记录 2；[当前范字与田字格](docs/android-upgrade-119-133/draft-upgrade-grid.png)、[作品放大](docs/android-upgrade-119-133/draft-upgrade-photo.png)、[旧草稿](docs/android-upgrade-119-133/draft-cropped.png)与[冷启动恢复](docs/android-upgrade-119-133/draft-upgrade-restored.png)一致，图库原图字节不变。红蓝测试图仅验证方向与存储，不证明手写识别。归档过期后不可用其他包冒充复跑。非 vivo S15 实测。

[141 离线体验包](ANDROID_PREVIEW_141.md)已核对权限、签名、APK 摘要和 42 张截图。Android 35 [139](https://github.com/liyimil/SHUFa/actions/runs/53144810423) 与 [141](https://github.com/liyimil/SHUFa/actions/runs/53145826108) 均通过作品集按字回看、清除筛选与双图对比。[作品集](docs/android-141/draft-album.png)使用红蓝合成图。未在 vivo S15 实测。

[129 离线体验指南与 42 张截图](ANDROID_PREVIEW_129.md) · [构建记录](https://github.com/liyimil/SHUFa/actions/runs/53080448403)。已核验 build/MoXi-Android-129.zip（62,504,619 字节，SHA-256 `44d2772dc5c2d97d5f84ffa893c1aaa4d455de00ec038714419d7f622febc40f`）。Android 35 模拟器通过，未在 vivo S15 覆盖安装。窄屏大字提示截断已在后续源码缩短，待下一版检查。

[126 版体验指南与 39 张截图](ANDROID_PREVIEW_126.md) · [构建记录](https://github.com/liyimil/SHUFa/actions/runs/52973248258)。已打包 build/MoXi-Android-126.zip（61,775,172 字节，SHA-256 `9aabe73833bbe26cd657809a2affc306d3b951bd299eef11d7e42391a024cf38`），逐文件核对归档。119 版 CheckOnly 仍通过。126 仅断网模拟器证据，含零缓存状态，不代表联网、真机或真实手写通过。

- [ ] 运行移动端测试、类型检查、资源构建、目录及内容审核测试；出具 APK 包名、版本、签名、权限、摘要与截图。核对旧版覆盖安装，不卸载、不清数据。
- [ ] 模拟器测首次启动、断网、慢网、拒绝相机及恢复；vivo S15 测 119 升级、五栏、缩放、查字、日历、复习及重启。未经同意不改手机设置，不替换个人草稿。真机、模拟器、合成样本、真实手写分别记录。
- [ ] 更新安装指南、版本测试记录、交接清单、已配与缺失配置、已知问题及复现步骤。复核内容数字、来源、归档链接和离线包；真实手写教学质量不以同源匹配代替。
