import { View } from "react-native";
export function PracticeGrid({
  grid,
  ink = true,
}: {
  grid: string;
  ink?: boolean;
}) {
  return (
    <>
      {grid !== "无格" &&
        [
          "0deg",
          "90deg",
          ...(grid === "米字格" ? ["45deg", "-45deg"] : []),
        ].map((angle) => (
          <View
            key={angle}
            style={{
              position: "absolute",
              width: angle.includes("45") ? "141%" : "100%",
              height: ink ? 2 : 1,
              backgroundColor: ink ? "#8c3227bb" : "#bf765c92",
              borderTopWidth: ink ? 1 : 0,
              borderTopColor: "#fff6ddcc",
              transform: [{ rotate: angle }],
            }}
          />
        ))}
    </>
  );
}
