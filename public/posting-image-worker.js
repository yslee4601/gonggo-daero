/* global importScripts, Tesseract */
// 작은 캡처의 획을 크게 읽되, 긴 공고를 통째로 확대한 복사본은 만들지 않는다.
async function enlarge(file) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return;
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width > 1100) return;
    const scale = Math.min(3, Math.sqrt(3_000_000 / (bitmap.width * bitmap.height)));
    if (scale < 1.5) return;
    const canvas = new OffscreenCanvas(Math.floor(bitmap.width * scale), Math.floor(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: "image/png" });
  } finally {
    bitmap.close();
  }
}

function numbers(text) {
  return (text.match(/\d+(?:[.,]\d+)*%?/g) ?? []).join("|");
}

// 전용 워커에서 초기화부터 수행해, 취소하면 언어 자료를 읽는 중에도 작업을 종료할 수 있다.
self.onmessage = async ({ data: file }) => {
  try {
    const assets = new URL("./ocr-runtime/", self.location.href).href;
    importScripts(assets + "tesseract.min.js");
    const reader = await Tesseract.createWorker(["kor", "eng"], Tesseract.OEM.LSTM_ONLY, {
      workerPath: assets + "worker.min.js",
      workerBlobURL: false,
      corePath: assets,
      langPath: assets,
      errorHandler: () => self.postMessage({ type: "error" }),
    });
    const { data: original } = await reader.recognize(file);
    self.postMessage({ type: "first-pass", text: original.text.trim() });
    let best = original;
    let numbersDiffer = false;
    const large = await enlarge(file);
    if (large) {
      const { data: enlarged } = await reader.recognize(large);
      numbersDiffer = numbers(original.text) !== numbers(enlarged.text);
      if (enlarged.text.trim() && (!original.text.trim() || enlarged.confidence >= original.confidence)) best = enlarged;
    }
    await reader.terminate();
    self.postMessage({ type: "done", text: best.text.trim(), review: numbersDiffer ? "numbers" : best.confidence < 85 ? "unclear" : undefined });
  } catch {
    self.postMessage({ type: "error" });
  }
};
