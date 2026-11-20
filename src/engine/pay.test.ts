import { describe, expect, it } from "vitest";
import type { CompanyFact } from "@/types";
import { judgePay, type PayMark, type PayUnit } from "./pay";

// 공고 문장과 회사 사실은 모두 지어낸 것이다.
const POSTING_SOURCE = "공고 본문(붙여넣은 글)";
const SECOND_SOURCE = "두 번째 게시본(붙여넣은 글)";
const AS_OF = "2026-11-20";

/** 급여 금액이 적힌 문장 하나 */
function paid(
  where: string,
  unit: PayUnit,
  amount: number,
  text: string,
  options: { weeklyHours?: number; sourceName?: string } = {},
): PayMark {
  const result: PayMark = {
    where,
    text,
    sourceName: options.sourceName ?? POSTING_SOURCE,
    asOf: AS_OF,
    amount,
    unit,
  };
  if (options.weeklyHours !== undefined) result.weeklyHours = options.weeklyHours;
  return result;
}

/** 금액 없는 문장 하나 (근무시간만 적힌 문장, '회사 내규에 따름' 같은 급여 문장) */
function plain(where: string, text: string, weeklyHours?: number): PayMark {
  const result: PayMark = { where, text, sourceName: POSTING_SOURCE, asOf: AS_OF };
  if (weeklyHours !== undefined) result.weeklyHours = weeklyHours;
  return result;
}

const HOURS_40 = plain("근무시간", "근무시간: 주 40시간 (09:00~18:00)", 40);

function fact(key: string, value: string): CompanyFact {
  return {
    key,
    value,
    level: "official",
    sourceName: key === "avg_pay" ? "사업보고서" : "알리오(공공기관 경영정보 공개시스템)",
    sourceUrl: "https://example.com/report",
    asOf: "2025-12-31",
    checkedBy: "예소",
    checkedOn: "2026-11-20",
  };
}

const kinds = (verdict: { evidence: { kind: string }[] }) => verdict.evidence.map((item) => item.kind);

describe("판정 규칙 D: 보수 — 시급", () => {
  it("시급이 그해 최저임금보다 많으면 ① 확인이고, 근무시간이 없어도 견준다", () => {
    const verdict = judgePay([paid("급여", "시급", 11_000, "급여: 시급 11,000원")], [], AS_OF);

    expect(verdict.condition).toBe("pay");
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 시급 11,000원입니다.");
    expect(verdict.reason).toContain("2026년 최저임금 시급 10,320원과 같거나 많습니다.");
    expect(verdict.questions).toEqual([]);
  });

  it("시급이 최저임금과 딱 같으면(10,320원) ① 확인이다", () => {
    const verdict = judgePay([paid("급여", "시급", 10_320, "급여: 시급 10,320원")], [], AS_OF);

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("시급이 최저임금보다 1원이라도 적으면(10,319원) ② 불일치이고 계산에 쓴 가정과 질문을 단다", () => {
    const verdict = judgePay([paid("급여", "시급", 10_319, "급여: 시급 10,319원")], [], AS_OF);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("공고의 급여는 시급 10,319원입니다.");
    expect(verdict.reason).toContain("2026년 최저임금 시급 10,320원보다 적습니다.");
    expect(verdict.reason).toContain("시간당 급여로 보고");
    expect(verdict.questions).toHaveLength(1);
    expect(verdict.questions[0]).toContain("근무시간");
  });
});

describe("판정 규칙 D: 보수 — 월급", () => {
  it("월급과 주 40시간이 있고 월 환산액보다 많으면 ① 확인이다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain(
      "공고의 급여는 월 2,250,000원(주 40시간)입니다. 2026년 최저임금 월 환산액 2,156,880원(시급 10,320원, 월 209시간 기준)과 같거나 많습니다.",
    );
    expect(verdict.questions).toEqual([]);
  });

  it("①은 최저임금 이상이라는 뜻일 뿐이라고 적고, 급여가 적정하다는 말은 쓰지 않는다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원"), HOURS_40], [], AS_OF);

    expect(verdict.reason).toContain("최저임금 이상인지만 견준 것");
    for (const word of ["적정", "좋은", "충분", "높은 편", "괜찮"]) {
      expect(verdict.reason).not.toContain(word);
    }
  });

  it("월급이 월 환산액과 딱 같으면(2,156,880원) ① 확인이다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_156_880, "급여: 월 2,156,880원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("월급이 월 환산액보다 적으면(2,156,879원) ② 불일치이고 주 40시간·월 209시간 가정을 적는다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_156_879, "급여: 월 2,156,879원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("2026년 최저임금 월 환산액 2,156,880원(시급 10,320원, 월 209시간 기준)보다 적습니다.");
    expect(verdict.reason).toContain("주 40시간");
    expect(verdict.reason).toContain("월 209시간");
    expect(verdict.questions).toHaveLength(1);
  });

  it("금액 문장 안에 주 근무시간이 함께 적혀 있어도 견준다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_300_000, "월 2,300,000원 (주 40시간 근무)", { weeklyHours: 40 })],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("월급인데 주 근무시간을 알 수 없으면 ③ 비교 곤란이고 주 근무시간을 묻는다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원")], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("공고의 급여는 월 2,250,000원입니다.");
    expect(verdict.reason).toContain("주 근무시간");
    expect(verdict.questions).toEqual(["주 근무시간은 몇 시간인가요?"]);
  });

  it("문장들이 서로 다른 주 근무시간을 적었으면 알 수 없는 것으로 보고 ③이다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원"),
        HOURS_40,
        plain("본문", "주 45시간 근무(연장 포함)", 45),
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("다르게 적혀");
    expect(verdict.questions).toEqual(["주 근무시간은 몇 시간인가요?"]);
  });

  it("주 35시간 근무의 월급은 월 209시간 기준과 견주지 못해 ③이다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 1_900_000, "급여: 월 1,900,000원"), plain("근무시간", "근무시간: 주 35시간", 35)],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("주 35시간");
    expect(verdict.reason).toContain("209시간");
    expect(verdict.questions.length).toBeGreaterThan(0);
  });
});

describe("판정 규칙 D: 보수 — 연봉", () => {
  it("연봉은 12로 나눠 월 금액으로 바꿔 견주고, 그 가정과 계산 줄을 싣는다", () => {
    const verdict = judgePay([paid("급여", "연봉", 30_000_000, "연봉 3,000만원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 연봉 30,000,000원(주 40시간)입니다.");
    expect(verdict.reason).toContain("연봉을 12로 나눠 월 금액으로 계산했습니다.");
    expect(verdict.reason).toContain("상여금이나 수당이 들어 있는지는 공고만으로 알 수 없습니다.");
    const calc = verdict.evidence.filter((item) => item.kind === "calc");
    expect(calc[0]).toEqual({
      kind: "calc",
      text: "연봉 30,000,000원 ÷ 12 = 월 2,500,000원",
      sourceName: "계산",
      asOf: AS_OF,
    });
  });

  it("12로 나눈 값의 원 아래는 버린다 (연봉 25,882,559원 → 월 2,156,879원이라 ②)", () => {
    const verdict = judgePay([paid("급여", "연봉", 25_882_559, "연봉 25,882,559원"), HOURS_40], [], AS_OF);

    expect(verdict.evidence.some((item) => item.text === "연봉 25,882,559원 ÷ 12 = 월 2,156,879원")).toBe(true);
    expect(verdict.code).toBe("CONFLICT");
  });

  it("연봉인데 주 근무시간이 없으면 ③이다", () => {
    const verdict = judgePay([paid("급여", "연봉", 30_000_000, "연봉 3,000만원")], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.questions).toEqual(["주 근무시간은 몇 시간인가요?"]);
  });
});

describe("판정 규칙 D: 보수 — 일급", () => {
  it("일급은 하루 근무시간과 근무일수를 알아야 견줄 수 있어 ③이다", () => {
    const verdict = judgePay([paid("급여", "일급", 90_000, "일급 90,000원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("일급 90,000원");
    expect(verdict.reason).toContain("하루 근무시간");
    expect(verdict.questions.length).toBeGreaterThan(0);
  });
});

describe("판정 규칙 D: 보수 — 금액이 없을 때", () => {
  it("금액이 적힌 문장이 없고 공식 자료도 없으면 ④ 근거 부족이고 질문 둘을 단다", () => {
    const verdict = judgePay([], [], AS_OF);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe("공고에 급여 금액이 적혀 있지 않습니다.");
    expect(verdict.evidence).toEqual([]);
    expect(verdict.questions).toEqual([
      "세전 기본급은 얼마이고, 시급·월급·연봉 가운데 어느 단위로 주나요?",
      "주 근무시간은 몇 시간인가요?",
    ]);
  });

  it("'회사 내규에 따름'만 적혀 있으면 그 문장을 근거에 싣고 그렇게만 적혀 있다고 쓴다", () => {
    const verdict = judgePay([plain("급여", "급여: 회사 내규에 따름")], [], AS_OF);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("공고에 급여 금액이 적혀 있지 않습니다.");
    expect(verdict.reason).toBe(
      "공고에 급여 금액이 적혀 있지 않습니다. 급여 문장에는 금액 없이 이렇게만 적혀 있습니다: '급여: 회사 내규에 따름'.",
    );
    expect(verdict.evidence.map((item) => item.text)).toEqual(["급여: 회사 내규에 따름"]);
  });

  it("금액은 없고 회사 전체 평균 급여(avg_pay)가 있으면 ③이고, 신입 초봉이 아니라고 적는다", () => {
    const avg = fact("avg_pay", "1인 평균 급여 6,200만원");
    const verdict = judgePay([plain("급여", "급여: 회사 내규에 따름")], [avg], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("공고에 급여 금액이 적혀 있지 않습니다.");
    expect(verdict.reason).toContain("1인 평균 급여 6,200만원");
    expect(verdict.reason).toContain("2025-12-31");
    expect(verdict.reason).toContain("회사 전체 평균이고 신입 초봉이 아닙니다");
    expect(verdict.evidence).toContainEqual({
      kind: "official",
      text: "1인 평균 급여 6,200만원",
      sourceName: "사업보고서",
      sourceUrl: "https://example.com/report",
      asOf: "2025-12-31",
    });
    expect(kinds(verdict)).toEqual(["posting", "official"]);
    expect(verdict.questions).toHaveLength(2);
  });

  it("금액은 없고 신입 초임(new_hire_pay)이 있으면 ③이고, 이 자리의 금액이 아니라고 적는다", () => {
    // 4-2 D 셋째 줄의 ①(공공기관 신입 초임)은 결정 대기라 ③으로만 둔다.
    const verdict = judgePay([], [fact("new_hire_pay", "신입 초임 3,400만원")], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("신입 초임 3,400만원");
    expect(verdict.reason).toContain(
      "정해진 기준(대졸·사무직 등)으로 계산한 기관의 신입 초임이고, 이 공고의 자리에 주는 금액이 아닙니다",
    );
    expect(kinds(verdict)).toEqual(["official"]);
    expect(verdict.questions).toHaveLength(2);
  });

  it("보수가 아닌 회사 사실(본사 주소 등)은 보지 않는다", () => {
    const verdict = judgePay([], [fact("hq_address", "경기도 성남시 분당구 ○○로 1")], AS_OF);

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("원문을 확인한 사람이 비어 있는 공식 자료 값은 쓰지 않는다", () => {
    const verdict = judgePay([], [{ ...fact("avg_pay", "1인 평균 급여 6,200만원"), checkedBy: "" }], AS_OF);

    expect(verdict.code).toBe("NO_EVIDENCE");
  });
});

describe("판정 규칙 D: 보수 — 금액이 여러 개일 때", () => {
  it("같은 칸에 금액이 여러 가지 적혀 있으면 ④이고 어느 금액이 내 자리인지 묻는다", () => {
    const text = "급여: 사원 월 2,500,000원, 주임 월 2,800,000원";
    const verdict = judgePay(
      [paid("급여", "월급", 2_500_000, text), paid("급여", "월급", 2_800_000, text), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("여러 가지");
    expect(verdict.reason).toContain("월 2,500,000원, 월 2,800,000원");
    expect(verdict.questions).toHaveLength(1);
    expect(verdict.questions[0]).toContain("어느");
  });

  it("같은 공고 안에서는 칸이 달라도(제목과 급여 칸) 금액이 다르면 ②가 아니라 ④다", () => {
    // 제목의 '최대 연봉'과 급여 칸의 범위처럼, 한 공고 안의 다른 금액은 어긋난 것이 아닐 때가 많다.
    // 틀린 ②를 내지 않고 어느 금액이 내 자리인지 묻는다.
    const verdict = judgePay(
      [
        paid("제목", "연봉", 32_000_000, "[판교] 회계 담당자 연봉 3,200만원"),
        paid("급여", "연봉", 30_000_000, "급여: 연봉 3,000만원"),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      "공고에 급여가 여러 가지 적혀 있습니다(연봉 32,000,000원, 연봉 30,000,000원). 지원하는 자리의 금액이 어느 것인지는 공고만으로 알 수 없습니다.",
    );
  });

  it("기준 공고와 두 번째 게시본의 금액이 같은 단위로 다르면 ② 불일치이고 어느 쪽이 맞는지 묻는다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 월 250만원"),
        paid("두 번째 게시본 급여", "월급", 2_300_000, "급여: 월 230만원", { sourceName: SECOND_SOURCE }),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toBe(
      "급여는 월 2,500,000원, 두 번째 게시본 급여는 월 2,300,000원입니다. 두 게시본의 급여가 서로 다르게 적혀 있습니다.",
    );
    expect(verdict.questions).toEqual([
      "급여는 월 2,500,000원, 두 번째 게시본 급여는 월 2,300,000원으로 되어 있는데, 어느 쪽이 맞나요?",
    ]);
  });

  it("두 번째 게시본에만 금액이 여러 가지 적혀 있어도 ④이고, 어느 게시본인지 적는다", () => {
    const text = "급여: 사원 월 250만원, 주임 월 280만원";
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 월 250만원"),
        paid("두 번째 게시본 급여", "월급", 2_500_000, text, { sourceName: SECOND_SOURCE }),
        paid("두 번째 게시본 급여", "월급", 2_800_000, text, { sourceName: SECOND_SOURCE }),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("두 번째 게시본에 급여가 여러 가지 적혀 있습니다(월 2,500,000원, 월 2,800,000원)");
  });

  it("같은 급여를 연봉과 월급으로 함께 적었으면(연봉 3,000만원 = 월 250만원) 여러 가지로 보지 않고 월 금액으로 견준다", () => {
    const text = "급여: 연봉 3,000만원 (월 250만원)";
    const verdict = judgePay(
      [paid("급여", "연봉", 30_000_000, text), paid("급여", "월급", 2_500_000, text), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 월 2,500,000원(주 40시간)입니다.");
  });

  it("연봉을 12로 나눈 값과 월급이 다르면(연봉 3,000만원, 월 200만원) 여러 가지로 본다", () => {
    const text = "급여: 연봉 3,000만원 (수습 기간 월 200만원)";
    const verdict = judgePay(
      [paid("급여", "연봉", 30_000_000, text), paid("급여", "월급", 2_000_000, text), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("연봉 30,000,000원, 월 2,000,000원");
  });

  it("다른 칸에 같은 금액이 적혀 있으면 엇갈림이 아니라 그대로 견준다", () => {
    const verdict = judgePay(
      [
        paid("제목", "월급", 2_500_000, "회계 담당자 (월 250만원)"),
        paid("급여", "월급", 2_500_000, "급여: 월 2,500,000원"),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("두 게시본의 단위가 다르면(연봉과 월급) 서로 다르다고 보지 않고 기준 공고의 금액으로 견준다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 월 250만원"),
        paid("두 번째 게시본 급여", "연봉", 36_000_000, "급여: 연봉 3,600만원", { sourceName: SECOND_SOURCE }),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 월 2,500,000원(주 40시간)입니다.");
  });
});

describe("판정 규칙 D: 보수 — 기준일과 최저임금 값", () => {
  it("기준일이 2027년이면 2027년 최저임금과 견준다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_200_000, "급여: 월 2,200,000원"), HOURS_40],
      [],
      "2027-03-02",
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("2027년 최저임금 월 환산액 2,236,300원(시급 10,700원, 월 209시간 기준)보다 적습니다.");
  });

  it("최저임금 값이 없는 해(2028년)는 ③이다", () => {
    const verdict = judgePay([paid("급여", "시급", 12_000, "급여: 시급 12,000원")], [], "2028-01-10");

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("최저임금 값이 없어");
    expect(verdict.questions.length).toBeGreaterThan(0);
  });

  it("①이어도 다음 해 1월 1일 최저임금보다 적으면 그 사실을 덧붙이고 질문을 하나 단다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_200_000, "급여: 월 2,200,000원"), HOURS_40],
      [],
      "2026-11-21",
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason.endsWith(
      "2027년 1월 1일부터는 최저임금이 시급 10,700원(월 2,236,300원)으로 오릅니다. 그때도 일한다면 이 금액은 그보다 적습니다.",
    )).toBe(true);
    expect(verdict.questions).toEqual(["2027년에도 일하게 되면 급여는 얼마인가요?"]);
  });

  it("다음 해 최저임금보다도 많으면 덧붙이지 않는다", () => {
    const verdict = judgePay(
      [paid("급여", "시급", 11_000, "급여: 시급 11,000원")],
      [],
      "2026-11-21",
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).not.toContain("2027년 1월 1일");
    expect(verdict.questions).toEqual([]);
  });

  it("다음 해 값이 없으면(2027년 기준일) 덧붙이지 않는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_240_000, "급여: 월 2,240,000원"), HOURS_40],
      [],
      "2027-06-01",
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).not.toContain("2028년");
    expect(verdict.questions).toEqual([]);
  });
});

describe("판정 규칙 D: 보수 — 근거", () => {
  it("금액 문장, 근무시간 문장, 계산 줄, 최저임금 고시가 근거에 실린다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원"), HOURS_40], [], AS_OF);

    expect(kinds(verdict)).toEqual(["posting", "posting", "calc", "official"]);
    expect(verdict.evidence[0]).toEqual({
      kind: "posting",
      text: "급여: 월 2,250,000원",
      sourceName: POSTING_SOURCE,
      asOf: AS_OF,
    });
    expect(verdict.evidence[1].text).toBe("근무시간: 주 40시간 (09:00~18:00)");
    expect(verdict.evidence[3]).toEqual({
      kind: "official",
      text: "2026년 최저임금: 시간급 10,320원, 월 환산액 2,156,880원(월 209시간 기준)",
      sourceName: "고용노동부고시 제2025-47호",
      sourceUrl: "https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20250800121",
      asOf: "2026-01-01",
    });
  });

  it("같은 문장이 금액과 근무시간을 함께 적었으면 근거에 한 번만 싣는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_300_000, "월 2,300,000원 (주 40시간 근무)", { weeklyHours: 40 })],
      [],
      AS_OF,
    );

    expect(verdict.evidence.filter((item) => item.kind === "posting")).toHaveLength(1);
  });

  it("다음 해 값을 덧붙일 때는 다음 해 고시도 근거에 싣는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_200_000, "급여: 월 2,200,000원"), HOURS_40],
      [],
      "2026-11-21",
    );

    expect(verdict.evidence.filter((item) => item.kind === "official").map((item) => item.sourceName)).toEqual([
      "고용노동부고시 제2025-47호",
      "고용노동부고시 제2026-60호",
    ]);
  });

  it("판정마다 AI가 쓴 항목은 없다", () => {
    const verdict = judgePay([paid("급여", "시급", 11_000, "급여: 시급 11,000원")], [], AS_OF);

    expect(verdict.aiWritten).toEqual([]);
  });
});

describe("판정 규칙 D: 보수 — 금액은 있는데 단위를 알 수 없을 때", () => {
  /** 금액은 문장에서 확인했지만 단위 말이 없는 문장 */
  function amountOnly(text: string, amount: number): PayMark {
    return { where: "급여", text, sourceName: POSTING_SOURCE, asOf: AS_OF, amount };
  }

  it("금액만 있고 시급·월급·연봉 가운데 어느 것인지 적혀 있지 않으면 ③이고 단위를 묻는다", () => {
    const verdict = judgePay([amountOnly("급여: 3,000만원", 30_000_000), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toBe(
      "공고에 금액(30,000,000원)은 적혀 있지만, 시급·월급·연봉 가운데 어느 단위인지 적혀 있지 않아 최저임금과 견주지 못했습니다.",
    );
    expect(verdict.questions).toEqual(["공고에 적힌 30,000,000원은 시급·월급·연봉 가운데 어느 것인가요?"]);
    expect(verdict.evidence.map((item) => item.text)).toEqual(["급여: 3,000만원"]);
  });

  it("단위가 적힌 금액이 따로 있으면 단위 없는 금액은 보지 않고 그 금액으로 견준다", () => {
    const verdict = judgePay(
      [amountOnly("급여: 3,000만원", 30_000_000), paid("본문", "월급", 2_500_000, "월 250만원 지급"), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFIRMED");
  });
});

describe("판정 규칙 D: 보수 — 공식 자료의 등급", () => {
  it("2차 출처의 평균 급여는 공식 자료로 쓰지 않는다 (금액이 없으면 ④)", () => {
    const secondary: CompanyFact = { ...fact("avg_pay", "1인 평균 급여액 60,000,000원"), level: "secondary" };

    const verdict = judgePay([], [secondary], AS_OF);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence).toEqual([]);
  });
});
