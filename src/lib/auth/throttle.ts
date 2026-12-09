import "server-only";
import { and, count, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { loginAttempts } from "@/db/schema";
import { isLoginBlocked, LOGIN_WINDOW_MS } from "./throttle-logic";

/** 최근 15분 실패 횟수로 차단 여부. 성공한 로그인 이후의 실패만 세지는 않음(단순 창 방식) */
export async function loginBlocked(email: string, ip: string | null): Promise<boolean> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const [byEmail] = await db.select({ n: count() }).from(loginAttempts)
    .where(and(eq(loginAttempts.email, email), eq(loginAttempts.success, false), gt(loginAttempts.createdAt, since)));
  let ipFails = 0;
  if (ip) {
    const [byIp] = await db.select({ n: count() }).from(loginAttempts)
      .where(and(eq(loginAttempts.ip, ip), eq(loginAttempts.success, false), gt(loginAttempts.createdAt, since)));
    ipFails = byIp.n;
  }
  return isLoginBlocked(byEmail.n, ipFails);
}

export async function recordLoginAttempt(email: string, ip: string | null, success: boolean) {
  await db.insert(loginAttempts).values({ email, ip, success });
}
