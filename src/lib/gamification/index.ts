/**
 * 게임화 백엔드 계약 — 팀원1 구현 (4차). 규칙 상수·순수 함수는 ./rules (팀장 소유, 수정 금지).
 * 모든 쓰기는 멱등(xp_events unique userId+kind+refId). banned/flagged 사용자는 리그·XP 집계에서 제외.
 * 훅: submitForecast → awardForecastXp, scoreResolvedQuestion → settleQuestionXp(재채점·무효화 시 delete & reinsert),
 *     runTick → 주간 마감(runWeeklyLeagueClose) + 새 주 코호트 배정(ensureLeagueMembership 일괄).
 */
import { and, asc, desc, eq, gte, inArray, lt, ne, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  abuseFlags, CATEGORY_LABELS, forecasts, leagueCohorts, leagueMembers, questionScores, questions,
  userBadges, userProgress, users, xpEvents,
} from "@/db/schema";
import type { Category } from "@/db/schema";
import {
  BADGES, contrarianBadges, EXPERT, isContrarianHit, LEAGUE, leagueMovements, levelFromXp, nextStreak,
  resolvedBadges, settleXp, streakBadges, weekRange, weekStartKst, XP, xpForLevel,
} from "./rules";
import type { BadgeDef } from "./rules";
import { isGuardianRestricted } from "@/lib/policy/age";

export type Progress = {
  userId: string; totalXp: number; level: number; xpToNext: number;
  leagueTier: number; leagueName: string; streakWeeks: number; bestStreakWeeks: number; streakFreezes: number;
};
export type LeagueRow = { userId: string; displayName: string; weeklyXp: number; rank: number; zone: "promote" | "safe" | "demote"; isMe: boolean };
export type LeagueView = { weekStart: string; tier: number; tierName: string; endsAt: Date; cohortId: string | null; rows: LeagueRow[] };
export type PublicProfile = {
  userId: string; displayName: string; joinedAt: Date; progress: Progress;
  badges: (BadgeDef & { earnedAt: Date })[]; resolvedCount: number; meanBrier: number | null;
};

type Exec = typeof db;
const KST_ACTIVE_DAYS = 28;

/** 리그·XP 제외 대상: 차단, 보호자 동의 전/거부(isGuardianRestricted), 어뷰징 플래그(기각 제외) */
async function excludedSet(x: Exec, userIds: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (userIds.length === 0) return out;
  const banned = await x.select({ id: users.id }).from(users).where(and(inArray(users.id, userIds), eq(users.banned, true)));
  banned.forEach((b) => out.add(b.id));
  const restricted = await x.select({ id: users.id }).from(users)
    .where(and(inArray(users.id, userIds), inArray(users.guardianStatus, ["pending", "rejected"])));
  restricted.forEach((r) => out.add(r.id));
  const flagged = await x.select({ id: abuseFlags.userId }).from(abuseFlags)
    .where(and(inArray(abuseFlags.userId, userIds), ne(abuseFlags.status, "dismissed")));
  flagged.forEach((f) => out.add(f.id));
  return out;
}
async function isExcluded(x: Exec, userId: string): Promise<boolean> {
  return (await excludedSet(x, [userId])).has(userId);
}

/** total_xp 를 xp_events 합계로 맞춘다 (user_progress 행이 없으면 생성) */
async function syncTotalXp(x: Exec, userId: string): Promise<void> {
  const [r] = await x.select({ s: sql<number>`coalesce(sum(${xpEvents.xp}), 0)::int` }).from(xpEvents).where(eq(xpEvents.userId, userId));
  const total = Number(r?.s ?? 0);
  await x.insert(userProgress).values({ userId, totalXp: total })
    .onConflictDoUpdate({ target: userProgress.userId, set: { totalXp: total, updatedAt: new Date() } });
}

async function insertXp(x: Exec, userId: string, kind: string, refId: string, amount: number, at: Date): Promise<boolean> {
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (await isExcluded(x, userId)) return false;
  const rows = await x.insert(xpEvents).values({ userId, kind, refId, xp: Math.trunc(amount), createdAt: at })
    .onConflictDoNothing().returning({ id: xpEvents.id });
  if (rows.length === 0) return false;
  await syncTotalXp(x, userId);
  return true;
}

async function weeklyXp(x: Exec, userId: string, kind: string, at: Date): Promise<number> {
  const { from, to } = weekRange(weekStartKst(at));
  const [r] = await x.select({ s: sql<number>`coalesce(sum(${xpEvents.xp}), 0)::int` }).from(xpEvents)
    .where(and(eq(xpEvents.userId, userId), eq(xpEvents.kind, kind), gte(xpEvents.createdAt, from), lt(xpEvents.createdAt, to)));
  return Number(r?.s ?? 0);
}

/** 이벤트 1건 적립. 이미 있으면 false. 주간 상한은 kind 별로 호출 측(award*)이 적용 */
export async function awardXp(userId: string, kind: string, refId: string, amount: number, at: Date = new Date()): Promise<boolean> {
  return insertXp(db, userId, kind, refId, amount, at);
}

/** 예측 제출 후 호출: 질문당 첫 예측 +2, 근거 ≥20자 +1, 각각 주간 상한. 연속 주 갱신은 주 마감에서 */
export async function awardForecastXp(input: { userId: string; questionId: string; forecastId: string; rationale: string | null; isFirstOnQuestion: boolean }): Promise<void> {
  const { userId, questionId, rationale, isFirstOnQuestion } = input;
  const at = new Date();
  await db.transaction(async (tx) => {
    const x = tx as unknown as Exec;
    await x.execute(sql`select pg_advisory_xact_lock(hashtext(${"xp:" + userId}))`);
    if (isFirstOnQuestion) {
      const room = XP.forecastWeeklyCap - (await weeklyXp(x, userId, "forecast", at));
      if (room > 0) await insertXp(x, userId, "forecast", questionId, Math.min(XP.forecast, room), at);
    }
    if (rationale && Array.from(rationale.trim()).length >= XP.rationaleMinChars) {
      const room = XP.rationaleWeeklyCap - (await weeklyXp(x, userId, "rationale", at));
      if (room > 0) await insertXp(x, userId, "rationale", questionId, Math.min(XP.rationale, room), at);
    }
  });
  try {
    await ensureLeagueMembership(userId, at);
  } catch (err) {
    console.error("ensureLeagueMembership failed", err);
  }
}

/** 질문 확정 채점 후 호출: 참여자별 settleXp + 역발상 보너스 + 뱃지 평가. 재채점/무효 시 기존 settle 이벤트 삭제 후 재삽입 */
export async function settleQuestionXp(questionId: string): Promise<void> {
  const [q] = await db.select().from(questions).where(eq(questions.id, questionId)).limit(1);
  const affected = new Set<string>();
  const now = new Date();

  await db.transaction(async (tx) => {
    const x = tx as unknown as Exec;
    await x.execute(sql`select pg_advisory_xact_lock(hashtext(${"settle:" + questionId}))`);
    const old = await x.delete(xpEvents)
      .where(and(eq(xpEvents.refId, questionId), inArray(xpEvents.kind, ["settle", "contrarian"])))
      .returning({ userId: xpEvents.userId });
    old.forEach((o) => affected.add(o.userId));
    if (!q || q.status !== "resolved" || q.outcome === null) return;
    const outcome: 0 | 1 = q.outcome ? 1 : 0;

    const scores = await x.select({ userId: questionScores.userId, brier: questionScores.brier })
      .from(questionScores).where(eq(questionScores.questionId, questionId));
    if (scores.length === 0) return;

    // 마감 전 각 사용자의 최신 예측 → 군중 평균 (차단 사용자 제외)
    const latest = await x.selectDistinctOn([forecasts.userId], { userId: forecasts.userId, probability: forecasts.probability })
      .from(forecasts)
      .innerJoin(users, eq(users.id, forecasts.userId))
      .where(and(eq(forecasts.questionId, questionId), lt(forecasts.createdAt, q.closeAt), eq(users.banned, false), notInArray(users.guardianStatus, ["pending", "rejected"])))
      .orderBy(forecasts.userId, desc(forecasts.createdAt), desc(forecasts.id));
    const pByUser = new Map(latest.map((l) => [l.userId, l.probability / 100]));
    const crowd = latest.length ? latest.reduce((a, l) => a + l.probability / 100, 0) / latest.length : 0.5;

    const excluded = await excludedSet(x, scores.map((s) => s.userId));
    for (const s of scores) {
      if (excluded.has(s.userId)) continue;
      const xp = settleXp(s.brier);
      if (xp > 0 && (await insertXp(x, s.userId, "settle", questionId, xp, now))) affected.add(s.userId);
      const p = pByUser.get(s.userId);
      if (p !== undefined && isContrarianHit(p, crowd, outcome)) {
        if (await insertXp(x, s.userId, "contrarian", questionId, XP.contrarianBonus, now)) affected.add(s.userId);
      }
    }
    for (const u of affected) await syncTotalXp(x, u);
  });

  for (const u of affected) await syncTotalXp(db, u);
  for (const u of affected) {
    try {
      await evaluateBadges(u);
    } catch (err) {
      console.error("evaluateBadges failed", u, err);
    }
  }
}

const emptyProgress = { totalXp: 0, leagueTier: 0, streakWeeks: 0, bestStreakWeeks: 0, streakFreezes: 0 };
function toProgress(userId: string, r: typeof emptyProgress): Progress {
  const level = levelFromXp(r.totalXp);
  return {
    userId, totalXp: r.totalXp, level, xpToNext: Math.max(0, xpForLevel(level + 1) - r.totalXp),
    leagueTier: r.leagueTier, leagueName: LEAGUE.tiers[Math.min(r.leagueTier, LEAGUE.tiers.length - 1)],
    streakWeeks: r.streakWeeks, bestStreakWeeks: r.bestStreakWeeks, streakFreezes: r.streakFreezes,
  };
}

export async function getProgress(userId: string): Promise<Progress> {
  const [r] = await db.select().from(userProgress).where(eq(userProgress.userId, userId)).limit(1);
  return toProgress(userId, r ?? emptyProgress);
}

/** 조건을 충족한 배지를 지급(멱등). 이번에 새로 얻은 배지 key 목록 반환. 차단·플래그 사용자는 지급 안 함 */
export async function evaluateBadges(userId: string): Promise<string[]> {
  if (await isExcluded(db, userId)) return [];
  const want: { key: string; ref: string }[] = [];
  const [prog] = await db.select().from(userProgress).where(eq(userProgress.userId, userId)).limit(1);

  const [any] = await db.select({ n: sql<number>`count(*)::int` }).from(forecasts).where(eq(forecasts.userId, userId));
  if (Number(any?.n ?? 0) > 0) want.push({ key: "first_forecast", ref: "" });

  const [agg] = await db
    .select({ n: sql<number>`count(*)::int`, mean: sql<number | null>`avg(${questionScores.brier})::float8` })
    .from(questionScores).innerJoin(questions, eq(questions.id, questionScores.questionId))
    .where(and(eq(questionScores.userId, userId), eq(questions.status, "resolved")));
  const resolved = Number(agg?.n ?? 0);
  resolvedBadges(resolved, agg?.mean === null || agg?.mean === undefined ? null : Number(agg.mean)).forEach((key) => want.push({ key, ref: "" }));

  const [con] = await db.select({ n: sql<number>`count(*)::int` }).from(xpEvents)
    .where(and(eq(xpEvents.userId, userId), eq(xpEvents.kind, "contrarian")));
  contrarianBadges(Number(con?.n ?? 0)).forEach((key) => want.push({ key, ref: "" }));

  streakBadges(prog?.bestStreakWeeks ?? 0).forEach((key) => want.push({ key, ref: "" }));
  for (let t = 1; t <= (prog?.leagueTier ?? 0); t++) want.push({ key: `tier_${t}`, ref: "" });

  const cats = await db
    .select({ category: questions.category, n: sql<number>`count(*)::int`, mean: sql<number>`avg(${questionScores.brier})::float8` })
    .from(questionScores).innerJoin(questions, eq(questions.id, questionScores.questionId))
    .where(and(eq(questionScores.userId, userId), eq(questions.status, "resolved")))
    .groupBy(questions.category);
  for (const c of cats) {
    if (Number(c.n) >= EXPERT.minResolved && Number(c.mean) < EXPERT.maxBrier) want.push({ key: `expert:${c.category}`, ref: "" });
  }

  if (want.length === 0) return [];
  const rows = await db.insert(userBadges).values(want.map((w) => ({ userId, badgeKey: w.key, ref: w.ref })))
    .onConflictDoNothing().returning({ key: userBadges.badgeKey });
  return rows.map((r) => r.key);
}

/** 이번 주 코호트가 없으면 같은 티어의 open 코호트(30명 미만)에 넣거나 새로 만든다 */
export async function ensureLeagueMembership(userId: string, now: Date = new Date()): Promise<void> {
  if (await isExcluded(db, userId)) return;
  const week = weekStartKst(now);
  await db.transaction(async (tx) => {
    const x = tx as unknown as Exec;
    const [exists] = await x.select({ c: leagueMembers.cohortId }).from(leagueMembers)
      .where(and(eq(leagueMembers.userId, userId), eq(leagueMembers.weekStart, week))).limit(1);
    if (exists) return;
    // 지난 주 코호트가 아직 마감 전이면 티어가 확정되지 않았으므로 마감 후에 배정
    const [pending] = await x.select({ c: leagueMembers.cohortId }).from(leagueMembers)
      .innerJoin(leagueCohorts, eq(leagueCohorts.id, leagueMembers.cohortId))
      .where(and(eq(leagueMembers.userId, userId), eq(leagueCohorts.status, "open"), lt(leagueCohorts.weekStart, week))).limit(1);
    if (pending) return;

    await x.insert(userProgress).values({ userId }).onConflictDoNothing();
    const [prog] = await x.select({ tier: userProgress.leagueTier }).from(userProgress).where(eq(userProgress.userId, userId)).limit(1);
    const tier = prog?.tier ?? 0;
    await x.execute(sql`select pg_advisory_xact_lock(hashtext(${`league:${week}:${tier}`}))`);

    const open = await x.select({ id: leagueCohorts.id, n: sql<number>`count(${leagueMembers.userId})::int` })
      .from(leagueCohorts).leftJoin(leagueMembers, eq(leagueMembers.cohortId, leagueCohorts.id))
      .where(and(eq(leagueCohorts.weekStart, week), eq(leagueCohorts.tier, tier), eq(leagueCohorts.status, "open")))
      .groupBy(leagueCohorts.id, leagueCohorts.createdAt)
      .having(sql`count(${leagueMembers.userId}) < ${LEAGUE.cohortSize}`)
      .orderBy(asc(leagueCohorts.createdAt), asc(leagueCohorts.id)).limit(1);
    let cohortId = open[0]?.id;
    if (!cohortId) {
      const [c] = await x.insert(leagueCohorts).values({ weekStart: week, tier, status: "open" }).returning({ id: leagueCohorts.id });
      cohortId = c.id;
    }
    await x.insert(leagueMembers).values({ cohortId, userId, weekStart: week }).onConflictDoNothing();
  });
}

/** 최근 활동(예측·XP, 28일) 사용자 중 이번 주 코호트가 없는 사람을 배정. 배정 시도한 사용자 수 반환 */
export async function ensureLeagueMembershipForActiveUsers(now: Date = new Date()): Promise<{ checked: number }> {
  const since = new Date(now.getTime() - KST_ACTIVE_DAYS * 86400e3);
  const week = weekStartKst(now);
  const rows = await db.execute<{ id: string }>(sql`
    select u.id from ${users} u
    where u.banned = false
      and u.guardian_status not in ('pending','rejected')
      and not exists (select 1 from ${abuseFlags} f where f.user_id = u.id and f.status <> 'dismissed')
      and not exists (select 1 from ${leagueMembers} m where m.user_id = u.id and m.week_start = ${week})
      and (exists (select 1 from ${forecasts} fc where fc.user_id = u.id and fc.created_at >= ${since.toISOString()}::timestamptz)
        or exists (select 1 from ${xpEvents} xe where xe.user_id = u.id and xe.created_at >= ${since.toISOString()}::timestamptz))
    order by u.created_at, u.id`);
  let checked = 0;
  for (const r of rows) {
    await ensureLeagueMembership(r.id, now);
    checked++;
  }
  return { checked };
}

type MemberRow = { userId: string; displayName: string; joinedAt: Date; xp: number };
/** 코호트 구성원의 주간 XP(제외 대상 제거)를 순위순으로: XP 내림차순, 동점은 먼저 가입한 사람 우선 */
async function rankedMembers(x: Exec, cohortId: string, weekStart: string): Promise<{ ranked: MemberRow[]; excluded: string[] }> {
  const { from, to } = weekRange(weekStart);
  const members = await x.select({ userId: users.id, displayName: users.displayName, joinedAt: users.createdAt })
    .from(leagueMembers).innerJoin(users, eq(users.id, leagueMembers.userId))
    .where(eq(leagueMembers.cohortId, cohortId));
  const ids = members.map((m) => m.userId);
  const ex = await excludedSet(x, ids);
  const live = ids.filter((i) => !ex.has(i));
  const xpRows = live.length
    ? await x.select({ userId: xpEvents.userId, s: sql<number>`coalesce(sum(${xpEvents.xp}), 0)::int` }).from(xpEvents)
      .where(and(inArray(xpEvents.userId, live), gte(xpEvents.createdAt, from), lt(xpEvents.createdAt, to)))
      .groupBy(xpEvents.userId)
    : [];
  const xpMap = new Map(xpRows.map((r) => [r.userId, Number(r.s)]));
  const ranked = members.filter((m) => !ex.has(m.userId)).map((m) => ({ ...m, xp: xpMap.get(m.userId) ?? 0 }))
    .sort((a, b) => b.xp - a.xp || a.joinedAt.getTime() - b.joinedAt.getTime() || (a.userId < b.userId ? -1 : 1));
  return { ranked, excluded: [...ex] };
}

/** 지난 주 코호트 마감: finalXp/finalRank/result 기록, 티어 이동, 스트릭 갱신, 티어 뱃지. 멱등 */
export async function runWeeklyLeagueClose(now: Date = new Date()): Promise<{ closedCohorts: number; promoted: number; demoted: number }> {
  const thisWeek = weekStartKst(now);
  const due = await db.select({ id: leagueCohorts.id }).from(leagueCohorts)
    .where(and(eq(leagueCohorts.status, "open"), lt(leagueCohorts.weekStart, thisWeek)))
    .orderBy(asc(leagueCohorts.weekStart), asc(leagueCohorts.id));
  let closedCohorts = 0, promoted = 0, demoted = 0;
  const touched = new Set<string>();

  for (const { id } of due) {
    await db.transaction(async (tx) => {
      const x = tx as unknown as Exec;
      await x.execute(sql`select pg_advisory_xact_lock(hashtext(${"close:" + id}))`);
      const [c] = await x.select().from(leagueCohorts).where(eq(leagueCohorts.id, id)).limit(1);
      if (!c || c.status !== "open") return; // 다른 실행이 먼저 마감
      const { ranked } = await rankedMembers(x, id, c.weekStart);
      const moves = leagueMovements(ranked.map((r) => r.xp), c.tier);
      const { from, to } = weekRange(c.weekStart);
      const maxTier = LEAGUE.tiers.length - 1;

      for (let i = 0; i < ranked.length; i++) {
        const m = ranked[i];
        const move = moves[i];
        await x.update(leagueMembers).set({ finalXp: m.xp, finalRank: i + 1, result: move })
          .where(and(eq(leagueMembers.cohortId, id), eq(leagueMembers.userId, m.userId)));

        await x.insert(userProgress).values({ userId: m.userId }).onConflictDoNothing();
        const [p] = await x.select().from(userProgress).where(eq(userProgress.userId, m.userId)).for("update").limit(1);
        const newTier = move === "promoted" ? Math.min(maxTier, c.tier + 1) : move === "demoted" ? Math.max(0, c.tier - 1) : c.tier;
        if (move === "promoted") promoted++;
        if (move === "demoted") demoted++;

        const set: Partial<typeof userProgress.$inferInsert> = { leagueTier: newTier, updatedAt: new Date() };
        if (!p.lastStreakWeek || p.lastStreakWeek < c.weekStart) {
          const [fc] = await x.select({ n: sql<number>`count(distinct ${forecasts.questionId})::int` }).from(forecasts)
            .where(and(eq(forecasts.userId, m.userId), gte(forecasts.createdAt, from), lt(forecasts.createdAt, to)));
          const s = nextStreak(p, Number(fc?.n ?? 0));
          Object.assign(set, {
            streakWeeks: s.streakWeeks, streakFreezes: s.streakFreezes,
            bestStreakWeeks: Math.max(p.bestStreakWeeks, s.streakWeeks), lastStreakWeek: c.weekStart,
          });
        }
        await x.update(userProgress).set(set).where(eq(userProgress.userId, m.userId));
        touched.add(m.userId);
      }
      await x.update(leagueCohorts).set({ status: "closed" }).where(eq(leagueCohorts.id, id));
      closedCohorts++;
    });
  }
  for (const u of touched) {
    try {
      await evaluateBadges(u);
    } catch (err) {
      console.error("evaluateBadges failed", u, err);
    }
  }
  return { closedCohorts, promoted, demoted };
}

/** 내 이번 주 리그 현황 (xp_events 로 실시간 순위) */
export async function getLeagueView(userId: string, now: Date = new Date()): Promise<LeagueView> {
  const week = weekStartKst(now);
  const endsAt = weekRange(week).to;
  const [mem] = await db.select({ cohortId: leagueMembers.cohortId, tier: leagueCohorts.tier }).from(leagueMembers)
    .innerJoin(leagueCohorts, eq(leagueCohorts.id, leagueMembers.cohortId))
    .where(and(eq(leagueMembers.userId, userId), eq(leagueMembers.weekStart, week))).limit(1);
  if (!mem) {
    const p = await getProgress(userId);
    return { weekStart: week, tier: p.leagueTier, tierName: p.leagueName, endsAt, cohortId: null, rows: [] };
  }
  const { ranked } = await rankedMembers(db, mem.cohortId, week);
  const moves = leagueMovements(ranked.map((r) => r.xp), mem.tier);
  const rows: LeagueRow[] = ranked.map((r, i) => ({
    userId: r.userId, displayName: r.displayName, weeklyXp: r.xp, rank: i + 1,
    zone: moves[i] === "promoted" ? "promote" : moves[i] === "demoted" ? "demote" : "safe", isMe: r.userId === userId,
  }));
  return { weekStart: week, tier: mem.tier, tierName: LEAGUE.tiers[mem.tier] ?? LEAGUE.tiers[0], endsAt, cohortId: mem.cohortId, rows };
}

export async function getPublicProfile(displayName: string): Promise<PublicProfile | null> {
  const [u] = await db.select().from(users).where(eq(users.displayName, displayName)).limit(1);
  if (!u || u.banned || isGuardianRestricted(u.guardianStatus)) return null;
  const progress = await getProgress(u.id);
  const owned = await db.select().from(userBadges).where(eq(userBadges.userId, u.id)).orderBy(asc(userBadges.earnedAt));
  const defs = new Map(BADGES.map((b) => [b.key, b]));
  const badges: (BadgeDef & { earnedAt: Date })[] = [];
  for (const b of owned) {
    let def = defs.get(b.badgeKey);
    if (!def && b.badgeKey.startsWith("expert:")) {
      const label = CATEGORY_LABELS[b.badgeKey.slice(7) as Category] ?? b.badgeKey.slice(7);
      def = { key: b.badgeKey, label: `${label} 전문가`, desc: `${label} 분야 확정 ${EXPERT.minResolved}건 이상, 평균 Brier ${EXPERT.maxBrier} 미만` };
    }
    if (def) badges.push({ ...def, earnedAt: b.earnedAt });
  }
  const [agg] = await db
    .select({ n: sql<number>`count(*)::int`, mean: sql<number | null>`avg(${questionScores.brier})::float8` })
    .from(questionScores).innerJoin(questions, eq(questions.id, questionScores.questionId))
    .where(and(eq(questionScores.userId, u.id), eq(questions.status, "resolved")));
  return {
    userId: u.id, displayName: u.displayName, joinedAt: u.createdAt, progress, badges,
    resolvedCount: Number(agg?.n ?? 0), meanBrier: agg?.mean === null || agg?.mean === undefined ? null : Number(agg.mean),
  };
}
