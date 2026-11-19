"use client";

import { useState } from "react";
import { conditions, demoScenarios, examples } from "./posting-options";

type Scenario = (typeof demoScenarios)[number];

export function DemoResults({
  scenario, onChange,
}: {
  scenario: Scenario;
  onChange: (scenario: Scenario["id"]) => void;
}) {
  const [copyStatus, setCopyStatus] = useState<{ caseId: Scenario["id"]; text: string }>();
  const caseTitle = examples.find((example) => example.id === scenario.exampleId)?.title;
  const conditionTitle = conditions.find((condition) => condition.id === scenario.condition)?.title;

  async function copyQuestions() {
    try {
      await navigator.clipboard.writeText(scenario.questions.join("\n"));
      setCopyStatus({ caseId: scenario.id, text: "질문을 복사했어요" });
    } catch {
      setCopyStatus({ caseId: scenario.id, text: "문장을 선택해 직접 복사해 주세요" });
    }
  }

  return (
    <section className="demo-results" data-verdict={scenario.id} aria-labelledby="demo-title">
      <fieldset className="demo-picker">
        <legend>판정 사례 선택</legend>
        <div className="demo-options">
          {demoScenarios.map((item) => (
            <label className="demo-option" key={item.id}>
              <input className="sr-only" type="radio" name="demo-scenario" value={item.id}
                checked={item.id === scenario.id} onChange={() => {
                  setCopyStatus(undefined);
                  onChange(item.id);
                }} />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="demo-layout">
        <article className="demo-surface">
          <h2>{conditionTitle}</h2>
          <p className="demo-subtitle">{caseTitle} · 자료 기준일 2026.11.20</p>
          <div className="verdict-panel">
            <strong>{scenario.label}</strong>
            <p>{scenario.reason}</p>
          </div>
          <h3 className="evidence-heading">공고 원문과 근거</h3>
          <ul className="evidence-list">
            {scenario.evidence.map(({ source, quote }) => (
              <li key={source}>
                <p className="evidence-source">{source}</p>
                <blockquote>{quote}</blockquote>
              </li>
            ))}
          </ul>
        </article>

        <aside className="demo-question">
          <h3>담당자에게 물어볼 질문</h3>
          {scenario.questions.length > 0 ? (
            <>
              <ol className="question-list">
                {scenario.questions.map((question) => <li key={question}>{question}</li>)}
              </ol>
              <button type="button" className="secondary-button" onClick={() => void copyQuestions()}>질문 복사</button>
              <p className="copy-status" role="status">{copyStatus?.caseId === scenario.id ? copyStatus.text : ""}</p>
            </>
          ) : <p>이 조건은 공고와 근거 자료에서 확인했어요</p>}
        </aside>
      </div>
    </section>
  );
}
