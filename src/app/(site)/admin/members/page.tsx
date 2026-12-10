import { requireAdmin } from "@/lib/auth/session";
import { listMembers } from "@/lib/admin/members";
import { formatKst } from "@/lib/admin/datetime";
import { ActionForm, btnGhost } from "../_components/ActionForm";
import { cardCls } from "../_components/ui";
import { membershipAction } from "./actions";

export default async function AdminMembersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const { q } = await searchParams;
  const rows = await listMembers(q);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">회원 관리</h1>
      <form className="flex gap-2 text-sm" action="/admin/members">
        <input name="q" defaultValue={q ?? ""} placeholder="이메일 또는 닉네임" maxLength={60}
          className="w-64 rounded-md border border-zinc-300 px-2 py-1.5 dark:border-zinc-700 dark:bg-transparent" />
        <button className={btnGhost}>검색</button>
      </form>
      <p className="text-xs text-zinc-500">
        유료 회원은 편의 기능 전용이며 경품·순위·출제권과 무관합니다. 유료 지정은 만 19세 이상 + 본인인증 완료 회원만 가능합니다.
        나이는 출생연도만 알 수 있어 “가능한 최소 만 나이”로 표시합니다.
      </p>
      {rows.length === 0 && <p className="text-sm text-zinc-500">회원이 없습니다.</p>}
      {rows.map((m) => (
        <article key={m.id} className={`${cardCls} flex flex-col gap-2 text-sm`}>
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-medium">{m.displayName} <span className="font-normal text-zinc-500">({m.email}){m.role === "admin" && " · 관리자"}</span></span>
            <span className="text-zinc-500">가입 {formatKst(m.createdAt)}</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-zinc-700 dark:text-zinc-300">
            <span>출생연도 {m.birthYear ?? "미입력"}{m.minAge !== null && ` (최소 만 ${m.minAge}세)`}</span>
            <span>본인인증 {m.identityVerified ? "완료" : "미완료"}</span>
            <span>등급 {m.membership === "plus" ? `유료${m.membershipSince ? ` (${formatKst(m.membershipSince)}~)` : ""}` : "무료"}</span>
            <span>{m.banned ? "차단됨" : "정상"}</span>
            <span>어뷰징 플래그 {m.openFlags}건{m.openFlags > 0 && " (리그 제외 대상)"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {m.membership === "free" ? (
              <ActionForm action={membershipAction} submitLabel="유료 회원 지정" buttonClassName={btnGhost} className="flex flex-col">
                <input type="hidden" name="userId" value={m.id} /><input type="hidden" name="membership" value="plus" />
                {!m.canSubscribe && <p className="text-xs text-zinc-500">자격 미충족 시 지정이 거부됩니다</p>}
              </ActionForm>
            ) : (
              <ActionForm action={membershipAction} submitLabel="무료로 변경" buttonClassName={btnGhost} className="flex flex-col"
                confirm={`${m.displayName} 님을 무료 회원으로 변경할까요?`}>
                <input type="hidden" name="userId" value={m.id} /><input type="hidden" name="membership" value="free" />
              </ActionForm>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
