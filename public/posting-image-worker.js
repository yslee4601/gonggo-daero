/* global importScripts, Tesseract */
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
      logger: ({ status }) => {
        if (status === "recognizing text") self.postMessage({ type: "reading" });
      },
      errorHandler: () => self.postMessage({ type: "error" }),
    });
    const { data } = await reader.recognize(file);
    await reader.terminate();
    self.postMessage({ type: "done", text: data.text.trim() });
  } catch {
    self.postMessage({ type: "error" });
  }
};
