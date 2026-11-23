import { describe, expect, it, vi } from "vitest";
import type { Company } from "@/types";
import type { AskModel } from "./ai/client";
import { exampleCompany } from "./company/fixtures";
import { COMPANIES } from "./company/registry";
import { postingSamples } from "../../data/samples/postings";
import { createJudgeLimiter, handleJudge, todayInSeoul } from "./judge-handler";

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

describe("판정 주소 — 보수", () => {
  it("보수 요청이면 고른 회사의 공식 자료(평균 급여)를 넘겨 ③ 비교 곤란을 돌려준다", async () => {
    const posting = "회계 담당자 채용\n급여: 회사 내규에 따름";
    const ask: AskModel = async () => ({
      candidates: [
        { source: "posting", where: "급여", text: "급여: 회사 내규에 따름", unit: "", amount: 0, weeklyHours: 0 },
      ],
    });
    // 지어낸 회사와 지어낸 값이다.
    const company = exampleCompany() as Company;
    company.facts = [
      ...company.facts,
      {
        key: "avg_pay",
        value: "1인 평균 급여 6,200만원",
        level: "official",
        sourceName: "사업보고서",
        asOf: "2025-12-31",
        checkedBy: "예소",
        checkedOn: "2026-11-20",
      },
    ];

    const response = await handleJudge(
      post({ posting, condition: "pay", companyId: "example-co" }),
      deps(ask, [company]),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.verdict.condition).toBe("pay");
    expect(body.verdict.code).toBe("NOT_COMPARABLE");
    expect(body.verdict.reason).toContain("회사 전체 평균이고 신입 초봉이 아닙니다");
  });

  it("한국남부발전 인턴 예시는 회사 선택 후 공시 초임을 참고 근거로 보여 준다", async () => {
    const sample = postingSamples.find(({ id }) => id === "kospo-intern")!;
    const request = { posting: sample.posting, condition: sample.condition };
    const testDeps = deps(async () => ({ candidates: [] }), COMPANIES);
    const before = await (await handleJudge(post(request), testDeps)).json();
    expect(before.verdict.code).toBe("NO_EVIDENCE");
    expect(before.company.candidates.map(({ id }: { id: string }) => id)).toContain("kospo");

    const after = await (await handleJudge(post({ ...request, companyId: "kospo" }), testDeps)).json();
    expect(after.verdict.code).toBe("NOT_COMPARABLE");
    expect(after.verdict.evidence).toEqual([expect.objectContaining({
      text: expect.stringContaining("46,977,000원/년"),
      asOf: "2025-12-31",
    })]);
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
const RAMABA_ADDRESS = "경기도 성남시 분당구 대왕판교로 2";

function makeCompany(id: string, name: string, checkedBy = "예소", address = GANADA_ADDRESS): Company {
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
        value: address,
        sourceUrl: "https://example.com/report",
        checkedBy,
        checkedOn: checkedBy === "" ? "" : base.facts[0].checkedOn,
      },
    ],
  };
}

const GANADA = makeCompany("ganada", "가나다전자");
const RAMABA = makeCompany("ramaba", "라마바화학", "예소", RAMABA_ADDRESS);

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

function officialEvidence(body: { verdict: { evidence: { kind: string }[] } }) {
  return body.verdict.evidence.filter((item) => item.kind === "official");
}

describe("판정 주소 — 회사 사실 잇기", () => {
  it("공고에 회사 이름이 하나 있으면 후보로만 알리고, 그 회사의 공식 주소로 대조하지 않는다", async () => {
    const { response } = await judgeLocation(`[가나다전자] 회계 담당자\n${WORKPLACE}`, [GANADA, RAMABA]);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.company).toEqual({ status: "candidates", candidates: [{ id: "ganada", name: "가나다전자", detail: `본사 · ${GANADA_ADDRESS} (기준일 2026-09-30, 확인일 2026-11-20)` }] });
    expect(officialEvidence(body)).toEqual([]);
    expect(JSON.stringify(body.verdict)).not.toContain(GANADA_ADDRESS);
    expect(body.verdict.code).toBe("NO_EVIDENCE");
  });

  it("다른 회사의 공고에 고객사 이름만 나와도 후보로만 알리고 그 회사 주소를 쓰지 않는다", async () => {
    const { response } = await judgeLocation(
      `[하늘상사] 영업 담당자\n우대: 가나다전자 프로젝트 수행 경험\n${WORKPLACE}`,
      [GANADA, RAMABA],
    );
    const body = await response.json();

    expect(body.company).toEqual({ status: "candidates", candidates: [{ id: "ganada", name: "가나다전자", detail: `본사 · ${GANADA_ADDRESS} (기준일 2026-09-30, 확인일 2026-11-20)` }] });
    expect(officialEvidence(body)).toEqual([]);
    expect(body.verdict.code).not.toBe("CONFIRMED");
  });

  it("공고에 회사 이름이 둘 이상이면 목록 순서대로 후보 둘을 알리고, 확인된 주소가 없어 ④이다", async () => {
    const { response } = await judgeLocation(
      `[라마바화학] 가나다전자 협력사 채용\n${WORKPLACE}`,
      [GANADA, RAMABA],
    );
    const body = await response.json();

    expect(body.company).toEqual({
      status: "candidates",
      candidates: [
        { id: "ganada", name: "가나다전자", detail: `본사 · ${GANADA_ADDRESS} (기준일 2026-09-30, 확인일 2026-11-20)` },
        { id: "ramaba", name: "라마바화학", detail: `본사 · ${RAMABA_ADDRESS} (기준일 2026-09-30, 확인일 2026-11-20)` },
      ],
    });
    expect(officialEvidence(body)).toEqual([]);
    expect(body.verdict.code).toBe("NO_EVIDENCE");
    expect(body.verdict.reason).toContain("미리 검증한 회사 주소와 대조하지 못해");
  });

  it("고른 회사(companyId)가 있으면 그 회사의 확인된 본사 주소로 근무지를 ① 확인한다", async () => {
    const { response } = await judgeLocation(`[가나다전자] 회계 담당자\n${WORKPLACE}`, [GANADA, RAMABA], {
      companyId: "ganada",
    });
    const body = await response.json();

    expect(body.company).toEqual({ status: "matched", id: "ganada", name: "가나다전자", by: "chosen" });
    expect(body.verdict.code).toBe("CONFIRMED");
    expect(body.verdict.evidence).toContainEqual(
      expect.objectContaining({ kind: "official", text: GANADA_ADDRESS }),
    );
  });

  it("원문 확인 전 주소는 회사 선택 단서에도 쓰지 않는다", async () => {
    const { response } = await judgeLocation("가나다전자 " + WORKPLACE, [makeCompany("ganada", "가나다전자", "")]);
    expect((await response.json()).company.candidates[0]).not.toHaveProperty("detail");
  });

  it("고른 회사여도 확인자가 없는 주소는 쓰지 않아 ④ 근거 부족이다", async () => {
    const unchecked = makeCompany("ganada", "가나다전자", "");

    const { response } = await judgeLocation(`[가나다전자] 회계 담당자\n${WORKPLACE}`, [unchecked], {
      companyId: "ganada",
    });
    const body = await response.json();

    expect(body.company).toMatchObject({ status: "matched", id: "ganada", by: "chosen" });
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

    const body = await response.json();
    expect(body.company).toMatchObject({ status: "matched", id: "ganada", by: "chosen" });
    // 두 회사의 주소가 다르므로, 고른 회사의 주소만 근거에 실렸는지로 어느 회사의 자료를 썼는지 본다.
    expect(body.verdict.evidence).toContainEqual(
      expect.objectContaining({ kind: "official", text: GANADA_ADDRESS }),
    );
    expect(JSON.stringify(body.verdict.evidence)).not.toContain(RAMABA_ADDRESS);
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

describe("판정 주소 — 요청 횟수 제한", () => {
  function postFrom(ip: string | null, body: unknown): Request {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (ip !== null) headers["x-forwarded-for"] = ip;
    return new Request("http://localhost/api/judge", { method: "POST", headers, body: JSON.stringify(body) });
  }
  const body = { posting: POSTING, condition: "entry" };

  it("한도를 넘은 요청은 AI를 부르지 않고 429와 쉬운 안내문으로 답한다", async () => {
    const ask = vi.fn<AskModel>(ENTRY_ASK);
    const response = await handleJudge(postFrom("203.0.113.7", body), { ...deps(ask), limit: () => 42_000 });

    expect(response.status).toBe(429);
    expectJsonNoStore(response);
    expect(response.headers.get("retry-after")).toBe("42");
    expect(await response.json()).toEqual({
      message: "요청이 너무 많습니다. 1분쯤 뒤에 다시 시도해 주세요.",
    });
    expect(ask).not.toHaveBeenCalled();
  });

  it("오래 기다려야 하면 남은 시간을 분으로 올려 알린다", async () => {
    // 47분 30초 → 48분
    const wait = 47 * 60_000 + 30_000;
    const response = await handleJudge(postFrom("203.0.113.7", body), { ...deps(), limit: () => wait });

    expect(response.headers.get("retry-after")).toBe(String(wait / 1000));
    expect(await response.json()).toEqual({
      message: "요청이 너무 많습니다. 48분쯤 뒤에 다시 시도해 주세요.",
    });
  });

  it("접속 주소는 x-forwarded-for의 첫 값을 쓴다", async () => {
    const seen: string[] = [];
    const limit = (key: string) => (seen.push(key), 0);

    await handleJudge(postFrom("203.0.113.7, 10.0.0.1", body), { ...deps(), limit });

    expect(seen).toEqual(["203.0.113.7"]);
  });

  it("접속 주소를 알 수 없으면 모두 한 묶음으로 센다", async () => {
    const seen: string[] = [];
    const limit = (key: string) => (seen.push(key), 0);

    await handleJudge(postFrom(null, body), { ...deps(), limit });

    expect(seen).toEqual(["unknown"]);
  });

  it("틀린 요청은 횟수로 세지 않는다", async () => {
    const limit = vi.fn(() => 0);

    const response = await handleJudge(postFrom("203.0.113.7", { posting: POSTING, condition: "score" }), {
      ...deps(),
      limit,
    });

    expect(response.status).toBe(400);
    expect(limit).not.toHaveBeenCalled();
  });

  it("제한을 주지 않으면 막지 않는다", async () => {
    const response = await handleJudge(postFrom("203.0.113.7", body), deps());

    expect(response.status).toBe(200);
  });
});

describe("판정 주소 — 기본 요청 횟수 한도", () => {
  const MINUTE = 60_000;
  const allowed = (wait: number) => wait === 0;

  it("한 곳에서 1분에 20번까지 받고 21번째는 막는다", () => {
    const limit = createJudgeLimiter();
    const results = Array.from({ length: 21 }, (_, i) => limit("203.0.113.7", i));

    expect(results.slice(0, 20).every(allowed)).toBe(true);
    expect(results[20]).toBeGreaterThan(0);
  });

  it("한 곳이 막혀도 다른 곳은 받는다", () => {
    const limit = createJudgeLimiter();
    for (let i = 0; i < 21; i += 1) limit("203.0.113.7", i);

    expect(limit("198.51.100.9", 30)).toBe(0);
  });

  it("한 곳에서 1시간에 200번을 넘으면 막고, 남은 시간을 알려 준다", () => {
    const limit = createJudgeLimiter();
    // 1분에 20번씩 10분 동안 200번
    let count = 0;
    for (let minute = 0; minute < 10; minute += 1) {
      for (let i = 0; i < 20; i += 1) if (limit("203.0.113.7", minute * MINUTE + i) === 0) count += 1;
    }

    expect(count).toBe(200);
    // 11분째: 맨 처음(0분) 요청이 빠지는 60분까지 49분 남았다. '1분 뒤'가 아니다.
    expect(limit("203.0.113.7", 11 * MINUTE)).toBe(49 * MINUTE);
    expect(limit("203.0.113.7", 61 * MINUTE)).toBe(0);
  });

  it("여러 곳을 합쳐 1분에 120번을 넘으면 막는다", () => {
    const limit = createJudgeLimiter();
    const results = Array.from({ length: 121 }, (_, i) => limit(`198.51.100.${i}`, i));

    expect(results.slice(0, 120).every(allowed)).toBe(true);
    expect(results[120]).toBeGreaterThan(0);
  });

  it("한 곳에서 막힌 요청은 전체 한도를 깎지 않는다", () => {
    const limit = createJudgeLimiter();
    // 한 곳에서 300번 누른다. 20번만 받아들여진다.
    for (let i = 0; i < 300; i += 1) limit("203.0.113.7", i);
    // 다른 100곳은 모두 받아들여져야 한다 (전체 120 가운데 20만 쓰였다).
    const others = Array.from({ length: 100 }, (_, i) => limit(`198.51.100.${i}`, 400 + i));

    expect(others.every(allowed)).toBe(true);
  });

  it("전체 한도에서 막힌 요청은 그 접속 주소의 횟수로도 세지 않는다 (검토에서 찾음)", () => {
    const limit = createJudgeLimiter();
    // 다른 120곳이 전체 한도(1분 120번)를 채운다.
    for (let i = 0; i < 120; i += 1) limit(`198.51.100.${i}`, i);
    // 그동안 한 곳에서 19번 더 누른다. 전체 한도 때문에 모두 막힌다.
    const blocked = Array.from({ length: 19 }, (_, i) => limit("203.0.113.7", 1_000 + i));
    expect(blocked.every((wait) => wait > 0)).toBe(true);

    // 전체 한도가 풀린 뒤, 이 곳은 자기 한도(1분 20번)를 처음부터 쓸 수 있어야 한다.
    const after = Array.from({ length: 20 }, (_, i) => limit("203.0.113.7", 2 * MINUTE + i));
    expect(after.every(allowed)).toBe(true);
  });
});
