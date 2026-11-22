import { collapseSpace } from "./verify";

const ROLE_FIELD = /^(?:모집\s*(단위|분야|직무)|채용\s*(분야)|(직무))$/;
const WORKPLACE = /^근무(?:지(?:역)?|\s*장소|처)/;
/** 줄 맨 앞의 글머리표나 번호 ('- ', '· ', '■ ', 'ㅇ ', '① ', '1. ', '가. '). 'ㅇ'은 공공기관 공고에 흔하다. */
export const LINE_BULLET = /^\s*(?:[-–—*•·ㆍ○●◎■□▣▪◦▶▷◆◇※ㅇ]\s*|[①-⑳]\s*|(?:\d+|[가나다라마바사아자차카타파하])[.)]\s*)/;
/**
 * 문장 맨 앞의 근무지 칸 이름 ('근무지: ', '[근무지] ', '근무 위치 : ', '근무예정지: ', '【근무장소】').
 * 쌍점 대신 조사가 붙은 것도 지운다 ('근무지는 ', '근무 장소는 ', '근무 예정지가 ').
 */
export const WORKPLACE_LABEL =
  /^\s*(?:[[【［]\s*)?(?:근무\s*(?:예정\s*)?(?:지역|지|장소|처|위치)|배치(?:\s*예정지)?|소재지)\s*(?:[\]】］]\s*[:：]?|[:：]|(?:은|는|이|가)\s)\s*/;

/** 근무지 배정 전 교육이나 '근무지 아님'에 나온 낱말만으로 근무지라고 단정하지 않는다. */
export function statesWorkplace(sentence: string): boolean {
  const text = sentence.replace(/근무\s*(?:예정\s*)?(?:지역|지|장소|처|위치)(?:는|가)?\s*(?:아님|아닙니다|아닌|아니며)/g, "");
  // 교육을 마친 뒤의 배치 안내는 실제 근무지를 밝힌다. '배정 전 교육'은 이 표기에 들지 않는다.
  const assignment = /근무\s*(?:예정\s*)?(?:지역|지|장소|처|위치)\s*(?:[(（][^()（）]*(?:배치|배정|결정)[^()（）]*[)）]\s*[:：]|(?:배치|배정|결정)\s*[:：])/;
  const afterTraining = /(?:교육|연수|면접)[^.!?]*?(?:후|이후|뒤)(?:에는|에)?\s*근무지\s*(?:배치|배정|결정)(?!\s*(?:이?전|대비))/;
  return WORKPLACE_LABEL.test(text.replace(LINE_BULLET, "")) || assignment.test(text) || afterTraining.test(text) ||
    /(?:근무지|근무처|근무\s*장소)(?:는|가|입니다|로\s*배정|[:：])|(?:에서|에)\s*근무|근무합니다|근무하게|근무하며|근무함/.test(text) ||
    (!/교육|연수|면접/.test(text) && /근무지|근무\s*장소|근무처|근무\s*예정지/.test(text));
}
const SECTION = /^(?:근무\s*(?:조건|환경|장소|지역|지)|모집\s*요강|담당\s*업무|직무\s*내용|지원\s*자격|우대\s*사항|(?:채용\s*|전형\s*)?절차|복리\s*후생)$/;

type Unit = { fields: Map<string, string>; workplaceTags: Set<string> };

/**
 * 문장(quote)이 적힌 줄들. 줄 전체이거나 칸의 값 전체로 적힌 줄('고용형태: 정규직'의 '정규직', 표의 칸)이 있으면 그 줄들만 준다.
 * 없으면 그 글자가 들어 있는 줄을 모두 준다. AI가 칸 이름 없이 값만 옮기면 '정규직'이라는 글자는
 * '계약직 (정규직 전환 가능)' 줄에도 들어 있어서, 글자가 들어 있는 줄을 모두 세면 다른 자리의 줄까지 잡힌다.
 */
export function linesQuoting<Row extends { line: string; cells?: readonly string[] }>(
  rows: readonly Row[],
  quote: string,
): Row[] {
  const contains = rows.filter(({ line }) => line.includes(quote));
  const whole = contains.filter(
    ({ line, cells }) =>
      line === quote ||
      // 표의 칸 하나가 통째로 그 글일 때 ('영업 | 정규직' 행의 '정규직')
      cells?.includes(quote) ||
      (line.endsWith(quote) && /[:：\]】］|]\s*$/.test(line.slice(0, -quote.length))),
  );
  return whole.length > 0 ? whole : contains;
}

function roleKey(unit: Unit) {
  const fields = [...unit.fields].sort(([a], [b]) => a.localeCompare(b));
  // 한 속성만 적은 두 양식은 기존처럼 이름을 비교한다. 여러 속성은 모두 일치해야 한다.
  return "role:" + JSON.stringify(fields.length === 1 ? fields[0][1] : fields);
}

export function locationRoleLookup(source: string, quotedWorkplaces: ReadonlySet<string>, payTables = false) {
  const units: Unit[] = [];
  const unassignedWorkplaceTags = new Set<string>();
  let unit: Unit | undefined;
  let tag = "";
  let standaloneTag = false;
  let roleColumns: { key: string; index: number }[] = [];
  let placeColumn = -1;
  let payTable = false;
  function newUnit() {
    const next: Unit = { fields: new Map(), workplaceTags: new Set() };
    units.push(next);
    return next;
  }
  const lines = source.split(/\r?\n/).map((raw) => ({ raw, line: collapseSpace(raw) }));
  const workplaceLines = new Set([...quotedWorkplaces].map(collapseSpace));
  for (const rawQuote of quotedWorkplaces) {
    const quote = collapseSpace(rawQuote);
    const matches = lines.filter(({ line }) => line.includes(quote));
    for (const { line } of matches) {
      if (matches.length === 1 || statesWorkplace(line)) workplaceLines.add(line);
    }
  }
  const rows = lines.map(({ raw, line }) => {
    const cells = raw.trim().replace(/^\||\|$/g, "").split(/\||\t/).map(collapseSpace);
    let rowUnit = unit;
    let rowTag = tag;
    let explicitTag = standaloneTag;
    let workplaceCell = "";
    if (line && cells.length > 1) {
      const headers = cells.flatMap((cell, index) => ROLE_FIELD.test(cell) ? [{ key: cell.slice(-2), index }] : []);
      if (headers.length) {
        roleColumns = headers;
        placeColumn = cells.findIndex((cell) => WORKPLACE.test(cell));
        payTable = payTables && cells.some((cell) => /급여|보수|임금|시급|일급|월급|연봉|근무\s*시간/.test(cell));
      } else if (roleColumns.length && (payTable || cells[placeColumn]) && !cells.every((cell) => /^:?-{3,}:?$/.test(cell))) {
        if (roleColumns.every(({ index }) => cells[index])) {
          rowUnit = newUnit();
          for (const { key, index } of roleColumns) rowUnit.fields.set(key, cells[index]);
          rowTag = "";
          workplaceCell = cells[placeColumn] ?? "";
        }
      }
    } else if (line) {
      roleColumns = [];
      payTable = false;
      placeColumn = -1;
      const field = /^([^:：]+)[:：]\s*(.+)$/.exec(line);
      const name = field?.[1].trim();
      const bracket = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
      if (field && name && ROLE_FIELD.test(name)) {
        const key = name.slice(-2);
        // 같은 종류의 속성이 다시 시작되면 새 단위다. 고용형태·담당업무 등은 경계가 아니다.
        if (!unit || unit.fields.has(key)) unit = newUnit();
        unit.fields.set(key, field[2]);
        rowUnit = unit;
        rowTag = tag = "";
        standaloneTag = false;
      } else if (bracket && !SECTION.test(bracket[1].trim()) && (!bracket[2] || WORKPLACE.test(bracket[2]))) {
        rowTag = tag = bracket[1].trim();
        // 표제만 있는 줄은 다음 줄도 묶는다. 근무지까지 함께 적은 표기는 그 줄에만 명시적이다.
        standaloneTag = !bracket[2];
        explicitTag = true;
      }
    }
    const content = line.replace(/^\[[^\]]+\]\s*/, "").replace(/^[-*•·ㆍ]\s*/, "");
    const workplace = WORKPLACE.test(content) || workplaceLines.has(line) || workplaceLines.has(content);
    if (rowTag && workplace) (rowUnit?.workplaceTags ?? unassignedWorkplaceTags).add(rowTag);
    return { line, content, unit: rowUnit, tag: rowTag, explicitTag, workplaceCell, workplace };
  });

  const namedRoles = new Set<string>();
  const roleByFieldValue = new Map<string, string>();
  for (const unit of units) {
    const role = roleKey(unit);
    namedRoles.add(role);
    for (const value of unit.fields.values()) {
      const previous = roleByFieldValue.get(value);
      roleByFieldValue.set(value, previous && previous !== role ? "ambiguous" : role);
    }
  }
  const multipleUnits = namedRoles.size > 1;
  const locatedRows = rows.map((row) => {
    const parent = row.unit ? roleKey(row.unit) : "";
    // 각각 근무지를 가진 표제가 여러 개일 때만 자리를 나눈다. 업무·자격 같은 서식 표제는 세지 않는다.
    const workplaceTags = row.unit?.workplaceTags ?? unassignedWorkplaceTags;
    const separateTag = workplaceTags.size > 1 && workplaceTags.has(row.tag);
    // 공통 근무조건란의 '개발 근무지: …'는 위의 마지막 직무보다 해당 줄의 직무명이 우선한다.
    const qualifier = /^(.+?)\s+근무(?:지(?:역)?|\s*장소|처)\s*[:：]/.exec(row.content)?.[1];
    const explicitRole = qualifier && (roleByFieldValue.get(qualifier) ?? (multipleUnits ? "ambiguous" : ""));
    const role = explicitRole || (separateTag ? "tag:" + JSON.stringify([parent, row.tag]) : parent);
    if (separateTag && row.workplace) namedRoles.add(role);
    return { ...row, role };
  });
  function contextFor(rawQuote: string) {
    const quote = collapseSpace(rawQuote);
    const contains = locatedRows.filter(({ line }) => line.includes(quote));
    const exact = contains.filter(({ line }) => line === quote);
    // 한 자리의 독립된 값 줄은 상세 주소의 일부와 구별한다. 여러 직무 사이의 중복은 보수적으로 둔다.
    const preferred = exact.length && namedRoles.size <= 1 ? exact : contains;
    // 복리후생·교육란에서 같은 글을 인용해도 명시적인 근무지 칸이 하나면 그 줄을 쓴다.
    const workplaceRows = preferred.filter(({ content, line, workplaceCell }) =>
      WORKPLACE.test(content) || /^\[근무(?:지|지역|장소|처)\]/.test(line) || (workplaceCell && workplaceCell.includes(quote)),
    );
    const matches = quotedWorkplaces.has(rawQuote) && workplaceRows.length === 1 ? workplaceRows : preferred;
    const roles = new Set(matches.map(({ role }) => role));
    const [onlyRole] = namedRoles;
    if (namedRoles.size === 1 && roles.has(onlyRole)) roles.delete("");
    const row = matches.length === 1 ? matches[0] : undefined;
    return {
      role: roles.size > 1 ? "ambiguous" : roles.values().next().value ?? "",
      // 같은 주소 줄이 여러 직무에 반복되어도 그 줄을 명시한 직무는 모두 남긴다.
      coveredRoles: matches.filter((item) => roles.size === 1 || item.line === quote)
        .flatMap((item) => item.unit ? [item.role, roleKey(item.unit)] : [item.role]),
      sourceLine: row?.line ?? quote,
      explicitTag: matches.length > 0 && matches.every((item) => item.explicitTag),
      inWorkplaceCell: Boolean(row?.workplaceCell && (row.workplaceCell.includes(quote) || quote.includes(row.workplaceCell))),
    };
  }
  // rowRoles: 줄마다 읽은 모집단위 (글의 줄 순서대로). 급여와 고용형태 판정이 줄 번호로 맞춰 쓴다.
  return { namedRoles, contextFor, rowRoles: locatedRows.map((row) => row.role) };
}
