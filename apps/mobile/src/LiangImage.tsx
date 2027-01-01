import { useState } from "react";
import { Image, Text, View } from "react-native";
import { museumBox, scrolls } from "./liang";
import left from "../assets/liang1.jpg";
import right from "../assets/liang2.jpg";
import wen from "../assets/wen.jpg";
import song from "../assets/song.jpg";
export const images = { 1: left, 2: right, 3: wen, 4: song };
export function LiangImage({
  sourceId,
  char,
  size,
  face = 2,
}: {
  face?: number;
  sourceId?: string;
  char: string;
  size: number;
}) {
  const box = museumBox(char, face, sourceId);
  const [failed, setFailed] = useState<number>();
  if (!box || failed === box.axis)
    return (
      <View
        pointerEvents="none"
        style={{
          width: size,
          height: size,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: "#f4eee3",
        }}
      >
        <Text style={{ color: "#625949", fontSize: 13, textAlign: "center" }}>
          {size < 150 ? "缺图" : "范字未能显示，请回查字页换一种写法。"}
        </Text>
      </View>
    );
  const source = scrolls[box.axis];
  const k = size / box.size;
  return (
    <View
      pointerEvents="none"
      style={{ width: size, height: size, overflow: "hidden" }}
    >
      <Image
        key={box.axis}
        onError={() => setFailed(box.axis)}
        source={images[box.axis]}
        resizeMode="stretch"
        style={{
          position: "absolute",
          left: -box.x * k,
          top: -box.y * k,
          width: source.width * k,
          height: source.height * k,
        }}
      />
    </View>
  );
}
