/**
 * "Since I stopped Netflix and Spotify, how much have I saved?": what each
 * named bill or subscription really did, from the ledger.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 10 November 2026: "Since I stopped Netflix and Spotify in
 * September, how much have I saved so far? And how much more would I save
 * by the end of the year if I also stop Office 365 today?" The answer
 * counted both as saved, Netflix at Office's price. Spotify was never
 * stopped (paid again in November), and Netflix's last payment was well
 * over a year before, so stopping it saved nothing this year.
 * The question said something untrue, and the answer went along with it.
 *
 * So each one named is looked up: stopped or not, and since when; the last
 * payment and what it usually costs; what stopping it has saved, counted
 * as the monthly payments missed since, and only when it was still being
 * paid when it was stopped; and what stopping it today would save to the
 * end of the year, counted as the payments still to come. The words say
 * plainly where the question was wrong.
 */
import { addDays, daysBetween, daysInMonth, formatMedium } from "./dates";
import { billStatuses } from "./bills";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

/** Stopping, cancelling, or having stopped. */
const STOP = /\b(?:stop|stopped|stopping|cancel\w*|unsubscrib\w*|quit|drop(?:ped)?|end(?:ed)?\s+my|tinigil|itigil|hinto)\b/i;
/** And what it saves or costs. */
const MONEY = /\b(?:sav(?:e|ed|es|ing)|how\s+much|cost|costs|spend|spent|paid|pay|tipid|natipid|makatipid)\b/i;

const IGNORED = /^(?:home|bill|bills|plan|plans|monthly|service|payment|subscription|account|prepaid|postpaid|other|online|payments)$/;

/** Every bill or subscription the message names, by its whole name or a word only it has. */
export function subscriptionsNamed(text: string, names: readonly string[]): string[] {
  const lower = text.toLowerCase();
  const own = (n: string): string[] => n.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !IGNORED.test(w));
  const counts = new Map<string, number>();
  for (const n of names) for (const w of new Set(own(n))) counts.set(w, (counts.get(w) ?? 0) + 1);
  const found = names.filter((n) => {
    const full = n.trim().toLowerCase();
    if (full.length > 2 && new RegExp(`(?<![a-z0-9])${full.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`).test(lower)) return true;
    return own(n).some((w) => counts.get(w) === 1 && new RegExp(`\\b${w}\\b`).test(lower));
  });
  // In the order the message says them.
  const at = (n: string): number => {
    const words = [n.trim().toLowerCase(), ...own(n)];
    const hits = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0);
    return hits.length > 0 ? Math.min(...hits) : Number.MAX_SAFE_INTEGER;
  };
  return [...new Set(found)].sort((a, b) => at(a) - at(b));
}

/** A question about stopping bills or subscriptions and what it saves, naming at least one. */
export function asksSubscriptionStops(text: string, names: readonly string[]): boolean {
  return STOP.test(text) && MONEY.test(text) && subscriptionsNamed(text, names).length > 0;
}

export interface SubscriptionStop {
  readonly name: string;
  readonly stoppedSince: IsoDate | null;
  readonly last: { readonly on: IsoDate; readonly amount: Centavos } | null;
  /** Months with a payment in the year before the last one, so "every month" can be said. */
  readonly paidMonths: number;
  /** Payments missed since it was stopped, and what they come to: only when it was being paid then. */
  readonly missed: number;
  readonly saved: Centavos;
  /** Payments still to come this year if it is stopped today, and what they come to. */
  readonly toCome: number;
  readonly wouldSave: Centavos;
  /** Paid after the day it was marked stopped. */
  readonly paidSince: Centavos;
}

const monthsBetween = (from: IsoDate, to: IsoDate): number =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));

/** The same day of the month, `n` months on, never past the month's end. */
function monthsOn(day: IsoDate, n: number): IsoDate {
  const y0 = Number(day.slice(0, 4));
  const m0 = Number(day.slice(5, 7)) - 1 + n;
  const y = y0 + Math.floor(m0 / 12);
  const m = (m0 % 12) + 1;
  const d = Math.min(Number(day.slice(8, 10)), daysInMonth(y, m));
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function subscriptionStops(
  names: readonly string[],
  transactions: readonly Transaction[],
  stopped: readonly { readonly name: string; readonly since: IsoDate }[],
  asOf: IsoDate,
): SubscriptionStop[] {
  const yearEnd = `${asOf.slice(0, 4)}-12-31`;
  return names.map((name) => {
    const rows = transactions
      .filter((t) => t.type === "Spending" && t.item.trim().toLowerCase() === name.trim().toLowerCase() && t.date <= asOf)
      .sort((a, b) => a.date.localeCompare(b.date));
    const lastRow = rows[rows.length - 1];
    const last = lastRow ? { on: lastRow.date, amount: lastRow.total } : null;
    const since = stopped.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase())?.since ?? null;
    const paidMonths = last ? new Set(rows.filter((t) => t.date > addDays(last.on, -365)).map((t) => t.date.slice(0, 7))).size : 0;
    let missed = 0;
    let paidSince = 0;
    if (since && last) {
      paidSince = rows.filter((t) => t.date > since).reduce((s, t) => s + t.total, 0);
      // Being paid when it was stopped: its last payment within about a month and a half of the stop.
      if (paidSince === 0 && daysBetween(last.on, since) <= 45) {
        for (let k = 1; monthsOn(last.on, k) <= asOf; k += 1) if (monthsOn(last.on, k) > since) missed += 1;
      }
    }
    let toCome = 0;
    if (!since && last && monthsBetween(last.on, asOf) <= 1) {
      for (let k = 1; monthsOn(last.on, k) <= yearEnd; k += 1) if (monthsOn(last.on, k) >= asOf) toCome += 1;
    }
    const amount = last?.amount ?? 0;
    return { name, stoppedSince: since, last, paidMonths, missed, saved: missed * amount, toCome, wouldSave: toCome * amount, paidSince };
  });
}

/** Said plainly, each one on its own line, what the ledger shows first. */
export function subscriptionStopWords(stops: readonly SubscriptionStop[], asOf: IsoDate): string {
  const year = asOf.slice(0, 4);
  const lines = stops.map((s) => {
    const last = s.last ? `last paid ${formatMoney(s.last.amount)} on ${formatMedium(s.last.on)}` : "never paid in the ledger";
    if (s.stoppedSince) {
      if (s.paidSince > 0) return `- **${s.name}**: marked stopped on ${formatMedium(s.stoppedSince)}, but ${formatMoney(s.paidSince)} was paid after that (${last}). Nothing was saved.`;
      if (s.missed > 0) return `- **${s.name}**: stopped on ${formatMedium(s.stoppedSince)}, ${last}. ${s.missed} monthly ${s.missed === 1 ? "payment" : "payments"} not made since: **${formatMoney(s.saved)} saved** so far.`;
      return s.last
        ? `- **${s.name}**: stopped on ${formatMedium(s.stoppedSince)}, but its last payment, ${formatMoney(s.last.amount)} on ${formatMedium(s.last.on)}, was long before that. It was not being paid, so stopping it saved **nothing**.`
        : `- **${s.name}**: stopped on ${formatMedium(s.stoppedSince)}, and never paid in the ledger, so stopping it saved **nothing**.`;
    }
    const note = s.last ? `${last}${s.paidMonths >= 3 ? `, paid in ${s.paidMonths} of the last 12 months` : ""}` : last;
    const would =
      s.toCome > 0
        ? ` Stopped today, the ${s.toCome} ${s.toCome === 1 ? "payment" : "payments"} still to come this year would not be made: **${formatMoney(s.wouldSave)} saved by the end of ${year}**.`
        : s.last
          ? ` No payment of it is still to come this year, so stopping it today saves nothing before the end of ${year}.`
          : "";
    return `- **${s.name} is not stopped**: ${note}.${would}`;
  });
  const savedSoFar = stops.reduce((t, s) => t + s.saved, 0);
  const wouldSave = stops.reduce((t, s) => t + s.wouldSave, 0);
  const sums = [
    stops.some((s) => s.stoppedSince) ? `Saved so far by what is stopped: ${formatMoney(savedSoFar)}.` : "",
    stops.some((s) => s.toCome > 0) ? `Saved by the end of ${year} if what is still running is stopped today: ${formatMoney(wouldSave)}.` : "",
  ].filter(Boolean);
  return [`What the ledger shows for each, as of ${formatMedium(asOf)}:`, ...lines, ...sums].join("\n");
}

/**
 * "Which subscription should I cancel?", "review my subscriptions": which one
 * among all of them, so none is named (22 December 2026). It went to the
 * model, or was answered with what can be set aside.
 */
export function asksWhichToStop(text: string): boolean {
  const t = text.trim();
  if (t.split(/\s+/).length > 30) return false;
  if (!/\b(?:subscriptions?|subs)\b/i.test(t)) return false;
  if (/\b(?:entry|entries|chart|graph|pdf|excel|#\s*\d+|did\s+i|have\s+i|i\s+(?:stopped|cancelled|canceled))\b/i.test(t)) return false;
  const SUBS = "(?:subscriptions?|subs)";
  const END = "(?:cancel\\w*|stop|drop|cut|remove|quit|unsubscribe|let\\s+go|get\\s+rid|keep|worth|itigil|tanggalin)";
  if (new RegExp(`\\b(?:which|what|alin|ano(?:ng)?)\\s+(?:of\\s+(?:my|the|these)\\s+)?${SUBS}\\b[^.?!]*\\b${END}\\b`, "i").test(t)) return true;
  if (new RegExp(`\\b(?:should\\s+i|can\\s+i|could\\s+i|help\\s+me|suggest|recommend)\\s+(?:\\w+\\s+){0,3}?${END}\\b[^.?!]*\\b${SUBS}\\b`, "i").test(t)) return true;
  if (new RegExp(`\\b${SUBS}\\b[^?!]*\\b(?:which|what|alin)\\b[^?!]*\\b${END}\\b`, "i").test(t)) return true;
  return /^\s*(?:please\s+|pls\s+|can\s+you\s+|could\s+you\s+|help\s+me\s+)?(?:review|check|audit|assess|evaluate|look\s+(?:at|over|through)|go\s+(?:over|through))\s+(?:all\s+)?(?:of\s+)?(?:my\s+|the\s+)?(?:subscriptions?|subs)\b/i.test(t);
}

/**
 * Every subscription still running, dearest first by what a year of it costs,
 * with what the ledger can say about each. What it cannot say is whether it is
 * used, so it names what to look at first and leaves the choice.
 */
export function whichToStopWords(transactions: readonly Transaction[], reference: ReferenceLists, asOf: IsoDate): string {
  const subs = billStatuses(transactions, reference, asOf).filter((b) => b.category === "Subscriptions" && b.stopped === undefined);
  const year = asOf.slice(0, 4);
  const paid = subs.filter((b) => b.lastPaid !== undefined);
  const never = subs.filter((b) => b.lastPaid === undefined);
  // Not paid for two months and more: it is on the list and may have ended by itself.
  const quiet = paid.filter((b) => daysBetween(b.lastPaid!, asOf) > 62);
  const running = paid.filter((b) => !quiet.includes(b));
  const bills = billStatuses(transactions, reference, asOf).filter((b) => b.category === "Bills" && b.stopped === undefined && b.lastPaid !== undefined);
  if (running.length === 0) {
    const biggest = [...bills].sort((a, b) => b.lastAmount - a.lastAmount)[0];
    return [
      `**You have no subscription being paid now**, so there is none to cancel.${quiet.length > 0 ? ` ${quiet.map((b) => `${b.item} was last paid on ${formatMedium(b.lastPaid!)}`).join(", ")}.` : ""}`,
      ...(biggest ? [`Your dearest bill is **${biggest.item}**, ${formatMoney(biggest.lastAmount)} on ${formatMedium(biggest.lastPaid!)}. A cheaper plan there is the nearest thing to it.`] : []),
    ].join("\n\n");
  }
  const stops = new Map(subscriptionStops(running.map((b) => b.item), transactions, reference.stopped ?? [], asOf).map((s) => [s.name, s]));
  const from = addDays(asOf, -365);
  const facts = running
    .map((b) => {
      const rows = transactions.filter((t) => t.type === "Spending" && t.item === b.item && t.date <= asOf).sort((x, y) => x.date.localeCompare(y.date));
      const last12 = rows.filter((t) => t.date > from);
      return { b, stop: stops.get(b.item)!, spent: last12.reduce((s, t) => s + t.total, 0), times: last12.length, before: rows[rows.length - 2]?.total ?? null };
    })
    .sort((x, y) => y.b.lastAmount - x.b.lastAmount || y.spent - x.spent);
  const lines = facts.map(({ b, stop, spent, times, before }) => {
    const rose = before !== null && before > 0 && b.lastAmount > before ? `, up from ${formatMoney(before)} the time before` : "";
    const save = stop.toCome > 0 ? ` Stopping it now saves ${formatMoney(stop.wouldSave)} by the end of ${year}.` : "";
    return `- **${b.item}**: ${formatMoney(b.lastAmount)} on ${formatMedium(b.lastPaid!)}${rose}. ${times} ${times === 1 ? "payment" : "payments"} in the last 12 months, ${formatMoney(spent)} in all.${save}`;
  });
  const top = facts[0]!;
  const rises = facts.filter((f) => f !== top && f.before !== null && f.before > 0 && f.b.lastAmount > f.before);
  return [
    facts.length === 1
      ? `**${top.b.item} is the only subscription you are paying.** Whether it stays depends on how much you use it, which the ledger does not show.`
      : `**Look at ${top.b.item} first**: it is the dearest of your ${facts.length} subscriptions. Whether to cancel depends on which you still use, which the ledger does not show.`,
    lines.join("\n"),
    ...(rises.length > 0 ? [`${rises.map((f) => f.b.item).join(" and ")} went up in price too, so ${rises.length === 1 ? "it is" : "they are"} worth a second look.`] : []),
    ...(quiet.length > 0 ? [`${quiet.map((b) => `${b.item} was last paid on ${formatMedium(b.lastPaid!)}`).join(", ")}: if ${quiet.length === 1 ? "it has" : "they have"} ended, press Stop beside it in Settings, Categories so ${quiet.length === 1 ? "it is" : "they are"} no longer expected.`] : []),
    ...(never.length > 0 ? [`${never.map((b) => b.item).join(", ")} ${never.length === 1 ? "is" : "are"} on your list and never paid.`] : []),
    "Once you cancel one with the company, mark it stopped in Settings, Categories.",
  ].join("\n\n");
}
