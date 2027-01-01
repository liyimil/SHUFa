import { useRef, useState, type ReactNode } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
  type GestureResponderEvent,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  beginComparisonGesture,
  type GestureSnapshot,
} from "./comparison-transform";
import { images } from "./LiangImage";
import { scrolls, museumBox, type Axis, type MuseumFace } from "./liang";
import { fonts } from "./study";
import { readingLine } from "./reading";
import {
  fullView,
  focusLetter,
  imageFrame,
  scrollGesture,
  scrollLetters,
  positionAt,
  type Canvas,
} from "./scroll-viewer";

function Action({
  label,
  press,
  active = false,
}: {
  label: string;
  press: () => void;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      style={({ pressed }) => ({
        paddingHorizontal: 12,
        minHeight: 46,
        justifyContent: "center",
        borderRadius: 5,
        backgroundColor: active ? "#a23624" : "#34423b",
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Text style={{ fontSize: 16, color: "#fffaf0" }}>{label}</Text>
    </Pressable>
  );
}

type Props = {
  face: MuseumFace;
  focus: string;
  close: () => void;
  focusId?: string;
  select: (char: string, id: string) => void;
  actions: (char: string, id: string) => ReactNode;
};

export function ScrollViewer(props: Props) {
  const { face, focus, close } = props;
  const [axis, setAxis] = useState<Axis>(
    museumBox(focus, face, props.focusId)?.axis ?? face,
  );
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <Modal visible animationType="fade" onRequestClose={close}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: "#16221e" }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              padding: 8,
            }}
          >
            <Action label="关闭" press={close} />
            <Text style={{ flex: 1, color: "#f8f5ee", fontSize: 16 }}>
              {fonts[face]}
            </Text>
            {face === 2 && (
              <Action
                label={axis === 2 ? "看左轴" : "看右轴"}
                press={() => setAxis(axis === 2 ? 1 : 2)}
              />
            )}
          </View>
          <View
            style={{ flex: 1 }}
            onLayout={({ nativeEvent: { layout } }) =>
              setSize({ width: layout.width, height: layout.height })
            }
          >
            {size.width > 0 && size.height > 0 && (
              <Panel
                key={axis + ":" + size.width + ":" + size.height}
                {...props}
                area={{ ...size, axis }}
              />
            )}
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function Panel({
  face,
  focus,
  focusId,
  select,
  actions,
  area,
}: Props & { area: Canvas }) {
  const { axis } = area;
  const letters = scrollLetters(axis);
  const box = museumBox(focus, face, focusId);
  const [selected, setSelected] = useState(letters.find(([, b]) => b === box));
  const [show, setShow] = useState(true);
  const [failed, setFailed] = useState(false);
  const [viewport, setViewport] = useState<Canvas>({ ...area, height: 0 });
  const [pose, setPose] = useState(fullView);
  const live = useRef(pose);
  const start = useRef<GestureSnapshot | null>(null);
  const tap = useRef<{ x: number; y: number } | null>(null);
  const frame = imageFrame(viewport, pose);
  function change(next: typeof pose) {
    live.current = next;
    setPose(next);
  }
  function zoom(factor: number) {
    const center = beginComparisonGesture(live.current, [
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ])!;
    change(
      scrollGesture(viewport, center, [
        { x: -factor, y: 0 },
        { x: factor, y: 0 },
      ])!,
    );
  }
  function gesture(event: GestureResponderEvent, begin = false) {
    const points = event.nativeEvent.touches.map((t) => ({
      x: t.locationX - viewport.width / 2,
      y: t.locationY - viewport.height / 2,
    }));
    const p = points[0];
    if (begin) tap.current = p ?? null;
    if (
      !p ||
      points.length !== 1 ||
      (tap.current && Math.hypot(tap.current.x - p.x, tap.current.y - p.y) > 7)
    )
      tap.current = null;
    const next =
      !begin && start.current
        ? scrollGesture(viewport, start.current, points)
        : null;
    if (next) change(next);
    else start.current = beginComparisonGesture(live.current, points);
  }
  return (
    <>
      <View
        style={{ flex: 1, overflow: "hidden" }}
        accessibilityLabel="整帖画布"
        onLayout={({ nativeEvent: { layout } }) => {
          const canvas = { axis, width: layout.width, height: layout.height };
          setViewport(canvas);
          if (!viewport.height && box?.axis === axis)
            change(focusLetter(canvas, box));
        }}
        onStartShouldSetResponder={() => !failed}
        onResponderGrant={(e) => gesture(e, true)}
        onResponderStart={(e) => {
          if (e.nativeEvent.touches.length > 1) tap.current = null;
        }}
        onResponderMove={(e) => gesture(e)}
        onResponderTerminate={() => {
          tap.current = null;
          start.current = null;
        }}
        onResponderRelease={() => {
          const p = tap.current;
          if (p && show) {
            const c = positionAt(
              viewport,
              live.current,
              p.x + viewport.width / 2,
              p.y + viewport.height / 2,
            );
            if (c) setSelected(c);
          }
          start.current = null;
          tap.current = null;
        }}
      >
        {failed ? (
          <Action label="原图加载失败，重试" press={() => setFailed(false)} />
        ) : (
          viewport.height > 0 && (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: frame.left,
                top: frame.top,
                width: frame.width,
                height: frame.height,
              }}
            >
              <Image
                source={images[axis]}
                style={{ width: "100%", height: "100%" }}
                resizeMode="stretch"
                onError={() => setFailed(true)}
              />
              {show &&
                letters.map(([, b, id]) => (
                  <View
                    key={id}
                    style={{
                      position: "absolute",
                      left: b.x * frame.k,
                      top: b.y * frame.k,
                      width: b.size * frame.k,
                      height: b.size * frame.k,
                      borderColor:
                        id === selected?.[2] ? "#b22b17" : "#9b351e90",
                      borderWidth: id === selected?.[2] ? 2 : 1,
                    }}
                  />
                ))}
            </View>
          )
        )}
      </View>
      <View style={{ gap: 6, padding: 8 }}>
        <View style={{ minHeight: show ? 48 : 0, justifyContent: "center" }}>
          {show && selected ? (
            <ScrollView
              horizontal
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ gap: 6, alignItems: "center" }}
            >
              <Action
                label={"查「" + selected[0] + "」"}
                active
                press={() => select(selected[0], selected[2])}
              />
              {actions(selected[0], selected[2])}
            </ScrollView>
          ) : (
            <Text style={{ color: "#eedfc9" }}>
              {scrolls[axis].side} ·{" "}
              {show ? "点选字定位，双指缩放" : "拖动看帖，双指缩放"}
            </Text>
          )}
        </View>
        {show && (
          <Text style={{ color: "#fffaf0", fontSize: 16 }}>
            {axis === 4 ? "释文：" : "节选（· 未录）："}
            {readingLine(axis).map((char, i) => (
              <Text
                key={i}
                style={
                  i + 1 === selected?.[1].order
                    ? { backgroundColor: "#a23624" }
                    : undefined
                }
              >
                {char}
              </Text>
            ))}
          </Text>
        )}
        {show && (
          <ScrollView
            horizontal
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: 6 }}
          >
            {letters.map(([char, b, id]) => (
              <Action
                key={id}
                label={char}
                active={selected?.[2] === id}
                press={() => {
                  setSelected([char, b, id]);
                  change(focusLetter(viewport, b));
                }}
              />
            ))}
          </ScrollView>
        )}
        <ScrollView
          horizontal
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 6 }}
        >
          <Action label="放大" press={() => zoom(1.5)} />
          <Action label="缩小" press={() => zoom(1 / 1.5)} />
          <Action
            label={Math.round(pose.scale * 100) + "% · 复位"}
            press={() => change(fullView)}
          />
          <Action
            label={show ? "隐藏选字" : "显示选字"}
            press={() => setShow(!show)}
          />
        </ScrollView>
      </View>
    </>
  );
}
