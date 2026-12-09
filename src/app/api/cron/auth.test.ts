import { describe, expect, it } from "vitest";
import { checkCronAuth } from "./auth";

describe("checkCronAuth", () => {
  it("비밀값 미설정이면 not_configured", () => {
    expect(checkCronAuth("Bearer x", undefined)).toBe("not_configured");
    expect(checkCronAuth("Bearer x", "")).toBe("not_configured");
  });
  it("일치하면 ok", () => expect(checkCronAuth("Bearer s3cret", "s3cret")).toBe("ok"));
  it("헤더 없음·형식 오류·불일치·길이 다름은 unauthorized", () => {
    expect(checkCronAuth(null, "s3cret")).toBe("unauthorized");
    expect(checkCronAuth("s3cret", "s3cret")).toBe("unauthorized");
    expect(checkCronAuth("Basic s3cret", "s3cret")).toBe("unauthorized");
    expect(checkCronAuth("Bearer s3creT", "s3cret")).toBe("unauthorized");
    expect(checkCronAuth("Bearer s3cret2", "s3cret")).toBe("unauthorized");
    expect(checkCronAuth("Bearer s3", "s3cret")).toBe("unauthorized");
  });
});
