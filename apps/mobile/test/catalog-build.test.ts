import { it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

function build(env: Record<string, string>) {
  const result = execFileSync(
    process.execPath,
    [
      "-e",
      'console.log(JSON.stringify(require("./app.config.js")({config:require("./app.json").expo})))',
    ],
    {
      env: {
        ...process.env,
        EXPO_PUBLIC_API_BASE_URL: "",
        EXPO_PUBLIC_CATALOG_URL: "",
        ANDROID_OFFLINE_PREVIEW: "",
        EXPO_PUBLIC_ANDROID_PREVIEW_NUMBER: "132",
        ...env,
      },
      stdio: "pipe",
      encoding: "utf8",
    },
  );
  return JSON.parse(result).android;
}
it("keeps the offline build separate from an explicitly configured read-only directory", () => {
  const online = {
    EXPO_PUBLIC_CATALOG_URL: "https://catalog.example.test/api/v1",
  };
  const offline = { ANDROID_OFFLINE_PREVIEW: "1" };
  const connected = build(online);
  assert.equal(connected.versionCode, 132);
  assert.equal(connected.allowBackup, false);
  assert.deepEqual(connected.blockedPermissions, [
    "android.permission.RECORD_AUDIO",
    "android.permission.SYSTEM_ALERT_WINDOW",
  ]);
  assert.ok(
    build(offline).blockedPermissions.includes("android.permission.INTERNET"),
  );
  assert.throws(() => build({ ...online, ...offline }));
  assert.throws(() =>
    build({
      ...online,
      EXPO_PUBLIC_API_BASE_URL: "https://example.test/api/v1",
    }),
  );
  assert.throws(() =>
    build({ EXPO_PUBLIC_CATALOG_URL: "http://example.test/api/v1" }),
  );
});
