import { afterAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";

vi.mock("server-only", () => ({}));

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast_test";
const { db } = await import("@/db");
const { users, seasons, prizeAwards, abuseFlags } = await import("@/db/schema");
const { listMembers, setMembership } = await import("./members");
const { markAwardStatus } = await import("./awards");
const { isExcludedFromLeague } = await import("./abuse");

const tag = crypto.randomUUID().slice(0, 6);
const userIds: string[] = [];
let seasonId: string | undefined;
async function mk(n: string, o: Partial<typeof users.$inferInsert> = {}) {
  const [u] = await db.insert(users).values({
    email: `mem-${tag}-${n}@test.local`, passwordHash: "x", displayName: `mem${tag}${n}`, ...o,
  }).returning({ id: users.id });
  userIds.push(u.id);
  return u.id;
}
afterAll(async () => {
  if (seasonId) await db.delete(seasons).where(eq(seasons.id, seasonId)); // prize_awards cascade 가정
  if (userIds.length) {
    await db.delete(prizeAwards).where(inArray(prizeAwards.userId, userIds));
    await db.delete(abuseFlags).where(inArray(abuseFlags.userId, userIds));
    await db.delete(users).where(inArray(users.id, userIds));
  }
});

describe("회원 관리 (DB)", () => {
  it("검색 + 유료 지정 자격 검사", async () => {
    const ok = await mk("ok", { birthYear: 1990, identityVerifiedAt: new Date() });
    const noId = await mk("noid", { birthYear: 1990 });
    const minor = await mk("minor", { birthYear: 2012, identityVerifiedAt: new Date() });
    const found = await listMembers(`mem-${tag}`);
    expect(found.map((m) => m.id).sort()).toEqual([ok, noId, minor].sort());
    expect((await listMembers(`MEM${tag}OK`)).map((m) => m.id)).toEqual([ok]);
    expect((await setMembership(noId, "plus")).ok).toBe(false);
    expect((await setMembership(minor, "plus")).ok).toBe(false);
    expect((await setMembership(ok, "plus")).ok).toBe(true);
    const [row] = await db.select().from(users).where(eq(users.id, ok));
    expect(row.membership).toBe("plus");
    expect(row.membershipSince).not.toBeNull();
    expect((await setMembership(ok, "free")).ok).toBe(true);
    const [back] = await db.select().from(users).where(eq(users.id, ok));
    expect(back.membership).toBe("free");
    expect(back.membershipSince).toBeNull();
  });

  it("markAwardStatus 는 canClaimPrize 를 강제", async () => {
    const [s] = await db.insert(seasons).values({
      name: `s-${tag}`, startsAt: new Date("2026-01-01"), endsAt: new Date("2026-02-01"), prizeBudgetKrw: 100000,
    }).returning({ id: seasons.id });
    seasonId = s.id;
    const adult = await mk("a1", { birthYear: 1990, identityVerifiedAt: new Date() });
    const minor = await mk("a2", { birthYear: 2010, identityVerifiedAt: new Date() });
    const noBirth = await mk("a3", { identityVerifiedAt: new Date() });
    const mkAward = async (userId: string, rank: number) => {
      const [a] = await db.insert(prizeAwards).values({ seasonId: s.id, userId, rank, amountKrw: 10000, withholdingKrw: 0 }).returning({ id: prizeAwards.id });
      return a.id;
    };
    const [aa, am, an] = [await mkAward(adult, 1), await mkAward(minor, 2), await mkAward(noBirth, 3)];
    expect((await markAwardStatus(aa, "paid")).ok).toBe(true);
    const r1 = await markAwardStatus(am, "verified");
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.message).toContain("만 19세");
    expect((await markAwardStatus(am, "paid")).ok).toBe(false);
    expect((await markAwardStatus(an, "verified")).ok).toBe(false);
    expect((await markAwardStatus(am, "void")).ok).toBe(true);
  });

  it("isExcludedFromLeague: 차단/플래그(비기각)", async () => {
    const clean = await mk("c1");
    const banned = await mk("c2", { banned: true });
    const flagged = await mk("c3");
    const dismissed = await mk("c4");
    await db.insert(abuseFlags).values([
      { userId: flagged, reason: "signup_burst", details: {} },
      { userId: dismissed, reason: "signup_burst", details: {}, status: "dismissed" },
    ]);
    expect(await isExcludedFromLeague(clean)).toBe(false);
    expect(await isExcludedFromLeague(banned)).toBe(true);
    expect(await isExcludedFromLeague(flagged)).toBe(true);
    expect(await isExcludedFromLeague(dismissed)).toBe(false);
  });
});
