/**
 * 최저임금 상수 (기준 문서 4-3).
 *
 * 값은 data/constants/minimum-wage.json에 있고, 값마다 고시 번호·출처·확인한 날을 적는다.
 * 여기는 그 값을 날짜로 찾아 주기만 한다. AI를 부르지 않는다.
 *
 * 확인하지 않은 해의 값은 없다. 가까운 해의 값으로 대신하거나 추측하지 않는다.
 */
import data from "../../data/constants/minimum-wage.json";

export interface MinimumWage {
  /** 적용되는 해 */
  year: number;
  /** 적용 기간 (YYYY-MM-DD) */
  from: string;
  to: string;
  /** 시간급 (원) */
  hourly: number;
  /** 월 환산액 (원). 고시에 적힌 값이고, 시간급 × 209시간과 같다 */
  monthly: number;
  /** 고시 번호. 예: "고용노동부고시 제2025-47호" */
  notice: string;
  /** 고시한 날 (YYYY-MM-DD) */
  noticedOn: string;
  sourceName: string;
  sourceUrl: string;
  /** 고시 원문을 확인한 사람과 날 */
  checkedBy: string;
  checkedOn: string;
}

/** 월 환산 기준 시간. 주 40시간에 유급 주휴 8시간을 더해 셈한 209시간 (고시에 적힌 기준) */
export const MONTHLY_HOURS: number = data.monthlyHours;

/**
 * 확인한 해의 최저임금. 실행 중에 바뀌지 않게 값과 목록을 모두 얼린다.
 * (돌려받은 값을 고치면 그 뒤의 모든 판정이 틀린 기준으로 견주게 된다.)
 */
export const MINIMUM_WAGES: readonly Readonly<MinimumWage>[] = Object.freeze(
  data.years.map((wage) => Object.freeze({ ...wage })),
);

/** YYYY-MM-DD 모양이고 달력에 있는 날인지 */
function isDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * 그날 적용되는 최저임금.
 * 확인한 값이 없는 해이거나 날짜 모양이 아니면 undefined를 돌려준다.
 */
export function minimumWageOn(date: string): Readonly<MinimumWage> | undefined {
  if (!isDate(date)) return undefined;
  // YYYY-MM-DD는 글자 순서가 곧 날짜 순서다.
  return MINIMUM_WAGES.find((wage) => wage.from <= date && date <= wage.to);
}
