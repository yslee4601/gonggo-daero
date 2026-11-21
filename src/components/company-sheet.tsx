"use client";

import { useId, useState } from "react";
import type { Condition, Verdict, VerdictCode } from "@/types";
import { conditions } from "./posting-options";
import type { PostingSample } from "../../data/samples/postings";
import "./company-sheet.css";

const sections: Record<VerdictCode, string> = {
  CONFIRMED: "확인된 것",
  CONFLICT: "엇갈린 것",
  NOT_COMPARABLE: "비교 못 하는 것",
  NO_EVIDENCE: "못 찾은 것",
};

const followUp: Record<Condition, string> = {
  entry: "이 직무의 경력 요건을 판단할 때 어떤 경험을 인정하나요?",
  location: "입사 후 실제 출근할 사업장과 배치 시점은 어떻게 되나요?",
  employment: "처음 체결하는 계약의 형태와 기간은 어떻게 되나요?",
  pay: "이 직무의 기본급과 별도 수당은 어떻게 나뉘나요?",
};

function excerpt(text: string, limit: number) {
  const chars = Array.from(text);
  return chars.length > limit ? chars.slice(0, limit).join("") + "…" : text;
}

export function CompanySheet({ verdict, title, source, practice = false, postingDateLabel = "판정일" }: {
  verdict: Verdict; title: string; source?: PostingSample; practice?: boolean; postingDateLabel?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const sheetId = useId();
  const condition = conditions.find((item) => item.id === verdict.condition)?.title;
  const questions = [...new Set([...verdict.questions, followUp[verdict.condition],
    "공고에 적힌 조건은 어느 시점에 최종 확정되나요?",
    "지원 전에 최신 모집요강을 어디서 확인할 수 있나요?",
  ])].slice(0, 3);
  const posting = verdict.evidence.find((item) => item.kind === "posting");
  const reference = verdict.evidence.find((item) => item.kind !== "posting");
  // 어떤 두 문장이 엇갈리는지는 엔진이 판단한다. ②에서는 전달받은 근거를 순서대로 모두 싣는다.
  const evidence = verdict.code === "CONFLICT" ? verdict.evidence
    : [...new Set([posting, reference, ...verdict.evidence])].filter((item) => item !== undefined).slice(0, 2);

  return (
    <>
      <div className="sheet-tools">
        <span>{practice ? "연습용 공고" : "판정한 공고"} · {title}</span>
        <button type="button" className="text-action" aria-expanded={expanded} aria-controls={sheetId}
          onClick={() => setExpanded(!expanded)}>회사 이력서 한 장 <span aria-hidden="true">{expanded ? "↑" : "↓"}</span></button>
      </div>
      <article id={sheetId} className="company-sheet" data-expanded={expanded} aria-labelledby="sheet-heading">
        <header className="sheet-heading">
          <div><p>공고대로 · 회사 이력서</p><h2 id="sheet-heading">{title}</h2></div>
          <button type="button" className="secondary-button" onClick={() => window.print()}>인쇄 · PDF 저장</button>
        </header>
        <p className="sheet-condition">확인한 조건 · {condition}</p>
        {source && <p className="sheet-source"><a href={source.url} target="_blank" rel="noreferrer">기준 공고 원문</a> · 부분 발췌 · 수집일 {source.collectedOn} · {source.status}</p>}
        <dl className="sheet-findings">
          {Object.entries(sections).map(([code, label]) => (
            <div key={code} data-current={verdict.code === code}>
              <dt>{label}</dt>
              <dd>{verdict.code === code && verdict.headline && <strong className="sheet-headline">{verdict.headline}</strong>}
                {verdict.code === code ? excerpt(verdict.reason, 240) : "이번 판정 해당 없음"}
                {verdict.code === code && verdict.aiWritten.includes("reason") && <small>AI가 만든 설명</small>}
              </dd>
            </div>
          ))}
        </dl>
        <h3>대표 근거 {evidence.length > 0 && <small>{evidence.length} / {verdict.evidence.length}건</small>}</h3>
        {evidence.length ? <ul className="sheet-evidence">{evidence.map((item, i) => <li key={i}>
          <blockquote>{verdict.code === "CONFLICT" ? item.text : excerpt(item.text, 110)}</blockquote>
          <p>{item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)
            ? <a href={item.sourceUrl} target="_blank" rel="noreferrer">{excerpt(item.sourceName, 65)}</a>
            : excerpt(item.sourceName, 65)} · {item.kind === "posting" ? postingDateLabel : "자료 기준일"} {item.asOf}</p>
        </li>)}</ul> : <p>이 조건에 쓸 수 있는 근거를 찾지 못했어요.</p>}
        <h3>부스에서 물어볼 질문</h3>
        {verdict.aiWritten.includes("questions") && <small>AI가 만든 설명 포함</small>}
        <ol className="sheet-questions">{questions.map((q) => <li key={q}>{excerpt(q, 145)}</li>)}</ol>
      </article>
    </>
  );
}
