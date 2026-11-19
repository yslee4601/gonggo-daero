import { describe, expect, it } from "vitest";
import type { CompanyFact } from "@/types";
import { judgeLocation, type LocationMark } from "./location";

/** 공고에서 뽑은 근무지 문장 하나. region은 문장에서 정리한 지역이다. */
function mark(
  where: string,
  text: string,
  region: Pick<LocationMark, "sido" | "sigungu" | "vague"> = {},
): LocationMark {
  return {
    where,
    text,
    sourceName: "공고 본문(잡코리아 게시본)",
    asOf: "2026-11-20",
    ...region,
  };
}

/** 사람이 확인한 공식 주소 사실 하나. 주소는 지어낸 것이다. */
function address(
  key: "hq_address" | "site_address",
  value: string,
  change: Partial<CompanyFact> = {},
): CompanyFact {
  return {
    key,
    value,
    level: "official",
    sourceName: "사업보고서",
    sourceUrl: "https://example.com/report",
    asOf: "2026-09-30",
    checkedBy: "예소",
    checkedOn: "2026-11-20",
    ...change,
  };
}

const HQ_SEONGNAM = address("hq_address", "경기도 성남시 분당구 ○○로 1");
const SITE_JINCHEON = address("site_address", "충청북도 진천군 ○○읍 ○○로 2");
const SITE_HWASEONG = address("site_address", "경기도 화성시 ○○면 ○○로 3");

describe("판정 규칙 B: 실제 근무지 — ① 확인", () => {
  it("공고 근무지가 공식 본사 주소와 같은 시·군·구면 ① 확인이고 질문이 없다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 경기 성남시 분당구", { sido: "경기", sigungu: "성남시" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.questions).toEqual([]);
    expect(verdict.reason).not.toContain("본사와 다른 사업장");
  });

  it("본사가 아닌 사업장과 같은 시·군·구면 ① 확인이고 '본사와 다른 사업장'이라고 적는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 충북 진천군 2공장", { sido: "충북", sigungu: "진천군" })],
      [HQ_SEONGNAM, SITE_JINCHEON],
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("본사와 다른 사업장");
  });

  it("① 확인의 근거에는 공고 문장과 대조한 공식 주소를 출처·기준일과 함께 싣는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 충북 진천군 2공장", { sido: "충북", sigungu: "진천군" })],
      [HQ_SEONGNAM, SITE_JINCHEON],
    );

    expect(verdict.evidence).toEqual([
      {
        kind: "posting",
        text: "근무지: 충북 진천군 2공장",
        sourceName: "공고 본문(잡코리아 게시본)",
        asOf: "2026-11-20",
      },
      {
        kind: "official",
        text: "충청북도 진천군 ○○읍 ○○로 2",
        sourceName: "사업보고서",
        sourceUrl: "https://example.com/report",
        asOf: "2026-09-30",
      },
      {
        kind: "official",
        text: "경기도 성남시 분당구 ○○로 1",
        sourceName: "사업보고서",
        sourceUrl: "https://example.com/report",
        asOf: "2026-09-30",
      },
    ]);
  });

  it("공고에 시·도가 없어도 시·군·구가 같으면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "화성시 ○○면 화성사업장", { sigungu: "화성시" })],
      [HQ_SEONGNAM, SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("'본사'라고만 적었고 확인된 사업장이 본사 한 곳뿐이면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("경기 성남시");
  });

  it("세종처럼 시·군·구가 없는 주소는 시·도가 같으면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 세종", { sido: "세종" })],
      [address("hq_address", "세종특별자치시 ○○대로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("제목의 지명(판교)이 시·군·구가 아니면 어긋난다고 보지 않고, 본문 지역으로 판정한다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[판교] 회계 담당자(신입)"),
        mark("근무지", "근무지: 경기 성남시", { sido: "경기", sigungu: "성남시" }),
      ],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("한쪽은 시·도만, 다른 쪽은 그 안의 시·군·구를 적었으면 어긋난다고 보지 않는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[경기] 생산직 채용", { sido: "경기" }),
        mark("근무지", "경기 화성시 ○○면", { sido: "경기", sigungu: "화성시" }),
      ],
      [SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });
});

describe("판정 규칙 B: 실제 근무지 — ② 불일치", () => {
  it("공고 안에서 지역 표기가 서로 다르면 ② 불일치이고 어디서 일하는지 묻는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[성남] 2027년 정기 공채", { sigungu: "성남시" }),
        mark("근무지", "근무지: 충북 진천군 2공장", { sido: "충북", sigungu: "진천군" }),
      ],
      [HQ_SEONGNAM, SITE_JINCHEON],
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.questions).toEqual([
      "제목은 성남시, 근무지는 충북 진천군으로 되어 있는데, 실제로 일하는 곳은 어디인가요?",
    ]);
  });

  it("두 번째 게시본의 지역이 다르면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("근무지", "경기 화성시", { sido: "경기", sigungu: "화성시" }),
        mark("두 번째 게시본 근무지", "경기 안양시", { sido: "경기", sigungu: "안양시" }),
      ],
      [SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((evidence) => evidence.text)).toEqual([
      "경기 화성시",
      "경기 안양시",
    ]);
  });

  it("시·도가 서로 다르면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[서울] 영업 담당", { sido: "서울" }),
        mark("근무지", "경기 성남시", { sido: "경기", sigungu: "성남시" }),
      ],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("CONFLICT");
  });
});

describe("판정 규칙 B: 실제 근무지 — ③ 비교 곤란", () => {
  it("'본사'라고만 적었고 확인된 사업장이 여러 곳이면 ③ 비교 곤란이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [HQ_SEONGNAM, SITE_JINCHEON],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.questions).toHaveLength(1);
  });

  it("'협의'라고만 적었고 확인된 사업장이 여러 곳이면 ③ 비교 곤란이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 협의 후 결정", { vague: "협의" })],
      [HQ_SEONGNAM, SITE_JINCHEON],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
  });

  it("시·도만 적었고 그 시·도에 사업장이 있으면 ③ 비교 곤란이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 경기", { sido: "경기" })],
      [HQ_SEONGNAM, SITE_HWASEONG],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.evidence.map((evidence) => evidence.kind)).toEqual([
      "posting",
      "official",
      "official",
    ]);
  });
});

describe("판정 규칙 B: 실제 근무지 — ④ 근거 부족", () => {
  it("공고에 근무지 문장이 없으면 ④ 근거 부족이고 어디서 일하는지 묻는다", () => {
    const verdict = judgeLocation([], [HQ_SEONGNAM]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toHaveLength(1);
    expect(verdict.evidence).toEqual([]);
  });

  it("회사 사실이 없으면 ④ 근거 부족이고, 공고에 적힌 근무지는 그대로 보여 준다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "화성시 ○○면 화성사업장", { sigungu: "화성시" })],
      [],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((evidence) => evidence.text)).toEqual([
      "화성시 ○○면 화성사업장",
    ]);
    expect(verdict.questions).toEqual([
      "공고에 적힌 화성시 근무지는 어떤 사업장인가요?",
    ]);
  });

  it("공고의 근무지가 확인된 공식 사업장 목록에 없으면 ④ 근거 부족이고, 대조한 주소를 함께 보여 준다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "화성시 ○○면 화성사업장", { sigungu: "화성시" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((evidence) => evidence.text)).toEqual([
      "화성시 ○○면 화성사업장",
      "경기도 성남시 분당구 ○○로 1",
    ]);
    expect(verdict.questions).toEqual([
      "공고에 적힌 화성시 근무지는 어떤 사업장인가요?",
    ]);
  });

  it("2차 출처(secondary) 주소는 ①의 근거로 쓰지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "경기 화성시", { sido: "경기", sigungu: "화성시" })],
      [address("site_address", "경기도 화성시 ○○면 ○○로 3", { level: "secondary" })],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((evidence) => evidence.kind)).toEqual(["posting"]);
  });

  it("확인자가 비어 있는 주소는 판정에 쓰지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "경기 화성시", { sido: "경기", sigungu: "화성시" })],
      [address("site_address", "경기도 화성시 ○○면 ○○로 3", { checkedBy: "", checkedOn: "" })],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((evidence) => evidence.kind)).toEqual(["posting"]);
  });

  it("주소가 아닌 사실(설립일 등)은 근무지 판정에 쓰지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "경기 성남시", { sido: "경기", sigungu: "성남시" })],
      [{ ...HQ_SEONGNAM, key: "founded_on", value: "성남시 설립 1983-09-12" }],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("공고에 시·군·구가 아닌 지명만 있으면 대조하지 못해 ④ 근거 부족이고, 그 문장은 보여 준다", () => {
    const verdict = judgeLocation(
      [mark("제목", "[판교] 회계 담당자(신입)")],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((evidence) => evidence.text)).toEqual([
      "[판교] 회계 담당자(신입)",
    ]);
  });

  it("'협의'라고만 적었고 확인된 사업장이 한 곳뿐이면 ④ 근거 부족이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 협의 후 결정", { vague: "협의" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("'본사'라고 적었는데 공식 자료에 본사 주소가 없으면 ④ 근거 부족이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [SITE_JINCHEON],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("시·도만 적었는데 그 시·도에 확인된 사업장이 없으면 ④ 근거 부족이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 부산", { sido: "부산" })],
      [HQ_SEONGNAM, SITE_JINCHEON],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("여러 시·도에 있는 구 이름(중구)을 시·도 없이 적으면 같다고 단정하지 않고, 시·도가 없어서라고 알려 준다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 중구 ○○로", { sigungu: "중구" })],
      [address("hq_address", "서울특별시 중구 ○○로 1")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시·도가 적혀 있지 않아");
    expect(verdict.questions).toEqual([
      "공고에 적힌 중구 근무지는 서울 중구에 있나요?",
    ]);
  });
});

describe("판정 규칙 B: 실제 근무지 — 공통", () => {
  it("조건은 location이고, AI가 쓴 항목은 없다고 표시한다", () => {
    const verdict = judgeLocation([], []);

    expect(verdict.condition).toBe("location");
    expect(verdict.aiWritten).toEqual([]);
  });

  it("① 확인이 아니면 언제나 부스 질문이 하나 이상 있다", () => {
    const notConfirmed = [
      judgeLocation([], []),
      judgeLocation([mark("근무지", "근무지: 본사", { vague: "본사" })], [HQ_SEONGNAM, SITE_JINCHEON]),
      judgeLocation(
        [
          mark("제목", "[성남]", { sigungu: "성남시" }),
          mark("근무지", "진천군", { sigungu: "진천군" }),
        ],
        [],
      ),
    ];

    for (const verdict of notConfirmed) {
      expect(verdict.code).not.toBe("CONFIRMED");
      expect(verdict.questions.length).toBeGreaterThan(0);
    }
  });
});
