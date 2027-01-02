// Only for CMA 1999.174, not a generic segmentation model. A detected
// rectangle says nothing about the character or its suitability for practice.
export function sealGrid(
  rgb: Uint8Array,
  width: number,
  height: number,
  panel: number,
) {
  if (
    !Number.isInteger(panel) ||
    panel < 1 ||
    panel > 6 ||
    rgb.length !== width * height * 3
  )
    throw Error("Invalid panel");
  const xs = new Uint32Array(width),
    ys = new Uint32Array(height);
  for (let i = 0; i < rgb.length; i += 3) {
    if (rgb[i]! > 120 && rgb[i]! - rgb[i + 1]! > 42) {
      const x = (i / 3) % width,
        y = Math.floor(i / 3 / width);
      xs[x] = xs[x]! + 1;
      ys[y] = ys[y]! + 1;
    }
  }
  function rules(
    counts: Uint32Array,
    threshold: number,
    n: number,
    min: number,
    max: number,
  ) {
    const found: number[] = [];
    for (let i = 0; i < counts.length; i++) {
      const count = counts[i]!;
      if (count <= threshold) continue;
      const region = counts.subarray(Math.max(0, i - 20), i + 21);
      if (
        count === Math.max(...region) &&
        region.indexOf(count) === Math.min(i, 20)
      )
        found.push(i);
    }
    if (
      found.length !== n ||
      found.some(
        (v, i) => i > 0 && (v - found[i - 1]! < min || v - found[i - 1]! > max),
      )
    )
      throw Error("Unexpected red grid; inspect source manually");
    return found;
  }
  const x = rules(xs, 500, 4, 190, 235),
    y = rules(ys, 110, 14, 220, 275);
  const cells = [];
  for (let column = 1; column <= 3; column++)
    for (let row = 1; row <= 13; row++) {
      // Skip title and colophon areas. Stamps can still overlap the text.
      if (panel === 1 && column === 1) continue;
      if (panel === 6 && (column === 3 || (column === 2 && row > 10))) continue;
      const left = x[3 - column]! + 5,
        top = y[row - 1]! + 5;
      cells.push({
        panel,
        column,
        row,
        left,
        top,
        width: x[4 - column]! - 5 - left,
        height: y[row]! - 5 - top,
      });
    }
  return cells;
}
