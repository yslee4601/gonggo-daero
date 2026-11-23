import { describe, expect, it } from "vitest";
import { judgeEntry, type EntryMark, type EntryValue } from "./entry";

/** 공고에서 뽑은 경력 표기 하나를 만든다. */
function mark(where: string, value: EntryValue, text: string): EntryMark {
  return {
    where,
    value,
    text,
    sourceName: "공고 본문(잡코리아 게시본)",
    asOf: "2026-11-20",
  };
}

describe("판정 규칙 A: 신입 지원 가능", () => {
  it("제목은 신입, 지원자격은 경력이면 ② 불일치이고 신입도 되는지 묻는다", () => {
    const verdict = judgeEntry([
      mark("제목", "신입가능", "[판교] 회계 담당자(신입)"),
      mark("지원자격", "경력만", "경력 3년 이상"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual([
      "제목은 신입, 지원자격은 경력으로 되어 있는데, 신입도 지원할 수 있나요?",
    ]);
  });

  it("같은 칸의 같은 표기가 여러 줄이어도 이유에는 한 번만 적는다 (실제 공공기관 공고에서 '지원자격은 경력'이 여섯 번 되풀이됐다. 11-23)", () => {
    const verdict = judgeEntry([
      mark("지원자격", "신입가능", "채용구분 신입+경력"),
      mark("지원자격", "경력만", "○ 3급: 박사학위 취득 후 2년 이상 경력이 있는 자"),
      mark("지원자격", "경력만", "○ 4급: 석사학위 취득 후 2년 이상 경력이 있는 자"),
      mark("지원자격", "경력만", "○ 5급: 학사학위 취득 후 2년 이상 경력이 있는 자"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toBe("지원자격은 '신입', 지원자격은 '경력'입니다. 신입이 지원할 수 있는지가 서로 다르게 적혀 있습니다.");
    // 근거 문장은 줄이지 않는다. 뽑힌 문장을 모두 보여 준다.
    expect(verdict.evidence).toHaveLength(4);
  });

  it("경력이 먼저 나와도 질문은 뽑힌 순서대로 적는다", () => {
    const verdict = judgeEntry([
      mark("제목", "경력만", "경력직 채용"),
      mark("지원자격", "신입가능", "신입 지원 가능"),
    ]);

    expect(verdict.questions).toEqual([
      "제목은 경력, 지원자격은 신입으로 되어 있는데, 신입도 지원할 수 있나요?",
    ]);
  });

  it("표기가 모두 신입이면 ① 확인이고 질문이 없다", () => {
    const verdict = judgeEntry([
      mark("제목", "신입가능", "2027년 신입 공채"),
      mark("지원자격", "신입가능", "신입 및 경력 1년 이상"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.questions).toEqual([]);
    expect(verdict.reason).toContain("신입이 지원할 수 있습니다");
  });

  it("표기가 모두 경력이면 ① 확인이되, 이유에 신입은 대상이 아니라고 적는다", () => {
    const verdict = judgeEntry([
      mark("제목", "경력만", "경력직 채용"),
      mark("지원자격", "경력만", "경력 3년 이상"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("신입은 지원 대상이 아닙니다");
  });

  it("한쪽은 신입, 다른 쪽은 경력 무관이면 서로 맞는 것으로 보아 ① 확인이다", () => {
    const verdict = judgeEntry([
      mark("제목", "신입가능", "신입 채용"),
      mark("지원자격", "무관", "경력 무관"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("신입이 지원할 수 있습니다");
  });

  it("경력 무관과 경력이 섞이면 ② 불일치다", () => {
    const verdict = judgeEntry([
      mark("제목", "무관", "경력 무관"),
      mark("지원자격", "경력만", "경력 5년 이상"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual([
      "제목은 경력 무관, 지원자격은 경력으로 되어 있는데, 신입도 지원할 수 있나요?",
    ]);
  });

  it("표기가 없는 칸은 빼고, 표기가 있는 칸만으로 판정한다", () => {
    const verdict = judgeEntry([
      mark("제목", "표기없음", "[판교] 회계 담당자"),
      mark("지원자격", "신입가능", "신입 지원 가능"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.evidence.map((evidence) => evidence.text)).toEqual([
      "신입 지원 가능",
    ]);
  });

  it("표기가 없는 칸은 불일치를 만들지 않는다", () => {
    const verdict = judgeEntry([
      mark("제목", "표기없음", "회계 담당자 채용"),
      mark("지원자격", "경력만", "경력 3년 이상"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("전부 표기가 없으면 ④ 근거 부족이고 신입도 되는지 묻는다", () => {
    const verdict = judgeEntry([
      mark("제목", "표기없음", "회계 담당자 채용"),
      mark("지원자격", "표기없음", "관련 학과 졸업자"),
    ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toHaveLength(1);
  });

  it("전부 표기가 없어도, 살펴본 공고 문장은 출처·기준일과 함께 근거에 싣는다", () => {
    const verdict = judgeEntry([
      mark("제목", "표기없음", "회계 담당자 채용"),
      mark("지원자격", "표기없음", "관련 학과 졸업자"),
    ]);

    expect(verdict.evidence).toEqual([
      {
        kind: "posting",
        text: "회계 담당자 채용",
        sourceName: "공고 본문(잡코리아 게시본)",
        asOf: "2026-11-20",
      },
      {
        kind: "posting",
        text: "관련 학과 졸업자",
        sourceName: "공고 본문(잡코리아 게시본)",
        asOf: "2026-11-20",
      },
    ]);
  });

  it("뽑힌 문장이 하나도 없으면 ④ 근거 부족이다", () => {
    const verdict = judgeEntry([]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence).toEqual([]);
  });

  it("두 번째 게시본의 표기가 다르면 ② 불일치다", () => {
    const verdict = judgeEntry([
      mark("제목", "신입가능", "회계 담당자(신입)"),
      mark("지원자격", "신입가능", "신입"),
      mark("두 번째 게시본 지원자격", "경력만", "경력"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual([
      "제목은 신입, 두 번째 게시본 지원자격은 경력으로 되어 있는데, 신입도 지원할 수 있나요?",
    ]);
  });

  it("근거에는 판정에 쓴 공고 문장을 원문 그대로, 출처와 기준일과 함께 싣는다", () => {
    const verdict = judgeEntry([
      {
        where: "제목",
        value: "신입가능",
        text: "[판교] 회계 담당자(신입)",
        sourceName: "공고 제목(잡코리아 게시본)",
        sourceUrl: "https://example.com/posting/1",
        asOf: "2026-11-20",
      },
      mark("지원자격", "경력만", "경력 3년 이상"),
    ]);

    expect(verdict.evidence).toEqual([
      {
        kind: "posting",
        text: "[판교] 회계 담당자(신입)",
        sourceName: "공고 제목(잡코리아 게시본)",
        sourceUrl: "https://example.com/posting/1",
        asOf: "2026-11-20",
      },
      {
        kind: "posting",
        text: "경력 3년 이상",
        sourceName: "공고 본문(잡코리아 게시본)",
        asOf: "2026-11-20",
      },
    ]);
  });

  it("조건은 entry이고, AI가 쓴 항목은 없다고 표시한다", () => {
    const verdict = judgeEntry([mark("지원자격", "신입가능", "신입")]);

    expect(verdict.condition).toBe("entry");
    expect(verdict.aiWritten).toEqual([]);
  });

  it("① 확인의 이유에는 공고 안의 표기끼리 비교했고 공식 자료와 대조한 것은 아니라고 적는다", () => {
    const verdict = judgeEntry([
      mark("제목", "신입가능", "2027년 신입 공채"),
      mark("지원자격", "무관", "경력 무관"),
    ]);

    expect(verdict.reason).toBe(
      "제목은 '신입', 지원자격은 '경력 무관'입니다. 신입이 지원할 수 있습니다. 공고 안의 표기끼리 비교한 결과이고, 공식 자료와 대조한 것은 아닙니다.",
    );
  });

  it("표기를 찾은 곳이 한 곳뿐이면 ① 확인의 이유에 그 한 곳만 봤다고 적는다", () => {
    const verdict = judgeEntry([
      mark("제목", "표기없음", "회계 담당자 채용"),
      mark("지원자격", "신입가능", "신입 지원 가능"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toBe(
      "지원자격은 '신입'입니다. 신입이 지원할 수 있습니다. 공고에서 표기를 찾은 곳은 이 한 곳뿐이고, 공식 자료와 대조한 것은 아닙니다.",
    );
  });

  it("신입이 대상이 아닌 ① 확인에도 공고 안의 표기끼리 비교한 결과라고 적는다", () => {
    const verdict = judgeEntry([
      mark("제목", "경력만", "경력직 채용"),
      mark("지원자격", "경력만", "경력 3년 이상"),
    ]);

    expect(verdict.reason).toBe(
      "제목은 '경력', 지원자격은 '경력'입니다. 신입은 지원 대상이 아닙니다. 공고 안의 표기끼리 비교한 결과이고, 공식 자료와 대조한 것은 아닙니다.",
    );
  });
});

describe("판정 규칙 A: 신입 지원 가능 — 첫 줄", () => {
  it("경력 3년 이상만 받는 공고의 첫 줄은 '경력 3년 이상 필수'다", () => {
    const verdict = judgeEntry([
      mark("제목", "경력만", "회계 담당자 경력직 채용"),
      mark("지원자격", "경력만", "지원자격: 경력 3년 이상"),
    ]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("경력 3년 이상 필수");
  });

  it.each([
    ["경력(3년이상)", "경력 3년 이상 필수"],
    ["경력: (3년 이상)", "경력 3년 이상 필수"],
    ["경력： （3년 ↑）", "경력 3년 이상 필수"],
    ["경력\t3년 ↑", "경력 3년 이상 필수"],
    ["경력(3년 이상) 우대", "경력 필수"],
    ["경력(3년 이상)(우대)", "경력 필수"],
    ["경력（3년 이상） （우대）", "경력 필수"],
    ["경력(3년 이상) (자격증 우대)", "경력 3년 이상 필수"],
    ["경력(3년 이상) 필수 및 자격증 우대", "경력 3년 이상 필수"],
    ["경력(3년 이상) 필수 그리고 경력 5년 이상 우대", "경력 3년 이상 필수"],
    ["경력(3년 이상) 및 자격증 우대", "경력 필수"],
    ["우대 경력(3년 이상)", "경력 필수"],
    ["경력(3년 이하)", "경력 필수"],
  ])("포털 표기 %s에서 필수 경력 연수만 표시한다", (text, headline) => {
    expect(judgeEntry([mark("지원자격", "경력만", text)]).headline).toBe(headline);
  });

  it.each([
    ["관련 경력 2년 이상", "경력 2년 이상 필수"],
    ["경력 5년이상", "경력 5년 이상 필수"],
    ["경력 3년 이상 (5년 이상 우대)", "경력 3년 이상 필수"],
  ])("경력만 표기 '%s'에서 연수를 읽어 첫 줄을 '%s'로 적는다", (text, headline) => {
    expect(judgeEntry([mark("지원자격", "경력만", text)]).headline).toBe(headline);
  });

  it("연수가 적히지 않은 경력만 공고의 첫 줄은 '경력 필수'다", () => {
    expect(judgeEntry([mark("제목", "경력만", "경력직 채용")]).headline).toBe("경력 필수");
  });

  it("두 표기의 연수가 서로 다르면 연수를 적지 않고 '경력 필수'다", () => {
    const verdict = judgeEntry([
      mark("제목", "경력만", "경력 2년 이상 채용"),
      mark("지원자격", "경력만", "경력 3년 이상"),
    ]);

    expect(verdict.headline).toBe("경력 필수");
  });

  it("'우대' 문장의 연수는 요건으로 읽지 않는다", () => {
    expect(judgeEntry([mark("지원자격", "경력만", "경력 3년 이상 우대")]).headline).toBe("경력 필수");
  });

  it("제목의 '창립 30년 이상'처럼 경력과 상관없는 연수는 첫 줄에 적지 않는다", () => {
    const verdict = judgeEntry([
      mark("제목", "경력만", "창립 30년 이상 중견기업 경력사원 모집"),
      mark("지원자격", "경력만", "해당 분야 경력자"),
    ]);

    expect(verdict.headline).toBe("경력 필수");
  });

  it.each([
    ["경력자 (3년 이상 선호)"],
    ["경력자, 5년 이상 가점"],
    ["경력직 (경력 10년 이상 가산점 부여)"],
    ["경력자 / 경력 3년 이상 우선"],
  ])("'선호'·'가점'·'우선'이 붙은 마디의 연수는 요건으로 읽지 않는다: %s", (text) => {
    expect(judgeEntry([mark("지원자격", "경력만", text)]).headline).toBe("경력 필수");
  });

  it.each([
    ["1.5년 이상 경력자", "경력 필수"],
    ["경력자 (경력 3년 이상) 우대", "경력 필수"],
    ["경력 3년 이상 필수 (자격증 우대)", "경력 3년 이상 필수"],
    ["관련 경력 3년 이상 또는 동종 업계 경력 2년", "경력 필수"],
    ["3년 이상 경력자", "경력 3년 이상 필수"],
    ["해당 분야 3년 이상의 경력", "경력 3년 이상 필수"],
    ["경력: 3년 이상", "경력 3년 이상 필수"],
    ["관련 분야 경력이 3년 이상인 자", "경력 3년 이상 필수"],
    ["경력 최소 3년 이상", "경력 3년 이상 필수"],
  ])("연수가 '경력'에 바로 붙어 있으면 읽는다: '%s'", (text, headline) => {
    expect(judgeEntry([mark("지원자격", "경력만", text)]).headline).toBe(headline);
  });

  it("연수가 '경력'과 떨어져 있으면 읽지 않고 '경력 필수'로 둔다", () => {
    expect(judgeEntry([mark("지원자격", "경력만", "업력 10년 이상 기업에서 일한 경력자")]).headline).toBe("경력 필수");
  });

  it("신입이나 경력 무관 표기만 있으면 첫 줄은 '경력 요건상 신입 지원 가능'이다", () => {
    const verdict = judgeEntry([
      mark("제목", "신입가능", "2027년 신입 공채"),
      mark("지원자격", "무관", "경력 무관"),
    ]);

    expect(verdict.headline).toBe("경력 요건상 신입 지원 가능");
  });

  it("신입과 경력이 섞인 ②의 첫 줄은 '신입 지원 여부가 다르게 적혀 있어요'다", () => {
    const verdict = judgeEntry([
      mark("제목", "신입가능", "[판교] 회계 담당자(신입)"),
      mark("지원자격", "경력만", "경력 3년 이상"),
    ]);

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.headline).toBe("신입 지원 여부가 다르게 적혀 있어요");
  });

  it("표기가 없는 ④의 첫 줄은 '신입 지원 여부를 확인해야 해요'다", () => {
    const verdict = judgeEntry([]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("신입 지원 여부를 확인해야 해요");
  });
});
