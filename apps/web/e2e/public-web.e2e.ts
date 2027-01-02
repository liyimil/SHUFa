import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const mockApiOrigin = "http://127.0.0.1:3101";
const ouyangCalligrapherId = "22222222-2222-4222-8222-222222222222";

async function expectNoAccessibilityViolations(page: Page): Promise<void> {
  // Next.js can stream page content before dynamic metadata reaches the head.
  // A missing title is still a failure: this assertion waits for the real
  // metadata boundary and times out if the document never receives one.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).analyze();
  const summary = results.violations
    .map(
      (violation) =>
        `${violation.id}: ${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")}`,
    )
    .join("\n");
  expect(results.violations, summary).toEqual([]);
}

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${mockApiOrigin}/__test__/reset`);
  expect(response.ok()).toBe(true);
  const reset = await request.post("/api/internal/catalog-cache", {
    headers: {
      authorization: "Bearer local-playwright-only-catalog-token-3100",
    },
  });
  expect(reset.ok()).toBe(true);
});

test("现代临摹展示署名与许可，不把参照书家标成临摹图作者", async ({ page }) => {
  await page.goto("/characters/永");
  const card = page.locator(".glyph-card").filter({ hasText: "C · 现代临摹" });
  await expect(card).toContainText("临摹者：自动化测试署名");
  await expect(card).toContainText("许可：E2E fixture only");
  await card.getByRole("link", { name: "查看出处与原帖位置" }).click();
  await expect(page).toHaveTitle(/现代临摹（非原作）/);
  await expect(page.getByText("参照书家")).toBeVisible();
  await expect(page.getByText(/临摹者：自动化测试署名/)).toBeVisible();
  const schema = await page
    .locator('script[type="application/ld+json"]')
    .textContent();
  expect(schema).not.toContain('"creator"');
  expect(schema).toContain("现代临摹");
});

test("异体检索区分输入字和规范字", async ({ page }) => {
  await page.goto("/characters/书");
  await expect(
    page.getByRole("heading", { name: "書", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/你查的是“书”，以下按规范字“書”展示/),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "書字的名家写法" }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/查“书”｜规范字“書”/);
});

test("查字、筛选并打开来源可追溯的范字详情", async ({ page }, testInfo) => {
  await page.goto("/");
  await expectNoAccessibilityViolations(page);
  await page.getByRole("link", { name: "了解 App 练习能力" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByRole("heading", { name: "网页帮你查，App 陪你练" }),
  ).toBeVisible();
  await expect(
    page.getByText("App · 内测准备中", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /下载/ })).toHaveCount(0);
  await expectNoAccessibilityViolations(page);
  await page.getByRole("link", { name: "先在网页查一个字" }).click();

  await page.getByLabel("想查哪个字？").fill("永");
  await page.getByRole("button", { name: "查看名家写法" }).click();

  await expect(page).toHaveURL(/\/characters\/%E6%B0%B8$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "永" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "永字的名家写法" }),
  ).toBeVisible();
  await expectNoAccessibilityViolations(page);
  const filterColumnCount = await page
    .locator(".catalog-filters")
    .evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean)
          .length,
    );
  expect(filterColumnCount).toBe(
    testInfo.project.name === "mobile-chromium" ? 1 : 4,
  );

  await page.getByLabel("书家").selectOption(ouyangCalligrapherId);
  await page.getByLabel("书体").selectOption("REGULAR");
  await page.getByRole("button", { name: "应用筛选" }).click();

  await expect(page).toHaveURL((url) => {
    return (
      url.searchParams.get("calligrapherId") === ouyangCalligrapherId &&
      url.searchParams.get("scriptStyle") === "REGULAR"
    );
  });
  await expect(page.locator(".glyph-card")).toHaveCount(1);
  await expect(page.locator(".glyph-card")).toContainText(
    "B · 拓本、摹本或授权版本",
  );
  await expect(page.getByRole("heading", { name: "欧阳询" })).toBeVisible();
  await expect(page.locator(".source-line")).toContainText(
    "来源：自动化测试夹具",
  );
  await expectNoAccessibilityViolations(page);

  await page.getByRole("link", { name: "查看出处与原帖位置" }).click();
  await expect(page).toHaveURL(
    /\/glyphs\/66666666-6666-4666-8666-666666666666$/,
  );
  await expect(
    page.getByRole("heading", { name: "永 · 欧阳询" }),
  ).toBeVisible();
  await expect(page.getByText(/测试页 1；框选坐标 x=120/)).toBeVisible();
  await expect(page.getByText("B · 拓本、摹本或授权版本")).toBeVisible();
  await expect(page.getByText("仅用于自动化测试的合成夹具")).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await page
    .getByRole("region", { name: "同页邻字" })
    .getByRole("link", { name: "水" })
    .click();
  await expect(
    page.getByRole("heading", { name: "水 · 欧阳询" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "同页邻字" })).toHaveCount(0);
});

test("主动分享在同一 token 被撤销后立即失效", async ({ page, request }) => {
  const token = "e2e-active-share".repeat(3);
  const preview = async () => {
    const card = await request.get(`/shares/${token}/opengraph-image`);
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toContain("image/png");
    expect(card.headers()["cache-control"]).toContain("no-store");
    expect(card.headers()["x-robots-tag"]).toContain("noindex");
    return card.body();
  };
  const initial = await page.goto(`/shares/${token}`);
  expect(initial?.headers()["cache-control"]).toContain("no-store");
  expect(initial?.headers()["referrer-policy"]).toBe("no-referrer");
  const activeCard = await preview();
  const imagePath = `/shares/${token}/images/1`;
  const image = await request.get(imagePath);
  expect(image.status()).toBe(200);
  expect(image.headers()["cache-control"]).toContain("no-store");
  expect(image.headers()["content-type"]).toBe("image/jpeg");

  await expect(
    page.getByRole("heading", { level: 1, name: "永" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "练习前后记录" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: /次“永”字练习/ })).toHaveCount(2);
  await expectNoAccessibilityViolations(page);

  const revokeResponse = await request.post(
    `${mockApiOrigin}/__test__/shares/${token}/revoke`,
  );
  expect(revokeResponse.ok()).toBe(true);
  const revoked = await page.reload();
  expect(revoked?.headers()["cache-control"]).toContain("no-store");
  const revokedCard = await preview();
  expect((await request.get(imagePath)).status()).toBe(404);
  expect(revokedCard.equals(activeCard)).toBe(false);
  expect(revokedCard.equals(await preview())).toBe(true);

  await expect(page.getByRole("heading", { name: "分享不可用" })).toBeVisible();
  await expect(page.getByText("该分享已过期、被撤销或不存在。")).toBeVisible();
  await expect(page.locator(".attempt-grid")).toHaveCount(0);
  await expectNoAccessibilityViolations(page);
});
