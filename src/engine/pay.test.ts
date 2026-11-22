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
  options: {
    weeklyHours?: number;
    sourceName?: string;
    amountMax?: number;
    probation?: boolean;
    includesFixedPay?: boolean;
    includesBonus?: "방식모름" | "방식적힘" | "매월";
  } = {},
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
  if (options.amountMax !== undefined) result.amountMax = options.amountMax;
  if (options.probation) result.probation = true;
  if (options.includesFixedPay) result.includesFixedPay = true;
  if (options.includesBonus) result.includesBonus = options.includesBonus;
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
    expect(verdict.reason).toContain("2026년 최저임금 시급 10,320원, 2027년 시급 10,700원과 견주어 두 해 모두 같거나 많습니다.");
    expect(verdict.questions).toEqual([]);
  });

  it("시급이 올해 최저임금과 딱 같아도(10,320원) 다음 해 값보다 적으면 ③이다", () => {
    const verdict = judgePay([paid("급여", "시급", 10_320, "급여: 시급 10,320원")], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
  });

  it("시급이 최저임금보다 1원이라도 적으면(10,319원) ② 불일치이고 계산에 쓴 가정과 질문을 단다", () => {
    const verdict = judgePay([paid("급여", "시급", 10_319, "급여: 시급 10,319원")], [], AS_OF);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("공고의 급여는 시급 10,319원입니다.");
    expect(verdict.reason).toContain("2026년 최저임금 시급 10,320원보다 1원 적습니다.");
    expect(verdict.reason).toContain("시간당 급여로 보고");
    expect(verdict.questions).toHaveLength(1);
    expect(verdict.questions[0]).toContain("근무시간");
  });
});

describe("판정 규칙 D: 보수 — 월급", () => {
  it("월급과 주 40시간이 있고 월 환산액보다 많으면 ① 확인이다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toBe(
      "공고의 급여는 월 2,250,000원(주 40시간)입니다. 2026년 최저임금 월 환산액 2,156,880원, 2027년 월 환산액 2,236,300원과 견주어 두 해 모두 같거나 많습니다(월 209시간 기준). 이 판정은 최저임금 이상인지만 견준 것입니다.",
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

  it("월급이 올해 월 환산액과 딱 같아도(2,156,880원) 다음 해 값보다 적으면 ③이다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_156_880, "급여: 월 2,156,880원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("2026년 최저임금 월 환산액 2,156,880원과 같지만,");
  });

  it("월급이 월 환산액보다 적으면(2,156,879원) ② 불일치이고 주 40시간·월 209시간 가정을 적는다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_156_879, "급여: 월 2,156,879원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("2026년 최저임금 월 환산액 2,156,880원보다 1원 적습니다.");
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
    expect(verdict.evidence.some((item) => item.kind === "calc")).toBe(false);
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
    const text = "급여: 주임 연봉 3,000만원, 사원 월 200만원";
    const verdict = judgePay(
      [paid("급여", "연봉", 30_000_000, text), paid("급여", "월급", 2_000_000, text), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("연봉 30,000,000원, 월 2,000,000원");
  });

  it("시급 10,320원과 월 2,156,880원을 함께 적었으면 여러 가지로 보지 않고 시급으로 견준다", () => {
    // 10,320원 × 209시간 = 2,156,880원. 주 근무시간이 없어도 시급은 견줄 수 있다.
    const text = "급여: 시급 10,320원 (월 2,156,880원)";
    const verdict = judgePay([paid("급여", "시급", 10_320, text), paid("급여", "월급", 2_156_880, text)], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("공고의 급여는 시급 10,320원입니다.");
    expect(verdict.reason).not.toContain("여러 가지");
  });

  it("월 금액을 먼저 적고 시급을 뒤에 적어도(월 2,156,880원, 시급 10,320원) 시급으로 견준다", () => {
    const text = "급여: 월 2,156,880원 (시급 10,320원)";
    const verdict = judgePay([paid("급여", "월급", 2_156_880, text), paid("급여", "시급", 10_320, text)], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("공고의 급여는 시급 10,320원입니다.");
  });

  it("주 20시간 공고가 시급과 그 시간에 맞춘 월 금액(시급 10,320원, 월 1,078,440원)을 함께 적었으면 여러 가지로 보지 않고 시급으로 견준다", () => {
    // 주 20시간 + 주휴 4시간 = 24시간, × 365/7/12 ≈ 월 104.3시간. 10,320원 × 104.3시간은 1,078,440원과 0.5% 안이다.
    const text = "급여: 시급 10,320원 (월 1,078,440원)";
    const verdict = judgePay(
      [paid("급여", "시급", 10_320, text), paid("급여", "월급", 1_078_440, text), plain("근무시간", "근무시간: 주 20시간", 20)],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("공고의 급여는 시급 10,320원입니다.");
    expect(verdict.reason).not.toContain("여러 가지");
  });

  it("주 15시간보다 적으면 주휴 없이 월 시간을 셈한다 (주 10시간, 시급 11,000원, 월 478,000원)", () => {
    // 주 10시간 × 365/7/12 ≈ 월 43.5시간. 11,000원 × 43.5시간 ≈ 477,976원
    const text = "급여: 시급 11,000원 (월 478,000원)";
    const verdict = judgePay(
      [paid("급여", "시급", 11_000, text), paid("급여", "월급", 478_000, text), plain("근무시간", "근무시간: 주 10시간", 10)],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 시급 11,000원입니다.");
  });

  it("주 20시간 공고의 월 금액이 그 시간에 맞지 않으면(시급 10,320원, 월 2,156,880원) 여러 가지로 본다", () => {
    const text = "급여: 시급 10,320원 (월 2,156,880원)";
    const verdict = judgePay(
      [paid("급여", "시급", 10_320, text), paid("급여", "월급", 2_156_880, text), plain("근무시간", "근무시간: 주 20시간", 20)],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시급 10,320원, 월 2,156,880원");
  });

  it("주 근무시간이 문장마다 다르면 월 209시간으로 셈한다 (시급 10,320원, 월 2,156,880원은 하나)", () => {
    const text = "급여: 시급 10,320원 (월 2,156,880원)";
    const verdict = judgePay(
      [
        paid("급여", "시급", 10_320, text),
        paid("급여", "월급", 2_156_880, text),
        plain("근무시간", "근무시간: 주 20시간", 20),
        plain("우대사항", "주 30시간 근무 가능자", 30),
      ],
      [],
      AS_OF,
    );

    expect(verdict.reason).not.toContain("여러 가지");
  });

  it("시급을 209시간으로 곱한 값과 월급이 다르면(시급 10,320원, 월 300만원) 여러 가지로 본다", () => {
    const text = "급여: 시급 10,320원, 월 3,000,000원";
    const verdict = judgePay(
      [paid("급여", "시급", 10_320, text), paid("급여", "월급", 3_000_000, text), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시급 10,320원, 월 3,000,000원");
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
    expect(verdict.reason).toContain("2027년 최저임금 월 환산액 2,236,300원보다 36,300원 적습니다.");
  });

  it("최저임금 값이 없는 해(2028년)는 ③이다", () => {
    const verdict = judgePay([paid("급여", "시급", 12_000, "급여: 시급 12,000원")], [], "2028-01-10");

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("최저임금 값이 없어");
    expect(verdict.questions.length).toBeGreaterThan(0);
  });

  it("올해 최저임금 이상이어도 다음 해 1월 1일 최저임금보다 적으면 ①이 아니라 ③이고 질문 둘을 단다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_200_000, "급여: 월 2,200,000원"), HOURS_40],
      [],
      "2026-11-21",
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toBe(
      "공고의 급여는 월 2,200,000원(주 40시간)입니다. 2026년 최저임금 월 환산액 2,156,880원보다는 많지만, 2027년 1월 1일부터 적용되는 월 환산액 2,236,300원보다 36,300원 적습니다. 일하는 해에 따라 결과가 달라 확정하지 않았습니다.",
    );
    expect(verdict.questions).toEqual(["언제부터 일하게 되나요?", "2027년에도 일한다면 그때의 급여는 얼마인가요?"]);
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

  it("다음 해 최저임금은 고시 당일부터 반영한다", () => {
    const wage = paid("급여", "시급", 10_699, "시급 10,699원");
    const before = judgePay([wage], [], "2026-08-04");
    expect(before.code).toBe("CONFIRMED");
    expect(before.evidence.some((item) => item.text.includes("2027년"))).toBe(false);
    expect(judgePay([wage], [], "2026-08-05").code).toBe("NOT_COMPARABLE");
  });

  it("다음 해 값이 없으면(2027년 기준일) 덧붙이지 않는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_240_000, "급여: 월 2,240,000원"), HOURS_40],
      [],
      "2027-06-01",
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain(
      "2027년 최저임금 월 환산액 2,236,300원(시급 10,700원, 월 209시간 기준)과 같거나 많습니다.",
    );
    expect(verdict.reason).not.toContain("2028년");
    expect(verdict.evidence.filter((item) => item.kind === "official")).toHaveLength(1);
    expect(verdict.questions).toEqual([]);
  });
});

describe("판정 규칙 D: 보수 — 근거", () => {
  it("금액 문장, 근무시간 문장, 해마다의 계산 줄, 두 해의 최저임금 고시가 근거에 실린다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원"), HOURS_40], [], AS_OF);

    expect(kinds(verdict)).toEqual(["posting", "posting", "calc", "calc", "official", "official"]);
    expect(verdict.evidence[0]).toEqual({
      kind: "posting",
      text: "급여: 월 2,250,000원",
      sourceName: POSTING_SOURCE,
      asOf: AS_OF,
    });
    expect(verdict.evidence[1].text).toBe("근무시간: 주 40시간 (09:00~18:00)");
    expect(verdict.evidence[2].text).toBe("월 2,250,000원 ≥ 2,156,880원(2026년 최저임금 월 환산액)");
    expect(verdict.evidence[3].text).toBe("월 2,250,000원 ≥ 2,236,300원(2027년 최저임금 월 환산액)");
    expect(verdict.evidence[5].sourceName).toBe("고용노동부고시 제2026-60호");
    expect(verdict.evidence[4]).toEqual({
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

  it("두 해와 견주면 두 해의 고시를 모두 근거에 싣는다", () => {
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

  it("단위 없는 범위는 첫 줄과 질문에 상한까지 남긴다", () => {
    const wage = { ...amountOnly("급여: 250~300만원", 2_500_000), amountMax: 3_000_000 };
    const verdict = judgePay([wage], [], AS_OF);
    expect(verdict.headline).toContain("2,500,000~3,000,000원");
    expect(verdict.questions[0]).toContain("2,500,000~3,000,000원");
  });

  it("수습 후 금액이 확인되면 금액이 없다고 하지 않고 단위를 묻는다", () => {
    const initial = paid("급여", "월급", 2_000_000, "수습 월 200만원", { probation: true });
    const verdict = judgePay([initial, amountOnly("수습 종료 후 250만원", 2_500_000)], [], AS_OF);
    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toContain("2,500,000원");
    expect(verdict.questions[0]).toContain("시급·월급·연봉 가운데 어느 것");
  });

  it("고정 연장수당이 포함된 수습 급여에서 최저임금 차액을 단정하지 않는다", () => {
    const initial = paid("급여", "월급", 2_000_000, "수습 월 200만원(고정 연장수당 포함)", { probation: true, includesFixedPay: true });
    const verdict = judgePay([initial, paid("급여", "월급", 2_500_000, "이후 월 250만원"), HOURS_40], [], AS_OF);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).not.toContain("수습 기간의 금액은 최저임금보다 적게");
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

describe("판정 규칙 D: 보수 — 올해와 다음 해 최저임금을 함께 견주기 (경계값)", () => {
  const ON = "2026-11-21";
  const monthly = (amount: number) =>
    judgePay([paid("급여", "월급", amount, `급여: 월 ${amount.toLocaleString("en-US")}원`), HOURS_40], [], ON);
  const hourly = (amount: number) =>
    judgePay([paid("급여", "시급", amount, `급여: 시급 ${amount.toLocaleString("en-US")}원`)], [], ON);

  it.each([
    [2_236_300, "CONFIRMED"],
    [2_236_299, "NOT_COMPARABLE"],
    [2_156_880, "NOT_COMPARABLE"],
    [2_156_879, "CONFLICT"],
  ])("월급 %d원은 %s다", (amount, code) => {
    expect(monthly(amount).code).toBe(code);
  });

  it.each([
    [10_700, "CONFIRMED"],
    [10_699, "NOT_COMPARABLE"],
    [10_320, "NOT_COMPARABLE"],
    [10_319, "CONFLICT"],
  ])("시급 %d원은 %s다", (amount, code) => {
    expect(hourly(amount).code).toBe(code);
  });

  it("시급이 다음 해 값과 같으면(10,700원) 두 해 모두 같거나 많다고 적고 질문이 없다", () => {
    const verdict = hourly(10_700);

    expect(verdict.reason).toBe(
      "공고의 급여는 시급 10,700원입니다. 2026년 최저임금 시급 10,320원, 2027년 시급 10,700원과 견주어 두 해 모두 같거나 많습니다. 이 판정은 최저임금 이상인지만 견준 것입니다.",
    );
    expect(verdict.questions).toEqual([]);
  });

  it("시급이 두 해 사이면(10,699원) ③이고 다음 해 값보다 얼마나 적은지 적는다", () => {
    const verdict = hourly(10_699);

    expect(verdict.reason).toBe(
      "공고의 급여는 시급 10,699원입니다. 2026년 최저임금 시급 10,320원보다는 많지만, 2027년 1월 1일부터 적용되는 시급 10,700원보다 1원 적습니다. 일하는 해에 따라 결과가 달라 확정하지 않았습니다.",
    );
    expect(verdict.questions).toEqual(["언제부터 일하게 되나요?", "2027년에도 일한다면 그때의 급여는 얼마인가요?"]);
  });

  it("올해 값보다 적으면 ②이고 얼마나 적은지 적는다", () => {
    const verdict = monthly(2_000_000);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain(
      "공고의 급여는 월 2,000,000원(주 40시간)입니다. 2026년 최저임금 월 환산액 2,156,880원보다 156,880원 적습니다.",
    );
  });

  it("③(두 해 사이)의 근거에는 두 해의 계산 줄과 두 해의 고시가 실린다", () => {
    const verdict = monthly(2_200_000);

    expect(verdict.evidence.filter((item) => item.kind === "calc").map((item) => item.text)).toEqual([
      "월 2,200,000원 ≥ 2,156,880원(2026년 최저임금 월 환산액)",
      "월 2,200,000원 < 2,236,300원(2027년 최저임금 월 환산액)",
    ]);
    expect(verdict.evidence.filter((item) => item.kind === "official").map((item) => item.sourceName)).toEqual([
      "고용노동부고시 제2025-47호",
      "고용노동부고시 제2026-60호",
    ]);
  });

  it("연봉은 12로 나눈 월 금액으로 두 해와 견주고, 연봉 가정을 적는다", () => {
    const verdict = judgePay([paid("급여", "연봉", 26_400_000, "연봉 2,640만원"), HOURS_40], [], ON);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("2027년 1월 1일부터 적용되는 월 환산액 2,236,300원보다 36,300원 적습니다.");
    expect(verdict.reason).toContain("연봉을 12로 나눠 월 금액으로 계산했습니다.");
    expect(verdict.evidence.filter((item) => item.kind === "calc").map((item) => item.text)).toEqual([
      "연봉 26,400,000원 ÷ 12 = 월 2,200,000원",
      "월 2,200,000원 ≥ 2,156,880원(2026년 최저임금 월 환산액)",
      "월 2,200,000원 < 2,236,300원(2027년 최저임금 월 환산액)",
    ]);
  });

  it("기준일이 2027년이면 다음 해 값이 없어 올해 값과만 견준다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_236_300, "급여: 월 2,236,300원"), HOURS_40], [], "2027-11-21");

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).not.toContain("두 해");
    expect(verdict.evidence.filter((item) => item.kind === "calc")).toHaveLength(1);
    expect(verdict.evidence.filter((item) => item.kind === "official")).toHaveLength(1);
  });
});

describe("판정 규칙 D: 보수 — 수습 기간의 금액", () => {
  const ON = "2026-11-21";
  const TEXT = "급여: 수습 3개월간 월 230만원, 이후 월 250만원";

  it("수습 금액과 그 뒤 금액이 함께 있으면 여러 가지로 세지 않고, 그 뒤 금액으로 견주며 수습 금액을 이유에 적는다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_300_000, TEXT, { probation: true }),
        paid("급여", "월급", 2_500_000, TEXT),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 월 2,500,000원(주 40시간)입니다.");
    expect(verdict.reason).toContain(" 수습 기간의 급여는 월 2,300,000원으로 따로 적혀 있습니다.");
    expect(verdict.questions).toEqual([]);
    expect(verdict.questions.join(" ")).not.toContain("어느");
  });

  it("수습 금액이 올해 최저임금보다 적으면 판정은 그대로 두고 견주지 않았다고 덧붙이며 질문을 단다", () => {
    const text = "급여: 수습 3개월간 월 200만원, 이후 월 250만원";
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_000_000, text, { probation: true }),
        paid("급여", "월급", 2_500_000, text),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain(
      " 수습 기간의 급여는 월 2,000,000원으로 따로 적혀 있습니다. 수습 기간의 금액은 최저임금보다 적게 계산됩니다. 수습 기간에는 최저임금을 달리 적용하는 경우가 있어 이 금액은 견주지 않았습니다.",
    );
    expect(verdict.questions).toEqual(["수습 기간의 급여는 어떤 기준으로 정해졌나요?"]);
  });

  it("수습 금액만 있으면 ③이고 수습이 끝난 뒤의 급여를 묻는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_200_000, "급여: 수습 3개월간 월 220만원", { probation: true }), HOURS_40],
      [],
      ON,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toBe(
      "공고에 수습 기간의 급여(월 2,200,000원)만 적혀 있습니다. 수습이 끝난 뒤의 급여를 알 수 없어 최저임금과 견주지 못했습니다.",
    );
    expect(verdict.questions).toEqual(["수습이 끝난 뒤의 급여는 얼마인가요?"]);
    expect(verdict.evidence.map((item) => item.text)).toContain("급여: 수습 3개월간 월 220만원");
  });

  it("수습 금액이 있어도 그 밖의 금액이 서로 다른 것으로 둘이면(직급별) 그대로 ④다", () => {
    const text = "급여: 사원 월 250만원, 주임 월 280만원 (수습 월 230만원)";
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, text),
        paid("급여", "월급", 2_800_000, text),
        paid("급여", "월급", 2_300_000, text, { probation: true }),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("월 2,500,000원, 월 2,800,000원");
    expect(verdict.questions[0]).toContain("어느");
  });

  it("두 게시본 가운데 한쪽 금액이 수습 금액이면 견주지 않아 ②가 아니다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 월 250만원"),
        paid("두 번째 게시본 급여", "월급", 2_300_000, "급여: 수습 월 230만원", {
          sourceName: SECOND_SOURCE,
          probation: true,
        }),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 월 2,500,000원(주 40시간)입니다.");
  });
});

describe("판정 규칙 D: 보수 — 범위", () => {
  const ON = "2026-11-21";

  it("범위는 그대로 보여 주고 가장 낮은 금액으로 견준다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_500_000, "급여: 월 250~300만원", { amountMax: 3_000_000 }), HOURS_40],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 월 2,500,000~3,000,000원(주 40시간)입니다.");
    expect(verdict.reason).toContain(" 범위의 가장 낮은 금액으로 견주었습니다.");
  });

  it("범위의 높은 금액이 최저임금 이상이어도 낮은 금액이 적으면 ②다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_000_000, "급여: 월 200~300만원", { amountMax: 3_000_000 }), HOURS_40],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("공고의 급여는 월 2,000,000~3,000,000원(주 40시간)입니다.");
    expect(verdict.reason).toContain("156,880원 적습니다.");
    expect(verdict.reason).toContain(" 범위의 가장 낮은 금액으로 견주었습니다.");
    expect(verdict.evidence.some((item) => item.text.includes("3,000,000원 ≥"))).toBe(false);
  });

  it("두 게시본의 금액이 겹치면(월 250~300만원과 월 300만원) ②가 아니다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 월 250~300만원", { amountMax: 3_000_000 }),
        paid("두 번째 게시본 급여", "월급", 3_000_000, "급여: 월 300만원", { sourceName: SECOND_SOURCE }),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 급여는 월 2,500,000~3,000,000원(주 40시간)입니다.");
  });

  it("두 게시본의 금액이 겹쳐도(월 250~300만원과 월 200~300만원) 두 게시본 가운데 가장 낮은 금액으로 견주고, 어느 게시본의 금액인지 적는다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 월 250~300만원", { amountMax: 3_000_000 }),
        paid("두 번째 게시본 급여", "월급", 2_000_000, "급여: 월 200~300만원", {
          sourceName: SECOND_SOURCE,
          amountMax: 3_000_000,
        }),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain(
      "공고의 급여는 월 2,500,000~3,000,000원, 두 번째 게시본의 급여는 월 2,000,000~3,000,000원(주 40시간)입니다. 두 게시본 가운데 가장 낮은 금액(두 번째 게시본)으로 견주었습니다.",
    );
    expect(verdict.reason).toContain("156,880원 적습니다.");
    expect(verdict.evidence.map((item) => [item.text, item.sourceName])).toEqual(
      expect.arrayContaining([
        ["급여: 월 250~300만원", POSTING_SOURCE],
        ["급여: 월 200~300만원", SECOND_SOURCE],
      ]),
    );
  });

  it("두 게시본의 금액이 겹치고 두 번째 게시본의 금액이 더 낮아도 최저임금 이상이면 ①이고, 어느 게시본의 금액으로 견주었는지 적는다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 3_000_000, "급여: 월 300만원"),
        paid("두 번째 게시본 급여", "월급", 2_500_000, "급여: 월 250~300만원", {
          sourceName: SECOND_SOURCE,
          amountMax: 3_000_000,
        }),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain(
      "공고의 급여는 월 3,000,000원, 두 번째 게시본의 급여는 월 2,500,000~3,000,000원(주 40시간)입니다. 두 게시본 가운데 가장 낮은 금액(두 번째 게시본)으로 견주었습니다.",
    );
    expect(verdict.evidence.some((item) => item.text === "월 2,500,000원 ≥ 2,156,880원(2026년 최저임금 월 환산액)")).toBe(true);
  });

  it("두 게시본의 범위가 겹치지 않으면(월 250~300만원과 월 320만원) ②이고 범위를 그대로 적는다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 월 250~300만원", { amountMax: 3_000_000 }),
        paid("두 번째 게시본 급여", "월급", 3_200_000, "급여: 월 320만원", { sourceName: SECOND_SOURCE }),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toBe(
      "급여는 월 2,500,000~3,000,000원, 두 번째 게시본 급여는 월 3,200,000원입니다. 두 게시본의 급여가 서로 다르게 적혀 있습니다.",
    );
  });

  it("같은 칸의 같은 범위를 두 번 적은 것은 여러 가지로 세지 않는다", () => {
    const verdict = judgePay(
      [
        paid("제목", "월급", 2_500_000, "회계 담당자 (월 250~300만원)", { amountMax: 3_000_000 }),
        paid("급여", "월급", 2_500_000, "급여: 월 250만원~300만원", { amountMax: 3_000_000 }),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("낮은 금액이 같아도 높은 금액이 다르면 다른 급여로 센다", () => {
    const verdict = judgePay(
      [
        paid("제목", "월급", 2_500_000, "회계 담당자 (월 250만원)"),
        paid("급여", "월급", 2_500_000, "급여: 월 250~300만원", { amountMax: 3_000_000 }),
        HOURS_40,
      ],
      [],
      ON,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("월 2,500,000원, 월 2,500,000~3,000,000원");
  });
});

describe("판정 규칙 D: 보수 — 고정 수당이 들어 있는 금액", () => {
  it("고정 연장수당 같은 수당이 들어 있다고 적힌 금액은 기본급을 가려낼 수 없어 ③이다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_500_000, "급여: 월 250만원 (고정 연장수당 포함)", { includesFixedPay: true }), HOURS_40],
      [],
      "2026-11-21",
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toBe(
      "공고의 급여는 월 2,500,000원입니다. 이 금액에는 고정 연장수당 같은 수당이 들어 있다고 적혀 있습니다. 최저임금과 견줄 금액(기본급)을 가려낼 수 없어 견주지 못했습니다.",
    );
    expect(verdict.questions).toEqual(["기본급과 고정 연장수당은 각각 얼마인가요?"]);
  });

  it("고정 수당이 들어 있는 금액은 최저임금보다 적어 보여도 ②로 보지 않고 ③이다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_000_000, "급여: 포괄임금제 월 200만원", { includesFixedPay: true }), HOURS_40],
      [],
      "2026-11-21",
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
  });

  it("같은 금액을 두 곳에 적고 한 곳에만 고정 연장수당 포함이라고 적었어도 ③이고, 그 문장을 근거에 싣는다", () => {
    const fixed = "급여: 월 250만원 (고정 연장수당 포함)";
    const verdict = judgePay(
      [
        paid("제목", "월급", 2_500_000, "회계 담당자 (월 250만원)"),
        paid("급여", "월급", 2_500_000, fixed, { includesFixedPay: true }),
        HOURS_40,
      ],
      [],
      "2026-11-21",
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toBe(
      "공고의 급여는 월 2,500,000원입니다. 이 금액에는 고정 연장수당 같은 수당이 들어 있다고 적혀 있습니다. 최저임금과 견줄 금액(기본급)을 가려낼 수 없어 견주지 못했습니다.",
    );
    expect(verdict.questions).toEqual(["기본급과 고정 연장수당은 각각 얼마인가요?"]);
    expect(verdict.evidence.map((item) => item.text)).toContain(fixed);
  });

  it("같은 급여를 시급과 월 금액으로 적고 월 금액 쪽에만 고정 연장수당 포함이라고 적었으면, 시급으로 남겨도 ③이고 그 문장을 근거에 싣는다", () => {
    // 12,000원 × 209시간 = 2,508,000원
    const fixed = "월 2,508,000원 (고정 연장수당 포함)";
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_508_000, fixed, { includesFixedPay: true }),
        paid("급여", "시급", 12_000, "급여: 시급 12,000원"),
        HOURS_40,
      ],
      [],
      "2026-11-21",
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("공고의 급여는 시급 12,000원입니다. 이 금액에는 고정 연장수당 같은 수당이 들어 있다고 적혀 있습니다.");
    expect(verdict.questions).toEqual(["기본급과 고정 연장수당은 각각 얼마인가요?"]);
    expect(verdict.evidence.map((item) => item.text)).toContain(fixed);
  });
});

describe("판정 규칙 D: 보수 — 첫 줄", () => {
  it("월급이 두 해 최저임금 이상이면 첫 줄은 '월 {금액}원 · 2026·2027년 최저임금 이상'이다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("월 2,250,000원 · 2026·2027년 최저임금 이상");
  });

  it("다음 해 값이 없으면 견준 한 해만 첫 줄에 적는다", () => {
    const verdict = judgePay([paid("급여", "시급", 11_000, "급여: 시급 11,000원")], [], "2027-03-02");

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("시급 11,000원 · 2027년 최저임금 이상");
  });

  it("연봉도 적힌 단위 그대로 첫 줄에 적는다", () => {
    const verdict = judgePay([paid("급여", "연봉", 30_000_000, "급여: 연봉 3,000만원"), HOURS_40], [], AS_OF);

    expect(verdict.headline).toBe("연봉 30,000,000원 · 2026·2027년 최저임금 이상");
  });

  it("범위는 '월 {낮은 금액}~{높은 금액}원'으로 적는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_500_000, "급여: 월 250~300만원", { amountMax: 3_000_000 }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.headline).toBe("월 2,500,000~3,000,000원 · 2026·2027년 최저임금 이상");
  });

  it("최저임금보다 적은 ②의 첫 줄은 엔진이 견준 기준과 차액을 적는다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_000_000, "급여: 월 2,000,000원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.headline).toBe("월 2,000,000원 · 2026년 최저임금 월 환산액보다 156,880원 적어요");
  });

  it("시급이 최저임금보다 적으면 첫 줄은 시급과 견준 차액을 적는다", () => {
    const verdict = judgePay([paid("급여", "시급", 10_000, "급여: 시급 10,000원")], [], AS_OF);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.headline).toBe("시급 10,000원 · 2026년 최저임금 시급보다 320원 적어요");
  });

  it("범위의 가장 낮은 금액이 최저임금보다 적으면 첫 줄에 가장 낮은 금액으로 견주었다고 적는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_000_000, "급여: 월 200~250만원", { amountMax: 2_500_000 }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.headline).toBe("월 2,000,000~2,500,000원 · 가장 낮은 금액이 2026년 최저임금 월 환산액보다 156,880원 적어요");
  });

  it("올해 값 이상, 다음 해 값 미만인 ③의 첫 줄은 두 해의 결과를 함께 적는다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_200_000, "급여: 월 2,200,000원"), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("월 2,200,000원 · 2026년 최저임금 이상, 2027년 값보다 36,300원 적어요");
  });

  it("범위의 가장 낮은 금액이 다음 해 값보다만 적으면 첫 줄에 가장 낮은 금액이라고 적는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_200_000, "급여: 월 220~260만원", { amountMax: 2_600_000 }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("월 2,200,000~2,600,000원 · 2026년 최저임금 이상, 가장 낮은 금액이 2027년 값보다 36,300원 적어요");
  });

  it("주 근무시간이 없으면 첫 줄은 '{금액} · 주 근무시간을 확인해야 해요'다", () => {
    const verdict = judgePay([paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원")], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("월 2,250,000원 · 주 근무시간을 확인해야 해요");
  });

  it("주 근무시간이 문장마다 다르면 첫 줄에 그렇게 적는다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_250_000, "급여: 월 2,250,000원"),
        HOURS_40,
        plain("본문", "주 35시간 근무", 35),
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("월 2,250,000원 · 주 근무시간이 다르게 적혀 있어요");
  });

  it("주 40시간이 아니면 첫 줄은 그 시간 때문에 견주지 못했다고 적는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 1_900_000, "급여: 월 1,900,000원"), plain("근무시간", "근무시간: 주 35시간", 35)],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("월 1,900,000원 · 주 35시간 근무라 최저임금과 견주지 못했어요");
  });

  it("수당 포함 금액이면 첫 줄은 '{금액} · 수당 포함 금액이라 최저임금과 견주지 못했어요'다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_800_000, "급여: 월 280만원(고정OT 포함)", { includesFixedPay: true }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("월 2,800,000원 · 수당 포함 금액이라 최저임금과 견주지 못했어요");
  });

  it("일급이면 첫 줄은 하루 근무시간과 근무일수를 확인해야 한다고 적는다", () => {
    const verdict = judgePay([paid("급여", "일급", 100_000, "급여: 일급 100,000원")], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("일급 100,000원 · 하루 근무시간과 근무일수를 확인해야 해요");
  });

  it("기준일의 최저임금 값이 없으면 첫 줄에 그렇게 적는다", () => {
    const verdict = judgePay([paid("급여", "시급", 11_000, "급여: 시급 11,000원")], [], "2025-06-01");

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("시급 11,000원 · 기준일의 최저임금 값이 없어 견주지 못했어요");
  });

  it("수습 금액만 있으면 첫 줄은 수습 금액과 수습 뒤 급여가 없다는 것을 적는다", () => {
    const verdict = judgePay(
      [paid("급여", "월급", 2_000_000, "수습 3개월 월 200만원", { probation: true }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("수습 기간 월 2,000,000원 · 수습 뒤 급여는 공고에 없어요");
  });

  it("단위 없이 금액만 있으면 첫 줄은 금액과 단위가 없다는 것을 적는다", () => {
    const verdict = judgePay(
      [{ where: "급여", text: "급여: 3,000만원", sourceName: POSTING_SOURCE, asOf: AS_OF, amount: 30_000_000 }],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("30,000,000원 · 시급·월급·연봉 가운데 어느 것인지 공고에 없어요");
  });

  it("금액이 없으면 첫 줄은 '공고에 급여 금액이 없어요'다", () => {
    const verdict = judgePay([plain("급여", "급여: 회사 내규에 따름")], [], AS_OF);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("공고에 급여 금액이 없어요");
  });

  it("금액이 없고 기관 공시 초임만 있으면 ③의 첫 줄에 참고만 할 수 있다고 적는다", () => {
    const verdict = judgePay([plain("급여", "급여: 내부 규정에 따름")], [fact("new_hire_pay", "신입 초임 3,200만원")], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("공고에 급여 금액이 없어요 · 기관 공시 초임은 참고만 할 수 있어요");
  });

  it("금액이 없고 회사 전체 평균 급여가 있으면 ③의 첫 줄에 평균 급여는 참고만 할 수 있다고 적는다", () => {
    const verdict = judgePay([plain("급여", "급여: 회사 내규에 따름")], [fact("avg_pay", "1인 평균 급여 6,200만원")], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("공고에 급여 금액이 없어요 · 회사 전체 평균 급여는 참고만 할 수 있어요");
  });

  it("평균 급여와 초임이 함께 있으면 ③의 첫 줄은 공시된 보수 값을 참고만 할 수 있다고 적는다", () => {
    const verdict = judgePay(
      [plain("급여", "급여: 내부 규정에 따름")],
      [fact("avg_pay", "1인 평균 급여 6,200만원"), fact("new_hire_pay", "신입 초임 3,200만원")],
      AS_OF,
    );

    expect(verdict.headline).toBe("공고에 급여 금액이 없어요 · 공시된 보수 값은 참고만 할 수 있어요");
  });

  it("두 게시본의 급여가 어긋나는 ②의 첫 줄은 '급여가 다르게 적혀 있어요'다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 월 250만원"),
        paid("두 번째 게시본 급여", "월급", 2_800_000, "급여: 월 280만원", { sourceName: SECOND_SOURCE }),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.headline).toBe("급여가 다르게 적혀 있어요");
  });

  it("한 게시본에 급여가 여러 개면 ④의 첫 줄은 지원할 자리의 금액을 확인해야 한다고 적는다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_500_000, "급여: 사원 월 250만원"),
        paid("급여", "월급", 3_000_000, "급여: 대리 월 300만원"),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("급여가 여러 개 적혀 있어요 · 지원할 자리의 금액을 확인해야 해요");
  });
});

describe("판정 규칙 D: 보수 — 상여금이 들어 있다고 적힌 금액 (11-22 두 사람이 정함)", () => {
  // 그대로 계산하면 최저임금 이상(①)이고 상여금을 어떻게 주는지 알 수 없을 때만 ③으로 둔다.
  // 확인할 것은 상여금이 들어 있는지가 아니라 얼마를 어떤 주기로 주는지다. 매월 정기로 주는 상여금은 최저임금 비교에 넣는다.
  // 상여금을 모두 넣어 계산해도 올해 기준보다 적으면 빼도 적으므로 ② 그대로다.
  it("연봉 3,000만원(상여금 포함), 주 40시간은 ①이 아니라 ③이고 상여금과 기본급을 묻는다", () => {
    const text = "급여: 연봉 3,000만 원(상여금 포함)";
    const verdict = judgePay([paid("급여", "연봉", 30_000_000, text, { includesBonus: "방식모름" }), HOURS_40], [], AS_OF);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toBe(
      "공고의 급여는 연봉 30,000,000원(주 40시간)입니다. 이 금액에는 상여금이 포함돼 있습니다. 상여금 액수와 지급 주기가 적혀 있지 않아 매월 받는 금액을 최저임금과 비교하기 어렵습니다.",
    );
    expect(verdict.questions).toEqual(["상여금은 언제 얼마씩 지급되며, 월 기본급은 얼마인가요?"]);
    expect(verdict.headline).toBe("연봉 30,000,000원 · 상여금 포함 금액이라 최저임금과 비교하지 못했어요");
    expect(verdict.evidence.map((item) => item.text)).toContain(text);
  });

  it("상여금의 비율이나 주기가 적혀 있으면 '적혀 있지 않다'고 하지 않는다 (그래도 ③이다. 상여금을 뺀 금액은 계산하지 않는다)", () => {
    const verdict = judgePay(
      [paid("급여", "연봉", 30_000_000, "급여: 연봉 3,000만원 (분기 상여금 150만원 포함)", { includesBonus: "방식적힘" }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toBe(
      "공고의 급여는 연봉 30,000,000원(주 40시간)입니다. 이 금액에는 상여금이 포함돼 있습니다. 상여금을 뺀 매월 급여는 이 서비스가 계산하지 않아, 매월 받는 금액을 최저임금과 비교하기 어렵습니다.",
    );
    expect(verdict.questions).toEqual(["상여금은 언제 얼마씩 지급되며, 월 기본급은 얼마인가요?"]);
  });

  it("연봉 2,400만원(상여금 포함)은 상여금을 모두 넣어 계산해도 최저임금보다 적으므로 전과 같이 ②다", () => {
    const verdict = judgePay(
      [paid("급여", "연봉", 24_000_000, "급여: 연봉 2,400만 원(상여금 포함)", { includesBonus: "방식모름" }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFLICT");
    // 공고에 '상여금 포함'이라고 적혀 있다. '들어 있는지 알 수 없다'고 하지 않는다.
    expect(verdict.reason).not.toContain("상여금이나 수당이 들어 있는지는 공고만으로 알 수 없습니다");
    expect(verdict.reason).toContain("이 금액에는 상여금이 포함돼 있어, 상여금을 빼면 더 적습니다.");
  });

  it.each([false, true])("같은 급여에서 매월 지급하는 상여금의 원문을 보존한다 (역순 %s)", (reverse) => {
    const notes = [
      paid("급여", "연봉", 30_000_000, "상여금 포함", { includesBonus: "방식모름" }),
      paid("급여", "연봉", 30_000_000, "매월 상여 포함", { includesBonus: "매월" }),
    ];
    const verdict = judgePay([...(reverse ? notes.reverse() : notes), HOURS_40], [], AS_OF);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.evidence.map((e) => e.text)).toContain("매월 상여 포함");
  });

  it("같은 월급 두 줄에 이어 동등한 시급을 골라도 별도 상여액을 적은 원문을 보존한다", () => {
    const base = "월 기본급 250만 8천원, 매월 상여금 20만원";
    const verdict = judgePay([
      paid("제목", "월급", 2_508_000, "월급 250만 8천원"),
      { ...paid("급여", "월급", 2_508_000, base), separateMonthlyBonus: "기본급" },
      paid("본문", "시급", 12_000, "시급 12,000원"), HOURS_40,
    ], [], AS_OF);
    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.evidence.map((item) => item.text)).toContain(base);
  });

  it("두 게시본의 같은 연봉은 두 번째 게시본의 상여금 근거를 보존한다", () => {
    const second = "연봉 3,000만원 (상여금 포함)";
    const verdict = judgePay([paid("급여", "연봉", 30_000_000, "연봉 3,000만원"),
      paid("두 번째 게시본 급여", "연봉", 30_000_000, second, { includesBonus: "방식모름", sourceName: SECOND_SOURCE }), HOURS_40], [], AS_OF);
    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.evidence.map((e) => e.text)).toContain(second);
  });

  it("상여금이 있어도 다음 해 비교 때문에 이미 ③이면 두 해의 계산과 질문을 보존한다", () => {
    const verdict = judgePay([paid("급여", "연봉", 26_400_000, "연봉 2,640만원 (상여금 포함)", { includesBonus: "방식모름" }), HOURS_40], [], AS_OF);
    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.questions.join(" ")).toContain("2027년");
    expect(verdict.evidence.some((e) => e.kind === "calc" && e.text.includes("2027년"))).toBe(true);
  });

  it("같은 급여를 적은 두 문장 가운데 한쪽만 '상여금 포함'이라고 적어도 ③이고, 그 문장을 근거에 싣는다", () => {
    const plain = "급여: 연봉 3,000만원";
    const withBonus = "연봉 3,000만원 (상여금 포함)";
    const verdict = judgePay(
      [paid("급여", "연봉", 30_000_000, plain), paid("본문", "연봉", 30_000_000, withBonus, { includesBonus: "방식모름" }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.evidence.map((item) => item.text)).toEqual(expect.arrayContaining([plain, withBonus]));
  });

  it("두 게시본 가운데 낮은 금액으로 견줄 때도, 그 급여의 다른 문장이 '상여금 포함'이라고 적었으면 ③이다", () => {
    // 두 번째 게시본의 제목에는 금액만, 본문에는 같은 금액에 '상여금 포함'이 적혀 있다. 제목의 문장으로 견주어도 상여금 표기를 잃지 않는다.
    const withBonus = "급여: 연봉 3,000~3,400만원 (상여금 포함)";
    const verdict = judgePay(
      [
        paid("급여", "연봉", 33_000_000, "급여: 연봉 3,300~3,600만원", { amountMax: 36_000_000 }),
        paid("두 번째 게시본 제목", "연봉", 30_000_000, "사무직 채용 (연봉 3,000~3,400만원)", {
          amountMax: 34_000_000,
          sourceName: SECOND_SOURCE,
        }),
        paid("두 번째 게시본 급여", "연봉", 30_000_000, withBonus, {
          amountMax: 34_000_000,
          sourceName: SECOND_SOURCE,
          includesBonus: "방식모름",
        }),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.questions).toEqual(["상여금은 언제 얼마씩 지급되며, 월 기본급은 얼마인가요?"]);
    expect(verdict.evidence.map((item) => item.text)).toContain(withBonus);
  });

  it("고정 연장수당과 상여금이 함께 들어 있다고 적혀 있으면 전과 같이 수당 쪽 이유로 ③이다", () => {
    const verdict = judgePay(
      [
        paid("급여", "월급", 2_800_000, "급여: 월 280만원 (고정OT·상여금 포함)", { includesFixedPay: true, includesBonus: "방식모름" }),
        HOURS_40,
      ],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("고정 연장수당 같은 수당이 들어 있다고 적혀 있습니다.");
  });

  it("매월 준다고 적힌 상여금이 포함된 연봉은 전과 같이 견주고(①), 이유에 '알 수 없다'고 하지 않는다", () => {
    const verdict = judgePay(
      [paid("급여", "연봉", 30_000_000, "급여: 연봉 3,000만 원(매월 지급하는 상여금 포함)", { includesBonus: "매월" }), HOURS_40],
      [],
      AS_OF,
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).not.toContain("상여금이나 수당이 들어 있는지는 공고만으로 알 수 없습니다");
    expect(verdict.reason).toContain("매월 주는 상여금이 포함돼 있다고 적혀 있어 그대로 견주었습니다.");
  });

  it("'상여금 포함'이라는 말이 없는 연봉 3,000만원은 전과 같이 ①이다", () => {
    expect(judgePay([paid("급여", "연봉", 30_000_000, "급여: 연봉 3,000만원 (상여금 별도)"), HOURS_40], [], AS_OF).code).toBe("CONFIRMED");
  });
});
