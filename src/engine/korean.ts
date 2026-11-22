/** 판정 이유와 질문 문장을 만들 때 쓰는 한국어 조사 처리. */

const HANGUL_FIRST = 0xac00; // '가'
const HANGUL_LAST = 0xd7a3; // '힣'
const FINALS_PER_SYLLABLE = 28;
const FINAL_RIEUL = 8; // ㄹ 받침

/**
 * 마지막 글자의 받침 번호. 받침이 없으면 0이다.
 * 한글로 끝나지 않는 말(숫자, 영문 등)은 받침이 없는 것으로 본다.
 */
function lastFinal(word: string): number {
  const code = word.charCodeAt(word.length - 1);
  if (Number.isNaN(code) || code < HANGUL_FIRST || code > HANGUL_LAST) return 0;
  return (code - HANGUL_FIRST) % FINALS_PER_SYLLABLE;
}

/** "제목" → "제목은", "근무지" → "근무지는" */
export function withTopic(word: string): string {
  return word + (lastFinal(word) === 0 ? "는" : "은");
}

/** "신입" → "신입으로", "화성시" → "화성시로", "서울" → "서울로" */
export function withDirection(word: string): string {
  const final = lastFinal(word);
  return word + (final === 0 || final === FINAL_RIEUL ? "로" : "으로");
}

/** "정규직·계약직" → "정규직·계약직을", "그 밖의 형태" → "그 밖의 형태를" */
export function withObject(word: string): string {
  return word + (lastFinal(word) === 0 ? "를" : "을");
}

/** "인턴" → "인턴과", "그 밖의 형태" → "그 밖의 형태와" */
export function withAnd(word: string): string {
  return word + (lastFinal(word) === 0 ? "와" : "과");
}

/** "비정규직" → "비정규직이", "그 밖의 형태" → "그 밖의 형태가" */
export function withSubject(word: string): string {
  return word + (lastFinal(word) === 0 ? "가" : "이");
}
