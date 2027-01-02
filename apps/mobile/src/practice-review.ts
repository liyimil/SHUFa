import type { PracticeView, StructureMetrics } from "./api";

type Attempt = PracticeView["attempts"][number];

export interface HistoricalAttemptView {
  artworkId: string;
  attempt: Attempt;
  character: string;
  practiceId: string;
  master: PracticeView["master"];
}

export function historicalReview(selected: HistoricalAttemptView[]) {
  const [a, b] = selected;
  if (
    selected.length !== 2 ||
    !a ||
    !b ||
    a.character !== b.character ||
    a.artworkId === b.artworkId ||
    a.artworkId !== a.attempt.artworkId ||
    b.artworkId !== b.attempt.artworkId
  )
    return null;
  const sameSession = a.practiceId === b.practiceId;
  const reversed = sameSession
    ? a.attempt.sequence > b.attempt.sequence
    : Date.parse(a.attempt.createdAt) > Date.parse(b.attempt.createdAt);
  const pair = reversed ? [b, a] : [a, b];
  const comparable =
    sameSession &&
    !!a.master.glyphId &&
    a.master.glyphId === b.master.glyphId &&
    !!a.master.imageUrl &&
    !!b.master.imageUrl;
  const review = comparable
    ? repeatReview(pair.map((item) => item.attempt))
    : null;
  const note = !sameSession
    ? "两次作品来自不同练习记录，仅并排看原图，不计算结构变化。"
    : !comparable
      ? "无法核对同一范字，仅展示两次作品。"
      : !review
        ? "两次分析尚未完成或测量条件不一致，仅展示原图。"
        : null;
  return { pair, review, note };
}

function isStructureMetrics(value: unknown): value is StructureMetrics {
  if (!value || typeof value !== "object") return false;
  const metrics = value as Record<string, unknown>;
  const unitFields = [
    "bbox_height_ratio",
    "bbox_left_ratio",
    "bbox_top_ratio",
    "bbox_width_ratio",
    "centroid_x",
    "centroid_y",
  ];
  return (
    typeof metrics.confidence === "number" &&
    metrics.confidence >= 0.5 &&
    metrics.confidence <= 1 &&
    Number(metrics.bbox_width_ratio) > 0 &&
    Number(metrics.bbox_height_ratio) > 0 &&
    unitFields.every(
      (field) =>
        typeof metrics[field] === "number" &&
        Number.isFinite(metrics[field]) &&
        (metrics[field] as number) >= 0 &&
        (metrics[field] as number) <= 1,
    ) &&
    typeof metrics.ink_aspect_ratio === "number" &&
    Number.isFinite(metrics.ink_aspect_ratio) &&
    metrics.ink_aspect_ratio > 0 &&
    (metrics.bbox_left_ratio as number) +
      (metrics.bbox_width_ratio as number) <=
      1.001 &&
    (metrics.bbox_top_ratio as number) +
      (metrics.bbox_height_ratio as number) <=
      1.001
  );
}

export function usableAdvice(attempt: Attempt | undefined) {
  const advice = attempt?.advice;
  return advice?.status === "OK" &&
    !advice.master?.anomalies?.includes("DARK_BORDER") &&
    !advice.user?.anomalies?.includes("DARK_BORDER") &&
    (!attempt?.analysis || attempt.analysis.status === "READY") &&
    isStructureMetrics(advice.user) &&
    isStructureMetrics(advice.master)
    ? advice
    : null;
}

export function reviewMessage(attempt: Attempt | undefined): string | null {
  if (attempt?.analysis?.failureCode === "ANALYSIS_INPUT_CHANGED") {
    return "原分析与当前图片无法核对，已隐藏旧提示。作品仍保留，可按当前可用范字重新分析或切换范字。";
  }
  if (attempt?.analysis?.status === "FAILED") {
    return "本次结构分析失败，作品已保留。可直接对照范字或再练一次。";
  }
  if (!attempt?.advice) return "结构提示正在后台生成，稍后刷新记录即可查看。";
  if (attempt.advice.master?.anomalies?.includes("DARK_BORDER"))
    return "范字边缘偏暗，无法可靠区分笔画和背景。可以对照原图，或切换浅底深字的范字。";
  if (attempt.advice.user?.anomalies?.includes("DARK_BORDER"))
    return "作品边缘偏暗，暂不提供结构建议。请避开黑框和阴影，保留字形四周的纸面再拍。";
  if (!usableAdvice(attempt)) {
    return "本次无法可靠判断结构差异。请先对照原图，再试着拍清完整字形。";
  }
  return null;
}

function offset(value: number, negative: string, positive: string) {
  const percent = (Math.abs(value) * 100).toFixed(1);
  return percent === "0.0"
    ? "约对齐"
    : `${value < 0 ? negative : positive} ${percent}%`;
}

function describe(user: StructureMetrics, master: StructureMetrics) {
  return [
    offset(user.centroid_x - master.centroid_x, "偏左", "偏右"),
    offset(user.centroid_y - master.centroid_y, "偏上", "偏下"),
    offset(user.ink_aspect_ratio / master.ink_aspect_ratio - 1, "偏窄", "偏宽"),
  ];
}

// Only call with attempts from one practice session, in sequence order.
export function repeatReview(attempts: PracticeView["attempts"]) {
  const previous = attempts.at(-2);
  const current = attempts.at(-1);
  const before = usableAdvice(previous);
  const after = usableAdvice(current);
  if (
    !previous ||
    !current ||
    !before ||
    !after ||
    previous.sequence >= current.sequence ||
    previous.artworkId === current.artworkId ||
    !before.measurement_version ||
    before.measurement_version !== after.measurement_version ||
    !before.normalization_version ||
    before.normalization_version !== after.normalization_version ||
    !before.model_version ||
    before.model_version !== after.model_version ||
    !before.threshold_version ||
    before.threshold_version !== after.threshold_version ||
    before.master.centroid_x !== after.master.centroid_x ||
    before.master.centroid_y !== after.master.centroid_y ||
    before.master.ink_aspect_ratio !== after.master.ink_aspect_ratio
  )
    return null;
  const first = describe(before.user, before.master);
  const second = describe(after.user, after.master);
  return {
    title: `第 ${previous.sequence} 次 → 第 ${current.sequence} 次`,
    rows: ["横向重心", "纵向重心", "宽高比"].map(
      (label, i) => `${label}：${first[i]} → ${second[i]}`,
    ),
  };
}
