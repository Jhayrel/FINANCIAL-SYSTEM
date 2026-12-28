/**
 * The months ahead (`monthsAhead.ts`), said and drawn: the answer when no
 * model is on, the figures handed to the model when one is, and the chart
 * above both. One worker, so the three never disagree.
 */

import type { Chart, ChartRow } from "./charts";
import { MONTH_NAMES, MONTH_NAMES_SHORT } from "./dates";
import type { Centavos } from "./money";
import type { Change, MonthsAhead, Rate } from "./monthsAhead";
import { steadyWords } from "./outlook";

type Money = (c: Centavos) => string;

const yearOf = (i: number): number => Math.floor(i / 12);
const nameOf = (i: number): string => `${MONTH_NAMES[i % 12] ?? ""} ${yearOf(i)}`;
const shortOf = (i: number): string => `${MONTH_NAMES_SHORT[i % 12] ?? ""} ${yearOf(i)}`;

const PER_WORDS: Record<Rate["per"], string> = { day: "a day", week: "a week", half: "every 15 days", month: "a month", year: "a year" };
const rateWords = (r: Rate, money: Money): string => `${money(r.amount)} ${PER_WORDS[r.per]}`;
const share = (part: number): string => (Math.abs(part - 0.5) < 0.001 ? "half" : `${Math.round(part * 100)}%`);

/** One change, the way it starts a sentence: "On ₱50,000.00 a month", "Without Netflix". */
export function changeWords(c: Change, money: Money): string {
  switch (c.kind) {
    case "income":
      return c.more ? `With ${rateWords(c.rate, money)} more coming in` : `On ${rateWords(c.rate, money)}`;
    case "incomeBy":
      return c.part >= 1 ? `With ${c.part === 2 ? "double what comes in" : `${share(c.part - 1)} more coming in`}` : `With ${share(1 - c.part)} less coming in`;
    case "save":
      return `Setting aside ${c.rate ? rateWords(c.rate, money) : `${share(c.part ?? 0)} of what comes in`}`;
    case "spend":
      return `Spending ${rateWords(c.rate, money)}${c.name ? ` on ${c.name}` : ""}`;
    case "cut":
      return `With ${c.part !== null ? share(c.part) : c.rate ? rateWords(c.rate, money) : ""} less spent${c.name ? ` on ${c.name}` : ""}`;
    case "stop":
      return `Without ${c.name}`;
    case "buy":
      return `Buying the ${c.label} for ${money(c.amount)}${c.at !== null ? ` in ${nameOf(c.at)}` : ""}`;
    default:
      return `With the ${c.label} of ${money(c.amount)}${c.at !== null ? ` in ${nameOf(c.at)}` : ""}`;
  }
}

const lowered = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** Every change together, starting a sentence. */
export function changesWords(changes: readonly Change[], money: Money): string {
  const said = changes.map((c) => changeWords(c, money));
  return said.map((s, i) => (i === 0 ? s : lowered(s))).reduce((all, s, i) => (i === 0 ? s : i === said.length - 1 ? `${all} and ${s}` : `${all}, ${s}`), "");
}

/** The same, short enough for the top of a column or a chart's key. */
function changesShort(changes: readonly Change[], money: Money): string {
  if (changes.length !== 1) return "With the changes";
  const c = changes[0] as Change;
  return c.kind === "buy" ? `With the ${c.label}` : c.kind === "get" ? `With the ${c.label}` : changeWords(c, money);
}

/** What is left, or how short it is. */
const level = (c: Centavos, money: Money): string => (c >= 0 ? `about ${money(c)}` : `about ${money(-c)} short`);
const signed = (c: Centavos, money: Money): string => (c < 0 ? `\u2212${money(-c)}` : money(c));

/** The months asked about, said: "2027", "March 2027", "September 2026 to February 2027". */
export function reachWords(r: MonthsAhead): string {
  const { first, last } = r.ask.reach;
  if (first % 12 === 0 && last === first + 11) return `${yearOf(first)}`;
  if (first === last) return nameOf(first);
  return `${yearOf(first) === yearOf(last) ? (MONTH_NAMES[first % 12] ?? "") : nameOf(first)} to ${nameOf(last)}`;
}

/** Months in a row, each run once, the way a sentence takes them: "in October 2026", "over October to December 2026, March 2027". */
function runsSaid(indexes: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const i of indexes) {
    const run = runs[runs.length - 1];
    if (run && run[1] === i - 1) run[1] = i;
    else runs.push([i, i]);
  }
  const said = runs.slice(0, 3).map(([a, b]) => (a === b ? nameOf(a) : `${yearOf(a) === yearOf(b) ? (MONTH_NAMES[a % 12] ?? "") : nameOf(a)} ${b === a + 1 ? "and" : "to"} ${nameOf(b)}`));
  return `${indexes.length === 1 ? "in" : "over"} ${said.join(", ")}${runs.length > 3 ? " and later" : ""}`;
}

const cells = (row: readonly string[]): string => `| ${row.join(" | ")} |`;

/** Each month asked about, as a table: what comes in, what goes out, what is left. */
export function aheadTable(r: MonthsAhead, money: Money): string {
  const oneYear = r.months.every((m) => yearOf(m.index) === yearOf(r.months[0]?.index ?? 0));
  return [
    cells(["Month", "Comes in", "Goes out", "Left at the end"]),
    "| --- | ---: | ---: | ---: |",
    ...r.months.map((m) => cells([oneYear ? (MONTH_NAMES[m.index % 12] ?? "") : shortOf(m.index), money(m.cameIn), money(m.wentOut), signed(m.end, money)])),
  ].join("\n");
}

/** The end two ways of living give, far enough apart to be worth saying both. */
const WORTH_SAYING: Centavos = 100_000;
/** What usual months alone would leave, when that is well above what the months really leave: the one-off buys are the difference. */
function leanEnd(r: MonthsAhead): Centavos | null {
  const last = r.all[r.all.length - 1];
  if (!last || r.each.count === 0 || r.ask.changes.length > 0) return null;
  return last.lean - last.end >= Math.max(WORTH_SAYING, Math.round((r.each.wentOut * r.all.length) / 20)) ? last.lean : null;
}
/** Each month in and out within three in a hundred: nothing builds up, and nothing drains. */
const isLevel = (f: { readonly cameIn: Centavos; readonly wentOut: Centavos }): boolean => Math.abs(f.cameIn - f.wentOut) * 100 <= f.cameIn * 3;
const monthWord = (r: MonthsAhead): string => (r.each.count > 0 ? "average month" : "usual month");

/** As things are beside the change, for each month, and where each ends. */
function changeTable(r: MonthsAhead, money: Money): string {
  const last = r.all[r.all.length - 1];
  const { each, changed } = r;
  // A thing bought once changes no month but its own, and the first line has said both ends.
  if (!last || (changed.cameIn === each.cameIn && changed.wentOut === each.wentOut)) return "";
  const rows = [
    cells(["Comes in", money(each.cameIn), money(changed.cameIn)]),
    cells(["Goes out", money(each.wentOut), money(changed.wentOut - changed.saved)]),
    ...(changed.saved > 0 ? [cells(["Set aside", money(0), money(changed.saved)])] : []),
    cells(["Left over", signed(each.cameIn - each.wentOut, money), signed(changed.cameIn - changed.wentOut, money)]),
    cells([`At the end of ${last.name}`, signed(last.before.end, money), signed(last.end, money)]),
  ];
  return [cells([`An ${monthWord(r)}`.replace(/^An usual/, "A usual"), "As things are", changesShort(r.ask.changes, money)]), "| --- | ---: | ---: |", ...rows].join("\n");
}

/** The first line: the answer itself. */
function leadWords(r: MonthsAhead, money: Money): string {
  /*
   * Wallets already below zero are entries that are missing or wrong, not
   * money that will run out: said first, and what is added up is the change.
   */
  const lead = answerWords(r, money);
  return r.wallets < 0
    ? `Your spending wallets already stand at ${signed(r.wallets, money)} on your entries, which a wallet cannot: something is missing or wrong there, so read this for how it moves, not for where it ends.\n\n${lead}`
    : lead;
}

function answerWords(r: MonthsAhead, money: Money): string {
  const { ask, runsOut, each } = r;
  const last = r.all[r.all.length - 1];
  const end = last?.end ?? r.opening.end;
  const endName = last?.name ?? r.opening.name;
  const already = r.wallets < 0;
  const inReach = (i: number | null): boolean => i !== null && i <= (last?.index ?? 0);
  const net = each.cameIn - each.wentOut;
  const real = each.count > 0;

  if (ask.changes.length > 0 && last) {
    const label = changesWords(ask.changes, money);
    if (r.saved > 0) {
      const with_ = r.savings > 0 ? `, ${money(r.savings + r.saved)} with what your savings hold now` : "";
      const forIt = r.changed.cameIn - r.changed.wentOut + r.changed.saved;
      const leaves = `${real ? "An average month" : "A usual month"} leaves ${forIt > 0 ? `${money(forIt)} for it` : "nothing for it"}`;
      const carries = already
        ? `${leaves}.`
        : !inReach(runsOut.now)
          ? `Your spending wallets can carry it: they still end ${endName} with ${level(end, money)}.`
          : runsOut.now === runsOut.before
            ? `${leaves}, so your spending wallets cannot carry it: they run out in ${nameOf(runsOut.now ?? 0)} either way.`
            : `${leaves}, so your spending wallets cannot carry it: they would run out in ${nameOf(runsOut.now ?? 0)}.`;
      return `**${label} makes ${money(r.saved)} by the end of ${endName}${with_}.** ${carries}`;
    }
    const was = last.before.end;
    const other = was < 0 !== end < 0 || Math.abs(end - was) >= 100 ? `, instead of ${was < 0 ? `${money(-was)} short` : money(was)}` : ", the same as things are";
    const head = `**${label}, your spending wallets end ${endName} ${end < 0 ? "" : "with "}${level(end, money)}${other}.**`;
    const shortIn = r.all.filter((m) => m.end < 0).map((m) => m.index);
    if (end >= 0 && shortIn.length > 0) return `${head} On the way they are short ${runsSaid(shortIn)}.`;
    /*
     * "If I buy a 20k phone now when do I run out of money?" was told the
     * month (24 December 2026 replay). With less held than it costs, it is the
     * day it is bought, and that is said first.
     */
    const bought = ask.changes.length === 1 && ask.changes[0]?.kind === "buy" ? ask.changes[0] : null;
    if (!already && bought && bought.at === null && bought.amount > r.wallets) {
      return `**The day you buy it: your spending wallets hold ${money(r.wallets)}, ${money(bought.amount - r.wallets)} less than it costs.** ${head}`;
    }
    if (!already && inReach(runsOut.now)) return `${head} They run out in ${nameOf(runsOut.now ?? 0)}${inReach(runsOut.before) && runsOut.before !== runsOut.now ? ` rather than ${nameOf(runsOut.before ?? 0)}` : ""}.`;
    return !already && inReach(runsOut.before) ? `${head} They no longer run out in ${nameOf(runsOut.before ?? 0)}.` : head;
  }

  const monthWords = real
    ? `Your last ${each.count} full months averaged ${money(each.cameIn)} in and ${money(each.wentOut)} out, one-off buys included`
    : `A usual month brings in ${money(each.cameIn)} and takes ${money(each.wentOut)}`;
  const why = net >= 0 ? `${monthWords}: about ${money(net)} left over a month.` : `${monthWords}: ${money(-net)} more than comes in.`;
  const as = real ? "As your months really go" : "On usual months";
  if (already) return `**${as}, by the end of ${endName} your spending wallets are ${money(Math.abs(end - r.wallets))} ${end >= r.wallets ? "higher" : "lower"} than now.** ${why}`;
  if (ask.about === "save") {
    const made = end - r.opening.end;
    return made > 0 && net > 0 ? `**About ${money(made)} by the end of ${endName}, as your months go.** ${why}` : `**Nothing, as your months go.** ${why}`;
  }
  // Money in and money out about even: a few hundred pesos either way is not "running out".
  if (real && isLevel(each) && inReach(runsOut.now) && ask.changes.length === 0) {
    return `**${as}, nothing builds up${r.opening.end < each.cameIn / 10 ? `, and your spending wallets stay close to zero` : ""}: ${endName} ends ${end < 0 ? "" : "with "}${level(end, money)}.** ${why}`;
  }
  if (inReach(runsOut.now)) {
    const at = nameOf(runsOut.now ?? 0);
    return `**${as}, the money in your spending wallets runs out in ${at}.** ${why}${endName === at ? ` That month ends ${level(end, money)}.` : ` By the end of ${endName} it is ${end >= 0 ? `back to ${level(end, money)}` : level(end, money)}.`}`;
  }
  if (ask.about === "lasts") {
    const later = runsOut.now !== null ? ` At this pace it would in ${nameOf(runsOut.now)}.` : "";
    return `**${as}, the money in your spending wallets does not run out by the end of ${endName}.** They end it with ${level(end, money)}.${later} ${why}`;
  }
  return `**${as}, your spending wallets end ${endName} with ${level(end, money)}.** They hold ${money(r.wallets)} now. ${why}`;
}

/** What is in the figures and what is not, a line each. */
function countedWords(r: MonthsAhead, money: Money): string[] {
  const out: string[] = [];
  const last = r.all[r.all.length - 1];
  const net = r.changed.cameIn - r.changed.wentOut;
  const lean = leanEnd(r);
  if (lean !== null && last) {
    out.push(
      `**Without one-off buys:** ${last.name} ends ${lean < 0 ? "" : "with "}${level(lean, money)}. A usual month takes ${money(r.usual.wentOut)} and brings in ${money(r.usual.cameIn)}, so the one-offs make the difference.`,
    );
  }
  if (net < 0) out.push(`**To hold it level:** ${money(-net)} a month less going out, or that much more coming in.`);

  const plans = r.all.flatMap((m) => m.planned.map((p) => `${p.name} ${money(p.amount)} in ${m.name}`));
  const debts = r.all.filter((m) => m.debtDue > 0);
  const counted = [
    ...plans.slice(0, 4),
    ...(plans.length > 4 ? [`${plans.length - 4} more from your Planner`] : []),
    ...(debts.length > 0 ? [`debt payments of ${money(debts.reduce((s, m) => s + m.debtDue, 0))} ${runsSaid(debts.map((m) => m.index))}`] : []),
  ];
  if (counted.length > 0) out.push(`**Counted on top:** ${counted.join(", ")}.`);

  if (r.extras.length > 0) {
    const named = r.extras.slice(0, 3).map((e) => `${e.item} ${money(e.amount)} in ${MONTH_NAMES[e.month % 12] ?? ""}`);
    const said = named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1] ?? ""}` : (named[0] ?? "");
    out.push(
      r.each.count > 0
        ? `**Months to watch:** last year had ${said} over what is usual. The average spreads that evenly, so those months can dip lower than drawn.`
        : `**Not counted:** last year also had ${said}. If it comes again, plan for it.`,
    );
  }
  const o = r.opening;
  const parts = [
    o.due > 0 ? `less ${money(o.due)} still due` : "",
    o.days > 0 ? `less ${money(o.days)} for the days left` : "",
    o.toCome > 0 ? `plus the ${money(o.toCome)} a usual month still brings in` : "",
  ].filter(Boolean);
  if (parts.length > 0 && r.wallets >= 0) out.push(`**It starts from** ${level(o.end, money)} when ${o.name} ends: ${money(r.wallets)} now, ${parts.join(", ")}.`);

  if (r.savings > 0 && r.saved === 0) out.push(`**Your savings are apart from this:** ${money(r.savings)} now.`);
  return out;
}

/**
 * What a month ahead can be budgeted at, first, when that is what was asked:
 * no more than comes in, the usual month out of it, and what that leaves for
 * the one-off buys, which are what decides a year.
 */
export function budgetAheadWords(r: MonthsAhead, money: Money): string {
  const comesIn = r.each.count > 0 ? r.each.cameIn : r.usual.cameIn;
  const usual = r.usual.wentOut;
  const oneOffs = r.each.count > 0 ? Math.max(0, r.each.wentOut - usual) : 0;
  const room = comesIn - usual;
  const out: string[] = [`**Budget no more than about ${money(comesIn)} a month**: that is what comes in on average, so a month kept inside it never leaves you with less than it started with.`, ""];
  out.push(`- Your usual month, bills and subscriptions included: about ${money(usual)}`);
  if (room >= 0) {
    out.push(`- Left for one-off buys, plans and saving: about ${money(room)} a month`);
    if (oneOffs > 0) {
      out.push(
        "",
        oneOffs > room
          ? `One-off buys took about ${money(oneOffs)} a month, ${money(oneOffs - room)} more than that leaves. They are what decides the year, so put them on the Planner and buy each one only when its month has room.`
          : `One-off buys took about ${money(oneOffs)} a month, so ${money(room - oneOffs)} a month can go to savings.`,
      );
    }
  } else out.push("", `Your usual month alone takes ${money(-room)} more than comes in, so either that much is cut from it every month or that much more has to come in.`);
  const tight = r.months.filter((m) => m.wentOut > comesIn && m.wentOut > (r.each.count > 0 ? r.each.wentOut : usual)).sort((a, b) => b.wentOut - a.wentOut)[0];
  if (tight) out.push("", `**The tightest is ${tight.name}**: about ${money(tight.wentOut)} goes out, ${money(tight.wentOut - comesIn)} more than a month brings in, so keep money for it before it starts, or move something in it to a later month.`);
  if (r.opening.end > 0) out.push("", `You are likely to start with ${level(r.opening.end, money)}. Keep it as a cushion, and do not budget it a second time.`);
  return out.join("\n");
}

/** The months ahead in words: the device's own answer. */
export function aheadWords(r: MonthsAhead, money: Money, opts: { readonly drawn?: boolean } = {}): string {
  const out: string[] = r.ask.budget ? [budgetAheadWords(r, money), "", `**What happens if nothing changes**: ${leadWords(r, money).replace(/\*\*/g, "")}`] : [leadWords(r, money)];
  const beside = r.ask.changes.length > 0 ? changeTable(r, money) : "";
  if (beside) out.push("", beside);
  // Each month once: in the chart, or in a table when one was asked for or nothing is drawn.
  if (r.months.length > 1 && (r.ask.monthly || opts.drawn === false)) out.push("", aheadTable(r, money));
  const counted = countedWords(r, money);
  if (counted.length > 0) out.push("", ...counted.map((l) => `- ${l}`));
  if (r.ask.unread) out.push("", `This is how things are now. I could not work in "${r.ask.unread}": say it as an amount, like "if I save 2,000 a month".`);
  out.push("", steadyWords(r.steady));
  return out.join("\n");
}

/** The figures for the model, with how they may be used. */
export function aheadWorked(r: MonthsAhead, money: Money, drawn: boolean): string {
  const each = r.months.map((m) => `${m.name}: in ${money(m.cameIn)}, out ${money(m.wentOut)}, left ${signed(m.end, money)}${r.ask.changes.length > 0 ? ` (as things are ${signed(m.before.end, money)})` : leanEnd(r) !== null ? ` (without one-off buys ${signed(m.lean, money)})` : ""}`);
  return [
    `The months ahead (${reachWords(r)}), worked out by the app from what the spending wallets hold now, month by month. Every figure is right: use them as they are and do no sums of your own.`,
    ...(r.each.count > 0 ? ["An average month counts the one-off buys their months really had. A usual month leaves them out. They are two figures: never give one as the other."] : []),
    "It is an estimate, never a promise: say it as \"about\" and \"as things are\". Never say the money is there when a month ends below zero.",
    ...(drawn ? ["A chart of what is left at the end of each month is already drawn above your answer: do not list the months again unless a table was asked for."] : []),
    ...(r.ask.unread ? [`The app could not work in their condition (${r.ask.unread}): say what it needs, and never guess its effect in figures.`] : []),
    ...(r.ask.budget ? ["They asked how to budget these months: give the monthly budget first, part by part, then the tightest month, then what happens if nothing changes, which is what the chart shows."] : []),
    "Start with the answer to what they asked, then what it means for them and the one or two things that would change it most. No Entry, Plan or Budget line: they are asking.",
    "",
    aheadWords(r, money, { drawn: true }),
    ...(each.length > 0 ? ["", "Month by month:", ...each.map((l) => `- ${l}`)] : []),
  ].join("\n");
}

/**
 * What is left at the end of each month, drawn. The dashed line beside it is
 * as things are when something changes, and what usual months alone would
 * leave when nothing does.
 */
export function aheadChart(r: MonthsAhead, money: Money, asked: string, shape: "bars" | "line" = "line"): Chart | null {
  if (r.months.length < 2) return null;
  const changed = r.ask.changes.length > 0 && r.months.some((m) => m.end !== m.before.end);
  const lean = !changed && leanEnd(r) !== null;
  const beside = (m: MonthsAhead["months"][number]): Centavos => (changed ? m.before.end : m.lean);
  const most = Math.max(1, ...r.months.map((m) => Math.max(Math.abs(m.end), changed || lean ? Math.abs(beside(m)) : 0)));
  const rows: ChartRow[] = r.months.map((m) => ({
    label: nameOf(m.index),
    value: m.end,
    share: Math.round((Math.max(0, m.end) / most) * 1000) / 1000,
    count: 0,
    ...(changed || lean ? { previous: beside(m), previousShare: Math.round((Math.max(0, beside(m)) / most) * 1000) / 1000 } : {}),
    moved: [m.cameIn, m.wentOut],
  }));
  const last = r.months[r.months.length - 1];
  if (!last) return null;
  const below = goesUnder(rows);
  return {
    title: `Left at the end of each month, ${reachWords(r)}`,
    by: "month",
    kind: shape === "bars" && !below ? "bars" : "line",
    ...(shape === "bars" && below ? { scope: "Kept as a line: some months end below zero, and a bar cannot show that." } : {}),
    rows,
    total: last.end,
    othersCount: 0,
    measure: "projection",
    // Every month in a table under it: once is enough.
    ...(r.ask.monthly && shape === "line" ? { listed: false } : {}),
    ...(changed ? { against: { name: "As things are", total: last.before.end, now: changesShort(r.ask.changes, money) } } : lean ? { against: { name: "Without one-off buys", total: last.lean, now: "As your months go" } } : {}),
    asked,
  };
}

/** A month that ends below zero, or would have as things are: only a line can show it. */
const goesUnder = (rows: readonly ChartRow[]): boolean => rows.some((row) => row.value < 0 || (row.previous ?? 0) < 0);

/**
 * Why the months ahead stay a line when another shape is asked for, with what
 * can be drawn that way instead. Null when that shape is fine.
 */
export function keepsItsLine(chart: Chart, shape: "bars" | "pie" | "trend"): { readonly words: string; readonly says?: { readonly label: string; readonly words: string } } | null {
  if (shape === "pie") {
    const first = chart.rows[0]?.label;
    return {
      words: "What is left at the end of each month does not add up to a whole, so a pie of it would show nothing. It stays a line. What one month goes to can be a pie.",
      ...(first ? { says: { label: `${first} as a pie`, words: `Pie chart of the forecast for ${first}` } } : {}),
    };
  }
  return shape === "bars" && goesUnder(chart.rows) ? { words: "Some of those months end below zero, which a bar cannot show, so it stays a line." } : null;
}

/** Quick next questions under the answer, each worked the same way. */
export function aheadNext(r: MonthsAhead): { readonly label: string; readonly words: string }[] {
  const out: { label: string; words: string }[] = [];
  if (!r.ask.monthly && r.months.length > 1) out.push({ label: "Month by month", words: "Show it month by month in a table" });
  if (r.ask.changes.length === 0) out.push({ label: "If I spend 10% less", words: "What if I spend 10% less?" });
  return out;
}

