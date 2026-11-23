import { unspecifiedEntryRequirement, type EntryMark } from "@/engine/entry";
import { postingEvidence } from "@/engine/marks";
import type { Verdict } from "@/types";
import { SOURCE_NAMES } from "./ai/verify";

const ROLE = /^(?:모집|채용)(?:부문|분야|직무)$/;
const TRACK = /^(?:채용|모집|경력)?구분$/;
const JOINT_TITLE = /^\s*(?:신입\s*[/·]\s*경력|경력\s*[/·]\s*신입)(?:사원|직)?\s*(?:공개\s*)?(?:채용|모집)\s*$/;

// 모집구분에 신입·경력을 나란히 적은 공고 한 건의 요약. 분류와 자격의 원문을 따로 본다.
export function mixedEntryTable(posting: string, marks: EntryMark[], asOf: string): Verdict | undefined {
  const rawLines = posting.split(/\r?\n/);
  const lines = rawLines.map((line) => line.replace(/&#(?:x0*9|0*9);/gi, "\t").replace(/\\$/, ""));
  // 표 한 덩어리가 한 줄로 복사돼 행 경계를 잃은 경우, 모집부문 개수나 같은 자리의 충돌을 단정하지 않는다.
  const flattened = lines.find((line) => /모집\s*(?:부문|분야)\s+구분\s+인원\s+담당\s*업무/.test(line) &&
    /신입\s+\d+\s*명/.test(line) && /경력\s+\d+\s*명/.test(line));
  if (flattened && marks.every((mark) => mark.value === "표기없음" || flattened.includes(mark.text) || JOINT_TITLE.test(mark.text))) return {
    condition: "entry", code: "NO_EVIDENCE", headline: "모집부문별 신입 지원 여부를 확인해 주세요",
    reason: "신입과 경력 모집 표시는 있지만 표의 행을 구분하기 어려워요. 원본에서 지원할 부문의 구분과 자격을 확인해 주세요.",
    evidence: marks.filter((mark) => mark.value !== "표기없음").map(postingEvidence),
    questions: ["제가 지원하는 부문은 신입도 지원할 수 있나요?"], aiWritten: [],
  };
  const header = lines.findIndex((line) => {
    const cells = line.split("\t").map((cell) => cell.replace(/\s/g, ""));
    return cells.some((cell) => ROLE.test(cell)) && cells.some((cell) => TRACK.test(cell)) &&
      cells.some((cell) => /자격|요건/.test(cell));
  });
  if (header < 0) return;
  const names = lines[header].split("\t").map((cell) => cell.replace(/\s/g, ""));
  const roleColumns = names.flatMap((name, index) => ROLE.test(name) ? [index] : []);
  const trackAt = names.findIndex((name) => TRACK.test(name));
  const companyAt = names.findIndex((name) => /^(?:회사|회사명)$/.test(name));
  const qualificationColumns = names.flatMap((name, index) => /자격|요건/.test(name) &&
    !/^(?:우대|선호)(?:자격|요건|조건)/.test(name) ? [index] : []);
  const open = new Map<string, string>();
  const careerRoles = new Set<string>();
  const withMinimum = new Set<string>();
  const tableLines: string[] = [];
  let sawNew = false;
  let sawCareer = false;
  let ambiguous = false;
  let hasUnnamedCareerRow = false;
  let hasOtherQualification = false;
  let end = header + 1;
  for (; end < lines.length && lines[end].includes("\t"); end++) {
    const line = lines[end];
    const cells = line.split("\t").map((cell) => cell.trim());
    const track = cells[trackAt] ?? "";
    const separateTracks = /^(?:신입[\s/·,]+경력|경력[\s/·,]+신입)$/.test(track);
    if (!separateTracks && track !== "신입" && track !== "경력") {
      ambiguous = true;
      continue;
    }
    const isNew = track === "신입" || separateTracks;
    sawNew ||= isNew;
    sawCareer ||= track === "경력" || separateTracks;
    tableLines.push(line);
    const clauses = qualificationColumns.flatMap((index) =>
      (cells[index] ?? "").replace(/[（(]\s*(우대|선호|가점|가산점)\s*[)）]/g, "·$1 ")
        .split(/[·•;,，()（）]|\s+및\s+|\s+\.\s+/));
    // 신입 행에 직접 적은 지원 제한 등은 기존 모집단위 충돌 판정으로 넘긴다.
    if (clauses.some((part) => /신입.{0,12}(?:불가|제외|불가능)|경력(?:직|자)만|(?:전원|모두|공통).*(?:경력|필수)|경력[^()（）]*필수/.test(part))) return;
    const requirements = clauses.filter((part) => !/우대|선호|가점|가산점/.test(part) && !unspecifiedEntryRequirement(part));
    if (isNew && requirements.some((part) => /경력/.test(part) && !/경력\s*무관/.test(part))) hasOtherQualification = true;
    const roleParts = roleColumns.map((index) => cells[index]);
    const role = roleParts.every(Boolean) ? roleParts.join(" / ") : "";
    if (!role || cells.length > names.length) {
      if (isNew || cells.length > names.length) ambiguous = true;
      // 이름이 비어 있는 경력 행은 특정 직무에 귀속시키지 않는다.
      if (!role && track === "경력") hasUnnamedCareerRow = true;
      continue;
    }
    const label = [cells[companyAt], role].filter(Boolean).join(" ");
    if (track === "경력" || separateTracks) careerRoles.add(label);
    if (!isNew) continue;
    open.set(label, rawLines[end].trim().replace(/\\$/, ""));
    if (requirements.some((part) => /경력\s*[:：]?\s*\d+\s*(?:년|개월)\s*(?:이상|↑)/.test(part))) withMinimum.add(label);
  }
  if (!sawNew || !sawCareer) return;
  const careerOnlyRole = [...careerRoles].some((label) => !open.has(label));
  if (!hasUnnamedCareerRow && [...withMinimum].some((label) => !careerRoles.has(label))) return;
  // 표 밖의 독립적인 제목·자격과 뒤에 이어진 다른 표도 기존 대조 대상으로 남긴다.
  const outside = [...lines.slice(0, header), ...lines.slice(end)].filter((line) => !JOINT_TITLE.test(line));
  const stated = marks.filter((mark) => mark.value !== "표기없음" && !(mark.where.endsWith("제목") &&
    lines.slice(0, header).some((line) => JOINT_TITLE.test(line) && line.includes(mark.text))));
  if (outside.some((line) => line.includes("\t") && /모집\s*(?:부문|분야)|채용\s*구분/.test(line)) ||
      stated.some((mark) => mark.where.endsWith("제목") || !tableLines.some((line) => line.includes(mark.text)) ||
        outside.some((line) => line.includes(mark.text) && /신입|경력(?:직|자)?\s*(?:필수|[0-9])/.test(line)))) return;
  const roles = [...open.keys()];
  const confirmedCount = !ambiguous && roles.length > 0;
  const clarify = [...withMinimum].join(", ");
  const allOpen = confirmedCount && !careerOnlyRole && !hasUnnamedCareerRow && !hasOtherQualification;
  return {
    condition: "entry", code: allOpen ? "CONFIRMED" : "NO_EVIDENCE",
    headline: confirmedCount ? `신입 모집 표시가 있는 부문은 ${roles.length}곳이에요` : "모집부문별 신입 지원 여부를 확인해 주세요",
    reason: [roles.length ? `신입 표시를 확인한 부문은 ${roles.join(", ")}입니다.` : "표에서 신입·경력 모집 구분을 확인했어요.",
      clarify ? `${clarify}의 경력 연수가 신입에게도 적용되는지 확인해 주세요.` : "지원할 부문의 세부 자격을 확인해 주세요."].join(" "),
    evidence: [...open.values()].map((text) => ({ kind: "posting", text, sourceName: SOURCE_NAMES.posting, asOf })),
    questions: allOpen ? [] : [clarify ? `${[...withMinimum][0]} 부문에서 신입 지원자에게도 기재된 경력이 필요한가요?` : "제가 지원하는 부문은 신입에게 어떤 자격을 요구하나요?"],
    aiWritten: [],
  };
}
