#!/usr/bin/env bash
# Only run on a disposable hosted runner, never against a connected phone.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${PREVIEW_RUNNER:-}" == github-hosted ]] || exit 2
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
image='system-images;android-35;google_apis;x86_64'
sudo chgrp "$(id -g)" /dev/kvm
sudo chmod g+rw /dev/kvm
sdkmanager "emulator" "$image"
export ANDROID_USER_HOME="$RUNNER_TEMP/calligraphy-android"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
avdmanager create avd -n calligraphySmoke -k "$image" --device pixel_6 <<< no
avdmanager list avd
test -s "$ANDROID_AVD_HOME/calligraphySmoke.ini"
"$ANDROID_HOME/emulator/emulator" -list-avds | grep -Fx calligraphySmoke
"$ANDROID_HOME/emulator/emulator" -avd calligraphySmoke -port 5554 \
  -no-window -no-snapshot -no-audio -no-boot-anim -gpu swiftshader_indirect &
emu=$!
trap 'kill "$emu" 2>/dev/null || true' EXIT
device() { adb -s emulator-5554 "$@"; }
for _ in {1..120}; do
  kill -0 "$emu"
  if [[ "$(device shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" == 1 ]]; then
    break
  fi
  sleep 2
done
[[ "$(device shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
device shell input keyevent KEYCODE_WAKEUP
device shell wm dismiss-keyguard
# Give both actions room even with large default fonts.
device shell wm density 360
if [[ "${1:-}" == catalog-fixture ]]; then
  [[ "$EXPO_PUBLIC_CATALOG_URL" == https://127.0.0.1:18443/api/v1 ]]
  device install apps/mobile/android/app/build/outputs/apk/release/app-release.apk
  device reverse tcp:18443 tcp:18443
  node scripts/android-catalog-fixture.mjs run
  exit 0
fi
if [[ "${1:-}" == upgrade-fixture ]]; then
  device install baseline/calligraphy-preview.apk
else
  device install calligraphy-preview.apk
fi
# Android shell input text cannot type CJK. Install a separate, permissionless
# clipboard fixture on this ephemeral emulator only, outside the release APK.
tools="$ANDROID_HOME/build-tools/36.0.0"
platform="$ANDROID_HOME/platforms/android-36/android.jar"
fixture=$(mktemp -d)
javac -source 8 -target 8 -encoding UTF-8 -bootclasspath "$platform" -d "$fixture" scripts/android-test-input/CopyPhrase.java
"$tools/d8" --min-api 28 --lib "$platform" --output "$fixture" "$fixture/local/moxi/testinput/CopyPhrase.class"
"$tools/aapt" package -M scripts/android-test-input/AndroidManifest.xml -I "$platform" -F "$fixture/input.apk"
zip -jq "$fixture/input.apk" "$fixture/classes.dex"
keytool -genkeypair -alias fixture -keyalg RSA -keystore "$fixture/test.jks" -storepass android -keypass android -dname CN=Fixture -validity 2
"$tools/apksigner" sign --ks "$fixture/test.jks" --ks-pass pass:android "$fixture/input.apk"
device install "$fixture/input.apk"
device shell cmd connectivity airplane-mode enable
device shell svc wifi disable
check_offline() {
  [[ "$(device shell settings get global airplane_mode_on | tr -d '\r')" == 1 ]] &&
    device shell cmd wifi status | grep -Ei 'wi-?fi is disabled'
}
for _ in {1..15}; do
  if check_offline; then break; fi
  sleep 1
done
check_offline
if [[ "${1:-}" == upgrade-fixture ]]; then
  node scripts/android-draft-smoke.mjs upgrade-fixture
  check_offline
  exit 0
fi
package=com.calligraphy.learning
device shell am start -W -S -n "$package/.MainActivity"
for _ in {1..12}; do
  if device shell uiautomator dump /sdcard/home.xml >/dev/null &&
     device exec-out cat /sdcard/home.xml > home.xml &&
     grep -Fq "package=\"$package\"" home.xml &&
     grep -Fq '输入一个汉字' home.xml &&
     grep -Fq '开始临摹' home.xml &&
     grep -Fq 'content-desc="首页"' home.xml &&
     grep -Fq 'content-desc="碑帖"' home.xml &&
     grep -Fq 'content-desc="查字页"' home.xml &&
     grep -Fq 'content-desc="习字"' home.xml &&
     grep -Fq 'content-desc="我的"' home.xml; then
    if grep -Eq '查看练习记录|我的收藏字帖' home.xml; then
      echo "Unexpected online controls" >&2
      exit 1
    fi
    device exec-out screencap -p > emulator-home.png
    test -s emulator-home.png
    node scripts/android-draft-smoke.mjs
    check_offline
    exit 0
  fi
  sleep 1
done
device logcat -d -t 120 AndroidRuntime:E ReactNativeJS:E '*:S'
echo "Offline home did not display study and lookup actions" >&2
exit 1
