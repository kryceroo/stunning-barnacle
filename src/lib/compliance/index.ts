/**
 * [계약] 법률 준수 검사 — 담당: 팀원4. 순수 함수(DB 접근 없음)
 *
 * 규칙 요약
 *  1. 금칙어(도박·내기성 용어) — 한글은 부분 문자열, 영문은 단어 경계
 *  2. 국내 공직선거 — 대선·총선·지선·재보선·교육감 선거, 한국 정당 + 지지율/당선 등.
 *     해외 국가명이 '가장 가까운 한정어'로 붙어 있으면 해외 선거로 보고 허용.
 *     국가 한정이 없는 '총선/대선'은 보수적으로 차단.
 *  3. 특정 개인의 혐의·사생활 질문 문형(구속될까, 사망할까 …) 경고
 *
 * 이슈가 하나라도 있으면 ok=false. 호출 측(관리자 화면)이 경고로 보여줄지 차단할지 결정한다.
 */
import {
  BANNED_EN, BANNED_KO, FOREIGN_PLACES, KR_PARTIES, PARTY_ELECTION_WORDS, PARTY_INDUCE_WORDS,
} from "./terms";

export type ComplianceIssue = {
  code: "banned_term" | "domestic_election" | "personal_allegation"
    /** 이용자 출제 전용 */
    | "hosted_reward" | "hosted_link" | "hosted_contact" | "hosted_attack";
  message: string; match: string;
};

type Issues = ComplianceIssue[];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const FOREIGN_RE = new RegExp(FOREIGN_PLACES.map(escapeRe).join("|"), "g");
const DOMESTIC_QUALIFIER_RE = /한국|국내|대한민국|우리나라|south\s+korea|republic\s+of\s+korea|(?<!north\s)korean?\b/gi;
const SENTENCE_BREAK_RE = /[.?!\n。]/;

/** 문장 부호(·공백)로 끊긴 현재 문장 안에서 index 앞쪽 30자 */
function windowBefore(text: string, index: number): string {
  const start = Math.max(0, index - 30);
  let w = text.slice(start, index);
  for (let i = w.length - 1; i >= 0; i--) {
    if (SENTENCE_BREAK_RE.test(w[i])) { w = w.slice(i + 1); break; }
  }
  return w;
}

function lastIndexOfRe(re: RegExp, s: string): number {
  re.lastIndex = 0;
  let last = -1;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    last = m.index;
    if (m[0].length === 0) re.lastIndex++;
  }
  return last;
}

/** 해외 한정어("미국 대선", "미 대선")가 국내 한정어보다 선거어에 가까우면 true */
function isForeignQualified(text: string, index: number): boolean {
  const w = windowBefore(text, index);
  const foreign = Math.max(lastIndexOfRe(FOREIGN_RE, w), /(?<![가-힣])[미일중러영독불]\s?$/.test(w) ? w.length - 1 : -1);
  const domestic = lastIndexOfRe(DOMESTIC_QUALIFIER_RE, w);
  return foreign >= 0 && foreign > domestic;
}

/** 국가 한정 없이 쓰면 국내로 보는 선거어 */
const ELECTION_TERMS: { re: RegExp; foreignOk: boolean }[] = [
  { re: /대통령\s*선거|대선/g, foreignOk: true },
  { re: /총선|국회의원\s*선거/g, foreignOk: true },
  { re: /지방\s*선거|(?<![가-힣])지선/g, foreignOk: true },
  { re: /재보궐|재보선|보궐\s*선거/g, foreignOk: true },
  { re: /공직\s*선거/g, foreignOk: false },
  { re: /교육감\s*선거|교육감선거/g, foreignOk: false },
  { re: /(?:도지사|구청장|군수|광역단체장|시장)\s*선거/g, foreignOk: true },
];

function detectDomesticElection(text: string): Issues {
  const issues: Issues = [];
  const seen = new Set<string>();
  const push = (match: string, message: string) => {
    if (seen.has(match)) return;
    seen.add(match);
    issues.push({ code: "domestic_election", message, match });
  };

  for (const { re, foreignOk } of ELECTION_TERMS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (foreignOk && isForeignQualified(text, m.index)) continue;
      push(m[0], "국내 공직선거 관련 질문은 다루지 않습니다. 해외 선거라면 국가명을 명시하세요.");
    }
  }

  // "한국/국내 ... 선거" (사이에 해외 국가명이 끼면 해외 선거로 본다)
  const kr = /(한국|국내|대한민국|우리나라)([^.?!\n]{0,20}?)선거/g;
  for (let m = kr.exec(text); m; m = kr.exec(text)) {
    FOREIGN_RE.lastIndex = 0;
    if (FOREIGN_RE.test(m[2])) continue;
    push(m[0], "국내 공직선거 관련 질문은 다루지 않습니다.");
  }
  const krEn = /\b(?:south\s+korea\w*|republic\s+of\s+korea|(?<!north\s)korean?)\b[^.?!\n]{0,30}?\belections?\b|\bnational\s+assembly\s+elections?\b/gi;
  for (let m = krEn.exec(text); m; m = krEn.exec(text)) push(m[0], "국내 공직선거 관련 질문은 다루지 않습니다.");

  // 한국 정당 + 지지율·당선 등
  for (const sentence of text.split(/[.?!\n。]/)) {
    const party = KR_PARTIES.find((p) => sentence.includes(p));
    if (!party) continue;
    const word = PARTY_ELECTION_WORDS.find((w) => sentence.includes(w));
    if (word) push(`${party} ${word}`, "국내 정당의 지지율·당선·의석 질문은 다루지 않습니다.");
  }
  return issues;
}

function detectBannedPlain(text: string): Issues {
  const lower = text.toLowerCase();
  const issues: Issues = [];
  for (const t of BANNED_KO) {
    if (lower.includes(t)) issues.push({ code: "banned_term", message: "사용할 수 없는 용어입니다. '예측·확률·점수'로 바꿔 주세요.", match: t });
  }
  const en = new RegExp(`(?<![a-z])(?:${BANNED_EN.map(escapeRe).join("|")})(?![a-z])`, "g");
  for (const m of lower.matchAll(en)) {
    issues.push({ code: "banned_term", message: "사용할 수 없는 용어입니다. '예측·확률·점수'로 바꿔 주세요.", match: m[0] });
  }
  return issues;
}

const SEP = "[\\s._\\-*·]*";
const EN_EVASION = BANNED_EN.map((t) => ({
  term: t,
  re: new RegExp(`(?<![a-z])${[...t].map(escapeRe).join(SEP)}(?![a-z])`, "i"),
}));

/** 정규화: NFKC, 소문자, 제로폭 문자 제거, 한글 사이 공백·특수문자 제거 */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[​-‏⁠﻿­]/g, "")
    .replace(/(?<=[가-힣ㄱ-ㅎㅏ-ㅣ])[\s\p{P}\p{S}_]+(?=[가-힣ㄱ-ㅎㅏ-ㅣ])/gu, "");
}

function dedupe(issues: Issues): Issues {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const k = `${i.code}:${i.match}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const PERSONAL_RE_KO =
  /(구속|기소|체포|수감|입건|이혼|재혼|사망|별세|서거|불륜)\s*(될까|당할까|할까|될지|할지|당할지|되는가|하는가|당하는가|될\s*것인가|할\s*것인가|될\s*것인지|할\s*것인지|될\s*가능성|당할\s*가능성|할\s*가능성)/g;
const PERSONAL_RE_EN = /\b(?:be\s+|get\s+)?(arrested|indicted|convicted|jailed|divorced?)\b/gi;

function detectPersonal(text: string): Issues {
  const issues: Issues = [];
  for (const m of text.matchAll(PERSONAL_RE_KO)) {
    issues.push({ code: "personal_allegation", message: "특정 개인의 범죄 혐의·사생활·생사 관련 질문은 다루지 않습니다.", match: m[0] });
  }
  // 영문은 'will ... be arrested' 문형일 때만
  if (/\bwill\b/i.test(text)) {
    for (const m of text.matchAll(PERSONAL_RE_EN)) {
      issues.push({ code: "personal_allegation", message: "특정 개인의 범죄 혐의·사생활 질문은 다루지 않습니다.", match: m[0] });
    }
  }
  return issues;
}

/** 질문 생성·수정 시 검사 (팀원3이 호출). 국내 공직선거·금칙어·개인 혐의 질문 차단 */
export function checkQuestionCompliance(q: { title: string; description: string; resolutionCriteria: string }):
  { ok: boolean; issues: ComplianceIssue[] } {
  const text = [q.title, q.description, q.resolutionCriteria].join("\n");
  const issues = dedupe([
    ...detectBannedPlain(text),
    ...detectDomesticElection(text),
    ...detectPersonal(text),
  ]);
  return { ok: issues.length === 0, issues };
}

/** 이용자 입력(근거·이의제기) 검사 (팀원1·3이 호출). 금칙어·국내 선거 유도 문구. 공백·특수문자 우회 정규화 */
export function checkUserText(text: string): { ok: boolean; issues: ComplianceIssue[] } {
  const norm = normalizeText(text);
  const issues: Issues = [...detectBannedPlain(text), ...detectBannedPlain(norm)];
  for (const { term, re } of EN_EVASION) {
    const m = re.exec(norm);
    if (m) issues.push({ code: "banned_term", message: "사용할 수 없는 용어입니다. '예측·확률·점수'로 바꿔 주세요.", match: term });
  }
  issues.push(...detectDomesticElection(text), ...detectDomesticElection(norm));
  // 한국 정당 + 투표 유도
  for (const p of KR_PARTIES) {
    if (norm.includes(p) && PARTY_INDUCE_WORDS.some((w) => norm.includes(w))) {
      issues.push({ code: "domestic_election", message: "국내 선거 관련 지지·투표 유도 문구는 쓸 수 없습니다.", match: p });
    }
  }
  const all = dedupe(issues);
  return { ok: all.length === 0, issues: all };
}

/** 닉네임 검사 — 금칙어(도박·무작위 보상 용어)·국내 선거 유도 문구. 공백·특수문자 우회 정규화 포함 */
export const checkNickname = checkUserText;

/**
 * 이용자 출제 전용 추가 검사 — 팀원4 구현 (5차). 운영 출제 검사(checkQuestionCompliance)에 더해:
 *  - hosted_reward : 경품·상금·포인트·입금·계좌·송금·후원·수익 유도 문구 (지정학 용어와 겹치는 '보상금'·'수익률'·'%포인트' 등은 문맥으로 구분)
 *  - hosted_link   : 외부 링크(제목·설명·판정 기준 전부 금지, 판정 출처에는 1개까지)
 *  - hosted_contact: 전화번호·이메일·메신저(카톡·텔레그램·오픈채팅) 연락 유도
 *  - hosted_attack : 실명·직함이 있는 개인에 대한 비방 표현
 * 금칙어 우회(공백·특수문자)는 정규화 후에도 검사한다. 이슈가 비어 있으면 통과.
 */
const REWARD_MSG = "이용자 출제 질문에는 경품·보상·상금·포인트·금전 유도 문구를 쓸 수 없습니다.";
const REWARD_RES: RegExp[] = [
  /경품|(?<![보배])상금|상품권|기프티콘|기프트\s?카드|사은품|리워드|당첨|추첨|응모|선착순|입금|송금|이체해|캐시백|현금\s?(?:지급|보상|환급|증정|드립|드려)|환급\s?(?:해|드)/g,
  // 포인트: %포인트·bp 등 수치 단위는 제외, 지급·적립 문맥은 포함
  /(?<![\d%.])(?<!퍼센트)(?<!베이시스)(?<!bp)(?<!p)포인트|\d\s*포인트\s?(?:지급|적립|증정|드립|드려|제공|획득|받)|포인트\s?(?:지급|적립|증정|드립|드려|제공|획득|받)/g,
  // 보상: 참여자 보상 문맥만 ('전쟁 보상금' 같은 지정학 용어는 통과)
  /(?:참여자|참가자|정답자|적중자|예측자|출제자)\S{0,6}?(?:보상|혜택|선물)|(?:참여|예측|정답|적중|맞히|맞추|출제)(?:하면|하시면|시|해서|하신)\S{0,8}?(?:보상|혜택|선물|지급)|보상\s?(?:이벤트|드립|드려|해\s?드|지급해)/g,
  // 계좌: 번호·입금 문맥만 ('계좌 동결' 은 통과)
  /계좌\s?(?:번호|로|에|이체|입금|송금)|(?:국민|신한|우리|하나|농협|카카오뱅크|토스뱅크|기업)\s?(?:은행)?\s?\d{2,}[-\s]?\d{2,}[-\s]?\d{3,}/g,
  // 후원: 모금·요청 문맥만 ('중국이 러시아를 후원' 은 통과)
  /후원금|후원\s?(?:계좌|링크|부탁|문의|요청|받|하기|해\s?주|하면|시)|후원해\s?(?:주|달|보)|(?:커피|치킨)\s?(?:한\s?잔|값)/g,
  // 수익: 수익률(국채 수익률 등)은 통과, 수익 보장·창출·인증 등 유도형만
  /고수익|부수익|수익\s?(?:보장|창출|인증|공유|배분|쉐어|나눔|극대화|내는|내기|내세요)|수익(?:금|을|이)\s?(?:드|나눠|보장|창출|올리|얻|낼|난)|수익\s?(?:화|내)|투자\s?수익\s?(?:을|이)\s?(?:드|보장)/g,
  /giveaway|airdrop|cash\s?prize|prize\s?money|gift\s?card|free\s?money|earn\s?(?:money|cash)|passive\s?income/g,
];

const URL_RE = new RegExp(
  [
    "https?:\\/\\/[^\\s<>\"')\\]]+",
    "www\\.[^\\s<>\"')\\]]+",
    "(?<![\\w@.-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:com|net|org|io|kr|co|me|gg|ly|app|dev|xyz|info|biz|gov|edu|tv|link|site|online|shop|store|to|cc|us|uk|jp|cn|ru|de|fr|eu|ai|so|page|blog|cafe|club)(?![a-z0-9-])(?:\\/[^\\s<>\"')\\]]*)?",
    "(?<![\\w@.-])[a-z0-9-]+\\s?(?:\\(dot\\)|\\[dot\\]|\\[\\.\\]|\\(\\.\\))\\s?[a-z]{2,}",
  ].join("|"), "gi");

const PHONE_RE = /(?<![\d])(?:\+?82[-.\s]?)?0(?:1[016789]|2|[3-6][1-5]|70|80)[-.\s·]?\d{3,4}[-.\s·]?\d{4}(?![\d])/g;
const EMAIL_RE = /[a-z0-9._%+-]+\s?(?:@|\(at\)|\[at\])\s?[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
const MESSENGER_RE = /(?:카톡|카카오톡|카카오\s?채널|텔레그램|telegram|디스코드|discord|위챗|wechat|왓츠앱|whatsapp|라인\s?(?:아이디|id)|인스타(?:그램)?|insta(?:gram)?|dm|디엠|쪽지|문자)\s?(?:아이디|id|주소|링크|문의|연락|상담|로|으로|추가|친구|@|주세요|주시면)|오픈\s?채팅|오픈\s?카톡|카톡\s?방|단톡방|(?:t\.me|open\.kakao\.com|discord\.gg)\S*/gi;

const NAME_TITLE = "(?:[가-힣]{2,4}\\s?(?:전\\s?)?(?:대통령|장관|의원|총리|대표|위원장|회장|씨|후보|주석|총통|교수|판사|검사|총장|의장|원장|사장|감독|서기|국왕|수상|대사)|(?:president|minister|senator|mr\\.?|ms\\.?|dr\\.?|prime\\s+minister)\\s+[a-z]+)";
const ATTACK_HARD_RE = /병신|씨발|시발|좆|개새끼|새끼|미친놈|미친년|쓰레기|버러지|벌레\s?같|찌질|찐따|빨갱이|좌빨|수꼴|토착왜구|살인마|정신병자|idiot|moron|scumbag|bastard|asshole|piece of shit/g;
const ATTACK_SOFT = "사기꾼|범죄자|매국노|매국|친일파|종북|간신|거짓말쟁이|악질|희대의|무능한|살인자|독재자|도둑|traitor|liar|crook|criminal|corrupt";
const ATTACK_SOFT_RE = new RegExp(`${NAME_TITLE}[^.?!\\n]{0,25}?(?:${ATTACK_SOFT})|(?:${ATTACK_SOFT})[^.?!\\n]{0,10}?${NAME_TITLE}`, "gi");

function matchesOf(re: RegExp, text: string): string[] {
  re.lastIndex = 0;
  return [...text.matchAll(re)].map((m) => m[0]);
}

function detectHostedExtras(q: { title: string; description: string; resolutionCriteria: string; resolutionSource: string }): Issues {
  const issues: Issues = [];
  const body = [q.title, q.description, q.resolutionCriteria].join("\n");
  const all = `${body}\n${q.resolutionSource}`;
  const nfkc = all.normalize("NFKC").toLowerCase();
  const norm = normalizeText(all);
  const push = (code: ComplianceIssue["code"], message: string, match: string) => issues.push({ code, message, match: match.trim() });

  // 보상·금전 유도: 원문과 정규화(우회 방지) 양쪽
  for (const text of [nfkc, norm]) for (const re of REWARD_RES) for (const m of matchesOf(re, text)) push("hosted_reward", REWARD_MSG, m);

  // 외부 링크: 제목·설명·판정 기준은 전부 금지, 판정 출처는 1개까지
  for (const m of matchesOf(URL_RE, body.normalize("NFKC").toLowerCase())) {
    push("hosted_link", "제목·설명·판정 기준에는 외부 링크를 쓸 수 없습니다. 출처는 '판정 출처'에 1개만 적어 주세요.", m);
  }
  const srcLinks = matchesOf(URL_RE, q.resolutionSource.normalize("NFKC").toLowerCase());
  if (srcLinks.length > 1) {
    push("hosted_link", "판정 출처에는 외부 링크를 1개까지만 적을 수 있습니다.", srcLinks[1]);
  }

  // 연락처·메신저
  const CONTACT_MSG = "전화번호·이메일·메신저 등 연락처나 연락 유도 문구는 쓸 수 없습니다.";
  for (const text of [nfkc, norm]) {
    for (const m of matchesOf(PHONE_RE, text)) push("hosted_contact", CONTACT_MSG, m);
    for (const m of matchesOf(EMAIL_RE, text)) push("hosted_contact", CONTACT_MSG, m);
    for (const m of matchesOf(MESSENGER_RE, text)) push("hosted_contact", CONTACT_MSG, m);
  }

  // 개인 비방
  const ATTACK_MSG = "특정 개인을 비방·모욕하는 표현은 쓸 수 없습니다. 사실에 기반한 중립적 문장으로 바꿔 주세요.";
  for (const m of matchesOf(ATTACK_HARD_RE, nfkc)) push("hosted_attack", ATTACK_MSG, m);
  for (const m of matchesOf(ATTACK_SOFT_RE, nfkc)) push("hosted_attack", ATTACK_MSG, m);
  return issues;
}

export function checkHostedQuestionCompliance(q: { title: string; description: string; resolutionCriteria: string; resolutionSource: string }): ComplianceIssue[] {
  const base = checkQuestionCompliance({ title: q.title, description: q.description, resolutionCriteria: q.resolutionCriteria }).issues;
  // 판정 출처 필드의 금칙어, 공백·특수문자 우회 금칙어까지 (선거 유도 검사는 정규화 시 문장 경계가 사라지므로 제외)
  const evasion = checkUserText([q.title, q.description, q.resolutionCriteria, q.resolutionSource].join("\n")).issues
    .filter((i) => i.code === "banned_term");
  return dedupe([...base, ...evasion, ...detectHostedExtras(q)]);
}
