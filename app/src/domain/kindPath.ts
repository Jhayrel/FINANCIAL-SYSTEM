/**
 * Which kinds of spending moved a certain way over some months, and what
 * follows from the one they pick.
 *
 * "Look only at October to December. Take out School and Repairs. Which of my
 * other kinds went up from October to November and then came down in December?
 * For the one that cost the most in November, how much would I have saved if
 * November had cost the same as October, and is that enough to pay everything
 * I still owe Pay Later?" (28 December 2026): it was answered "What does the
 * wallet really hold?", because it says "don't count" and names a lender.
 *
 * Each part is read by itself, so a question may have only the first of them.
 */

import { MONTH_NAMES } from "./dates";
import { nthDay } from "./dayWalk";
import { formatMoney, type Centavos } from "./money";
import { costOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

type Way = "up" | "down";
interface PathStep {
  readonly from: string;
  readonly to: string;
  readonly way: Way;
}

export interface KindPathAsk {
  readonly months: readonly string[];
  readonly steps: readonly PathStep[];
  /** Kinds they said to leave out. */
  readonly without: readonly string[];
  readonly noBills: boolean;
  readonly noFees: boolean;
  /** The one of them the rest of the question is about. */
  readonly pick: { readonly by: "most"; readonly month: string } | { readonly by: "rise" } | null;
  /** "If November had cost the same as October". */
  readonly sameAs: { readonly month: string; readonly as: string } | null;
  /** What the saving is held against: a lender by name, or everything owed. */
  readonly toPay: string | "all" | null;
}

const MONTH = String.raw`(?:${MONTH_NAMES.map((n) => (n === "May" ? "(?:in|of|to|from|for|and)\\s+May" : n)).join("|")})`;
const UP = /\b(?:went\s+up|go(?:es)?\s+up|going\s+up|rose|risen|increased?|grew|climbed|got\s+(?:higher|bigger)|tumaas)\b/gi;
const DOWN = /\b(?:(?:came|went|go(?:es)?|going|come)\s+(?:back\s+)?down|dropped|fell|decreased?|declined?|shrank|got\s+(?:lower|smaller)|bumaba)\b/gi;
const LEFT_OUT = /\b(?:take\s+out|taking\s+out|leave\s+out|leaving\s+out|without|except(?:\s+for)?|exclud(?:e|ing)|ignor(?:e|ing)|skip(?:ping)?|remov(?:e|ing)|(?:don'?t|do\s+not|not|never)\s+(?:count|includ)(?:e|ing)?)\b([^.?!;]*)/gi;
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const nameOf = (ym: string): string => MONTH_NAMES[Number(ym.slice(5, 7)) - 1] ?? "";

/** The months a stretch of words names, in the order they are said, each the latest one that is not ahead. */
function monthsSaid(text: string, asOf: IsoDate): string[] {
  const [y, m] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))];
  const year = /\b(20\d{2})\b/.exec(text)?.[1];
  return [...text.matchAll(new RegExp(String.raw`\b${MONTH}\b`, "gi"))].map((found) => {
    const at = MONTH_NAMES.findIndex((n) => new RegExp(`${n}$`, "i").test(found[0]));
    return `${year ? Number(year) : at + 1 > m ? y - 1 : y}-${String(at + 1).padStart(2, "0")}`;
  });
}

const nextOf = (ym: string, by = 1): string => {
  const at = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + by;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
};

export function readKindPath(text: string, asOf: IsoDate, kinds: readonly string[], lenders: readonly string[] = []): KindPathAsk | null {
  if (text.length > 900 || !/\b(?:which|what|any|list|show|alin|ano)\b[^.?!]{0,60}\b(?:kinds?|categor(?:y|ies)|spending|expenses?|things?|items?)\b/i.test(text)) return null;
  const moves = [
    ...[...text.matchAll(UP)].map((m) => ({ at: m.index, end: m.index + m[0].length, way: "up" as const })),
    ...[...text.matchAll(DOWN)].map((m) => ({ at: m.index, end: m.index + m[0].length, way: "down" as const })),
  ].sort((a, b) => a.at - b.at);
  // "The one that went up the most" picks one of them; it is no part of the path.
  const path = moves.filter((m) => !/^\s*the\s+most\b/i.test(text.slice(m.end)));
  const steps: PathStep[] = [];
  for (const [i, move] of path.entries()) {
    const words = text.slice(move.end, Math.min(path[i + 1]?.at ?? text.length, move.end + 60)).replace(/[.?!;][\s\S]*$/, "");
    const said = monthsSaid(words, asOf);
    if (said.length >= 2) steps.push({ from: said[0]!, to: said[1]!, way: move.way });
    else if (said.length === 1) steps.push({ from: steps[steps.length - 1]?.to ?? nextOf(said[0]!, -1), to: said[0]!, way: move.way });
  }
  // Two moves at least, one after the other: a single "went up from July to August" has its own answer (`periodCompare.ts`).
  if (steps.length < 2 || steps.some((s, i) => s.from >= s.to || (i > 0 && s.from !== steps[i - 1]!.to))) return null;

  const outs = [...text.matchAll(LEFT_OUT)].map((m) => (m[1] ?? "").replace(/\b(?:because|since|as\s+(?:they|those|it))\b[\s\S]*$/i, ""));
  const named = (part: string): string[] => kinds.filter((k) => k.length > 2 && new RegExp(`\\b${escaped(k)}\\b`, "i").test(part));
  const out = outs.join(" ; ");

  const by = String.raw`\b(?:cost|took|spent|was|were|had)\b[^.?!,]{0,24}\bthe\s+most\b|\b(?:biggest|largest|highest)\b`;
  const most = new RegExp(String.raw`(?:${by})[^.?!,]{0,20}?(\b${MONTH}\b)`, "i").exec(text);
  const rise = /\b(?:went\s+up|rose|grew|increased|climbed)\s+(?:by\s+)?the\s+most\b/i.test(text);
  const top = steps.find((s) => s.way === "up")?.to ?? steps[0]!.to;
  const pick = rise ? ({ by: "rise" } as const) : most ? ({ by: "most", month: monthsSaid(most[1]!, asOf)[0] ?? top } as const) : new RegExp(by, "i").test(text) ? ({ by: "most", month: top } as const) : null;

  const same = new RegExp(String.raw`\bif\b[^.?!]{0,30}?(\b${MONTH}\b)[^.?!]{0,30}\b(?:same|equal)\b[^.?!]{0,12}?(\b${MONTH}\b)`, "i").exec(text);
  const sameAs = same ? { month: monthsSaid(same[1]!, asOf)[0]!, as: monthsSaid(same[2]!, asOf)[0]! } : null;

  const enough = /\b(?:enough|cover|kasya|sapat)\b([^.?!]*)/i.exec(text)?.[1] ?? "";
  const lender = [...lenders].sort((a, b) => b.length - a.length).find((l) => new RegExp(`\\b${escaped(l)}\\b`, "i").test(enough));
  const toPay = lender ?? (/\b(?:owe|debts?|utang)\b/i.test(enough) ? "all" : null);

  return {
    months: [steps[0]!.from, ...steps.map((s) => s.to)],
    steps,
    without: named(out),
    noBills: /\bbills?\b/i.test(out),
    noFees: /\bfees?\b/i.test(out),
    pick,
    sameAs,
    toPay,
  };
}

/** What a row cost and the kind it is under, with its fee and the fees written as entries left out when they said so. */
function costUnder(t: Transaction, ask: KindPathAsk): { readonly kind: string; readonly cost: Centavos } | null {
  const isFee = /^(?:transfer|transaction)\s+fees?$/i;
  if (t.type === "Spending") {
    if (t.category !== "Spending" && (ask.noBills || (t.category !== "Bills" && t.category !== "Subscriptions"))) return null;
    if (ask.noFees && (isFee.test(t.item.trim()) || isFee.test((t.description ?? "").trim()))) return null;
    return { kind: t.item.trim() || "No kind", cost: ask.noFees ? t.amount : t.total };
  }
  if (t.type !== "Transfer") return null;
  const cost = costOf(t);
  if (cost <= 0) return null;
  // Sent to someone: theirs now, and spending. Moved between their own accounts: only its fee.
  if (!t.toWallet) return { kind: "Money Send", cost: ask.noFees ? t.amount : cost };
  return ask.noFees ? null : { kind: "Transaction Fee", cost };
}

export interface KindPathWork {
  readonly rows: readonly { readonly kind: string; readonly by: Readonly<Record<string, Centavos>> }[];
  /** A kind that cost more than any of them in the month they peaked, and did not move that way. */
  readonly bigger: { readonly kind: string; readonly by: Readonly<Record<string, Centavos>> } | null;
  readonly picked: string | null;
  readonly saved: Centavos | null;
}

const riseOf = (by: Readonly<Record<string, Centavos>>, ask: KindPathAsk): Centavos => {
  const up = ask.steps.find((s) => s.way === "up") ?? ask.steps[0]!;
  return Math.abs((by[up.to] ?? 0) - (by[up.from] ?? 0));
};

export function workKindPath(ask: KindPathAsk, rows: readonly Transaction[]): KindPathWork {
  const all = new Map<string, Record<string, Centavos>>();
  for (const t of rows) {
    const ym = t.date.slice(0, 7);
    if (!ask.months.includes(ym)) continue;
    const at = costUnder(t, ask);
    if (!at || ask.without.includes(at.kind)) continue;
    const by = all.get(at.kind) ?? Object.fromEntries(ask.months.map((m) => [m, 0]));
    by[ym] = (by[ym] ?? 0) + at.cost;
    all.set(at.kind, by);
  }
  const peak = ask.pick?.by === "most" ? ask.pick.month : (ask.steps.find((s) => s.way === "up")?.to ?? ask.steps[0]!.to);
  const kinds = [...all].map(([kind, by]) => ({ kind, by })).sort((a, b) => (b.by[peak] ?? 0) - (a.by[peak] ?? 0) || (a.kind < b.kind ? -1 : 1));
  const fits = (by: Record<string, Centavos>): boolean => ask.steps.every((s) => (s.way === "up" ? by[s.to]! > by[s.from]! : by[s.to]! < by[s.from]!));
  const match = kinds.filter((k) => fits(k.by));
  const first = kinds[0];
  const picked = !ask.pick ? null : ask.pick.by === "most" ? (match[0]?.kind ?? null) : ([...match].sort((a, b) => riseOf(b.by, ask) - riseOf(a.by, ask))[0]?.kind ?? null);
  const by = match.find((k) => k.kind === picked)?.by;
  return {
    rows: match,
    bigger: first && match.length > 0 && !match.includes(first) ? first : null,
    picked,
    saved: by && ask.sameAs ? (by[ask.sameAs.month] ?? 0) - (by[ask.sameAs.as] ?? 0) : null,
  };
}

/** The answer, in the order it was asked. `owed` is what `toPay` comes to today. */
export function kindPathWords(ask: KindPathAsk, work: KindPathWork, owed: Centavos | null, asOf: IsoDate): string {
  const way = ask.steps.map((s, i) => `${i > 0 ? "then " : ""}${s.way} ${i === 0 ? `from ${nameOf(s.from)} to ${nameOf(s.to)}` : `in ${nameOf(s.to)}`}`).join(", ");
  const lender = ask.toPay === "all" ? "in all" : ask.toPay;
  const [saved, picked] = [work.saved, work.picked];
  const by = work.rows.find((r) => r.kind === picked)?.by;
  const lines: string[] = [];
  if (work.rows.length === 0) lines.push(`**None of them went ${way}.**`);
  else if (picked && by && ask.sameAs && saved !== null) {
    const told = saved > 0 ? `Had ${nameOf(ask.sameAs.month)} cost the same as ${nameOf(ask.sameAs.as)}, you would have kept ${formatMoney(saved)}.` : `${nameOf(ask.sameAs.month)} cost no more than ${nameOf(ask.sameAs.as)}, so nothing would have been saved.`;
    if (owed === null) lines.push(`**${picked}.** ${told}`);
    else if (owed <= 0) lines.push(`**${picked}, and there is nothing to pay: you owe ${lender === "in all" ? "nothing" : `${lender} nothing`}.** ${told}`);
    else lines.push(`**${picked}, and ${saved >= owed ? "it is enough" : "it is not enough"}.** ${told} You still owe ${lender === "in all" ? `${formatMoney(owed)} in all` : `${lender} ${formatMoney(owed)}`}, so ${saved >= owed ? `${formatMoney(saved - owed)} would be left` : `you would be ${formatMoney(owed - Math.max(0, saved))} short`}.`);
  } else {
    const how = !picked || !by || !ask.pick ? "" : ask.pick.by === "rise" ? `, and ${picked} went up the most, by ${formatMoney(riseOf(by, ask))}` : `, and ${picked} cost the most in ${nameOf(ask.pick.month)}, ${formatMoney(by[ask.pick.month] ?? 0)}`;
    lines.push(`**${work.rows.length === 1 ? `Only ${work.rows[0]!.kind}` : `${work.rows.length} kinds`} went ${way}${work.rows.length === 1 ? "" : how}.**`);
  }

  if (work.rows.length > 0) {
    lines.push(`Went ${way}, the most in ${nameOf(ask.pick?.by === "most" ? ask.pick.month : ask.steps[0]!.to)} first:`);
    lines.push([`| Kind | ${ask.months.map(nameOf).join(" | ")} |`, `|---|${ask.months.map(() => "---:|").join("")}`, ...work.rows.map((r) => `| ${r.kind} | ${ask.months.map((m) => formatMoney(r.by[m] ?? 0)).join(" | ")} |`)].join("\n"));
  }
  if (by && ask.sameAs && saved !== null && saved > 0) {
    const sums = [`- ${picked}: ${formatMoney(by[ask.sameAs.month] ?? 0)} \u2212 ${formatMoney(by[ask.sameAs.as] ?? 0)} = ${formatMoney(saved)} kept`];
    if (owed !== null && owed > 0) {
      sums.push(saved >= owed ? `- Less what you owe: ${formatMoney(saved)} \u2212 ${formatMoney(owed)} = ${formatMoney(saved - owed)} left` : `- What you owe, less that: ${formatMoney(owed)} \u2212 ${formatMoney(saved)} = ${formatMoney(owed - saved)} short`);
      // The next ones down, until it is covered: how far off "not enough" is.
      if (saved < owed) {
        const { month, as } = ask.sameAs;
        const more: string[] = [picked!];
        let sum = saved;
        for (const r of [...work.rows].filter((r) => r.kind !== picked).sort((a, b) => (b.by[month] ?? 0) - (b.by[as] ?? 0) - ((a.by[month] ?? 0) - (a.by[as] ?? 0)))) {
          if (sum >= owed) break;
          sum += Math.max(0, (r.by[month] ?? 0) - (r.by[as] ?? 0));
          more.push(r.kind);
        }
        if (sum >= owed && more.length <= 4) sums.push(`- With ${more.slice(1).join(" and ")} kept the same too, it would be enough: ${formatMoney(sum)}`);
      }
    }
    lines.push(sums.join("\n"));
  }
  if (work.bigger) {
    const miss = ask.steps.find((s) => (s.way === "up" ? work.bigger!.by[s.to]! <= work.bigger!.by[s.from]! : work.bigger!.by[s.to]! >= work.bigger!.by[s.from]!))!;
    const [a, b] = [work.bigger.by[miss.from] ?? 0, work.bigger.by[miss.to] ?? 0];
    lines.push(`${work.bigger.kind} cost more in ${nameOf(ask.pick?.by === "most" ? ask.pick.month : ask.steps[0]!.to)} but is not one of them: it went ${b === a ? "neither up nor down" : b > a ? "up" : "down"}, ${formatMoney(a)} in ${nameOf(miss.from)} and ${formatMoney(b)} in ${nameOf(miss.to)}.`);
  }
  const out = [...ask.without, ...(ask.noBills ? ["bills and subscriptions"] : []), ...(ask.noFees ? ["fees"] : [])];
  const open = ask.months.includes(asOf.slice(0, 7));
  const end = [out.length > 0 ? `Left out, as you asked: ${out.join(", ")}.` : "", open ? `${nameOf(asOf.slice(0, 7))} is counted up to the ${nthDay(Number(asOf.slice(8, 10)))}, so an entry still to come can change it.` : ""].filter(Boolean).join(" ");
  if (end) lines.push(end);
  return lines.join("\n\n");
}
