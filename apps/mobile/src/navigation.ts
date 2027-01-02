export const tabs = ["首页", "碑帖", "查字", "习字", "我的"] as const;
export type Page =
  | (typeof tabs)[number]
  | "拍字对比"
  | "我的字单"
  | "字体许可"
  | "碑帖导览"
  | "原帖欣赏"
  | "查字结果";

export function selectedTab(page: Page): (typeof tabs)[number] {
  switch (page) {
    case "原帖欣赏":
    case "碑帖导览":
      return "碑帖";
    case "查字结果":
      return "查字";
    case "拍字对比":
    case "我的字单":
      return "习字";
    case "字体许可":
      return "我的";
    default:
      return page;
  }
}

export function navigate(
  stack: Page[],
  next: Page,
  practiceFromScroll = false,
): Page[] {
  if (practiceFromScroll && next === "习字" && stack.at(-1) === "原帖欣赏") {
    // Reuse the current reader/practice pair when selecting another position.
    if (stack.at(-2) === "习字" && stack.at(-3) === "原帖欣赏")
      return stack.slice(0, -1);
    return [...stack, next];
  }
  // A location opened from a result or practice is a new detail, even
  // when the original route into the result was itself a museum scroll.
  if (next === "原帖欣赏" && stack.at(-1) !== next) return [...stack, next];
  const index = stack.indexOf(next);
  if (index >= 0) return stack.slice(0, index + 1);
  // Leaving an active result via the library tab should not resurrect it on Back.
  if (next === "查字" && stack.at(-1) === "查字结果")
    return [...stack.slice(0, -1), next];
  return [...stack, next];
}
