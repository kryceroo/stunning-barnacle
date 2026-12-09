import { describe, expect, it } from "vitest";
import {
  currentMonthKst, formatBrier, formatChange, formatDateKst, formatDateTimeKst, formatPercent, toPercent,
} from "./format";

describe("format", () => {
  it("toPercent 반올림", () => {
    expect(toPercent(0.634)).toBe(63);
    expect(toPercent(0.005)).toBe(1);
    expect(formatPercent(null)).toBe("–");
    expect(formatPercent(0.5)).toBe("50%");
  });
  it("formatChange", () => {
    expect(formatChange(0.034)).toEqual({ text: "▲ 3%p", dir: "up" });
    expect(formatChange(-0.12)).toEqual({ text: "▼ 12%p", dir: "down" });
    expect(formatChange(0.001).dir).toBe("flat");
    expect(formatChange(null).text).toBe("–");
  });
  it("KST 날짜", () => {
    expect(formatDateKst(new Date("2027-03-31T00:00:00+09:00"))).toBe("2027. 3. 31.");
    // UTC 로는 3/30 이지만 KST 로는 3/31
    expect(formatDateKst(new Date("2027-03-30T16:00:00Z"))).toBe("2027. 3. 31.");
    expect(formatDateTimeKst(new Date("2027-03-30T16:05:00Z"))).toBe("2027. 3. 31. 01:05");
  });
  it("월 경계 KST", () => {
    expect(currentMonthKst(new Date("2026-12-31T15:30:00Z"))).toBe("2027-01");
    expect(currentMonthKst(new Date("2026-12-09T00:00:00Z"))).toBe("2026-12");
  });
  it("브라이어 3자리", () => {
    expect(formatBrier(0.25)).toBe("0.250");
    expect(formatBrier(null)).toBe("–");
  });
});
