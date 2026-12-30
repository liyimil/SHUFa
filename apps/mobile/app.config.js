/* global module, process */
// Only standalone offline previews. Metro development and explicitly
// configured online builds still need network access.
module.exports = ({ config }) => {
  if (process.env.ANDROID_OFFLINE_PREVIEW !== "1") return config;
  if (process.env.EXPO_PUBLIC_API_BASE_URL?.trim()) {
    throw new Error("Offline preview must not configure an API endpoint");
  }
  const build = process.env.EXPO_PUBLIC_ANDROID_PREVIEW_NUMBER;
  if (build !== undefined && !/^[1-9]\d{0,7}$/.test(build)) {
    throw new Error("Invalid Android preview number");
  }
  return {
    ...config,
    ...(build && { version: "0.1." + build }),
    android: {
      ...config.android,
      ...(build && { versionCode: Number(build) }),
      blockedPermissions: [
        ...(config.android?.blockedPermissions ?? []),
        "android.permission.INTERNET",
        "android.permission.RECORD_AUDIO",
        "android.permission.SYSTEM_ALERT_WINDOW",
      ],
    },
  };
};
