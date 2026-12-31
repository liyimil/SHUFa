import { it } from "node:test";
import assert from "node:assert/strict";
import { navigate } from "../src/navigation";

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
  const result = navigate(["首页", "字库"], "查字结果");
  assert.deepEqual(result.slice(0, -1), ["首页", "字库"]);
  assert.deepEqual(navigate(result, "查字结果"), result);
  assert.deepEqual(navigate(["首页", "原帖欣赏"], "查字结果").slice(0, -1), [
    "首页",
    "原帖欣赏",
  ]);
  assert.deepEqual(navigate(["首页", "查字结果"], "字库"), ["首页", "字库"]);
  assert.deepEqual(navigate([...result, "习字"], "字库"), ["首页", "字库"]);
});
