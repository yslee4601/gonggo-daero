import { clovaConfigured, isAllowedOcrHost, recognizeClova } from "@/lib/ai/client";
import { createRateLimiter } from "@/lib/rate-limit";

const maxBytes = 4 * 1024 * 1024;
const perClient = createRateLimiter([{ limit: 20, windowMs: 60_000 }]);
const allClients = createRateLimiter([{ limit: 120, windowMs: 60_000 }], { maxKeys: 1 });
const json = (body: object, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!clovaConfigured()) return json({ error: "지금은 이미지를 읽을 수 없어요. 공고 글을 직접 입력해 주세요." }, 503);
  const origin = request.headers.get("origin");
  // Next 개발 서버는 요청 URL의 127.0.0.1을 localhost로 바꿀 수 있다. 브라우저가 실제로 부른 Host와 비교한다.
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const sameOrigin = origin === "https://" + host || (process.env.VERCEL !== "1" && origin === "http://" + host);
  if (!isAllowedOcrHost(host) || !sameOrigin
    || request.headers.get("sec-fetch-site") === "cross-site"
    || request.headers.get("x-ocr-source") !== "posting-image") {
    return json({ error: "공고 입력칸에 이미지를 첨부해 주세요." }, 403);
  }
  const mime = request.headers.get("content-type");
  if (mime !== "image/png" && mime !== "image/jpeg") return json({ error: "PNG 또는 JPG 이미지를 골라 주세요." }, 415);
  const sizeError = () => json({ error: "이미지를 줄이거나 필요한 영역만 잘라 주세요." }, 413);
  if (Number(request.headers.get("content-length")) > maxBytes) return sizeError();
  const reader = request.body?.getReader();
  if (!reader) return json({ error: "이미지가 비어 있어요." }, 400);
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) { await reader.cancel(); return sizeError(); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const signature = mime === "image/png" ? [137,80,78,71,13,10,26,10] : [255,216,255];
    if (!signature.every((byte, index) => bytes[index] === byte)) return json({ error: "이미지를 열 수 없어요." }, 400);
    const key = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (perClient.waitMs(key) || allClients.waitMs("all")) return json({ error: "잠시 후 다시 시도해 주세요." }, 429);
    perClient.record(key);
    allClients.record("all");
    const result = await recognizeClova(bytes, mime === "image/png" ? "png" : "jpg", request.signal);
    return result.text ? json(result, 200) : json({ error: "이미지에서 글자를 찾지 못했어요." }, 422);
  } catch {
    return json({ error: "이미지를 읽지 못했어요. 잠시 뒤 이미지를 다시 첨부하거나 글을 직접 입력해 주세요." }, 502);
  }
}
