import { isShowableFact } from "@/lib/company/schema";
import type { CompanyFact, Evidence, Verdict } from "@/types";
import { withDirection, withTopic } from "./korean";
import { postingEvidence, type PostingMark } from "./marks";
import {
  canReadRegion,
  compareRegions,
  currentSido,
  describeRegion,
  isSpecific,
  normalizeSido,
  regionOf,
  regionOfAddress,
  splitUnits,
  type Region,
  type RegionComparison,
} from "./region";

/** 공고에서 뽑은 근무지 문장 하나와, 그 문장에서 정리한 지역. */
export interface LocationMark extends PostingMark {
  /** 인용문이 속한 원문의 줄. 입력 단계에서 그 줄을 찾은 경우에 사용한다. */
  sourceLine?: string;
  /** 문장에 적힌 시·도. 예: "경기", "경기도" */
  sido?: string;
  /** 문장에 적힌 시·군·구. 예: "화성시", "동탄구", "성남시 분당구" */
  sigungu?: string;
  /**
   * 지역 없이 이렇게만 적힌 경우.
   * "협의"는 일할 지역을 협의해서 정한다고 적힌 경우다. "연봉 협의"처럼 근무지가 아닌 것의
   * 협의는 해당하지 않는다 (두 사람이 정함, 기준 문서 4-2 B).
   */
  vague?: "본사" | "협의";
}

/** 공고 문장 하나가 가리키는 곳 */
interface Stated {
  mark: LocationMark;
  /** 문장에서 읽은 지역. '본사'·'협의'는 빈 지역이다. */
  region: Region;
  /** 이유와 질문에 적을 표기. 예: "경기 화성시", "본사" */
  label: string;
}

/** 판정에 쓸 수 있는 공식 사업장 한 곳. 같은 주소를 준 사실은 하나로 묶는다. */
interface Site {
  facts: CompanyFact[];
  region: Region;
  isHq: boolean;
}

const ADDRESS_KEYS = ["hq_address", "site_address"];

function hasRegion(region: Region): boolean {
  return region.sido !== undefined || isSpecific(region);
}

/** 판정에 쓰려면 시·도와 시·군·구를 모두 읽을 수 있어야 한다. 세종에는 시·군·구가 없다. */
function isUsable(region: Region): boolean {
  return region.sido !== undefined && (isSpecific(region) || region.sido === "세종");
}

/**
 * 같은 주소인지 가리는 열쇠. 다음 차이는 무시한다.
 * - 괄호 안에 적힌 우편번호, 동 이름, 건물 이름: "(13494)", "(삼평동)", "(본관)"
 * - 띄어쓰기와 붙여 쓰기: "성남시분당구", "○○로1"
 * - 시·도 표기: 경기도/경기, 옛 이름/새 이름
 * 층이나 호수가 다르면 다른 주소로 센다. 그래서 "(3층)", "(301호)"처럼
 * 층·호수가 적힌 괄호는 지우지 않고 괄호만 벗긴다 ("(3층)"과 "3층"은 같은 층이다).
 */
function addressKey(address: string): string {
  const tokens = address
    .replace(/[([][^)\]]*[)\]]/g, (inside) =>
      /\d\s*[층호]/.test(inside) ? ` ${inside.slice(1, -1)} ` : " ",
    )
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .flatMap(splitUnits);
  while (tokens.length > 0 && !/^[가-힣]/.test(tokens[0])) tokens.shift();
  const sido = tokens[0] === undefined ? undefined : normalizeSido(tokens[0]);
  if (sido) tokens[0] = currentSido(sido);
  // "○○로 1"과 "○○로1"은 같은 주소다.
  return tokens.join(" ").replace(/(?<=[^\s\d])\s+(?=\d)/g, "");
}

/**
 * 회사 사실에서 판정에 쓸 사업장을 고른다.
 * - 2차 출처(secondary)와 확인자가 비어 있는 값은 쓰지 않는다 (기준 문서 7장).
 * - 시·도와 시·군·구를 읽지 못한 주소는 쓰지 않고 unreadable에 따로 모은다.
 * - 같은 주소가 여러 번 들어 있으면 한 곳으로 센다. 그중 하나라도 본사 주소면 본사다.
 * - 같은 시·군·구에 있어도 주소가 다르면 다른 곳이다.
 */
function readSites(facts: CompanyFact[]): { sites: Site[]; unreadable: CompanyFact[] } {
  const byAddress = new Map<string, Site>();
  const unreadable: CompanyFact[] = [];
  for (const fact of facts) {
    if (
      !ADDRESS_KEYS.includes(fact.key) ||
      fact.level !== "official" ||
      !isShowableFact(fact)
    ) {
      continue;
    }
    const region = regionOfAddress(fact.value);
    if (!isUsable(region)) {
      unreadable.push(fact);
      continue;
    }
    const key = addressKey(fact.value);
    const site = byAddress.get(key);
    if (site) {
      site.facts.push(fact);
      site.isHq ||= fact.key === "hq_address";
    } else {
      byAddress.set(key, { facts: [fact], region, isHq: fact.key === "hq_address" });
    }
  }
  return { sites: [...byAddress.values()], unreadable };
}

function officialEvidence(site: Site): Evidence[] {
  return site.facts.map((fact) => {
    const evidence: Evidence = {
      kind: "official",
      text: fact.value,
      sourceName: fact.sourceName,
      asOf: fact.asOf,
    };
    if (fact.sourceUrl !== undefined) evidence.sourceUrl = fact.sourceUrl;
    return evidence;
  });
}

/** 사업장 지역을 "경기 성남시 분당구, 충북 진천군"처럼 적는다. 같은 지역은 한 번만. */
function listPlaces(sites: Site[]): string {
  return [...new Set(sites.map((site) => describeRegion(site.region)))].join(", ");
}

/** 지역이 사업장들 가운데 어느 하나와 같은지, 모두와 다른지, 알 수 없는지 */
function relationToAny(region: Region, sites: Site[]): RegionComparison {
  const comparisons = sites.map((site) => compareRegions(region, site.region));
  if (comparisons.some((item) => item.relation === "same")) return { relation: "same" };
  if (comparisons.every((item) => item.relation === "different")) return { relation: "different" };
  return comparisons.find((item) => item.why !== undefined) ?? { relation: "unknown" };
}

/**
 * 공고 문장이 사업장과 같은 곳인지 확인되지 않아서 ①을 막는지.
 * 시·도만 적은 문장은 어긋나지만 않으면 막지 않는다. 다만 '광주'라고만 적은 문장은
 * 통합특별시를 뜻하는지 알 수 없으므로 막는다.
 */
function blocksConfirm(entry: Stated, comparison: RegionComparison): boolean {
  return (
    comparison.relation === "unknown" &&
    (isSpecific(entry.region) || comparison.why === "merged")
  );
}

/** 가장 자세히 적은 문장. 시·군, 구, 시·도 순으로 따지고, 같으면 먼저 나온 것. */
function mostSpecific(stated: Stated[]): Stated {
  const score = ({ region }: Stated) =>
    (region.city !== undefined ? 4 : 0) +
    (region.gu !== undefined ? 2 : 0) +
    (region.sido !== undefined ? 1 : 0);
  return stated.reduce((best, entry) => (score(entry) > score(best) ? entry : best));
}

/**
 * other에 적힌 지역이 primary에 적힌 지역 안에 드는 것으로 볼 수 있는지.
 * 아니라면 두 표기가 같은 곳인지 확인되지 않은 것이므로 따로 물어야 한다.
 */
function isCoveredBy(other: Region, primary: Region): boolean {
  if (isSpecific(other)) return compareRegions(other, primary).relation === "same";
  // other는 시·도만 적었다 (다른 시·도였다면 앞에서 ②가 됐다).
  // 시·군 이름은 스스로 어디인지 드러나지만, 구 이름만으로는 알 수 없다.
  return primary.sido !== undefined || primary.city !== undefined;
}

/**
 * 지역 표기와 '본사' 표기가 한 문장에서 한 곳을 가리키는가 ('서울 강남구 본사', '본사(서울 강남구 테헤란로)').
 * 같은 게시본의 같은 문장이고, 원문에서 지역 이름 바로 뒤에 '본사'가 오거나 '본사(' 괄호 안에 지역 이름이 있을 때만 그렇다.
 * '본사 또는 서울 강남구 물류센터', '서울 강남구 지점 또는 본사'는 한 문장이어도 서로 다른 곳일 수 있다.
 */
function writtenTogether(places: Stated[], hq: Stated): boolean {
  const [place] = places;
  const line = hq.mark.sourceLine ?? hq.mark.text;
  if (!places.every(({ mark, label }) =>
    label === place.label && mark.where === hq.mark.where &&
    mark.sourceName === hq.mark.sourceName && mark.sourceUrl === hq.mark.sourceUrl &&
    mark.asOf === hq.mark.asOf && (mark.sourceLine ?? mark.text) === line
  )) return false;
  // 괄호에 출근 횟수만 고르는 말이 있으면 근무지 선택으로 세지 않는다.
  const workplace = line.replace(/[(（]\s*(?:주|월)?\s*\d+\s*(회|일)(?:\s*(?:또는|혹은|아니면)\s*(?:주|월)?\s*\d+\s*\1)+\s*(?:출근|근무|방문)?\s*[)）]/g, " ");
  // 시간·요일만 적힌 독립된 칸은 주소의 일부가 아니다. 다른 지점이나 배치 안내는 남긴다.
  const scheduleField = /^(?:근무\s*(?:시간|요일)|출근\s*시간|퇴근\s*시간)\s*[:：]\s*(?:[\d\s:：.~∼～–—(),-]|오전|오후|주중|주말|평일|요일|[월화수목금토일시분주]|부터|까지|또는|혹은|아니면)+$/;
  const fields = workplace.split("/").map((field) => field.trim()).filter((field) => !scheduleField.test(field));
  if (fields.length === 0 || fields.length > 2 || fields.some((field) => /또는|혹은|아니면/.test(field))) return false;

  // 원문의 ‘서울특별시’, ‘수원특례시’ 등도 표시명과 같은 단위로 비교한다.
  const units = (name: string) => name.trim().split(/\s+/).flatMap(splitUnits).map((word) => normalizeSido(word) ?? word).join(" ");
  const expected = units(place.label);
  const [first, detail] = fields;
  let text = first;
  if (detail !== undefined) {
    // 첫 칸에 ‘지점’ 등이 더 적혔으면 같은 지역이어도 다른 사업장일 수 있다.
    const area = /^근무지\s*[:：]\s*(.+)$/.exec(first);
    const workplaceDetail = /^상세\s*근무지\s*[:：]\s*(.+)$/.exec(detail);
    if (!area || !workplaceDetail || units(area[1]) !== expected) return false;
    text = workplaceDetail[1];
  }

  const splitQuotes = places.some(({ mark }) => mark.text !== hq.mark.text);
  if (splitQuotes || detail !== undefined) {
    // 인용 범위가 달라도, 같은 원문의 칸 전체가 ‘지역 본사’ 또는 ‘본사(주소)’인지 확인할 수 있다.
    text = text.replace(/^(?:상세\s*)?근무지\s*[:：]\s*/, "").trim();
    if (!/^본사\s*[(（][^()（）]+[)）]$/.test(text)) {
      return text.endsWith("본사") && units(text.slice(0, -2)) === expected;
    }
  } else {
    // 두 표기가 같은 구절을 인용했으면 같은 줄의 다른 문장을 근거로 삼지 않는다.
    text = hq.mark.text;
  }
  for (const match of text.matchAll(/본사/g)) {
    const before = text.slice(0, match.index).split(/[^가-힣 \t]+/).at(-1) ?? "";
    const prefix = units(before);
    if (prefix === expected || prefix.endsWith(" " + expected)) return true;

    // 괄호 속에 지역이 단순히 언급된 경우와 실제 주소를 구분한다.
    const address = /^\s*[(（]([^()（）]+)[)）]/.exec(text.slice(match.index + match[0].length))?.[1].trim();
    if (address && canReadRegion(undefined, address)) {
      const written = regionOf(undefined, address);
      if ((["sido", "city", "cityWord", "gu"] as const).every((key) => !place.region[key] || place.region[key] === written[key])) return true;
    }
  }
  return false;
}

/** "제목은 화성시, 근무지는 분당구로 되어 있는데, 실제로 일하는 곳은 어디인가요?" */
function askWhichPlace([a, b]: [Stated, Stated]): string {
  return `${withTopic(a.mark.where)} ${a.label}, ${withTopic(b.mark.where)} ${withDirection(b.label)} 되어 있는데, 실제로 일하는 곳은 어디인가요?`;
}

/** "제목은 '화성시', 근무지는 '분당구'" */
function summarize(entries: Stated[]): string {
  return entries.map((entry) => `${withTopic(entry.mark.where)} '${entry.label}'`).join(", ");
}

function verdict(
  code: Verdict["code"],
  reason: string,
  evidence: Evidence[],
  questions: string[],
  headline: string,
): Verdict {
  return { condition: "location", code, reason, evidence, questions, aiWritten: [], headline };
}

/** 첫 줄에 쓰는 말 */
const DIFFER_HEADLINE = "근무지가 다르게 적혀 있어요";
const CHECK_HEADLINE = "근무지를 확인해야 해요";
const NEGOTIABLE_HEADLINE = "근무지는 협의로 정한다고 적혀 있어요";
const WHICH_SITE_HEADLINE = "어느 사업장인지 공고만으로는 알 수 없어요";

/**
 * 판정 규칙 B: 실제 근무지 (기준 문서 4-2 B).
 *
 * 보는 순서
 * 1. 공고 안에서 지역 표기가 서로 다르면 ② 불일치.
 * 2. 넘겨받은 시·도·시·군·구 값을 읽지 못한 문장이 있으면 ④. 그 문장을 빼고 판정하지 않는다.
 * 3. 공고에 근무지가 없으면 ④ 근거 부족.
 * 4. 지역 표기와 '본사'·'협의'가 함께 있으면 서로 맞는지 먼저 본다.
 *    '본사'가 어디인지는 공식 자료의 본사 주소로 안다. 어긋나면 ②, 확인되지 않으면 ④.
 * 5. 공고의 지역이 공식 사업장과 같은 시·군·구면 ① 확인. 본사와 다르면 그렇게 적는다.
 * 6. 공식 주소로 보아 공고의 표기들이 서로 다른 곳을 가리키면 ② 불일치.
 * 7. 같은 곳인지 확인할 수 없거나 공식 사업장 목록에 없으면 ④ 근거 부족.
 * 8. 공고가 '본사', '협의', 시·도까지만 적었으면: 어느 사업장인지 알 수 없을 때 ③ 비교 곤란.
 *
 * 공고의 여러 문장에 나뉘어 적힌 지역을 하나로 합쳐 새 지명을 만들지 않는다.
 * 문장마다 따로 비교하고, 같은 곳인지 확인되지 않으면 원문 그대로 묻는다.
 */
export function judgeLocation(marks: LocationMark[], facts: CompanyFact[]): Verdict {
  const stated: Stated[] = []; // 지역을 읽은 문장
  const vague: Stated[] = []; // '본사', '협의'라고만 적은 문장
  const shown: Stated[] = []; // 위 둘을 공고에 적힌 순서대로
  const unread: LocationMark[] = []; // 넘겨받은 값을 읽지 못한 문장
  for (const mark of marks) {
    const hasValue = Boolean(mark.sido?.trim() || mark.sigungu?.trim());
    if (hasValue && !canReadRegion(mark.sido, mark.sigungu)) {
      unread.push(mark);
      continue;
    }
    const region = regionOf(mark.sido, mark.sigungu);
    if (hasRegion(region)) {
      stated.push({ mark, region, label: describeRegion(region) });
      shown.push(stated[stated.length - 1]);
    } else if (mark.vague !== undefined) {
      vague.push({ mark, region: {}, label: mark.vague });
      shown.push(vague[vague.length - 1]);
    }
  }
  const inOrder = (a: Stated, b: Stated): [Stated, Stated] =>
    shown.indexOf(a) <= shown.indexOf(b) ? [a, b] : [b, a];

  // 1. 공고 안에서 서로 어긋나는 지역 표기
  for (let i = 0; i < stated.length; i += 1) {
    for (let j = i + 1; j < stated.length; j += 1) {
      if (compareRegions(stated[i].region, stated[j].region).relation === "different") {
        return verdict(
          "CONFLICT",
          `${summarize(stated)}입니다. 공고 안에서 근무지 표기가 서로 다릅니다.`,
          stated.map((entry) => postingEvidence(entry.mark)),
          [askWhichPlace([stated[i], stated[j]])],
          DIFFER_HEADLINE,
        );
      }
    }
  }

  // 2. 읽지 못한 문장을 빼고 판정하면 틀린 ①이 나올 수 있다.
  if (unread.length > 0) {
    return verdict(
      "NO_EVIDENCE",
      "공고의 근무지 문장 가운데 시·도나 시·군·구를 읽지 못한 것이 있어 공식 주소와 대조하지 못했습니다.",
      marks.map(postingEvidence),
      ["실제로 일하는 곳은 어디인가요?"],
      CHECK_HEADLINE,
    );
  }

  // 3. 공고에 대조할 근무지가 없다. 공고에 적힌 문장은 그대로 보여 준다.
  if (shown.length === 0) {
    return verdict(
      "NO_EVIDENCE",
      marks.length === 0
        ? "공고에서 근무지 문장을 찾지 못했습니다."
        : "공고의 근무지 문장에서 시·군·구를 알 수 없어 공식 주소와 대조하지 못했습니다.",
      marks.map(postingEvidence),
      ["실제로 일하는 곳은 어디인가요?"],
      CHECK_HEADLINE,
    );
  }

  const posting = shown.map((entry) => postingEvidence(entry.mark));
  const { sites, unreadable } = readSites(facts);
  const allSites = sites.flatMap(officialEvidence);
  const unreadableHq = unreadable.some((fact) => fact.key === "hq_address");

  const noSites = (question: string, headline: string): Verdict =>
    verdict(
      "NO_EVIDENCE",
      unreadable.length > 0
        ? "이 회사의 공식 주소에서 시·도와 시·군·구를 읽지 못해 공고의 근무지를 대조하지 못했습니다."
        : "미리 검증한 회사 주소와 대조하지 못해 공고에 적힌 근무지만 표시했어요.",
      posting,
      [question],
      headline,
    );

  const notFound = (placeName: string): Verdict =>
    verdict(
      "NO_EVIDENCE",
      `공고의 근무지(${placeName})를 확인된 공식 사업장 주소에서 찾지 못했습니다.`,
      [...posting, ...allSites],
      [`공고에 적힌 ${placeName} 근무지는 어떤 사업장인가요?`],
      `공고의 근무지는 ${placeName} · 확인된 공식 사업장 목록에 없어요`,
    );

  /** 8. '본사', '협의'라고만 적은 경우 (시·도만 함께 적은 경우도 여기로 온다) */
  const judgeVague = (): Verdict => {
    const kinds = new Set(vague.map((entry) => entry.label));
    if (sites.length === 0) {
      return noSites(
        "실제 근무지는 어디인가요?",
        kinds.has("협의") ? NEGOTIABLE_HEADLINE : "공고의 근무지는 본사 · 공식 주소와는 대조하지 못했어요",
      );
    }

    // 사업장이 여러 곳이면 어느 곳인지 알 수 없다.
    if (sites.length >= 2) {
      // '본사'·'협의'가 맨 뒤에 오게 적는다 (받침이 없어 '라고'가 맞는다).
      const wrote = [...new Set([...stated, ...vague].map((entry) => `'${entry.label}'`))];
      return verdict(
        "NOT_COMPARABLE",
        `공고는 근무지를 ${wrote.join(", ")}라고만 적었고, 확인된 공식 사업장은 ${sites.length}곳(${listPlaces(sites)})입니다. 어느 사업장인지 공고만으로는 알 수 없습니다.`,
        [...posting, ...allSites],
        ["실제 근무지는 어느 사업장인가요?"],
        WHICH_SITE_HEADLINE,
      );
    }

    const [onlySite] = sites;
    if (kinds.has("협의")) {
      return verdict(
        "NO_EVIDENCE",
        kinds.has("본사")
          ? "공고에 근무지가 '본사'와 '협의'로 함께 적혀 있어, 일하는 곳이 정해져 있는지 알 수 없습니다."
          : "공고는 근무지를 '협의'라고만 적어, 일하는 곳이 정해져 있지 않습니다.",
        posting,
        ["실제 근무지는 어디인가요?"],
        NEGOTIABLE_HEADLINE,
      );
    }
    if (onlySite.isHq) {
      return verdict(
        "CONFIRMED",
        `공고의 근무지는 '본사'이고, 공식 자료의 본사 주소는 ${describeRegion(onlySite.region)}입니다.`,
        [...posting, ...allSites],
        [],
        `본사 · 공식 본사 주소는 ${describeRegion(onlySite.region)}`,
      );
    }
    return verdict(
      "NO_EVIDENCE",
      unreadableHq
        ? "공고는 근무지를 '본사'라고만 적었는데, 공식 자료의 본사 주소에서 시·도와 시·군·구를 읽지 못했습니다."
        : "공고는 근무지를 '본사'라고만 적었는데, 확인된 공식 자료에 본사 주소가 없습니다.",
      [...posting, ...allSites],
      ["본사는 어디에 있나요?"],
      CHECK_HEADLINE,
    );
  };

  if (stated.length === 0) return judgeVague();

  // 4. 지역 표기와 '본사'·'협의'가 함께 적힌 경우. '본사'·'협의' 문장을 빼고 판정하지 않는다.
  if (vague.length > 0) {
    const negotiable = vague.find((entry) => entry.label === "협의");
    if (negotiable) {
      return verdict(
        "NO_EVIDENCE",
        `${summarize(shown)}입니다. 일하는 곳이 정해져 있는지 공고만으로는 알 수 없습니다.`,
        [...posting, ...allSites],
        [askWhichPlace(inOrder(stated[0], negotiable))],
        NEGOTIABLE_HEADLINE,
      );
    }

    // 여기부터 vague는 모두 '본사'다. 본사가 어디인지는 공식 자료의 본사 주소로 안다.
    const hqMark = vague[0];
    const hqSites = sites.filter((site) => site.isHq);
    if (hqSites.length === 0) {
      const why = unreadableHq
        ? "공식 자료의 본사 주소에서 시·도와 시·군·구를 읽지 못해"
        : "대조할 회사의 확인된 본사 주소가 없어";
      // 한 문장에 지역과 '본사'를 함께 적은 것('근무지: 서울 강남구 본사')은 표기 하나다.
      // 원문 검사가 지역 표기와 '본사' 표기 둘로 나눠 넘기지만, 이유와 질문에서 두 표기처럼 되풀이해 말하지 않는다
      // ("근무지는 '서울 강남구', 근무지는 '본사'입니다"). 판정(④)은 같다.
      const [only] = stated;
      if (vague.length === 1 && writtenTogether(stated, hqMark)) {
        // 같은 원문 조각은 한 번만, 일반 근무지와 상세 근무지를 따로 인용했으면 둘 다 보여 준다.
        const quotes = new Map(shown.map(({ mark }) => [mark.text, mark]));
        return verdict(
          "NO_EVIDENCE",
          `공고의 근무지는 '${only.label} 본사'입니다. ${why}, 본사가 ${only.label}에 있는지 확인하지 못했습니다.`,
          [...Array.from(quotes.values(), postingEvidence), ...allSites],
          [`공고에 적힌 본사는 ${only.label}에 있나요? 실제로 일하는 곳도 그곳인가요?`],
          `공고의 근무지는 ${only.label} 본사 · 공식 주소와는 대조하지 못했어요`,
        );
      }
      return verdict(
        "NO_EVIDENCE",
        `${summarize(shown)}입니다. ${why}, 두 표기가 같은 곳인지 확인하지 못했습니다.`,
        [...posting, ...allSites],
        [askWhichPlace(inOrder(stated[0], hqMark))],
        CHECK_HEADLINE,
      );
    }

    const hqPlace = listPlaces(hqSites);
    const toHq = stated.map((entry) => relationToAny(entry.region, hqSites));
    const differing = stated.find((_, index) => toHq[index].relation === "different");
    if (differing) {
      return verdict(
        "CONFLICT",
        `${summarize(shown)}입니다. 공식 자료의 본사 주소(${hqPlace})로 보면 두 표기가 서로 다른 곳을 가리킵니다.`,
        [...posting, ...hqSites.flatMap(officialEvidence)],
        [askWhichPlace(inOrder(differing, hqMark))],
        DIFFER_HEADLINE,
      );
    }
    const unconfirmed = stated.find((entry, index) => blocksConfirm(entry, toHq[index]));
    if (unconfirmed) {
      return verdict(
        "NO_EVIDENCE",
        `${summarize(shown)}입니다. 공고의 지역 표기가 공식 자료의 본사 주소(${hqPlace})와 같은 곳인지 확인하지 못했습니다.`,
        [...posting, ...allSites],
        [askWhichPlace(inOrder(unconfirmed, hqMark))],
        CHECK_HEADLINE,
      );
    }
    // 지역 표기가 본사 주소와 어긋나지 않는다. 시·도만 적었으면 '본사'로 판정한다.
    if (stated.every((entry) => !isSpecific(entry.region))) return judgeVague();
  }

  const primary = mostSpecific(stated);
  const placeName = primary.label;
  // 가장 자세한 문장과 같은 곳인지 확인되지 않은 다른 문장
  const unresolved = stated.find(
    (entry) => entry !== primary && !isCoveredBy(entry.region, primary.region),
  );
  const askAboutPlace = unresolved
    ? askWhichPlace(inOrder(unresolved, primary))
    : `공고에 적힌 ${placeName} 근무지는 어떤 사업장인가요?`;

  if (sites.length === 0) {
    if (unresolved) return noSites(askAboutPlace, CHECK_HEADLINE);
    // 구 단위 대조 결과와 별도로, 단일 주소 원문에 명시한 동·읍·면까지 보여 준다.
    const byTown = new Map<string, string>();
    for (const { mark } of stated) {
      const localAddress = /^(?:근무지\s*[:：]?\s*)?((?:세종(?:특별자치시|시)?|\S+\s+(?:[가-힣]+시\s+)?[가-힣]+[구군시])\s+([가-힣0-9·]+[동읍면]))(?:\s+[가-힣0-9·]+(?:대로|로|길)\s+\d+(?:-\d+)?)?$/.exec(mark.text.trim());
      if (!localAddress) continue;
      const written = regionOfAddress(localAddress[1]);
      if (written.sido === primary.region.sido && written.city === primary.region.city && written.gu === primary.region.gu)
        byTown.set(localAddress[2], localAddress[1]);
    }
    const place = byTown.size === 1 ? [...byTown.values()][0] : placeName;
    return noSites(place === placeName ? askAboutPlace : `${place}의 어느 사업장에서 근무하나요?`, `공고에 적힌 근무지 · ${place}`);
  }

  // 사업장마다, 공고의 문장들이 그 사업장과 어떤 사이인지 본다.
  const analysis = sites.map((site) => {
    const comparisons = stated.map((entry) => compareRegions(entry.region, site.region));
    const relations = comparisons.map((item) => item.relation);
    // 이 사업장과 같은 곳인지 확인되지 않아 ①을 막는 문장
    const unconfirmed = comparisons.findIndex((item, index) => blocksConfirm(stated[index], item));
    return {
      site,
      same: relations.indexOf("same"),
      different: relations.indexOf("different"),
      unconfirmed,
      unconfirmedWhy: comparisons[unconfirmed]?.why,
    };
  });

  // 5. 공식 사업장과 같은 시·군·구. 공고의 모든 문장이 그 사업장과 어긋나지 않아야 한다.
  const matched = analysis
    .filter((item) => item.same !== -1 && item.different === -1 && item.unconfirmed === -1)
    .map((item) => item.site);
  if (matched.length > 0) {
    const unit = isSpecific(primary.region) ? "시·군·구" : "지역";
    const sameAs = (what: string) => `${placeName} · ${what}와 같은 ${unit}`;
    const matchedEvidence = matched.flatMap(officialEvidence);
    const hq = sites.find((site) => site.isHq);
    if (matched.some((site) => site.isHq)) {
      return verdict(
        "CONFIRMED",
        `공고의 근무지(${placeName})는 공식 자료의 본사 주소와 같은 ${unit}입니다.`,
        [...posting, ...matchedEvidence],
        [],
        sameAs("공식 본사 주소"),
      );
    }
    if (hq) {
      return verdict(
        "CONFIRMED",
        `공고의 근무지(${placeName})는 공식 자료의 사업장 주소와 같은 ${unit}입니다. 본사와 다른 사업장입니다(본사는 ${describeRegion(hq.region)}).`,
        [...posting, ...matchedEvidence, ...officialEvidence(hq)],
        [],
        `${sameAs("공식 사업장 주소")} (본사와 다른 사업장)`,
      );
    }
    return verdict(
      "CONFIRMED",
      `공고의 근무지(${placeName})는 공식 자료의 사업장 주소와 같은 ${unit}입니다.`,
      [...posting, ...matchedEvidence],
      [],
      sameAs("공식 사업장 주소"),
    );
  }

  // 6. 한 문장은 공식 사업장과 같은 곳인데, 다른 문장은 그 사업장과 다른 곳을 가리킨다.
  const clash = analysis.find((item) => item.same !== -1 && item.different !== -1);
  if (clash) {
    return verdict(
      "CONFLICT",
      `${summarize(stated)}입니다. 공식 주소(${describeRegion(clash.site.region)})로 보면 두 표기가 서로 다른 곳을 가리킵니다.`,
      [...posting, ...officialEvidence(clash.site)],
      [askWhichPlace(inOrder(stated[clash.same], stated[clash.different]))],
      DIFFER_HEADLINE,
    );
  }

  // 7-1. 한 문장은 공식 사업장과 같은 곳인데, 다른 문장이 같은 곳인지는 확인되지 않는다.
  const blocked = analysis.find((item) => item.same !== -1 && item.unconfirmed !== -1);
  if (blocked?.unconfirmedWhy === "merged") {
    // 근무지는 공식 주소와 맞지만, '광주'라고만 적은 다른 문장이 무엇을 뜻하는지 알 수 없다.
    const confirmed = stated[blocked.same];
    const unsure = stated[blocked.unconfirmed];
    return verdict(
      "NO_EVIDENCE",
      `${confirmed.mark.where} 표기(${confirmed.label})는 공식 주소와 같은 시·군·구입니다. ${unsure.mark.where}의 '${unsure.label}'가 전남광주통합특별시를 뜻하는지는 확인이 필요합니다.`,
      [...posting, ...officialEvidence(blocked.site)],
      [askWhichPlace(inOrder(confirmed, unsure))],
      CHECK_HEADLINE,
    );
  }
  if (blocked) {
    return verdict(
      "NO_EVIDENCE",
      `${summarize(stated)}입니다. 공고의 지역 표기가 모두 같은 곳을 가리키는지 확인하지 못했습니다.`,
      [...posting, ...allSites],
      [askWhichPlace(inOrder(stated[blocked.same], stated[blocked.unconfirmed]))],
      CHECK_HEADLINE,
    );
  }

  if (isSpecific(primary.region)) {
    // 7-2. 공고 안의 두 표기가 같은 곳인지 확인되지 않는다.
    if (unresolved) {
      return verdict(
        "NO_EVIDENCE",
        `${summarize(stated)}입니다. 공고의 지역 표기가 모두 같은 곳을 가리키는지 확인하지 못했습니다.`,
        [...posting, ...allSites],
        [askAboutPlace],
        CHECK_HEADLINE,
      );
    }

    const comparisons = sites.map((site) => ({
      site,
      ...compareRegions(primary.region, site.region),
    }));
    // 7-3. 같은 곳일 수 있지만 확인되지 않는 공식 주소가 있다.
    const doubtful =
      comparisons.find((item) => item.why !== undefined) ??
      comparisons.find((item) => item.relation === "unknown");
    if (doubtful) {
      const sitePlace = describeRegion(doubtful.site.region);
      if (doubtful.why === "no-sido") {
        // 공식 주소에는 늘 시·도가 있으므로, 시·도가 없는 쪽은 공고다.
        return verdict(
          "NO_EVIDENCE",
          `공고의 근무지(${placeName})에 시·도가 적혀 있지 않아, 공식 주소(${sitePlace})와 같은 곳인지 알 수 없습니다.`,
          [...posting, ...allSites],
          [`공고에 적힌 ${placeName} 근무지는 ${sitePlace}에 있나요?`],
          CHECK_HEADLINE,
        );
      }
      if (doubtful.why === "renamed") {
        // 이 경우 sitePlace는 항상 '○○구'로 끝나므로 조사는 '와'다.
        return verdict(
          "NO_EVIDENCE",
          `공고의 근무지(${placeName})와 공식 주소(${sitePlace})는 2026년 7월 행정구역 개편으로 이름이 바뀐 같은 곳일 수 있지만, 확인하지 못했습니다.`,
          [...posting, ...allSites],
          [`공고에 적힌 ${placeName} 근무지는 공식 주소의 ${sitePlace}와 같은 곳인가요?`],
          CHECK_HEADLINE,
        );
      }
      return verdict(
        "NO_EVIDENCE",
        `공고의 근무지(${placeName})가 공식 주소(${sitePlace})와 같은 시·군·구인지 확인하지 못했습니다.`,
        [...posting, ...allSites],
        [askAboutPlace],
        CHECK_HEADLINE,
      );
    }
    // 7-4. 공식 사업장 목록에 없는 지역
    return notFound(placeName);
  }

  // 8. 시·도까지만 적은 경우: 공고의 어느 문장과도 어긋나지 않는 사업장이 있는지 본다.
  const candidates = sites.filter((site) =>
    stated.every(
      (entry) => compareRegions(entry.region, site.region).relation !== "different",
    ),
  );
  if (candidates.length === 0) return notFound(placeName);
  return verdict(
    "NOT_COMPARABLE",
    `공고는 근무지를 '${placeName}'까지만 적었고, 확인된 공식 사업장은 ${listPlaces(sites)}입니다. 시·군·구까지는 공고만으로 알 수 없습니다.`,
    [...posting, ...allSites],
    ["실제 근무지는 어느 사업장인가요?"],
    WHICH_SITE_HEADLINE,
  );
}
