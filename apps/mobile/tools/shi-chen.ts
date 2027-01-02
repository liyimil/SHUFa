// The Met 1992.166.2a–ff. Coordinates measured at 490 px display width.
// Six columns, right leaf first. "-" omits missing or badly damaged positions.
// "?" keeps a position for inspection without proposing a transcription.
const pages: Record<string, string[]> = {
  "36445": [
    "建寧二年三月",
    "辛卯朔???",
    "??-臣晨長",
    "史???首-",
    "?-----",
    "尚書臣晨??",
  ],
  DP363588: [
    "頓首?--?",
    "臣蒙厚恩受任",
    "符命?在??",
    "周?--?-",
    "--???-",
    "??????",
  ],
  DP363589: [
    "累息??耳晨",
    "頓首頓首死?",
    "死?臣以建-",
    "元年--春秋",
    "?--時官-",
    "復禮孔子??",
  ],
  DP363590: [
    "謁神坐仰瞻德",
    "?????靈",
    "??????",
    "?-無-出酒",
    "??祠臣即-",
    "以奉????",
  ],
  DP363591: [
    "食?是以??",
    "節不敢???",
    "伏念孔--?",
    "所推---?",
    "為漢?作故-",
    "經授神契曰?",
  ],
  DP363592: [
    "正制命帝卯?",
    "又尚書孝靈?",
    "曰--倉?-",
    "-?度為??",
    "故作春秋以-",
    "文命?紀?書",
  ],
  DP363593: [
    "?定禮義臣以",
    "?素王稽古德",
    "亞皇--有-",
    "-----四",
    "時來祭畢即-",
    "國臣伏見??",
  ],
};
export function shiCells(id: string, width: number) {
  const columns = pages[id];
  if (!columns || width !== 3899 || columns.length !== 6)
    throw Error("Unknown Shi Chen spread");
  const px = (n: number) => Math.round((n * width) / 490);
  const cuts = [76, 126, 183, 239, 296, 352, 401].map(px);
  const xs = [
    [373, 427],
    [316, 373],
    [260, 316],
    [175, 231],
    [119, 175],
    [65, 119],
  ];
  return columns.flatMap((text, i) => {
    if ([...text].length !== 6) throw Error("Invalid row count");
    const [left, right] = xs[i]!.map(px);
    return [...text].flatMap((char, j) =>
      char === "-"
        ? []
        : [
            {
              column: i + 1,
              row: j + 1,
              left: left!,
              top: cuts[j]!,
              width: right! - left!,
              height: cuts[j + 1]! - cuts[j]!,
              ...(char === "?" ? {} : { reading: char }),
              inspectRubbing: true,
            },
          ],
    );
  });
}
