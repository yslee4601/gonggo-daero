import { useEffect, useRef, useState } from "react";

// 사진의 위치 등 원본 파일 메타데이터는 전송하지 않는다.
async function imagePixels(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 16_000_000) throw new Error();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error();
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
  const encode = (type: string) => new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error()), type, 0.9));
  const png = await encode("image/png");
  return png.size <= 4 * 1024 * 1024 ? png : encode("image/jpeg");
}

export function ClovaImageReader({ url, label, hasContacts, onUse }: {
  url: string; label: string; hasContacts: boolean;
  onUse: (text: string, needsReview: boolean) => void;
}) {
  const job = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ text: string; needsReview: boolean } | null>(null);
  useEffect(() => () => job.current?.abort(), []);

  async function recognize() {
    if (job.current || hasContacts) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setError("");
    try {
      const pixels = await imagePixels(url);
      if (controller.signal.aborted) return;
      if (pixels.size > 4 * 1024 * 1024) {
        setError("용량이 커서 전송할 수 없어요. 필요한 부분만 잘라 주세요.");
        return;
      }
      const response = await fetch("/api/ocr", {
        method: "POST", body: pixels, signal: controller.signal,
        headers: { "x-ocr-consent": "no-personal-data" },
      });
      const data = await response.json();
      if (!response.ok || !data.text) setError(data.error ?? "클로바에서 읽지 못했어요.");
      else setResult({ text: data.text, needsReview: data.needsReview === true });
    } catch {
      if (!controller.signal.aborted) setError("클로바에 연결할 수 없어요. 기기에서 읽은 글을 사용할 수 있어요.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      job.current = null;
    }
  }
  return <div className="clova-reader">
    {result ? <>
      <p className="field-label">{label}클로바가 읽은 글</p>
      <pre className="clova-result">{result.text}</pre>
      {result.needsReview && <p className="section-hint">불확실한 글자가 있어요. 숫자와 단위를 원본에서 확인해 주세요.</p>}
      <button type="button" className="secondary-button" onClick={() => onUse(result.text, result.needsReview)}>
        {label}클로바 결과 사용
      </button>
    </> : <>
      <p className="section-hint">{hasContacts
        ? "개인정보가 감지됐어요. 이름·연락처를 가린 이미지를 다시 첨부해 주세요."
        : "선택하면 이 이미지 한 장을 네이버 클라우드에 보내요. 원본에 이름·연락처 등 개인정보가 없는지 확인해 주세요."}</p>
      <button type="button" className="secondary-button" disabled={busy || hasContacts} onClick={recognize}>
        {label}{busy ? "클로바가 읽는 중…" : "개인정보 없는 이미지로 클로바 판독"}
      </button>
    </>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>;
}
