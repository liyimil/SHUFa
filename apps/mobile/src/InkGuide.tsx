import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { decode } from "jpeg-js";
import { compareInk, inkRatio } from "./ink";

export async function readInkPixels(uri: string) {
  const context = ImageManipulator.manipulate(uri).resize({
    width: 128,
    height: 128,
  });
  try {
    const result = await context.renderAsync();
    try {
      const temp = new File(
        (await result.saveAsync({ format: SaveFormat.JPEG, compress: 0.94 }))
          .uri,
      );
      try {
        const image = decode(await temp.bytes(), {
          useTArray: true,
          formatAsRGBA: false,
          maxResolutionInMP: 1,
          maxMemoryUsageInMB: 8,
        });
        return image.data;
      } finally {
        if (temp.exists) temp.delete();
      }
    } finally {
      result.release();
    }
  } finally {
    context.release();
  }
}
export function InkGuide({
  uri,
  model,
  character,
  source,
}: {
  uri: string;
  model: number;
  character: string;
  source: string;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run() {
    setBusy(true);
    try {
      setMessage(compareInk(inkRatio(await readInkPixels(uri), 128), model));
    } catch {
      setMessage("本机无法读取墨迹，可继续手动对照。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        style={{ backgroundColor: "#eee7da", borderRadius: 10, padding: 14 }}
        onPress={() => {
          setMessage("");
          Alert.alert(
            `照片里是「${character}」吗？`,
            `将与${source}的「${character}」比较宽高。请确认照片中只有这一个字，笔画完整、四周留白。`,
            [
              { text: "先手动对照", style: "cancel" },
              { text: "是同一个字", onPress: run },
            ],
          );
        }}
      >
        <Text style={{ color: "#252f2a", textAlign: "center", fontSize: 16 }}>
          {busy ? "正在测量…" : "本机测量 · 对照原帖宽高"}
        </Text>
      </Pressable>
      <Text style={{ color: "#625949", lineHeight: 22 }}>
        {message || "请先确认是同一个字。只测量墨迹外框，不识字、不上传。"}
      </Text>
    </View>
  );
}
