import { expect, type Page } from "@playwright/test";

export const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export async function login(page: Page, email: string, password: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByPlaceholder("이메일").fill(email);
  await page.getByPlaceholder("비밀번호 (8자 이상)").fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
}

export async function loginAdmin(page: Page) {
  await login(page, "admin@seed.local", "admin1234");
  await expect(page.getByRole("link", { name: "관리자" }).first()).toBeVisible();
}

/** 고유 계정을 가입시키고 로그인된 상태로 둔다. */
export async function signupUser(page: Page) {
  const id = uniq();
  const name = `e2e-${id}`;
  await page.goto("/signup");
  await page.getByPlaceholder("이메일").fill(`e2e-${id}@e2e.local`);
  await page.getByPlaceholder("닉네임 (순위표에 공개)").fill(name);
  await page.getByLabel("출생연도").selectOption("1995");
  await page.getByPlaceholder("비밀번호 (8자 이상)").fill("e2e-pass-1234");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "가입하기" }).click();
  await page.waitForURL("/");
  return { id, name, email: `e2e-${id}@e2e.local` };
}

/** 진행 중 질문 하나의 상세 페이지로 이동 */
export async function openFirstOpenQuestion(page: Page) {
  await page.goto("/");
  await page.locator("ul a[href^='/questions/']").first().click();
  await page.waitForURL(/\/questions\//);
}
