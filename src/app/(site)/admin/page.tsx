import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { disputes } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { countOpenFlags } from "@/lib/admin/abuse";
import { listPendingResolutions } from "@/lib/admin/questions";
import { formatKst } from "@/lib/admin/datetime";
import { cardCls } from "./_components/ui";

export default async function AdminDashboard() {
  await requireAdmin();
  const [pending, [d], flags] = await Promise.all([
    listPendingResolutions(),
    db.select({ n: sql<number>`count(*)::int` }).from(disputes).where(eq(disputes.status, "open")),
    countOpenFlags(),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">관리자 대시보드</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/admin/questions" className={cardCls}><div className="text-3xl font-semibold">{pending.length}</div><div className="text-sm text-zinc-500">판정 대기 (판정 예정일 지남)</div></Link>
        <Link href="/admin/disputes" className={cardCls}><div className="text-3xl font-semibold">{d.n}</div><div className="text-sm text-zinc-500">처리 대기 이의제기</div></Link>
        <Link href="/admin/abuse" className={cardCls}><div className="text-3xl font-semibold">{flags}</div><div className="text-sm text-zinc-500">확인 필요한 어뷰징 플래그</div></Link>
      </div>
      <section>
        <h2 className="mb-2 text-lg font-medium">판정 대기 질문</h2>
        {pending.length === 0 ? <p className="text-sm text-zinc-500">없습니다.</p> : (
          <ul className="flex flex-col gap-1 text-sm">
            {pending.map((q) => (
              <li key={q.id}><Link className="underline" href={`/admin/questions/${q.id}`}>{q.title}</Link>
                <span className="ml-2 text-zinc-500">판정 예정 {formatKst(q.resolveBy)}</span></li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-wrap gap-3 text-sm">
        <Link className="underline" href="/admin/questions/new">새 질문 만들기</Link>
        <Link className="underline" href="/admin/seasons">시즌·경품 관리</Link>
      </section>
    </div>
  );
}
