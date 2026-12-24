import type { ImagePickerResult } from "expo-image-picker";

interface Picker {
  requestCameraPermissionsAsync(): Promise<{
    granted: boolean;
    canAskAgain: boolean;
  }>;
  launchCameraAsync(options: PickerOptions): Promise<ImagePickerResult>;
  launchImageLibraryAsync(options: PickerOptions): Promise<ImagePickerResult>;
}

interface PickerOptions {
  allowsEditing: false;
  mediaTypes: ["images"];
  quality: 1;
}

export async function pickArtwork(
  source: "camera" | "library",
  picker: Picker,
) {
  const options: PickerOptions = {
    allowsEditing: false,
    mediaTypes: ["images"],
    quality: 1,
  };
  try {
    if (source === "camera") {
      const permission = await picker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return permission.canAskAgain ? "denied" : "settings";
      }
      return await picker.launchCameraAsync(options);
    }
    return await picker.launchImageLibraryAsync(options);
  } catch {
    return "unavailable";
  }
}
