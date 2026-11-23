import { describe, expect, it, vi } from "vitest";
import { lookupOfficialWorkplaces } from "./official-workplaces";
import { comparePostedArea, employerNames, postedArea, recruitingCompanies, sameBuilding } from "./workplace-address";

const factory = "경기도 화성시 만세구 마도면 청원산단5길 60";
const office = "서울 강남구 삼성로 634 (삼성동) 8층";
const date = "2026-11-23";
const listing = (code: string) => '<a href="javascript:select(\'' + code + '\');">알피바이오</a>';
const table = (value: string) => "<table><tr><td>" + value + "</td></tr></table>";
const detail = '<table id="corpDetailTable"><tr><th>공시회사명</th><td>알피바이오</td></tr>' +
  '<tr><th>주소</th><td>서울특별시 강남구 삼성로 634</td></tr></table>';

describe("미등록 회사 공식 주소 대조", () => {
  it.each([false, true])("서로 다른 페이지의 정확한 동명 법인을 홈페이지로 대조한다 (공유 도메인 %s)", async (shared) => {
    const profile = (host: string) => detail.replace("</table>", "<tr><th>홈페이지</th><td>" + host + "</td></tr></table>");
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const params = new URL(String(input)).searchParams;
      const page = params.get("currentPage");
      if (page) return new Response(table(listing(page.padStart(8, "0"))) + '<div class="pageInfo">[' + page + '/2]</div>');
      return new Response(profile(shared || params.get("selectKey") === "00000002" ? "www.employer.example" : "other.example"));
    });
    const result = await lookupOfficialWorkplaces("알피바이오", date, fetcher, ["employer.example"]);
    if (shared) {
      expect(result).toMatchObject({ dart: "ambiguous", sources: [] });
      expect(result.candidates).toHaveLength(2);
    } else {
      expect(result.matchedDomain).toBe("employer.example");
      expect(result.sources[0].url).toContain("selectKey=00000002");
    }
  });
  it("모집표의 회사 열로 임의의 공동채용 법인을 읽고 고객사 열은 제외한다", () => {
    expect(recruitingCompanies("고객사\t회사\t모집분야\n거래처\t가상개발\t시설\n거래처\t가상 자산\t임대")).toEqual(["가상개발", "가상 자산"]);
  });
  it.each([
    ["서울 강남구 삼성동 159", "삼성동까지 일치"],
    ["서울특별시 강남구 영동대로 517 (삼성동, 아셈타워) 14층", "삼성동까지 일치"],
    ["서울 강남구 대치동 15", "표기는 대치동"],
    ["서울 강남구 삼성로 634", "동·읍·면 표기 없음"],
    ["서울 관악구 삼성동 1", "시·군·구 일치를 확인하지 못했어요"],
  ])("공식 주소 %s에서 확인한 범위만 표시한다", (address, expected) => {
    expect(comparePostedArea(postedArea("서울시 강남구 삼성동")!, address)).toContain(expected);
  });
  it("정확한 법인명을 조회하고 공시 본점과 공단의 원본 공장 주소를 구분한다", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(table(listing("01182259"))))
      .mockResolvedValueOnce(new Response(detail));
    const result = await lookupOfficialWorkplaces("알피바이오", date, fetcher);
    expect(result.dart).toBe("found");
    expect(result.sources.filter((s) => sameBuilding(s.address, office))).toMatchObject([{ dateLabel: "조회일", date }]);
    expect(result.sources.filter((s) => sameBuilding(s.address, factory))).toMatchObject([{ dateLabel: "자료 기준일", date: "2025-12-31" }]);
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual(["dart.fss.or.kr", "dart.fss.or.kr"]);
  });
  it("동명 법인·다음 페이지가 있으면 어느 쪽도 확정하지 않는다", async () => {
    for (const html of [table(listing("00000001") + listing("00000002")), table(listing("00000001")) + '<div class="pageInfo">[1/2]</div>']) {
      const result = await lookupOfficialWorkplaces("알피바이오", date, async () => new Response(html));
      expect(result).toMatchObject({ dart: "ambiguous", sources: [] });
    }
  });
  it("금감원 장애여도 공장 대조는 사용할 수 있다", async () => {
    const result = await lookupOfficialWorkplaces("알피바이오", date, async () => new Response("", { status: 503 }));
    expect(result.dart).toBe("unavailable");
    expect(result.sources.some((s) => sameBuilding(s.address, factory))).toBe(true);
  });
  it("동명 법인의 프로필 일부가 응답하지 않으면 공장 주소를 결합하지 않는다", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(table(listing("00000001") + listing("00000002"))))
      .mockResolvedValueOnce(new Response(detail)).mockResolvedValueOnce(new Response("", { status: 503 }));
    const result = await lookupOfficialWorkplaces("알피바이오", date, fetcher, ["employer.example"]);
    expect(result).toMatchObject({ dart: "unavailable", sources: [] });
    expect(result.candidates).toHaveLength(2);
  });
  it("빈 회사 셀은 허용하고 근무조건이 시작되면 회사 추출을 마친다", () => {
    expect(recruitingCompanies("회사\t모집분야\n가상개발\t시설\n\t운영\n근무지\t서울시 강남구 삼성동\n근무형태\t정규직")).toEqual(["가상개발"]);
  });
  it("회사 단서가 없으면 비우고, 여러 법인이 나오면 모두 후보로 남긴다", () => {
    expect(employerNames("㈜알피바이오 마도공장")).toEqual(["알피바이오"]);
    expect(employerNames("알피바이오(주) 생산직 모집")).toEqual(["알피바이오"]);
    expect(employerNames("㈜알피바이오에서 모집")).toEqual([]);
    expect(employerNames("주식회사 알피바이오는 채용")).toEqual([]);
    expect(employerNames("㈜알피바이오의 신입 채용")).toEqual([]);
    expect(employerNames("법인명: ㈜알피바이오 (코스닥 상장)")).toEqual(["알피바이오"]);
    expect(employerNames("회사명: ㈜알피바이오 마도공장")).toEqual([]);
    expect(employerNames("법인명: 알피바이오 (채용대행)")).toEqual([]);
    expect(employerNames("회사명: 알피바이오\n고객사 ㈜테스트")).toEqual(["알피바이오"]);
    expect(employerNames("㈜회사하나 / ㈜회사둘")).toEqual(["회사하나", "회사둘"]);
    expect(employerNames("브랜드 마케터 채용")).toEqual([]);
  });
  it("같은 시군구라도 도로·건물번호 또는 읍면이 다르면 같은 주소로 표시하지 않는다", () => {
    expect(sameBuilding(office, "서울 강남구 삼성로 634-1")).toBe(false);
    expect(sameBuilding(office, "서울 강남구 삼성대로 634")).toBe(false);
    expect(sameBuilding(office, "서울 중구 삼성로 634")).toBe(false);
    expect(sameBuilding(factory, "경기도 화성시 향남읍 청원산단5길 60")).toBe(false);
    expect(sameBuilding(office, "서울 강남구")).toBe(false);
  });
});
