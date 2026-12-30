export const tabs = ["首页", "字库", "习字", "我的"] as const;
export type Page =
  | (typeof tabs)[number]
  | "拍字对比"
  | "字体许可"
  | "碑帖导览"
  | "原帖欣赏"
  | "查字结果";

export function navigate(stack: Page[], next: Page): Page[] {
  const index = stack.indexOf(next);
  if (index >= 0) return stack.slice(0, index + 1);
  // Leaving an active result via the library tab should not resurrect it on Back.
  if (next === "字库" && stack.at(-1) === "查字结果")
    return [...stack.slice(0, -1), next];
  return [...stack, next];
}
