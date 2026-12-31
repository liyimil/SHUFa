import { Pressable, Text, View, StyleSheet } from "react-native";
import { monthSummary, localDay } from "./practice-calendar";
import type { Entry } from "./study";

export function PracticeCalendar({
  history,
  today,
  selected,
  choose,
}: {
  history: Entry[];
  today: Date;
  selected: Date;
  choose: (date: Date) => void;
}) {
  const { year, month, days, characters, attempts, count, offset } =
    monthSummary(history, selected);
  const current = month === today.getMonth() && year === today.getFullYear();
  function move(delta: number) {
    const first = new Date(year, month + delta, 1);
    const last = Math.max(1, ...monthSummary(history, first).days.keys());
    choose(new Date(year, month + delta, last));
  }
  return (
    <View style={s.paper}>
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="上个月"
          onPress={() => move(-1)}
          style={s.nav}
        >
          <Text style={s.link}>‹ 上月</Text>
        </Pressable>
        <Text style={s.title}>
          {year} 年 {month + 1} 月
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={current ? "回到今天" : "下个月"}
          onPress={() => (current ? choose(today) : move(1))}
          style={s.nav}
        >
          <Text style={s.link}>{current ? "今天" : "下月 ›"}</Text>
        </Pressable>
      </View>
      <Text style={s.summary}>
        练习 {days.size} 天 · {characters} 个字 · {attempts} 次
      </Text>
      <View style={s.grid}>
        {[..."一二三四五六日"].map((label) => (
          <Text key={label} style={s.week}>
            {label}
          </Text>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <View key={"blank" + i} style={s.cell} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const day = i + 1,
            date = new Date(year, month, day);
          const total = days.get(day) ?? 0,
            active = day === selected.getDate();
          const future = localDay(date) > localDay(today);
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={
                month + 1 + "月" + day + "日，练习" + total + "次"
              }
              accessibilityState={{
                selected: active,
                disabled: future && !total,
              }}
              disabled={future && !total}
              onPress={() => choose(date)}
              style={s.cell}
            >
              <View style={[s.day, active && s.selected]}>
                <Text
                  style={{
                    color: active
                      ? "#fffaf0"
                      : future && !total
                        ? "#aaa396"
                        : "#253b32",
                    fontSize: 16,
                  }}
                >
                  {day}
                </Text>
                <View
                  style={[
                    s.dot,
                    {
                      backgroundColor: total
                        ? active
                          ? "#fffaf0"
                          : "#a23624"
                        : "transparent",
                    },
                  ]}
                />
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.title}>
        {month + 1} 月 {selected.getDate()} 日 ·{" "}
        {days.get(selected.getDate()) ?? 0} 次练习
      </Text>
      {!days.has(selected.getDate()) && (
        <Text style={s.hint}>
          {attempts ? "点带圆点的日期回看练习。" : "这个月还没有练习记录。"}
        </Text>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  paper: { padding: 10, gap: 10, backgroundColor: "#fffdf8", borderRadius: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
  },
  title: {
    fontSize: 17,
    fontWeight: "600",
    color: "#253b32",
    textAlign: "center",
  },
  nav: {
    minHeight: 46,
    minWidth: 54,
    justifyContent: "center",
    alignItems: "center",
  },
  link: { fontSize: 15, color: "#963525" },
  summary: {
    fontSize: 16,
    textAlign: "center",
    color: "#f8f5ee",
    backgroundColor: "#203e36",
    paddingVertical: 12,
    borderRadius: 5,
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  week: {
    width: "14.28%",
    textAlign: "center",
    color: "#756957",
    paddingVertical: 6,
  },
  cell: {
    width: "14.28%",
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  day: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 5,
    width: "92%",
    gap: 3,
    borderRadius: 6,
  },
  selected: { backgroundColor: "#a23624" },
  dot: { width: 4, height: 4, borderRadius: 2 },
  hint: { color: "#625949", textAlign: "center" },
});
