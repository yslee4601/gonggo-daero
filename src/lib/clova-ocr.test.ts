import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ocr/route";
import { readClovaPage } from "./clova-ocr";

const box = (x: number, y: number, width: number, height: number) => ({
  boundingPoly: { vertices: [{ x, y }, { x: x + width, y: y + height }] },
});

it("표 앞뒤 문단을 보존하고, 표에 중복된 단어는 행·열 순으로 한 번만 넣는다", () => {
  const cell = (rowIndex: number, columnIndex: number, inferText: string) => ({
    rowIndex, columnIndex, cellTextLines: [{ cellWords: [{ inferText }] }],
  });
  const result = readClovaPage({
    inferResult: "SUCCESS",
    fields: [
      { inferText: "채용", lineBreak: true, ...box(1, 1, 8, 5) },
      { inferText: "경력 무관", ...box(12, 13, 9, 4) },
      { inferText: "접수 방법", lineBreak: true, ...box(1, 65, 8, 4) },
    ],
    tables: [{ ...box(0, 10, 50, 40), inferConfidence: 0.7, cells: [
      cell(1, 1, "3년"), cell(0, 1, "경력 무관"), cell(0, 0, "운영"), cell(1, 0, "개발"), cell(2, 1, "5년"),
    ] }],
  });
  expect(result).toEqual({ text: "채용\n운영\t경력 무관\n개발\t3년\n\t5년\n접수 방법", needsReview: true });
});

const word = (inferText: string, x: number, y: number, width = 20) => ({
  inferText, lineBreak: true, ...box(x, y, width, 14),
});

it("좌우 순서가 바뀐 두 칸을 잇고 멀리 있는 독립된 열은 보존한다", () => {
  const result = readClovaPage({ inferResult: "SUCCESS", fields: [
    word("경력", 150, 4), word("3년", 142, 21), word("↑", 166, 21, 8),
    word("면접 후 결정", 61, 99, 70), word("급여", 8, 100),
    word("근무지", 8, 130, 32), word("서울 강남구", 60, 129, 65),
    word("학력", 10, 160), word("독립된 다른 칼럼", 260, 160),
  ] });
  expect(result.text).toBe("경력\t3년 ↑\n급여\t면접 후 결정\n근무지\t서울 강남구\n학력\n독립된 다른 칼럼");
});

it("표가 단어 중간에서 끝나도 이어지는 우대 조건을 스킬 행으로 넘기지 않는다", () => {
  const cell = (rowIndex: number, columnIndex: number, inferText: string) => ({
    rowIndex, columnIndex, ...box(columnIndex * 50, rowIndex * 30, 50, 30),
    cellTextLines: [{ cellWords: [{ inferText }] }],
  });
  const result = readClovaPage({ inferResult: "SUCCESS",
    tables: [{ ...box(0, 0, 100, 60), cells: [
      cell(0, 0, "우대"), cell(0, 1, "유관업무"), cell(1, 0, "스킬"), cell(1, 1, "C++"),
    ] }],
    fields: [word("경험자", 95, 8, 38), word("별도 안내", 160, 37)],
  });
  expect(result.text).toBe("우대\t유관업무 경험자\n스킬\tC++\n별도 안내");
});

it.each(["경험", "경험 강점", "경험 강"])("경계에 걸친 단어의 중심이 표 안에 있어도 한 번만 쓴다 (%s)", (value) => {
  const result = readClovaPage({ inferResult: "SUCCESS",
    tables: [{ ...box(0, 0, 100, 30), cells: [{
      rowIndex: 0, columnIndex: 0, ...box(0, 0, 100, 30), cellTextLines: [{ cellWords: [{ inferText: value }] }],
    }] }],
    fields: [{ ...word("강점", 82, 7, 26), lineBreak: false }, word("우대", 114, 7)],
  });
  expect(result.text).toBe("경험 강점 우대");
});

it("왼쪽 병합 셀이 두 행을 차지해도 표의 이어지는 글은 오른쪽 우대 행에 붙는다", () => {
  const cell = (rowIndex: number, columnIndex: number, text: string, top: number, height: number) => ({
    rowIndex, columnIndex, ...box(columnIndex * 50, top, 50, height),
    cellTextLines: [{ cellWords: [{ inferText: text }] }],
  });
  const result = readClovaPage({ inferResult: "SUCCESS", tables: [{ ...box(0, 0, 100, 60),
    cells: [cell(0, 1, "필수: 경력 3년", 0, 30), cell(0, 0, "개발", 0, 60), cell(1, 1, "우대: 유관업무", 30, 30)],
  }], fields: [word("경험자", 94, 40)] });
  expect(result.text).toBe("개발\t필수: 경력 3년\n\t우대: 유관업무 경험자");
});

it("다른 값과 결합한 항목명을 왼쪽의 빈 항목에 이어 붙이지 않는다", () => {
  const result = readClovaPage({ inferResult: "SUCCESS", fields: [
    word("경력", 40, 6), word("3년", 68, 6), word("학력", 8, 6),
  ] });
  expect(result.text).toBe("경력\t3년\n학력");
});

describe("공고 이미지 OCR 요청", () => {
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const base = "https://example.apigw.ntruss.com/example/general";
  function request(headers: Record<string, string> = {}, body: Uint8Array<ArrayBuffer> = png) {
    return new Request("http://localhost:3493/api/ocr", { method: "POST", body, headers: {
      host: "127.0.0.1:3493", origin: "http://127.0.0.1:3493", "x-ocr-source": "posting-image",
      "content-type": "image/png", ...headers,
    } });
  }
  const upstream = vi.fn();
  beforeEach(() => {
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("CLOVA_OCR_INVOKE_URL", base);
    vi.stubEnv("CLOVA_OCR_SECRET", "fixture");
    vi.stubGlobal("fetch", upstream);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); upstream.mockReset(); });

  it("같은 사이트에서 확인한 이미지 한 장만 호출한다", async () => {
    upstream.mockResolvedValue(Response.json({ images: [{ inferResult: "SUCCESS", fields: [
      { inferText: "급여" }, { inferText: "90%", lineBreak: true },
    ] }] }));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: "급여 90%", needsReview: false });
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, init] = upstream.mock.calls[0];
    expect(String(url)).toBe(base);
    expect(init.headers["X-OCR-SECRET"]).toBe("fixture");
    expect(JSON.parse(init.body.get("message"))).toMatchObject({ version: "V2", lang: "ko", enableTableDetection: true });
    expect(init.body.get("file").name).toBe("posting.png");
  });
  it("다른 출처·입력 경로 누락·용량 초과·잘못된 형식은 외부로 보내지 않는다", async () => {
    expect((await POST(request({ origin: "http://other.example" }))).status).toBe(403);
    expect((await POST(request({ origin: "" }))).status).toBe(403);
    expect((await POST(request({ origin: "https://public.example", host: "public.example" }))).status).toBe(403);
    expect((await POST(request({ "x-ocr-source": "" }))).status).toBe(403);
    expect((await POST(request({}, new Uint8Array(4 * 1024 * 1024 + 1)))).status).toBe(413);
    expect((await POST(request({}, new Uint8Array([10])))).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("Vercel 이외의 운영 서버는 외부 호출을 하지 않는다", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await POST(request())).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });
  const publicHost = "gonggo-daero.vercel.app";
  const publicOrigin = "https://" + publicHost;
  function vercel(environment: string) {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", environment);
  }
  it("Vercel 운영에서 공식 도메인의 HTTPS 요청을 CLOVA로 한 번 보낸다", async () => {
    vercel("production");
    upstream.mockResolvedValue(Response.json({ images: [{ inferResult: "SUCCESS", fields: [{ inferText: "경력 무관" }] }] }));
    const response = await POST(request({ host: publicHost, origin: publicOrigin, "sec-fetch-site": "same-origin" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: "경력 무관", needsReview: false });
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("Vercel 운영에서 다른 출처·배포 별칭·HTTP·로컬 주소를 차단한다", async () => {
    vercel("production");
    for (const headers of [
      { host: publicHost, origin: "https://outside.example" },
      { host: publicHost, origin: "http://" + publicHost },
      { host: "other.vercel.app", origin: "https://other.vercel.app" },
      { host: "localhost:3493", origin: "http://localhost:3493" },
    ]) {
      expect((await POST(request(headers))).status).toBe(403);
    }
    expect(upstream).not.toHaveBeenCalled();
  });
  it.each(["preview", "development"])("Vercel %s에서는 운영 호스트와 키가 있어도 외부 호출을 하지 않는다", async (environment) => {
    vercel(environment);
    expect((await POST(request({ host: publicHost, origin: publicOrigin }))).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("서버 설정이 없거나 네이버 호출이 실패하면 입력이나 키를 응답에 담지 않는다", async () => {
    upstream.mockResolvedValue(new Response("private vendor error", { status: 401 }));
    expect((await POST(request())).status).toBe(502);
    vi.stubEnv("CLOVA_OCR_SECRET", "");
    expect((await POST(request())).status).toBe(503);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});
