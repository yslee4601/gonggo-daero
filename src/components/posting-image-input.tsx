import { useEffect, useEffectEvent, useId, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import { readPostingImage } from "./read-posting-image";
import "./posting-image-input.css";

const imageTypes = ["image/png", "image/jpeg"];
const maxBytes = 12 * 1024 * 1024;

type Page = {
  id: number;
  url: string;
  status: "queued" | "done" | "failed";
  text: string;
  notice?: string;
};

export function PostingImageInput({ enabled, label, fieldId, onScan, onApply, children }: {
  enabled: boolean;
  label: string;
  fieldId: string;
  onScan: () => void;
  onApply: (text: string) => void;
  children: ReactNode;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const privacyDialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const nextId = useRef(0);
  const liveUrls = useRef(new Set<string>());
  const [pages, setPages] = useState<Page[]>([]);
  const [selection, setSelection] = useState<File[]>([]);
  const [error, setError] = useState("");
  const next = enabled ? pages.find((page) => page.status === "queued") : undefined;
  const appendText = useEffectEvent(onApply);

  useEffect(() => {
    if (enabled && selection.length) privacyDialog.current?.showModal();
  }, [enabled, selection]);

  useEffect(() => {
    const urls = liveUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  // 앞 장의 원문이 입력칸에 반영된 뒤 다음 장을 보낸다.
  useEffect(() => {
    if (!next) return;
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(65_000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    async function scan(page: Page) {
      try {
        const { text, needsReview } = await readPostingImage(page.url, signal);
        if (controller.signal.aborted || !liveUrls.current.has(page.url)) return;
        appendText(text);
        setPages((current) => current.map((item) => item.id === page.id
          ? { ...item, status: "done", text, notice: needsReview ? "불확실한 글자가 있어요. 숫자와 단위를 원본과 대조해 주세요." : undefined } : item));
      } catch (cause) {
        if (controller.signal.aborted || !liveUrls.current.has(page.url)) return;
        const notice = timeout.aborted ? "클로바 응답 시간이 길어졌어요. 이미지를 다시 첨부해 주세요."
          : cause instanceof Error && !(cause instanceof TypeError) && !(cause instanceof DOMException)
            ? cause.message : "클로바 판독을 마치지 못했어요. 이미지를 다시 첨부해 주세요.";
        setPages((current) => current.map((item) => item.id === page.id ? { ...item, status: "failed", notice } : item));
      }
    }
    void scan(next);
    return () => controller.abort();
  }, [next]);

  function choose(files: File[]) {
    if (!files.length) return;
    const valid = files.filter((file) => imageTypes.includes(file.type) && file.size > 0 && file.size <= maxBytes);
    setError(valid.length === files.length ? "" : "이미지는 한 장당 12MB 이하의 PNG 또는 JPG만 추가할 수 있어요.");
    if (valid.length) setSelection(valid);
  }

  function attach() {
    const additions = selection.map((file) => {
      const url = URL.createObjectURL(file);
      liveUrls.current.add(url);
      return { id: nextId.current++, url, text: "", status: "queued" as const };
    });
    onScan();
    setPages((current) => [...current, ...additions]);
    privacyDialog.current?.close();
  }

  function paste(event: ClipboardEvent) {
    const data = event.clipboardData;
    const plain = data.getData("text/plain").trim();
    if (plain && !/^https?:\/\/\S+$/i.test(plain)) return;
    const files = Array.from(data.files ?? []).filter((file) => file.type.startsWith("image/"));
    const images = files.length ? files : Array.from(data.items)
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile()).filter((file): file is File => file !== null);
    if (images.length) {
      event.preventDefault();
      choose(images);
    } else if (plain && event.target instanceof HTMLTextAreaElement && !event.target.value.trim()) {
      event.preventDefault();
      setError("공고 주소만 복사됐어요. 공고의 글을 복사하거나 화면을 캡처해 붙여넣어 주세요.");
    }
  }

  function remove(page: Page) {
    liveUrls.current.delete(page.url);
    URL.revokeObjectURL(page.url);
    setPages((current) => current.filter((item) => item.id !== page.id));
    setError("");
    if (!dialog.current?.open || pages.length === 1) requestAnimationFrame(() => document.getElementById(fieldId)?.focus());
  }

  function openReview(page: Page) {
    dialog.current?.showModal();
    dialog.current?.querySelector(`[data-page-row="${page.id}"]`)?.scrollIntoView({ block: "nearest" });
  }

  if (!enabled) return children;
  return (
    <>
      <div className="posting-image-composer" onPaste={paste} onInput={() => { if (error) setError(""); }}>
        {pages.length > 0 && <div className="scan-file-list">
          {pages.map((page, index) => {
            const number = pages.length > 1 ? ` ${index + 1}장` : "";
            const status = page.status === "done" ? (page.notice ? "원본 확인" : "입력됨")
              : page.status === "failed" ? "판독 실패" : page.id === next?.id ? "클로바 판독 중…" : "대기 중";
            return <div className="scan-file-chip" key={page.id}>
              <button type="button" className="scan-file-thumb" aria-label={label + number + " 이미지 확인"}
                title="원본 이미지와 읽어낸 글 확인" data-pending-scan={page.status === "done" ? undefined : true}
                onClick={() => openReview(page)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={page.url} alt="" />
                <span className="scan-caption" role="status">{number && number.trim() + " · "}{status}</span>
              </button>
              <button type="button" className="scan-file-remove" aria-label={label + number + " 첨부 이미지 제거"}
                onClick={() => remove(page)}>×</button>
            </div>;
          })}
        </div>}
        {children}
        <div className="scan-toolbar">
          <div className="scan-add-wrap">
            <button type="button" className="scan-add" aria-label={label + " 이미지 첨부"} aria-describedby={fieldId + "-image-tip privacy-hint"}
              onClick={() => picker.current?.click()}><span className="scan-plus-icon" aria-hidden="true" /></button>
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
      {selection.length > 0 && <dialog className="clear-dialog" ref={privacyDialog}
        aria-labelledby={id + "-privacy"} onClose={() => setSelection([])}>
        <header><h2 id={id + "-privacy"}>이미지 {selection.length}장에 개인정보가 없나요?</h2></header>
        <p>담당자 이름·전화번호·이메일이 없거나 가려진 이미지만 첨부해 주세요. 네이버 클로바가 읽은 글은 공고에 바로 들어갑니다.</p>
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={() => privacyDialog.current?.close()}>취소</button>
          <button type="button" className="primary-button" onClick={attach}>개인정보 없는 이미지 첨부</button>
        </div>
      </dialog>}
      {pages.length > 0 && <dialog className="clear-dialog scan-dialog" ref={dialog} aria-labelledby={id}>
        <header>
          <h2 id={id}>{label} 이미지 확인</h2>
          <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>닫기</button>
        </header>
        <p className="section-hint">클로바가 읽은 글은 공고 입력칸에서 수정할 수 있어요.</p>
        {pages.map((page, index) => {
          const prefix = pages.length > 1 ? `${index + 1}장 · ` : "";
          return <section key={page.id} data-page-row={page.id} className="scan-review-page">
            <div className="scan-review">
              <div>
                <p className="field-label">{prefix}원본 이미지</p>
                <div className="scan-preview">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={page.url} alt={prefix + label + " 원본"} />
                </div>
              </div>
              <div>
                <p className="field-label">{prefix}클로바 판독본</p>
                {page.text && <pre className="clova-result">{page.text}</pre>}
                {(page.notice || page.status === "queued") && <p className="scan-status" role="status">
                  {page.notice ?? (page.id === next?.id ? "클로바가 읽고 있어요…" : "앞 이미지를 읽은 뒤 시작해요.")}
                </p>}
                {page.status === "failed" && <button type="button" className="secondary-button" onClick={() => remove(page)}>{prefix}이미지 제거</button>}
              </div>
            </div>
          </section>;
        })}
      </dialog>}
    </>
  );
}
