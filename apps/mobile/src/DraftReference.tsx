import { useRef, useState } from "react";
import { requireOptionalNativeModule } from "expo";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { fonts, families, lookup, type Sample } from "./study";
import { mastersFor, practicePrompt } from "./liang";
import { LiangImage } from "./LiangImage";
import { readInkPixels } from "./InkGuide";
import { matchMuseum } from "./ink-shape";
const reader = requireOptionalNativeModule<{
  read: (uri: string) => Promise<string | null>;
}>("InkReader");

export function referenceAction(selected: boolean) {
  if (reader) return selected ? "本机识字或更换范字" : "本机识字或手动查字";
  return selected ? "更换范字" : "手动查字 · 选范字对照";
}

export function DraftReference({
  uri,
  current,
  save,
  close,
}: {
  uri: string;
  current?: Sample;
  save: (sample: Sample) => Promise<void>;
  close: () => void;
}) {
  const [value, setValue] = useState(current?.char ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [reading, setReading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [candidate, setCandidate] = useState<string | null>();
  const [accepted, setAccepted] = useState(false);
  const [matched, setMatched] = useState<ReturnType<typeof matchMuseum>>(null);
  const revision = useRef(0);
  function manual(text: string) {
    revision.current++;
    setMatched(null);
    setCandidate(undefined);
    setUnavailable(false);
    setAccepted(false);
    setValue(text);
  }
  async function recognize() {
    if (!reader || reading) return;
    const request = revision.current;
    setReading(true);
    setAccepted(false);
    setUnavailable(false);
    setCandidate(undefined);
    setMatched(null);
    try {
      const result = await reader.read(uri);
      if (request !== revision.current) return;
      const recognized = result ? lookup(result) : null;
      if (recognized) setCandidate(recognized);
      else {
        const similar = matchMuseum(await readInkPixels(uri));
        if (request !== revision.current) return;
        setMatched(similar);
        setCandidate(similar?.char ?? null);
      }
    } catch {
      if (request === revision.current) setUnavailable(true);
    } finally {
      setReading(false);
    }
  }
  const char = lookup(value);
  const preferred =
    accepted && matched?.char === char ? matched?.face : undefined;
  const masters = char ? mastersFor(char, preferred) : [];
  async function choose(sample: Sample) {
    if (busy) return;
    setBusy(true);
    try {
      await save(sample);
      close();
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <Modal
      visible
      onRequestClose={() => {
        if (!busy) close();
      }}
    >
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f5ee" }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 20, gap: 14 }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ fontSize: 23, color: "#252f2a" }}>
                为草稿选范字
              </Text>
              <Pressable
                disabled={busy}
                accessibilityRole="button"
                onPress={close}
                style={{ padding: 14 }}
              >
                <Text>取消</Text>
              </Pressable>
            </View>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
            >
              <Image
                accessible
                accessibilityLabel="待核对的草稿"
                source={{ uri }}
                resizeMode="contain"
                style={{ width: 84, height: 84, borderRadius: 6 }}
              />
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ fontSize: 16, color: "#252f2a" }}>
                  {current
                    ? "当前对照「" +
                      current.char +
                      "」 · " +
                      fonts[current.face]
                    : "这张草稿还没有范字"}
                </Text>
                <Text style={{ color: "#625949" }}>
                  核对照片后点选下方范字。只更改草稿，不影响已保存的作品。
                </Text>
              </View>
            </View>
            {reader && (
              <Pressable
                accessibilityRole="button"
                disabled={busy || reading}
                onPress={recognize}
                style={{
                  padding: 14,
                  backgroundColor: "#203e36",
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: "white", textAlign: "center" }}>
                  {reading ? "正在读图…" : "本机识字 · 仅供参考"}
                </Text>
              </Pressable>
            )}
            {unavailable && <Text>本机识字暂不可用，请手动输入。</Text>}
            {candidate ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  setValue(candidate);
                  setAccepted(true);
                }}
                style={{
                  padding: 14,
                  backgroundColor: "#eee7da",
                  borderRadius: 8,
                }}
              >
                <Text>
                  {matched
                    ? "原帖近似「" +
                      candidate +
                      "」 · " +
                      fonts[matched.face] +
                      "。仅按字形匹配，点此查字或手动改字。"
                    : "可能是「" +
                      candidate +
                      "」。点此查字，或在下方手动改字。"}
                </Text>
              </Pressable>
            ) : (
              candidate === null && (
                <Text>没有可用的单字候选，请手动输入，或重新裁切。</Text>
              )
            )}
            <TextInput
              editable={!busy}
              accessibilityLabel="手动输入草稿汉字"
              placeholder="输入照片中的一个汉字"
              placeholderTextColor="#625949"
              selectTextOnFocus
              value={value}
              onChangeText={manual}
              style={{
                fontSize: 22,
                padding: 12,
                color: "#252f2a",
                backgroundColor: "white",
                borderRadius: 10,
              }}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              {["永", "水", "山", "天"].map((c) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"草稿查" + c}
                  disabled={busy}
                  key={c}
                  onPress={() => manual(c)}
                  style={{
                    padding: 14,
                    backgroundColor: "#eee7da",
                    borderRadius: 8,
                  }}
                >
                  <Text style={{ fontSize: 20 }}>{c}</Text>
                </Pressable>
              ))}
            </View>
            {error && (
              <Text accessibilityRole="alert">
                未能更换，原草稿不变。请重新打开拍字对比。
              </Text>
            )}
            {!char && !!value.trim() && (
              <Text>请输入一个已收录的汉字，或点选上方示例。</Text>
            )}
            {char && !masters.length && (
              <Text>暂无该字的离线原帖，可用下方字体对照。</Text>
            )}
            {accepted && char && char === candidate && masters.length > 0 && (
              <Text style={{ color: "#625949", lineHeight: 21 }}>
                根据你点选的「{char}
                」推荐。以下提示来自原帖，不是对照片的评价。
              </Text>
            )}
            {char &&
              [...masters, 0, 1].map((n) => {
                const face = n as Sample["face"];
                const prompt = practicePrompt(char, face);
                return (
                  <Pressable
                    key={face}
                    accessibilityRole="button"
                    accessibilityLabel={"草稿选用" + fonts[face] + char}
                    accessibilityHint={prompt}
                    disabled={busy}
                    onPress={() => choose({ char, face })}
                    style={{
                      backgroundColor: "white",
                      padding: 14,
                      borderRadius: 10,
                      flexDirection: "row",
                      gap: 12,
                      alignItems: "center",
                    }}
                  >
                    {face >= 2 ? (
                      <LiangImage face={face} char={char} size={78} />
                    ) : (
                      <Text
                        style={{
                          width: 78,
                          fontFamily: families[face],
                          fontSize: 66,
                          color: "#252f2a",
                        }}
                      >
                        {char}
                      </Text>
                    )}
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={{ fontSize: 17, color: "#252f2a" }}>
                        {fonts[face]}
                      </Text>
                      {prompt && (
                        <Text style={{ color: "#625949", lineHeight: 21 }}>
                          {prompt}
                        </Text>
                      )}
                      <Text style={{ color: "#a23624" }}>
                        {face === preferred
                          ? "选用近似原帖"
                          : face >= 2
                            ? "选用馆藏局部"
                            : "选用字体示范"}{" "}
                        ›
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
