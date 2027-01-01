import { authenticityLabels } from "@calligraphy/api-contract";
import { CatalogRequest } from "./catalog-request";
import * as ImagePicker from "expo-image-picker";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  Alert,
  type GestureResponderEvent,
  Image,
  Linking,
  Modal,
  PanResponder,
  Pressable,
  SafeAreaView,
  Share,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  addPracticeAttempt,
  ApiRequestError,
  cancelArtworkUpload,
  candidateCharactersFor,
  confirmArtworkCharacter,
  confirmRepeatCharacter,
  createAnonymousSession,
  createArtworkUpload,
  createFavoriteGroup,
  deleteFavoriteGroup,
  createPractice,
  createPracticeShare,
  type ArtworkMimeType,
  type CatalogFilters,
  type CatalogGlyph,
  type CatalogResult,
  fetchCatalog,
  fetchGlyphDetail,
  favoriteGlyph,
  type FavoriteGlyphItem,
  type FavoriteLibrary,
  type FeedbackKind,
  type FeedbackTicket,
  getPrivacyPreferences,
  type IdentitySession,
  type GlyphDetail,
  listPractices,
  listFavoriteLibrary,
  listFeedback,
  type QualityFinding,
  type StructureMetrics,
  refreshAnonymousSession,
  reorderFavoriteGlyph,
  reorderFavoriteGroup,
  revokePracticeShare,
  submitAdviceFeedback,
  submitFeedback,
  type PracticeView,
  switchPracticeGlyph,
  staleAnalysisIds,
  refreshPracticeAnalysis,
  type PrivacyPreferences,
  type ProductEventName,
  trackProductEvent,
  upgradeAnonymousSession,
  updatePrivacyPreferences,
  placeFavoriteGlyph,
  unfavoriteGlyph,
  waitForPracticeAdvice,
  PracticeChangedError,
  hasPendingAdvice,
  adviceStateChanged,
} from "./api";
import { resumeSubmission, type UploadCheckpoint } from "./upload-resume";
import {
  type ArtworkDraft,
  changeDraftReference,
  clearArtworkDraft,
  markArtworkDraftSubmitted,
  restoreArtworkDraft,
  savePendingUpload,
  saveArtworkDraft,
  updateArtworkDraft,
  verifyDraftContent,
} from "./artwork-draft";
import { createExpoArtworkDraftStore } from "./artwork-draft-storage";
import { pickArtwork, recoverPickerResult } from "./artwork-picker";
import { ArtworkCropEditor, type CropEditorSource } from "./ArtworkCropEditor";
import type { PixelCropRect, QuarterTurn } from "./artwork-crop";
import {
  deleteTemporaryCroppedArtwork,
  renderCroppedArtwork,
} from "./artwork-crop-image";
import {
  adjustComparisonRotation,
  adjustComparisonScale,
  beginComparisonGesture,
  type ComparisonTransform,
  defaultComparisonTransform,
  type GestureSnapshot,
  type TouchPoint,
  updateComparisonGesture,
} from "./comparison-transform";
import { toggleHistoricalAttempt } from "./history-comparison";
import { cleanArtwork, withoutArtwork } from "./artwork-deletion";
import {
  historicalReview,
  type HistoricalAttemptView,
  repeatReview,
  reviewMessage,
  usableAdvice,
} from "./practice-review";
import { issueTargets } from "./issue-targets";
import { families, fonts, same, type Sample } from "./study";
import { LiangImage } from "./LiangImage";
import { InkGuide } from "./InkGuide";
import { DraftReference, referenceAction } from "./DraftReference";
import { baselines } from "./ink";

const accessTokenKey = "calligraphy-access-token";
const identitySessionKey = "calligraphy-identity-session-v1";
const apiBaseUrl = process.env.EXPO_PUBLIC_CATALOG_URL?.trim()
  ? ""
  : (process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ?? "");
const localPreview = !apiBaseUrl;
const artworkDraftStore = createExpoArtworkDraftStore();

const feedbackKindLabels: Record<FeedbackKind, string> = {
  CONTENT_ERROR: "范字或出处问题",
  PRODUCT: "产品建议",
  QUALITY_RESULT: "图片质量判断问题",
  RECOGNITION_ERROR: "识别错误",
  STRUCTURE_ADVICE: "结构提示问题",
};

const feedbackStatusLabels: Record<FeedbackTicket["status"], string> = {
  DISMISSED: "已关闭",
  IN_PROGRESS: "处理中",
  OPEN: "待处理",
  RESOLVED: "已解决",
};

interface StoredIdentitySession {
  owner?: string;
  accessExpiresAt: number;
  accessToken: string;
  refreshExpiresAt: number;
  refreshToken: string;
}

function IssueFeedback({
  targets,
  submit,
}: {
  targets: ReturnType<typeof issueTargets>;
  submit: (
    target: ReturnType<typeof issueTargets>[number],
    message: string,
  ) => Promise<void>;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function send(target: ReturnType<typeof issueTargets>[number]) {
    if (busy || !message.trim()) return;
    setBusy(true);
    setNotice("");
    try {
      await submit(target, message.trim());
      setMessage("");
      setNotice("已提交，可在“反馈处理进度”中查看。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "问题反馈提交失败。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={styles.issueFeedbackCard}>
      <Text style={styles.glyphTitle}>发现问题？</Text>
      <Text style={styles.helperText}>
        请先描述问题，再选择对应类别提交。反馈不会公开原图。
      </Text>
      <TextInput
        accessibilityLabel="问题描述"
        maxLength={2000}
        multiline
        editable={!busy}
        onChangeText={(value) => {
          setMessage(value);
          setNotice("");
        }}
        placeholder="请说明哪一处需要复核"
        style={styles.feedbackInput}
        value={message}
      />
      {targets.map((target) => (
        <Pressable
          key={target.kind}
          accessibilityRole="button"
          disabled={busy || !message.trim()}
          onPress={() => void send(target)}
          style={[
            styles.issueAction,
            (busy || !message.trim()) && styles.disabledButton,
          ]}
        >
          <Text style={styles.modeButtonText}>
            {feedbackKindLabels[target.kind]}
          </Text>
        </Pressable>
      ))}
      {busy || notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.helperText}>
          {busy ? "正在提交…" : notice}
        </Text>
      ) : null}
    </View>
  );
}

function ReviewCard({
  review,
}: {
  review: NonNullable<ReturnType<typeof repeatReview>>;
}) {
  return (
    <View style={styles.adviceCard}>
      <Text style={styles.adviceTitle}>{review.title}</Text>
      {review.rows.map((row) => (
        <Text key={row} style={styles.suggestionAction}>
          {row}
        </Text>
      ))}
      <Text style={styles.adviceDisclaimer}>
        两次都以范字为参照。重心偏移按画布边长计算，宽高比按范字比例计算。拍摄和裁剪也会影响数值。
      </Text>
    </View>
  );
}

type UploadState =
  | "idle"
  | "uploading"
  | "cancelling"
  | "analyzing"
  | "passed"
  | "fallback"
  | "retake"
  | "error";

interface ActiveUploadRun {
  artwork: ArtworkDraft;
  cancelPromise: Promise<void> | null;
  cancelRequested: boolean;
  cleanupFailed: boolean;
  controller: AbortController;
  renewPromise: Promise<boolean> | null;
  uploadId: string | null;
}

interface PendingArtworkCrop extends CropEditorSource {
  comparisonOnly: boolean;
  mimeType: string | null;
}

type PrivacyBooleanKey =
  "allowArtworkStorage" | "allowPublicSharing" | "allowModelTraining";

function isArtworkMimeType(value: string): value is ArtworkMimeType {
  return ["image/jpeg", "image/png", "image/webp"].includes(value);
}

function createUploadRequestId(): string {
  // This identifies retries of one local selection; it is not an auth token.
  return `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function createProductEventId(): string {
  // Product-event idempotency only; authentication continues to use tokens.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (marker) => {
    const random = Math.floor(Math.random() * 16);
    return (marker === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function touchPoints(event: GestureResponderEvent): TouchPoint[] {
  return event.nativeEvent.touches.slice(0, 2).map((touch) => ({
    x: touch.pageX,
    y: touch.pageY,
  }));
}

function StructureGuide({
  color,
  metrics,
}: {
  color: string;
  metrics: StructureMetrics;
}) {
  return (
    <View pointerEvents="none" style={styles.structureGuideLayer}>
      <View
        style={[
          styles.structureBoundingBox,
          {
            borderColor: color,
            height: `${metrics.bbox_height_ratio * 100}%`,
            left: `${metrics.bbox_left_ratio * 100}%`,
            top: `${metrics.bbox_top_ratio * 100}%`,
            width: `${metrics.bbox_width_ratio * 100}%`,
          },
        ]}
      />
      <View
        style={[
          styles.structureCentroid,
          {
            backgroundColor: color,
            left: `${metrics.centroid_x * 100}%`,
            top: `${metrics.centroid_y * 100}%`,
          },
        ]}
      />
    </View>
  );
}

type AdviceRating = Parameters<typeof submitAdviceFeedback>[3];

function AdviceFeedback({
  code,
  sequence,
  onSubmit,
}: {
  code: AdviceRating["code"];
  sequence: number;
  onSubmit: (rating: AdviceRating) => Promise<void>;
}) {
  const [rating, setRating] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">(
    "idle",
  );
  const locked = useRef(false);
  async function submit() {
    if (rating === null || locked.current) return;
    locked.current = true;
    setState("sending");
    try {
      await onSubmit({ code, sequence, accurate: rating, reason });
      setReason("");
      setState("sent");
    } catch {
      locked.current = false;
      setState("error");
    }
  }
  if (state === "sent")
    return (
      <Text accessibilityLiveRegion="polite" style={styles.suggestionAction}>
        已提交“{rating ? "有帮助" : "不准确"}”，可在“反馈处理进度”中查看。
      </Text>
    );
  return (
    <View style={styles.ratingForm}>
      <View style={styles.feedbackRow}>
        {[true, false].map((value) => {
          const label = value ? "有帮助" : "不准确";
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected: rating === value }}
              disabled={state === "sending"}
              onPress={() => setRating(rating === value ? null : value)}
              style={[
                styles.feedbackButton,
                rating === value && styles.activeModeButton,
              ]}
            >
              <Text style={styles.modeButtonText}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {rating !== null ? (
        <>
          <TextInput
            accessibilityLabel="反馈原因，选填"
            multiline
            maxLength={500}
            editable={state !== "sending"}
            value={reason}
            onChangeText={setReason}
            placeholder="选填：说说原因，请勿填写联系方式"
            style={styles.feedbackInput}
          />
          {state === "error" ? (
            <Text accessibilityLiveRegion="polite" style={styles.helperText}>
              未能确认提交结果，请先查看反馈处理进度。
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={state === "sending"}
            onPress={submit}
            style={styles.feedbackButton}
          >
            <Text style={styles.modeButtonText}>
              {state === "sending" ? "提交中…" : "提交反馈"}
            </Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

function StudyReference({
  sample,
  scale = 1,
  overlay = false,
}: {
  sample: Sample;
  scale?: number;
  overlay?: boolean;
}) {
  const [size, setSize] = useState(0);
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        { alignItems: "center", justifyContent: "center" },
      ]}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize(Math.min(layout.width, layout.height))
      }
    >
      {size > 0 && sample.face >= 2 && (
        <View style={{ transform: [{ scale }] }}>
          <LiangImage {...sample} size={size} />
        </View>
      )}
      {size > 0 && sample.face < 2 && (
        <Text
          allowFontScaling={false}
          accessibilityLabel={fonts[sample.face] + "示范：" + sample.char}
          style={{
            fontFamily: families[sample.face],
            fontSize: size * 0.78,
            lineHeight: size,
            includeFontPadding: false,
            color: overlay ? "#b33221" : "#252f2a",
            transform: [{ scale }],
          }}
        >
          {sample.char}
        </Text>
      )}
    </View>
  );
}

export default function App({
  sample,
  archive,
}: {
  sample?: Sample;
  archive?: (draft: ArtworkDraft) => void;
}) {
  const captureScroll = useRef<ScrollView>(null);
  const comparisonTop = useRef(0);
  const [artwork, setArtwork] = useState<ArtworkDraft | null>(null);
  const [choosingReference, setChoosingReference] = useState(false);
  const [pendingArtworkCrop, setPendingArtworkCrop] =
    useState<PendingArtworkCrop | null>(null);
  const [cropProcessing, setCropProcessing] = useState(false);
  const [localComparisonUri, setLocalComparisonUri] = useState<string | null>(
    null,
  );
  useEffect(
    () => () => {
      if (!localComparisonUri) return;
      try {
        deleteTemporaryCroppedArtwork(localComparisonUri);
      } catch {
        // The OS may already have evicted this cache entry.
      }
    },
    [localComparisonUri],
  );
  const artworkSelectionStartedRef = useRef(false);
  const recoveryRef = useRef<ReturnType<typeof recoverPickerResult> | null>(
    null,
  );
  const pickerOpenedRef = useRef(false);
  const [uploadState, setUploadState] = useState<UploadState>("idle");
  const activeUploadRunRef = useRef<ActiveUploadRun | null>(null);
  const uploadCheckpointRef = useRef<UploadCheckpoint | null>(null);
  const uploadOwnerRef = useRef<string | null>(null);
  const [retryStage, setRetryStage] = useState<
    UploadCheckpoint["stage"] | null
  >(null);
  const [uploadCleanupPending, setUploadCleanupPending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [qualityFindings, setQualityFindings] = useState<QualityFinding[]>([]);
  const [candidateCharacters, setCandidateCharacters] = useState<string[]>([]);
  const [artworkId, setArtworkId] = useState<string | null>(null);
  const [characterInput, setCharacterInput] = useState("");
  const [repeatInput, setRepeatInput] = useState("");
  const [catalogCharacter, setCatalogCharacter] = useState<string | null>(null);
  const [showDraftGrid, setShowDraftGrid] = useState(false);
  const [glyphs, setGlyphs] = useState<CatalogGlyph[]>([]);
  const [catalogFacets, setCatalogFacets] = useState<CatalogResult["facets"]>({
    calligraphers: [],
    scriptStyles: [],
    works: [],
  });
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilters>({});
  const [selectedGlyph, setSelectedGlyph] = useState<CatalogGlyph | null>(null);
  const [glyphDetail, setGlyphDetail] = useState<GlyphDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRequest] = useState(() => new CatalogRequest());
  const [filterRequest] = useState(() => new CatalogRequest());
  useEffect(
    () => () => {
      detailRequest.cancel();
      filterRequest.cancel();
    },
    [detailRequest, filterRequest],
  );
  const [searching, setIsSearching] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const isSearching = searching || filtering;
  const [comparisonMode, setComparisonMode] = useState<"side" | "overlay">(
    "side",
  );
  const [masterOpacity, setMasterOpacity] = useState(0.5);
  const [overlayTransform, setOverlayTransform] = useState<ComparisonTransform>(
    defaultComparisonTransform,
  );
  const overlayTransformRef = useRef<ComparisonTransform>(
    defaultComparisonTransform,
  );
  const gestureSnapshotRef = useRef<GestureSnapshot | null>(null);
  const [guidesVisible, setGuidesVisible] = useState(true);
  const [userSideScale, setUserSideScale] = useState(1);
  const [masterSideScale, setMasterSideScale] = useState(1);
  const overlayPanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          gestureSnapshotRef.current = beginComparisonGesture(
            overlayTransformRef.current,
            touchPoints(event),
          );
        },
        onPanResponderMove: (event) => {
          const touches = touchPoints(event);
          const snapshot = gestureSnapshotRef.current;
          if (!snapshot) {
            gestureSnapshotRef.current = beginComparisonGesture(
              overlayTransformRef.current,
              touches,
            );
            return;
          }
          const next = updateComparisonGesture(snapshot, touches);
          if (!next) {
            gestureSnapshotRef.current = beginComparisonGesture(
              overlayTransformRef.current,
              touches,
            );
            return;
          }
          overlayTransformRef.current = next;
          setOverlayTransform(next);
        },
        onPanResponderRelease: () => {
          gestureSnapshotRef.current = null;
        },
        onPanResponderTerminate: () => {
          gestureSnapshotRef.current = null;
        },
        onPanResponderTerminationRequest: () => false,
        onStartShouldSetPanResponder: () => true,
      }),
    [],
  );
  const [practice, setPractice] = useState<PracticeView | null>(null);
  const [switching, setSwitching] = useState(false);
  const [alternatives, setAlternatives] = useState<CatalogGlyph[] | null>(null);
  const [switchMessage, setSwitchMessage] = useState("");
  const switchLock = useRef(false);
  const [currentArtworkSaved, setCurrentArtworkSaved] = useState(false);
  const [activeShareId, setActiveShareId] = useState<string | null>(null);
  const revokedIds = useRef(new Set<string>());
  const deletingRef = useRef(false);
  const [cleanup, setCleanup] = useState<{
    id: string;
    busy: boolean;
    message: string;
  } | null>(null);
  function visiblePractice(record: PracticeView) {
    for (const id of revokedIds.current) record = withoutArtwork(record, id);
    return record;
  }
  const [feedbackTickets, setFeedbackTickets] = useState<FeedbackTicket[]>([]);
  const [feedbackVisible, setFeedbackVisible] = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [practiceHistory, setPracticeHistory] = useState<PracticeView[]>([]);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historicalComparison, setHistoricalComparison] = useState<
    HistoricalAttemptView[]
  >([]);
  const [favoriteLibrary, setFavoriteLibrary] =
    useState<FavoriteLibrary | null>(null);
  const [favoritesVisible, setFavoritesVisible] = useState(false);
  const [pendingFavorite, setPendingFavorite] = useState<{
    practiceId: string;
    owner: string;
    glyphId: string;
  } | null>(null);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoriteGroupName, setFavoriteGroupName] = useState("");
  const [privacy, setPrivacy] = useState<PrivacyPreferences | null>(null);
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const [privacyLoading, setPrivacyLoading] = useState(false);

  useEffect(() => {
    let active = true;
    // Android consumes a pending result once, including across effect replays.
    const pending = (recoveryRef.current ??= recoverPickerResult(
      ImagePicker.getPendingResultAsync,
    ));
    let restored: UploadCheckpoint | null = null;
    let recoveredDraft = false;
    let owner: string | null = null;
    void restoreArtworkDraft(artworkDraftStore, async (p) => {
      if (localPreview || p.baseUrl !== apiBaseUrl) return false;
      const raw = await SecureStore.getItemAsync(identitySessionKey);
      if (!raw || JSON.parse(raw)?.owner !== p.owner) return false;
      restored = p;
      owner = p.owner;
      return true;
    })
      .then((draft) => {
        if (!active || !draft || artworkSelectionStartedRef.current) return;
        setArtwork(draft);
        recoveredDraft = true;
        if (restored) {
          uploadCheckpointRef.current = restored;
          uploadOwnerRef.current = owner;
          setRetryStage(restored.stage);
          setUploadState("error");
          if (restored.stage === "analysis") setArtworkId(restored.id);
          setStatusMessage(
            restored.practiceId
              ? "已恢复复练进度。继续时会先核对原练习记录，无需重新传图。"
              : restored.stage === "analysis"
                ? "上次作品已上传，请重新查询质检结果，无需再传图片。"
                : "上次图片已传输，请重试确认上传，无需再传图片。",
          );
          return;
        }
        setStatusMessage(
          localPreview
            ? "已恢复上次保存在本机的草稿。"
            : "已恢复上次的本地草稿，可继续提交。",
        );
      })
      .catch(() => {
        if (active && !artworkSelectionStartedRef.current) {
          setStatusMessage(
            "本地草稿暂时无法读取，你仍可重新拍摄或从相册选择。",
          );
        }
      })
      .then(async () => {
        const result = await pending;
        if (
          !active ||
          pickerOpenedRef.current ||
          artworkSelectionStartedRef.current ||
          !result
        )
          return;
        if (result === "unavailable") {
          setStatusMessage("未能恢复上次选图，请重新拍摄或选择图片。");
          return;
        }
        // A pending Android picker result does not identify which button opened it.
        await handlePickerResult(result, localPreview && recoveredDraft);
      });
    return () => {
      active = false;
    };
  }, []);

  async function loadPrivacyPreferences(): Promise<void> {
    if (privacyVisible) {
      setPrivacyVisible(false);
      return;
    }
    setPrivacyLoading(true);
    try {
      const accessToken = await getAccessToken();
      setPrivacy(await getPrivacyPreferences(apiBaseUrl, accessToken));
      setPrivacyVisible(true);
    } catch (error: unknown) {
      setStatusMessage(
        error instanceof Error ? error.message : "隐私设置加载失败。",
      );
    } finally {
      setPrivacyLoading(false);
    }
  }

  function changePrivacyPreference(
    key: PrivacyBooleanKey,
    enabled: boolean,
  ): void {
    if (key === "allowArtworkStorage" && !enabled) {
      Alert.alert(
        "关闭新作品存储？",
        "关闭后不能上传新的练习图片；已有图片不会自动删除，可在练习记录中逐张确认删除。",
        [
          { style: "cancel", text: "取消" },
          {
            onPress: () => void savePrivacyPreference(key, enabled),
            style: "destructive",
            text: "确认关闭",
          },
        ],
      );
      return;
    }
    void savePrivacyPreference(key, enabled);
  }

  async function savePrivacyPreference(
    key: PrivacyBooleanKey,
    enabled: boolean,
  ): Promise<void> {
    setPrivacyLoading(true);
    try {
      const accessToken = await getAccessToken();
      const updated = await updatePrivacyPreferences(apiBaseUrl, accessToken, {
        [key]: enabled,
      });
      setPrivacy(updated);
      if (key === "allowPublicSharing" && !enabled) {
        setActiveShareId(null);
        setStatusMessage("公开分享已关闭，现有分享链接也已撤销。");
      } else {
        setStatusMessage("隐私设置已保存，并记录授权变更时间。");
      }
    } catch (error: unknown) {
      setStatusMessage(
        error instanceof Error ? error.message : "隐私设置保存失败。",
      );
    } finally {
      setPrivacyLoading(false);
    }
  }

  async function loadPracticeHistory(): Promise<void> {
    if (historyVisible) {
      setHistoryVisible(false);
      return;
    }
    setHistoryLoading(true);
    try {
      const accessToken = await getAccessToken();
      setPracticeHistory(
        (await listPractices(apiBaseUrl, accessToken)).map(visiblePractice),
      );
      setHistoricalComparison([]);
      setHistoryVisible(true);
    } catch (error: unknown) {
      setStatusMessage(
        error instanceof Error ? error.message : "练习记录加载失败。",
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  function toggleHistoryComparison(candidate: HistoricalAttemptView): void {
    const result = toggleHistoricalAttempt(historicalComparison, candidate);
    if (result.error === "CHARACTER_MISMATCH") {
      setStatusMessage("请选择同一个字的两次作品进行对比。");
      return;
    }
    setHistoricalComparison(result.selected);
    setStatusMessage(
      result.selected.length === 2
        ? "已选好两次作品，可在练习记录顶部并排查看。"
        : "请选择同一个字的另一次作品。",
    );
  }

  async function refreshFavoriteLibrary(accessToken?: string): Promise<void> {
    const token = accessToken ?? (await getAccessToken());
    setFavoriteLibrary(await listFavoriteLibrary(apiBaseUrl, token));
  }

  async function loadFavorites(): Promise<void> {
    if (favoritesVisible) {
      setFavoritesVisible(false);
      return;
    }
    setFavoritesLoading(true);
    try {
      await refreshFavoriteLibrary();
      setFavoritesVisible(true);
    } catch (error: unknown) {
      setStatusMessage(
        error instanceof Error ? error.message : "收藏字帖加载失败。",
      );
    } finally {
      setFavoritesLoading(false);
    }
  }

  async function updateFavorites(
    action: (accessToken: string) => Promise<void>,
    successMessage: string,
  ): Promise<void> {
    setFavoritesLoading(true);
    try {
      const accessToken = await getAccessToken();
      await action(accessToken);
      await refreshFavoriteLibrary(accessToken);
      setStatusMessage(successMessage);
    } catch (error: unknown) {
      setStatusMessage(
        error instanceof Error ? error.message : "收藏字帖更新失败。",
      );
    } finally {
      setFavoritesLoading(false);
    }
  }

  async function addFavoriteGroup(): Promise<void> {
    const name = favoriteGroupName.trim();
    if (!name) {
      setStatusMessage("请先填写分组名称。");
      return;
    }
    await updateFavorites(async (accessToken) => {
      await createFavoriteGroup(apiBaseUrl, accessToken, name);
      setFavoriteGroupName("");
    }, `已创建分组“${name}”。`);
  }

  function confirmDeleteFavoriteGroup(groupId: string, name: string): void {
    Alert.alert(`删除“${name}”？`, "分组中的范字会移到未分组，不会取消收藏。", [
      { style: "cancel", text: "取消" },
      {
        onPress: () =>
          void updateFavorites(
            (accessToken) =>
              deleteFavoriteGroup(apiBaseUrl, accessToken, groupId),
            `已删除分组“${name}”，其中范字已移到未分组。`,
          ),
        style: "destructive",
        text: "删除分组",
      },
    ]);
  }

  function selectGlyph(next: CatalogGlyph | null): void {
    if (next) {
      filterRequest.cancel();
      setFiltering(false);
    }
    detailRequest.cancel();
    setDetailLoading(false);
    setSelectedGlyph(next);
    setGlyphDetail(null);
  }

  function clearCatalog(): void {
    filterRequest.cancel();
    setFiltering(false);
    setCatalogCharacter(null);
    setGlyphs([]);
    setCatalogFacets({ calligraphers: [], scriptStyles: [], works: [] });
    setCatalogFilters({});
    selectGlyph(null);
  }

  function chooseFavorite(item: FavoriteGlyphItem): void {
    const applySelection = (): void => {
      if (activeUploadRunRef.current) return;
      if (practice) {
        void clearArtworkDraft(artworkDraftStore);
        uploadCheckpointRef.current = null;
        uploadOwnerRef.current = null;
        setRetryStage(null);
        setPractice(null);
        setArtwork(null);
        setArtworkId(null);
        setUploadState("idle");
        setQualityFindings([]);
      }
      setCharacterInput(item.character);
      clearCatalog();
      setCatalogCharacter(item.character);
      setGlyphs([item.glyph]);
      selectGlyph(item.glyph);
      setFavoritesVisible(false);
      setStatusMessage(`已选用“${item.character}”范字，请拍摄后开始临写。`);
    };

    if (!practice) {
      applySelection();
      return;
    }
    Alert.alert(
      "开始新的练习？",
      "当前练习已保存。开始新练习会清空当前页面中的作品与分析结果。",
      [
        { style: "cancel", text: "取消" },
        { onPress: applySelection, text: "开始新练习" },
      ],
    );
  }

  async function loadFeedbackTickets(): Promise<void> {
    if (feedbackVisible) {
      setFeedbackVisible(false);
      return;
    }
    setFeedbackLoading(true);
    try {
      const accessToken = await getAccessToken();
      setFeedbackTickets(await listFeedback(apiBaseUrl, accessToken));
      setFeedbackVisible(true);
    } catch (error: unknown) {
      setStatusMessage(
        error instanceof Error ? error.message : "反馈进度加载失败。",
      );
    } finally {
      setFeedbackLoading(false);
    }
  }

  function openHistoricalPractice(item: PracticeView): void {
    if (activeUploadRunRef.current) return;
    uploadCheckpointRef.current = null;
    uploadOwnerRef.current = null;
    setRetryStage(null);
    setUploadState("idle");
    setQualityFindings([]);
    setCandidateCharacters([]);
    void clearArtworkDraft(artworkDraftStore);
    setPractice(visiblePractice(item));
    clearCatalog();
    setCharacterInput(item.character);
    setArtwork(null);
    setArtworkId(null);
    setCurrentArtworkSaved(true);
    setActiveShareId(null);
    setHistoryVisible(false);
    setStatusMessage(`已打开“${item.character}”的练习记录。`);
  }

  function openSettings() {
    void Linking.openSettings().catch(() =>
      Alert.alert(
        "无法打开设置",
        "请在系统设置中找到“书法学习”，检查应用权限。",
      ),
    );
  }

  async function openCamera(comparisonOnly = false): Promise<void> {
    pickerOpenedRef.current = true;
    const result = await pickArtwork("camera", ImagePicker);
    if (typeof result !== "string")
      return handlePickerResult(result, comparisonOnly);
    Alert.alert(
      result === "unavailable" ? "无法启动相机" : "需要相机权限",
      result === "unavailable"
        ? "请检查相机是否可用，或从相册选择一张作品。"
        : "允许使用相机后，请返回这里重新拍摄。也可以直接从相册选字。",
      [
        { text: "取消", style: "cancel" },
        { text: "从相册选择", onPress: () => void openLibrary(comparisonOnly) },
        result === "denied"
          ? { text: "重新授权", onPress: () => void openCamera(comparisonOnly) }
          : { text: "打开设置", onPress: openSettings },
      ],
    );
  }

  async function openLibrary(comparisonOnly = false): Promise<void> {
    pickerOpenedRef.current = true;
    const result = await pickArtwork("library", ImagePicker);
    if (typeof result !== "string")
      return handlePickerResult(result, comparisonOnly);
    Alert.alert("无法打开相册", "请稍后重试，或在设置中检查照片访问权限。", [
      { text: "取消", style: "cancel" },
      { text: "打开设置", onPress: openSettings },
    ]);
  }

  async function handlePickerResult(
    result: ImagePicker.ImagePickerResult,
    comparisonOnly = false,
  ): Promise<void> {
    if (result.canceled) {
      return;
    }

    const asset = result.assets[0];
    if (!asset) {
      Alert.alert("没有读取到图片", "请重新拍摄或选择一张图片。", [
        { text: "知道了" },
      ]);
      return;
    }

    if (
      !Number.isFinite(asset.width) ||
      !Number.isFinite(asset.height) ||
      asset.width <= 0 ||
      asset.height <= 0 ||
      asset.width * asset.height > 40_000_000
    ) {
      Alert.alert(
        "图片尺寸不合适",
        "请选择不超过 4000 万像素、且宽高有效的图片。",
        [{ text: "知道了" }],
      );
      return;
    }

    artworkSelectionStartedRef.current = true;
    setPendingArtworkCrop({
      comparisonOnly,
      height: asset.height,
      mimeType: asset.mimeType ?? null,
      uri: asset.uri,
      width: asset.width,
    });
    setStatusMessage("请调整单字选框和输出方向。");
  }

  function cancelArtworkCrop(): void {
    if (cropProcessing) return;
    setPendingArtworkCrop(null);
    setStatusMessage(artwork ? "已取消裁切，原本地草稿仍保留。" : null);
  }

  async function confirmArtworkCrop(
    crop: PixelCropRect,
    rotation: QuarterTurn,
  ): Promise<void> {
    const source = pendingArtworkCrop;
    if (!source || cropProcessing) return;

    setCropProcessing(true);
    setStatusMessage(
      source.comparisonOnly ? "正在裁切对照图…" : "正在生成裁切后的本地草稿…",
    );
    let temporaryUri: string | null = null;
    try {
      const cropped = await renderCroppedArtwork(
        source.uri,
        source.mimeType,
        crop,
        rotation,
      );
      temporaryUri = cropped.uri;
      if (source.comparisonOnly) {
        if (!localPreview || !artwork) throw new Error("请先选择本地草稿。");
        setLocalComparisonUri(cropped.uri);
        temporaryUri = null;
        setPendingArtworkCrop(null);
        resetComparison();
        setComparisonMode("side");
        setStatusMessage(null);
        return;
      }
      const savedArtwork = await saveArtworkDraft(artworkDraftStore, {
        ...(sample && { reference: sample }),
        fileSize: cropped.fileSize,
        height: cropped.height,
        mimeType: cropped.mimeType,
        uploadRequestId: createUploadRequestId(),
        uri: cropped.uri,
        width: cropped.width,
      });

      setArtwork(savedArtwork);
      setLocalComparisonUri(null);
      resetComparison();
      setComparisonMode("side");
      uploadCheckpointRef.current = null;
      uploadOwnerRef.current = null;
      setRetryStage(null);
      setCandidateCharacters([]);
      setPendingArtworkCrop(null);
      setUploadState("idle");
      setStatusMessage(null);
      setQualityFindings([]);
      setArtworkId(null);
      setCurrentArtworkSaved(false);
      if (practice) {
        setRepeatInput(practice.character);
        trackEvent("SECOND_ATTEMPT_STARTED", practice.id);
      }
      if (!practice) {
        setCharacterInput("");
        clearCatalog();
      }
    } catch (error: unknown) {
      setStatusMessage(
        error instanceof Error
          ? error.message
          : "裁切或本地草稿保存失败，请重试。",
      );
    } finally {
      if (temporaryUri) {
        try {
          deleteTemporaryCroppedArtwork(temporaryUri);
        } catch {
          // The cache file is disposable; draft persistence has already copied it.
        }
      }
      setCropProcessing(false);
    }
  }

  async function discardLocalArtworkDraft(): Promise<void> {
    try {
      await clearArtworkDraft(artworkDraftStore);
      setLocalComparisonUri(null);
      uploadCheckpointRef.current = null;
      uploadOwnerRef.current = null;
      setRetryStage(null);
      setArtwork(null);
      setArtworkId(null);
      setUploadState("idle");
      setQualityFindings([]);
      setCurrentArtworkSaved(false);
      setStatusMessage("本地草稿已删除。此操作不会删除已上传的作品。");
    } catch {
      setStatusMessage("本地草稿删除失败，请稍后重试。");
    }
  }

  function confirmDiscardLocalArtworkDraft(): void {
    Alert.alert(
      "放弃本地草稿？",
      "裁切后的本机副本和恢复进度会被删除，且无法恢复。已上传的作品不会从服务器删除。",
      [
        { style: "cancel", text: "取消" },
        {
          onPress: () => void discardLocalArtworkDraft(),
          style: "destructive",
          text: "放弃草稿",
        },
      ],
    );
  }

  function resetComparison(): void {
    overlayTransformRef.current = defaultComparisonTransform;
    setOverlayTransform(defaultComparisonTransform);
    setMasterOpacity(0.5);
    setUserSideScale(1);
    setMasterSideScale(1);
  }

  function changeOverlayScale(delta: number): void {
    const next = {
      ...overlayTransformRef.current,
      scale: adjustComparisonScale(overlayTransformRef.current.scale, delta),
    };
    overlayTransformRef.current = next;
    setOverlayTransform(next);
  }

  function changeOverlayRotation(delta: number): void {
    const next = {
      ...overlayTransformRef.current,
      rotation: adjustComparisonRotation(
        overlayTransformRef.current.rotation,
        delta,
      ),
    };
    overlayTransformRef.current = next;
    setOverlayTransform(next);
  }

  async function getAccessToken(): Promise<string> {
    return (await getIdentity()).accessToken;
  }

  async function getIdentity(): Promise<{
    accessToken: string;
    owner: string;
  }> {
    const now = Date.now();
    const storedJson = await SecureStore.getItemAsync(identitySessionKey);
    if (storedJson) {
      let stored: StoredIdentitySession | null = null;
      try {
        stored = JSON.parse(storedJson) as StoredIdentitySession;
      } catch {
        // Corrupt local state is discarded below without exposing token data.
      }
      if (stored) {
        if (
          stored.accessToken &&
          stored.owner &&
          stored.refreshToken &&
          stored.accessExpiresAt > now + 60_000
        ) {
          return { accessToken: stored.accessToken, owner: stored.owner };
        }
        if (stored.refreshToken && stored.refreshExpiresAt > now) {
          try {
            const refreshed = await refreshAnonymousSession(
              apiBaseUrl,
              stored.refreshToken,
            );
            await persistIdentitySession(refreshed);
            return {
              accessToken: refreshed.accessToken,
              owner: refreshed.user.id,
            };
          } catch (error: unknown) {
            if (!(error instanceof ApiRequestError) || error.status !== 401) {
              throw error;
            }
            setStatusMessage("原匿名学习会话已失效，将建立新的匿名会话。");
          }
        }
      }
      await SecureStore.deleteItemAsync(identitySessionKey);
    }

    const legacyToken = await SecureStore.getItemAsync(accessTokenKey);
    if (legacyToken) {
      try {
        const upgraded = await upgradeAnonymousSession(apiBaseUrl, legacyToken);
        await persistIdentitySession(upgraded);
        await SecureStore.deleteItemAsync(accessTokenKey);
        return { accessToken: upgraded.accessToken, owner: upgraded.user.id };
      } catch (error: unknown) {
        if (!(error instanceof ApiRequestError) || error.status !== 401) {
          throw error;
        }
        await SecureStore.deleteItemAsync(accessTokenKey);
        setStatusMessage("旧版匿名会话已过期，将建立新的匿名会话。");
      }
    }

    const session = await createAnonymousSession(apiBaseUrl);
    await persistIdentitySession(session);
    return { accessToken: session.accessToken, owner: session.user.id };
  }

  async function persistIdentitySession(
    session: IdentitySession,
  ): Promise<void> {
    const issuedAt = Date.now();
    const stored: StoredIdentitySession = {
      owner: session.user.id,
      accessExpiresAt: issuedAt + session.expiresInSeconds * 1_000,
      accessToken: session.accessToken,
      refreshExpiresAt: issuedAt + session.refreshExpiresInSeconds * 1_000,
      refreshToken: session.refreshToken,
    };
    await SecureStore.setItemAsync(identitySessionKey, JSON.stringify(stored));
  }

  function trackEvent(
    name: ProductEventName,
    practiceSessionId?: string,
  ): void {
    const input = {
      eventId: createProductEventId(),
      name,
      occurredAt: new Date().toISOString(),
      ...(practiceSessionId ? { practiceSessionId } : {}),
    };
    void getAccessToken()
      .then((accessToken) => trackProductEvent(apiBaseUrl, accessToken, input))
      .catch(() => undefined);
  }

  const [adviceRetry, setAdviceRetry] = useState(0);
  type QueryOutcome = "waiting" | "offline" | "changed";
  const queryKey = useMemo(
    () => ({ session: practice?.id, retry: adviceRetry }),
    [practice, adviceRetry],
  );
  const [outcome, setOutcome] = useState<{
    key: typeof queryKey;
    status: QueryOutcome;
  } | null>(null);
  const adviceQuery = outcome?.key === queryKey ? outcome.status : "loading";
  const adviceToken = useEffectEvent(getAccessToken);
  const recordAdviceEvent = useEffectEvent(trackEvent);
  const pendingAdviceEvents = useRef(new Set<string>());
  useEffect(() => {
    const latest = practice?.attempts.at(-1);
    if (!practice || !latest || revokedIds.current.has(latest.artworkId))
      return;
    if (
      usableAdvice(latest) &&
      pendingAdviceEvents.current.delete(latest.artworkId)
    ) {
      recordAdviceEvent("ADVICE_VIEWED", practice.id);
      if (practice.attempts.length >= 2)
        recordAdviceEvent("PRACTICE_COMPLETED", practice.id);
    }
    if (!hasPendingAdvice(practice) || !practice.master.imageUrl) return;
    const controller = new AbortController();
    let active = true;
    const setAdviceQuery = (status: QueryOutcome) =>
      setOutcome({ key: queryKey, status });
    const timeout = setTimeout(() => {
      controller.abort();
      if (active) setAdviceQuery("offline");
    }, 30000);
    void adviceToken()
      .then((token) =>
        waitForPracticeAdvice(apiBaseUrl, token, practice.id, 20, fetch, {
          signal: controller.signal,
          expected: practice,
        }),
      )
      .then((result) => {
        if (!active || controller.signal.aborted) return;
        if (result.attempts.some((a) => revokedIds.current.has(a.artworkId))) {
          setAdviceQuery("changed");
          return;
        }
        if (hasPendingAdvice(result) && !adviceStateChanged(practice, result)) {
          setAdviceQuery("waiting");
          return;
        }
        setPractice((current) => (current === practice ? result : current));
        setPracticeHistory((items) =>
          items.map((item) => (item.id === practice.id ? result : item)),
        );
        setHistoricalComparison((items) =>
          items.flatMap((item) => {
            if (item.practiceId !== practice.id) return [item];
            const attempt = result.attempts.find(
              (a) => a.artworkId === item.artworkId,
            );
            return attempt ? [{ ...item, attempt, master: result.master }] : [];
          }),
        );
      })
      .catch((error: unknown) => {
        if (active)
          setAdviceQuery(
            error instanceof PracticeChangedError ? "changed" : "offline",
          );
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [practice, queryKey]);

  async function changeReference(
    target?: CatalogGlyph | "refresh",
  ): Promise<void> {
    if (
      !practice ||
      switchLock.current ||
      isSearching ||
      activeUploadRunRef.current ||
      deletingRef.current
    )
      return;
    switchLock.current = true;
    setSwitching(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    const boundedFetch: typeof fetch = (url, init) =>
      fetch(url, { ...init, signal: controller.signal });
    setSwitchMessage(
      target === "refresh"
        ? "正在请求重新分析…"
        : target
          ? "正在切换范字…"
          : "正在查找同字范字…",
    );
    try {
      if (!target) {
        const catalog = await fetchCatalog(
          apiBaseUrl,
          practice.character,
          {},
          boundedFetch,
        );
        const choices =
          catalog.canonicalCharacter === practice.character
            ? catalog.glyphs.filter(
                (g) => g.image && g.id !== practice.master.glyphId,
              )
            : [];
        setAlternatives(choices);
        setSwitchMessage(
          choices.length
            ? "选择新范字后，本条记录中的所有练习都会重新分析，原结构提示将被替换。"
            : "暂时没有其他可用的同字范字。",
        );
        return;
      }
      const result =
        target === "refresh"
          ? await refreshPracticeAnalysis(
              apiBaseUrl,
              await getAccessToken(),
              practice,
              boundedFetch,
            )
          : await switchPracticeGlyph(
              apiBaseUrl,
              await getAccessToken(),
              practice,
              target.id,
              boundedFetch,
            );
      const updated = visiblePractice(result);
      setPractice(updated);
      setPracticeHistory((items) =>
        items.map((item) => (item.id === practice.id ? updated : item)),
      );
      setHistoricalComparison((items) =>
        items.filter((item) => item.practiceId !== practice.id),
      );
      if (target === "refresh") {
        setAlternatives(null);
        setStatusMessage(
          "已请求按当前范字重新分析。练习记录和分享链接保持不变。",
        );
        return;
      }
      clearCatalog();
      if (updated.master.imageUrl) selectGlyph(target);
      resetComparison();
      setPendingFavorite(null);
      setAlternatives(null);
      setActiveShareId(null);
      setStatusMessage(
        "已切换范字，旧分享链接已撤销。结构提示将按新范字重新生成。",
      );
    } catch {
      setAlternatives([]);
      setSwitchMessage(
        target === "refresh"
          ? "无法确认重新分析结果，请关闭后重新打开练习历史核对。"
          : target
            ? "无法确认切换结果，请关闭后重新打开练习历史核对。"
            : "暂时无法读取范字，请关闭后重试。",
      );
      if (target && target !== "refresh") {
        clearCatalog();
        setPractice(null);
        setPracticeHistory([]);
        setHistoricalComparison([]);
        setHistoryVisible(false);
      }
    } finally {
      clearTimeout(timeout);
      switchLock.current = false;
      setSwitching(false);
    }
  }

  async function submitArtwork(): Promise<void> {
    if (
      !artwork ||
      activeUploadRunRef.current ||
      [
        "uploading",
        "cancelling",
        "analyzing",
        "passed",
        "retake",
        "fallback",
      ].includes(uploadState) ||
      uploadCleanupPending
    ) {
      return;
    }
    const run: ActiveUploadRun = {
      artwork,
      cancelPromise: null,
      cancelRequested: false,
      cleanupFailed: false,
      controller: new AbortController(),
      renewPromise: null,
      uploadId: null,
    };
    activeUploadRunRef.current = run;
    const checkpoint =
      uploadCheckpointRef.current?.requestId === artwork.uploadRequestId
        ? uploadCheckpointRef.current
        : null;
    setUploadState(checkpoint ? "analyzing" : "uploading");
    setStatusMessage(
      checkpoint
        ? checkpoint.stage === "analysis"
          ? "正在重新查询质检结果…"
          : "正在核验上传结果…"
        : "正在准备安全上传…",
    );

    let draftStateWarning = "";
    try {
      if (!apiBaseUrl) {
        throw new Error(
          "尚未配置移动端 API 地址。请设置 EXPO_PUBLIC_API_BASE_URL。",
        );
      }

      const { accessToken, owner } = await getIdentity();
      if (run.cancelRequested) throw new Error("上传已取消");
      if (checkpoint && owner !== uploadOwnerRef.current) {
        setUploadState("retake");
        setStatusMessage(
          "原学习会话已失效，无法继续上次上传。请重新选择图片。",
        );
        return;
      }
      const analysis = await resumeSubmission({
        baseUrl: apiBaseUrl,
        token: accessToken,
        signal: run.controller.signal,
        requestId: artwork.uploadRequestId,
        checkpoint,
        practiceId: practice?.id,
        expectedGlyphId: practice?.master.glyphId,
        restorePractice: (original) => {
          setPractice(visiblePractice(original));
          setRepeatInput(original.character);
          setCharacterInput(original.character);
          clearCatalog();
        },
        save: async (next) => {
          uploadCheckpointRef.current = next;
          uploadOwnerRef.current = next ? owner : null;
          setRetryStage(next?.stage ?? null);
          if (next) {
            run.uploadId = null;
            setUploadState("analyzing");
          }
          try {
            if (next)
              await savePendingUpload(artworkDraftStore, artwork, {
                ...next,
                owner,
                baseUrl: apiBaseUrl,
              });
            else await updateArtworkDraft(artworkDraftStore, artwork);
          } catch {
            draftStateWarning = " 本机未能保存进度，请勿退出应用。";
          }
        },
        transfer: async () => {
          await verifyDraftContent(artworkDraftStore, artwork);
          const localFileResponse = await fetch(artwork.uri, {
            signal: run.controller.signal,
          });
          if (!localFileResponse.ok) {
            throw new Error("无法读取所选图片，请重新选择。");
          }
          const fileBody = await localFileResponse.blob();
          if (fileBody.size !== artwork.fileSize) {
            throw new Error("本地草稿大小已变化，请重新选择作品。");
          }
          const mimeType = artwork.mimeType ?? fileBody.type;
          if (!isArtworkMimeType(mimeType)) {
            throw new Error("仅支持 JPEG、PNG 或 WebP 图片。");
          }

          const upload = await createArtworkUpload(apiBaseUrl, accessToken, {
            clientRequestId: artwork.uploadRequestId,
            height: artwork.height,
            mimeType,
            sizeBytes: artwork.fileSize,
            width: artwork.width,
          });
          run.uploadId = upload.uploadId;
          if (run.cancelRequested) {
            throw new Error("上传已取消");
          }

          setStatusMessage("正在上传原始作品…");
          const uploadResponse = await fetch(upload.uploadUrl, {
            body: fileBody,
            headers: upload.requiredHeaders,
            method: "PUT",
            signal: run.controller.signal,
          });
          if (!uploadResponse.ok) {
            throw new Error(`图片上传失败（${uploadResponse.status}）。`);
          }
          if (run.cancelRequested) throw new Error("上传已取消");
          setStatusMessage("正在核验上传结果…");
          return upload.uploadId;
        },
        onConfirmed: async (id) => {
          setArtworkId(id);
          trackEvent("ARTWORK_UPLOAD_COMPLETED");
          setStatusMessage("作品已安全上传，正在检查清晰度和裁切…");
        },
      });
      if (run.cancelRequested) return;
      const quality = analysis.analysis;
      if (
        quality?.status === "PASSED" ||
        quality?.status === "NEEDS_RETAKE" ||
        quality?.status === "FAILED"
      ) {
        try {
          await markArtworkDraftSubmitted(artworkDraftStore, artwork);
          draftStateWarning = "";
        } catch {
          draftStateWarning = " 本机进度未能清除，重启后可能再次出现。";
        }
      }
      setQualityFindings(quality?.findings ?? []);
      setCandidateCharacters(candidateCharactersFor(quality));
      if (quality?.status === "PASSED") {
        setUploadState("passed");
        setStatusMessage(
          `图片质量通过。接下来确认你写的是哪个字。${draftStateWarning}`,
        );
      } else if (quality?.status === "NEEDS_RETAKE") {
        setUploadState("retake");
        setStatusMessage(
          `这张图片会影响分析准确性，请按下面提示重新拍摄。${draftStateWarning}`,
        );
      } else if (quality?.status === "FAILED") {
        setUploadState("fallback");
        setStatusMessage(
          `图片质检服务暂时不可用。本次不会生成质检结论，你仍可手动确认汉字并查看名家写法。${draftStateWarning}`,
        );
      } else {
        setUploadState("error");
        setStatusMessage(
          `作品已上传，质检还未完成。稍后可在本页重新查询，无需再传图片。${draftStateWarning}`,
        );
      }
    } catch (error: unknown) {
      const saved = uploadCheckpointRef.current;
      if (saved?.requestId === artwork.uploadRequestId) {
        if (
          error instanceof ApiRequestError &&
          error.status >= 400 &&
          error.status < 500 &&
          ![401, 408, 429].includes(error.status)
        ) {
          setUploadState("retake");
          setStatusMessage(error.message + " 请重新拍摄或选择图片。");
          return;
        }
        setUploadState("error");
        setStatusMessage(
          (saved.stage === "analysis"
            ? "作品已上传，暂时无法读取质检结果。恢复网络后请重新查询。"
            : "图片已传输，暂未确认服务器是否收到。恢复网络后请重试确认。") +
            draftStateWarning,
        );
        return;
      }
      if (run.cancelRequested || isAbortError(error)) {
        try {
          const accessToken = await getAccessToken();
          await cancelServerUpload(run, accessToken);
          const retained = await renewDraftAfterCancelledUpload(run);
          setUploadState("idle");
          setStatusMessage(
            retained
              ? "上传已取消，服务器待上传记录和私有对象已清理；本地草稿可重新提交。"
              : "服务器上传已取消，但本地草稿无法安全更新，已从当前页面移除。",
          );
        } catch (cleanupError: unknown) {
          run.cleanupFailed = true;
          setUploadCleanupPending(true);
          setUploadState("error");
          setStatusMessage(
            cleanupError instanceof Error
              ? `本机已停止上传，但服务器清理失败：${cleanupError.message}`
              : "本机已停止上传，但服务器清理失败，请重试。",
          );
        }
        return;
      }
      setUploadState("error");
      setStatusMessage(
        error instanceof Error ? error.message : "上传失败，请稍后重试。",
      );
    } finally {
      if (activeUploadRunRef.current === run && !run.cleanupFailed) {
        activeUploadRunRef.current = null;
      }
    }
  }

  function isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === "AbortError";
  }

  function cancelServerUpload(
    run: ActiveUploadRun,
    accessToken: string,
  ): Promise<void> {
    if (!run.uploadId) return Promise.resolve();
    run.cancelPromise ??= cancelArtworkUpload(
      apiBaseUrl,
      accessToken,
      run.uploadId,
    )
      .then(() => {
        run.uploadId = null;
        run.cleanupFailed = false;
        setUploadCleanupPending(false);
      })
      .catch((error: unknown) => {
        run.cancelPromise = null;
        throw error;
      });
    return run.cancelPromise;
  }

  async function renewDraftAfterCancelledUpload(
    run: ActiveUploadRun,
  ): Promise<boolean> {
    run.renewPromise ??= (async () => {
      const renewed = {
        ...run.artwork,
        uploadRequestId: createUploadRequestId(),
      };
      try {
        await updateArtworkDraft(artworkDraftStore, renewed);
        run.artwork = renewed;
        setArtwork((current) =>
          current?.uri === renewed.uri ? renewed : current,
        );
        return true;
      } catch {
        await clearArtworkDraft(artworkDraftStore).catch(() => undefined);
        setArtwork((current) =>
          current?.uri === renewed.uri ? null : current,
        );
        return false;
      }
    })();
    return run.renewPromise;
  }

  async function cancelArtworkSubmission(): Promise<void> {
    const run = activeUploadRunRef.current;
    if (
      !run ||
      uploadCheckpointRef.current?.requestId === run.artwork.uploadRequestId ||
      (uploadState !== "uploading" && !uploadCleanupPending)
    )
      return;
    run.cancelRequested = true;
    run.controller.abort();
    setUploadState("cancelling");
    setStatusMessage("正在停止上传并清理服务器待上传记录…");
    if (!run.uploadId) return;
    try {
      const accessToken = await getAccessToken();
      await cancelServerUpload(run, accessToken);
      const retained = await renewDraftAfterCancelledUpload(run);
      if (activeUploadRunRef.current === run) {
        activeUploadRunRef.current = null;
        setUploadState("idle");
        setStatusMessage(
          retained
            ? "上传已取消，所选图片仍保留在本机，可重新提交。"
            : "上传已取消，但本地草稿无法安全更新，已从当前页面移除。",
        );
      }
    } catch (error: unknown) {
      run.cleanupFailed = true;
      setUploadCleanupPending(true);
      setUploadState("error");
      setStatusMessage(
        error instanceof Error ? error.message : "取消上传失败，请稍后重试。",
      );
    }
  }

  async function confirmAndSearch(
    selected = practice ? repeatInput : characterInput,
  ): Promise<void> {
    if (
      !artworkId ||
      isSearching ||
      deletingRef.current ||
      switchLock.current ||
      (practice && uploadState !== "passed")
    ) {
      return;
    }
    setIsSearching(true);
    setStatusMessage(
      practice ? "正在核对再练作品…" : "正在检索已审核的名家同字范字…",
    );
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    const boundedFetch: typeof fetch = (url, init) =>
      fetch(url, { ...init, signal: controller.signal });
    try {
      const { accessToken, owner } = await getIdentity();
      const checkpoint = uploadCheckpointRef.current;
      if (
        !checkpoint ||
        checkpoint.stage !== "analysis" ||
        checkpoint.id !== artworkId ||
        checkpoint.practiceId !== practice?.id ||
        checkpoint.expectedGlyphId !== practice?.master.glyphId ||
        owner !== uploadOwnerRef.current
      ) {
        setStatusMessage("当前账号或练习已变化，请重新选择作品。");
        return;
      }
      if (practice) {
        await confirmRepeatCharacter(
          apiBaseUrl,
          accessToken,
          artworkId,
          selected,
          practice.character,
          boundedFetch,
        );
        trackEvent("CHARACTER_CONFIRMED");
        const updated = await addPracticeAttempt(
          apiBaseUrl,
          accessToken,
          practice.id,
          artworkId,
          practice.master.glyphId,
          boundedFetch,
        );
        pendingAdviceEvents.current.add(artworkId);
        setPractice(visiblePractice(updated));
        setCurrentArtworkSaved(true);
        setStatusMessage(
          `第 ${updated.attempts.length} 次练习已保存。旧分享链接已撤销，如需分享请重新创建。`,
        );
        setActiveShareId(null);
        return;
      }
      clearCatalog();
      const character = await confirmArtworkCharacter(
        apiBaseUrl,
        accessToken,
        artworkId,
        selected,
        boundedFetch,
      );
      trackEvent("CHARACTER_CONFIRMED");
      const catalog = await fetchCatalog(
        apiBaseUrl,
        character,
        {},
        boundedFetch,
      );
      trackEvent("CATALOG_RESULTS_VIEWED");
      setCharacterInput(character);
      setCatalogCharacter(catalog.canonicalCharacter);
      setGlyphs(catalog.glyphs);
      setCatalogFacets(catalog.facets);
      setCatalogFilters(catalog.filters);
      selectGlyph(null);
      setStatusMessage(
        catalog.glyphs.length > 0
          ? `找到 ${catalog.glyphs.length} 个来源可靠的范字。`
          : "暂未找到权利和来源均已审核通过的同字范字。",
      );
    } catch (error: unknown) {
      setStatusMessage(
        controller.signal.aborted
          ? practice
            ? "请求超时，保存结果尚未确认。请用同一作品重试或核对练习历史。"
            : "查字超时，请稍后重试。"
          : error instanceof Error
            ? error.message
            : "检索失败，请稍后重试。",
      );
    } finally {
      clearTimeout(timeout);
      setIsSearching(false);
    }
  }

  async function applyCatalogFilters(next: CatalogFilters): Promise<void> {
    if (isSearching || !characterInput) return;
    setFiltering(true);
    await filterRequest.run(
      (signal) =>
        fetchCatalog(apiBaseUrl, characterInput, next, (url, init) =>
          fetch(url, { ...init, signal }),
        ),
      (catalog) => {
        if (catalog.canonicalCharacter !== catalogCharacter) {
          clearCatalog();
          setStatusMessage("范字目录已更新，请重新确认所写汉字。");
          return;
        }
        setGlyphs(catalog.glyphs);
        setCatalogFacets(catalog.facets);
        setCatalogFilters(catalog.filters);
        selectGlyph(null);
        setStatusMessage(
          catalog.glyphs.length > 0
            ? `筛选后有 ${catalog.glyphs.length} 个可靠范字。`
            : "当前筛选下没有经过审核的同字范字。",
        );
      },
      (error) => {
        setStatusMessage(
          error instanceof Error ? error.message : "筛选失败，请稍后重试。",
        );
      },
      () => setFiltering(false),
    );
  }

  async function showGlyphDetail(): Promise<void> {
    if (!selectedGlyph || detailLoading) return;
    setGlyphDetail(null);
    setDetailLoading(true);
    await detailRequest.run(
      (signal) =>
        fetchGlyphDetail(apiBaseUrl, selectedGlyph.id, (url, init) =>
          fetch(url, { ...init, signal }),
        ),
      (detail) => {
        if (
          detail.id !== selectedGlyph.id ||
          detail.edition.id !== selectedGlyph.edition.id ||
          detail.work.id !== selectedGlyph.work.id ||
          detail.authenticityGrade !== selectedGlyph.authenticityGrade
        )
          throw new Error("范字版本已变化，请重新查字。");
        setGlyphDetail(detail);
      },
      (error) => {
        setStatusMessage(
          error instanceof Error ? error.message : "范字详情加载失败。",
        );
      },
      () => setDetailLoading(false),
    );
  }

  async function savePractice(): Promise<void> {
    if (
      !artworkId ||
      !selectedGlyph ||
      isSearching ||
      practice ||
      uploadState !== "passed"
    )
      return;
    setIsSearching(true);
    try {
      const { accessToken, owner } = await getIdentity();
      const checkpoint = uploadCheckpointRef.current;
      if (
        !checkpoint ||
        checkpoint.stage !== "analysis" ||
        checkpoint.id !== artworkId ||
        checkpoint.practiceId ||
        owner !== uploadOwnerRef.current
      ) {
        setStatusMessage("当前账号或练习已变化，请重新选择作品。");
        return;
      }
      const saved = await createPractice(
        apiBaseUrl,
        accessToken,
        artworkId,
        selectedGlyph.id,
      );
      pendingAdviceEvents.current.add(artworkId);
      setPractice(visiblePractice(saved));
      setCurrentArtworkSaved(true);
      setPendingFavorite(null);
      trackEvent("PRACTICE_CREATED", saved.id);
      try {
        await favoriteGlyph(apiBaseUrl, accessToken, selectedGlyph.id);
        setStatusMessage(
          "练习记录已保存，范字也已收藏。你可以再写一次或主动分享。",
        );
      } catch {
        setPendingFavorite({
          practiceId: saved.id,
          owner,
          glyphId: selectedGlyph.id,
        });
        setStatusMessage(
          "练习记录已保存，范字收藏尚未确认。可在练习记录中单独重试收藏。",
        );
      }
    } catch (error: unknown) {
      setStatusMessage(error instanceof Error ? error.message : "保存失败。");
    } finally {
      setIsSearching(false);
    }
  }

  async function retryFavorite(): Promise<void> {
    if (
      !pendingFavorite ||
      favoritesLoading ||
      practice?.id !== pendingFavorite.practiceId ||
      practice.master.glyphId !== pendingFavorite.glyphId
    )
      return;
    setFavoritesLoading(true);
    try {
      const { accessToken, owner } = await getIdentity();
      if (owner !== pendingFavorite.owner) {
        setStatusMessage("当前账号已变化，无法继续上次收藏。");
        return;
      }
      await favoriteGlyph(apiBaseUrl, accessToken, pendingFavorite.glyphId);
      setPendingFavorite((current) =>
        current === pendingFavorite ? null : current,
      );
      setStatusMessage("范字已收藏。");
    } catch {
      setStatusMessage("收藏尚未确认，稍后可重试。练习记录已保存。");
    } finally {
      setFavoritesLoading(false);
    }
  }

  async function sharePractice(): Promise<void> {
    if (!practice?.attempts.length || deletingRef.current) return;
    try {
      const accessToken = await getAccessToken();
      const share = await createPracticeShare(
        apiBaseUrl,
        accessToken,
        practice,
      );
      if (
        deletingRef.current ||
        practice.attempts.some((a) => revokedIds.current.has(a.artworkId))
      ) {
        await revokePracticeShare(apiBaseUrl, accessToken, share.id);
        return;
      }
      setActiveShareId(share.id);
      await Share.share({
        message: `看看我的“${practice.character}”字练习：${share.url}`,
        title: "书法练习记录",
        url: share.url,
      });
    } catch (error: unknown) {
      setStatusMessage(error instanceof Error ? error.message : "分享失败。");
    }
  }

  async function revokeShare(): Promise<void> {
    if (!activeShareId) return;
    try {
      const accessToken = await getAccessToken();
      await revokePracticeShare(apiBaseUrl, accessToken, activeShareId);
      setActiveShareId(null);
      setStatusMessage("分享已撤销，原链接现在不可访问。");
    } catch (error: unknown) {
      setStatusMessage(error instanceof Error ? error.message : "撤销失败。");
    }
  }

  async function sendAdviceFeedback(rating: AdviceRating): Promise<void> {
    const analysis = latestAttempt?.analysis;
    if (!analysis?.id || analysis.status !== "READY") {
      throw new Error("请刷新练习记录后再反馈。");
    }
    await submitAdviceFeedback(
      apiBaseUrl,
      await getAccessToken(),
      analysis.id,
      rating,
    );
    setFeedbackVisible(false);
  }

  function confirmDeleteLatestArtwork(): void {
    const latest = practice?.attempts.at(-1);
    if (!latest) return;
    Alert.alert(
      "删除本次原图？",
      "确认后会立即撤销图片访问和相关分享，再由后台安全清理原图；物理清理完成后无法恢复。",
      [
        { style: "cancel", text: "取消" },
        {
          onPress: () => void removeArtwork(latest.artworkId),
          style: "destructive",
          text: "确认删除",
        },
      ],
    );
  }

  async function removeArtwork(id: string): Promise<void> {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setCleanup({ id, busy: true, message: "正在核对原图清理状态…" });
    try {
      const token = await getAccessToken();
      const status = await cleanArtwork({
        baseUrl: apiBaseUrl,
        token,
        artworkId: id,
        onRevoked: () => {
          if (revokedIds.current.has(id)) return;
          revokedIds.current.add(id);
          pendingAdviceEvents.current.delete(id);
          setPractice((current) =>
            current ? withoutArtwork(current, id) : null,
          );
          setPracticeHistory((current) =>
            current.map((item) => withoutArtwork(item, id)),
          );
          setHistoricalComparison((current) =>
            current.filter((item) => item.artworkId !== id),
          );
          setActiveShareId(null);
          const checkpoint = uploadCheckpointRef.current;
          if (checkpoint?.stage === "analysis" && checkpoint.id === id) {
            uploadCheckpointRef.current = null;
            uploadOwnerRef.current = null;
            setRetryStage(null);
            setArtwork(null);
            setArtworkId(null);
            setUploadState("idle");
            setCandidateCharacters([]);
            setQualityFindings([]);
            setCurrentArtworkSaved(false);
            void clearArtworkDraft(artworkDraftStore).catch(() =>
              Alert.alert("本地副本清理失败", "请检查本机存储后重启应用。"),
            );
          }
          setCleanup({
            id,
            busy: true,
            message: "原图访问和相关分享已撤销，正在核对后台清理进度。",
          });
        },
      });
      if (status === "DELETED") {
        setCleanup(null);
        setStatusMessage("服务器原图已完成物理清理，相关分享保持失效。");
      } else {
        setCleanup({
          id,
          busy: false,
          message:
            status === "FAILED"
              ? "原图访问已撤销，后台清理失败。"
              : "原图访问已撤销，后台清理尚未完成。",
        });
      }
    } catch {
      setCleanup({
        id,
        busy: false,
        message: revokedIds.current.has(id)
          ? "原图访问已撤销，暂时无法核对物理清理状态。"
          : "暂时无法确认删除请求是否成功。",
      });
    } finally {
      deletingRef.current = false;
    }
  }

  const selectionLocked =
    isSearching ||
    switching ||
    uploadCleanupPending ||
    ["uploading", "cancelling", "analyzing"].includes(uploadState);
  const latestAttempt = practice?.attempts.at(-1);
  const latestAdviceLowConfidence =
    latestAttempt?.advice?.status === "LOW_CONFIDENCE";
  const latestStructureAdvice = usableAdvice(latestAttempt);
  const guideAdvice =
    artworkId &&
    latestAttempt?.artworkId === artworkId &&
    selectedGlyph?.id === practice?.master.glyphId
      ? latestStructureAdvice
      : null;
  const repeat = practice?.master.imageUrl
    ? repeatReview(practice.attempts)
    : null;
  const historyReview = historicalReview(historicalComparison);
  const targets = issueTargets(uploadState, artworkId, selectedGlyph?.id);
  const referenceUri = localPreview
    ? (localComparisonUri ?? undefined)
    : selectedGlyph?.image?.url;
  const draftReference = artwork?.reference ?? sample;
  const studyReference =
    !referenceUri && !practice && !selectedGlyph ? draftReference : undefined;
  const referenceLabel = studyReference
    ? "示范字"
    : localPreview
      ? "对照图"
      : "范字";
  const inkModel =
    studyReference && baselines[studyReference.face]?.[studyReference.char];

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <Modal
        visible={switching || alternatives !== null}
        animationType="slide"
        onRequestClose={() => {
          if (!switchLock.current) setAlternatives(null);
        }}
      >
        <SafeAreaView style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.container}>
            <Text style={styles.sectionTitle}>切换参照范字</Text>
            <Text accessibilityLiveRegion="polite" style={styles.helperText}>
              {switchMessage}
            </Text>
            {!switching &&
              alternatives?.map((glyph) => (
                <Pressable
                  key={glyph.id}
                  accessibilityRole="button"
                  style={styles.glyphCard}
                  onPress={() =>
                    Alert.alert(
                      "切换并重新分析？",
                      `改用${glyph.calligrapher.name}《${glyph.work.title}》后，现有结构提示将被替换。练习原图和顺序不变。`,
                      [
                        { text: "取消", style: "cancel" },
                        {
                          text: "确认切换",
                          onPress: () => void changeReference(glyph),
                        },
                      ],
                    )
                  }
                >
                  {glyph.image ? (
                    <Image
                      source={{ uri: glyph.image.url }}
                      resizeMode="contain"
                      style={styles.glyphThumbnail}
                    />
                  ) : null}
                  <View style={styles.glyphMeta}>
                    <Text style={styles.glyphTitle}>
                      {glyph.calligrapher.name}《{glyph.work.title}》
                    </Text>
                    <Text style={styles.helperText}>
                      {glyph.edition.name} ·{" "}
                      {authenticityLabels[glyph.authenticityGrade]}
                    </Text>
                    <Text style={styles.sourceText}>
                      {[
                        glyph.rights.sourceName,
                        glyph.rights.attributionText,
                        glyph.rights.licenseName,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                </Pressable>
              ))}
            {!switching ? (
              <Pressable
                accessibilityRole="button"
                style={styles.secondaryButton}
                onPress={() => setAlternatives(null)}
              >
                <Text style={styles.secondaryButtonText}>关闭</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <Modal
        animationType="slide"
        onRequestClose={cancelArtworkCrop}
        presentationStyle="pageSheet"
        visible={pendingArtworkCrop !== null}
      >
        <SafeAreaView style={styles.cropModal}>
          {pendingArtworkCrop ? (
            <ArtworkCropEditor
              busy={cropProcessing}
              destination={
                pendingArtworkCrop.comparisonOnly
                  ? "comparison"
                  : localPreview && artwork
                    ? "replacement"
                    : "draft"
              }
              onCancel={cancelArtworkCrop}
              onConfirm={confirmArtworkCrop}
              source={pendingArtworkCrop}
            />
          ) : null}
        </SafeAreaView>
      </Modal>
      {localPreview && artwork && choosingReference && (
        <DraftReference
          uri={artwork.uri}
          current={draftReference}
          close={() => setChoosingReference(false)}
          save={async (reference) => {
            const updated = await changeDraftReference(
              artworkDraftStore,
              artwork,
              reference,
            );
            setArtwork(updated);
            resetComparison();
            setComparisonMode("side");
            setStatusMessage(
              "已为草稿选用「" +
                reference.char +
                "」 · " +
                fonts[reference.face],
            );
          }}
        />
      )}
      <ScrollView ref={captureScroll} contentContainerStyle={styles.container}>
        <View>
          <Text style={styles.eyebrow}>
            {localPreview ? "拍字对比 · 仅在本机" : "拍字对比"}
          </Text>
          <Text style={styles.title}>
            {studyReference
              ? "对照临写「" + studyReference.char + "」"
              : localPreview
                ? "拍下一个字，看看它的布局"
                : "写一个字，看看名家怎么写"}
          </Text>
          <Text style={styles.body}>
            {localPreview
              ? studyReference
                ? "拍下自己写的字，裁切后向下查看并排或叠加对比。照片不会上传。"
                : "拍照或从相册选字，裁切后可用米字格观察笔画和留白。草稿保存在本机，不会上传。"
              : "先拍摄一个完整、清晰的毛笔楷书单字。图片只会在你确认后上传。"}
          </Text>
        </View>

        {artwork?.reference && sample && !same(artwork.reference, sample) && (
          <Text style={styles.helperText}>
            草稿对照「{artwork.reference.char}」 ·{" "}
            {fonts[artwork.reference.face]}。今日练习仍是「{sample.char}」 ·{" "}
            {fonts[sample.face]}。重新拍摄或选图会使用今日练习的范字。
          </Text>
        )}
        <View style={[styles.historySection, localPreview && styles.hidden]}>
          <Pressable
            accessibilityRole="button"
            disabled={historyLoading}
            onPress={loadPracticeHistory}
            style={styles.historyToggle}
          >
            <Text style={styles.textButtonText}>
              {historyLoading
                ? "加载中…"
                : historyVisible
                  ? "收起练习记录"
                  : "查看练习记录"}
            </Text>
          </Pressable>
          {historyVisible ? (
            <View style={styles.historyList}>
              {practiceHistory.length === 0 ? (
                <Text style={styles.helperText}>还没有保存过练习。</Text>
              ) : null}
              {historyReview ? (
                <View style={styles.historyComparisonCard}>
                  <View style={styles.historyComparisonHeader}>
                    <Text style={styles.glyphTitle}>
                      “{historicalComparison[0]?.character}”两次作品对比
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setHistoricalComparison([])}
                      style={styles.favoriteIconButton}
                    >
                      <Text style={styles.textButtonText}>清空</Text>
                    </Pressable>
                  </View>
                  <View style={styles.historyComparisonImages}>
                    {historyReview.pair.map((selection) => (
                      <View
                        key={selection.artworkId}
                        style={styles.historyComparisonCell}
                      >
                        <Image
                          accessibilityLabel={`${selection.character}字第${selection.attempt.sequence}次练习`}
                          source={{ uri: selection.attempt.imageUrl }}
                          style={styles.historyComparisonImage}
                        />
                        <Text style={styles.caption}>
                          第 {selection.attempt.sequence} 次
                        </Text>
                        <Text style={styles.caption}>
                          {selection.master.calligrapherName}《
                          {selection.master.workTitle}》
                        </Text>
                        <Text style={styles.caption}>
                          {new Date(selection.attempt.createdAt).toLocaleString(
                            "zh-CN",
                          )}
                        </Text>
                      </View>
                    ))}
                  </View>
                  {historyReview.review ? (
                    <ReviewCard review={historyReview.review} />
                  ) : (
                    <Text style={styles.helperText}>{historyReview.note}</Text>
                  )}
                </View>
              ) : historicalComparison.length === 1 ? (
                <Text style={styles.helperText}>
                  已选择一次作品，请再选同一个字的另一次作品。
                </Text>
              ) : (
                <Text style={styles.helperText}>
                  点击作品缩略图可选择两次同字练习并排对比。
                </Text>
              )}
              {practiceHistory.map((item) => (
                <View key={item.id} style={styles.historyPracticeCard}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={selectionLocked}
                    onPress={() => openHistoricalPractice(item)}
                    style={styles.historyRow}
                  >
                    <Text style={styles.historyCharacter}>
                      {item.character}
                    </Text>
                    <View style={styles.historyDetails}>
                      <Text style={styles.historyTitle}>
                        {item.master.calligrapherName}《{item.master.workTitle}
                        》
                      </Text>
                      <Text style={styles.caption}>
                        {new Date(item.createdAt).toLocaleDateString("zh-CN")} ·{" "}
                        {item.attempts.length} 次练习 · 点击打开
                      </Text>
                    </View>
                  </Pressable>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.historyAttemptPicker}>
                      {item.attempts.map((attempt) => {
                        const selected = historicalComparison.some(
                          (selection) =>
                            selection.artworkId === attempt.artworkId,
                        );
                        return (
                          <Pressable
                            accessibilityLabel={`选择${item.character}第${attempt.sequence}次练习进行对比`}
                            accessibilityState={{ selected }}
                            accessibilityRole="button"
                            key={attempt.artworkId}
                            onPress={() =>
                              toggleHistoryComparison({
                                artworkId: attempt.artworkId,
                                attempt,
                                character: item.character,
                                practiceId: item.id,
                                master: item.master,
                              })
                            }
                            style={[
                              styles.historyAttemptChoice,
                              selected
                                ? styles.selectedHistoryAttemptChoice
                                : null,
                            ]}
                          >
                            <Image
                              source={{ uri: attempt.imageUrl }}
                              style={styles.historyAttemptImage}
                            />
                            <Text style={styles.sourceText}>
                              第 {attempt.sequence} 次 ·{" "}
                              {selected ? "已选" : "选择"}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <View style={[styles.favoritesSection, localPreview && styles.hidden]}>
          <Pressable
            accessibilityRole="button"
            disabled={favoritesLoading}
            onPress={loadFavorites}
            style={styles.historyToggle}
          >
            <Text style={styles.textButtonText}>
              {favoritesLoading
                ? "整理中…"
                : favoritesVisible
                  ? "收起我的收藏字帖"
                  : "我的收藏字帖"}
            </Text>
          </Pressable>
          {favoritesVisible && favoriteLibrary ? (
            <View style={styles.favoriteLibrary}>
              <View style={styles.favoriteGroupCreator}>
                <TextInput
                  maxLength={40}
                  onChangeText={setFavoriteGroupName}
                  placeholder="新分组，如：颜体入门"
                  style={styles.favoriteGroupInput}
                  value={favoriteGroupName}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={favoritesLoading}
                  onPress={() => void addFavoriteGroup()}
                  style={styles.favoriteCompactButton}
                >
                  <Text style={styles.modeButtonText}>新建</Text>
                </Pressable>
              </View>
              {favoriteLibrary.groups.length === 0 &&
              favoriteLibrary.ungrouped.length === 0 ? (
                <Text style={styles.helperText}>
                  还没有收藏范字。保存一次练习后，所选范字会自动加入这里。
                </Text>
              ) : null}
              {[
                ...favoriteLibrary.groups,
                {
                  id: null,
                  items: favoriteLibrary.ungrouped,
                  name: "未分组",
                  sortOrder: Number.MAX_SAFE_INTEGER,
                },
              ].map((group) =>
                group.items.length > 0 || group.id ? (
                  <View
                    key={group.id ?? "ungrouped"}
                    style={styles.favoriteGroupCard}
                  >
                    <View style={styles.favoriteGroupHeader}>
                      <Text style={styles.glyphTitle}>
                        {group.name}（{group.items.length}）
                      </Text>
                      {group.id ? (
                        <View style={styles.favoriteInlineActions}>
                          <Pressable
                            accessibilityLabel={`上移分组${group.name}`}
                            accessibilityRole="button"
                            onPress={() =>
                              void updateFavorites(
                                (accessToken) =>
                                  reorderFavoriteGroup(
                                    apiBaseUrl,
                                    accessToken,
                                    group.id!,
                                    "UP",
                                  ),
                                "分组顺序已更新。",
                              )
                            }
                            style={styles.favoriteIconButton}
                          >
                            <Text style={styles.modeButtonText}>↑</Text>
                          </Pressable>
                          <Pressable
                            accessibilityLabel={`下移分组${group.name}`}
                            accessibilityRole="button"
                            onPress={() =>
                              void updateFavorites(
                                (accessToken) =>
                                  reorderFavoriteGroup(
                                    apiBaseUrl,
                                    accessToken,
                                    group.id!,
                                    "DOWN",
                                  ),
                                "分组顺序已更新。",
                              )
                            }
                            style={styles.favoriteIconButton}
                          >
                            <Text style={styles.modeButtonText}>↓</Text>
                          </Pressable>
                          <Pressable
                            accessibilityLabel={`删除分组${group.name}`}
                            accessibilityRole="button"
                            onPress={() =>
                              confirmDeleteFavoriteGroup(group.id!, group.name)
                            }
                            style={styles.favoriteIconButton}
                          >
                            <Text style={styles.destructiveButtonText}>删</Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                    {group.items.map((item) => (
                      <View key={item.favoriteId} style={styles.favoriteItem}>
                        {item.glyph.image ? (
                          <Image
                            accessibilityLabel={`${item.character}的收藏范字`}
                            source={{ uri: item.glyph.image.url }}
                            style={styles.favoriteImage}
                          />
                        ) : (
                          <View style={styles.favoriteMissingImage}>
                            <Text style={styles.historyCharacter}>
                              {item.character}
                            </Text>
                          </View>
                        )}
                        <View style={styles.favoriteItemBody}>
                          <Text style={styles.historyTitle}>
                            {item.character} · {item.glyph.calligrapher.name}《
                            {item.glyph.work.title}》
                          </Text>
                          <View style={styles.favoriteInlineActions}>
                            <Pressable
                              accessibilityRole="button"
                              disabled={selectionLocked}
                              onPress={() => chooseFavorite(item)}
                              style={styles.favoriteCompactButton}
                            >
                              <Text style={styles.modeButtonText}>
                                练这个字
                              </Text>
                            </Pressable>
                            <Pressable
                              accessibilityLabel={`上移${item.character}`}
                              accessibilityRole="button"
                              onPress={() =>
                                void updateFavorites(
                                  (accessToken) =>
                                    reorderFavoriteGlyph(
                                      apiBaseUrl,
                                      accessToken,
                                      item.glyph.id,
                                      "UP",
                                    ),
                                  "范字顺序已更新。",
                                )
                              }
                              style={styles.favoriteIconButton}
                            >
                              <Text style={styles.modeButtonText}>↑</Text>
                            </Pressable>
                            <Pressable
                              accessibilityLabel={`下移${item.character}`}
                              accessibilityRole="button"
                              onPress={() =>
                                void updateFavorites(
                                  (accessToken) =>
                                    reorderFavoriteGlyph(
                                      apiBaseUrl,
                                      accessToken,
                                      item.glyph.id,
                                      "DOWN",
                                    ),
                                  "范字顺序已更新。",
                                )
                              }
                              style={styles.favoriteIconButton}
                            >
                              <Text style={styles.modeButtonText}>↓</Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() =>
                                void updateFavorites(
                                  (accessToken) =>
                                    unfavoriteGlyph(
                                      apiBaseUrl,
                                      accessToken,
                                      item.glyph.id,
                                    ),
                                  `已取消收藏“${item.character}”。`,
                                )
                              }
                              style={styles.favoriteIconButton}
                            >
                              <Text style={styles.destructiveButtonText}>
                                取消
                              </Text>
                            </Pressable>
                          </View>
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                          >
                            <View style={styles.favoriteMoveRow}>
                              <Text style={styles.sourceText}>移动到：</Text>
                              {[
                                { id: null, name: "未分组" },
                                ...favoriteLibrary.groups,
                              ].map((target) => (
                                <Pressable
                                  accessibilityRole="button"
                                  disabled={item.groupId === target.id}
                                  key={target.id ?? "ungrouped"}
                                  onPress={() =>
                                    void updateFavorites(
                                      (accessToken) =>
                                        placeFavoriteGlyph(
                                          apiBaseUrl,
                                          accessToken,
                                          item.glyph.id,
                                          target.id,
                                        ),
                                      `已将“${item.character}”移到${target.name}。`,
                                    )
                                  }
                                  style={[
                                    styles.favoriteMoveChip,
                                    item.groupId === target.id
                                      ? styles.activeFilterChip
                                      : null,
                                  ]}
                                >
                                  <Text style={styles.filterChipText}>
                                    {target.name}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          </ScrollView>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null,
              )}
            </View>
          ) : null}
        </View>

        <View style={[styles.feedbackSection, localPreview && styles.hidden]}>
          <Pressable
            accessibilityRole="button"
            disabled={feedbackLoading}
            onPress={loadFeedbackTickets}
            style={styles.historyToggle}
          >
            <Text style={styles.textButtonText}>
              {feedbackLoading
                ? "加载中…"
                : feedbackVisible
                  ? "收起反馈处理进度"
                  : "反馈处理进度"}
            </Text>
          </Pressable>
          {feedbackVisible ? (
            <View style={styles.feedbackTicketList}>
              {feedbackTickets.length === 0 ? (
                <Text style={styles.helperText}>还没有提交过反馈。</Text>
              ) : null}
              {feedbackTickets.map((ticket) => (
                <View key={ticket.id} style={styles.feedbackTicketRow}>
                  <View style={styles.feedbackTicketHeader}>
                    <Text style={styles.historyTitle}>
                      {feedbackKindLabels[ticket.kind]}
                    </Text>
                    <Text style={styles.feedbackStatus}>
                      {feedbackStatusLabels[ticket.status]}
                    </Text>
                  </View>
                  {ticket.message ? (
                    <Text style={styles.helperText}>{ticket.message}</Text>
                  ) : null}
                  {ticket.resolutionNote ? (
                    <Text style={styles.sourceText}>
                      处理说明：{ticket.resolutionNote}
                    </Text>
                  ) : null}
                  <Text style={styles.caption}>
                    更新于 {new Date(ticket.updatedAt).toLocaleString("zh-CN")}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <View style={[styles.privacySection, localPreview && styles.hidden]}>
          <Pressable
            accessibilityRole="button"
            disabled={privacyLoading}
            onPress={loadPrivacyPreferences}
            style={styles.historyToggle}
          >
            <Text style={styles.textButtonText}>
              {privacyLoading
                ? "保存中…"
                : privacyVisible
                  ? "收起隐私与授权"
                  : "隐私与授权"}
            </Text>
          </Pressable>
          {privacyVisible && privacy ? (
            <View style={styles.privacyCard}>
              <View style={styles.privacyRow}>
                <View style={styles.privacyCopy}>
                  <Text style={styles.historyTitle}>保存练习作品</Text>
                  <Text style={styles.helperText}>
                    用于质检、对比和练习历史；关闭后停止新上传。
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="允许保存练习作品"
                  disabled={privacyLoading}
                  onValueChange={(value) =>
                    changePrivacyPreference("allowArtworkStorage", value)
                  }
                  value={privacy.allowArtworkStorage}
                />
              </View>
              <View style={styles.privacyRow}>
                <View style={styles.privacyCopy}>
                  <Text style={styles.historyTitle}>允许公开分享</Text>
                  <Text style={styles.helperText}>
                    默认关闭；关闭时会撤销已有公开分享链接。
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="允许公开分享练习"
                  disabled={privacyLoading}
                  onValueChange={(value) =>
                    changePrivacyPreference("allowPublicSharing", value)
                  }
                  value={privacy.allowPublicSharing}
                />
              </View>
              <View style={styles.privacyRow}>
                <View style={styles.privacyCopy}>
                  <Text style={styles.historyTitle}>允许用于模型训练</Text>
                  <Text style={styles.helperText}>
                    默认关闭，独立于产品存储；当前系统不会自动导出训练数据。
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="允许作品用于模型训练"
                  disabled={privacyLoading}
                  onValueChange={(value) =>
                    changePrivacyPreference("allowModelTraining", value)
                  }
                  value={privacy.allowModelTraining}
                />
              </View>
              <Text style={styles.privacyPolicy}>
                授权版本：{privacy.policyVersion}。每次变更均单独记录时间。
              </Text>
            </View>
          ) : null}
        </View>

        {artwork ? (
          <View style={styles.previewCard}>
            <View style={styles.draftCanvas}>
              <Image
                accessibilityLabel="已选择的书法作品"
                resizeMode="contain"
                source={{ uri: artwork.uri }}
                style={styles.previewImage}
              />
              {showDraftGrid ? (
                <View pointerEvents="none" style={styles.centerGuideLayer}>
                  <View style={styles.centerGuideVertical} />
                  <View style={styles.centerGuideHorizontal} />
                  <View
                    style={[
                      styles.diagonal,
                      { transform: [{ rotate: "45deg" }] },
                    ]}
                  />
                  <View
                    style={[
                      styles.diagonal,
                      { transform: [{ rotate: "-45deg" }] },
                    ]}
                  />
                </View>
              ) : null}
            </View>
            <View style={styles.gridToggle}>
              <Text style={styles.historyTitle}>米字格辅助线</Text>
              <Switch
                accessibilityLabel="显示米字格辅助线"
                value={showDraftGrid}
                onValueChange={setShowDraftGrid}
              />
            </View>
            <Text style={styles.caption}>
              已选择 {artwork.width} × {artwork.height} 图片
            </Text>
          </View>
        ) : (
          <View style={styles.guideCard}>
            {studyReference && studyReference.face >= 2 ? (
              <LiangImage
                sourceId={studyReference.sourceId}
                face={studyReference.face}
                char={studyReference.char}
                size={150}
              />
            ) : (
              <Text
                style={[
                  styles.guideCharacter,
                  studyReference && {
                    fontFamily: families[studyReference.face],
                    fontWeight: "normal",
                  },
                ]}
              >
                {studyReference?.char ?? "永"}
              </Text>
            )}
            <Text style={styles.caption}>
              让字迹完整出现在方框内，四周保留少量纸面。
            </Text>
          </View>
        )}

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            disabled={selectionLocked}
            onPress={() => void openCamera()}
            style={[
              styles.primaryButton,
              selectionLocked ? styles.disabledButton : null,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {artwork ? "重新拍摄" : "拍摄单字"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={selectionLocked}
            onPress={() => void openLibrary()}
            style={[
              styles.secondaryButton,
              selectionLocked ? styles.disabledButton : null,
            ]}
          >
            <Text style={styles.secondaryButtonText}>从相册选择</Text>
          </Pressable>
          {artwork &&
          (uploadState === "idle" ||
            uploadState === "error" ||
            uploadState === "retake") &&
          !uploadCleanupPending ? (
            <Pressable
              accessibilityRole="button"
              onPress={confirmDiscardLocalArtworkDraft}
              style={styles.cancelUploadButton}
            >
              <Text style={styles.cancelUploadText}>放弃本地草稿</Text>
            </Pressable>
          ) : null}
          {artwork && studyReference && archive && (
            <Pressable
              accessibilityRole="button"
              disabled={selectionLocked}
              style={styles.secondaryButton}
              onPress={() =>
                artwork.reference
                  ? archive(artwork)
                  : Alert.alert(
                      "确认草稿归属",
                      "这张草稿没有记录范字。保存为「" +
                        studyReference.char +
                        "」 · " +
                        fonts[studyReference.face] +
                        " 的练习吗？",
                      [
                        { text: "取消", style: "cancel" },
                        {
                          text: "确认保存",
                          onPress: () =>
                            archive({ ...artwork, reference: studyReference }),
                        },
                      ],
                    )
              }
            >
              <Text style={styles.secondaryButtonText}>
                保存「{studyReference.char}」到我的作品
              </Text>
            </Pressable>
          )}
          {artwork && localPreview ? (
            <>
              {!localComparisonUri && (
                <Pressable
                  accessibilityRole="button"
                  disabled={selectionLocked}
                  style={styles.secondaryButton}
                  onPress={() => setChoosingReference(true)}
                >
                  <Text style={styles.secondaryButtonText}>
                    {referenceAction(!!studyReference)}
                  </Text>
                </Pressable>
              )}
              {studyReference && (
                <Pressable
                  accessibilityRole="button"
                  style={styles.primaryButton}
                  onPress={() =>
                    captureScroll.current?.scrollTo({
                      y: comparisonTop.current,
                      animated: true,
                    })
                  }
                >
                  <Text style={styles.primaryButtonText}>
                    对照「{studyReference.char}」
                  </Text>
                </Pressable>
              )}
              <Text style={styles.helperText}>
                {studyReference
                  ? "下方可直接对照示范字。也可以添加第二张照片，比较两次临写。"
                  : "对照图仅临时缓存，退出拍字对比后只保留草稿。"}
              </Text>
              <View style={styles.comparisonActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={selectionLocked}
                  onPress={() => void openCamera(true)}
                  style={[styles.secondaryButton, styles.comparisonAction]}
                >
                  <Text style={styles.secondaryButtonText}>拍摄对照图</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={selectionLocked}
                  onPress={() => void openLibrary(true)}
                  style={[styles.secondaryButton, styles.comparisonAction]}
                >
                  <Text style={styles.secondaryButtonText}>
                    {localComparisonUri
                      ? "从相册更换对照图"
                      : "从相册添加对照图"}
                  </Text>
                </Pressable>
              </View>
              {localComparisonUri ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setLocalComparisonUri(null);
                    resetComparison();
                    setComparisonMode("side");
                  }}
                  style={styles.cancelUploadButton}
                >
                  <Text style={styles.cancelUploadText}>
                    {draftReference ? "移除对照图，恢复示范字" : "移除对照图"}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
          {artwork && !localPreview ? (
            <Pressable
              accessibilityRole="button"
              disabled={
                uploadState === "uploading" ||
                uploadState === "cancelling" ||
                uploadState === "analyzing" ||
                uploadState === "passed" ||
                uploadState === "retake" ||
                uploadState === "fallback" ||
                uploadCleanupPending
              }
              onPress={submitArtwork}
              style={[
                styles.uploadButton,
                uploadState === "uploading" ||
                uploadState === "cancelling" ||
                uploadState === "analyzing" ||
                uploadState === "passed" ||
                uploadState === "retake" ||
                uploadState === "fallback" ||
                uploadCleanupPending
                  ? styles.disabledButton
                  : null,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {uploadState === "cancelling"
                  ? "正在取消…"
                  : uploadState === "uploading" || uploadState === "analyzing"
                    ? "正在处理…"
                    : uploadState === "passed"
                      ? "质检通过"
                      : uploadState === "fallback"
                        ? "可手动确认"
                        : uploadState === "retake"
                          ? "请重新拍摄或选图"
                          : uploadState === "error" && retryStage === "analysis"
                            ? "重新查询质检结果"
                            : uploadState === "error" &&
                                retryStage === "confirm"
                              ? "重试确认上传"
                              : "确认并继续"}
              </Text>
            </Pressable>
          ) : null}
          {artwork &&
          (["uploading", "cancelling"].includes(uploadState) ||
            uploadCleanupPending) ? (
            <Pressable
              accessibilityRole="button"
              disabled={uploadState === "cancelling"}
              onPress={cancelArtworkSubmission}
              style={[
                styles.cancelUploadButton,
                uploadState === "cancelling" ? styles.disabledButton : null,
              ]}
            >
              <Text style={styles.cancelUploadText}>
                {uploadState === "cancelling"
                  ? "正在清理…"
                  : uploadCleanupPending
                    ? "重试服务器清理"
                    : "取消上传"}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {statusMessage ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[
              styles.nextStep,
              uploadState === "error" ? styles.errorText : null,
            ]}
          >
            {statusMessage}
          </Text>
        ) : null}
        {cleanup ? (
          <View style={styles.findingsCard}>
            <Text accessibilityLiveRegion="polite" style={styles.helperText}>
              {cleanup.message}
            </Text>
            {!cleanup.busy ? (
              <Pressable
                accessibilityRole="button"
                style={styles.secondaryButton}
                onPress={() => void removeArtwork(cleanup.id)}
              >
                <Text style={styles.secondaryButtonText}>重试原图清理</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {qualityFindings.length > 0 ? (
          <View style={styles.findingsCard}>
            {qualityFindings.map((finding) => (
              <Text key={finding.code} style={styles.findingText}>
                · {finding.message}
              </Text>
            ))}
          </View>
        ) : null}

        {(uploadState === "passed" || uploadState === "fallback") &&
        !currentArtworkSaved ? (
          <View style={styles.characterCard}>
            <Text style={styles.sectionTitle}>确认你写的字</Text>
            <Text style={styles.helperText}>
              {practice
                ? uploadState === "fallback"
                  ? "本次质检未完成，请重新拍摄后再保存。"
                  : `正在再练“${practice.character}”。写法不同？可输入原字或点选候选，核对同字后再保存。`
                : candidateCharacters.length
                  ? "点选你写的字查找名家写法。候选不对？可以手动输入。"
                  : "暂无识别候选，请手动输入一个汉字查找名家写法。"}
            </Text>
            {artworkId &&
            uploadState === "passed" &&
            candidateCharacters.length > 0 ? (
              <View style={styles.candidateRow}>
                {candidateCharacters.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityLabel={
                      practice
                        ? `选择再练原字“${value}”，待确认保存`
                        : `确认“${value}”并查找名家写法`
                    }
                    disabled={isSearching}
                    style={styles.candidateButton}
                    onPress={() => {
                      if (practice) {
                        setRepeatInput(value);
                        return;
                      }
                      setCharacterInput(value);
                      void confirmAndSearch(value);
                    }}
                  >
                    <Text style={styles.candidateText}>{value}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.characterRow}>
              <TextInput
                accessibilityLabel="输入所写汉字"
                autoCorrect={false}
                maxLength={2}
                editable={
                  !isSearching && (!practice || uploadState === "passed")
                }
                onChangeText={(value) => {
                  if (practice) {
                    setRepeatInput(value);
                    return;
                  }
                  setCharacterInput(value);
                  clearCatalog();
                }}
                placeholder="永"
                style={styles.characterInput}
                textAlign="center"
                value={practice ? repeatInput : characterInput}
              />
              <Pressable
                accessibilityRole="button"
                disabled={
                  isSearching || (uploadState === "fallback" && !!practice)
                }
                onPress={() => void confirmAndSearch()}
                style={[
                  styles.searchButton,
                  isSearching ? styles.disabledButton : null,
                ]}
              >
                <Text style={styles.primaryButtonText}>
                  {isSearching
                    ? "处理中…"
                    : uploadState === "fallback" && practice
                      ? "请重新拍摄后保存"
                      : practice
                        ? "确认并保存再练"
                        : "找名家写法"}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {glyphs.length > 0 || catalogFacets.calligraphers.length > 0 ? (
          <View style={styles.catalogSection}>
            <Text style={styles.sectionTitle}>名家同字范字</Text>
            {catalogCharacter && catalogCharacter !== characterInput ? (
              <Text style={styles.helperText}>
                你查的是“{characterInput}”，以下按规范字“{catalogCharacter}
                ”展示，字形可能不同。
              </Text>
            ) : null}
            <Text style={styles.filterLabel}>按书家筛选</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.filterRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const next = { ...catalogFilters };
                    delete next.calligrapherId;
                    delete next.workId;
                    void applyCatalogFilters(next);
                  }}
                  style={[
                    styles.filterChip,
                    !catalogFilters.calligrapherId
                      ? styles.activeFilterChip
                      : null,
                  ]}
                >
                  <Text style={styles.filterChipText}>全部</Text>
                </Pressable>
                {catalogFacets.calligraphers.map((item) => (
                  <Pressable
                    accessibilityRole="button"
                    key={item.id}
                    onPress={() => {
                      const next = {
                        ...catalogFilters,
                        calligrapherId: item.id,
                      };
                      delete next.workId;
                      void applyCatalogFilters(next);
                    }}
                    style={[
                      styles.filterChip,
                      catalogFilters.calligrapherId === item.id
                        ? styles.activeFilterChip
                        : null,
                    ]}
                  >
                    <Text style={styles.filterChipText}>{item.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <Text style={styles.filterLabel}>按碑帖筛选</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.filterRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const next = { ...catalogFilters };
                    delete next.workId;
                    void applyCatalogFilters(next);
                  }}
                  style={[
                    styles.filterChip,
                    !catalogFilters.workId ? styles.activeFilterChip : null,
                  ]}
                >
                  <Text style={styles.filterChipText}>全部</Text>
                </Pressable>
                {catalogFacets.works
                  .filter(
                    (item) =>
                      !catalogFilters.calligrapherId ||
                      item.calligrapherId === catalogFilters.calligrapherId,
                  )
                  .map((item) => (
                    <Pressable
                      accessibilityRole="button"
                      key={item.id}
                      onPress={() =>
                        void applyCatalogFilters({
                          ...catalogFilters,
                          workId: item.id,
                        })
                      }
                      style={[
                        styles.filterChip,
                        catalogFilters.workId === item.id
                          ? styles.activeFilterChip
                          : null,
                      ]}
                    >
                      <Text style={styles.filterChipText}>{item.title}</Text>
                    </Pressable>
                  ))}
              </View>
            </ScrollView>
            <View style={styles.filterRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const next = { ...catalogFilters };
                  if (next.scriptStyle) delete next.scriptStyle;
                  else next.scriptStyle = "REGULAR";
                  void applyCatalogFilters(next);
                }}
                style={[
                  styles.filterChip,
                  catalogFilters.scriptStyle === "REGULAR"
                    ? styles.activeFilterChip
                    : null,
                ]}
              >
                <Text style={styles.filterChipText}>只看楷书</Text>
              </Pressable>
            </View>
            {glyphs.length === 0 ? (
              <Text style={styles.helperText}>当前筛选下暂无可靠范字。</Text>
            ) : null}
            {glyphs.map((glyph) => (
              <Pressable
                accessibilityRole="button"
                key={glyph.id}
                onPress={() => {
                  selectGlyph(glyph);
                  resetComparison();
                  trackEvent("GLYPH_SELECTED");
                }}
                style={[
                  styles.glyphCard,
                  selectedGlyph?.id === glyph.id
                    ? styles.selectedGlyphCard
                    : null,
                ]}
              >
                {glyph.image ? (
                  <Image
                    accessibilityLabel={`${glyph.calligrapher.name}《${glyph.work.title}》 · ${catalogCharacter ?? characterInput}字 · ${authenticityLabels[glyph.authenticityGrade]}`}
                    resizeMode="contain"
                    source={{ uri: glyph.image.url }}
                    style={styles.glyphThumbnail}
                  />
                ) : (
                  <View style={styles.missingImage}>
                    <Text style={styles.helperText}>暂无公开缩略图</Text>
                  </View>
                )}
                <View style={styles.glyphMeta}>
                  <Text style={styles.glyphTitle}>
                    {glyph.calligrapher.dynasty} · {glyph.calligrapher.name}
                  </Text>
                  <Text style={styles.helperText}>《{glyph.work.title}》</Text>
                  <Text style={styles.sourceText}>
                    {authenticityLabels[glyph.authenticityGrade]}
                    {"\n"}
                    来源：{glyph.rights.sourceName}
                    {glyph.authenticityGrade === "C_MODERN_COPY"
                      ? `\n${glyph.rights.attributionText ?? "署名待核验"}\n许可：${glyph.rights.licenseName ?? "待核验"}`
                      : null}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        {(referenceUri || studyReference) && artwork ? (
          <View
            style={styles.compareSection}
            onLayout={(event) => {
              comparisonTop.current = event.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.sectionTitle}>
              {studyReference
                ? "与示范字对比"
                : localPreview
                  ? "本地作品对比"
                  : "与范字对比"}
            </Text>
            {studyReference && (
              <Text style={styles.helperText}>
                「{studyReference.char}」 · {fonts[studyReference.face]}
                {studyReference.face >= 2
                  ? " · 馆藏局部，叠加时可调节原帖透明度。"
                  : "字体示范，非碑帖原迹。叠加时红色为示范字。"}
              </Text>
            )}
            {inkModel && studyReference && (
              <InkGuide
                key={[
                  artwork.uri,
                  studyReference.face,
                  studyReference.char,
                ].join(":")}
                character={studyReference.char}
                source={fonts[studyReference.face]}
                uri={artwork.uri}
                model={inkModel}
              />
            )}
            <View style={styles.modeRow}>
              {(["side", "overlay"] as const).map((mode) => (
                <Pressable
                  accessibilityRole="button"
                  key={mode}
                  onPress={() => setComparisonMode(mode)}
                  style={[
                    styles.modeButton,
                    comparisonMode === mode ? styles.activeModeButton : null,
                  ]}
                >
                  <Text style={styles.modeButtonText}>
                    {mode === "side" ? "并排" : "叠加"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {comparisonMode === "side" ? (
              <View style={styles.sideBySide}>
                <View style={styles.compareCell}>
                  <View style={styles.compareImageViewport}>
                    <Image
                      source={{ uri: artwork.uri }}
                      style={[
                        styles.compareImage,
                        { transform: [{ scale: userSideScale }] },
                      ]}
                    />
                  </View>
                  <Text style={styles.caption}>我的字</Text>
                  <View style={styles.zoomControls}>
                    <Pressable
                      accessibilityLabel="缩小我的字"
                      accessibilityRole="button"
                      onPress={() =>
                        setUserSideScale((value) =>
                          adjustComparisonScale(value, -0.25),
                        )
                      }
                      style={styles.compactControl}
                    >
                      <Text style={styles.modeButtonText}>−</Text>
                    </Pressable>
                    <Text style={styles.zoomValue}>
                      {Math.round(userSideScale * 100)}%
                    </Text>
                    <Pressable
                      accessibilityLabel="放大我的字"
                      accessibilityRole="button"
                      onPress={() =>
                        setUserSideScale((value) =>
                          adjustComparisonScale(value, 0.25),
                        )
                      }
                      style={styles.compactControl}
                    >
                      <Text style={styles.modeButtonText}>＋</Text>
                    </Pressable>
                  </View>
                </View>
                <View style={styles.compareCell}>
                  <View style={styles.compareImageViewport}>
                    {studyReference ? (
                      <StudyReference
                        sample={studyReference}
                        scale={masterSideScale}
                      />
                    ) : (
                      <Image
                        source={{ uri: referenceUri }}
                        style={[
                          styles.compareImage,
                          { transform: [{ scale: masterSideScale }] },
                        ]}
                      />
                    )}
                  </View>
                  <Text style={styles.caption}>
                    {studyReference
                      ? "示范字"
                      : localPreview
                        ? "对照图"
                        : selectedGlyph?.calligrapher.name}
                  </Text>
                  <View style={styles.zoomControls}>
                    <Pressable
                      accessibilityLabel={"缩小" + referenceLabel}
                      accessibilityRole="button"
                      onPress={() =>
                        setMasterSideScale((value) =>
                          adjustComparisonScale(value, -0.25),
                        )
                      }
                      style={styles.compactControl}
                    >
                      <Text style={styles.modeButtonText}>−</Text>
                    </Pressable>
                    <Text style={styles.zoomValue}>
                      {Math.round(masterSideScale * 100)}%
                    </Text>
                    <Pressable
                      accessibilityLabel={"放大" + referenceLabel}
                      accessibilityRole="button"
                      onPress={() =>
                        setMasterSideScale((value) =>
                          adjustComparisonScale(value, 0.25),
                        )
                      }
                      style={styles.compactControl}
                    >
                      <Text style={styles.modeButtonText}>＋</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : (
              <>
                <View
                  {...overlayPanResponder.panHandlers}
                  accessibilityLabel="叠加对比画布，单指移动，双指缩放和旋转"
                  style={styles.overlayCanvas}
                >
                  <Image
                    source={{ uri: artwork.uri }}
                    style={styles.overlayImage}
                  />
                  {guidesVisible && guideAdvice ? (
                    <StructureGuide
                      color="#2E7D5B"
                      metrics={guideAdvice.user}
                    />
                  ) : null}
                  <View
                    pointerEvents="none"
                    style={[
                      styles.overlayTransformLayer,
                      {
                        opacity: masterOpacity,
                        transform: [
                          { translateX: overlayTransform.translateX },
                          { translateY: overlayTransform.translateY },
                          { scale: overlayTransform.scale },
                          { rotate: `${overlayTransform.rotation}deg` },
                        ],
                      },
                    ]}
                  >
                    {studyReference ? (
                      <StudyReference sample={studyReference} overlay />
                    ) : (
                      <Image
                        source={{ uri: referenceUri }}
                        style={styles.overlayImage}
                      />
                    )}
                    {guidesVisible && guideAdvice ? (
                      <StructureGuide
                        color="#B54232"
                        metrics={guideAdvice.master}
                      />
                    ) : null}
                  </View>
                  {guidesVisible ? (
                    <View pointerEvents="none" style={styles.centerGuideLayer}>
                      <View style={styles.centerGuideVertical} />
                      <View style={styles.centerGuideHorizontal} />
                    </View>
                  ) : null}
                </View>
                <Text style={styles.gestureHelp}>
                  单指移动{referenceLabel}，双指缩放并旋转；不会修改原图。
                </Text>
                <View style={styles.opacityRow}>
                  {[0.25, 0.5, 0.75].map((opacity) => (
                    <Pressable
                      accessibilityRole="button"
                      key={opacity}
                      onPress={() => setMasterOpacity(opacity)}
                      style={[
                        styles.opacityButton,
                        masterOpacity === opacity
                          ? styles.activeModeButton
                          : null,
                      ]}
                    >
                      <Text style={styles.modeButtonText}>
                        {opacity * 100}%
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.transformControls}>
                  <Pressable
                    accessibilityLabel={"缩小叠加" + referenceLabel}
                    accessibilityRole="button"
                    onPress={() => changeOverlayScale(-0.1)}
                    style={styles.compactControl}
                  >
                    <Text style={styles.modeButtonText}>缩小</Text>
                  </Pressable>
                  <Pressable
                    accessibilityLabel={"放大叠加" + referenceLabel}
                    accessibilityRole="button"
                    onPress={() => changeOverlayScale(0.1)}
                    style={styles.compactControl}
                  >
                    <Text style={styles.modeButtonText}>放大</Text>
                  </Pressable>
                  <Pressable
                    accessibilityLabel={"逆时针旋转" + referenceLabel}
                    accessibilityRole="button"
                    onPress={() => changeOverlayRotation(-5)}
                    style={styles.compactControl}
                  >
                    <Text style={styles.modeButtonText}>左转</Text>
                  </Pressable>
                  <Pressable
                    accessibilityLabel={"顺时针旋转" + referenceLabel}
                    accessibilityRole="button"
                    onPress={() => changeOverlayRotation(5)}
                    style={styles.compactControl}
                  >
                    <Text style={styles.modeButtonText}>右转</Text>
                  </Pressable>
                </View>
                <View style={styles.transformStatusRow}>
                  <Text style={styles.helperText}>
                    {Math.round(overlayTransform.scale * 100)}% ·{" "}
                    {Math.round(overlayTransform.rotation)}° · X{" "}
                    {Math.round(overlayTransform.translateX)} / Y{" "}
                    {Math.round(overlayTransform.translateY)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={resetComparison}
                    style={styles.resetControl}
                  >
                    <Text style={styles.secondaryButtonText}>恢复默认对齐</Text>
                  </Pressable>
                </View>
                <View style={styles.guideToggleRow}>
                  <View style={styles.guideToggleCopy}>
                    <Text style={styles.glyphTitle}>
                      {localPreview ? "中心辅助线" : "辅助线与测量框"}
                    </Text>
                    <Text style={styles.helperText}>
                      {localPreview
                        ? "用横竖中心线观察两次书写的位置。"
                        : "绿框为我的字，红框为范字；圆点是结构测量重心。"}
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="显示叠加辅助线"
                    onValueChange={setGuidesVisible}
                    value={guidesVisible}
                  />
                </View>
                {!localPreview && guidesVisible && !guideAdvice ? (
                  <Text style={styles.helperText}>
                    {latestAdviceLowConfidence
                      ? "本次图像结构测量置信度不足，仅保留手动中心线和叠加对比。"
                      : "当前显示中心线；保存练习并完成结构分析后会显示外框和重心。"}
                  </Text>
                ) : null}
                <Text style={styles.overlayDisclaimer}>
                  叠加相似不等于书法水平；请结合结构依据和下一遍练习动作判断。
                </Text>
              </>
            )}
            {!localPreview && selectedGlyph ? (
              <>
                <Text style={styles.sourceText}>
                  {authenticityLabels[selectedGlyph.authenticityGrade]}
                  {"\n"}
                  范字出处：{selectedGlyph.calligrapher.name}《
                  {selectedGlyph.work.title}》 ·{selectedGlyph.edition.name} ·{" "}
                  {selectedGlyph.rights.sourceName}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={detailLoading}
                  onPress={showGlyphDetail}
                  style={styles.detailButton}
                >
                  <Text style={styles.secondaryButtonText}>
                    {detailLoading ? "加载出处…" : "查看完整出处与原帖位置"}
                  </Text>
                </Pressable>
                {glyphDetail && glyphDetail.id === selectedGlyph.id ? (
                  <View style={styles.glyphDetailCard}>
                    <Text style={styles.glyphTitle}>范字出处详情</Text>
                    <Text style={styles.sourceText}>
                      来源等级：
                      {authenticityLabels[glyphDetail.authenticityGrade]}
                      {glyphDetail.edition.holdingInstitution
                        ? ` · ${glyphDetail.edition.holdingInstitution}`
                        : ""}
                    </Text>
                    <Text style={styles.helperText}>
                      {glyphDetail.calligrapher.dynasty} ·{" "}
                      {glyphDetail.calligrapher.name}《{glyphDetail.work.title}
                      》 · {glyphDetail.edition.name}
                    </Text>
                    <Text style={styles.helperText}>
                      原帖位置：
                      {glyphDetail.sourceContext.pageLabel ?? "未标页码"}； x=
                      {glyphDetail.sourceContext.boundingBox.x}, y=
                      {glyphDetail.sourceContext.boundingBox.y}, 范围{" "}
                      {glyphDetail.sourceContext.boundingBox.width}×
                      {glyphDetail.sourceContext.boundingBox.height}
                    </Text>
                    <Text style={styles.helperText}>
                      来源：{glyphDetail.rights.sourceName}；许可：
                      {glyphDetail.rights.licenseName ?? "按来源权利记录审核"}
                    </Text>
                    {glyphDetail.rights.attributionText ? (
                      <Text style={styles.sourceText}>
                        署名：{glyphDetail.rights.attributionText}
                      </Text>
                    ) : null}
                    {glyphDetail.sourceContext.nearby?.length ? (
                      <View>
                        <Text style={styles.glyphTitle}>同页邻字</Text>
                        <Text style={styles.sourceText}>
                          按原图中的距离排列，不代表原文次序。横滑查看更多。
                        </Text>
                        <ScrollView horizontal>
                          {glyphDetail.sourceContext.nearby.map((item) => (
                            <View key={item.id} style={styles.nearbyGlyph}>
                              <Image
                                accessibilityLabel={`同页范字：${item.character}`}
                                resizeMode="contain"
                                source={{ uri: item.image.url }}
                                style={styles.glyphThumbnail}
                              />
                              <Text style={styles.glyphTitle}>
                                {item.character}
                              </Text>
                              <Text style={styles.sourceText}>
                                x={item.boundingBox.x} y={item.boundingBox.y}
                              </Text>
                            </View>
                          ))}
                        </ScrollView>
                      </View>
                    ) : null}
                    <Text style={styles.sourceText}>
                      原帖档案图保持私有，仅显示审核后的单字图和位置数据。
                    </Text>
                  </View>
                ) : null}
                {!practice && uploadState === "passed" ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSearching}
                    onPress={savePractice}
                    style={[
                      styles.uploadButton,
                      isSearching ? styles.disabledButton : null,
                    ]}
                  >
                    <Text style={styles.primaryButtonText}>
                      {isSearching ? "保存中…" : "收藏范字并保存练习"}
                    </Text>
                  </Pressable>
                ) : null}
                {uploadState === "fallback" ? (
                  <Text style={styles.helperText}>
                    质检未完成时仅提供手动对比，不保存为可分析练习，也不会生成结构建议。
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}

        {!localPreview && targets.length > 0 ? (
          <IssueFeedback
            key={JSON.stringify(targets)}
            targets={targets}
            submit={async (target, message) => {
              const accessToken = await getAccessToken();
              await submitFeedback(apiBaseUrl, accessToken, {
                ...target,
                message,
              });
              setFeedbackVisible(false);
            }}
          />
        ) : null}

        {practice ? (
          <View style={styles.practiceCard}>
            <Text style={styles.sectionTitle}>
              “{practice.character}”练习记录
            </Text>
            <Text style={styles.helperText}>
              临写范字：{practice.master.calligrapherName}《
              {practice.master.workTitle}》
            </Text>
            {latestAttempt &&
            !isSearching &&
            !cleanup?.busy &&
            (!artwork || currentArtworkSaved) ? (
              <Pressable
                accessibilityRole="button"
                style={styles.secondaryButton}
                onPress={() => void changeReference()}
              >
                <Text style={styles.secondaryButtonText}>切换参照范字</Text>
              </Pressable>
            ) : null}
            {staleAnalysisIds(practice).length > 0 &&
            !selectionLocked &&
            !cleanup?.busy &&
            (!artwork || currentArtworkSaved) ? (
              <Pressable
                accessibilityRole="button"
                style={styles.secondaryButton}
                onPress={() => void changeReference("refresh")}
              >
                <Text style={styles.secondaryButtonText}>
                  按当前范字重新分析（{staleAnalysisIds(practice).length} 张）
                </Text>
              </Pressable>
            ) : null}
            {pendingFavorite?.practiceId === practice.id &&
            pendingFavorite.glyphId === practice.master.glyphId ? (
              <Pressable
                accessibilityRole="button"
                disabled={favoritesLoading}
                onPress={retryFavorite}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>
                  {favoritesLoading ? "收藏处理中…" : "重试收藏范字"}
                </Text>
              </Pressable>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.attemptRow}>
                {practice.master.imageUrl ? (
                  <View style={styles.attemptCard}>
                    <Image
                      accessibilityLabel="本次临写范字"
                      source={{ uri: practice.master.imageUrl }}
                      style={styles.attemptImage}
                    />
                    <Text style={styles.caption}>临写范字</Text>
                  </View>
                ) : null}
                {practice.attempts.map((attempt) => (
                  <View key={attempt.artworkId} style={styles.attemptCard}>
                    <Image
                      accessibilityLabel={`第 ${attempt.sequence} 次练习`}
                      source={{ uri: attempt.imageUrl }}
                      style={styles.attemptImage}
                    />
                    <Text style={styles.caption}>第 {attempt.sequence} 次</Text>
                  </View>
                ))}
              </View>
            </ScrollView>
            {repeat ? <ReviewCard review={repeat} /> : null}
            {!latestAttempt ? (
              <Text style={styles.helperText}>
                当前记录没有保留的作品。可以沿用范字再练一次。
              </Text>
            ) : latestStructureAdvice ? (
              <View
                key={`${practice.id}:${practice.master.glyphId}:${latestAttempt.artworkId}`}
                style={styles.adviceCard}
              >
                <Text style={styles.adviceTitle}>基础结构提示</Text>
                <Text style={styles.adviceDisclaimer}>
                  仅比较几何位置与比例，不评价笔法、气韵或艺术高下。
                </Text>
                {latestStructureAdvice.suggestions.length === 0 ? (
                  <>
                    <Text style={styles.helperText}>
                      本次没有达到提示阈值的明显几何差异。
                    </Text>
                    <AdviceFeedback
                      key={latestAttempt.analysis?.id}
                      code="NONE"
                      sequence={latestAttempt.sequence}
                      onSubmit={sendAdviceFeedback}
                    />
                  </>
                ) : null}
                {latestStructureAdvice.suggestions.map((suggestion) => (
                  <View
                    key={`${latestAttempt.analysis?.id}:${suggestion.code}`}
                    style={styles.suggestionItem}
                  >
                    <Text style={styles.suggestionPhenomenon}>
                      {suggestion.phenomenon}
                    </Text>
                    <Text style={styles.helperText}>{suggestion.evidence}</Text>
                    <Text style={styles.suggestionAction}>
                      {suggestion.action}
                    </Text>
                    <AdviceFeedback
                      code={suggestion.code}
                      sequence={latestAttempt.sequence}
                      onSubmit={sendAdviceFeedback}
                    />
                  </View>
                ))}
              </View>
            ) : latestAttempt.advice ||
              latestAttempt.analysis?.status === "FAILED" ? (
              <Text style={styles.helperText}>
                {reviewMessage(latestAttempt)}
              </Text>
            ) : null}
            {hasPendingAdvice(practice) ? (
              !practice.master.imageUrl ? (
                <Text style={styles.helperText}>
                  当前范字暂不可用，请切换参照范字后再分析。
                </Text>
              ) : (
                <View style={styles.adviceCard}>
                  <Text
                    accessibilityLiveRegion="polite"
                    style={styles.helperText}
                  >
                    {adviceQuery === "offline"
                      ? "暂时无法读取结构提示。练习已保存，恢复网络后可以重新查询。"
                      : adviceQuery === "changed"
                        ? "练习记录已变化，请重新打开练习历史。"
                        : adviceQuery === "waiting"
                          ? "结构分析还未完成，稍后可以重新查询，无需重新拍照。"
                          : "正在查询结构提示…"}
                  </Text>
                  {adviceQuery !== "loading" && adviceQuery !== "changed" ? (
                    <Pressable
                      accessibilityRole="button"
                      style={styles.secondaryButton}
                      onPress={() => setAdviceRetry((value) => value + 1)}
                    >
                      <Text style={styles.secondaryButtonText}>
                        重新查询结构提示
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )
            ) : null}
            <View style={styles.practiceActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void openCamera()}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>再练一次</Text>
              </Pressable>
              {practice.attempts.length > 0 && !cleanup?.busy ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={sharePractice}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>主动分享</Text>
                </Pressable>
              ) : null}
              {activeShareId ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={revokeShare}
                  style={styles.textButton}
                >
                  <Text style={styles.textButtonText}>撤销最近一次分享</Text>
                </Pressable>
              ) : null}
              {practice.attempts.length > 0 && !cleanup ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={isSearching}
                  onPress={confirmDeleteLatestArtwork}
                  style={styles.textButton}
                >
                  <Text style={styles.destructiveButtonText}>
                    删除最近一次原图
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: "#F3EBDD", flex: 1 },
  cropModal: { backgroundColor: "#F3EBDD", flex: 1 },
  container: {
    gap: 28,
    justifyContent: "center",
    minHeight: "100%",
    padding: 28,
  },
  eyebrow: {
    color: "#8C3C2D",
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 12,
  },
  title: { color: "#241E1A", fontSize: 34, fontWeight: "700", lineHeight: 44 },
  body: { color: "#5E554E", fontSize: 17, lineHeight: 28, marginTop: 18 },
  hidden: { display: "none" },
  draftCanvas: { overflow: "hidden", borderRadius: 12 },
  diagonal: {
    position: "absolute",
    top: "50%",
    left: "-20.71%",
    width: "141.42%",
    height: 1,
    backgroundColor: "rgba(145, 55, 36, 0.55)",
  },
  gridToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
  },
  previewCard: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D8CCBB",
    borderRadius: 18,
    borderWidth: 1,
    overflow: "hidden",
    padding: 12,
  },
  previewImage: {
    aspectRatio: 1,
    backgroundColor: "#E8DFD1",
    borderRadius: 12,
    width: "100%",
  },
  guideCard: {
    alignItems: "center",
    aspectRatio: 1,
    backgroundColor: "#E8DFD1",
    borderColor: "#B9AD9B",
    borderRadius: 18,
    borderStyle: "dashed",
    borderWidth: 1,
    justifyContent: "center",
    padding: 28,
  },
  guideCharacter: { color: "#7B7067", fontSize: 120, opacity: 0.32 },
  caption: {
    color: "#6B6159",
    fontSize: 14,
    lineHeight: 22,
    padding: 10,
    textAlign: "center",
  },
  actions: { gap: 12 },
  comparisonActions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  comparisonAction: { flexGrow: 1, flexBasis: 140 },
  primaryButton: {
    alignItems: "center",
    backgroundColor: "#8C3C2D",
    borderRadius: 12,
    padding: 17,
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  secondaryButton: {
    alignItems: "center",
    borderColor: "#8C3C2D",
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
  },
  secondaryButtonText: { color: "#8C3C2D", fontSize: 17, fontWeight: "700" },
  uploadButton: {
    alignItems: "center",
    backgroundColor: "#2E5D43",
    borderRadius: 12,
    marginTop: 4,
    padding: 17,
  },
  cancelUploadButton: {
    alignItems: "center",
    borderColor: "#9E2A2B",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  cancelUploadText: { color: "#9E2A2B", fontSize: 16, fontWeight: "700" },
  disabledButton: { opacity: 0.55 },
  nextStep: {
    color: "#5E554E",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
  errorText: { color: "#9E2A2B" },
  findingsCard: {
    backgroundColor: "#FFF8E8",
    borderColor: "#D8B66D",
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    padding: 16,
  },
  findingText: { color: "#604B24", fontSize: 15, lineHeight: 24 },
  characterCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    gap: 14,
    padding: 18,
  },
  sectionTitle: { color: "#241E1A", fontSize: 22, fontWeight: "700" },
  helperText: { color: "#6B6159", fontSize: 14, lineHeight: 22 },
  characterRow: { flexDirection: "row", gap: 12 },
  candidateRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  candidateButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEE6D8",
    borderRadius: 8,
  },
  candidateText: { color: "#241E1A", fontSize: 24 },
  characterInput: {
    backgroundColor: "#F7F2E9",
    borderColor: "#B9AD9B",
    borderRadius: 10,
    borderWidth: 1,
    color: "#241E1A",
    fontSize: 30,
    height: 58,
    width: 72,
  },
  searchButton: {
    alignItems: "center",
    backgroundColor: "#2E5D43",
    borderRadius: 10,
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  catalogSection: { gap: 12 },
  filterLabel: { color: "#6B6159", fontSize: 13, fontWeight: "600" },
  filterRow: { flexDirection: "row", gap: 8 },
  filterChip: {
    backgroundColor: "#EEE6D8",
    borderColor: "#D0C2AF",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  activeFilterChip: { backgroundColor: "#D9C1A9", borderColor: "#8C3C2D" },
  filterChipText: { color: "#4E4036", fontSize: 13 },
  glyphCard: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D8CCBB",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 14,
    padding: 12,
  },
  selectedGlyphCard: { borderColor: "#8C3C2D", borderWidth: 2 },
  glyphThumbnail: {
    backgroundColor: "#F0EBE2",
    borderRadius: 8,
    height: 100,
    width: 100,
  },
  nearbyGlyph: {
    alignItems: "center",
    gap: 4,
    marginRight: 12,
    paddingVertical: 8,
  },
  missingImage: {
    alignItems: "center",
    backgroundColor: "#F0EBE2",
    borderRadius: 8,
    height: 100,
    justifyContent: "center",
    padding: 8,
    width: 100,
  },
  glyphMeta: { flex: 1, gap: 5, justifyContent: "center" },
  glyphTitle: { color: "#241E1A", fontSize: 17, fontWeight: "700" },
  sourceText: { color: "#776E66", fontSize: 12, lineHeight: 19 },
  detailButton: {
    alignItems: "center",
    borderColor: "#8C3C2D",
    borderRadius: 9,
    borderWidth: 1,
    padding: 10,
  },
  glyphDetailCard: {
    backgroundColor: "#F7F2E9",
    borderColor: "#D8CCBB",
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  issueFeedbackCard: {
    backgroundColor: "#F7F2E9",
    borderRadius: 12,
    gap: 10,
    padding: 14,
  },
  feedbackInput: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D0C2AF",
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 76,
    padding: 10,
    textAlignVertical: "top",
  },
  compareSection: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    gap: 16,
    padding: 18,
  },
  modeRow: { flexDirection: "row", gap: 10 },
  modeButton: {
    alignItems: "center",
    backgroundColor: "#EEE6D8",
    borderRadius: 8,
    flex: 1,
    padding: 10,
  },
  activeModeButton: { backgroundColor: "#D9C1A9" },
  modeButtonText: { color: "#4E4036", fontSize: 14, fontWeight: "600" },
  sideBySide: { flexDirection: "row", gap: 10 },
  compareCell: { flex: 1 },
  compareImageViewport: {
    aspectRatio: 1,
    backgroundColor: "#F0EBE2",
    borderRadius: 8,
    overflow: "hidden",
    width: "100%",
  },
  compareImage: {
    height: "100%",
    resizeMode: "contain",
    width: "100%",
  },
  zoomControls: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
  },
  zoomValue: {
    color: "#5E554E",
    fontSize: 12,
    minWidth: 42,
    textAlign: "center",
  },
  overlayCanvas: {
    aspectRatio: 1,
    backgroundColor: "#F0EBE2",
    borderRadius: 8,
    overflow: "hidden",
    position: "relative",
    width: "100%",
  },
  overlayTransformLayer: {
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  overlayImage: {
    height: "100%",
    left: 0,
    position: "absolute",
    resizeMode: "contain",
    top: 0,
    width: "100%",
  },
  gestureHelp: {
    color: "#6B6159",
    fontSize: 12,
    lineHeight: 19,
    textAlign: "center",
  },
  opacityRow: { flexDirection: "row", gap: 8 },
  opacityButton: {
    alignItems: "center",
    backgroundColor: "#EEE6D8",
    borderRadius: 8,
    flex: 1,
    padding: 9,
  },
  transformControls: { flexDirection: "row", gap: 8 },
  compactControl: {
    alignItems: "center",
    backgroundColor: "#EEE6D8",
    borderRadius: 8,
    flex: 1,
    justifyContent: "center",
    minHeight: 36,
    paddingHorizontal: 8,
  },
  transformStatusRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
  },
  resetControl: {
    borderColor: "#8C3C2D",
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  guideToggleRow: {
    alignItems: "center",
    backgroundColor: "#F7F2E9",
    borderRadius: 10,
    flexDirection: "row",
    gap: 12,
    padding: 12,
  },
  guideToggleCopy: { flex: 1, gap: 3 },
  centerGuideLayer: {
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  centerGuideVertical: {
    backgroundColor: "rgba(57, 66, 61, 0.45)",
    bottom: 0,
    left: "50%",
    position: "absolute",
    top: 0,
    width: 1,
  },
  centerGuideHorizontal: {
    backgroundColor: "rgba(57, 66, 61, 0.45)",
    height: 1,
    left: 0,
    position: "absolute",
    right: 0,
    top: "50%",
  },
  structureGuideLayer: {
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  structureBoundingBox: {
    borderWidth: 2,
    position: "absolute",
  },
  structureCentroid: {
    borderColor: "#FFFFFF",
    borderRadius: 6,
    borderWidth: 1,
    height: 12,
    marginLeft: -6,
    marginTop: -6,
    position: "absolute",
    width: 12,
  },
  overlayDisclaimer: {
    backgroundColor: "#FFF8E8",
    borderRadius: 8,
    color: "#604B24",
    fontSize: 12,
    lineHeight: 19,
    padding: 10,
  },
  practiceCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    gap: 14,
    padding: 18,
  },
  attemptRow: { flexDirection: "row", gap: 12 },
  attemptCard: { width: 150 },
  attemptImage: {
    aspectRatio: 1,
    backgroundColor: "#F0EBE2",
    borderRadius: 8,
    resizeMode: "contain",
    width: 150,
  },
  practiceActions: { gap: 10 },
  feedbackSection: { gap: 10 },
  feedbackTicketList: { gap: 8 },
  feedbackTicketRow: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    gap: 5,
    padding: 12,
  },
  feedbackTicketHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  feedbackStatus: {
    backgroundColor: "#EEE6D8",
    borderRadius: 999,
    color: "#6A4A34",
    fontSize: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  historySection: { gap: 10 },
  favoritesSection: { gap: 10 },
  favoriteLibrary: { gap: 12 },
  favoriteGroupCreator: { flexDirection: "row", gap: 8 },
  favoriteGroupInput: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D0C2AF",
    borderRadius: 9,
    borderWidth: 1,
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  favoriteCompactButton: {
    alignItems: "center",
    backgroundColor: "#EEE6D8",
    borderRadius: 8,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  favoriteGroupCard: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D8CCBB",
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    padding: 12,
  },
  favoriteGroupHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  favoriteInlineActions: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  favoriteIconButton: {
    alignItems: "center",
    borderColor: "#D0C2AF",
    borderRadius: 7,
    borderWidth: 1,
    minWidth: 34,
    paddingHorizontal: 7,
    paddingVertical: 6,
  },
  favoriteItem: {
    borderTopColor: "#E8DED0",
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingTop: 10,
  },
  favoriteImage: {
    backgroundColor: "#F0EBE2",
    borderRadius: 8,
    height: 64,
    resizeMode: "contain",
    width: 64,
  },
  favoriteMissingImage: {
    alignItems: "center",
    backgroundColor: "#F0EBE2",
    borderRadius: 8,
    height: 64,
    justifyContent: "center",
    width: 64,
  },
  favoriteItemBody: { flex: 1, gap: 8 },
  favoriteMoveRow: { alignItems: "center", flexDirection: "row", gap: 6 },
  favoriteMoveChip: {
    backgroundColor: "#F7F2E9",
    borderColor: "#D0C2AF",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  privacySection: { gap: 10 },
  privacyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    gap: 4,
    padding: 14,
  },
  privacyRow: {
    alignItems: "center",
    borderBottomColor: "#E8DED0",
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingVertical: 12,
  },
  privacyCopy: { flex: 1, gap: 3 },
  privacyPolicy: {
    color: "#776E66",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  historyToggle: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderColor: "#C8AA88",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  historyList: { gap: 8 },
  historyPracticeCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    gap: 8,
    overflow: "hidden",
    paddingBottom: 10,
  },
  historyRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 14,
    padding: 12,
  },
  historyAttemptPicker: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
  },
  historyAttemptChoice: {
    borderColor: "#D8CCBB",
    borderRadius: 9,
    borderWidth: 1,
    gap: 4,
    padding: 5,
    width: 86,
  },
  selectedHistoryAttemptChoice: {
    backgroundColor: "#F3E3D8",
    borderColor: "#8C3C2D",
    borderWidth: 2,
  },
  historyAttemptImage: {
    aspectRatio: 1,
    backgroundColor: "#F0EBE2",
    borderRadius: 6,
    resizeMode: "contain",
    width: "100%",
  },
  historyComparisonCard: {
    backgroundColor: "#FFFFFF",
    borderColor: "#8C3C2D",
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    padding: 12,
  },
  historyComparisonHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  historyComparisonImages: { flexDirection: "row", gap: 10 },
  historyComparisonCell: { flex: 1 },
  historyComparisonImage: {
    aspectRatio: 1,
    backgroundColor: "#F0EBE2",
    borderRadius: 8,
    resizeMode: "contain",
    width: "100%",
  },
  historyCharacter: { color: "#241E1A", fontSize: 30, fontWeight: "700" },
  historyDetails: { flex: 1, gap: 3 },
  historyTitle: { color: "#3A302A", fontSize: 15, fontWeight: "600" },
  adviceCard: {
    backgroundColor: "#EEF3EC",
    borderColor: "#B8C9B5",
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
    padding: 14,
  },
  adviceTitle: { color: "#294932", fontSize: 17, fontWeight: "700" },
  adviceDisclaimer: { color: "#5A6C5D", fontSize: 12, lineHeight: 19 },
  suggestionItem: {
    borderTopColor: "#CFDCCB",
    borderTopWidth: 1,
    gap: 5,
    paddingTop: 10,
  },
  suggestionPhenomenon: {
    color: "#294932",
    fontSize: 15,
    fontWeight: "700",
  },
  suggestionAction: { color: "#2E5D43", fontSize: 14, lineHeight: 22 },
  ratingForm: { gap: 8, marginTop: 6 },
  feedbackRow: { flexDirection: "row", gap: 8 },
  issueAction: {
    alignItems: "center",
    backgroundColor: "#DDE8D9",
    borderRadius: 8,
    padding: 12,
  },
  feedbackButton: {
    alignItems: "center",
    backgroundColor: "#DDE8D9",
    borderRadius: 8,
    flex: 1,
    padding: 9,
  },
  textButton: { alignItems: "center", padding: 8 },
  textButtonText: { color: "#8C3C2D", fontSize: 14 },
  destructiveButtonText: { color: "#B3261E", fontSize: 14 },
});
