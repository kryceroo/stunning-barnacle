import { describe, expect, it } from "vitest";
import { historyToCsv, publicAggregate, publicQuestionDetail } from "./serialize";
import type { Question } from "@/db/schema";

describe("historyToCsv", () => {
  it("헤더 + 행, elite null 은 빈 칸", () => {
    const csv = historyToCsv([
      { t: new Date("2026-12-01T00:00:00Z"), mean: 0.5, elite: 0.6, forecasterCount: 10 },
      { t: new Date("2026-12-02T00:00:00Z"), mean: 0.55, elite: null, forecasterCount: 12 },
    ]);
    expect(csv).toBe(
      "timestamp,mean,elite,forecaster_count\r\n" +
      "2026-12-01T00:00:00.000Z,0.5,0.6,10\r\n" +
      "2026-12-02T00:00:00.000Z,0.55,,12\r\n",
    );
  });
  it("빈 배열이면 헤더만", () => {
    expect(historyToCsv([])).toBe("timestamp,mean,elite,forecaster_count\r\n");
  });
});

describe("public serializers", () => {
  it("집계: 퍼센트 환산, null 처리", () => {
    expect(publicAggregate(null)).toBeNull();
    const a = publicAggregate({ mean: 0.456, elite: null, forecasterCount: 3, updatedAt: new Date(0) });
    expect(a?.meanPercent).toBe(45.6);
    expect(a?.elitePercent).toBeNull();
  });
  it("질문 상세에 작성자·식별 필드가 없다", () => {
    const q = {
      id: "x", slug: "s", title: "t", description: "", category: "us_china", resolutionCriteria: "c",
      resolutionSource: "r", status: "open", openAt: new Date(0), closeAt: new Date(0), resolveBy: new Date(0),
      outcome: null, resolvedAt: null, resolutionNote: null, createdBy: "user-1", createdAt: new Date(0),
    } as Question;
    const json = JSON.stringify(publicQuestionDetail(q));
    expect(json).not.toContain("user-1");
    expect(json).not.toContain("createdBy");
    expect(json).not.toContain('"id"');
  });
});
