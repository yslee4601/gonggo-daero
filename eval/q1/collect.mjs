// Q1(테스트 공고 30건): JOB-ALIO(공공기관 채용정보)의 공개 공고 페이지에서 칸을 글자 그대로 가져온다.
// 쓰는 법: node eval/q1/collect.mjs <몇 건> <공고 번호…>   (환경변수 Q1_OUT: 받아 둘 폴더. 저장소 밖을 쓴다)
// 가져온 글(응시자격 등)은 저장소에 올리지 않는다. 전화번호·이메일·담당자가 적힌 줄은 빼고 받는다.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const OUT = process.env.Q1_OUT;
if (!OUT) throw new Error("환경변수 Q1_OUT에 받아 둘 폴더를 적어 주세요 (저장소 밖).");
mkdirSync(OUT, { recursive: true });
const UA = "Mozilla/5.0 (X11; Linux x86_64) research-fetch";
const USED = new Set(["306325", "305561", "304439"]); // 개발에 쓴 공고는 뺀다
const LABELS = ["표준직무(NCS)", "학력정보", "근무분야", "채용구분", "고용형태", "대체인력여부", "근무지", "급여정보", "채용인원", "우대조건", "채용기간", "등록일"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTACT_LABEL = /^(담당자|문의처|문의|연락처)\s*[:：]?$/;
const PRIVATE = /\d{2,4}[-.)\s]\d{3,4}[-.\s]\d{4}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|담당자|문의처|문의\s*[:：]|연락처/;
const seoulDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
});

function textLines(html) {
  return html.replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/<\/?(?:br|hr|p|div|h[1-6]|li|ul|ol|dt|dd|dl|th|td|tr|table|section|article|header|footer)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .split("\n").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

function withoutContacts(lines) {
  const kept = [];
  let awaitingValue = false;
  for (const line of lines) {
    if (CONTACT_LABEL.test(line)) {
      awaitingValue = true;
      continue;
    }
    if (awaitingValue) {
      if (/^[:：\s]+$/.test(line)) continue;
      awaitingValue = false;
      if (!LABELS.includes(line) && line !== "응시자격") continue;
    }
    if (!PRIVATE.test(line)) kept.push(line);
  }
  return kept;
}

function parse(lines) {
  // 칸 묶음은 '표준직무(NCS)'로 시작한다. 그 앞이 [기관 이름, 공고 제목, (공고 URL :, 주소)] 순서다.
  const ncs = lines.indexOf("표준직무(NCS)");
  if (ncs < 3) return undefined;
  const urlAt = lines.slice(0, ncs).findLastIndex((line) => /^공고 URL\s*[:：]/.test(line));
  const titleAt = urlAt >= 0 && ncs - urlAt <= 3 ? urlAt - 1 : ncs - 1;
  const at = titleAt - 1;
  const org = lines[titleAt - 1], title = lines[titleAt];
  if (!org || !title) return undefined;
  const fields = {};
  for (let i = at; i < lines.length; i += 1) {
    if (LABELS.includes(lines[i]) && fields[lines[i]] === undefined) {
      // 값은 다음 칸 이름이 나오기 전까지 (우대조건은 여러 줄일 수 있다)
      const vals = [];
      for (let j = i + 1; j < lines.length && !LABELS.includes(lines[j]) && vals.length < 4; j += 1) {
        if (/에서 진행중인 채용공고|^'.*'$|더보기|상세요강 전체보기/.test(lines[j])) break;
        vals.push(lines[j]);
      }
      fields[lines[i]] = vals.join(" ");
    }
  }
  // 응시자격: '응시자격' 줄부터 '결격사유'·'전형절차'·'우대사항' 같은 다음 묶음 앞까지, 20줄까지만
  const q = lines.indexOf("응시자격");
  const qual = [];
  if (q >= 0) {
    for (let j = q + 1; j < lines.length && qual.length < 20; j += 1) {
      if (/^우대사항\s*[:：]?$/.test(lines[j]) || /^(결격사유|전형절차|전형단계별 채용정보|첨부파일|근무조건|채용조건|기타사항|유의사항|접수방법)/.test(lines[j])) break;
      qual.push(lines[j]);
    }
  }
  return { org, title, fields, qual };
}

const want = Number(process.argv[2] || 30);
const ids = process.argv.slice(3);
const index = existsSync(`${OUT}/index.json`) ? JSON.parse(readFileSync(`${OUT}/index.json`, "utf8")) : [];
const have = new Set(index.map((p) => p.idx));
for (const idx of ids) {
  if (index.length >= want) break;
  if (USED.has(idx) || have.has(idx)) continue;
  let html = "";
  try {
    const res = await fetch(`https://job.alio.go.kr/recruitview.do?idx=${idx}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) { console.log(idx, "HTTP", res.status); continue; }
    html = await res.text();
  } catch { console.log(idx, "fetch 실패"); continue; }
  const parsed = parse(textLines(html));
  if (!parsed || !parsed.fields["고용형태"] || !parsed.fields["근무지"]) { console.log(idx, "칸을 읽지 못함"); await sleep(400); continue; }
  const { org, title, fields, qual } = parsed;
  const body = [title];
  for (const label of ["근무분야", "채용구분", "고용형태", "근무지", "급여정보", "우대조건"]) {
    if (fields[label]) body.push(label, fields[label]);
  }
  if (qual.length > 0) body.push("응시자격", ...qual);
  const kept = withoutContacts(body);
  const n = String(index.length + 1).padStart(2, "0");
  writeFileSync(`${OUT}/${n}-${idx}.txt`, kept.join("\n") + "\n");
  index.push({ n, idx, org, title, url: `https://job.alio.go.kr/recruitview.do?idx=${idx}`, collectedOn: seoulDate.format(new Date()), period: fields["채용기간"] ?? "", registeredOn: fields["등록일"] ?? "",
    fields: { 근무분야: fields["근무분야"] ?? "", 채용구분: fields["채용구분"] ?? "", 고용형태: fields["고용형태"] ?? "", 근무지: fields["근무지"] ?? "", 급여정보: fields["급여정보"] ?? "" }, removedLines: body.length - kept.length });
  const temporaryIndex = `${OUT}/index.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporaryIndex, JSON.stringify(index, null, 2) + "\n", { flag: "wx" });
    renameSync(temporaryIndex, `${OUT}/index.json`);
  } finally {
    rmSync(temporaryIndex, { force: true });
  }
  have.add(idx);
  console.log(n, idx, org, "|", fields["채용구분"], "|", fields["근무분야"], "/", fields["고용형태"], "|", fields["근무지"].slice(0, 40));
  await sleep(500);
}
console.log("모은 공고:", index.length);
