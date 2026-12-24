/**
 * "Show me a visualization this month with explanation": a written review
 * with its pictures inside it.
 *
 * The owner, 23 December 2026, got one bar chart and no words, and wrote
 * under it: "make the request i want the mix of the charts or trend or etc
 * then mixed in chat". So the month is told in parts, each a few sentences
 * and the picture they speak of: where it went, how it moved, against the
 * month before, money in and out, and what it means.
 *
 * Every figure is worked out here and every chart is one the app draws
 * anywhere else (`buildChart`), so the words, the pictures and Insights are
 * one count. The model is handed all of it and says it in its own words;
 * with none, these are the words.
 */
import { chartHeading } from "./answerPicture";
import { buildChart, flowChart, namesWindow, narrowsToOne, windowOf, type Chart } from "./charts";
import { addDays, daysBetween, daysInMonth, formatMedium, makeDate, MONTH_NAMES } from "./dates";
import { noteFor } from "./habitsAsk";
import { figuresIn, withoutYears, type Centavos } from "./money";
import type { Span } from "./periodIn";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

const PICTURES = /\b(?:visuali[sz]\w*|visuals?|visually|infographic|graphical(?:ly)?|charts|graphs)\b/i;
const MIX = /\bmix(?:ed|ture)?\b[^.?!]{0,40}\b(?:charts?|graphs?|trends?|visuals?|pictures?)\b|\b(?:charts?|graphs?|trends?|visuals?|pictures?)\b[^.?!]{0,40}\bmix(?:ed)?\b/i;
const WORDS =
  /\b(?:expla\w+|describe|description|with\s+(?:words|text|details?|comments?|analysis)|analysis|analy[sz]e|review|report|overview|story|insights?|walk\s+me|paliwanag|ipaliwanag)\b/i;
/** The money as a whole, with no kind of picture and no one thing named. */
const WHOLE = /\b(?:my|this|last|the|our)\s+(?:whole\s+|entire\s+)?(?:month|year|money|finances?|finance|spending|expenses|ledger|records?|data)\b/i;
/** Something else that is drawn, or a file: each has its own answer. */
const OTHER =
  /\b(?:pdf|csv|file|export|download|statement|budget|balances?|wallets?|savings?|debts?|owe|owed|loan|credit|forecast|predict\w*|next\s+(?:month|year)|plan(?:s|ner)?|safe\s+to\s+spend|allocations?|goals?|bin|activity|trail|income|earn\w*|revenue|salary|compare\w*|versus|vs|pie|donut|doughnut|bar\s+(?:chart|graph)|line\s+(?:chart|graph))\b/i;

/**
 * The period a visual review is asked for, or null when the message asks for
 * something else. `before` holds their earlier messages, newest first: "I want
 * a mix of charts and trends" after a chart of July is July's.
 */
export function readVisualReview(text: string, before: readonly string[], transactions: readonly Transaction[], asOf: IsoDate): Span | null {
  const said = text.trim();
  if (said.length > 220 || said.startsWith("//") || OTHER.test(said)) return null;
  const mix = MIX.test(said);
  if (!mix && !(PICTURES.test(said) && (WORDS.test(said) || WHOLE.test(said)))) return null;
  // A thing or an amount named is about that thing: drawn by itself, as before.
  if (figuresIn(withoutYears(said)).some((f) => f >= 10_000)) return null;
  if (narrowsToOne(said, transactions)) return null;
  const within = (w: Span): Span | null => (w.from > asOf ? null : { ...w, to: w.to > asOf ? asOf : w.to });
  if (namesWindow(said)) return within(windowOf(said, asOf));
  const last = before.find((t) => t.trim() !== "" && !t.trim().startsWith("//"));
  if (mix && last && last !== said && !OTHER.test(last) && namesWindow(last)) return within(windowOf(last, asOf));
  return { from: `${asOf.slice(0, 8)}01`, to: asOf, name: `${MONTH_NAMES[Number(asOf.slice(5, 7)) - 1]} ${asOf.slice(0, 4)}` };
}

export interface ReviewExtra {
  /** Safe to spend today, and what the wallets hold that is spoken for, when the period is the month running. */
  readonly safe?: { readonly perDay: Centavos; readonly held: Centavos } | null;
  /** The kinds the owner calls wants, for where a cut would start. */
  readonly wants?: readonly string[];
  /** Only these sections: "where is my money going" needs no income chart. All of them when it is left out. */
  readonly only?: readonly ("where" | "days" | "side" | "flow")[] | undefined;
}

export interface VisualReview {
  readonly name: string;
  readonly charts: readonly Chart[];
  /** The review in the device's own words, a heading for each chart. */
  readonly words: string;
}

const share = (part: Centavos, whole: Centavos): string => `${whole > 0 ? Math.round((part / whole) * 100) : 0}%`;
const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const numbered = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
const named = (t: Transaction): string => (t.description.trim() && t.description.trim().toLowerCase() !== t.item.trim().toLowerCase() ? t.description.trim() : t.item.trim() || t.category);
const sum = (rows: readonly Transaction[], of: (t: Transaction) => Centavos): Centavos => rows.reduce((total, t) => total + of(t), 0);

/** The whole month a span is, or is the running part of; null for a week, a run of days or a year. */
function monthOf(span: Span, asOf: IsoDate): { readonly year: number; readonly month: number; readonly running: boolean } | null {
  if (span.from.slice(8) !== "01" || span.from.slice(0, 7) !== span.to.slice(0, 7)) return null;
  const year = Number(span.from.slice(0, 4));
  const month = Number(span.from.slice(5, 7));
  const last = makeDate(year, month, daysInMonth(year, month));
  if (span.to !== last && span.to !== asOf) return null;
  return { year, month, running: span.to === asOf && asOf !== last };
}

/** Kept only when it adds up to the same money the words speak of. */
const agrees = (chart: Chart | null, total: Centavos): Chart | null => (chart && chart.total === total ? chart : null);

export function visualReview(transactions: readonly Transaction[], span: Span, asOf: IsoDate, money: (v: Centavos) => string, extra: ReviewExtra = {}): VisualReview | null {
  const rows = transactions.filter((t) => t.date >= span.from && t.date <= span.to);
  const out = rows.filter((t) => costOf(t) > 0);
  const total = sum(out, costOf);
  if (total === 0) return null;
  const everydayOut = total - sum(out.filter((t) => t.type === "Spending" && (t.category === "Bills" || t.category === "Subscriptions")), costOf);
  const came = sum(rows, incomeOf);
  const month = monthOf(span, asOf);
  const year = /^\d{4}-01-01$/.test(span.from) && span.from.slice(0, 4) === span.to.slice(0, 4) && (span.to.slice(5) === "12-31" || span.to === asOf) ? span.from.slice(0, 4) : null;
  const name = month ? `${MONTH_NAMES[month.month - 1]} ${month.year}` : year ?? span.name;
  const inWords = month ? `in ${name}` : year ? `in ${year}` : `from ${formatMedium(span.from)} to ${formatMedium(span.to)}`;
  const parts: string[] = [];
  const charts: Chart[] = [];
  const has = (section: "where" | "days" | "side" | "flow"): boolean => !extra.only || extra.only.includes(section);
  const add = (chart: Chart, first: string, rest = ""): void => {
    charts.push(chart);
    parts.push([`## ${chartHeading(chart)}`, first, rest].filter(Boolean).join("\n\n"));
  };

  // ── Where it went ──
  const byItem = agrees(buildChart(`spending by item ${inWords}`, transactions, asOf, "spending"), total);
  const kinds = new Map<string, Transaction[]>();
  for (const t of out) kinds.set(t.type === "Spending" ? t.item.trim() || "Unnamed" : "", [...(kinds.get(t.type === "Spending" ? t.item.trim() || "Unnamed" : "") ?? []), t]);
  const ranked = [...kinds].filter(([n]) => n !== "").map(([n, ts]) => ({ name: n, rows: ts, total: sum(ts, costOf) })).sort((a, b) => b.total - a.total);
  const about = (k: (typeof ranked)[number]): string => {
    const biggest = [...k.rows].sort((a, b) => costOf(b) - costOf(a))[0]!;
    const plain = named(biggest).toLowerCase() === k.name.toLowerCase();
    return k.rows.length === 1
      ? `${k.name} is one entry${plain ? "" : `: ${named(biggest)}`}, ${money(costOf(biggest))} (${numbered(biggest)}).`
      : `${k.name} is ${k.rows.length} entries, the biggest ${money(costOf(biggest))}${plain ? "" : noteFor(named(biggest))} (${numbered(biggest)}).`;
  };
  if (has("where") && byItem && ranked.length > 1) {
    const three = ranked.slice(0, 3);
    add(
      byItem,
      `**${ranked[0]!.name}** is the largest, ${share(ranked[0]!.total, total)} of it.${ranked.length > 3 ? ` ${listed(three.map((k) => k.name))} together make ${share(three.reduce((v, k) => v + k.total, 0), total)}.` : ""}`,
      ranked.slice(0, 2).map(about).join(" "),
    );
  }

  // ── How it moved ──
  const days = daysBetween(span.from, span.to) + 1;
  const daily = new Map<IsoDate, Centavos>();
  for (const t of out) daily.set(t.date, (daily.get(t.date) ?? 0) + costOf(t));
  if (has("days") && days <= 62 && days >= 5) {
    const byDay = agrees(buildChart(`spending by day ${inWords}`, transactions, asOf, "spending"), total);
    const top = [...daily].sort((a, b) => b[1] - a[1])[0]!;
    const onTop = out.filter((t) => t.date === top[0]).sort((a, b) => costOf(b) - costOf(a))[0]!;
    if (byDay && daily.size > 2) {
      const half = addDays(span.from, Math.floor(days / 2) - 1);
      const early = sum(out.filter((t) => t.date <= half), costOf);
      add(
        byDay,
        `Money went out on **${daily.size} of ${days} days**. The biggest was ${formatMedium(top[0])}, with ${money(top[1])}, ${costOf(onTop) === top[1] ? "all" : `${money(costOf(onTop))}`} of it ${named(onTop)} (${numbered(onTop)}).`,
        days >= 10 ? `The first half, to ${formatMedium(half)}, took ${money(early)}. The days after it took ${money(total - early)}.` : "",
      );
    }
  }

  // ── Against the month before, the same days ──
  let than = "";
  if (month) {
    const was = month.month === 1 ? { year: month.year - 1, month: 12 } : { year: month.year, month: month.month - 1 };
    const wasName = MONTH_NAMES[was.month - 1]!;
    const upTo = month.running ? Math.min(Number(asOf.slice(8)), daysInMonth(was.year, was.month)) : daysInMonth(was.year, was.month);
    const from = makeDate(was.year, was.month, 1);
    const to = makeDate(was.year, was.month, upTo);
    const then = transactions.filter((t) => t.date >= from && t.date <= to && costOf(t) > 0);
    const before = sum(then, costOf);
    if (before > 0) {
      const sameDays = month.running ? `the same days of ${wasName}` : wasName;
      than = total === before ? `The same as ${sameDays}.` : `That is **${money(Math.abs(total - before))} ${total < before ? "less" : "more"}** than ${sameDays}.`;
      const pair = agrees(
        buildChart(`spending by item ${inWords}`, transactions, asOf, "spending", {
          now: { from: span.from, to: span.to, name: month.running ? `${name} so far` : name },
          before: { from, to, name: month.running ? `the same days of ${wasName} ${was.year}` : `${wasName} ${was.year}` },
        }),
        total,
      );
      const wasOf = new Map<string, Centavos>();
      for (const t of then) if (t.type === "Spending") wasOf.set(t.item.trim() || "Unnamed", (wasOf.get(t.item.trim() || "Unnamed") ?? 0) + costOf(t));
      const moves = [...new Set([...ranked.map((k) => k.name), ...wasOf.keys()])]
        .map((n) => ({ name: n, now: ranked.find((k) => k.name === n)?.total ?? 0, was: wasOf.get(n) ?? 0 }))
        .map((m) => ({ ...m, by: m.now - m.was }));
      const drop = [...moves].sort((a, b) => a.by - b.by)[0];
      const rise = [...moves].sort((a, b) => b.by - a.by)[0];
      if (has("side") && pair?.against) {
        add(
          pair,
          `${month.running ? `The same days of ${wasName}` : wasName} came to ${money(before)}.${drop && drop.by < 0 ? ` The biggest drop is **${drop.name}**, from ${money(drop.was)} to ${money(drop.now)}.` : ""}`,
          rise && rise.by > 0 ? `The biggest rise is **${rise.name}**, from ${money(rise.was)} to ${money(rise.now)}.` : "",
        );
      }
    }
  }

  // ── Money in and out, by month ──
  if (has("flow") && (month || year || days > 62)) {
    const when = month ? `from ${formatMedium(monthsBack(month.year, month.month, 5))} to ${formatMedium(span.to)}` : inWords;
    const incomes = buildChart(`income by month ${when}`, transactions, asOf, "revenue");
    const spends = buildChart(`spending by month ${when}`, transactions, asOf, "spending");
    const flow = incomes && spends && incomes.by === "month" && spends.by === "month" ? flowChart(incomes, spends) : null;
    if (flow && flow.rows.length >= 3) {
      // The month still running is drawn but not judged: its bills and its pay may be to come.
      const over = month?.running || (year && span.to === asOf && asOf.slice(8) !== "31") ? flow.rows.slice(0, -1) : flow.rows;
      const kept = over.map((r) => ({ label: r.label, left: r.value - (r.previous ?? 0) }));
      const ahead = kept.filter((k) => k.left > 0).length;
      const best = [...kept].sort((a, b) => b.left - a.left)[0]!;
      const hard = [...kept].sort((a, b) => a.left - b.left)[0]!;
      add(
        flow,
        `More came in than went out in **${ahead} of ${over.length}${over.length < flow.rows.length ? " full" : ""} months**.`,
        [
          best.left > 0 ? `The best was ${best.label}, with ${money(best.left)} left over.` : "",
          hard.left < 0 ? `The hardest was ${hard.label}, with ${money(-hard.left)} more out than in.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    }
  }
  if (charts.length < (extra.only ? 1 : 2)) return null;

  // ── What it means ──
  const wants = ranked.filter((k) => (extra.wants ?? []).includes(k.name));
  const means = [
    // The day to day only, as the budget and "Needs attention" count it: with the bills in, one month had two paces side by side (24 December 2026).
    days >= 3 && everydayOut > 0 ? `- About ${money(Math.floor(everydayOut / days))} a day went to everyday spending${month?.running ? " so far" : ""}${everydayOut < total ? ", bills and subscriptions apart" : ""}.` : "",
    month?.running && extra.safe
      ? `- Safe to spend today is ${money(Math.max(0, extra.safe.perDay))}${extra.safe.held > 0 ? `: ${money(extra.safe.held)} of what your wallets hold is set aside for what is still to pay` : ""}.`
      : "",
    wants[0] ? `- The first place to cut is ${wants[0].name}, a want: ${money(wants[0].total)} over ${wants[0].rows.length} ${wants[0].rows.length === 1 ? "entry" : "entries"}.` : "",
  ].filter(Boolean);
  const opening = `**${name}${month?.running ? ` so far, to the ${nth(Number(asOf.slice(8)))}` : ""}:** ${money(total)} went out and ${money(came)} came in, ${
    came >= total ? `so ${money(came - total)} more came in than went out` : `so ${money(total - came)} more went out than came in`
  }.${than ? ` ${than}` : ""}`;
  return { name, charts, words: [opening, ...parts, ...(means.length > 0 ? [`## What it means\n\n${means.join("\n")}`] : [])].join("\n\n") };
}

const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** The first day of the month `back` months before one. */
function monthsBack(year: number, month: number, back: number): IsoDate {
  const at = year * 12 + month - 1 - back;
  return makeDate(Math.floor(at / 12), (at % 12) + 1, 1);
}

/** What the model is handed: the review, and how to say it. */
export const visualReviewWorked = (review: VisualReview): string =>
  [
    `They asked to see ${review.name} drawn and explained. The review below is worked out by the app, and its charts are placed under their headings.`,
    "Keep its headings exactly, in the same order, and write two to four sentences under each that explain what the picture shows and why: which entries are behind it, whether it was one big purchase or many small ones, and what changed. Finish with What it means, as two or three short points and one thing to do next.",
    "Every figure below is right. Use only these, and never say that you are showing or drawing a chart.",
    review.words,
  ].join("\n\n");
