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
async function dartProfile(name: string, today: string, fetcher: typeof fetch): Promise<Pick<OfficialWorkplaces, "dart" | "sources">> {
  const signal = AbortSignal.timeout(6500);
  const search = new URL("https://dart.fss.or.kr/dsae001/search.ax");
  search.searchParams.set("textCrpNm", name);
  search.searchParams.set("maxResults", "100");
  const list = await readDart(search, fetcher, signal);
  const codes = new Set<string>();
  for (const anchor of elements(list, "a")) {
    const href = anchor.attrs.find((attr) => attr.name === "href")?.value;
    const code = /^javascript:select\('(\d{8})'\);?$/.exec(href ?? "")?.[1];
    if (code && legalName(content(anchor)) === name) codes.add(code);
  }
  if (!elements(list, "table").length) throw new Error("DART search format changed");
  const pagination = elements(list, "div").find((el) => el.attrs.some((a) => a.name === "class" && a.value === "pageInfo"));
  if (codes.size > 1 || (pagination && /\[1\/(?:[2-9]|\d{2,})\]/.test(content(pagination)))) {
    return { dart: "ambiguous", sources: [] };
  }
  if (!codes.size) return { dart: "none", sources: [] };
  const [code] = codes;
  const profile = new URL("https://dart.fss.or.kr/dsae001/select.ax");
  profile.searchParams.set("selectKey", code);
  const page = await readDart(profile, fetcher, signal);
  const table = elements(page, "table").find((t) => t.attrs.some((a) => a.name === "id" && a.value === "corpDetailTable"));
  if (!table) throw new Error("DART profile format changed");
  const fields = new Map(elements(table, "tr").flatMap((row): [string,string][] => {
    const [key] = elements(row, "th");
    const [value] = elements(row, "td");
    return key && value ? [[content(key), content(value)]] : [];
  }));
  if (legalName(fields.get("공시회사명") ?? "") !== name) return { dart: "ambiguous", sources: [] };
  const address = fields.get("주소");
  if (!address) return { dart: "none", sources: [] };
  return { dart: "found", sources: [{ label: "금융감독원 DART 기업개황 · 본점", address, url: profile.href, date: today, dateLabel: "조회일" }] };
}

export async function lookupOfficialWorkplaces(name: string, today: string, fetcher: typeof fetch = fetch): Promise<OfficialWorkplaces> {
  const [dart, factory] = await Promise.allSettled([dartProfile(name, today, fetcher), factories()]);
  const profile = dart.status === "fulfilled" ? dart.value : { dart: "unavailable" as const, sources: [] };
  const addresses = factory.status === "fulfilled" && profile.dart !== "ambiguous" ? factory.value.get(name) ?? [] : [];
  return {
    name, ...profile, factoriesAvailable: factory.status === "fulfilled",
    sources: [...profile.sources, ...[...new Set(addresses)].map((address) => ({
      label: "한국산업단지공단 · 등록공장", address, url: "https://www.data.go.kr/data/15105482/fileData.do",
      date: "2025-12-31", dateLabel: "자료 기준일" as const,
    }))],
  };
}
