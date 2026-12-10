/** [계약] 예측 제출·조회 — 담당: 팀원1 */
import { and, asc, desc, eq, gt, ne, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { forecasts, questionScores, questions, users } from "@/db/schema";
import type { Forecast } from "@/db/schema";
import { checkUserText } from "@/lib/compliance";
import { recordAggregateSnapshot } from "@/lib/scoring";
import { awardForecastXp } from "@/lib/gamification";
import { isGuardianRestricted } from "@/lib/policy/age";

export type SubmitForecastInput = { userId: string; questionId: string; probability: number; rationale?: string };
export type SubmitForecastResult =
  | { ok: true; forecast: Forecast }
  | { ok: false; error: "not_open" | "invalid_probability" | "rationale_too_long" | "rate_limited" | "banned" | "compliance" | "own_question" | "guardian_restricted"; message: string };

const MAX_RATIONALE_LENGTH = 280;
const RATE_LIMIT_COUNT = 3;
const RATE_LIMIT_WINDOW_MS = 60_000;

type Failure = Extract<SubmitForecastResult, { ok: false }>;
const fail = (error: Failure["error"], message: string): Failure => ({ ok: false, error, message });

/**
 * 검증: 질문 status=open && openAt<=now<closeAt, 정수 1~99, 근거 ≤280자(유니코드 문자 수, 앞뒤 공백 제거 후),
 * 같은 질문 1분에 3회 초과 금지(사용자·질문 단위, 동시 요청은 advisory lock 으로 직렬화),
 * 차단 사용자 금지, 보호자 동의 전·거부 사용자(isGuardianRestricted) 금지,
 * 이용자 출제 질문(origin='user')의 출제자 본인 예측 금지, 임시 비공개(hiddenAt) 질문 금지, 근거에 금칙어(팀원4 checkUserText) 금지.
 * 성공 시 recordAggregateSnapshot 호출 (실패해도 저장된 예측은 유지, 에러는 로그만).
 */
export async function submitForecast(input: SubmitForecastInput): Promise<SubmitForecastResult> {
  const { userId, questionId, probability } = input;
  if (typeof probability !== "number" || !Number.isInteger(probability) || probability < 1 || probability > 99) {
    return fail("invalid_probability", "확률은 1~99 사이의 정수여야 합니다.");
  }
  const rationale = input.rationale?.trim() ? input.rationale.trim() : null;
  if (rationale !== null && Array.from(rationale).length > MAX_RATIONALE_LENGTH) {
    return fail("rationale_too_long", `근거는 ${MAX_RATIONALE_LENGTH}자 이하로 작성해 주세요.`);
  }

  const [user] = await db.select({ banned: users.banned, guardianStatus: users.guardianStatus }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user || user.banned) return fail("banned", "예측을 제출할 수 없는 계정입니다.");
  if (isGuardianRestricted(user.guardianStatus)) {
    return fail("guardian_restricted", "보호자 동의가 완료되기 전에는 예측을 제출할 수 없습니다.");
  }

  if (rationale !== null) {
    const check = checkUserText(rationale);
    if (!check.ok) {
      return fail("compliance", check.issues[0]?.message ?? "허용되지 않는 표현이 포함되어 있습니다.");
    }
  }

  const result = await db.transaction(async (tx): Promise<Failure | { ok: true; forecast: Forecast; isFirst: boolean }> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId + ":" + questionId}))`);

    const [q] = await tx
      .select({
        status: questions.status, openAt: questions.openAt, closeAt: questions.closeAt,
        origin: questions.origin, createdBy: questions.createdBy, hiddenAt: questions.hiddenAt,
      })
      .from(questions)
      .where(eq(questions.id, questionId))
      .limit(1);
    const now = new Date();
    if (!q || q.status !== "open" || q.openAt > now || now >= q.closeAt || q.hiddenAt !== null) {
      return fail("not_open", "예측을 받고 있는 질문이 아닙니다.");
    }
    if (q.origin === "user" && q.createdBy === userId) {
      return fail("own_question", "내가 출제한 질문에는 예측할 수 없습니다.");
    }

    const since = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS);
    const [recent] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(forecasts)
      .where(and(eq(forecasts.questionId, questionId), eq(forecasts.userId, userId), gt(forecasts.createdAt, since)));
    if (Number(recent?.n ?? 0) >= RATE_LIMIT_COUNT) {
      return fail("rate_limited", "잠시 후 다시 시도해 주세요. 같은 질문은 1분에 3회까지 수정할 수 있습니다.");
    }

    const [prior] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(forecasts)
      .where(and(eq(forecasts.questionId, questionId), eq(forecasts.userId, userId)));
    const isFirst = Number(prior?.n ?? 0) === 0;

    const [forecast] = await tx
      .insert(forecasts)
      .values({ questionId, userId, probability, rationale, createdAt: now })
      .returning();
    return { ok: true, forecast, isFirst };
  });

  if (!result.ok) return result;
  try {
    await recordAggregateSnapshot(questionId);
  } catch (err) {
    console.error("recordAggregateSnapshot failed", err);
  }
  try {
    await awardForecastXp({
      userId, questionId, forecastId: result.forecast.id, rationale, isFirstOnQuestion: result.isFirst,
    });
  } catch (err) {
    console.error("awardForecastXp failed", err);
  }
  return { ok: true, forecast: result.forecast };
}

/** 해당 사용자의 이 질문 예측 이력, 오래된 순 */
export async function getUserForecastHistory(questionId: string, userId: string): Promise<Forecast[]> {
  return db
    .select()
    .from(forecasts)
    .where(and(eq(forecasts.questionId, questionId), eq(forecasts.userId, userId)))
    .orderBy(asc(forecasts.createdAt), asc(forecasts.id));
}

/** 최근 근거 코멘트 (공개 닉네임 포함), 최신 순. 차단 사용자·빈 근거 제외. limit 기본 20, 1~100 */
export async function getRecentRationales(questionId: string, limit = 20): Promise<
  { displayName: string; probability: number; rationale: string; createdAt: Date }[]
> {
  const n = Math.min(Math.max(Math.trunc(limit) || 20, 1), 100);
  const rows = await db
    .select({
      displayName: users.displayName, probability: forecasts.probability,
      rationale: forecasts.rationale, createdAt: forecasts.createdAt,
    })
    .from(forecasts)
    .innerJoin(users, eq(users.id, forecasts.userId))
    .where(and(
      eq(forecasts.questionId, questionId), eq(users.banned, false), notInArray(users.guardianStatus, ["pending", "rejected"]),
      sql`${forecasts.rationale} is not null and btrim(${forecasts.rationale}) <> ''`,
    ))
    .orderBy(desc(forecasts.createdAt), desc(forecasts.id))
    .limit(n);
  return rows.map((r) => ({ ...r, rationale: r.rationale as string }));
}

/** 사용자의 모든 질문별 현재(최신) 예측 + 점수 (마이페이지용). 최근 갱신 순 */
export async function getUserPortfolio(userId: string): Promise<{
  questionId: string; slug: string; title: string; status: string;
  probability: number; outcome: boolean | null; brier: number | null; updatedAt: Date;
}[]> {
  const latest = db
    .selectDistinctOn([forecasts.questionId], {
      questionId: forecasts.questionId, probability: forecasts.probability, updatedAt: forecasts.createdAt,
    })
    .from(forecasts)
    .where(eq(forecasts.userId, userId))
    .orderBy(forecasts.questionId, desc(forecasts.createdAt), desc(forecasts.id))
    .as("latest");

  const rows = await db
    .select({
      questionId: questions.id, slug: questions.slug, title: questions.title, status: questions.status,
      probability: latest.probability, outcome: questions.outcome, brier: questionScores.brier,
      updatedAt: latest.updatedAt,
    })
    .from(latest)
    .innerJoin(questions, eq(questions.id, latest.questionId))
    .leftJoin(questionScores, and(eq(questionScores.questionId, questions.id), eq(questionScores.userId, userId)))
    .where(ne(questions.status, "draft"))
    .orderBy(desc(latest.updatedAt), asc(questions.id));
  return rows;
}
