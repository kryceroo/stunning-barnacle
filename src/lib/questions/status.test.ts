import { describe, expect, it } from "vitest";
import { effectiveStatus } from "./status";

describe("effectiveStatus", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  it("open 이고 마감이 지났으면 closed", () => {
    expect(effectiveStatus("open", new Date("2025-12-31T23:59:59Z"), now)).toBe("closed");
    expect(effectiveStatus("open", now, now)).toBe("closed");
  });
  it("마감 전 open 과 다른 상태는 그대로", () => {
    expect(effectiveStatus("open", new Date("2026-01-01T00:00:01Z"), now)).toBe("open");
    expect(effectiveStatus("resolved", new Date("2020-01-01Z"), now)).toBe("resolved");
    expect(effectiveStatus("draft", new Date("2020-01-01Z"), now)).toBe("draft");
  });
});
