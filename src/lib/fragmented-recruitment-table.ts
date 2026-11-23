import type { EntryMark } from "@/engine/entry";
import type { Verdict } from "@/types";
import { SOURCE_NAMES } from "./ai/verify";

// OCR이 열 이름은 한 문장으로, 표 안의 여러 줄은 탭으로 나눈 경우.
function recruitmentRows(text: string) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) =>
    /^모집\s*(?:부문|분야)\s+구분\s+담당\s*업무\s+자격\s*요건\s+우대\s*사항\s+근무\s*(?:지역|지)$/.test(line.trim()));
  if (start < 0) return [];
  const rows = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.trim()) continue;
    if (!line.includes("\t")) break;
    rows.push({ line, cells: line.split("\t").map((cell) => cell.trim()) });
  }
  return rows;
}

export function fragmentedEntry(text: string, marks: EntryMark[], asOf: string): Verdict | undefined {
  const rows = recruitmentRows(text);
  const mixed = rows.find(({ cells }) => cells[0] && /^신입\s*(?:및|[/·])\s*경력$/.test(cells[1]) &&
    cells[3]?.includes("[신입]") && cells[3]?.includes("[경력]"));
  const career = rows.find(({ cells }) => cells[0] && cells[0] !== mixed?.cells[0] && cells[1] === "경력");
  if (!mixed || !career || /신입\s*(?:지원\s*)?(?:불가|제외)|경력(?:직|자)만/.test(text)) return;
  let freshQualifications = false;
  for (const { cells } of rows) {
    if (cells[0] || cells[1]) freshQualifications = cells[1] === "신입";
    for (const part of (cells[3] ?? "").split(/(\[신입\]|\[경력\])/)) {
      if (part === "[신입]" || part === "[경력]") freshQualifications = part === "[신입]";
      else if (freshQualifications && marks.some((mark) => mark.value === "경력만" &&
        part.trim() && part.includes(mark.text.replace(/^\[신입\]\s*/, "")))) return;
    }
  }
  const rowLines = new Set(rows.map(({ line }) => line));
  const outside = text.split(/\r?\n/).filter((line) => !rowLines.has(line));
  if (outside.some((line) => /경력\s*[:：]?\s*\d+\s*년\s*이상|경력\s*필수/.test(line))) return;
  if (marks.some((m) => m.value === "경력만" && !rows.some(({ line }) => line.includes(m.text)) &&
      !/신입\s*및\s*경력/.test(m.text))) return;
  return { condition: "entry", code: "NO_EVIDENCE", headline: "모집부문에 따라 신입 지원 여부가 달라요",
    reason: `${mixed.cells[0]}의 구분은 ‘${mixed.cells[1]}’, ${career.cells[0]}의 구분은 ‘경력’이에요. 지원할 부문의 자격을 확인해 주세요.`,
    evidence: [mixed, career].map(({ line }) => ({ kind: "posting", text: line.trim(), sourceName: SOURCE_NAMES.posting, asOf })),
    questions: ["제가 지원할 부문은 신입도 지원할 수 있나요?"], aiWritten: [] };
}

// 근무지역 열에 갈라진 두 단어가 인접한 자격 칸의 통근 장소와 글자 그대로 일치할 때만 보충한다.
export function commutingPlaces(text: string): string[] {
  const rows = recruitmentRows(text);
  const places = new Set<string>();
  for (const [i, row] of rows.entries()) {
    const first = row.cells[5];
    if (!first || !/^[가-힣]{2,8}$/.test(first)) continue;
    const next = rows.slice(i + 1, i + 4).find(({ cells }) => cells[5]);
    if (!next || !/^[가-힣]{2,12}$/.test(next.cells[5])) continue;
    const place = first + " " + next.cells[5];
    if (rows.slice(Math.max(0, i - 3), i + 5).some(({ cells }) => cells[3]?.includes(place + " 통근"))) places.add(place);
  }
  return [...places];
}
