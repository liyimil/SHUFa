// Met 2015.784.9, measured at 459 x 800. Omit the small colophon.
export function zhengCells(width: number, height: number) {
  if (width !== 2295 || height !== 4000)
    throw Error("Unexpected Zheng Fu scan");
  const columns = [
    {
      left: 249,
      right: 358,
      cuts: [37, 113, 198, 277, 362, 450, 531, 610, 692, 767],
      text: "？？鳴鳩專一無尤君",
    },
    {
      left: 151,
      right: 249,
      cuts: [39, 121, 200, 276, 357, 448, 533, 606],
      text: "子是則長受嘉福",
    },
  ];
  return columns.flatMap(({ left, right, cuts, text }, index) =>
    [...text].map((char, i) => ({
      column: index + 1,
      row: i + 1,
      left: left * 5,
      top: cuts[i]! * 5,
      width: (right - left) * 5,
      height: (cuts[i + 1]! - cuts[i]!) * 5,
      ...(char === "？" ? {} : { reading: char }),
    })),
  );
}
