interface Vertex { x: number; y: number }
interface Box { boundingPoly?: { vertices: Vertex[] } }
interface Field extends Box { inferText: string; lineBreak?: boolean; inferConfidence?: number }
interface Cell {
  rowIndex: number;
  columnIndex: number;
  cellTextLines?: { cellWords?: { inferText: string }[] }[];
}
interface Table extends Box { cells?: Cell[]; inferConfidence?: number }
interface ClovaImage { inferResult?: string; fields?: Field[]; tables?: Table[] }

function bounds(shape: Box) {
  const vertices = shape.boundingPoly?.vertices;
  if (!vertices?.length) return;
  const x = vertices.map((v) => v.x);
  const y = vertices.map((v) => v.y);
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
}

// 일반 필드에도 포함된 표 단어는 한 번만 쓰고, 직무와 자격은 같은 행에 둔다.
export function readClovaPage(image: ClovaImage) {
  if (image.inferResult !== "SUCCESS") throw new Error("recognition failed");
  const tables = (image.tables ?? []).flatMap((table) => {
    const area = bounds(table);
    if (!area) return [];
    const rows = new Map<number, string[]>();
    for (const cell of [...(table.cells ?? [])].sort((a, b) => a.rowIndex - b.rowIndex || a.columnIndex - b.columnIndex)) {
      const words = (cell.cellTextLines ?? []).flatMap((line) => line.cellWords ?? []);
      const row = rows.get(cell.rowIndex) ?? [];
      row[cell.columnIndex] = words.map((word) => word.inferText).join(" ");
      rows.set(cell.rowIndex, row);
    }
    const text = [...rows.values()].map((row) => row.join("\t")).join("\n");
    return text.trim() ? [{ area, text }] : [];
  });
  const lines: { text: string; top: number; left: number }[] = [];
  let line: string[] = [];
  let top = 0, left = 0;
  function finishLine() {
    if (line.length) lines.push({ text: line.join(" "), top, left });
    line = [];
  }
  for (const field of image.fields ?? []) {
    const area = bounds(field);
    if (area && tables.some(({ area: t }) => {
      const x = (area.left + area.right) / 2, y = (area.top + area.bottom) / 2;
      return x >= t.left && x <= t.right && y >= t.top && y <= t.bottom;
    })) {
      finishLine();
      continue;
    }
    if (!line.length) { top = area?.top ?? 0; left = area?.left ?? 0; }
    if (field.inferText) line.push(field.inferText);
    if (field.lineBreak) finishLine();
  }
  finishLine();
  if (tables.length) {
    for (const { area, text } of tables) lines.push({ ...area, text });
    lines.sort((a, b) => a.top - b.top || a.left - b.left);
  }
  return {
    text: lines.map((part) => part.text).join("\n"),
    needsReview: [...(image.fields ?? []), ...(image.tables ?? [])].some((part) =>
      part.inferConfidence !== undefined && part.inferConfidence < 0.85),
  };
}
