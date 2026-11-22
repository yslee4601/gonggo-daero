// Q1(테스트 공고 30건): JOB-ALIO(공공기관 채용정보)의 공개 공고 페이지에서 칸을 글자 그대로 가져온다.
// 쓰는 법: node eval/q1/collect.mjs <몇 건> <공고 번호…>   (환경변수 Q1_OUT: 받아 둘 폴더. 저장소 밖을 쓴다)
// 가져온 글(응시자격 등)은 저장소에 올리지 않는다. 전화번호·이메일·담당자가 적힌 줄은 빼고 받는다.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { parse as parseHtml } from "parse5";
import { maskContacts } from "../../src/lib/ai/mask.ts";

const OUT = process.env.Q1_OUT;
if (!OUT) throw new Error("환경변수 Q1_OUT에 받아 둘 폴더를 적어 주세요 (저장소 밖).");
mkdirSync(OUT, { recursive: true });
const UA = "Mozilla/5.0 (X11; Linux x86_64) research-fetch";
const USED = new Set(["306325", "305561", "304439"]); // 개발에 쓴 공고는 뺀다
const LABELS = ["표준직무(NCS)", "학력정보", "근무분야", "채용구분", "고용형태", "대체인력여부", "근무지", "급여정보", "채용인원", "우대조건", "채용기간", "등록일"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTACT_LABEL = /^(담당자|문의처|문의|연락처)\s*[:：]?$/;
const CONTACT_VALUE = /(?<!\d)(?:01[016789]|02|0[3-6][1-5]|070)\d{7,8}(?!\d)|\d{2,4}[-.)\s]\d{3,4}[-.\s]\d{4}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const CONTACT_WORD = /담당자|문의처|문의\s*[:：]|연락처/;
// 서비스와 같은 안심번호·이메일·담당자 이름 검사에, 수집기의 줄 분리 번호 검사도 적용한다.
function hasContact(line) {
  return maskContacts(line).text !== line || CONTACT_VALUE.test(line);
}
const seoulDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
});

// null은 표 칸의 끝이다. 인라인 태그는 앞뒤 글자를 그대로 이어 붙인다.
function textLines(html) {
  const lines = [];
  let buffer = "";
  function flush() {
    const line = buffer.replace(/\s+/g, " ").trim();
    if (line) lines.push(line);
    buffer = "";
  }
  function visit(node) {
    if (node.nodeName === "#text") { buffer += node.value; return; }
    if (["script", "style", "template", "noscript", "head"].includes(node.tagName)) return;
    const block = /^(br|hr|p|div|h[1-6]|li|ul|ol|dt|dd|dl|th|td|tr|table|section|article|header|footer)$/.test(node.tagName);
    if (block) flush();
    for (const child of node.childNodes ?? []) visit(child);
    if (block) flush();
    if (["td", "th", "dd", "table"].includes(node.tagName) && lines.at(-1) !== null) lines.push(null);
  }
  visit(parseHtml(html));
  flush();
  return lines;
}

const NEXT_SECTION = /^(결격사유|전형절차|전형단계별 채용정보|첨부파일|근무조건|채용조건|기타사항|유의사항|접수방법)/;
const qualHeading = (line) => /^응시자격\s*[:：]?$/.test(line);
const sectionHeading = (line) => qualHeading(line) || /^우대사항\s*[:：]?$/.test(line) || NEXT_SECTION.test(line);

function parse(lines) {
  // 원래 줄의 위치는 유지한다. 제목이나 기관에 개인정보가 있으면 다른 줄로 대체하지 않는다.
  const ncs = lines.indexOf("표준직무(NCS)");
  if (ncs < 2) return undefined;
  const before = lines.slice(0, ncs).filter((line) => line !== null);
  const urlAt = before.findLastIndex((line) => /^공고 URL\s*[:：]/.test(line));
  const titleAt = urlAt >= 0 && before.length - urlAt <= 3 ? urlAt - 1 : before.length - 1;
  if (titleAt < 1) return undefined;
  const [org, title] = before.slice(titleAt - 1, titleAt + 1);
  if ([org, title].some((line) => hasContact(line) || CONTACT_LABEL.test(line)
    || /(?:담당자|문의처|문의|연락처)\s*[:：]/.test(line))) {
    return { skip: "기관명이나 제목에 연락처 표기가 있어 건너뜀" };
  }

  const privateLines = new Set();
  let awaitingValue = false;
  for (let i = ncs; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === null) continue;
    if (CONTACT_LABEL.test(line)) {
      awaitingValue = true;
    } else if (awaitingValue) {
      if (!/^[:：\s]+$/.test(line)) {
        awaitingValue = false;
        if (LABELS.includes(line) || sectionHeading(line)) continue;
      }
    } else if (!hasContact(line) && !CONTACT_WORD.test(line)) continue;
    privateLines.add(i);
  }

  const fields = {};
  let removedLines = 0;
  function keep(i, result) {
    if (privateLines.has(i)) removedLines += 1;
    else result.push(lines[i]);
  }
  // 한 칸에서 줄로 나뉜 전화번호도 확인한 뒤 출력 줄 수를 제한한다.
  function safeLines(values, limit) {
    const marked = values.join("\n").replace(new RegExp(CONTACT_VALUE, "g"),
      (match) => match.replace(/[^\n]+/g, "\0")).split("\n");
    const safe = values.filter((_, i) => !marked[i].includes("\0"));
    removedLines += values.length - safe.length;
    return safe.slice(0, limit);
  }
  const q = lines.findIndex((line, i) => i > ncs && qualHeading(line));
  for (let i = ncs; i < (q < 0 ? lines.length : q); i += 1) {
    const label = lines[i];
    if (!LABELS.includes(label) || Object.hasOwn(fields, label)) continue;
    const values = [];
    // 이름이 한 칸을 차지하면 바로 다음 칸이 그 값이다.
    let j = i + 1;
    if (lines[j] === null) j += 1;
    for (; j < lines.length; j += 1) {
      const line = lines[j];
      if (line === null || LABELS.includes(line) || sectionHeading(line)
        || /에서 진행중인 채용공고|^'.*'$|더보기|상세요강 전체보기/.test(line)) break;
      keep(j, values);
    }
    fields[label] = safeLines(values, 4).join(" ");
  }
  const qual = [];
  if (q >= 0) {
    for (let j = q + 1; j < lines.length; j += 1) {
      if (lines[j] === null) continue;
      if (sectionHeading(lines[j])) break;
      keep(j, qual);
    }
  }
  return { org, title, fields, qual: safeLines(qual, 20), removedLines };
}

const indexPath = `${OUT}/index.json`;
const readIndex = () => existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : [];

function save(row, body, want) {
  const lockPath = `${OUT}/index.lock`;
  const lock = openSync(lockPath, "wx");
  const temporaryIndex = `${OUT}/index.${randomUUID()}.tmp`;
  let bodyToUndo;
  try {
    const index = readIndex();
    if (index.length >= want || index.some((p) => p.idx === row.idx)) return;
    const n = String(index.length + 1).padStart(2, "0");
    const path = `${OUT}/${n}-${row.idx}.txt`;
    const file = openSync(path, "wx");
    bodyToUndo = path;
    try { writeFileSync(file, body); } finally { closeSync(file); }
    index.push({ n, ...row });
    writeFileSync(temporaryIndex, JSON.stringify(index, null, 2) + "\n", { flag: "wx" });
    renameSync(temporaryIndex, indexPath);
    bodyToUndo = undefined;
    return n;
  } finally {
    try {
      if (bodyToUndo) rmSync(bodyToUndo, { force: true });
      rmSync(temporaryIndex, { force: true });
    } finally {
      closeSync(lock);
      rmSync(lockPath);
    }
  }
}

const want = Number(process.argv[2] || 30);
const ids = process.argv.slice(3);
const have = new Set(readIndex().map((p) => p.idx));
for (const idx of ids) {
  if (have.size >= want) break;
  if (!/^\d+$/.test(idx) || USED.has(idx) || have.has(idx)) continue;
  let html = "";
  try {
    const res = await fetch(`https://job.alio.go.kr/recruitview.do?idx=${idx}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) { console.log(idx, "HTTP", res.status); continue; }
    html = await res.text();
  } catch { console.log(idx, "fetch 실패"); continue; }
  const parsed = parse(textLines(html));
  if (parsed?.skip) { console.log(idx, parsed.skip); await sleep(400); continue; }
  if (!parsed || !parsed.fields["고용형태"] || !parsed.fields["근무지"]) { console.log(idx, "칸을 읽지 못함"); await sleep(400); continue; }
  const { org, title, fields, qual, removedLines } = parsed;
  const body = [title];
  for (const label of ["근무분야", "채용구분", "고용형태", "근무지", "급여정보", "우대조건"]) {
    if (fields[label]) body.push(label, fields[label]);
  }
  if (qual.length > 0) body.push("응시자격", ...qual);
  const row = { idx, org, title, url: `https://job.alio.go.kr/recruitview.do?idx=${idx}`, collectedOn: seoulDate.format(new Date()), period: fields["채용기간"] ?? "", registeredOn: fields["등록일"] ?? "",
    fields: { 근무분야: fields["근무분야"] ?? "", 채용구분: fields["채용구분"] ?? "", 고용형태: fields["고용형태"] ?? "", 근무지: fields["근무지"] ?? "", 급여정보: fields["급여정보"] ?? "" }, removedLines };
  const n = save(row, body.join("\n") + "\n", want);
  if (!n) continue;
  have.add(idx);
  console.log(n, idx, org, "|", fields["채용구분"], "|", fields["근무분야"], "/", fields["고용형태"], "|", fields["근무지"].slice(0, 40));
  await sleep(500);
}
console.log("모은 공고:", readIndex().length);
