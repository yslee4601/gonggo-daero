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
