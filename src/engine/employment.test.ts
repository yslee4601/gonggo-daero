import { describe, expect, it } from "vitest";
import { judgeEmployment, type EmploymentMark, type EmploymentValue } from "./employment";

// 공고 문장은 모두 지어낸 것이다.
const POSTING_SOURCE = "공고 본문(잡코리아 게시본)";
const SECOND_SOURCE = "두 번째 게시본(사람인 게시본)";

/** 공고에서 뽑은 고용형태 표기 하나를 만든다. */
function mark(
  where: string,
  value: EmploymentValue,
  text: string,
  options: { conversion?: EmploymentMark["conversion"]; sourceName?: string } = {},
): EmploymentMark {
  const result: EmploymentMark = {
    where,
    value,
    text,
    sourceName: options.sourceName ?? POSTING_SOURCE,
    asOf: "2026-11-20",
  };
  if (options.conversion !== undefined) result.conversion = options.conversion;
  return result;
}

const texts = (verdict: { evidence: { text: string }[] }) => verdict.evidence.map((item) => item.text);

describe("판정 규칙 C: 고용형태·전환 — ① 확인", () => {
  it("제목과 고용형태 칸이 모두 정규직이면 ① 확인이고 질문이 없다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "[판교] 회계 담당자 정규직 채용"),
      mark("고용형태", "정규직", "고용형태: 정규직"),
    ]);

    expect(verdict.condition).toBe("employment");
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toBe(
      "제목은 '정규직', 고용형태는 '정규직'입니다. 고용형태는 정규직입니다. 공고 안의 표기끼리 비교한 결과이고, 공식 자료와 대조한 것은 아닙니다.",
    );
    expect(verdict.questions).toEqual([]);
    expect(verdict.aiWritten).toEqual([]);
  });

  it("표기를 찾은 곳이 한 곳뿐이면 ① 확인이되 이유에 그 한 곳만 봤다고 적는다", () => {
    const verdict = judgeEmployment([mark("고용형태", "계약직", "고용형태: 계약직(1년)")]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toBe(
      "고용형태는 '계약직'입니다. 고용형태는 계약직입니다. 공고에서 표기를 찾은 곳은 이 한 곳뿐이고, 공식 자료와 대조한 것은 아닙니다.",
    );
  });

  it("표기 없는 문장은 빼고 표기가 있는 문장만으로 판정한다", () => {
    const verdict = judgeEmployment([
      mark("제목", "표기없음", "회계 담당자 채용"),
      mark("고용형태", "인턴", "고용형태: 체험형 인턴"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(texts(verdict)).toEqual(["고용형태: 체험형 인턴"]);
  });

  it("'기타' 표기는 이유에 '그 밖의 형태'라고 적는다", () => {
    const verdict = judgeEmployment([mark("고용형태", "기타", "고용형태: 무기계약직")]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("고용형태는 '그 밖의 형태'입니다. 고용형태는 그 밖의 형태입니다.");
  });
});

describe("판정 규칙 C: 고용형태·전환 — 정규직 전환", () => {
  it("계약직에 '정규직 전환 가능'만 적혀 있으면 형태는 ①이고 전환 기준은 근거 부족이라 두 가지를 묻는다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "계약직", "고용형태: 계약직(정규직 전환 가능)", { conversion: "기준없음" }),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toBe(
      "고용형태는 '계약직'입니다. 고용형태는 계약직입니다. 공고에서 표기를 찾은 곳은 이 한 곳뿐이고, 공식 자료와 대조한 것은 아닙니다. 정규직 전환을 말하는 문장이 있지만, 전환 기준은 공고에 적혀 있지 않습니다(근거 부족).",
    );
    expect(verdict.questions).toEqual([
      "정규직 전환은 어떤 기준으로 정해지나요?",
      "전환 여부는 언제, 어떤 절차로 정해지나요?",
    ]);
  });

  it("전환 기준이 적힌 인턴은 ① 확인이고 질문이 없다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "인턴", "고용형태: 채용형 인턴"),
      mark("본문", "인턴", "인턴 6개월 근무 후 평가 80점 이상이면 정규직 전환", { conversion: "기준있음" }),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("고용형태는 인턴입니다.");
    expect(verdict.reason).toContain(" 정규직 전환 기준은 공고에 적혀 있습니다.");
    expect(verdict.questions).toEqual([]);
  });

  it("기준이 적힌 전환 문장이 하나라도 있으면 기준 없는 전환 문장이 있어도 묻지 않는다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "인턴", "고용형태: 인턴(정규직 전환 가능)", { conversion: "기준없음" }),
      mark("본문", "표기없음", "근무 평가 80점 이상이면 6개월 뒤 정규직 전환", { conversion: "기준있음" }),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("정규직 전환 기준은 공고에 적혀 있습니다.");
    expect(verdict.questions).toEqual([]);
  });

  it("고용형태를 적지 않은 전환 문장도 ①의 근거에 공고 순서대로 싣는다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "계약직", "고용형태: 계약직"),
      mark("본문", "표기없음", "우수자는 정규직 전환", { conversion: "기준없음" }),
      mark("제목", "계약직", "계약직 사무원 채용"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(texts(verdict)).toEqual(["고용형태: 계약직", "우수자는 정규직 전환", "계약직 사무원 채용"]);
    expect(verdict.questions).toHaveLength(2);
  });
});

describe("판정 규칙 C: 고용형태·전환 — ② 불일치", () => {
  it("제목은 정규직, 고용형태 칸은 계약직이면 ② 불일치이고 실제 고용형태를 묻는다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "회계 담당자 정규직 채용"),
      mark("고용형태", "계약직", "고용형태: 계약직"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toBe(
      "제목은 '정규직', 고용형태는 '계약직'입니다. 공고 안에서 고용형태가 서로 다르게 적혀 있습니다.",
    );
    expect(verdict.questions).toEqual([
      "제목은 정규직, 고용형태는 계약직으로 되어 있는데, 실제 고용형태는 무엇인가요?",
    ]);
    expect(texts(verdict)).toEqual(["회계 담당자 정규직 채용", "고용형태: 계약직"]);
  });

  it("기준 공고와 두 번째 게시본의 고용형태가 다르면 ② 불일치다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "정규직", "고용형태: 정규직"),
      mark("두 번째 게시본 고용형태", "인턴", "근무형태: 인턴", { sourceName: SECOND_SOURCE }),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual([
      "고용형태는 정규직, 두 번째 게시본 고용형태는 인턴으로 되어 있는데, 실제 고용형태는 무엇인가요?",
    ]);
  });

  it("질문에는 처음으로 서로 다른 두 표기를 공고 순서대로 쓴다", () => {
    const verdict = judgeEmployment([
      mark("제목", "계약직", "계약직 채용"),
      mark("고용형태", "계약직", "고용형태: 계약직"),
      mark("본문", "기타", "파견 근무", {}),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual([
      "제목은 계약직, 본문은 그 밖의 형태로 되어 있는데, 실제 고용형태는 무엇인가요?",
    ]);
  });

  it("같은 글이라도 출처가 다르면 한 문장으로 묶지 않아 ② 불일치다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "정규직", "고용형태: 정규직"),
      mark("두 번째 게시본 고용형태", "계약직", "고용형태: 정규직", { sourceName: SECOND_SOURCE }),
    ]);

    expect(verdict.code).toBe("CONFLICT");
  });
});

describe("판정 규칙 C: 고용형태·전환 — ④ 근거 부족", () => {
  it("한 문장에 '정규직, 계약직'이 함께 적혀 있으면 ② 불일치가 아니라 ④ 근거 부족이다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "정규직", "고용형태: 정규직, 계약직"),
      mark("고용형태", "계약직", "고용형태: 정규직, 계약직"),
    ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      "공고의 한 문장에 고용형태가 여러 가지 적혀 있습니다(정규직, 계약직). 지원하는 자리가 어느 형태인지는 공고만으로 알 수 없습니다.",
    );
    expect(verdict.questions).toEqual([
      "고용형태가 정규직, 계약직으로 적혀 있는데, 제가 지원하는 자리는 어느 쪽인가요?",
    ]);
    expect(texts(verdict)).toEqual(["고용형태: 정규직, 계약직", "고용형태: 정규직, 계약직"]);
  });

  it("한 문장의 여러 형태는 적힌 순서대로 한 번씩만 적는다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "정규직 채용"),
      mark("고용형태", "인턴", "인턴, 정규직, 인턴"),
      mark("고용형태", "정규직", "인턴, 정규직, 인턴"),
      mark("고용형태", "인턴", "인턴, 정규직, 인턴"),
    ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual([
      "고용형태가 인턴, 정규직으로 적혀 있는데, 제가 지원하는 자리는 어느 쪽인가요?",
    ]);
  });

  it("표기 없는 문장만 있으면 ④ 근거 부족이고 고용형태를 묻는다", () => {
    const verdict = judgeEmployment([mark("제목", "표기없음", "회계 담당자 채용")]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe("공고에서 고용형태 표기를 찾지 못했습니다.");
    expect(verdict.questions).toEqual(["고용형태는 정규직인가요, 계약직이나 인턴인가요?"]);
  });

  it("뽑힌 문장이 하나도 없으면 ④ 근거 부족이고 근거가 비어 있다", () => {
    const verdict = judgeEmployment([]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence).toEqual([]);
  });

  it("전환 문장만 있고 고용형태가 없으면 ④이고 그 문장은 출처·기준일과 함께 근거에 남는다", () => {
    const verdict = judgeEmployment([
      mark("본문", "표기없음", "근무 성과에 따라 정규직 전환 가능", { conversion: "기준없음" }),
    ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence).toEqual([
      {
        kind: "posting",
        text: "근무 성과에 따라 정규직 전환 가능",
        sourceName: POSTING_SOURCE,
        asOf: "2026-11-20",
      },
    ]);
  });
});
