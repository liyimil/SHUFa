// Proposed lookup heads, not a diplomatic transcription. Each column is
// anchored independently to the image. Never shift rows over a doubtful form.
const columns = [
  ["", "使居有良田美?背山臨流溝池", "環?竹木周布場圃築前果園樹"],
  [
    "後舟車足以代步涉之?使令足",
    "以息四體之役養親有兼珍之膳",
    "妻孥無苦身之勞良朋萃止則陳",
  ],
  [
    "酒?以娛之嘉時吉日則?羔豚",
    "以奉之??畦苑遊戲平林濯清",
    "水追涼風釣遊鯉弋高鴻?于舞",
  ],
  [
    "雩之下詠歸高堂之上安神閨房",
    "思老氏之玄虛呼吸精?求至人",
    "之彷彿與達者數子論道講書錯",
  ],
  [
    "綜人物彈南風之雅操發清商之",
    "妙曲消搖一世之上睥睨天地之",
    "閒不受當時之責永保性命之期",
  ],
  ["如是則可以?霄漢出宇宙之外", "矣豈羨夫入帝王之門哉"],
];
export function yangReading({
  panel,
  column,
  row,
}: {
  panel: number;
  column: number;
  row: number;
}) {
  const text = columns[panel - 1]?.[column - 1];
  const reading = text && [...text][row - 1];
  if (!reading) throw Error("Not a Yang Yisun body cell");
  const note =
    panel === 1 && column === 2 && row === 6
      ? "拟读美，通行本作廣"
      : panel === 4 && column === 3 && row === 13
        ? "講書后接錯，核查版本差异"
        : reading === "?"
          ? "字形待辨，不按通行本补字"
          : "";
  return { reading: reading === "?" ? undefined : reading, note };
}
