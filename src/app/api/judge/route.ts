// 판정 주소. 여기서는 부르기만 하고, 요청 검사·판정·응답은 src/lib/judge-handler.ts에 있다.
import { askClaude } from "@/lib/ai/client";
import { COMPANIES } from "@/lib/company/registry";
import { createJudgeLimiter, handleJudge, todayInSeoul } from "@/lib/judge-handler";

// 요청 횟수는 서버 인스턴스가 살아 있는 동안 기억한다.
const allow = createJudgeLimiter();

export async function POST(request: Request) {
  return handleJudge(request, {
    ask: askClaude,
    today: todayInSeoul,
    log: console.error,
    companies: COMPANIES,
    allow,
  });
}
