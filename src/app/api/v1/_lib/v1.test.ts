import { describe, expect, it } from "vitest";
import { parseBearer } from "./bearer";
import { downsample } from "./downsample";
import { csvEscape, exportHeaderLine, exportRowToCsv } from "./csv";

describe("parseBearer", () => {
  it("정상 토큰", () => expect(parseBearer("Bearer fk_abc123")).toBe("fk_abc123"));
  it("스킴 대소문자 무시·공백 허용", () => expect(parseBearer("  bearer   tok  ")).toBe("tok"));
  it("없음·다른 스킴·값 없음·공백 포함은 null", () => {
    expect(parseBearer(null)).toBeNull();
    expect(parseBearer("")).toBeNull();
    expect(parseBearer("Basic abc")).toBeNull();
    expect(parseBearer("Bearer")).toBeNull();
    expect(parseBearer("Bearer a b")).toBeNull();
    expect(parseBearer("fk_abc")).toBeNull();
  });
  it("너무 긴 값은 null", () => expect(parseBearer("Bearer " + "x".repeat(300))).toBeNull());
});

const pt = (iso: string, mean: number) => ({ t: new Date(iso), mean });
describe("downsample", () => {
  const pts = [
    pt("2026-12-01T10:05:00Z", 0.1), pt("2026-12-01T10:50:00Z", 0.2),
    pt("2026-12-01T11:10:00Z", 0.3), pt("2026-12-02T00:00:00Z", 0.4), pt("2026-12-02T09:00:00Z", 0.5),
  ];
  it("raw 는 그대로", () => expect(downsample(pts, "raw")).toEqual(pts));
  it("hour: 구간 마지막 값", () => expect(downsample(pts, "hour").map((p) => p.mean)).toEqual([0.2, 0.3, 0.4, 0.5]));
  it("day: 일 단위(UTC) 마지막 값", () => expect(downsample(pts, "day").map((p) => p.mean)).toEqual([0.3, 0.5]));
  it("빈 배열", () => expect(downsample([], "day")).toEqual([]));
});

describe("CSV", () => {
  it("escape: 쉼표·따옴표·줄바꿈", () => {
    expect(csvEscape('a,"b"')).toBe('"a,""b"""');
    expect(csvEscape("x\ny")).toBe('"x\ny"');
    expect(csvEscape("plain")).toBe("plain");
  });
  it("수식 접두 무력화", () => {
    expect(csvEscape("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvEscape("@x")).toBe("'@x");
  });
  const base = { slug: "s1", title: "제목, 테스트", category: "us_china", closeAt: new Date("2026-12-01T00:00:00Z"), resolvedAt: new Date("2026-12-02T00:00:00Z") };
  it("행 직렬화와 브라이어", () => {
    expect(exportRowToCsv({ ...base, outcome: true, closingMean: 0.8, closingElite: 0.9 }))
      .toBe('s1,"제목, 테스트",us_china,2026-12-01T00:00:00.000Z,2026-12-02T00:00:00.000Z,yes,0.8,0.9,0.04,0.01\r\n');
  });
  it("정예·집계 없음은 빈 칸", () => {
    expect(exportRowToCsv({ ...base, outcome: false, closingMean: 0.3, closingElite: null }))
      .toBe('s1,"제목, 테스트",us_china,2026-12-01T00:00:00.000Z,2026-12-02T00:00:00.000Z,no,0.3,,0.09,\r\n');
    expect(exportRowToCsv({ ...base, resolvedAt: null, outcome: false, closingMean: null, closingElite: null }).endsWith(",no,,,,\r\n")).toBe(true);
  });
  it("헤더 열 수 = 행 열 수", () => {
    expect(exportHeaderLine().trim().split(",")).toHaveLength(10);
  });
});
