import { describe, expect, it } from "vitest";
import {
  describeRegion,
  matchesSite,
  normalizeSido,
  regionOf,
  regionOfAddress,
  regionsConflict,
} from "./region";

describe("시·도 이름 맞추기", () => {
  it.each([
    ["서울특별시", "서울"],
    ["서울시", "서울"],
    ["서울", "서울"],
    ["경기도", "경기"],
    ["경기", "경기"],
    ["충청북도", "충북"],
    ["충북", "충북"],
    ["전라남도", "전남"],
    ["경상북도", "경북"],
    ["강원특별자치도", "강원"],
    ["강원도", "강원"],
    ["전북특별자치도", "전북"],
    ["전라북도", "전북"],
    ["세종특별자치시", "세종"],
    ["제주특별자치도", "제주"],
    ["부산광역시", "부산"],
    ["광주광역시", "광주"],
  ])("%s는 %s로 맞춘다", (name, expected) => {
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
});

describe("공식 주소에서 지역 읽기", () => {
  it.each([
    ["경기도 성남시 분당구 판교로 1", { sido: "경기", sigungu: "성남시" }],
    ["서울특별시 강남구 테헤란로 1", { sido: "서울", sigungu: "강남구" }],
    ["충북 진천군 덕산읍 1", { sido: "충북", sigungu: "진천군" }],
    ["경기 광주시 오포로 1", { sido: "경기", sigungu: "광주시" }],
    ["광주광역시 광산구 하남산단로 1", { sido: "광주", sigungu: "광산구" }],
    ["제주특별자치도 제주시 첨단로 1", { sido: "제주", sigungu: "제주시" }],
    ["(13494) 경기도 성남시 분당구 판교로 1", { sido: "경기", sigungu: "성남시" }],
  ])("%s", (address, expected) => {
    expect(regionOfAddress(address)).toEqual(expected);
  });

  it("시·도 없이 시·군·구로 시작하는 주소는 시·군·구만 읽는다", () => {
    expect(regionOfAddress("성남시 분당구 판교로 1")).toEqual({
      sigungu: "성남시",
    });
  });

  it("세종처럼 시·군·구가 없는 주소는 시·도만 읽는다", () => {
    expect(regionOfAddress("세종특별자치시 한누리대로 1")).toEqual({
      sido: "세종",
    });
  });

  it("'성남시분당구'처럼 붙여 쓴 것은 시까지만 읽는다", () => {
    expect(regionOfAddress("경기도 성남시분당구 판교로 1")).toEqual({
      sido: "경기",
      sigungu: "성남시",
    });
  });

  it("지역을 읽을 수 없는 글은 빈 지역이다", () => {
    expect(regionOfAddress("본사 3층")).toEqual({});
  });
});

describe("공고에 적힌 지역 정리", () => {
  it("시·도와 시·군·구를 받아 같은 모양으로 맞춘다", () => {
    expect(regionOf("경기도", "화성시")).toEqual({ sido: "경기", sigungu: "화성시" });
  });

  it("시·군·구 칸에 구까지 적혀 있으면 시까지만 쓴다", () => {
    expect(regionOf(undefined, "성남시 분당구")).toEqual({ sigungu: "성남시" });
  });

  it("알 수 없는 시·도 이름은 버린다", () => {
    expect(regionOf("판교", "성남시")).toEqual({ sigungu: "성남시" });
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
});

describe("공고 지역이 공식 사업장과 같은 시·군·구인지", () => {
  it("시·도와 시·군·구가 모두 같으면 같다", () => {
    expect(
      matchesSite({ sido: "경기", sigungu: "화성시" }, { sido: "경기", sigungu: "화성시" }),
    ).toBe(true);
  });

  it("공고에 시·도가 없어도 시·군·구가 같으면 같다", () => {
    expect(matchesSite({ sigungu: "화성시" }, { sido: "경기", sigungu: "화성시" })).toBe(
      true,
    );
  });

  it("시·군·구 이름이 같아도 시·도가 다르면 다르다", () => {
    expect(
      matchesSite({ sido: "부산", sigungu: "강서구" }, { sido: "서울", sigungu: "강서구" }),
    ).toBe(false);
  });

  it.each(["중구", "동구", "서구", "남구", "북구", "강서구", "고성군"])(
    "여러 시·도에 있는 이름(%s)은 시·도가 없으면 같다고 하지 않는다",
    (sigungu) => {
      expect(matchesSite({ sigungu }, { sido: "서울", sigungu })).toBe(false);
    },
  );

  it("시·군·구가 다르면 다르다", () => {
    expect(
      matchesSite({ sido: "경기", sigungu: "화성시" }, { sido: "경기", sigungu: "안양시" }),
    ).toBe(false);
  });

  it("공고가 시·도만 적었으면 시·군·구가 있는 사업장과 같다고 하지 않는다", () => {
    expect(matchesSite({ sido: "경기" }, { sido: "경기", sigungu: "화성시" })).toBe(false);
  });

  it("세종처럼 사업장에 시·군·구가 없으면 시·도가 같을 때 같다", () => {
    expect(matchesSite({ sido: "세종" }, { sido: "세종" })).toBe(true);
  });
});

describe("두 지역 표기가 서로 어긋나는지", () => {
  it("시·군·구가 다르면 어긋난다", () => {
    expect(regionsConflict({ sigungu: "성남시" }, { sigungu: "진천군" })).toBe(true);
  });

  it("시·도가 다르면 어긋난다", () => {
    expect(regionsConflict({ sido: "서울" }, { sido: "경기", sigungu: "성남시" })).toBe(
      true,
    );
  });

  it("한쪽이 시·도만 적었고 그 시·도가 같으면 어긋나지 않는다", () => {
    expect(regionsConflict({ sido: "경기" }, { sido: "경기", sigungu: "화성시" })).toBe(
      false,
    );
  });

  it("같은 시·군·구면 한쪽에 시·도가 없어도 어긋나지 않는다", () => {
    expect(regionsConflict({ sigungu: "화성시" }, { sido: "경기", sigungu: "화성시" })).toBe(
      false,
    );
  });
});

describe("지역을 글로 적기", () => {
  it.each([
    [{ sido: "경기", sigungu: "화성시" }, "경기 화성시"],
    [{ sigungu: "화성시" }, "화성시"],
    [{ sido: "경기" }, "경기"],
  ])("%j → %s", (region, expected) => {
    expect(describeRegion(region)).toBe(expected);
  });
});
