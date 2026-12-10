"use server";
import { redirect } from "next/navigation";
import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, verifyPassword } from "./password";
import { clientIp, createSession, destroySession } from "./session";
import { canSignUp, needsGuardianConsent } from "@/lib/policy/age";
import { requestGuardianConsent } from "@/lib/guardian";
import { checkUserText } from "@/lib/compliance";
import { loginBlocked, recordLoginAttempt } from "./throttle";

/** 존재하지 않는 계정용 더미 bcrypt 해시 (실제 bcrypt cost 10 해시) */
const DUMMY_HASH = "$2b$10$sYi63/5RudxDo2m5hLMmBeTNFqnumh5FT9fA1CT.VeaGmu9SNKzHG";

export type AuthState = { error?: string } | undefined;

const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email("이메일 형식이 아닙니다"),
  password: z.string().min(8, "비밀번호는 8자 이상"),
  displayName: z.string().trim().min(2, "닉네임은 2자 이상").max(20, "닉네임은 20자 이하")
    .regex(/^[\p{L}\p{N}_-]+$/u, "닉네임은 글자·숫자·_·- 만"),
  birthYear: z.coerce.number({ message: "출생연도를 선택해 주세요" }).int(),
  guardianEmail: z.string().trim().toLowerCase().optional(),
  agree: z.literal("on", { message: "이용약관과 예측 규칙에 동의해야 합니다" }),
});

export async function signup(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password, displayName, birthYear } = parsed.data;
  const age = canSignUp(birthYear);
  if (!age.ok) return { error: age.reason };
  const minor = needsGuardianConsent(birthYear);
  const guardianEmail = parsed.data.guardianEmail ?? "";
  if (minor) {
    if (!z.string().email().safeParse(guardianEmail).success) return { error: "만 14세 미만은 보호자 이메일이 필요합니다" };
    if (guardianEmail === email) return { error: "보호자 이메일은 본인 이메일과 달라야 합니다" };
  }
  const nameCheck = checkUserText(displayName);
  if (!nameCheck.ok) return { error: "사용할 수 없는 닉네임입니다: " + nameCheck.issues[0].message };
  const dup = await db.select({ id: users.id }).from(users)
    .where(or(eq(users.email, email), eq(users.displayName, displayName))).limit(1);
  if (dup.length) return { error: "이미 사용 중인 이메일 또는 닉네임입니다" };
  const [u] = await db.insert(users).values({
    email, displayName, birthYear, guardianStatus: minor ? "pending" : "none", passwordHash: await hashPassword(password), signupIp: await clientIp(),
  }).returning({ id: users.id });
  await createSession(u.id);
  if (minor) {
    // 요청 실패해도 계정은 pending 으로 남고, /guardian/pending 에서 재발송할 수 있다
    try { await requestGuardianConsent({ userId: u.id, guardianEmail }); } catch (e) { console.error("guardian consent request failed", e); }
    redirect("/guardian/pending");
  }
  redirect("/");
}

export async function login(_: AuthState, fd: FormData): Promise<AuthState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const ip = await clientIp();
  if (await loginBlocked(email, ip))
    return { error: "로그인 시도가 너무 많습니다. 15분 뒤 다시 시도하세요" };
  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // 계정 유무와 관계없이 bcrypt 를 한 번 돌려 응답 시간으로 가입 여부가 드러나지 않게 한다
  const ok = await verifyPassword(password, u?.passwordHash ?? DUMMY_HASH);
  await recordLoginAttempt(email, ip, Boolean(u && ok));
  if (!u || !ok) return { error: "이메일 또는 비밀번호가 맞지 않습니다" };
  await createSession(u.id);
  const next = String(fd.get("next") ?? "/");
  // 오픈 리다이렉트 방지: "/path" 만 허용, "//host" 와 "/\\host" 는 거부
  redirect(/^\/(?![\/\\])/.test(next) ? next : "/");
}

export async function logout() {
  await destroySession();
  redirect("/");
}
