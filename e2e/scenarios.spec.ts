import { expect, test } from "@playwright/test";
import { login, loginAdmin, openFirstOpenQuestion, signupUser, uniq } from "./helpers";

test("① 비로그인 홈 목록과 분야 필터", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "국제정세 예측" })).toBeVisible();
  const cards = page.locator("ul a[href^='/questions/']");
  await expect(cards.first()).toBeVisible();
  const all = await cards.count();
  expect(all).toBeGreaterThan(3);

  await page.getByRole("link", { name: "중동", exact: true }).click();
  await expect(page).toHaveURL(/category=middle_east/);
  await expect(page.getByRole("link", { name: "중동", exact: true })).toHaveAttribute("aria-current", "page");
  const filtered = await page.locator("ul a[href^='/questions/']").count();
  expect(filtered).toBeGreaterThan(0);
  expect(filtered).toBeLessThan(all);

  await page.getByRole("link", { name: "마감", exact: true }).click();
  await expect(page.getByRole("link", { name: "마감", exact: true })).toHaveAttribute("aria-current", "page");
});

test("② 가입 → 예측 → 이력 반영, ③ 금칙어 거부와 입력값 유지, ④ 범위 방어", async ({ page }) => {
  await signupUser(page);
  await openFirstOpenQuestion(page);

  // ② 정상 예측
  const rationale = `e2e-근거-${uniq()}`;
  await page.getByLabel("확률 숫자 입력").fill("63");
  await page.getByPlaceholder("근거 한 줄 (선택)").fill(rationale);
  await page.getByRole("button", { name: "예측 제출" }).click();
  await expect(page.getByText("예측이 저장되었습니다")).toBeVisible();
  await page.reload();
  const hist = page.getByRole("heading", { name: "내 예측 이력" }).locator("..");
  await expect(hist).toContainText("63%");
  await expect(hist).toContainText(rationale);

  // ③ 금칙어 거부, 입력 유지
  const banned = "이건 베 팅 같은 근거";
  await page.getByLabel("확률 숫자 입력").fill("40");
  await page.getByPlaceholder("근거 한 줄 (선택)").fill(banned);
  await page.getByRole("button", { name: "예측 제출" }).click();
  await expect(page.locator("p[role=alert]")).toBeVisible();
  await expect(page.getByPlaceholder("근거 한 줄 (선택)")).toHaveValue(banned);
  await expect(page.getByLabel("확률 숫자 입력")).toHaveValue("40");
  await page.reload();
  await expect(hist).not.toContainText("40%");

  // ④ 범위 밖: 숫자 입력은 1~99로 보정
  const num = page.getByLabel("확률 숫자 입력");
  await num.fill("150");
  await expect(num).toHaveValue("99");
  await num.fill("0");
  await expect(num).toHaveValue("1");
  // 서버 방어: 숨은 값을 직접 조작
  for (const bad of ["150", "0", "-5", "abc", "50.5"]) {
    await page.reload(); // 폼 리셋과의 경합을 피하려고 매번 새로 로드
    await page.locator("input[name=probability]").evaluate((el, v) => { (el as HTMLInputElement).value = v; }, bad);
    await page.getByPlaceholder("근거 한 줄 (선택)").fill("");
    await page.getByRole("button", { name: "예측 제출" }).click();
    await expect(page.locator("p[role=alert]")).toContainText("1~99");
  }
  await page.reload();
  await expect(hist).toContainText("63%");
  await expect(hist.locator("li")).toHaveCount(1);
});

test("⑤ 일반 사용자의 /admin 접근은 홈으로", async ({ page }) => {
  await signupUser(page);
  await page.goto("/admin");
  await expect(page).toHaveURL("http://localhost:3100/");
  await page.goto("/admin/questions");
  await expect(page).toHaveURL("http://localhost:3100/");
});

test("⑥ 국내 선거 질문 생성 차단, ⑦ 해외 질문 초안 → 공개 → 홈 노출", async ({ page }) => {
  await loginAdmin(page);
  const tag = uniq();

  const fill = async (title: string) => {
    await page.goto("/admin/questions/new");
    await page.getByLabel("제목").fill(title);
    await page.getByLabel("분야").selectOption("us_politics");
    await page.getByLabel("설명").fill("e2e 테스트 질문입니다.");
    await page.getByLabel("판정 기준").fill("공식 발표 기준으로 YES 판정");
    await page.getByLabel("판정 출처").fill("공식 발표, 로이터 보도");
  };

  // ⑥
  await fill(`e2e-${tag} 차기 대통령 선거에서 국민의힘 후보가 당선될까?`);
  await page.getByRole("button", { name: "초안으로 저장" }).click();
  await expect(page.getByRole("alert").or(page.locator("ul.list-disc"))).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/questions\/new/);
  await expect(page.getByLabel("제목")).toHaveValue(/국민의힘/);

  // ⑦
  const title = `e2e-${tag} 미국 연방준비제도는 다음 회의에서 금리를 인하할까?`;
  await fill(title);
  await page.getByRole("button", { name: "초안으로 저장" }).click();
  await page.waitForURL(/\/admin\/questions\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await page.getByRole("button", { name: /공개/ }).click();
  // 공개되면 상태가 바뀌어 공개 버튼이 사라진다
  await expect(page.getByRole("button", { name: /^공개/ })).toHaveCount(0);
  await expect(page.getByText(/진행 중 ·/)).toBeVisible();

  await page.goto("/?category=us_politics");
  await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
});

test("⑧ 보안 헤더: 임베드는 frame-ancestors *, 일반 페이지는 DENY", async ({ request, page }) => {
  await page.goto("/");
  const href = await page.locator("a[href^='/questions/']").first().getAttribute("href");
  const slug = href!.split("/").pop()!;

  const embed = await request.get(`/embed/q/${slug}`);
  expect(embed.status()).toBe(200);
  expect(embed.headers()["content-security-policy"]).toContain("frame-ancestors *");
  expect(embed.headers()["x-frame-options"]).toBeUndefined();

  const normal = await request.get("/");
  expect(normal.headers()["x-frame-options"]).toBe("DENY");
  expect(normal.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
});

test("⑨ 공개 API 응답에 email 문자열 없음", async ({ request, page }) => {
  await page.goto("/");
  const href = await page.locator("a[href^='/questions/']").first().getAttribute("href");
  const slug = href!.split("/").pop()!;
  for (const url of ["/api/public/questions", `/api/public/questions/${slug}`, `/api/public/questions/${slug}/history.csv`]) {
    const res = await request.get(url);
    expect(res.status(), url).toBe(200);
    expect((await res.text()).toLowerCase(), url).not.toContain("email");
  }
});

test("⑩ 로그인 후 next 외부 주소는 무시", async ({ page }) => {
  await login(page, "user01@seed.local", "demo1234", "//evil.com");
  await page.waitForURL("http://localhost:3100/");
  expect(new URL(page.url()).host).toBe("localhost:3100");

  await page.context().clearCookies();
  await login(page, "user01@seed.local", "demo1234", "/leaderboard");
  await page.waitForURL("**/leaderboard");
});

test("⑪ 홈 제목 검색", async ({ page }) => {
  await page.goto("/");
  const cards = page.locator("ul a[href^='/questions/']");
  await expect(cards.first()).toBeVisible();
  const all = await cards.count();
  const title = (await cards.first().locator("h2").innerText()).trim();
  const word = title.split(/\s+/).find((w) => w.length >= 2) ?? title.slice(0, 2);

  await page.getByLabel("질문 제목 검색").fill(word);
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page).toHaveURL(/q=/);
  const found = await page.locator("ul a[href^='/questions/']").count();
  expect(found).toBeGreaterThan(0);
  expect(found).toBeLessThanOrEqual(all);
  await expect(page.locator("ul a[href^='/questions/'] h2").first()).toContainText(word);

  await page.getByLabel("질문 제목 검색").fill(`없는-제목-${uniq()}`);
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.getByText("해당하는 질문이 없습니다")).toBeVisible();
});

test("⑫ /me 개인 정확도 섹션 (시드 사용자)", async ({ page }) => {
  await login(page, "user01@seed.local", "demo1234", "/me");
  await expect(page).toHaveURL(/\/me/);
  const section = page.getByTestId("personal-accuracy");
  await expect(section.getByRole("heading", { name: "개인 정확도" })).toBeVisible();
  await expect(section.getByText("점수 이력")).toBeVisible();
  await expect(section.getByText("보정 (내 확률 vs 실제 결과)")).toBeVisible();
  await expect(section.getByText("불러오지 못했습니다")).toHaveCount(0);
});

test("⑬ 질문 상세 공유 버튼: 링크 복사 폴백", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => { Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); });
  await openFirstOpenQuestion(page);
  await page.getByRole("button", { name: "공유하기" }).click();
  await expect(page.getByText("복사됨")).toBeVisible();
});
