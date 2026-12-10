"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import type { AuthState } from "@/lib/auth/actions";

type Props = {
  mode: "login" | "signup";
  action: (s: AuthState, fd: FormData) => Promise<AuthState>;
  next?: string;
};

export function AuthForm({ mode, action, next }: Props) {
  const [birthYear, setBirthYear] = useState("");
  // 보수적 판단: 출생연도만으로는 생일을 알 수 없어 (올해 - 출생연도 - 1) < 14 이면 보호자 동의 필요 (서버가 최종 판정)
  const minor = birthYear !== "" && new Date().getFullYear() - Number(birthYear) - 1 < 14;
  const [state, formAction, pending] = useActionState(action, undefined);
  const input = "w-full rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
  return (
    <form action={formAction} className="mx-auto mt-12 flex max-w-sm flex-col gap-3">
      <h1 className="text-2xl font-semibold">{mode === "login" ? "로그인" : "회원가입"}</h1>
      {next && <input type="hidden" name="next" value={next} />}
      <input className={input} name="email" type="email" aria-label="이메일" placeholder="이메일" required autoComplete="email" />
      {mode === "signup" && (
        <input className={input} name="displayName" aria-label="닉네임" placeholder="닉네임 (순위표에 공개)" required />
      )}
      {mode === "signup" && (
        <select className={input} name="birthYear" aria-label="출생연도" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} required>
          <option value="" disabled>출생연도 (연령 확인용, 비공개)</option>
          {Array.from({ length: 100 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={y}>{y}년</option>)}
        </select>
      )}
      {mode === "signup" && minor && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          <p className="mb-2">만 14세 미만은 보호자(법정대리인)의 동의가 필요합니다. 보호자 이메일로 동의 요청을 보내며, 동의 전에는 예측·순위 참여가 제한됩니다.</p>
          <input className={input} name="guardianEmail" type="email" aria-label="보호자 이메일" placeholder="보호자 이메일" required />
        </div>
      )}
      <input className={input} name="password" type="password" aria-label="비밀번호" placeholder="비밀번호 (8자 이상)" required
        autoComplete={mode === "login" ? "current-password" : "new-password"} />
      {mode === "signup" && (
        <label className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <input type="checkbox" name="agree" className="mt-1" />
          <span>
            <Link href="/terms" className="underline">이용약관</Link>과{" "}
            <Link href="/rules" className="underline">예측 규칙</Link>에 동의합니다.
            참가비·유료 포인트·현금화는 없습니다.
          </span>
        </label>
      )}
      {state?.error && <p className="text-sm text-red-600" role="alert">{state.error}</p>}
      <button disabled={pending} className="rounded-md bg-zinc-900 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
        {pending ? "처리 중…" : mode === "login" ? "로그인" : "가입하기"}
      </button>
      <p className="text-sm text-zinc-500">
        {mode === "login"
          ? <>계정이 없나요? <Link href="/signup" className="underline">회원가입</Link></>
          : <>이미 계정이 있나요? <Link href="/login" className="underline">로그인</Link></>}
      </p>
    </form>
  );
}
