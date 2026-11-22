import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// 인식기와 언어 자료도 앱과 같은 주소에서 제공한다. 사진을 선택해야 내려받는다.
const require = createRequire(import.meta.url);
const output = fileURLToPath(new URL("../public/ocr-runtime/", import.meta.url));
await mkdir(output, { recursive: true });

async function copyAsset(pkg, source, filename) {
  const root = dirname(require.resolve(pkg + "/package.json"));
  await copyFile(join(root, source), join(output, filename));
}

for (const file of ["tesseract.min.js", "worker.min.js", "tesseract.min.js.LICENSE.txt", "worker.min.js.LICENSE.txt"]) {
  await copyAsset("tesseract.js", "dist/" + file, file);
}
for (const file of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) {
  await copyAsset("tesseract.js-core", file, file);
}
for (const lang of ["kor", "eng"]) {
  const file = lang + ".traineddata.gz";
  await copyAsset("@tesseract.js-data/" + lang, "4.0.0_best_int/" + file, file);
}
await copyAsset("tesseract.js", "LICENSE.md", "LICENSE-Tesseract.txt");
await copyAsset("tesseract.js-core", "LICENSE", "LICENSE-Core.txt");
