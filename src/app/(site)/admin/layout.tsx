import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "관리자" };

const NAV = [
  ["/admin", "대시보드"], ["/admin/questions", "질문"], ["/admin/disputes", "이의제기"],
  ["/admin/abuse", "어뷰징"], ["/admin/members", "회원"], ["/admin/seasons", "시즌·경품"],
  ["/admin/hosting", "이용자 출제"], ["/admin/outbox", "발송 대기 메일"],
  ["/admin/api-keys", "API 키"], ["/admin/benchmarks", "비교 확률"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="flex flex-col gap-4">
      <nav className="flex flex-wrap gap-3 border-b border-zinc-200 pb-2 text-sm dark:border-zinc-800">
        <span className="font-semibold">관리자</span>
        {NAV.map(([href, label]) => <Link key={href} href={href} className="underline-offset-4 hover:underline">{label}</Link>)}
      </nav>
      {children}
    </div>
  );
}
