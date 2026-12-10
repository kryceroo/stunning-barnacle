/**
 * 보호자 동의(만 14세 미만) 백엔드 계약 — 팀원4 구현 (5차).
 * 흐름: 가입(14세 미만) → users.guardianStatus='pending' + requestGuardianConsent → 이메일 outbox 에 동의 링크 적재
 *       → 보호자가 /guardian/consent/<token> 에서 동의/거부 → decideConsent 가 users.guardianStatus 갱신.
 * 주의: 이메일 토큰은 보호자 신원을 확인하지 못한다 → 임시 수단(method='email_token'). 휴대폰·카드 등 확인 수단 연동 시 method 로 교체.
 * 토큰 원문은 저장 금지(sha256 해시만). 링크는 outbox 본문에만 존재. 토큰 유효기간 7일.
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, lte, ne, notExists } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { benchmarks, emailOutbox, guardianConsents, hostSubmissions, prizeAwards, questionReports, questions, users } from "@/db/schema";
import { siteOrigin } from "@/lib/site";

export const GUARDIAN = {
  tokenTtlDays: 7,
  consentVersion: "2026-12-v1",
  resendMinIntervalMinutes: 60,
  resendMaxTotal: 5,
  /** 동의 없이 이 일수가 지나면 계정·데이터 파기 (purgeUnconsentedMinors, 개인정보 최소 보유) */
  purgeAfterDays: 30,
} as const;

export type ConsentView = { status: "pending" | "approved" | "rejected" | "expired" | "superseded"; childDisplayName: string; expiresAt: Date };
export type GuardianState = {
  status: "none" | "pending" | "approved" | "rejected";
  guardianEmailMasked: string | null; // a***@example.com
  requestedAt: Date | null; expiresAt: Date | null;
  canResend: boolean; purgeAt: Date | null;
};

const DAY = 86_400_000;
const MIN = 60_000;
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const emailSchema = z.string().email().max(254);

/** a***@d***.com — 로컬 첫 글자, 도메인 첫 글자와 최상위 도메인만 남긴다 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${local[0]}***@${host[0] ?? ""}***${tld}`;
}

function consentEmail(origin: string, token: string, displayName: string, expiresAt: Date) {
  const link = `${origin}/guardian/consent/${token}`;
  const until = expiresAt.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", hour12: false });
  const subject = "[Forecast] 만 14세 미만 자녀의 가입에 대한 보호자 동의 요청";
  const body = [
    "안녕하세요. Forecast 입니다.",
    "",
    `'${displayName}' 님이 Forecast(국제 정세 예측 서비스)에 가입하면서 이 이메일 주소를 보호자 연락처로 입력했습니다.`,
    "만 14세 미만 아동의 개인정보를 처리하려면 법정대리인(보호자)의 동의가 필요하여 아래와 같이 동의를 요청드립니다.",
    "",
    "[동의 링크]",
    link,
    "",
    "[동의하시는 내용]",
    "- 수집 항목: 이메일, 닉네임, 출생연도, 접속 기록, 예측 기록",
    "- 이용 목적: 회원 가입 및 예측 서비스 제공, 부정 이용 방지",
    "- 동의 전에는 예측 제출·순위·리그·공개 프로필 등 일부 기능이 제한됩니다.",
    "- 동의 시 자녀의 계정 제한이 해제됩니다. 동의는 이후 개인정보 처리방침에서 안내하는 절차에 따라 철회·삭제를 요청할 수 있습니다.",
    "",
    `[유효기간] ${until} (KST)까지, 발송일로부터 ${GUARDIAN.tokenTtlDays}일간 유효합니다. 기간이 지나면 링크는 사용할 수 없습니다.`,
    "",
    "[동의하지 않으시는 경우]",
    "- 위 링크의 페이지에서 '거부'를 선택해 주세요. 거부하시면 자녀 계정은 계속 제한되며 이후 파기됩니다.",
    "- 아무 조치도 하지 않으셔도 가입일로부터 " + GUARDIAN.purgeAfterDays + "일이 지나면 계정과 관련 정보가 파기됩니다.",
    "",
    "본 메일을 요청한 적이 없거나 보호자가 아니신 경우 이 메일을 무시하시고, 링크를 다른 사람에게 전달하지 마세요.",
    "참고: 이메일 링크를 통한 확인은 임시 확인 방식이며 보호자 신원을 별도로 확인하지 않습니다.",
  ].join("\n");
  return { subject, body };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 이전 pending 을 superseded 로 돌리고 새 요청·outbox 를 적재 (호출 측 트랜잭션 안에서) */
async function issueConsent(tx: Tx, user: { id: string; displayName: string }, guardianEmail: string, now: Date) {
  const token = newToken();
  const expiresAt = new Date(now.getTime() + GUARDIAN.tokenTtlDays * DAY);
  await tx.update(guardianConsents).set({ status: "superseded" })
    .where(and(eq(guardianConsents.userId, user.id), eq(guardianConsents.status, "pending")));
  await tx.insert(guardianConsents).values({
    userId: user.id, guardianEmail, tokenHash: hashToken(token), status: "pending", method: "email_token",
    consentVersion: GUARDIAN.consentVersion, requestedAt: now, expiresAt,
  });
  const mail = consentEmail(await siteOrigin(), token, user.displayName, expiresAt);
  await tx.insert(emailOutbox).values({ toEmail: guardianEmail, subject: mail.subject, body: mail.body, kind: "guardian_consent" });
}

/** 동의 요청 생성. 보호자 이메일은 본인 이메일과 달라야 한다. 이전 pending 은 superseded. outbox 적재(링크는 siteOrigin() 기반). 실패 시 {ok:false,error} */
export async function requestGuardianConsent(input: { userId: string; guardianEmail: string; now?: Date }): Promise<{ ok: true } | { ok: false; error: string }> {
  const now = input.now ?? new Date();
  const email = emailSchema.safeParse(input.guardianEmail.trim().toLowerCase());
  if (!email.success) return { ok: false, error: "보호자 이메일 형식이 올바르지 않습니다" };
  return db.transaction(async (tx) => {
    const [u] = await tx.select({ id: users.id, email: users.email, displayName: users.displayName, guardianStatus: users.guardianStatus })
      .from(users).where(eq(users.id, input.userId)).for("update");
    if (!u) return { ok: false as const, error: "사용자를 찾을 수 없습니다" };
    if (u.guardianStatus !== "pending") return { ok: false as const, error: "보호자 동의가 필요한 상태가 아닙니다" };
    if (email.data === u.email.toLowerCase()) return { ok: false as const, error: "보호자 이메일은 본인 이메일과 달라야 합니다" };
    await issueConsent(tx, u, email.data, now);
    return { ok: true as const };
  });
}

type ConsentRow = typeof guardianConsents.$inferSelect;
const effectiveStatus = (c: ConsentRow, now: Date): ConsentView["status"] =>
  c.status === "pending" && c.expiresAt <= now ? "expired" : (c.status as ConsentView["status"]);

/** 토큰으로 요청 조회 (자녀 닉네임·만료만 노출. 이메일·출생연도 노출 금지). 없으면 null */
export async function getConsentByToken(token: string, now: Date = new Date()): Promise<ConsentView | null> {
  if (typeof token !== "string" || token.length < 16 || token.length > 200) return null;
  const [r] = await db.select({ c: guardianConsents, name: users.displayName })
    .from(guardianConsents).innerJoin(users, eq(users.id, guardianConsents.userId))
    .where(eq(guardianConsents.tokenHash, hashToken(token)));
  if (!r) return null;
  return { status: effectiveStatus(r.c, now), childDisplayName: r.name, expiresAt: r.c.expiresAt };
}

/** 보호자의 결정. pending 이고 미만료일 때만 반영, 이미 결정된 건 멱등 처리(같은 결정이면 ok, 다르면 error). users.guardianStatus 갱신 */
export async function decideConsent(token: string, decision: "approve" | "reject", ctx: { ip: string | null; now?: Date }): Promise<{ ok: true } | { ok: false; error: string }> {
  const now = ctx.now ?? new Date();
  if (decision !== "approve" && decision !== "reject") return { ok: false, error: "잘못된 요청입니다" };
  if (typeof token !== "string" || token.length < 16 || token.length > 200) return { ok: false, error: "유효하지 않은 링크입니다" };
  const target = decision === "approve" ? "approved" : "rejected";
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(guardianConsents).where(eq(guardianConsents.tokenHash, hashToken(token))).for("update");
    if (!c) return { ok: false as const, error: "유효하지 않은 링크입니다" };
    if (c.status === "approved" || c.status === "rejected") {
      return c.status === target ? { ok: true as const } : { ok: false as const, error: "이미 다른 결정이 처리된 요청입니다" };
    }
    if (c.status === "superseded") return { ok: false as const, error: "새로 발송된 링크로 대체되었습니다. 가장 최근 메일의 링크를 사용해 주세요" };
    if (c.status === "expired" || c.expiresAt <= now) return { ok: false as const, error: "만료된 링크입니다. 자녀에게 재발송을 요청해 주세요" };
    await tx.update(guardianConsents).set({ status: target, decidedAt: now, decidedIp: ctx.ip })
      .where(eq(guardianConsents.id, c.id));
    await tx.update(users).set({ guardianStatus: decision === "approve" ? "approved" : "rejected" })
      .where(and(eq(users.id, c.userId), ne(users.guardianStatus, "none")));
    return { ok: true as const };
  });
}

async function latestConsent(userId: string): Promise<ConsentRow | null> {
  const [c] = await db.select().from(guardianConsents).where(eq(guardianConsents.userId, userId))
    .orderBy(desc(guardianConsents.requestedAt)).limit(1);
  return c ?? null;
}

async function resendCheck(userId: string, now: Date, last: ConsentRow | null): Promise<boolean> {
  if (!last) return false;
  if (now.getTime() - last.requestedAt.getTime() < GUARDIAN.resendMinIntervalMinutes * MIN) return false;
  const total = await db.$count(guardianConsents, eq(guardianConsents.userId, userId));
  return total - 1 < GUARDIAN.resendMaxTotal; // 최초 발송 제외 재발송 횟수
}

export async function getGuardianState(userId: string, now: Date = new Date()): Promise<GuardianState> {
  const [u] = await db.select({ status: users.guardianStatus, createdAt: users.createdAt }).from(users).where(eq(users.id, userId));
  const empty: GuardianState = { status: "none", guardianEmailMasked: null, requestedAt: null, expiresAt: null, canResend: false, purgeAt: null };
  if (!u || u.status === "none") return empty;
  const last = await latestConsent(userId);
  const restricted = u.status === "pending" || u.status === "rejected";
  return {
    status: u.status,
    guardianEmailMasked: last ? maskEmail(last.guardianEmail) : null,
    requestedAt: last?.requestedAt ?? null,
    expiresAt: last?.expiresAt ?? null,
    canResend: u.status === "pending" && (await resendCheck(userId, now, last)),
    purgeAt: restricted ? new Date(u.createdAt.getTime() + GUARDIAN.purgeAfterDays * DAY) : null,
  };
}

/** 재발송: 최소 간격·총 횟수 제한. 새 토큰 발급(이전 것은 superseded). 재발송 횟수는 최초 발송을 제외하고 resendMaxTotal 회까지 */
export async function resendGuardianConsent(userId: string, now: Date = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const [u] = await tx.select({ id: users.id, displayName: users.displayName, guardianStatus: users.guardianStatus })
      .from(users).where(eq(users.id, userId)).for("update");
    if (!u) return { ok: false as const, error: "사용자를 찾을 수 없습니다" };
    if (u.guardianStatus !== "pending") return { ok: false as const, error: "재발송할 수 없는 상태입니다" };
    const [last] = await tx.select().from(guardianConsents).where(eq(guardianConsents.userId, userId))
      .orderBy(desc(guardianConsents.requestedAt)).limit(1);
    if (!last) return { ok: false as const, error: "동의 요청 기록이 없습니다" };
    const waitMs = GUARDIAN.resendMinIntervalMinutes * MIN - (now.getTime() - last.requestedAt.getTime());
    if (waitMs > 0) return { ok: false as const, error: `재발송은 ${Math.ceil(waitMs / MIN)}분 뒤에 다시 시도할 수 있습니다` };
    const total = await tx.$count(guardianConsents, eq(guardianConsents.userId, userId));
    if (total - 1 >= GUARDIAN.resendMaxTotal) return { ok: false as const, error: "재발송 가능 횟수를 모두 사용했습니다" };
    await issueConsent(tx, u, last.guardianEmail, now);
    return { ok: true as const };
  });
}

/**
 * tick 작업: 만료 처리(expired) + purgeAfterDays 경과한 미동의 계정 삭제. 멱등.
 * 삭제는 users 행 cascade 에 의존한다. cascade 가 아닌 FK(questions.createdBy, benchmarks.createdBy, prize_awards.userId,
 * host_submissions.reviewerId, question_reports.handledBy)가 가리키는 사용자는 삭제 대상에서 제외한다
 * (보호자 제한 계정은 출제·경품·운영 처리가 불가능하므로 정상적으로는 해당 없음 — 방어적 처리).
 * 파기된 계정의 보호자 이메일이 다른 요청에 쓰이지 않으면 해당 outbox 메일도 삭제한다.
 */
export async function expireAndPurgeConsents(now: Date = new Date()): Promise<{ expired: number; purged: number }> {
  const expiredRows = await db.update(guardianConsents).set({ status: "expired" })
    .where(and(eq(guardianConsents.status, "pending"), lte(guardianConsents.expiresAt, now)))
    .returning({ id: guardianConsents.id });

  const cutoff = new Date(now.getTime() - GUARDIAN.purgeAfterDays * DAY);
  const candidates = await db.select({ id: users.id }).from(users).where(and(
    inArray(users.guardianStatus, ["pending", "rejected"]),
    lte(users.createdAt, cutoff),
    notExists(db.select({ x: questions.id }).from(questions).where(eq(questions.createdBy, users.id))),
    notExists(db.select({ x: benchmarks.id }).from(benchmarks).where(eq(benchmarks.createdBy, users.id))),
    notExists(db.select({ x: prizeAwards.id }).from(prizeAwards).where(eq(prizeAwards.userId, users.id))),
    notExists(db.select({ x: hostSubmissions.id }).from(hostSubmissions).where(eq(hostSubmissions.reviewerId, users.id))),
    notExists(db.select({ x: questionReports.id }).from(questionReports).where(eq(questionReports.handledBy, users.id))),
  ));
  if (candidates.length === 0) return { expired: expiredRows.length, purged: 0 };
  const ids = candidates.map((c) => c.id);

  const purged = await db.transaction(async (tx) => {
    const emails = [...new Set((await tx.select({ e: guardianConsents.guardianEmail }).from(guardianConsents)
      .where(inArray(guardianConsents.userId, ids))).map((r) => r.e))];
    const del = await tx.delete(users).where(and(inArray(users.id, ids), inArray(users.guardianStatus, ["pending", "rejected"])))
      .returning({ id: users.id });
    if (emails.length) {
      await tx.delete(emailOutbox).where(and(
        eq(emailOutbox.kind, "guardian_consent"),
        inArray(emailOutbox.toEmail, emails),
        notExists(tx.select({ x: guardianConsents.id }).from(guardianConsents).where(eq(guardianConsents.guardianEmail, emailOutbox.toEmail))),
      ));
    }
    return del.length;
  });
  return { expired: expiredRows.length, purged };
}
