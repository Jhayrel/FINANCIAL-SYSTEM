/**
 * What a usual month is made of: "what is in it", "break it down" after "how
 * much is my usual month", or asked in one go. What each kind comes to in a
 * month, over the same full months as that average (`figureAsk.ts`), so the
 * parts add up to it to the centavo.
 *
 * "What is in it" was read of the chart above it, and said the highest and
 * the lowest month a second time (24 December 2026).
 */
import { readFigureAsk, isEverything, usualMonthRows } from "./figureAsk";
import type { Centavos } from "./money";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export const USUAL_LAID_OUT = "break down my usual month";

const MONTH = String.raw`(?:(?:my|a|the)\s+)?(?:usual|average|normal|typical|ordinary)\s+month(?:'s)?(?:\s+(?:spending|budget|expenses?))?`;
const IN_ONE_GO = new RegExp(
  String.raw`^(?:(?:ok(?:ay)?|so|and|please|pls|can\s+you|show\s+me)\s+)*(?:(?:break\s*down|breakdown\s+(?:of|for)|split(?:\s+up)?|lay\s+out|itemi[sz]e)\s+${MONTH}|(?:what(?:'s|\s+is|\s+goes|\s+makes)?|where\s+does)\s+(?:in(?:to|side)?\s+|up\s+)?${MONTH}(?:\s+(?:go|made\s+(?:up\s+)?of|include|consist\s+of|look\s+like))?|what\s+does\s+${MONTH}\s+(?:include|consist\s+of|look\s+like|have)|${MONTH}\s+(?:by|per)\s+(?:kind|category|item|type))$`,
  "i",
);
const OF_IT =
  /^(?:(?:ok(?:ay)?|so|and|but|please|pls|can\s+you|now)\s+)*(?:what(?:'s|\s+is|\s+was)\s+(?:in|inside)\s+(?:it|that|there)|what(?:'s|\s+is)\s+(?:it|that)\s+made\s+(?:up\s+)?of|what\s+does\s+(?:it|that)\s+(?:include|consist\s+of|cover|have)|what\s+makes?\s+(?:it|that)\s+up|break\s+(?:it|that)\s+down|(?:give\s+me\s+)?(?:the|a)?\s*breakdown(?:\s+of\s+(?:it|that))?|where\s+does\s+(?:it|that)\s+(?:all\s+)?go|(?:by|per)\s+(?:kind|category|item|type)|(?:which|what)\s+(?:kinds?|categories|items?))$/i;

const flat = (said: string): string => said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");

/** Whether a message asks what a usual month is made of, by itself or of the answer before it. */
export function asksUsualMonth(said: string, before: string | null, reference: ReferenceLists, asOf: IsoDate): boolean {
  const t = flat(said);
  if (IN_ONE_GO.test(t)) return true;
  if (!before || !OF_IT.test(t)) return false;
  const was = readFigureAsk(before, { reference, asOf });
  return was?.kind === "average" && was.per === "month" && !was.income && was.when === null && isEverything(was.of);
}

/** Each kind's part of it, largest first. The centavos an average drops go to the parts that lost the most. */
export function usualMonthParts(transactions: readonly Transaction[], asOf: IsoDate): { readonly span: string; readonly months: number; readonly each: Centavos; readonly parts: readonly { readonly name: string; readonly each: Centavos; readonly times: number }[] } | null {
  const read = usualMonthRows(transactions, asOf);
  if (!read) return null;
  const by = new Map<string, { sum: Centavos; months: Set<string> }>();
  for (const { t, value } of read.rows) {
    const name = t.type === "Transfer" ? "Transfer fees" : t.item.trim() || t.category;
    const at = by.get(name) ?? { sum: 0, months: new Set<string>() };
    at.sum += value;
    at.months.add(t.date.slice(0, 7));
    by.set(name, at);
  }
  const whole = [...by.values()].reduce((s, v) => s + v.sum, 0);
  const each = Math.round(whole / read.months);
  const parts = [...by].map(([name, v]) => ({ name, each: Math.floor(v.sum / read.months), lost: v.sum % read.months, times: v.months.size }));
  let short = each - parts.reduce((s, p) => s + p.each, 0);
  for (const p of [...parts].sort((a, b) => b.lost - a.lost)) {
    if (short <= 0) break;
    p.each += 1;
    short -= 1;
  }
  return { span: read.span, months: read.months, each, parts: parts.map(({ name, each: e, times }) => ({ name, each: e, times })).sort((a, b) => b.each - a.each || a.name.localeCompare(b.name)) };
}

const SHOWN = 10;

export function usualMonthWords(transactions: readonly Transaction[], asOf: IsoDate, money: (c: Centavos) => string): string {
  const read = usualMonthParts(transactions, asOf);
  if (!read || read.each === 0) return "No full month is on record yet, so there is no usual month to lay out. Ask again once one has ended.";
  const { parts, each, months, span } = read;
  const share = (v: Centavos): string => {
    const x = (v * 100) / each;
    return x > 0 && x < 1 ? "under 1%" : `${Math.round(x)}%`;
  };
  const shown = parts.length > SHOWN + 1 ? parts.slice(0, SHOWN) : parts;
  const rest = parts.slice(shown.length);
  const top = parts.slice(0, 3);
  const topSum = top.reduce((s, p) => s + p.each, 0);
  const lines = [
    `**A usual month comes to ${money(each)}**, over ${span}${months > 1 ? ` (${months} full months)` : ""}.${parts.length > 3 ? ` ${top[0]!.name}, ${top[1]!.name} and ${top[2]!.name} are ${share(topSum)} of it.` : ""}`,
    "",
    "| Kind | A month | Share |",
    "|---|---:|---:|",
    ...shown.map((p) => `| ${p.name} | ${money(p.each)} | ${share(p.each)} |`),
    ...(rest.length > 0 ? [`| ${rest.length} smaller ones | ${money(rest.reduce((s, p) => s + p.each, 0))} | ${share(rest.reduce((s, p) => s + p.each, 0))} |`] : []),
  ];
  // Something bought once is spread over every month here, so it is said: it is not in each of them.
  const once = months > 2 ? shown.filter((p) => p.times === 1 && p.each * 20 >= each) : [];
  if (once.length > 0) lines.push("", `${once.map((p) => p.name).join(" and ")} came in one of those months only, so ${once.length === 1 ? "it is" : "they are"} not in every month.`);
  return lines.join("\n");
}
