import { expect, it } from "vitest";
import { judgePosting } from "./judge-posting";
import { readClovaPage } from "./clova-ocr";
import { mixedEntryTable } from "./entry-table";

const header = "회사\t모집 부문\t구분\t인원\t담당업무\t자격 및 우대사항";
const asOf = "2026-11-23";

it("같은 모집부문의 다른 직무를 합치지 않고 독립 제목과 필수요건은 기존 대조로 넘긴다", () => {
  const header = "모집부문\t모집직무\t구분\t우대자격\t필수요건";
  const table = [header, "개발\t백엔드\t신입\t\t", "개발\t프런트엔드\t경력\t\t"].join("\n");
  expect(mixedEntryTable(table, [], asOf)?.code).toBe("NO_EVIDENCE");
  expect(mixedEntryTable(table.replace("신입\t\t", "신입\t\t신입 지원 불가"), [], asOf)).toBeUndefined();
  expect(mixedEntryTable("경력직 채용\n" + table, [{ where: "제목", text: "경력", value: "경력만", sourceName: "공고", asOf }], asOf)).toBeUndefined();
});
const wrapped = ["하반기 신입 및 경력직 공개 채용", "모집부문 구분 담당업무 자격 요건 우대사항 근무지역",
  "\t신입 및\t제품 개발\t[신입] 이천 치킨대학 통근 가능자\t\t이천",
  "R/D\t\t자료 분석\t[경력]\t\t", "\t경력\t\t관련 업무 4년 이상\t\t치킨대학",
  "사업지원\t경력\t데이터 분석\t[경력] 관련 업무 4년 이상\t\t본사 서울 송파구",
  "구매\t신입 및 경력\t신규 거래처 관리\t[신입] 공통 요건 [경력] 관련 업무 4년 이상"].join("\n");
const run = (posting: string, entries: [string, string][]) =>
  judgePosting({ condition: "entry", posting, asOf }, { ask: async () => ({
    candidates: entries.map(([text, value]) => ({ source: "posting", where: "지원자격", text, value })),
  }) });

it("줄이 갈라진 공동채용 표에서 구매의 신입 모집과 사업지원의 경력 모집은 충돌하지 않는다", async () => {
  const { verdict } = await run(wrapped, [["신입 및 경력", "신입가능"], ["관련 업무 4년 이상", "경력만"]]);
  expect(verdict.code).toBe("NO_EVIDENCE");
  expect(verdict.reason).toMatch(/구매.*신입 및 경력.*사업지원.*경력/);
});

it("찢어진 근무지역과 통근 조건에서 함께 확인한 장소를 원문 근거에 남긴다", async () => {
  const { verdict } = await judgePosting({ posting: wrapped, asOf, condition: "location" }, { ask: async () => ({ candidates: [
    { source: "posting", where: "근무지", text: "본사 서울 송파구", sido: "서울", sigungu: "송파구", vague: "" },
  ] }) });
  expect(verdict.code).toBe("NO_EVIDENCE");
  expect(verdict.reason).toContain("이천 치킨대학");
  expect(verdict.evidence.every((e) => wrapped.includes(e.text))).toBe(true);
});

it.each(["대졸 이상", "경력 3년 이상 우대", "경력: 3년 이내", "경력 2년 미만", "경력 6개월 ↓"])(
  "신입·경력 병기에서 %s 때문에 ①을 낮추지 않는다", async (qualification) => {
    const { verdict } = await run("모집부문\t구분\t자격요건\n개발\t신입/경력\t" + qualification,
      [["신입/경력", "신입가능"], [qualification, "경력만"]]);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.questions).toEqual([]);
  });

it("신입 행의 학사 요건과 별도 경력 행의 필수 경력을 구분한다", async () => {
  const { verdict } = await run("모집부문\t구분\t자격요건\n영업\t신입\t학사 이상\n영업\t경력\t경력 3년 이상",
    [["신입", "신입가능"], ["경력", "경력만"], ["경력 3년 이상", "경력만"]]);
  expect(verdict.code).toBe("CONFIRMED");
});

it("우대 문구와 무관 문구는 같은 셀의 다른 필수 조건을 지우지 않는다", async () => {
  const row = "모집부문\t구분\t자격요건\n개발\t신입/경력\t";
  const entries: [string, string][] = [["신입/경력", "신입가능"], ["경력 3년 이상 필수", "경력만"]];
  expect((await run(row + "경력 3년 이상 필수 (석사 우대)", entries)).verdict.code).toBe("CONFLICT");
  expect(mixedEntryTable(row + "운전 경력 무관 · 개발 경력 3년 이상", [], asOf)?.code).toBe("NO_EVIDENCE");
});

it("분리된 표의 신입 자격에 명시한 필수 경력은 경력직 행과 구분한다", async () => {
  const text = wrapped.replace("[신입] 공통 요건", "[신입] 경력 3년 이상 필수");
  expect((await run(text, [["신입 및 경력", "신입가능"], ["[신입] 경력 3년 이상 필수", "경력만"]])).verdict.code).toBe("CONFLICT");
});

it("관련 경력 상한만 있으면 신입 지원 여부를 확정하지 않고 하한이 있으면 유지한다", async () => {
  for (const [text, code] of [["관련 경력 3년 이하", "NO_EVIDENCE"], ["관련 경력 3년 이상 5년 이하", "CONFIRMED"]]) {
    expect((await run(text, [[text, "경력만"]])).verdict.code).toBe(code);
  }
});

it("병합된 모집표와 공통사항·전형방법 세 장에서 5개 부문의 신입 표시와 경력 하한을 구분한다", async () => {
  const rows = [
    ["신영", "부동산 개발", "신입", "0명", "사업성 검토", "· 경력: 15년 이하"],
    ["", "", "경력", "0명"], ["", "리테일", "경력", "0명", "시장조사", "경력: 10년 이하"],
    ["", "자금", "신입", "0명", "자금 계획", "경력: 6년 이하"], ["", "", "경력", "0명"],
    ["", "인사", "경력", "0명", "급여 관리", "경력: 12년 이하"],
    ["신영에셋", "매입/매각", "경력", "0명", "제안서 작성", "경력: 3년 이상"],
    ["", "물류", "신입", "0명", "시장조사", "경력: 3년 이상"], ["", "", "경력", "0명"],
    ["", "컨설팅", "신입", "0명", "사업성 검토", "경력: 3년 이상"], ["", "", "경력", "0명"],
    ["", "임대차", "신입 경력", "0명 0명", "시장조사", "경력: 3년 이상"],
  ];
  const cells = [header.split("\t"), ...rows].flatMap((row, rowIndex) => row.flatMap((value, columnIndex) => value ? [{
    rowIndex, columnIndex, rowSpan: columnIndex === 0 && rowIndex > 0 ? 6 :
      columnIndex === 1 && rows[rowIndex]?.[1] === "" ? 2 : 1,
    cellTextLines: [{ cellWords: [{ inferText: value }] }],
  }] : []));
  const first = readClovaPage({ inferResult: "SUCCESS", tables: [{ cells,
    boundingPoly: { vertices: [{ x: 0, y: 0 }, { x: 500, y: 850 }] },
  }] }).text;
  expect(first).toContain("신영에셋\t물류\t경력");
  const pages = ["SHINYOUNG\n2026\n신영·신영에셋\n신입/경력사원 공개채용", first,
    "공통사항\n경력: 경력 요건 부합자\n근무형태\n근무지\n서울시 강남구 삼성동\n정규직 (수습기간 3개월 적용)", "전형방법\n홈페이지 접수"];
  const posting = pages.join("\n\n");
  const entries: [string, string][] = [["신입", "신입가능"], ["경력", "경력만"], ["· 경력: 15년 이하", "경력만"], ["경력: 3년 이상", "경력만"]];
  const { verdict } = await run(posting, entries);
  expect(verdict.code).toBe("NO_EVIDENCE");
  expect(verdict.headline).toContain("5곳");
  for (const role of ["신영 부동산 개발", "신영 자금", "신영에셋 물류", "신영에셋 컨설팅", "신영에셋 임대차"]) expect(verdict.reason).toContain(role);
  expect(verdict.questions[0]).toContain("물류");
  expect(verdict.evidence.every((item) => posting.includes(item.text))).toBe(true);
  const copied = pages.map((page, index) => index === 1 ? [header, ...rows.map((row) => row.join("\t").replace(/^\t/, "&#x9;"))].join("\n") : page).join("\n\n");
  const fromCopy = await judgePosting({ posting: copied, condition: "entry", asOf }, { ask: async () => ({ candidates: [
    { source: "posting", where: "제목", text: "신입/경력사원 공개채용", value: "신입가능" },
    ...entries.map(([text, value]) => ({ source: "posting", where: "지원자격", text, value })),
  ] }) });
  expect(fromCopy.verdict.headline).toContain("5곳");
  expect(fromCopy.verdict.evidence.every((item) => copied.includes(item.text))).toBe(true);
});

it.each([
  ["모집 부문 구분 인원 담당업무 자격 및 우대사항 물류 신입 0명 · 경력: 3년 이상 인사 경력 0명", [["신입", "신입가능"], ["경력: 3년 이상", "경력만"]], "NO_EVIDENCE"],
  ["신입\n· 경력: 15년 이하", [["신입", "신입가능"], ["· 경력: 15년 이하", "경력만"]], "CONFIRMED"],
  ["경력: 15년 이하", [["경력: 15년 이하", "경력만"]], "NO_EVIDENCE"],
  ["경력직만 지원 가능(15년 이하)", [["경력직만 지원 가능(15년 이하)", "경력만"]], "CONFIRMED"],
  ["모집부문: 물류\n신입 지원 가능\n신입 지원 불가", [["신입 지원 가능", "신입가능"], ["신입 지원 불가", "경력만"]], "CONFLICT"],
] as [string, [string, string][], string][])("상한과 명시적 제한을 구분한다 (%s)", async (posting, entries, code) => {
  const { verdict } = await run(posting, entries);
  expect(verdict.code).toBe(code);
  if (posting.startsWith("경력직만")) expect(verdict.headline).toBe("경력 필수");
});
