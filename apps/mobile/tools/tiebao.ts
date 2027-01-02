// CMA 2001.42 print JPEG only. Manually located at half scale, right to left.
// Proposed readings for review, not a diplomatic transcription or search index.
// Each tuple: left, eight readings, seven horizontal cuts. Omit clipped column 19.
const columns: [number, string, ...number[]][] = [
  [1564, "南昌故郡洪都新府", 95, 165, 242, 335, 407, 498, 569],
  [1489, "星分翼軫地接衡廬", 98, 167, 260, 343, 406, 495, 584],
  [1403, "襟三江而帶五湖控", 101, 167, 252, 317, 419, 490, 585],
  [1318, "蠻荊而引甌越物華", 90, 182, 249, 328, 410, 496, 582],
  [1232, "天寶龍光射斗牛之", 84, 180, 261, 342, 429, 504, 598],
  [1140, "墟人傑地靈徐孺下", 96, 178, 263, 334, 431, 507, 596],
  [1050, "陳蕃之榻雄州霧列", 96, 188, 250, 328, 416, 487, 597],
  [968, "俊采星馳臺隍枕夷", 84, 163, 252, 329, 420, 509, 589],
  [879, "夏之交賓主盡東南", 96, 154, 228, 329, 417, 512, 592],
  [790, "之美都督閻公之雅", 73, 160, 257, 346, 430, 509, 578],
  [700, "望棨戟遙臨宇文新", 88, 160, 245, 334, 417, 510, 579],
  [617, "州之懿範襜帷暫駐", 82, 140, 229, 327, 425, 510, 589],
  [534, "十旬休暇勝友如雲", 77, 160, 230, 314, 411, 501, 571],
  [449, "千里逢迎高朋滿座", 82, 156, 242, 324, 411, 505, 584],
  [353, "騰蛟起鳳孟學士之", 89, 171, 256, 346, 432, 530, 598],
  [260, "詞宗紫電青霜王將", 87, 166, 249, 338, 435, 524, 587],
  [165, "軍之武庫家君作宰", 108, 161, 250, 344, 424, 500, 583],
  [69, "路出名區童子何知", 86, 167, 256, 340, 441, 513, 595],
];

export function tiebaoCells(gray: Uint8Array, width: number, height: number) {
  if (width !== 3400 || height !== 1363 || gray.length !== width * height)
    throw Error("Unexpected 2001.42 scan");
  return columns.flatMap(([x, text, ...cuts], i) => {
    const right = (columns[i - 1]?.[0] ?? 1650) * 2,
      left = x * 2;
    const rows = [14, ...cuts, 670].map((y) => 2 * y);
    if ([...text].length !== 8 || rows.length !== 9 || right <= left)
      throw Error("Invalid column");
    return [...text].map((reading, j) => {
      const top = rows[j]!,
        bottom = rows[j + 1]!;
      let margin = Infinity;
      for (let y = top; y < bottom; y++)
        for (let k = left; k < right; k++)
          if (gray[y * width + k]! < 120)
            margin = Math.min(
              margin,
              y - top,
              bottom - 1 - y,
              k - left,
              right - 1 - k,
            );
      if (!Number.isFinite(margin)) throw Error("Empty cell");
      return {
        column: i + 1,
        row: j + 1,
        left,
        top,
        width: right - left,
        height: bottom - top,
        reading,
        inspectEdge: margin < 4,
      };
    });
  });
}
