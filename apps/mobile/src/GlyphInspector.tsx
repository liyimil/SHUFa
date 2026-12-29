import { useRef, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  beginComparisonGesture,
  defaultComparisonTransform,
  type GestureSnapshot,
} from "./comparison-transform";
import { inspectTransform } from "./inspect-transform";
import { families, fonts, type Sample, type Entry } from "./study";
import { LiangImage } from "./LiangImage";

export function GlyphInspector({
  sample,
  close,
  photos,
}: {
  sample: Sample;
  close: () => void;
  photos?: { item: Entry; uri: string; label: string }[];
}) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const photo = photos?.[index];
  const target = photo ? "作品" : "示范字";
  const { width, height } = useWindowDimensions();
  const size = Math.max(80, Math.min(width - 32, height - (photo ? 356 : 280)));
  const [pose, setPose] = useState(defaultComparisonTransform);
  const live = useRef(pose);
  const start = useRef<GestureSnapshot | null>(null);
  function change(next: typeof pose) {
    live.current = next;
    setPose(next);
  }
  function gesture(event: GestureResponderEvent, begin = false) {
    const points = event.nativeEvent.touches.map((t) => ({
      x: t.locationX - size / 2,
      y: t.locationY - size / 2,
    }));
    const next =
      !begin && start.current
        ? inspectTransform(start.current, points, size)
        : null;
    if (next) change(next);
    else start.current = beginComparisonGesture(live.current, points);
  }
  function zoom(factor: number) {
    const origin = beginComparisonGesture(live.current, [
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ]);
    if (origin) {
      const next = inspectTransform(
        origin,
        [
          { x: -factor, y: 0 },
          { x: factor, y: 0 },
        ],
        size,
      );
      if (next) change(next);
    }
  }
  return (
    <Modal visible onRequestClose={close} animationType="fade">
      <SafeAreaProvider>
        <SafeAreaView
          style={{
            flex: 1,
            backgroundColor: "#f8f5ee",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
          }}
        >
          <Text style={{ fontSize: 19, color: "#252f2a" }}>
            {fonts[photo?.item.face ?? sample.face]} · {sample.char}
          </Text>
          {photo && (
            <View style={{ flexDirection: "row", gap: 12 }}>
              {photos?.map((p, i) => (
                <Pressable
                  key={p.uri}
                  accessibilityRole="button"
                  accessibilityState={{ selected: index === i }}
                  onPress={() => setIndex(i)}
                  style={{
                    backgroundColor: index === i ? "#a23624" : "#eee7da",
                    borderRadius: 10,
                    padding: 14,
                  }}
                >
                  <Text style={{ color: index === i ? "white" : "#252f2a" }}>
                    {p.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <View
            style={{
              width: size,
              height: size,
              overflow: "hidden",
              backgroundColor: "#fffdf8",
              alignItems: "center",
              justifyContent: "center",
            }}
            accessibilityLabel={target + "放大画布"}
            onStartShouldSetResponder={() => true}
            onResponderGrant={(event) => gesture(event, true)}
            onResponderMove={(event) => gesture(event)}
            onResponderRelease={() => {
              start.current = null;
            }}
            onResponderTerminate={() => {
              start.current = null;
            }}
          >
            {photo ? (
              failed.includes(photo.uri) ? (
                <Text>本机图片已丢失或损坏</Text>
              ) : (
                <View pointerEvents="none">
                  <Image
                    key={photo.uri}
                    resizeMode="contain"
                    source={{ uri: photo.uri }}
                    onError={() => setFailed((prev) => [...prev, photo.uri])}
                    style={{
                      width: size,
                      height: size,
                      transform: [
                        { translateX: pose.translateX },
                        { translateY: pose.translateY },
                        { scale: pose.scale },
                      ],
                    }}
                  />
                </View>
              )
            ) : sample.face >= 2 ? (
              <View
                pointerEvents="none"
                style={{
                  transform: [
                    { translateX: pose.translateX },
                    { translateY: pose.translateY },
                    { scale: pose.scale },
                  ],
                }}
              >
                <LiangImage face={sample.face} char={sample.char} size={size} />
              </View>
            ) : (
              <Text
                pointerEvents="none"
                allowFontScaling={false}
                style={{
                  color: "#252f2a",
                  fontFamily: families[sample.face],
                  fontSize: size * 0.83,
                  lineHeight: size,
                  includeFontPadding: false,
                  transform: [
                    { translateX: pose.translateX },
                    { translateY: pose.translateY },
                    { scale: pose.scale },
                  ],
                }}
              >
                {sample.char}
              </Text>
            )}
          </View>
          <Text style={{ color: "#625949" }}>双指缩放，放大后拖动查看细节</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"缩小" + target}
              onPress={() => zoom(1 / 1.5)}
              style={{ padding: 14 }}
            >
              <Text style={{ fontSize: 22 }}>−</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => change(defaultComparisonTransform)}
              style={{ padding: 14 }}
            >
              <Text style={{ color: "#a23624", fontSize: 16 }}>
                {Math.round(pose.scale * 100)}% · 复位
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"放大" + target}
              onPress={() => zoom(1.5)}
              style={{ padding: 14 }}
            >
              <Text style={{ fontSize: 22 }}>＋</Text>
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={close}
            style={{ padding: 14 }}
          >
            <Text style={{ fontSize: 17, color: "#252f2a" }}>关闭大图</Text>
          </Pressable>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
