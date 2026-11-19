/** 시·도와 시·군·구로 나타낸 지역. 근무지 규칙(B)이 주소를 비교할 때 쓴다. */
export interface Region {
  /** 짧은 시·도 이름. 예: "경기", "서울", "충북" */
  sido?: string;
  /** 시·군·구. 예: "성남시", "강남구", "진천군" */
  sigungu?: string;
}

/** 시·도 17곳의 짧은 이름. 여기 없는 이름은 시·도로 보지 않는다. */
const SIDO_NAMES = [
  "서울",
  "부산",
  "대구",
  "인천",
  "광주",
  "대전",
  "울산",
  "세종",
  "경기",
  "강원",
  "충북",
  "충남",
  "전북",
  "전남",
  "경북",
  "경남",
  "제주",
];

/** 줄이면 가운데 글자가 빠지는 도 이름 */
const LONG_DO_NAMES: Record<string, string> = {
  충청북도: "충북",
  충청남도: "충남",
  전라북도: "전북",
  전라남도: "전남",
  경상북도: "경북",
  경상남도: "경남",
};

/**
 * 여러 시·도에 같은 이름이 있는 시·군·구.
 * 시·도 없이 이 이름만 적혀 있으면 어느 곳인지 알 수 없다.
 */
const SHARED_SIGUNGU_NAMES = ["중구", "동구", "서구", "남구", "북구", "강서구", "고성군"];

const SIGUNGU_PATTERN = /^[가-힣]+[시군구]$/;

/** "경기도", "경기" → "경기". 시·도 이름이 아니면 undefined. */
export function normalizeSido(name: string): string | undefined {
  const trimmed = name.trim();
  // '광주시'는 광주광역시를 줄인 말일 수도, 경기도 광주시일 수도 있어서 시·도로 보지 않는다.
  if (trimmed === "광주시") return undefined;
  if (Object.hasOwn(LONG_DO_NAMES, trimmed)) return LONG_DO_NAMES[trimmed];
  const base = trimmed.replace(/(특별자치도|특별자치시|특별시|광역시|도|시)$/, "");
  return SIDO_NAMES.includes(base) ? base : undefined;
}

/** "성남시분당구"처럼 붙여 쓴 것은 시까지만 남긴다. */
function cleanSigungu(token: string): string {
  const joined = token.match(/^([가-힣]+시)[가-힣]+구$/);
  return joined ? joined[1] : token;
}

/**
 * 공식 주소에서 지역을 읽는다. 주소는 시·도나 시·군·구로 시작한다고 본다.
 * 예: "경기도 성남시 분당구 판교로 1" → { sido: "경기", sigungu: "성남시" }
 */
export function regionOfAddress(address: string): Region {
  // 우편번호처럼 한글로 시작하지 않는 조각은 건너뛴다.
  const [first, second] = address
    .split(/[\s,]+/)
    .filter((token) => /^[가-힣]/.test(token));
  const region: Region = {};
  if (first === undefined) return region;

  const sido = normalizeSido(first);
  if (sido) region.sido = sido;
  const candidate = sido ? second : first;
  if (candidate !== undefined && SIGUNGU_PATTERN.test(candidate)) {
    region.sigungu = cleanSigungu(candidate);
  }
  return region;
}

/**
 * 공고 문장에서 정리해 넘겨받은 시·도와 시·군·구를 같은 모양으로 맞춘다.
 * 알아볼 수 없는 값은 버린다.
 */
export function regionOf(sido?: string, sigungu?: string): Region {
  const region: Region = {};
  const normalized = sido === undefined ? undefined : normalizeSido(sido);
  if (normalized) region.sido = normalized;

  const first = sigungu?.trim().split(/\s+/)[0];
  if (first && SIGUNGU_PATTERN.test(first)) {
    // "서울시", "세종시"처럼 시·도를 시·군·구 칸에 적은 경우
    const asSido = normalizeSido(first);
    if (asSido) {
      region.sido ??= asSido;
    } else {
      region.sigungu = cleanSigungu(first);
    }
  }
  return region;
}

/** 공고에 적힌 지역이 공식 사업장과 같은 시·군·구인지 본다. */
export function matchesSite(posting: Region, site: Region): boolean {
  if (site.sigungu === undefined) {
    // 세종처럼 시·군·구가 없는 곳은, 공고도 시·도까지만 적었고 그 시·도가 같을 때 같다고 본다.
    return (
      site.sido !== undefined &&
      posting.sido === site.sido &&
      posting.sigungu === undefined
    );
  }
  if (posting.sigungu !== site.sigungu) return false;
  if (posting.sido !== undefined && site.sido !== undefined) {
    return posting.sido === site.sido;
  }
  return !SHARED_SIGUNGU_NAMES.includes(site.sigungu);
}

/** 두 지역 표기가 서로 어긋나는지 본다. 한쪽이 덜 자세한 것은 어긋난 것이 아니다. */
export function regionsConflict(a: Region, b: Region): boolean {
  if (a.sido !== undefined && b.sido !== undefined && a.sido !== b.sido) {
    return true;
  }
  return (
    a.sigungu !== undefined && b.sigungu !== undefined && a.sigungu !== b.sigungu
  );
}

/** { sido: "경기", sigungu: "화성시" } → "경기 화성시" */
export function describeRegion(region: Region): string {
  return [region.sido, region.sigungu].filter(Boolean).join(" ");
}
