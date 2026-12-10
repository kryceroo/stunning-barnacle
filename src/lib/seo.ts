/** SEO·공유용 순수 헬퍼 (서버 전용 의존 없음 — sitemap·robots·OG 에서 공용) */

export const SITE_NAME = "국제정세 예측";

/** 절대 URL 기준 주소: NEXT_PUBLIC_SITE_URL 우선, 없으면 http://localhost:3000 */
export function siteBaseUrl(env: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  const v = env?.trim();
  return (v ? v : "http://localhost:3000").replace(/\/+$/, "");
}

export function absoluteUrl(path: string, base: string = siteBaseUrl()): string {
  return `${base.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

export function questionPath(slug: string): string {
  return `/questions/${encodeURIComponent(slug)}`;
}

/** 길이 초과 시 말줄임(…) 포함 max 글자 이내로 자른다 (코드포인트 기준) */
export function truncateTitle(text: string, max: number): string {
  const chars = Array.from(text.trim().replace(/\s+/g, " "));
  if (chars.length <= max) return chars.join("");
  return `${chars.slice(0, Math.max(max - 1, 0)).join("").trimEnd()}…`;
}

const pct = (p: number) => `${Math.round(p * 100)}%`;

function formatDateKo(d: Date): string {
  const k = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return `${k.getUTCFullYear()}년 ${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
}

export type DescriptionInput = {
  mean: number | null;
  forecasterCount: number;
  closeAt: Date;
  outcome: boolean | null;
  resolved: boolean;
};

/** 검색 결과·공유 카드용 설명 문구 */
export function buildQuestionDescription(i: DescriptionInput): string {
  const parts: string[] = [];
  if (i.resolved && i.outcome != null) parts.push(`판정 결과: ${i.outcome ? "YES" : "NO"}.`);
  if (i.mean != null) parts.push(`${i.resolved ? "최종" : "현재"} 평균 예측 ${pct(i.mean)}, 예측자 ${i.forecasterCount}명.`);
  else parts.push("아직 집계된 예측이 없습니다.");
  parts.push(`예측 마감 ${formatDateKo(i.closeAt)}.`);
  return parts.join(" ");
}
