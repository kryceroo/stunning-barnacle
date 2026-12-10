import { describe, expect, it } from "vitest";
import { checkNickname, checkQuestionCompliance, checkUserText } from "./index";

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
