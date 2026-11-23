"use client";

import type { CompanyCandidate, CompanyNote, JudgeNotes } from "@/lib/judge-api";
import type { Condition, Verdict } from "@/types";
import { DemoResults } from "./demo-results";
import { CompanySheet } from "./company-sheet";
import { WorkplaceSources } from "./workplace-sources";
import { roadAddress } from "@/lib/company/workplace-address";
import type { PostingSample } from "../../data/samples/postings";

/** 현재 공식 자료를 판정에 쓰는 조건에만 회사 선택을 제공한다. */
const USES_COMPANY_FACTS: Record<Condition, boolean> = {
  entry: false,
  location: true,
  employment: false,
  pay: false,
};

/**
 * 판정 결과에 회사 이야기(대조한 회사, 고를 후보)를 보여 줄지.
 * 회사 사실을 쓰는 조건이고, AI가 공고를 읽었고, 글이 너무 길지 않을 때만 보여 준다.
 */
function showsCompany(notes: JudgeNotes, condition: Condition): boolean {
  return USES_COMPANY_FACTS[condition] && !notes.aiFailed && !notes.tooLong;
}

/**
 * 어느 회사의 공식 자료를 찾았는지 알리는 글. 잘못 찾은 회사가 눈에 띄게 한다.
 * '썼어요'라고 적지 않는다. 회사를 찾았어도 공고에 근무지 문장이 없으면 공식 자료와 대조하지 못한다.
 * 고를 후보가 있으면 글 대신 회사 고르기 묶음(CompanyChoice)에서 알린다.
 */
function describeCompany(company: CompanyNote): string | undefined {
  if (company.status === "matched") return `고른 회사 '${company.name}'의 공식 자료를 찾았어요.`;
  if (company.status === "candidates") return undefined;
  return "이 회사의 공식 주소는 공고대로에 미리 등록되어 있지 않아요.";
}

/**
 * 판정과 함께 알릴 글을 만든다.
 * AI가 한 일과 코드가 한 일을 나눠 적고(기준 문서 5장), 가린 연락처와 쓰지 않은 문장 수를 알린다.
 * 회사 사실을 쓰는 조건이면 어느 회사의 공식 자료와 대조했는지도 적는다.
 */
export function describeNotes(notes: JudgeNotes, condition: Condition): string[] {
  // 글이 너무 길면 AI에 보내지 않았다. 알릴 것은 판정 이유에 이미 적혀 있다.
  if (notes.tooLong) return [];

  const lines: string[] = [];
  if (!notes.aiFailed) {
    lines.push(
      "공고에서 문장을 찾는 일은 AI가 했어요. 찾은 문장이 공고에 그대로 있는지 확인하고 판정한 것은 정해진 규칙(코드)이에요.",
    );
    const company = showsCompany(notes, condition) ? describeCompany(notes.company) : undefined;
    if (company) lines.push(company);
  }

  const { phone, email, name } = notes.masked;
  const masked = [
    phone > 0 ? `전화번호 ${phone}개` : "",
    email > 0 ? `이메일 ${email}개` : "",
    name > 0 ? `담당자 이름 ${name}개` : "",
  ].filter(Boolean);
  if (masked.length > 0) lines.push(`AI에 보내기 전에 ${masked.join(", ")}를 가렸어요.`);

  if (notes.discarded > 0) {
    lines.push(
      `AI가 찾은 문장 가운데 ${notes.discarded}개는 공고에 그대로 있지 않거나 값이 맞지 않아 쓰지 않았어요.`,
    );
  }
  return lines;
}

type ChooseCompany = (companyId: string | undefined) => void;

/**
 * 공고 글에서 찾은 회사 이름을 후보로 보여 주고, 사용자가 하나를 고르게 한다.
 * 고르기 전의 판정은 공식 자료 없이 낸 것이다. onChoose가 없으면 단추 없이 이름만 보여 준다.
 */
function CompanyChoice({
  candidates, onChoose, busy,
}: {
  candidates: CompanyCandidate[];
  onChoose?: ChooseCompany;
  busy: boolean;
}) {
  return (
    <section className="demo-surface company-choice" aria-labelledby="company-choice-title">
      <h2 id="company-choice-title">어느 회사의 채용공고인가요?</h2>
      <p>
        공고 글에 아래 회사 이름이 보여요. 맞는 회사를 고르면 그 회사의 공식 자료와 대조해요. 지금 판정은
        공식 자료 없이 낸 것이에요.
      </p>
      {onChoose ? (
        <div className="form-actions">
          {candidates.map((candidate) => (
            <button
              type="button"
              className="secondary-button"
              key={candidate.id}
              disabled={busy}
              aria-busy={busy}
              onClick={() => onChoose(candidate.id)}
            >
              {candidate.name}{candidate.detail && <small>{candidate.detail}</small>}
            </button>
          ))}
        </div>
      ) : (
        <ul>
          {candidates.map((candidate) => <li key={candidate.id}>{candidate.name}</li>)}
        </ul>
      )}
      <p className="review-note">이 가운데 없으면 고르지 않아도 돼요.</p>
    </section>
  );
}

/**
 * 실제 공고의 판정 결과. 판정 카드(U2)를 그대로 쓰고, 그 아래에 회사 고르기와 알릴 글을 붙인다.
 * onChooseCompany: 회사를 고르면 그 id로, '회사 다시 고르기'면 undefined로 부른다.
 * busy: 판정을 다시 받는 중이면 회사 단추를 잠근다.
 * error: 다시 받지 못했을 때의 안내.
 */
export function JudgeResult({
  verdict, notes, sample, onChooseCompany, busy = false, error, fromImage = false, posting = "",
}: {
  verdict: Verdict;
  posting?: string;
  notes: JudgeNotes;
  sample?: PostingSample;
  onChooseCompany?: ChooseCompany;
  busy?: boolean;
  error?: string;
  fromImage?: boolean;
}) {
  const lines = describeNotes(notes, verdict.condition);
  const company = showsCompany(notes, verdict.condition) ? notes.company : undefined;
  // '회사 다시 고르기' 단추는 고른 회사 줄 바로 뒤에 붙인다.
  const chosenLine = company?.status === "matched" && onChooseCompany ? describeCompany(company) : undefined;
  const lookup = Boolean(posting) && verdict.condition === "location" && company?.status !== "matched" && !notes.aiFailed && !notes.tooLong;
  const hasLookupAddress = lookup && verdict.evidence.some((item) => item.kind === "posting" && roadAddress(item.text));
  const shown = hasLookupAddress && verdict.headline?.endsWith(" · 공식 주소와는 대조하지 못했어요")
    ? { ...verdict, headline: verdict.headline.split(" · ")[0],
      reason: "공고에서 읽은 근무지예요. 공식 자료와 같은 건물인지는 도로명과 건물번호로 확인해요." } : verdict;

  return (
    <section className="demo-results" aria-labelledby="result-title">
      {fromImage && <p className="review-note">이 공고를 입력할 때 이미지에서 읽은 글을 사용했어요. 급여·경력 숫자는 원본 이미지와 대조해 주세요.</p>}
      <DemoResults verdict={shown} postingDateLabel="판정일"
        statusLabel={hasLookupAddress && shown.code === "NO_EVIDENCE" ? "④ 직무의 배치 장소 미확인" : undefined} />
      {lookup && <WorkplaceSources posting={posting} evidence={verdict.evidence} />}
      {notes.aiFailed && <p className="review-note" role="status">AI가 공고를 읽지 못했어요. 입력 화면으로 돌아가면 작성한 글을 그대로 다시 보낼 수 있어요.</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      {company?.status === "candidates" && (
        <CompanyChoice candidates={company.candidates} onChoose={onChooseCompany} busy={busy} />
      )}
      {lines.length > 0 && (
        <div className="review-note">
          {lines.map((line) => (
            <p key={line}>
              {line}
              {line === chosenLine && onChooseCompany && (
                <>
                  {" "}
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    aria-busy={busy}
                    onClick={() => onChooseCompany(undefined)}
                  >
                    회사 다시 고르기
                  </button>
                </>
              )}
            </p>
          ))}
        </div>
      )}
      {!notes.aiFailed && !notes.tooLong && <CompanySheet verdict={shown}
        source={sample} title={company?.status === "matched" ? company.name : sample?.title ?? "현재 공고 요약"} />}
    </section>
  );
}
