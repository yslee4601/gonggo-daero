/**
 * /api/judge 처리 (서버). 요청 본문을 읽고 judgePosting으로 판정해 JSON으로 답한다.
 * src/app/api/judge/route.ts는 이 함수를 부르기만 한다.
 *
 * - 답에는 verdict, masked, dropped, aiFailed, tooLong, company만 담는다. aiError는 내보내지 않는다.
 * - AI가 실패하면 조건과 aiError만 한 줄로 기록한다. 공고 글은 기록하지 않는다.
 * - 회사는 AI를 부르기 전에 코드로 정한다. 화면에서 고른 회사(companyId)가 있으면 그 회사,
 *   없으면 공고 글에 이름이 나오는 회사가 꼭 하나일 때 그 회사다. 둘 이상이면 정하지 않는다.
 *   정한 회사의 사실을 judgePosting에 넘긴다 (확인자가 없거나 2차 출처인 값은 엔진이 쓰지 않는다).
 * - 어느 회사로 대조했는지 company로 알려, 잘못 고른 회사가 화면에서 보이게 한다.
 */
import type { Company } from "@/types";
import type { AskModel } from "./ai/client";
import { findCompanies } from "./company/find";
import { judgePosting } from "./judge-posting";
import { parseJudgeRequest } from "./judge-request";

export interface JudgeHandlerDeps {
  ask: AskModel;
  /** 기준일 (YYYY-MM-DD) */
  today: () => string;
  /** 서버 기록. AI 실패 때만 부른다. */
  log?: (line: string) => void;
  /** 대조에 쓸 수 있는 회사 목록 (사람이 확인한 정식 자료) */
  companies: readonly Company[];
}

/** 어느 회사의 자료로 대조했는지 */
export type CompanyNote =
  | { status: "matched"; id: string; name: string; by: "chosen" | "name" }
  | { status: "ambiguous"; names: string[] }
  | { status: "none" };

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

/** 서울 시간 기준 오늘 날짜 (YYYY-MM-DD) */
export function todayInSeoul(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * 공고 글에서 회사를 찾는다. 회사 이름은 개인정보가 아니라서 가리기 전의 글에서 찾는다.
 * 꼭 하나만 나와야 그 회사로 본다.
 */
function companyFromPosting(
  posting: string,
  companies: readonly Company[],
): { company?: Company; note: CompanyNote } {
  const matches = findCompanies(posting, companies);
  if (matches.length === 0) return { note: { status: "none" } };
  if (matches.length > 1) {
    return { note: { status: "ambiguous", names: matches.map((match) => match.company.name) } };
  }
  const { company } = matches[0];
  return { company, note: { status: "matched", id: company.id, name: company.name, by: "name" } };
}

export async function handleJudge(request: Request, deps: JudgeHandlerDeps): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { message: "요청을 읽지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요." });
  }

  const parsed = parseJudgeRequest(body);
  if (!parsed.ok) return json(parsed.status, { message: parsed.message });

  const { companyId, ...input } = parsed.value;
  let chosen: { company?: Company; note: CompanyNote };
  if (companyId !== undefined) {
    const company = deps.companies.find((item) => item.id === companyId);
    if (!company) {
      return json(400, { message: "고른 회사를 찾지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요." });
    }
    chosen = { company, note: { status: "matched", id: company.id, name: company.name, by: "chosen" } };
  } else {
    chosen = companyFromPosting(input.posting, deps.companies);
  }

  const result = await judgePosting(
    { ...input, asOf: deps.today(), ...(chosen.company ? { facts: chosen.company.facts } : {}) },
    { ask: deps.ask },
  );

  if (result.aiFailed) {
    deps.log?.(`[judge] AI 실패 condition=${parsed.value.condition} aiError=${result.aiError ?? ""}`);
  }

  const { verdict, masked, dropped, aiFailed, tooLong } = result;
  return json(200, { verdict, masked, dropped, aiFailed, tooLong, company: chosen.note });
}
