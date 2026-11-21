import { collapseSpace } from "./verify";

const ROLE_FIELD = /^(?:모집\s*(?:단위|분야|직무)|직무|채용\s*분야)$/;
const ROLE_HEADING = /^(모집\s*(?:단위|분야|직무)|직무|채용\s*분야)\s*[:：]\s*(.+)$/;
const WORKPLACE = /^근무(?:지(?:역)?|\s*장소|처)/;
const SECTION = /^(?:근무\s*(?:조건|환경|장소|지역|지)|모집\s*요강|담당\s*업무|지원\s*자격|복리\s*후생)$/;

// 명시된 모집단위 이름과 용도를 모르는 대괄호 표제를 구분한다.
// 같은 [신입] 표제가 두 번 나와도 같은 채용 자리의 근거가 되지 않는다.
export function locationRoleLookup(source: string) {
  const lines = source.split(/\r?\n/);
  const namedRoles = new Set<string>();
  let roleColumn = -1;
  let placeColumn = -1;
  let heading = "";
  const fields = new Map<string, string>();
  function applyRoleFields() {
    if (!fields.size) return;
    // 연속된 '모집분야: 신입 공채'와 '직무: 개발'은 같은 자리의 속성이다.
    heading = `role:${fields.get("직무") ?? fields.get("단위") ?? fields.get("분야")}`;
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
      roleColumn = placeColumn = -1;
      return { line, role: "" };
    }
    applyRoleFields();
    let role = "";
    if (cells.length > 1) {
      heading = "";
      const header = cells.findIndex((cell) => ROLE_FIELD.test(cell));
      if (header >= 0) {
        roleColumn = header;
        placeColumn = cells.findIndex((cell) => WORKPLACE.test(cell));
      } else if (cells[roleColumn] && cells[placeColumn] && !cells.every((cell) => /^:?-{3,}:?$/.test(cell))) {
        role = `role:${cells[roleColumn]}`;
        namedRoles.add(role);
      }
    } else {
      roleColumn = -1;
      placeColumn = -1;
      const bracket = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
      const section = bracket && SECTION.test(bracket[1].trim());
      if (section && !bracket[2]) return { line, role: "" };
      if (bracket && !section && WORKPLACE.test(bracket[2])) role = `tag:${bracket[1]}`;
      else if (!bracket || bracket[2]) role = heading;
      if (role && WORKPLACE.test(bracket?.[2] ?? line)) namedRoles.add(role);
      if (bracket && !bracket[2]) heading = `tag:${bracket[1]}`;
      else if (!WORKPLACE.test(section ? bracket[2] : line)) heading = "";
    }
    return { line, role };
  });
  applyRoleFields();
  function roleFor(quote: string) {
    const roles = new Set(rows.filter(({ line }) => line.includes(quote)).map(({ role }) => role));
    if (roles.size > 1) return null;
    return roles.values().next().value ?? "";
  }
  return { namedRoles, roleFor };
}
