import { useEffect, useId, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import "./posting-image-input.css";
import { maskContacts } from "@/lib/ai/mask";
import { ClovaImageReader } from "./clova-image-reader";

const imageTypes = ["image/png", "image/jpeg"];
const maxBytes = 12 * 1024 * 1024;
const maxPixels = 16_000_000;
const scanFailed = "글자를 읽지 못했어요. 원본을 보며 직접 입력하거나 더 선명한 이미지로 바꿔 주세요.";

type Page = {
  id: number;
  file: File;
  url: string;
  text: string;
  scanned: boolean;
  applied: boolean;
  notice?: string;
  review?: string;
  hasContacts?: boolean;
  usedClova?: boolean;
};

export function PostingImageInput({ label, fieldId, onScan, onApply, children, clovaEnabled }: {
  label: string;
  fieldId: string;
  onScan: () => void;
  onApply: (text: string) => void;
  children: ReactNode;
  clovaEnabled?: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const nextId = useRef(0);
  const liveUrls = useRef(new Set<string>());
  const [pages, setPages] = useState<Page[]>([]);
  const [error, setError] = useState("");
  const next = pages.find((page) => !page.scanned);
  const pending = pages.filter((page) => !page.applied);

  useEffect(() => {
    const urls = liveUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  // 한 공고의 이미지를 한 장씩 읽어 여러 워커가 동시에 모델을 메모리에 올리지 않게 한다.
  useEffect(() => {
    if (!next) return;
    const { id: pageId, file } = next;
    const image = dialog.current!.querySelector<HTMLImageElement>(`[data-page-preview="${pageId}"]`)!;
    let worker: Worker | undefined;
    let finished = false;
    let firstPass = "";
    const timer = window.setTimeout(() => recover("글자 인식 시간이 길어졌어요. 필요한 부분을 잘라 다시 시도해 주세요."), 90_000);

    function stop() {
      finished = true;
      window.clearTimeout(timer);
      worker?.terminate();
    }
    function finish(text: string, notice?: string, review?: string) {
      if (finished) return;
      stop();
      setPages((current) => current.map((page) => page.id === pageId
        ? { ...page, scanned: true, text, notice, review, hasContacts: maskContacts(text).text !== text } : page));
    }
    function recover(reason: string) {
      if (firstPass) finish(firstPass, undefined, "원본에서 한 번 읽은 글이에요. 숫자와 단위를 확인해 주세요.");
      else finish("", reason);
    }
    function start() {
      if (finished || worker) return;
      if (image.naturalWidth * image.naturalHeight > maxPixels) {
        finish("", "이미지가 커서 읽을 수 없어요. 필요한 공고 영역만 잘라 다시 골라 주세요.");
        return;
      }
      try {
        worker = new Worker("/posting-image-worker.js");
        worker.onerror = () => recover(scanFailed);
        worker.onmessage = ({ data }) => {
          if (data.type === "first-pass") firstPass = data.text;
          if (data.type === "error") recover(scanFailed);
          if (data.type === "done") {
            const review = data.review === "numbers" ? "원본과 확대본에서 숫자가 다르게 읽혔어요. 경력·급여·계약 기간을 원본과 대조해 주세요."
              : data.review === "unclear" ? "글자가 흐릿하게 읽혔어요. 조건과 단위를 원본에서 확인해 주세요." : undefined;
            finish(data.text, data.text ? undefined : "찾은 글자가 없어요. 원본을 보며 직접 입력하거나 이 이미지를 제거해 주세요.", review);
          }
        };
        worker.postMessage(file);
      } catch {
        finish("", scanFailed);
      }
    }
    function brokenImage() {
      finish("", "이미지를 열 수 없어요. PNG 또는 JPG 파일을 다시 골라 주세요.");
    }

    image.addEventListener("load", start);
    image.addEventListener("error", brokenImage);
    if (image.complete) {
      if (image.naturalWidth) start();
      else brokenImage();
    }
    return () => {
      stop();
      image.removeEventListener("load", start);
      image.removeEventListener("error", brokenImage);
    };
  }, [next]);

  function choose(files: File[]) {
    if (!files.length) return;
    const valid = files.filter((file) => imageTypes.includes(file.type) && file.size > 0 && file.size <= maxBytes);
    setError(valid.length === files.length ? "" : "이미지는 한 장당 12MB 이하의 PNG 또는 JPG만 추가할 수 있어요.");
    if (!valid.length) return;
    const additions = valid.map((file) => {
      const url = URL.createObjectURL(file);
      liveUrls.current.add(url);
      return { id: nextId.current++, file, url, text: "", scanned: false, applied: false };
    });
    onScan();
    setPages((current) => [...current, ...additions]);
  }

  function paste(event: ClipboardEvent) {
    if (event.target instanceof Element && event.target.closest("dialog")) return;
    const data = event.clipboardData;
    if (data.getData("text/plain").trim()) return;
    const files = Array.from(data.files ?? []).filter((file) => file.type.startsWith("image/"));
    const images = files.length ? files : Array.from(data.items)
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile()).filter((file): file is File => file !== null);
    if (images.length) {
      event.preventDefault();
      choose(images);
    }
  }

  function remove(page: Page) {
    setPages((current) => current.filter((item) => item.id !== page.id));
    liveUrls.current.delete(page.url);
    URL.revokeObjectURL(page.url);
    setError("");
    if (!dialog.current?.open || pages.length === 1) {
      requestAnimationFrame(() => document.getElementById(fieldId)?.focus());
    }
  }

  function openReview(page: Page) {
    dialog.current?.showModal();
    dialog.current?.querySelector(`[data-page-row="${page.id}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function applyPages() {
    if (!pending.length || pending.some((page) => !page.scanned || !page.text.trim())) return;
    onApply(pending.map((page) => page.text.trim()).join("\n\n"));
    setPages((current) => current.map((page) => page.applied ? page : { ...page, applied: true }));
    dialog.current?.close();
  }

  return (
    <>
      <div className="posting-image-composer" onPaste={paste}>
        {pages.length > 0 && (
          <div className="scan-file-list">
            {pages.map((page, index) => {
              const number = pages.length > 1 ? ` ${index + 1}장` : "";
              return (
                <div className="scan-file-chip" key={page.id}>
                  <button type="button" className="scan-file-thumb" aria-label={label + number + " 이미지 확인"}
                    title="원본 이미지와 읽어낸 글 확인" data-pending-scan={page.applied ? undefined : true}
                    onClick={() => openReview(page)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={page.url} alt="" />
                    <span className="scan-caption" role="status">{number && number.trim() + " · "}
                      {page.applied ? "추가됨" : page.scanned ? "글 확인" : page.id === next?.id ? "읽는 중…" : "대기 중"}</span>
                  </button>
                  <button type="button" className="scan-file-remove" aria-label={label + number + " 첨부 이미지 제거"}
                    onClick={() => remove(page)}>×</button>
                </div>
              );
            })}
          </div>
        )}
        {children}
        <div className="scan-toolbar">
          <div className="scan-add-wrap">
            <button type="button" className="scan-add" aria-label={label + " 이미지 첨부"} aria-describedby={fieldId + "-image-tip"}
              onClick={() => picker.current?.click()}>
              <span className="scan-plus-icon" aria-hidden="true" />
            </button>
            <span className="scan-tooltip" role="tooltip" id={fieldId + "-image-tip"}>이미지 추가</span>
          </div>
        </div>
        <input ref={picker} type="file" multiple hidden accept={imageTypes.join(",")} onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          choose(files);
        }} />
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      {pages.length > 0 && <dialog className="clear-dialog scan-dialog" ref={dialog} aria-labelledby={id}>
        <header>
          <h2 id={id}>{label} 이미지 확인</h2>
          <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>닫기</button>
        </header>
        <p className="section-hint">{clovaEnabled ? "먼저 기기에서 글을 읽어요. 원본과 대조하거나 클로바로 다시 읽을 수 있어요."
          : "이미지는 이 기기에서만 읽어요. 원본과 숫자·줄 순서를 확인해 주세요."}
          {pages.length > 1 && " 확인한 글은 첨부한 순서대로 한 공고에 합쳐요."}</p>
        {pages.map((page, index) => {
          const pageLabel = pages.length > 1 ? `${index + 1}장 · ` : "";
          const textId = id + "-text-" + page.id;
          return (
            <section key={page.id} data-page-row={page.id} className="scan-review-page">
              <div className="scan-review">
                <div>
                  <p className="field-label">{pageLabel}원본 이미지</p>
                  <div className="scan-preview">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img data-page-preview={page.id} src={page.url} alt={pageLabel + label + " 원본"} />
                  </div>
                </div>
                <div>
                  <label className="field-label" htmlFor={textId}>{pageLabel}{page.usedClova ? "클로바 판독본" : "읽어낸 글"}</label>
                  <textarea id={textId} disabled={!page.scanned} readOnly={page.applied} value={page.text} rows={7}
                    onChange={(event) => {
                      const value = event.target.value;
                      setPages((current) => current.map((item) => item.id === page.id ? { ...item, text: value } : item));
                    }} />
                </div>
              </div>
              {clovaEnabled && page.scanned && !page.applied && !page.usedClova &&
                <ClovaImageReader url={page.url} label={pageLabel} hasContacts={Boolean(page.hasContacts)}
                  onUse={(text, needsReview) => setPages((current) => current.map((item) => item.id === page.id
                    ? { ...item, text, usedClova: true, notice: undefined, review: needsReview ? "클로바가 불확실하게 읽은 글자가 있어요. 원본과 대조해 주세요." : undefined } : item))} />}
              {(!page.scanned || page.notice || page.review || page.applied) && <p role="status" className="scan-status">
                {page.applied ? "이미 추가한 글이에요. 공고 입력칸에서 수정할 수 있어요."
                  : page.notice ?? page.review ?? (page.id === next?.id ? "글자를 읽고 있어요…" : "앞 이미지를 읽은 뒤 시작해요.")}
              </p>}
              {page.notice && !page.applied && <button type="button" className="secondary-button"
                onClick={() => remove(page)}>{pageLabel}이미지 제거</button>}
            </section>
          );
        })}
        {pending.length > 0 && <button type="button" className="primary-button"
          disabled={pending.some((page) => !page.scanned || !page.text.trim())} onClick={applyPages}>
          {pending.length === 1 ? label + "에 추가" : `${label}에 ${pending.length}장 순서대로 추가`}
        </button>}
      </dialog>}
    </>
  );
}
