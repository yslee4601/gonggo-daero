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

  it("지역과 '본사'가 함께 적혔는데 회사 사실이 없으면, 본사 주소가 없다고 단정하지 않는다", () => {
    // 회사를 고르기 전에는 회사 사실을 넘기지 않는다. 그 회사에 본사 주소가 있을 수도 있다.
    const verdict = judgeLocation(
      [
        mark("제목", "[성남] 회계 담당자", { sigungu: "성남시" }),
        mark("근무지", "근무지: 본사", { vague: "본사" }),
      ],
      [],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("대조할 회사의 확인된 본사 주소가 없어, 두 표기가 같은 곳인지 확인하지 못했습니다.");
    expect(verdict.reason).not.toContain("공식 자료에 본사 주소가 없어");
  });

  it.each([
    ["근무지: 서울 강남구 본사", { sido: "서울", sigungu: "강남구" }, "서울 강남구"],
    ["근무지: 본사(경기 성남시 분당구 판교로)", { sido: "경기", sigungu: "성남시 분당구" }, "경기 성남시 분당구"],
    ["근무지: 서울 강남구 본사(주 2회 또는 3회 출근)", { sido: "서울", sigungu: "강남구" }, "서울 강남구"],
    ["근무지: 서울 강남구 본사 (월 2일 혹은 3일 근무)", { sido: "서울", sigungu: "강남구" }, "서울 강남구"],
    ["근무지: 서울 강남구 / 상세 근무지: 서울 강남구 본사(주 2회 또는 3회 출근)", { sido: "서울", sigungu: "강남구" }, "서울 강남구"],
    ["근무지: 부산 본사", { sido: "부산" }, "부산"],
    ["근무지: 부산 본사 / 근무시간: 9시", { sido: "부산" }, "부산"],
    ["근무지: 서울특별시 본사", { sido: "서울" }, "서울"],
    ["근무지: 부산광역시 본사", { sido: "부산광역시" }, "부산"],
    ["근무지: 강원특별자치도 본사", { sido: "강원도" }, "강원"],
    ["근무지: 본사(서울특별시 강남구 테헤란로 123)", { sigungu: "강남구" }, "강남구"],
    ["근무지: 부산 / 상세 근무지: 본사（부산광역시）", { sido: "부산" }, "부산"],
    ["근무지: 서울 강남구 / 상세 근무지: 서울 강남구 본사", { sido: "서울", sigungu: "강남구" }, "서울 강남구"],
    ["근무지: 경기 수원시 / 상세 근무지: 경기도 수원특례시 본사", { sido: "경기", sigungu: "수원시" }, "경기 수원시"],
  ])("한 문장에 지역과 '본사'를 함께 적었으면('%s') 두 표기처럼 되풀이해 말하지 않는다", (text, region, place) => {
    // AI는 이 문장을 표기 하나로 옮기고(지역 + '본사'), 원문 검사가 지역 표기와 '본사' 표기 둘로 나눠 넘긴다.
    // 회사를 고르기 전의 흔한 모양이다. 이유와 질문이 "근무지는 '서울 강남구', 근무지는 '본사'입니다"처럼 어색했다 (11-23, 공개 화면에서 봄).
    const verdict = judgeLocation([mark("근무지", text, region), mark("근무지", text, { vague: "본사" })], []);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      `공고의 근무지는 '${place} 본사'입니다. 대조할 회사의 확인된 본사 주소가 없어, 본사가 ${place}에 있는지 확인하지 못했습니다.`,
    );
    expect(verdict.questions).toEqual([`공고에 적힌 본사는 ${place}에 있나요? 실제로 일하는 곳도 그곳인가요?`]);
    expect(verdict.headline).toBe(`공고의 근무지는 ${place} 본사 · 공식 주소와는 대조하지 못했어요`);
    expect(verdict.evidence).toHaveLength(1);
  });

  it.each([
    ["근무지: 서울 강남구 본사(주 2회 또는 3회 출근) 혹은 부산 지점"],
    ["근무지: 서울 강남구 본사(주 2회 출근 또는 부산 지점 근무)"],
    ["근무지: 본사 또는 서울 강남구 물류센터"],
    ["근무지: 서울 강남구 지점 또는 본사"],
    ["근무지: 서울 강남구 물류센터, 본사"],
    ["근무지: 서울 강남구 본사 또는 부산 물류센터"],
    ["근무지: 서울 강남구 / 본사(서울 강남구 또는 송파구)"],
    ["근무지: 서울 강남구 지점 / 상세 근무지: 본사(서울 강남구 아님)"],
  ])("한 문장이어도 지역과 '본사'를 따로 적었으면('%s') 하나로 묶어 말하지 않는다 (#43 검토)", (text) => {
    // '서울 강남구 본사'라고 말하면 공고에 없는 말(본사가 강남구에 있다)을 공고에 있는 것처럼 보여 주게 된다.
    const verdict = judgeLocation(
      [mark("근무지", text, { sido: "서울", sigungu: "강남구" }), mark("근무지", text, { vague: "본사" })],
      [],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("두 표기가 같은 곳인지 확인하지 못했습니다.");
    expect(verdict.reason).not.toContain("서울 강남구 본사");
    expect(verdict.questions).toEqual(["근무지는 서울 강남구, 근무지는 본사로 되어 있는데, 실제로 일하는 곳은 어디인가요?"]);
    expect(verdict.headline).toBe("근무지를 확인해야 해요");
  });

  it("두 게시본에 같은 문장이 있으면 근거를 둘 다 보여 준다 (출처가 다른 근거를 하나로 줄이지 않는다)", () => {
    const text = "근무지: 서울 강남구 본사";
    const verdict = judgeLocation(
      [
        mark("근무지", text, { sido: "서울", sigungu: "강남구" }),
        { ...mark("근무지", text, { vague: "본사" }), sourceName: "두 번째 게시본(사람인 게시본)" },
      ],
      [],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence).toHaveLength(2);
  });

  it("한 문장의 '지역 + 본사'라도 공식 자료의 본사 주소를 읽지 못했으면 그 사실을 말한다", () => {
    const text = "근무지: 서울 강남구 본사";
    const verdict = judgeLocation(
      [mark("근무지", text, { sido: "서울", sigungu: "강남구" }), mark("근무지", text, { vague: "본사" })],
      [address("hq_address", "주소 미상")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      "공고의 근무지는 '서울 강남구 본사'입니다. 공식 자료의 본사 주소에서 시·도와 시·군·구를 읽지 못해, 본사가 서울 강남구에 있는지 확인하지 못했습니다.",
    );
  });

  it("서로 다른 문장의 지역과 '본사'는 전과 같이 두 표기를 나란히 말한다", () => {
    const verdict = judgeLocation(
      [mark("제목", "[성남] 회계 담당자", { sigungu: "성남시" }), mark("근무지", "근무지: 본사", { vague: "본사" })],
      [],
    );

    expect(verdict.reason).toBe(
      "제목은 '성남시', 근무지는 '본사'입니다. 대조할 회사의 확인된 본사 주소가 없어, 두 표기가 같은 곳인지 확인하지 못했습니다.",
    );
    expect(verdict.questions).toEqual(["제목은 성남시, 근무지는 본사로 되어 있는데, 실제로 일하는 곳은 어디인가요?"]);
    expect(verdict.headline).toBe("근무지를 확인해야 해요");
  });

  it("회사 사실이 없을 때의 이유는 '이 회사의'라고 단정하지 않는다 (회사를 아직 고르지 않았을 수 있다)", () => {
    const verdict = judgeLocation([mark("근무지", "근무지: 대구 달서구", { sido: "대구", sigungu: "달서구" })], []);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe("미리 검증한 회사 주소와 대조하지 못해 공고에 적힌 근무지만 표시했어요.");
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

describe("판정 규칙 B: 2026년에 바뀐 행정구역", () => {
  it("전남광주통합특별시의 시를 공고와 공식 주소가 똑같이 적었으면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [
        mark("근무지", "전남광주통합특별시 나주시", {
          sido: "전남광주통합특별시",
          sigungu: "나주시",
        }),
      ],
      [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("공고는 옛 이름(전라남도), 공식 주소는 새 이름(전남광주통합특별시)이어도 시가 같으면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "전남 나주시 ○○동", { sido: "전남", sigungu: "나주시" })],
      [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("약칭 '광주특별시'로 적어도 정식 이름과 같은 시·도로 본다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "광주특별시 광산구", { sido: "광주특별시", sigungu: "광산구" })],
      [address("hq_address", "전남광주통합특별시 광산구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("'광주'까지만 적은 공고는 통합특별시 전체를 뜻할 수도 있어 ①도 ④(목록에 없음)도 아닌 ③ 비교 곤란이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 광주", { sido: "광주" })],
      [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
  });

  it("'광주광역시'까지만 적은 공고는 통합특별시의 시(옛 전남 땅)에 있는 사업장을 목록에서 찾지 못한다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 광주광역시", { sido: "광주광역시" })],
      [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it.each([
    ["새 표기", { sido: "전남광주통합특별시", sigungu: "나주시" }, "전남광주통합특별시 나주시"],
    ["옛 표기", { sido: "전라남도", sigungu: "나주시" }, "전남 나주시"],
  ])(
    "제목은 '광주'뿐이고 근무지는 나주시면(%s) ②로 단정하지 않고 ④로 두며, 무엇이 확인됐고 무엇을 확인해야 하는지 알린다",
    (_name, region, label) => {
      const verdict = judgeLocation(
        [
          mark("제목", "[광주] 생산직", { sido: "광주" }),
          mark("근무지", `${region.sido} 나주시 ○○로`, region),
        ],
        [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(
        `근무지 표기(${label})는 공식 주소와 같은 시·군·구입니다. 제목의 '광주'가 전남광주통합특별시를 뜻하는지는 확인이 필요합니다.`,
      );
      expect(verdict.questions).toEqual([
        `제목은 광주, 근무지는 ${label}로 되어 있는데, 실제로 일하는 곳은 어디인가요?`,
      ]);
      expect(verdict.evidence.map((evidence) => evidence.kind)).toEqual([
        "posting",
        "posting",
        "official",
      ]);
    },
  );

  it("제목은 '광주특별시', 근무지는 나주시고 공식 주소도 나주시면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[광주특별시] 생산직", { sido: "광주특별시" }),
        mark("근무지", "전남 나주시 ○○로", { sido: "전남", sigungu: "나주시" }),
      ],
      [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("제목은 '광주', 근무지는 광주광역시의 구면 ① 확인이다 (어느 쪽으로 읽어도 그 안에 있다)", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[광주] 생산직", { sido: "광주" }),
        mark("근무지", "광주광역시 광산구 ○○로", { sido: "광주광역시", sigungu: "광산구" }),
      ],
      [address("hq_address", "광주광역시 광산구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("제목은 '광주', 근무지는 '본사'인데 공식 본사가 나주시면 ①을 내지 않는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[광주] 생산직", { sido: "광주" }),
        mark("근무지", "근무지: 본사", { vague: "본사" }),
      ],
      [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("'광주특별시'까지만 적은 공고는 통합특별시 어디인지 알 수 없어 ③ 비교 곤란이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 광주특별시", { sido: "광주특별시" })],
      [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
  });

  it.each([
    ["새 표기", { sido: "전남광주통합특별시", sigungu: "나주시" }],
    ["옛 표기", { sido: "전라남도", sigungu: "나주시" }],
  ])(
    "제목은 옛 광주광역시, 근무지는 나주시면 근무지를 어떻게 적었든(%s) ② 불일치다",
    (_name, region) => {
      const verdict = judgeLocation(
        [
          mark("제목", "[광주광역시] 생산직", { sido: "광주광역시" }),
          mark("근무지", `${region.sido} 나주시 ○○로`, region),
        ],
        [address("hq_address", "전남광주통합특별시 나주시 ○○로 1")],
      );

      expect(verdict.code).toBe("CONFLICT");
    },
  );

  it("제목은 옛 전라남도, 근무지는 통합특별시의 구(옛 광주 땅)면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[전남] 생산직", { sido: "전남" }),
        mark("근무지", "광주특별시 광산구 ○○로", { sido: "광주특별시", sigungu: "광산구" }),
      ],
      [address("hq_address", "전남광주통합특별시 광산구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("통합특별시 이름은 이유에 정식 이름으로 적는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "광주특별시 광산구", { sido: "광주특별시", sigungu: "광산구" })],
      [address("hq_address", "전남광주통합특별시 광산구 ○○로 1")],
    );

    expect(verdict.reason).toContain("공고의 근무지(전남광주통합특별시 광산구)");
  });

  it("공고 안에 옛 광주광역시와 옛 전라남도가 함께 있으면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[광주] 생산직", { sido: "광주광역시" }),
        mark("근무지", "전남 나주시", { sido: "전라남도", sigungu: "나주시" }),
      ],
      [],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("인천의 옛 구 이름(서구)과 새 구 이름(검단구)은 같은 곳이라고 단정하지 않고, 이름이 바뀌었을 수 있다고 알린다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "인천 서구 ○○로", { sido: "인천", sigungu: "서구" })],
      [address("hq_address", "인천광역시 검단구 ○○로 1")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("행정구역");
    expect(verdict.questions).toEqual([
      "공고에 적힌 인천 서구 근무지는 공식 주소의 인천 검단구와 같은 곳인가요?",
    ]);
  });

  it("공고는 새 구 이름(서해구), 공식 주소는 옛 구 이름(서구)이어도 같은 곳이라고 단정하지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "인천 서해구 ○○로", { sido: "인천", sigungu: "서해구" })],
      [address("hq_address", "인천광역시 서구 ○○로 1", { asOf: "2026-03-31" })],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual([
      "공고에 적힌 인천 서해구 근무지는 공식 주소의 인천 서구와 같은 곳인가요?",
    ]);
  });

  it("공고 안에 인천의 옛 구 이름과 새 구 이름이 함께 있어도 ② 불일치로 단정하지 않는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[인천 서구] 물류", { sido: "인천", sigungu: "서구" }),
        mark("근무지", "인천 검단구 ○○로", { sido: "인천", sigungu: "검단구" }),
      ],
      [],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });
});

describe("판정 규칙 B: 시와 구가 나뉘어 적힌 공고", () => {
  it("제목은 시, 본문은 구만 적었고 공식 주소가 그 시의 그 구면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "경기도 화성시", { sido: "경기도", sigungu: "화성시" }),
        mark("근무지", "동탄구", { sigungu: "동탄구" }),
      ],
      [address("hq_address", "경기도 화성시 동탄구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("시와, 그 시에 속하는지 알 수 없는 구가 함께 있으면 ②로 단정하지 않고 두 표기를 그대로 묻는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성] 생산직", { sigungu: "화성시" }),
        mark("근무지", "분당구 ○○로", { sigungu: "분당구" }),
      ],
      [],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual([
      "제목은 화성시, 근무지는 분당구로 되어 있는데, 실제로 일하는 곳은 어디인가요?",
    ]);
  });

  it("시·도와 구를 따로 적었을 때 둘을 합친 지명을 만들어 내지 않고 두 표기를 그대로 묻는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[경기] 물류", { sido: "경기도" }),
        mark("근무지", "부산진구 ○○로", { sigungu: "부산진구" }),
      ],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).not.toContain("경기 부산진구");
    expect(verdict.questions).toEqual([
      "제목은 경기, 근무지는 부산진구로 되어 있는데, 실제로 일하는 곳은 어디인가요?",
    ]);
  });

  it("공식 주소로 보아 두 표기가 서로 다른 시·도를 가리키면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[경기] 물류", { sido: "경기도" }),
        mark("근무지", "부산진구 ○○로", { sigungu: "부산진구" }),
      ],
      [address("hq_address", "부산광역시 부산진구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((evidence) => evidence.kind)).toEqual([
      "posting",
      "posting",
      "official",
    ]);
  });

  it("같은 곳을 가리키는 문장이 여럿이면 시·도까지 적은 문장으로 근무지를 적는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성] 생산직", { sigungu: "화성시" }),
        mark("근무지", "경기 화성시 ○○면", { sido: "경기", sigungu: "화성시" }),
      ],
      [SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 근무지(경기 화성시)");
  });

  it("같은 시 안에서 구만 다른 공식 주소는 같은 시·군·구로 본다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "성남시 분당구", { sigungu: "성남시 분당구" })],
      [address("hq_address", "경기도 성남시 수정구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("군과 구가 함께 있으면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[진천]", { sigungu: "진천군" }),
        mark("근무지", "강남구 ○○로", { sigungu: "강남구" }),
      ],
      [],
    );

    expect(verdict.code).toBe("CONFLICT");
  });
});

describe("판정 규칙 B: 불완전하거나 겹치는 공식 주소", () => {
  it("공식 주소에 시·도만 있으면, 공고도 그 시·도만 적었어도 ①을 내지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 경기도", { sido: "경기도" })],
      [address("site_address", "경기도")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("공식 주소에서 시·도와 시·군·구를 읽지 못해");
  });

  it("시·도로 시작하지 않는 공식 주소는 쓰지 않는다 (공고의 시·도와 맞는지 확인할 수 없어서)", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[부산] 생산직", { sido: "부산" }),
        mark("근무지", "화성시 ○○면", { sigungu: "화성시" }),
      ],
      [address("site_address", "화성시 ○○면 ○○로 3")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("'본사'라고만 적었는데 공식 본사 주소에 시·도만 있으면 ①을 내지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [address("hq_address", "경기도")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("읽지 못한 본사 주소가 있으면 '본사 주소가 없다'고 하지 않고 읽지 못했다고 적는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [address("hq_address", "대한민국 서울특별시 강남구 ○○로 1"), SITE_HWASEONG],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("본사 주소에서 시·도와 시·군·구를 읽지 못했습니다");
  });

  it("공식 주소에 시·도만 있으면, 시·군·구를 적은 공고와 같은 곳이라고 하지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "경기 화성시", { sido: "경기", sigungu: "화성시" })],
      [address("site_address", "경기도")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("제주시를 공고와 공식 주소가 똑같이 적었으면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [
        mark("근무지", "제주특별자치도 제주시", {
          sido: "제주특별자치도",
          sigungu: "제주시",
        }),
      ],
      [address("hq_address", "제주특별자치도 제주시 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("같은 주소가 본사와 사업장으로 두 번 들어 있으면 한 곳으로 센다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [
        HQ_SEONGNAM,
        address("site_address", "경기도 성남시 분당구 ○○로 1", {
          sourceName: "회사 홈페이지",
        }),
      ],
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).not.toContain("2곳");
  });

  it("서로 다른 출처가 같은 주소를 주면 한 곳으로 세되, 근거에는 두 출처를 모두 싣는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [
        HQ_SEONGNAM,
        address("hq_address", "경기도 성남시 분당구 ○○로 1", {
          sourceName: "회사 홈페이지",
        }),
      ],
    );

    expect(verdict.evidence.map((evidence) => evidence.sourceName)).toEqual([
      "공고 본문(잡코리아 게시본)",
      "사업보고서",
      "회사 홈페이지",
    ]);
  });

  it("시·도 표기와 띄어쓰기만 다른 같은 주소는 한 곳으로 센다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [HQ_SEONGNAM, address("site_address", "경기  성남시 분당구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it.each([
    ["번지 앞 띄어쓰기", "경기도 성남시 분당구 ○○로1"],
    ["앞에 붙은 우편번호", "(13494) 경기도 성남시 분당구 ○○로 1"],
    ["괄호 없이 앞에 붙은 우편번호", "13494 경기도 성남시 분당구 ○○로 1"],
    ["뒤에 괄호로 붙은 동 이름", "경기도 성남시 분당구 ○○로 1 (삼평동)"],
    ["붙여 쓴 시와 구", "경기도 성남시분당구 ○○로 1"],
    ["붙여 쓴 시·도와 시", "경기도성남시 분당구 ○○로 1"],
  ])("%s만 다른 같은 주소는 한 곳으로 센다", (_name, sameAddress) => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [HQ_SEONGNAM, address("site_address", sameAddress)],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("옛 시·도 이름과 새 시·도 이름으로 적힌 같은 주소는 한 곳으로 센다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [
        address("hq_address", "전라남도 나주시 ○○로 55", { asOf: "2026-03-31" }),
        address("site_address", "전남광주통합특별시 나주시 ○○로 55"),
      ],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it.each([
    ["괄호 안에", "(3층)", "(4층)"],
    ["괄호 없이", "3층", "4층"],
  ])("%s 적힌 층이 다르면 다른 주소로 센다", (_name, hqFloor, siteFloor) => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [
        address("hq_address", `경기도 성남시 분당구 ○○로 1 ${hqFloor}`),
        address("site_address", `경기도 성남시 분당구 ○○로 1 ${siteFloor}`),
      ],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
  });

  it("같은 층을 한쪽은 괄호 안에, 한쪽은 괄호 없이 적었으면 같은 주소로 센다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [
        address("hq_address", "경기도 성남시 분당구 ○○로 1 (3층)"),
        address("site_address", "경기도 성남시 분당구 ○○로 1 3층"),
      ],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("괄호 안의 동 이름에 '호'가 들어 있어도 같은 주소로 센다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [
        address("hq_address", "경기도 안양시 동안구 ○○로 1"),
        address("site_address", "경기도 안양시 동안구 ○○로 1 (호계동)"),
      ],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("같은 시·군·구에 있어도 주소가 다르면 두 곳으로 센다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [HQ_SEONGNAM, address("site_address", "경기도 성남시 분당구 ○○로 99")],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
  });
});

describe("판정 규칙 B: 지역 표기와 '본사'·'협의'가 함께 적힌 공고", () => {
  it("제목은 지역, 근무지는 '본사'인데 공식 본사가 다른 시·군·구에 있으면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성] 생산직 채용", { sigungu: "화성시" }),
        mark("근무지", "근무지: 본사", { vague: "본사" }),
      ],
      [HQ_SEONGNAM, SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("공식 자료의 본사 주소(경기 성남시 분당구)");
    expect(verdict.reason).not.toContain("본사와 다른 사업장");
    expect(verdict.questions).toEqual([
      "제목은 화성시, 근무지는 본사로 되어 있는데, 실제로 일하는 곳은 어디인가요?",
    ]);
    expect(verdict.evidence.map((evidence) => evidence.kind)).toEqual([
      "posting",
      "posting",
      "official",
    ]);
  });

  it("제목의 지역이 공식 본사와 같은 시·군·구면 '본사' 문장과 어긋나지 않아 ① 확인이고, 두 문장을 모두 근거에 싣는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[성남] 회계 담당", { sigungu: "성남시" }),
        mark("근무지", "근무지: 본사", { vague: "본사" }),
      ],
      [HQ_SEONGNAM, SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.evidence.map((evidence) => evidence.text)).toEqual([
      "[성남] 회계 담당",
      "근무지: 본사",
      "경기도 성남시 분당구 ○○로 1",
    ]);
  });

  it("지역 표기와 '본사'가 함께 있는데 공식 자료에 본사 주소가 없으면 ①을 내지 않고 묻는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성] 생산직 채용", { sigungu: "화성시" }),
        mark("근무지", "근무지: 본사", { vague: "본사" }),
      ],
      [SITE_HWASEONG],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual([
      "제목은 화성시, 근무지는 본사로 되어 있는데, 실제로 일하는 곳은 어디인가요?",
    ]);
  });

  it("지역 표기와 '협의'가 함께 있으면 ①을 내지 않고 실제 근무지를 묻는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[성남] 회계 담당", { sigungu: "성남시" }),
        mark("근무지", "근무지: 협의 후 결정", { vague: "협의" }),
      ],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual([
      "제목은 성남시, 근무지는 협의로 되어 있는데, 실제로 일하는 곳은 어디인가요?",
    ]);
  });

  it("시·도와 '본사'만 적었고 확인된 사업장이 본사 한 곳뿐이면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[경기] 회계", { sido: "경기" }),
        mark("근무지", "근무지: 본사", { vague: "본사" }),
      ],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("시·도와 '본사'가 함께 있는데 공식 본사가 다른 시·도에 있으면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[부산] 회계", { sido: "부산" }),
        mark("근무지", "근무지: 본사", { vague: "본사" }),
      ],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it.each([
    ["본사 먼저", ["본사", "협의"] as const],
    ["협의 먼저", ["협의", "본사"] as const],
  ])("'본사'와 '협의'가 함께 있으면 적힌 순서(%s)와 상관없이 ④ 근거 부족이다", (_name, order) => {
    const verdict = judgeLocation(
      order.map((vague) => mark("근무지", `근무지: ${vague}`, { vague })),
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("'본사'와 '협의'");
  });
});

describe("판정 규칙 B: 넘겨받은 값을 읽지 못한 문장", () => {
  it("시·군·구 값을 읽지 못한 문장이 있으면 그 문장을 빼고 판정하지 않고 ④ 근거 부족이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성] 생산직 채용", { sigungu: "화성시" }),
        mark("근무지", "근무지: 경기 성남", { sido: "경기", sigungu: "성남" }),
      ],
      [SITE_HWASEONG],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("읽지 못한");
    expect(verdict.evidence.map((evidence) => evidence.text)).toEqual([
      "[화성] 생산직 채용",
      "근무지: 경기 성남",
    ]);
  });

  it("모르는 시·도 이름이 넘어오면 ①을 내지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "판교 성남시", { sido: "판교", sigungu: "성남시" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("'성남시 또는 화성시'처럼 여러 곳을 함께 적은 값으로는 ①을 내지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 성남시 또는 화성시", { sigungu: "성남시 또는 화성시" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("'성남시 아니면 화성'처럼 시·군·구 뒤에 다른 말이 붙은 값으로는 ①을 내지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 성남시 아니면 화성", { sigungu: "성남시 아니면 화성" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("읽지 못한 문장이 있어도, 읽은 문장끼리 서로 다르면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성] 생산직 채용", { sigungu: "화성시" }),
        mark("근무지", "충북 진천군", { sido: "충북", sigungu: "진천군" }),
        mark("우대사항", "판교 거주자 우대", { sigungu: "판교" }),
      ],
      [SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("시 이름에 '시'가 빠져 있어도 뒤의 구가 공식 주소와 같으면 대조한다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성] 생산직 채용", { sigungu: "화성시" }),
        mark("근무지", "근무지: 성남 분당구 ○○로", { sigungu: "성남 분당구" }),
      ],
      [HQ_SEONGNAM, SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("시·도 뒤의 시 이름에 '시'가 빠져 있어도 구가 공식 주소와 같으면 ① 확인이다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "경기 용인 수지구 ○○로", { sido: "경기", sigungu: "용인 수지구" })],
      [address("hq_address", "경기도 용인시 수지구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("공고의 근무지(경기 용인 수지구)");
  });
});

describe("판정 규칙 B: 어느 광주인지 모르는 표기", () => {
  const HQ_GYEONGGI_GWANGJU = address("hq_address", "경기도 광주시 ○○읍 ○○로 1");
  const HQ_GWANGSAN = address("hq_address", "광주광역시 광산구 ○○로 1");

  it("'광주시 광산구'는 광주광역시 광산구로 읽어, 경기도 광주시와 같은 곳이라고 하지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 광주시 광산구 ○○로", { sigungu: "광주시 광산구" })],
      [HQ_GYEONGGI_GWANGJU],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("'광주시'라고만 적은 공고는 경기도 광주시와 같은 곳이라고 단정하지 않는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 광주시", { sigungu: "광주시" })],
      [HQ_GYEONGGI_GWANGJU],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시·도가 적혀 있지 않아");
  });

  it("제목은 '광주시 광산구', 근무지는 '광주광역시 광산구'면 같은 곳이라 ① 확인이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[광주시 광산구] 생산직 채용", { sigungu: "광주시 광산구" }),
        mark("근무지", "광주광역시 광산구 ○○로", { sido: "광주광역시", sigungu: "광산구" }),
      ],
      [HQ_GWANGSAN],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("제목은 '광주시', 근무지는 '광주광역시 광산구'면 ② 불일치로 단정하지 않는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[광주시] 생산직 채용", { sigungu: "광주시" }),
        mark("근무지", "광주광역시 광산구 ○○로", { sido: "광주광역시", sigungu: "광산구" }),
      ],
      [HQ_GWANGSAN],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("제목에 '광주광역시'라고 분명히 적었는데 근무지가 경기도 광주시면 ② 불일치다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[광주광역시] 물류센터 사원", { sido: "광주광역시" }),
        mark("근무지", "경기도 광주시 ○○읍", { sido: "경기도", sigungu: "광주시" }),
      ],
      [HQ_GYEONGGI_GWANGJU],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("제목에 '광주'라고만 적은 경기도 광주시 공고를 ② 불일치로 보지 않는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[광주] 물류센터 사원", { sido: "광주" }),
        mark("근무지", "경기도 광주시 ○○읍", { sido: "경기도", sigungu: "광주시" }),
      ],
      [HQ_GYEONGGI_GWANGJU],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });
});

describe("판정 규칙 B: 흔히 다르게 적는 이름", () => {
  it("'화성특례시'와 '화성시'는 같은 곳이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성특례시] 생산직", { sigungu: "화성특례시" }),
        mark("근무지", "경기 화성시 ○○면", { sido: "경기", sigungu: "화성시" }),
      ],
      [SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("'서울강남구'처럼 시·도까지 붙여 쓴 것과 '서울 강남구'는 같은 곳이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[서울강남구] 사무직", { sigungu: "서울강남구" }),
        mark("근무지", "서울 강남구 ○○로", { sido: "서울", sigungu: "강남구" }),
      ],
      [address("hq_address", "서울특별시 강남구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("'경기도화성시'처럼 붙여 쓴 것과 '경기 화성시'는 같은 곳이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "경기 화성시", { sido: "경기", sigungu: "화성시" }),
        mark("근무지", "경기도화성시 ○○로", { sigungu: "경기도화성시" }),
      ],
      [SITE_HWASEONG],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("'수원특례시영통구'처럼 붙여 쓴 것과 '수원시 영통구'는 같은 곳이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[수원특례시영통구] 연구직", { sigungu: "수원특례시영통구" }),
        mark("근무지", "경기 수원시 영통구 ○○로", { sido: "경기", sigungu: "수원시 영통구" }),
      ],
      [address("hq_address", "경기도 수원시 영통구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("시·도 칸이 있어도 '서울시강남구'를 서울의 강남구로 읽는다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "서울시강남구 ○○로", { sido: "서울", sigungu: "서울시강남구" })],
      [address("hq_address", "서울특별시 강남구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("'서울시강남구'처럼 붙여 쓴 것과 '서울 강남구'는 같은 곳이다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[서울시강남구] 사무직", { sigungu: "서울시강남구" }),
        mark("근무지", "서울 강남구 ○○로", { sido: "서울", sigungu: "강남구" }),
      ],
      [address("hq_address", "서울특별시 강남구 ○○로 1")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });
});

describe("판정 규칙 B: 문장이 셋 이상이거나 순서가 다른 공고", () => {
  it("세 문장 가운데 하나만 확인되지 않으면, 확인되지 않은 그 표기를 묻는다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[화성] 생산직", { sigungu: "화성시" }),
        mark("근무지", "동탄구 ○○로", { sigungu: "동탄구" }),
        mark("두 번째 게시본 근무지", "병점구 ○○로", { sigungu: "병점구" }),
      ],
      [address("hq_address", "경기도 화성시 동탄구 ○○로 1")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual([
      "제목은 화성시, 두 번째 게시본 근무지는 병점구로 되어 있는데, 실제로 일하는 곳은 어디인가요?",
    ]);
  });

  it.each([
    ["옛 이름 먼저", ["광주", "광주특별시"]],
    ["새 이름 먼저", ["광주특별시", "광주"]],
  ])("시·도만 적은 문장이 둘이면 적힌 순서(%s)와 상관없이 같은 판정이 나온다", (_name, order) => {
    const verdict = judgeLocation(
      order.map((sido) => mark("근무지", `근무지: ${sido}`, { sido })),
      [address("hq_address", "전라남도 순천시 ○○로 1")],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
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

describe("판정 규칙 B: 실제 근무지 — 첫 줄", () => {
  const SEONGNAM = mark("근무지", "근무지: 경기 성남시 분당구", { sido: "경기", sigungu: "성남시 분당구" });
  const HWASEONG = mark("근무지", "근무지: 경기 화성시 ○○면", { sido: "경기", sigungu: "화성시" });

  it("공식 본사 주소와 같으면 첫 줄은 '{근무지} · 공식 본사 주소와 같은 시·군·구'이다", () => {
    const verdict = judgeLocation([SEONGNAM], [HQ_SEONGNAM]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("경기 성남시 분당구 · 공식 본사 주소와 같은 시·군·구");
  });

  it("본사가 아닌 사업장과 같으면 첫 줄에 본사와 다른 사업장이라고 적는다", () => {
    const verdict = judgeLocation([HWASEONG], [HQ_SEONGNAM, SITE_HWASEONG]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("경기 화성시 · 공식 사업장 주소와 같은 시·군·구 (본사와 다른 사업장)");
  });

  it("본사 주소 없이 사업장 주소와 같으면 첫 줄은 '{근무지} · 공식 사업장 주소와 같은 시·군·구'이다", () => {
    const verdict = judgeLocation([HWASEONG], [SITE_HWASEONG]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("경기 화성시 · 공식 사업장 주소와 같은 시·군·구");
  });

  it("'본사'라고만 적었고 공식 본사 주소가 있으면 첫 줄은 '본사 · 공식 본사 주소는 {주소}'다", () => {
    const verdict = judgeLocation([mark("근무지", "근무지: 본사", { vague: "본사" })], [HQ_SEONGNAM]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("본사 · 공식 본사 주소는 경기 성남시 분당구");
  });

  it("②의 첫 줄은 '근무지가 다르게 적혀 있어요'다", () => {
    const verdict = judgeLocation(
      [
        mark("제목", "[부산] 회계 담당자", { sido: "부산" }),
        SEONGNAM,
      ],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.headline).toBe("근무지가 다르게 적혀 있어요");
  });

  it("'본사'라고만 적었는데 사업장이 여러 곳이면 ③이고 첫 줄은 어느 사업장인지 알 수 없다고 쓴다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 본사", { vague: "본사" })],
      [HQ_SEONGNAM, SITE_HWASEONG],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("어느 사업장인지 공고만으로는 알 수 없어요");
  });

  it("시·도까지만 적어 ③이면 첫 줄은 어느 사업장인지 알 수 없다고 쓴다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 경기", { sido: "경기" })],
      [HQ_SEONGNAM, SITE_HWASEONG],
    );

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.headline).toBe("어느 사업장인지 공고만으로는 알 수 없어요");
  });

  it("미리 검증한 회사 주소가 없어도 첫 줄에는 공고에 적힌 곳을 보여준다", () => {
    const verdict = judgeLocation([SEONGNAM], []);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("공고에 적힌 근무지 · 경기 성남시 분당구");
  });

  it("검증 주소가 없는 단일 근무지는 공고 원문의 동까지 첫 줄에 표시한다", () => {
    const verdict = judgeLocation([mark("근무지", "서울시 강남구 삼성동", { sido: "서울", sigungu: "강남구" })], []);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("공고에 적힌 근무지 · 서울시 강남구 삼성동");
    expect(verdict.questions[0]).toContain("삼성동");
  });

  it("동 뒤 도로명이 이어지면 동을 보존하고 시가 판정 지역과 다르면 원문의 동을 붙이지 않는다", () => {
    const judged = (text: string, sido: string, sigungu: string) => judgeLocation([mark("근무지", text, { sido, sigungu })], []);
    expect(judged("서울시 강남구 삼성동 테헤란로 1", "서울", "강남구").headline).toContain("삼성동");
    expect(judged("경기 수원시 분당구 정자동", "경기", "성남시 분당구").headline).not.toContain("정자동");
  });
  it("같은 지역의 반복 표기와 세종 읍 주소에서 확인 가능한 상세 지명을 보존한다", () => {
    const area = { sido: "서울", sigungu: "강남구" };
    const title = mark("제목", "서울 강남구", area);
    const town = mark("근무지", "서울시 강남구 삼성동", area);
    expect(judgeLocation([title, town], []).questions[0]).toContain("삼성동");
    expect(judgeLocation([town, mark("근무지", "서울 강남구 대치동", area)], []).headline).not.toContain("삼성동");
    expect(judgeLocation([mark("근무지", "세종특별자치시 조치원읍", { sido: "세종" })], []).headline).toContain("조치원읍");
  });

  it("'본사'라고만 적었고 회사의 공식 주소가 없으면 첫 줄의 근무지는 '본사'다", () => {
    const verdict = judgeLocation([mark("근무지", "근무지: 본사", { vague: "본사" })], []);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("공고의 근무지는 본사 · 공식 주소와는 대조하지 못했어요");
  });

  it("공식 사업장 목록에 없는 지역이면 첫 줄은 '공고의 근무지는 {근무지} · 확인된 공식 사업장 목록에 없어요'다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 부산 해운대구", { sido: "부산", sigungu: "해운대구" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("공고의 근무지는 부산 해운대구 · 확인된 공식 사업장 목록에 없어요");
  });

  it("근무지 문장이 없으면 첫 줄은 '근무지를 확인해야 해요'다", () => {
    expect(judgeLocation([], [HQ_SEONGNAM]).headline).toBe("근무지를 확인해야 해요");
  });

  it("지역을 읽지 못한 문장이 있으면 첫 줄은 '근무지를 확인해야 해요'다", () => {
    const verdict = judgeLocation(
      [mark("근무지", "근무지: 어딘가", { sido: "어딘가" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("근무지를 확인해야 해요");
  });

  it("'본사'라고만 적었는데 공식 본사 주소가 없으면 첫 줄은 '근무지를 확인해야 해요'다", () => {
    const verdict = judgeLocation([mark("근무지", "근무지: 본사", { vague: "본사" })], [SITE_HWASEONG]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("근무지를 확인해야 해요");
  });

  it.each([
    ["사업장 한 곳", [HQ_SEONGNAM]],
    ["공식 주소 없음", []],
  ])("'협의'라고만 적으면(%s) 첫 줄은 '근무지는 협의로 정한다고 적혀 있어요'다", (_, facts) => {
    const verdict = judgeLocation([mark("근무지", "근무지: 협의", { vague: "협의" })], facts);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("근무지는 협의로 정한다고 적혀 있어요");
  });

  it("지역과 '협의'가 함께 적혀 있어도 첫 줄은 '근무지는 협의로 정한다고 적혀 있어요'다", () => {
    const verdict = judgeLocation(
      [SEONGNAM, mark("본문", "실제 근무 지역은 협의", { vague: "협의" })],
      [HQ_SEONGNAM],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("근무지는 협의로 정한다고 적혀 있어요");
  });
});
