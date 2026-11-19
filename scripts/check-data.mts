/**
 * 회사 사실 파일 점검.
 *
 *   npm run check:data            data/companies(정식 자료)를 점검한다
 *   npm run check:data -- 폴더    다른 폴더를 점검한다
 *
 * 오류가 하나라도 있으면 실패(종료 코드 1)로 끝난다.
 * 경고는 사람이 한 번 봐야 할 곳을 알릴 뿐이고 실패로 치지 않는다.
 *
 * data/companies에는 사람이 원문을 확인한 값만 들어간다 (AGENTS.md 5번).
 * 그래서 이 폴더에서는 확인자가 없는 사실도 오류다. 다른 폴더에서는 경고만 낸다.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  checkCompany,
  showableFacts,
  type Issue,
} from "../src/lib/company/schema.ts";

interface FileReport {
  name: string;
  errors: Issue[];
  warnings: Issue[];
  /** 오류가 없는 파일일 때만 센다. */
  facts: number;
  showable: number;
}

function checkFile(dir: string, name: string, official: boolean): FileReport {
  const report: FileReport = { name, errors: [], warnings: [], facts: 0, showable: 0 };

  let json: unknown;
  try {
    json = JSON.parse(readFileSync(join(dir, name), "utf8"));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    report.errors.push({ path: "", message: `JSON 문법이 틀렸습니다. ${detail}` });
    return report;
  }

  const result = checkCompany(json, { requireChecked: official });
  report.warnings = result.warnings;
  if (!result.ok) {
    report.errors = result.errors;
    return report;
  }

  const expectedName = `${result.company.id}.json`;
  if (name !== expectedName) {
    report.errors.push({
      path: "id",
      message: `파일 이름과 id가 다릅니다. id가 "${result.company.id}"이면 파일 이름은 ${expectedName}이어야 합니다.`,
    });
    return report;
  }

  report.facts = result.company.facts.length;
  report.showable = showableFacts(result.company).length;
  return report;
}

function printIssues(label: string, issues: Issue[]): void {
  for (const issue of issues) {
    console.log(`    ${label}  ${issue.path || "(파일 전체)"}: ${issue.message}`);
  }
}

const OFFICIAL_DIR = join("data", "companies");
const dir = process.argv[2] ?? OFFICIAL_DIR;
const official = resolve(dir) === resolve(OFFICIAL_DIR);
const names = existsSync(dir)
  ? readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .sort()
  : [];

if (names.length === 0) {
  console.log(`회사 파일이 아직 없습니다: ${dir}`);
} else {
  console.log(
    official
      ? `${dir} 점검 (정식 자료 폴더라서 확인자가 없는 값은 오류입니다)`
      : `${dir} 점검 (정식 자료 폴더가 아니라서 확인자가 없는 값은 경고만 냅니다)`,
  );

  const reports = names.map((name) => checkFile(dir, name, official));

  for (const report of reports) {
    console.log(`${report.errors.length > 0 ? "오류" : "통과"}  ${report.name}`);
    printIssues("오류", report.errors);
    printIssues("경고", report.warnings);
  }

  const failed = reports.filter((report) => report.errors.length > 0).length;
  const facts = reports.reduce((sum, report) => sum + report.facts, 0);
  const showable = reports.reduce((sum, report) => sum + report.showable, 0);
  const warnings = reports.reduce((sum, report) => sum + report.warnings.length, 0);

  console.log("");
  console.log(`회사 파일 ${reports.length}개 가운데 오류가 있는 파일 ${failed}개, 경고 ${warnings}개`);
  console.log(
    official
      ? `화면에 나가는 값 ${showable}개 (오류가 있는 파일은 세지 않음)`
      : `사실 ${facts}개: 화면에 나가는 값 ${showable}개, 확인 전 ${facts - showable}개 (오류가 있는 파일은 세지 않음)`,
  );

  if (failed > 0) process.exitCode = 1;
}
