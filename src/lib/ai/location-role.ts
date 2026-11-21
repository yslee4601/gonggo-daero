import { collapseSpace } from "./verify";

const ROLE_FIELD = /^(?:모집\s*(?:단위|분야|직무)|직무|채용\s*분야)$/;
const ROLE_HEADING = /^(모집\s*(?:단위|분야|직무)|직무|채용\s*분야)\s*[:：]\s*(.+)$/;
const WORKPLACE = /^근무(?:지(?:역)?|\s*장소|처)/;
const SECTION = /^(?:근무\s*(?:조건|환경|장소|지역|지)|모집\s*요강|담당\s*업무|지원\s*자격|복리\s*후생)$/;

function roleKey(fields: [string, string][]) {
  // 속성 하나만 쓰는 두 게시본은 예전처럼 같은 직무명을 대조한다.
  // 단위·분야·직무를 함께 쓰면 어느 하나의 값이라도 다른 자리를 구분한다.
  const identity = fields.length === 1 ? fields[0][1] : fields.sort(([a], [b]) => a.localeCompare(b));
  return `role:${JSON.stringify(identity)}`;
}

// 명시된 모집단위 이름과 용도를 모르는 대괄호 표제를 구분한다.
// 같은 [신입] 표제가 두 번 나와도 같은 채용 자리의 근거가 되지 않는다.
export function locationRoleLookup(source: string) {
  const lines = source.split(/\r?\n/);
  const namedRoles = new Set<string>();
  let roleColumns: { key: string; index: number }[] = [];
  let placeColumn = -1;
  let heading = "";
  const fields = new Map<string, string>();
  function applyRoleFields() {
    if (!fields.size) return;
    // 연속된 '모집분야: 신입 공채'와 '직무: 개발'은 같은 자리의 속성이다.
    heading = roleKey([...fields]);
    namedRoles.add(heading);
    fields.clear();
  }
  const rows = lines.map((raw) => {
    const line = collapseSpace(raw);
    if (!line) return { line, role: "" };
    const cells = raw.trim().replace(/^\||\|$/g, "").split(/\||\t/).map(collapseSpace);
    const field = cells.length === 1 && ROLE_HEADING.exec(line);
    if (field) {
      const key = field[1].slice(-2);
      if (fields.has(key)) applyRoleFields();
      fields.set(key, field[2]);
      roleColumns = [];
      placeColumn = -1;
      return { line, role: "" };
    }
    applyRoleFields();
    let role = "";
    let workplaceCell = "";
    if (cells.length > 1) {
      heading = "";
      const headers = cells.flatMap((cell, index) => ROLE_FIELD.test(cell) ? [{ key: cell.slice(-2), index }] : []);
      if (headers.length) {
        roleColumns = headers;
        placeColumn = cells.findIndex((cell) => WORKPLACE.test(cell));
      } else if (cells[placeColumn] && !cells.every((cell) => /^:?-{3,}:?$/.test(cell))) {
        const values = roleColumns.map(({ key, index }): [string, string] => [key, cells[index]]);
        if (values.length && values.every(([, value]) => value)) {
          role = roleKey(values);
          namedRoles.add(role);
          workplaceCell = cells[placeColumn];
        }
      }
    } else {
      roleColumns = [];
      placeColumn = -1;
      const bracket = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
      const section = bracket && SECTION.test(bracket[1].trim());
      if (section && !bracket[2]) return { line, role: "" };
      if (bracket && !section && (!bracket[2] || WORKPLACE.test(bracket[2]))) {
        heading = `tag:${bracket[1]}`;
        if (bracket[2]) role = heading;
      } else {
        role = heading;
      }
      if (role && WORKPLACE.test(bracket?.[2] ?? line)) namedRoles.add(role);
    }
    return { line, role, workplaceCell };
  });
  applyRoleFields();
  function contextFor(quote: string) {
    const matches = rows.filter(({ line }) => line.includes(quote));
    const roles = new Set(matches.map(({ role }) => role));
    const row = matches.length === 1 ? matches[0] : undefined;
    return {
      role: roles.size > 1 ? "ambiguous" : roles.values().next().value ?? "",
      sourceLine: row?.line ?? quote,
      inWorkplaceCell: Boolean(row?.workplaceCell && (row.workplaceCell.includes(quote) || quote.includes(row.workplaceCell))),
    };
  }
  return { namedRoles, contextFor };
}
