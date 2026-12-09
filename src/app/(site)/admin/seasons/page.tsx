import { requireAdmin } from "@/lib/auth/session";
import { calcWithholding, listAwards, listSeasons } from "@/lib/admin/awards";
import { formatKst } from "@/lib/admin/datetime";
import { ActionForm, btnGhost } from "../_components/ActionForm";
import { cardCls, inputCls, tdCls, thCls } from "../_components/ui";
import { computeAwardsAction, createSeasonAction, markAwardAction } from "./actions";

const AWARD_LABEL = { pending: "대기", verified: "본인인증 완료", paid: "지급 완료", void: "무효" } as const;
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export default async function AdminSeasonsPage() {
  await requireAdmin();
  const seasons = await listSeasons();
  const awards = await Promise.all(seasons.map((s) => listAwards(s.id)));
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">시즌·경품</h1>
      <section className={cardCls}>
        <h2 className="mb-2 text-lg font-medium">시즌 만들기</h2>
        <ActionForm action={createSeasonAction} submitLabel="시즌 생성" className="grid max-w-2xl gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">이름<input className={inputCls} name="name" placeholder="2027 1분기" required /></label>
          <label className="flex flex-col gap-1 text-sm">스폰서 (선택)<input className={inputCls} name="sponsor" /></label>
          <label className="flex flex-col gap-1 text-sm">시작 (KST)<input className={inputCls} type="datetime-local" name="startsAt" required /></label>
          <label className="flex flex-col gap-1 text-sm">종료 (KST)<input className={inputCls} type="datetime-local" name="endsAt" required /></label>
          <label className="flex flex-col gap-1 text-sm">경품 예산 (원, 회사·스폰서 부담)<input className={inputCls} name="prizeBudgetKrw" inputMode="numeric" defaultValue="0" required /></label>
        </ActionForm>
      </section>

      {seasons.map((s, i) => (
        <section key={s.id} className={`${cardCls} flex flex-col gap-3`}>
          <div>
            <h2 className="text-lg font-medium">{s.name}</h2>
            <p className="text-sm text-zinc-500">{formatKst(s.startsAt)} ~ {formatKst(s.endsAt)} · 예산 {won(s.prizeBudgetKrw)}{s.sponsor && ` · 스폰서 ${s.sponsor}`}</p>
          </div>
          <ActionForm action={computeAwardsAction} submitLabel="경품 산정 실행" confirm="시즌 브라이어 순위대로 경품을 산정합니다 (대기 상태 산정은 다시 계산됩니다). 진행할까요?" className="flex max-w-xl flex-col gap-2">
            <input type="hidden" name="seasonId" value={s.id} />
            <label className="flex flex-col gap-1 text-sm">상금표 (순위순, 원 단위, 쉼표 구분)
              <input className={inputCls} name="prizeTable" defaultValue="300000, 200000, 100000" required /></label>
            <p className="text-xs text-zinc-500">추첨 없음 — 순위만. 차단·어뷰징 의심(확인 필요/확정) 사용자는 건너뛰고 다음 순위가 받습니다. 시즌 종료 후에만 실행 가능.</p>
          </ActionForm>
          <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm">
            <thead className="border-b border-zinc-200 dark:border-zinc-800"><tr>
              <th className={thCls}>순위</th><th className={thCls}>수상자</th><th className={thCls}>금액</th>
              <th className={thCls}>원천징수(참고)</th><th className={thCls}>상태</th><th className={thCls}>변경</th></tr></thead>
            <tbody>
              {awards[i].map((a) => {
                const w = calcWithholding(a.amountKrw);
                return (
                  <tr key={a.id} className="border-b border-zinc-100 dark:border-zinc-900">
                    <td className={tdCls}>{a.rank}</td>
                    <td className={tdCls}>{a.displayName}<div className="text-xs text-zinc-500">{a.email} · 본인인증 {a.identityVerified ? "완료" : "미완료"}</div></td>
                    <td className={tdCls}>{won(a.amountKrw)}</td>
                    <td className={tdCls}>{won(a.withholdingKrw)}<div className="text-xs text-zinc-500">실수령 {won(a.amountKrw - a.withholdingKrw)}{w.withholdingKrw !== a.withholdingKrw && " (산식 변경됨)"}</div></td>
                    <td className={tdCls}>{AWARD_LABEL[a.status]}</td>
                    <td className={tdCls}>
                      <div className="flex flex-wrap gap-1">
                        {(["verified", "paid", "void"] as const).filter((st) => st !== a.status).map((st) => (
                          <ActionForm key={st} action={markAwardAction} submitLabel={AWARD_LABEL[st]} buttonClassName={btnGhost} className="flex flex-col"
                            confirm={st === "void" ? "무효 처리할까요?" : undefined}>
                            <input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value={st} />
                          </ActionForm>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {awards[i].length === 0 && <tr><td className={tdCls} colSpan={6}>아직 산정된 경품이 없습니다.</td></tr>}
            </tbody>
          </table></div>
          <p className="text-xs text-zinc-500">원천징수는 기타소득 22%(소득세 20%+지방소득세 2%), 필요경비 미적용 가정의 참고값입니다. 필요경비 80% 의제 적용 여부는 세무사 확인 필요.</p>
        </section>
      ))}
    </div>
  );
}
