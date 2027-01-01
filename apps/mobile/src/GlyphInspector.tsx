import { useRef, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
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
import type { OnlineGlyph } from "./public-catalog";
import { PracticeGrid } from "./PracticeGrid";
import { grids } from "./study";

type LocalInspector = {
  sample: Sample;
  photos?: { item: Entry; uri: string; label: string }[];
  compareFace?: Sample["face"];
  online?: never;
};
type OnlineInspector = {
  online: [OnlineGlyph] | [OnlineGlyph, OnlineGlyph];
  char: string;
  sample?: never;
  photos?: never;
  compareFace?: never;
};
export function GlyphInspector(
  props: (LocalInspector | OnlineInspector) & { close: () => void },
) {
  const { sample, close, photos, compareFace, online } = props;
  const [index, setIndex] = useState(0);
  const [credits, setCredits] = useState(false);
  const [grid, setGrid] = useState<(typeof grids)[number]>("无格");
  const [failed, setFailed] = useState<string[]>([]);
  const photo = photos?.[index];
  const panels: (Sample | OnlineGlyph)[] =
    online ??
    (!photo && compareFace !== undefined
      ? [sample, { char: sample.char, face: compareFace }]
      : [sample]);
  const pair = panels.length === 2;
  const target = online
    ? pair
      ? "在线对照"
      : "在线范字"
    : pair
      ? "对照原帖"
      : photo
        ? "作品"
        : "示范字";
  const { width, height } = useWindowDimensions();
  const size = Math.max(
    80,
    Math.min(
      pair ? (width - 40) / 2 : width - 32,
      height - (online ? 352 : photo ? 356 : pair ? 310 : 280),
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
    <Modal
      visible
      onRequestClose={credits ? () => setCredits(false) : close}
      animationType="fade"
    >
      <SafeAreaProvider>
        <SafeAreaView
          style={{
            flex: 1,
            backgroundColor: "#f8f5ee",
            alignItems: "center",
            justifyContent: "center",
            gap: online ? 10 : 18,
          }}
        >
          <Text style={{ fontSize: 19, color: "#252f2a" }}>
            {online
              ? pair
                ? "在线同字对照"
                : "在线临写"
              : pair
                ? "同字对照"
                : fonts[photo?.item.face ?? sample.face]}{" "}
            · {online ? props.char : sample.char}
          </Text>
          {online && credits ? (
            <ScrollView
              style={{ width: "100%" }}
              contentContainerStyle={{ padding: 20, gap: 24 }}
            >
              {online.map((glyph, i) => (
                <View key={i} style={{ gap: 8 }}>
                  <Text style={{ fontSize: 18, color: "#203e36" }}>
                    {pair ? (i ? "右图 · " : "左图 · ") : ""}
                    {glyph.label}
                  </Text>
                  <Text
                    selectable
                    style={{ fontSize: 16, lineHeight: 24, color: "#625949" }}
                  >
                    {glyph.attribution}
                  </Text>
                </View>
              ))}
            </ScrollView>
          ) : (
            <>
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
                      <Text
                        style={{ color: index === i ? "white" : "#252f2a" }}
                      >
                        {p.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <View
                style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}
              >
                {panels.map((current, i) => {
                  const label =
                    "uri" in current ? current.label : fonts[current.face];
                  const picture = "uri" in current ? current : photo;
                  return (
                    <View key={i} style={{ width: size, gap: 8 }}>
                      {(pair || online) && (
                        <Text
                          numberOfLines={3}
                          style={{ color: "#252f2a", textAlign: "center" }}
                        >
                          {label}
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
                          pair ? label + "对照画布" : target + "放大画布"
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
                        {picture ? (
                          failed.includes(picture.uri) ? (
                            <Text>
                              {online
                                ? "字图显示失败，请关闭后重试"
                                : "本机图片已丢失或损坏"}
                            </Text>
                          ) : (
                            <View
                              pointerEvents="none"
                              style={{
                                width: size,
                                height: size,
                                alignItems: "center",
                                justifyContent: "center",
                                overflow: "hidden",
                                transform: [
                                  { translateX: pose.translateX },
                                  { translateY: pose.translateY },
                                  { scale: pose.scale },
                                ],
                              }}
                            >
                              <Image
                                key={photo?.uri ?? i}
                                resizeMode="contain"
                                source={{ uri: picture.uri }}
                                onError={() =>
                                  setFailed((prev) => [...prev, picture.uri])
                                }
                                style={{
                                  width: size,
                                  height: size,
                                }}
                              />
                              {online && <PracticeGrid grid={grid} />}
                            </View>
                          )
                        ) : !("face" in current) ? null : current.face >= 2 ? (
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
                  );
                })}
              </View>
              {online && (
                <View style={{ flexDirection: "row" }}>
                  {grids.map((value) => (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: grid === value }}
                      onPress={() => setGrid(value)}
                      style={{
                        padding: 14,
                        backgroundColor: grid === value ? "#203e36" : "#eee7da",
                        borderRadius: 6,
                      }}
                    >
                      <Text
                        style={{
                          color: grid === value ? "#fffdf8" : "#203e36",
                        }}
                      >
                        {value}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <Text style={{ color: "#625949" }}>
                {pair
                  ? "在任一图上缩放或拖动，两图同步"
                  : "双指缩放，放大后拖动查看细节"}
              </Text>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
              >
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
            </>
          )}
          <View style={{ flexDirection: "row" }}>
            {online && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setCredits(!credits)}
                style={{ padding: 14 }}
              >
                <Text style={{ fontSize: 17, color: "#a23624" }}>
                  {credits ? (pair ? "返回对照" : "返回临写") : "查看出处"}
                </Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={close}
              style={{ padding: 14 }}
            >
              <Text style={{ fontSize: 17, color: "#252f2a" }}>关闭大图</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
