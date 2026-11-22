/**
 * 보수 문장에서 금액·주 근무시간·급여 단위를 코드로 읽는다 (판정 규칙 D의 재료 검사).
 * AI가 답한 숫자를 그대로 믿지 않고, 여기서 문장에서 직접 읽은 값과 맞을 때만 쓴다.
 * AI를 부르지 않는 순수 함수만 둔다.
 */
import { combinedBonusTerms, type PayMark, type PayUnit } from "@/engine/pay";

/** 숫자 하나: '2,250,000'처럼 쉼표로 묶은 것, 또는 '250', '2.5' */
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?!\d)|\d+(?:\.\d+)?`;
/** 숫자에 붙는 한자어 단위 ('3천5백만'의 천·백·만) */
const PART = String.raw`(?:${NUM})[억만천백십]{0,2}`;
/**
 * 이어 적은 조각들: '1억 2천만', '1만1천', '3천 5백만'.
 * 띄어쓰기는 억·만·천 같은 단위 글자 바로 뒤에서만 잇는다.
 * 그냥 숫자 뒤의 띄어쓰기까지 이으면 '2026 3,000만원'을 한 금액으로 읽는다.
 */
const PARTS = String.raw`${PART}(?:(?<=[억만천백십])\s?${PART})*`;
/**
 * 금액 표현. '원'으로 끝나는 것만 금액이다. 앞에 범위('250~')가 붙을 수 있다.
 * '원격', '원서'처럼 '원'으로 시작하는 다른 말은 뺀다.
 */
const MONEY = new RegExp(
  String.raw`(?<![\d,.])(?:(${PARTS})\s?[~∼～〜]\s?)?(${PARTS})\s?원(?!격|서|본|활|칙|래|룸|하[는고여])`,
  "g",
);
const TOKEN = new RegExp(String.raw`(${NUM})|([억만천백십])`, "g");

const SMALL: Record<string, number> = { 십: 10, 백: 100, 천: 1000 };
const BIG: Record<string, number> = { 만: 10_000, 억: 100_000_000 };

/** '3천5백만', '1억 2천만', '2,250,000' 같은 표현 하나를 원 단위 수로 바꾼다. */
function parseKorean(expression: string): number {
  let total = 0;
  let group = 0; // 만·억 아래의 값
  let pending: number | undefined;
  for (const match of expression.matchAll(TOKEN)) {
    const [, num, unit] = match;
    if (num !== undefined) {
      if (pending !== undefined) group += pending;
      pending = Number(num.replaceAll(",", ""));
      continue;
    }
    if (unit in SMALL) {
      group += (pending ?? 1) * SMALL[unit];
    } else {
      group += pending ?? 0;
      total += (group === 0 ? 1 : group) * BIG[unit];
      group = 0;
    }
    pending = undefined;
  }
  return Math.round(total + group + (pending ?? 0));
}

/** 표현이 끝나는 큰 단위(만·억). 없으면 "" */
function trailingBigUnit(expression: string): string {
  const match = /[만억]$/.exec(expression.trim());
  return match ? match[0] : "";
}

/**
 * 문장에 적힌 금액(원)을 적힌 순서대로 모두 돌려준다.
 * - '원'으로 끝나는 표현만 금액이다. '40시간', '6개월', '2026년', '122명', '80점', '5%'는 아니다.
 * - 범위 '250~300만원'은 두 금액(2,500,000, 3,000,000)을 모두 돌려준다.
 *   앞 금액에 만·억이 없으면 뒤 금액의 끝 단위를 빌려 쓴다.
 */
export function amountsIn(text: string): number[] {
  const amounts: number[] = [];
  for (const match of text.matchAll(MONEY)) {
    const [, from, to] = match;
    if (from !== undefined) {
      const borrowed = /[만억]/.test(from) ? from : from + trailingBigUnit(to);
      amounts.push(parseKorean(borrowed));
    }
    amounts.push(parseKorean(to));
  }
  return amounts;
}

/** 문장 안의 금액 조각 하나. 범위('250~300만원')면 낮은 값이 amount, 높은 값이 max다. */
export interface AmountSpan {
  amount: number;
  max?: number;
  /** 금액 표현이 시작하는 글자 자리 */
  start: number;
  /** 금액 표현이 끝나는 글자 자리 (그 글자는 들지 않는다) */
  end: number;
}

/** 두 금액 조각 사이에 이것만 있으면 범위다 ('250만원~300만원') */
const RANGE_GAP = /^\s*[~∼～〜]\s*$/;

/** 두 금액으로 범위 조각을 만든다. 같은 금액이면 범위가 아니다. */
function spanOf(low: number, high: number, start: number, end: number): AmountSpan {
  const [amount, max] = [Math.min(low, high), Math.max(low, high)];
  return amount === max ? { amount, start, end } : { amount, max, start, end };
}

/**
 * 문장에 적힌 금액을 자리와 함께 조각으로 돌려준다 (적힌 순서).
 * - 물결표로 이은 두 금액('250~300만원', '250만원~300만원', '250만 ~ 300만 원')은 한 조각이다.
 * - 그 밖의 금액은 금액마다 조각 하나다.
 * 금액을 읽는 방법은 amountsIn과 같다.
 */
export function amountSpansIn(text: string): AmountSpan[] {
  const spans: AmountSpan[] = [];
  for (const match of text.matchAll(MONEY)) {
    const [whole, from, to] = match;
    const start = match.index;
    const end = start + whole.length;
    const high = parseKorean(to);
    if (from !== undefined) {
      const borrowed = /[만억]/.test(from) ? from : from + trailingBigUnit(to);
      spans.push(spanOf(parseKorean(borrowed), high, start, end));
      continue;
    }
    // 바로 앞 조각과 물결표로만 떨어져 있으면 ('250만원~300만원') 두 조각을 하나의 범위로 묶는다.
    const previous = spans[spans.length - 1];
    if (previous && previous.max === undefined && RANGE_GAP.test(text.slice(previous.end, start))) {
      spans[spans.length - 1] = spanOf(previous.amount, high, previous.start, end);
      continue;
    }
    spans.push({ amount: high, start, end });
  }
  return spans;
}

/**
 * 수습이 끝난 뒤를 말하는 말. '수습' 뒤에 오면 그 금액은 수습 기간의 금액이 아니다.
 * '후'는 '후생', '후원', '후보'의 후가 아닐 때만 본다.
 */
const AFTER_PROBATION = /(?:정규직|본채용)\s*(?:으로\s*)?전환\s*(?:시|후|뒤)|종료|만료|완료|끝나|끝난|마치|마친|지나|지난|이후|뒤|후(?![생원보배])/;

/**
 * 금액 조각이 수습 기간의 금액인지. 조각 바로 앞 토막(앞 조각의 끝, 없으면 문장 처음부터 이 조각의 시작까지)에
 * '수습'이 있고, 그 '수습' 뒤에 수습이 끝난 뒤를 말하는 말('종료 후', '3개월 후', '이후', '끝나면')이 없을 때다.
 * 예: '수습 3개월간 월 220만원' → 수습 금액. '수습 종료 후 월 250만 원', '이후 월 250만원' → 아님.
 */
export function isProbationSpan(text: string, spans: readonly AmountSpan[], index: number): boolean {
  // 기본급 + 수당 = 합계처럼 이어진 산식은 같은 수습 기간의 금액이다.
  let start = index;
  while (start > 0 && /^\s*[+=＋＝][^,，;。.!?\n]*$/.test(text.slice(spans[start - 1].end, spans[start].start))) start--;
  const from = start === 0 ? 0 : spans[start - 1].end;
  const before = text.slice(from, spans[index].start);
  const at = before.lastIndexOf("수습");
  if (at === -1) return false;
  return !AFTER_PROBATION.test(before.slice(at + "수습".length));
}

/** 시간 외 일에 주는 수당 이름 */
const EXTRA_WORK = String.raw`(?:연장|시간외|야간|휴일|초과\s*근무|초과\s*근로)(?:\s*근로|\s*근무)?`;
/**
 * 금액에 고정 연장수당 같은 수당이 들어 있다고 적은 말.
 * '포괄임금', '고정 연장수당 포함', '고정OT 포함', '고정 초과근무수당 포함', '연장·야간수당 포함',
 * '시간외수당 포함', '제수당 포함', '각종 수당 포함'. '포함' 앞에 괄호 설명이 붙어도 된다 ('연장수당(월 20시간) 포함').
 * '식대 별도', '상여금 별도', '연장수당 미포함'은 아니다.
 * 포괄임금제를 쓰지 않는다는 말('포괄임금제 미적용', '포괄임금제 아님', '비포괄임금제', '포괄임금제 폐지', '포괄임금제를 운영하지 않습니다')도 아니다.
 */
const NO_INCLUSIVE_WAGE = String.raw`(?!(?:제도|제)?\s*(?:[은는이가를을]\s*)?(?:미\s*적용|비\s*적용|적용\s*(?:안|하지)|운영\s*(?:안|하지)|아님|아닙니다|아니|없음|없습니다|폐지|미\s*운영))`;
const FIXED_PAY = new RegExp(
  String.raw`(?<!비\s?)포괄\s*임금${NO_INCLUSIVE_WAGE}|(?:(?:고정\s*)?(?:${EXTRA_WORK}(?:\s*[·ㆍ,/및]\s*${EXTRA_WORK})*\s*수당|OT|오티)|(?<![가-힣])제\s*수당|각종\s*수당)\s*(?:\([^)]*\)\s*)?포함(?!\s*(?:하지\s*(?:않|아니)|하지는\s*않|되(?:어\s*있)?지\s*(?:않|아니)|하지\s*못|안\s*(?:됨|되|함|한)|아님))`,
  "i",
);

/**
 * 금액에 상여금이 들어 있다고 적은 말: '상여금 포함', '상여 포함', '상여금을 포함', '상여금 600% 포함',
 * '상여금(연 400%) 포함', '분기 상여금 150만원 포함'. '상여금 별도', '상여금 미포함'은 아니다.
 * 성과급·퇴직금은 읽지 않는다 (11-22에 두 사람이 정한 것은 상여금까지다).
 */
// '상여금' 뒤 '포함' 앞에 올 수 있는 것: 함께 적은 다른 항목('·성과급', ', 식대', ' 및 수당'), '등', 괄호 설명,
// 비율이나 금액과 그 뒤의 괄호('400%(월 기본급 기준)'), 조사. '별도'·'제외'가 사이에 있으면 걸리지 않는다.
// 함께 적은 항목 이름에 '별도'·'제외'·'미포함'이 붙어 있으면('성과급별도') 그 항목은 들어 있지 않다는 말이라 받지 않는다.
const BONUS_INCLUDED =
  /상여금?(?:\s*(?:[·ㆍ,+/]|및)\s*(?![가-힣]*(?:별도|제외|미포함|불포함))[가-힣]+){0,3}(?:\s*등)?\s*(?:\([^)]*\)\s*)?(?:(?:연\s*)?\d[\d,.]*\s*(?:%|만\s*원|원)\s*(?:\([^)]*\)\s*)?)?(?:[을를이가]\s*)?포함(?!\s*(?:하지\s*(?:않|아니)|하지는\s*않|되(?:어\s*있)?지\s*(?:않|아니)|하지\s*못|안\s*(?:됨|되|함|한)|아님))/g;
/**
 * 매월 정기로 준다고 적은 상여금. 최저임금 비교에 넣는 돈이라 견주는 금액에서 빼지 않는다.
 * 따로 쓰인 '월'만 받는다. '격월 상여금', '12월 상여금'의 '월'은 매월이 아니다.
 */
const MONTHLY_BEFORE_BONUS = /(?:매월|매달|(?<![가-힣\d])월)\s*(?:정기\s*)?(?:지급(?:하는|되는)?\s*)?(?:정기\s*)?$/;
const MONTHLY_IN_BONUS = /^상여금?\s*\(\s*(?:매월|매달)\s*(?:정기\s*)?(?:지급)?\s*\)/;
/**
 * 상여금의 비율·금액·주기가 적혀 있는가.
 * 뒤에 적은 것('상여금 600%', '상여금(연 400%)', '상여금 연 400만원')과 앞에 적은 것('분기 상여금', '명절 상여',
 * '6월·12월 상여금', '연 400% 상여금', '600%의 상여금', '연 400만원 상여금')을 모두 본다.
 */
const BONUS_TERMS =
  /상여금?\s*\(?\s*(?:연|분기|반기|격월|\d)|(?:분기|반기|격월|명절|설|추석|연\s*\d+\s*회|\d+\s*월|\d[\d,.]*\s*(?:%|만\s*원|원))\s*(?:의\s*)?상여/;

/** '포함' 바로 뒤에 오면 조건을 다는 말 ('상여금 포함 시 3,500만원', '상여금을 포함하면', '포함할 경우') */
// 따로 쓴 '시'만 받는다. '시간외수당', '시급'의 '시'는 조건이 아니다 ('상여금 포함 시간외수당 별도').
const IF_NOUN = String.raw`(?:시|경우|때)(?:에는|에도|에만|에라도|에|엔|라면|라도|만|도|는)?(?![가-힣])`;
const BONUS_IF = new RegExp(String.raw`^\s*(?:(?:하|되)면|(?:한|된|했|됐)다면|(?:하였|되었|했|됐)으면|(?:할|한|하는|될|된|되는|했을|됐을|하였을|되었을)?\s*${IF_NOUN})`);

/** 바로 뒤의 급여 금액을 꾸미는 표현 ('상여금을 포함한 세전 연봉', '상여금 포함하여 총 3,400만원'). */
const INCLUDED_AMOUNT_PREFIX = /^\s*(?:(?:한|된|하는|되는|하여서?|해서?|되어서?|돼서?)\s*)?(?:(?:세전|세후|총액?|연봉|월급|시급|일급|연|월)\s*[:：]?\s*)*(?=\d)/;

/**
 * 문장이 금액에 상여금이 들어 있다고 적었는지 (11-22 두 사람이 정함).
 * - "방식모름": 들어 있다고만 적고 액수와 지급 주기를 적지 않았다 ('연봉 3,000만 원(상여금 포함)').
 * - "방식적힘": 비율·금액·주기가 적혀 있다 ('상여금 600% 포함', '분기 상여금 150만원 포함'). 상여금을 뺀 금액은 계산하지 않는다.
 * - "매월": 매월 준다고 적힌 상여금이다. 최저임금 비교에 넣는 돈이라 전과 같이 견준다 (이유에만 그렇게 적는다).
 * - undefined: 그런 말이 없다. 들어 있지 않다는 말('상여금이 포함되지 않습니다', '상여금 포함 아님')도 여기에 든다.
 * payAmount는 최저임금과 견주는 급여 금액이 문장에 적힌 자리다. 그 금액은 상여금 액수가 아니다
 * ('연봉 3,000만원 상여금 포함'의 3,000만원을 상여금 액수로 읽으면 '액수가 적혀 있다'는 틀린 이유가 붙는다).
 */
export function bonusIncludedIn(
  text: string,
  payAmount?: { start: number; end: number },
): "방식모름" | "방식적힘" | "매월" | undefined {
  if (!text.includes("상여")) return undefined;
  const amounts = amountSpansIn(text);
  let sourceOffset = 0;
  if (payAmount) {
    // 새 급여·기간과 함께 적힌 다음 금액에서 구간을 나눈다. '상여금 포함 시 월 260만원'은 하나의 조건이다.
    let start = 0, end = text.length;
    for (let i = 1; i < amounts.length; i++) {
      const next = amounts[i], previous = amounts[i - 1];
      const gap = text.slice(previous.end, next.start);
      const boundary = /(?:[,，;；)\n]|이후|수습\s*(?:종료\s*)?후)\s*(?:(?:이후|이전|수습\s*후)\s*)?(?:(?:연봉|월급|시급|일급|월)\s*)?$/.exec(gap);
      if (!boundary || /^\s*(?:의\s*)?상여/.test(text.slice(next.end))) continue;
      const at = previous.end + boundary.index;
      if (next.start <= payAmount.start) start = at;
      else { end = at; break; }
    }
    text = text.slice(start, end);
    sourceOffset = start;
    payAmount = { start: payAmount.start - start, end: payAmount.end - start };
  }
  const withoutPay = payAmount
    ? text.slice(0, payAmount.start) + " ".repeat(payAmount.end - payAmount.start) + text.slice(payAmount.end)
    : text;
  const terms: PayMark["includesBonus"][] = [];
  for (const included of text.matchAll(BONUS_INCLUDED)) {
    const end = included.index + included[0].length;
    const after = text.slice(end);
    if (BONUS_IF.test(after) && (payAmount === undefined || payAmount.start < included.index)) continue;
    // '월 250만원 (상여금 포함 연봉 3,400만원)'의 설명은 연봉에 붙는다. 비율과 지급 횟수는 급여 금액이 아니다.
    const prefix = INCLUDED_AMOUNT_PREFIX.exec(after);
    if (payAmount && prefix) {
      const target = end + prefix[0].length;
      if (target !== payAmount.start && amounts.some((span) => span.start === sourceOffset + target)) continue;
    }
    const before = text.slice(0, included.index);
    // 주기나 비율은 이번 '상여금 … 포함'에 적힌 것만 본다. 앞의 다른 상여금 설명을 이어받지 않는다.
    const previousBonus = before.lastIndexOf("상여");
    const local = withoutPay.slice(previousBonus < 0 ? 0 : previousBonus + "상여".length, end);
    const monthlyAfter = /^\s*[,·;:(（-]?\s*(?:매월|매달)\s*(?:정기\s*)?지급(?!\s*(?:하지|되지|안|없|아님|제외))/.test(after);
    if (MONTHLY_BEFORE_BONUS.test(before) || MONTHLY_IN_BONUS.test(included[0]) || monthlyAfter) terms.push("매월");
    else terms.push(BONUS_TERMS.test(local) ? "방식적힘" : "방식모름");
  }
  return combinedBonusTerms(terms);
}

/** 같은 급여란에 기본급과 별도의 매월 상여액을 나란히 명시했는지 확인한다. */
export function separateMonthlyBonus(text: string, selected: number): "기본급" | "상여금" | undefined {
  if (!text.includes("기본급") || !text.includes("상여")) return undefined;
  const spans = amountSpansIn(text);
  for (let i = 1; i < spans.length; i++) {
    const base = spans[i - 1], bonus = spans[i];
    if (selected !== base.start && selected !== bonus.start) continue;
    if (!/(?:월\s*기본급|기본급\s*월)\s*[:：]?\s*$/.test(text.slice(0, base.start))) continue;
    if (!/^\s*(?:[,，+＋·]|및|와|과)?\s*(?:매월|매달)\s*(?:정기\s*)?상여금?\s*[:：]?\s*$/.test(text.slice(base.end, bonus.start))) continue;
    if (/^\s*(?:미지급|미포함|포함|제외|지급\s*(?:안|하지|없))/.test(text.slice(bonus.end))) continue;
    return selected === base.start ? "기본급" : "상여금";
  }
  return undefined;
}

/** 문장이 급여에 고정 연장수당 같은 수당이 들어 있다고 적었는지 */
export function statesFixedPay(text: string): boolean {
  return FIXED_PAY.test(text);
}

const HOURS = String.raw`(\d+(?:\.\d+)?)\s*시간`;
/** 주 40시간, 주40시간, 주당 40시간 */
const WEEKLY = new RegExp(String.raw`주\s*당?\s*${HOURS}`, "g");
/** 40시간/주 */
const PER_WEEK = new RegExp(String.raw`${HOURS}\s*\/\s*주`, "g");
/** 1일 8시간, 일 8시간, 하루 8시간 ('11일', '5일'의 일은 아니다) */
const DAILY = new RegExp(String.raw`(?:(?<!\d)1\s*일|하루|(?<![가-힣\d])일)\s*${HOURS}`, "g");
/** 주 5일 */
const DAYS = /주\s*(\d)\s*일/g;

/** 바로 뒤에 오면 일하기로 한 시간이 아니라 한도를 적은 말 ('주 52시간 이내') */
const LIMIT_AFTER = /^\s*(?:이내|이하|미만|한도|까지|[을를]\s*(?:넘지|초과하지))/;
/** 바로 앞에 오면 연장·최대 시간을 적은 말 ('연장근로 주 12시간') */
const LIMIT_BEFORE = /(?:연장근로|연장근무|초과근로|초과근무|연장|최대|최장)(?:는|은|시간은|시간)?\s*1?$/;

/** 한도가 아닌, 일하기로 한 주 근무시간만 */
function scheduledHours(text: string, pattern: RegExp): number[] {
  const hours: number[] = [];
  for (const match of text.matchAll(pattern)) {
    const after = text.slice(match.index + match[0].length);
    const before = text.slice(0, match.index);
    if (LIMIT_AFTER.test(after) || LIMIT_BEFORE.test(before)) continue;
    hours.push(Number(match[1]));
  }
  return hours;
}

/**
 * 문장에 적힌 주 근무시간. 읽지 못하거나, 한 문장에 서로 다른 값이 적혀 있으면 undefined.
 * 받는 모양: '주 40시간', '주40시간', '주당 40시간', '40시간/주', '1일(일, 하루) 8시간' × '주 5일'.
 * '09:00~18:00' 같은 시각은 읽지 않는다 (쉬는 시간을 알 수 없다).
 * '주 52시간 이내', '연장근로 주 12시간', '1일 8시간 이내'처럼 한도를 적은 말도 읽지 않는다.
 */
export function weeklyHoursIn(text: string): number | undefined {
  const values = [...scheduledHours(text, WEEKLY), ...scheduledHours(text, PER_WEEK)];
  // 하루 시간도 한도('1일 8시간 이내')는 읽지 않는다. 주 근무시간과 같은 검사(scheduledHours)를 쓴다.
  const daily = [...new Set(scheduledHours(text, DAILY))];
  // 근무일 수도 한도('주 5일 이내', '최대 주 5일')는 읽지 않는다.
  const scheduledDays = scheduledHours(text, DAYS);
  const days = [...new Set(scheduledDays)];
  const hasLimitedDays = Array.from(text.matchAll(DAYS)).length > scheduledDays.length;
  if (daily.length === 1 && days.length === 1 && !hasLimitedDays) values.push(daily[0] * days[0]);
  const distinct = [...new Set(values)];
  return distinct.length === 1 ? distinct[0] : undefined;
}

/** 단위마다 문장에 있어야 하는 말 */
const UNIT_WORDS: Record<PayUnit, RegExp> = {
  시급: /시급|시간급|시간당/,
  일급: /일급|일당/,
  // '12월 1일'의 월(숫자 바로 뒤의 월)과 '6개월'의 월은 아니다.
  월급: /월급|매월|\/\s*월|(?<![\d개])월(?=\s|\d)/,
  연봉: /연봉|연간|(?<![가-힣])연\s*\d/,
};

/** 문장에 그 급여 단위를 가리키는 말이 있는지 */
export function unitWritten(unit: PayUnit, text: string): boolean {
  return UNIT_WORDS[unit].test(text);
}

/**
 * 금액 바로 뒤에 붙여 적은 단위 ('2,250,000원/월', '2,250,000원 (월급)', '3,000만원(연봉)').
 * 단위 말 뒤에 숫자가 오면 뒤에 오는 다른 금액의 단위다 ('연봉 2,400만원 (월 200만원)'의 '(월 200').
 */
// 단위 말 바로 뒤는 낱말의 끝이어야 한다 (닫는 괄호, 쉼표, 빗금, 여는 괄호, 마침표, 가운뎃점, 쌍반점, 문장 끝, '기준'·'단위').
// '(연장근로수당 별도)'의 '연', '(시간외수당 별도)'의 '시간', '(월요일 지급)'의 '월'은 단위 말이 아니다.
const UNIT_END = "(?=\\s*(?:[),/(.·;]|$|기준|단위))";
// 빗금 뒤에 적은 단위('원/월')는 뜻이 분명해서 띄어 쓴 다른 말이 와도 받는다 ('원/월 지급').
// 숫자가 오면 다음 금액의 단위다 ('3,000만원/월 250만원'). 괄호 안에서는 받지 않는다 ('(시간 외 수당 별도)').
const SLASH_END = `(?:${UNIT_END}|(?=\\s+[^\\s\\d]))`;
const unitAfter = (words: string): RegExp =>
  new RegExp(`^\\s*(?:/\\s*(?:${words})${SLASH_END}|\\(\\s*(?:${words})${UNIT_END})`);
const UNIT_AFTER: Record<PayUnit, RegExp> = {
  시급: unitAfter("시급|시간급|시간당|시간"),
  일급: unitAfter("일급|일당|일"),
  월급: unitAfter("월급|월"),
  연봉: unitAfter("연봉|연간|연|년"),
};

const ALL_UNITS = Object.keys(UNIT_WORDS) as PayUnit[];
/** 금액 바로 뒤 괄호 안에 적은 요일 목록 ('(월·수·금 근무)', '(월, 수, 금)', '(일·월 휴무)'). '(월)', '(일급)'은 아니다. */
const WEEKDAYS_AFTER = /^\s*\(\s*[월화수목금토일](?:\s*[·ㆍ,/~-]\s*[월화수목금토일](?![가-힣]))+/;

/** index번째 조각 바로 앞 토막: 앞 조각의 끝(그 조각 뒤에 붙인 단위는 빼고), 없으면 문장 처음부터 이 조각의 첫 글자까지 */
function stretchBefore(text: string, spans: readonly AmountSpan[], index: number): string {
  let from = 0;
  if (index > 0) {
    const previousEnd = spans[index - 1].end;
    const between = text.slice(previousEnd, spans[index].start);
    const weekdays = WEEKDAYS_AFTER.exec(between);
    const bonusNote = /^\s*\((?:[^()]|\([^()]*\))*\)\s*[,，;；]/.exec(between);
    if (bonusNote?.[0].includes("상여")) {
      // 앞 금액의 지급 주기('매월 상여금 포함')는 다음 금액의 급여 단위가 아니다.
      from = previousEnd + bonusNote[0].length;
    } else if (weekdays) {
      // 다음 금액이 괄호 안에 있으면 요일만 건너뛰고 그 뒤의 '토요일 일급' 같은 단위는 남긴다.
      const close = between.indexOf(")");
      from = previousEnd + (close === -1 ? weekdays[0].length : close + 1);
    } else {
      const after = text.slice(previousEnd);
      const lengths = ALL_UNITS.map((unit) => UNIT_AFTER[unit].exec(after)?.[0].length ?? 0);
      from = previousEnd + Math.max(...lengths);
    }
  }
  // 조각의 첫 글자(숫자)까지 넣는다. '월250만원', '연 3,000만원'의 단위 말은 바로 뒤에 숫자가 와야 읽힌다.
  return text.slice(from, spans[index].start + 1);
}

/**
 * index번째 금액 조각의 단위가 그 단위인지. 단위 말은 이 조각 바로 앞 토막(isProbationSpan과 같은 방법)이나
 * 바로 뒤('원/월', '원(월급)')에서만 찾는다. 문장의 다른 금액 앞에 적힌 단위 말은 이 금액의 단위가 아니다
 * ('연봉 2,400만원 (월 200만원)'의 2,400만원은 월급이 아니다).
 * 앞 토막에 단위 말이 하나도 없으면 바로 앞 조각의 단위를 이어 쓴다 ('사원 월 230만원, 대리 250만원'의 250만원은 월급).
 */
export function unitWrittenAt(unit: PayUnit, text: string, spans: readonly AmountSpan[], index: number): boolean {
  const after = text.slice(spans[index].end);
  // 금액 바로 뒤 괄호 안의 요일 목록('(월·수·금 근무)', '(일·월 휴무)')은 단위 말이 아니다. 뒤에 붙은 단위로 읽지 않는다.
  if (!WEEKDAYS_AFTER.test(after)) {
    if (UNIT_AFTER[unit].test(after)) return true;
    // 이 금액 바로 뒤에 다른 단위가 붙어 있으면 그것이 이 금액의 단위다. 앞 금액의 단위를 잇지 않는다
    // ('연봉 3,000만원, 250만원/월'의 250만원을 AI가 연봉이라고 답해도 받지 않는다).
    if (ALL_UNITS.some((other) => other !== unit && UNIT_AFTER[other].test(after))) return false;
  }
  for (let at = index; at >= 0; at -= 1) {
    const before = stretchBefore(text, spans, at);
    if (UNIT_WORDS[unit].test(before)) return true;
    if (ALL_UNITS.some((other) => UNIT_WORDS[other].test(before))) return false;
    if (at > 0) {
      // 앞 조각 뒤에 붙여 적은 단위('250만원/월, 300만원')도 이어 쓴다.
      const attached = text.slice(spans[at - 1].end);
      // 앞 조각 뒤 괄호 안의 요일 목록은 단위가 아니다. 그 앞의 단위 말('시급 12,000원(월·수·금 근무), 13,000원'의 시급)을 이어 쓴다.
      if (WEEKDAYS_AFTER.test(attached)) continue;
      if (UNIT_AFTER[unit].test(attached)) return true;
      if (ALL_UNITS.some((other) => UNIT_AFTER[other].test(attached))) return false;
    }
  }
  return false;
}
