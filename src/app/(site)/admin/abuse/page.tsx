import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listFlags } from "@/lib/admin/abuse";
import { ABUSE_REASON_LABELS } from "@/lib/admin/abuse-logic";
import { formatKst } from "@/lib/admin/datetime";
import { ActionForm, btnDanger, btnGhost } from "../_components/ActionForm";
import { cardCls } from "../_components/ui";
import { banAction, flagStatusAction, scanAction } from "./actions";

const LABEL = { open: "확인 필요", dismissed: "기각", confirmed: "확정" } as const;

export default async function AdminAbusePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const { status } = await searchParams;
  const filter = status === "open" || status === "dismissed" || status === "confirmed" ? status : "open";
  const rows = await listFlags(filter);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">어뷰징 탐지</h1>
      <ActionForm action={scanAction} submitLabel="스캔 실행" pendingLabel="스캔 중…" className="flex flex-col gap-2" />
      <p className="text-xs text-zinc-500">규칙: ① 같은 가입 IP 24시간 내 3계정 이상 ② 같은 세션 IP 계정들이 5분 내·±2%p 같은 예측을 3질문 이상 반복 ③ 가입 1시간 내 20개 질문 이상 예측. 공용 IP(학교·회사)는 오탐 가능하니 근거를 확인하세요.</p>
      <div className="flex gap-3 text-sm">
        {(Object.keys(LABEL) as (keyof typeof LABEL)[]).map((s) => (
          <Link key={s} className={filter === s ? "font-semibold underline" : "underline"} href={`/admin/abuse?status=${s}`}>{LABEL[s]}</Link>
        ))}
      </div>
      {rows.length === 0 && <p className="text-sm text-zinc-500">플래그가 없습니다.</p>}
      {rows.map((f) => (
        <article key={f.id} className={`${cardCls} flex flex-col gap-2 text-sm`}>
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-medium">{f.displayName} <span className="font-normal text-zinc-500">({f.email}){f.banned && " · 차단됨"}</span></span>
            <span className="text-zinc-500">{formatKst(f.createdAt)} · {LABEL[f.status]}</span>
          </div>
          <p>{ABUSE_REASON_LABELS[f.reason] ?? f.reason}</p>
          <pre className="overflow-x-auto rounded bg-zinc-100 p-2 text-xs dark:bg-zinc-900">{JSON.stringify(f.details, null, 2)}</pre>
          <div className="flex flex-wrap gap-2">
            {(["confirmed", "dismissed", "open"] as const).filter((s) => s !== f.status).map((s) => (
              <ActionForm key={s} action={flagStatusAction} submitLabel={s === "confirmed" ? "확정" : s === "dismissed" ? "기각" : "다시 열기"} buttonClassName={btnGhost} className="flex flex-col">
                <input type="hidden" name="id" value={f.id} /><input type="hidden" name="status" value={s} />
              </ActionForm>
            ))}
            {f.banned ? (
              <ActionForm action={banAction} submitLabel="차단 해제" buttonClassName={btnGhost} className="flex flex-col">
                <input type="hidden" name="userId" value={f.userId} /><input type="hidden" name="unban" value="1" />
              </ActionForm>
            ) : (
              <ActionForm action={banAction} submitLabel="사용자 차단" buttonClassName={btnDanger} className="flex flex-col"
                confirm={`${f.displayName} 계정을 차단할까요? 로그인 세션이 모두 삭제됩니다.`}>
                <input type="hidden" name="userId" value={f.userId} />
              </ActionForm>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
