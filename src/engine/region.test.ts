import { describe, expect, it } from "vitest";
import {
  canReadRegion,
  compareRegions,
  describeRegion,
  isSpecific,
  normalizeSido,
  regionOf,
  regionOfAddress,
  type Region,
} from "./region";

/** 두 지역이 시·군·구 수준에서 어떤 사이인지만 본다. */
function relation(a: Region, b: Region) {
  return compareRegions(a, b).relation;
}

describe("시·도 이름 맞추기", () => {
  it.each([
    ["서울특별시", "서울"],
    ["서울시", "서울"],
    ["서울", "서울"],
    ["부산광역시", "부산"],
    ["인천시", "인천"],
    ["경기도", "경기"],
    ["경기", "경기"],
    ["충청북도", "충북"],
    ["충북", "충북"],
    ["경상북도", "경북"],
    ["강원특별자치도", "강원"],
    ["강원도", "강원"],
    ["전북특별자치도", "전북"],
    ["전라북도", "전북"],
    ["세종특별자치시", "세종"],
    ["세종시", "세종"],
    ["제주특별자치도", "제주"],
    ["제주도", "제주"],
  ])("%s는 %s로 맞춘다", (name, expected) => {
    expect(normalizeSido(name)).toBe(expected);
  });

  it.each([
    ["전남광주통합특별시", "전남광주"],
    ["전남광주특별시", "전남광주"],
    ["광주특별시", "전남광주"],
  ])("2026년 7월에 생긴 통합특별시의 이름 %s는 %s로 맞춘다", (name, expected) => {
    expect(normalizeSido(name)).toBe(expected);
  });

  it.each([
    ["광주광역시", "광주"],
    ["광주", "광주"],
    ["전라남도", "전남"],
    ["전남", "전남"],
  ])("통합 전의 이름 %s는 옛 범위(%s)로 따로 둔다", (name, expected) => {
    expect(normalizeSido(name)).toBe(expected);
  });

  it.each(["성남시", "화성시", "본사", "판교", ""])(
    "시·도가 아닌 말(%s)은 시·도로 보지 않는다",
    (name) => {
      expect(normalizeSido(name)).toBeUndefined();
    },
  );

  it("'광주시'는 경기도 광주시일 수 있어 시·도로 보지 않는다", () => {
    expect(normalizeSido("광주시")).toBeUndefined();
  });

  it("'제주시'는 제주도 아래의 시라서 시·도로 보지 않는다", () => {
    expect(normalizeSido("제주시")).toBeUndefined();
  });

  it.each(["경기시", "서울도", "충북시"])(
    "실제로 쓰이지 않는 이름(%s)은 시·도로 보지 않는다",
    (name) => {
      expect(normalizeSido(name)).toBeUndefined();
    },
  );
});

describe("공식 주소에서 지역 읽기", () => {
  it.each([
    ["경기도 성남시 분당구 판교로 1", { sido: "경기", city: "성남시", gu: "분당구" }],
    ["경기도 화성시 동탄구 ○○로 1", { sido: "경기", city: "화성시", gu: "동탄구" }],
    ["경기도 화성시 ○○면 ○○로 1", { sido: "경기", city: "화성시" }],
    ["서울특별시 강남구 테헤란로 1", { sido: "서울", gu: "강남구" }],
    ["충북 진천군 덕산읍 1", { sido: "충북", city: "진천군" }],
    ["경기 광주시 오포로 1", { sido: "경기", city: "광주시" }],
    ["광주광역시 광산구 하남산단로 1", { sido: "광주", gu: "광산구" }],
    ["전남광주통합특별시 나주시 ○○로 1", { sido: "전남광주", city: "나주시" }],
    ["전남광주통합특별시 광산구 ○○로 1", { sido: "전남광주", gu: "광산구" }],
    ["제주특별자치도 제주시 첨단로 1", { sido: "제주", city: "제주시" }],
    ["(13494) 경기도 성남시 분당구 판교로 1", { sido: "경기", city: "성남시", gu: "분당구" }],
    ["서울특별시 강남구(역삼동) 테헤란로 1", { sido: "서울", gu: "강남구" }],
    ["경기도 수원특례시 영통구 ○○로 1", { sido: "경기", city: "수원시", gu: "영통구" }],
    ["서울특별시강남구 테헤란로 1", { sido: "서울", gu: "강남구" }],
    ["광주시 광산구 하남산단로 1", { sido: "광주", gu: "광산구" }],
    ["경기도화성시 ○○로 1", { sido: "경기", city: "화성시" }],
  ])("%s", (address, expected) => {
    expect(regionOfAddress(address)).toEqual(expected);
  });

  it("시·도로 시작하지 않는 주소는 읽지 않는다 (어느 시·도인지 확인할 수 없어서)", () => {
    expect(regionOfAddress("성남시 분당구 판교로 1")).toEqual({});
  });

  it("'대한민국'처럼 시·도 앞에 다른 말이 붙은 주소는 읽지 않는다", () => {
    expect(regionOfAddress("대한민국 서울특별시 강남구 테헤란로 1")).toEqual({});
  });

  it("세종처럼 시·군·구가 없는 주소는 시·도만 읽는다", () => {
    expect(regionOfAddress("세종특별자치시 한누리대로 1")).toEqual({ sido: "세종" });
  });

  it("'성남시분당구'처럼 붙여 쓴 것도 시와 구로 나눠 읽는다", () => {
    expect(regionOfAddress("경기도 성남시분당구 판교로 1")).toEqual({
      sido: "경기",
      city: "성남시",
      gu: "분당구",
    });
  });

  it("시·도만 적힌 주소는 시·도만 읽는다", () => {
    expect(regionOfAddress("경기도")).toEqual({ sido: "경기" });
  });

  it("모르는 시·도 이름을 시·군·구로 읽지 않는다", () => {
    expect(regionOfAddress("새로생긴특별시 ○○구 ○○로 1")).toEqual({});
  });

  it("지역을 읽을 수 없는 글은 빈 지역이다", () => {
    expect(regionOfAddress("본사 3층")).toEqual({});
  });
});

describe("공고에 적힌 지역 정리", () => {
  it("시·도와 시를 받아 같은 모양으로 맞춘다", () => {
    expect(regionOf("경기도", "화성시")).toEqual({ sido: "경기", city: "화성시" });
  });

  it("시와 구가 함께 적혀 있으면 둘 다 남긴다", () => {
    expect(regionOf(undefined, "성남시 분당구")).toEqual({
      city: "성남시",
      gu: "분당구",
    });
  });

  it("구만 적혀 있으면 구만 남긴다", () => {
    expect(regionOf(undefined, "동탄구")).toEqual({ gu: "동탄구" });
  });

  it("제주시는 시·도로 옮기지 않고 시로 남긴다", () => {
    expect(regionOf("제주특별자치도", "제주시")).toEqual({
      sido: "제주",
      city: "제주시",
    });
  });

  it("알 수 없는 시·도 이름은 버린다", () => {
    expect(regionOf("판교", "성남시")).toEqual({ city: "성남시" });
  });

  it("시·군·구 칸에 시·군·구가 아닌 말이 오면 버린다", () => {
    expect(regionOf("경기", "판교")).toEqual({ sido: "경기" });
  });

  it.each([
    ["세종시", "세종"],
    ["서울시", "서울"],
  ])("시·군·구 칸의 %s는 시·도로 옮긴다", (sigungu, sido) => {
    expect(regionOf(undefined, sigungu)).toEqual({ sido });
  });

  it("아무것도 없으면 빈 지역이다", () => {
    expect(regionOf()).toEqual({});
  });

  it("'○○특례시'는 '○○시'로 읽는다", () => {
    expect(regionOf(undefined, "화성특례시")).toEqual({ city: "화성시" });
  });

  it("'수원특례시영통구'처럼 구와 붙여 쓴 특례시도 '○○시'로 읽는다", () => {
    expect(regionOf(undefined, "수원특례시영통구")).toEqual({
      city: "수원시",
      gu: "영통구",
    });
  });

  it("시·도 칸과 시·군·구 칸에 같은 시·도가 겹쳐 적혀 있으면 한 번만 읽는다", () => {
    expect(regionOf("서울", "서울시강남구")).toEqual({ sido: "서울", gu: "강남구" });
  });

  it("'광주'라고만 적은 시·도에는 어느 광주인지 모른다는 표시를 남긴다", () => {
    expect(regionOf("광주")).toEqual({ sido: "광주", unsureSido: true });
  });

  it("'광주광역시'라고 분명히 적었으면 그 표시가 없다", () => {
    expect(regionOf("광주광역시")).toEqual({ sido: "광주" });
  });

  it("'광주' 뒤에 구가 있으면 광주광역시가 분명하므로 그 표시가 없다", () => {
    expect(regionOf("광주", "광산구")).toEqual({ sido: "광주", gu: "광산구" });
  });

  it("'서울시강남구'처럼 시·도와 구를 붙여 쓴 것은 시·도와 구로 나눠 읽는다", () => {
    expect(regionOf(undefined, "서울시강남구")).toEqual({ sido: "서울", gu: "강남구" });
  });

  it.each([
    ["서울강남구", { sido: "서울", gu: "강남구" }],
    ["경기도화성시", { sido: "경기", city: "화성시" }],
    ["경기도성남시분당구", { sido: "경기", city: "성남시", gu: "분당구" }],
    ["부산부산진구", { sido: "부산", gu: "부산진구" }],
  ])("시·도까지 붙여 쓴 %s는 시·도와 시·군·구로 나눠 읽는다", (sigungu, expected) => {
    expect(regionOf(undefined, sigungu)).toEqual(expected);
  });

  it.each([
    ["부산진구", { gu: "부산진구" }],
    ["광주시", { city: "광주시" }],
    ["제주시", { city: "제주시" }],
  ])("시·도 이름으로 시작하지만 그 자체가 시·군·구 이름인 %s는 나누지 않는다", (sigungu, expected) => {
    expect(regionOf(undefined, sigungu)).toEqual(expected);
  });

  it("'광주시' 뒤에 구가 오면 광주광역시로 읽는다 (경기도 광주시에는 구가 없다)", () => {
    expect(regionOf(undefined, "광주시 광산구")).toEqual({ sido: "광주", gu: "광산구" });
  });

  it("'광주시'만 있으면 어느 광주인지 정하지 않고 시로 남긴다", () => {
    expect(regionOf(undefined, "광주시")).toEqual({ city: "광주시" });
  });

  it("경기도의 광주시는 시로 읽는다", () => {
    expect(regionOf("경기", "광주시")).toEqual({ sido: "경기", city: "광주시" });
  });

  it("'성남 분당구'처럼 시 이름에 '시'가 빠져 있어도 뒤의 구는 읽고, 앞의 말은 적힌 대로 남긴다", () => {
    expect(regionOf(undefined, "성남 분당구")).toEqual({ cityWord: "성남", gu: "분당구" });
  });
});

describe("넘겨받은 값을 빠짐없이 읽었는지", () => {
  it.each([
    ["경기", "화성시"],
    [undefined, "성남시 분당구"],
    [undefined, "성남 분당구"],
    [undefined, "세종시"],
    ["경기도", undefined],
    ["경기", ""],
    [undefined, undefined],
    [undefined, "화성시 향남읍"],
    ["서울", "서울시강남구"],
    ["광주", "광주시 광산구"],
    [undefined, "성남시 분당구 삼평동"],
    [undefined, "성남시 분당구 판교로 1"],
    [undefined, "화성시 향남읍 발안로 12-3"],
    [undefined, "성남시 분당구 판교로1"],
    [undefined, "화성시 향남읍 발안로12-3"],
  ])("시·도 %s, 시·군·구 %s → 읽었다", (sido, sigungu) => {
    expect(canReadRegion(sido, sigungu)).toBe(true);
  });

  it.each([
    ["경기", "성남"],
    [undefined, "판교"],
    [undefined, "화성 동탄"],
    ["판교", "성남시"],
    ["경기", "서울시 강남구"],
    ["경기", "서울시강남구"],
    ["경기", "서울강남구"],
    ["경기", "광주시 광산구"],
    [undefined, "성남시 또는 화성시"],
    [undefined, "성남시 화성시"],
    [undefined, "성남시 분당구 또는 수정구"],
    [undefined, "성남시 및 화성"],
    [undefined, "성남시 아니면 화성"],
    [undefined, "성남시 아니면 삼평동"],
    [undefined, "성남시 화성"],
    [undefined, "성남시 분당"],
    [undefined, "성남시 일대"],
    [undefined, "성남시 외"],
  ])("시·도 %s, 시·군·구 %s → 읽지 못했다", (sido, sigungu) => {
    expect(canReadRegion(sido, sigungu)).toBe(false);
  });
});

describe("두 지역이 같은 시·군·구인지 — 같다", () => {
  it("시·도와 시가 모두 같으면 같다", () => {
    expect(
      relation({ sido: "경기", city: "화성시" }, { sido: "경기", city: "화성시" }),
    ).toBe("same");
  });

  it("한쪽에 시·도가 없어도 시가 같으면 같다", () => {
    expect(relation({ city: "화성시" }, { sido: "경기", city: "화성시" })).toBe("same");
  });

  it("같은 시 안에서 구가 달라도 시·군·구는 같다", () => {
    expect(
      relation(
        { sido: "경기", city: "성남시", gu: "분당구" },
        { sido: "경기", city: "성남시", gu: "수정구" },
      ),
    ).toBe("same");
  });

  it("구만 적은 쪽의 구가 다른 쪽 주소의 구와 같으면 같다", () => {
    expect(
      relation({ gu: "동탄구" }, { sido: "경기", city: "화성시", gu: "동탄구" }),
    ).toBe("same");
  });

  it("광역시의 구끼리 이름과 시·도가 같으면 같다", () => {
    expect(
      relation({ sido: "서울", gu: "강남구" }, { sido: "서울", gu: "강남구" }),
    ).toBe("same");
  });

  it("옛 주소(전라남도)와 새 주소(전남광주통합특별시)의 같은 시는 같다", () => {
    expect(
      relation({ sido: "전남", city: "나주시" }, { sido: "전남광주", city: "나주시" }),
    ).toBe("same");
  });

  it("옛 주소(광주광역시)와 새 주소(전남광주통합특별시)의 같은 구는 같다", () => {
    expect(
      relation({ sido: "광주", gu: "광산구" }, { sido: "전남광주", gu: "광산구" }),
    ).toBe("same");
  });

  it("'시'가 빠진 채 구 앞에 적힌 말은 비교에 쓰지 않는다 (구가 같으면 같다)", () => {
    expect(
      relation(
        { sido: "경기", cityWord: "용인", gu: "수지구" },
        { sido: "경기", city: "용인시", gu: "수지구" },
      ),
    ).toBe("same");
  });

  it("세종은 시·군·구가 없으므로 시·도가 세종이면 같다", () => {
    expect(relation({ sido: "세종" }, { sido: "세종" })).toBe("same");
  });
});

describe("두 지역이 같은 시·군·구인지 — 다르다", () => {
  it("시가 다르면 다르다", () => {
    expect(
      relation({ sido: "경기", city: "화성시" }, { sido: "경기", city: "안양시" }),
    ).toBe("different");
  });

  it("시·도가 다르면 시·군·구 이름이 같아도 다르다", () => {
    expect(
      relation({ sido: "부산", gu: "강서구" }, { sido: "서울", gu: "강서구" }),
    ).toBe("different");
  });

  it("시·도만 적었어도 시·도가 다르면 다르다", () => {
    expect(relation({ sido: "서울" }, { sido: "경기", city: "성남시" })).toBe("different");
  });

  it("군과 구는 다르다 (구는 군 아래에 있을 수 없다)", () => {
    expect(relation({ city: "진천군" }, { gu: "강남구" })).toBe("different");
  });

  it("광역시의 구와 다른 이름의 구는 다르다", () => {
    expect(relation({ sido: "서울", gu: "강남구" }, { gu: "분당구" })).toBe("different");
  });

  it("시와 광역시의 구는 다르다", () => {
    expect(
      relation({ sido: "전남광주", city: "나주시" }, { sido: "전남광주", gu: "광산구" }),
    ).toBe("different");
  });

  it("옛 광주광역시와 옛 전라남도는 다르다", () => {
    expect(relation({ sido: "광주" }, { sido: "전남", city: "나주시" })).toBe("different");
  });

  it("옛 광주광역시에는 시·군이 없었으므로, 통합특별시의 시와는 주소 표기와 상관없이 다르다", () => {
    expect(relation({ sido: "광주" }, { sido: "전남광주", city: "나주시" })).toBe(
      "different",
    );
  });

  it("옛 전라남도에는 구가 없었으므로, 통합특별시의 구와는 주소 표기와 상관없이 다르다", () => {
    expect(relation({ sido: "전남" }, { sido: "전남광주", gu: "광산구" })).toBe("different");
  });

  it("구까지 적은 광주광역시 주소는 경기도 광주시와 다르다", () => {
    expect(
      relation({ sido: "광주", gu: "광산구" }, { sido: "경기", city: "광주시" }),
    ).toBe("different");
  });

  it("시·도 없이 '광주시'라고만 적은 것은 옛 전남의 시와 다르다", () => {
    expect(relation({ city: "광주시" }, { sido: "전남", city: "나주시" })).toBe("different");
  });
});

describe("두 지역이 같은 시·군·구인지 — 2026년 통합특별시", () => {
  it("'광주 나주시'처럼 적은 것은 통합특별시를 줄여 쓴 것이라, 옛 주소 '전남 나주시'와 같다", () => {
    expect(
      relation({ sido: "광주", city: "나주시" }, { sido: "전남", city: "나주시" }),
    ).toBe("same");
  });

  it.each(["광주", "전남"])("옛 %s만 적은 쪽과 통합특별시만 적은 쪽은 알 수 없다", (old) => {
    expect(relation({ sido: old }, { sido: "전남광주" })).toBe("unknown");
  });

  it.each([
    ["옛 표기로 적은 시", regionOf("전남", "나주시")],
    ["새 표기로 적은 시", regionOf("전남광주통합특별시", "나주시")],
    ["옛 전라남도", regionOf("전라남도")],
  ])(
    "'광주'라고만 적은 것은 통합특별시를 줄여 쓴 것일 수 있어, %s와 다르다고 하지 않는다",
    (_name, other) => {
      const result = compareRegions(regionOf("광주"), other);

      expect(result.relation).toBe("unknown");
      expect(result.why).toBe("merged");
    },
  );

  it("'광주광역시'라고 분명히 적은 것은 옛 전남의 시와 다르다", () => {
    expect(relation(regionOf("광주광역시"), regionOf("전남", "나주시"))).toBe("different");
  });

  it("'광주'라고만 적었어도 옛 광주광역시의 구와는 까닭 없이 알 수 없다 (어느 쪽으로 읽어도 그 안에 있다)", () => {
    const result = compareRegions(regionOf("광주"), regionOf("광주광역시", "광산구"));

    expect(result).toEqual({ relation: "unknown" });
  });

  it("통합특별시만 적은 쪽과 옛 전남의 시는 알 수 없다 (다르다고 하지 않는다)", () => {
    expect(relation({ sido: "전남광주" }, { sido: "전남", city: "나주시" })).toBe("unknown");
  });
});

describe("두 지역이 같은 시·군·구인지 — 어느 광주인지 모르는 표기", () => {
  it("'광주시'라고만 적은 것은 경기도 광주시와 같다고 하지 않는다", () => {
    const result = compareRegions({ city: "광주시" }, { sido: "경기", city: "광주시" });

    expect(result.relation).toBe("unknown");
    expect(result.why).toBe("no-sido");
  });

  it("'광주시'라고만 적은 것은 광주광역시일 수도 있어, 광주광역시의 구와 다르다고 하지 않는다", () => {
    expect(relation({ city: "광주시" }, { sido: "광주", gu: "광산구" })).toBe("unknown");
  });

  it("'광주'라고만 적은 것은 경기도 광주시일 수도 있어, 다르다고 하지 않는다", () => {
    expect(relation(regionOf("광주"), regionOf("경기", "광주시"))).toBe("unknown");
  });

  it("'광주'라고만 적은 것은 경기도와도 다르다고 하지 않는다 (경기도 광주시일 수 있다)", () => {
    expect(relation(regionOf("광주"), regionOf("경기"))).toBe("unknown");
  });

  it("'광주광역시'라고 분명히 적은 것은 경기도 광주시와 다르다", () => {
    expect(relation(regionOf("광주광역시"), regionOf("경기", "광주시"))).toBe("different");
  });
});

describe("두 지역이 같은 시·군·구인지 — 알 수 없다", () => {
  it("시와, 그 시에 속하는지 모르는 구는 알 수 없다 (다르다고 하지 않는다)", () => {
    expect(relation({ sido: "경기", city: "화성시" }, { gu: "동탄구" })).toBe("unknown");
  });

  it("시·도만 적은 쪽과 시·군·구를 적은 쪽은 알 수 없다", () => {
    expect(relation({ sido: "경기" }, { sido: "경기", city: "화성시" })).toBe("unknown");
  });

  it("세종이 아닌 시·도는, 양쪽이 시·도만 적었어도 같은 시·군·구라고 하지 않는다", () => {
    expect(relation({ sido: "경기" }, { sido: "경기" })).toBe("unknown");
  });

  it("시·도를 모르는 구끼리 이름이 다르면 알 수 없다", () => {
    expect(relation({ gu: "분당구" }, { gu: "수정구" })).toBe("unknown");
  });

  it.each(["중구", "동구", "서구", "남구", "북구", "강서구"])(
    "여러 시·도에 있는 구 이름(%s)은 한쪽에 시·도가 없으면 알 수 없다",
    (gu) => {
      expect(relation({ gu }, { sido: "서울", gu })).toBe("unknown");
    },
  );

  it("여러 도에 있는 군 이름(고성군)은 한쪽에 시·도가 없으면 알 수 없다", () => {
    expect(relation({ city: "고성군" }, { sido: "강원", city: "고성군" })).toBe("unknown");
  });

  it.each([
    ["서구", "검단구"],
    ["서구", "서해구"],
    ["중구", "영종구"],
    ["중구", "제물포구"],
    ["동구", "제물포구"],
  ])(
    "2026년 7월에 바뀐 인천의 옛 %s와 새 %s는 같다고도 다르다고도 하지 않는다",
    (oldGu, newGu) => {
      const result = compareRegions(
        { sido: "인천", gu: oldGu },
        { sido: "인천", gu: newGu },
      );

      expect(result.relation).toBe("unknown");
      expect(result.why).toBe("renamed");
    },
  );

  it("인천의 새 구끼리는 이름이 다르면 다르다", () => {
    expect(
      relation({ sido: "인천", gu: "검단구" }, { sido: "인천", gu: "서해구" }),
    ).toBe("different");
  });
});

describe("시·군·구까지 적혀 있는지", () => {
  it.each([
    [{ sido: "경기", city: "화성시" }, true],
    [{ gu: "동탄구" }, true],
    [{ sido: "경기" }, false],
    [{}, false],
  ])("%j → %s", (region, expected) => {
    expect(isSpecific(region)).toBe(expected);
  });
});

describe("지역을 글로 적기", () => {
  it.each([
    [{ sido: "경기", city: "화성시", gu: "동탄구" }, "경기 화성시 동탄구"],
    [{ sido: "경기", city: "화성시" }, "경기 화성시"],
    [{ city: "화성시" }, "화성시"],
    [{ gu: "부산진구" }, "부산진구"],
    [{ sido: "경기" }, "경기"],
    [{ sido: "전남광주", city: "나주시" }, "전남광주통합특별시 나주시"],
    [{ sido: "경기", cityWord: "용인", gu: "수지구" }, "경기 용인 수지구"],
  ])("%j → %s", (region, expected) => {
    expect(describeRegion(region)).toBe(expected);
  });
});
