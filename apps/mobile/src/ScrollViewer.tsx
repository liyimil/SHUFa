import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Image,
  ActivityIndicator,
  AppState,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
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
  resizeReading,
  imageFrame,
  scrollGesture,
  scrollLetters,
  positionAt,
  type Canvas,
  type PrintCanvas,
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

function SelectionActions({
  wrap,
  children,
}: {
  wrap: boolean;
  children: ReactNode;
}) {
  if (wrap)
    return (
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
        }}
      >
        {children}
      </View>
    );
  return (
    <ScrollView
      horizontal
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 6, alignItems: "center" }}
    >
      {children}
    </ScrollView>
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

type PrintProps = {
  scan: { uri: string; title: string; width: number; height: number };
  close: () => void;
  onFailure: () => void;
};
export function ScrollViewer(props: Props | PrintProps) {
  const { close } = props;
  const face = "face" in props ? props.face : undefined;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [axis, setAxis] = useState<Axis | undefined>(() =>
    "scan" in props
      ? undefined
      : (museumBox(props.focus, props.face, props.focusId)?.axis ?? props.face),
  );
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
              {"scan" in props ? props.scan.title : fonts[props.face]}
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
            {size.width > 0 &&
              size.height > 0 &&
              ("scan" in props ? (
                <Panel
                  key={props.scan.uri + ":" + size.width + ":" + size.height}
                  {...props}
                  area={{ ...size, scan: props.scan }}
                />
              ) : (
                axis && (
                  <Panel
                    key={axis + ":" + size.width + ":" + size.height}
                    {...props}
                    area={{ ...size, axis }}
                  />
                )
              ))}
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function Panel(
  props: (Props & { area: Canvas }) | (PrintProps & { area: PrintCanvas }),
) {
  const { area } = props;
  const { fontScale } = useWindowDimensions();
  const wrapActions =
    area.width < 410 * Math.max(1, fontScale) && area.height >= 470;
  const axis = "axis" in area ? area.axis : undefined;
  const letters = axis ? scrollLetters(axis) : [];
  const box =
    "scan" in props
      ? undefined
      : museumBox(props.focus, props.face, props.focusId);
  const [selected, setSelected] = useState(letters.find(([, b]) => b === box));
  const [show, setShow] = useState(!!axis);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(
    AppState.currentState !== "background",
  );
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        setVisible(false);
        setReady(false);
      } else if (state === "active") setVisible(true);
    });
    return () => subscription.remove();
  }, []);
  const [viewport, setViewport] = useState<Canvas | PrintCanvas>({
    ...area,
    height: 0,
  });
  const [pose, setPose] = useState(fullView);
  const live = useRef(pose);
  const start = useRef<GestureSnapshot | null>(null);
  const tap = useRef<{ x: number; y: number } | null>(null);
  const frame = imageFrame(viewport, pose);
  function change(next: typeof pose) {
    live.current = next;
    setPose(next);
  }
  function locate(letter: (typeof letters)[number]) {
    setSelected(letter);
    if ("axis" in viewport && viewport.height > 0)
      change(focusLetter(viewport, letter[1]));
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
          const canvas = {
            ...area,
            width: layout.width,
            height: layout.height,
          };
          setViewport(canvas);
          if (
            "axis" in canvas &&
            "axis" in viewport &&
            (canvas.width !== viewport.width ||
              canvas.height !== viewport.height)
          )
            change(
              resizeReading(viewport, canvas, live.current, selected?.[1]),
            );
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
          if (p && show && "axis" in viewport) {
            const c = positionAt(
              viewport,
              live.current,
              p.x + viewport.width / 2,
              p.y + viewport.height / 2,
            );
            if (c) locate(c);
          }
          start.current = null;
          tap.current = null;
        }}
      >
        {failed ? (
          <Action label="原图加载失败，重试" press={() => setFailed(false)} />
        ) : (
          visible &&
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
                source={
                  "scan" in props
                    ? { uri: props.scan.uri }
                    : images[props.area.axis]
                }
                style={{ width: "100%", height: "100%" }}
                resizeMode="stretch"
                resizeMethod="resize"
                onLoad={() => setReady(true)}
                onError={() =>
                  "scan" in props ? props.onFailure() : setFailed(true)
                }
              />
              {ready &&
                show &&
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
        {visible && !failed && !ready && (
          <ActivityIndicator
            pointerEvents="none"
            accessibilityLabel="正在打开原帖"
            color="#eedfc9"
            style={{ position: "absolute", inset: 0 }}
          />
        )}
      </View>
      <View style={{ gap: 6, padding: 8 }}>
        <View style={{ minHeight: show ? 48 : 0, justifyContent: "center" }}>
          {"scan" in props ? (
            <Text style={{ color: "#eedfc9" }}>
              高清原帖 · 拖动看帖，双指缩放
            </Text>
          ) : show && selected ? (
            <SelectionActions wrap={wrapActions}>
              <Action
                label={"查「" + selected[0] + "」"}
                press={() => props.select(selected[0], selected[2])}
              />
              {props.actions(selected[0], selected[2])}
            </SelectionActions>
          ) : (
            <Text style={{ color: "#eedfc9" }}>
              {scrolls[props.area.axis].side} ·{" "}
              {show ? "点选字定位，双指缩放" : "拖动看帖，双指缩放"}
            </Text>
          )}
        </View>
        {show && axis && (
          <Text style={{ color: "#fffaf0", fontSize: 16 }}>
            {axis === 4 ? "释文：" : "节选（· 未录）："}
            {readingLine(axis).map((char, i) => {
              const letter = letters.find(([, b]) => b.order === i + 1);
              if (!letter)
                return (
                  <Text key={i} style={{ color: "#c4bcae" }}>
                    {char}
                  </Text>
                );
              return (
                <Text
                  key={letter[2]}
                  accessibilityRole="button"
                  accessibilityLabel={"定位第" + (i + 1) + "字" + char}
                  onPress={() => locate(letter)}
                  style={{
                    textDecorationLine: "underline",
                    backgroundColor:
                      letter[2] === selected?.[2] ? "#a23624" : undefined,
                  }}
                >
                  {char}
                </Text>
              );
            })}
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
                press={() => locate([char, b, id])}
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
          {axis && (
            <Action
              label={show ? "隐藏选字" : "显示选字"}
              press={() => setShow(!show)}
            />
          )}
        </ScrollView>
      </View>
    </>
  );
}
