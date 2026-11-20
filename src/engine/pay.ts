import type { CompanyFact, Evidence, Verdict } from "@/types";
import { withDirection, withTopic } from "./korean";
import { postingEvidence, type PostingMark } from "./marks";
import { MONTHLY_HOURS, minimumWageOn, type MinimumWage } from "./minimum-wage";

/** 급여 단위 (기준 문서 4-2 D) */
export type PayUnit = "시급" | "일급" | "월급" | "연봉";

/** 공고에서 뽑은 보수 문장 하나. 금액과 시간은 코드가 문장에서 읽어 확인한 값만 들어 있다. */
export interface PayMark extends PostingMark {
  /** 원. 코드가 문장에서 읽어 확인한 금액. 금액이 없는 문장('회사 내규')은 없다 */
  amount?: number;
  /** amount가 있을 때만 */
  unit?: PayUnit;
  /** 이 문장에서 코드가 읽은 주 근무시간 */
  weeklyHours?: number;
}

/** 월급·연봉을 월 환산액과 견줄 수 있는 주 근무시간. 월 209시간은 주 40시간 + 주휴 8시간 기준이다. */
const FULL_WEEK_HOURS = 40;

const AMOUNT_QUESTION = "세전 기본급은 얼마이고, 시급·월급·연봉 가운데 어느 단위로 주나요?";
const HOURS_QUESTION = "주 근무시간은 몇 시간인가요?";
const BELOW_QUESTION = "실제 근무시간은 몇 시간이고, 급여에 들어가는 항목(기본급·수당 등)은 무엇인가요?";
const DAILY_QUESTION = "하루 근무시간과 한 달 근무일수는 어떻게 되나요?";
const OTHER_HOURS_QUESTION = "주 근무시간과, 시간당으로 셈한 급여는 얼마인가요?";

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

const hasAmount = (mark: PayMark): mark is PayMark & { amount: number; unit: PayUnit } =>
  mark.amount !== undefined && mark.unit !== undefined;

/** 같은 칸 = 같은 출처의 같은 위치 */
const placeKey = (mark: PayMark) => JSON.stringify([mark.sourceName, mark.where]);

/**
 * 판정 규칙 D: 보수 (기준 문서 4-2 D, 4-3).
 *
 * 1. 금액이 적힌 문장이 없을 때
 *    - 공식 자료의 보수 값(avg_pay, new_hire_pay)이 있으면 ③. 그 값은 이 공고의 자리에 주는 금액이 아니다.
 *      기준 문서 4-2 D 셋째 줄의 '공공기관이면 알리오 신입 초임 → ①'은 결정 대기라 구현하지 않았다.
 *      신입 초임도 ③으로만 둔다.
 *    - 없으면 ④.
 * 2. 금액이 적힌 문장이 있을 때
 *    - 같은 칸에 서로 다른 금액이 둘 이상이면(목록) 어느 자리의 금액인지 알 수 없어 ④.
 *    - 다른 칸에 같은 단위로 다른 금액이면 ②.
 *    - 그 밖에는 첫 금액을 그해 최저임금과 견준다. 시급은 바로, 월급·연봉은 주 40시간일 때만 월 환산액과.
 *      같거나 많으면 ①(최저임금 이상이라는 뜻일 뿐이다), 적으면 ②. 견줄 수 없으면 ③.
 */
export function judgePay(marks: PayMark[], facts: CompanyFact[], asOf: string): Verdict {
  const amounts = marks.filter(hasAmount);
  if (amounts.length === 0) return withoutAmount(marks, facts);

  // 같은 칸에 서로 다른 금액이 둘 이상: 목록
  const byPlace = new Map<string, { where: string; labels: string[] }>();
  for (const mark of amounts) {
    const key = placeKey(mark);
    const place = byPlace.get(key) ?? { where: mark.where, labels: [] };
    const label = money(mark.unit, mark.amount);
    if (!place.labels.includes(label)) place.labels.push(label);
    byPlace.set(key, place);
  }
  for (const place of byPlace.values()) {
    if (place.labels.length < 2) continue;
    const listed = place.labels;
    const joined = [...listed.slice(0, -1), withDirection(listed[listed.length - 1])].join(", ");
    return {
      condition: "pay",
      code: "NO_EVIDENCE",
      reason: `공고의 ${place.where} 칸에 급여가 여러 가지 적혀 있습니다(${listed.join(", ")}). 지원하는 자리의 금액이 어느 것인지는 공고만으로 알 수 없습니다.`,
      evidence: postingEvidenceOf(amounts),
      questions: [`급여가 ${joined} 적혀 있는데, 제가 지원하는 자리의 금액은 어느 것인가요?`],
      aiWritten: [],
    };
  }

  // 다른 칸에 같은 단위로 다른 금액: 불일치
  const first = amounts[0];
  for (const a of amounts) {
    const b = amounts.find((other) => other.unit === a.unit && other.amount !== a.amount && placeKey(other) !== placeKey(a));
    if (!b) continue;
    const pair = `${withTopic(a.where)} ${money(a.unit, a.amount)}, ${withTopic(b.where)} ${money(b.unit, b.amount)}`;
    return {
      condition: "pay",
      code: "CONFLICT",
      reason: `${pair}입니다. 공고 안에서 급여가 서로 다르게 적혀 있습니다.`,
      evidence: postingEvidenceOf(amounts),
      questions: [
        `${withTopic(a.where)} ${money(a.unit, a.amount)}, ${withTopic(b.where)} ${withDirection(money(b.unit, b.amount))} 되어 있는데, 어느 쪽이 맞나요?`,
      ],
      aiWritten: [],
    };
  }

  return compareWithMinimumWage(first, marks, asOf);
}

function withoutAmount(marks: PayMark[], facts: CompanyFact[]): Verdict {
  const payFacts = facts.filter((fact) => fact.key in PAY_FACT_NOTES && fact.checkedBy.trim() !== "");
  // 금액도 근무시간도 없는 급여 문장('급여: 회사 내규에 따름' 등)
  const vague = marks.filter((mark) => mark.weeklyHours === undefined && !mark.where.endsWith("근무시간"));
  const only =
    vague.length > 0
      ? ` 공고의 급여 문장에는 금액 없이 ${vague.map((mark) => `'${mark.text}'`).join(", ")}라고만 적혀 있습니다.`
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
  };
}

/** 이 공고 문장들이 말하는 주 근무시간. 없거나 문장마다 다르면 undefined와 그 까닭 */
function weeklyHoursOf(marks: PayMark[]): { hours?: number; differ: boolean } {
  const values = [...new Set(marks.flatMap((mark) => (mark.weeklyHours === undefined ? [] : [mark.weeklyHours])))];
  if (values.length === 1) return { hours: values[0], differ: false };
  return { differ: values.length > 1 };
}

function compareWithMinimumWage(
  mark: PayMark & { amount: number; unit: PayUnit },
  marks: PayMark[],
  asOf: string,
): Verdict {
  const { hours, differ } = weeklyHoursOf(marks);
  const hourMarks = marks.filter((other) => other.weeklyHours !== undefined);
  const posting = postingEvidenceOf([mark, ...hourMarks]);
  const stated = money(mark.unit, mark.amount);
  const statedWithHours = hours !== undefined && mark.unit !== "시급" ? `${stated}(주 ${hours}시간)` : stated;

  const wage = minimumWageOn(asOf);
  if (!wage) {
    return {
      condition: "pay",
      code: "NOT_COMPARABLE",
      reason: `공고의 급여는 ${statedWithHours}입니다. 기준일(${asOf})에 적용되는 최저임금 값이 없어 견주지 못했습니다.`,
      evidence: posting,
      questions: [BELOW_QUESTION],
      aiWritten: [],
    };
  }
  const official = wageEvidence(wage);
  const notComparable = (reason: string, questions: string[], calc: Evidence[] = []): Verdict => ({
    condition: "pay",
    code: "NOT_COMPARABLE",
    reason,
    evidence: [...posting, ...calc, official],
    questions,
    aiWritten: [],
  });

  if (mark.unit === "일급") {
    return notComparable(
      `공고의 급여는 ${stated}입니다. 일급은 하루 근무시간과 한 달 근무일수를 알아야 최저임금과 견줄 수 있어 견주지 못했습니다.`,
      [DAILY_QUESTION],
    );
  }

  // 견줄 금액과 기준
  let value: number;
  let threshold: number;
  let standard: string;
  let assumption: string;
  const calc: Evidence[] = [];
  if (mark.unit === "시급") {
    value = mark.amount;
    threshold = wage.hourly;
    standard = `${wage.year}년 최저임금 시급 ${won(wage.hourly)}원`;
    assumption = "공고에 적힌 금액을 시간당 급여로 보고 견주었습니다.";
  } else {
    let annualNote = "";
    if (mark.unit === "연봉") {
      value = Math.floor(mark.amount / 12);
      calc.push({
        kind: "calc",
        text: `${stated} ÷ 12 = 월 ${won(value)}원`,
        sourceName: "계산",
        asOf,
      });
      annualNote = " 연봉을 12로 나눠 월 금액으로 계산했습니다. 상여금이나 수당이 들어 있는지는 공고만으로 알 수 없습니다.";
    } else {
      value = mark.amount;
    }
    if (hours === undefined) {
      const why = differ
        ? "주 근무시간이 문장마다 다르게 적혀 있어"
        : "주 근무시간이 공고에 적혀 있지 않아";
      return notComparable(
        `공고의 급여는 ${stated}입니다.${annualNote} ${why} 최저임금 월 환산액과 견주지 못했습니다.`,
        [HOURS_QUESTION],
        calc,
      );
    }
    if (hours !== FULL_WEEK_HOURS) {
      return notComparable(
        `공고의 급여는 ${statedWithHours}입니다.${annualNote} 최저임금 월 환산액은 주 ${FULL_WEEK_HOURS}시간(월 ${MONTHLY_HOURS}시간) 기준이라, 주 ${hours}시간 근무의 월 급여와는 견주지 못했습니다.`,
        [OTHER_HOURS_QUESTION],
        calc,
      );
    }
    threshold = wage.monthly;
    standard = `${wage.year}년 최저임금 월 환산액 ${won(wage.monthly)}원(시급 ${won(wage.hourly)}원, 월 ${MONTHLY_HOURS}시간 기준)`;
    assumption = `${annualNote.trim()} 공고에 적힌 금액을 월 급여로 보고, 주 ${FULL_WEEK_HOURS}시간 근무(주휴를 더한 월 ${MONTHLY_HOURS}시간) 기준으로 견주었습니다.`.trim();
  }

  const unitLabel = mark.unit === "시급" ? "시급" : "월";
  const enough = value >= threshold;
  calc.push({
    kind: "calc",
    text: `${unitLabel} ${won(value)}원 ${enough ? "≥" : "<"} ${won(threshold)}원(${wage.year}년 최저임금 ${mark.unit === "시급" ? "시급" : "월 환산액"})`,
    sourceName: "계산",
    asOf,
  });
  const evidence = [...posting, ...calc, official];

  if (!enough) {
    return {
      condition: "pay",
      code: "CONFLICT",
      reason: `공고의 급여는 ${statedWithHours}입니다. ${standard}보다 적습니다. ${assumption}`,
      evidence,
      questions: [BELOW_QUESTION],
      aiWritten: [],
    };
  }

  // 연봉의 가정은 ①에서도 적는다. 시급·월급의 ①에는 가정을 따로 적지 않는다.
  const annualAssumption =
    mark.unit === "연봉"
      ? " 연봉을 12로 나눠 월 금액으로 계산했습니다. 상여금이나 수당이 들어 있는지는 공고만으로 알 수 없습니다."
      : "";
  let reason = `공고의 급여는 ${statedWithHours}입니다. ${standard}과 같거나 많습니다.${annualAssumption} 이 판정은 최저임금 이상인지만 견준 것입니다.`;
  const questions: string[] = [];

  // 다음 해 1월 1일의 최저임금보다 적으면 알린다.
  const next = minimumWageOn(`${wage.year + 1}-01-01`);
  if (next) {
    const nextThreshold = mark.unit === "시급" ? next.hourly : next.monthly;
    if (value < nextThreshold) {
      reason += ` ${next.year}년 1월 1일부터는 최저임금이 시급 ${won(next.hourly)}원(월 ${won(next.monthly)}원)으로 오릅니다. 그때도 일한다면 이 금액은 그보다 적습니다.`;
      questions.push(`${next.year}년에도 일하게 되면 급여는 얼마인가요?`);
      evidence.push(wageEvidence(next));
    }
  }

  return { condition: "pay", code: "CONFIRMED", reason, evidence, questions, aiWritten: [] };
}
