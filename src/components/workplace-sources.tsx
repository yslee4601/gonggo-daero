"use client";

import { useEffect, useId, useState } from "react";
import type { Evidence } from "@/types";
import type { OfficialWorkplaces } from "@/lib/company/official-workplaces";
import { comparePostedArea, employerNames, legalName, postedArea, recruitingCompanies, recruitmentDomains, roadAddress, sameBuilding, validEmployerName, workplaceBlocks } from "@/lib/company/workplace-address";

export function WorkplaceSources({ posting, evidence }: { posting: string; evidence: Evidence[] }) {
  const id = useId();
  const tableNames = recruitingCompanies(posting);
  const names = tableNames.length ? tableNames : employerNames(posting);
  const domains = recruitmentDomains(posting).join(",");
  const accepts = (address: string) => roadAddress(address) || postedArea(address);
  const addresses = [...new Set([...evidence.filter((e) => e.kind === "posting").map((e) =>
    e.text.replace(/^\s*(?:\[근무지\]|근무(?:지(?:주소|역)?|장소)\s*[:：])\s*/, "")).filter(accepts),
    ...workplaceBlocks(posting, accepts).flat()])];
  if (!addresses.length) return null;
  const uniqueEmployer = names.length === 1 && !/고객사|파견|도급|협력사|채용대행|계열사/.test(posting);
  const initial = tableNames.length ? tableNames : [uniqueEmployer ? names[0] : ""];
  return <section className="demo-surface workplace-sources" aria-labelledby={id}>
    <h2 id={id}>공식 주소 대조</h2>
    <p>회사별로 조회한 공식 주소와 공고에 적힌 근무지를 비교해요. 실제 배치 장소는 채용 담당자에게 확인해 주세요.</p>
    {[...new Set(initial)].map((name) => <CompanyLookup key={name + posting} initialName={name} names={names}
      addresses={addresses} domains={domains} />)}
  </section>;
}

function CompanyLookup({ initialName, names, addresses, domains }: {
  initialName: string; names: string[]; addresses: string[]; domains: string;
}) {
  const id = useId();
  const [employer, setEmployer] = useState(initialName);
  const [input, setInput] = useState(employer);
  const [editing, setEditing] = useState(!employer);
  const [retry, setRetry] = useState(0);
  const [outcome, setOutcome] = useState<{ employer: string; retry: number; result?: OfficialWorkplaces }>();
  useEffect(() => {
    if (!employer || editing) return;
    const controller = new AbortController();
    const url = "/api/workplace-sources?name=" + encodeURIComponent(employer) + (domains ? "&domains=" + encodeURIComponent(domains) : "");
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("lookup failed");
        const result: OfficialWorkplaces = await response.json();
        if (result.name !== employer || !Array.isArray(result.sources)) throw new Error("invalid response");
        if (!controller.signal.aborted) setOutcome({ employer, retry, result });
      }).catch(() => {
        if (!controller.signal.aborted) setOutcome({ employer, retry });
      });
    return () => controller.abort();
  }, [employer, retry, editing, domains]);
  const current = outcome?.employer === employer && outcome.retry === retry ? outcome : undefined;
  const result = current?.result;
  function choose(name: string) {
    const term = legalName(name);
    if (!validEmployerName(term)) return;
    setEmployer(term); setInput(term); setEditing(false);
  }
  return <div className="workplace-lookup">
    {editing ? <form onSubmit={(event) => { event.preventDefault(); choose(input); }}>
      <label htmlFor={id + "-name"}>어느 회사의 채용공고인가요?</label>
      {names.length > 0 && <div className="form-actions">{names.map((name) =>
        <button className="secondary-button" type="button" key={name} onClick={() => choose(name)}>{name}</button>)}</div>}
      <div className="workplace-search"><input id={id + "-name"} value={input} maxLength={50} placeholder="공고에 적힌 회사명"
        onChange={(event) => setInput(event.target.value)} />
        <button className="secondary-button" type="submit" disabled={!validEmployerName(legalName(input))}>주소 조회</button></div>
    </form> : <>
      <div className="workplace-company"><strong>{employer}</strong>
        <button className="text-action" type="button" onClick={() => setEditing(true)}>회사 변경</button></div>
      <div aria-live="polite">
        {!current ? <p>공식 자료를 조회하고 있어요.</p> : !result ? <p>지금은 공식 자료를 조회할 수 없어요.</p>
          : result.dart === "ambiguous" ? <><p>같은 이름의 법인을 구분하기 어려워요. 공고에 적힌 법인을 확인해 주세요.</p>
            {result.candidates?.map((item, index) => <p key={item.url}><a href={item.url} target="_blank" rel="noreferrer">{item.address || `${item.name} 후보 ${index + 1}`} · DART 기업개황</a></p>)}</>
          : !result.sources.length ? <p>{result.dart === "none" && result.factoriesAvailable
            ? "이 회사명으로 대조할 주소를 찾지 못했어요. 회사 변경에서 공고에 적힌 법인명을 확인해 주세요."
            : "지금 받은 자료에 이 회사의 주소가 없어 대조하지 못했어요."}</p>
          : <><ul>{addresses.map((address) => {
            const area = postedArea(address);
            if (area) return <li key={address}><strong>{address}</strong>{result.sources.map((item) =>
              <p key={item.url + item.address}>{comparePostedArea(area, item.address)} · {item.address} · <a href={item.url}
                target="_blank" rel="noreferrer">{item.label}</a> · {item.dateLabel} {item.date}</p>)}</li>;
            const matches = result.sources.filter((item) => sameBuilding(address, item.address));
            return <li key={address}><strong>{address}</strong>
              {matches.length ? matches.map((item) => <p key={item.url + item.address}>
                회사명·도로명·건물번호 일치 · <a href={item.url} target="_blank" rel="noreferrer">{item.label}</a>
                {" · "}{item.dateLabel} {item.date}</p>)
                : <p>조회된 자료에서 같은 건물 주소를 확인하지 못했어요.</p>}</li>;
          })}</ul>
          {result.sources.some((item) => item.dateLabel === "자료 기준일" && addresses.some((address) => postedArea(address) || sameBuilding(address, item.address))) &&
            <p>공단 자료에는 사업자번호가 없어 같은 이름의 다른 법인인지 구분하기 어려워요.</p>}</>}
        {result?.matchedDomain && <p>공고와 DART에 같은 홈페이지 도메인({result.matchedDomain})이 있어 법인을 구분했어요.</p>}
        {result?.dart === "unavailable" && <p>DART 본점 주소를 일시적으로 조회하지 못했어요.</p>}
        {result && !result.factoriesAvailable && <p>공단의 등록공장 자료를 일시적으로 읽지 못했어요.</p>}
        {current && (!result || result.dart === "unavailable" || !result.factoriesAvailable) &&
          <button type="button" className="text-action" onClick={() => setRetry(retry + 1)}>다시 조회</button>}
      </div>
    </>}
  </div>;
}
