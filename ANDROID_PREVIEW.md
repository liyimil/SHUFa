# 墨习 · 安卓体验指南

## 安装

本机 [112 版安卓 APK](build/android-preview/52778866118/calligraphy-preview.apk) 来自 [Android preview 52778866118](https://github.com/liyimil/SHUFa/actions/runs/52778866118)，对应提交 27bccbf，81,021,161 字节。远端构建产物仅短期保留。

建议先从首页点「同字对照」，在「宋理宗 · 草书」下方点「临写」，写完点「记一次练习」，再去「我的」点「再练」。也可从首页打开梁启超对联，点框中的「永」进入字库。重开后首页可继续上一次的临写。

[首页](build/android-preview/52778866118/emulator-home.png) · [同字对照](build/android-preview/52778866118/draft-water.png) · [重启后继续临写](build/android-preview/52778866118/draft-grid-restored.png) · [我的和版本号](build/android-preview/52778866118/draft-version.png)

1. 将 APK 通过 USB 文件传输复制到手机的 Download 文件夹。无需安装 Expo Go，也无需开启 USB 调试。
2. 在文件管理器中打开 APK，核对来源后按系统提示安装。若系统提示签名冲突，先停下，不要卸载已有版本，卸载会丢失本地记录。预览包不保证跨版本原地升级。
3. 打开「书法学习」，首页标题是「墨习」。在「我的 → 全部记录」底部核对「离线预览版 · 112」，系统版本为 0.1.112。若只看到拍照工具，请先确认是否打开了旧版。

上述 APK 的 SHA-256 已与构建清单核对：25848e55d39ff6122f0ad6fc06f02b360654955a10398b1a3dd1de9051faaae2。

## 先试一次不拍照的练习

也可在首页粘贴「山水云月」，点「查字」后逐字切换。短句解析通过代码测试，真机输入法和粘贴仍待验证。若[空输入](build/android-preview/52778866118/draft-empty-search.png)，可直接从下方选字。

从「字库」点「山」，比较两种字体，点「收藏」和「选作范字」。选米字格或田字格，拿纸笔写一遍，点「记一次练习」。关闭后重新打开，到「我的」查看收藏和记录。两种写法是开源字体示范，不是古代碑帖原迹。

## 可选：用照片找范字

识字仍是实验功能。112 版在 Android 35 模拟器上，对带留白的馆藏局部 [梁启超「永」](build/android-preview/52778866118/draft-ocr-liang2.png)、[文徵明「水」](build/android-preview/52778866118/draft-ocr-wen.png)、[宋理宗「水」](build/android-preview/52778866118/draft-ocr-song.png) 均通过本机字形匹配找到对应原帖，并非模型直接识出。点选后[相似原帖优先显示](build/android-preview/52778866118/draft-matched-song.png)，仍可选其他写法。输入框里保留的是原选字，不是识别结果。这三个样本不能用于估计真实手写识别率。

先选「永」临写，再点「习字 → 拍字对比」。选入一张浅色纸上写的「水」，裁切并保留四周纸面。点「本机识字或更换范字 → 本机识字 · 仅供参考」，对照上方草稿缩略图与当前范字。模型不会自动改字，点候选才会查字；如未识别或识别错误，可在输入框直接改成「水」。选文徵明或宋理宗，再点「对照『水』」。此操作只更换草稿范字，不修改今日练习。

「本机测量」用墨迹外框宽高比作比较，不判断笔顺或优劣。弹窗中先核对同字和裁切范围，避免阴影与纸框。两幅同字作品分别保存后，到「我的 → 我的作品 → 放大对比」切换。

## 验证记录

按 [安卓真机验收表](ANDROID_DEVICE.md) 逐项记录实际设备结果。112 版使用测试签名，构建时 APK v2 验签通过，不是正式发布包。下列结果都来自模拟器。

- 112 版还验证了[从历史再练](build/android-preview/52778866118/draft-practice-again.png)、[取消收藏后重启保留记录](build/android-preview/52778866118/draft-unfavorite-restored.png)、田字格恢复、原帖返回定位、测量前核对同字和[点选识字候选后的原帖观察提示](build/android-preview/52778866118/draft-ocr-prompts.png)。这些提示根据所选原帖编写，不是 AI 对照片的评语。

- 27bccbf 在 Android 35 模拟器中开启飞行模式并关闭 Wi-Fi，测试前后均核对状态。通过启动、书家筛选、同字对照、选字、放大、收藏、方格宽高、临写记录、重启恢复、拒绝相机权限、相册裁切、双图对比、作品保存和删除测试。还通过双图切换保持 150% 放大、重启保留所选宋理宗「水」、无法测量时不给建议。
- 本机识字：马善政体生成的「水」得到正确候选，原选「永」未被覆盖。点选后与文徵明「水」对比，测得宽高比 0.99 与 0.98。红蓝合成图没有产生候选。见 [识字截图](build/android-preview/52778866118/draft-ocr-water.png)、[测量截图](build/android-preview/52778866118/draft-measured-water.png)。合成测试不代表真实手写识别或教学质量。
- 截图在同一构建目录的 emulator-home.png、draft-water.png、draft-offline-author.png、draft-library.png、draft-practice.png、draft-profile.png。文徵明长卷自动定位「天」的红框见 draft-wen-tian.png，重启后继续练习见 draft-resume-home.png。
- 同目录 preview-permissions.txt 未声明联网、录音、悬浮窗权限。外部馆藏页由浏览器打开，需联网。对比截图见 draft-review-current.png、draft-review-zoom.png、draft-reference-restored.png。
- 安卓真机尚未验收。请记录机型、安卓版本和安装包编号，分别测试首次启动、飞行模式下查字和重启、拒绝相机权限后相册选图、保存两幅同字作品、对照复习、删除其中一幅并确认相册原图仍在。使用自有练习图片即可，不需要提交照片。
