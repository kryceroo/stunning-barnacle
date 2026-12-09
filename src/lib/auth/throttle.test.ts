import { describe, expect, it } from "vitest";
import { isLoginBlocked, MAX_FAILS_PER_EMAIL, MAX_FAILS_PER_IP } from "./throttle-logic";

describe("isLoginBlocked", () => {
  it("한도 미만이면 허용", () => expect(isLoginBlocked(MAX_FAILS_PER_EMAIL - 1, MAX_FAILS_PER_IP - 1)).toBe(false));
  it("이메일 실패 5회면 차단", () => expect(isLoginBlocked(MAX_FAILS_PER_EMAIL, 0)).toBe(true));
  it("IP 실패 20회면 차단", () => expect(isLoginBlocked(0, MAX_FAILS_PER_IP)).toBe(true));
});
