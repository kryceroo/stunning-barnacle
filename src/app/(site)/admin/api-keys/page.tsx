import { requireAdmin } from "@/lib/auth/session";
import { listApiKeys } from "@/lib/apikeys";
import { formatKst } from "@/lib/admin/datetime";
import { ActionForm, btnDanger } from "../_components/ActionForm";
import { tdCls, thCls } from "../_components/ui";
import { IssueForm } from "./IssueForm";
import { revokeKeyAction } from "./actions";

export const metadata = { title: "API 키 · 관리자" };

export default async function AdminApiKeysPage() {
  await requireAdmin();
  const keys = await listApiKeys();
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">API 키</h1>
      <IssueForm />
      <div className="overflow-x-auto">
        <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm">
          <thead><tr className="border-b border-zinc-200 dark:border-zinc-800">
            {["조직", "접두사", "플랜", "분당 한도", "최근 사용", "30일 호출", "상태", ""].map((h) => <th key={h} className={thCls}>{h}</th>)}
          </tr></thead>
          <tbody>
            {keys.length === 0 && <tr><td className={tdCls} colSpan={8}>발급된 키가 없습니다.</td></tr>}
            {keys.map((k) => (
              <tr key={k.id} className="border-b border-zinc-100 dark:border-zinc-900">
                <td className={tdCls}>{k.orgName}{k.note && <div className="text-xs text-zinc-500">{k.note}</div>}</td>
                <td className={`${tdCls} font-mono`}>{k.keyPrefix}…</td>
                <td className={tdCls}>{k.plan === "paid" ? "유료" : "파일럿"}</td>
                <td className={tdCls}>{k.rateLimitPerMin}</td>
                <td className={tdCls}>{formatKst(k.lastUsedAt)}</td>
                <td className={tdCls}>{k.calls30d.toLocaleString("ko-KR")}</td>
                <td className={tdCls}>{k.revokedAt ? `폐기 (${formatKst(k.revokedAt)})` : "사용 중"}</td>
                <td className={tdCls}>
                  {!k.revokedAt && (
                    <ActionForm action={revokeKeyAction} submitLabel="폐기" buttonClassName={btnDanger}
                      confirm={`${k.orgName} 키(${k.keyPrefix}…)를 폐기할까요? 되돌릴 수 없습니다.`}>
                      <input type="hidden" name="id" value={k.id} />
                    </ActionForm>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </div>
  );
}
