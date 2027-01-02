# 梁启超《对联书法》· 安卓离线预览

The Cleveland Museum of Art，Severance and Greta Millikin Purchase Fund。纸本墨书，1911 年后。馆方 Open Access API 的两条记录均标明 share_license_status 为 CC0。2026-12-29 取自对应记录的 images.print.url，以下为实际收到的 JPEG，不使用馆方缩略图或其他网站转载。

- 左轴：[2023.162.1](https://www.clevelandart.org/art/2023.162.1) · [API 668914](https://openaccess-api.clevelandart.org/api/artworks/668914) · [图档](https://openaccess-cdn.clevelandart.org/2023.162.1/2023.162.1_print.jpg) → liang1.jpg，878 × 3400，428289 字节，SHA-256 95977ea74038b483d624f11b64af621b6e00cfc540b8183a66cb7fcd1b844909。
- 右轴：[2023.162.2](https://www.clevelandart.org/art/2023.162.2) · [API 668916](https://openaccess-api.clevelandart.org/api/artworks/668916) · [图档](https://openaccess-cdn.clevelandart.org/2023.162.2/2023.162.2_print.jpg) → liang2.jpg，859 × 3400，388575 字节，SHA-256 7b0fe7c3e4d9c7593874ee8c9004a449b4205af4a5794cfe7abfc874d3eefbb6。

单字为运行时视窗，见 [liang.ts](../src/liang.ts)。原点在左上，位置和边长按原图像素，字序只计正文，自上而下。已对照图像和释文选取八字，不将落款、印章或存疑字纳入。预览不等于人工双审，不进入已审核的服务端目录，不作为 AI 训练数据。若更换图片，需重新核对授权、字序与坐标。

书体标签按具体作品标注，不是书家的固定标签。梁启超这副对联的[馆方说明](https://www.clevelandart.org/art/2023.162.1)写明楷书；文徵明[馆藏题名](https://www.clevelandart.org/art/1998.169)标为行楷；宋理宗[馆藏题名](https://www.clevelandart.org/art/1961.421.2)标为草书。字体示范及仅有释文索引的作品不套用这三项标签。

## 同字对照 · 水

同馆 2026-12-29 核对，两条 API 记录均为 CC0，下载 images.print.url。沿用上述视窗和审核规则。文徵明只计最右一列正文，宋理宗先右后左连续计十字。

- 文徵明《赐锦诗》（应用内简称，约 1525 年）[1998.169](https://www.clevelandart.org/art/1998.169) · [API 160290](https://openaccess-api.clevelandart.org/api/artworks/160290) · [图档](https://openaccess-cdn.clevelandart.org/1998.169/1998.169_print.jpg) → wen.jpg，1009 × 3400，528416 字节，SHA-256 C82CCB5615BEE4B6CBD59186CA60E789B455F0CF94F3449192411E6A4FBF3D5F。
- 宋理宗《王維詩》（1256 年）[1961.421.2](https://www.clevelandart.org/art/1961.421.2) · [API 136951](https://openaccess-api.clevelandart.org/api/artworks/136951) · [图档](https://openaccess-cdn.clevelandart.org/1961.421.2/1961.421.2_print.jpg) → song.jpg，3400 × 2807，3896242 字节，SHA-256 BE6E1D2BB831584A7A9B107A5BD2BC23B747CFACAC946F76DFD89F00D288233D。

## 全屏读帖

读帖提示参考上列馆方作品介绍，观察问题为本应用编写。[宋理宗册页的馆方题识](https://openaccess-api.clevelandart.org/api/artworks/136951)列出十字诗句，释文完整显示，仅已核对位置的六个字可定位。梁启超两轴与文徵明首行仅按现有字位列出节选，中点代表未录字；两轴 API 题识有重复，不能把右轴文字直接填到左轴。原图对照见[右轴](https://www.clevelandart.org/art/2023.162.2)、[赐锦诗](https://www.clevelandart.org/art/1998.169)、[王维诗](https://www.clevelandart.org/art/1961.421.2)。

## 本机字形匹配的范围

[字形索引](../src/museum-shapes.ts) 来自以上四张 CC0 图档的 19 个视窗，覆盖 18 个不同的字（「水」有两幅）。[匹配逻辑](../src/ink-shape.ts) 用 128 × 128 图像提取墨迹外框比例及 16 × 16 分区墨迹密度。它是近似图像检索，不是用馆藏训练识字模型。只在本机识字未返回可用单字后尝试，候选需用户点选。

第二轮新增文徵明右起首行第 8 字「金」、第 17 字「自」，对照上方 1998.169 图档和[释文](https://www.shufapp.com/143615.html)定位。仅使用原有 CC0 图档。

提交 6be0513 的开发机检查（不代表安卓真机结果）：

- [自动化用例](../test/ink-shape.test.ts) 从四张源图重算索引。17 个视窗各自缩放、加留白、JPEG 压缩后均找回原字和书家。倒置样本均未匹配。这是同源测试，不能估计对新作品的识别率。
- Windows System.Drawing 按两套内置 TTF 的独立轮廓逐字绘制，白底 128 × 128，墨迹长边 96 像素，直接调用 matchMuseum，不经过 OCR。龙藏体和马善政体各 6,763 张，分别有 6,758 和 6,757 张通过墨迹预检查。13,494 张未收录字样本无误匹配；32 张已收录字的不同字体写法也全部未匹配。说明该功能只适合找回接近原图的字形，不能依靠它识别不同书风或替代手动查字。
