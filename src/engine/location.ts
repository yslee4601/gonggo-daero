import { isShowableFact } from "@/lib/company/schema";
import type { CompanyFact, Evidence, Verdict } from "@/types";
import { withDirection, withTopic } from "./korean";
import { postingEvidence, type PostingMark } from "./marks";
import {
  describeRegion,
  matchesSite,
  regionOf,
  regionOfAddress,
  regionsConflict,
  type Region,
} from "./region";

/** 공고에서 뽑은 근무지 문장 하나와, 그 문장에서 정리한 지역. */
export interface LocationMark extends PostingMark {
  /** 문장에 적힌 시·도. 예: "경기", "경기도" */
  sido?: string;
  /** 문장에 적힌 시·군·구. 예: "화성시" */
  sigungu?: string;
  /** 지역 없이 이렇게만 적힌 경우 */
  vague?: "본사" | "협의";
}

/** 판정에 쓸 수 있는 공식 사업장 주소 하나 */
interface Site {
  fact: CompanyFact;
  region: Region;
  isHq: boolean;
}

const ADDRESS_KEYS = ["hq_address", "site_address"];

function hasRegion(region: Region): boolean {
  return region.sido !== undefined || region.sigungu !== undefined;
}

/**
 * 회사 사실에서 판정에 쓸 주소만 고른다.
 * 2차 출처(secondary)와 확인자가 비어 있는 값은 쓰지 않는다 (기준 문서 7장).
 */
function officialSites(facts: CompanyFact[]): Site[] {
  return facts
    .filter(
      (fact) =>
        ADDRESS_KEYS.includes(fact.key) &&
        fact.level === "official" &&
        isShowableFact(fact),
    )
    .map((fact) => ({
      fact,
      region: regionOfAddress(fact.value),
      isHq: fact.key === "hq_address",
    }))
    .filter((site) => hasRegion(site.region));
}

function officialEvidence(site: Site): Evidence {
  const evidence: Evidence = {
    kind: "official",
    text: site.fact.value,
    sourceName: site.fact.sourceName,
    asOf: site.fact.asOf,
  };
  if (site.fact.sourceUrl !== undefined) evidence.sourceUrl = site.fact.sourceUrl;
  return evidence;
}

/** 사업장 지역을 "경기 성남시, 충북 진천군"처럼 적는다. 같은 지역은 한 번만. */
function listPlaces(sites: Site[]): string {
  return [...new Set(sites.map((site) => describeRegion(site.region)))].join(", ");
}

function verdict(
  code: Verdict["code"],
  reason: string,
  evidence: Evidence[],
  questions: string[],
): Verdict {
  return { condition: "location", code, reason, evidence, questions, aiWritten: [] };
}

/**
 * 판정 규칙 B: 실제 근무지 (기준 문서 4-2 B).
 *
 * 보는 순서
 * 1. 공고 안에서 지역 표기가 서로 다르면 ② 불일치.
 * 2. 공고에 근무지가 없거나, 확인된 공식 주소가 없으면 ④ 근거 부족.
 * 3. 공고의 지역이 공식 사업장과 같은 시·군·구면 ① 확인. 본사와 다르면 그렇게 적는다.
 * 4. 공고의 지역이 공식 사업장 목록에 없으면 ④ 근거 부족.
 * 5. 공고가 '본사', '협의', 시·도까지만 적었으면: 어느 사업장인지 알 수 없을 때 ③ 비교 곤란.
 */
export function judgeLocation(marks: LocationMark[], facts: CompanyFact[]): Verdict {
  const located = marks
    .map((mark) => ({ mark, region: regionOf(mark.sido, mark.sigungu) }))
    .filter((entry) => hasRegion(entry.region));

  // 1. 공고 안에서 서로 어긋나는 지역 표기
  for (let i = 0; i < located.length; i += 1) {
    for (let j = i + 1; j < located.length; j += 1) {
      const [a, b] = [located[i], located[j]];
      if (regionsConflict(a.region, b.region)) {
        const summary = located
          .map((entry) => `${withTopic(entry.mark.where)} '${describeRegion(entry.region)}'`)
          .join(", ");
        return verdict(
          "CONFLICT",
          `${summary}입니다. 공고 안에서 근무지 표기가 서로 다릅니다.`,
          located.map((entry) => postingEvidence(entry.mark)),
          [
            `${withTopic(a.mark.where)} ${describeRegion(a.region)}, ${withTopic(b.mark.where)} ${withDirection(describeRegion(b.region))} 되어 있는데, 실제로 일하는 곳은 어디인가요?`,
          ],
        );
      }
    }
  }

  const vagueMarks = marks.filter((mark) => mark.vague !== undefined);

  // 2-1. 공고에 대조할 근무지가 없다. 공고에 적힌 문장은 그대로 보여 준다.
  if (located.length === 0 && vagueMarks.length === 0) {
    return verdict(
      "NO_EVIDENCE",
      marks.length === 0
        ? "공고에서 근무지 문장을 찾지 못했습니다."
        : "공고의 근무지 문장에서 시·군·구를 알 수 없어 공식 주소와 대조하지 못했습니다.",
      marks.map(postingEvidence),
      ["실제로 일하는 곳은 어디인가요?"],
    );
  }

  // 어긋나는 표기가 없으므로, 여러 문장에 나뉘어 적힌 시·도와 시·군·구를 하나로 모은다.
  const place: Region = {};
  for (const { region } of located) {
    place.sido ??= region.sido;
    place.sigungu ??= region.sigungu;
  }
  const placeName = describeRegion(place);
  const usedMarks =
    located.length > 0 ? located.map((entry) => entry.mark) : vagueMarks;
  const posting = usedMarks.map(postingEvidence);
  const sites = officialSites(facts);

  // 2-2. 확인된 공식 주소가 없다.
  if (sites.length === 0) {
    return verdict(
      "NO_EVIDENCE",
      "이 회사의 확인된 공식 주소가 없어 공고의 근무지를 대조하지 못했습니다.",
      posting,
      [
        located.length > 0
          ? `공고에 적힌 ${placeName} 근무지는 어떤 사업장인가요?`
          : "실제 근무지는 어디인가요?",
      ],
    );
  }

  const allSites = sites.map(officialEvidence);

  if (located.length > 0) {
    // 3. 공식 사업장과 같은 시·군·구
    const matched = sites.filter((site) => matchesSite(place, site.region));
    if (matched.length > 0) {
      const unit = place.sigungu !== undefined ? "시·군·구" : "지역";
      const hq = sites.find((site) => site.isHq);
      if (matched.some((site) => site.isHq)) {
        return verdict(
          "CONFIRMED",
          `공고의 근무지(${placeName})는 공식 자료의 본사 주소와 같은 ${unit}입니다.`,
          [...posting, ...matched.map(officialEvidence)],
          [],
        );
      }
      if (hq) {
        return verdict(
          "CONFIRMED",
          `공고의 근무지(${placeName})는 공식 자료의 사업장 주소와 같은 ${unit}입니다. 본사와 다른 사업장입니다(본사는 ${describeRegion(hq.region)}).`,
          [...posting, ...matched.map(officialEvidence), officialEvidence(hq)],
          [],
        );
      }
      return verdict(
        "CONFIRMED",
        `공고의 근무지(${placeName})는 공식 자료의 사업장 주소와 같은 ${unit}입니다.`,
        [...posting, ...matched.map(officialEvidence)],
        [],
      );
    }

    if (place.sigungu !== undefined) {
      // 이름은 같은데 공고에 시·도가 없어 같은 곳인지 알 수 없는 경우 (중구, 동구 등)
      const sameName = sites.find((site) => site.region.sigungu === place.sigungu);
      if (sameName && place.sido === undefined) {
        const sitePlace = describeRegion(sameName.region);
        return verdict(
          "NO_EVIDENCE",
          `공고의 근무지(${placeName})에 시·도가 적혀 있지 않아, 공식 주소(${sitePlace})와 같은 곳인지 알 수 없습니다.`,
          [...posting, ...allSites],
          [`공고에 적힌 ${placeName} 근무지는 ${sitePlace}에 있나요?`],
        );
      }
      // 4. 공식 사업장 목록에 없는 지역
      return notFound();
    }

    // 5-1. 시·도까지만 적은 경우
    const inSameSido = sites.filter(
      (site) => site.region.sido === undefined || site.region.sido === place.sido,
    );
    if (inSameSido.length === 0) return notFound();
    return verdict(
      "NOT_COMPARABLE",
      `공고는 근무지를 '${placeName}'까지만 적었고, 확인된 공식 사업장은 ${listPlaces(sites)}입니다. 시·군·구까지는 공고만으로 알 수 없습니다.`,
      [...posting, ...allSites],
      ["실제 근무지는 어느 사업장인가요?"],
    );
  }

  // 5-2. '본사', '협의'라고만 적은 경우
  const vague = vagueMarks[0].vague;
  if (sites.length >= 2) {
    return verdict(
      "NOT_COMPARABLE",
      `공고는 근무지를 '${vague}'라고만 적었고, 확인된 공식 사업장은 ${sites.length}곳(${listPlaces(sites)})입니다. 어느 사업장인지 공고만으로는 알 수 없습니다.`,
      [...posting, ...allSites],
      ["실제 근무지는 어느 사업장인가요?"],
    );
  }

  const [onlySite] = sites;
  if (vague === "본사" && onlySite.isHq) {
    return verdict(
      "CONFIRMED",
      `공고의 근무지는 '본사'이고, 공식 자료의 본사 주소는 ${describeRegion(onlySite.region)}입니다.`,
      [...posting, ...allSites],
      [],
    );
  }
  if (vague === "본사") {
    return verdict(
      "NO_EVIDENCE",
      "공고는 근무지를 '본사'라고만 적었는데, 확인된 공식 자료에 본사 주소가 없습니다.",
      [...posting, ...allSites],
      ["본사는 어디에 있나요?"],
    );
  }
  return verdict(
    "NO_EVIDENCE",
    "공고는 근무지를 '협의'라고만 적어, 일하는 곳이 정해져 있지 않습니다.",
    posting,
    ["실제 근무지는 어디인가요?"],
  );

  function notFound(): Verdict {
    return verdict(
      "NO_EVIDENCE",
      `공고의 근무지(${placeName})를 확인된 공식 사업장 주소에서 찾지 못했습니다.`,
      [...posting, ...allSites],
      [`공고에 적힌 ${placeName} 근무지는 어떤 사업장인가요?`],
    );
  }
}
