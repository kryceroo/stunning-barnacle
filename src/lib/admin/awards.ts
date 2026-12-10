import "server-only";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { abuseFlags, prizeAwards, seasons, users } from "@/db/schema";
import { getLeaderboard } from "@/lib/scoring";
import { canClaimPrize } from "@/lib/policy/age";
import { assignPrizes, calcWithholding } from "./awards-logic";

export { calcWithholding } from "./awards-logic";

export type Season = typeof seasons.$inferSelect;

export async function listSeasons(): Promise<Season[]> {
  return db.select().from(seasons).orderBy(desc(seasons.startsAt));
}

export async function createSeason(input: {
  name: string; startsAt: Date; endsAt: Date; prizeBudgetKrw: number; sponsor: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 60) return { ok: false, message: "시즌 이름은 2~60자" };
  if (!(input.startsAt.getTime() < input.endsAt.getTime())) return { ok: false, message: "시즌 시작은 종료보다 빨라야 합니다" };
  if (!Number.isInteger(input.prizeBudgetKrw) || input.prizeBudgetKrw < 0) return { ok: false, message: "예산은 0 이상의 정수(원)" };
  const dup = await db.select({ id: seasons.id }).from(seasons).where(eq(seasons.name, name)).limit(1);
  if (dup.length) return { ok: false, message: "같은 이름의 시즌이 있습니다" };
  const [row] = await db.insert(seasons).values({
    name, startsAt: input.startsAt, endsAt: input.endsAt,
    prizeBudgetKrw: input.prizeBudgetKrw, sponsor: input.sponsor?.trim() || null,
  }).returning({ id: seasons.id });
  return { ok: true, id: row.id };
}

export type AwardResult =
  | { ok: true; created: number; skippedExcluded: number }
  | { ok: false; message: string };

/**
 * 시즌 종료 후 상위자에게 경품 산정. 추첨 없음 — 시즌 브라이어 순위대로 prizeTable[0], [1], ... 배정.
 * 차단된 사용자와 open/confirmed 어뷰징 플래그 사용자는 건너뛰고 다음 순위로 내려간다.
 * 멱등: pending 상태 산정만 지우고 다시 계산, verified/paid/void 는 보존하고 그 사용자는 재배정 안 함.
 * 저장되는 rank 는 제외 후 실제 경품 순위(1부터).
 */
export async function computeSeasonAwards(seasonId: string, prizeTable: number[]): Promise<AwardResult> {
  if (!prizeTable.length || prizeTable.some((n) => !Number.isInteger(n) || n <= 0))
    return { ok: false, message: "상금표는 양의 정수(원) 목록이어야 합니다" };
  const [season] = await db.select().from(seasons).where(eq(seasons.id, seasonId)).limit(1);
  if (!season) return { ok: false, message: "시즌을 찾을 수 없습니다" };
  if (season.endsAt.getTime() > Date.now()) return { ok: false, message: "시즌이 아직 끝나지 않았습니다" };
  const total = prizeTable.reduce((a, b) => a + b, 0);
  if (total > season.prizeBudgetKrw) return { ok: false, message: `상금 합계(${total.toLocaleString("ko-KR")}원)가 시즌 예산을 넘습니다` };

  const board = await getLeaderboard({ period: "season", seasonId, limit: 1000 });
  const ids = board.map((r) => r.userId);
  const excluded = new Set<string>();
  if (ids.length) {
    const banned = await db.select({ id: users.id }).from(users).where(and(inArray(users.id, ids), eq(users.banned, true)));
    banned.forEach((b) => excluded.add(b.id));
    const flagged = await db.select({ id: abuseFlags.userId }).from(abuseFlags)
      .where(and(inArray(abuseFlags.userId, ids), ne(abuseFlags.status, "dismissed")));
    flagged.forEach((f) => excluded.add(f.id));
  }

  return db.transaction(async (tx) => {
    await tx.delete(prizeAwards).where(and(eq(prizeAwards.seasonId, seasonId), eq(prizeAwards.status, "pending")));
    const kept = await tx.select({ userId: prizeAwards.userId }).from(prizeAwards).where(eq(prizeAwards.seasonId, seasonId));
    const keptIds = new Set(kept.map((k) => k.userId));
    const picks = assignPrizes(board, prizeTable, excluded);
    const rows = picks.filter((p) => !keptIds.has(p.row.userId)).map((p) => ({
      seasonId, userId: p.row.userId, rank: p.rank, amountKrw: p.amountKrw,
      withholdingKrw: calcWithholding(p.amountKrw).withholdingKrw,
    }));
    if (rows.length) await tx.insert(prizeAwards).values(rows).onConflictDoNothing();
    return { ok: true as const, created: rows.length, skippedExcluded: board.filter((r) => excluded.has(r.userId)).length };
  });
}

export type AwardRow = {
  id: string; userId: string; displayName: string; email: string; rank: number; amountKrw: number;
  withholdingKrw: number; status: "pending" | "verified" | "paid" | "void"; identityVerified: boolean;
};

export async function listAwards(seasonId: string): Promise<AwardRow[]> {
  const rows = await db.select({
    id: prizeAwards.id, userId: prizeAwards.userId, displayName: users.displayName, email: users.email,
    rank: prizeAwards.rank, amountKrw: prizeAwards.amountKrw, withholdingKrw: prizeAwards.withholdingKrw,
    status: prizeAwards.status, verifiedAt: users.identityVerifiedAt,
  }).from(prizeAwards).innerJoin(users, eq(users.id, prizeAwards.userId))
    .where(eq(prizeAwards.seasonId, seasonId)).orderBy(prizeAwards.rank);
  return rows.map(({ verifiedAt, ...r }) => ({ ...r, identityVerified: !!verifiedAt }));
}

/** verified/paid 는 canClaimPrize(만 19세+ 본인인증)를 통과한 수상자만, 차단 사용자는 지급 불가 */
export async function markAwardStatus(
  awardId: string, status: "pending" | "verified" | "paid" | "void",
): Promise<{ ok: true } | { ok: false; message: string }> {
  const [a] = await db.select({
    id: prizeAwards.id, verifiedAt: users.identityVerifiedAt, banned: users.banned, birthYear: users.birthYear,
  }).from(prizeAwards).innerJoin(users, eq(users.id, prizeAwards.userId)).where(eq(prizeAwards.id, awardId)).limit(1);
  if (!a) return { ok: false, message: "경품을 찾을 수 없습니다" };
  if (status === "verified" || status === "paid") {
    const c = canClaimPrize({ birthYear: a.birthYear, identityVerifiedAt: a.verifiedAt });
    if (!c.ok) return { ok: false, message: c.reason };
  }
  if (status === "paid" && a.banned) return { ok: false, message: "차단된 사용자에게는 지급할 수 없습니다" };
  await db.update(prizeAwards).set({ status }).where(eq(prizeAwards.id, awardId));
  return { ok: true };
}
