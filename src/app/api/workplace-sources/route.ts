import { createJudgeLimiter, todayInSeoul } from "@/lib/judge-handler";
import { lookupOfficialWorkplaces } from "@/lib/company/official-workplaces";
import { legalName, validEmployerName } from "@/lib/company/workplace-address";

const limit = createJudgeLimiter();

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = legalName(params.get("name") ?? "");
  if (!validEmployerName(name)) return Response.json({ message: "공고에 적힌 법인명을 입력해 주세요." }, { status: 400 });
  const wait = limit(request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown");
  if (wait) return Response.json({ message: "잠시 뒤 다시 조회해 주세요." }, { status: 429 });
  const domains = (params.get("domains") ?? "").split(",").filter((host) =>
    host.length <= 253 && /^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(host) &&
    !/^(?:gmail\.com|naver\.com|daum\.net|hanmail\.net|outlook\.com|hotmail\.com|nate\.com|yahoo\.com)$/.test(host)).slice(0, 6);
  const result = await lookupOfficialWorkplaces(name, todayInSeoul(), fetch, domains);
  return Response.json(result, { headers: {
    "Cache-Control": result.dart === "unavailable" || !result.factoriesAvailable ? "no-store" : "public, max-age=300, s-maxage=3600",
  } });
}
