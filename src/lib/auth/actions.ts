"use server";
import { redirect } from "next/navigation";
import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, verifyPassword } from "./password";
import { clientIp, createSession, destroySession } from "./session";

export type AuthState = { error?: string } | undefined;

const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email("이메일 형식이 아닙니다"),
  password: z.string().min(8, "비밀번호는 8자 이상"),
  displayName: z.string().trim().min(2, "닉네임은 2자 이상").max(20, "닉네임은 20자 이하")
    .regex(/^[\p{L}\p{N}_-]+$/u, "닉네임은 글자·숫자·_·- 만"),
  agree: z.literal("on", { message: "이용약관과 예측 규칙에 동의해야 합니다" }),
});

export async function signup(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password, displayName } = parsed.data;
  const dup = await db.select({ id: users.id }).from(users)
    .where(or(eq(users.email, email), eq(users.displayName, displayName))).limit(1);
  if (dup.length) return { error: "이미 사용 중인 이메일 또는 닉네임입니다" };
  const [u] = await db.insert(users).values({
    email, displayName, passwordHash: await hashPassword(password), signupIp: await clientIp(),
  }).returning({ id: users.id });
  await createSession(u.id);
  redirect("/");
}

export async function login(_: AuthState, fd: FormData): Promise<AuthState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!u || !(await verifyPassword(password, u.passwordHash)))
    return { error: "이메일 또는 비밀번호가 맞지 않습니다" };
  await createSession(u.id);
  const next = String(fd.get("next") ?? "/");
  // 오픈 리다이렉트 방지: "/path" 만 허용, "//host" 와 "/\\host" 는 거부
  redirect(/^\/(?![\/\\])/.test(next) ? next : "/");
}

export async function logout() {
  await destroySession();
  redirect("/");
}
