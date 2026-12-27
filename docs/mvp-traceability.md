# M0-09 · MVP 验收追踪

按 [PRD §14](../AI辅助书法学习产品需求文档-PRD.md) 原序列出全部 20 项。任务编号对应[执行清单](../TASK_CHECKLIST.md)。代码和回归入口均相对 apps/；测试可能只覆盖部分逻辑，最后一列是必须另行执行的验收用例，未附实测证据均视为待验。U 用户端，W 公开页，A 运营端，Q 质量底线。

| 编号 | 需求                                             | 任务                          | 代码入口                                     | 回归入口                                    | 验收动作与判据                                                                             |
| ---- | ------------------------------------------------ | ----------------------------- | -------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| U1   | 用户能拍摄或上传一个毛笔楷书单字。               | M6-05 M6-07 M6-08             | `mobile/src/artwork-picker.ts`               | `mobile/test/artwork-picker.test.ts`        | 两端真机先拒绝权限再授权，分别实拍与选图，旋转框选后断网续传，核对仅一张作品。             |
| U2   | 系统能返回候选文字，用户可确认或修改。           | M6-11 M6-13 M6-16             | `api/src/analysis/recognition.ts`            | `ai-service/tests/test_recognition.py`      | 用授权盲测样本核对候选与手改结果；模拟超时仍能输入。缺真实模型评测。                       |
| U3   | 覆盖范围内的字能返回来源可追溯的名家范字。       | M3-14 M4-13 M6-14             | `api/src/catalog/catalog.service.ts`         | `api/test/catalog.repository.test.ts`       | 按双人复核清单逐字查回原帖，覆盖外查字不得冒充命中。缺正式种子库。                         |
| U4   | 用户能按书家、碑帖筛选并查看范字详情。           | M3-15 M3-17 M6-15             | `mobile/src/App.tsx`                         | `api/test/catalog.service.test.ts`          | 交叉筛选书家和碑帖，打开详情核对版本与原图位置；清空筛选恢复。                             |
| U5   | 用户能选择范字进行并排和叠加对比。               | M7-02 M7-03 M7-04 M7-06       | `mobile/src/comparison-transform.ts`         | `mobile/test/comparison-transform.test.ts`  | 真机切换并排和叠加，移动旋转调透明度再复位，换参照不串图。                                 |
| U6   | 系统能生成不超过三条、包含动作指引的结构建议。   | M7-13 M7-14 M7-16 M7-18       | `ai-service/src/calligraphy_ai/structure.py` | `ai-service/tests/test_structure.py`        | 逐条回查测量依据和下一遍动作，最多三条；同路径更新后重算，重试不得清掉新结果。缺教师抽检。 |
| U7   | 用户能再次上传同字并保存前后练习记录。           | M7-19 M7-20 M7-21 M8-01       | `mobile/src/history-comparison.ts`           | `mobile/test/history-comparison.test.ts`    | 连续写同字两遍，重复保存再重启，核对时间、顺序、同一会话及前后对照。                       |
| U8   | 用户能收藏范字并分享练习结果。                   | M8-04 M8-05 M8-06 M8-07       | `api/src/practice/practice.service.ts`       | `api/test/favorites.repository.test.ts`     | 收藏分组重排后重新登录，主动分享并核对卡片只含选定内容。分享另验 W3。                      |
| W1   | 用户能通过固定链接访问公开单字页。               | M5-02 M5-05                   | `web/app/characters/[character]/page.tsx`    | `web/e2e/public-web.e2e.ts`                 | 无登录直接打开中文固定链接、刷新并从外部再次访问，核对同一单字。                           |
| W2   | 用户能输入文字查看部分名家写法。                 | M5-01 M5-03 M5-07             | `web/app/page.tsx`                           | `web/test/catalog.test.ts`                  | 输入有结果与无结果的字，检查列表、筛选及空状态；用正式库复测。                             |
| W3   | 分享页无需登录即可查看，用户取消分享后链接失效。 | M8-08 M8-09                   | `web/app/shares/[token]/page.tsx`            | `web/test/share.test.ts`                    | 匿名访问后由本人撤销，从不同网络重开旧链接及图片，检查 CDN 不再返回作品。                  |
| W4   | 页面清楚展示作品来源和内容类型。                 | M5-04 M9-14                   | `web/app/glyphs/[glyphId]/page.tsx`          | `web/e2e/public-web.e2e.ts`                 | 对照授权原件逐页核对类型、版本、出处、署名和清晰度限制。                                   |
| A1   | 运营人员能录入书家、作品、版本和来源信息。       | M4-02 M4-03 M4-04             | `admin/app/page.tsx`                         | `api/test/content-admin.service.test.ts`    | 运营账号新建书家、作品和两个版本，重新打开核对来源与权利范围。                             |
| A2   | 运营人员能从原图切分、标注和审核单字。           | M4-05 M4-06 M4-07 M4-08 M4-09 | `admin/app/page.tsx`                         | `admin/test/source-box.test.ts`             | 对授权原图预切分后人工改框、标注，另一人驳回再审核；回看裁图。                             |
| A3   | 每个发布范字均可追溯到原图位置和审核记录。       | M3-08 M4-10 M4-13             | `api/src/admin/content-admin.service.ts`     | `api/test/content-admin.repository.test.ts` | 从每个已发布 ID 反查原图框、版本与审核人，缺一项不得放行。                                 |
| A4   | 运营人员能处理识别、内容和建议反馈。             | M4-11 M7-17 M8-11             | `api/src/feedback/feedback.service.ts`       | `api/test/feedback.repository.test.ts`      | 分别提交识别、内容和建议问题，运营逐一处理，核对状态与关联对象。                           |
| Q1   | 不虚构名家写法或碑帖出处。                       | M3-06 M4-13 M9-08             | `api/src/catalog/catalog.service.ts`         | `api/test/catalog.repository.test.ts`       | 缺出处、授权过期、下架样本不得作为结果；正式库还需逐件复核。                               |
| Q2   | 不把 AI 生成字展示为名家原作。                   | M3-05 M3-07 M9-14             | `api/src/admin/content-admin.service.ts`     | `api/test/content-admin.service.test.ts`    | 用非原作尝试按原作发布，核查审核链及公开标签，人工确认无生成字混入。                       |
| Q3   | 不对无法可靠判断的用笔和审美问题输出确定性结论。 | M7-10 M7-15 M9-05             | `mobile/src/practice-review.ts`              | `mobile/test/practice-review.test.ts`       | 遮挡、低置信度样本不输出确定性判断；由教师盲审是否有用笔、审美断言。                       |
| Q4   | 不在未获授权的情况下公开用户作品。               | M3-13 M8-06 M9-09 M9-11       | `api/src/privacy/privacy.service.ts`         | `api/test/security-boundary.test.ts`        | 未分享时用匿名和其他账号读取作品均应失败；单独审计存储桶权限，撤销复测 W3。                |

## 验收证据

- U6、A4：[d7e1475 跨服务回归](https://github.com/liyimil/SHUFa/actions/runs/52041040307/job/160909576351) 使用合成图验证同路径替换隐藏旧建议、旧评分不建工单、重算后拒绝旧请求。不能证明建议专业质量。
- U1：[同版本 Android 构建](https://github.com/liyimil/SHUFa/actions/runs/52041040308) 已通过签名与包内容检查、Android 35 模拟器冷启动、裁切、草稿恢复与丢弃。U1–U8 仍需按 M9-04 保存联网真机证据。
- 每次验收追加编号、提交、环境与设备、脱敏样本编号、预期和实测、证据位置、复核人及日期；不提交原始用户作品或分享令牌。
- §12 独立门槛：M9-07 测识别至首屏范字 ≤5 秒、公开页 ≤3 秒；M9-04/06 验弱网与降级；M8-10、M9-11 至 M9-15 验删除、隐私、训练授权、版权和未成年人保护。M9-17 至 M9-20 的恢复、告警和回滚记录不能由本表替代。
