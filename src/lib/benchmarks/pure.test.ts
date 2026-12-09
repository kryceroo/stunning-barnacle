import { describe, expect, it } from "vitest";
import { validateBenchmarkInput } from "./pure";

const ok = { source: "Polymarket", probability: 0.4, observedAt: new Date("2026-12-01T00:00:00Z") };
describe("validateBenchmarkInput", () => {
  it("정상", () => expect(validateBenchmarkInput({ ...ok, url: "https://polymarket.com/x" })).toBeNull());
  it("경계 0, 1 허용", () => {
    expect(validateBenchmarkInput({ ...ok, probability: 0 })).toBeNull();
    expect(validateBenchmarkInput({ ...ok, probability: 1 })).toBeNull();
  });
  it("확률 범위·NaN", () => {
    expect(validateBenchmarkInput({ ...ok, probability: 1.01 })).not.toBeNull();
    expect(validateBenchmarkInput({ ...ok, probability: -0.1 })).not.toBeNull();
    expect(validateBenchmarkInput({ ...ok, probability: NaN })).not.toBeNull();
  });
  it("출처 1~40자", () => {
    expect(validateBenchmarkInput({ ...ok, source: "  " })).not.toBeNull();
    expect(validateBenchmarkInput({ ...ok, source: "a".repeat(41) })).not.toBeNull();
    expect(validateBenchmarkInput({ ...ok, source: "a".repeat(40) })).toBeNull();
  });
  it("URL 은 http(s)만", () => {
    expect(validateBenchmarkInput({ ...ok, url: "javascript:alert(1)" })).not.toBeNull();
    expect(validateBenchmarkInput({ ...ok, url: "ftp://x.com" })).not.toBeNull();
    expect(validateBenchmarkInput({ ...ok, url: "not a url" })).not.toBeNull();
    expect(validateBenchmarkInput({ ...ok, url: "http://x.com" })).toBeNull();
  });
  it("관측 시각 잘못됨", () => expect(validateBenchmarkInput({ ...ok, observedAt: new Date("x") })).not.toBeNull());
});
