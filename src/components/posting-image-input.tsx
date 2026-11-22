import { useEffect, useId, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import "./posting-image-input.css";

const imageTypes = ["image/png", "image/jpeg"];
const maxBytes = 12 * 1024 * 1024;
const maxPixels = 16_000_000;
const scanFailed = "글자를 읽지 못했어요. 원본을 보며 입력하거나 더 선명한 이미지를 골라 주세요.";

function ImageAttachment({ file, label, onRemove, onApply }: {
  file: File;
  label: string;
  onRemove: () => void;
  onApply: (text: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const thumbnail = useRef<HTMLImageElement>(null);
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(true);
  const [applied, setApplied] = useState(false);
  const [status, setStatus] = useState("한글·영문 인식기를 준비하고 있어요. 처음에는 조금 걸릴 수 있어요.");

  useEffect(() => {
    const image = preview.current!;
    const url = URL.createObjectURL(file);
    let worker: Worker | undefined;
    let finished = false;
    const timeout = window.setTimeout(() => finish("글자 인식 시간이 길어졌어요. 필요한 부분을 잘라 다시 시도해 주세요."), 90_000);

    function stop() {
      finished = true;
      window.clearTimeout(timeout);
      worker?.terminate();
    }
    function finish(message: string, recognized = "") {
      if (finished) return;
      stop();
      setText(recognized);
      setStatus(message);
      setBusy(false);
    }

    image.onload = () => {
      if (finished) return;
      if (image.naturalWidth * image.naturalHeight > maxPixels) {
        finish("이미지가 커서 읽을 수 없어요. 필요한 공고 영역만 잘라 다시 골라 주세요.");
        return;
      }
      try {
        worker = new Worker("/posting-image-worker.js");
        worker.onerror = () => finish(scanFailed);
        worker.onmessage = ({ data }) => {
          if (finished) return;
          if (data.type === "reading") setStatus("공고의 글자를 읽고 있어요…");
          if (data.type === "error") finish(scanFailed);
          if (data.type === "done") {
            finish(data.text ? "원본과 비교해 숫자와 표의 줄 순서를 확인해 주세요." : "찾은 글자가 없어요. 직접 입력하거나 공고 부분을 더 선명하게 캡처해 주세요.", data.text);
          }
        };
        worker.postMessage(file);
      } catch {
        finish(scanFailed);
      }
    };
    image.onerror = () => finish("이미지를 열 수 없어요. PNG 또는 JPG 파일을 다시 골라 주세요.");
    thumbnail.current!.src = url;
    image.src = url;
    return () => {
      stop();
      image.onload = image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return (
    <>
      <div className="scan-file-chip">
        <button type="button" className="scan-file-thumb" aria-label={label + " 이미지 확인"}
          title="원본 이미지와 읽어낸 글 확인" data-pending-scan={applied ? undefined : true}
          onClick={() => dialog.current?.showModal()}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={thumbnail} alt="" />
          <span className="scan-caption" role="status">{applied ? "추가됨" : busy ? "읽는 중…" : "글 확인"}</span>
        </button>
        <button type="button" className="scan-file-remove" aria-label={label + " 첨부 이미지 제거"}
          onClick={onRemove}>×</button>
      </div>
      <dialog className="clear-dialog scan-dialog" ref={dialog} aria-labelledby={id}>
        <header>
          <h2 id={id}>{label} 이미지 확인</h2>
          <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>닫기</button>
        </header>
        <p className="section-hint">이미지는 이 기기에서만 읽어요.</p>
        <div className="scan-review">
          <div>
            <p className="field-label">원본 이미지</p>
            <div className="scan-preview">
              {/* 사용자 기기의 임시 이미지 주소를 사용한다. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img ref={preview} alt={label + " 원본"} />
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor={id + "-text"}>읽어낸 글</label>
            <textarea id={id + "-text"} disabled={busy} readOnly={applied} value={text} rows={10}
              onChange={(event) => setText(event.target.value)} />
          </div>
        </div>
        <p role="status" className="scan-status">{applied ? "이미 추가한 글이에요. 공고 입력칸에서 수정할 수 있어요." : status}</p>
        {!applied && <button type="button" className="primary-button" disabled={busy || !text.trim()}
          onClick={() => {
            onApply(text.trim());
            setApplied(true);
            dialog.current?.close();
          }}>{label}에 추가</button>}
      </dialog>
    </>
  );
}

export function PostingImageInput({ label, fieldId, onScan, onApply, children }: {
  label: string;
  fieldId: string;
  onScan: () => void;
  onApply: (text: string) => void;
  children: ReactNode;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  function choose(image: File) {
    if (file) {
      setError("다른 이미지를 넣으려면 먼저 첨부 이미지의 ×를 눌러 주세요.");
      return;
    }
    if (!imageTypes.includes(image.type) || image.size > maxBytes || image.size === 0) {
      setError("12MB 이하의 PNG 또는 JPG 이미지를 골라 주세요.");
      return;
    }
    setError("");
    onScan();
    setFile(image);
  }
  function paste(event: ClipboardEvent) {
    if (event.target instanceof Element && event.target.closest("dialog")) return;
    if (event.clipboardData.getData("text/plain").trim()) return;
    const item = Array.from(event.clipboardData.items).find((entry) => entry.kind === "file" && entry.type.startsWith("image/"));
    const image = item?.getAsFile();
    if (image) {
      event.preventDefault();
      choose(image);
    }
  }
  function remove() {
    setFile(null);
    setError("");
    requestAnimationFrame(() => document.getElementById(fieldId)?.focus());
  }

  return (
    <>
      <div className="posting-image-composer" onPaste={paste}>
        {file && <ImageAttachment file={file} label={label} onRemove={remove} onApply={onApply} />}
        {children}
        <div className="scan-toolbar">
          <div className="scan-add-wrap">
            <button type="button" className="scan-add" disabled={Boolean(file)}
              aria-label={label + " 이미지 첨부"} aria-describedby={fieldId + "-image-tip"}
              onClick={() => picker.current?.click()}>
              <span className="scan-plus-icon" aria-hidden="true" />
            </button>
            <span className="scan-tooltip" role="tooltip" id={fieldId + "-image-tip"}>이미지 추가</span>
          </div>
        </div>
        <input ref={picker} type="file" hidden accept={imageTypes.join(",")} onChange={(event) => {
          const image = event.target.files?.[0];
          event.target.value = "";
          if (image) choose(image);
        }} />
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
    </>
  );
}
