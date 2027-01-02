import { museumShapes } from "./museum-shapes";

// A 16 x 16 ink-density map, normalized for page margins, not rotation.
export function inkShape(rgb: Uint8Array) {
  const n = 128;
  if (rgb.length !== n * n * 3) return;
  const green = new Uint8Array(n * n);
  const border: number[] = [];
  let vivid = 0;
  for (let i = 0; i < green.length; i++) {
    const r = rgb[3 * i]!,
      g = rgb[3 * i + 1]!,
      b = rgb[3 * i + 2]!;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 85) vivid++;
    green[i] = g;
    if (i % n < 2 || i % n >= 126 || i < 256 || i >= 126 * n) border.push(g);
  }
  border.sort((a, b) => a - b);
  const bg = border[border.length >> 1]!;
  const dark = green.slice().sort()[320]!;
  if (vivid > 320 || bg < 105 || bg - dark < 55 || bg - border[40]! > 35)
    return;
  const limit = (bg + dark) / 2;
  let left = n,
    right = 0,
    top = n,
    bottom = 0,
    count = 0;
  for (let i = 0; i < green.length; i++) {
    if (green[i]! >= limit) continue;
    const x = i % n,
      y = i >> 7;
    if (x < 2 || x >= 126 || y < 2 || y >= 126) return;
    // Suppress isolated dark pixels from paper texture before sizing the box.
    if (
      [i - 1, i + 1, i - n, i + n].filter((j) => green[j]! < limit).length < 2
    )
      continue;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    count++;
  }
  const w = right - left + 1,
    h = bottom - top + 1;
  if (Math.min(w, h) < 34 || count < 400 || count > w * h * 0.62) return;
  const bins = new Uint16Array(256);
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      if (green[y * n + x]! < limit)
        bins[
          Math.floor(((y - top) * 16) / h) * 16 +
            Math.floor(((x - left) * 16) / w)
        ]!++;
    }
  const map = Array.from(bins, (v) =>
    Math.min(15, Math.round((v * 256 * 15) / (w * h))).toString(16),
  ).join("");
  return { ratio: Math.round((100 * w) / h), map };
}

// Conservative near-copy search, not handwriting recognition. Compare
// soft ink overlap and abstain if another reference is almost as close.
function matchUpright(query: ReturnType<typeof inkShape>) {
  if (!query) return null;
  const ranked = museumShapes
    .map((ref) => {
      let total = 0,
        diff = 0;
      for (let i = 0; i < 256; i++) {
        const a = parseInt(query.map[i]!, 16),
          b = parseInt(ref.map[i]!, 16);
        total += a + b;
        diff += Math.abs(a - b);
      }
      return {
        ref,
        distance:
          diff / total + 0.3 * Math.abs(Math.log(query.ratio / ref.ratio)),
      };
    })
    .sort((a, b) => a.distance - b.distance);
  const best = ranked[0]!;
  if (best.distance > 0.22 || ranked[1]!.distance - best.distance < 0.1)
    return null;
  return { char: best.ref.char, face: best.ref.face };
}

// Rotate the sampled image only. Clamp to the nearest paper edge rather
// than adding white corners that would change the measured background.
function tilt(rgb: Uint8Array, degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const out = new Uint8Array(rgb.length);
  const clamp = (n: number) => Math.max(0, Math.min(127, Math.round(n + 63.5)));
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const u = x - 63.5,
        v = y - 63.5;
      const source =
        3 * (128 * clamp(v * cos + u * sin) + clamp(u * cos - v * sin));
      const dest = 3 * (128 * y + x);
      for (let i = 0; i < 3; i++) out[dest + i] = rgb[source + i]!;
    }
  return out;
}

// Android bilinear downsampling can alias dark threads in a silk scan into
// isolated edge specks. Retry with a 3x3 box filter only on a rejected image.
function softenTexture(rgb: Uint8Array) {
  const out = new Uint8Array(rgb.length);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const pixel = 128 * y + x;
      let r = 0,
        g = 0,
        b = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const j =
            3 *
            (128 * Math.max(0, Math.min(127, y + dy)) +
              Math.max(0, Math.min(127, x + dx)));
          r += rgb[j]!;
          g += rgb[j + 1]!;
          b += rgb[j + 2]!;
        }
      out[3 * pixel] = Math.round(r / 9);
      out[3 * pixel + 1] = Math.round(g / 9);
      out[3 * pixel + 2] = Math.round(b / 9);
    }
  return out;
}

// White margins around a darker square scan are not its paper color.
// Only retry if all four sides show the same abrupt paper transition.
function unmat(rgb: Uint8Array) {
  const green = (x: number, y: number) => rgb[3 * (128 * y + x) + 1]!;
  for (let inset = 4; inset <= 22; inset++) {
    const edge = 127 - inset;
    const paper: number[] = [];
    for (let i = 28; i < 100; i++) {
      paper.push(
        green(i, inset),
        green(i, edge),
        green(inset, i),
        green(edge, i),
      );
    }
    if (paper.filter((g) => g < 225).length < 270) continue;
    const bg = paper.sort((a, b) => a - b)[144]!;
    if (bg < 115 || bg > 215 || paper[265]! - paper[22]! > 48) return;
    const out = new Uint8Array(rgb);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const distance = Math.min(x, y, 127 - x, 127 - y);
        if (distance > inset) continue;
        if (distance < inset - 1 && green(x, y) < 235) return;
        const offset = 3 * (128 * y + x);
        out.fill(bg, offset, offset + 3);
      }
    return out;
  }
}

export function matchMuseum(rgb: Uint8Array) {
  if (rgb.length !== 128 * 128 * 3) return null;
  const original = rgb;
  let query = inkShape(rgb);
  if (!query) {
    rgb = softenTexture(rgb);
    query = inkShape(rgb);
  }
  if (!query) {
    const scan = unmat(original);
    if (!scan) return null;
    return (
      matchUpright(inkShape(scan)) ??
      matchUpright(inkShape(softenTexture(scan)))
    );
  }
  const direct = matchUpright(query);
  if (direct) return direct;
  let match: ReturnType<typeof matchUpright> = null;
  for (const angle of [-5, 5, -10, 10]) {
    const candidate = matchUpright(inkShape(tilt(rgb, angle)));
    if (!candidate) continue;
    if (
      match &&
      (candidate.face !== match.face || candidate.char !== match.char)
    )
      return null;
    match = candidate;
  }
  return match;
}
