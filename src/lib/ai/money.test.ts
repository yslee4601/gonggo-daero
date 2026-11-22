import { describe, expect, it } from "vitest";
import type { PayUnit } from "@/engine/pay";
import { amountSpansIn, amountsIn, isProbationSpan, statesFixedPay, unitWritten, unitWrittenAt, weeklyHoursIn } from "./money";

// 공고 문장은 모두 지어낸 것이다.

describe("금액 읽기 — 받는 모양", () => {
  it.each([
    ["2,250,000원", 2_250_000],
    ["250만원", 2_500_000],
    ["250만 원", 2_500_000],
    ["3천만원", 30_000_000],
    ["3,200만원", 32_000_000],
    ["3천5백만원", 35_000_000],
    ["1억 2천만원", 120_000_000],
    ["11,000원", 11_000],
    ["1만1천원", 11_000],
    ["2,250,000원/월", 2_250_000],
    ["10320원", 10_320],
  ])("'%s'는 %d원이다", (text, amount) => {
    expect(amountsIn(text)).toEqual([amount]);
  });

  it("문장 안의 금액을 적힌 순서대로 모두 읽는다", () => {
    expect(amountsIn("급여: 기본급 월 2,000,000원 + 식대 200,000원")).toEqual([2_000_000, 200_000]);
  });

  it("범위('250~300만원')는 두 금액을 모두 읽는다", () => {
    expect(amountsIn("월 250~300만원")).toEqual([2_500_000, 3_000_000]);
  });

  it("범위의 앞 금액에 단위가 따로 적혀 있으면 그대로 읽는다", () => {
    expect(amountsIn("연봉 3,000만원~3,500만원")).toEqual([30_000_000, 35_000_000]);
    expect(amountsIn("연봉 3천~3천5백만원")).toEqual([30_000_000, 35_000_000]);
    expect(amountsIn("2,500,000 ~ 3,000,000원")).toEqual([2_500_000, 3_000_000]);
  });

  it("'원'에 다른 말이 붙어도(원 이상, 원입니다) 금액이다", () => {
    expect(amountsIn("시급 10,320원 이상")).toEqual([10_320]);
    expect(amountsIn("월 250만원입니다")).toEqual([2_500_000]);
  });
});

describe("금액 읽기 — 금액이 아닌 것", () => {
  it.each(["주 40시간", "수습 6개월", "2026년 채용", "122명 근무", "평가 80점 이상", "인상률 5%", "회사 내규에 따름"])(
    "'%s'에는 금액이 없다",
    (text) => {
      expect(amountsIn(text)).toEqual([]);
    },
  );

  it("'원'으로 시작하는 다른 말(원격, 원서)은 금액이 아니다", () => {
    expect(amountsIn("주 2회 원격 근무")).toEqual([]);
    expect(amountsIn("1부 원서 제출")).toEqual([]);
  });

  it("단위 없는 숫자 뒤의 '원'만 금액이고, 앞의 다른 숫자는 섞이지 않는다", () => {
    expect(amountsIn("2026년 월 250만원")).toEqual([2_500_000]);
  });
});

describe("주 근무시간 읽기", () => {
  it.each([
    ["주 40시간", 40],
    ["주40시간", 40],
    ["주당 40시간", 40],
    ["40시간/주", 40],
    ["주 35시간 근무", 35],
    ["1일 8시간, 주 5일", 40],
    ["주 5일, 일 8시간 근무", 40],
    ["하루 7시간 주 5일 근무", 35],
  ])("'%s'는 주 %d시간이다", (text, hours) => {
    expect(weeklyHoursIn(text)).toBe(hours);
  });

  it.each(["09:00~18:00", "주 5일 근무", "1일 8시간", "회사 내규에 따름", "월 250만원"])(
    "'%s'만으로는 주 근무시간을 알 수 없다",
    (text) => {
      expect(weeklyHoursIn(text)).toBeUndefined();
    },
  );

  it("한 문장에 일하기로 한 주 근무시간이 서로 다르게 적혀 있으면 알 수 없는 것으로 본다", () => {
    expect(weeklyHoursIn("사무직 주 40시간, 생산직 주 44시간")).toBeUndefined();
  });

  it("같은 시간을 두 번 적은 것은 하나로 읽는다", () => {
    expect(weeklyHoursIn("주 40시간(1일 8시간, 주 5일)")).toBe(40);
  });
});

describe("급여 단위를 가리키는 말", () => {
  it.each([
    ["시급", "시급 11,000원"],
    ["시급", "시간급 11,000원"],
    ["시급", "시간당 11,000원"],
    ["일급", "일급 90,000원"],
    ["일급", "일당 9만원"],
    ["월급", "월급 250만원"],
    ["월급", "월 250만원"],
    ["월급", "월250만원"],
    ["월급", "2,250,000원/월"],
    ["월급", "매월 250만원 지급"],
    ["연봉", "연봉 3,000만원"],
    ["연봉", "연간 3,000만원"],
    ["연봉", "연 3,000만원"],
  ] as const)("%s: '%s'", (unit, text) => {
    expect(unitWritten(unit, text)).toBe(true);
  });

  it.each([
    ["월급", "급여: 3,000만원"],
    ["월급", "입사일 12월 1일, 3,000만원"],
    ["연봉", "급여: 250만원 (협의 가능)"],
    ["시급", "월 250만원"],
    ["일급", "월 250만원"],
  ] as const)("%s가 아닌 문장: '%s'", (unit, text) => {
    expect(unitWritten(unit, text)).toBe(false);
  });
});

describe("금액 읽기 — 앞의 숫자와 붙여 읽지 않기 (검토에서 찾음)", () => {
  it.each([
    ["2026 3,000만원", [30_000_000]],
    ["경력 3 250만원", [2_500_000]],
    ["12 250만 원", [2_500_000]],
  ])("'%s'에서 띄어 적은 앞 숫자는 금액에 넣지 않는다", (text, expected) => {
    expect(amountsIn(text)).toEqual(expected);
  });

  it.each([
    ["1억 2천만원", [120_000_000]],
    ["1만 1천원", [11_000]],
    ["3천 5백만원", [35_000_000]],
  ])("'%s'처럼 만·억·천 뒤에 띄어 적은 것은 한 금액으로 읽는다", (text, expected) => {
    expect(amountsIn(text)).toEqual(expected);
  });
});

describe("주 근무시간 읽기 — 한도를 적은 말 (검토에서 찾음)", () => {
  it.each(["주 52시간 이내", "주 최대 52시간", "연장근로는 주 12시간 한도", "주 52시간을 넘지 않음", "1주 12시간 이하의 연장근로"])(
    "'%s'는 일하기로 한 시간이 아니라 한도라서 읽지 않는다",
    (text) => {
      expect(weeklyHoursIn(text)).toBeUndefined();
    },
  );

  it("일하기로 한 시간과 한도가 함께 있으면 일하기로 한 시간만 읽는다", () => {
    expect(weeklyHoursIn("주 40시간 (연장근로 주 12시간 이내)")).toBe(40);
    expect(weeklyHoursIn("근무시간: 주 40시간, 주 52시간 이내에서 연장 가능")).toBe(40);
  });

  it.each(["월 225만원, 1일 8시간 이내, 주 5일", "하루 8시간 이하, 주 5일", "1일 최대 8시간, 주 5일"])(
    "'%s'의 하루 시간은 한도라서 주 5일과 곱해 주 근무시간으로 읽지 않는다 (재검토에서 찾음)",
    (text) => {
      expect(weeklyHoursIn(text)).toBeUndefined();
    },
  );

  it("한도 말이 없는 '1일 8시간, 주 5일'은 그대로 주 40시간으로 읽는다", () => {
    expect(weeklyHoursIn("월 225만원, 1일 8시간, 주 5일")).toBe(40);
  });
});

describe("금액 조각 읽기 — 범위는 한 조각으로", () => {
  it.each([
    ["월 250~300만원", 2, 11],
    ["월 250만원~300만원", 2, 13],
    ["월 250만 ~ 300만 원", 2, 15],
  ])("'%s'는 낮은 값과 높은 값을 가진 한 조각이다", (text, start, end) => {
    expect(amountSpansIn(text)).toEqual([{ amount: 2_500_000, max: 3_000_000, start, end }]);
  });

  it("조각의 자리(start, end)는 금액 표현이 시작하고 끝나는 글자 자리다", () => {
    const text = "급여: 월 250~300만원 (협의)";
    const [span] = amountSpansIn(text);

    expect(text.slice(span.start, span.end)).toBe("250~300만원");
  });

  it("범위가 아닌 금액은 금액마다 조각 하나이고 max가 없다", () => {
    const text = "수습 3개월간 월 220만원, 이후 월 2,500,000원";
    const spans = amountSpansIn(text);

    expect(spans).toEqual([
      { amount: 2_200_000, start: 10, end: 15 },
      { amount: 2_500_000, start: 22, end: 32 },
    ]);
    expect(spans.map((span) => text.slice(span.start, span.end))).toEqual(["220만원", "2,500,000원"]);
  });

  it("물결표 없이 쉼표로 이은 두 금액은 범위가 아니다", () => {
    expect(amountSpansIn("사원 월 250만원, 주임 월 280만원").map((span) => span.max)).toEqual([undefined, undefined]);
  });

  it("금액이 없으면 조각도 없다", () => {
    expect(amountSpansIn("급여: 회사 내규에 따름")).toEqual([]);
  });

  it("범위를 두 금액으로 읽는 amountsIn은 그대로다", () => {
    expect(amountsIn("월 250만원~300만원")).toEqual([2_500_000, 3_000_000]);
    expect(amountsIn("월 250만 ~ 300만 원")).toEqual([2_500_000, 3_000_000]);
  });
});

describe("급여 단위는 그 금액 조각 바로 앞이나 바로 뒤에서만 찾는다 (검토에서 찾음)", () => {
  /** 문장의 index번째 금액 조각에 그 단위가 적혀 있는지 */
  const at = (unit: PayUnit, text: string, index: number) => unitWrittenAt(unit, text, amountSpansIn(text), index);

  it.each([
    ["연봉", "급여: 3,000만원(연장근로수당 별도)"],
    ["시급", "급여: 3,000만원(시간외수당 별도)"],
    ["일급", "급여: 250만원(일용직 제외)"],
    ["월급", "급여: 250만원(월요일 지급)"],
    ["연봉", "급여: 250만원/연장수당 별도"],
    // 괄호 안에서는 띄어 쓴 다른 말이 와도 단위로 받지 않는다 ('(시간 외 수당 별도)').
    ["시급", "급여: 3,000만원(시간 외 수당 별도)"],
    // 빗금 뒤라도 숫자가 오면 다음 금액의 단위다.
    ["월급", "급여: 3,000만원/월 250만원"],
  ] as const)("금액 뒤 괄호 안의 다른 말('%s' ← '%s')은 단위 말이 아니다 (세 번째 검토에서 찾음)", (unit, text) => {
    expect(at(unit, text, 0)).toBe(false);
  });

  it.each([
    ["월급", "2,250,000원/월"],
    ["월급", "2,250,000원 / 월 (세전)"],
    ["월급", "급여: 2,250,000원 (월, 세전)"],
    ["월급", "급여: 2,250,000원(월 기준)"],
    ["월급", "급여: 2,250,000원 (월급)"],
    ["연봉", "3,000만원(연봉)"],
    ["연봉", "3,000만원(연간)"],
    ["시급", "10,320원/시간"],
    ["시급", "10,320원(시간당)"],
    ["일급", "100,000원/일"],
    // 단위 말 뒤에 마침표·가운뎃점·쌍반점이나 띄어 쓴 다른 말이 와도 단위다 (네 번째 검토에서 찾음).
    ["월급", "급여: 2,250,000원/월."],
    ["월급", "급여: 2,250,000원/월·세전"],
    ["월급", "급여: 2,250,000원/월; 식대 별도"],
    ["월급", "급여: 2,250,000원/월 지급"],
    ["시급", "10,320원/시간."],
    ["월급", "급여: 2,250,000원(월)."],
  ] as const)("금액 바로 뒤에 붙인 단위('%s' ← '%s')는 그대로 받는다", (unit, text) => {
    expect(at(unit, text, 0)).toBe(true);
  });

  it.each([
    ["시급", "시급 11,000원"],
    ["시급", "시간당 11,000원"],
    ["일급", "일당 9만원"],
    ["월급", "급여: 월 2,250,000원"],
    ["월급", "월250만원"],
    ["월급", "매월 250만원 지급"],
    ["월급", "2,250,000원/월"],
    ["월급", "급여: 2,250,000원 (월급)"],
    ["월급", "급여: 월 250~300만원"],
    ["연봉", "연봉 3,000만원"],
    ["연봉", "연 3,000만원"],
    ["연봉", "3,000만원(연봉)"],
  ] as const)("%s: '%s'의 첫 금액", (unit, text) => {
    expect(at(unit, text, 0)).toBe(true);
  });

  it("연봉과 월 금액을 함께 적은 문장에서 단위는 금액마다 따로 본다", () => {
    const text = "급여: 연봉 3,000만원 (월 250만원)";

    expect(at("연봉", text, 0)).toBe(true);
    expect(at("월급", text, 1)).toBe(true);
    expect(at("월급", text, 0)).toBe(false);
    expect(at("연봉", text, 1)).toBe(false);
  });

  it("연봉 금액을 월급이라고 하면 받지 않는다 ('연봉 2,400만원 (월 200만원)'의 2,400만원)", () => {
    expect(at("월급", "급여: 연봉 2,400만원 (월 200만원)", 0)).toBe(false);
  });

  it("뒤에 오는 다른 금액의 단위 말은 이 금액의 단위가 아니다 ('연봉 3,000만원 월 250만원')", () => {
    expect(at("월급", "연봉 3,000만원 월 250만원", 0)).toBe(false);
  });

  it("두 번째 금액 바로 뒤에 있는 단위가 앞 금액의 단위보다 우선한다", () => {
    const text = "연봉 3,000만원, 250만원/월";
    const spans = amountSpansIn(text);
    expect(unitWrittenAt("연봉", text, spans, 1)).toBe(false);
    expect(unitWrittenAt("월급", text, spans, 1)).toBe(true);
  });

  it("수습 금액과 그 뒤 금액은 각자 앞의 단위 말을 본다", () => {
    const text = "급여: 수습 3개월간 월 230만원, 이후 월 250만원";

    expect(at("월급", text, 0)).toBe(true);
    expect(at("월급", text, 1)).toBe(true);
  });

  it("앞 토막에 단위 말이 하나도 없으면 바로 앞 금액의 단위를 이어 쓴다 ('사원 월 230만원, 대리 250만원')", () => {
    const text = "급여: 사원 월 230만원, 대리 250만원";

    expect(at("월급", text, 1)).toBe(true);
    expect(at("연봉", text, 1)).toBe(false);
  });

  it("단위 말이 문장 어디에도 없으면 받지 않는다", () => {
    expect(at("연봉", "급여: 3,000만원", 0)).toBe(false);
  });

  it("'6개월'의 월은 월급 단위 말이 아니다 ('근무기간 6개월 급여 1,200만원')", () => {
    expect(at("월급", "근무기간 6개월 급여 1,200만원", 0)).toBe(false);
  });

  it("앞 토막에 '6개월'만 있으면 막히지 않고 앞 금액의 단위를 이어 쓴다 ('연봉 3,000만원, 6개월 뒤 3,300만원')", () => {
    const text = "급여: 연봉 3,000만원, 6개월 뒤 3,300만원";

    expect(at("연봉", text, 1)).toBe(true);
    expect(at("월급", text, 1)).toBe(false);
  });
});

describe("고정 수당이 들어 있다고 적은 말 — 포괄임금제를 쓰지 않는다는 문장은 아니다 (검토에서 찾음. 11-22)", () => {
  it.each([
    "월 250만원(포괄임금제 미적용)",
    "급여: 월 250만원 (포괄임금제 아님)",
    "월 250만원, 비포괄임금제",
    "연봉 3,000만원 (포괄임금제를 적용하지 않습니다)",
    "연봉 3,000만원 (포괄임금제 폐지, 연장근로수당 별도 지급)",
    "월 250만원, 포괄임금제를 운영하지 않습니다",
    "월 250만원 (포괄임금제 운영 안 함)",
    "월 250만원 (포괄임금제 운영하지 않음)",
  ])("'%s'는 고정 수당이 들어 있다는 말이 아니다", (text) => {
    expect(statesFixedPay(text)).toBe(false);
  });

  it.each([
    "월 250만원(포괄임금제)",
    "월 250만원 (포괄임금제 적용)",
    "연봉 3,000만원, 포괄임금",
    "월 250만원 (고정OT 포함)",
    "월 250만원 (연장수당(월 20시간) 포함)",
  ])("'%s'는 전과 같이 고정 수당이 들어 있다는 말이다", (text) => {
    expect(statesFixedPay(text)).toBe(true);
  });
});

describe("주 근무시간 읽기 — 근무일 수의 한도 (검토에서 찾음. 11-22)", () => {
  it.each(["1일 8시간, 주 5일 이내", "하루 8시간, 최대 주 5일", "1일 8시간 (주 5일 이하 근무)"])(
    "'%s'의 '주 5일'은 한도라서 주 40시간으로 읽지 않는다",
    (text) => {
      expect(weeklyHoursIn(text)).toBeUndefined();
    },
  );

  it("한도가 아닌 '1일 8시간, 주 5일'은 전과 같이 40시간이다", () => {
    expect(weeklyHoursIn("1일 8시간, 주 5일")).toBe(40);
  });
});

describe("급여 단위 — 금액 바로 뒤에 다른 단위가 붙어 있으면 앞 금액의 단위를 잇지 않는다 (검토에서 찾음. 11-22)", () => {
  const at = (unit: PayUnit, text: string, index: number) => unitWrittenAt(unit, text, amountSpansIn(text), index);

  it("'연봉 3,000만원, 250만원/월'의 250만원은 연봉이 아니라 월급이다", () => {
    const text = "연봉 3,000만원, 250만원/월";

    expect(at("연봉", text, 1)).toBe(false);
    expect(at("월급", text, 1)).toBe(true);
    expect(at("연봉", text, 0)).toBe(true);
  });

  it.each([
    ["시급 12,000원(월·수·금 근무)", "시급"],
    ["시급 12,000원 (월, 수, 금)", "시급"],
    ["일급 100,000원(월·수·금 근무)", "일급"],
    ["시급 11,000원 (일·월 휴무)", "시급"],
    ["시급 11,000원(월/수/금 오전)", "시급"],
  ] as [string, PayUnit][])("금액 뒤 괄호 안의 요일 목록은 단위가 아니다: '%s'는 %s (CodeRabbit)", (text, unit) => {
    expect(at(unit, text, 0)).toBe(true);
    expect(at("월급", text, 0)).toBe(false);
  });

  it("앞 금액 뒤의 요일 목록 때문에 뒤 금액이 단위를 잃지 않는다: '시급 12,000원(월·수·금 근무), 13,000원' (CodeRabbit)", () => {
    const text = "시급 12,000원(월·수·금 근무), 13,000원";

    expect(at("시급", text, 1)).toBe(true);
    expect(at("월급", text, 1)).toBe(false);
  });

  it.each([
    "시급 12,000원 (월 ~ 금), 15,000원 (주말)",
    "시급 12,000원 (월 · 수 · 금), 13,000원",
    "시급 12,000원(월~금 근무), 15,000원(토·일)",
    "시급 12,000원(일·월 휴무), 13,000원",
  ])("요일 목록을 띄어 써도 뒤 금액이 단위를 잃지 않는다: '%s' (#33 일곱 번째 검토 뒤)", (text) => {
    expect(at("시급", text, 1)).toBe(true);
    expect(at("월급", text, 1)).toBe(false);
  });

  it("앞 금액 뒤에 붙은 단위는 전과 같이 이어 쓴다: '250만원/월, 300만원'", () => {
    const text = "250만원/월, 300만원";

    expect(at("월급", text, 1)).toBe(true);
  });

  it.each([
    ["3,000만원(월)", "월급"],
    ["250만원/월", "월급"],
    ["100,000원(일)", "일급"],
    ["100,000원 (일급)", "일급"],
  ] as [string, PayUnit][])("괄호나 빗금 뒤에 적은 단위는 전과 같이 읽는다: '%s'는 %s", (text, unit) => {
    expect(at(unit, text, 0)).toBe(true);
  });

  it("'시급 11,000원, 88,000원(일급)'의 88,000원은 시급이 아니라 일급이다", () => {
    const text = "시급 11,000원, 88,000원(일급)";

    expect(at("시급", text, 1)).toBe(false);
    expect(at("일급", text, 1)).toBe(true);
  });

  it("뒤에 단위가 붙지 않은 '사원 월 230만원, 대리 250만원'의 250만원은 전과 같이 월급이다", () => {
    expect(at("월급", "사원 월 230만원, 대리 250만원", 1)).toBe(true);
  });
});

it("정규직 전환 시의 급여는 앞 수습 금액의 기간을 이어받지 않는다", () => {
  const text = "수습 월 250만원 + 정규직 전환 시 월 300만원";
  const spans = amountSpansIn(text);
  expect(spans.map((_, index) => isProbationSpan(text, spans, index))).toEqual([true, false]);
});

it("한 문장에 다른 직무의 확정 근무일과 한도가 섞이면 주 근무시간을 확정하지 않는다", () => {
  expect(weeklyHoursIn("1일 8시간, 사무직 주 5일, 생산직 주 4일 이내")).toBeUndefined();
});

it.each(["월~금", "월 ~ 금"])("요일 괄호 안에 따로 적힌 토요일 일급의 단위를 보존한다 (%s)", (days) => {
  const text = `시급 12,000원(${days}, 토요일 일급 100,000원)`;
  const spans = amountSpansIn(text);
  expect(unitWrittenAt("일급", text, spans, 1)).toBe(true);
  expect(unitWrittenAt("시급", text, spans, 1)).toBe(false);
  expect(unitWrittenAt("월급", text, spans, 1)).toBe(false);
});
