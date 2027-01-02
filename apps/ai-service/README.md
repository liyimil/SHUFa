# AI 推理服务

## 同字检索固定清单评测

在本目录执行 `uv sync --locked --extra dev`，然后运行 `uv run --extra dev python -m calligraphy_ai.evaluate_catalog manifest.json http://127.0.0.1:3001/api/v1`。可将文件参数替换为 `-` 从标准输入读取。只在受控评测环境运行，非回环地址必须用 HTTPS。请求会将查询字、筛选参数和范字 ID 发给指定 API，不发送练习图片、不下载图像、不跟随跳转。

由独立审核人核对授权、来源和预期排名，固定数据库快照、代码版本及有效期窗口；不要直接用被测接口的输出作为真值。清单与报告放在仓库外。下例仅为合成格式示意：

```json
{
  "version": "fixture-v1",
  "reviewed": true,
  "evaluation_authorized": true,
  "cases": [
    {
      "query": "书",
      "canonical": "書",
      "cohort": "variant",
      "filters": { "scriptStyle": "REGULAR" },
      "expected": [
        {
          "id": "11111111-1111-4111-8111-111111111111",
          "calligrapher": "测试书家",
          "work": "测试作品",
          "edition": "测试版本",
          "source": "测试来源",
          "grade": "A_ORIGINAL",
          "image": "22222222-2222-4222-8222-222222222222"
        }
      ]
    },
    {
      "query": "发",
      "canonical": null,
      "cohort": "ambiguous",
      "filters": {},
      "expected": []
    }
  ]
}
```

每个查询字和筛选组合只能出现一次。filters 可包含 workId、calligrapherId 和 scriptStyle。未能确定规范字填 null；仅筛选无结果则保留规范字。expected 按预期顺序完整列出，image 是公开衍生图 ID，无图为 null。正式集应覆盖精确字、异体、多义、筛选、撤回及授权过期场景。

报告按整体和 cohort 统计去重 ID 命中数、精确率、召回率及整条查询完全匹配率。重复返回计多余项，只有集合正确但顺序不同才计排序错误。来源、版本、图片 ID 或详情不一致会降低完全匹配率。错误索引从 0 开始，按原清单顺序定位。无分母比率为 null。退出码 0 表示有正例且完整匹配，1 表示不匹配或全无正例，2 表示输入、网络或响应异常（包括限流，需在受控环境安排请求预算）。CI 合成用例仅验证接口连通和评分逻辑。

## 离线建议评测

结构对比 CPU 基准复用下方双人评审清单，在独立进程运行：

```powershell
uv run python -m calligraphy_ai.benchmark_structure reviews.json images --rounds 5
```

预热一轮后计时 compare_structure（两张图片解码、归一化、测量和建议生成），不计文件读取、摘要校验、评审打分或网络。计时包括低置信度样本；全部不可比时不输出报告。comparable_samples 表示可比较的样本数，samples_with_advice 只统计有建议的样本，均不乘轮数。两者都不代表教师认可。可选时价、内存与吞吐口径同下方识别基准。

在本目录执行 `uv run python -m calligraphy_ai.evaluate_suggestions reviews.json images`。输入和报告留在仓库外受控目录，图片命名、大小和授权核验要求同下方结构测量。一张练习图固定配一张同字范字，人工核对字形、范字版本和两图评测权限。每组至少两位不同教师独立标注，不提前展示系统输出；仅使用匿名代号，另行保管身份与授权记录。下例仅演示格式：

```json
{
  "version": "advice-v1",
  "samples": [
    {
      "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "master_sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      "character": "永",
      "cohort": "paper",
      "evaluation_authorized": true,
      "master_evaluation_authorized": true,
      "reviewed": true,
      "reviews": [
        { "reviewer": "r1", "actions": ["LEFT", "NARROW"] },
        { "reviewer": "r2", "actions": ["LEFT", "NARROW"] }
      ]
    }
  ]
}
```

按下次练习的调整优先级填动作，不是描述当前偏差。LEFT/RIGHT 表示向左/右调，UP/DOWN 表示向上/下调，NARROW/WIDEN 表示收窄/放宽。每个维度最多一个动作。空数组表示可判断但无需调整，null 表示图像不足以判断，均不能表示未标注。

程序重跑应用的结构比较，核对现象和动作模板、依据非空及低置信度禁发建议。按整体和分组统计教师两两完全一致率；只有全体教师顺序和内容一致的样本进入动作精确率、召回率、首条命中率、顺序完全匹配率和降级误判统计。by_action 的 reversed 按期望动作统计反向建议次数。分歧及不匹配样本按练习图摘要升序给出从零开始的索引。无分母时比率为 null；全无共识时退出码为 1，输入或模板校验失败为 2。SCORED 不代表通过验收；还需核查分歧占比、样本覆盖、依据正确性和初学者能否理解执行，不能据此宣称教学效果。

## 离线结构测量评测

在本目录执行 `uv run python -m calligraphy_ai.evaluate_structure labels.json images`（参数替换为仓库外受控路径）。图片按原始字节的 SHA-256 小写摘要命名，无扩展名，每张不超过 10 MiB。负责人需独立核验评测授权和复核记录；布尔声明不代替授权凭证。下面仅为格式示例：

```json
{
  "version": "geometry-v1",
  "samples": [
    {
      "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "cohort": "paper",
      "reviewed": true,
      "evaluation_authorized": true,
      "expected": {
        "left": 128,
        "top": 128,
        "width": 256,
        "height": 256,
        "centroid_x": 255.5,
        "centroid_y": 255.5
      }
    }
  ]
}
```

按 glyph-normalization-v1 等比居中补白，在 512×512 画布上独立标注墨迹，不用被测算法生成真值。左上为 (0,0)，外框宽高按包含首尾像素的数量计算，重心是标注墨迹像素坐标的均值。专家判定不应输出测量的样本填 `expected: null`，不能用它表示尚未标注。分组名仅用非敏感类别。

按整体和分组报告：覆盖率分母为应测样本；误拒和误接受分别计数。仅对应该且实际通过置信度门槛的样本计算平均外框交并比、重心欧氏距离（坐标除以 511）和宽高比绝对误差均值。无有效测量时误差为 null，整体无有效测量退出码为 1，输入无效为 2。SCORED 只代表可计算，不代表验收通过。报告含数据集指纹、算法版本和按摘要升序的匿名结果，请与代码提交号一起保存在受控目录。

## 离线识别评测

### 从本地图片生成预测

经审核的测试图片放在受控目录内，文件名为原始字节的 64 位小写 SHA-256（无扩展名）。不要把图片、预测文件或报告提交到 Git。标注格式见下节。

```powershell
uv run python -m calligraphy_ai.run_recognition D:\evaluation\labels.json D:\evaluation\images D:\evaluation\run-01.json
```

命令逐张核验摘要和 10 MiB 大小限制，只向当前安装的识别函数传递图片字节。样本缺失、被替换、存在重复或模型版本变化会中止；输出文件必须不存在。不指定参考库的离线命令仅做输入校验并返回降级结果，因此正常生成的预测仍为全空，报告状态为 NO_PREDICTIONS，退出码为 1，不报告推理速度。接入有效模型后，串行调用计时包含首次调用和输入校验，不含文件读取、摘要校验和网络；P50/P95 取向上取整的最近秩，不是端到端时延或正式 CPU/GPU 成本基准。

### 可选：离线字形相似度基线

在同一个受控图片目录放入**独立获得训练使用授权**且经复核的参考图。文件名规则与评测图一致。在目录外准备参考清单，包含版本号 `version`、在独立验证集上确定的 `minimum_similarity`（0–1）和 `references` 数组。每条记录须包含 `sha256`、单字 `character`、`training_authorized: true`、`reviewed: true`。至少两个不同字；程序拒绝重复摘要和与评测集重合的原始文件。重新压缩或裁切后的近重复不能仅靠摘要排除，分集时还需人工按书写者、作品和原始拍摄批次隔离。不要从公开展示许可推断训练授权。

```powershell
uv run python -m calligraphy_ai.run_recognition D:\evaluation\labels.json D:\evaluation\images D:\evaluation\shape-01.json --references D:\evaluation\references.json
```

用相同输入在独立进程运行 CPU 基准：

```powershell
uv run python -m calligraphy_ai.benchmark_recognition D:\evaluation\labels.json D:\evaluation\images D:\evaluation\references.json --rounds 5
```

先预热一轮并检查授权标记、摘要和像素重叠；全无候选时拒绝出报告。随后每轮按摘要顺序逐图调用线上同款形状匹配函数 infer，计入无候选的调用。P50/P95 和吞吐仅计函数时间，不含读盘、建库、排队或网络。峰值内存为整个进程（含预热）的最大驻留集，非模型增量。轮数 1–100。可传 --hourly-cny 指定实例每小时人民币成本，估算满负载串行千次费用（时价 × 1000 ÷ 3600 ÷ 每秒调用数），未传则为 null。比对时保留机器型号、线程配置、报价来源和报告中的数据集、模型指纹；不外传评测图片。本命令不测试 GPU、结构分析或端到端接口。

逐张核对参考图的字色：浅底深字使用 `"ink": "dark"`（默认，旧清单版本摘要不变），深底浅字拓本使用 `"ink": "light"`。不按作品名称猜测，混合底色或字色不明的图片暂不纳入。清单仍登记原文件的 SHA-256，程序仅在内存中对浅字参考图先反色再缩放补白。字色标注纳入版本摘要；规范化后像素完全相同的异文件会被拒绝，不能将同一字形反色后用作独立测试样本。此选项只适用于离线参考库，不改变用户照片、馆藏原图或线上结构测量。

此离线命令仅通过该参数启用实验匹配器。以墨迹外框等比例居中，转成 32×32 墨量特征，按余弦相似度排序，每字取最高分，最多返回五个不同汉字。异常前景或没有达到阈值的候选时拒识。报告的 `score_kind=cosine_similarity` 表示候选中的 `confidence` 是相似度，**不是正确概率**。版本摘要绑定参考清单、标签和阈值。串行耗时不含参考库加载。离线运行不改变服务配置。几何夹具只验证算法流程，不作为真实书法识别成绩。

### 独立选阈值与留出测试

在受控目录准备两份与 labels.json 同格式的验证集与测试集、上述参考清单和图片目录。由负责人**在看测试成绩前**确定 policy.json。以下数值仅演示结构，不是推荐值或已验证的验收标准：

```json
{
  "thresholds": [0.5, 0.7, 0.9],
  "minimum_coverage": 0.6,
  "minimum_top5_when_shown": 0.9,
  "maximum_unknown_acceptance": 0.05
}
```

另备 groups.json：`{"groups":{"<图片 SHA-256>":["writer-01","work-03","batch-05"]}}`。为三组所有文件逐一填写稳定的匿名分组编号，不含姓名、路径。相同书写者、原作、拍摄批次或近重复图必须共享相应编号。程序拒绝缺项、多项、空组、重复文件或跨集合共享编号；无法发现漏标或错误分组，仍需人工复核。两份评测清单均需评测授权，参考清单仍需训练授权。

```powershell
uv run python -m calligraphy_ai.calibrate_recognition validation.json test.json references.json images policy.json groups.json
```

离线字形匹配还会在本次运行内核对归一化灰度画布：文件摘要不同但模型输入逐像素相同（例如换用另一种 PNG 压缩级别）时，拒绝评分。查重覆盖参考、验证和实际读取的测试样本，不把画布或指纹写入报告。它不能识别所有重新拍摄、裁切或有损压缩的近重复图，仍需上述来源分组和复核。仅对已有预测评分时不读取图像，也不做像素查重。

命令从零阈值计算验证曲线，忽略参考清单原阈值。覆盖率为显示候选的样本占比；条件命中率为显示候选时真字仍在阈值过滤后的前五项中的比例。两个下限同时满足后优先选总命中数最多者，同分依次选误报更少、阈值更高者。没有合格阈值则不读取测试图片。选定后固定阈值，仅对留出集运行一次，报告包含两集指纹、验证曲线、选定阈值、模型版本、测试集分组指标和错误索引。未达标退出 1，输入无效退出 2。测试失败后不得反复用同一测试集调参；新实验需重新预留独立样本。通过不等于上线批准，工具不会修改配置或启用线上识别。

库外字单独验收：按参考清单中实际存在的字符精确匹配，不合并异体。每个阈值的 unknown_total 是库外样本数，unknown_shown 是其中仍返回候选的数量，unknown_acceptance 为两者之比；分母为零时为 null。整体 coverage 分母仍包含库外样本，设计评测时须预先约定库内外比例。示例上限 0.05 仅示意，不能当作验收依据。开启该限制后，验证集和独立测试集都必须有经复核的库外样本且误报率不超过上限，范围为 [0, 1)。未指定上限仍可离线探索，但旧报告、未指定上限或缺失库外证据的报告不能用于试用。需按原作和书写者独立分组，包含形近但不同的字，并人工确认样本量具有代表性。

### 受控试用：由 FastAPI 返回字形候选

默认不启用。仅在隔离的内部试用环境操作。先由负责人复核真实参考图的训练和推理许可、标签、来源隔离、验证及留出集表现与拒识率。只有报告为 TEST_MET_POLICY、选定阈值大于零且试用范围和有效期另获批准后才可配置。摘要核对不等于授权或审批，不能用合成样本报告开通真实试用。

1. 在仓库外创建服务只读目录，放入原始校准输出 report.json（UTF-8）、对应 references.json 和 images/ 下以摘要命名的参考图。不要挂载验证集、测试集照片或身份资料。限制报告访问，报告含错误样本索引。
2. 设置 AI_TRIAL_DIRECTORY 为目录绝对路径。由有权限的部署者独立设置 AI_TRIAL_APPROVAL，格式为 `{"report_sha256":"审核的报告原始字节的64位小写SHA-256","expires_at":0}`。将 0 替换为批准截止的 Unix 秒数，不晚于最早许可到期时间。不要由服务根据目录自动生成审批配置。
3. 重启服务。启动时校验报告摘要、策略、测试集标识、选定阈值、模型版本、参考图摘要和授权声明。仅载入参考特征；用户图片不写入去重索引。通过现有 /v1/glyph-recognition 接口验证候选与人工确认，confidence 仅为余弦相似度。未配置、校验不通过、无候选或到期时走 DEGRADED。配置不通过会记录不含路径或图片的警告。
4. 撤销授权时立即移除配置并重启全部实例，确认返回手动模式。运行中仅检查有效期，不热更新图档、报告或许可。不可将试用结果当作生产模型验收。

### 比较两个识别版本

在同一获授权固定集上分别导出两版预测，运行：

```powershell
uv run python -m calligraphy_ai.compare_recognition labels.json baseline.json candidate.json
```

按图片摘要配对，分别统计整体和每个匿名 cohort 的覆盖率、Top-1/3/5、新增命中数及丢失命中数。无候选也进入分母。任何分组的任何指标净下降都标记 REGRESSION，即使总命中率上升。缺少可比较预测（NO_BASELINE、NO_PREDICTIONS、INCOMPLETE_COHORT）或退步退出 1；同版本、固定集不匹配、重复或缺行等输入错误退出 2。退出 0 仅代表 REVIEW_REQUIRED，仍须复核样本量、关键人群是否齐全及错误案例，不能据此自动切换模型。报告仅含聚合结果、版本和固定集指纹，不含字图、真值或单张图片摘要。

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

结构链路使用 `glyph-normalization-v1` 将输入按原宽高比放入 512×512 白底画布，只返回变换参数，不覆盖或生成原图副本；`structure-measurement-v3` 输出外框、高宽比、重心、四象限空间分布、置信度与异常状态。比较结果固定携带归一化、测量、规则和模型版本，低置信度时停止给出动作建议。由于尚无经书法专家验证的字符规则，部件比例和主方向明确返回 `UNAVAILABLE_NO_VALIDATED_CHARACTER_RULE`，不生成伪专业结论。

v3 在排除画布补白后检查原图四边。至少三边各有 80% 或更多像素落入深色前景时，标记 `DARK_BORDER`，置信度归零，不给动作建议。此规则只用于保守降级，不能据此判断作品一定是拓本，也无法排除所有带白边的深底图。先升级 API，再升级 AI 服务；保留 v2 回调兼容与历史记录，不混用两版结果计算前后变化。旧结果不自动重算，真实拓本仍需单独评测。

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
