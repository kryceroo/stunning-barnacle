import { expect, test } from "@playwright/test";
import { login, loginAdmin, uniq } from "./helpers";

const kst = (d: Date) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 16);

test("출제: 자격자 제출 → 운영팀 승인 → 공개·출제 라벨 → 비로그인 열람", async ({ page, browser }) => {
  const id = uniq();
  const title = `e2e-출제 ${id}: 2027년 상반기 중 미국 연방기금금리가 인하될까?`;
  const now = Date.now();

  // 1) 시드 출제자(자격 충족)가 제출
  await login(page, "host1@seed.local", "demo1234", "/host");
  await expect(page.getByRole("heading", { name: /출제/ }).first()).toBeVisible();
  await page.locator("input[name=title]").fill(title);
  await page.locator("textarea[name=description]").fill("테스트용 질문입니다.");
  await page.locator("select[name=category]").selectOption({ index: 1 });
  await page.locator("textarea[name=resolutionCriteria]").fill("연방공개시장위원회가 정책금리 목표 범위를 내리면 YES");
  await page.locator("input[name=resolutionSource]").fill("연방준비제도 공식 발표");
  await page.locator("input[name=openAt]").fill(kst(new Date(now - 60e3)));
  await page.locator("input[name=closeAt]").fill(kst(new Date(now + 20 * 86400e3)));
  await page.locator("input[name=resolveBy]").fill(kst(new Date(now + 25 * 86400e3)));
  await page.getByRole("button", { name: "심사 요청" }).first().click();
  await expect(page.getByText(title).first()).toBeVisible();
  await expect(page.getByText("심사 대기").first()).toBeVisible();

  // 2) 승인 전에는 공개 목록에 없다
  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/");
  await expect(anon.getByText(title)).toHaveCount(0);

  // 3) 운영팀 승인
  const admin = await (await browser.newContext()).newPage();
  await loginAdmin(admin);
  await admin.goto("/admin/hosting");
  const row = admin.locator("article").filter({ hasText: title });
  admin.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "승인·공개" }).click();
  await expect(admin.getByText(title)).toHaveCount(0, { timeout: 10_000 }).catch(() => {});

  // 4) 공개 + 출제 라벨, 비로그인도 열람
  await anon.goto("/");
  await expect(anon.getByText(title).first()).toBeVisible();
  await expect(anon.getByText(/출제: 시드출제자1/).first()).toBeVisible();
  await anon.getByText(title).first().click();
  await expect(anon.getByText(/출제: 시드출제자1/).first()).toBeVisible();
});
