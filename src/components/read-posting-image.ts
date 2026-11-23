/** 이미지에서 픽셀만 다시 인코딩해 위치·기기 정보가 담긴 원본 메타데이터를 제거한다. */
export async function readPostingImage(url: string, signal: AbortSignal): Promise<{ text: string; needsReview: boolean }> {
  const image = new Image();
  image.src = url;
  await image.decode();
  signal.throwIfAborted();
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height || width * height > 16_000_000) throw new Error("이미지가 너무 커요. 필요한 공고 영역만 잘라 주세요.");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("이미지를 열 수 없어요.");
  context.fillStyle = "white";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0);
  const encode = (type: string) => new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("이미지를 읽을 수 없어요.")), type, 0.9));
  const maxUpload = 4 * 1024 * 1024;
  let pixels = await encode("image/png");
  if (pixels.size > maxUpload) pixels = await encode("image/jpeg");
  if (pixels.size > maxUpload) throw new Error("용량이 커요. 필요한 공고 영역만 잘라 주세요.");
  signal.throwIfAborted();
  const response = await fetch("/api/ocr", {
    method: "POST", body: pixels, signal, headers: { "x-ocr-source": "posting-image" },
  });
  const data = await response.json();
  if (!response.ok || !data.text?.trim()) throw new Error(data.error ?? "이미지에서 글자를 찾지 못했어요.");
  return { text: data.text, needsReview: data.needsReview === true };
}
