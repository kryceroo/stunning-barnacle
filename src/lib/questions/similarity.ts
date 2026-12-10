/**
 * 질문 제목 유사도 — 순수 함수 (DB 의존 없음).
 * 한글 문자 bigram Dice 계수 + 숫자·연도 일치 보정.
 */

/** 흔한 조사·어미 (긴 것부터). 제거 후 길이가 2 미만이면 제거하지 않는다 */
const SUFFIXES = [
  "으로", "에서", "에게", "부터", "까지", "할까", "될까", "일까", "을까", "를까", "인가", "할지", "이다",
  "까", "은", "는", "이", "가", "을", "를", "의", "에", "로", "와", "과", "도", "만",
].sort((a, b) => b.length - a.length);

/** 제목을 비교용 토큰(조사 제거, 숫자 제외)과 숫자 목록으로 분해 */
export function normalizeTitle(title: string): { words: string[]; numbers: string[] } {
  const lowered = title.toLowerCase().normalize("NFC");
  const numbers = lowered.match(/\d+/g) ?? [];
  const text = lowered
    .replace(/\d+\s*(년|월|일|%|퍼센트|bp)?/g, " ") // 숫자(+단위)는 별도로 비교
    .replace(/[^\p{L}\s]/gu, " ");
  const words: string[] = [];
  for (const raw of text.split(/\s+/)) {
    if (!raw) continue;
    let w = raw;
    for (const suf of SUFFIXES) {
      if (w.endsWith(suf) && w.length - suf.length >= 2) { w = w.slice(0, -suf.length); break; }
    }
    words.push(w);
  }
  return { words, numbers };
}

function bigrams(words: string[]): Set<string> {
  const set = new Set<string>();
  for (const w of words) {
    const chars = [...w];
    if (chars.length === 1) set.add(chars[0]);
    for (let i = 0; i + 1 < chars.length; i++) set.add(chars[i] + chars[i + 1]);
  }
  return set;
}

const isYear = (n: string) => n.length === 4 && /^(19|20)\d\d$/.test(n);

/** 두 제목의 유사도 0~1. 대칭. 같은 제목 1, 빈 제목 0 */
export function similarity(a: string, b: string): number {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  const ba = bigrams(na.words);
  const bb = bigrams(nb.words);
  if (ba.size === 0 || bb.size === 0) return 0;
  let common = 0;
  for (const g of ba) if (bb.has(g)) common++;
  let score = (2 * common) / (ba.size + bb.size);

  // 연도: 둘 다 있는데 겹치지 않으면 다른 시점의 질문 → 강하게 감점
  const ya = new Set(na.numbers.filter(isYear));
  const yb = new Set(nb.numbers.filter(isYear));
  if (ya.size > 0 && yb.size > 0 && ![...ya].some((y) => yb.has(y))) score *= 0.4;

  // 그 외 숫자(분기·%·bp 등): 둘 다 있으면 Jaccard 로 보정
  const oa = new Set(na.numbers.filter((n) => !isYear(n)));
  const ob = new Set(nb.numbers.filter((n) => !isYear(n)));
  if (oa.size > 0 && ob.size > 0) {
    const inter = [...oa].filter((n) => ob.has(n)).length;
    const j = inter / (oa.size + ob.size - inter);
    score *= 0.6 + 0.4 * j;
  }
  return Math.min(1, Math.max(0, score));
}
