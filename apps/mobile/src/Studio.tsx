import { useEffect, useState } from "react";
import {
  Alert,
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { File, Paths } from "expo-file-system";
import { useFonts } from "expo-font";
import { MaShanZheng_400Regular } from "@expo-google-fonts/ma-shan-zheng";
import { LongCang_400Regular } from "@expo-google-fonts/long-cang";
import Capture from "./App";
import {
  fonts,
  lessons,
  lookup,
  restore,
  same,
  type Notebook,
  type Sample,
} from "./study";
import { fontLicense } from "./study-fonts";

const tabs = ["首页", "字库", "习字", "我的"] as const;
type Page = (typeof tabs)[number] | "拍字对比" | "字体许可";
const ink = "#252f2a",
  red = "#a23624",
  paper = "#f8f5ee";
const families = ["Ma", "Long"];
const file = new File(Paths.document, "study-v1.json");
function load() {
  try {
    return file.exists ? restore(file.textSync()) : { saved: [], history: [] };
  } catch {
    return null;
  }
}
function Button({
  label,
  press,
  soft = false,
}: {
  label: string;
  press: () => void;
  soft?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      style={({ pressed }) => [
        s.button,
        soft && s.soft,
        pressed && { opacity: 0.65 },
      ]}
    >
      <Text
        style={{ color: soft ? ink : paper, fontWeight: "600", fontSize: 16 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Sheet({ sample, grid }: { sample: Sample; grid: string }) {
  return (
    <View style={s.sheet}>
      {grid !== "无格" &&
        [
          "0deg",
          "90deg",
          ...(grid === "米字格" ? ["45deg", "-45deg"] : []),
        ].map((angle) => (
          <View
            key={angle}
            style={{
              position: "absolute",
              width: angle.includes("45") ? "141%" : "100%",
              height: 1,
              backgroundColor: "#cf988368",
              transform: [{ rotate: angle }],
            }}
          />
        ))}
      <Text
        allowFontScaling={false}
        style={{
          color: ink,
          fontFamily: families[sample.face],
          fontSize: 174,
          lineHeight: 224,
          includeFontPadding: false,
        }}
      >
        {sample.char}
      </Text>
    </View>
  );
}

export default function Studio() {
  const [ready, error] = useFonts({
    Ma: MaShanZheng_400Regular,
    Long: LongCang_400Regular,
  });
  const [initial] = useState(load);
  const [book, setBook] = useState<Notebook>(
    initial ?? { saved: [], history: [] },
  );
  const [stack, setStack] = useState<Page[]>(["首页"]);
  const page = stack.at(-1) ?? "首页";
  const [input, setInput] = useState("");
  const [char, setChar] = useState("");
  const [hint, setHint] = useState("");
  const [grid, setGrid] = useState("米字格");
  const [notice, setNotice] = useState("");
  const [today] = useState(
    () => lessons[new Date().getDate() % lessons.length]!,
  );
  const current = book.current;
  function save(next: Notebook) {
    try {
      if (!initial) throw new Error();
      file.write(JSON.stringify(next));
      setBook(next);
      return true;
    } catch {
      Alert.alert(
        "未能保存",
        "请检查本机存储空间。原有记录无法读取时，不会主动覆盖。",
      );
      return false;
    }
  }
  function go(next: Page) {
    Keyboard.dismiss();
    setNotice("");
    setStack((prev) =>
      prev.includes(next)
        ? prev.slice(0, prev.indexOf(next) + 1)
        : [...prev, next],
    );
  }
  function back() {
    setNotice("");
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (stack.length <= 1) return false;
      back();
      return true;
    });
    return () => listener.remove();
  }, [stack.length]);
  function search(value: string) {
    const result = lookup(value);
    setInput(value.trim());
    setChar(result ?? "");
    setHint(
      result
        ? ""
        : value.trim().length === 1
          ? "离线字库暂未收录，试试下方的字。"
          : "请输入一个汉字，例如「永」。",
    );
    go("字库");
  }
  function start(sample: Sample) {
    if (save({ ...book, current: { char: sample.char, face: sample.face } }))
      go("习字");
  }
  function favorite(sample: Sample) {
    const saved = book.saved.some((item) => same(item, sample));
    return (
      <Button
        soft
        label={saved ? "取消收藏" : "收藏"}
        press={() =>
          save({
            ...book,
            saved: saved
              ? book.saved.filter((item) => !same(item, sample))
              : [sample, ...book.saved],
          })
        }
      />
    );
  }
  function strip(text: string) {
    return (
      <View style={s.row}>
        {[...text].map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityLabel={"查" + c}
            onPress={() => search(c)}
            style={[s.tile, char === c && { borderColor: red }]}
          >
            <Text style={{ fontFamily: "Ma", fontSize: 29, color: ink }}>
              {c}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  }
  const searchBox = (
    <View style={s.row}>
      <TextInput
        accessibilityLabel="输入一个汉字"
        placeholder="输入一个汉字，如 永"
        placeholderTextColor="#796e62"
        style={s.input}
        value={input}
        onChangeText={(value) => {
          setInput(value);
          setHint("");
          setChar("");
        }}
        onSubmitEditing={() => search(input)}
        returnKeyType="search"
      />
      <Button label="查字" press={() => search(input)} />
    </View>
  );
  const camera = <Button soft label="拍字对比" press={() => go("拍字对比")} />;
  const heading = (text: string) => <Text style={s.heading}>{text}</Text>;
  const main =
    page === "首页" ? (
      <>
        {searchBox}
        <View style={s.hero}>
          <View style={{ flex: 1, gap: 10 }}>
            <Text style={{ color: "#f4d3a5", letterSpacing: 3 }}>今日临写</Text>
            <Text style={{ color: paper, fontSize: 24, fontWeight: "600" }}>
              {today.name}
            </Text>
            <Text style={{ color: "#dfdfcf", lineHeight: 21 }}>
              {today.tip}
            </Text>
            <Button
              label="开始临摹"
              press={() => start({ char: today.text[0]!, face: 0 })}
            />
          </View>
          <Text
            allowFontScaling={false}
            style={{ fontFamily: "Ma", fontSize: 123, color: paper }}
          >
            {today.text[0]}
          </Text>
        </View>
        {current && (
          <Button
            soft
            label={"继续练习 · " + current.char + "　" + fonts[current.face]}
            press={() => go("习字")}
          />
        )}
        {heading("选字入帖")}
        {strip(today.text)}
        <Text style={s.body}>点一个字，看看两种写法。</Text>
        {heading("临写小集")}
        {lessons
          .filter((item) => item !== today)
          .map((item) => (
            <View key={item.name} style={s.card}>
              <Text style={s.title}>{item.name}</Text>
              {strip(item.text)}
            </View>
          ))}
      </>
    ) : page === "字库" ? (
      <>
        {searchBox}
        {!!hint && <Text style={{ color: red }}>{hint}</Text>}
        {char ? (
          <>
            {heading("「" + char + "」的两种写法")}
            <Text style={s.body}>开源字体示范 · 非碑帖原迹</Text>
            {([0, 1] as const).map((face) => (
              <View key={face} style={s.card}>
                <Text style={s.title}>{fonts[face]}</Text>
                <Sheet sample={{ char, face }} grid="无格" />
                <View style={s.row}>
                  {favorite({ char, face })}
                  <Button
                    label="选作范字"
                    press={() => start({ char, face })}
                  />
                </View>
              </View>
            ))}
          </>
        ) : (
          <>
            {heading("按主题选字")}
            {lessons.map((item) => (
              <View style={s.card} key={item.name}>
                <Text style={s.title}>{item.name}</Text>
                {strip(item.text)}
              </View>
            ))}
          </>
        )}
        <Button soft label="字体来源与许可" press={() => go("字体许可")} />
      </>
    ) : page === "习字" ? (
      <>
        {current ? (
          <>
            {heading("临写「" + current.char + "」")}
            <Text style={s.body}>{fonts[current.face]} · 字体示范</Text>
            <Sheet sample={current} grid={grid} />
            <View style={s.row}>
              {["米字格", "田字格", "无格"].map((label) => (
                <Button
                  key={label}
                  soft={grid !== label}
                  label={label}
                  press={() => setGrid(label)}
                />
              ))}
            </View>
            <Text style={s.body}>
              看清主笔的位置，在纸上写一遍，再对照留白和重心。
            </Text>
            <Button
              label="记一次练习"
              press={() => {
                if (
                  save({
                    ...book,
                    history: [{ ...current, at: Date.now() }, ...book.history],
                  })
                )
                  setNotice(
                    "已记下第 " +
                      (book.history.filter((item) => same(item, current))
                        .length +
                        1) +
                      " 次临写，可在「我的」复习。",
                  );
              }}
            />
            {!!notice && (
              <Text accessibilityLiveRegion="polite" style={s.body}>
                {notice}
              </Text>
            )}
            <Button soft label="换一个范字" press={() => go("字库")} />
          </>
        ) : (
          <>
            {heading("今天练哪个字？")}
            <Text style={s.body}>
              先选范字，再看格子临写。备好纸笔就能开始。
            </Text>
            <Button label="去字库选字" press={() => go("字库")} />
          </>
        )}
        {camera}
      </>
    ) : page === "我的" ? (
      <>
        <Text style={s.body}>收藏和临写记录只保存在本机。</Text>
        {heading("收藏 · " + book.saved.length)}
        {!book.saved.length && (
          <Button soft label="去字库收藏" press={() => go("字库")} />
        )}
        {book.saved.map((item) => (
          <View style={s.card} key={item.char + item.face}>
            <Text style={s.title}>
              {item.char} · {fonts[item.face]}
            </Text>
            <View style={s.row}>
              <Button label="临写" press={() => start(item)} />
              {favorite(item)}
            </View>
          </View>
        ))}
        {heading("练习记录 · " + book.history.length)}
        {!book.history.length && (
          <Text style={s.body}>
            在「习字」完成一次临写后，记录会出现在这里。
          </Text>
        )}
        {book.history.map((item, i) => (
          <View key={item.at + ":" + i} style={s.card}>
            <Text style={s.title}>
              {item.char} · {fonts[item.face]}
            </Text>
            <Text style={s.body}>{new Date(item.at).toLocaleString()}</Text>
            <View style={s.row}>
              <Button label="再练" press={() => start(item)} />
              <Button
                soft
                label="删除记录"
                press={() =>
                  Alert.alert("删除这次练习？", "不会删除收藏。", [
                    { text: "取消" },
                    {
                      text: "删除",
                      onPress: () =>
                        save({
                          ...book,
                          history: book.history.filter((row) => row !== item),
                        }),
                    },
                  ])
                }
              />
            </View>
          </View>
        ))}
        <Button soft label="字体来源与许可" press={() => go("字体许可")} />
      </>
    ) : (
      <Text selectable style={s.body}>
        马善政体 · Ma Shan Zheng{"\n"}龙藏体 · Long Cang{"\n\n"}
        {fontLicense}
      </Text>
    );
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: paper }}>
        <StatusBar style="dark" />
        {page === "拍字对比" ? (
          <>
            <Pressable
              onPress={back}
              accessibilityRole="button"
              style={{ padding: 14 }}
            >
              <Text style={s.title}>‹ 返回习字</Text>
            </Pressable>
            <Capture />
          </>
        ) : (
          <>
            <View
              style={{
                paddingHorizontal: 20,
                paddingVertical: 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              }}
            >
              {stack.length > 1 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="返回"
                  hitSlop={10}
                  onPress={back}
                >
                  <Text style={{ fontSize: 32, color: ink }}>‹ </Text>
                </Pressable>
              )}
              <Text
                style={{
                  fontFamily: ready ? "Ma" : undefined,
                  fontSize: 32,
                  color: ink,
                }}
              >
                {page === "首页" ? "墨习" : page}
              </Text>
              <Text
                style={{
                  backgroundColor: red,
                  color: paper,
                  fontSize: 13,
                  padding: 4,
                  borderRadius: 4,
                }}
              >
                习
              </Text>
            </View>
            <ScrollView
              key={page}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                paddingHorizontal: 18,
                gap: 16,
                paddingBottom: 40,
              }}
            >
              {ready ? (
                main
              ) : (
                <Text style={s.body}>
                  {error ? "字体加载失败，请重新打开应用。" : "正在铺纸…"}
                </Text>
              )}
            </ScrollView>
            <View style={s.nav}>
              {tabs.map((tab) => (
                <Pressable
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityLabel={tab}
                  accessibilityState={{ selected: page === tab }}
                  onPress={() => go(tab)}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    paddingVertical: 12,
                    gap: 5,
                  }}
                >
                  <View
                    style={{
                      width: 22,
                      height: 3,
                      backgroundColor: tab === page ? red : "transparent",
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: "600",
                      color: tab === page ? red : ink,
                    }}
                  >
                    {tab}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const s = StyleSheet.create({
  nav: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderColor: "#e6ddcf",
    backgroundColor: "#fffdf8",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  tile: {
    flexGrow: 1,
    minWidth: 38,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fffdf8",
    borderColor: "#e1d7c6",
    borderWidth: 1,
    borderRadius: 6,
  },
  input: {
    flex: 1,
    padding: 12,
    fontSize: 17,
    color: ink,
    backgroundColor: "#fffdf8",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#d8cebf",
  },
  hero: {
    backgroundColor: "#203e36",
    borderRadius: 18,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  card: {
    padding: 14,
    gap: 12,
    borderRadius: 12,
    backgroundColor: "#fffcf6",
    borderWidth: 1,
    borderColor: "#ebe2d5",
  },
  button: {
    backgroundColor: red,
    borderRadius: 10,
    paddingHorizontal: 15,
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  soft: { backgroundColor: "#eee7da" },
  title: { fontSize: 18, fontWeight: "600", color: ink },
  heading: { fontSize: 21, color: ink, fontWeight: "700", marginTop: 5 },
  body: { fontSize: 15, lineHeight: 23, color: "#625949" },
  sheet: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 270,
    aspectRatio: 1,
    borderWidth: 1,
    borderColor: "#cc9984",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#fffcf6",
  },
});
