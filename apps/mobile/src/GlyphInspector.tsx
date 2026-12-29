import { useRef, useState } from "react";
import {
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
import { families, fonts, type Sample } from "./study";
import { LiangImage } from "./LiangImage";

export function GlyphInspector({
  sample,
  close,
}: {
  sample: Sample;
  close: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const size = Math.max(80, Math.min(width - 32, height - 280));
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
            {fonts[sample.face]} · {sample.char}
          </Text>
          <View
            style={{
              width: size,
              height: size,
              overflow: "hidden",
              backgroundColor: "#fffdf8",
              alignItems: "center",
              justifyContent: "center",
            }}
            accessibilityLabel="示范字放大画布"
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
            {sample.face >= 2 ? (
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
              accessibilityLabel="缩小示范字"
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
              accessibilityLabel="放大示范字"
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
