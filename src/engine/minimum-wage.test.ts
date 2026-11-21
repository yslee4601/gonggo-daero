import { describe, expect, it } from "vitest";
import { MINIMUM_WAGES, MONTHLY_HOURS, minimumWageOn } from "./minimum-wage";

describe("최저임금 상수 (기준 문서 4-3, 할 일 D0)", () => {
  it("2026년 날짜에는 시급 10,320원, 월 2,156,880원을 돌려준다", () => {
    const wage = minimumWageOn("2026-11-21");

    expect(wage?.year).toBe(2026);
    expect(wage?.hourly).toBe(10_320);
    expect(wage?.monthly).toBe(2_156_880);
  });

  it("2027년 날짜에는 시급 10,700원, 월 2,236,300원을 돌려준다", () => {
    const wage = minimumWageOn("2027-03-02");

    expect(wage?.year).toBe(2027);
    expect(wage?.hourly).toBe(10_700);
    expect(wage?.monthly).toBe(2_236_300);
  });

  it("12월 31일까지는 그해 값이고, 1월 1일부터 다음 해 값이다", () => {
    expect(minimumWageOn("2026-12-31")?.hourly).toBe(10_320);
    expect(minimumWageOn("2027-01-01")?.hourly).toBe(10_700);
  });

  it.each(["2025-12-31", "2028-01-01"])(
    "값을 확인하지 않은 해(%s)는 추측하지 않고 없다고 답한다",
    (date) => {
      expect(minimumWageOn(date)).toBeUndefined();
    },
  );

  it.each(["", "2026", "2026-13-01", "2026-02-30", "26-11-21", "2026/11/21", "내년"])(
    "날짜 모양이 아닌 값(%s)에는 없다고 답한다",
    (date) => {
      expect(minimumWageOn(date)).toBeUndefined();
    },
  );

  it("월 환산 기준 시간은 209시간이다 (주 40시간에 유급 주휴 8시간 포함)", () => {
    expect(MONTHLY_HOURS).toBe(209);
  });

  it("월 환산액은 시급에 209시간을 곱한 값과 같다 (자료를 잘못 옮기지 않았는지 본다)", () => {
    expect(MINIMUM_WAGES.length).toBeGreaterThan(0);
    for (const wage of MINIMUM_WAGES) {
      expect(wage.monthly).toBe(wage.hourly * MONTHLY_HOURS);
    }
  });

  it("해마다 1월 1일부터 12월 31일까지이고, 해가 겹치지 않는다", () => {
    const years = MINIMUM_WAGES.map((wage) => wage.year);
    expect(new Set(years).size).toBe(years.length);
    for (const wage of MINIMUM_WAGES) {
      expect(wage.from).toBe(`${wage.year}-01-01`);
      expect(wage.to).toBe(`${wage.year}-12-31`);
    }
  });

  it("값마다 고시 번호, 고시한 날, 출처 주소, 확인한 사람과 날이 있다", () => {
    for (const wage of MINIMUM_WAGES) {
      expect(wage.notice).toMatch(/^고용노동부고시 제\d{4}-\d+호$/);
      expect(wage.noticedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(wage.sourceName).not.toBe("");
      expect(wage.sourceUrl).toMatch(/^https:\/\/www\.moel\.go\.kr\//);
      expect(wage.checkedBy).not.toBe("");
      expect(wage.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("고시는 적용되는 해보다 앞서 나왔다 (해를 바꿔 적지 않았는지 본다)", () => {
    for (const wage of MINIMUM_WAGES) {
      expect(wage.noticedOn < wage.from).toBe(true);
    }
  });
});

describe("최저임금 상수는 바꿀 수 없다 (검토에서 찾음)", () => {
  it("돌려받은 값을 고치려 하면 실패하고, 다음에 물어도 원래 값이다", () => {
    const wage = minimumWageOn("2026-11-21");
    if (!wage) throw new Error("2026년 값이 없습니다");

    expect(() => {
      (wage as { hourly: number }).hourly = 1;
    }).toThrow(TypeError);
    expect(minimumWageOn("2026-11-21")?.hourly).toBe(10_320);
  });

  it("목록에 값을 더하려 해도 실패한다", () => {
    expect(() => {
      (MINIMUM_WAGES as unknown[]).push({});
    }).toThrow(TypeError);
  });
});
