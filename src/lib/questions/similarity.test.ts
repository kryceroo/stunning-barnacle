import { describe, expect, it } from "vitest";
import { normalizeTitle, similarity } from "./similarity";

const A = "미국 연준이 2027년 1분기 FOMC에서 기준금리를 인하할까?";

describe("similarity", () => {
  it("같은 제목은 1", () => expect(similarity(A, A)).toBe(1));
  it("빈 문자열은 0", () => { expect(similarity("", A)).toBe(0); expect(similarity("?!", "??")).toBe(0); });
  it("표현만 조금 다른 같은 질문은 높다", () => {
    expect(similarity(A, "연준이 2027년 1분기 금리를 인하할까?")).toBeGreaterThanOrEqual(0.5);
  });
  it("다른 나라·다른 방향 질문은 낮다", () => {
    expect(similarity(A, "일본은행이 2027년 1분기 정책금리를 인상할까?")).toBeLessThan(0.5);
  });
  it("연도만 다르면 점수가 크게 낮아진다", () => {
    const a = "연준이 2026년 기준금리를 인하할까?";
    const b = "연준이 2027년 기준금리를 인하할까?";
    expect(similarity(a, a.replace("2026", "2026"))).toBe(1);
    expect(similarity(a, b)).toBeLessThan(0.5);
    expect(similarity(a, b)).toBeLessThan(similarity(a, "연준이 2026년 기준금리를 인하할까요?"));
  });
  it("대칭이다", () => {
    const b = "연준이 2027년 1분기 금리를 인하할까?";
    expect(similarity(A, b)).toBeCloseTo(similarity(b, A), 10);
  });
  it("조사·공백·문장부호 차이는 무시", () => {
    expect(similarity("러시아가 우크라이나와 휴전 합의에 서명할까?", "러시아 우크라이나 휴전 합의에 서명할까")).toBeGreaterThan(0.9);
  });
  it("전혀 무관한 질문은 매우 낮다", () => {
    expect(similarity("북한이 2027년에 핵실험을 할까?", "미국이 중국산 전기차 관세를 인상할까?")).toBeLessThan(0.2);
  });
  it("분기·수치가 다르면 감점", () => {
    const q1 = "ECB가 2027년 1분기에 금리를 인하할까?";
    const q2 = "ECB가 2027년 3분기에 금리를 인하할까?";
    expect(similarity(q1, q2)).toBeLessThan(similarity(q1, q1));
    expect(similarity(q1, q2)).toBeLessThan(0.9);
    expect(similarity("연준이 금리를 25bp 인하할까?", "연준이 금리를 50bp 인하할까?")).toBeLessThan(
      similarity("연준이 금리를 25bp 인하할까?", "연준이 금리를 25bp 인하할까요?"));
  });
  it("영문·대소문자", () => {
    expect(similarity("FOMC 금리 인하 여부", "fomc 금리 인하 여부")).toBe(1);
  });
  it("normalizeTitle: 조사 제거와 숫자 분리", () => {
    const n = normalizeTitle("연준이 2027년 1분기 금리를 인하할까?");
    expect(n.words).toEqual(["연준", "분기", "금리", "인하"]);
    expect(n.numbers).toEqual(["2027", "1"]);
  });
  it("짧은 단어는 조사 제거로 사라지지 않는다", () => {
    expect(normalizeTitle("국가 이란").words).toEqual(["국가", "이란"]);
  });
  it("정치 질문 중복 탐지", () => {
    expect(similarity("트럼프가 2028년 대선에 출마를 선언할까?", "트럼프는 2028년 대선 출마를 선언할까?")).toBeGreaterThanOrEqual(0.5);
  });
});
