# C3 第一批原图与待核字位

2026-12-31 本地核对。119 版及构建 122 源码：3 位书家、3 件原帖、19 个字位、18 个不同字，同字跨书家仅「水」。行楷按原标注保留，不自动拆为行、楷两类。另有 8 件释文索引。上述是预览库存，不是独立人工双审通过的数量。

## 新增候选，不进入 APK

[逐档清单](../apps/mobile/tools/cma-review.json) 记录馆方作品链接、API 编号、下载地址、署名、许可和实际文件摘要。逐条查 The Cleveland Museum of Art 的 Open Access API（路径为 https://openaccess-api.clevelandart.org/api/artworks/ 加 id），8 条均为 CC0，取 images.print.url。仅按这批公开原图登记下载、缓存及裁切使用，不沿用到馆内其他资源。实际 JPEG 字节数与 API 标注不同，尺寸均一致；锁定本地摘要，变化须重新核对。离线归档仍为个人开发机 build/phase3-cma 下的原文件，不提交给客户端。

| 候选                         | 核对结果与下步                                                                                                                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 杨沂孙《乐志论》六轴（1871） | 1999.174.1 至 .6 共一件。按右至左列、上至下行，逐轴查看红格切分。第一轴跳过右列标题，第六轴止于中列第 10 格。26 + 4 × 39 + 23 = 205 格。第 2–6 轴右列第 12 格优先检查印章。待逐字核对异体、版本差异和边缘，不据通行本文字自动填字。 |
| 铁保行书（1811）             | [2001.42](https://www.clevelandart.org/art/2001.42) 可见《滕王阁序》开篇，下一步按行定位，评估单字分辨率。                                                                                                                          |
| 陈继儒四诗卷                 | [2004.65](https://www.clevelandart.org/art/2004.65) 目录英文书体与拼音有歧义，暂不填书体，待更高清图及专业复核。                                                                                                                    |

台北故宫[《祭姪文稿》](https://digitalarchive.npm.gov.tw/Collection/Detail/3?dep=P) 可查说明，但本机直接取页被拒，未登记任何新图档。沿用[释文表](seed-transcription-index.md)。

## 重现

碑帖筛选标签见 [gallery.ts](../apps/mobile/src/gallery.ts) 和[候选字来源](seed-glyph-sources.md)。以书家及正文所属时代为准，如《多宝塔碑》归唐，宋拓仍保留在版名中。补核[梁启超对联的民国著录](https://www.clevelandart.org/art/2023.162.1)、[苏轼卷本幅行书](https://digitalarchive.npm.gov.tw/Collection/Detail/14714?dep=P)及[赵孟頫法帖行草](https://digitalarchive.npm.gov.tw/Collection/Detail/21940?dep=P)。释文筛选命中不计作原图。

仓库根目录执行 `pnpm --filter @calligraphy/mobile audit:collection`，无需联网。复核原图时，从清单 url 下载至 build/phase3-cma/{id}.jpg，追加 `--files` 验摘要、尺寸和红格；再追加 `--positions` 输出像素坐标（左上原点）及印章提示。找不到格线或摘要变化会中止。算法仅适用这组六轴，输出不是释文、专业复核或发布许可。审核确认前不纳入 500 个样本。
