import { describe, expect, it } from "vitest";
import { absoluteUrl, buildQuestionDescription, questionPath, siteBaseUrl, truncateTitle } from "./seo";

describe("siteBaseUrl / absoluteUrl", () => {
  it("환경변수 우선, 끝 슬래시 제거, 없으면 localhost 폴백", () => {
    expect(siteBaseUrl("https://x.example/")).toBe("https://x.example");
    expect(siteBaseUrl(undefined)).toBe("http://localhost:3000");
    expect(siteBaseUrl("  ")).toBe("http://localhost:3000");
  });
  it("경로 합성", () => {
    expect(absoluteUrl("/rules", "https://x.example/")).toBe("https://x.example/rules");
    expect(absoluteUrl("rules", "https://x.example")).toBe("https://x.example/rules");
    expect(questionPath("a b")).toBe("/questions/a%20b");
  });
});

describe("truncateTitle", () => {
  it("짧으면 그대로, 길면 말줄임", () => {
    expect(truncateTitle("짧은 제목", 10)).toBe("짧은 제목");
    const r = truncateTitle("가".repeat(50), 10);
    expect(Array.from(r)).toHaveLength(10);
    expect(r.endsWith("…")).toBe(true);
  });
  it("공백 정리", () => expect(truncateTitle("  a   b ", 10)).toBe("a b"));
});

describe("buildQuestionDescription", () => {
  const closeAt = new Date("2026-12-31T00:00:00Z");
  it("진행 중", () => {
    const s = buildQuestionDescription({ mean: 0.456, forecasterCount: 12, closeAt, outcome: null, resolved: false });
    expect(s).toContain("현재 평균 예측 46%");
    expect(s).toContain("예측자 12명");
    expect(s).toContain("2026년 12월 31일");
    expect(s).not.toContain("판정 결과");
  });
  it("판정 완료", () => {
    const s = buildQuestionDescription({ mean: 0.8, forecasterCount: 3, closeAt, outcome: false, resolved: true });
    expect(s).toContain("판정 결과: NO");
    expect(s).toContain("최종 평균 예측 80%");
  });
  it("예측 없음", () => {
    expect(buildQuestionDescription({ mean: null, forecasterCount: 0, closeAt, outcome: null, resolved: false }))
      .toContain("아직 집계된 예측이 없습니다");
  });
});
