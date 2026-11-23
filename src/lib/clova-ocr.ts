interface Vertex { x: number; y: number }
interface Box { boundingPoly?: { vertices: Vertex[] } }
interface Field extends Box { inferText: string; lineBreak?: boolean; inferConfidence?: number }
interface Cell extends Box {
  rowIndex: number;
  columnIndex: number;
  rowSpan?: number;
  cellTextLines?: { cellWords?: (Box & { inferText: string })[] }[];
}
interface Table extends Box { cells?: Cell[]; inferConfidence?: number }
interface ClovaImage { inferResult?: string; fields?: Field[]; tables?: Table[] }

interface Area { left: number; right: number; top: number; bottom: number }
interface Line { text: string; area?: Area }

function bounds(shape: Box): Area | undefined {
  const vertices = shape.boundingPoly?.vertices;
  if (!vertices?.length) return;
  const x = vertices.map((v) => v.x);
  const y = vertices.map((v) => v.y);
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
}

function union(a?: Area, b?: Area): Area | undefined {
  if (!a || !b) return a ?? b;
  return { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) };
}

function tableRows(table: Table) {
  const rows = new Map<number, { columns: string[]; rightCell?: Area; lastWord?: Box & { inferText: string } }>();
  const cells = table.cells ?? [];
  const textOf = (cell: Cell) => (cell.cellTextLines ?? []).flatMap((line) => line.cellWords ?? []);
  // 명시적으로 병합된 회사·부문 이름만 그 범위의 기존 행에 보존한다.
  const identityColumns = new Set(cells.filter((cell) => cell.rowIndex === 0 &&
    /^(?:회사(?:명)?|(?:모집|채용)(?:부문|분야|직무))$/.test(textOf(cell).map((word) => word.inferText).join("").replace(/\s/g, "")))
    .map((cell) => cell.columnIndex));
  for (const cell of cells) {
    const row = rows.get(cell.rowIndex) ?? { columns: [] };
    const words = textOf(cell);
    if (cell.columnIndex >= row.columns.length) {
      row.rightCell = bounds(cell);
      row.lastWord = words.at(-1);
    }
    row.columns[cell.columnIndex] = words.map((word) => word.inferText).join(" ");
    rows.set(cell.rowIndex, row);
  }
  for (const cell of cells) {
    if (!cell.rowIndex || !identityColumns.has(cell.columnIndex) || !(cell.rowSpan && cell.rowSpan > 1)) continue;
    const name = rows.get(cell.rowIndex)?.columns[cell.columnIndex];
    if (!name) continue;
    for (let index = cell.rowIndex + 1; index < cell.rowIndex + cell.rowSpan && rows.has(index); index++) {
      rows.get(index)!.columns[cell.columnIndex] ??= name;
    }
  }
  return [...rows.entries()].sort(([a], [b]) => a - b)
    .map(([, row]) => ({ text: row.columns.join("\t"), rightCell: row.rightCell, lastWord: row.lastWord }));
}

const postingLabel = /^(?:모집분야|모집인원|고용형태|근무형태|급여|근무시간|근무지|지역|경력|학력|직책|우대|스킬|마감일)[:：]?$/;
const quantitySuffix = /^(?:↑|↓|이상|이하)$/;

// 좌우 두 칸이 서로 다른 줄로 반환될 때 같은 높이에서 가장 가까운 값만 잇는다.
// 독립된 열의 문단이나 카드에는 원래 읽기 순서를 유지한다.
function joinFormLines(lines: Line[]) {
  const positioned = lines.filter((line): line is Line & { area: Area } => Boolean(line.area));
  const quantities = positioned.filter((line) => /^\d+(?:\.\d+)?\s*(?:년|개월|세|명)$/.test(line.text));
  const labels = new Set(positioned.filter((line) => postingLabel.test(line.text)));
  for (const line of [...quantities, ...labels]) {
    const label = labels.has(line);
    const a = line.area;
    const height = a.bottom - a.top;
    let next: (Line & { area: Area }) | undefined;
    for (const other of positioned) {
      const b = other.area;
      const gap = b.left - a.right;
      if (!other.text || other === line || gap < -1 || gap > height * (label ? 3 : 1)
        || Math.abs((a.top + a.bottom) - (b.top + b.bottom)) > Math.min(height, b.bottom - b.top) * 0.8) continue;
      if (!next || b.left < next.area.left) next = other;
    }
    if (!next || labels.has(next) || (!label && !quantitySuffix.test(next.text))) continue;
    line.text += (label ? "\t" : " ") + next.text;
    line.area = union(line.area, next.area)!;
    next.text = "";
  }
  for (const label of positioned.filter((line) => line.text === "경력")) {
    const a = label.area;
    const height = a.bottom - a.top;
    const below = positioned.filter(({ text, area: b }) =>
      /^\d+\s*년\s*(?:↑|↓|이상|이하)$/.test(text) && b.top >= a.bottom - 1 && b.top <= a.bottom + height
      && Math.abs((a.left + a.right) - (b.left + b.right)) <= height);
    if (below.length === 1) {
      label.text += "\t" + below[0].text;
      below[0].text = "";
    }
  }
}

export function readClovaPage(image: ClovaImage) {
  if (image.inferResult !== "SUCCESS") throw new Error("recognition failed");
  const tables = (image.tables ?? []).flatMap((table) => {
    const area = bounds(table);
    const rows = tableRows(table);
    return area && rows.some((row) => row.text.trim()) ? [{ area, rows }] : [];
  });
  const lines: Line[] = [];
  let words: string[] = [];
  let lineArea: Area | undefined;
  let continuation: { row: Line; last: Area } | undefined;
  function finishLine() {
    if (words.length) lines.push({ text: words.join(" "), area: lineArea });
    words = [];
    lineArea = undefined;
  }
  for (const field of image.fields ?? []) {
    const area = bounds(field);
    if (area && field.inferText) {
      const middle = (area.top + area.bottom) / 2;
      const edge = tables.find((t) => area.left < t.area.right && area.right > t.area.right
        && middle >= t.area.top && middle < t.area.bottom);
      const clipped = edge?.rows.find(({ rightCell }) => rightCell && area.left < rightCell.right
        && area.right > rightCell.right && middle >= rightCell.top && middle < rightCell.bottom);
      // 표 경계가 글자 중간을 자르면 해당 행에 이어 쓴다. 이미 셀 끝에 포함된 단어는 한 번만 쓴다.
      const last = continuation?.last;
      const continues = last && area.left >= last.right - 1 && area.left - last.right <= 2 * (last.bottom - last.top)
        && middle >= last.top && middle <= last.bottom;
      const row = clipped ?? (continues ? continuation?.row : undefined);
      if (row) {
        finishLine();
        const lastWord = clipped?.lastWord;
        const previous = lastWord?.inferText.trim().split(/\s+/).at(-1);
        const lastBox = lastWord && bounds(lastWord);
        const overlaps = !lastBox || (area.left < lastBox.right && area.right > lastBox.left
          && area.top < lastBox.bottom && area.bottom > lastBox.top);
        if (previous && overlaps && field.inferText.startsWith(previous) && row.text.endsWith(previous)) {
          row.text += field.inferText.slice(previous.length);
        } else {
          row.text += " " + field.inferText;
        }
        continuation = field.lineBreak ? undefined : { row, last: area };
        continue;
      }
    }
    continuation = undefined;
    if (area && tables.some(({ area: t }) => {
      const x = (area.left + area.right) / 2, y = (area.top + area.bottom) / 2;
      return x >= t.left && x <= t.right && y >= t.top && y <= t.bottom;
    })) {
      finishLine();
      continue;
    }
    if (field.inferText) {
      words.push(field.inferText);
      lineArea = union(lineArea, area);
    }
    if (field.lineBreak) finishLine();
  }
  finishLine();
  joinFormLines(lines);
  for (const { area, rows } of tables) {
    lines.push({ text: rows.map((row) => row.text).join("\n"), area });
  }
  if (tables.length) lines.sort((a, b) => (a.area?.top ?? 0) - (b.area?.top ?? 0) || (a.area?.left ?? 0) - (b.area?.left ?? 0));
  return {
    text: lines.filter((line) => line.text).map((line) => line.text).join("\n"),
    needsReview: [...(image.fields ?? []), ...(image.tables ?? [])].some((part) =>
      part.inferConfidence !== undefined && part.inferConfidence < 0.85),
  };
}
