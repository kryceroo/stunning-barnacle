/** 질문 관리 순수 로직 (DB 없음) — 테스트 대상 */
import type { QuestionStatus } from "@/db/schema";

const RANDOM_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

export function randomSuffix(len = 6, rnd: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < len; i++) s += RANDOM_CHARS[Math.floor(rnd() * RANDOM_CHARS.length)];
  return s;
}

/** 제목에서 영문·숫자만 뽑아 slug 생성. 영문·숫자가 없거나 너무 짧으면 짧은 랜덤 */
export function baseSlug(title: string, rnd: () => number = Math.random): string {
  const s = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  if (s.length < 3) return `q-${randomSuffix(6, rnd)}`;
  return s;
}

/** 중복 시 시도 횟수별 후보: 0 → base, 1~4 → base-2..5, 그 이후 base-랜덤 */
export function slugCandidate(base: string, attempt: number, rnd: () => number = Math.random): string {
  if (attempt <= 0) return base;
  if (attempt < 5) return `${base}-${attempt + 1}`;
  return `${base}-${randomSuffix(4, rnd)}`;
}

/** openAt < closeAt <= resolveBy. 문제 없으면 null */
export function validateDates(d: { openAt: Date; closeAt: Date; resolveBy: Date }): string | null {
  const ts = [d.openAt, d.closeAt, d.resolveBy].map((x) => x.getTime());
  if (ts.some((t) => Number.isNaN(t))) return "날짜 형식이 올바르지 않습니다";
  if (!(ts[0] < ts[1])) return "예측 시작은 예측 마감보다 빨라야 합니다";
  if (!(ts[1] <= ts[2])) return "판정 예정일은 예측 마감 이후여야 합니다";
  return null;
}

export type QuestionFieldInput = {
  title: string; description: string; resolutionCriteria: string; resolutionSource: string;
};

/** 필수 항목·길이 검증. 오류 메시지 목록 */
export function validateQuestionFields(q: QuestionFieldInput): string[] {
  const errs: string[] = [];
  const t = q.title.trim();
  if (t.length < 5 || t.length > 120) errs.push("제목은 5~120자여야 합니다");
  if (q.description.length > 4000) errs.push("설명은 4000자 이하여야 합니다");
  if (q.resolutionCriteria.trim().length < 10) errs.push("판정 기준은 10자 이상 입력하세요 (무엇이 YES 인지)");
  if (q.resolutionCriteria.length > 4000) errs.push("판정 기준은 4000자 이하여야 합니다");
  if (q.resolutionSource.trim().length < 2) errs.push("판정 출처를 입력하세요");
  if (q.resolutionSource.length > 500) errs.push("판정 출처는 500자 이하여야 합니다");
  return errs;
}

export const EDITABLE_STATUSES: QuestionStatus[] = ["draft", "open"];

export function canEditStatus(s: QuestionStatus): boolean {
  return EDITABLE_STATUSES.includes(s);
}

export type QuestionAction = "publish" | "close" | "resolve" | "annul" | "reopen";

/** 상태 전이 허용 표. open 질문의 판정은 마감 시각이 지났을 때만(별도 검사) */
export function canApply(action: QuestionAction, status: QuestionStatus): boolean {
  switch (action) {
    case "publish": return status === "draft";
    case "close": return status === "open";
    case "resolve": return status === "open" || status === "closed";
    case "annul": return status !== "annulled";
    case "reopen": return status === "resolved";
  }
}
