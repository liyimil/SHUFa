import { useEffect, useState } from "react";
import { AppState, Pressable, Text, View, StyleSheet } from "react-native";
import { GlyphInspector } from "./GlyphInspector";
import { fetch as send } from "expo/fetch";
import { CatalogRequest } from "./catalog-request";
import {
  readPublicCatalog,
  catalogPage,
  readOnlineGlyph,
  readPublicPair,
  type OnlineGlyph,
  type PublicItem,
} from "./public-catalog";

export const publicCatalog = process.env.EXPO_PUBLIC_CATALOG_URL?.trim() ?? "";

function Action({
  title,
  press,
  disabled = false,
}: {
  title: string;
  press: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={press}
      style={[styles.action, disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.title}>{title}</Text>
    </Pressable>
  );
}

export function OnlineLookup({ char }: { char: string }) {
  const [request] = useState(() => new CatalogRequest());
  const [result, setResult] =
    useState<Awaited<ReturnType<typeof readPublicCatalog>>>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState<{ id: string; pair: boolean }>();
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const [style, setStyle] = useState("");
  const [anchor, setAnchor] = useState<PublicItem>();
  const [preview, setPreview] = useState<
    [OnlineGlyph] | [OnlineGlyph, OnlineGlyph]
  >();
  const current = catalogPage(result?.items ?? [], page, style);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "background") return;
      request.cancel();
      setBusy(false);
      setPreview(undefined);
    });
    return () => {
      request.cancel();
      subscription.remove();
    };
  }, [request]);
  function clear() {
    request.cancel();
    setBusy(false);
    setLoading(undefined);
    setResult(undefined);
    setAnchor(undefined);
    setPreview(undefined);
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
    setLoading({ id: item.id, pair: false });
    setPreview(undefined);
    setError("");
    setBusy(true);
    void request.run(
      (signal) => readOnlineGlyph(publicCatalog, item, signal, send),
      (glyph) => setPreview([glyph]),
      () => setError("字图不可用，请重查目录。"),
      () => setBusy(false),
    );
  }
  function compare(item: PublicItem) {
    if (!result || !anchor) return;
    setLoading({ id: item.id, pair: true });
    setPreview(undefined);
    setBusy(true);
    setError("");
    void request.run(
      (signal) =>
        readPublicPair(
          publicCatalog,
          result.items,
          [anchor.id, item.id],
          signal,
          send,
        ),
      setPreview,
      () => setError("未能加载两张字图，可重试或重新查询目录。"),
      () => setBusy(false),
    );
  }
  const cancel = (
    <Action
      title="取消加载"
      press={() => {
        request.cancel();
        setBusy(false);
      }}
    />
  );
  const notice = error ? (
    <Text accessibilityLiveRegion="polite" style={styles.body}>
      {error}
    </Text>
  ) : null;
  return (
    <View style={styles.card}>
      <Text style={styles.body}>
        查询只发送「{char}
        」至公开目录。全屏临写加载一张图，联网并排重新加载两张图。仅供对照，不保存字图或记录练习。
      </Text>
      {busy ? (
        cancel
      ) : (
        <Action
          title={result ? "收起在线结果" : "联网查「" + char + "」"}
          press={result ? clear : search}
        />
      )}
      {!result && notice}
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
          {current.choices.length > 1 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {["", ...current.choices].map((value) => (
                <Pressable
                  key={value || "all"}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected: style === value }}
                  onPress={() => {
                    setPage(0);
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
          {anchor && (
            <View style={{ gap: 6 }}>
              <Text style={styles.title}>
                已选左图 · {anchor.author} · {anchor.work} · {anchor.style}
              </Text>
              <Text style={styles.body}>
                {[
                  anchor.grade,
                  anchor.edition,
                  anchor.source,
                  anchor.license,
                  anchor.credit,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              <Action
                disabled={busy}
                title="取消左图选择"
                press={() => {
                  setError("");
                  setAnchor(undefined);
                }}
              />
            </View>
          )}
          {preview && (
            <GlyphInspector
              online={preview}
              char={result.canonical ?? char}
              close={() => setPreview(undefined)}
            />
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
              {loading?.id === item.id && notice}
              {item.image ? (
                busy && loading?.id === item.id && !loading.pair ? (
                  cancel
                ) : (
                  <Action
                    disabled={busy}
                    title="加载字图 · 全屏临写"
                    press={() => view(item)}
                  />
                )
              ) : (
                <Text style={styles.body}>仅有出处，暂无图片</Text>
              )}
              {item.image &&
                item.id !== anchor?.id &&
                result.items.some(
                  (other) => other.id !== item.id && other.image,
                ) &&
                (busy && loading?.id === item.id && loading.pair ? (
                  cancel
                ) : (
                  <Action
                    disabled={busy}
                    title={anchor ? "联网并排 · 以此为右图" : "选作对照左图"}
                    press={() => {
                      setError("");
                      if (anchor) compare(item);
                      else setAnchor(item);
                    }}
                  />
                ))}
            </View>
          ))}
          {!busy && page > 0 && (
            <Action
              title="上一页"
              press={() => {
                setError("");
                setPage(page - 1);
              }}
            />
          )}
          {!busy && current.hasNext && (
            <Action
              title="下一页"
              press={() => {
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
