import { expect, test } from "@playwright/test";
import { readConsentLink, signupMinor, signupUser } from "./helpers";

test("보호자 동의: 14세 미만 가입 → 대기 화면 → 보호자 동의 → 승인", async ({ page, browser }) => {
  const child = await signupMinor(page);
  await expect(page.getByTestId("guardian-status")).toHaveAttribute("data-status", "pending");
  // 보호자 이메일은 마스킹되어 보인다
  await expect(page.getByText(child.guardianEmail)).toHaveCount(0);
  await expect(page.getByText("보호자 이메일", { exact: true }).locator("..")).toContainText("*");

  const link = await readConsentLink(child.guardianEmail);

  // 보호자는 로그인 없이 다른 브라우저 컨텍스트에서 접속
  const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
  const gp = await ctx.newPage();
  await gp.goto(link);
  await expect(gp.getByTestId("child-name")).toHaveText(child.name);
  await expect(gp.getByText(child.email)).toHaveCount(0);
  await gp.getByRole("button", { name: "동의합니다" }).click();
  await expect(gp.getByText("동의가 완료되었습니다")).toBeVisible();
  // 이미 결정된 링크를 다시 열어도 결과 화면
  await gp.goto(link);
  await expect(gp.getByText("동의가 완료되었습니다")).toBeVisible();
  await ctx.close();

  // 자녀 화면: 승인되면 대기 화면에서 홈으로 이동
  await page.goto("/guardian/pending");
  await expect(page).toHaveURL(/\/$/);
});

test("보호자 동의: 잘못된 토큰은 안내만 보여준다", async ({ page }) => {
  await page.goto("/guardian/consent/not-a-real-token");
  await expect(page.getByText("유효하지 않은 링크입니다")).toBeVisible();
});

test("출제 페이지: 자격 미충족 사용자는 체크리스트와 비활성 폼을 본다", async ({ page }) => {
  await signupUser(page);
  await page.goto("/host");
  await expect(page.getByRole("heading", { level: 1, name: "질문 출제" })).toBeVisible();
  const checks = page.getByTestId("host-checks");
  await expect(checks).toContainText("확정된 질문 예측 수");
  await expect(checks).toContainText("✗");
  await expect(page.getByTestId("host-blocked")).toBeVisible();
  await expect(page.getByLabel("제목")).toBeDisabled();
  await expect(page.getByRole("button", { name: "심사 요청" })).toBeDisabled();
  await expect(page.getByText("경품·보상을 걸 수 없습니다")).toBeVisible();
});
