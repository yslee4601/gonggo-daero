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

describe("판정 규칙 C: 고용형태·전환 — 이유 문장", () => {
  it("같은 칸의 같은 표기가 여러 줄이어도 이유에는 한 번만 적는다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "[정규직] 사무직 채용"),
      mark("고용형태", "계약직", "고용형태: 계약직"),
      mark("고용형태", "계약직", "계약직(1년) 채용"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toBe("제목은 '정규직', 고용형태는 '계약직'입니다. 공고 안에서 고용형태가 서로 다르게 적혀 있습니다.");
    expect(verdict.evidence).toHaveLength(3);
  });
});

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
    const verdict = judgeEmployment([mark("고용형태", "기타", "고용형태: 파견")]);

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
    expect(verdict.questions).toContain("정규직 전환은 어떤 기준으로 정해지나요?");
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

describe("판정 규칙 C: 고용형태·전환 — 인턴과 계약직 (실제 공고에서 찾음)", () => {
  // 실제 공공기관 공고 요약에는 '고용형태: 청년인턴(체험형)'과 '근무분야: 계약직'이 함께 나온다.
  // 같은 자리를 두 가지로 적은 것이라, 이 둘을 불일치로 알리면 틀린 경보다.
  // '인턴은 계약직의 한 가지'라고 일반화해 적지 않는다. 이 공고에 두 표기가 함께 있다는 것만 말한다.
  it("고용형태 칸은 인턴, 다른 칸은 계약직이면 서로 어긋나지 않는 것으로 보고 ①이며, 두 표기를 함께 보여 준다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "인턴", "청년인턴(체험형)"),
      mark("본문", "계약직", "근무분야: 계약직"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toBe(
      "고용형태는 '인턴', 본문은 '계약직'입니다. 이 공고에는 '인턴'과 '계약직'이 함께 적혀 있습니다. 한 공고 안에서 같은 자리를 설명하는 표기로 보고, 서로 어긋난다고 보지 않았습니다. 공고 안의 표기끼리 비교한 결과이고, 공식 자료와 대조한 것은 아닙니다.",
    );
    expect(verdict.questions).toEqual([]);
  });

  it("계약직이 먼저 나오고 인턴이 뒤에 나와도 인턴이라고 답한다", () => {
    const verdict = judgeEmployment([
      mark("제목", "계약직", "[계약직] 사무보조 모집"),
      mark("고용형태", "인턴", "고용형태: 체험형 인턴"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("이 공고에는 '인턴'과 '계약직'이 함께 적혀 있습니다.");
    expect(verdict.reason).toContain("서로 어긋난다고 보지 않았습니다.");
    expect(verdict.reason).not.toContain("한 가지");
  });

  it("모든 칸이 계약직이면 인턴 설명을 붙이지 않는다", () => {
    const verdict = judgeEmployment([
      mark("제목", "계약직", "[계약직] 사무보조 모집"),
      mark("고용형태", "계약직", "고용형태: 계약직"),
    ]);

    expect(verdict.reason).toContain("고용형태는 계약직입니다.");
    expect(verdict.reason).not.toContain("인턴");
  });

  it("인턴과 정규직이 섞여 있으면 계약직이 함께 있어도 ② 불일치다", () => {
    const verdict = judgeEmployment([
      mark("제목", "인턴", "체험형 인턴 모집"),
      mark("본문", "계약직", "근무분야: 계약직"),
      mark("고용형태", "정규직", "고용형태: 정규직"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual([
      "제목은 인턴, 고용형태는 정규직으로 되어 있는데, 실제 고용형태는 무엇인가요?",
    ]);
  });

  it("한 문장에 '인턴, 계약직'을 나란히 적은 목록은 그대로 ④다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "인턴", "고용형태: 인턴, 계약직"),
      mark("고용형태", "계약직", "고용형태: 인턴, 계약직"),
    ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("한 문장에 고용형태가 여러 가지 적혀 있습니다(인턴, 계약직)");
  });
});

describe("판정 규칙 C: 고용형태·전환 — '무기계약직' (11-21 두 사람이 정함)", () => {
  // 공공기관 채용정보의 고용형태 칸은 '정규직', '무기계약직', '비정규직'을 서로 다른 형태로 나눠 적는다.

  it("고용형태 칸에 '무기계약직'만 적혀 있으면 ①이고, '그 밖의 형태'가 아니라 적힌 말 그대로 보여 준다", () => {
    const verdict = judgeEmployment([mark("고용형태", "무기계약직", "무기계약직")]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("고용형태는 '무기계약직'입니다. 고용형태는 무기계약직입니다.");
    expect(verdict.reason).not.toContain("그 밖의 형태");
  });

  it("서로 다른 문장의 '무기계약직'과 '비정규직'은 ② 불일치이고, 질문에 두 표기를 그대로 적는다", () => {
    const verdict = judgeEmployment([
      mark("제목", "비정규직", "비정규직 직원 채용 공고"),
      mark("고용형태", "무기계약직", "무기계약직"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toBe(
      "제목은 '비정규직', 고용형태는 '무기계약직'입니다. 공고 안에서 고용형태가 서로 다르게 적혀 있습니다.",
    );
    expect(verdict.questions).toEqual(["제목은 비정규직, 고용형태는 무기계약직으로 되어 있는데, 실제 고용형태는 무엇인가요?"]);
    expect(texts(verdict)).toEqual(["비정규직 직원 채용 공고", "무기계약직"]);
  });

  it("두 게시본의 '무기계약직'과 '비정규직'도 ② 불일치다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "무기계약직", "고용형태: 무기계약직"),
      mark("두 번째 게시본 고용형태", "비정규직", "고용형태: 비정규직", { sourceName: SECOND_SOURCE }),
    ]);

    expect(verdict.code).toBe("CONFLICT");
  });

  // 아래는 11-22에 두 사람이 정한 기준이다 (그 전에는 무기계약직이 정규직·계약직·인턴과 따로 적히면 모두 ②였다).
  // 같은 모집단위·같은 시점을 설명하는 서로 다른 문장에 한한다.
  it("제목은 '정규직', 고용형태 칸은 '무기계약직'이면 ①이고 첫 줄은 더 구체적인 '무기계약직'이다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "정규직 직원 채용 공고"),
      mark("고용형태", "무기계약직", "무기계약직"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("무기계약직");
    // 이 ①이 확인하는 것은 공고에 고용형태가 '무기계약직'이라고 적혀 있다는 것까지다 (두 사람이 정함).
    expect(verdict.reason).toBe(
      "제목은 '정규직', 고용형태는 '무기계약직'입니다. 두 표기를 서로 어긋난다고 보지 않았고, 고용형태는 더 구체적으로 적힌 무기계약직입니다. 이 판정이 확인한 것은 공고에 고용형태가 무기계약직이라고 적혀 있다는 것까지입니다. 공고 안의 표기끼리 비교한 결과이고, 공식 자료와 대조한 것은 아닙니다.",
    );
    expect(verdict.questions).toEqual([]);
    expect(texts(verdict)).toEqual(["정규직 직원 채용 공고", "무기계약직"]);
  });

  it.each(["계약직", "인턴"] as const)(
    "'무기계약직'과 '%s'가 서로 다른 문장에 있으면 ②가 아니라 ④이고, 입사할 때의 형태를 묻는다",
    (other) => {
      const verdict = judgeEmployment([
        mark("제목", other, `${other} 직원 채용 공고`),
        mark("고용형태", "무기계약직", "무기계약직"),
      ]);

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.headline).toBe("입사할 때의 고용형태를 확인해야 해요");
      expect(verdict.reason).toBe(
        `제목은 '${other}', 고용형태는 '무기계약직'입니다. 처음부터 무기계약직인지, ${other}으로 일한 뒤에 무기계약직이 되는지 공고만으로 알 수 없습니다.`,
      );
      expect(verdict.questions).toEqual(["입사할 때 적용되는 고용형태는 무엇인가요?"]);
      expect(texts(verdict)).toEqual([`${other} 직원 채용 공고`, "무기계약직"]);
    },
  );

  it("'정규직'·'무기계약직'과 함께 '계약직'이 적혀 있으면, 정규직과 계약직이 어긋나므로 전과 같이 ②다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "정규직 직원 채용 공고"),
      mark("고용형태", "무기계약직", "무기계약직"),
      mark("본문", "계약직", "본 채용은 1년 계약직입니다."),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual(["제목은 정규직, 본문은 계약직으로 되어 있는데, 실제 고용형태는 무엇인가요?"]);
  });

  it("'무기계약직'·'계약직'과 함께 '비정규직'이 적혀 있으면, 무기계약직과 비정규직이 어긋나므로 ②다 (11-21에 정한 것이 먼저다)", () => {
    const verdict = judgeEmployment([
      mark("제목", "계약직", "계약직 직원 채용 공고"),
      mark("고용형태", "무기계약직", "무기계약직"),
      mark("본문", "비정규직", "고용형태 구분: 비정규직"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
  });

  it("'무기계약직'과 그 밖의 형태(공무직)는 ②로 알리지 않고 두 표기를 함께 보여 준다", () => {
    // 공공기관은 무기계약직을 '공무직'이라고도 부른다. 어긋난다고 단정하지 않는다.
    const verdict = judgeEmployment([
      mark("제목", "기타", "공무직 채용 공고"),
      mark("고용형태", "무기계약직", "무기계약직"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("이 공고에는 '무기계약직'과 '그 밖의 형태'가 함께 적혀 있습니다.");
  });

  it("'비정규직', '무기계약직', 그 밖의 형태가 서로 다른 문장에 있으면, 어긋나는 두 표기(비정규직·무기계약직)로 ②를 낸다", () => {
    const verdict = judgeEmployment([
      mark("제목", "기타", "공무직 채용 공고"),
      mark("고용형태", "비정규직", "비정규직"),
      mark("본문", "무기계약직", "채용 후 무기계약직으로 근무합니다."),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual(["고용형태는 비정규직, 본문은 무기계약직으로 되어 있는데, 실제 고용형태는 무엇인가요?"]);
  });
});

describe("판정 규칙 C: 고용형태·전환 — 전환이 없다고 적힌 공고 (실제 공고에서 찾음)", () => {
  const NO_CONVERSION = "근무형태 : 체험형인턴 (기한의 정함이 있는 기간제근로자로 정규직 전환 해당없음)";

  it("'정규직 전환 해당없음'이라고 적힌 인턴은 ①이고, 이미 답이 있는 전환 기준을 묻지 않는다", () => {
    const verdict = judgeEmployment([mark("고용형태", "인턴", NO_CONVERSION, { conversion: "없음" })]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toBe(
      "고용형태는 '인턴'입니다. 고용형태는 인턴입니다. 공고에서 표기를 찾은 곳은 이 한 곳뿐이고, 공식 자료와 대조한 것은 아닙니다. 공고에 정규직 전환은 없다고 적혀 있습니다.",
    );
    expect(verdict.questions).toEqual([]);
  });

  it("전환이 없다는 문장과 전환할 수 있다는 문장이 함께 있으면 형태는 ①로 두고 어느 쪽이 맞는지 묻는다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "인턴", NO_CONVERSION, { conversion: "없음" }),
      mark("본문", "표기없음", "우수 인턴은 정규직 전환 가능", { conversion: "기준없음" }),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain(" 정규직 전환에 대해서는 문장마다 다르게 적혀 있습니다(근거 부족).");
    expect(verdict.questions).toEqual([
      "공고에 정규직 전환이 없다는 문장과 전환할 수 있다는 문장이 함께 있는데, 어느 쪽이 맞나요?",
    ]);
    expect(texts(verdict)).toEqual([NO_CONVERSION, "우수 인턴은 정규직 전환 가능"]);
  });

  it("전환이 없다는 문장과 전환 기준이 적힌 문장이 함께 있어도 어느 쪽이 맞는지 묻는다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "인턴", NO_CONVERSION, { conversion: "없음" }),
      mark("본문", "표기없음", "근무 평가 80점 이상이면 6개월 뒤 정규직 전환", { conversion: "기준있음" }),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("문장마다 다르게 적혀 있습니다(근거 부족).");
    expect(verdict.questions).toHaveLength(1);
  });
});

describe("판정 규칙 C: 고용형태·전환 — 첫 줄", () => {
  it("정규직만 적힌 ①의 첫 줄은 '정규직'이다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "회계 담당자 정규직 채용"),
      mark("고용형태", "정규직", "고용형태: 정규직"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("정규직");
  });

  it("인턴과 계약직이 함께 적히고 전환이 없으면 첫 줄은 '인턴·계약직 · 정규직 전환 없음'이다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "인턴", "고용형태: 청년인턴(체험형)"),
      mark("근무분야", "계약직", "근무분야: 계약직"),
      mark("본문", "표기없음", "정규직 전환 해당없음", { conversion: "없음" }),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("인턴·계약직 · 정규직 전환 없음");
  });

  it("전환 기준 없이 전환을 말하면 첫 줄은 '계약직 · 정규직 전환 기준은 공고에 없어요'다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "계약직", "고용형태: 계약직(정규직 전환 가능)", { conversion: "기준없음" }),
    ]);

    expect(verdict.headline).toBe("계약직 · 정규직 전환 기준은 공고에 없어요");
  });

  it("전환 기준이 적혀 있으면 첫 줄은 '인턴 · 정규직 전환 기준이 적혀 있어요'다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "인턴", "고용형태: 인턴(6개월 근무 후 평가를 거쳐 정규직 전환)", { conversion: "기준있음" }),
    ]);

    expect(verdict.headline).toBe("인턴 · 정규직 전환 기준이 적혀 있어요");
  });

  it("전환이 없다는 문장과 있다는 문장이 함께 있으면 첫 줄에 전환 여부가 다르게 적혀 있다고 쓴다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "계약직", "고용형태: 계약직(정규직 전환 가능)", { conversion: "기준없음" }),
      mark("본문", "표기없음", "정규직 전환 해당없음", { conversion: "없음" }),
    ]);

    expect(verdict.headline).toBe("계약직 · 정규직 전환 여부가 다르게 적혀 있어요");
  });

  it("그 밖의 형태만 적힌 ①의 첫 줄은 '그 밖의 형태'다", () => {
    expect(judgeEmployment([mark("고용형태", "기타", "고용형태: 파견직")]).headline).toBe("그 밖의 형태");
  });

  it("②의 첫 줄은 '고용형태가 다르게 적혀 있어요'다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "회계 담당자 정규직 채용"),
      mark("고용형태", "계약직", "고용형태: 계약직"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.headline).toBe("고용형태가 다르게 적혀 있어요");
  });

  it("표기가 없는 ④의 첫 줄은 '고용형태를 확인해야 해요'다", () => {
    expect(judgeEmployment([]).headline).toBe("고용형태를 확인해야 해요");
  });

  it("한 문장에 여러 형태가 적힌 ④의 첫 줄은 함께 모집한다고 적고 지원할 자리의 형태가 없다고 쓴다", () => {
    const text = "고용형태: 정규직, 계약직";
    const verdict = judgeEmployment([
      mark("고용형태", "정규직", text),
      mark("고용형태", "계약직", text),
    ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("정규직·계약직 · 지원할 모집단위의 고용형태를 확인해야 해요");
  });

  it("목록의 마지막이 받침 없는 말이면 '를'을 붙인다", () => {
    const text = "고용형태: 정규직, 파견";
    const verdict = judgeEmployment([
      mark("고용형태", "정규직", text),
      mark("고용형태", "기타", text),
    ]);

    expect(verdict.headline).toBe("정규직·그 밖의 형태 · 지원할 모집단위의 고용형태를 확인해야 해요");
  });
});

describe("판정 규칙 C: 고용형태·전환 — '비정규직' (실제 공고 30건에서 찾음)", () => {
  // 공공기관 채용정보의 고용형태 칸에는 '비정규직'이 자주 적힌다 (30건 가운데 16건).
  // 이 말을 읽지 못해 ④가 나오거나, 같은 자리의 '기간제'와 어긋난다고 ②가 나왔다.
  it("고용형태 칸에 '비정규직'만 적혀 있으면 ①이고 비정규직이라고 적는다", () => {
    const verdict = judgeEmployment([mark("고용형태", "비정규직", "비정규직")]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("고용형태는 비정규직입니다.");
    expect(verdict.questions).toEqual([]);
  });

  it("제목은 '계약직', 고용형태 칸은 '비정규직'이면 어긋나지 않는 것으로 보고 ①이며, 두 표기를 함께 보여 준다", () => {
    const verdict = judgeEmployment([
      mark("제목", "계약직", "기간제근로자 채용 공고"),
      mark("고용형태", "비정규직", "비정규직"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("이 공고에는 '계약직'과 '비정규직'이 함께 적혀 있습니다.");
    expect(verdict.reason).toContain("서로 어긋난다고 보지 않았습니다.");
    expect(texts(verdict)).toEqual(["기간제근로자 채용 공고", "비정규직"]);
  });

  it("'인턴'과 '비정규직'도 어긋나지 않는다", () => {
    const verdict = judgeEmployment([
      mark("제목", "인턴", "청년인턴 채용"),
      mark("고용형태", "비정규직", "비정규직"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("이 공고에는 '인턴'과 '비정규직'이 함께 적혀 있습니다.");
  });

  it("인턴, 계약직, 비정규직이 서로 다른 문장에 있으면 세 표기를 함께 적는다", () => {
    const verdict = judgeEmployment([
      mark("제목", "인턴", "청년인턴 채용"),
      mark("고용형태", "비정규직", "비정규직"),
      mark("본문", "계약직", "근무분야: 계약직"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("이 공고에는 '인턴', '계약직', '비정규직'이 함께 적혀 있습니다.");
  });

  it("'정규직'과 '비정규직'은 ② 불일치다", () => {
    const verdict = judgeEmployment([
      mark("제목", "정규직", "정규직 채용 공고"),
      mark("고용형태", "비정규직", "비정규직"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual(["제목은 정규직, 고용형태는 비정규직으로 되어 있는데, 실제 고용형태는 무엇인가요?"]);
  });

  it("서로 다른 문장의 '파견'(그 밖의 형태)과 '비정규직'은 ②로 알리지 않는다", () => {
    // '그 밖의 형태'에는 파견·단시간처럼 비정규직에 드는 형태도 섞여 있다. 어긋난다고 단정하지 않는다.
    const verdict = judgeEmployment([
      mark("제목", "기타", "파견 사무보조 채용"),
      mark("고용형태", "비정규직", "비정규직"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("이 공고에는 '비정규직'과 '그 밖의 형태'가 함께 적혀 있습니다.");
  });

  it("한 문장에 '무기계약직,비정규직'이 나란히 적혀 있으면 ②가 아니라 ④다", () => {
    const verdict = judgeEmployment([
      mark("제목", "계약직", "기능직 및 기간제근로자 채용공고"),
      mark("고용형태", "무기계약직", "무기계약직,비정규직"),
      mark("고용형태", "비정규직", "무기계약직,비정규직"),
    ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("한 문장에 고용형태가 여러 가지 적혀 있습니다(무기계약직, 비정규직)");
    expect(verdict.questions).toEqual(["고용형태가 무기계약직, 비정규직으로 적혀 있는데, 제가 지원하는 자리는 어느 쪽인가요?"]);
  });

  it("한 문장에 '비정규직,청년인턴(체험형)'이 나란히 적혀 있으면 ①이 아니라 ④다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "비정규직", "비정규직,청년인턴(체험형)"),
      mark("고용형태", "인턴", "비정규직,청년인턴(체험형)"),
    ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual(["고용형태가 비정규직, 인턴으로 적혀 있는데, 제가 지원하는 자리는 어느 쪽인가요?"]);
  });
});

describe("판정 규칙 C: 고용형태·전환 — 첫 줄 ('비정규직')", () => {
  it("'비정규직'만 적힌 ①의 첫 줄은 '비정규직'이다", () => {
    expect(judgeEmployment([mark("고용형태", "비정규직", "비정규직")]).headline).toBe("비정규직");
  });

  it("'계약직'과 '비정규직'이 함께 적힌 ①의 첫 줄은 '계약직·비정규직'이다", () => {
    const verdict = judgeEmployment([
      mark("제목", "계약직", "기간제근로자 채용 공고"),
      mark("고용형태", "비정규직", "비정규직"),
    ]);

    expect(verdict.headline).toBe("계약직·비정규직");
  });

  it.each(["인턴, 정규직", "정규직 전환형 인턴, 정규직 채용"])("현재 형태는 전환 대상을 건너뛰고 원문 순서대로 보여 준다 (%s)", (text) => {
    const marks = [mark("고용형태", "정규직", text), mark("고용형태", "인턴", text)];
    const verdict = judgeEmployment(marks);
    expect(verdict.headline).toContain("인턴·정규직");
    expect(judgeEmployment(marks.reverse()).headline).toBe(verdict.headline);
  });

  it("한 문장의 '무기계약직,비정규직'은 첫 줄에도 두 형태를 그대로 보여 준다", () => {
    const verdict = judgeEmployment([
      mark("고용형태", "무기계약직", "무기계약직,비정규직"),
      mark("고용형태", "비정규직", "무기계약직,비정규직"),
    ]);

    expect(verdict.headline).toBe("무기계약직·비정규직 · 지원할 모집단위의 고용형태를 확인해야 해요");
  });
});
