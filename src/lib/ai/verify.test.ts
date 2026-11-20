import { describe, expect, it } from "vitest";
import { verifyEntry, verifyLocation } from "./verify";

// 공고 글은 모두 지어낸 것이고, 연락처는 이미 가려진 상태다.
const POSTING = [
  "[판교] 회계 담당자(신입)",
  "지원자격: 경력 3년 이상",
  "근무지: 경기 성남시 분당구",
  "연봉 협의",
].join("\n");

const COMPARISON = ["회계 담당자 채용", "지원자격: 신입 및 경력"].join("\n");

const TEXTS = { posting: POSTING, comparison: COMPARISON };
const AS_OF = "2026-11-20";

describe("원문 일치 검사 — 신입 지원 가능", () => {
  it("원문에 있는 문장은 판정 재료가 된다", () => {
    const { marks, dropped } = verifyEntry(
      [{ source: "posting", where: "지원자격", text: "지원자격: 경력 3년 이상", value: "경력만" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([
      {
        where: "지원자격",
        text: "지원자격: 경력 3년 이상",
        value: "경력만",
        sourceName: "공고 본문(붙여넣은 글)",
        asOf: AS_OF,
      },
    ]);
    expect(dropped).toEqual([]);
  });

  it("원문에 없는 지어낸 문장은 버리고 버린 까닭을 적는다", () => {
    const { marks, dropped } = verifyEntry(
      [{ source: "posting", where: "지원자격", text: "신입 지원 가능", value: "신입가능" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "신입 지원 가능", reason: "not-in-posting" }]);
  });

  it("한 글자만 달라도 버린다", () => {
    const { marks, dropped } = verifyEntry(
      [{ source: "posting", where: "지원자격", text: "지원자격: 경력 2년 이상", value: "경력만" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped[0].reason).toBe("not-in-posting");
  });

  it("띄어쓰기와 줄바꿈만 다르면 같은 문장으로 본다", () => {
    const { marks } = verifyEntry(
      [
        { source: "posting", where: "지원자격", text: "  지원자격:   경력 3년\t이상 ", value: "경력만" },
        { source: "posting", where: "제목", text: "(신입)\n지원자격:", value: "신입가능" },
      ],
      TEXTS,
      AS_OF,
    );

    expect(marks.map((mark) => mark.text)).toEqual(["지원자격: 경력 3년 이상", "(신입) 지원자격:"]);
  });

  it("띄어쓰기를 없애면 다른 문장으로 본다", () => {
    const { marks } = verifyEntry(
      [{ source: "posting", where: "지원자격", text: "경력3년 이상", value: "경력만" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
  });

  it("공백을 빼고 두 글자가 안 되는 문장은 버린다", () => {
    const { marks, dropped } = verifyEntry(
      [{ source: "posting", where: "제목", text: " 신 ", value: "신입가능" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped[0].reason).toBe("too-short");
  });

  it.each([
    ["값", { value: "신입우대" }],
    ["출처", { source: "jobkorea" }],
    ["위치", { where: "근무지" }],
  ])("허용 목록 밖의 %s이면 버린다", (_name, change) => {
    const { marks, dropped } = verifyEntry(
      [{ source: "posting", where: "제목", text: "회계 담당자(신입)", value: "신입가능", ...change }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "회계 담당자(신입)", reason: "bad-value" }]);
  });

  it("틀에 맞지 않는 항목은 버린다", () => {
    const { marks, dropped } = verifyEntry(
      [null, "신입", { source: "posting", where: "제목", value: "신입가능" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped.map((item) => item.reason)).toEqual(["bad-shape", "bad-shape", "bad-shape"]);
  });

  it("두 번째 게시본에서 뽑았다는 문장은 두 번째 게시본에서만 찾는다", () => {
    const { marks, dropped } = verifyEntry(
      [
        // 공고 본문에만 있는 문장을 두 번째 게시본에서 뽑았다고 한 경우
        { source: "comparison", where: "지원자격", text: "경력 3년 이상", value: "경력만" },
        { source: "comparison", where: "지원자격", text: "지원자격: 신입 및 경력", value: "신입가능" },
      ],
      TEXTS,
      AS_OF,
    );

    expect(dropped).toEqual([{ text: "경력 3년 이상", reason: "not-in-posting" }]);
    expect(marks).toEqual([
      {
        where: "두 번째 게시본 지원자격",
        text: "지원자격: 신입 및 경력",
        value: "신입가능",
        sourceName: "두 번째 게시본(붙여넣은 글)",
        asOf: AS_OF,
      },
    ]);
  });

  it("공고 본문에서 뽑았다는 문장은 두 번째 게시본에서 찾지 않는다", () => {
    const { marks } = verifyEntry(
      [{ source: "posting", where: "지원자격", text: "지원자격: 신입 및 경력", value: "신입가능" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
  });

  it("두 번째 게시본이 없는데 거기서 뽑았다고 하면 버린다", () => {
    const { marks, dropped } = verifyEntry(
      [{ source: "comparison", where: "제목", text: "회계 담당자", value: "표기없음" }],
      { posting: POSTING },
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped[0].reason).toBe("not-in-posting");
  });
});

describe("원문 일치 검사 — 실제 근무지", () => {
  it("문장에 적힌 시·도와 시·군·구는 그대로 둔다", () => {
    const { marks, dropped } = verifyLocation(
      [
        {
          source: "posting",
          where: "근무지",
          text: "근무지: 경기 성남시 분당구",
          sido: "경기",
          sigungu: "성남시 분당구",
        },
      ],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([
      {
        where: "근무지",
        text: "근무지: 경기 성남시 분당구",
        sido: "경기",
        sigungu: "성남시 분당구",
        sourceName: "공고 본문(붙여넣은 글)",
        asOf: AS_OF,
      },
    ]);
    expect(dropped).toEqual([]);
  });

  it("문장에 없는 지역 값은 지우고 문장은 남긴다", () => {
    const { marks, dropped } = verifyLocation(
      [
        {
          source: "posting",
          where: "근무지",
          text: "근무지: 경기 성남시 분당구",
          sido: "경기도",
          sigungu: "성남시 수정구",
        },
      ],
      TEXTS,
      AS_OF,
    );

    expect(marks).toHaveLength(1);
    expect(marks[0].text).toBe("근무지: 경기 성남시 분당구");
    expect(marks[0].sido).toBeUndefined();
    expect(marks[0].sigungu).toBeUndefined();
    expect(dropped).toEqual([
      { text: "근무지: 경기 성남시 분당구", reason: "value-not-in-text", field: "sido" },
      { text: "근무지: 경기 성남시 분당구", reason: "value-not-in-text", field: "sigungu" },
    ]);
  });

  it("문장에 '협의'가 없는데 협의라고 하면 그 값만 지운다", () => {
    const { marks } = verifyLocation(
      [{ source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", vague: "협의" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toHaveLength(1);
    expect(marks[0].vague).toBeUndefined();
  });

  it("허용 목록 밖의 막연한 표기는 버린다", () => {
    const { marks, dropped } = verifyLocation(
      [{ source: "posting", where: "근무지", text: "연봉 협의", vague: "재택" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "연봉 협의", reason: "bad-value" }]);
  });

  it("지역 값이 글자가 아니면 버린다", () => {
    const { marks, dropped } = verifyLocation(
      [{ source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: 31 }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped[0].reason).toBe("bad-value");
  });

  it("빈 지역 값은 없는 것으로 본다", () => {
    const { marks, dropped } = verifyLocation(
      [{ source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "" }],
      TEXTS,
      AS_OF,
    );

    expect(marks[0]).not.toHaveProperty("sigungu");
    expect(dropped).toEqual([]);
  });

  it("모든 값이 빈 글자면 지역 없는 근무지 문장으로 남긴다", () => {
    const { marks, dropped } = verifyLocation(
      [{ source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "", sigungu: "", vague: "" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toHaveLength(1);
    expect(marks[0]).not.toHaveProperty("sido");
    expect(marks[0]).not.toHaveProperty("sigungu");
    expect(marks[0]).not.toHaveProperty("vague");
    expect(dropped).toEqual([]);
  });

  it("원문에 없는 근무지 문장은 버린다", () => {
    const { marks, dropped } = verifyLocation(
      [{ source: "posting", where: "근무지", text: "근무지: 서울 강남구", sido: "서울", sigungu: "강남구" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "근무지: 서울 강남구", reason: "not-in-posting" }]);
  });
});

describe("원문 일치 검사 — 광주 표기", () => {
  function sidoOf(text: string, sido: string) {
    const { marks } = verifyLocation(
      [{ source: "posting", where: "근무지", text, sido, sigungu: "", vague: "" }],
      { posting: text },
      AS_OF,
    );
    return marks[0].sido;
  }

  it("문장에 '광주광역시'가 있는데 AI가 '광주'라고 줄이면 적힌 이름 '광주광역시'로 바로잡는다", () => {
    expect(sidoOf("근무지: 광주광역시 북구", "광주")).toBe("광주광역시");
  });

  it("문장에 '광주특별시'가 있으면 '광주특별시'로 바로잡는다", () => {
    expect(sidoOf("근무지: 광주특별시 나주시", "광주")).toBe("광주특별시");
  });

  it("문장에 '전남광주통합특별시'가 있으면 가장 긴 적힌 이름을 쓴다", () => {
    expect(sidoOf("근무지: 전남광주통합특별시 나주시", "광주")).toBe("전남광주통합특별시");
  });

  it("문장에 '광주'만 있으면 '광주' 그대로 둔다", () => {
    expect(sidoOf("근무지: 광주 북구", "광주")).toBe("광주");
  });

  it("AI가 처음부터 '광주광역시'라고 답하면 그대로 둔다", () => {
    expect(sidoOf("근무지: 광주광역시 북구", "광주광역시")).toBe("광주광역시");
  });
});

describe("원문 일치 검사 — 신입 지원 가능의 위치", () => {
  it("신입 지원 가능 후보가 본문에서 왔다고 하면 허용 목록 밖이라 버린다", () => {
    const { marks, dropped } = verifyEntry(
      [{ source: "posting", where: "본문", text: "지원자격: 경력 3년 이상", value: "경력만" }],
      TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "지원자격: 경력 3년 이상", reason: "bad-value" }]);
  });
});

describe("원문 일치 검사 — 지역과 본사·협의를 한 문장에 적은 경우", () => {
  it("지역과 본사가 함께 있으면 같은 문장을 지역 표기와 '본사' 표기 둘로 나눈다", () => {
    const text = "근무지: 부산 해운대구 본사";
    const { marks, dropped } = verifyLocation(
      [{ source: "posting", where: "근무지", text, sido: "부산", sigungu: "해운대구", vague: "본사" }],
      { posting: text },
      AS_OF,
    );

    expect(dropped).toEqual([]);
    expect(marks).toEqual([
      { where: "근무지", text, sido: "부산", sigungu: "해운대구", sourceName: "공고 본문(붙여넣은 글)", asOf: AS_OF },
      { where: "근무지", text, vague: "본사", sourceName: "공고 본문(붙여넣은 글)", asOf: AS_OF },
    ]);
  });

  it("지역 값이 지워지고 '협의'만 남으면 나누지 않는다", () => {
    const text = "근무지: 협의";
    const { marks } = verifyLocation(
      [{ source: "posting", where: "근무지", text, sido: "서울", sigungu: "", vague: "협의" }],
      { posting: text },
      AS_OF,
    );

    expect(marks).toHaveLength(1);
    expect(marks[0].vague).toBe("협의");
    expect(marks[0]).not.toHaveProperty("sido");
  });
});
