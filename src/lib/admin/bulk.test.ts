import { describe, expect, it } from "vitest";
import { checkQuestionCompliance } from "@/lib/compliance";
import { parseBulkCsv, parseCsvRecords, validateRowsLocal, QUESTION_TEMPLATES, CSV_HEADER, type BulkRow } from "./bulk-logic";

const H = CSV_HEADER;
const line = (o: Partial<Record<string, string>> = {}) => [
  o.title ?? "연준은 2027-03-31까지 기준금리를 인하할까?", o.category ?? "rates_tariffs", o.description ?? "",
  o.criteria ?? "연준이 공식 발표로 기준금리를 인하하면 YES 로 판정한다.", o.source ?? "연준 보도자료",
  o.open ?? "2027-01-05 09:00", o.close ?? "2027-03-30 23:00", o.resolve ?? "2027-04-02 12:00",
].map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",");

const row = (o: Partial<BulkRow> = {}): BulkRow => ({
  title: "미·중 정상회담이 2027-06-30까지 개최될까?", category: "us_china", description: "",
  resolutionCriteria: "2027-06-30까지 양국 정상이 직접 만나 공식 확인되면 YES 로 판정한다.", resolutionSource: "양국 정부 발표",
  openAt: "2027-01-05 09:00", closeAt: "2027-06-29 23:00", resolveBy: "2027-07-03 12:00", ...o,
});

describe("parseCsvRecords", () => {
  it("따옴표 안 쉼표·줄바꿈·이중따옴표", () => {
    expect(parseCsvRecords('a,"b,c","d\ne","f""g"\n1,2,3,4')).toEqual([["a", "b,c", "d\ne", 'f"g'], ["1", "2", "3", "4"]]);
  });
  it("CRLF·BOM·빈 줄", () => {
    expect(parseCsvRecords("﻿a,b\r\n\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("닫히지 않은 따옴표는 오류", () => {
    expect(() => parseCsvRecords('a,"b')).toThrow();
  });
});

describe("parseBulkCsv", () => {
  it("정상 + 한글 라벨 + 헤더 순서·대소문자 무관", () => {
    const hdr = "Resolve_By,OPEN_AT,Close_At,Title,Category,Resolution_Source,Resolution_Criteria";
    const r = parseBulkCsv(`${hdr}\n2027-04-02 12:00,2027-01-05 09:00,2027-03-30 23:00,제목입니다 하나,미·중 관계,출처,판정 기준 문장입니다`);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ category: "us_china", title: "제목입니다 하나", openAt: "2027-01-05 09:00", description: "" });
  });
  it("키로 category", () => {
    expect(parseBulkCsv(`${H}\n${line()}`).rows[0].category).toBe("rates_tariffs");
  });
  it("BOM + 따옴표 안 줄바꿈 설명", () => {
    const r = parseBulkCsv(`﻿${H}\r\n${line({ description: "첫줄\n둘째줄, 쉼표" })}\r\n`);
    expect(r.errors).toEqual([]);
    expect(r.rows[0].description).toBe("첫줄\n둘째줄, 쉼표");
  });
  it("잘못된 category 는 행 번호와 함께 오류", () => {
    const r = parseBulkCsv(`${H}\n${line()}\n${line({ category: "우주" })}`);
    expect(r.rows).toHaveLength(1);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].row).toBe(2);
  });
  it("필수 헤더 누락", () => {
    const r = parseBulkCsv("title,category\na,us_china");
    expect(r.errors[0].row).toBe(0);
    expect(r.errors[0].message).toContain("resolution_criteria");
  });
  it("101행은 오류, 100행은 통과", () => {
    const mk = (n: number) => `${H}\n${Array.from({ length: n }, (_, i) => line({ title: `질문 번호 ${i} 입니다` })).join("\n")}`;
    expect(parseBulkCsv(mk(100)).errors).toEqual([]);
    const r = parseBulkCsv(mk(101));
    expect(r.errors.some((e) => e.row === 101)).toBe(true);
    expect(r.rows).toHaveLength(100);
  });
  it("빈 CSV·헤더만", () => {
    expect(parseBulkCsv("").errors).toHaveLength(1);
    expect(parseBulkCsv(H).errors).toHaveLength(1);
  });
  it("열이 너무 많으면 행 오류", () => {
    const r = parseBulkCsv(`${H}\n${line()},extra`);
    expect(r.errors[0].row).toBe(1);
  });
});

describe("템플릿", () => {
  const sample: Record<string, string> = {
    기관: "연준", 날짜: "2027-03-31", 방향: "인하", "당사국 A": "미국", "당사국 B": "중국", "회담 종류": "정상회담",
    "발표 주체": "미국 상무부", 대상: "반도체", "조치 종류": "관세", 국가: "프랑스", "선거 종류": "대통령 선거",
    "후보 또는 정당": "A 후보", "결과 조건": "1위", 지표: "미국 소비자물가지수", 기준값: "3%",
  };
  const fill = (s: string) => s.replace(/\{([^}]+)\}/g, (_, k) => sample[k] ?? "X");
  it("5개 이상, 키 유일", () => {
    expect(QUESTION_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    expect(new Set(QUESTION_TEMPLATES.map((t) => t.key)).size).toBe(QUESTION_TEMPLATES.length);
  });
  it.each(QUESTION_TEMPLATES.map((t) => [t.key, t] as const))("%s: 자리표시자 포함, 채우면 준법 통과", (_k, t) => {
    expect(t.titlePattern).toMatch(/\{[^}]+\}/);
    expect(t.criteriaPattern).toMatch(/\{[^}]+\}/);
    expect(t.sourceHint.length).toBeGreaterThan(2);
    const filled = checkQuestionCompliance({ title: fill(t.titlePattern), description: "", resolutionCriteria: fill(t.criteriaPattern) });
    expect(filled.issues).toEqual([]);
    if (t.key !== "foreign-election") {
      expect(checkQuestionCompliance({ title: t.titlePattern, description: "", resolutionCriteria: t.criteriaPattern }).issues).toEqual([]);
    }
  });
  it("선거 템플릿은 국가명을 요구하고 국가 없는 국내 선거 문구는 차단", () => {
    const t = QUESTION_TEMPLATES.find((x) => x.key === "foreign-election")!;
    expect(t.titlePattern).toContain("{국가}");
    expect(checkQuestionCompliance({ title: "대통령 선거에서 A 후보가 1위를 할까?", description: "", resolutionCriteria: "" }).ok).toBe(false);
  });
});

describe("validateRowsLocal", () => {
  const one = (o: Partial<BulkRow>) => validateRowsLocal([row(o)])[0];
  const errs = (o: Partial<BulkRow>) => { const r = one(o); return r.ok ? [] : r.errors.join("|"); };
  it("정상", () => expect(one({}).ok).toBe(true));
  it("openAt >= closeAt", () => expect(errs({ openAt: "2027-06-29 23:00" })).toContain("시작"));
  it("closeAt 이 openAt 보다 빠름", () => expect(errs({ closeAt: "2027-01-01 00:00" })).toContain("시작"));
  it("resolveBy < closeAt", () => expect(errs({ resolveBy: "2027-06-01 00:00" })).toContain("판정 예정일"));
  it("closeAt == resolveBy 허용", () => expect(one({ resolveBy: "2027-06-29 23:00" }).ok).toBe(true));
  it("날짜 형식 오류", () => expect(errs({ openAt: "내일" })).toContain("open_at"));
  it("없는 날짜(2월 30일)", () => expect(errs({ closeAt: "2027-02-30 10:00" })).toContain("close_at"));
  it("제목 너무 짧음", () => expect(errs({ title: "짧다" })).toContain("제목"));
  it("판정 기준 부족", () => expect(errs({ resolutionCriteria: "예" })).toContain("판정 기준"));
  it("출처 누락", () => expect(errs({ resolutionSource: "" })).toContain("판정 출처"));
  it("금칙어", () => expect(errs({ title: "미국 금리 베팅 질문입니다" })).toContain("준법"));
  it("국내 선거", () => expect(errs({ title: "다음 대선에서 여당 후보가 이길까?" })).toContain("준법"));
  it("해외 선거는 통과", () => expect(one({ title: "프랑스 대통령 선거에서 A 후보가 1위를 할까?" }).ok).toBe(true));
  it("개인 혐의", () => expect(errs({ title: "특정 정치인이 구속될까?" })).toContain("준법"));
  it("준법: 판정 기준·설명에서도 검사", () => {
    expect(errs({ description: "총선 결과 예측" })).toContain("준법");
  });
  it("같은 CSV 안 제목 중복(공백·문장부호 무시)", () => {
    const r = validateRowsLocal([row(), row({ title: "미중 정상회담이 2027-06-30까지 개최될까" })]);
    expect(r[0].ok).toBe(true);
    expect(r[1].ok).toBe(false);
    if (!r[1].ok) expect(r[1].errors.join()).toContain("1행");
  });
  it("행 번호는 1부터", () => {
    const r = validateRowsLocal([row(), row({ title: "다른 제목의 질문입니다 둘" })]);
    expect(r.map((x) => x.row)).toEqual([1, 2]);
  });
});
