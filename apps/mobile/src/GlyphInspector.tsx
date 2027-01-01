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
  compareFace,
}: {
  sample: Sample;
  close: () => void;
  photos?: { item: Entry; uri: string; label: string }[];
  compareFace?: Sample["face"];
}) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const photo = photos?.[index];
  const pair: Sample | undefined =
    !photo && compareFace !== undefined
      ? { char: sample.char, face: compareFace }
      : undefined;
  const target = pair ? "对照原帖" : photo ? "作品" : "示范字";
  const { width, height } = useWindowDimensions();
  const size = Math.max(
    80,
    Math.min(
      pair ? (width - 40) / 2 : width - 32,
      height - (photo ? 356 : pair ? 310 : 280),
    ),
  );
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
            {pair ? "同字对照" : fonts[photo?.item.face ?? sample.face]} ·{" "}
            {sample.char}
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
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(pair ? [sample, pair] : [sample]).map((current, i) => (
              <View key={i} style={{ width: size, gap: 8 }}>
                {pair && (
                  <Text style={{ color: "#252f2a", textAlign: "center" }}>
                    {fonts[current.face]}
                  </Text>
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
                  accessibilityLabel={
                    pair
                      ? fonts[current.face] + "对照画布"
                      : target + "放大画布"
                  }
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
                          onError={() =>
                            setFailed((prev) => [...prev, photo.uri])
                          }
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
                  ) : current.face >= 2 ? (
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
                      <LiangImage
                        sourceId={current.sourceId}
                        face={current.face}
                        char={current.char}
                        size={size}
                      />
                    </View>
                  ) : (
                    <Text
                      pointerEvents="none"
                      allowFontScaling={false}
                      style={{
                        color: "#252f2a",
                        fontFamily: families[current.face],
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
                      {current.char}
                    </Text>
                  )}
                </View>
              </View>
            ))}
          </View>
          <Text style={{ color: "#625949" }}>
            {pair
              ? "在任一图上缩放或拖动，两图同步"
              : "双指缩放，放大后拖动查看细节"}
          </Text>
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
