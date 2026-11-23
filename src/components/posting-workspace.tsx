"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { DemoResults } from "./demo-results";
import { JudgeResult } from "./judge-result";
import { CompanySheet } from "./company-sheet";
import { PostingImageInput } from "./posting-image-input";
import { postingSamples } from "../../data/samples/postings";
import {
  createLatestOnly,
  rejudgeIssue,
  requestJudgement,
  type CompanyCandidate,
  type JudgeDraft,
  type JudgeOutcome,
} from "@/lib/judge-api";
import type { Condition } from "@/types";
import { conditions, demoScenarios, examples } from "./posting-options";

type Draft = Omit<JudgeDraft, "condition"> & { condition: Condition | null };
type TextField = "posting" | "comparison";
type Issues = { posting?: string; condition?: string; submit?: string };
type Example = (typeof examples)[number];
/** 받은 판정과, 그 판정을 받을 때 보낸 입력(고른 회사 포함). 회사를 고르면 같은 입력으로 다시 요청한다. */
type Judged = Extract<JudgeOutcome, { ok: true }> & { input: JudgeDraft };

const numberFormat = new Intl.NumberFormat("ko-KR");
const emptyDraft: Draft = { posting: "", comparison: "", condition: null };

function focusAfterRender(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

function ResultConditions({ selected, availableConditions, judging, disabledFor, onSelect }: {
  selected: Condition;
  availableConditions: readonly (typeof conditions)[number][];
  judging: boolean;
  disabledFor: (condition: Condition) => boolean;
  onSelect: (condition: Condition) => void;
}) {
  return (
    <div className="condition-tabs" role="group" aria-label="확인할 조건" aria-busy={judging}>
      <span aria-hidden="true">확인할 조건</span>
      {availableConditions.map((item) => (
        <button key={item.id} type="button" aria-pressed={selected === item.id}
          disabled={disabledFor(item.id)} onClick={() => onSelect(item.id)}>
          {item.title}
        </button>
      ))}
      {judging && <span role="status">판정하는 중…</span>}
    </div>
  );
}

function ExamplePicker({ canLoad, onLoad }: { canLoad: boolean; onLoad: (example: Example) => void }) {
  return (
    <details className="example-picker">
      <summary className="secondary-button">예시 공고</summary>
      <div className="example-menu">
        <p>실제 채용공고 발췌</p>
        {postingSamples.map((example) => (
          <button
            type="button"
            key={example.id}
            disabled={!canLoad}
            onClick={(event) => {
              event.currentTarget.closest("details")?.removeAttribute("open");
              onLoad(example);
            }}
          >
            {example.title}
          </button>
        ))}
        {!canLoad && <p className="example-note">입력한 공고를 지우면 예시를 불러올 수 있어요</p>}
      </div>
    </details>
  );
}

function PostingField({
  name, value, onChange, onScan, issue, imageInput,
}: {
  name: TextField;
  imageInput: boolean;
  value: string;
  onChange: (field: TextField, value: string, append?: boolean) => void;
  onScan: () => void;
  issue?: string;
}) {
  const primary = name === "posting";
  const id = primary ? "posting" : "comparison-posting";
  const prompt = primary ? "공고 제목과 모집요강을" : "다른 사이트의 같은 공고를";
  const placeholder = prompt + (imageInput ? " 붙여넣거나 +로 이미지를 첨부해 주세요" : " 붙여넣어 주세요");
  const description = issue ? "privacy-hint posting-error" : "privacy-hint";

  return (
    <div className="posting-field">
      <label htmlFor={id} className="field-label">
        {primary ? "기준 공고" : "비교 공고"}
        {!primary && <span>선택</span>}
      </label>
      <PostingImageInput enabled={imageInput} label={primary ? "기준 공고" : "비교 공고"} fieldId={id} onScan={onScan}
        onApply={(text) => onChange(name, text, true)}>
        <textarea
          id={id}
          name={id}
          rows={5}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          required={primary}
          aria-describedby={description}
          aria-invalid={Boolean(issue)}
          onChange={(event) => onChange(name, event.target.value)}
        />
      </PostingImageInput>
      {issue && <p className="field-error" id="posting-error" role="alert">{issue}</p>}
    </div>
  );
}

function PostingEditor({
  draft, expanded, canLoadExample, onToggle, onChange, onLoad, onScan, issue, imageInput,
}: {
  draft: Draft;
  expanded: boolean;
  imageInput: boolean;
  canLoadExample: boolean;
  onToggle: () => void;
  onChange: (field: TextField, value: string, append?: boolean) => void;
  onLoad: (example: Example) => void;
  onScan: () => void;
  issue?: string;
}) {
  const sample = postingSamples.find((item) => item.posting === draft.posting);
  return (
    <section className="posting-editor" aria-labelledby="posting-title">
      <div className="section-header">
        <h2 id="posting-title">채용공고 넣기</h2>
        <ExamplePicker canLoad={canLoadExample} onLoad={onLoad} />
      </div>
      <p id="privacy-hint" className="privacy-note">
        이름·연락처를 가린 공고를 넣어 주세요.{imageInput && " 첨부한 이미지는 네이버 클로바 OCR로 보내고, 읽은 글을 입력칸에 바로 넣어요."}
      </p>
      <div className="posting-fields">
        <PostingField name="posting" value={draft.posting} issue={issue} onChange={onChange} onScan={onScan} imageInput={imageInput} />
        <button
          type="button"
          className="comparison-toggle"
          aria-expanded={expanded}
          aria-controls="optional-posting"
          onClick={onToggle}
        >
          <span className="disclosure-icon" aria-hidden="true" />
          {expanded ? "비교 공고 접기" : draft.comparison.trim() ? "비교 공고 입력됨 · 펼치기" : "다른 사이트의 같은 공고 추가"}
        </button>
        <div className="optional-posting" id="optional-posting" hidden={!expanded}>
          <PostingField name="comparison" value={draft.comparison} onChange={onChange} onScan={onScan} imageInput={imageInput} />
        </div>
      </div>
      {sample && <p className="section-hint sample-source"><a href={sample.url} target="_blank" rel="noreferrer">{sample.title} 원문</a> · 부분 발췌 · 수집 {sample.collectedOn} · {sample.status}</p>}
    </section>
  );
}

function ConditionPicker({
  selected, issue, onChange,
}: {
  selected: Condition | null;
  issue?: string;
  onChange: (condition: Condition) => void;
}) {
  return (
    <fieldset className="condition-picker" role="radiogroup" aria-labelledby="condition-title"
      aria-invalid={issue ? true : undefined}>
      <legend id="condition-title" tabIndex={-1}>확인할 조건</legend>
      <p className="section-hint">한 가지만 선택해 주세요</p>
      {issue && <p id="condition-error" className="field-error" role="alert">{issue}</p>}
      <div className="condition-grid">
        {conditions.map(({ id, title, description }) => (
          <label className="condition-option" key={id} htmlFor={`condition-${id}`}>
            <input
              id={`condition-${id}`}
              type="radio"
              name="condition"
              required
              value={id}
              checked={selected === id}
              aria-labelledby={`condition-label-${id}`}
              aria-describedby={`condition-description-${id}${issue ? " condition-error" : ""}`}
              onChange={() => onChange(id)}
            />
            <span className="condition-title" id={`condition-label-${id}`}>{title}</span>
            <span className="condition-description" id={`condition-description-${id}`}>
              {description}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function DraftCompanyPicker({ options, selectedId, onChange }: {
  options: CompanyCandidate[];
  selectedId?: string;
  onChange: (id?: string) => void;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const selected = options.find(({ id }) => id === selectedId);
  const sameName = selected && options.some(({ id, name }) => id !== selected.id && name === selected.name);

  function choose(id?: string) {
    onChange(id);
    if (disclosure.current) {
      disclosure.current.open = false;
      disclosure.current.querySelector("summary")?.focus();
    }
  }

  return (
    <details className="draft-company" ref={disclosure}>
      <summary>
        <span>선택한 회사 · <strong>{selected?.name ?? "없음"}</strong>
          {sameName && selected.detail && <small>{selected.detail}</small>}
        </span>
        <span className="secondary-button">변경</span>
      </summary>
      <div className="form-actions" role="group" aria-label="회사 선택">
        {options.map(({ id, name, detail }) => (
          <button key={id} className="secondary-button" type="button" aria-pressed={id === selectedId}
            onClick={() => choose(id)}>
            <span>{name}</span>{detail && <small>{detail}</small>}
          </button>
        ))}
        <button className="secondary-button" type="button" aria-pressed={!selectedId} onClick={() => choose()}>
          회사 선택 없이 진행
        </button>
      </div>
    </details>
  );
}

function DraftStatus({ draft, conditionTitle }: { draft: Draft; conditionTitle?: string }) {
  const mainLength = draft.posting.trim().length;
  const otherLength = draft.comparison.trim().length;
  const items = [
    { label: "기준 공고", detail: mainLength ? `입력 · ${numberFormat.format(mainLength)}자` : "" },
    { label: "비교 공고", detail: otherLength ? `입력 · ${numberFormat.format(otherLength)}자` : "" },
    { label: "확인할 조건", detail: conditionTitle },
  ];

  return (
    <section className="draft-status" aria-labelledby="draft-title">
      <h2 id="draft-title">입력 요약</h2>
      <dl>
        {items.map(({ label, detail }) => (
          <div className="status-row" key={label} data-ready={Boolean(detail)}>
            <dt>{label}</dt>
            <dd>{detail || (label === "비교 공고" ? "선택 입력" : "미입력")}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function PostingWorkspace({ imageInput = true }: { imageInput?: boolean } = {}) {
  const form = useRef<HTMLFormElement>(null);
  const [editorVersion, setEditorVersion] = useState(0);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [companyOptions, setCompanyOptions] = useState<CompanyCandidate[]>([]);
  const [imageSources, setImageSources] = useState<Partial<Record<TextField, boolean>>>({});
  const [issues, setIssues] = useState<Issues>({});
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [judging, setJudging] = useState(false);
  const inFlight = useRef(false);
  const [retryAt, setRetryAt] = useState(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setTimeout(() => setRetryAt(0), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);
  const retryNotice = retryAt ? `요청 한도에 도달했어요. ${new Date(retryAt).toLocaleTimeString("ko-KR")}부터 다시 시도할 수 있어요.` : undefined;
  const [judged, setJudged] = useState<Judged | null>(null);
  // 현재 공고에서 확인한 결과만 보관한다. 회사 선택 전후는 공식 자료가 다르므로 따로 저장한다.
  const [resultCache, setResultCache] = useState(() => new Map<string, Judged>());
  // 결과 화면에서 회사를 골라 다시 받지 못했을 때의 안내. 결과 화면은 지우지 않고 그 안에 보여 준다.
  const [resultIssue, setResultIssue] = useState<string>();
  const [scenario, setScenario] = useState<(typeof demoScenarios)[number] | null>(demoScenarios[0]);
  // 판정을 기다리는 동안 입력이나 화면이 바뀌면, 늦게 온 답은 지금 화면의 것이 아니므로 버린다.
  const [pending] = useState(createLatestOnly);

  /** 기다리던 판정을 버린다. 입력이나 화면이 바뀔 때마다 부른다. */
  function dropPending() {
    pending.cancel();
  }

  const conditionTitle = conditions.find((option) => option.id === draft.condition)?.title;
  const example = examples.find((item) => item.id === scenario?.exampleId);
  const currentExample = examples.find((example) =>
    example.posting === draft.posting && (example.comparison ?? "") === draft.comparison
  );
  const draftScenario = demoScenarios.find((item) =>
    item.exampleId === currentExample?.id && item.condition === draft.condition
  );
  const sample = postingSamples.find((item) => item.posting === draft.posting);
  function updateText(field: TextField, value: string, append = false) {
    dropPending();
    setCompanyOptions([]);
    if (append || !value.trim()) setImageSources((sources) => ({ ...sources, [field]: append }));
    setDraft((current) => ({
      ...current,
      [field]: append && current[field].trim() ? current[field] + "\n\n" + value : value,
      companyId: undefined,
    }));
    setIssues((current) => ({
      ...current,
      submit: undefined,
      posting: field === "posting" && value.trim() ? undefined : current.posting,
    }));
  }

  function loadExample(example: Example) {
    dropPending();
    setImageSources({});
    setEditorVersion((version) => version + 1);
    const comparison = example.comparison ?? "";
    const samePosting = draft.posting === example.posting && draft.comparison === comparison;
    if (!samePosting) setCompanyOptions([]);
    setDraft((current) => ({
      posting: example.posting, comparison, condition: example.condition,
      companyId: samePosting ? current.companyId : undefined,
    }));
    setComparisonOpen(Boolean(example.comparison));
    setIssues({});
    focusAfterRender("posting");
  }

  function reviewPendingImage() {
    const thumbnail = form.current?.querySelector<HTMLButtonElement>("[data-pending-scan]");
    if (!thumbnail) return false;
    if (thumbnail.closest(".optional-posting")?.hasAttribute("hidden")) setComparisonOpen(true);
    requestAnimationFrame(() => {
      if (!form.current?.hidden && thumbnail.isConnected) thumbnail.click();
    });
    return true;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reviewPendingImage()) return;
    const posting = draft.posting.trim() ? undefined : "기준 공고를 붙여넣어 주세요";
    const condition = draft.condition ? undefined : "확인할 조건을 하나 선택해 주세요";

    if (posting || condition) {
      setIssues({ posting, condition });
      focusAfterRender(posting ? "posting" : "condition-entry");
      return;
    }
    setIssues({});
    if (draftScenario) {
      openDemo(draftScenario);
      return;
    }
    if (draft.condition) void judge({ ...draft, condition: draft.condition });
  }

  function closeEditorDialogs() {
    form.current?.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((dialog) => dialog.close());
  }

  function showResult(next: Judged) {
    const company = next.notes.company;
    if (company.status === "matched") {
      // 선택 후 응답에는 고른 회사만 온다. 입력에서도 바꿀 수 있게 직전의 후보를 함께 보관한다.
      const previous = judged?.notes.company;
      const options = previous?.status === "candidates" ? previous.candidates : companyOptions;
      setCompanyOptions(options.some(({ id }) => id === company.id) ? options : [company]);
    } else if (companyOptions.length > 0) {
      setCompanyOptions(company.status === "candidates" ? company.candidates : []);
    }
    closeEditorDialogs();
    setJudged(next);
    setDraft(next.input);
    setResultIssue(undefined);
    focusAfterRender("result-title");
  }

  /**
   * 서버에 판정을 요청한다. 받은 판정은 결과 화면에 보여 준다.
   * 실패 안내는 입력 화면에서 불렀으면 단추 위에, 결과 화면에서 불렀으면(회사 고르기) 결과 화면 안에 보여 준다.
   */
  async function judge(input: JudgeDraft, from: "form" | "result" = "form") {
    if (inFlight.current) return;
    const cacheKey = input.condition + ":" + (input.companyId ?? "");
    if (from === "result") {
      const previous = resultCache.get(cacheKey);
      if (previous) {
        showResult(previous);
        return;
      }
    }
    if (retryAt > Date.now()) return;
    inFlight.current = true;
    const ticket = pending.start();
    setJudging(true);
    setResultIssue(undefined);
    const outcome = await requestJudgement(input);
    inFlight.current = false;
    setJudging(false);
    if (!outcome.ok && outcome.retryAfterMs) {
      setRetryAt(Date.now() + outcome.retryAfterMs);
      return;
    }
    // 기다리는 동안 입력이나 화면이 바뀌었으면 이 답(판정이든 실패 안내든)을 쓰지 않는다.
    if (!pending.isCurrent(ticket)) return;
    if (from === "result") {
      // 다시 받지 못했으면(요청 실패, AI가 공고를 읽지 못함) 이미 보여 준 판정을 지우지 않는다.
      const issue = rejudgeIssue(outcome);
      if (issue !== undefined) {
        setResultIssue(issue);
        return;
      }
    }
    if (!outcome.ok) {
      setIssues({ submit: outcome.message });
      return;
    }

    const next = { ...outcome, input };
    setResultCache((cached) => {
      const results = from === "form" ? new Map<string, Judged>() : new Map(cached);
      if (!outcome.notes.aiFailed) results.set(cacheKey, next);
      return results;
    });
    showResult(next);
  }

  function chooseCompany(companyId: string | undefined) {
    if (judged) void judge({ ...judged.input, companyId }, "result");
  }

  function openDemo(next: (typeof demoScenarios)[number]) {
    closeEditorDialogs();
    dropPending();
    setScenario(next);
    focusAfterRender("demo-title");
  }

  function returnToForm() {
    // 진행 중인 요청만 취소한다. 입력에는 마지막으로 표시한 판정의 회사 선택이 남는다.
    dropPending();
    setScenario(null);
    setJudged(null);
    setResultCache(new Map());
    setResultIssue(undefined);
    focusAfterRender("posting");
  }

  const result = scenario ?? judged?.verdict;
  const showingResult = Boolean(result);
  const postingTitle = example?.posting.split("\n")[0] ?? sample?.title ?? "내가 입력한 공고";
  const availableConditions = scenario
    ? conditions.filter((item) => demoScenarios.some((demo) => demo.exampleId === scenario.exampleId && demo.condition === item.id))
    : conditions;

  function selectCondition(condition: Condition) {
    if (scenario) {
      const next = demoScenarios.find((item) => item.exampleId === scenario.exampleId && item.condition === condition);
      if (next) setScenario(next);
    } else if (judged && condition !== judged.input.condition) {
      void judge({ ...judged.input, condition }, "result");
    }
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="page-width header-content">
          <div className="wordmark">
            {/* A document navigation also resets the in-memory posting when already at /. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="wordmark-home" aria-label="공고대로 홈">
              <span className="brand-mark" aria-hidden="true"><span /></span>
              공고대로
            </a>
            <span className="brand-context">{showingResult ? "공고 한눈에" : "공고 입력"}</span>
          </div>
          <nav className="header-actions" aria-label="공고 탐색">
            {scenario && <label className="example-select">연습용 공고
              <select aria-label="연습용 공고 선택" value={scenario.exampleId} onChange={(event) => {
                const next = demoScenarios.find((item) => item.exampleId === event.target.value);
                if (next) openDemo(next);
              }}>
                {examples.map((item) => <option key={item.id} value={item.id}>{item.posting.split("\n")[0]}</option>)}
              </select>
            </label>}
            {showingResult
              ? <button className="header-action" type="button" onClick={returnToForm}>{judged ? "입력 화면으로" : "내 공고 입력"}</button>
              : <button className="header-action" type="button" onClick={() => openDemo(demoScenarios[0])}>예시 결과 보기</button>}
          </nav>
        </div>
      </header>

      <main className="page-width main-content">
        <div className="page-intro">
          <div>
            {showingResult && <p className="posting-caption">{postingTitle}</p>}
            <h1 id={scenario ? "demo-title" : judged ? "result-title" : undefined}
              tabIndex={showingResult ? -1 : undefined}>
              {showingResult ? "공고 한눈에" : "채용공고 확인"}
            </h1>
            {!showingResult && <p>{imageInput ? "공고 글을 붙여넣거나 이미지를 첨부하고" : "공고 글을 붙여넣고"}, 확인할 조건을 하나 골라 주세요</p>}
          </div>
          {result && (
            <ResultConditions selected={result.condition} availableConditions={availableConditions}
              judging={!scenario && judging}
              disabledFor={(condition) => !scenario && (judging ||
                (Boolean(retryAt) && !resultCache.has(condition + ":" + (judged?.input.companyId ?? ""))))}
              onSelect={selectCondition} />
          )}
        </div>

        <div className="workspace">
          {scenario ? (
            <section className="demo-results" aria-labelledby="demo-title">
              <DemoResults key={scenario.exampleId + scenario.condition} verdict={scenario} />
              <CompanySheet key={scenario.exampleId} verdict={scenario} title={postingTitle} postingDateLabel="예시 공고 기준일" practice />
            </section>
          ) : judged ? (
            <JudgeResult
              key={judged.input.posting + "\u0000" + judged.input.comparison}
                posting={[judged.input.posting, judged.input.comparison].filter(Boolean).join("\n")}
              fromImage={Boolean(imageSources.posting || imageSources.comparison)}
              verdict={judged.verdict}
              notes={judged.notes}
              sample={sample}
              onChooseCompany={chooseCompany}
              busy={judging || Boolean(retryAt)}
              error={retryNotice ?? resultIssue}
            />
          ) : null}
          <form ref={form} className="posting-form" method="post" hidden={showingResult} noValidate onSubmit={submit}>
            <PostingEditor
              imageInput={imageInput}
              key={editorVersion}
              draft={draft}
              expanded={comparisonOpen}
              canLoadExample={Boolean(currentExample || (sample && !draft.comparison.trim())) || (!draft.posting.trim() && !draft.comparison.trim())}
              onToggle={() => setComparisonOpen(!comparisonOpen)}
              onChange={updateText}
              onLoad={loadExample}
              onScan={dropPending}
              issue={issues.posting}
            />
            <ConditionPicker selected={draft.condition} issue={issues.condition} onChange={(condition) => {
              dropPending();
              setDraft((current) => ({ ...current, condition }));
              setIssues((current) => ({ ...current, condition: undefined, submit: undefined }));
            }} />
            {companyOptions.length > 0 && (
              <DraftCompanyPicker options={companyOptions} selectedId={draft.companyId} onChange={(companyId) => {
                dropPending();
                setDraft((current) => ({ ...current, companyId }));
                setIssues((current) => ({ ...current, submit: undefined }));
              }} />
            )}
            {(retryNotice || issues.submit) && <p className="field-error" role="alert">{retryNotice ?? issues.submit}</p>}
            <div className="form-actions">
              <button type="submit" className="primary-button" disabled={!draftScenario && (judging || Boolean(retryAt))} aria-busy={judging}>
                {draftScenario ? "예시 판정 보기"
                  : judging ? "판정하는 중…" : "판정 보기"}
              </button>
            </div>
          </form>

          {!showingResult && (
            <div className="side-column">
              <DraftStatus draft={draft} conditionTitle={conditionTitle} />
              <aside className="posting-guide" aria-labelledby="posting-guide-title">
                <h2 id="posting-guide-title">공고 넣는 법</h2>
                <p>회사명과 직무명이 있는 부분도 함께 넣어 주세요</p>
                <p>비교 공고는 같은 회사의 같은 채용 건을 넣어 주세요</p>
              </aside>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
