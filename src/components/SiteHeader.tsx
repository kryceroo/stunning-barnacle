import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { logout } from "@/lib/auth/actions";

export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="border-b border-zinc-200 dark:border-zinc-800">
      <nav aria-label="주 메뉴" className="mx-auto flex max-w-5xl items-center gap-x-5 gap-y-2 overflow-x-auto px-4 py-3 text-sm whitespace-nowrap">
        <Link href="/" className="font-semibold">국제정세 예측</Link>
        <Link href="/">질문</Link>
        <Link href="/leaderboard">순위</Link>
        <Link href="/league">리그</Link>
        <Link href="/host">출제</Link>
        <Link href="/dashboard">대시보드</Link>
        <Link href="/rules">규칙</Link>
        <Link href="/developers" className="hidden sm:inline">데이터 API</Link>
        <span className="ml-auto flex shrink-0 items-center gap-4">
          {user?.role === "admin" && <Link href="/admin">관리자</Link>}
          {user ? (
            <>
              <Link href="/me">{user.displayName}</Link>
              <form action={logout}><button className="text-zinc-500">로그아웃</button></form>
            </>
          ) : (
            <>
              <Link href="/login">로그인</Link>
              <Link href="/signup" className="rounded-md bg-zinc-900 px-3 py-1 text-white dark:bg-zinc-100 dark:text-zinc-900">가입</Link>
            </>
          )}
        </span>
      </nav>
    </header>
  );
}
