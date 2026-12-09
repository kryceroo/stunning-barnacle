import type { Metadata } from "next";

export const metadata: Metadata = { title: "예측 규칙" };

export default function RulesPage() {
  return (
    <article className="max-w-3xl space-y-6 text-sm leading-relaxed">
      <h1 className="text-2xl font-bold">예측 규칙</h1>

      <section><h2 className="text-lg font-semibold">1. 무료 서비스</h2>
        <ul className="list-disc pl-5">
          <li>참가비가 없고 누구나 무료로 예측할 수 있습니다.</li>
          <li>포인트 판매, 현금화, 이용자 간 양도는 없습니다. 그런 기능 자체가 서비스에 존재하지 않습니다.</li>
        </ul></section>

      <section><h2 className="text-lg font-semibold">2. 예측하는 방법</h2>
        <p>각 질문에 대해 &quot;YES가 될 확률&quot;을 1%에서 99% 사이 정수로 입력합니다. 마감 전에는 언제든 확률을 바꿀 수 있고, 모든 변경 이력이 기록됩니다. 점수에는 각 확률이 유지된 시간이 반영됩니다. 마감 후 입력은 무시됩니다.</p></section>

      <section><h2 className="text-lg font-semibold">3. 점수: 시간가중 브라이어</h2>
        <p>브라이어 점수는 (예측 확률 − 결과)<sup>2</sup> 입니다. 결과는 YES=1, NO=0 이고 <b>낮을수록 좋습니다</b>. 항상 50%로 답하면 0.25 입니다.</p>
        <p className="mt-2">질문별 점수는 첫 예측 시점부터 마감까지, 각 예측이 유지된 시간 비율로 가중평균합니다.</p>
        <div className="mt-2 rounded border border-zinc-200 p-3 dark:border-zinc-800">
          <p className="font-semibold">계산 예시</p>
          <p>첫 예측 후 마감까지 10일. 처음 4일은 60%, 이후 6일은 80%로 유지했고 결과가 YES 였다면:</p>
          <p className="mt-1 font-mono">0.4 × (0.6 − 1)² + 0.6 × (0.8 − 1)² = 0.4 × 0.16 + 0.6 × 0.04 = 0.088</p>
          <p className="mt-1">결과가 NO 였다면 0.4 × 0.36 + 0.6 × 0.64 = 0.528 입니다.</p>
        </div>
        <p className="mt-2">순위는 기간 내 판정된 질문의 평균 브라이어 오름차순입니다. 최소 판정 질문 수는 전체 5개, 월간 3개, 시즌 5개이며, 월 경계는 한국 시간(KST) 기준입니다.</p></section>

      <section><h2 className="text-lg font-semibold">4. 정예 예측</h2>
        <p>판정된 질문이 5개 이상인 이용자만 정예 집단에 포함됩니다. 각 이용자의 가중치는 <span className="font-mono">max(0, 0.25 − 평균 브라이어)</span> 이며, 이 가중치로 각 이용자의 최신 예측을 가중평균한 값이 &quot;정예 예측&quot;입니다. 가중치가 모두 0이면 정예 예측은 표시되지 않습니다. 단순 평균은 모든 이용자의 최신 예측을 동일하게 평균한 값입니다.</p></section>

      <section><h2 className="text-lg font-semibold">5. 시즌 경품</h2>
        <ul className="list-disc pl-5">
          <li>분기별 시즌의 정확도(브라이어) 상위자에게만 경품을 제공합니다. <b>무작위 추첨은 하지 않습니다.</b></li>
          <li>경품 예산은 운영자·후원사가 부담하며 참가자의 돈이 아닙니다.</li>
          <li>본인 확인은 경품 수령 단계에서만 진행합니다.</li>
          <li>경품 가액이 5만원을 초과하면 세법에 따라 기타소득세(지방소득세 포함)를 원천징수한 뒤 지급합니다.</li>
        </ul></section>

      <section><h2 className="text-lg font-semibold">6. 판정 기준·출처·이의제기</h2>
        <ul className="list-disc pl-5">
          <li>모든 질문에는 무엇이 YES 인지 밝힌 판정 기준과 판정 출처(공식 발표, 주요 통신사 보도 등)가 명시됩니다.</li>
          <li>판정 결과와 근거는 질문 페이지에 공개됩니다.</li>
          <li>판정 후 <b>48시간 이내</b>에 이의를 제기할 수 있고, 운영자가 검토해 수용·기각 사유를 남깁니다. 이용자당 질문별 1회입니다.</li>
          <li>질문 전제가 무너지거나 판정이 불가능하면 질문을 무효 처리하고 점수에서 제외합니다.</li>
        </ul></section>

      <section><h2 className="text-lg font-semibold">7. 다루지 않는 질문</h2>
        <p>국내 공직선거(대통령·국회의원·지방선거, 재보궐선거)의 결과나 국내 정당 지지도 질문은 다루지 않습니다. 해외 선거와 정책·외교 질문만 다룹니다. 특정 개인의 범죄 혐의나 사생활에 관한 질문도 다루지 않습니다.</p></section>

      <section><h2 className="text-lg font-semibold">8. 다계정 금지</h2>
        <p>1인 1계정만 허용합니다. 같은 사람의 여러 계정, 계정 공유, 점수 조작 목적의 협조 입력은 금지되며, 자동 탐지와 운영자 검토로 확인되면 점수 무효·경품 자격 박탈·이용 제한이 있을 수 있습니다.</p></section>

      <p className="text-xs text-zinc-500">자세한 조건은 <a className="underline" href="/terms">이용약관</a>과 <a className="underline" href="/privacy">개인정보 처리방침</a>(MVP 초안)을 참고하세요.</p>
    </article>
  );
}
