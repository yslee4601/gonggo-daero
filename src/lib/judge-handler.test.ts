import { describe, expect, it, vi } from "vitest";
import type { Company } from "@/types";
import type { AskModel } from "./ai/client";
import { exampleCompany } from "./company/fixtures";
import { handleJudge, todayInSeoul } from "./judge-handler";
import { NOT_READY_MESSAGE } from "./judge-request";

// 공고 글은 지어낸 것이다.
const POSTING = "[판교] 회계 담당자(신입)\n지원자격: 경력 3년 이상\n근무지: 경기 성남시 분당구";
const TODAY = "2026-11-21";

function post(body: unknown, raw?: string): Request {
  return new Request("http://localhost/api/judge", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw ?? JSON.stringify(body),
  });
}

const ENTRY_ASK: AskModel = async () => ({
  candidates: [
    { source: "posting", where: "제목", text: "[판교] 회계 담당자(신입)", value: "신입가능" },
    { source: "posting", where: "지원자격", text: "지원자격: 경력 3년 이상", value: "경력만" },
  ],
});

function deps(ask: AskModel = ENTRY_ASK, companies: readonly Company[] = []) {
  return { ask, today: () => TODAY, log: vi.fn<(line: string) => void>(), companies };
}

function expectJsonNoStore(response: Response) {
  expect(response.headers.get("content-type")).toMatch(/^application\/json/);
  expect(response.headers.get("cache-control")).toBe("no-store");
}

describe("판정 주소 — 성공", () => {
  it("올바른 신입 지원 가능 요청이면 200과 엔진의 판정을 돌려준다", async () => {
    const response = await handleJudge(post({ posting: POSTING, condition: "entry" }), deps());

    expect(response.status).toBe(200);
    expectJsonNoStore(response);
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["aiFailed", "company", "dropped", "masked", "tooLong", "verdict"]);
    expect(body.verdict.code).toBe("CONFLICT");
    expect(body.verdict.questions).toEqual([
      "제목은 신입, 지원자격은 경력으로 되어 있는데, 신입도 지원할 수 있나요?",
    ]);
    expect(body.aiFailed).toBe(false);
    expect(body.tooLong).toBe(false);
  });

  it("올바른 고용형태·전환 요청이면 200과 엔진의 판정을 돌려준다", async () => {
    const posting = "회계 담당자 채용\n고용형태: 계약직(정규직 전환 가능)";
    const ask: AskModel = async () => ({
      candidates: [
        {
          source: "posting",
          where: "고용형태",
          text: "고용형태: 계약직(정규직 전환 가능)",
          value: "계약직",
          conversion: "기준없음",
        },
      ],
    });

    const response = await handleJudge(post({ posting, condition: "employment" }), deps(ask));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.verdict.condition).toBe("employment");
    expect(body.verdict.code).toBe("CONFIRMED");
    expect(body.verdict.questions).toEqual([
      "정규직 전환은 어떤 기준으로 정해지나요?",
      "전환 여부는 언제, 어떤 절차로 정해지나요?",
    ]);
    expect(body.verdict.evidence).toEqual([
      {
        kind: "posting",
        text: "고용형태: 계약직(정규직 전환 가능)",
        sourceName: "공고 본문(붙여넣은 글)",
        asOf: TODAY,
      },
    ]);
  });

  it("근거의 기준일은 deps.today가 돌려준 날이다", async () => {
    const response = await handleJudge(post({ posting: POSTING, condition: "entry" }), deps());
    const body = await response.json();

    expect(body.verdict.evidence.length).toBeGreaterThan(0);
    for (const evidence of body.verdict.evidence) expect(evidence.asOf).toBe(TODAY);
  });

  it("요청에 기준일을 넣어도 무시하고 deps.today를 쓴다", async () => {
    const response = await handleJudge(
      post({ posting: POSTING, condition: "entry", asOf: "1999-01-01" }),
      deps(),
    );
    const body = await response.json();

    expect(body.verdict.evidence[0].asOf).toBe(TODAY);
  });
});

describe("판정 주소 — 거절", () => {
  it("JSON이 아닌 본문이면 400과 메시지를 돌려준다", async () => {
    const d = deps();
    const response = await handleJudge(post(null, "{posting: 깨진"), d);

    expect(response.status).toBe(400);
    expectJsonNoStore(response);
    const body = await response.json();
    expect(body).toEqual({ message: expect.stringMatching(/[가-힣]/) });
  });

  it("보수 조건이면 422와 준비 중 메시지를 돌려주고 AI를 부르지 않는다", async () => {
    const ask = vi.fn(ENTRY_ASK);
    const response = await handleJudge(post({ posting: POSTING, condition: "pay" }), deps(ask));

    expect(response.status).toBe(422);
    expectJsonNoStore(response);
    expect(await response.json()).toEqual({ message: NOT_READY_MESSAGE });
    expect(ask).not.toHaveBeenCalled();
  });

  it("공고 글이 없으면 400이다", async () => {
    const response = await handleJudge(post({ condition: "entry" }), deps());

    expect(response.status).toBe(400);
    expectJsonNoStore(response);
  });
});

describe("판정 주소 — AI 실패", () => {
  it("AI가 실패해도 200이고 aiFailed를 알리되, aiError는 내보내지 않고 기록에만 남긴다", async () => {
    const d = deps(async () => {
      throw new Error("AI API 오류: 401 authentication_error");
    });

    const response = await handleJudge(post({ posting: POSTING, condition: "location" }), d);

    expect(response.status).toBe(200);
    expectJsonNoStore(response);
    const body = await response.json();
    expect(body.aiFailed).toBe(true);
    expect(body).not.toHaveProperty("aiError");
    expect(JSON.stringify(body)).not.toContain("authentication_error");

    expect(d.log).toHaveBeenCalledTimes(1);
    const line = d.log.mock.calls[0][0];
    expect(line).toContain("AI API 오류: 401 authentication_error");
    expect(line).toContain("location");
    for (const piece of POSTING.split("\n")) expect(line).not.toContain(piece);
  });

  it("AI가 성공하면 기록을 남기지 않는다", async () => {
    const d = deps();

    await handleJudge(post({ posting: POSTING, condition: "entry" }), d);

    expect(d.log).not.toHaveBeenCalled();
  });

  it("log가 없어도 AI 실패를 처리한다", async () => {
    const response = await handleJudge(post({ posting: POSTING, condition: "entry" }), {
      ask: async () => {
        throw new Error("AI API 오류: 500 api_error");
      },
      today: () => TODAY,
      companies: [],
    });

    expect(response.status).toBe(200);
    expect((await response.json()).aiFailed).toBe(true);
  });
});

// 회사 이름·주소는 모두 지어낸 것이다. 실제 회사 사실이 아니다.
const GANADA_ADDRESS = "경기도 성남시 분당구 판교역로 1";

function makeCompany(id: string, name: string, checkedBy = "예소"): Company {
  const base = exampleCompany();
  return {
    ...base,
    id,
    name,
    aliases: [],
    lookalikes: [],
    type: "비상장",
    facts: [
      {
        ...base.facts[0],
        level: "official",
        value: GANADA_ADDRESS,
        sourceUrl: "https://example.com/report",
        checkedBy,
        checkedOn: checkedBy === "" ? "" : base.facts[0].checkedOn,
      },
    ],
  };
}

const GANADA = makeCompany("ganada", "가나다전자");
const RAMABA = makeCompany("ramaba", "라마바화학");

const WORKPLACE = "근무지: 경기 성남시 분당구";
const LOCATION_ASK: AskModel = async () => ({
  candidates: [{ source: "posting", where: "근무지", text: WORKPLACE, sido: "경기", sigungu: "성남시 분당구" }],
});

async function judgeLocation(posting: string, companies: readonly Company[], extra: object = {}) {
  const ask = vi.fn(LOCATION_ASK);
  const response = await handleJudge(
    post({ posting, condition: "location", ...extra }),
    deps(ask, companies),
  );
  return { response, ask };
}

describe("판정 주소 — 회사 사실 잇기", () => {
  it("공고에 회사 이름이 하나 있으면 그 회사의 확인된 본사 주소로 근무지를 ① 확인한다", async () => {
    const { response } = await judgeLocation(`[가나다전자] 회계 담당자\n${WORKPLACE}`, [GANADA, RAMABA]);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.company).toEqual({ status: "matched", id: "ganada", name: "가나다전자", by: "name" });
    expect(body.verdict.code).toBe("CONFIRMED");
    expect(body.verdict.evidence).toContainEqual(
      expect.objectContaining({ kind: "official", text: GANADA_ADDRESS }),
    );
  });

  it("확인자가 없는 주소는 쓰지 않아 ④ 근거 부족이다", async () => {
    const unchecked = makeCompany("ganada", "가나다전자", "");

    const { response } = await judgeLocation(`[가나다전자] 회계 담당자\n${WORKPLACE}`, [unchecked]);
    const body = await response.json();

    expect(body.company).toMatchObject({ status: "matched", id: "ganada" });
    expect(body.verdict.code).toBe("NO_EVIDENCE");
    expect(JSON.stringify(body.verdict.evidence)).not.toContain(GANADA_ADDRESS);
  });

  it("고른 회사(companyId)가 있으면 공고에 이름이 없어도 그 회사 자료로 대조한다", async () => {
    const { response } = await judgeLocation(`회계 담당자\n${WORKPLACE}`, [GANADA, RAMABA], {
      companyId: "ganada",
    });
    const body = await response.json();

    expect(body.company).toEqual({ status: "matched", id: "ganada", name: "가나다전자", by: "chosen" });
    expect(body.verdict.code).toBe("CONFIRMED");
  });

  it("고른 회사가 공고의 회사 이름보다 앞선다", async () => {
    const { response } = await judgeLocation(`[라마바화학] 회계 담당자\n${WORKPLACE}`, [GANADA, RAMABA], {
      companyId: "ganada",
    });

    expect((await response.json()).company).toMatchObject({ status: "matched", id: "ganada", by: "chosen" });
  });

  it("목록에 없는 회사를 고르면 400이고 AI를 부르지 않는다", async () => {
    const { response, ask } = await judgeLocation(`회계 담당자\n${WORKPLACE}`, [GANADA], {
      companyId: "nobody",
    });

    expect(response.status).toBe(400);
    expectJsonNoStore(response);
    expect(await response.json()).toEqual({
      message: "고른 회사를 찾지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.",
    });
    expect(ask).not.toHaveBeenCalled();
  });

  it("공고에 회사 이름이 둘 이상이면 어느 회사인지 정하지 않고, 확인된 주소가 없어 ④이다", async () => {
    const { response } = await judgeLocation(
      `[가나다전자] 라마바화학 협력사 채용\n${WORKPLACE}`,
      [GANADA, RAMABA],
    );
    const body = await response.json();

    expect(body.company).toEqual({ status: "ambiguous", names: ["가나다전자", "라마바화학"] });
    expect(body.verdict.code).toBe("NO_EVIDENCE");
    expect(body.verdict.reason).toContain("확인된 공식 주소가 없어");
  });

  it("공고에서 회사를 찾지 못하면 none이고 ④이다", async () => {
    const { response } = await judgeLocation(`회계 담당자\n${WORKPLACE}`, [GANADA, RAMABA]);
    const body = await response.json();

    expect(body.company).toEqual({ status: "none" });
    expect(body.verdict.code).toBe("NO_EVIDENCE");
  });
});

describe("서울 날짜", () => {
  it("UTC로는 아직 전날인 때도 서울 날짜를 돌려준다", () => {
    // UTC 2026-11-20 15:30 = 서울 2026-11-21 00:30
    expect(todayInSeoul(new Date("2026-11-20T15:30:00Z"))).toBe("2026-11-21");
  });

  it("서울 자정 직전은 그날이다", () => {
    // UTC 2026-11-20 14:59 = 서울 2026-11-20 23:59
    expect(todayInSeoul(new Date("2026-11-20T14:59:00Z"))).toBe("2026-11-20");
  });

  it("인자 없이 부르면 YYYY-MM-DD 모양이다", () => {
    expect(todayInSeoul()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
