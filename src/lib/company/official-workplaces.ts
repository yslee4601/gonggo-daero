import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { legalName } from "./workplace-address";

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;
export type DartStatus = "found" | "none" | "ambiguous" | "unavailable";
export interface OfficialWorkplaces {
  name: string;
  dart: DartStatus;
  factoriesAvailable: boolean;
  matchedDomain?: string;
  candidates?: { name: string; address?: string; url: string }[];
  sources: { label: string; address: string; url: string; date: string; dateLabel: "자료 기준일" | "조회일" }[];
}

// A failed read can be retried. The immutable snapshot is shared within each server instance.
let factoryIndex: Promise<Map<string, string[]>> | undefined;
function factories() {
  factoryIndex ??= readFile(join(process.cwd(), "data/official/kicox-20251231.tsv.gz")).then((buffer) => {
    const index = new Map<string, string[]>();
    for (const row of gunzipSync(buffer).toString("utf8").trimEnd().split("\n")) {
      const [raw, address] = row.split("\t");
      const name = legalName(raw);
      const existing = index.get(name);
      if (existing) existing.push(address);
      else index.set(name, [address]);
    }
    return index;
  }).catch((error: unknown) => { factoryIndex = undefined; throw error; });
  return factoryIndex;
}

function elements(node: Node, tag: string): Element[] {
  if (!("childNodes" in node)) return [];
  return node.childNodes.flatMap((child) =>
    "tagName" in child && child.tagName === tag ? [child] : elements(child, tag));
}
function content(node: Node): string {
  if ("value" in node) return node.value;
  return "childNodes" in node ? node.childNodes.map(content).join("").trim() : "";
}
async function readDart(url: URL, fetcher: typeof fetch, signal: AbortSignal) {
  const response = await fetcher(url, { signal, redirect: "error", cache: "no-store" });
  if (!response.ok) throw new Error("DART lookup failed");
  return parseFragment(await response.text());
}
type Profile = { name: string; address: string; url: string; homepage: string };
type DartResult = Pick<OfficialWorkplaces, "dart" | "sources" | "candidates" | "matchedDomain">;
const profileUrl = (code: string) => "https://dart.fss.or.kr/dsae001/select.ax?selectKey=" + code;

async function readCompanyProfile(code: string, fetcher: typeof fetch, signal: AbortSignal): Promise<Profile> {
  const url = profileUrl(code);
  const page = await readDart(new URL(url), fetcher, signal);
  const table = elements(page, "table").find((t) => t.attrs.some((a) => a.name === "id" && a.value === "corpDetailTable"));
  if (!table) throw new Error("DART profile format changed");
  const fields = new Map(elements(table, "tr").flatMap((row): [string,string][] => {
    const [key] = elements(row, "th");
    const [value] = elements(row, "td");
    return key && value ? [[content(key), content(value)]] : [];
  }));
  let homepage = "";
  const website = fields.get("홈페이지")?.trim();
  if (website) {
    try { homepage = new URL(/^https?:\/\//i.test(website) ? website : "https://" + website).hostname.toLowerCase().replace(/^www\./, ""); }
    catch { /* DART 홈페이지가 비어 있거나 URL이 아닌 값이면 식별에 쓰지 않는다. */ }
  }
  return { name: legalName(fields.get("공시회사명") ?? ""), address: fields.get("주소") ?? "", url, homepage };
}

async function dartProfile(name: string, today: string, fetcher: typeof fetch, domains: string[]): Promise<DartResult> {
  const signal = AbortSignal.timeout(9000);
  async function searchPage(number: number) {
    const url = new URL("https://dart.fss.or.kr/dsae001/search.ax");
    url.searchParams.set("textCrpNm", name);
    url.searchParams.set("maxResults", "100");
    url.searchParams.set("currentPage", String(number));
    const list = await readDart(url, fetcher, signal);
    if (!elements(list, "table").length) throw new Error("DART search format changed");
    const info = elements(list, "div").find((el) => el.attrs.some((a) => a.name === "class" && a.value === "pageInfo"));
    const pagination = info && /\[(\d+)\s*\/\s*(\d+)\]/.exec(content(info));
    if ((number > 1 || info) && (!pagination || Number(pagination[1]) !== number)) throw new Error("DART pagination changed");
    const codes = elements(list, "a").flatMap((anchor) => {
      const href = anchor.attrs.find((attr) => attr.name === "href")?.value;
      const code = /^javascript:select\('(\d{8})'\);?$/.exec(href ?? "")?.[1];
      return code && legalName(content(anchor)) === name ? [code] : [];
    });
    return { codes, pages: pagination ? Number(pagination[2]) : 1 };
  }
  const first = await searchPage(1);
  const candidatesFor = (codes: string[]) => [...new Set(codes)].slice(0, 10).map((code) => ({ name, url: profileUrl(code) }));
  if (first.pages > 6 || (first.pages > 1 && !domains.length))
    return { dart: "ambiguous", sources: [], candidates: candidatesFor(first.codes) };
  const rest = await Promise.all(Array.from({ length: first.pages - 1 }, (_, i) => searchPage(i + 2))).catch(() => undefined);
  if (!rest) return { dart: "unavailable", sources: [], candidates: candidatesFor(first.codes) };
  const codes = [...new Set([first, ...rest].flatMap((page) => page.codes))];
  if (!codes.length) return { dart: "none", sources: [] };
  if (codes.length > 10 || (codes.length > 1 && !domains.length)) return { dart: "ambiguous", sources: [], candidates: candidatesFor(codes) };
  const profiles = await Promise.all(codes.map((code) => readCompanyProfile(code, fetcher, signal))).catch(() => undefined);
  if (!profiles) return { dart: "unavailable", sources: [], ...(codes.length > 1 ? { candidates: candidatesFor(codes) } : {}) };
  const candidates = profiles.map(({ name, address, url }) => ({ name, address, url }));
  // 공고의 근무지는 동명 법인을 선택하는 기준으로 쓰지 않는다.
  const verified = profiles.filter((p) => p.name === name && (codes.length === 1 || domains.includes(p.homepage)));
  if (verified.length !== 1 || profiles.some((p) => p.name !== name)) return { dart: "ambiguous", sources: [], candidates };
  const [match] = verified;
  if (!match.address) return { dart: "none", sources: [], ...(codes.length > 1 ? { matchedDomain: match.homepage } : {}) };
  return { dart: "found", ...(codes.length > 1 ? { matchedDomain: match.homepage } : {}),
    sources: [{ label: "금융감독원 DART 기업개황 · 본점", address: match.address, url: match.url, date: today, dateLabel: "조회일" }] };
}

export async function lookupOfficialWorkplaces(name: string, today: string, fetcher: typeof fetch = fetch, domains: string[] = []): Promise<OfficialWorkplaces> {
  const [dart, factory] = await Promise.allSettled([dartProfile(name, today, fetcher, domains), factories()]);
  const profile: DartResult = dart.status === "fulfilled" ? dart.value : { dart: "unavailable", sources: [] };
  const addresses = !profile.candidates && !profile.matchedDomain && factory.status === "fulfilled" && profile.dart !== "ambiguous" ? factory.value.get(name) ?? [] : [];
  return {
    name, ...profile, factoriesAvailable: factory.status === "fulfilled",
    sources: [...profile.sources, ...[...new Set(addresses)].map((address) => ({
      label: "한국산업단지공단 · 등록공장", address, url: "https://www.data.go.kr/data/15105482/fileData.do",
      date: "2025-12-31", dateLabel: "자료 기준일" as const,
    }))],
  };
}
