/**
 * /api/judge 처리 (서버). 요청 본문을 읽고 judgePosting으로 판정해 JSON으로 답한다.
 * src/app/api/judge/route.ts는 이 함수를 부르기만 한다.
 *
 * - 답에는 verdict, masked, dropped, aiFailed, tooLong, company만 담는다. aiError는 내보내지 않는다.
 * - AI가 실패하면 조건과 aiError만 한 줄로 기록한다. 공고 글은 기록하지 않는다.
 * - 회사는 자동으로 정하지 않는다. 화면에서 고른 회사(companyId)가 있을 때만 그 회사의 사실을
 *   judgePosting에 넘긴다 (확인자가 없거나 2차 출처인 값은 엔진이 쓰지 않는다).
 *   고른 회사가 없으면 공고 글에 이름이 나오는 회사를 후보로만 알린다. 다른 회사의 공고에
 *   고객사 이름만 나와도 그 회사 주소로 그럴듯한 판정이 나오지 않게 하기 위해서다.
 * - 어느 회사로 대조했는지(또는 고를 후보를) company로 알린다.
 * - 같은 곳에서 너무 자주 부르면 AI를 부르지 않고 429로 답한다 (요금이 새지 않게 하는 1차 방어선).
 */
import type { Company } from "@/types";
import type { AskModel } from "./ai/client";
import { findCompanies } from "./company/find";
import { showableFacts } from "./company/schema";
import { judgePosting } from "./judge-posting";
import { parseJudgeRequest } from "./judge-request";
import { createRateLimiter } from "./rate-limit";

export interface JudgeHandlerDeps {
  ask: AskModel;
  /** 기준일 (YYYY-MM-DD) */
  today: () => string;
  /** 서버 기록. AI 실패 때만 부른다. */
  log?: (line: string) => void;
  /** 대조에 쓸 수 있는 회사 목록 (사람이 확인한 정식 자료) */
  companies: readonly Company[];
  /**
   * 이 접속 주소의 요청을 받으면 0(한 번으로 센다), 막으면 다시 받을 때까지 남은 시간(ms).
   * 주지 않으면 횟수를 제한하지 않는다 (테스트용).
   */
  limit?: (clientKey: string) => number;
}

const MINUTE_MS = 60_000;

/** 막힌 요청에 주는 안내문. 남은 시간은 분으로 올려 적는다 (1분이 안 되면 1분). */
export function tooManyMessage(waitMs: number): string {
  const minutes = Math.max(1, Math.ceil(waitMs / MINUTE_MS));
  return `요청이 너무 많습니다. ${minutes}분쯤 뒤에 다시 시도해 주세요.`;
}

/**
 * 판정 주소의 요청 횟수 제한을 만든다.
 * - 접속 주소 하나마다 1분에 20번, 1시간에 200번까지
 * - 모든 접속을 합쳐 1분에 120번까지
 * 두 한도를 모두 통과한 요청만 양쪽에 센다. 한쪽에서 막힌 요청이 다른 쪽 횟수를 깎으면,
 * 한 곳에서 연달아 누른 것이 다른 사람을 막거나(전체 한도), 전체가 붐빌 때 다시 눌러 본 것이
 * 자기 한도를 다 써 버린다(접속 주소별 한도).
 * 받으면 0, 막으면 다시 받을 때까지 남은 시간(ms)을 돌려준다.
 * 서버 인스턴스마다 따로 센다 (rate-limit.ts의 한계 참고).
 */
export function createJudgeLimiter(): (clientKey: string, now?: number) => number {
  const perClient = createRateLimiter([
    { limit: 20, windowMs: MINUTE_MS },
    { limit: 200, windowMs: 60 * MINUTE_MS },
  ]);
  const everyone = createRateLimiter([{ limit: 120, windowMs: MINUTE_MS }], { maxKeys: 1 });
  return (clientKey, now = Date.now()) => {
    const wait = Math.max(perClient.waitMs(clientKey, now), everyone.waitMs("all", now));
    if (wait > 0) return wait;
    perClient.record(clientKey, now);
    everyone.record("all", now);
    return 0;
  };
}

/** 어느 회사의 자료로 대조했는지, 또는 사용자가 고를 후보 */
export type CompanyNote =
  | { status: "matched"; id: string; name: string; by: "chosen" }
  | { status: "candidates"; candidates: { id: string; name: string }[] }
  | { status: "none" };

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function json(status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extraHeaders } });
}

/**
 * 요청을 보낸 곳. Vercel은 x-forwarded-for를 실제 접속 주소로 덮어써서 넘겨준다 (바깥에서 꾸밀 수 없다).
 * 알 수 없으면 모두 한 묶음("unknown")으로 센다.
 */
function clientKeyOf(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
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
 * 공고 글에서 회사 후보를 찾는다. 회사 이름은 개인정보가 아니라서 가리기 전의 글에서 찾는다.
 * 하나만 나와도 후보일 뿐이다. 그 회사의 사실은 쓰지 않는다 (사용자가 고른 뒤에만 쓴다).
 */
function candidatesFromPosting(posting: string, companies: readonly Company[]): CompanyNote {
  const matches = findCompanies(posting, companies);
  if (matches.length === 0) return { status: "none" };
  return {
    status: "candidates",
    candidates: matches.map(({ company }) => {
      const facts = showableFacts(company).filter((fact) => fact.level === "official");
      const detail = ["hq_address", "industry"].flatMap((key) => {
        const fact = facts.find((item) => item.key === key);
        if (!fact) return [];
        const label = key === "hq_address" ? "본사" : "업종";
        return [`${label} · ${fact.value} (기준일 ${fact.asOf}, 확인일 ${fact.checkedOn || "미기록"})`];
      });
      if (company.lookalikes.length) detail.push(`닮은 이름 · ${company.lookalikes.map((other) => other.name).join(", ")}`);
      return { id: company.id, name: company.name, ...(detail.length ? { detail: detail.join(" / ") } : {}) };
    }),
  };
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
    chosen = { note: candidatesFromPosting(input.posting, deps.companies) };
  }

  // 틀린 요청은 위에서 걸렀다. 여기부터는 AI를 부를 수 있는 요청이라 횟수를 센다.
  const waitMs = deps.limit?.(clientKeyOf(request)) ?? 0;
  if (waitMs > 0) {
    return json(429, { message: tooManyMessage(waitMs) }, { "retry-after": String(Math.ceil(waitMs / 1000)) });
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
