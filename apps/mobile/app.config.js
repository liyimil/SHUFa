/* global module, process */
// Only standalone offline previews. Metro development and explicitly
// configured online builds still need network access.
module.exports = ({ config }) => {
  const catalog = process.env.EXPO_PUBLIC_CATALOG_URL?.trim();
  if (catalog) {
    if (
      process.env.ANDROID_OFFLINE_PREVIEW === "1" ||
      process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ||
      !/^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?\/api\/v1\/?$/.test(catalog)
    ) {
      throw new Error(
        "Read-only catalog needs a dedicated HTTPS build without the upload API",
      );
    }
  }
  if (!catalog && process.env.ANDROID_OFFLINE_PREVIEW !== "1") return config;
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
        ...(catalog ? [] : ["android.permission.INTERNET"]),
        "android.permission.RECORD_AUDIO",
        "android.permission.SYSTEM_ALERT_WINDOW",
      ],
    },
  };
};
