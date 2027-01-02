import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AppState,
  BackHandler,
  Image,
  Keyboard,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Directory, File, Paths } from "expo-file-system";
import type { ArtworkDraft } from "./artwork-draft";
import { createExpoArtworkDraftStore } from "./artwork-draft-storage";
import { useFonts } from "expo-font";
import { MaShanZheng_400Regular } from "@expo-google-fonts/ma-shan-zheng";
import { LongCang_400Regular } from "@expo-google-fonts/long-cang";
import Capture from "./App";
import {
  families,
  commitNotebook,
  sampleRef,
  sourceId,
  newNotebook,
  finishIntroduction,
  grids,
  photoName,
  stagedPhotoAction,
  removeStudyPhoto,
  type Entry,
  fonts,
  lessons,
  lookup,
  restore,
  same,
  type Notebook,
  type Sample,
} from "./study";
import { fontLicense } from "./study-fonts";
import { matchingWorks, resolveSearch } from "./collection";
import { GlyphInspector } from "./GlyphInspector";
import { ScrollViewer } from "./ScrollViewer";
import { PracticeGrid } from "./PracticeGrid";
import { ScanDownloads, ScanStorage } from "./ScanDownloads";
import { readingNotes } from "./reading";
import { allWorks, galleryResults, type GalleryFilter } from "./gallery";
import { OnlineLookup, publicCatalog } from "./OnlineLookup";
import { PracticeCalendar } from "./PracticeCalendar";
import { addToList, editList, listPosition, practiceAt } from "./practice-list";
import {
  historyView,
  type HistoryView,
  recommendPractice,
  toggleReview,
  withoutEntry,
} from "./practice-calendar";
import { dailyTask, editDaily } from "./daily-task";
import { images, LiangImage } from "./LiangImage";
import {
  works,
  originalPositions,
  bannerAspect,
  bannerFrame,
  scriptStyles,
  focusOffset,
  practicePrompt,
  scrolls,
  type MuseumFace,
  type Axis,
} from "./liang";

import { tabs, navigate, selectedTab, type Page } from "./navigation";
const ink = "#252f2a",
  red = "#a23624",
  paper = "#f8f5ee";
const file = new File(Paths.document, "study-v1.json");
const album = new Directory(Paths.document, "study-photos-v1");
function photoFile(id: string) {
  return new File(album, photoName(id));
}
function Review({ item, previous }: { item: Entry; previous?: Entry }) {
  const [open, setOpen] = useState(false);
  if (!item.photo) return null;
  const photos = [{ item, uri: photoFile(item.photo).uri, label: "本次作品" }];
  if (previous?.photo)
    photos.push({
      item: previous,
      uri: photoFile(previous.photo).uri,
      label: "上一次",
    });
  return (
    <>
      <Button
        label={previous ? "放大对比" : "放大作品"}
        soft
        press={() => setOpen(true)}
      />
      {open && (
        <GlyphInspector
          sample={item}
          photos={photos}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
function Photo({ item, label }: { item: Entry; label: string }) {
  const [failed, setFailed] = useState(false);
  if (!item.photo) return null;
  const image = photoFile(item.photo);
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Text style={s.title}>{label}</Text>
      {failed || !image.exists ? (
        <Text style={s.body}>本机图片已丢失或损坏</Text>
      ) : (
        <Image
          accessibilityLabel={label + "：" + item.char}
          source={{ uri: image.uri }}
          onError={() => setFailed(true)}
          style={{ width: "100%", aspectRatio: 1, borderRadius: 8 }}
        />
      )}
      <Text style={s.body}>
        {fonts[item.face]} · {new Date(item.at).toLocaleDateString()}
      </Text>
    </View>
  );
}
function recoverDeletions(history: Entry[]) {
  if (!album.exists) return;
  for (const staged of album.list()) {
    if (!(staged instanceof File)) continue;
    const action = stagedPhotoAction(staged.name, history);
    if (!action) continue;
    if (action.restore)
      staged.moveSync(photoFile(action.id), { overwrite: false });
    else staged.delete();
  }
}
function load() {
  try {
    if (!file.exists) return newNotebook();
    const restored = restore(file.textSync());
    try {
      recoverDeletions(restored.history);
    } catch {
      Alert.alert("作品整理未完成", "请检查存储空间，重启后会重试。");
    }
    return restored;
  } catch {
    return null;
  }
}
function Button({
  label,
  press,
  soft = false,
  selected,
}: {
  label: string;
  press: () => void;
  soft?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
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

function RecordHeading({ sample, at }: { sample: Sample; at?: number }) {
  const date = at === undefined ? null : new Date(at);
  return (
    <View style={s.row}>
      <View
        style={s.recordGlyph}
        importantForAccessibility="no-hide-descendants"
      >
        {sample.face >= 2 ? (
          <LiangImage {...sample} size={60} />
        ) : (
          <Text
            allowFontScaling={false}
            style={{
              color: ink,
              fontFamily: families[sample.face],
              fontSize: 44,
              includeFontPadding: false,
            }}
          >
            {sample.char}
          </Text>
        )}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={s.title}>
          {sample.char} · {fonts[sample.face]}
        </Text>
        {date && (
          <Text style={s.body}>
            {`${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`}
          </Text>
        )}
      </View>
    </View>
  );
}

function Sheet({ sample, grid }: { sample: Sample; grid: string }) {
  const [open, setOpen] = useState(false);
  const size = Math.min(310, useWindowDimensions().width - 72);
  return (
    <>
      <Pressable
        testID="study-sheet"
        style={{ alignSelf: "center", width: size, height: size }}
        accessibilityRole="button"
        accessibilityLabel={"放大查看" + fonts[sample.face] + sample.char}
        onPress={() => setOpen(true)}
      >
        <View style={[s.sheet, { width: size, height: size }]}>
          {sample.face >= 2 && (
            <View style={StyleSheet.absoluteFill}>
              <LiangImage {...sample} size={size} />
            </View>
          )}
          <PracticeGrid grid={grid} ink={sample.face >= 2} />
          {sample.face < 2 && (
            <Text
              allowFontScaling={false}
              style={{
                color: ink,
                fontFamily: families[sample.face],
                fontSize: size * 0.74,
                lineHeight: size * 0.95,
                includeFontPadding: false,
              }}
            >
              {sample.char}
            </Text>
          )}
          <Text
            style={{
              position: "absolute",
              right: 8,
              bottom: 6,
              fontSize: 12,
              color: "#805141",
            }}
          >
            放大 ↗
          </Text>
        </View>
      </Pressable>
      {open && <GlyphInspector sample={sample} close={() => setOpen(false)} />}
    </>
  );
}

function PairZoom({
  char,
  left,
  right,
}: {
  char: string;
  left: MuseumFace;
  right: MuseumFace;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button soft label="并排放大" press={() => setOpen(true)} />
      {open && (
        <GlyphInspector
          sample={{ char, face: left }}
          compareFace={right}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function GalleryControls({
  filter,
  changeFilter,
  results,
}: {
  filter: GalleryFilter;
  changeFilter: (next: GalleryFilter) => void;
  results: ReturnType<typeof galleryResults>;
}) {
  const [expandedFilters, setExpandedFilters] = useState(false);
  const { originals: visibleOffline, texts: visibleOnline } = results;
  return (
    <>
      <View style={s.row}>
        {["", ...results.authors].map((name) => (
          <Button
            key={name}
            label={name || "全部"}
            selected={filter.author === name}
            soft={filter.author !== name}
            press={() => changeFilter({ ...filter, author: name })}
          />
        ))}
      </View>
      <View style={s.row}>
        <Button
          soft={!expandedFilters}
          label={
            expandedFilters
              ? "收起筛选"
              : [filter.period || "朝代", filter.style || "书体"].join(" · ")
          }
          press={() => setExpandedFilters(!expandedFilters)}
        />
        <Button
          label="只看可临写"
          soft={!filter.originalsOnly}
          selected={filter.originalsOnly}
          press={() =>
            changeFilter({ ...filter, originalsOnly: !filter.originalsOnly })
          }
        />
      </View>
      {expandedFilters && (
        <>
          <Text style={s.body}>按原书家时代筛选，拓印年代见作品名。</Text>
          {(["period", "style"] as const).map((key) => (
            <View style={s.row} key={key}>
              {[
                "",
                ...(key === "period" ? results.periods : results.styles),
              ].map((value) => (
                <Button
                  key={value}
                  label={value || (key === "period" ? "全部朝代" : "全部书体")}
                  selected={filter[key] === value}
                  soft={filter[key] !== value}
                  press={() => changeFilter({ ...filter, [key]: value })}
                />
              ))}
            </View>
          ))}
        </>
      )}
      <Text style={s.body}>
        可临写 {visibleOffline.length} 件 · 仅释文 {visibleOnline.length} 件
      </Text>
      {!visibleOffline.length && !visibleOnline.length && (
        <>
          <Text style={s.body}>当前组合没有作品，试试其他书体或朝代。</Text>
          <Button label="清除筛选" press={() => changeFilter(allWorks)} />
        </>
      )}
    </>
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
  const activeTab = selectedTab(page);
  const [input, setInput] = useState("");
  const [char, setChar] = useState("");
  const [options, setOptions] =
    useState<Extract<ReturnType<typeof resolveSearch>, { kind: "choose" }>>();
  const [galleryFilter, setGalleryFilter] = useState(allWorks);
  const [resultFilter, setResultFilter] = useState(allWorks);
  const [resultNeedle, setNeedle] = useState("");
  const gallery = page === "碑帖";
  const needle = gallery ? "" : resultNeedle;
  const filter = gallery ? galleryFilter : resultFilter;
  const galleryOffset = useRef(0);
  const [focus, setFocus] = useState("");
  const [focusId, setFocusId] = useState<string>();
  const content = useRef<ScrollView>(null);
  function changeFilter(value: GalleryFilter) {
    if (gallery) {
      galleryOffset.current = 0;
      setGalleryFilter(value);
    } else setResultFilter(value);
    content.current?.scrollTo({ y: 0, animated: false });
  }
  const resultOffset = useRef(0);
  const restoreResult = useRef<number | null>(null);
  function rememberOffset(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const y = Math.max(0, event.nativeEvent.contentOffset.y);
    if (gallery) galleryOffset.current = y;
    else if (page === "查字结果" && restoreResult.current === null)
      resultOffset.current = y;
  }
  const [sourceFace, setSourceFace] = useState<MuseumFace>(2);
  const scrollOrigins = useRef(
    new Map<
      number,
      { face: MuseumFace; char: string; id?: string; fullscreen: boolean }
    >(),
  );
  const [failedScroll, setFailedScroll] = useState<MuseumFace>();
  const [viewing, setViewing] = useState(false);
  const [viewport, setViewport] = useState(0);
  const [panel, setPanel] = useState<{ top: number; width: number } | null>(
    null,
  );
  useEffect(() => {
    if (page !== "原帖欣赏" || !focus || !panel || !viewport) return;
    const target = focusOffset(
      sourceFace,
      focus,
      panel.top,
      panel.width,
      viewport,
      focusId,
    );
    const frame = requestAnimationFrame(() =>
      content.current?.scrollTo({ y: target, animated: false }),
    );
    return () => cancelAnimationFrame(frame);
  }, [page, focus, focusId, panel, viewport, sourceFace]);
  function viewScroll(c = "", face: Sample["face"] = 2, id?: string) {
    setFocusId(id);
    setFailedScroll(undefined);
    setPanel(null);
    setSourceFace(face === 3 || face === 4 ? face : 2);
    setFocus(c);
    go("原帖欣赏");
  }
  const [preferred, setPreferred] = useState<MuseumFace>();
  const [masterFilter, setMasterFilter] = useState({
    ...allWorks,
    originalsOnly: true,
  });
  const [showFilters, setShowFilters] = useState(false);
  const matches = useMemo(
    () => galleryResults(char, masterFilter, preferred),
    [char, masterFilter, preferred],
  );
  const masters = matches.originals.map((row) => row.face);
  const results = useMemo(
    () => galleryResults(needle, filter),
    [needle, filter],
  );
  const visibleOffline = results.originals;
  const visibleOnline = results.texts;
  const axes: Axis[] = sourceFace === 2 ? [1, 2] : [sourceFace];
  const featured = (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="看梁启超对联书法"
        onPress={() => viewScroll()}
        style={[s.card, s.row]}
      >
        <LiangImage char="永" size={86} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={s.title}>梁启超 · 对联书法</Text>
          <Text style={s.body}>看全联，选字临写 ›</Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="同字对照 · 文徵明与宋理宗的「水」"
        onPress={() => search("水")}
        style={[s.card, s.row]}
      >
        <View style={{ flex: 1, gap: 5 }}>
          <Text style={s.title}>同字对照 · 水</Text>
          <Text style={s.body}>文徵明与宋理宗 ›</Text>
        </View>
        <LiangImage char="水" face={3} size={58} />
        <LiangImage char="水" face={4} size={58} />
      </Pressable>
      <View style={s.row}>
        {([3, 4] as const).map((face) => (
          <Button
            key={face}
            soft
            label={fonts[face]}
            press={() => viewScroll("", face)}
          />
        ))}
      </View>
    </>
  );
  function browse(value = "") {
    if (!value) {
      galleryOffset.current = 0;
      setGalleryFilter(allWorks);
      go("碑帖");
      return;
    }
    setNeedle(value);
    setResultFilter(allWorks);
    go("碑帖导览");
  }
  function openSource(url: string) {
    void Linking.openURL(url).catch(() =>
      Alert.alert(
        "暂时无法打开馆藏页面",
        "请检查网络或浏览器，仍可离线查看释文索引。",
      ),
    );
  }
  const grid = book.grid ?? grids[0];
  const [notice, setNotice] = useState("");
  const [profile, setProfile] = useState<HistoryView>("all");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyLimit, setHistoryLimit] = useState(12);
  function selectProfile(next: HistoryView) {
    setProfile(next);
    setHistoryQuery("");
    setHistoryLimit(12);
  }
  const [selectedDay, setSelectedDay] = useState(() => new Date());
  const records = useMemo(
    () => historyView(book.history, profile, selectedDay, historyQuery),
    [book.history, profile, selectedDay, historyQuery],
  );
  const photosOnly = profile === "photos";
  const [date, setDate] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setDate(new Date());
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    const timer = setTimeout(
      refresh,
      new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate() + 1,
      ).getTime() -
        Date.now() +
        50,
    );
    return () => {
      subscription.remove();
      clearTimeout(timer);
    };
  }, [date]);
  const today = lessons[date.getDate() % lessons.length]!;
  const task = dailyTask(book, date);
  const daily = task.sample;
  const review = useMemo(() => recommendPractice(book, date), [book, date]);
  const dailyBox = works[daily.face][daily.char]!;
  const scan = scrolls[dailyBox.axis];
  const frame = bannerFrame(dailyBox);
  const current = book.current;
  const list = book.list ?? [];
  const position = listPosition(book);
  const inList =
    current && book.resumeId && list[position] && same(current, list[position]);
  function resume(index: number) {
    if (save(practiceAt(book, index))) {
      go("习字");
      if (page === "习字") content.current?.scrollTo({ y: 0, animated: false });
    }
  }
  function listButton(sample: Sample) {
    const added = list.some((item) => same(item, sample));
    return (
      <Button
        label={added ? "查看字单" : "加入字单"}
        soft
        press={() => {
          if (added) {
            setViewing(false);
            go("我的字单", sample.char, sourceId(sample));
          } else save(addToList(book, sample));
        }}
      />
    );
  }
  const heroSample = current ?? daily;
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.2;
  const attempts = current
    ? book.history.filter((row) => same(row, current)).length
    : 0;
  function save(next: Notebook) {
    try {
      if (!initial) throw new Error();
      if (
        next.introduction &&
        (next.current ||
          next.history.length ||
          next.saved.length ||
          next.list?.length)
      )
        next = finishIntroduction(next);
      const pending = new File(Paths.document, "study-v1-pending.json");
      commitNotebook(next, {
        write: (data) => pending.write(data),
        read: () => pending.textSync(),
        replace: () => pending.moveSync(file, { overwrite: true }),
      });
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
  function archive(draft: ArtworkDraft) {
    if (!draft.reference || !initial) return;
    const id =
      draft.uploadRequestId +
      (draft.mimeType === "image/png"
        ? ".png"
        : draft.mimeType === "image/webp"
          ? ".webp"
          : ".jpg");
    if (book.history.some((item) => item.photo === id)) {
      Alert.alert(
        "这张草稿已保存",
        "可在「我的」查看，重新拍摄后可记录下一次。",
      );
      return;
    }
    const destination = photoFile(id);
    if (
      destination.exists ||
      !createExpoArtworkDraftStore().isOwnedImage(draft.uri)
    ) {
      Alert.alert("无法保存图片", "请重新裁切后再试。");
      return;
    }
    let committed = false;
    try {
      album.create({ idempotent: true, intermediates: true });
      new File(draft.uri).copySync(destination, { overwrite: false });
      if (
        destination.size !== draft.fileSize ||
        destination.md5?.toLowerCase() !== draft.localChecksum
      )
        throw new Error();
      committed = save({
        ...book,
        history: [
          { ...draft.reference, at: Date.now(), photo: id },
          ...book.history,
        ],
      });
      if (committed)
        Alert.alert(
          "已保存到「我的」",
          "仅保留本机裁切图，不会上传。放弃草稿不会删除这份作品。",
          [{ text: "知道了" }],
        );
    } catch {
      Alert.alert("图片保存失败", "请检查草稿与本机存储空间。");
    } finally {
      if (!committed && destination.exists) {
        try {
          destination.delete();
        } catch {
          Alert.alert("未能清除不完整的本机副本");
        }
      }
    }
  }
  function removeEntry(item: Entry) {
    const commit = () => {
      const saved = save(withoutEntry(book, item));
      if (saved && records.total === 1) setHistoryQuery("");
      return saved;
    };
    if (item.photo) {
      try {
        const image = photoFile(item.photo);
        const staged = new File(album, "deleting-" + photoName(item.photo));
        if (image.exists) {
          const original = photoFile(item.photo);
          removeStudyPhoto(
            () => image.moveSync(staged, { overwrite: false }),
            commit,
            () => staged.moveSync(original, { overwrite: false }),
            () => staged.delete(),
          );
          return;
        }
        if (staged.exists) throw new Error();
      } catch {
        Alert.alert("作品整理未完成", "请检查存储空间，重启后会重试。");
        return;
      }
    }
    commit();
  }
  function go(next: Page, originChar = focus, id?: string, fullscreen = false) {
    const route = navigate(stack, next, fullscreen);
    if (page === "原帖欣赏") {
      scrollOrigins.current.set(fullscreen ? route.length - 1 : stack.length, {
        face: sourceFace,
        char: originChar,
        id: id ?? (originChar === focus ? focusId : undefined),
        fullscreen,
      });
    }
    restoreResult.current = null;
    if (next === "查字结果") resultOffset.current = 0;
    Keyboard.dismiss();
    setNotice("");
    if (next === "查字") {
      setInput("");
      setOptions(undefined);
      if (page === "查字") content.current?.scrollTo({ y: 0, animated: false });
    }
    setStack(route);
  }
  const back = useCallback(() => {
    Keyboard.dismiss();
    if (stack.at(-2) === "原帖欣赏") {
      const origin = scrollOrigins.current.get(stack.length - 1);
      if (origin) {
        setPanel(null);
        setFailedScroll(undefined);
        setSourceFace(origin.face);
        setFocus(origin.char);
        setFocusId(origin.id);
        setViewing(origin.fullscreen);
      }
    }
    restoreResult.current =
      stack.at(-2) === "查字结果" ? resultOffset.current : null;
    if (stack.at(-2) === "查字结果") setInput(char || options?.value || "");
    else if (page === "查字结果" || page === "查字") {
      setInput("");
      setOptions(undefined);
    }
    setNotice("");
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, [stack, char, page, options]);
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (stack.length <= 1) return false;
      back();
      return true;
    });
    return () => listener.remove();
  }, [stack.length, back]);
  function search(
    value: string,
    from?: MuseumFace,
    keepChoices = false,
    id?: string,
  ) {
    setMasterFilter({ ...allWorks, originalsOnly: true });
    setShowFilters(false);
    setPreferred(from);
    if (page === "查字结果")
      content.current?.scrollTo({ y: 0, animated: false });
    const result = resolveSearch(value, !!publicCatalog);
    if (result.kind === "transcription") {
      browse(result.value);
      return;
    }
    setInput(result.value);
    setChar(result.kind === "sample" ? result.value : "");
    if (!keepChoices) setOptions(result.kind === "choose" ? result : undefined);
    go("查字结果", from !== undefined ? value : focus, id);
  }
  function start(sample: Sample) {
    if (save({ ...book, current: sampleRef(sample) })) go("习字");
  }
  function favorite(sample: Sample, suffix = "") {
    const saved = book.saved.some((item) => same(item, sample));
    return (
      <Button
        soft
        label={(saved ? "取消收藏" : "收藏") + suffix}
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
  function strip(text: string, from?: MuseumFace) {
    return (
      <View style={s.row}>
        {[...text].map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityLabel={"查" + c}
            onPress={() => search(c, from)}
            style={s.tile}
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
        placeholder={compact ? "单字或短句" : "输入一个汉字，或粘贴短句"}
        placeholderTextColor="#796e62"
        style={s.input}
        value={input}
        onChangeText={(value) => {
          setInput(value);
          setOptions(undefined);
        }}
        onSubmitEditing={(event) => search(event.nativeEvent.text)}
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
        {book.introduction && (
          <View style={{ gap: 8 }}>
            <Text style={s.title}>第一次来，先看两种「水」</Text>
            <Text style={s.body}>
              并排看文徵明和宋理宗的写法。没带笔也能先收藏，回到「我的」再练。
            </Text>
            <View style={s.row}>
              <Button
                label="看两种写法"
                press={() => {
                  save(finishIntroduction(book));
                  search("水");
                }}
              />
              <Button
                soft
                label="跳过引导"
                press={() => save(finishIntroduction(book))}
              />
            </View>
          </View>
        )}
        {(current || !task.skipped) && (
          <View
            style={[
              s.hero,
              compact && {
                flexDirection: "column-reverse",
                alignItems: "stretch",
              },
            ]}
          >
            <View style={{ flexShrink: 1, flexGrow: 1, gap: 8 }}>
              <Text style={{ color: "#e9c98d", letterSpacing: 2 }}>
                {current ? "上次选字" : task.done ? "今日已练" : "每日一字"}
              </Text>
              <Text style={{ color: paper, fontFamily: "Ma", fontSize: 28 }}>
                {current
                  ? "临写「" + current.char + "」"
                  : "今日临写 · " + daily.char}
              </Text>
              <Text style={{ color: "#f0e9db", lineHeight: 22 }}>
                {fonts[heroSample.face]}
              </Text>
              {attempts > 0 && (
                <Text style={{ color: "#dfdfcf" }}>已记录 {attempts} 次</Text>
              )}
              <Button
                label={
                  current ? "继续练习" : task.done ? "再练一次" : "开始临摹"
                }
                press={() => (current ? go("习字") : start(heroSample))}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"查看" + heroSample.char + "的写法"}
              onPress={() =>
                search(
                  heroSample.char,
                  heroSample.face === 0 || heroSample.face === 1
                    ? undefined
                    : heroSample.face,
                )
              }
              style={{
                alignSelf: "center",
                padding: 5,
                borderColor: "#b59b72",
                borderWidth: 1,
              }}
            >
              {heroSample.face >= 2 ? (
                <LiangImage
                  sourceId={
                    "sourceId" in heroSample ? heroSample.sourceId : undefined
                  }
                  char={heroSample.char}
                  face={heroSample.face}
                  size={compact ? 92 : 116}
                />
              ) : (
                <Text
                  allowFontScaling={false}
                  style={{
                    fontFamily: families[heroSample.face],
                    fontSize: 100,
                    color: paper,
                  }}
                >
                  {heroSample.char}
                </Text>
              )}
            </Pressable>
          </View>
        )}
        {task.skipped ? (
          <View style={s.row}>
            <Text style={s.body}>今日已跳过 · 明天再练</Text>
            <Button
              soft
              label="恢复今日任务"
              press={() => save(editDaily(book, date, "restore"))}
            />
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {current && (
              <Text style={s.body}>
                {task.done ? "今日已练" : "每日一字"} · 「{daily.char}」
                {fonts[daily.face]}
              </Text>
            )}
            <View style={s.row}>
              {current && (
                <Button
                  soft
                  label={task.done ? "再练今日字" : "练今日字"}
                  press={() => start(daily)}
                />
              )}
              {favorite(daily, "「" + daily.char + "」")}
              <Button
                soft
                label="换一字"
                press={() => save(editDaily(book, date, "next"))}
              />
              {!task.done && (
                <Button
                  soft
                  label="今天跳过"
                  press={() => save(editDaily(book, date, "skip"))}
                />
              )}
            </View>
          </View>
        )}
        {review && (
          <View style={s.card}>
            <Text style={s.title}>
              温习「{review.item.char}」 · {fonts[review.item.face]}
            </Text>
            <Text style={s.body}>
              {review.marked
                ? "重点复习 · "
                : review.favorite
                  ? "已收藏 · "
                  : ""}
              上次练习是 {review.days} 天前
            </Text>
            <Button label="重温这个字" soft press={() => start(review.item)} />
            {review.marked && (
              <Button
                soft
                label="取消重点复习"
                press={() => save(toggleReview(book, review.item))}
              />
            )}
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"每日一帖，定位" + daily.char}
          onPress={() => viewScroll(daily.char, daily.face)}
          style={{ gap: 8 }}
        >
          <View style={[s.row, { justifyContent: "space-between" }]}>
            {heading("每日一帖")}
            <Text style={{ color: red, letterSpacing: 1 }}>
              {date.getMonth() + 1} 月 {date.getDate()} 日
            </Text>
          </View>
          <View
            style={{
              aspectRatio: bannerAspect,
              width: "100%",
              overflow: "hidden",
              backgroundColor: "#ebe2d5",
              borderRadius: 4,
            }}
          >
            <Image
              source={images[dailyBox.axis]}
              resizeMode="stretch"
              style={{
                position: "absolute",
                left: `${(-100 * frame.x) / frame.width}%`,
                top: `${(-100 * frame.y) / frame.height}%`,
                width: `${(100 * scan.width) / frame.width}%`,
                height: `${(100 * scan.height) / frame.height}%`,
              }}
            />
          </View>
          <Text style={s.title}>{fonts[daily.face]}</Text>
          <Text style={s.body}>
            {scriptStyles[daily.face]} · 在原帖中看「{daily.char}」 ›
          </Text>
        </Pressable>
        {heading("馆藏选读")}
        {featured}
        {heading("选字入帖 · " + today.name)}
        {strip(today.text)}
        <Text style={s.body}>点一个字，看看两种写法。</Text>
        <Button soft label="精选碑帖 · 按书家看帖" press={() => browse()} />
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
    ) : page === "查字" || page === "查字结果" ? (
      <>
        {searchBox}
        {!!publicCatalog &&
          page === "查字结果" &&
          /^\p{Script=Han}$/u.test(input.trim()) && (
            <OnlineLookup key={input.trim()} char={input.trim()} />
          )}
        {options && (
          <>
            <Text style={{ color: options.choices.length ? ink : red }}>
              {options.hint}
            </Text>
            {!!options.choices.length && (
              <View style={s.row}>
                {options.choices.map((letter) => (
                  <Button
                    key={letter}
                    label={letter}
                    selected={char === letter}
                    soft={char !== letter}
                    press={() => search(letter, undefined, true)}
                  />
                ))}
              </View>
            )}
          </>
        )}
        {page === "查字结果" &&
        char &&
        input.trim().normalize("NFC") === char ? (
          <>
            {matches.authors.length > 1 && (
              <>
                <View style={s.row}>
                  <Button
                    soft
                    label={showFilters ? "收起原帖筛选" : "书家 · 书体"}
                    press={() => setShowFilters(!showFilters)}
                  />
                  {masters.length >= 2 && (
                    <PairZoom
                      char={char}
                      left={masters[0]!}
                      right={masters[1]!}
                    />
                  )}
                </View>
                {showFilters &&
                  (["author", "style"] as const).map((key) => (
                    <View key={key} style={s.row}>
                      {[
                        "",
                        ...(key === "author"
                          ? matches.authors
                          : matches.styles),
                      ].map((value) => (
                        <Button
                          key={value}
                          label={
                            value ||
                            (key === "author" ? "全部书家" : "全部书体")
                          }
                          selected={masterFilter[key] === value}
                          soft={masterFilter[key] !== value}
                          press={() =>
                            setMasterFilter({ ...masterFilter, [key]: value })
                          }
                        />
                      ))}
                    </View>
                  ))}
                {masterFilter.author || masterFilter.style ? (
                  <Button
                    soft
                    label={
                      masters.length ? "清除原帖筛选" : "无匹配原帖 · 清除筛选"
                    }
                    press={() =>
                      setMasterFilter({ ...allWorks, originalsOnly: true })
                    }
                  />
                ) : null}
              </>
            )}
            {masters.length > 1 && (
              <>
                {heading("「" + char + "」同字对照")}
                <View style={s.row}>
                  {masters.map((face) => (
                    <Pressable
                      key={face}
                      accessibilityRole="button"
                      accessibilityLabel={
                        "临写" + fonts[face] + char + " · " + scriptStyles[face]
                      }
                      style={{ flex: 1, alignItems: "center", gap: 6 }}
                      onPress={() => start({ char, face })}
                    >
                      <LiangImage char={char} face={face} size={112} />
                      <Text style={s.body}>
                        {fonts[face].split("《")[0]} · {scriptStyles[face]}
                      </Text>
                      <Text style={{ color: red, fontSize: 15 }}>临写 ›</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            {masters.flatMap((face) =>
              originalPositions.find(char, face).map(({ id, box: master }) => {
                const sample = { char, face, sourceId: id };
                return (
                  <View key={id} style={s.card}>
                    <Text style={s.title}>
                      {fonts[face]} · {scriptStyles[face]}
                    </Text>
                    <Text style={s.body}>
                      克利夫兰艺术博物馆 · {scrolls[master.axis].side}第{" "}
                      {master.order} 字 · CC0
                    </Text>
                    <Sheet sample={sample} grid="无格" />
                    <View style={s.row}>
                      {favorite(sample)}
                      <Button label="临写原帖" press={() => start(sample)} />
                      {listButton(sample)}
                    </View>
                    <Button
                      soft
                      label="查看原帖位置"
                      press={() => viewScroll(char, face, id)}
                    />
                  </View>
                );
              }),
            )}
            {heading("「" + char + "」的两种字体")}
            <Text style={s.body}>开源字体示范 · 非碑帖原迹</Text>
            {!!matchingWorks(char, "").length && (
              <Button
                soft
                label={"查「" + char + "」的碑帖出处"}
                press={() => browse(char)}
              />
            )}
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
                  {listButton({ char, face })}
                </View>
              </View>
            ))}
          </>
        ) : (
          <>
            <Button soft label="浏览碑帖与书家" press={() => browse()} />
            {heading("按主题选字")}
            {lessons.map((item) => (
              <View style={s.card} key={item.name}>
                <Text style={s.title}>{item.name}</Text>
                {strip(item.text)}
              </View>
            ))}
            {featured}
          </>
        )}
        <Button soft label="字体来源与许可" press={() => go("字体许可")} />
      </>
    ) : page === "原帖欣赏" ? (
      <>
        {heading(sourceFace === 2 ? "梁启超 · 对联书法" : fonts[sourceFace])}
        <Text style={s.body}>
          {scriptStyles[sourceFace]} ·{" "}
          {sourceFace === 2
            ? "纸本墨书，1911 年后。"
            : sourceFace === 3
              ? "约 1525 年，作品名为简称。"
              : "1256 年。行到水窮處，坐看雲起時。"}
          点选框中的字，查看写法。
        </Text>
        {failedScroll === sourceFace ? (
          <>
            <Text style={s.body}>
              原帖未能显示。可以重试，或从下方选字查看其他写法。
            </Text>
            <Button
              soft
              label="重新加载原帖"
              press={() => setFailedScroll(undefined)}
            />
            {strip(Object.keys(works[sourceFace]).join(""), sourceFace)}
          </>
        ) : (
          <>
            {sourceFace !== 2 &&
              strip(Object.keys(works[sourceFace]).join(""), sourceFace)}
            <Text style={s.body}>从右向左，自上而下读帖。</Text>
            {viewing && (
              <ScrollViewer
                face={sourceFace}
                focus={focus}
                focusId={focusId}
                actions={(char, id) => {
                  const sample = { face: sourceFace, char, sourceId: id };
                  return (
                    <>
                      <Button
                        label={"临写「" + char + "」"}
                        press={() => {
                          if (!save({ ...book, current: sampleRef(sample) }))
                            return;
                          setViewing(false);
                          go("习字", char, id, true);
                        }}
                      />
                      {favorite(sample)}
                      {listButton(sample)}
                    </>
                  );
                }}
                close={() => setViewing(false)}
                select={(char, id) => {
                  setViewing(false);
                  search(char, sourceFace, false, id);
                }}
              />
            )}
            <View
              style={{ flexDirection: "row", gap: 6 }}
              onLayout={({ nativeEvent: { layout } }) =>
                setPanel({ top: layout.y, width: layout.width })
              }
            >
              {axes.map((axis) => {
                const scroll = scrolls[axis];
                return (
                  <View
                    key={axis}
                    style={{
                      flex: 1,
                      aspectRatio: scroll.width / scroll.height,
                    }}
                  >
                    <Image
                      source={images[axis]}
                      onError={() => setFailedScroll(sourceFace)}
                      style={{ width: "100%", height: "100%" }}
                      resizeMode="stretch"
                      accessibilityLabel={scroll.side}
                    />
                    {originalPositions
                      .all()
                      .filter(({ box }) => box.axis === axis)
                      .map(({ char: c, box: b, id }) => (
                        <Pressable
                          key={id}
                          accessibilityRole="button"
                          accessibilityLabel={"原帖选字" + c}
                          onPress={() => search(c, sourceFace, false, id)}
                          style={{
                            position: "absolute",
                            left: ((b.x / scroll.width) * 100 +
                              "%") as `${number}%`,
                            top: ((b.y / scroll.height) * 100 +
                              "%") as `${number}%`,
                            width: ((b.size / scroll.width) * 100 +
                              "%") as `${number}%`,
                            aspectRatio: 1,
                            borderColor:
                              focus === c && (!focusId || id === focusId)
                                ? red
                                : "#a2362460",
                            borderWidth:
                              focus === c && (!focusId || id === focusId)
                                ? 3
                                : 1,
                          }}
                        />
                      ))}
                  </View>
                );
              })}
            </View>
          </>
        )}
        <View style={s.card}>
          <Text style={s.title}>读帖提示</Text>
          <Text style={s.body}>{readingNotes[sourceFace]}</Text>
          {failedScroll !== sourceFace && (
            <Button label="全屏对照释文" soft press={() => setViewing(true)} />
          )}
        </View>
        <Text style={s.body}>
          克利夫兰艺术博物馆 ·{" "}
          {sourceFace === 2
            ? "Severance and Greta Millikin Purchase Fund · "
            : ""}
          CC0。单字为馆藏图局部，未重绘。
        </Text>
        {axes.map((axis) => (
          <Button
            soft
            key={axis}
            label={scrolls[axis].side + " · " + scrolls[axis].id + " 馆藏页"}
            press={() =>
              openSource("https://www.clevelandart.org/art/" + scrolls[axis].id)
            }
          />
        ))}
      </>
    ) : gallery || page === "碑帖导览" ? (
      <>
        {heading(needle ? "收录「" + needle + "」的作品" : "按书家看帖")}
        {!!publicCatalog && /^\p{Script=Han}$/u.test(needle) && (
          <OnlineLookup key={needle} char={needle} />
        )}
        {!!needle && (
          <Button label="查看全部碑帖" soft press={() => browse()} />
        )}
        <GalleryControls
          filter={filter}
          results={results}
          changeFilter={changeFilter}
        />
        {!!visibleOffline.length && (
          <>
            {heading("离线原帖")}
            <Text style={s.body}>点字查看写法，或打开全帖看原字位置。</Text>
            {visibleOffline.map(({ face, period }) => {
              const chars = Object.keys(works[face]);
              const example = needle || chars[0]!;
              return (
                <View key={face} style={s.card}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"打开" + fonts[face]}
                    style={s.row}
                    onPress={() => viewScroll(needle, face)}
                  >
                    <LiangImage char={example} face={face} size={76} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={s.title}>{fonts[face]}</Text>
                      <Text style={s.body}>
                        {period} · {scriptStyles[face]} · {chars.length} 个范字
                        · 看全帖 ›
                      </Text>
                    </View>
                  </Pressable>
                  {strip(chars.join(""), face)}
                </View>
              );
            })}
          </>
        )}
        {gallery &&
          publicCatalog !== "" &&
          !filter.author &&
          !filter.period &&
          !filter.style &&
          !filter.originalsOnly && <ScanDownloads />}
        {!!visibleOnline.length && (
          <>
            {heading("释文索引 · 原图需联网")}
            <Text style={s.body}>
              國立故宮博物院，台北 ·
              依馆方释文整理。段号按句号分段，字序不含括注，不是图像坐标。
            </Text>
          </>
        )}
        {visibleOnline.map((work) => {
          const position = work.positions[needle]?.split(":");
          const examples = Object.keys(work.positions)
            .filter((c) => lookup(c))
            .slice(0, 6);
          return (
            <View key={work.accession} style={s.card}>
              <Text style={s.body}>
                {work.period} · {work.author} · {work.style} · 仅释文
              </Text>
              <Text style={s.title}>{work.title}</Text>
              <Text style={s.body}>{work.accession}</Text>
              {position ? (
                <Text style={s.body}>
                  「{needle}」 · 释文第 {position[0]} 段，第 {position[1]} 字
                </Text>
              ) : (
                <>
                  <Text style={s.body}>释文选字 · 点选查看字体示范</Text>
                  {strip(examples.join(""))}
                </>
              )}
              <Button
                label="在浏览器查看馆藏"
                press={() => openSource(work.url)}
              />
            </View>
          );
        })}
        {!!visibleOnline.length && (
          <Button
            soft
            label="释文许可 · CC BY 4.0"
            press={() =>
              openSource("https://creativecommons.org/licenses/by/4.0/")
            }
          />
        )}
      </>
    ) : page === "习字" ? (
      <>
        {current ? (
          <>
            {heading("临写「" + current.char + "」")}
            <Text style={s.body}>
              {fonts[current.face]} ·{" "}
              {current.face >= 2 ? "馆藏局部" : "字体示范"}
            </Text>
            <Sheet sample={current} grid={grid} />
            <View style={s.row}>
              {grids.map((label) => (
                <Button
                  key={label}
                  soft={grid !== label}
                  selected={grid === label}
                  label={label}
                  press={() => {
                    if (grid !== label) save({ ...book, grid: label });
                  }}
                />
              ))}
            </View>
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
                      (attempts + 1) +
                      " 次临写，可在「我的」复习。",
                  );
              }}
            />
            {!!notice && (
              <Text accessibilityLiveRegion="polite" style={s.body}>
                {notice}
              </Text>
            )}
            {inList && (
              <View style={s.row}>
                <Text style={s.body}>
                  字单 · {position + 1} / {list.length}
                </Text>
                {list.length > 1 && (
                  <Button
                    soft
                    label={position + 1 === list.length ? "从头练" : "下一字"}
                    press={() => resume((position + 1) % list.length)}
                  />
                )}
              </View>
            )}
            <Text style={s.body}>
              {practicePrompt(current.char, current.face) ??
                "看清主笔的位置，在纸上写一遍，再对照留白和重心。"}
            </Text>
            {current.face >= 2 && (
              <Button
                soft
                label="查看原帖位置"
                press={() =>
                  viewScroll(current.char, current.face, current.sourceId)
                }
              />
            )}
            <Button soft label="换一个范字" press={() => go("查字")} />
          </>
        ) : (
          <>
            {heading("今天练哪个字？")}
            <Text style={s.body}>
              先选范字，再看格子临写。备好纸笔就能开始。
            </Text>
            <Button label="去查字页选字" press={() => go("查字")} />
          </>
        )}
        {camera}
        {current && listButton(current)}
        {(!current || !list.some((s) => same(s, current))) && (
          <Button
            soft
            label={"我的字单 · " + list.length}
            press={() => go("我的字单")}
          />
        )}
      </>
    ) : page === "我的字单" ? (
      <>
        {heading("按顺序临写 · " + list.length + " 字")}
        <Text style={s.body}>
          从全屏看帖或查字结果加入喜欢的写法。切换范字不记次数，移出字单也不会删除练习。
        </Text>
        {!!list.length && (
          <Button
            label={book.resumeId ? "继续字单" : "开始字单"}
            press={() => resume(position)}
          />
        )}
        <Button soft label="查字添加" press={() => go("查字")} />
        {list.map((item, index) => (
          <View style={s.card} key={sourceId(item)}>
            <Text style={s.body}>
              第 {index + 1} 字
              {book.resumeId && position === index ? " · 上次练到这里" : ""}
            </Text>
            <RecordHeading sample={item} />
            <View style={s.row}>
              <Button label="从这里练" press={() => resume(index)} />
              {index > 0 && (
                <Button
                  soft
                  label="上移"
                  press={() => save(editList(book, index, "up"))}
                />
              )}
              {index + 1 < list.length && (
                <Button
                  soft
                  label="下移"
                  press={() => save(editList(book, index, "down"))}
                />
              )}
              <Button
                soft
                label="移出"
                press={() => save(editList(book, index, "remove"))}
              />
            </View>
          </View>
        ))}
      </>
    ) : page === "我的" ? (
      <>
        <Text style={s.body}>收藏和临写记录只保存在本机。</Text>
        {!!list.length && (
          <Button
            soft
            label={"我的字单 · " + list.length}
            press={() => go("我的字单")}
          />
        )}
        <View style={s.row}>
          <Button
            label="全部记录"
            soft={profile !== "all"}
            press={() => selectProfile("all")}
          />
          <Button
            label="我的作品"
            soft={!photosOnly}
            press={() => selectProfile("photos")}
          />
          <Button
            label="练习日历"
            soft={profile !== "calendar"}
            press={() => {
              selectProfile("calendar");
              setSelectedDay(new Date());
            }}
          />
        </View>
        {profile === "calendar" && (
          <PracticeCalendar
            history={book.history}
            today={date}
            selected={selectedDay}
            choose={(day) => {
              setSelectedDay(day);
              selectProfile("calendar");
            }}
          />
        )}
        {profile === "all" && (
          <>
            {heading("收藏 · " + book.saved.length)}
            {!book.saved.length && (
              <Button soft label="去查字页收藏" press={() => go("查字")} />
            )}
            {book.saved.map((item) => (
              <View style={s.card} key={sourceId(item)}>
                <RecordHeading sample={item} />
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
          </>
        )}
        {photosOnly && !records.total && (
          <Text style={s.body}>
            选好范字，在「习字 → 拍字对比」裁切后，点保存即可在这里复盘。
          </Text>
        )}
        {(records.total > 1 || (!!historyQuery && records.total > 0)) && (
          <>
            <View style={s.row}>
              <TextInput
                accessibilityLabel="按字筛选练习记录"
                placeholder="按字回看，可输入多个字"
                placeholderTextColor="#796e62"
                style={s.input}
                value={historyQuery}
                onChangeText={(text) => {
                  setHistoryLimit(12);
                  setHistoryQuery(text);
                }}
                returnKeyType="done"
              />
              {!!historyQuery && (
                <Button
                  soft
                  label="清除筛选"
                  press={() => {
                    Keyboard.dismiss();
                    setHistoryQuery("");
                    setHistoryLimit(12);
                  }}
                />
              )}
            </View>
            {!!historyQuery.trim() && (
              <Text accessibilityLiveRegion="polite" style={s.body}>
                {records.invalid
                  ? "请输入汉字。"
                  : records.rows.length
                    ? "匹配记录 · " + records.rows.length
                    : "当前范围没有这些字的记录。"}
              </Text>
            )}
          </>
        )}
        {records.rows
          .slice(0, historyLimit)
          .map(({ item, previous, index: i }) => {
            const marked = book.reviewIds?.includes(sourceId(item));
            return (
              <View key={item.photo ?? item.at + ":" + i} style={s.card}>
                <RecordHeading sample={item} at={item.at} />
                {item.photo && (
                  <View style={s.row}>
                    {previous && (
                      <Photo
                        key={previous.photo}
                        item={previous}
                        label="上一次"
                      />
                    )}
                    <Photo item={item} label="本次作品" />
                  </View>
                )}
                <View style={s.row}>
                  {item.photo && <Review item={item} previous={previous} />}
                  <Button label="再练" press={() => start(item)} />
                  <Button
                    soft
                    label={marked ? "取消重点复习" : "标为重点复习"}
                    press={() => save(toggleReview(book, item))}
                  />
                  <Button
                    soft
                    label="删除记录"
                    press={() =>
                      Alert.alert(
                        "删除这次练习？",
                        item.photo
                          ? "同时删除这份本机作品，保留独立草稿和相册原图。"
                          : "不会删除收藏。",
                        [
                          { text: "取消" },
                          {
                            text: "删除",
                            onPress: () => removeEntry(item),
                          },
                        ],
                      )
                    }
                  />
                </View>
              </View>
            );
          })}
        {records.rows.length > historyLimit && (
          <Button
            soft
            label={
              "查看更多记录 · 还有 " +
              (records.rows.length - historyLimit) +
              " 条"
            }
            press={() => setHistoryLimit((n) => n + 12)}
          />
        )}
        <Button soft label="字体来源与许可" press={() => go("字体许可")} />
        <ScanStorage />
        {process.env.EXPO_PUBLIC_ANDROID_PREVIEW_NUMBER && (
          <Text style={s.body}>
            {publicCatalog ? "联网目录版" : "离线预览版"} ·{" "}
            {process.env.EXPO_PUBLIC_ANDROID_PREVIEW_NUMBER}
          </Text>
        )}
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
            <Capture sample={current} archive={archive} />
          </>
        ) : (
          <>
            <View
              style={{
                paddingHorizontal: 20,
                paddingVertical: 12,
                flexDirection: "row",
                flexWrap: "wrap",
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
              {page === "原帖欣赏" && failedScroll !== sourceFace && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="全屏看帖"
                  hitSlop={8}
                  style={{ marginLeft: "auto", paddingVertical: 6 }}
                  onPress={() => setViewing(true)}
                >
                  <Text style={{ color: red, fontSize: 16 }}>全屏看帖</Text>
                </Pressable>
              )}
            </View>
            <ScrollView
              ref={content}
              scrollEventThrottle={16}
              onScroll={
                page === "查字结果" || gallery ? rememberOffset : undefined
              }
              onScrollEndDrag={rememberOffset}
              onMomentumScrollEnd={rememberOffset}
              onContentSizeChange={() => {
                if (gallery && galleryOffset.current > 0) {
                  content.current?.scrollTo({
                    y: galleryOffset.current,
                    animated: false,
                  });
                }
                if (page !== "查字结果" || restoreResult.current === null)
                  return;
                content.current?.scrollTo({
                  y: restoreResult.current,
                  animated: false,
                });
                restoreResult.current = null;
              }}
              onLayout={({ nativeEvent: { layout } }) =>
                setViewport(layout.height)
              }
              key={page === "碑帖导览" ? page + needle : page}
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
                  accessibilityLabel={tab === "查字" ? "查字页" : tab}
                  accessibilityState={{ selected: activeTab === tab }}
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
                      backgroundColor: tab === activeTab ? red : "transparent",
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: "600",
                      color: tab === activeTab ? red : ink,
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
  recordGlyph: {
    width: 60,
    height: 60,
    backgroundColor: "#f4eee3",
    borderRadius: 6,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  tile: {
    flexGrow: 1,
    minWidth: 44,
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
    borderRadius: 6,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  card: {
    padding: 14,
    gap: 12,
    borderRadius: 6,
    backgroundColor: "#fffcf6",
    borderWidth: 1,
    borderColor: "#ebe2d5",
  },
  button: {
    backgroundColor: red,
    borderRadius: 6,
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
    borderWidth: 1,
    borderColor: "#cc9984",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#fffcf6",
  },
});
