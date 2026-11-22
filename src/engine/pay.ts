import type { CompanyFact, Evidence, Verdict } from "@/types";
import { withDirection, withTopic } from "./korean";
import { postingEvidence, type PostingMark } from "./marks";
import { MONTHLY_HOURS, minimumWageOn, type MinimumWage } from "./minimum-wage";

/** 급여 단위 (기준 문서 4-2 D) */
export type PayUnit = "시급" | "일급" | "월급" | "연봉";

/** 공고에서 뽑은 보수 문장 하나. 금액과 시간은 코드가 문장에서 읽어 확인한 값만 들어 있다. */
export interface PayMark extends PostingMark {
  /** 원문에서 확인한 모집단위. 동일 문장이 여러 직무에 있으면 모두 담고, 급여와 직무의 연결이 모호하면 null이다. */
  workRoles?: string[] | null;
  commonHours?: boolean;
  /** 원. 코드가 문장에서 읽어 확인한 금액. 금액이 없는 문장('회사 내규')은 없다 */
  amount?: number;
  /** amount가 있을 때만. 금액은 있는데 단위 말이 문장에 없으면('급여: 3,000만원') 비어 있다 */
  unit?: PayUnit;
  /** 이 문장에서 코드가 읽은 주 근무시간 */
  weeklyHours?: number;
  /** 범위('월 250~300만원')의 높은 금액. 이때 amount는 낮은 금액이다 */
  amountMax?: number;
  /** 코드가 문장에서 읽은 결과, 이 금액이 수습 기간의 금액이면 true */
  probation?: boolean;
  /** 문장이 이 금액에 고정 연장수당 같은 수당이 들어 있다고 적었으면 true ('포괄임금', '고정OT 포함') */
  includesFixedPay?: boolean;
  /**
   * 문장이 이 금액에 상여금이 들어 있다고 적었을 때 (11-22 두 사람이 정함). 매월 정기로 준다고 적힌 상여금은 넣지 않는다.
   * - "방식모름": 상여금의 액수와 지급 주기가 적혀 있지 않다 ('연봉 3,000만 원(상여금 포함)')
   * - "방식적힘": 비율·금액·주기가 적혀 있다 ('상여금 600% 포함'). 상여금을 뺀 금액은 이 서비스가 계산하지 않는다
   * - "매월": 매월 준다고 적힌 상여금이다. 최저임금 비교에 넣는 돈이라 판정은 바꾸지 않고, 이유에만 그렇게 적는다
   */
  includesBonus?: "방식모름" | "방식적힘" | "매월";
  separateMonthlyBonus?: "기본급" | "상여금";
}

/** 월급·연봉을 월 환산액과 견줄 수 있는 주 근무시간. 월 209시간은 주 40시간 + 주휴 8시간 기준이다. */
const FULL_WEEK_HOURS = 40;

const AMOUNT_QUESTION = "세전 기본급은 얼마이고, 시급·월급·연봉 가운데 어느 단위로 주나요?";
const HOURS_QUESTION = "주 근무시간은 몇 시간인가요?";
const BELOW_QUESTION = "실제 근무시간은 몇 시간이고, 급여에 들어가는 항목(기본급·수당 등)은 무엇인가요?";
const DAILY_QUESTION = "하루 근무시간과 한 달 근무일수는 어떻게 되나요?";
const OTHER_HOURS_QUESTION = "주 근무시간과, 시간당으로 셈한 급여는 얼마인가요?";
const PROBATION_AFTER_QUESTION = "수습이 끝난 뒤의 급여는 얼마인가요?";
const PROBATION_BASIS_QUESTION = "수습 기간의 급여는 어떤 기준으로 정해졌나요?";
const FIXED_PAY_QUESTION = "기본급과 고정 연장수당은 각각 얼마인가요?";
const BONUS_QUESTION = "상여금은 언제 얼마씩 지급되며, 월 기본급은 얼마인가요?";
const START_QUESTION = "언제부터 일하게 되나요?";

/** 공식 자료의 보수 값 가운데 이 공고의 자리에 주는 금액이 아닌 것과, 그 까닭 */
const PAY_FACT_NOTES: Record<string, string> = {
  avg_pay: "회사 전체 평균이고 신입 초봉이 아닙니다",
  new_hire_pay: "정해진 기준(대졸·사무직 등)으로 계산한 기관의 신입 초임이고, 이 공고의 자리에 주는 금액이 아닙니다",
};

const UNIT_LABELS: Record<PayUnit, string> = { 시급: "시급", 일급: "일급", 월급: "월", 연봉: "연봉" };

/** 2250000 → "2,250,000" */
function won(amount: number): string {
  return amount.toLocaleString("en-US");
}

/** "월 2,250,000원", "연봉 30,000,000원" */
function money(unit: PayUnit, amount: number): string {
  return `${UNIT_LABELS[unit]} ${won(amount)}원`;
}

function wageEvidence(wage: MinimumWage): Evidence {
  return {
    kind: "official",
    text: `${wage.year}년 최저임금: 시간급 ${won(wage.hourly)}원, 월 환산액 ${won(wage.monthly)}원(월 ${MONTHLY_HOURS}시간 기준)`,
    sourceName: wage.notice,
    sourceUrl: wage.sourceUrl,
    asOf: wage.from,
  };
}

function factEvidence(fact: CompanyFact): Evidence {
  const evidence: Evidence = { kind: "official", text: fact.value, sourceName: fact.sourceName, asOf: fact.asOf };
  if (fact.sourceUrl !== undefined) evidence.sourceUrl = fact.sourceUrl;
  return evidence;
}

/** 공고 문장 근거. 같은 문장(같은 글, 같은 출처)은 한 번만, 순서는 지킨다. */
function postingEvidenceOf(marks: PayMark[]): Evidence[] {
  const seen = new Set<string>();
  const result: Evidence[] = [];
  for (const mark of marks) {
    const key = JSON.stringify([mark.sourceName, mark.text]);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(postingEvidence(mark));
  }
  return result;
}

type Paid = PayMark & {
  amount: number;
  unit: PayUnit;
  /** 같은 급여로 합친 다른 문장이 고정 수당이 들어 있다고 적었으면 그 문장 (근거에 싣는다) */
  fixedPayFrom?: PayMark;
  /** 같은 급여로 합친 다른 문장이 상여금 등이 들어 있다고 적었으면 그 문장 (근거에 싣는다) */
  bonusSources?: PayMark[];
};

/** 금액과 단위가 모두 확인된 문장 */
const hasAmount = (mark: PayMark): mark is Paid => mark.amount !== undefined && mark.unit !== undefined;

/** 금액은 확인했지만 단위 말이 없는 문장 */
const hasAmountOnly = (mark: PayMark): mark is PayMark & { amount: number } =>
  mark.amount !== undefined && mark.unit === undefined;

/** 범위의 높은 금액. 범위가 아니면 금액 그대로 */
const highOf = (mark: Paid): number => mark.amountMax ?? mark.amount;

/** "월 2,500,000원", 범위면 "월 2,500,000~3,000,000원" */
function moneyOf(mark: Paid): string {
  return mark.amountMax !== undefined && mark.amountMax !== mark.amount
    ? `${UNIT_LABELS[mark.unit]} ${won(mark.amount)}~${won(mark.amountMax)}원`
    : money(mark.unit, mark.amount);
}

/**
 * 시급을 월 금액으로 바꿀 때 곱하는 월 시간. 주 근무시간이 40시간보다 적다고 적혀 있으면
 * (주 근무시간 + 주휴시간) × 365/7/12. 주휴시간은 주 15시간 이상이면 주 근무시간의 1/5, 15시간보다 적으면 0이다.
 * 주 근무시간이 40시간이거나 없거나 문장마다 다르면 월 209시간이다.
 */
function monthlyHoursFor(weeklyHours: number | undefined): number {
  if (weeklyHours === undefined || weeklyHours >= FULL_WEEK_HOURS) return MONTHLY_HOURS;
  const paidRest = weeklyHours >= 15 ? weeklyHours / 5 : 0;
  return ((weeklyHours + paidRest) * 365) / 7 / 12;
}

/** 같은 급여인지 견줄 때 쓰는 월 금액. 시급은 월 시간(monthlyHoursFor)을 곱한다. 일급은 바꿀 수 없다. */
function monthlyOf(unit: PayUnit, amount: number, monthlyHours: number): number | undefined {
  if (unit === "시급") return amount * monthlyHours;
  if (unit === "월급") return amount;
  if (unit === "연봉") return amount / 12;
  return undefined;
}

/** 같은 급여를 두 단위로 적었을 때 남길 순서. 시급은 주 근무시간 없이도 견줄 수 있어 가장 앞이다. */
const KEEP_ORDER: PayUnit[] = ["시급", "월급", "연봉", "일급"];

/** 두 월 금액이 0.5% 안에서 같은지 */
function closeMonthly(a: number | undefined, b: number | undefined): boolean {
  if (a === undefined || b === undefined) return false;
  return Math.abs(a - b) <= Math.max(a, b) * 0.005;
}

/**
 * 같은 급여인지. 단위가 같으면 금액이(범위면 낮은 값과 높은 값이 모두) 같아야 한다.
 * '연봉 3,000만원 (월 250만원)'처럼 같은 급여를 두 단위로 적은 것도 같다고 본다 (월 금액으로 바꿔 0.5% 안).
 */
function samePay(a: Paid, b: Paid, monthlyHours: number): boolean {
  if (a.unit === b.unit) return a.amount === b.amount && highOf(a) === highOf(b);
  // 서로 다른 직무에 적힌 두 단위는 환산액이 비슷하다는 이유만으로 같은 급여로 합치지 않는다.
  const ar = a.workRoles, br = b.workRoles;
  if (ar === null || br === null || (ar?.length ?? 0) !== (br?.length ?? 0) || ar?.some((r) => !br?.includes(r))) return false;
  return (
    closeMonthly(monthlyOf(a.unit, a.amount, monthlyHours), monthlyOf(b.unit, b.amount, monthlyHours)) &&
    closeMonthly(monthlyOf(a.unit, highOf(a), monthlyHours), monthlyOf(b.unit, highOf(b), monthlyHours))
  );
}

/** 같은 단위의 두 급여가 겹치는지. 범위면 [낮은 값, 높은 값]으로 본다 ('월 250~300만원'과 '월 300만원'은 겹친다). */
const overlaps = (a: Paid, b: Paid): boolean => a.amount <= highOf(b) && b.amount <= highOf(a);

/**
 * 한 게시본에 적힌 서로 다른 급여 (적힌 순서). 같은 급여를 두 단위로 적었으면 견주기 쉬운 쪽을 남긴다
 * (시급 > 월급 > 연봉). 시급은 그 급여에 적용되는 주 근무시간으로 월 금액을 셈한다.
 */
function distinctPays(marks: Paid[], allMarks: PayMark[]): Paid[] {
  const result: Paid[] = [];
  for (const mark of marks) {
    const monthlyHours = monthlyHoursFor(weeklyHoursOf(hoursFor(mark, allMarks)).hours);
    const at = result.findIndex((other) => samePay(other, mark, monthlyHours));
    if (at === -1) result.push(mark);
    else result[at] = merged(result[at], mark);
  }
  return result;
}

/**
 * 같은 급여로 본 두 문장 가운데 남길 것. 단위는 KEEP_ORDER로 고르고, 단위가 같으면 고정 수당이 들어 있다고 적은 쪽을 남긴다.
 * 한쪽만 고정 수당이 들어 있다고 적었는데 다른 쪽을 남기면, 남긴 쪽에 그 사실(includesFixedPay)과 그 문장(fixedPayFrom)을 옮긴다.
 */
function merged(kept: Paid, mark: Paid): Paid {
  const order = KEEP_ORDER.indexOf(mark.unit) - KEEP_ORDER.indexOf(kept.unit);
  const takeNew = order < 0 || (order === 0 && mark.includesFixedPay === true && !kept.includesFixedPay);
  const [chosen, other] = takeNew ? [mark, kept] : [kept, mark];
  // 금액이 같아 한 줄로 보여 줘도 그 금액이 적용되는 모든 직무의 시간을 확인한다.
  const workRoles = chosen.workRoles === other.workRoles ? chosen.workRoles
    : chosen.workRoles && other.workRoles ? [...new Set([...chosen.workRoles, ...other.workRoles])] : null;
  let result: Paid = { ...chosen, workRoles };
  if (!chosen.includesFixedPay && other.includesFixedPay) {
    result = { ...result, includesFixedPay: true, fixedPayFrom: other.fixedPayFrom ?? other };
  }
  return withBonusTerms(result, other);
}

/** 같은 급여 표기에서 지급 방식을 보완한다. 다른 구체적인 주기가 함께 적히면 매월 지급으로 단정하지 않는다. */
export function combinedBonusTerms(terms: PayMark["includesBonus"][]): PayMark["includesBonus"] {
  return terms.includes("방식적힘") ? "방식적힘" : terms.includes("매월") ? "매월"
    : terms.includes("방식모름") ? "방식모름" : undefined;
}

function withBonusTerms(pay: Paid, other: Paid): Paid {
  if (!other.includesBonus && !other.separateMonthlyBonus) return pay;
  return {
    ...pay,
    includesBonus: combinedBonusTerms([pay.includesBonus, other.includesBonus]),
    separateMonthlyBonus: pay.separateMonthlyBonus ?? other.separateMonthlyBonus,
    bonusSources: [...new Set([...(pay.bonusSources ?? []), other, ...(other.bonusSources ?? [])])],
  };
}

/** 같은 공고의 직무·공통 조건에서 확인한 시간만 사용한다. */
function hoursFor(pay: Paid, marks: PayMark[]): PayMark[] {
  const candidates = marks.filter((hour) => {
    if (hour.weeklyHours === undefined) return false;
    if (hour.commonHours) return true;
    if (hour.workRoles === null || pay.workRoles === null) return false;
    if (pay.workRoles || hour.workRoles) return pay.workRoles?.some((role) => hour.workRoles?.includes(role));
    if (hour.sourceName === pay.sourceName) return true;
    // 두 게시본이 같은 단위·겹치는 보통 급여를 명시한 경우.
    return marks.some((other) => other.sourceName === hour.sourceName && other.workRoles === undefined &&
      hasAmount(other) && !other.probation && !pay.probation && other.unit === pay.unit && overlaps(pay, other));
  });
  // 직무가 여러 곳이면 모든 직무에 시간이 있어야 한다. 서로 다른 시간이 함께 있으면 호출부가 ③으로 둔다.
  if (pay.workRoles && !candidates.some((hour) => hour.commonHours)) {
    const covered = new Set(candidates.flatMap((hour) => hour.workRoles ?? []));
    if (!pay.workRoles.every((role) => covered.has(role))) return [];
  }
  return candidates;
}

/** 두 번째 게시본에서 뽑은 문장인지 (verify.ts가 where 앞에 '두 번째 게시본'을 붙인다) */
const fromSecond = (mark: PayMark) => mark.where.startsWith("두 번째 게시본");

/**
 * 판정 규칙 D: 보수 (기준 문서 4-2 D, 4-3).
 *
 * 1. 금액이 적힌 문장이 없을 때
 *    - 공식 자료의 보수 값(avg_pay, new_hire_pay)이 있으면 ③. 그 값은 이 공고의 자리에 주는 금액이 아니다.
 *    - 없으면 ④.
 * 2. 금액은 있는데 단위(시급·월급·연봉)를 알 수 없으면 ③. 어느 단위인지 묻는다.
 * 3. 금액과 단위가 적힌 문장이 있을 때. 게시본마다 수습 기간의 금액과 그 밖의 금액(보통 금액)을 나눈다.
 *    - 한 게시본 안에 서로 다른 보통 금액이 둘 이상이면(직급별 금액, 제목의 최대 금액 등)
 *      어느 것이 지원하는 자리의 금액인지 알 수 없어 ④. 한 게시본 안의 다른 금액은 ②로 알리지 않는다.
 *      '연봉 3,000만원 (월 250만원)', '시급 10,320원 (월 2,156,880원)'처럼 같은 급여를 두 단위로 적은 것은 하나로 센다.
 *      수습 금액은 '여러 가지'로 세지 않는다.
 *    - 기준 공고와 두 번째 게시본이 같은 단위의 보통 금액을 적었고 두 금액(범위면 [낮은 값, 높은 값])이
 *      겹치지 않으면 ②. 수습 금액끼리나 수습 금액과는 견주지 않는다.
 *    - 보통 금액이 없고 수습 금액만 있으면 ③. 수습이 끝난 뒤의 급여를 묻는다.
 *    - 그 밖에는 보통 금액을 최저임금과 견준다 (compareWithMinimumWage). 수습 금액은 이유에 함께 적는다.
 *      두 게시본이 같은 단위로 겹치는 금액을 적었으면 두 게시본 가운데 가장 낮은 금액으로 견준다.
 *      단위가 다르면(월급과 연봉) 기준 공고의 금액으로 견준다.
 */
export function judgePay(marks: PayMark[], facts: CompanyFact[], asOf: string): Verdict {
  const paid = marks.filter(hasAmount);
  // 같은 원문에서 기본급도 읽었으면 별도 상여액을 또 하나의 채용 급여로 세지 않는다.
  const amounts = paid.filter((mark) => mark.separateMonthlyBonus !== "상여금" || !paid.some((other) =>
    other.separateMonthlyBonus === "기본급" && other.sourceName === mark.sourceName && other.text === mark.text));
  if (amounts.length === 0) {
    const amountOnly = marks.filter(hasAmountOnly);
    return amountOnly.length > 0 ? withoutUnit(amountOnly) : withoutAmount(marks, facts);
  }

  // 게시본마다 서로 다른 급여를 수습 금액과 보통 금액으로 나눠 모은다. 기준 공고가 먼저다.
  // 문장마다 주 근무시간이 다르면 hours는 비어 있고, 시급의 월 금액은 월 209시간으로 셈한다.
  const sources = [amounts.filter((mark) => !fromSecond(mark)), amounts.filter(fromSecond)]
    .filter((group) => group.length > 0)
    .map((group) => {
      const ordinary = group.filter((mark) => !mark.probation);
      return {
        second: fromSecond(group[0]), ordinary,
        pays: distinctPays(ordinary, marks),
        probation: distinctPays(group.filter((mark) => mark.probation === true), marks),
      };
    });

  // 한 게시본 안에 서로 다른 보통 금액이 둘 이상: 목록
  const listing = sources.find((source) => source.pays.length >= 2);
  if (listing) {
    const listed = listing.pays.map(moneyOf);
    const joined = [...listed.slice(0, -1), withDirection(listed[listed.length - 1])].join(", ");
    return {
      condition: "pay",
      code: "NO_EVIDENCE",
      reason: `${listing.second ? "두 번째 게시본" : "공고"}에 급여가 여러 가지 적혀 있습니다(${listed.join(", ")}). 지원하는 자리의 금액이 어느 것인지는 공고만으로 알 수 없습니다.`,
      evidence: postingEvidenceOf(amounts),
      questions: [`급여가 ${joined} 적혀 있는데, 제가 지원하는 자리의 금액은 어느 것인가요?`],
      aiWritten: [],
      headline: "급여가 여러 개 적혀 있어요 · 지원할 자리의 금액을 확인해야 해요",
    };
  }

  // 두 게시본이 같은 단위로 겹치지 않는 보통 금액을 적었으면 불일치
  const [base, comparison] = sources;
  const shared = base.ordinary.flatMap((a) => (comparison?.ordinary ?? [])
    .filter((b) => a.unit === b.unit && a.workRoles !== null && b.workRoles !== null &&
      (!a.workRoles || !b.workRoles || a.workRoles.some((role) => b.workRoles?.includes(role))))
    .map((b) => ({ a, b })));
  const conflict = shared.find(({ a, b }) => !overlaps(a, b));
  if (conflict) {
    const { a, b } = conflict;
    const pair = `${withTopic(a.where)} ${moneyOf(a)}, ${withTopic(b.where)} ${moneyOf(b)}`;
    return {
      condition: "pay",
      code: "CONFLICT",
      reason: `${pair}입니다. 두 게시본의 급여가 서로 다르게 적혀 있습니다.`,
      evidence: postingEvidenceOf(amounts),
      questions: [
        `${withTopic(a.where)} ${moneyOf(a)}, ${withTopic(b.where)} ${withDirection(moneyOf(b))} 되어 있는데, 어느 쪽이 맞나요?`,
      ],
      aiWritten: [],
      headline: "급여가 다르게 적혀 있어요",
    };
  }

  // 견줄 보통 금액. 기준 공고에 없으면 두 번째 게시본의 것
  const main = sources.find((source) => source.pays.length > 0);
  const probation = main?.probation[0] ?? sources.find((source) => source.probation.length > 0)?.probation[0];
  if (!main) {
    const ordinary = marks.filter(hasAmountOnly).filter((mark) => !mark.probation);
    if (ordinary.length) return withoutUnit(ordinary);
    return probationOnly(probation as Paid, amounts);
  }
  // 같은 단위로 겹치는 두 게시본의 금액은 두 게시본 가운데 가장 낮은 금액으로 견준다 (4-2 D 첫째 줄).
  const lower = shared.find(({ a, b }) => b.amount < a.amount);
  if (lower) {
    const preferred = comparison.pays[0];
    let amount: Paid = { ...lower.b, workRoles: preferred.workRoles };
    if (preferred.includesFixedPay && !amount.includesFixedPay) {
      amount = { ...amount, includesFixedPay: true, fixedPayFrom: preferred.fixedPayFrom ?? preferred };
    }
    amount = withBonusTerms(amount, preferred);
    return compareWithMinimumWage(amount, probation, marks, asOf, lower.a);
  }
  let amount = main.pays[0];
  // 금액 범위가 겹치기만 하거나 다른 직무이면 다른 게시본의 지급 방식을 옮기지 않는다.
  if (shared.some(({ a, b }) => a.amount === b.amount && highOf(a) === highOf(b))) {
    amount = withBonusTerms(amount, comparison.pays[0]);
  }
  return compareWithMinimumWage(amount, probation, marks, asOf);
}

/** 보통 금액은 없고 수습 기간의 금액만 적혀 있을 때 */
function probationOnly(probation: Paid, amounts: Paid[]): Verdict {
  return {
    condition: "pay",
    code: "NOT_COMPARABLE",
    reason: `공고에 수습 기간의 급여(${moneyOf(probation)})만 적혀 있습니다. 수습이 끝난 뒤의 급여를 알 수 없어 최저임금과 견주지 못했습니다.`,
    evidence: postingEvidenceOf(amounts),
    questions: [PROBATION_AFTER_QUESTION],
    aiWritten: [],
    headline: `수습 기간 ${moneyOf(probation)} · 수습 뒤 급여는 공고에 없어요`,
  };
}

/** 금액은 문장에서 확인했지만 시급·월급·연봉 가운데 어느 것인지 적혀 있지 않을 때 */
function withoutUnit(marks: (PayMark & { amount: number })[]): Verdict {
  const amounts = [...new Set(marks.map((mark) => mark.amountMax !== undefined && mark.amountMax !== mark.amount
    ? `${won(mark.amount)}~${won(mark.amountMax)}원` : `${won(mark.amount)}원`))];
  return {
    condition: "pay",
    code: "NOT_COMPARABLE",
    reason: `공고에 금액(${amounts.join(", ")})은 적혀 있지만, 시급·월급·연봉 가운데 어느 단위인지 적혀 있지 않아 최저임금과 견주지 못했습니다.`,
    evidence: postingEvidenceOf(marks),
    questions: [`공고에 적힌 ${amounts.join(", ")}은 시급·월급·연봉 가운데 어느 것인가요?`],
    aiWritten: [],
    headline: `${amounts.join(", ")} · 시급·월급·연봉 가운데 어느 것인지 공고에 없어요`,
  };
}

function withoutAmount(marks: PayMark[], facts: CompanyFact[]): Verdict {
  // 사람이 원문을 확인한 공식 자료만 쓴다. 2차 출처 값은 '공식 자료'라고 적을 수 없다.
  const payFacts = facts.filter(
    (fact) => fact.key in PAY_FACT_NOTES && fact.level === "official" && fact.checkedBy.trim() !== "",
  );
  // 금액도 근무시간도 없는 급여 문장('급여: 회사 내규에 따름' 등)
  const vague = marks.filter((mark) => mark.weeklyHours === undefined && !mark.where.endsWith("근무시간"));
  const only =
    vague.length > 0
      ? ` 급여 문장에는 금액 없이 이렇게만 적혀 있습니다: ${vague.map((mark) => `'${mark.text}'`).join(", ")}.`
      : "";
  const evidence = postingEvidenceOf(marks);
  const questions = [AMOUNT_QUESTION, HOURS_QUESTION];

  if (payFacts.length === 0) {
    return {
      condition: "pay",
      code: "NO_EVIDENCE",
      reason: `공고에 급여 금액이 적혀 있지 않습니다.${only}`,
      evidence,
      questions,
      aiWritten: [],
      headline: NO_AMOUNT_HEADLINE,
    };
  }

  const notes = payFacts
    .map(
      (fact) =>
        ` 공식 자료(${fact.sourceName}, ${fact.asOf} 기준)에 적힌 값은 '${fact.value}'입니다. 이 값은 ${PAY_FACT_NOTES[fact.key]}.`,
    )
    .join("");
  return {
    condition: "pay",
    code: "NOT_COMPARABLE",
    reason: `공고에 급여 금액이 적혀 있지 않습니다.${only}${notes} 그래서 이 공고의 급여와 견줄 수 없습니다.`,
    evidence: [...evidence, ...payFacts.map(factEvidence)],
    questions,
    aiWritten: [],
    headline: `${NO_AMOUNT_HEADLINE} · ${referenceOnly(payFacts)}`,
  };
}

const NO_AMOUNT_HEADLINE = "공고에 급여 금액이 없어요";

/** 공식 자료의 보수 값이 있을 때 첫 줄의 뒷부분. 어느 값인지 이름을 붙인다. */
function referenceOnly(payFacts: CompanyFact[]): string {
  const keys = new Set(payFacts.map((fact) => fact.key));
  if (keys.size > 1) return "공시된 보수 값은 참고만 할 수 있어요";
  return keys.has("new_hire_pay")
    ? "기관 공시 초임은 참고만 할 수 있어요"
    : "회사 전체 평균 급여는 참고만 할 수 있어요";
}

/** 이 공고 문장들이 말하는 주 근무시간. 없거나 문장마다 다르면 undefined와 그 까닭 */
function weeklyHoursOf(marks: PayMark[]): { hours?: number; differ: boolean } {
  const values = [...new Set(marks.flatMap((mark) => (mark.weeklyHours === undefined ? [] : [mark.weeklyHours])))];
  if (values.length === 1) return { hours: values[0], differ: false };
  return { differ: values.length > 1 };
}

/** 최저임금과 견줄 값. 시급은 그대로, 월급·연봉은 주 40시간일 때만 월 금액(연봉은 12로 나누고 원 아래는 버린다). */
function comparableValue(mark: Paid, hours: number | undefined): number | undefined {
  if (mark.unit === "시급") return mark.amount;
  if (hours !== FULL_WEEK_HOURS) return undefined;
  if (mark.unit === "월급") return mark.amount;
  if (mark.unit === "연봉") return Math.floor(mark.amount / 12);
  return undefined;
}

/** 그해 최저임금 가운데 견줄 기준 (시급은 시간급, 그 밖에는 월 환산액) */
const thresholdOf = (wage: MinimumWage, unit: PayUnit): number => (unit === "시급" ? wage.hourly : wage.monthly);

/** "2027-01-01" → "2027년 1월 1일" */
function dateLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

const ANNUAL_NOTE = " 연봉을 12로 나눠 월 금액으로 계산했습니다. 상여금이나 수당이 들어 있는지는 공고만으로 알 수 없습니다.";
const RANGE_NOTE = " 범위의 가장 낮은 금액으로 견주었습니다.";

/**
 * 보통 금액을 최저임금과 견준다.
 * - 고정 연장수당 같은 수당이 들어 있다고 적힌 금액은 기본급을 가려낼 수 없어 견주지 않고 ③.
 * - 일급, 주 근무시간이 없거나 주 40시간이 아닌 월급·연봉, 그해 값이 없는 기준일은 ③.
 * - 기준일의 해(올해) 값과, 값이 있으면 다음 해 1월 1일의 값과 함께 견준다.
 *   올해보다 적으면 ②. 두 해 모두 같거나 많으면(다음 해 값이 없으면 올해만) ①. 그 사이면 ③(일하는 해에 따라 다르다).
 * - 범위는 가장 낮은 금액으로 견준다.
 * - 수습 금액이 따로 있으면 이유에 적고, 같은 방식으로 견줘 올해 최저임금보다 적으면 그 사실과 질문을 덧붙인다.
 *   판정은 바꾸지 않는다 (수습 기간에는 최저임금을 달리 적용하는 경우가 있다).
 * - higherBase: mark가 두 번째 게시본의 금액이고, 같은 단위로 겹치는 기준 공고의 금액이 더 높을 때 그 금액.
 *   이유에 두 금액을 함께 적고, 두 번째 게시본의 금액(가장 낮은 금액)으로 견주었다고 적는다.
 */
function compareWithMinimumWage(
  mark: Paid,
  probation: Paid | undefined,
  marks: PayMark[],
  asOf: string,
  higherBase?: Paid,
): Verdict {
  const hourMarks = hoursFor(mark, marks);
  const { hours, differ } = weeklyHoursOf(hourMarks);
  const posting = postingEvidenceOf([
    ...(higherBase ? [higherBase] : []),
    mark,
    ...(mark.fixedPayFrom ? [mark.fixedPayFrom] : []),
    ...(mark.bonusSources ?? []),
    ...(probation ? [probation] : []),
    ...hourMarks,
  ]);
  const stated = moneyOf(mark);
  const statedWithHours = hours !== undefined && mark.unit !== "시급" ? `${stated}(주 ${hours}시간)` : stated;
  /** 이유의 첫 문장. 두 게시본의 금액을 함께 적을 때는 어느 게시본의 금액으로 견주었는지 적는다. */
  const opening = (text: string): string =>
    higherBase
      ? `공고의 급여는 ${moneyOf(higherBase)}, 두 번째 게시본의 급여는 ${text}입니다. 두 게시본 가운데 가장 낮은 금액(두 번째 게시본)으로 견주었습니다.`
      : `공고의 급여는 ${text}입니다.`;
  const current = minimumWageOn(asOf);

  // 수습 금액을 이유와 질문에 덧붙인다. 판정은 바꾸지 않는다.
  const withProbation = (verdict: Verdict): Verdict => {
    if (!probation) return verdict;
    let note = ` 수습 기간의 급여는 ${moneyOf(probation)}으로 따로 적혀 있습니다.`;
    const questions = [...verdict.questions];
    const value = probation.includesFixedPay ? undefined : comparableValue(probation, weeklyHoursOf(hoursFor(probation, marks)).hours);
    if (current && value !== undefined && value < thresholdOf(current, probation.unit)) {
      note += " 수습 기간의 금액은 최저임금보다 적게 계산됩니다. 수습 기간에는 최저임금을 달리 적용하는 경우가 있어 이 금액은 견주지 않았습니다.";
      questions.push(PROBATION_BASIS_QUESTION);
    }
    return { ...verdict, reason: verdict.reason + note, questions };
  };
  const notComparable = (reason: string, questions: string[], why: string, extra: Evidence[] = []): Verdict =>
    withProbation({
      condition: "pay",
      code: "NOT_COMPARABLE",
      reason,
      evidence: [...posting, ...extra],
      questions,
      aiWritten: [],
      headline: `${stated} · ${why}`,
    });

  if (mark.separateMonthlyBonus) {
    return notComparable(
      "월 기본급과 매월 상여금이 따로 적혀 있습니다. 두 금액을 합산하지 않아 최저임금과 비교할 수 없습니다.",
      ["매월 지급되는 상여금을 포함한 세전 월 급여는 얼마인가요?"],
      "기본급과 매월 상여금을 합한 금액을 확인해야 해요",
    );
  }
  if (mark.includesFixedPay) {
    return notComparable(
      `${opening(stated)} 이 금액에는 고정 연장수당 같은 수당이 들어 있다고 적혀 있습니다. 최저임금과 견줄 금액(기본급)을 가려낼 수 없어 견주지 못했습니다.`,
      [FIXED_PAY_QUESTION],
      "수당 포함 금액이라 최저임금과 견주지 못했어요",
    );
  }
  if (!current) {
    return notComparable(
      `${opening(statedWithHours)} 기준일(${asOf})에 적용되는 최저임금 값이 없어 견주지 못했습니다.`,
      [BELOW_QUESTION],
      "기준일의 최저임금 값이 없어 견주지 못했어요",
    );
  }
  const official = wageEvidence(current);
  if (mark.unit === "일급") {
    return notComparable(
      `${opening(stated)} 일급은 하루 근무시간과 한 달 근무일수를 알아야 최저임금과 견줄 수 있어 견주지 못했습니다.`,
      [DAILY_QUESTION],
      "하루 근무시간과 근무일수를 확인해야 해요",
      [official],
    );
  }

  if (mark.unit !== "시급") {
    if (hours === undefined) {
      const why = differ ? "주 근무시간이 문장마다 다르게 적혀 있어" : marks.some((item) => item.weeklyHours !== undefined)
        ? "이 급여에 적용되는 주 근무시간을 확인할 수 없어" : "주 근무시간이 공고에 적혀 있지 않아";
      return notComparable(
        `${opening(stated)} ${why} 최저임금 월 환산액과 견주지 못했습니다.`,
        [HOURS_QUESTION],
        differ ? "주 근무시간이 다르게 적혀 있어요" : "주 근무시간을 확인해야 해요",
        [official],
      );
    }
    if (hours !== FULL_WEEK_HOURS) {
      return notComparable(
        `${opening(statedWithHours)} 최저임금 월 환산액은 주 ${FULL_WEEK_HOURS}시간(월 ${MONTHLY_HOURS}시간) 기준이라, 주 ${hours}시간 근무의 월 급여와는 견주지 못했습니다.`,
        [OTHER_HOURS_QUESTION],
        `주 ${hours}시간 근무라 최저임금과 견주지 못했어요`,
        [official],
      );
    }
  }

  const calc: Evidence[] = [];
  // 공고가 상여금이 들어 있다고 적었으면 '들어 있는지 알 수 없다'고 하지 않는다. 적게 계산될 때(②) 빼면 더 적다고 적는다.
  const annualNote =
    mark.unit !== "연봉"
      ? ""
      : mark.includesBonus === "매월"
        ? " 연봉을 12로 나눠 월 금액으로 계산했습니다. 매월 주는 상여금이 포함돼 있다고 적혀 있어 그대로 견주었습니다."
        : mark.includesBonus
          ? " 연봉을 12로 나눠 월 금액으로 계산했습니다. 이 금액에는 상여금이 포함돼 있어, 상여금을 빼면 더 적습니다."
          : ANNUAL_NOTE;
  if (mark.unit === "연봉") {
    calc.push({
      kind: "calc",
      text: `${money(mark.unit, mark.amount)} ÷ 12 = 월 ${won(Math.floor(mark.amount / 12))}원`,
      sourceName: "계산",
      asOf,
    });
  }

  // 여기서는 시급이거나, 주 40시간의 월급·연봉이다.
  const value = comparableValue(mark, hours) as number;
  const hourly = mark.unit === "시급";
  const unitLabel = hourly ? "시급" : "월";
  const kindLabel = hourly ? "시급" : "월 환산액";
  const rangeNote = mark.amountMax !== undefined ? RANGE_NOTE : "";
  // 범위는 가장 낮은 금액으로 견주므로, 적다고 할 때 첫 줄에도 그렇게 적는다.
  const lowest = mark.amountMax !== undefined && mark.amountMax !== mark.amount ? "가장 낮은 금액이 " : "";
  const line = (wage: MinimumWage): Evidence => {
    const threshold = thresholdOf(wage, mark.unit);
    return {
      kind: "calc",
      text: `${unitLabel} ${won(value)}원 ${value >= threshold ? "≥" : "<"} ${won(threshold)}원(${wage.year}년 최저임금 ${kindLabel})`,
      sourceName: "계산",
      asOf,
    };
  };
  const currentThreshold = thresholdOf(current, mark.unit);

  // 올해 최저임금보다 적으면 ②
  if (value < currentThreshold) {
    const assumption = hourly
      ? "공고에 적힌 금액을 시간당 급여로 보고 견주었습니다."
      : `${annualNote.trim()} 공고에 적힌 금액을 월 급여로 보고, 주 ${FULL_WEEK_HOURS}시간 근무(주휴를 더한 월 ${MONTHLY_HOURS}시간) 기준으로 견주었습니다.`.trim();
    return withProbation({
      condition: "pay",
      code: "CONFLICT",
      reason: `${opening(statedWithHours)} ${current.year}년 최저임금 ${kindLabel} ${won(currentThreshold)}원보다 ${won(currentThreshold - value)}원 적습니다.${rangeNote} ${assumption}`,
      evidence: [...posting, ...calc, line(current), official],
      questions: [BELOW_QUESTION],
      aiWritten: [],
      headline: `${stated} · ${lowest}${current.year}년 최저임금 ${kindLabel}보다 ${won(currentThreshold - value)}원 적어요`,
    });
  }

  // 그대로 계산하면 올해 최저임금 이상이지만, 이 금액에 상여금이 들어 있다고 적혀 있으면 견주지 않는다(③. 11-22 두 사람이 정함).
  // 확인할 것은 상여금이 들어 있는지가 아니라 얼마를 어떤 주기로 주는지다. 매월 정기로 주는 상여금만 최저임금 비교에 넣는다.
  // (상여금을 모두 넣어 계산해도 올해 기준보다 적은 금액은 빼도 적으므로 위에서 ②로 나갔다.)
  const next = minimumWageOn(`${current.year + 1}-01-01`);
  const reachesNext = !next || next.noticedOn > asOf || value >= thresholdOf(next, mark.unit);
  if (reachesNext && (mark.includesBonus === "방식모름" || mark.includesBonus === "방식적힘")) {
    const why =
      mark.includesBonus === "방식모름"
        ? "상여금 액수와 지급 주기가 적혀 있지 않아 매월 받는 금액을 최저임금과 비교하기 어렵습니다."
        : "상여금을 뺀 매월 급여는 이 서비스가 계산하지 않아, 매월 받는 금액을 최저임금과 비교하기 어렵습니다.";
    return notComparable(
      `${opening(statedWithHours)} 이 금액에는 상여금이 포함돼 있습니다. ${why}`,
      [BONUS_QUESTION],
      "상여금 포함 금액이라 최저임금과 비교하지 못했어요",
    );
  }

  // 다음 해 값이 없으면 올해 값과만 견준다.
  if (!next || next.noticedOn > asOf) {
    const standard = hourly
      ? `${current.year}년 최저임금 시급 ${won(current.hourly)}원`
      : `${current.year}년 최저임금 월 환산액 ${won(current.monthly)}원(시급 ${won(current.hourly)}원, 월 ${MONTHLY_HOURS}시간 기준)`;
    return withProbation({
      condition: "pay",
      code: "CONFIRMED",
      reason: `${opening(statedWithHours)} ${standard}과 같거나 많습니다.${rangeNote}${annualNote} 이 판정은 최저임금 이상인지만 견준 것입니다.`,
      evidence: [...posting, ...calc, line(current), official],
      questions: [],
      aiWritten: [],
      headline: `${stated} · ${current.year}년 최저임금 이상`,
    });
  }

  const nextThreshold = thresholdOf(next, mark.unit);
  const evidence = [...posting, ...calc, line(current), line(next), official, wageEvidence(next)];

  // 두 해 모두 같거나 많으면 ①
  if (value >= nextThreshold) {
    const both = hourly
      ? `${current.year}년 최저임금 시급 ${won(current.hourly)}원, ${next.year}년 시급 ${won(next.hourly)}원과 견주어 두 해 모두 같거나 많습니다.`
      : `${current.year}년 최저임금 월 환산액 ${won(current.monthly)}원, ${next.year}년 월 환산액 ${won(next.monthly)}원과 견주어 두 해 모두 같거나 많습니다(월 ${MONTHLY_HOURS}시간 기준).`;
    return withProbation({
      condition: "pay",
      code: "CONFIRMED",
      reason: `${opening(statedWithHours)} ${both}${rangeNote}${annualNote} 이 판정은 최저임금 이상인지만 견준 것입니다.`,
      evidence,
      questions: [],
      aiWritten: [],
      headline: `${stated} · ${current.year}·${next.year}년 최저임금 이상`,
    });
  }

  // 올해 값 이상, 다음 해 값 미만: 일하는 해에 따라 결과가 달라 ③
  const thisYear = value === currentThreshold ? "과 같지만" : "보다는 많지만";
  return withProbation({
    condition: "pay",
    code: "NOT_COMPARABLE",
    reason: `${opening(statedWithHours)} ${current.year}년 최저임금 ${kindLabel} ${won(currentThreshold)}원${thisYear}, ${dateLabel(next.from)}부터 적용되는 ${kindLabel} ${won(nextThreshold)}원보다 ${won(nextThreshold - value)}원 적습니다. 일하는 해에 따라 결과가 달라 확정하지 않았습니다.${rangeNote}${annualNote}`,
    evidence,
    questions: [START_QUESTION, `${next.year}년에도 일한다면 그때의 급여는 얼마인가요?`],
    aiWritten: [],
    headline: `${stated} · ${current.year}년 최저임금 이상, ${lowest}${next.year}년 값보다 ${won(nextThreshold - value)}원 적어요`,
  });
}
