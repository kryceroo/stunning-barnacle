/**
 * DB 스키마 — 팀장 소유. 팀원은 직접 수정하지 말고 필요한 변경은 보고서에 적을 것.
 * 설계 원칙(실행계획 법률 검토):
 *  - 참가비·포인트 판매·현금화·양도 없음 → 포인트/지갑 테이블 자체가 없다.
 *  - 국내 공직선거 질문 금지 → category 에 국내 선거가 없다.
 */
import {
  pgTable, uuid, text, integer, boolean, timestamp, real, jsonb, date,
  primaryKey, index, uniqueIndex, pgEnum,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["user", "admin"]);
/** 무료 | 유료(만 19세 이상 + 본인인증). 유료는 분석·편의 기능만, 출제권·경품 자격과 무관 */
export const guardianStatusEnum = pgEnum("guardian_status", ["none", "pending", "approved", "rejected"]);
export const questionOriginEnum = pgEnum("question_origin", ["official", "user"]);

export const membershipEnum = pgEnum("membership", ["free", "plus"]);

export const categoryEnum = pgEnum("category", [
  "us_china",        // 미·중 관계
  "russia_ukraine",  // 러시아·우크라이나
  "middle_east",     // 중동
  "us_politics",     // 미국 정치·선거
  "north_korea",     // 북한
  "japan_europe",    // 일본·유럽 정치
  "rates_tariffs",   // 주요국 금리·관세 결정
]);

export const questionStatusEnum = pgEnum("question_status", [
  "draft", "open", "closed", "resolved", "annulled",
]);

export const disputeStatusEnum = pgEnum("dispute_status", ["open", "accepted", "rejected"]);
export const flagStatusEnum = pgEnum("flag_status", ["open", "dismissed", "confirmed"]);
export const awardStatusEnum = pgEnum("award_status", ["pending", "verified", "paid", "void"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull().unique(),
  role: roleEnum("role").notNull().default("user"),
  /** 자가신고 출생연도 — 연령 정책용(최소 수집). 기존 계정은 null */
  birthYear: integer("birth_year"),
  membership: membershipEnum("membership").notNull().default("free"),
  /** 만 14세 미만 보호자 동의 상태. none=해당 없음(14세 이상), pending/rejected=기능 제한, approved=동의 완료 */
  guardianStatus: guardianStatusEnum("guardian_status").notNull().default("none"),
  membershipSince: timestamp("membership_since", { withTimezone: true }),
  signupIp: text("signup_ip"),
  /** 경품 수령 시에만 본인인증. 인증 완료 시각 */
  identityVerifiedAt: timestamp("identity_verified_at", { withTimezone: true }),
  /** 본인인증 CI 해시 — 1인 1계정 판별용. 원문 저장 금지 */
  identityHash: text("identity_hash").unique(),
  banned: boolean("banned").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  /** sha256(token) hex. 원본 토큰은 쿠키에만 */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ip: text("ip"),
  userAgent: text("user_agent"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const questions = pgTable("questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  category: categoryEnum("category").notNull(),
  /** 판정 기준 — 무엇이 YES인지 */
  resolutionCriteria: text("resolution_criteria").notNull(),
  /** 판정 출처 — 예: 공식 발표, 로이터·연합뉴스 보도 */
  resolutionSource: text("resolution_source").notNull(),
  status: questionStatusEnum("status").notNull().default("draft"),
  openAt: timestamp("open_at", { withTimezone: true }).notNull(),
  /** 예측 마감 */
  closeAt: timestamp("close_at", { withTimezone: true }).notNull(),
  /** 판정 예정일 */
  resolveBy: timestamp("resolve_by", { withTimezone: true }).notNull(),
  /** true=YES, false=NO, null=미판정 */
  outcome: boolean("outcome"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolutionNote: text("resolution_note"),
  createdBy: uuid("created_by").references(() => users.id),
  /** official=운영팀 출제, user=이용자 출제(승인 후 공개). 판정은 항상 운영팀 */
  origin: questionOriginEnum("origin").notNull().default("official"),
  /** 신고 누적·운영 조치로 임시 비공개. 공개 목록·API·사이트맵에서 제외 */
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  hiddenReason: text("hidden_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("questions_status_idx").on(t.status), index("questions_category_idx").on(t.category)]);

/** 예측 이력 — append-only. 사용자의 '현재 예측'은 가장 최근 행 */
export const forecasts = pgTable("forecasts", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** 1~99 정수 % */
  probability: integer("probability").notNull(),
  /** 근거 한 줄 (≤280자) */
  rationale: text("rationale"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("forecasts_q_user_time_idx").on(t.questionId, t.userId, t.createdAt),
  index("forecasts_q_time_idx").on(t.questionId, t.createdAt),
]);

/** 판정 시 계산되는 사용자별 질문 점수 (scoring 모듈이 기록) */
export const questionScores = pgTable("question_scores", {
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** 시간가중 브라이어 점수 0~1, 낮을수록 좋음 */
  brier: real("brier").notNull(),
  forecastCount: integer("forecast_count").notNull(),
  scoredAt: timestamp("scored_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.questionId, t.userId] }), index("qs_user_idx").on(t.userId)]);

/** 집계 확률 스냅샷 (시계열 그래프·위젯·B2B 피드용) */
export const aggregateSnapshots = pgTable("aggregate_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  /** 단순 평균 (0~1) */
  mean: real("mean").notNull(),
  /** 정예 예측 — 과거 정확도 가중 (0~1). 자격자 없으면 null */
  elite: real("elite"),
  forecasterCount: integer("forecaster_count").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("agg_q_time_idx").on(t.questionId, t.createdAt)]);

/** 판정 이의제기 — 판정 후 48시간 */
export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  status: disputeStatusEnum("status").notNull().default("open"),
  adminNote: text("admin_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  handledAt: timestamp("handled_at", { withTimezone: true }),
}, (t) => [uniqueIndex("disputes_one_per_user").on(t.questionId, t.userId)]);

/** 분기 시즌 */
export const seasons = pgTable("seasons", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  /** 회사·스폰서 예산 — 참가자 돈 아님 */
  prizeBudgetKrw: integer("prize_budget_krw").notNull().default(0),
  sponsor: text("sponsor"),
});

/** 시즌 경품 — 정확도 상위자 지급. 추첨 없음 */
export const prizeAwards = pgTable("prize_awards", {
  id: uuid("id").primaryKey().defaultRandom(),
  seasonId: uuid("season_id").notNull().references(() => seasons.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  rank: integer("rank").notNull(),
  amountKrw: integer("amount_krw").notNull(),
  /** 기타소득 원천징수 합계(소득세+지방소득세, 원). 기타소득금액이 건별 5만원 초과면 전액 과세 — 계산은 lib/admin/awards-logic.ts */
  withholdingKrw: integer("withholding_krw").notNull().default(0),
  status: awardStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("awards_season_user").on(t.seasonId, t.userId)]);

/** 어뷰징(다계정 등) 탐지 결과 */
export const abuseFlags = pgTable("abuse_flags", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  status: flagStatusEnum("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** B2B API 키 (2단계 유료 API 대비, MVP는 무료 파일럿용) */
export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgName: text("org_name").notNull(),
  /** sha256(원본 키) hex. 원본은 발급 시 한 번만 보여줌 */
  keyHash: text("key_hash").notNull().unique(),
  /** 화면 표시용 앞 8자 (예: fk_live_ab12cd34) */
  keyPrefix: text("key_prefix").notNull().default(""),
  /** pilot(무료 파일럿) | paid */
  plan: text("plan").notNull().default("pilot"),
  /** 분당 요청 한도 */
  rateLimitPerMin: integer("rate_limit_per_min").notNull().default(60),
  note: text("note"),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

/** B2B API 호출 기록 — 사용량 제한·과금 근거 */
export const apiUsage = pgTable("api_usage", {
  id: uuid("id").primaryKey().defaultRandom(),
  apiKeyId: uuid("api_key_id").notNull().references(() => apiKeys.id, { onDelete: "cascade" }),
  path: text("path").notNull(),
  status: integer("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("api_usage_key_time_idx").on(t.apiKeyId, t.createdAt)]);

/** 외부 비교 확률 — 같은 질문에 대한 해외 예측시장·언론 전망 (정확도 비교표·영업자료용) */
export const benchmarks = pgTable("benchmarks", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  /** 예: Polymarket, Kalshi, Metaculus, 연합뉴스 전망 */
  source: text("source").notNull(),
  /** 0~1 */
  probability: real("probability").notNull(),
  /** 관측 시각 — 정확도 비교는 마감 직전 값 사용 */
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
  url: text("url"),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("benchmarks_q_idx").on(t.questionId, t.observedAt)]);

/** 로그인 시도 기록 — 무차별 대입 차단 (팀장 소유) */
export const loginAttempts = pgTable("login_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  ip: text("ip"),
  success: boolean("success").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("login_attempts_email_time_idx").on(t.email, t.createdAt), index("login_attempts_ip_time_idx").on(t.ip, t.createdAt)]);

/** 정기 작업 실행 기록 */
export const jobRuns = pgTable("job_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  job: text("job").notNull(),
  ok: boolean("ok").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [index("job_runs_job_time_idx").on(t.job, t.startedAt)]);

export type User = typeof users.$inferSelect;
export type ApiKey = typeof apiKeys.$inferSelect;
export type Benchmark = typeof benchmarks.$inferSelect;
export type Question = typeof questions.$inferSelect;
export type Forecast = typeof forecasts.$inferSelect;
export type Category = (typeof categoryEnum.enumValues)[number];
export type QuestionStatus = (typeof questionStatusEnum.enumValues)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  us_china: "미·중 관계",
  russia_ukraine: "러시아·우크라이나",
  middle_east: "중동",
  us_politics: "미국 정치·선거",
  north_korea: "북한",
  japan_europe: "일본·유럽 정치",
  rates_tariffs: "금리·관세",
};

/* ───────── 게임 요소 (4차) — 규칙 상수는 src/lib/gamification/rules.ts ───────── */

/** 경험치 이벤트 — (사용자, 종류, 참조) 유일 → 멱등 지급. kind: forecast | rationale | settle | contrarian */
export const xpEvents = pgTable("xp_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  /** 보통 questionId */
  refId: text("ref_id").notNull().default(""),
  xp: integer("xp").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("xp_events_unique").on(t.userId, t.kind, t.refId),
  index("xp_events_user_time_idx").on(t.userId, t.createdAt),
]);

export const userProgress = pgTable("user_progress", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  totalXp: integer("total_xp").notNull().default(0),
  /** 0=브론즈 … 5=마스터 */
  leagueTier: integer("league_tier").notNull().default(0),
  streakWeeks: integer("streak_weeks").notNull().default(0),
  bestStreakWeeks: integer("best_streak_weeks").notNull().default(0),
  streakFreezes: integer("streak_freezes").notNull().default(0),
  /** 연속 기록에 마지막으로 반영된 주의 월요일(KST) */
  lastStreakWeek: date("last_streak_week", { mode: "string" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** 주간 리그 조 (같은 주·같은 티어, 최대 30명) */
export const leagueCohorts = pgTable("league_cohorts", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** 해당 주 월요일(KST) YYYY-MM-DD */
  weekStart: date("week_start", { mode: "string" }).notNull(),
  tier: integer("tier").notNull(),
  /** open | closed */
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("league_cohorts_week_tier_idx").on(t.weekStart, t.tier)]);

export const leagueMembers = pgTable("league_members", {
  cohortId: uuid("cohort_id").notNull().references(() => leagueCohorts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  weekStart: date("week_start", { mode: "string" }).notNull(),
  /** 주 마감 시 확정. 진행 중에는 xp_events 로 실시간 계산 */
  finalXp: integer("final_xp"),
  finalRank: integer("final_rank"),
  /** promoted | demoted | stayed */
  result: text("result"),
}, (t) => [
  primaryKey({ columns: [t.cohortId, t.userId] }),
  uniqueIndex("league_members_user_week").on(t.userId, t.weekStart),
]);

/** 배지 — 결정적 조건으로만 지급(랜덤 없음). (사용자, 배지, 참조) 유일 */
export const userBadges = pgTable("user_badges", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  badgeKey: text("badge_key").notNull(),
  ref: text("ref").notNull().default(""),
  earnedAt: timestamp("earned_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.badgeKey, t.ref] })]);


/** 만 14세 미만 보호자 동의 요청. 토큰은 sha256 해시만 저장 */
export const guardianConsents = pgTable("guardian_consents", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  guardianEmail: text("guardian_email").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  /** pending | approved | rejected | expired | superseded */
  status: text("status").notNull().default("pending"),
  /** email_token(임시 — 법적 충분성 미확인) | phone | card | ... */
  method: text("method").notNull().default("email_token"),
  consentVersion: text("consent_version").notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decidedIp: text("decided_ip"),
}, (t) => [index("guardian_consents_user_idx").on(t.userId)]);

/** 발송 대기 메일. 실제 발송 연동(Resend 등) 전에는 관리자가 링크를 확인·전달 */
export const emailOutbox = pgTable("email_outbox", {
  id: uuid("id").primaryKey().defaultRandom(),
  toEmail: text("to_email").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  kind: text("kind").notNull(),
  /** queued | sent | failed */
  status: text("status").notNull().default("queued"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
}, (t) => [index("email_outbox_status_idx").on(t.status)]);

/** 이용자 출제 권한. 자격 충족 시 자동 부여(source=auto) 또는 운영자 부여. 정지는 운영자만 */
export const hostRights = pgTable("host_rights", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  /** active | suspended */
  status: text("status").notNull().default("active"),
  /** auto | admin */
  source: text("source").notNull().default("auto"),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspendedReason: text("suspended_reason"),
});

/** 이용자 출제 제출·심사 이력. 질문은 draft 로 생성되고 승인 시 공개 */
export const hostSubmissions = pgTable("host_submissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  hostId: uuid("host_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  questionId: uuid("question_id").notNull().unique().references(() => questions.id, { onDelete: "cascade" }),
  /** submitted | approved | rejected | withdrawn */
  status: text("status").notNull().default("submitted"),
  reviewerId: uuid("reviewer_id").references(() => users.id),
  reviewNote: text("review_note"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  /** 제출 주(월요일 KST) — 주간 제출 한도 계산용 */
  weekStart: date("week_start", { mode: "string" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("host_submissions_host_idx").on(t.hostId, t.weekStart), index("host_submissions_status_idx").on(t.status)]);

/** 질문 신고. 사용자당 질문당 1건 */
export const questionReports = pgTable("question_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  reporterId: uuid("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** defamation | election | illegal | misleading | other */
  reason: text("reason").notNull(),
  detail: text("detail").notNull().default(""),
  /** open | actioned | dismissed */
  status: text("status").notNull().default("open"),
  handledBy: uuid("handled_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  handledAt: timestamp("handled_at", { withTimezone: true }),
}, (t) => [uniqueIndex("question_reports_q_user").on(t.questionId, t.reporterId), index("question_reports_status_idx").on(t.status)]);
