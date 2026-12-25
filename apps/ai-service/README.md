# AI 推理服务

## 离线识别评测

### 从本地图片生成预测

经审核的测试图片放在受控目录内，文件名为原始字节的 64 位小写 SHA-256（无扩展名）。不要把图片、预测文件或报告提交到 Git。标注格式见下节。

```powershell
uv run python -m calligraphy_ai.run_recognition D:\evaluation\labels.json D:\evaluation\images D:\evaluation\run-01.json
```

命令逐张核验摘要和 10 MiB 大小限制，只向当前安装的识别函数传递图片字节。样本缺失、被替换、存在重复或模型版本变化会中止；输出文件必须不存在。当前服务仅做输入校验并返回降级结果，因此正常生成的预测仍为全空，报告状态为 NO_PREDICTIONS，退出码为 1，不报告推理速度。接入有效模型后，串行调用计时包含首次调用和输入校验，不含文件读取、摘要校验和网络；P50/P95 取向上取整的最近秩，不是端到端时延或正式 CPU/GPU 成本基准。

### 复核已有预测

在本目录执行，输入和报告须放在仓库外的受控目录。此工具只评分，不运行模型，不读取用户图片，不授予评测或训练权限。先由负责人核实授权仍有效、复核标注、检查训练集与评测集无重叠，再由数据管理员生成以下 JSON：

- 标注文件：`version` 为数据集版本，`samples` 为非空列表。每行包含原始图像字节的 `sha256`（64 位小写十六进制）、`character`（单个 NFC 汉字）、`cohort`（非个人化分组代号）、`evaluation_authorized: true` 和 `reviewed: true`。标记只声明人工复核结果，不替代授权凭证。
- 单模型预测文件：`dataset_sha256` 为下方第一条命令输出，`model_version` 为实际推理版本，`predictions` 必须按样本 SHA-256 一一对应。每行包含 `sha256`、`status` 和 `candidates`。AVAILABLE 必须给出 1–5 个按置信度降序、不重复的 `{character, confidence}`；DEGRADED 或 UNAVAILABLE 必须给空列表，不得删除难例。模型输入不含标注。版本、分组使用字母数字及点、连字符、下划线。

```powershell
uv run python -m calligraphy_ai.evaluate_recognition <标注文件>
uv run python -m calligraphy_ai.evaluate_recognition <标注文件> <预测文件>
```

仅比较相同指纹的报告。coverage 是有候选的样本比例；Top-1/3/5 均以全部样本为分母，完全无候选时返回 null。errors 中的 index 是按样本摘要升序排列的零基序号，供授权审核人回查首选错误和无结果样本。报告不包含原图、路径、单图摘要或汉字。退出码 0 表示可评分，不等于达到发布要求；1 表示全部无预测；2 表示输入无效。真实模型、经授权固定样本及验收阈值仍待提供。

AI 服务保持独立 Python 运行环境，当前提供健康检查、图片质量检测、确定性单字裁切，以及可复现的基础结构测量。

结构链路使用 `glyph-normalization-v1` 将输入按原宽高比放入 512×512 白底画布，只返回变换参数，不覆盖或生成原图副本；`structure-measurement-v2` 输出外框、高宽比、重心、四象限空间分布、置信度与异常状态。比较结果固定携带归一化、测量、规则和模型版本，低置信度时停止给出动作建议。由于尚无经书法专家验证的字符规则，部件比例和主方向明确返回 `UNAVAILABLE_NO_VALIDATED_CHARACTER_RULE`，不生成伪专业结论。

这些输出只描述可复核的几何现象，不承担艺术水平评判；手写单字 Top-K 识别仍需真实模型和固定评测集。

```powershell
uv sync --locked --extra dev
uv run ruff format --check .
uv run ruff check .
uv run mypy
uv run pytest
uv run uvicorn calligraphy_ai.main:app --reload --port 8000
```

`uv.lock` 是 Python 3.12 的权威依赖快照。修改 `pyproject.toml` 后必须显式运行
`uv lock` 并提交锁文件；CI 使用 `--locked`，不会静默改写依赖解析结果。

Worker 调用必须携带由任务领域 UUID 构成的 `X-Request-Id`。AI 会验证并在响应中回显该值，同时输出只包含方法、固定路径、状态、耗时和 `requestId` 的 JSON 完成日志；不记录查询串、上传文件名、图片内容、请求体或对象键。
