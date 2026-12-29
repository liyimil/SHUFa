import { Image, View } from "react-native";
import { museumBox, scrolls } from "./liang";
import left from "../assets/liang1.jpg";
import right from "../assets/liang2.jpg";
import wen from "../assets/wen.jpg";
import song from "../assets/song.jpg";
export const images = { 1: left, 2: right, 3: wen, 4: song };
export function LiangImage({
  char,
  size,
  face = 2,
}: {
  face?: number;
  char: string;
  size: number;
}) {
  const box = museumBox(char, face);
  if (!box) return null;
  const source = scrolls[box.axis];
  const k = size / box.size;
  return (
    <View
      pointerEvents="none"
      style={{ width: size, height: size, overflow: "hidden" }}
    >
      <Image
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
