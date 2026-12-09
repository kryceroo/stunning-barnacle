import { describe, expect, it } from "vitest";
import { calcWithholding, assignPrizes, parsePrizeTable } from "./awards-logic";
import { baseSlug, slugCandidate, validateDates, validateQuestionFields, canApply, canEditStatus } from "./questions-logic";
import { disputeDeadline, isWithinDisputeWindow, validateDisputeBody } from "./disputes-logic";
import { detectSignupClusters, detectCoordinatedForecasts, detectSignupBursts } from "./abuse-logic";
import { parseKstLocal, toKstLocalInput } from "./datetime";

const d = (s: string) => new Date(s);

describe("calcWithholding", () => {
  it("5만원 이하는 0", () => {
    expect(calcWithholding(50_000).withholdingKrw).toBe(0);
    expect(calcWithholding(30_000).netKrw).toBe(30_000);
  });
  it("5만원 초과는 22%, 10원 미만 절사", () => {
    expect(calcWithholding(50_001).withholdingKrw).toBe(11_000); // 11000.22 → 11000
    expect(calcWithholding(100_000).withholdingKrw).toBe(22_000);
    const r = calcWithholding(300_000);
    expect(r.withholdingKrw).toBe(66_000);
    expect(r.incomeTaxKrw).toBe(60_000);
    expect(r.localTaxKrw).toBe(6_000);
    expect(r.netKrw).toBe(234_000);
  });
  it("필요경비율 적용", () => {
    expect(calcWithholding(300_000, { necessaryExpenseRate: 0.8 }).withholdingKrw).toBe(13_200);
    expect(calcWithholding(200_000, { necessaryExpenseRate: 0.8 }).withholdingKrw).toBe(0); // 소득금액 4만원
    expect(calcWithholding(240_000, { necessaryExpenseRate: 0.8 }).withholdingKrw).toBe(0); // 4.8만원
    expect(calcWithholding(260_000, { necessaryExpenseRate: 0.8 }).withholdingKrw).toBe(11_440); // 5.2만원*22%
  });
  it("잘못된 입력", () => {
    expect(() => calcWithholding(-1)).toThrow();
    expect(() => calcWithholding(1000, { necessaryExpenseRate: 1.5 })).toThrow();
  });
});

describe("경품 배정", () => {
  const board = ["a", "b", "c", "d"].map((userId) => ({ userId }));
  it("제외자를 건너뛰고 다음 순위", () => {
    const r = assignPrizes(board, [300, 200], new Set(["a"]));
    expect(r.map((x) => [x.row.userId, x.rank, x.amountKrw])).toEqual([["b", 1, 300], ["c", 2, 200]]);
  });
  it("상금표 파싱", () => {
    expect(parsePrizeTable("100000, 50000 30000")).toEqual([100000, 50000, 30000]);
    expect(parsePrizeTable("abc")).toBeNull();
    expect(parsePrizeTable("0")).toBeNull();
  });
});

describe("slug", () => {
  it("영문·숫자 slug", () => expect(baseSlug("Will the Fed cut rates in 2027?")).toBe("will-the-fed-cut-rates-in-2027"));
  it("한글 제목은 랜덤", () => {
    const s = baseSlug("미국이 금리를 내릴까?");
    expect(s).toMatch(/^q-[a-z0-9]{6}$/);
  });
  it("중복 후보", () => {
    expect(slugCandidate("x", 0)).toBe("x");
    expect(slugCandidate("x", 1)).toBe("x-2");
    expect(slugCandidate("x", 7)).toMatch(/^x-[a-z0-9]{4}$/);
  });
});

describe("날짜·필드 검증", () => {
  it("openAt < closeAt <= resolveBy", () => {
    expect(validateDates({ openAt: d("2027-01-01"), closeAt: d("2027-02-01"), resolveBy: d("2027-02-01") })).toBeNull();
    expect(validateDates({ openAt: d("2027-02-01"), closeAt: d("2027-02-01"), resolveBy: d("2027-03-01") })).not.toBeNull();
    expect(validateDates({ openAt: d("2027-01-01"), closeAt: d("2027-02-02"), resolveBy: d("2027-02-01") })).not.toBeNull();
  });
  it("필드", () => {
    expect(validateQuestionFields({ title: "짧", description: "", resolutionCriteria: "", resolutionSource: "" }).length).toBe(3);
    expect(validateQuestionFields({ title: "충분히 긴 제목입니다", description: "", resolutionCriteria: "공식 발표가 있으면 YES", resolutionSource: "로이터" })).toEqual([]);
  });
  it("상태 전이", () => {
    expect(canEditStatus("open")).toBe(true);
    expect(canEditStatus("resolved")).toBe(false);
    expect(canApply("publish", "draft")).toBe(true);
    expect(canApply("resolve", "draft")).toBe(false);
    expect(canApply("reopen", "resolved")).toBe(true);
    expect(canApply("annul", "annulled")).toBe(false);
  });
  it("KST 파싱", () => {
    const x = parseKstLocal("2027-01-01T09:00")!;
    expect(x.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(toKstLocalInput(x)).toBe("2027-01-01T09:00");
    expect(parseKstLocal("2027-02-30T09:00")).toBeNull();
    expect(parseKstLocal("garbage")).toBeNull();
  });
});

describe("이의제기", () => {
  const resolved = d("2027-01-01T00:00:00Z");
  it("48시간 경계", () => {
    expect(disputeDeadline(resolved).toISOString()).toBe("2027-01-03T00:00:00.000Z");
    expect(isWithinDisputeWindow(resolved, d("2027-01-03T00:00:00Z"))).toBe(true);
    expect(isWithinDisputeWindow(resolved, d("2027-01-03T00:00:01Z"))).toBe(false);
    expect(isWithinDisputeWindow(resolved, d("2026-12-31T23:59:59Z"))).toBe(false);
  });
  it("본문 길이", () => {
    expect(validateDisputeBody("짧음")).not.toBeNull();
    expect(validateDisputeBody("   " + "가".repeat(9) + "   ")).not.toBeNull();
    expect(validateDisputeBody("가".repeat(10))).toBeNull();
    expect(validateDisputeBody("가".repeat(1000))).toBeNull();
    expect(validateDisputeBody("가".repeat(1001))).not.toBeNull();
  });
});

describe("어뷰징 탐지", () => {
  it("① 24시간 내 3계정", () => {
    const base = d("2027-01-01T00:00:00Z").getTime();
    const mk = (id: string, h: number, ip = "1.1.1.1") => ({ id, signupIp: ip, createdAt: new Date(base + h * 3600e3) });
    expect(detectSignupClusters([mk("a", 0), mk("b", 5), mk("c", 23)]).map((f) => f.userId).sort()).toEqual(["a", "b", "c"]);
    expect(detectSignupClusters([mk("a", 0), mk("b", 5), mk("c", 25)])).toEqual([]);
    expect(detectSignupClusters([mk("a", 0), mk("b", 1, "2.2.2.2"), mk("c", 2, "3.3.3.3")])).toEqual([]);
  });
  it("② 동시각·유사 확률 3질문", () => {
    const t = d("2027-01-01T00:00:00Z").getTime();
    const f = (userId: string, q: string, p: number, min: number) => ({ userId, questionId: q, probability: p, createdAt: new Date(t + min * 60e3) });
    const ipUsers = new Map([["9.9.9.9", ["a", "b"]]]);
    const rows = ["q1", "q2", "q3"].flatMap((q) => [f("a", q, 60, 0), f("b", q, 62, 4)]);
    const r = detectCoordinatedForecasts(ipUsers, rows);
    expect(r.map((x) => x.userId).sort()).toEqual(["a", "b"]);
    // 2질문뿐이거나 확률이 3%p 차이면 제외
    expect(detectCoordinatedForecasts(ipUsers, rows.filter((x) => x.questionId !== "q3"))).toEqual([]);
    const far = ["q1", "q2", "q3"].flatMap((q) => [f("a", q, 60, 0), f("b", q, 63, 1)]);
    expect(detectCoordinatedForecasts(ipUsers, far)).toEqual([]);
    const late = ["q1", "q2", "q3"].flatMap((q) => [f("a", q, 60, 0), f("b", q, 60, 6)]);
    expect(detectCoordinatedForecasts(ipUsers, late)).toEqual([]);
  });
  it("③ 가입 직후 20개", () => {
    const c = d("2027-01-01T00:00:00Z");
    const mk = (n: number, min: number) => Array.from({ length: n }, (_, i) => ({
      userId: "u", questionId: `q${i}`, probability: 50, createdAt: new Date(c.getTime() + min * 60e3),
    }));
    expect(detectSignupBursts([{ id: "u", createdAt: c }], mk(20, 59)).length).toBe(1);
    expect(detectSignupBursts([{ id: "u", createdAt: c }], mk(19, 10)).length).toBe(0);
    expect(detectSignupBursts([{ id: "u", createdAt: c }], mk(20, 61)).length).toBe(0);
  });
});
