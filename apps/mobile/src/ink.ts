// Measure the visible ink envelope, not stroke order, quality or identity.
export function inkRatio(
  rgb: Uint8Array,
  size: number,
  paper = true,
): number | null {
  if (size < 64 || rgb.length !== size * size * 3) return null;
  const gray = new Uint8Array(size * size);
  const edge: number[] = [];
  let colored = 0;
  for (let i = 0; i < gray.length; i++) {
    const r = rgb[3 * i]!,
      g = rgb[3 * i + 1]!,
      b = rgb[3 * i + 2]!;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 55) colored++;
    // Use green for the known amber museum scans, never for phone images.
    gray[i] = paper ? Math.round((r * 3 + g * 6 + b) / 10) : g;
    const x = i % size,
      y = Math.floor(i / size);
    if (x < 2 || y < 2 || x >= size - 2 || y >= size - 2) edge.push(gray[i]!);
  }
  edge.sort((a, b) => a - b);
  const bg = edge[Math.floor(edge.length / 2)]!;
  if (
    bg < (paper ? 155 : 105) ||
    bg - edge[Math.floor(edge.length * 0.05)]! > 33 ||
    (paper && colored > gray.length * 0.02)
  )
    return null;
  function bounds(limit: number) {
    const columns = new Uint32Array(size);
    const rows = new Uint32Array(size);
    let l = size,
      t = size,
      r = -1,
      b = -1,
      count = 0;
    for (let i = 0; i < gray.length; i++) {
      if (gray[i]! >= limit) continue;
      const x = i % size,
        y = Math.floor(i / size);
      if (x < 2 || y < 2 || x >= size - 2 || y >= size - 2) return null;
      if (
        [i - size, i + size, i - 1, i + 1].filter((j) => gray[j]! < limit)
          .length < 2
      )
        continue;
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
      columns[x]!++;
      rows[y]!++;
      count++;
    }
    const w = r - l + 1,
      h = b - t + 1;
    if (
      Math.min(w, h) < size * 0.26 ||
      count < size * size * 0.025 ||
      count > w * h * 0.6
    )
      return null;
    // Check sensitivity to a few isolated ink flecks. Do not silently
    // remove them: a real detached dot could also be part of the glyph.
    function unstable(projection: Uint32Array, first: number, last: number) {
      const tail = count * 0.008;
      let left = first,
        right = last;
      let a = 0,
        z = 0;
      while (left < last && a + projection[left]! <= tail)
        a += projection[left++]!;
      while (right > first && z + projection[right]! <= tail)
        z += projection[right--]!;
      return left - first + last - right > (last - first + 1) * 0.12;
    }
    if (paper && (unstable(columns, l, r) || unstable(rows, t, b))) return null;
    // An inset practice grid can survive the outer-edge check. Two near-full
    // rows and columns at opposite extrema indicate a rectangular frame.
    if (
      paper &&
      rows[t]! >= w * 0.85 &&
      rows[b]! >= w * 0.85 &&
      columns[l]! >= h * 0.85 &&
      columns[r]! >= h * 0.85
    )
      return null;
    return { ratio: w / h, count };
  }
  const dark = bounds(bg * 0.6),
    light = bounds(bg * 0.76);
  if (
    !dark ||
    !light ||
    light.count > dark.count * 1.7 ||
    Math.abs(dark.ratio / light.ratio - 1) > 0.07
  )
    return null;
  return Math.round(light.ratio * 100) / 100;
}

export function compareInk(user: number | null, model: number | null) {
  if (
    !user ||
    !model ||
    !Number.isFinite(user / model) ||
    user <= 0 ||
    model <= 0
  )
    return "墨迹边界不够清晰，暂不比较。请用浅色无格纸，避开阴影，四周留白，或直接并排观察。";
  const delta = user / model - 1;
  const hint =
    Math.abs(delta) < 0.12
      ? "宽高接近。下一遍对照左右留白，再看主笔的起止位置。"
      : delta > 0
        ? "这张图的墨迹相对较宽。下一遍先标出左右边界，观察横向伸展。"
        : "这张图的墨迹相对较窄。下一遍先标出上下边界，观察纵向伸展。";
  return (
    "墨迹宽 ÷ 高：本次 " +
    user.toFixed(2) +
    "，原帖 " +
    model.toFixed(2) +
    "。" +
    hint +
    "拍摄角度也会影响比例，不代表优劣。"
  );
}
// Recomputed from the source windows in ink.test.ts.
export const baselines: Record<number, Record<string, number>> = {
  2: {
    永: 0.95,
    夜: 1.11,
    桂: 1.35,
    影: 1.14,
    清: 1.02,
    晨: 1.06,
    卷: 1.03,
    霜: 0.99,
  },
  3: { 金: 0.62, 水: 0.98, 文: 0.9, 自: 0.45, 天: 0.95 },
  4: { 行: 0.76, 到: 0.77, 水: 0.85, 坐: 0.71, 看: 0.6, 起: 0.97 },
};
