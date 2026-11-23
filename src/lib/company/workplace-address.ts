import { describeRegion, isSpecific, normalizeSido, regionOfAddress } from "@/engine/region";

const HEADER = /^\s*(?:\[|【)?(?:실제\s*)?근무\s*(?:예정\s*)?(?:지역|장소|지|처)(?:\s*주소)?[\]】]?\s*[:：]?\s*$/;
const INLINE_HEADER = /^(?:근무\s*(?:지(?:역)?|장소)(?:\s*주소)?\s*[:：]|\[근무지(?:주소)?\])\s*/;
const STREET = /(?:^|\s)([가-힣A-Za-z0-9·.]+(?:대로|로|길)(?:\s*\d+번?길)?)\s+(\d+(?:-\d+)?)(?=$|[\s,(（])/;

/** 도로명·건물번호까지 있는 주소만 자동 대조한다. 동·층·배치 직무는 추정하지 않는다. */
export function roadAddress(text: string) {
  text = text.trim().replace(INLINE_HEADER, "");
  const parts = text.trim().split(/\s+/);
  const region = regionOfAddress(text);
  const street = STREET.exec(text);
  if (!normalizeSido(parts[0]) || !isSpecific(region) || !street) return undefined;
  // Two street addresses in one sentence belong to the existing list/role parser.
  if (STREET.test(text.slice(street.index + street[0].length))) return undefined;
  return {
    region, road: street[1].replace(/\s/g, ""), number: street[2],
    town: parts.slice(1, 5).find((part) => /[읍면]$/.test(part)),
    label: describeRegion(region), sido: parts[0],
    sigungu: [region.city, region.gu].filter(Boolean).join(" "),
  };
}

export function sameBuilding(left: string, right: string): boolean {
  const a = roadAddress(left);
  const b = roadAddress(right);
  return Boolean(a && b && a.region.sido === b.region.sido && a.region.city === b.region.city
    && (a.region.gu === b.region.gu || (a.region.city === "화성시" && (!a.region.gu || !b.region.gu)))
    && (!a.town || !b.town || a.town === b.town)
    && a.road === b.road && a.number === b.number);
}

/** 근무지 항목 바로 아래 연속된 주소 줄만 읽는다. 기업정보·면접 장소 등의 다음 항목에서 멈춘다. */
export function workplaceBlocks(text: string) {
  const blocks: string[][] = [];
  let block: string[] | undefined;
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (HEADER.test(line)) {
      block = [];
      blocks.push(block);
      continue;
    }
    if (INLINE_HEADER.test(line)) {
      line = line.replace(INLINE_HEADER, "");
      block = [];
      blocks.push(block);
    }
    if (block && line && line !== "지도보기") {
      const quote = line.replace(/\s*지도보기\s*$/, "").trim();
      const separate = quote.split(/\s*(?:[;/|]|\s또는\s)\s*/);
      if (separate.length > 1 && separate.every((part) => roadAddress(part))) block.push(...separate);
      else if (roadAddress(quote)) block.push(quote);
      else block = undefined;
    }
  }
  return blocks.filter((items) => items.length);
}

export function legalName(name: string) {
  return name.normalize("NFKC").trim().replace(/^(?:주식회사|유한회사|\([주유]\))\s*|\s*(?:주식회사|유한회사|\([주유]\))$/g, "").trim().replace(/\s+/g, " ");
}

export function employerNames(posting: string): string[] {
  const labels = Array.from(posting.matchAll(/^(?:회사명|기업명|법인명|채용회사)[ \t]*[:：][ \t]*([^\r\n]{2,100})$/gm), (m) => {
    const name = legalName(m[1].replace(/\s*[（(](?:코스닥|코스피|코넥스)\s*상장(?:사|기업)?[)）]\s*$/, ""));
    // Parenthetical notes can be a brand, location or recruiting agency.
    return /[()（）]|\s+\S*(?:공장|사업장|지점|연구소)$/.test(name) ? "" : name;
  });
  if (labels.some((label) => !validEmployerName(label))) return [];
  if (labels.length) return [...new Set(labels)].filter(validEmployerName).slice(0, 8);
  const companies = new Set<string>();
  const marker = /([가-힣A-Za-z0-9][가-힣A-Za-z0-9&.-]{1,39})(?:㈜|\(주\))(?=$|[\s,·/])|(?:㈜|\(주\)|주식회사)[ \t]*([가-힣A-Za-z0-9][가-힣A-Za-z0-9&.-]{1,39})/g;
  for (const line of posting.split(/\r?\n/)) {
    for (const match of line.matchAll(marker)) {
      // A legal marker establishes one end of the name. An unknown adjacent word
      // may be the rest of that name, so let the user supply the full spelling.
      const before = line.slice(0, match.index).trimEnd();
      const after = line.slice(match.index + match[0].length).trimStart();
      if (match[2] && /(?:에서|으로|에게|께서|은|는|의|을|를|와|과)$/.test(match[2])) return [];
      if (match[1] && /[가-힣A-Za-z0-9]$/.test(before)) return [];
      if (match[2] && /^[가-힣A-Za-z0-9]/.test(after) &&
        !/^(?:채용|모집|직원|신입|경력|정규직|계약직|및|또는|[가-힣]*공장)(?:\s|$|[(:·])/.test(after)) return [];
      companies.add(match[1] ?? match[2]);
    }
  }
  return [...companies].filter(validEmployerName).slice(0, 8);
}

export function validEmployerName(name: string): boolean {
  return /^[가-힣A-Za-z0-9][가-힣A-Za-z0-9 &().·-]{1,49}$/.test(name) && /[가-힣A-Za-z]/.test(name)
    && !/\d{3}[- ]?\d{3,4}[- ]?\d{4}/.test(name);
}
