/**
 * /api/judge 처리 (서버). 요청 본문을 읽고 judgePosting으로 판정해 JSON으로 답한다.
 * src/app/api/judge/route.ts는 이 함수를 부르기만 한다.
 *
 * - 답에는 verdict, masked, dropped, aiFailed, tooLong만 담는다. aiError는 내보내지 않는다.
 * - AI가 실패하면 조건과 aiError만 한 줄로 기록한다. 공고 글은 기록하지 않는다.
 * - 회사 사실은 아직 넘기지 않는다 (회사 파일이 없다). 그래서 근무지는 지금 ④로 나온다.
 */
import type { AskModel } from "./ai/client";
import { judgePosting } from "./judge-posting";
import { parseJudgeRequest } from "./judge-request";

export interface JudgeHandlerDeps {
  ask: AskModel;
  /** 기준일 (YYYY-MM-DD) */
  today: () => string;
  /** 서버 기록. AI 실패 때만 부른다. */
  log?: (line: string) => void;
}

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

export async function handleJudge(request: Request, deps: JudgeHandlerDeps): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { message: "요청을 읽지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요." });
  }

  const parsed = parseJudgeRequest(body);
  if (!parsed.ok) return json(parsed.status, { message: parsed.message });

  const result = await judgePosting({ ...parsed.value, asOf: deps.today() }, { ask: deps.ask });

  if (result.aiFailed) {
    deps.log?.(`[judge] AI 실패 condition=${parsed.value.condition} aiError=${result.aiError ?? ""}`);
  }

  const { verdict, masked, dropped, aiFailed, tooLong } = result;
  return json(200, { verdict, masked, dropped, aiFailed, tooLong });
}
