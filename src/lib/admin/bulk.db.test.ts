import { afterAll, describe, expect, it } from "vitest";
import { inArray, like } from "drizzle-orm";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast_test";
const { db } = await import("@/db");
const { questions } = await import("@/db/schema");
const { createBulkDrafts, validateBulk } = await import("./bulk");

const tag = crypto.randomUUID().slice(0, 6);
const row = (n: number, o: Record<string, string> = {}) => ({
  title: `e2e-bulk-${tag}-${n} 정상회담이 개최될까?`, category: "us_china" as const, description: "",
  resolutionCriteria: "공식 발표로 회담 개최가 확인되면 YES 로 판정한다.", resolutionSource: "공식 발표",
  openAt: "2027-01-05 09:00", closeAt: "2027-06-29 23:00", resolveBy: "2027-07-03 12:00", ...o,
});
const made: string[] = [];
afterAll(async () => {
  if (made.length) await db.delete(questions).where(inArray(questions.id, made));
  await db.delete(questions).where(like(questions.title, `e2e-bulk-${tag}%`));
});

describe("createBulkDrafts (DB)", () => {
  it("전부 통과하면 draft 로 모두 생성", async () => {
    const r = await createBulkDrafts([row(1), row(2), row(3)], undefined as unknown as string);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    made.push(...r.ids);
    expect(r.ids).toHaveLength(3);
    const rows = await db.select().from(questions).where(inArray(questions.id, r.ids));
    expect(rows.every((q) => q.status === "draft")).toBe(true);
    expect(new Set(rows.map((q) => q.slug)).size).toBe(3);
  });
  it("한 행이라도 실패하면 0건 생성", async () => {
    const r = await createBulkDrafts([row(211), row(212), row(213, { closeAt: "2026-01-01 00:00" })], undefined as unknown as string);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.results.filter((x) => !x.ok).map((x) => x.row)).toEqual([3]);
    const left = await db.select({ id: questions.id }).from(questions).where(like(questions.title, `e2e-bulk-${tag}-21%`));
    expect(left).toHaveLength(0);
  });
  it("트랜잭션 중간(DB) 실패도 전체 롤백", async () => {
    // 제목 길이 120 이하 검증을 통과하지만 slug 충돌은 재시도로 해결됨 → 존재하지 않는 adminId 로 FK 위반 유도
    const r = await createBulkDrafts([row(221), row(222)], "00000000-0000-4000-8000-000000000000");
    expect(r.ok).toBe(false);
    const left = await db.select({ id: questions.id }).from(questions).where(like(questions.title, `e2e-bulk-${tag}-22%`));
    expect(left).toHaveLength(0);
  });
  it("같은 제목 기존 질문과 slug 충돌 없이 생성", async () => {
    const a = await createBulkDrafts([row(31)], undefined as unknown as string);
    const b = await createBulkDrafts([row(31)], undefined as unknown as string);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok) made.push(...a.ids);
    if (b.ok) made.push(...b.ids);
  });
  it("validateBulk: 유사도 경고(차단 아님)", async () => {
    const hit = { id: "x", slug: "x", title: "기존 질문", status: "open", score: 0.8 };
    const r = await validateBulk([row(41)], { similar: async () => [hit, { ...hit, score: 0.6 }] });
    expect(r[0].ok).toBe(true);
    if (r[0].ok) expect(r[0].warnings).toHaveLength(1);
  });
  it("validateBulk: 검사 모듈 오류 시 건너뜀 경고", async () => {
    const r = await validateBulk([row(51)], { similar: async () => { throw new Error("x"); } });
    expect(r[0].ok && r[0].warnings[0]).toContain("건너뛰");
  });
});
