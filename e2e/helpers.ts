import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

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
export async function signupUser(page: Page, opts: { birthYear?: number } = {}) {
  const id = uniq();
  const name = `e2e-${id}`;
  await page.goto("/signup");
  await page.getByPlaceholder("이메일").fill(`e2e-${id}@e2e.local`);
  await page.getByPlaceholder("닉네임 (순위표에 공개)").fill(name);
  await page.getByLabel("출생연도").selectOption(String(opts.birthYear ?? 1995));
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

/** 만 14세 미만 가입(보호자 이메일 포함). 가입 후 /guardian/pending 으로 이동한다. */
export async function signupMinor(page: Page) {
  const id = uniq();
  const name = `e2e-${id}`;
  const guardianEmail = `e2e-g-${id}@e2e.local`;
  await page.goto("/signup");
  await page.getByPlaceholder("이메일").fill(`e2e-${id}@e2e.local`);
  await page.getByPlaceholder("닉네임 (순위표에 공개)").fill(name);
  await page.getByLabel("출생연도").selectOption(String(new Date().getFullYear() - 8));
  await page.getByLabel("보호자 이메일").fill(guardianEmail);
  await page.getByPlaceholder("비밀번호 (8자 이상)").fill("e2e-pass-1234");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "가입하기" }).click();
  await page.waitForURL("/guardian/pending");
  return { id, name, email: `e2e-${id}@e2e.local`, guardianEmail };
}

/** email_outbox 에서 보호자 동의 링크 경로(/guardian/consent/<token>)를 읽는다. */
export async function readConsentLink(guardianEmail: string): Promise<string> {
  const url = process.env.DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast";
  const sql = postgres(url, { max: 1 });
  try {
    const rows = await sql<{ body: string }[]>`select body from email_outbox where to_email = ${guardianEmail} order by created_at desc limit 1`;
    const m = rows[0]?.body.match(/\/guardian\/consent\/[A-Za-z0-9_-]+/);
    if (!m) throw new Error(`동의 링크를 outbox 에서 찾지 못함: ${guardianEmail}`);
    return m[0];
  } finally {
    await sql.end();
  }
}
