"use client";

import { useState } from "react";
import type { Verdict, VerdictCode } from "@/types";
import { conditions, demoScenarios, verdictLabels } from "./posting-options";

export function DemoPicker({ selected, onChange }: {
  selected: VerdictCode;
  onChange: (code: VerdictCode) => void;
}) {
  return (
    <fieldset className="demo-picker">
      <legend>판정 사례 선택</legend>
      <div className="demo-options">
        {demoScenarios.map((item) => (
          <label className="demo-option" key={item.code}>
            <input className="sr-only" type="radio" name="demo-scenario" value={item.code}
              checked={item.code === selected} onChange={() => onChange(item.code)} />
            <span>{verdictLabels[item.code]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DemoResults({ verdict, subtitle, postingDateLabel = "공고 기준일" }: {
  verdict: Verdict; subtitle?: string; postingDateLabel?: string;
}) {
  const [copyStatus, setCopyStatus] = useState("");
  const conditionTitle = conditions.find((condition) => condition.id === verdict.condition)?.title;
  // 공고 문장끼리만 비교한 ①과, 공식 자료나 계산까지 대조한 ①을 나눠 적는다.
  const comparedWithSources = verdict.evidence.some((item) => item.kind !== "posting");
  const noQuestions = verdict.code !== "CONFIRMED"
    ? "제공된 질문이 없어요"
    : comparedWithSources
      ? "이 조건은 공고와 근거 자료에서 확인했어요"
      : "이 조건은 공고에 적힌 표기로 확인했어요. 공식 자료와 대조한 것은 아니에요";

  async function copyQuestions() {
    try {
      await navigator.clipboard.writeText(verdict.questions.join("\n"));
      setCopyStatus("질문을 복사했어요");
    } catch {
      setCopyStatus("문장을 선택해 직접 복사해 주세요");
    }
  }

  return (
    <div className="demo-layout">
      <article className="demo-surface">
        <h2>{conditionTitle}</h2>
        {subtitle && <p className="demo-subtitle">{subtitle}</p>}
        <div className="verdict-panel">
          {verdict.headline && <p className="verdict-headline">{verdict.headline}</p>}
          <strong>{verdictLabels[verdict.code]}</strong>
          <p>{verdict.reason}</p>
          {verdict.aiWritten.includes("reason") && <small>AI가 만든 설명</small>}
        </div>
        <h3 className="evidence-heading">공고 원문과 근거</h3>
        <ul className="evidence-list">
          {verdict.evidence.map(({ kind, sourceName, sourceUrl, text, asOf }, index) => (
            <li key={index}>
              <p className="evidence-source">
                {sourceUrl && /^https?:\/\//i.test(sourceUrl) ? <a href={sourceUrl} target="_blank" rel="noreferrer">{sourceName}</a> : sourceName}
                {" · "}{kind === "posting" ? postingDateLabel : "자료 기준일"} <time dateTime={asOf}>{asOf}</time>
              </p>
              <blockquote>{text}</blockquote>
            </li>
          ))}
        </ul>
      </article>

      <aside className="demo-question">
        <h3>담당자에게 물어볼 질문</h3>
        {verdict.questions.length > 0 ? (
          <>
            {verdict.aiWritten.includes("questions") && <small>AI가 만든 설명</small>}
            <ol className="question-list">
              {verdict.questions.map((question) => <li key={question}>{question}</li>)}
            </ol>
            <button type="button" className="secondary-button" onClick={() => void copyQuestions()}>질문 복사</button>
            <p className="copy-status" role="status">{copyStatus}</p>
          </>
        ) : <p>{noQuestions}</p>}
      </aside>
    </div>
  );
}
