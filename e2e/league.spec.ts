import { expect, test } from "@playwright/test";
import { signupUser } from "./helpers";

test("비로그인 /league 은 로그인 안내와 규칙을 보여준다", async ({ page }) => {
  await page.goto("/league");
  await expect(page.getByTestId("league-guest")).toBeVisible();
  await expect(page.getByText("리그 규칙")).toBeVisible();
});

test("가입 후 /league 과 /me 성장 섹션, 공개 프로필", async ({ page }) => {
  const u = await signupUser(page);
  await page.goto("/league");
  await expect(page.getByRole("heading", { name: "주간 리그" })).toBeVisible();
  await expect(page.getByTestId("tier-badge")).toBeVisible();
  await page.goto("/me");
  await expect(page.getByTestId("gamification")).toBeVisible();
  await expect(page.getByTestId("level")).toBeVisible();
  await page.goto(`/u/${encodeURIComponent(u.name)}`);
  await expect(page.getByRole("heading", { name: u.name })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(u.email);
});

test("없는 프로필은 404", async ({ page }) => {
  const res = await page.goto("/u/no-such-user-zzz");
  expect(res?.status()).toBe(404);
});
