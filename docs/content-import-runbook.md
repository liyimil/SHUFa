# 单字内容批量导入操作手册

## 适用范围

本流程用于把已经完成来源登记、权利记录和原帖上传的单字框批量送入裁切与审核链路。批量导入不会发布内容，也不能绕过双人审核。

## 操作步骤

五体版本须先在目标数据库完成 202607180026 迁移并更新 API。新增作品必须在后台选择书体；旧 API 调用省略 scriptStyle 时保留楷书默认值。楷书 REGULAR、行书 RUNNING、草书 CURSIVE、隶书 CLERICAL、篆书 SEAL。原有数据不会自动改判。核对作品清单和版本选择器的书体后再上传；单字与 CSV 均从作品继承，不加 CSV 列。混合书体或书体标错时先停下核对，不批量覆盖旧作品。旧联网客户端仅识别楷书，启用多书体前须同步验证客户端版本。

1. 使用 `EDITOR` 账号登录内容后台。
2. 在“模板、预检与逐行报告”区域下载最新 CSV 模板。
3. 从同一区域复制不可变的 `source_asset_id`，按原帖像素填写单字框。
4. 上传 CSV 并选择“只预检，不导入”。
5. 查看每行报告。只要存在错误行，整个批次保持 `INVALID`，内容表不会写入任何单字。
6. 修正本地 CSV 后重新预检。原批次作为审计记录保留，不直接修改。
7. 批次状态为 `READY` 时选择“原子提交整批”。所有单字会以 `PROCESSING` 状态一次性写入，并提交幂等裁切任务。
8. 裁切完成后，由不同账号按照现有流程审核；只有权利、图片和审核均合格的单字才能发布。

## 字段约束

### 从安卓离线复核表生成预检文件（可选）

复核导出的 CSV 使用 14 列模板，末列 `source_sha256` 绑定复核时的原图。请使用支持此模板的 API；预检和提交都会核对来源资产的 SHA-256。若不匹配，请核实原图、版本和资产 UUID 后重新导出，不要改写摘要或删列。旧版 13 列模板仍可用于普通导入，但不核对复核原图摘要。摘要一致不能替代授权核验和双人审核。

先完成来源、书体、授权和上传登记，确认审核者身份与独立性。按照[复核手册](phase3-collection.md)执行同批 --compare。负责人逐条核实 alignedForManualCheck 中的裁框、版本及释文，检查后台资产确实对应上传的同一份 JPEG。不要把拟读当作确认结果。

在 build/phase3-cma/selection.json 建立 JSON 数组，每项只含四个字段：从同批模板原样复制选定字位的 `id`、`revision`、`sha256`，填入该图片在后台的 `source_asset_id`（UUID）。一个字位一项。严禁猜测编号。工具核对图档摘要、位置版本和映射一致性，不联网核实 UUID 的实际归属或书体，仍须手工核对。

从根目录运行：

```powershell
pnpm --filter @calligraphy/mobile audit:collection --compare ../../build/phase3-cma/a.json ../../build/phase3-cma/b.json --preview-csv ../../build/phase3-cma/selection.json
```

成功后在新建的 preflight-* 目录中按 manifest.json 核对 CSV 摘要和行序（按数据记录而非文本换行计）。未生成清单时不要使用任何部分文件。每份最多 200 行、80,000 字符；不合格选择整次拒绝。产物仅用于第 4 步「只预检」，不写数据库，不代替后台权限及双人审核。个人复核表和导出目录不入库。

### CSV 列

- `source_asset_id`：后台显示的 UUID，不使用作品名或页码代替。
- `observed_character`：原帖实际字形，一个汉字。
- `canonical_character`：最终规范字，一个汉字。
- `character_candidates`：可选，使用逗号、顿号或空格分隔，最多十个。
- `variant_type`：原帖字与规范字不同时必填；允许 `SIMPLIFIED`、`TRADITIONAL`、`HISTORICAL`、`COMPATIBILITY`。
- `transcription`：可选释文；包含逗号、换行或引号时应使用标准 CSV 双引号转义。
- `authenticity_grade`：仅允许 `A_ORIGINAL`、`B_RUBBING_OR_AUTHORIZED_EDITION`、`C_MODERN_COPY`。AI 生成内容禁止导入名家字库。
- `bbox_x`、`bbox_y`、`bbox_width`、`bbox_height`：原帖像素整数坐标，宽高必须大于零且不能越界。
- `image_quality`、`beginner_weight`：0～100 的整数。

## 失败与恢复

- 预检失败：修正 CSV 后新建预检批次，不会污染现有内容。
- 提交时来源被停用、坐标被占用或原帖发生冲突：事务零写入；重新预检后再提交。
- 数据库提交成功但队列暂时不可用：再次点击同一批次提交会按固定单字任务 ID 重试尚处于 `PROCESSING` 的裁切任务，不重复创建内容。
- 已提交内容仍可通过现有驳回、下架和内容历史流程处理。
