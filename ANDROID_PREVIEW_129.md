# 墨习 0.1.129 · 安卓离线体验版

这是第三阶段中途体验包，非正式发布版。已通过 Android 35 模拟器离线测试，未在 vivo S15 上验证从 119 升级。联网目录和新增待审原帖不在此包。无需账号、Expo Go 或电脑服务。

## 安装与数据保护

解压后将 `build/android-preview/53080448403/calligraphy-preview.apk` 复制到手机，在文件管理器打开安装。已装旧版时只选更新。遇到签名不一致、要求卸载或清数据，请取消，保留原 App。安装后在「我的」底部确认显示“离线预览版 · 129”，检查旧收藏、练习和作品。不要为测试替换现有草稿。需要 ADB 时只读核验可用：

```powershell
./scripts/check-android-device.ps1 -Apk build/android-preview/53080448403/calligraphy-preview.apk
```

## 先试三件事

1. 没带笔：在「碑帖」打开梁启超《对联书法》，点「全屏看帖」，点「永」，收藏或加入字单。去「我的」确认，没有新增练习次数。
2. 比较写法：首页查「水」，点「并排放大」，拖动或缩放。关闭大图，选宋理宗的「临写」。练完再按「记一次练习」，在「我的 → 练习日历」查当天记录。
3. 次日续练：重开 App 可继续上次选字，今天的字也能单独更换或跳过。拍字对比是可选功能，拒绝相机仍可看帖。拍字测试用的是馆藏同源样本，不能据此推断真实手写识别率。

当前内置 3 件原帖、19 个字位、18 个不同字。可比较两位书家的只有「水」。开源字体和仅有释文的作品不计为原帖。此版不具备互联网权限，馆藏外链由外部浏览器处理。

首次安装可直接试「水」或跳过引导。进入「我的」可在记录下标记重点复习；次日优先推荐该范字。当天练过的不重复推荐。旧用户不会弹出首次引导。

## 模拟器截图

窄屏大字：[首页](docs/android-129/draft-compact-home.png) · [两家水](docs/android-129/draft-compact-water.png)。320 dp、1.35 倍字号下输入框提示末尾截断，不影响输入。全屏看「永」后回到桌面，再打开应用：[恢复画面](docs/android-129/draft-scroll-restored.png)。这是进程仍在时的恢复，不等同于系统杀进程。

首页与续练：[首页](docs/android-129/emulator-home.png) · [恢复今日任务](docs/android-129/draft-daily-restored.png) · [重启续练](docs/android-129/draft-resume-home.png) · [保留格线](docs/android-129/draft-grid-restored.png)

看帖与定位：[碑帖](docs/android-129/draft-gallery.png) · [组合筛选](docs/android-129/draft-gallery-filtered.png) · [放大](docs/android-129/draft-scroll-zoom.png) · [定位永](docs/android-129/draft-scroll-focus.png) · [返回册页](docs/android-129/draft-song-return.png) · [原帖返回](docs/android-129/draft-source-restored.png) · [文徵明天](docs/android-129/draft-wen-tian.png)

查字：[空输入](docs/android-129/draft-empty-search.png) · [字库](docs/android-129/draft-library.png) · [短句选水](docs/android-129/draft-phrase-water.png) · [返回短句](docs/android-129/draft-phrase-return.png) · [未收录](docs/android-129/draft-rare-search.png) · [离开前](docs/android-129/draft-lookup-before.png) · [返回后](docs/android-129/draft-lookup-restored.png)

对照与临写：[两家水](docs/android-129/draft-water.png) · [同步放大](docs/android-129/draft-water-pair-zoom.png) · [选定宋理宗](docs/android-129/draft-song-practice.png) · [方形画布](docs/android-129/draft-song-square.png) · [字单](docs/android-129/draft-practice-list.png) · [再练](docs/android-129/draft-practice-again.png)

我的：[练习日历](docs/android-129/draft-calendar.png) · [取消收藏后重启](docs/android-129/draft-unfavorite-restored.png) · [版本及缓存](docs/android-129/draft-version.png) · [作品集](docs/android-129/draft-album.png) · [放大作品](docs/android-129/draft-review-zoom.png)

拍字辅助：[拒绝相机](docs/android-129/draft-camera-denied.png) · [识字说明](docs/android-129/draft-ocr-prompts.png) · [水字候选](docs/android-129/draft-ocr-water.png) · [几何测量](docs/android-129/draft-measured-water.png) · [梁启超](docs/android-129/draft-ocr-liang2.png) · [宋理宗](docs/android-129/draft-ocr-song.png) · [文徵明](docs/android-129/draft-ocr-wen.png) · [匹配原帖](docs/android-129/draft-matched-song.png) · [带白边](docs/android-129/draft-ocr-song-white.png) · [白边匹配](docs/android-129/draft-matched-song-white.png)

## 构建依据

[GitHub Actions 129](https://github.com/liyimil/SHUFa/actions/runs/53080448403) · 提交 `147429d98f8c042817e58b5a9b2a1ef9c0a8e64c` · 包名 `com.calligraphy.learning` · 81,110,437 字节。签名为 Android Debug v2，仅供体验，与 119 证书摘要一致。含相机权限，不含联网、录音、悬浮窗权限。完整权限与签名报告在 APK 同目录。

APK SHA-256：`633c3f31cd07563e0dd91f9de6ad1beba31fccdb09c54d41e398d99eb14fc680`。
