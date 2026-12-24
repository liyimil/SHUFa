import assert from "node:assert/strict";
import { test } from "node:test";
import { pickArtwork } from "../src/artwork-picker.js";

const cancelled = { canceled: true, assets: null } as const;
const picker = {
  requestCameraPermissionsAsync: async () => ({
    granted: true,
    canAskAgain: true,
  }),
  launchCameraAsync: async () => cancelled,
  launchImageLibraryAsync: async () => cancelled,
};

test("camera permission denial distinguishes retry from system settings", async () => {
  for (const canAskAgain of [true, false]) {
    let launched = false;
    const outcome = await pickArtwork("camera", {
      ...picker,
      requestCameraPermissionsAsync: async () => ({
        granted: false,
        canAskAgain,
      }),
      launchCameraAsync: async () => {
        launched = true;
        return cancelled;
      },
    });
    assert.equal(outcome, canAskAgain ? "denied" : "settings");
    assert.equal(launched, false);
  }
});

test("library selection needs no camera permissions and preserves cancellation", async () => {
  assert.equal(
    await pickArtwork("library", {
      ...picker,
      requestCameraPermissionsAsync: async () => {
        throw new Error("unexpected camera request");
      },
    }),
    cancelled,
  );
  assert.equal(await pickArtwork("camera", picker), cancelled);
});

test("native picker failures are recoverable and do not expose details", async () => {
  const unavailable = async () => {
    throw new Error("private native error");
  };
  for (const source of ["camera", "library"] as const) {
    assert.equal(
      await pickArtwork(source, {
        ...picker,
        launchCameraAsync: unavailable,
        launchImageLibraryAsync: unavailable,
      }),
      "unavailable",
    );
  }
});
