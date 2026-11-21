/**
 * 앱에 싣는 정식 회사 파일 목록 (data/companies).
 *
 * 파일을 더하는 법: 아래처럼 불러온 뒤 FILES에 넣는다.
 *
 *   import fadu from "../../../data/companies/fadu.json";
 *   const FILES: readonly unknown[] = [fadu];
 *
 * 더하는 것을 잊으면 registry.test.ts가 실패한다 (폴더의 파일과 목록을 맞춰 본다).
 * 실행할 때도 checkCompany(requireChecked)로 다시 검사해, 사람이 확인한 값만 쓴다 (AGENTS.md 5번).
 */
import type { Company } from "@/types";
import fadu from "../../../data/companies/fadu.json";
import finemtec from "../../../data/companies/finemtec.json";
import kiria from "../../../data/companies/kiria.json";
import knf from "../../../data/companies/knf.json";
import kospo from "../../../data/companies/kospo.json";
import pha from "../../../data/companies/pha.json";
import { checkCompany } from "./schema";

const FILES: readonly unknown[] = [fadu, finemtec, kiria, knf, kospo, pha];

/** 검사를 통과한 파일만 회사로 싣는다. 통과하지 못한 파일 수를 함께 돌려준다. */
export function loadCompanies(files: readonly unknown[]): { companies: Company[]; rejected: number } {
  const companies: Company[] = [];
  let rejected = 0;
  for (const file of files) {
    const check = checkCompany(file, { requireChecked: true });
    if (check.ok) companies.push(check.company);
    else rejected += 1;
  }
  return { companies, rejected };
}

const loaded = loadCompanies(FILES);

export const COMPANIES: readonly Company[] = loaded.companies;

/** FILES 가운데 검사를 통과하지 못해 싣지 않은 파일 수. 0이어야 한다 (테스트가 본다). */
export const REJECTED_FILES: number = loaded.rejected;
