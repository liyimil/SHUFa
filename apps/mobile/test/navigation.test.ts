import { it } from "node:test";
import assert from "node:assert/strict";
import { navigate, selectedTab, tabs } from "../src/navigation";

it("keeps the lookup between the source scroll and a location opened from it", () => {
  const source = navigate(["首页"], "原帖欣赏");
  const lookup = navigate(source, "查字结果");
  const location = navigate(lookup, "原帖欣赏");
  assert.deepEqual(location.slice(0, -1), lookup);
  assert.deepEqual(location.slice(0, -2), source);
  assert.deepEqual(navigate(location, "查字结果"), lookup);
  assert.deepEqual(navigate(location, "首页"), ["首页"]);
  const practice = navigate(lookup, "习字");
  assert.deepEqual(navigate(practice, "原帖欣赏").slice(0, -1), practice);
});

it("returns to the original list or scroll, and avoids duplicate detail pages", () => {
  const result = navigate(["首页", "查字"], "查字结果");
  assert.deepEqual(result.slice(0, -1), ["首页", "查字"]);
  assert.deepEqual(navigate(result, "查字结果"), result);
  assert.deepEqual(navigate(["首页", "原帖欣赏"], "查字结果").slice(0, -1), [
    "首页",
    "原帖欣赏",
  ]);
  assert.deepEqual(navigate(["首页", "查字结果"], "查字"), ["首页", "查字"]);
  assert.deepEqual(navigate([...result, "习字"], "查字"), ["首页", "查字"]);
});

it("keeps five distinct destinations and returns from a transcription to the same search", () => {
  assert.deepEqual(tabs, ["首页", "碑帖", "查字", "习字", "我的"]);
  const gallery = navigate(["首页"], "碑帖");
  const lookup = navigate(gallery, "查字结果");
  assert.deepEqual(navigate(lookup, "碑帖导览").slice(0, -1), lookup);
  assert.deepEqual(navigate(lookup, "碑帖"), gallery);
  assert.equal(selectedTab("原帖欣赏"), "碑帖");
  assert.equal(selectedTab("查字结果"), "查字");
  assert.equal(selectedTab("拍字对比"), "习字");
});
