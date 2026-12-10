import { describe, expect, it } from "vitest";
import { checkHostedQuestionCompliance, checkNickname, checkQuestionCompliance, checkUserText } from "./index";

const q = (title: string, description = "", resolutionCriteria = "공식 발표 기준") =>
  checkQuestionCompliance({ title, description, resolutionCriteria });

describe("checkQuestionCompliance - 통과", () => {
  it.each([
    "미국 대선에서 민주당 후보가 승리할까?",
    "일본 총선에서 자민당이 과반을 차지할까?",
    "독일 총선 이후 연정이 12월 안에 구성될까?",
    "프랑스 대통령 선거 1차 투표율이 70%를 넘을까?",
    "연준이 다음 FOMC에서 금리를 인하할까?",
    "미 대선 이후 대중 관세가 인상될까?",
    "미국 중간선거에서 공화당이 하원 과반을 유지할까?",
    "한국 시간 기준 12월 31일까지 미국 대선 소송이 종결될까?",
    "러시아·우크라이나 휴전 합의가 체결될까?",
    "이번 전쟁에서 사망자가 1만 명을 넘을까?",
    "영국 지방선거에서 리폼UK가 의석 100석 이상 얻을까?",
    "북한이 올해 안에 ICBM을 발사할까?",
  ])("통과: %s", (title) => {
    const r = q(title);
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
  });
});

describe("checkQuestionCompliance - 차단", () => {
  it.each([
    ["다음 대선에서 국민의힘이 승리할까?", "domestic_election"],
    ["총선 투표율 70% 넘을까", "domestic_election"],
    ["더불어민주당 지지율이 40%를 넘을까?", "domestic_election"],
    ["내년 지방선거에서 서울시장 후보가 당선될까?", "domestic_election"],
    ["재보궐 선거 투표율이 50%를 넘을까?", "domestic_election"],
    ["교육감 선거에서 진보 후보가 이길까?", "domestic_election"],
    ["한국 국회의원 선거 결과가 연내 확정될까?", "domestic_election"],
    ["South Korean presidential election result?", "domestic_election"],
    ["이 경기에서 베팅 수익이 날까?", "banned_term"],
    ["배당 확률이 높은 사건은?", "banned_term"],
    ["Will the odds of a recession exceed 50%?", "banned_term"],
    ["Jackpot for the winner?", "banned_term"],
    ["A 전 장관이 구속될까?", "personal_allegation"],
    ["B 회장이 기소될까?", "personal_allegation"],
    ["C 정치인이 사망할까?", "personal_allegation"],
    ["Will the minister be arrested by June?", "personal_allegation"],
  ])("차단: %s", (title, code) => {
    const r = q(title);
    expect(r.ok).toBe(false);
    expect(r.issues.some((i) => i.code === code)).toBe(true);
  });

  it("설명·판정기준 필드도 검사한다", () => {
    expect(q("미국 금리", "", "도박 사이트 기준").ok).toBe(false);
    expect(q("미국 금리", "다음 대선 영향", "공식 발표").ok).toBe(false);
  });

  it("영문 금칙어는 단어 경계: 'better' 는 통과", () => {
    expect(q("Will relations get better?").ok).toBe(true);
  });

  it("알려진 오탐: 금융 용어 '배당' 도 차단된다", () => {
    expect(q("미국 대형 기술주가 배당을 시작할까?").ok).toBe(false);
  });
});

describe("checkUserText", () => {
  it("일반 근거는 통과", () => {
    expect(checkUserText("공식 발표 일정상 가능성이 낮다고 봅니다.").ok).toBe(true);
    expect(checkUserText("미국 대선 이후 정책 변화가 예상됩니다.").ok).toBe(true);
  });
  it.each(["베 팅 하세요", "배.당 크다", "베_팅", "도 박", "b e t now", "b.e.t", "j a c k p o t", "베​팅"])(
    "우회 차단: %s",
    (t) => expect(checkUserText(t).ok).toBe(false),
  );
  it("국내 선거 유도 문구 차단", () => {
    expect(checkUserText("이번 대선 꼭 투표하세요").ok).toBe(false);
    expect(checkUserText("국민의힘 찍어야 합니다").ok).toBe(false);
  });
  it("'better' 'maybe tomorrow' 는 통과", () => {
    expect(checkUserText("it is better, maybe tomorrow").ok).toBe(true);
  });
});

describe("게임화 금칙어", () => {
  it.each(["뽑기", "랜덤박스", "랜덤 박스", "가챠", "확률형 아이템", "룰렛", "복권", "로또 당첨", "럭키박스", "gacha", "loot box", "lottery", "roulette"])(
    "문구 차단: %s",
    (t) => {
      expect(checkUserText(t).ok).toBe(false);
      expect(checkNickname(t).ok).toBe(false);
    },
  );
  it.each(["뽑 기", "가_챠", "룰.렛", "복 권", "g a c h a", "l.o.t.t.o"])("닉네임 우회 차단: %s", (t) => {
    expect(checkNickname(t).ok).toBe(false);
  });
  it("질문 제목에서도 차단", () => {
    expect(q("랜덤박스 규제가 강화될까?").ok).toBe(false);
  });
  it.each(["확률", "확률 70%", "예측 확률이 높다", "정확도가 높은 예측가", "리그 승급", "연속 예측 스트릭", "연구소", "뽑아 보자"])(
    "정상 사용은 통과: %s",
    (t) => {
      expect(checkNickname(t).ok).toBe(true);
    },
  );
  it("예측 질문에서 '확률' 은 통과", () => {
    expect(q("연준이 금리를 인하할 확률이 높을까?").ok).toBe(true);
  });
});

describe("checkHostedQuestionCompliance", () => {
  const h = (o: Partial<{ title: string; description: string; resolutionCriteria: string; resolutionSource: string }> = {}) =>
    checkHostedQuestionCompliance({
      title: "연준이 다음 FOMC에서 기준금리를 인하할까?", description: "", resolutionCriteria: "FOMC 공식 성명 기준", resolutionSource: "연준 공식 발표", ...o,
    });
  const codes = (o: Parameters<typeof h>[0]) => h(o).map((i) => i.code);

  it.each([
    {},
    { title: "러시아·우크라이나 휴전 합의가 12월 안에 체결될까?" },
    { title: "한국은행이 기준금리를 0.25%포인트 인하할까?" },
    { title: "미국 10년물 국채 수익률이 5%를 넘을까?" },
    { title: "러시아가 전쟁 보상금 지급에 합의할까?" },
    { title: "이란 자산 계좌 동결이 해제될까?" },
    { title: "중국이 러시아를 후원하는 새 협정을 맺을까?" },
    { title: "러시아가 텔레그램을 차단할까?" },
    { title: "미 연준 의장이 25bp 인하를 발표할까?" },
    { title: "푸틴 대통령이 올해 안에 젤렌스키 대통령과 회담할까?" },
    { title: "노벨 평화상 수상자가 북한 문제를 언급할까?" },
    { resolutionSource: "https://www.reuters.com/world 또는 연합뉴스 보도" },
    { resolutionSource: "연준 공식 발표 (federalreserve.gov)" },
    { description: "U.S.-China 관계와 e.g. 관세 협상. 2.5% 이상 인상 여부" },
  ])("정상 질문 통과 %j", (o) => {
    expect(h(o)).toEqual([]);
  });

  it("운영 출제 검사 이슈를 포함한다", () => {
    expect(codes({ title: "다음 대선에서 국민의힘이 승리할까?" })).toContain("domestic_election");
    expect(codes({ title: "이 질문 베팅 가능?" })).toContain("banned_term");
    expect(codes({ title: "A 전 장관이 구속될까?" })).toContain("personal_allegation");
  });

  it.each([
    "정답자 전원에게 경품을 드립니다",
    "맞히면 상금 10만원 지급",
    "참여자에게 포인트 지급 이벤트",
    "예측에 참여하면 보상이 있습니다",
    "입금 확인 후 참여 가능",
    "계좌번호 1234-56-7890 으로 송금",
    "후원 계좌 문의",
    "후원해 주세요",
    "고수익 보장",
    "수익 인증 이벤트",
    "경 품 이벤트",
    "기프티콘 증정",
    "Giveaway for winners",
  ])("경품·금전 유도 차단: %s", (t) => {
    expect(codes({ title: t })).toContain("hosted_reward");
    expect(codes({ description: t })).toContain("hosted_reward");
  });

  it.each([
    "https://example.com/a",
    "http://bit.ly/abc",
    "www.example.net",
    "자세한 내용은 example.com 참고",
    "t.me/channel",
    "example (dot) com",
  ])("제목·설명·기준의 외부 링크 차단: %s", (t) => {
    expect(codes({ title: `질문 ${t}` })).toContain("hosted_link");
    expect(codes({ description: t })).toContain("hosted_link");
    expect(codes({ resolutionCriteria: t })).toContain("hosted_link");
  });

  it("판정 출처는 링크 1개까지", () => {
    expect(codes({ resolutionSource: "https://a.example.com/x" })).toEqual([]);
    expect(codes({ resolutionSource: "https://a.example.com/x, https://b.example.org/y" })).toEqual(["hosted_link"]);
    expect(codes({ resolutionSource: "https://a.example.com/x www.b.example.org" })).toContain("hosted_link");
  });

  it.each([
    "010-1234-5678", "01012345678", "010 1234 5678", "010.1234.5678", "02-123-4567",
    "문의 abc@example.com", "카톡 아이디 abc", "카 톡 으로 연락", "텔레그램 문의", "오픈채팅방 참여", "오픈 채팅 링크",
  ])("연락처·메신저 차단: %s", (t) => {
    expect(codes({ description: t })).toContain("hosted_contact");
    expect(codes({ resolutionSource: t })).toContain("hosted_contact");
  });

  it.each([
    "홍길동 의원은 쓰레기다",
    "김철수 대표는 사기꾼이다",
    "박영희 장관은 매국노인가",
    "이 병신 같은 총리가 사임할까?",
    "President Smith is a traitor",
  ])("개인 비방 차단: %s", (t) => {
    expect(codes({ title: t })).toContain("hosted_attack");
  });

  it("이슈에는 match 와 한국어 message 가 있다", () => {
    const [i] = h({ title: "경품 이벤트" });
    expect(i.match).toBe("경품");
    expect(i.message).toMatch(/경품/);
  });
});
