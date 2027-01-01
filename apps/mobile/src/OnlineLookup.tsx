import { useEffect, useState } from "react";
import { Image, Pressable, Text, View, StyleSheet } from "react-native";
import { fetch as send } from "expo/fetch";
import { CatalogRequest } from "./catalog-request";
import {
  readPublicCatalog,
  catalogPage,
  readPublicImage,
  type PublicItem,
} from "./public-catalog";

export const publicCatalog = process.env.EXPO_PUBLIC_CATALOG_URL?.trim() ?? "";

function Action({ title, press }: { title: string; press: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={press} style={styles.action}>
      <Text style={styles.title}>{title}</Text>
    </Pressable>
  );
}

export function OnlineLookup({ char }: { char: string }) {
  const [request] = useState(() => new CatalogRequest());
  const [result, setResult] =
    useState<Awaited<ReturnType<typeof readPublicCatalog>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState<{ id: string; uri: string }>();
  const [page, setPage] = useState(0);
  const [style, setStyle] = useState("");
  const current = catalogPage(result?.items ?? [], page, style);
  useEffect(() => () => request.cancel(), [request]);
  function clear() {
    request.cancel();
    setBusy(false);
    setPhoto(undefined);
    setResult(undefined);
    setStyle("");
    setPage(0);
    setError("");
  }
  function search() {
    clear();
    setBusy(true);
    void request.run(
      (signal) => readPublicCatalog(publicCatalog, char, signal, send),
      setResult,
      () => setError("目录暂不可用，请重试或继续使用离线字库。"),
      () => setBusy(false),
    );
  }
  function view(item: PublicItem) {
    setPhoto(undefined);
    setError("");
    setBusy(true);
    void request.run(
      (signal) => readPublicImage(publicCatalog, item, signal, send),
      (uri) => setPhoto({ id: item.id, uri }),
      () => setError("字图不可用，请重查目录。"),
      () => setBusy(false),
    );
  }
  return (
    <View style={styles.card}>
      <Text style={styles.body}>
        查询只发送「{char}
        」至公开目录，点加载时另请求该字图。不上传照片或练习记录。
      </Text>
      {busy ? (
        <Action title="取消加载" press={clear} />
      ) : (
        <Action
          title={result ? "收起在线结果" : "联网查「" + char + "」"}
          press={result ? clear : search}
        />
      )}
      {!!error && (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {error}
        </Text>
      )}
      {result && (
        <>
          {!result.items.length ? (
            <Text style={styles.body}>在线目录暂无可展示的范字。</Text>
          ) : (
            <Text style={styles.title}>
              在线范字 · {style || "全部书体"} · {current.count} 项
              {current.total > 1
                ? " · 第 " + (page + 1) + " / " + current.total + " 页"
                : ""}
              {result.canonical !== char
                ? " · 关联字「" + result.canonical + "」"
                : ""}
            </Text>
          )}
          {current.choices.length > 1 && !busy && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {["", ...current.choices].map((value) => (
                <Pressable
                  key={value || "all"}
                  accessibilityRole="button"
                  accessibilityState={{ selected: style === value }}
                  onPress={() => {
                    setPage(0);
                    setPhoto(undefined);
                    setError("");
                    setStyle(value);
                  }}
                  style={[
                    styles.action,
                    {
                      backgroundColor: value === style ? "#203e36" : "#eee7da",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.title,
                      { color: value === style ? "#fffdf8" : "#203e36" },
                    ]}
                  >
                    {value || "全部"}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          {current.rows.map((item) => (
            <View key={item.id} style={{ gap: 6 }}>
              <Text style={styles.title}>
                {item.author} · {item.work} · {item.style}
              </Text>
              <Text style={styles.body}>
                {[
                  item.grade,
                  item.edition,
                  item.source,
                  item.license,
                  item.credit,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {photo?.id === item.id ? (
                <Image
                  source={{ uri: photo.uri }}
                  resizeMode="contain"
                  accessibilityLabel={"在线范字" + item.author}
                  style={{ width: "100%", aspectRatio: 1 }}
                  onError={() => {
                    setPhoto(undefined);
                    setError("图片无法显示。");
                  }}
                />
              ) : item.image && !busy ? (
                <Action title="加载字图" press={() => view(item)} />
              ) : !item.image ? (
                <Text style={styles.body}>仅有出处，暂无图片</Text>
              ) : null}
            </View>
          ))}
          {!busy && page > 0 && (
            <Action
              title="上一页"
              press={() => {
                setPhoto(undefined);
                setError("");
                setPage(page - 1);
              }}
            />
          )}
          {!busy && current.hasNext && (
            <Action
              title="下一页"
              press={() => {
                setPhoto(undefined);
                setError("");
                setPage(page + 1);
              }}
            />
          )}
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  card: { padding: 12, borderRadius: 6, backgroundColor: "#fffdf8", gap: 12 },
  action: {
    padding: 12,
    minHeight: 48,
    alignItems: "center",
    backgroundColor: "#eee7da",
    borderRadius: 6,
  },
  title: { fontSize: 17, fontWeight: "600", color: "#203e36" },
  body: { fontSize: 15, lineHeight: 22, color: "#625949" },
});
