import "server-only";
import { headers } from "next/headers";

/** 절대 URL 기준 주소. 운영은 NEXT_PUBLIC_SITE_URL 필수(위젯 iframe 안 링크용), 없으면 요청 Host 로 추정 */
export async function siteOrigin(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
