# C3 第一批原图与待核字位

2026-12-31 本地核对。119 版及构建 122 源码：3 位书家、3 件原帖、19 个字位、18 个不同字，同字跨书家仅「水」。行楷按原标注保留，不自动拆为行、楷两类。另有 8 件释文索引。上述是预览库存，不是独立人工双审通过的数量。

## 新增候选，不进入 APK

[逐档清单](../apps/mobile/tools/cma-review.json) 记录馆方作品链接、API 编号、下载地址、署名、许可和实际文件摘要。逐条查 The Cleveland Museum of Art 的 Open Access API（路径为 https://openaccess-api.clevelandart.org/api/artworks/ 加 id），8 条均为 CC0，取 images.print.url。仅按这批公开原图登记下载、缓存及裁切使用，不沿用到馆内其他资源。实际 JPEG 字节数与 API 标注不同，尺寸均一致；锁定本地摘要，变化须重新核对。离线归档仍为个人开发机 build/phase3-cma 下的原文件，不提交给客户端。

| 候选                         | 核对结果与下步                                                                                                                                                                                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 杨沂孙《乐志论》六轴（1871） | 1999.174.1 至 .6 共一件。按右至左列、上至下行，逐轴查看红格切分。第一轴跳过右列标题，第六轴止于中列第 10 格。26 + 4 × 39 + 23 = 205 格。第 2–6 轴右列第 12 格优先检查印章。待逐字核对异体、版本差异和边缘，不据通行本文字自动填字。                         |
| 铁保行书（1811）             | [2001.42](https://www.clevelandart.org/art/2001.42)《滕王阁序》局部。[字位表](../apps/mobile/tools/tiebao.ts)从右到左 18 列，每列 8 字，止于「知」，不取左侧裁断列。144 个字位逐格看过预览，暂拟 130 个不同字。优先复核与预览库存重合的「天、文、起、霜」。 |
| 陈继儒四诗卷                 | [2004.65](https://www.clevelandart.org/art/2004.65) 目录英文书体与拼音有歧义，暂不填书体，待更高清图及专业复核。                                                                                                                                            |

台北故宫[《祭姪文稿》](https://digitalarchive.npm.gov.tw/Collection/Detail/3?dep=P) 可查说明，但本机直接取页被拒，未登记任何新图档。沿用[释文表](seed-transcription-index.md)。

## 第二批 · 大都会艺术博物馆

[独立清单](../apps/mobile/tools/met-review.json) 取馆方对象 API 的 primaryImage，核对 isPublicDomain 与作品页 Public Domain。下载时跟随馆方 HTTPS 至 images2.metmuseum.org。只登记这些图像供内部复核，不推定其他图像许可，不纳入 CMA 下载白名单。批号 6136d11c5ead，包含首批 349 处和新增 16 处，合计 365 处，不累加两批。

- [郑簠《隶书箴言》](https://www.metmuseum.org/art/collection/search/65630) 1691 年，2295 × 4000，右 9 左 7，排除左侧小字。开头两字暂不定名；另 14 处拟读仍待复核。
- [清拓《史晨碑》](https://www.metmuseum.org/art/collection/search/36445) 19 世纪拓本，碑刻年代为 169 年。书家佚名，不计具名书家。当前只取首图，印章、残损处待排除。
- [王羲之《十七帖》之成都帖](https://www.metmuseum.org/art/collection/search/39899) 13 世纪拓本，非原墨迹。当前只取首图，待核字位和书体。

## 第三批 · 清拓《史晨碑》

第三批快照 2b488052edc9，17 张图中共 573 个待核位置（292 个有拟读，224 个不同字头，281 个尚未定字），不计入正式收录。前两批为快照，不与本批累加。

核对[馆方对象记录](https://collectionapi.metmuseum.org/public/collection/v1/objects/36445)的 primaryImage DP363587（本地 36445.jpg）及 additionalImages 中 DP363588 至 DP363593。后六张按[附图清单](../apps/mobile/tools/shi-chen.json)的 id 下载为同名 .jpg；下载地址在主图 URL 中以该 id 替换 DP363587。沿用同件馆藏的 Public Domain 标识、署名及年代；内部带 @ 图号的定位键不是新的馆藏号。7 张图仅计 1 件清拓，不计具名书家；不纳入跨书家候选。

[字位表](../apps/mobile/tools/shi-chen.ts)逐图从右向左、从上向下量取，每图 6 列，每列 6 格。252 格中跳过 44 处空白、印章及明显残损，保留 208 处，含 134 个拟读和 74 个未释字。逐字仍须复核墨白反转、残损、相邻字、文字及版本，不能直接拿来训练或发布。

## 第四批 · 六轴分列拟读与同字索引

第四批快照 550d4a6855a9。按[馆方六轴阅读方向](https://www.clevelandart.org/art/1999.174.1)逐轴对照原图，[《后汉书》卷四十九](https://zh.wikisource.org/wiki/後漢書/卷49)仅作上下文参考。[分列记录](../apps/mobile/tools/yang-readings.ts)为查字拟读，并非古文字定名：205 格拟读 195 处，10 处留空。第一轴中列第 6 格暂读「美」，通行本为「廣」；第四轴末列「講書」后见「錯」，第五轴接「綜」，不增补通行本的「俯仰二儀」。异体、通假和版本差异待审。

全批仍为 573 个待核位置，487 个拟读、347 个不同字头、86 个未释。HTML 顶部列出本批具名书家间 25 组同字线索，链接到每个原图位置；与内置预览重合的 7 个字头另报，二者有重复，不能相加。未核准任何新增字位。

## 第五批 · 大都会十二件与双人比对

快照 e6fbe552f5e0，包含前批。共 18 件候选作品、29 张图、14 位具名作者（按来源署名去重，不含佚名和传称）。[逐件来源及摘要](../apps/mobile/tools/met-calligraphy.json)均使用馆方 Public Domain 主图；书体和中文题名是工作标注。《颜家庙碑》为现代拓片，不得当作唐人墨迹；《文赋》底部色卡、赵孟頫长卷装裱区域不作字样。[分列字位](../apps/mobile/tools/met-columns.ts)新增翁同龢 16、传宋光宗 10、文徵明南郊诗 56、王穉登 135。拟读有误读风险，尤其是行书和异体，不自动转换简繁。

合计 790 处，674 处有拟读（461 个不同字头），116 处未释；具名作者间 67 组待核同字。与预览另有 9 字重合，不得累加。未新增可发布样本。

比对：从同一模板分别另存 a.json、b.json 至 build/phase3-cma，未完成行保持 pending。每份只用一个独立 reviewer，reviewedAt 采用 UTC 毫秒格式如 2026-07-18T10:00:00.000Z。decision 填 reject 时 note 写明原因；accept 按[导入规范](content-import-runbook.md)填图字判定，分值为整数，可选空项保持 null。保留全部行和来源字段。

在仓库根目录执行 `pnpm --filter @calligraphy/mobile audit:collection --compare ../../build/phase3-cma/a.json ../../build/phase3-cma/b.json`。重新验图后只输出待审数量、分歧、双方拒绝、一致待人工确认的编号。署名检查无法证明真人身份或独立性，仍须负责人核实。不得提交个人复核表。

## 重现

仓库根目录运行 `pnpm --filter @calligraphy/mobile audit:collection --sheet`，先按下文准备原图。打开 build/phase3-cma 下的 review-批号.html，旁边保留同目录原图。红框显示拟裁区域，外侧显示相邻笔画。首批 c41dcfb52349，349 个独立字位，13 处优先核查。可在地址末尾加 `#p2001.42:5:1` 跳至「天」。

复核人各自复制同批 .template.json 另存，保留 id、revision、原图摘要和 box。分别记录 reviewer、reviewedAt、decision、note 及图字判定；定名、异体、释文、品质与初学权重对应已有后台字段。不要将拟读直接当作定名。模板无数据库素材 ID，不可直接导入；待两人独立确认并核对授权与原图摘要后，才可通过现有内容后台导入与审核。分歧、修框或来源变动重新核查，表本身不授予发布资格。

碑帖筛选标签见 [gallery.ts](../apps/mobile/src/gallery.ts) 和[候选字来源](seed-glyph-sources.md)。以书家及正文所属时代为准，如《多宝塔碑》归唐，宋拓仍保留在版名中。补核[梁启超对联的民国著录](https://www.clevelandart.org/art/2023.162.1)、[苏轼卷本幅行书](https://digitalarchive.npm.gov.tw/Collection/Detail/14714?dep=P)及[赵孟頫法帖行草](https://digitalarchive.npm.gov.tw/Collection/Detail/21940?dep=P)。释文筛选命中不计作原图。

仓库根目录执行 `pnpm --filter @calligraphy/mobile audit:collection`，无需联网。复核原图时，从清单 url 下载至 build/phase3-cma/{id}.jpg，追加 `--files` 验摘要、尺寸和字位；再追加 `--positions` 输出像素坐标（左上原点）及印章、边缘提示。找不到格线或摘要变化会中止。红格检测仅适用于六轴。铁保字位依半尺寸图人工划线后映回原图，reading 为待核字头，不作定本。审核确认前不纳入 500 个样本。

两件共 349 处待复核。铁保 4 处（新、雅、襜、駐）距边界不足 4 像素有灰度低于 120 的像素，需核查是否为邻字、笔锋或纸边；其余也须核对字形、异体及清晰度。重复字保留各自的列、行，不用字头作位置主键。
