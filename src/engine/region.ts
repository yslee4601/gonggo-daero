/**
 * 시·도, 시·군, 구로 나타낸 지역. 근무지 규칙(B)이 주소를 비교할 때 쓴다.
 *
 * 구는 두 가지다. 광역시의 구(자치구)는 그 자체가 시·군·구이고,
 * 도에 있는 시의 구(일반구, 예: 성남시 분당구)는 시 아래에 있다.
 * 구 이름만 봐서는 어느 쪽인지 알 수 없으므로, 확인할 수 없을 때는
 * 같다고도 다르다고도 하지 않는다.
 */
export interface Region {
  /** 짧은 시·도 이름. 예: "경기", "서울", "전남광주" */
  sido?: string;
  /** 시 또는 군. 예: "화성시", "진천군" */
  city?: string;
  /** 구. 예: "강남구"(자치구), "동탄구"(일반구) */
  gu?: string;
  /**
   * "성남 분당구"의 "성남"처럼 '시'가 빠진 채 구 앞에 적힌 말.
   * 무엇을 가리키는지 확인할 수 없어 비교에는 쓰지 않고, 글로 적을 때만 적힌 대로 쓴다.
   */
  cityWord?: string;
  /**
   * 시·도를 "광주"라고만 적어서, 광주광역시인지 경기도 광주시를 줄여 쓴 것인지 알 수 없다.
   * "광주광역시"라고 분명히 적었거나 뒤에 구가 붙어 있으면 이 표시가 없다.
   */
  unsureSido?: true;
}

interface Sido {
  /** 이 코드 안에서 쓰는 짧은 이름 */
  name: string;
  /** 실제로 쓰이는 이름만 적는다. 여기 없는 말은 시·도로 보지 않는다. */
  aliases: string[];
  /** 특별시·광역시처럼 바로 아래에 구(자치구)를 두는 곳 */
  hasOwnGu: boolean;
  /** 통합되어 지금은 이 시·도의 일부가 된 옛 시·도 */
  mergedInto?: string;
  /** 글로 적을 때 쓰는 이름. 없으면 짧은 이름을 쓴다. */
  label?: string;
}

/** 2026-07-01에 광주광역시와 전라남도가 합쳐져 생긴 시·도 */
const MERGED = "전남광주";

/**
 * 시·도 목록. 2026-07-01부터 광역 시·도는 16곳이다.
 *
 * - 광주광역시와 전라남도는 2026-07-01에 전남광주통합특별시(약칭 광주특별시)로 합쳐졌다.
 *   옛 주소와 옛 공고에는 통합 전 이름이 남아 있어서 따로 둔다. 옛 이름은 통합 전의
 *   더 좁은 범위를 뜻하므로, 옛 광주와 옛 전남을 서로 같은 곳으로 보지 않는다.
 * - '광주시'는 경기도 광주시일 수 있고, '제주시'는 제주도 아래의 시라서 넣지 않았다.
 *
 * 출처: 「전남광주통합특별시 설치를 위한 특별법」 제7조 제1항 ("전라남도와 광주광역시를
 * 각각 폐지하고 … 통합특별시를 … 설치하며, 약칭은 광주특별시로 한다").
 * 현준 쪽 Codex 검토(PR #4)가 알려 주었고, Claude Code가 2026-11-20에
 * 국가법령정보센터 화면에서 이 문장을 확인했다. '전남광주특별시'는 법에 있는 이름이
 * 아니라 신문 기사가 쓰는 줄임말이다. 사람이 원문을 한 번 더 확인해야 한다.
 *
 * 2025년까지의 시·도 17곳 이름은 KOSIS '행정구역 현황'(통계표 TX_315_2009_H1009,
 * 2025년, 예소가 2026-11-20에 내려받음)과 맞춰 봤다. 2026년에 바뀐 것은 그 표에 없다.
 */
const SIDOS: Sido[] = [
  { name: "서울", aliases: ["서울특별시", "서울시", "서울"], hasOwnGu: true },
  { name: "부산", aliases: ["부산광역시", "부산시", "부산"], hasOwnGu: true },
  { name: "대구", aliases: ["대구광역시", "대구시", "대구"], hasOwnGu: true },
  { name: "인천", aliases: ["인천광역시", "인천시", "인천"], hasOwnGu: true },
  { name: "대전", aliases: ["대전광역시", "대전시", "대전"], hasOwnGu: true },
  { name: "울산", aliases: ["울산광역시", "울산시", "울산"], hasOwnGu: true },
  { name: "세종", aliases: ["세종특별자치시", "세종시", "세종"], hasOwnGu: false },
  { name: "경기", aliases: ["경기도", "경기"], hasOwnGu: false },
  { name: "강원", aliases: ["강원특별자치도", "강원도", "강원"], hasOwnGu: false },
  { name: "충북", aliases: ["충청북도", "충북"], hasOwnGu: false },
  { name: "충남", aliases: ["충청남도", "충남"], hasOwnGu: false },
  { name: "전북", aliases: ["전북특별자치도", "전라북도", "전북"], hasOwnGu: false },
  { name: "경북", aliases: ["경상북도", "경북"], hasOwnGu: false },
  { name: "경남", aliases: ["경상남도", "경남"], hasOwnGu: false },
  { name: "제주", aliases: ["제주특별자치도", "제주도", "제주"], hasOwnGu: false },
  {
    name: MERGED,
    aliases: ["전남광주통합특별시", "전남광주특별시", "광주특별시", "전남광주"],
    hasOwnGu: true,
    label: "전남광주통합특별시",
  },
  // 2026-07-01 통합 전의 이름
  { name: "광주", aliases: ["광주광역시", "광주"], hasOwnGu: true, mergedInto: MERGED },
  { name: "전남", aliases: ["전라남도", "전남"], hasOwnGu: false, mergedInto: MERGED },
];

/**
 * 여러 곳에 같은 이름이 있는 시·군·구. 시·도 없이 이 이름만 적혀 있으면 어느 곳인지 알 수 없다.
 * '광주시'는 경기도 광주시일 수도, 광주광역시를 줄여 쓴 것일 수도 있다.
 *
 * 앞의 일곱 개는 KOSIS '행정구역 현황'(2025년)의 시·군·구 228곳에서
 * 여러 시·도에 있는 이름을 뽑은 것과 같다.
 */
const SHARED_NAMES = ["중구", "동구", "서구", "남구", "북구", "강서구", "고성군", "광주시"];

/**
 * 2026-07-01 인천 행정체제 개편 (2군·8구 → 2군·9구). 옛 구 이름 → 그 땅이 들어간 새 구.
 * - 중구 내륙 + 동구 → 제물포구, 중구 섬 지역 → 영종구
 * - 서구 → 경인 아라뱃길 남쪽은 서해구, 북쪽은 검단구
 *
 * 옛 구 하나가 새 구 하나로 그대로 바뀐 것이 아니다. 그래서 옛 이름을 새 이름으로
 * 바꿔 읽지 않고, 옛 이름과 새 이름이 만나면 같다고도 다르다고도 하지 않는다.
 * 어느 새 구인지는 동 단위 주소를 봐야 알 수 있는데, 동 목록은 넣지 않았다.
 *
 * 출처: 인천광역시 누리집의 행정체제 개편 안내 (https://www.incheon.go.kr/IC01070101).
 * Claude Code가 2026-11-20에 읽어 확인했다. 사람이 한 번 더 확인해야 한다.
 */
const INCHEON_2026: Record<string, string[]> = {
  중구: ["제물포구", "영종구"],
  동구: ["제물포구"],
  서구: ["서해구", "검단구"],
};

const CITY_NAME = /^[가-힣]+[시군]$/;
const GU_NAME = /^[가-힣]+구$/;
/** "성남시분당구"처럼 시와 구를 붙여 쓴 것 */
const CITY_AND_GU = /^([가-힣]+시)([가-힣]+구)$/;
/**
 * 시·군·구 뒤에 와도 되는 조각. 읍·면·동·리·가, 도로 이름, 번지, 층·호수뿐이다.
 * 예: "향남읍", "삼평동", "판교로", "판교로1", "12-3", "3층"
 */
const ADDRESS_TAIL =
  /^([가-힣A-Za-z0-9○-]*(읍|면|동|리|가|로|길|번지|번길|층|호)[0-9-]*|[0-9-]+)$/;
/** 주소의 뒷부분처럼 끝나지만 여러 곳을 함께 적을 때 쓰는 말 */
const ALTERNATIVE = /^(또는|혹은|및|아니면)$/;

export type Relation = "same" | "different" | "unknown";

export interface RegionComparison {
  relation: Relation;
  /**
   * 알 수 없는 까닭.
   * - no-sido: 여러 곳에 있는 이름인데 한쪽에 시·도가 없다
   * - renamed: 행정구역 개편으로 이름이 바뀐 곳일 수 있다
   * - merged: "광주"라고만 적어서, 옛 광주광역시인지 전남광주통합특별시 전체인지 알 수 없다
   */
  why?: "no-sido" | "renamed" | "merged";
}

function findSido(name: string | undefined): Sido | undefined {
  return SIDOS.find((sido) => sido.name === name);
}

/** "경기도", "경기" → "경기". 실제로 쓰이는 시·도 이름이 아니면 undefined. */
export function normalizeSido(name: string): string | undefined {
  const trimmed = name.trim();
  return SIDOS.find((sido) => sido.aliases.includes(trimmed))?.name;
}

/** 옛 시·도 이름을 지금의 시·도 이름으로 바꾼다. "전남" → "전남광주", "경기" → "경기" */
export function currentSido(sido: string): string {
  return findSido(sido)?.mergedInto ?? sido;
}

/** 시·군·구까지(또는 구까지) 적혀 있는지 */
export function isSpecific(region: Region): boolean {
  return region.city !== undefined || region.gu !== undefined;
}

function isPlaceName(token: string): boolean {
  return CITY_NAME.test(token) || GU_NAME.test(token);
}

/**
 * 시·도 이름으로 시작하지만 그 자체가 시·군·구 이름인 것. 나누면 안 된다.
 * KOSIS '행정구역 현황'(2025년)의 시·군·구 이름 가운데 여기에 해당하는 것은 부산진구뿐이다.
 */
const NOT_SIDO_PLUS_NAME = ["부산진구"];
/** 긴 이름부터 맞춰 본다. "경기도화성시"를 "경기" + "도화성시"로 나누지 않으려는 것이다. */
const SIDO_ALIASES = SIDOS.flatMap((sido) => sido.aliases).sort((a, b) => b.length - a.length);

/** "경기도화성시" → ["경기도", "화성시"]. 시·도 이름을 붙여 쓴 것이 아니면 그대로 둔다. */
function splitSido(token: string): string[] {
  // "서울특별시"처럼 그 자체가 시·도 이름이면 나눌 것이 없다 ("서울" + "특별시"가 아니다).
  if (SIDO_ALIASES.includes(token) || NOT_SIDO_PLUS_NAME.includes(token)) return [token];
  for (const alias of SIDO_ALIASES) {
    if (!token.startsWith(alias)) continue;
    const rest = token.slice(alias.length);
    if (isPlaceName(rest)) return [alias, rest];
  }
  return [token];
}

/**
 * 붙여 쓴 이름을 나누고, 같은 곳을 다르게 적은 이름을 하나로 맞춘다.
 * "성남시분당구" → ["성남시", "분당구"], "서울강남구" → ["서울", "강남구"],
 * "수원특례시" → ["수원시"]
 */
export function splitUnits(token: string): string[] {
  const joined = token.match(CITY_AND_GU);
  const parts = joined ? [joined[1], joined[2]] : [token];
  return parts.flatMap(splitSido).map((part) => part.replace(/특례시$/, "시"));
}

/**
 * 시·군·구 이름 조각들을 지역으로 옮긴다. 읽은 조각의 수를 돌려준다. 읽지 못했으면 0.
 * 조각은 splitUnits로 미리 나눈 것이어야 한다.
 * ["화성시", "동탄구", "○○로"] → { city: "화성시", gu: "동탄구" }, 2
 */
function readUnits(tokens: string[], region: Region): number {
  // "성남 분당구"처럼 시 이름에 '시'가 빠져 있으면 뒤의 구부터 읽는다.
  const skip =
    tokens.length >= 2 && !isPlaceName(tokens[0]) && GU_NAME.test(tokens[1]) ? 1 : 0;
  const first = tokens[skip];
  const second = tokens[skip + 1];
  if (first === undefined) return 0;

  let city: string | undefined;
  let gu: string | undefined;
  if (CITY_NAME.test(first)) {
    city = first;
    if (first.endsWith("시") && second !== undefined && GU_NAME.test(second)) gu = second;
  } else if (GU_NAME.test(first)) {
    gu = first;
  } else {
    return 0;
  }
  const count = skip + (city !== undefined && gu !== undefined ? 2 : 1);

  // "광주시 광산구"는 광주광역시의 광산구다 (경기도 광주시에는 구가 없다).
  if (city === "광주시" && gu !== undefined) {
    // 시·도 칸에 다른 시·도가 적혀 있으면 어느 쪽인지 알 수 없다.
    if (region.sido !== undefined && region.sido !== "광주") return 0;
    region.sido = "광주";
    region.gu = gu;
    return count;
  }
  if (city !== undefined) region.city = city;
  if (gu !== undefined) region.gu = gu;
  if (skip === 1) region.cityWord = tokens[0];
  return count;
}

/**
 * 읽고 남은 조각이 주소의 뒷부분인지. 아니면 값을 다 읽은 것이 아니다.
 * "성남시 또는 화성시"의 "또는"·"화성시", "성남시 아니면 화성"의 "아니면"·"화성",
 * "성남시 일대"의 "일대"는 주소의 뒷부분이 아니다.
 */
function isAddressTail(token: string): boolean {
  const bare = token.replace(/[()[\],.]/g, "");
  return ADDRESS_TAIL.test(bare) && !ALTERNATIVE.test(bare);
}

/**
 * 시·도와 시·군·구로 적힌 글을 지역으로 옮긴다.
 * complete는 넘겨받은 글을 빠짐없이 읽었는지다.
 */
function readRegion(sido?: string, sigungu?: string): { region: Region; complete: boolean } {
  const region: Region = {};
  let complete = true;

  const sidoText = sido?.trim() ?? "";
  if (sidoText !== "") {
    const normalized = normalizeSido(sidoText);
    if (normalized) region.sido = normalized;
    else complete = false;
  }

  let tokens = (sigungu ?? "").trim().split(/\s+/).filter(Boolean).flatMap(splitUnits);
  const wroteOnlyGwangju = sidoText === "광주" || tokens[0] === "광주";
  if (tokens.length > 0) {
    // "서울시", "세종시"처럼 시·도를 시·군·구 자리에 적은 경우 ("서울시강남구"도 여기로 온다)
    const asSido = normalizeSido(tokens[0]);
    if (asSido) {
      // 시·도 칸과 서로 다른 시·도가 적혀 있으면 어느 쪽인지 알 수 없다.
      if (region.sido !== undefined && region.sido !== asSido) complete = false;
      region.sido ??= asSido;
      tokens = tokens.slice(1);
    }
    if (tokens.length > 0) {
      const count = readUnits(tokens, region);
      // 읽지 못했거나, 읽고 남은 조각이 주소의 뒷부분이 아니면 다 읽은 것이 아니다.
      if (count === 0 || !tokens.slice(count).every(isAddressTail)) complete = false;
    }
  }
  if (wroteOnlyGwangju && region.sido === "광주" && !isSpecific(region)) {
    region.unsureSido = true;
  }
  return { region, complete };
}

/**
 * 공고 문장에서 정리해 넘겨받은 시·도와 시·군·구를 같은 모양으로 맞춘다.
 * 시·군·구 칸에는 "화성시", "동탄구", "성남시 분당구"처럼 올 수 있다.
 * 알아볼 수 없는 값은 버린다. 버린 것이 있는지는 canReadRegion으로 안다.
 */
export function regionOf(sido?: string, sigungu?: string): Region {
  return readRegion(sido, sigungu).region;
}

/**
 * 넘겨받은 시·도와 시·군·구를 빠짐없이 읽었는지.
 * "판교"(시·군·구가 아님)나 "성남"('시'가 빠짐)처럼 읽지 못한 말이 있으면 false다.
 */
export function canReadRegion(sido?: string, sigungu?: string): boolean {
  return readRegion(sido, sigungu).complete;
}

/**
 * 공식 주소에서 지역을 읽는다. 공식 주소는 시·도부터 적혀 있어야 한다.
 * 시·도로 시작하지 않는 주소는 어느 시·도인지 확인할 수 없으므로 읽지 않는다.
 * 예: "경기도 화성시 동탄구 ○○로 1" → { sido: "경기", city: "화성시", gu: "동탄구" }
 */
export function regionOfAddress(address: string): Region {
  // 우편번호처럼 한글로 시작하지 않는 조각은 건너뛴다. 괄호 안의 동 이름은 따로 뗀다.
  const tokens = address.split(/[\s,()[\]]+/).filter((token) => /^[가-힣]/.test(token));
  const { region } = readRegion(undefined, tokens.join(" "));
  return region.sido === undefined ? {} : region;
}

/** 이름이 같은 두 곳이 정말 같은 곳인지: 여러 곳에 있는 이름이면 시·도가 둘 다 있어야 안다. */
function sameNamed(name: string, a: Region, b: Region): RegionComparison {
  const missingSido = a.sido === undefined || b.sido === undefined;
  if (missingSido && SHARED_NAMES.includes(name)) {
    return { relation: "unknown", why: "no-sido" };
  }
  return { relation: "same" };
}

function isIncheonRenamed(a: Region, b: Region): boolean {
  if (a.sido !== "인천" && b.sido !== "인천") return false;
  if (a.gu === undefined || b.gu === undefined) return false;
  return (
    (INCHEON_2026[a.gu]?.includes(b.gu) ?? false) ||
    (INCHEON_2026[b.gu]?.includes(a.gu) ?? false)
  );
}

/**
 * 통합특별시 안에서 옛 광주 땅인지 옛 전남 땅인지. 통합특별시와 상관없는 곳이면 undefined.
 *
 * 옛 광주광역시에는 구만, 옛 전라남도에는 시·군만 있었다. 그래서 시·군이 적혀 있으면
 * 옛 전남 땅이고, 구만 적혀 있으면 옛 광주 땅이다. 시·도 이름을 옛 이름으로 썼는지
 * 새 이름으로 썼는지와 상관없이 같은 답이 나온다. 시·도만 적혀 있으면 적힌 이름을 따른다.
 */
function legacyArea(region: Region): "광주" | "전남" | "either" | undefined {
  if (region.sido === undefined || currentSido(region.sido) !== MERGED) return undefined;
  if (region.city !== undefined) return "전남";
  if (region.gu !== undefined) return "광주";
  return region.sido === MERGED ? "either" : (region.sido as "광주" | "전남");
}

/** 두 지역의 시·도가 같은 곳일 수 있는지. 한쪽에 시·도가 없으면 같을 수 있다고 본다. */
function sidoCanMatch(a: Region, b: Region): boolean {
  if (a.sido === undefined || b.sido === undefined) return true;
  const areaA = legacyArea(a);
  const areaB = legacyArea(b);
  if (areaA !== undefined && areaB !== undefined) {
    return areaA === "either" || areaB === "either" || areaA === areaB;
  }
  return a.sido === b.sido;
}

/**
 * '광주'·'광주시'라고만 적은 표기(bare)가 other와 같은 곳일 수도 있으면 "알 수 없다"를 돌려준다.
 * 이런 표기는 옛 광주광역시일 수도, 전남광주통합특별시(약칭 광주특별시) 전체일 수도,
 * 경기도 광주시일 수도 있어서 다르다고 단정하지 않는다 (두 사람이 정함, PR #4).
 */
function gwangjuDoubt(bare: Region, other: Region): RegionComparison | undefined {
  // "광주광역시"라고 분명히 적은 것은 해당하지 않는다.
  if (bare.unsureSido) {
    // "광주" ↔ 경기도 광주시 (또는 경기도)
    if (other.city === "광주시" || (other.sido === "경기" && !isSpecific(other))) {
      return { relation: "unknown" };
    }
    // "광주" ↔ 통합특별시의 옛 전남 땅. "광주"가 통합특별시를 줄여 쓴 것이면 같은 곳일 수 있다.
    if (legacyArea(other) === "전남") return { relation: "unknown", why: "merged" };
  }
  // "광주시" ↔ 광주광역시(또는 통합특별시의 옛 광주 땅)
  if (bare.sido === undefined && bare.city === "광주시" && bare.gu === undefined) {
    const area = legacyArea(other);
    if (area === "광주" || area === "either") return { relation: "unknown" };
  }
  return undefined;
}

/** 구가 그 자체로 시·군·구인지(광역시의 자치구) */
function isOwnGu(region: Region): boolean {
  return region.city === undefined && (findSido(region.sido)?.hasOwnGu ?? false);
}

/** 시(또는 군)를 적은 쪽과, 구만 적은 쪽을 비교한다. */
function compareCityWithGu(withCity: Region, guOnly: Region): RegionComparison {
  // 구는 군 아래에 있을 수 없고, 광역시의 구는 시 아래에 있을 수 없다.
  if (withCity.city?.endsWith("군") || isOwnGu(guOnly)) {
    return { relation: "different" };
  }
  if (withCity.gu !== undefined && withCity.gu === guOnly.gu) {
    return sameNamed(withCity.gu, withCity, guOnly);
  }
  // 그 시에 속한 구일 수도 있다.
  return { relation: "unknown" };
}

/**
 * 두 지역이 시·군·구 수준에서 같은 곳인지 본다.
 * 확인할 수 없으면 "unknown"이다. 같다고도 다르다고도 단정하지 않는다.
 */
export function compareRegions(a: Region, b: Region): RegionComparison {
  const doubt = gwangjuDoubt(a, b) ?? gwangjuDoubt(b, a);
  if (doubt) return doubt;
  if (!sidoCanMatch(a, b)) return { relation: "different" };

  if (!isSpecific(a) || !isSpecific(b)) {
    // 세종은 시·군·구가 없어서 시·도가 곧 가장 자세한 주소다.
    const bothSejong = a.sido === "세종" && b.sido === "세종";
    return { relation: bothSejong && !isSpecific(a) && !isSpecific(b) ? "same" : "unknown" };
  }

  if (isIncheonRenamed(a, b)) return { relation: "unknown", why: "renamed" };

  if (a.city !== undefined && b.city !== undefined) {
    return a.city === b.city ? sameNamed(a.city, a, b) : { relation: "different" };
  }
  if (a.city !== undefined) return compareCityWithGu(a, b);
  if (b.city !== undefined) return compareCityWithGu(b, a);

  // 양쪽 모두 구만 적었다.
  if (a.gu === b.gu) return sameNamed(a.gu as string, a, b);
  // 한쪽이 광역시의 구로 확인되면, 이름이 다른 구는 다른 곳이다.
  if (isOwnGu(a) || isOwnGu(b)) return { relation: "different" };
  // 같은 시에 속한 구들일 수도 있다.
  return { relation: "unknown" };
}

/** { sido: "경기", city: "화성시", gu: "동탄구" } → "경기 화성시 동탄구" */
export function describeRegion(region: Region): string {
  const sido = findSido(region.sido);
  return [sido?.label ?? region.sido, region.city ?? region.cityWord, region.gu]
    .filter(Boolean)
    .join(" ");
}
