import { describe, expect, it } from "vitest";
import { verifyEmployment, verifyEntry, verifyLocation } from "./verify";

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

describe("원문 일치 검사 — 고용형태·전환", () => {
  // 지어낸 공고 글
  const JOB = [
    "회계 담당자 정규직 채용",
    "고용형태: 계약직(정규직 전환 가능)",
    "인턴 6개월 근무 후 평가 80점 이상이면 정규직 전환",
    "근무형태: 정직원",
    "기간제 근로자 모집",
    "우수자는 정규직전환",
    "복리후생: 4대 보험",
  ].join("\n");
  const JOB_TEXTS = { posting: JOB };
  const candidate = (where: string, text: string, value: unknown, conversion: unknown = "") => ({
    source: "posting",
    where,
    text,
    value,
    conversion,
  });

  it("원문에 있고 형태 말이 적힌 문장은 판정 재료가 된다", () => {
    const { marks, dropped } = verifyEmployment(
      [candidate("제목", "회계 담당자 정규직 채용", "정규직")],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([
      {
        where: "제목",
        text: "회계 담당자 정규직 채용",
        value: "정규직",
        sourceName: "공고 본문(붙여넣은 글)",
        asOf: AS_OF,
      },
    ]);
    expect(dropped).toEqual([]);
  });

  it("원문에 없는 지어낸 문장은 버린다", () => {
    const { marks, dropped } = verifyEmployment(
      [candidate("고용형태", "고용형태: 정규직", "정규직")],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "고용형태: 정규직", reason: "not-in-posting" }]);
  });

  it("허용 목록 밖의 값이나 위치는 버린다", () => {
    const { marks, dropped } = verifyEmployment(
      [
        candidate("고용형태", "기간제 근로자 모집", "임시직"),
        candidate("지원자격", "기간제 근로자 모집", "계약직"),
        candidate("고용형태", "기간제 근로자 모집", "계약직", "아마도"),
        candidate("고용형태", "기간제 근로자 모집", "계약직", 3),
      ],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped.map((item) => item.reason)).toEqual(["bad-value", "bad-value", "bad-value", "bad-value"]);
  });

  it("'정직원'은 정규직, '기간제'는 계약직 말로 본다", () => {
    const { marks } = verifyEmployment(
      [
        candidate("고용형태", "근무형태: 정직원", "정규직"),
        candidate("본문", "기간제 근로자 모집", "계약직"),
      ],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks.map((mark) => mark.value)).toEqual(["정규직", "계약직"]);
  });

  it("문장에 형태 말이 없는데 그 형태라고 하면 후보를 버린다", () => {
    const { marks, dropped } = verifyEmployment(
      [
        candidate("본문", "기간제 근로자 모집", "인턴"),
        candidate("고용형태", "근무형태: 정직원", "계약직"),
        candidate("고용형태", "고용형태: 계약직(정규직 전환 가능)", "인턴", "기준없음"),
      ],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped).toEqual([
      { text: "기간제 근로자 모집", reason: "value-not-in-text", field: "value" },
      { text: "근무형태: 정직원", reason: "value-not-in-text", field: "value" },
      { text: "고용형태: 계약직(정규직 전환 가능)", reason: "value-not-in-text", field: "value" },
    ]);
  });

  it("'정규직 전환'의 정규직만 있는 문장을 정규직이라고 하면 버린다", () => {
    const { marks, dropped } = verifyEmployment(
      [
        candidate("고용형태", "고용형태: 계약직(정규직 전환 가능)", "정규직", "기준없음"),
        candidate("본문", "우수자는 정규직전환", "정규직", "기준없음"),
      ],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks).toEqual([]);
    expect(dropped.map((item) => [item.reason, item.field])).toEqual([
      ["value-not-in-text", "value"],
      ["value-not-in-text", "value"],
    ]);
  });

  it("'정규직 전환' 밖에도 정규직이 적혀 있으면 정규직으로 받는다", () => {
    const posting = "정규직 채용이며 수습 후 정규직 전환";
    const { marks } = verifyEmployment(
      [candidate("본문", posting, "정규직", "기준없음")],
      { posting },
      AS_OF,
    );

    expect(marks.map((mark) => mark.value)).toEqual(["정규직"]);
  });

  it("'표기없음'은 형태 말을 찾지 않는다", () => {
    const { marks } = verifyEmployment(
      [candidate("본문", "우수자는 정규직전환", "표기없음", "기준없음")],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks.map((mark) => mark.value)).toEqual(["표기없음"]);
  });

  it("전환 문장의 기준 표시는 그대로 둔다", () => {
    const { marks } = verifyEmployment(
      [
        candidate("고용형태", "고용형태: 계약직(정규직 전환 가능)", "계약직", "기준없음"),
        candidate("본문", "인턴 6개월 근무 후 평가 80점 이상이면 정규직 전환", "인턴", "기준있음"),
      ],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks.map((mark) => mark.conversion)).toEqual(["기준없음", "기준있음"]);
  });

  it("빈 전환 값은 없는 것으로 본다", () => {
    const { marks } = verifyEmployment(
      [candidate("제목", "회계 담당자 정규직 채용", "정규직", "")],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks[0]).not.toHaveProperty("conversion");
  });

  it("문장에 '전환'이 없는데 전환을 말한다고 하면 전환 값만 지우고 문장은 남긴다", () => {
    const { marks, dropped } = verifyEmployment(
      [candidate("본문", "기간제 근로자 모집", "계약직", "기준없음")],
      JOB_TEXTS,
      AS_OF,
    );

    expect(marks).toHaveLength(1);
    expect(marks[0].value).toBe("계약직");
    expect(marks[0]).not.toHaveProperty("conversion");
    expect(dropped).toEqual([{ text: "기간제 근로자 모집", reason: "value-not-in-text", field: "conversion" }]);
  });

  it("두 번째 게시본에서 뽑은 문장은 '두 번째 게시본'을 붙인다", () => {
    const { marks } = verifyEmployment(
      [{ source: "comparison", where: "고용형태", text: "근무형태: 인턴", value: "인턴", conversion: "" }],
      { posting: JOB, comparison: "근무형태: 인턴" },
      AS_OF,
    );

    expect(marks[0].where).toBe("두 번째 게시본 고용형태");
    expect(marks[0].sourceName).toBe("두 번째 게시본(붙여넣은 글)");
  });
});

describe("원문 일치 검사 — 다른 말 안에 든 고용형태 글자", () => {
  const texts = { posting: ["비정규직 직원 모집", "고용형태: 무기계약직", "비정규직에서 정규직으로 뽑습니다"].join("\n") };
  const candidate = (text: string, value: string) => ({ source: "posting", where: "본문", text, value, conversion: "" });

  it("'비정규직'만 적힌 문장을 정규직이라고 하면 버린다", () => {
    const { marks, dropped } = verifyEmployment([candidate("비정규직 직원 모집", "정규직")], texts, "2026-11-21");

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "비정규직 직원 모집", reason: "value-not-in-text", field: "value" }]);
  });

  it("'무기계약직'만 적힌 문장을 계약직이라고 하면 버린다", () => {
    const { marks, dropped } = verifyEmployment([candidate("고용형태: 무기계약직", "계약직")], texts, "2026-11-21");

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "고용형태: 무기계약직", reason: "value-not-in-text", field: "value" }]);
  });

  it("'무기계약직'을 기타라고 하면, 문장에 적힌 대로 무기계약직으로 받는다", () => {
    const { marks, dropped } = verifyEmployment([candidate("고용형태: 무기계약직", "기타")], texts, "2026-11-21");

    expect(marks.map((mark) => mark.value)).toEqual(["무기계약직"]);
    expect(dropped).toEqual([]);
  });

  it("'비정규직' 말고 정규직이 따로 적혀 있으면 정규직으로 받는다", () => {
    const { marks } = verifyEmployment([candidate("비정규직에서 정규직으로 뽑습니다", "정규직")], texts, "2026-11-21");

    expect(marks.map((mark) => mark.value)).toEqual(["정규직"]);
  });

  it("'비정규직'이 적힌 문장을 비정규직이라고 하면 받는다 (실제 공고 30건에서 찾음)", () => {
    const { marks, dropped } = verifyEmployment([candidate("비정규직 직원 모집", "비정규직")], texts, "2026-11-21");

    expect(marks.map((mark) => mark.value)).toEqual(["비정규직"]);
    expect(dropped).toEqual([]);
  });

  it("'비정규직'만 적힌 문장을 계약직이라고 하면 버린다", () => {
    const { marks, dropped } = verifyEmployment([candidate("비정규직 직원 모집", "계약직")], texts, "2026-11-21");

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "비정규직 직원 모집", reason: "value-not-in-text", field: "value" }]);
  });

  it("'비정규직' 말이 없는 문장을 비정규직이라고 하면 버린다", () => {
    const { marks, dropped } = verifyEmployment([candidate("고용형태: 무기계약직", "비정규직")], texts, "2026-11-21");

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "고용형태: 무기계약직", reason: "value-not-in-text", field: "value" }]);
  });
});

describe("원문 일치 검사 — '무기계약직'은 문장에 그 말이 있을 때만 (11-21 두 사람이 정함)", () => {
  const posting = [
    "사무보조 채용",
    "고용형태: 무기계약직",
    "무기 계약직 근로자를 뽑습니다",
    "공무직(무기계약직) 채용 공고",
    "고용형태: 계약직(2년 근무 후 무기계약직 전환 가능)",
    "무기계약직, 파견",
    "공무직 채용 공고",
  ].join("\n");
  const texts = { posting };
  const candidate = (text: string, value: string) => ({ source: "posting", where: "본문", text, value, conversion: "" });
  const values = (candidates: unknown[]) => verifyEmployment(candidates, texts, "2026-11-21").marks.map((mark) => mark.value);

  it.each(["고용형태: 무기계약직", "무기 계약직 근로자를 뽑습니다", "공무직(무기계약직) 채용 공고"])(
    "'%s'를 무기계약직이라고 하면 받는다",
    (text) => {
      const { marks, dropped } = verifyEmployment([candidate(text, "무기계약직")], texts, "2026-11-21");

      expect(marks.map((mark) => mark.value)).toEqual(["무기계약직"]);
      expect(dropped).toEqual([]);
    },
  );

  it("'무기계약' 말이 없는 문장을 무기계약직이라고 하면 버린다", () => {
    const { marks, dropped } = verifyEmployment([candidate("사무보조 채용", "무기계약직")], texts, "2026-11-21");

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "사무보조 채용", reason: "value-not-in-text", field: "value" }]);
  });

  it("'무기계약직 전환'의 무기계약직은 바뀐 뒤의 형태라서, 그 말뿐이면 무기계약직으로 받지 않는다", () => {
    const text = "고용형태: 계약직(2년 근무 후 무기계약직 전환 가능)";

    expect(values([candidate(text, "무기계약직")])).toEqual([]);
    expect(values([candidate(text, "계약직")])).toEqual(["계약직"]);
    // 기타라고 답해도 받지 않는다. 이 문장의 '그 밖의 형태' 말은 바뀐 뒤의 형태(무기계약직)뿐이다 (검토에서 찾음).
    expect(values([candidate(text, "기타")])).toEqual([]);
  });

  it("'공무직(무기계약직)'을 기타라고 하면 무기계약직으로 받는다 (같은 자리를 두 말로 적은 문장)", () => {
    expect(values([candidate("공무직(무기계약직) 채용 공고", "기타")])).toEqual(["무기계약직"]);
  });

  it("'공무직(무기계약직)'을 AI가 두 후보로 나눠 답해도 표기 하나(무기계약직)로 읽는다 (실제 AI 호출에서 찾음)", () => {
    const text = "공무직(무기계약직) 채용 공고";

    expect(values([candidate(text, "기타"), candidate(text, "무기계약직")])).toEqual(["무기계약직"]);
  });

  it("같은 문장을 같은 형태로 두 번 옮긴 후보는 하나만 남긴다", () => {
    const text = "고용형태: 무기계약직";

    expect(values([candidate(text, "무기계약직"), candidate(text, "무기계약직")])).toEqual(["무기계약직"]);
  });

  it.each([["기준있음", "기준없음"], ["기준없음", "기준있음"]])(
    "중복된 전환 답이 %s, %s이면 순서에 관계없이 기준을 묻는다",
    (first, second) => {
      const text = "계약직: 평가 후 정규직 전환";
      const { marks } = verifyEmployment(
        [first, second].map((conversion) => ({ source: "posting", where: "본문", text, value: "계약직", conversion })),
        { posting: text }, AS_OF,
      );
      expect(marks.map((mark) => mark.conversion)).toEqual(["기준없음"]);
    },
  );

  it.each([["계약직(정규직 전환 가능)", "기준없음"], ["정규직 전환 해당없음", "없음"]])(
    "기준이 없는 원문 '%s'에는 AI가 기준있음이라고 해도 %s을 쓴다", (text, expected) => {
      const { marks } = verifyEmployment(
        [{ source: "posting", where: "본문", text, value: "표기없음", conversion: "기준있음" }],
        { posting: text }, AS_OF,
      );
      expect(marks[0]?.conversion).toBe(expected);
    },
  );

  it("같은 문장을 전환 값만 다르게 두 번 옮겨도 표기는 하나만 남기고, 전환 값이 있는 쪽을 쓴다 (검토에서 찾음)", () => {
    const text = "고용형태: 계약직(정규직 전환 가능)";
    const { marks } = verifyEmployment(
      [
        { source: "posting", where: "고용형태", text, value: "계약직", conversion: "" },
        { source: "posting", where: "고용형태", text, value: "계약직", conversion: "기준없음" },
      ],
      { posting: text },
      "2026-11-21",
    );

    expect(marks.map((mark) => [mark.value, mark.conversion])).toEqual([["계약직", "기준없음"]]);
  });

  it("'무기계약직 전환'만 말하는 문장의 전환 값은 받지 않는다 (정규직 전환이 아니다, 검토에서 찾음)", () => {
    const text = "고용형태: 계약직(2년 근무 후 무기계약직 전환 가능)";
    const { marks, dropped } = verifyEmployment(
      [{ source: "posting", where: "고용형태", text, value: "계약직", conversion: "기준없음" }],
      { posting: text },
      "2026-11-21",
    );

    expect(marks.map((mark) => [mark.value, mark.conversion])).toEqual([["계약직", undefined]]);
    expect(dropped).toEqual([{ text, reason: "value-not-in-text", field: "conversion" }]);
  });

  it("'무기계약직 전환 후 정규직 전환 가능'처럼 정규직 전환도 말하면 전환 값을 둔다", () => {
    const text = "계약직 (2년 뒤 무기계약직 전환, 우수자는 정규직 전환 가능)";
    const { marks } = verifyEmployment(
      [{ source: "posting", where: "고용형태", text, value: "계약직", conversion: "기준없음" }],
      { posting: text },
      "2026-11-21",
    );

    expect(marks.map((mark) => [mark.value, mark.conversion])).toEqual([["계약직", "기준없음"]]);
  });

  it("같은 문장이라도 형태가 다르면 둘 다 남긴다 (목록으로 읽혀야 한다)", () => {
    const text = "무기계약직, 파견";

    expect(values([candidate(text, "무기계약직"), candidate(text, "기타"), candidate(text, "기타")])).toEqual(["무기계약직", "기타"]);
  });

  it("'무기계약직, 파견'처럼 다른 형태가 함께 적힌 문장의 기타는 그대로 둔다 (목록으로 읽히게)", () => {
    const text = "무기계약직, 파견";

    expect(values([candidate(text, "무기계약직"), candidate(text, "기타")])).toEqual(["무기계약직", "기타"]);
  });

  it("'공무직'만 적힌 문장은 그대로 기타다 ('무기계약직'이라고 적혀 있지 않다)", () => {
    expect(values([candidate("공무직 채용 공고", "기타")])).toEqual(["기타"]);
    expect(values([candidate("공무직 채용 공고", "무기계약직")])).toEqual([]);
  });
});

describe("원문 일치 검사 — '기타'는 그 밖의 형태를 가리키는 말이 있을 때만 (실제 AI 호출에서 찾음)", () => {
  // AI가 고용형태 말이 없는 제목('사무보조 채용')을 '기타'라고 답한 일이 있었다.
  const posting = [
    "사무보조 채용",
    "고용형태: 무기계약직",
    "파견 근무 (파견업체 소속)",
    "프리랜서 디자이너 모집",
    "주말 아르바이트 모집",
    "위촉직 연구원",
  ].join("\n");
  const texts = { posting };
  const candidate = (text: string) => ({ source: "posting", where: "본문", text, value: "기타", conversion: "" });

  it.each(["파견 근무 (파견업체 소속)", "프리랜서 디자이너 모집", "주말 아르바이트 모집", "위촉직 연구원"])(
    "'%s'는 기타로 받는다",
    (text) => {
      const { marks, dropped } = verifyEmployment([candidate(text)], texts, "2026-11-21");

      expect(marks.map((mark) => mark.value)).toEqual(["기타"]);
      expect(dropped).toEqual([]);
    },
  );

  it("고용형태 말이 없는 제목을 기타라고 하면 버린다", () => {
    const { marks, dropped } = verifyEmployment([candidate("사무보조 채용")], texts, "2026-11-21");

    expect(marks).toEqual([]);
    expect(dropped).toEqual([{ text: "사무보조 채용", reason: "value-not-in-text", field: "value" }]);
  });
});

describe("원문 일치 검사 — 전환이 없다고 적힌 문장 (실제 공고에서 찾음)", () => {
  const candidate = (text: string, value: unknown, conversion: unknown = "") => ({
    source: "posting",
    where: "고용형태",
    text,
    value,
    conversion,
  });
  const conversionOf = (text: string, value: string, conversion: string) =>
    verifyEmployment([candidate(text, value, conversion)], { posting: text }, AS_OF).marks[0]?.conversion;

  it("'정규직 전환 해당없음'은 AI가 '기준없음'이라고 답해도 전환 없음으로 읽는다", () => {
    const text = "□ 근무형태 : 체험형인턴 (기한의 정함이 있는 기간제근로자로 정규직 전환 해당없음)";

    expect(conversionOf(text, "인턴", "기준없음")).toBe("없음");
  });

  it("AI가 전환을 말하지 않았다고 답해도, 문장이 전환이 없다고 적었으면 전환 없음으로 읽는다", () => {
    expect(conversionOf("체험형 인턴 (정규직 전환 없음)", "인턴", "")).toBe("없음");
  });

  it.each([
    "체험형 인턴 (정규직 전환 없음)",
    "체험형 인턴으로 정규직 전환은 되지 않습니다",
    "계약직 (정규직 전환 불가)",
    "인턴: 정규직 전환 대상 아님",
    "정규직 전환형이 아닌 체험형 인턴",
    "계약직(정규직 전환 계획 없음)",
    "체험형 인턴이며 정규직 전환과 무관합니다",
    "인턴 (정규직 전환 해당 사항 없음)",
    // 조건이 아닌 '이하'·'미만'·'~에 따라'가 같은 마디에 있어도 전환 없음이다 (검토에서 찾음).
    "계약직: 계약기간 11개월 이하, 정규직 전환 없음",
    "체험형 인턴 (근무기간 5개월 미만, 정규직 전환 해당없음)",
    "계약직: 기간제법에 따라 정규직 전환 대상 아님",
    "인턴 근무기간 6개월 미만 정규직 전환 없음",
    // '전환 가능성 없음'도 전환이 없다는 말이다 (검토에서 찾음).
    "계약직(정규직 전환 가능성 없음)",
    "인턴 (정규직 전환 가능성은 없습니다)",
    // '즉시', '수시'의 시는 조건이 아니다.
    "계약직: 합격 즉시 근무, 정규직 전환 없음",
    "계약직: 수시 채용이며 정규직 전환 없음",
    "인턴은 임시 인력으로 정규직 전환 없음",
    "계약직: 반드시 정규직 전환 없음을 확인 바랍니다",
    // 도시 이름의 '시'는 조건이 아니다 (다섯 번째 검토에서 찾음).
    "체험형 인턴 (근무지 나주시, 정규직 전환 해당없음)",
    "계약직: 경기 화성시, 정규직 전환 없음",
    "인턴: 근무지: 성남시 분당구, 정규직 전환 없음",
    // 조건이 아닌 괄호는 전환 없음을 막지 않는다.
    "청년인턴(체험형) 정규직 전환 없음",
    "계약직: 정규직 전환 없음 (채용형 아님)",
  ])("'%s'는 전환 없음으로 읽는다", (text) => {
    expect(conversionOf(text, text.includes("인턴") ? "인턴" : "계약직", "기준없음")).toBe("없음");
  });

  it.each([
    ["계약직 (정규직 전환 가능, 단 평가 미달 시 전환 불가)", "기준있음"],
    ["인턴 (정규직 전환 시 결격사유 없는 자 우대)", "기준없음"],
    ["계약직: 근무지 이탈시 정규직 전환 불가", "기준없음"],
    ["계약직 (별도 심사 없이 정규직 전환)", "기준있음"],
    ["인턴 6개월 근무 후 평가 80점 이상이면 정규직 전환", "기준있음"],
    ["계약직(정규직 전환 가능)", "기준없음"],
    // 조건이 '전환' 앞에 붙은 문장은 '어떤 경우에는 전환되지 않는다'이지 '전환이 없다'가 아니다 (검토에서 찾음).
    ["인턴 근무 후 평가 70점 미만 시 정규직 전환 불가", "기준있음"],
    ["계약직 (근무평가 부적격자는 정규직 전환 불가)", "기준있음"],
    ["인턴 (수습 평가 미흡자는 정규직 전환되지 않음)", "기준있음"],
    ["계약직: 평가 결과 C등급 이하인 경우 정규직 전환 대상 아님", "기준있음"],
    ["인턴 평가에서 탈락하면 정규직 전환 없음", "기준없음"],
    // 쉼표가 조건과 '전환' 사이에 있어도 조건이 붙은 문장이다.
    ["인턴 근무 후 평가 미달 시, 정규직 전환 불가", "기준있음"],
    ["계약직: 근무평가 부적격자는 정규직 전환 불가", "기준있음"],
    // 붙여 쓴 '시'도 조건이다 (세 번째 검토에서 찾음).
    ["인턴 근무 후 평가 미달시 정규직 전환 불가", "기준있음"],
    ["인턴: 최종평가 불합격시 정규직 전환 불가", "기준있음"],
    ["계약직 (평가 70점 미만시 정규직 전환되지 않음)", "기준있음"],
    // 다른 낱말에 붙여 쓴 '시'도 조건이다 (네 번째 검토에서 찾음).
    ["인턴: 근무성적 불량시 정규직 전환 불가", "기준있음"],
    ["계약직: 부적격 판정시 정규직 전환 불가", "기준있음"],
    ["인턴 (필수 교육 미이수시 정규직 전환 불가)", "기준있음"],
    // 조건과 '전환' 사이에 괄호가 끼어도 조건이 붙은 문장이다 (CodeRabbit).
    ["계약직: 평가 미달 시(70점 미만) 정규직 전환 불가", "기준있음"],
    ["인턴: 근무평가 부적격자(하위 10%)는 정규직 전환 불가", "기준있음"],
    // 조건이 괄호 안에만 있어도, '전환' 뒤의 괄호에 있어도 조건이 붙은 문장이다 (여섯 번째 검토에서 찾음).
    ["인턴(평가 미달 시) 정규직 전환 불가", "기준있음"],
    ["계약직 (근무평가 부적격자) 정규직 전환되지 않음", "기준있음"],
    ["계약직: 정규직 전환 불가(평가 미달 시)", "기준있음"],
    ["인턴: 정규직 전환 없음 (근무성적 불량시)", "기준있음"],
    // 괄호 안에 소수점이나 날짜의 마침표가 있어도 괄호 앞의 조건을 읽는다 (일곱 번째 검토에서 찾음).
    ["고용형태: 인턴 (평가 점수 미달 시(70.5점 미만) 정규직 전환 불가)", "기준있음"],
    ["계약직: 근무평가 미흡 시(평가일 2027.3.2.) 정규직 전환 불가", "기준있음"],
    // 조건 뒤에 '등'·'제외'·'~에 한해'가 붙은 괄호 (여덟 번째 검토에서 찾음)
    ["인턴(근무평가 미흡자 등) 정규직 전환 불가", "기준있음"],
    ["계약직: 정규직 전환 불가 (단, 평가 우수자는 제외)", "기준있음"],
    ["계약직(근무평가 미흡 시에 한해) 정규직 전환 불가", "기준있음"],
    ["인턴(평가 미달자에 한하여) 정규직 전환 불가", "기준있음"],
    ["계약직: 정규직 전환 불가(평가 미흡 시에 한함)", "기준있음"],
    // 아홉 번째 검토에서 찾은 조건 말: '~자는', '못한 자는', '~면', 'C등급 이하는', '해당자는', '하위 10%는'
    ["인턴: 근무성적 불량자는 정규직 전환 불가", "기준없음"],
    ["계약직 (평가 부적합자는 정규직 전환 불가)", "기준없음"],
    ["인턴: 평가 기준을 충족하지 못한 자는 정규직 전환 불가", "기준없음"],
    ["인턴: 평가 점수가 기준에 못 미치면 정규직 전환 불가", "기준없음"],
    ["계약직: 평가 C등급 이하는 정규직 전환 불가", "기준없음"],
    ["인턴: 징계 해당자는 정규직 전환 불가", "기준없음"],
    ["계약직: 평가 하위 10%는 정규직 전환 불가", "기준없음"],
    // 가능성만 말한 문장은 전환이 없다고 적은 것이 아니다
    ["인턴: 평가 결과에 따라 정규직 전환이 불가할 수 있습니다", "기준없음"],
    ["계약직 (정규직 전환이 불가능할 수 있음)", "기준없음"],
  ])("'%s'는 전환 없음으로 바꾸지 않고 AI의 값(%s)을 둔다", (text, conversion) => {
    expect(conversionOf(text, text.includes("인턴") ? "인턴" : "계약직", conversion)).toBe(conversion);
  });

  // 알려진 한계: 전환과 상관없는 '~ 시'나 '제외'가 문장에 있으면 '전환 없음'으로 읽지 못하고 AI의 값대로 전환 기준을 묻는다.
  // 문장 어디에든 조건을 다는 말이 있으면 '전환 없음'으로 읽지 않기로 했기 때문이다 (틀린 "전환은 없다"보다 묻는 쪽을 고름).
  it.each([
    "계약직(1년, 필요시 연장) 정규직 전환 없음",
    "계약직: 정규직 전환 없음 (계약 만료 시 근로관계 종료)",
    "인턴: 정규직 전환 없음, 근무시간 주 40시간(휴게 시 제외)",
  ])("'%s'는 전환과 상관없는 조건 말이 있어 전환 없음으로 읽지 못한다 (알려진 한계)", (text) => {
    expect(conversionOf(text, text.includes("인턴") ? "인턴" : "계약직", "기준없음")).toBe("기준없음");
  });

  it("AI가 '기준있음'이라고 답한 문장은 코드가 조건 말을 찾지 못해도 전환 없음으로 덮지 않는다 (아홉 번째 검토에서 찾음)", () => {
    // 코드의 낱말 목록에 없는 조건이다. AI는 조건이 적혀 있다고 읽었다. 두 쪽이 다르면 "전환은 없다"고 하지 않는다.
    const text = "계약직: 근무 태도가 나쁜 직원 정규직 전환 불가";

    expect(conversionOf(text, "계약직", "기준있음")).toBe("기준있음");
    // AI도 기준이 없다고 읽었을 때만 전환 없음이다.
    expect(conversionOf(text, "계약직", "기준없음")).toBe("없음");
  });

  it.each(["계약직은 정규직 전환 없음", "체험형 인턴은 정규직 전환 대상이 아닙니다", "본 직무는 계약직으로 정규직 전환 없음"])(
    "'%s'처럼 형태나 직무를 주어로 한 문장은 그대로 전환 없음이다",
    (text) => {
      expect(conversionOf(text, text.includes("인턴") ? "인턴" : "계약직", "기준없음")).toBe("없음");
    },
  );

  it.each(["인턴: 서울시 강남구 근무, 정규직 전환 없음", "계약직: 성남시 분당구 사업장 근무이며 정규직 전환 없음"])(
    "'%s'의 도시 이름은 조건이 아니라서 전환 없음으로 읽는다",
    (text) => {
      expect(conversionOf(text, text.includes("인턴") ? "인턴" : "계약직", "기준없음")).toBe("없음");
    },
  );
});

describe("원문 일치 검사 — '정규직으로 전환'의 정규직 (검토에서 찾음)", () => {
  it.each(["고용형태: 계약직(6개월 후 정규직으로 전환 가능)", "인턴 수료 후 정규직으로 전환"])(
    "'%s'의 정규직은 바뀐 뒤의 형태라서, 정규직이라고 하면 버린다",
    (text) => {
      const { marks, dropped } = verifyEmployment(
        [{ source: "posting", where: "본문", text, value: "정규직", conversion: "기준없음" }],
        { posting: text },
        AS_OF,
      );

      expect(marks).toEqual([]);
      expect(dropped).toEqual([{ text, reason: "value-not-in-text", field: "value" }]);
    },
  );

  it("'정규직으로 뽑고 3개월 뒤 팀을 전환 배치'처럼 정규직과 전환이 떨어져 있으면 정규직으로 받는다", () => {
    const text = "정규직으로 뽑고 3개월 뒤 팀을 전환 배치합니다";
    const { marks } = verifyEmployment(
      [{ source: "posting", where: "본문", text, value: "정규직", conversion: "" }],
      { posting: text },
      AS_OF,
    );

    expect(marks.map((mark) => mark.value)).toEqual(["정규직"]);
  });
});

describe("원문 일치 검사 — 인턴 문장 안의 '기간제'·'계약직' (실제 공고에서 찾음)", () => {
  const verify = (text: string) =>
    verifyEmployment(
      [
        { source: "posting", where: "고용형태", text, value: "인턴", conversion: "" },
        { source: "posting", where: "고용형태", text, value: "계약직", conversion: "" },
      ],
      { posting: text },
      AS_OF,
    );

  it.each([
    "근무형태 : 체험형인턴 (기한의 정함이 있는 기간제근로자로 정규직 전환 해당없음)",
    "고용형태: 청년인턴(계약직)",
    "계약직 인턴 모집",
    "인턴 (6개월 기간제)",
  ])("'%s'의 계약직·기간제는 인턴을 설명하는 말이라, 계약직 후보는 버리고 인턴만 남긴다", (text) => {
    const { marks, dropped } = verify(text);

    expect(marks.map((mark) => mark.value)).toEqual(["인턴"]);
    expect(dropped).toEqual([{ text, reason: "value-not-in-text", field: "value" }]);
  });

  it.each([
    "고용형태: 인턴, 계약직",
    "인턴 및 계약직 채용",
    "모집 형태: 인턴/계약직",
    "고용형태: 인턴(체험형), 계약직",
    "계약직 또는 인턴",
    "고용형태: 인턴 | 계약직",
  ])("'%s'처럼 두 형태를 나란히 적은 목록은 둘 다 남긴다", (text) => {
    const { marks, dropped } = verify(text);

    expect(marks.map((mark) => mark.value)).toEqual(["인턴", "계약직"]);
    expect(dropped).toEqual([]);
  });

  it("인턴이 없는 문장의 기간제는 그대로 계약직으로 받는다", () => {
    const text = "기간제 근로자 모집";
    const { marks } = verifyEmployment(
      [{ source: "posting", where: "본문", text, value: "계약직", conversion: "" }],
      { posting: text },
      AS_OF,
    );

    expect(marks.map((mark) => mark.value)).toEqual(["계약직"]);
  });
});

describe("원문 일치 검사 — 인턴 문장을 AI가 계약직이라고만 답했을 때", () => {
  it("'청년인턴(계약직)'을 계약직이라고만 답하면, 문장에 적힌 대로 인턴으로 고쳐 받는다", () => {
    const text = "고용형태: 청년인턴(계약직)";
    const { marks, dropped } = verifyEmployment(
      [{ source: "posting", where: "고용형태", text, value: "계약직", conversion: "" }],
      { posting: text },
      AS_OF,
    );

    expect(marks.map((mark) => mark.value)).toEqual(["인턴"]);
    expect(dropped).toEqual([]);
  });
});
