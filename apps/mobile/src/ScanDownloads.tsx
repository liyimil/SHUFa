import { useState, useEffect } from "react";
import { Alert, Text, Pressable, View } from "react-native";
import { ScrollViewer } from "./ScrollViewer";
import { fetch as send } from "expo/fetch";
import { CatalogRequest } from "./catalog-request";
import { downloads, scanUsage, scanUri } from "./scan-storage";

function amount(n: number) {
  return n === 0
    ? "0 B"
    : n < 1024 * 1024
      ? Math.ceil(n / 1024) + " KB"
      : (n / 1048576).toFixed(1) + " MB";
}
function Action({ label, press }: { label: string; press: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      style={{ backgroundColor: "#eee7da", padding: 14, borderRadius: 6 }}
    >
      <Text style={{ textAlign: "center", fontSize: 16, color: "#252f2a" }}>
        {label}
      </Text>
    </Pressable>
  );
}
function measure() {
  try {
    return scanUsage();
  } catch {
    return null;
  }
}
export function ScanStorage() {
  const [size, setSize] = useState<number | null>();
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSize(measure()));
    return () => cancelAnimationFrame(frame);
  }, []);
  function clear() {
    try {
      setSize(scanUsage(true));
    } catch {
      setSize(measure());
      Alert.alert("清理未完成", "请稍后重试。");
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontSize: 17, color: "#252f2a" }}>
        高清原帖缓存 ·{" "}
        {size === undefined
          ? "统计中"
          : size === null
            ? "暂时无法读取"
            : amount(size)}
      </Text>
      <Text style={{ color: "#625949" }}>
        仅统计下载的馆藏图片，不含内置碑帖和个人作品。系统可能在空间不足时回收缓存。
      </Text>
      {size === null ? (
        <Action label="重新统计缓存" press={() => setSize(measure())} />
      ) : (
        size !== undefined &&
        size > 0 && (
          <Action
            label="清理原帖缓存"
            press={() =>
              Alert.alert(
                "清理下载的高清原帖？",
                "再次查看需重新下载。保留作品、收藏、字单和练习记录。",
                [{ text: "取消" }, { text: "清理", onPress: clear }],
              )
            }
          />
        )
      )}
    </View>
  );
}

export function ScanDownloads() {
  const [request] = useState(() => new CatalogRequest());
  const [busy, setBusy] = useState("");
  const [preview, setPreview] = useState<{ id: string; uri: string }>();
  const [error, setError] = useState("");
  useEffect(() => () => request.cancel(), [request]);
  function open(id: string, online: boolean) {
    setPreview(undefined);
    setBusy(id);
    setError("");
    void request.run(
      (signal) => scanUri(id, signal, online ? send : undefined),
      (uri) =>
        uri
          ? setPreview({ id, uri })
          : setError("本机没有可用缓存，可联网下载。"),
      () => setError("原帖暂不可用，请检查网络或存储后重试。"),
      () => setBusy(""),
    );
  }
  if (!downloads.length) return null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={{ fontSize: 19 }}>高清馆藏 · 克利夫兰艺术博物馆</Text>
      <Text>点下载才向馆方请求指定图片，不发送照片、字单或练习记录。</Text>
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
      {downloads.map((item) => (
        <View key={item.accession} style={{ gap: 8 }}>
          <Text>
            {item.title} · {item.accession} · CC0
          </Text>
          <Text>{item.credit}</Text>
          {preview?.id === item.accession && (
            <ScrollViewer
              scan={{
                uri: preview.uri,
                title: item.title,
                width: item.width,
                height: item.height,
              }}
              close={() => setPreview(undefined)}
              onFailure={() => {
                setPreview(undefined);
                setError("原图无法显示，请重新查看缓存或联网下载。");
              }}
            />
          )}
          {busy === item.accession ? (
            <Action
              label="取消加载"
              press={() => {
                request.cancel();
                setBusy("");
              }}
            />
          ) : (
            <>
              <Action
                label="查看本地缓存"
                press={() => open(item.accession, false)}
              />
              <Action
                label={"联网下载 · " + amount(item.bytes)}
                press={() => open(item.accession, true)}
              />
            </>
          )}
        </View>
      ))}
    </View>
  );
}
