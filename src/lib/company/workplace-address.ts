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

/** 공고의 근무지 칸에 단독으로 적힌 행정구역. 공식 주소의 도로명으로 동을 추정하지 않는다. */
export function postedArea(text: string) {
  const match = /^(\S+)\s+((?:[가-힣]+시\s+)?[가-힣]+[시군구])(?:\s+([가-힣][가-힣\d·]*[동읍면]))?$/.exec(text.trim().replace(INLINE_HEADER, ""));
  if (!match || !normalizeSido(match[1])) return;
  const region = regionOfAddress(text.trim().replace(INLINE_HEADER, ""));
  if (isSpecific(region)) return { region, town: match[3] as string | undefined };
}

export function comparePostedArea(area: NonNullable<ReturnType<typeof postedArea>>, official: string) {
  const region = regionOfAddress(official);
  if (!region.sido || !isSpecific(region)) return "공식 주소의 지역 확인 필요";
  if (area.region.sido !== region.sido || area.region.city !== region.city || (area.region.gu && area.region.gu !== region.gu))
    return "시·군·구 일치를 확인하지 못했어요";
  if (!area.town) return "공고에 적힌 시·군·구 일치";
  const text = official.replace(/（/g, "(").replace(/）/g, ")");
  const district = area.region.gu ?? area.region.city;
  const town = /^(?:[가-힣][가-힣0-9·]*[동읍면])$/;
  const words = text.trim().split(/\s+/);
  const index = words.findIndex((part) => part === district);
  const after = index >= 0 ? words[index + 1]?.split(/[,()]/)[0] : undefined;
  // '삼성동 159' 또는 도로명 건물번호 뒤의 '(삼성동, 아셈타워)'.
  const parenthetical = roadAddress(text.replace(/(?<=\d)\(/g, " (")) &&
    /\d(?:-\d+)?\s*\(\s*([가-힣][가-힣0-9·]*[동읍면])\s*[,)]/.exec(text)?.[1];
  const found = after && town.test(after) ? after : parenthetical;
  if (!found) return "시·군·구 일치 · 공식 주소에 동·읍·면 표기 없음";
  return found === area.town ? `${area.town}까지 일치` : `시·군·구 일치 · 공식 주소의 동·읍·면 표기는 ${found}`;
}

/** '회사'와 '모집부문'이 명시된 모집표의 회사 열만 채용 주체로 사용한다. */
export function recruitingCompanies(posting: string): string[] {
  const lines = posting.replace(/&#(?:x0*9|0*9);/gi, "\t").split(/\r?\n/).map((line) => line.replace(/\\$/, ""));
  const names = new Set<string>();
  let companyColumn = -1;
  for (const raw of lines) {
    const cells = raw.split("\t").map((cell) => cell.trim());
    if (cells.length < 2) { companyColumn = -1; continue; }
    const column = cells.findIndex((cell) => /^(?:회사명?|법인명|채용회사)$/.test(cell));
    if (column >= 0 && cells.some((cell) => /^(?:모집|채용)\s*(?:부문|분야|직무)$/.test(cell))) {
      companyColumn = column;
      continue;
    }
    if (/^(?:공통사항|근무조건|근무지|근무지역|근무형태|자격사항|우대사항|지원기간|채용절차|전형방법|문의처)$/.test(cells[0].replace(/\s/g, ""))) {
      companyColumn = -1;
      continue;
    }
    const cell = cells[companyColumn];
    if (!cell) continue;
    const name = legalName(cell);
    if (!validEmployerName(name)) return [];
    names.add(name);
  }
  // 모집 제목에서 같은 회사들을 연달아 명시했으면 제목의 띄어쓰기를 쓴다.
  const titles = lines.slice(0, 12);
  for (const [i, line] of titles.entries()) {
    if (!/(?:채용|모집)/.test(titles[i + 1] ?? "") || /고객사|협력사|채용대행|파견/.test(line)) continue;
    const parts = line.trim().split(/\s*[·ㆍ]\s*|\s+및\s+/).map(legalName);
    if (parts.length < 2 || parts.length > 8 || !parts.every(validEmployerName)) continue;
    const compact = (s: string) => s.replace(/\s/g, "");
    if (names.size && parts.every((part) => [...names].some((name) => compact(part) === compact(name))) &&
        [...names].every((name) => parts.some((part) => compact(part) === compact(name)))) return [...new Set(parts)];
  }
  return names.size <= 8 ? [...names] : [];
}

/** 채용 문의·공식 홈페이지 문맥의 도메인만 비교 단서로 넘긴다. 메일 주소 자체는 전송하지 않는다. */
export function recruitmentDomains(posting: string): string[] {
  const domains = new Set<string>();
  for (const line of posting.split(/\r?\n/)) {
    if (!/홈페이지|채용\s*문의|채용\s*담당|문의처|회사\s*(?:사이트|웹사이트)/.test(line)) continue;
    for (const match of line.replace(/\\\./g, ".").matchAll(/(?:@|https?:\/\/|\bwww\.)([a-z\d-]+(?:\.[a-z\d-]+)+)/gi)) {
      domains.add(match[1].toLowerCase().replace(/^www\./, ""));
    }
  }
  return [...domains].slice(0, 6);
}

/** 근무지 항목 바로 아래 연속된 주소 줄만 읽는다. 기업정보·면접 장소 등의 다음 항목에서 멈춘다. */
export function workplaceBlocks(text: string, accepts: (value: string) => unknown = roadAddress) {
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
      if (separate.length > 1 && separate.every((part) => accepts(part))) block.push(...separate);
      else if (accepts(quote)) block.push(quote);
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
