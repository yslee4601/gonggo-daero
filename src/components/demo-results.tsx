"use client";

import { useId, useRef, useState } from "react";
import type { Condition, Verdict } from "@/types";
import { verdictLabels } from "./posting-options";

const questions: Record<Condition, string> = {
  entry: "신입도 지원할 수 있을까요?",
  location: "실제로 어디에서 일하게 될까요?",
  employment: "어떤 형태로 계약하게 될까요?",
  pay: "이 직무의 보수는 얼마일까요?",
};

export function DemoResults({ verdict, postingDateLabel = "공고 기준일" }: {
  verdict: Verdict; postingDateLabel?: string;
}) {
  const evidenceDialog = useRef<HTMLDialogElement>(null);
  const questionDialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [copyStatus, setCopyStatus] = useState("");
  const { evidence, headline, condition } = verdict;
  const hasQuestions = verdict.questions.length > 0;
  const comparedWithSources = evidence.some((item) => item.kind !== "posting");
  const noQuestions = verdict.code !== "CONFIRMED" ? "제공된 질문이 없어요"
    : comparedWithSources ? "이 조건은 공고와 근거 자료에서 확인했어요"
    : "이 조건은 공고에 적힌 표기로 확인했어요. 공식 자료와 대조한 것은 아니에요";
  const evidenceAction = evidence.length > 1 ? "원문 나란히 보기" : "원문 보기";

  async function copyQuestions() {
    try {
      await navigator.clipboard.writeText(verdict.questions.join("\n"));
      setCopyStatus("질문을 복사했어요");
    } catch {
      setCopyStatus("문장을 선택해 직접 복사해 주세요");
    }
  }

  return (
    <div className="clear-result">
      <article className="clear-hero">
        <div className="verdict-panel">
          {headline && <h2 className="clear-title">{headline}</h2>}
          <strong className="verdict-badge">{verdictLabels[verdict.code]}</strong>
          {!headline && <h2 className="clear-title">{questions[condition]}</h2>}
          <p className="clear-reason">{verdict.reason}</p>
          {verdict.aiWritten.includes("reason") && <small>AI가 만든 설명</small>}
          {evidence.length > 0 && (
            <button type="button" className="primary-button" onClick={() => evidenceDialog.current?.showModal()}>
              {evidenceAction} <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
        {evidence.length > 0 && (
          <div className="document-stage">
            {evidence.slice(0, 2).map((item, index) => (
              <div className="document-card" key={index}>
                <small><i className="document-icon" aria-hidden="true" />{item.sourceName}</small>
                <strong aria-hidden="true">{item.text.replace(/^(지원자격|근무지|고용형태|급여):\s*/, "")}</strong>
                <span className="sr-only">{item.text}</span>
              </div>
            ))}
          </div>
        )}
      </article>

      <div className="clear-panels">
        <section className="clear-panel">
          <h3>확인한 근거 <span>{evidence.length}</span></h3>
          {evidence.length > 0 ? <ul className="source-index">
            {evidence.map((item, index) => (
              <li key={index}>
                <span className="source-quote"><b>{item.sourceName}</b><span>{item.text}</span></span>
                <time dateTime={item.asOf}><span className="sr-only">{item.kind === "posting" ? postingDateLabel : "자료 기준일"} </span>{item.asOf}</time>
              </li>
            ))}
          </ul> : <p>이 조건에 쓸 수 있는 근거를 찾지 못했어요.</p>}
        </section>
        <aside className="clear-panel">
          <h3>부스에서 물어보기</h3>
          <p>{hasQuestions ? verdict.questions[0] : noQuestions}</p>
          {verdict.aiWritten.includes("questions") && hasQuestions && <small>AI가 만든 설명</small>}
          {hasQuestions && <button type="button" className="text-action" onClick={() => {
            setCopyStatus("");
            questionDialog.current?.showModal();
          }}>부스 패스로 열기 <span aria-hidden="true">↗</span></button>}
        </aside>
      </div>

      <dialog ref={evidenceDialog} className="clear-dialog" aria-labelledby={id + "-evidence"}>
        <header><h2 id={id + "-evidence"}>공고 원문과 근거</h2>
          <button type="button" className="secondary-button" onClick={() => evidenceDialog.current?.close()}>닫기</button>
        </header>
        <ul className="evidence-list">
          {evidence.map(({ kind, sourceName, sourceUrl, text, asOf }, index) => (
            <li key={index}>
              <p className="evidence-source">
                {sourceUrl && /^https?:\/\//i.test(sourceUrl) ? <a href={sourceUrl} target="_blank" rel="noreferrer">{sourceName}</a> : sourceName}
                {" · "}{kind === "posting" ? postingDateLabel : "자료 기준일"} <time dateTime={asOf}>{asOf}</time>
              </p>
              <blockquote>{text}</blockquote>
            </li>
          ))}
        </ul>
      </dialog>
      <dialog ref={questionDialog} className="clear-dialog" aria-labelledby={id + "-questions"}>
        <header><h2 id={id + "-questions"}>내 부스 패스</h2>
          <button type="button" className="secondary-button" onClick={() => questionDialog.current?.close()}>닫기</button>
        </header>
        {verdict.aiWritten.includes("questions") && <small>AI가 만든 설명</small>}
        <ol className="question-list">
          {verdict.questions.map((question, index) => <li key={index}>{question}</li>)}
        </ol>
        <button type="button" className="primary-button" onClick={() => void copyQuestions()}>질문 복사</button>
        <p className="copy-status" role="status">{copyStatus}</p>
      </dialog>
    </div>
  );
}
