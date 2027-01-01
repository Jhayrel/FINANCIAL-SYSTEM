/**
 * More questions that set one sum against another (`weighedAsk.ts` has the
 * rest): part of a debt paid, what is owed beside what is held, whether so
 * much a day is enough for one kind, when there was last that much, what to
 * cut to keep a given sum, by what percent something moved, and why the
 * money ran out.
 *
 * 1 January 2027: "how many times did I borrow in 2026" was answered "Not
 * once", after a word search; "how much did my spending drop from November to
 * December" added the two months up; "is 200 a day enough for food" was read
 * as buying something for 200.
 */
import { addDays, daysBetween, formatMedium } from "./dates";
import { owedTotals, positionsOf } from "./debt";
import { amountOver, isEverything, stretchIn, thingIn, thingWords, withoutStretch, type Stretch } from "./figureAsk";
import { figuresIn, type Centavos } from "./money";
import { dues } from "./payOrder";
import { costOf, rangeTotals } from "./totals";
import type { IsoDate } from "./types";
import { walletBalance } from "./balances";
import type { WeighedFacts } from "./weighedAsk";
import { day, debtNamed, inWhen, list, live, many, MINUS, monthsBefore, monthsSaid, payables, pct, php, record, signed, upTo, withoutName } from "./weighedWords";

// ── "if I pay half of pay later how much is left" ───────────────────────
const PART = /\b(half|kalahati|one\s+half|a\s+third|one\s+third|a\s+quarter|one\s+quarter|(\d{1,2})\s*(?:%|percent))\s+(?:of\s+|ng\s+)?(?=\S)/i;

export function partPaidWords(t: string, f: WeighedFacts): string | null {
  const part = /\b(?:pay|repay|settle|clear|paying|bayad\w*)\b/i.test(t) && /\b(?:if|what|how|can|could|should|kung)\b/i.test(t) ? PART.exec(t) : null;
  if (!part || /\bhalf\s+of\s+(?:my\s+)?(?:income|salary|pay|allowance|money|budget)\b/i.test(t)) return null;
  const owed = payables(f).filter((p) => p.outstanding > 0);
  const of = debtNamed(t, owed) ?? (owed.length === 1 && /\b(?:debts?|loans?|credits?|owe|utang|it|balance)\b/i.test(t) ? owed[0]! : null);
  if (!of) return null;
  const said = part[1]!.toLowerCase();
  const share = part[2] ? Number(part[2]) : /third/.test(said) ? 100 / 3 : /quarter/.test(said) ? 25 : 50;
  const pay = Math.round((of.outstanding * share) / 100);
  const wallets = f.reference.wallets.reduce((s, a) => s + f.holds(a), 0);
  const after = wallets - pay;
  const next = dues2(f).find((d) => d.part === "debt" && d.name === of.debt.name);
  const word = part[2] ? `${part[2]}%` : /third/.test(said) ? "A third" : /quarter/.test(said) ? "A quarter" : "Half";
  return [
    `**${php(of.outstanding - pay)} would still be owed on ${of.debt.name}.** ${word} of the ${php(of.outstanding)} is ${php(pay)}.`,
    after >= 0 ? `Your wallets hold ${php(wallets)}, so ${php(after)} would be left in them.` : `Your wallets hold ${signed(wallets)}, ${php(-after)} less than that, so that much cannot be paid from them today.`,
    next && next.due ? (pay >= next.amount ? `It covers the ${php(next.amount)} due on ${day(next.due)}.` : `${php(next.amount)} is due on ${day(next.due)}, so ${php(next.amount - pay)} of it would still be unpaid then, and the lender can add a fee or interest to that.`) : "",
  ].filter(Boolean).join("\n\n");
}

function dues2(f: WeighedFacts): ReturnType<typeof dues> {
  const needs = f.needs();
  return needs ? dues(needs) : [];
}

// ── "how much do I owe vs how much I have" ──────────────────────────────
const OWE_HAVE = /\b(?:owe|debts?|utang)\b.*\b(?:vs\.?|versus|against|compared\s+(?:to|with)|beside|and)\b.*\b(?:have|hold|own|got|money|savings|cash|wallets?|meron)\b|\b(?:have|hold|own|got|money|savings|cash|wallets?)\b.*\b(?:vs\.?|versus|against|compared\s+(?:to|with)|beside|and)\b.*\b(?:owe|debts?|utang)\b|\b(?:enough|kaya)\b.*\bpay\b.*\b(?:everything|all)\s+(?:that\s+)?(?:i|we)\s+owe\b|\bowe\s+more\s+than\s+i\s+(?:have|own|hold)\b/i;

export function oweHoldWords(t: string, f: WeighedFacts): string | null {
  if (!OWE_HAVE.test(t) || /\bowes?\s+(?:me|us)\b/i.test(t) || !/^(?:how|what|do|am|is|show|compare|magkano|can)\b/i.test(t) || figuresIn(t).length > 0 || /\b(?:if|last|paid|pay\s+first|due|budget|chart|graph|who|spen[dt]|income|first)\b/i.test(t)) return null;
  const all = payables(f).filter((p) => p.outstanding > 0);
  const owe = owedTotals(positionsOf(f.debts, f.transactions, f.asOf));
  const wallets = f.reference.wallets.reduce((s, a) => s + f.holds(a), 0);
  const savings = f.reference.savings.reduce((s, a) => s + f.holds(a), 0);
  const held = wallets + savings;
  const gap = held - owe.youOwe;
  return [
    owe.youOwe <= 0 ? `**You owe nothing, and you hold ${signed(held)}.**` : gap >= 0 ? `**You hold ${php(gap)} more than you owe:** ${php(held)} against ${php(owe.youOwe)}.` : `**You owe ${php(-gap)} more than you hold:** ${php(owe.youOwe)} against ${signed(held)}.`,
    ["| | Amount |", "|---|---:|", `| In your wallets | ${signed(wallets)} |`, `| In savings | ${signed(savings)} |`, ...all.map((p) => `| Owed to ${p.debt.name} | ${MINUS}${php(p.outstanding)} |`), `| **${gap >= 0 ? "Left after paying it all" : "Still missing"}** | **${signed(gap)}** |`].join("\n"),
    owe.owedToYou > 0 ? `Others owe you ${php(owe.owedToYou)}, which is not counted here.` : "",
  ].filter(Boolean).join("\n\n");
}

// ── "is 200 a day enough for food" ──────────────────────────────────────
const ENOUGH = /^(?:is|are|would|will|kasya\s+ba|sapat\s+ba)\s+(?:(?:the|ang|a|my)\s+)?(?:\u20b1|php\s*|p)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s+)?(?:a|per|each|every|kada|\/)\s*(day|week|month|araw|linggo|buwan)\s+(?:be\s+)?(?:enough|sufficient|ok(?:ay)?|sapat|kasya|too\s+(?:much|little)|realistic|reasonable)\s+(?:for|on|sa|para\s+sa)\s+(.+)$/i;

export function enoughForWords(t: string, f: WeighedFacts): string | null {
  const m = ENOUGH.exec(t);
  const each = m ? figuresIn(m[1]!)[0] : undefined;
  const of = m ? thingIn(m[3]!.replace(/\b(?:my|the|a|every\s*day|daily)\b/gi, " ").trim(), f.reference) : null;
  if (!m || !each || !of || isEverything(of)) return null;
  const unit = /^(?:week|linggo)$/i.test(m[2]!) ? "week" : /^(?:month|buwan)$/i.test(m[2]!) ? "month" : "day";
  const span = 90;
  const from = addDays(f.asOf, -(span - 1));
  const went = amountOver(of, f.transactions, from, f.asOf);
  const name = thingWords(of);
  if (went <= 0) return `**There is nothing to go by.** Nothing went on ${name} in the last ${span} days.`;
  const perDay = went / span;
  const usual = Math.round(unit === "day" ? perDay : unit === "week" ? perDay * 7 : perDay * 30);
  const gap = each - usual;
  const near = Math.abs(gap) * 20 <= usual;
  return [
    `**${near ? "Just about" : gap > 0 ? "Yes, going by what you usually spend" : "No, not at your usual pace"}.** ${name.charAt(0).toUpperCase()}${name.slice(1)} took ${php(usual)} a ${unit} over the last ${span} days, ${gap === 0 ? "the same" : `${php(Math.abs(gap))} ${gap > 0 ? "less" : "more"} than ${php(each)}`}.`,
    unit === "month" ? "" : `At ${php(each)} a ${unit}, a month comes to ${php(unit === "day" ? each * 30 : Math.round((each * 30) / 7))}; at your usual pace, ${php(Math.round(perDay * 30))}.`,
    `That is ${php(went)} in all since ${formatMedium(from)}.`,
  ].filter(Boolean).join("\n\n");
}

// ── "when did I last have more than 5000" ───────────────────────────────
const HAD = /^(?:when|kailan)\b.*\b(?:last|latest|huli(?:ng)?)\b.*\b(?:have|had|hold|held|hit|reach(?:ed)?|above|over|more|meron|nagka\w*)\b/i;

export function lastHeldWords(t: string, f: WeighedFacts): string | null {
  const said = HAD.test(t) && !/\b(?:spen[dt]|buy|bought|pay|paid|receiv\w*|earn\w*|borrow\w*|owe|income)\b/i.test(t) ? figuresIn(t) : [];
  const sum = said[0];
  if (said.length !== 1 || !sum || sum <= 0) return null;
  const low = t.toLowerCase();
  const named = [...f.reference.wallets, ...f.reference.savings].filter((a) => low.includes(a.trim().toLowerCase())).sort((a, b) => b.length - a.length)[0];
  const names = named ? [named] : /\bsavings?\b/i.test(t) ? f.reference.savings : f.reference.wallets;
  const where = named ?? (/\bsavings?\b/i.test(t) ? "your savings" : "your wallets");
  const byDay = new Map<IsoDate, Centavos>();
  for (const x of live(f.transactions)) {
    if (x.date > f.asOf) continue;
    const moved = names.reduce((s, a) => s + walletBalance([x], a), 0);
    byDay.set(x.date, (byDay.get(x.date) ?? 0) + moved);
  }
  let held = 0;
  let last: { on: IsoDate; held: Centavos } | null = null;
  let most: { on: IsoDate; held: Centavos } | null = null;
  let ended: IsoDate | null = null;
  for (const on of [...byDay.keys()].sort()) {
    held += byDay.get(on)!;
    if (held > sum) {
      last = { on, held };
      ended = null;
    } else if (last && ended === null) ended = on;
    if (!most || held > most.held) most = { on, held };
  }
  if (held > sum) return `**Today.** ${where.charAt(0).toUpperCase()}${where.slice(1)} ${named ? "holds" : "hold"} ${php(held)} now, more than ${php(sum)}.`;
  if (!last) return `**Never, by your entries.** The most in ${where} at the end of a day was ${most ? `${php(most.held)}, on ${formatMedium(most.on)}` : php(0)}.`;
  // The sum stays as it was until the next entry that changes it, so the last such day is the one before it fell.
  const until = ended ? addDays(ended, -1) : last.on;
  return `**${formatMedium(until)}.** ${where.charAt(0).toUpperCase()}${where.slice(1)} held ${php(last.held)} at the end of that day. ${ended ? `It fell to ${php(sum)} or less on ${formatMedium(ended)}, ${daysBetween(ended, f.asOf) === 0 ? "today" : `${many(daysBetween(ended, f.asOf), "day")} ago`}, and ` : ""}${ended ? "" : "It "}is ${signed(held)} now.`;
}

// ── "which expense can I cut to save 1000 a month" ──────────────────────
const CUT = /\b(?:cut|reduce|drop|stop|skip|lower|lessen|give\s+up|bawasan|tipirin)\b/i;
const TO_KEEP = /\b(?:to|so\s+(?:that\s+)?i\s+can|and|para)\s+(?:save|free(?:\s+up)?|keep|have|get|set\s+aside|makaipon|maka\s?tipid)\b/i;

export function cutForWords(t: string, f: WeighedFacts): string | null {
  const said = CUT.test(t) && TO_KEEP.test(t) && /^(?:which|what|where|how|ano|alin)\b/i.test(t) ? figuresIn(t) : [];
  const want = said[0];
  if (said.length !== 1 || !want || want <= 0) return null;
  const marked = new Map(f.reference.spendingTypes.filter((k) => k.necessity === "discretionary").map((k) => [k.name.trim().toLowerCase(), k.name] as const));
  if (marked.size === 0) return null;
  // Whole months only: up to six of them, from the first entry on.
  const months = monthsBefore(f, f.asOf, 6);
  if (months.length === 0) return null;
  const keys = new Set(months.map((m) => m.key));
  const by = new Map<string, Centavos>();
  for (const x of f.reportRows) {
    const name = marked.get(x.item.trim().toLowerCase());
    if (name && keys.has(x.date.slice(0, 7)) && x.type === "Spending" && costOf(x) > 0) by.set(name, (by.get(name) ?? 0) + costOf(x));
  }
  const rows = [...by].map(([name, v]) => ({ name, each: Math.round(v / months.length) })).filter((r) => r.each > 0).sort((a, b) => b.each - a.each);
  const all = rows.reduce((s, r) => s + r.each, 0);
  const span = monthsSaid(months);
  if (rows.length === 0) return `**No want to cut.** Nothing was spent on the kinds marked as wants from ${span}.`;
  const alone = rows.filter((r) => r.each >= want);
  const lead =
    alone.length > 0
      ? `**${alone[0]!.name}, cut by ${pct(want, alone[0]!.each)}%.** It takes about ${php(alone[0]!.each)} a month, so keeping it to ${php(alone[0]!.each - want)} leaves ${php(want)} every month.`
      : all >= want
        ? `**No single want is large enough, but together they are.** They take about ${php(all)} a month, so cutting all of them by ${Math.ceil((want * 100) / all)}% leaves ${php(want)} every month.`
        : `**The wants alone do not reach it.** All of them together take about ${php(all)} a month, ${php(want - all)} less than ${php(want)}. The rest has to come from needs, bills or more coming in.`;
  return [
    lead,
    ["| Wants | A month | Cut needed |", "|---|---:|---:|", ...rows.slice(0, 6).map((r) => `| ${r.name} | ${php(r.each)} | ${r.each >= want ? `${pct(want, r.each)}%` : `not enough alone`} |`)].join("\n"),
    `On average from ${span}. Needs and bills are left out. What is not spent counts as saved only when it is moved to savings or left there.`,
  ].join("\n\n");
}

// ── "how much did my spending drop from november to december" ───────────
const M = String.raw`((?:january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+20\d{2})?|(?:last|this)\s+(?:month|year)|20\d{2})`;
const MOVED = new RegExp(String.raw`\b(?:drop(?:ped)?|go(?:ne)?\s+(?:down|up)|went\s+(?:down|up)|fall|fell|fallen|decreas\w*|increas\w*|r[io]se|risen|grow[ns]?|grew|chang\w*|shr[aiu]nk|climb\w*|jump\w*|lower|higher|better|worse|bumaba|tumaas)\b.*?\bfrom\s+${M}\s+(?:to|until)\s+${M}\b`, "i");

export function movedWords(t: string, f: WeighedFacts): string | null {
  const m = MOVED.exec(t);
  if (!m || !/^(?:how|by|what|did|has|have|is|was|magkano|ilang)\b/i.test(t)) return null;
  let [a, b] = [stretchIn(`in ${m[1]!}`, f.asOf), stretchIn(`in ${m[2]!}`, f.asOf)];
  if (!a || !b || a.from === b.from) return null;
  if (a.from > b.from) [a, b] = [b, a];
  b = upTo(b, f.asOf);
  const before = t.slice(0, m.index);
  const income = /\b(?:income|earnings?|salary|sweldo|sahod|money\s+in)\b/i.test(before);
  const of = thingIn(withoutStretch(before).replace(/\b(?:how\s+much|by|what|percent(?:age)?|did|has|have|is|was|income|earnings?|much|in|%|my|the)\b/gi, " ").trim(), f.reference) ?? { item: null, word: null, group: null, wallet: null };
  if (of.word) return null;
  const sumIn = (s: Stretch): Centavos => (income ? rangeTotals(f.reportRows, s.from, s.to).revenue : isEverything(of) ? rangeTotals(f.reportRows, s.from, s.to).total : amountOver(of, f.reportRows, s.from, s.to));
  const [was, now] = [sumIn(a), sumIn(b)];
  const what = income ? "income" : isEverything(of) ? "spending" : thingWords(of);
  const diff = now - was;
  const What = what.charAt(0).toUpperCase() + what.slice(1);
  if (was === 0 && now === 0) return `**Neither.** There is no ${what} in ${a.name} or ${b.name}.`;
  const lead = diff === 0 ? `**It did not move:** ${php(now)} in both.` : was === 0 ? `**From nothing to ${php(now)}.** There was no ${what} in ${a.name}, so there is no percent to give.` : `**${What} went ${diff < 0 ? "down" : "up"} by ${Math.round((Math.abs(diff) * 100) / was)}%, ${php(Math.abs(diff))} ${diff < 0 ? "less" : "more"}.**`;
  const kinds = new Map<string, Centavos>();
  if (!income && isEverything(of)) for (const x of f.reportRows) {
    const into = x.date >= a.from && x.date <= a.to ? -1 : x.date >= b.from && x.date <= b.to ? 1 : 0;
    if (into !== 0 && x.type === "Spending" && costOf(x) > 0) kinds.set(x.item.trim() || "No category", (kinds.get(x.item.trim() || "No category") ?? 0) + into * costOf(x));
  }
  const top = [...kinds].filter(([, v]) => (diff < 0 ? v < 0 : v > 0)).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 3);
  return [
    lead,
    ["| | Amount |", "|---|---:|", `| ${a.name} | ${php(was)} |`, `| ${b.name}${b.to < f.asOf || b.to.slice(0, 7) !== f.asOf.slice(0, 7) ? "" : " so far"} | ${php(now)} |`, `| Change | ${diff < 0 ? MINUS : "+"}${php(Math.abs(diff))} |`].join("\n"),
    top.length > 0 ? `What ${diff < 0 ? "fell" : "rose"} the most: ${list(top.map(([k, v]) => `${k} by ${php(Math.abs(v))}`))}.` : "",
  ].filter(Boolean).join("\n\n");
}

// ── "how many times did I borrow in 2026", "how many times did I pay pay later" ──
const TIMES = /^(?:how\s+(?:many\s+times|often)|ilang\s+beses)\b/i;

export function debtTimesWords(t: string, f: WeighedFacts): string | null {
  if (!TIMES.test(t) || figuresIn(t.replace(/\b20\d{2}\b/g, " ")).length > 0 || /\b(?:late|missed|lend|lent|owe)\b/i.test(t)) return null;
  const all = payables(f);
  const of = debtNamed(t, all);
  const borrowed = /\b(?:borrow\w*|loan(?:ed)?|umutang|utang|nangutang|draw|drew|drawn|use[d]?)\b/i.test(withoutName(t, of));
  const paid = !borrowed && of !== null && /\b(?:pay|paid|repaid|repay|settle[d]?|binayaran|nagbayad)\b/i.test(t);
  if (!(borrowed && (of || /\b(?:borrow\w*|utang|umutang|nangutang)\b/i.test(t))) && !paid) return null;
  const when = upTo(stretchIn(t, f.asOf) ?? { from: "0001-01-01", to: f.asOf, name: "since your first entry" }, f.asOf);
  if (when.from > f.asOf) return null;
  const ids = new Set((of ? [of] : all).map((p) => p.debt.id));
  const names = new Map(all.map((p) => [p.debt.id, p.debt.name] as const));
  const rows = live(f.transactions).filter((x) => x.date >= when.from && x.date <= when.to && x.debtId !== undefined && ids.has(x.debtId)).sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);
  const span = inWhen(when);
  if (borrowed) {
    const draws = rows.filter((x) => x.debtEffect === "draw");
    if (draws.length === 0) return `**Not once ${span}.** No entry borrowed${of ? ` from ${of.debt.name}` : " anything"}.`;
    const sum = draws.reduce((s, x) => s + x.amount, 0);
    const last = draws[draws.length - 1]!;
    const largest = [...draws].sort((a, b) => b.amount - a.amount)[0]!;
    const by = new Map<string, { n: number; sum: Centavos }>();
    for (const x of draws) {
      const at = by.get(names.get(x.debtId!) ?? "") ?? { n: 0, sum: 0 };
      by.set(names.get(x.debtId!) ?? "", { n: at.n + 1, sum: at.sum + x.amount });
    }
    return [
      `**${many(draws.length, "time")} ${span}, ${php(sum)} in all**${of ? ` from ${of.debt.name}` : ""}, about ${php(Math.round(sum / draws.length))} each.`,
      `The largest was ${php(largest.amount)} on ${formatMedium(largest.date)} (${record(largest)}), and the last ${php(last.amount)} on ${formatMedium(last.date)} (${record(last)}).`,
      by.size > 1 ? ["| From | Times | Borrowed |", "|---|---:|---:|", ...[...by].sort((a, b) => b[1].sum - a[1].sum).map(([k, v]) => `| ${k} | ${v.n} | ${php(v.sum)} |`)].join("\n") : "",
    ].filter(Boolean).join("\n\n");
  }
  // What was paid on one day is one payment: what was borrowed and its interest are two rows of it.
  const paying = rows.filter((x) => x.debtEffect === "repay" || x.debtEffect === "interest" || x.debtEffect === "fee");
  const days = new Map<IsoDate, Centavos>();
  for (const x of paying) days.set(x.date, (days.get(x.date) ?? 0) + x.amount);
  if (days.size === 0) return `**Not once ${span}.** No payment to ${of!.debt.name} is on record.`;
  const sum = [...days.values()].reduce((s, v) => s + v, 0);
  const extra = paying.filter((x) => x.debtEffect !== "repay").reduce((s, x) => s + x.amount, 0);
  const [on, last] = [...days].sort((a, b) => b[0].localeCompare(a[0]))[0]!;
  return `**${many(days.size, "time")} ${span}, ${php(sum)} in all to ${of!.debt.name}.** ${extra > 0 ? `${php(sum - extra)} of it went to what you owed and ${php(extra)} to interest and fees. ` : ""}The last was ${php(last)} on ${formatMedium(on)}. Payments on the same day are counted once.`;
}

/** "When did I last borrow", "when did I last pay pay later", and "when was the last" after the count of them. */
export function lastDebtWords(t: string, f: WeighedFacts): string | null {
  if (!/^(?:when|kailan)\b.*\b(?:last|huli(?:ng)?)\b/i.test(t) || figuresIn(t).length > 0) return null;
  const all = payables(f);
  const of = debtNamed(t, all);
  const borrowed = /\b(?:borrow\w*|umutang|nangutang)\b/i.test(withoutName(t, of));
  if (!borrowed && !(of && /\b(?:pay|paid|repaid|repay|nagbayad)\b/i.test(t))) return null;
  const ids = new Set((of ? [of] : all).map((p) => p.debt.id));
  const last = live(f.transactions)
    .filter((x) => x.date <= f.asOf && x.debtId !== undefined && ids.has(x.debtId) && x.debtEffect === (borrowed ? "draw" : "repay"))
    .sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)[0];
  if (!last) return `**Never, by your entries.** No ${borrowed ? "borrowing" : "payment"}${of ? ` ${borrowed ? "from" : "to"} ${of.debt.name}` : ""} is on record.`;
  const whose = all.find((p) => p.debt.id === last.debtId)?.debt.name ?? "a lender";
  const since = daysBetween(last.date, f.asOf);
  const same = live(f.transactions).filter((x) => x.debtId === last.debtId && x.date === last.date && (borrowed ? x.debtEffect === "draw" : x.debtEffect === "repay" || x.debtEffect === "interest" || x.debtEffect === "fee"));
  const sum = same.reduce((s, x) => s + x.amount, 0);
  return `**${formatMedium(last.date)}, ${since === 0 ? "today" : since === 1 ? "yesterday" : `${since} days ago`}:** ${php(sum)} ${borrowed ? "from" : "paid to"} ${whose} (${list(same.map(record))}).`;
}

// ── "give me 3 reasons why I'm broke" ───────────────────────────────────
const BROKE = /\b(?:why|reasons?|bakit|cause[sd]?|how\s+come)\b.*\b(?:broke|poor|no\s+(?:more\s+)?money|out\s+of\s+(?:money|cash)|(?:always|so|this)\s+(?:broke|short|poor)|short\s+(?:on|of)\s+(?:money|cash)|wala(?:ng)?\s+(?:na\s+)?(?:ako(?:ng)?\s+)?pera|ubos|hirap)\b/i;
const COUNT: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

export function brokeWords(t: string, f: WeighedFacts): string | null {
  if (!BROKE.test(t) || figuresIn(t).some((n) => n > 1_000)) return null;
  const asked = /\b(\d|one|two|three|four|five|six)\s+(?:main\s+|big(?:gest)?\s+|top\s+)?(?:reasons?|things?|causes?)\b/i.exec(t)?.[1]?.toLowerCase();
  const few = Math.min(6, Math.max(1, asked ? (COUNT[asked] ?? Number(asked)) : 3));
  const span = 90;
  const [from, prevFrom, prevTo] = [addDays(f.asOf, -(span - 1)), addDays(f.asOf, -(2 * span - 1)), addDays(f.asOf, -span)];
  const now = rangeTotals(f.reportRows, from, f.asOf);
  const was = rangeTotals(f.reportRows, prevFrom, prevTo);
  if (now.total === 0 && now.revenue === 0) return null;
  const rows = live(f.reportRows).filter((x) => x.date >= from && x.date <= f.asOf && x.type === "Spending" && costOf(x) > 0);
  const marked = new Set(f.reference.spendingTypes.filter((k) => k.necessity === "discretionary").map((k) => k.name.trim().toLowerCase()));
  const wants = new Map<string, Centavos>();
  for (const x of rows) if (marked.has(x.item.trim().toLowerCase())) wants.set(x.item.trim(), (wants.get(x.item.trim()) ?? 0) + costOf(x));
  const want = [...wants.values()].reduce((s, v) => s + v, 0);
  const topWants = [...wants].sort((a, b) => b[1] - a[1]).slice(0, 2);
  const large = [...rows].filter((x) => !marked.has(x.item.trim().toLowerCase()) && costOf(x) * 20 >= now.total).sort((a, b) => costOf(b) - costOf(a)).slice(0, 3);
  const ids = new Set(payables(f).map((p) => p.debt.id));
  const debtRows = live(f.transactions).filter((x) => x.date >= from && x.date <= f.asOf && x.debtId !== undefined && ids.has(x.debtId));
  const sumOf = (effects: readonly string[]): Centavos => debtRows.filter((x) => effects.includes(x.debtEffect ?? "")).reduce((s, x) => s + x.amount, 0);
  const [repaid, drawn, cost] = [sumOf(["repay"]), sumOf(["draw"]), sumOf(["interest", "fee", "charge"])];
  const needs = f.needs();
  const due = needs ? needs.parts.reduce((s, p) => s + p.amount, 0) : 0;
  const held = needs ? Math.max(0, needs.wallets) : 0;
  const reasons: { weight: Centavos; words: string }[] = [];
  if (now.total > now.revenue) reasons.push({ weight: now.total - now.revenue + now.total, words: `**More went out than came in:** ${php(now.total)} spent against ${php(now.revenue)}, ${php(now.total - now.revenue)} more.` });
  if (was.revenue > 0 && now.revenue * 10 < was.revenue * 9) reasons.push({ weight: was.revenue - now.revenue, words: `**Less came in:** ${php(now.revenue)}, ${pct(was.revenue - now.revenue, was.revenue)}% less than the ${php(was.revenue)} of the ${span} days before.` });
  if (want > 0) reasons.push({ weight: want, words: `**Wants took ${php(want)}**, ${pct(want, now.total)}% of what you spent: ${list(topWants.map(([k, v]) => `${k} (${php(v)})`))}.` });
  if (large.length > 0) reasons.push({ weight: large.reduce((s, x) => s + costOf(x), 0), words: `**${large.length === 1 ? "One large payment" : `${large.length} large payments`}:** ${list(large.map((x) => `${php(costOf(x))} for ${x.description.trim() || x.item.trim()} on ${day(x.date)} (${record(x)})`))}.` });
  if (repaid > drawn || cost > 0) reasons.push({ weight: Math.max(0, repaid - drawn) + cost, words: `**Borrowing:** ${php(repaid)} was paid back and ${php(drawn)} newly borrowed${cost > 0 ? `, and ${php(cost)} went to interest and fees, which buy nothing` : ""}.` });
  if (due > held) reasons.push({ weight: due - held, words: `**What is due is more than you hold:** ${php(due)} by ${day(needs!.lastsUntil)}, against ${php(held)} in your wallets.` });
  if (reasons.length === 0) return `**The entries do not show it.** Over the last ${span} days ${php(now.revenue)} came in and ${php(now.total)} went out, and your wallets hold ${php(held)}.`;
  const shown = reasons.sort((a, b) => b.weight - a.weight).slice(0, few);
  return [
    `**${shown.length === 1 ? "The reason" : `The ${shown.length} biggest reasons`}, over the last ${span} days:**`,
    shown.map((r, i) => `${i + 1}. ${r.words}`).join("\n"),
    want > 0 ? `The one you can change today is the wants: half of them is ${php(Math.round(want / 2 / (span / 30)))} a month.` : "",
  ].filter(Boolean).join("\n\n");
}
