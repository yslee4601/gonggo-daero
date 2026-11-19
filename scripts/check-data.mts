/**
 * 회사 사실 파일 점검.
 *
 *   npm run check:data            data/companies를 점검한다
 *   npm run check:data -- 폴더    다른 폴더를 점검한다
 *
 * 오류(틀이 틀린 곳)가 하나라도 있으면 실패(종료 코드 1)로 끝난다.
 * 경고는 사람이 한 번 봐야 할 곳을 알릴 뿐이고 실패로 치지 않는다.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkCompany,
  showableFacts,
  type Issue,
} from "../src/lib/company/schema.ts";

interface FileReport {
  name: string;
  errors: Issue[];
  warnings: Issue[];
  facts: number;
  showable: number;
}

function checkFile(dir: string, name: string): FileReport {
  const report: FileReport = { name, errors: [], warnings: [], facts: 0, showable: 0 };

  let json: unknown;
  try {
    json = JSON.parse(readFileSync(join(dir, name), "utf8"));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    report.errors.push({ path: "", message: `JSON 문법이 틀렸습니다. ${detail}` });
    return report;
  }

  const result = checkCompany(json);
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

const dir = process.argv[2] ?? join("data", "companies");
const names = existsSync(dir)
  ? readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .sort()
  : [];

if (names.length === 0) {
  console.log(`회사 파일이 아직 없습니다: ${dir}`);
} else {
  const reports = names.map((name) => checkFile(dir, name));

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
    `사실 ${facts}개: 화면에 나가는 값 ${showable}개, 확인 전 ${facts - showable}개 (틀이 틀린 파일은 세지 않음)`,
  );

  if (failed > 0) process.exitCode = 1;
}
