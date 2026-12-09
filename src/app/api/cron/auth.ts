import { timingSafeEqual } from "node:crypto";

export type CronAuth = "ok" | "unauthorized" | "not_configured";

/** Authorization: Bearer <CRON_SECRET> 검사. 비밀값 미설정이면 not_configured(503). 상수시간 비교 */
export function checkCronAuth(header: string | null | undefined, secret: string | undefined): CronAuth {
  if (!secret) return "not_configured";
  const m = /^Bearer (.+)$/.exec(header ?? "");
  if (!m) return "unauthorized";
  const a = Buffer.from(m[1]);
  const b = Buffer.from(secret);
  // 길이가 달라도 같은 비용으로 비교하도록 패딩 후 길이도 함께 검사
  const len = Math.max(a.length, b.length);
  const pa = Buffer.alloc(len); a.copy(pa);
  const pb = Buffer.alloc(len); b.copy(pb);
  return timingSafeEqual(pa, pb) && a.length === b.length ? "ok" : "unauthorized";
}
