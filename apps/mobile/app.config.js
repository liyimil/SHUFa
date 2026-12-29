/* global module, process */
// Only standalone offline previews. Metro development and explicitly
// configured online builds still need network access.
module.exports = ({ config }) => {
  if (process.env.ANDROID_OFFLINE_PREVIEW !== "1") return config;
  if (process.env.EXPO_PUBLIC_API_BASE_URL?.trim()) {
    throw new Error("Offline preview must not configure an API endpoint");
  }
  return {
    ...config,
    android: {
      ...config.android,
      blockedPermissions: [
        ...(config.android?.blockedPermissions ?? []),
        "android.permission.INTERNET",
        "android.permission.RECORD_AUDIO",
        "android.permission.SYSTEM_ALERT_WINDOW",
      ],
    },
  };
};
