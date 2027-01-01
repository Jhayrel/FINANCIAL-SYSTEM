/**
 * The Planner from the chat: "plan tuition 9000 on nov 15", "what's
 * planned?", "move the tuition plan to nov 30", "I paid the haircut plan",
 * "skip the trip plan", "remove the gym plan", "put back the trip plan".
 *
 * The owner, 26 October 2026: "Make sure ai can do it all too any type of
 * edit edit add etc". Every one names the Planner or a plan in so many
 * words, so "I plan to spend 1000 on dinner tonight" and "I plan to spend
 * 3000 on a trip next month, what budget should I set?" stay the questions
 * they are (`plannedSpend.ts`). Each change is a card to press.
 */
import { plansBeside } from "./twoPlans";
import { addDays, dayOfWeek, formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { formatMoney, parseAmount, withoutYears, type Centavos } from "./money";
import { protectModels, withoutModelNumbers } from "./modelNumbers";
import { asksForGoal } from "./planGoal";

/** The first letter up, unless the word is written in its own case already: "iPhone" stays "iPhone". */
export const capitalised = (s: string): string => s.replace(/^[a-z](?![A-Z])/, (c) => c.toUpperCase());
import { byWhen, dueFor, inputOf, isSave, kindFromHistory, NO_DATE, planKinds, savesOutOfSpending, plansAsNow, whenOf, type DueKind, type Plan, type PlanInput, type PlannedMonth, type PlanView } from "./planner";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export type PlannerAsk =
  /** What is on the Planner: open by default, or the paid, skipped, removed or overdue ones. */
  | { readonly kind: "list"; readonly which?: "done" | "skipped" | "removed" | "overdue" | undefined }
  /** "Which plan is next?", "what's my next plan": the one to pay first, and the one after it. */
  | { readonly kind: "next" }
  /** "Link #3933 to the tuition plan", "I already paid it": an entry already in the ledger counted as its payment. */
  | { readonly kind: "link"; readonly plan: Plan; readonly records: readonly number[] }
  /** "Unlink #3933 from the tuition plan": that entry no longer counted as its payment. */
  | { readonly kind: "unlink"; readonly plan: Plan; readonly records: readonly number[] }
  /** "Make a goal for the iphone plan": a goal made for it when the card is pressed (planGoal.ts). */
  | { readonly kind: "makeGoal"; readonly plan: Plan }
  /** "Plan the Abra trip again in december": a new open plan copied from a closed one. */
  | { readonly kind: "again"; readonly plan: Plan; readonly due: IsoDate; readonly dueKind: DueKind; readonly amount: Centavos | null }
  /** "If I pay the tuition plan today, will I be short?": what paying it would do, nothing saved. */
  | { readonly kind: "payIf"; readonly plan: Plan; readonly wallet: string }
  /** Skip, move or pay a plan already paid, skipped or removed: said, with how to open it again. */
  | { readonly kind: "closed"; readonly plan: Plan }
  /** "What do you think of my tuition plan?", "can I afford the gifts plan?": an opinion on a plan on the Planner. */
  | { readonly kind: "opinion"; readonly plan: Plan }
  /** "How is the save into maya bank plan?", "status of the tuition plan": where it stands, from its live entries. */
  | { readonly kind: "status"; readonly plan: Plan }
  /** "How much is planned this month?", "what's planned for November?": one month's plans against its budget. */
  | { readonly kind: "month"; readonly year: number; readonly month: number }
  | { readonly kind: "add"; readonly input: PlanInput }
  /** "plan rent 3500 every month": a payment every month is a bill, not a plan (27 October 2026 sweep). */
  | { readonly kind: "recurring"; readonly title: string; readonly amount: Centavos }
  /** "How much should I save a month for the gifts plan?": worked out from the plan (27 October 2026 sweep). */
  | { readonly kind: "saveFor"; readonly plan: Plan }
  | { readonly kind: "move"; readonly plan: Plan; readonly to: IsoDate; readonly toKind: DueKind }
  | { readonly kind: "amount"; readonly plan: Plan; readonly amount: Centavos }
  | { readonly kind: "skip"; readonly plan: Plan }
  | { readonly kind: "remove"; readonly plan: Plan }
  | { readonly kind: "restore"; readonly plan: Plan }
  | { readonly kind: "pay"; readonly plan: Plan; readonly amount: Centavos | null; readonly wallet: string }
  /** Anything else about it: its name, kind, wallet, need or want, safe to spend, goal or note. */
  /** `ask`: the change cannot be made as said ("a saving into maya bank", with three Maya Bank accounts); the question to put instead. */
  | { readonly kind: "edit"; readonly plan: Plan; readonly input: PlanInput; readonly changes: readonly { readonly label: string; readonly before: string; readonly after: string }[]; readonly ask?: string | undefined }
  /** It names a plan that is not there. */
  | { readonly kind: "none"; readonly said: string };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;

/** A day said: "nov 15", "november 15 2026", "the 30th", "next month", "by december", "in 2 weeks". */
export function dayIn(text: string, asOf: IsoDate): IsoDate | null {
  const t = text.toLowerCase();
  const y = Number(asOf.slice(0, 4));
  const m = Number(asOf.slice(5, 7));
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const named = new RegExp(String.raw`\b${MONTH_RE}\.?(?:\s+(\d{1,2})(?:st|nd|rd|th)?)?(?:,?\s+(20\d{2}))?\b`).exec(t);
  if (named && !/^may$/.test(named[1] ?? "") || (named && /\b(?:in|by|on|for|until|till|this|next)\s+may\b/.test(t))) {
    const month = MONTHS.indexOf((named[1] ?? "").slice(0, 3)) + 1;
    let year = named[3] ? Number(named[3]) : y;
    if (!named[3] && month < m) year += 1;
    const day = named[2] ? Math.min(Number(named[2]), 31) : null;
    const date = day ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : lastOfMonth(year, month);
    return date;
  }
  if (/\bnext\s+month\b/.test(t)) return m === 12 ? lastOfMonth(y + 1, 1) : lastOfMonth(y, m + 1);
  if (/\bend of (?:the |this )?month\b/.test(t)) return lastOfMonth(y, m);
  if (/\btomorrow\b/.test(t)) return addDays(asOf, 1);
  // A day gone, read as gone, so the card can say so rather than file it with no date (27 October 2026).
  if (/\b(?:the\s+day\s+before\s+yesterday)\b/.test(t)) return addDays(asOf, -2);
  if (/\b(?:yesterday|kahapon)\b/.test(t)) return addDays(asOf, -1);
  if (/\blast\s+week\b/.test(t)) return addDays(asOf, -7);
  if (/\bnext\s+week\b/.test(t)) return addDays(asOf, 7);
  const span = /\bin\s+(\d{1,2}|a|one|two|three)\s+(days?|weeks?|months?)\b/.exec(t);
  if (span) {
    const n = /^\d+$/.test(span[1] ?? "") ? Number(span[1]) : ({ a: 1, one: 1, two: 2, three: 3 } as Record<string, number>)[span[1] ?? ""] ?? 1;
    return (span[2] ?? "").startsWith("day") ? addDays(asOf, n) : (span[2] ?? "").startsWith("week") ? addDays(asOf, n * 7) : addDays(asOf, n * 30);
  }
  const nth = /\bthe\s+(\d{1,2})(?:st|nd|rd|th)\b/.exec(t);
  if (nth) {
    const day = Number(nth[1]);
    const here = `${asOf.slice(0, 7)}-${String(day).padStart(2, "0")}`;
    return here >= asOf ? here : m === 12 ? `${y + 1}-01-${String(day).padStart(2, "0")}` : `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return null;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** The day it is for, when one is said; null when none is. */
export function dayFor(text: string, asOf: IsoDate): IsoDate | null {
  const t = text.toLowerCase();
  const said = dayIn(t, asOf);
  if (said) return said;
  const y = Number(asOf.slice(0, 4));
  const wd = /\b(?:this\s+|next\s+|on\s+|sa\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(t);
  if (wd) {
    const want = WEEKDAYS.indexOf(wd[1] ?? "");
    const now = dayOfWeek(asOf);
    let ahead = (want - now + 7) % 7;
    if (ahead === 0) ahead = 7;
    return addDays(asOf, ahead);
  }
  // On the Saturday it is the Sunday still to come, and on the Sunday it is that day: the next Saturday is another weekend.
  if (/\bthis\s+weekend\b/.test(t)) return dayOfWeek(asOf) === 0 ? asOf : addDays(asOf, dayOfWeek(asOf) === 6 ? 1 : 6 - dayOfWeek(asOf));
  if (/\bthis\s+week\b/.test(t)) return addDays(asOf, (7 - dayOfWeek(asOf)) % 7 || 7);
  if (/\bthis\s+month\b/.test(t)) return lastOfMonth(y, Number(asOf.slice(5, 7)));
  if (/\bnext\s+year\b/.test(t)) return `${y + 1}-12-31`;
  const year = /\b(?:in|by|for|on|this|sa|of)\s+(20\d{2})\b/.exec(t);
  if (year && Number(year[1]) >= y) return `${year[1]}-12-31`;
  if (/\b(?:christmas|pasko)\b/.test(t)) return `${asOf.slice(5) > "12-25" ? y + 1 : y}-12-25`;
  if (/\bnew\s+year\b/.test(t)) return `${y}-12-31`;
  return null;
}

/**
 * The day said and how much of it: a day ("nov 15", "tomorrow", "friday",
 * "the 30th"), a month ("next month", "in december", "in 2 months"), or a
 * year ("next year", "in 2027"). Null when nothing is said. The owner, 27
 * October 2026: "WHAT IF I DONT HAVE A DAY SPECIFICS YET LIKE NO DATE LIKE NO
 * IDEA WHEN": a month said is a month, not its last day passed off as the
 * day they chose.
 */
export function whenFor(text: string, asOf: IsoDate): { readonly due: IsoDate; readonly kind: DueKind } | null {
  const t = text.toLowerCase();
  if (NO_DAY.test(t) && !new RegExp(String.raw`\b${MONTH_RE}\b|\bnext\s+month\b|\bthis\s+month\b|\b20\d{2}\b`).test(withoutDays(t))) return null;
  const due = dayFor(t, asOf);
  if (due === null) return null;
  const dayish =
    /\b20\d{2}-\d{2}-\d{2}\b|\b(?:tomorrow|bukas|today|tonight|yesterday|kahapon|last\s+week|next\s+week|this\s+week(?:end)?|christmas|pasko|new\s+year|end\s+of\s+(?:the\s+|this\s+)?month)\b|\bin\s+(?:\d{1,2}|a|one|two|three)\s+(?:days?|weeks?)\b|\bthe\s+\d{1,2}(?:st|nd|rd|th)\b|\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.test(t) ||
    new RegExp(String.raw`\b${MONTH_RE}\.?\s+\d{1,2}(?:st|nd|rd|th)?\b(?!\d)`).test(t);
  // A day said but "not sure of the exact day": the month, not the day.
  if (dayish && !NO_DAY.test(t)) return { due, kind: "day" };
  if (!new RegExp(String.raw`\b${MONTH_RE}\b|\bnext\s+month\b|\bthis\s+month\b|\bin\s+\w+\s+months?\b`).test(t) && /\b(?:next\s+year|20\d{2})\b/.test(t)) return { due: dueFor("year", due), kind: "year" };
  return { due: dueFor("month", due), kind: "month" };
}

/**
 * "Move it to the 22nd", "on the 15th", of a plan that has a month: that day
 * of its own month. Counted from today, "the 22nd" of a December plan became
 * September 22 (23 December 2026 sweep). Null when a month, a year or a day
 * from today is said, or the day is over.
 */
export function sameMonthDay(text: string, due: IsoDate, asOf: IsoDate): IsoDate | null {
  const t = text.toLowerCase();
  if (due === NO_DATE || due < asOf || new RegExp(String.raw`\b${MONTH_RE}\b|\b20\d{2}\b|\b(?:this|next|same)\s+(?:month|week|year)\b`).test(t.replace(/\bmay\s+(?:be|i|we)\b/g, " "))) return null;
  const nth = /\b(?:the|on|to|by|sa)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/.exec(t);
  const day = Number(nth?.[1] ?? 0);
  const last = lastOfMonth(Number(due.slice(0, 4)), Number(due.slice(5, 7)));
  if (day < 1 || day > Number(last.slice(8, 10))) return null;
  const at = `${due.slice(0, 7)}-${String(day).padStart(2, "0")}`;
  return at >= asOf ? at : null;
}

/** "No idea when", "the date is unknown", "not sure when", "no date yet", "someday". */
export const NO_DAY =
  /\b(?:date|day|when)\b[^.?!]{0,20}\b(?:unknown|not\s+(?:sure|known|yet|set|final)|tba|tbd|undecided|walang\s+petsa|di\s+pa\s+alam|hindi\s+pa\s+alam)\b|\bnot\s+sure\s+(?:when|what\s+day|of\s+the\s+date)\b|\bno\s+(?:exact\s+)?(?:date|day)(?:\s+yet)?\b|\bno\s+idea\s+(?:when|yet)\b|\bdon'?t\s+know\s+when\b|\bsomeday\b|\bsome\s+day\b|\bundated\b|\banytime\b|\bkahit\s+kailan\b/i;

const NO_DAY_G = new RegExp(NO_DAY.source, "gi");
const withoutDays = (t: string): string => t.replace(NO_DAY_G, " ");

/** A sum said: "9000", "9k", "PHP 9,000". */
export function sumIn(text: string): Centavos | null {
  // "iphone 18 pro max" names a model, not PHP 18.00 (`modelNumbers.ts`). "800 this friday" is 800, never "800th" (23 December 2026 sweep).
  const m = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k)?\b(?!\s*(?:(?:st|nd|rd|th|days?|weeks?|months?)\b|%))/i.exec(withoutModelNumbers(withoutYears(text)).replace(new RegExp(String.raw`\b${MONTH_RE}\.?\s+\d{1,2}(?:st|nd|rd|th)?\b`, "gi"), " "));
  if (!m?.[1]) return null;
  const base = parseAmount(m[1]);
  return base === null || base <= 0 ? null : m[2] ? base * 1000 : base;
}

/*
 * Words that name nothing on their own. "plan the blazer 1500 for december,
 * what do you think?" was answered about "Gift for the baby christening":
 * "for" and "the" made two hits against the blazer's one (2 November 2026,
 * replaying the owner's Nov 1 chat). A verb like "buy" in "Buy blazer" is
 * not the thing either, so "I plan to buy a bag" does not name it.
 */
const NAMES_NOTHING = new Set(["the", "for", "and", "with", "from", "into", "onto", "our", "your", "its", "this", "that", "these", "those", "but", "are", "was", "not", "all", "any", "too", "buy", "get", "pay", "new", "plan", "plans", "some", "her", "his", "their", "them"]);

/** The words of a plan's title that name it; all of them when every one is a small word. */
export const titleWords = (title: string): string[] => {
  const words = title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const naming = words.filter((w) => !NAMES_NOTHING.has(w));
  return naming.length > 0 ? naming : words;
};

/** The plan a sentence names, by the words of its title; the state asked about first. */
/**
 * One letter off, for a long word: a letter more, less, changed, or two side
 * by side swapped. A plan saved as "Motorcylce setup and repair" was never
 * found by "the plan for motorcycle upgrade" (owner, 9 November 2026), so
 * the question went to next month's budget instead.
 */
export function oneOff(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, d[i - 2]![j - 2]! + 1);
      d[i]![j] = best;
    }
  }
  return d[a.length]![b.length]! <= 1;
}

export function planNamed(text: string, plans: readonly Plan[], prefer: readonly Plan["status"][]): Plan | null {
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, " ")} `;
  const said = lower.trim().split(/\s+/);
  const scored = plans
    .map((p) => {
      const words = titleWords(p.title);
      const hits = words.filter((w) => lower.includes(` ${w} `) || lower.includes(` ${w}s `) || said.some((t) => oneOff(t, w))).length;
      return { p, hits, all: words.length > 0 && hits === words.length };
    })
    .filter((s) => s.hits > 0)
    .sort((a, b) => Number(b.all) - Number(a.all) || b.hits - a.hits || prefer.indexOf(a.p.status) - prefer.indexOf(b.p.status) || b.p.due.localeCompare(a.p.due));
  const preferred = scored.find((s) => prefer.includes(s.p.status));
  return (preferred ?? scored[0])?.p ?? null;
}

/**
 * When a plan on the Planner already was said for another time: the day,
 * month or year to offer moving it to, or null when it was said for its own
 * time, for none, or for a time already gone.
 *
 * "I plan to pay my tuition next month" with Tuition on the Planner with no
 * date was answered only "is on the Planner already" (owner's chat, 1
 * November 2026), so it stayed counted nowhere. A month said matches a plan
 * on a day in that month; a day said must be its day.
 */
export function moveSaid(
  plan: Pick<Plan, "due" | "dueKind">,
  said: { readonly due: IsoDate; readonly kind: DueKind } | null,
  asOf: IsoDate,
): { readonly due: IsoDate; readonly kind: DueKind } | null {
  if (!said || said.kind === "none" || said.due === NO_DATE) return null;
  const due = dueFor(said.kind, said.due);
  // A month or year already over, or a day gone, is not somewhere to move a plan to.
  if (due < asOf) return null;
  if (plan.due === NO_DATE) return { due, kind: said.kind };
  const same = said.kind === "day" ? plan.due === due : said.kind === "month" ? plan.due.slice(0, 7) === due.slice(0, 7) : plan.due.slice(0, 4) === due.slice(0, 4);
  return same ? null : { due, kind: said.kind };
}

/** "December 10, 2026", "December 2026", "2027": a time said, in words. */
const saidWhen = (to: { readonly due: IsoDate; readonly kind: DueKind }): string => whenOf({ due: to.due, dueKind: to.kind }).replace(/^Sometime in /, "");

/**
 * A plan said again that is on the Planner already: said back, never added
 * twice. With another time said, what pressing Move does; the card under it
 * is the Planner's own Move, so nothing changes until it is pressed.
 */
export function alreadyPlannedWords(plan: Plan, to: { readonly due: IsoDate; readonly kind: DueKind } | null): string {
  const lead = `"${plan.title}" is on the Planner already: ${formatMoney(plan.amount)} ${byWhen(plan)}, so it is not added again.`;
  if (!to) return `${lead} To change it, say "move the ${plan.title.toLowerCase()} plan to" a day, or open it on the Planner.`;
  return `${lead} ${moveWords(plan, to)}`;
}

/** What moving a plan to the time said does, for the Move card under an answer. */
export function moveWords(plan: Plan, to: { readonly due: IsoDate; readonly kind: DueKind }): string {
  const counted = plan.setAside && !plan.goalId;
  const month = MONTH_NAMES[Number(to.due.slice(5, 7)) - 1] ?? "";
  const counts = !counted || to.kind === "year" ? "" : to.kind === "month" ? `, and it is counted in ${month}'s safe to spend` : `, and it is counted in safe to spend in ${month}`;
  const now = plan.due === NO_DATE ? "With no date it is counted nowhere now. " : "";
  return `You said ${saidWhen(to)}. ${now}Press Move it to have it ${byWhen({ due: to.due, dueKind: to.kind })}${counts}, or leave it as it is.`;
}

/**
 * The open plan a question is about when it does not say "plan": "can I
 * afford my tuition next month?", "can I afford the keychains 2500 in
 * december?". They were answered from today's wallets, with the tuition
 * priced from past entries (PHP 5,000.00) instead of the plan's PHP
 * 9,000.00 (2 November 2026). Its whole name said, with no other price; or
 * part of its name with its own price ("Baguio ... 2000" for "Baguio trip
 * with friends", PHP 2,000.00).
 */
export function planAskedAbout(text: string, plans: readonly Plan[]): Plan | null {
  const open = plans.filter((p) => p.status === "open");
  const plan = planNamed(text, open, ["open"]);
  if (!plan) return null;
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, " ")} `;
  const whole = titleWords(plan.title).every((w) => lower.includes(` ${w} `) || lower.includes(` ${w}s `));
  const amount = sumIn(text);
  if (amount !== null && amount === plan.amount) return plan;
  return whole && amount === null ? plan : null;
}

/*
 * The Planner or a plan by name: "the tuition plan", "my plans", "planned".
 * Not "I plan to pay my registration on the 30th", which is a plan being
 * made (planIntent.ts) and was answered "No plan by that name is on the
 * Planner" (27 October 2026).
 */
const PLANNER = /\b(?:planner|plans|planned|plano)\b|(?<!\b(?:i|we|they|you|to|also|still|really|will|i'?ll|we'?ll)\s)\bplan\b/i;
const QUESTIONISH = /\?\s*$|^\s*(?:what|how|can|could|should|would|will|is|am|do|does)\b/i;
/** Asking for a view of a plan, or whether it can be afforded. */
const OPINION =
  /\b(?:what\s+(?:do|would)\s+you\s+(?:think|say|suggest|recommend)|what'?s\s+your\s+(?:take|opinion|advice|thoughts?)|your\s+(?:opinion|take|advice|thoughts?)|any\s+(?:advice|suggestions?|tips?)|can\s+i\s+(?:still\s+|really\s+|actually\s+|even\s+)?(?:afford|make|manage|pay\s+for)|kaya\s+(?:ko\s+)?ba|ok(?:ay)?\s+lang\s+ba|ano\s+(?:sa\s+tingin|masasabi)\s+mo|is\s+(?:the|my)\b[^.?!]{1,40}\bplan\s+(?:ok(?:ay)?|good|realistic|doable|possible|too\s+much|affordable))\b/i;

/** "How is the ... plan", "how's my ... plan", "status of", "where is ... at", "kumusta". */
const STATUS = /^\s*(?:so\s+)?(?:how\s+(?:is|'?s|are)|how'?s|what'?s\s+the\s+status\s+of|status\s+(?:of|on)|update\s+on|where\s+(?:is|'?s|are)|kumusta(?:\s+na)?|ano\s+na)\b/i;

/** Where a plan stands, from its live entries: what it is, what is paid or moved, what is left, and what counts. */
export function planStatusWords(v: PlanView, linked: readonly Transaction[], asOf: IsoDate, debtName = ""): string {
  const p = v.plan;
  const saving = isSave(p);
  const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
  // Only the entries that still count: one edited into another account is said in `goneNote`.
  const into = (p.into ?? "").trim().toLowerCase();
  const counting = saving ? linked.filter((t) => (t.type === "Transfer" || t.type === "Revenue") && t.toWallet.trim().toLowerCase() === into) : p.debtId ? linked.filter((t) => t.type === "Debt" && t.debtId === p.debtId && t.debtEffect === "repay") : linked;
  const lines = [
    `**${p.title}**: ${formatMoney(p.amount)} ${saving ? `to move into ${p.into}` : p.debtId ? `to pay on ${debtName || "a debt"}` : "to spend"}, ${p.due === NO_DATE ? "with no date yet" : byWhen(p)}.${v.state === "later" ? "" : ` ${v.words}.`}`,
    counting.length > 0
      ? `${saving ? "Moved" : "Paid"} so far: ${formatMoney(v.paid)}, by ${counting.map((t) => `${no(t)} on ${formatMedium(t.date)}`).join(", ")}.`
      : v.state === "paid"
        ? "Marked done with no entry linked."
        : `Nothing ${saving ? "moved" : "paid"} yet.`,
    v.state === "paid" || v.state === "skipped" || v.state === "removed"
      ? ""
      : `${formatMoney(v.left)} left to ${saving ? "move" : "pay"}. ${v.counts ? "Safe to spend holds it back this month." : p.due === NO_DATE ? "With no date it is held back nowhere." : p.setAside ? `It counts in ${MONTH_NAMES[Number(p.due.slice(5, 7)) - 1] ?? "its month"}'s safe to spend.` : "It is not held back in safe to spend."}`,
    v.goneNote,
    p.moves.length > 0 ? `Moved ${p.moves.length === 1 ? "once" : `${p.moves.length} times`}, first planned for ${formatMedium(p.moves[0]!.from)}.` : "",
    v.state === "overdue" ? `It was due ${formatMedium(p.due)}: ${saving ? "move it" : "pay it"}, move the date, or skip it.` : "",
  ];
  void asOf;
  return lines.filter(Boolean).join("\n");
}

/** The open plan to pay first, as the Planner orders them: overdue ones, then by day. One with no date is last. */
export function nextPlans(views: readonly PlanView[]): PlanView[] {
  return views.filter((v) => v.plan.status === "open" && v.left > 0).sort((a, b) => a.plan.due.localeCompare(b.plan.due) || b.left - a.left);
}

/** "Which plan is next?": the first to pay and where it stands, then the one after it. */
export function nextPlanWords(views: readonly PlanView[], asOf: IsoDate): string {
  const [first, second, ...rest] = nextPlans(views);
  if (!first) return "No plan is open, so nothing is next. To add one, say \"plan shoes 1500 on the 30th\".";
  const one = (v: PlanView): string => `${formatMoney(v.left)}${v.left < v.plan.amount ? ` left of ${formatMoney(v.plan.amount)}` : ""}, ${v.plan.due === NO_DATE ? "with no date yet" : `${byWhen(v.plan)}${nearWords(v.plan.due, asOf)}`}`;
  return [
    `**${first.plan.title} is next**: ${one(first)}. ${first.counts ? "Safe to spend holds it back already." : "Safe to spend does not hold it back this month."}`,
    second ? `After it, ${second.plan.title}: ${one(second)}${rest.length > 0 ? `, and ${rest.length} more on the Planner` : ""}.` : "It is the only one open.",
  ].join("\n");
}
function nearWords(due: IsoDate, asOf: IsoDate): string {
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / 86_400_000);
  return days === 0 ? ", today" : days === 1 ? ", tomorrow" : days < 0 ? `, ${-days} ${days === -1 ? "day" : "days"} late` : days <= 60 ? `, in ${days} days` : "";
}

const esc = (v: string): string => v.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A change to a plan other than its date, amount or payment: "rename the
 * trip plan to Baguio trip", "the trip plan is a want", "don't count the
 * trip plan in safe to spend", "the trip plan is Travel", "change the
 * tuition plan to gcash", "note on the trip plan: bring a jacket", "save for
 * the phone plan in Phone fund". Every field the Planner's Edit form has
 * (owner, 26 October 2026: "any type of edit").
 */
function editIn(
  t: string,
  plan: Plan,
  reference: ReferenceLists,
  goals: readonly { readonly id: string; readonly name: string }[],
): { readonly input: PlanInput; readonly changes: { label: string; before: string; after: string }[]; readonly ask?: string } | null {
  // Every field, a plan to pay a debt's line included: built by hand, it lost `debtId` (as the card's change lost `into`, 3 November 2026).
  const input: { -readonly [K in keyof PlanInput]: PlanInput[K] } = { ...inputOf(plan), dueKind: plan.dueKind ?? "day" };
  const changes: { label: string; before: string; after: string }[] = [];

  /*
   * To spend, or to save or move money (P11; owner, 2 November 2026: "what
   * if I edited a plan to buy to plan to save or deposit"). "Make it a
   * deposit to maya bank", "change it to saving into Phone fund", "it's
   * spending, not a saving". Said alone: the rest of the plan is kept.
   */
  const places = [...reference.savings, ...goals.map((g) => g.name), ...reference.wallets];
  // "Make it a deposit", "make the tuition plan a deposit to maya bank", "change it to saving into Phone fund"; for one already saving, "it should go to extra cash".
  const toSave = /\b(?:make|change|turn|switch|set)\b[^.?!]{0,40}?\b(?:a|an|into|to|as)\s+(?:a\s+)?(?:saving|savings|deposit|plan\s+to\s+save|transfer)\b|\b(?:it'?s|is)\s+(?:a\s+)?(?:saving|deposit)\s+(?:to|into|in)\b|\b(?:deposit|save|transfer)\s+it\s+(?:to|into|in)\b/i.test(t) || (isSave(plan) && /\b(?:should\s+go|goes|go|put\s+it|send\s+it)\s+(?:to|into|in)\b|\binto\s+[^.?!]{2,40}\binstead\b/i.test(t));
  const toSpend = isSave(plan) && /\b(?:make\s+it|change\s+it\s+(?:in)?to|it'?s|as)\s+(?:a\s+)?(?:spending|purchase|buy|payment|plan\s+to\s+(?:spend|buy|pay))\b|\bnot\s+(?:a\s+)?(?:saving|deposit)\b/i.test(t);
  if (toSave) {
    const lower = ` ${t.toLowerCase().replace(/[^a-z0-9()]+/g, " ")} `;
    const found = places
      .map((n) => ({ n, keys: [n.toLowerCase().replace(/[^a-z0-9()]+/g, " ").trim(), n.replace(/\s*\(.*\)\s*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()] }))
      .flatMap(({ n, keys }) => keys.filter((k) => k.length >= 3 && lower.includes(` ${k} `)).map((k) => ({ n, k })))
      .sort((a, b) => b.k.length - a.k.length);
    /*
     * "Maya Bank" is three accounts: the first of them, Maya Bank (Drone),
     * was taken for the owner's Personal savings (3 November 2026). Several
     * by the same words: the one the plan's notes name, else none, and the
     * owner picks it on the form.
     */
    const tied = [...new Set(found.filter((f) => f.k.length === (found[0]?.k.length ?? 0)).map((f) => f.n))];
    const noted = tied.filter((n) => plan.notes.toLowerCase().includes(n.toLowerCase()));
    const into = tied.length === 1 ? tied[0] : noted.length === 1 ? noted[0] : undefined;
    if (!into && tied.length > 1) {
      changes.push({ label: "Plan to", before: isSave(plan) ? `Save into ${plan.into}` : "Spend", after: `Save into ${tied.join(" or ")}: say which` });
      return { input: inputOf(plan), changes, ask: `Which one: ${tied.join(", ")}? Say the whole name, for example "make the ${plan.title.toLowerCase()} plan a saving into ${tied[0]!.toLowerCase()}".` };
    }
    if (into && into !== plan.into) {
      changes.push({ label: "Plan to", before: isSave(plan) ? `Save into ${plan.into}` : "Spend", after: `Save into ${into}` });
      input.into = into;
      input.item = "";
      input.goalId = undefined;
      input.setAside = savesOutOfSpending({ into, wallet: plan.wallet }, reference.wallets);
      return { input, changes };
    }
  }
  if (toSpend) {
    changes.push({ label: "Plan to", before: `Save into ${plan.into}`, after: "Spend" });
    input.into = undefined;
    return { input, changes };
  }
  const counted = (b: boolean): string => (b ? "Counted in its month" : "Not counted");
  const ownWords = new Set(plan.title.toLowerCase().split(/[^a-z0-9]+/));

  const renamed = /\b(?:rename|re-name|call)\b[^.?!]*?\b(?:to|as)\s+["']?(.+?)["']?\s*[.!]?\s*$/i.exec(t);
  if (renamed?.[1] && /\b(?:rename|re-name)\b|\bcall\s+(?:it|the\s+\w+(?:\s+\w+)?\s+plan)\b/i.test(t)) {
    const title = renamed[1].trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 80);
    if (title && title !== plan.title) {
      changes.push({ label: "Name", before: plan.title, after: title });
      input.title = title;
    }
  }
  const nw = /\b(?:is|as|it'?s|mark\w*(?:\s+it)?|make\s+it|change\s+it\s+to|just)\s+(?:a\s+|only\s+a\s+)?(want|need)\b/i.exec(t);
  if (nw && (nw[1]?.toLowerCase() === "need") !== plan.need) {
    input.need = nw[1]?.toLowerCase() === "need";
    changes.push({ label: "Need or want", before: plan.need ? "A need" : "A want", after: input.need ? "A need" : "A want" });
  }
  const off = /\b(?:don'?t|do\s+not|stop|no\s+longer|never)\s+count(?:ing)?\b|\bnot\s+(?:be\s+)?counted\b|\b(?:take|leave)\b[^.?!]{0,30}\bout\s+of\s+safe\s+to\s+spend\b/i.test(t);
  const on = !off && /\b(?:count|set\s+aside)\b[^.?!]{0,40}\b(?:in|from)\s+safe\s+to\s+spend\b|\bcount\s+it\b/i.test(t);
  if ((off && plan.setAside) || (on && !plan.setAside && !plan.goalId)) {
    input.setAside = on;
    changes.push({ label: "Safe to spend", before: counted(plan.setAside), after: counted(on) });
  }
  const kind = planKinds(reference).options.find((k) => k.toLowerCase() !== plan.item.toLowerCase() && !ownWords.has(k.toLowerCase()) && new RegExp(`\\b${esc(k)}\\b`, "i").test(t));
  if (kind && /\b(?:kind|is|as|under|file\w*|categor\w*|put\s+it\s+(?:in|under)|type)\b/i.test(t)) {
    changes.push({ label: "Kind", before: plan.item || "Not said", after: kind });
    input.item = kind;
  }
  const goal = goals.find((g) => new RegExp(`\\b${esc(g.name)}\\b`, "i").test(t));
  if (goal && goal.id !== plan.goalId && /\b(?:link|save|saving|connect|goal|in|into|from)\b/i.test(t)) {
    changes.push({ label: "Goal", before: plan.goalId ? "Another goal" : "Not saved in a goal", after: goal.name });
    input.goalId = goal.id;
    input.wallet = goal.name;
    input.setAside = false;
  } else {
    const wallet = [...reference.wallets, ...reference.savings].find((w) => w.toLowerCase() !== plan.wallet.toLowerCase() && new RegExp(`\\b${esc(w)}\\b`, "i").test(t));
    if (wallet && /\b(?:change|switch|use|set|take\s+it\s+from|come\s+from|pay\s+(?:it\s+)?with|from)\b/i.test(t) && !/\b(?:paid|i\s+pay|settle|already)\b/i.test(t)) {
      changes.push({ label: "Pay from", before: plan.wallet || "Not decided", after: wallet });
      input.wallet = wallet;
    }
  }
  // "The trip plan has no date yet", "no idea when for the phone plan": the date taken away.
  if (NO_DAY.test(t) && plan.due !== NO_DATE) {
    changes.push({ label: "Pay by", before: whenOf(plan), after: "No date yet" });
    input.due = NO_DATE;
    input.dueKind = "none";
  }
  const note = /\bnotes?\b[^:]{0,40}:\s*(.+)$/i.exec(t) ?? /\b(?:add|put|write)\s+(?:a\s+)?note\b[^.?!]*?\b(?:saying|that)\s+(.+)$/i.exec(t);
  if (note?.[1]) {
    const notes = note[1].trim().slice(0, 300);
    changes.push({ label: "Notes", before: plan.notes || "None", after: notes });
    input.notes = notes;
  }
  return changes.length > 0 ? { input, changes } : null;
}

/** Money already moved for a plan to save: "I deposited", "transferred 3000", "I already moved it". */
const DID_SAVE = /\b(?:deposited|transferred|saved)\b|\b(?:i|we|already)\s+(?:already\s+)?(?:moved|sent|put)\b/i;

export function readPlannerAsk(
  text: string,
  context: {
    readonly plans: readonly Plan[];
    readonly reference: ReferenceLists;
    readonly transactions: readonly Transaction[];
    readonly asOf: IsoDate;
    /** Goal accounts, for "save for the phone plan in Phone fund". */
    readonly goals?: readonly { readonly id: string; readonly name: string }[] | undefined;
    /**
     * The plan the conversation is about: the one just added, changed or
     * asked about. "Move it to march", "skip it", "I paid it" mean it when
     * no plan is named (owner, 27 October 2026: "all things the plan can do
     * ai can do it too").
     */
    readonly focus?: Plan | null | undefined;
  },
): PlannerAsk | null {
  const t = text.trim();
  /*
   * Thirty words keeps an essay from being read as a command. A question
   * whether a plan can be afforded may run longer, with its conditions said
   * ("if I pay my Globe wifi and keep going to the gym twice a week, can I
   * still afford the keychains in December without touching my savings?",
   * 46 words, owner, 10 November 2026): up to sixty for that alone.
   */
  const words = t.split(/\s+/).length;
  if (!t || words > 60 || (words > 30 && !OPINION.test(t))) return null;
  const { reference, transactions, asOf } = context;
  /*
   * As the Planner shows them: a plan marked done whose payment was binned is
   * open again (`statusNow`). Read as stored, "Save into Maya Bank" was paid
   * already to the chat while the Planner showed it open (3 November 2026).
   */
  const plans = plansAsNow(context.plans, transactions);
  const focus = context.focus ? (plansAsNow([context.focus], transactions)[0] ?? null) : null;
  // "it", "that", "this one" with something to do to it, and no plan named.
  const pointsAt =
    focus !== null &&
    // "This saturday" is a day, never "this plan" ("plan dinner 800 this saturday", 23 December 2026 sweep).
    /\b(?:it|its|it'?s|that|this(?!\s+(?:coming\s+)?(?:week(?:end)?|month|year|(?:mon|tues?|wednes|thurs?|fri|satur|sun)day|morning|afternoon|evening)\b)(?:\s+one)?)\b/i.test(t) &&
    /\b(?:move|moved|push|postpone|resched\w*|delay|extend|skip|cancel|remove|delete|drop|pay|paid|settle|put|bring|restore|reopen|rename|call|make|change|set|update|link|unlink|count\w*|want|need|note|save|saved|deposited|transferred|afford|think|again|mark\w*|done|worth)\b/i.test(t) &&
    planNamed(t, plans, ["open", "done", "skipped", "removed"]) === null;
  const named = (list: readonly Plan[], prefer: readonly Plan["status"][]): Plan | null =>
    planNamed(t, list, prefer) ?? (pointsAt && focus && list.some((p) => p.id === focus.id) && prefer.includes(focus.status) ? focus : null);

  /*
   * One month's plans: "how much is planned this month?", "what's planned
   * for November?". It was answered with the month's summary (27 October
   * 2026 sweep), with nothing about the plans.
   */
  {
    // "may plano ba ako" is Filipino "is there", not May: May only after "in", "by", "this" and the like, as `dayIn` reads it (27 October 2026 sweep).
    const named = MONTH_NAMES.findIndex((m) => (m === "May" ? /\b(?:in|by|on|for|until|till|this|next|sa)\s+may\b/i : new RegExp(`\\b${m.slice(0, 3)}(?:${m.slice(3)})?\\b`, "i")).test(t));
    // "how much is left after my plans?" is this month's (27 October 2026 sweep).
    const afterPlans = /\b(?:left|free|remain\w*|natira|matitira)\b[^.?!]{0,20}\bafter\s+(?:all\s+)?(?:my|the|these|those)?\s*plans\b/i.test(t);
    const aboutMonth = /\b(?:this|next|ngayong|sa\s+susunod\s+na)\s+(?:month|buwan)\b/i.test(t) || named >= 0 || afterPlans;
    // "planned" or "plans", never "plan": "I plan next month to get an iphone, what do you think?" is a new plan, asked about (27 October 2026).
    // "may plano ba ako next month?", "ano mga plano ko sa november?": the same, in Filipino.
    const asksHowMuch = /\b(?:how\s+much|magkano|total|what(?:'s|\s+is|\s+are)?)\b[^.?!]{0,30}\b(?:planned|plans)\b/i.test(t) || /\b(?:planned|plans)\b[^.?!]{0,12}\b(?:for|in|this|next)\b/i.test(t) || /\b(?:may|meron|merong|ano(?:ng)?|ilan(?:g)?)\b[^.?!]{0,20}\bplano\b/i.test(t);
    const tellsAPlan = /\b(?:i|we)\s+(?:plan|am\s+planning|'m\s+planning|m\s+planning|want|will|'ll)\b|\b(?:to\s+)?(?:buy|get|purchase|order|book)\b/i.test(t);
    if (aboutMonth && asksHowMuch && !tellsAPlan && !/\b(?:add|move|skip|remove|delete|pay|paid|plan\s+(?:a|an|my|the)?\s*\w+\s+\d)\b/i.test(t) && !/\d{3,}/.test(t)) {
      const y = Number(asOf.slice(0, 4));
      const m = Number(asOf.slice(5, 7));
      if (named >= 0) {
        const month = named + 1;
        return { kind: "month", year: month < m ? y + 1 : y, month };
      }
      return /\bnext\b|susunod/i.test(t) ? { kind: "month", year: m === 12 ? y + 1 : y, month: m === 12 ? 1 : m + 1 } : { kind: "month", year: y, month: m };
    }
  }

  // The Planner's tabs, asked for: "which plans are done?", "show skipped plans", "overdue plans" (27 October 2026).
  {
    const which = /\b(?:overdue|late|past\s+due)\b/i.test(t) ? "overdue" : /\bskipped\b/i.test(t) ? "skipped" : /\bremoved|deleted\b/i.test(t) ? "removed" : /\b(?:done|paid|finished|completed)\b/i.test(t) ? "done" : null;
    if (which && /\bplans\b|\bplan\s+list\b|\bplanner\b/i.test(t) && /\b(?:what|which|show|list|any|see|my|ilan|ano)\b/i.test(t) && !/\b(?:add|move|skip\s+the|remove\s+the|delete\s+the|link|unlink)\b/i.test(t)) return { kind: "list", which };
  }

  // "Which plan is next?", "what's my next plan", "what plan do I pay first": before the list, which it was given or nothing at all.
  if (
    /\b(?:what|which|when|ano|alin|show)\b[^.?!]{0,30}\b(?:next|first|nearest|soonest|susunod|unang)\b[^.?!]{0,20}\bplan\b|\b(?:what|which|ano|alin)\s+(?:is\s+)?(?:the\s+|my\s+)?plan\b[^.?!]{0,30}\b(?:next|first|soonest|nearest|susunod)\b/i.test(t) &&
    !/\bnext\s+(?:month|week|year|payday)\b/i.test(t) &&
    !/\b(?:add|move|skip|remove|delete|make|set|change|data|phone|health|insurance)\b/i.test(t) &&
    !/\d/.test(t)
  ) {
    return { kind: "next" };
  }

  // "What's planned?", "show my planner", "what plans are due this week?"
  if ((/\b(?:what(?:'s| is| do i have)?|show|list|any|see|check)\b[^.?!]{0,30}\b(?:planned|planner|plans)\b/i.test(t) || /\b(?:may|meron|merong|ano(?:ng)?|ilan(?:g)?)\b[^.?!]{0,20}\bplano\b/i.test(t)) && !/\b(?:add|move|skip|remove|delete|pay|paid)\b/i.test(t)) {
    return { kind: "list" };
  }

  // "Plan the Abra trip again in december 8000": the Planner's "Plan it again", for a paid or skipped one.
  if (/\bagain\b|\brepeat\b|\bonce\s+more\b|\bulit\b/i.test(t) && /\b(?:plan|do|book|buy|have|go|add|schedule)\b/i.test(t)) {
    const plan = named(plans.filter((p) => p.status !== "open"), ["done", "skipped", "removed"]);
    if (plan) {
      const when = NO_DAY.test(t) ? null : whenFor(t, asOf);
      return { kind: "again", plan, due: when?.due ?? NO_DATE, dueKind: when?.kind ?? "none", amount: sumIn(t.replace(/#\s?\d+/g, " ")) };
    }
  }

  // Adding: "plan tuition 9000 on nov 15", "add a new phone 25k by march 2027 to my planner".
  const adds =
    // "Plan to buy shoes 1500 on aug 30" is the same order (21 December 2026 sweep, "What was it for?"); "plan to save" is a saving.
    /^\s*(?:please\s+|pls\s+)?(?:plan|schedule)\s+(?!to\b)/i.test(t) ||
    // A debt is paid on a plan of its own, made where the credit line is read (planDebt.test.ts).
    (/^\s*(?:please\s+|pls\s+)?plan\s+to\s+(?:buy|pay(?:\s+for)?|get|purchase|book|order|renew)\s+\S/i.test(t) && !/\b(?:credit|loan|debt|utang|paylater|later)\b/i.test(t)) ||
    // "add christmas party contribution 300 dec 18 as a plan": the whole thing, not just "Christmas".
    /^\s*(?:please\s+|pls\s+)?(?:add|put|save)\s+(?!it\b|that\b|this\b|them\b).+\b(?:as\s+a\s+plan|to\s+(?:my|the)\s+plans)\b/i.test(t) ||
    // "New phone 15000 in january add to planner": with or without "my" (it was an entry asked for its wallet).
    /\b(?:to|in|into|on)\s+(?:(?:my|the)\s+)?planner\b|\badd\s+(?:a\s+)?(?:new\s+)?plan\b|\bnew\s+plan\b|^\s*remind\s+me\s+to\s+pay\b/i.test(t);
  if (adds && !QUESTIONISH.test(t)) {
    const amount = sumIn(t);
    // The day, month or year said; with none, no date (counted nowhere until it has one). "Today" is today.
    const today = /\b(?:today|tonight|ngayon)\b/i.test(t) ? { due: asOf, kind: "day" as const } : null;
    const when = today ?? whenFor(t, asOf);
    const due = when?.due ?? NO_DATE;
    const monthly = /\b(?:every|each|per|a)\s+month\b|\bmonthly\b|\bkada\s+buwan\b|\bbuwan[- ]buwan\b/i.test(t);
    const wallet = [...reference.wallets, ...reference.savings].find((w) => new RegExp(`\\b(?:from|using|with|via)\\s+${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t)) ?? "";
    // "plan iphone 18 pro max 80000": the model number stays in the name (`modelNumbers.ts`).
    const models = protectModels(t);
    const title = models.restore(models.text
      .replace(/^\s*(?:please\s+|pls\s+)?(?:plan\s+to\s+(?:buy|pay(?:\s+for)?|get|purchase|book|order|renew)|plan|schedule|add|put|remind\s+me\s+to\s+pay)\s+/i, "")
      // The account it comes from, whole: "from wallet b" left "b" in the name.
      .replace(wallet ? new RegExp(String.raw`\b(?:from|using|with|via)\s+${wallet.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\b`, "gi") : /$^/, " ")
      .replace(/\b(?:(?:add|put|save)\s+(?:(?:it|this|that)\s+)?)?(?:to|in|into|on)\s+(?:(?:my|the)\s+)?planner\b/gi, " ")
      .replace(/\b(?:a\s+)?(?:new\s+)?plan\s+(?:for\s+)?/gi, " ")
      // "add a plan to buy shoes" is Shoes, not "To buy shoes" (22 December 2026 sweep).
      .replace(/^\s*to\s+(?:(?:buy|pay(?:\s+for)?|get|purchase|book|order|renew)\s+)?/i, " ")
      // "remind me to pay water on the 5th 200" is Water, not "Water on the 5th" (1 January 2027, read ahead).
      .replace(/\b(?:on|by|before|until|every|due|sa)\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\b(?:\s+of\s+(?:the|this|next|every|each)\s+month)?/gi, " ")
      .replace(/(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?\b/gi, " ")
      .replace(new RegExp(String.raw`\b(?:on|by|for|in|until|before|this|next)?\s*${MONTH_RE}\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?:,?\s+20\d{2})?\b`, "gi"), " ")
      .replace(/\b(?:by|on|for|in|due|before)?\s*(?:next\s+(?:month|week|year)|this\s+(?:month|year)|end of (?:the |this )?month|tomorrow|(?:the\s+day\s+before\s+)?yesterday|kahapon|last\s+week|in\s+\w+\s+(?:days?|weeks?|months?)|in\s+20\d{2})\b/gi, " ")
      // "plan shoes 1500 on friday" is Shoes, not "Shoes on friday" (23 December 2026 sweep).
      .replace(/\b(?:(?:by|on|for|in|due|before|until|sa)\s+)?(?:(?:this|next|coming|this\s+coming)\s+)?(?:(?:mon|tues?|wednes|thurs?|fri|satur|sun)day|weekend)(?:\s+(?:morning|afternoon|evening|night))?(?!['’]s)\b/gi, " ")
      // "a phone 9000 sometime in january" is a Phone, not "Phone sometime" (21 December 2026 sweep).
      .replace(/\b(?:some\s*time(?:\s+(?:soon|later))?|someday|some\s+day|eventually|soon|anytime|any\s+time)\b/gi, " ")
      .replace(NO_DAY_G, " ")
      .replace(/\b(?:from|using|with|via)\s+\S+/gi, " ")
      .replace(/\b(?:as\s+a\s+plan|to\s+(?:my|the)\s+plans)\b/gi, " ")
      .replace(/\b(?:today|tonight|ngayon|(?:every|each|per)\s+month|monthly|kada\s+buwan|buwan[- ]buwan)\b/gi, " ")
      .replace(/\b(?:pesos?|php|worth|to pay|due)\b/gi, " ")
      .replace(/[,.:;!]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      /*
       * Small words only where they hang off an end: "birthday gift for
       * mama" keeps its "for" (it read "Birthday gift mama"), "for the trip"
       * loses it.
       */
      .replace(/^(?:(?:for|by|on|the|my|a|an|of|pay|in)\s+)+/i, "")
      .replace(/(?:\s+(?:for|by|on|the|my|a|an|of|in|and|to))+$/i, "")
      .trim()).replace(/\s+/g, " ").trim();
    // Two in one sentence are read as two (`readPlanIntent`).
    if (amount === null || !title || plansBeside(t)) return null;
    if (monthly) return { kind: "recurring", title: capitalised(title), amount };
    const kinds = planKinds(reference).options;
    const name = capitalised(title);
    const recurring = [...reference.bills, ...reference.subscriptions].some((b) => b.toLowerCase() === (kindFromHistory(name, transactions, kinds, amount) ?? "").toLowerCase());
    return {
      kind: "add",
      input: { title: name, amount, due, dueKind: when?.kind ?? "none", item: kindFromHistory(name, transactions, kinds, amount) ?? "", wallet, need: !/\b(?:want|treat|gadget|trip|vacation|concert)\b/i.test(t), setAside: !recurring, notes: "" },
    };
  }

  /*
   * "The tuition is 9500 now": a price changed, said of an open plan by its
   * name without the word "plan". It was read as a PHP 9,500.00 School entry
   * (27 October 2026 sweep). Only with "now" or "costs", and only when what
   * is named is that plan's whole name, so "tuition 9500" stays an entry.
   */
  const priced = /^\s*(?:the\s+|my\s+)?([a-z][a-z0-9 '-]{1,40}?)\s+(?:is\s+now|now\s+costs?|costs?\s+now|is|costs?|will\s+cost)\s+(?:now\s+)?(?:₱|php\s*|p\s*)?[\d,.]+\s*k?\s*(?:now|na)?\s*[.!]?\s*$/i.exec(t);
  if (priced?.[1] && /\b(?:now|na|costs?)\b/i.test(t)) {
    const subject = priced[1].toLowerCase().replace(/\s+plan$/, "").trim();
    const plan = plans.find((p) => p.status === "open" && p.title.toLowerCase().trim() === subject);
    const amount = sumIn(t);
    if (plan && amount !== null && amount > 0 && amount !== plan.amount) return { kind: "amount", plan, amount };
  }

  /*
   * A phone plan, a data plan, an insurance plan: a bill, not the Planner.
   * "paid my phone plan 999 gcash" was offered as paying the "New phone"
   * plan (27 October 2026 sweep). Kept when a plan on the Planner is called
   * that.
   */
  const notPlanner = /\b(?:phone|mobile|cell|postpaid|prepaid|data|internet|wifi|wi-fi|fiber|fibre|broadband|load|insurance|health|life|hmo|installment|instalment|payment|unli|globe|smart|dito|sun|tnt|gomo|meal|family|streaming|netflix|spotify)\s+plans?\b/gi;
  // "pay the new phone plan": a plan called New phone is still the Planner's.
  const kept = plans.some((p) => p.status === "open" && (new RegExp(notPlanner.source, "i").test(p.title) || new RegExp(`\\b${p.title.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+plans?\\b`, "i").test(t)));
  const plannerSaid = PLANNER.test(kept ? t : t.replace(notPlanner, " "));
  if (!plannerSaid && !pointsAt && OPINION.test(t)) {
    const plan = planAskedAbout(t, plans);
    if (plan) return { kind: "opinion", plan };
  }
  /*
   * "Move groceries to the 28th", "postpone the trip to friday": a plan by
   * its whole name and a day still to come, with nothing of an entry's, whose
   * day is gone. Without the word "plan" it went to the model (23 December
   * 2026 sweep).
   */
  if (!plannerSaid && !pointsAt && !/\?\s*$|#\s*\d|\b(?:entry|entries|transactions?|records?|allocations?|budget|limit|money)\b/i.test(t)) {
    const moving = /^\s*(?:(?:please|pls|can\s+you|could\s+you)\s+)*(?:move|push|postpone|resched\w*|delay)\s+(?:the\s+|my\s+)?(.{2,40}?)\s+(?:back\s+)?(?:to|until|till|by|on|for|sa)\s+.{2,30}$/i.exec(t)?.[1]?.toLowerCase().trim();
    const plan = moving ? plans.find((p) => p.status === "open" && p.title.toLowerCase().trim() === moving) : undefined;
    const inMonth = plan ? sameMonthDay(t, plan.due, asOf) : null;
    const when = plan ? (inMonth ? { due: inMonth, kind: "day" as const } : whenFor(t, asOf)) : null;
    if (plan && when && when.due >= asOf) return { kind: "move", plan, to: when.due, toKind: when.kind };
    // "Skip groceries": the same, when nothing recurring has that name.
    const skipped = /^\s*(?:(?:please|pls|let'?s|i'?ll)\s+)*skip\s+(?:the\s+|my\s+)?(.{2,40}?)(?:\s+(?:na|muna|for\s+now|this\s+time))?\s*[.!]*$/i.exec(t)?.[1]?.toLowerCase().trim();
    const off = skipped && ![...reference.bills, ...reference.subscriptions].some((b) => b.toLowerCase() === skipped) ? plans.find((p) => p.status === "open" && p.title.toLowerCase().trim() === skipped) : undefined;
    if (off) return { kind: "skip", plan: off };
  }
  if (!plannerSaid && !pointsAt) return null;
  /*
   * Where a plan stands: "how is the save into maya bank plan?" was answered
   * with the month's summary (3 November 2026).
   */
  // "How much is the groceries plan?", "when is it due", "is it set aside?": where it stands says all of those.
  const asksOfIt = /^\s*(?:so\s+|and\s+|ok\s+)?(?:how\s+much\s+(?:is|was|are|do\s+i\s+(?:still\s+)?(?:need|have\s+to\s+pay|owe))\b|when\s+(?:is|are|do\s+i\s+pay)\b|(?:is|was)\s+[^?]{2,40}\b(?:set\s+aside|counted|held\s+back|due|overdue|late)\b|magkano\b|kailan\b)/i.test(t) && !/\b(?:if|save|saving\s+a|per\s+month|a\s+month|a\s+week|should|can|could|afford)\b/i.test(t);
  if ((STATUS.test(t) || asksOfIt) && !OPINION.test(t)) {
    const plan = named(plans, ["open", "done", "skipped", "removed"]);
    if (plan) return { kind: "status", plan };
  }
  const open = plans.filter((p) => p.status === "open");

  /*
   * Payments already in the ledger, counted as the plan's or no longer: the
   * Planner's "Link a payment I added" and Unlink, said ("link #3933 to the
   * tuition plan", "#3950 was the payment for it", "unlink #3933").
   */
  const records = [...t.matchAll(/#\s?(\d{1,5})\b/g)].map((m) => Number(m[1]));
  if (/\bunlink\b|\b(?:not|isn'?t|wasn'?t)\s+(?:a\s+|the\s+)?payment\s+for\b|\b(?:remove|take\s+off)\s+(?:the\s+)?(?:payment|link)\b/i.test(t)) {
    const plan = named(plans, ["open", "done"]);
    return plan ? { kind: "unlink", plan, records } : { kind: "none", said: t };
  }
  if (/\blink\b|\b(?:was|is)\s+(?:the\s+|its\s+)?payment\s+for\b|\bpaid\s+(?:it\s+|for\s+it\s+)?(?:with|by|using|in)\s+#|\balready\s+(?:paid|entered|recorded|added)\b/i.test(t) || (records.length > 0 && /\b(?:paid|payment)\b/i.test(t))) {
    const plan = named(plans, ["open", "done"]);
    if (plan) return { kind: "link", plan, records };
  }


  if (/\b(?:how\s+much|magkano)\b[^.?!]*\b(?:save|set\s+aside|put\s+aside|keep|ipon|itabi)\b/i.test(t)) {
    const plan = named(open, ["open"]);
    if (plan) return { kind: "saveFor", plan };
  }

  /*
   * An opinion on a plan already on the Planner (27 October 2026 sweep:
   * "what do you think of my tuition plan?" fell to the month's summary, and
   * "can i afford the christmas gifts plan?" was answered with today's money).
   */
  if (OPINION.test(t)) {
    const plan = named(open, ["open"]);
    if (plan) return { kind: "opinion", plan };
  }

  /*
   * More or less on a plan that is there: "add 3000 to the new phone plan",
   * "raise the trip plan by 500", "bawasan ng 1000 yung trip plan". The first
   * was an entry for the phone bill (23 December 2026 sweep).
   */
  const more = /\b(?:add|plus|raise|increase|bump|dagdag\w*)\b/i.test(t);
  const less = /\b(?:lower|reduce|cut|decrease|minus|less|take\s+(?:off|out)|bawas\w*)\b/i.test(t);
  const by = /\bby\s+(?:₱|php\s*)?\d|^\s*(?:please\s+|pls\s+)?(?:add|plus|dagdag\w*|bawas\w*|take)\b[^.?!]{0,12}?\d[^.?!]*\b(?:to|on|sa|for|off|from|yung|ang)\b/i.test(t);
  if (more !== less && by && !/\b(?:entry|paid|spent|bought)\b/i.test(t)) {
    const plan = named(open, ["open"]);
    const step = sumIn(t);
    const amount = plan && step !== null ? (more ? plan.amount + step : plan.amount - step) : null;
    if (plan && amount !== null && amount > 0) return { kind: "amount", plan, amount };
    // More taken off than there is: never read as a price of its own ("lower it by 20000" made it PHP 20,000.00).
    if (plan && step !== null) return { kind: "edit", plan, input: inputOf(plan), changes: [], ask: `"${plan.title}" is ${formatMoney(plan.amount)}, so taking ${formatMoney(step)} off leaves nothing. Say "skip the ${plan.title.toLowerCase()} plan" to leave it, or say what it should be.` };
  }

  /*
   * A new price and a new day in one breath: "change the trip plan to 3000
   * on september 20" kept the old day without a word (23 December 2026
   * sweep). Both are one edit, and the card shows both.
   */
  if (/\b(?:change|make|set|update|move|push|resched\w*)\b/i.test(t) && !/\b(?:paid|pay|spent|bought|skip|remove|delete)\b/i.test(t)) {
    const plan = named(open, ["open"]);
    const amount = plan ? sumIn(t) : null;
    const said = plan && amount !== null ? whenFor(t, asOf) : null;
    const moved = said && plan && said.due >= asOf && (said.due !== plan.due || said.kind !== (plan.dueKind ?? "day"));
    if (plan && amount !== null && amount !== plan.amount && said && moved) {
      return {
        kind: "edit",
        plan,
        input: { ...inputOf(plan), amount, due: said.due, dueKind: said.kind },
        changes: [
          { label: "Amount", before: formatMoney(plan.amount), after: formatMoney(amount) },
          { label: "Pay by", before: whenOf(plan), after: whenOf({ ...plan, due: said.due, dueKind: said.kind }) },
        ],
      };
    }
  }

  // "Make a goal for it": before the edits, which read "save for the phone plan in Phone fund" as an existing goal.
  if (asksForGoal(t)) {
    const plan = named(open, ["open"]);
    if (plan) return { kind: "makeGoal", plan };
  }

  // A field other than the date, the amount or a payment ("the trip plan is a want", "don't count the trip plan").
  // "pay the new phone plan 5000 from cash" is a payment from Cash, not the plan's wallet changed (27 October 2026 sweep).
  // "I deposited the money for the deposit to maya bank plan from maya" is the deposit made, not the plan's wallet changed (3 November 2026 process test).
  if (!/^\s*(?:please\s+|pls\s+)?(?:pay|settle)\b|\b(?:put\s+back|restore|bring\s+back|reopen|paid|move|extend|postpone)\b|\b(?:put|bring)\b[^.?!]{0,40}?\bback\b/i.test(t) && !DID_SAVE.test(t)) {
    const plan = named(open, ["open"]);
    const edit = plan ? editIn(t, plan, reference, context.goals ?? []) : null;
    if (plan && edit) return { kind: "edit", plan, input: edit.input, changes: edit.changes, ...(edit.ask ? { ask: edit.ask } : {}) };
  }

  // "Put the concert plan back" as well as "put back the concert plan".
  if (/\b(?:put\s+back|restore|bring\s+back|un-?skip|reopen)\b|\b(?:put|bring)\b[^.?!]{0,40}?\bback\b/i.test(t)) {
    const plan = named(plans, ["removed", "skipped", "done"]);
    return plan ? { kind: "restore", plan } : { kind: "none", said: t };
  }
  if (/\b(?:remove|delete|take\s+off|drop)\b/i.test(t)) {
    const plan = named(plans, ["open", "skipped", "done"]);
    return plan ? { kind: "remove", plan } : { kind: "none", said: t };
  }
  if (/\b(?:skip|cancel|won'?t|not\s+(?:going|buying|paying)|no\s+longer|call\s+off)\b/i.test(t)) {
    const plan = named(open, ["open"]);
    return plan ? { kind: "skip", plan } : closedNamed(t, plans);
  }
  /*
   * "Change the plan tires this month today" and "make the tires plan today"
   * move it too, when a day is said with no sum (owner, 18 December 2026:
   * it was answered with an error). A sum said is a new price, read below.
   */
  const saysToday = /\b(?:today|tonight|ngayon)\b/i.test(t);
  const changesDay = /\b(?:change|make|set)\b[^.?!]{0,40}\bplan\b|\bplan\b[^.?!]{0,40}\b(?:change|make|set)\b/i.test(t) && sumIn(t) === null && (saysToday || whenFor(t, asOf) !== null);
  if (changesDay || /\b(?:move|extend|push|postpone|resched\w*|delay|change\s+the\s+date|later\s+to)\b/i.test(t)) {
    const plan = named(open, ["open"]);
    // "Move the trip plan to december" is a month; "... to no date yet" takes the date away. "Today" is today.
    const inMonth = plan && !saysToday ? sameMonthDay(t, plan.due, asOf) : null;
    const when = NO_DAY.test(t) ? null : saysToday ? { due: asOf, kind: "day" as const } : inMonth ? { due: inMonth, kind: "day" as const } : whenFor(t, asOf);
    if (plan && NO_DAY.test(t)) return { kind: "move", plan, to: NO_DATE, toKind: "none" };
    return plan && when ? { kind: "move", plan, to: when.due, toKind: when.kind } : plan ? null : closedNamed(t, plans);
  }
  /*
   * A question about paying, not a payment: "if i pay the tuition plan today
   * will i be short" was offered as a Pay card (27 October 2026 sweep).
   */
  if (/\bpay\b/i.test(t) && /^\s*(?:if|what\s+if|kung|suppose)\b|\b(?:will|would|can|could|should)\s+i\b|\bam\s+i\b|\b(?:enough|short|kulang|kaya)\b|\?\s*$/i.test(t) && !/\b(?:i|we)\s+(?:already\s+)?paid\b/i.test(t)) {
    const plan = named(open, ["open"]);
    if (plan) {
      const wallet = [...reference.wallets, ...reference.savings].find((w) => new RegExp(`\\b${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t)) ?? "";
      return { kind: "payIf", plan, wallet };
    }
  }
  // A plan to save is done by moving the money: "I deposited the money for the maya bank plan", "moved it" (P11).
  if (/\b(?:deposited|moved|transferred|saved|put|did|done)\b/i.test(t) && !/\b(?:move|moved)\s+(?:it|the\s+\w+(?:\s+\w+)?\s+plan)\s+to\b/i.test(t)) {
    const saving = open.filter((p) => isSave(p));
    /*
     * Or by where it went, when one plan to save goes there: "deposited 3000
     * to maya bank from maya for the plan" (3 November 2026 process test).
     */
    const into = saving.filter((p) => {
      const short = (p.into ?? "").replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase();
      return short !== "" && new RegExp(`\\b(?:to|into|in|sa)\\s+(?:my\\s+|the\\s+)?${short.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t);
    });
    const plan = named(saving, ["open"]) ?? (into.length === 1 ? into[0]! : null);
    if (plan) {
      const wallet = [...reference.wallets, ...reference.savings].find((w) => w !== plan.into && new RegExp(`\\bfrom\\s+(?:my\\s+)?${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t)) ?? "";
      return { kind: "pay", plan, amount: sumIn(t), wallet };
    }
  }
  // "Is the groceries plan done?" asks where it stands; it is never a card to pay it.
  if (/\b(?:done|paid|pay|complete|completed|finished)\b/i.test(t) && (/\?\s*$/.test(t) || /^\s*(?:is|was|has|have|did)\b/i.test(t))) {
    const plan = named(plans, ["open", "done", "skipped", "removed"]);
    if (plan) return { kind: "status", plan };
  }
  // "Mark the groceries plan done", "the groceries plan is done": paid, said as finished (21 December 2026 sweep, sent to the model).
  if (/\b(?:paid|pay|settle|mark\b[^.?!]{0,30}\b(?:paid|done|complete|completed|finished)|plan\s+(?:is\s+)?(?:done|complete|completed|finished))\b/i.test(t)) {
    const plan = named(open, ["open"]);
    /*
     * "plan to pay maya credit 1000 on dec 6" is a new plan, the next one:
     * it was answered "Pay Maya Credit is paid already" because November's
     * plan by that name was done (3 November 2026 replay). Left to the
     * readers that add a plan.
     */
    if (!plan && /\b(?:plan(?:ning)?\s+to|will|i'?ll|going\s+to|gonna|need\s+to|have\s+to)\s+pay\b/i.test(t) && !/\b(?:i|we)\s+(?:already\s+)?paid\b/i.test(t)) return null;
    if (!plan) return closedNamed(t, plans);
    const wallet = [...reference.wallets, ...reference.savings].find((w) => new RegExp(`\\b${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t)) ?? "";
    return { kind: "pay", plan, amount: sumIn(t), wallet };
  }
  if (/\b(?:is\s+now|now|costs?|price|change|make|set|update|raise|lower|increase|reduce|bump|actually)\b/i.test(t)) {
    const plan = named(open, ["open"]);
    const amount = sumIn(t);
    return plan && amount !== null && amount !== plan.amount ? { kind: "amount", plan, amount } : null;
  }
  return null;
}

/*
 * "Skip the concert plan" when it is skipped already: "No plan by that name"
 * was wrong (27 October 2026 sweep). A closed plan by its whole name is said
 * as it is.
 */
function closedNamed(t: string, plans: readonly Plan[]): PlannerAsk {
  const plan = planNamed(t, plans.filter((p) => p.status !== "open"), ["skipped", "done", "removed"]);
  const words = plan ? titleWords(plan.title) : [];
  const lower = ` ${t.toLowerCase().replace(/[^a-z0-9\s]/g, " ")} `;
  return plan && words.some((w) => lower.includes(` ${w} `)) ? { kind: "closed", plan } : { kind: "none", said: t };
}

/** What a closed plan is, and how to open it again. */
export function closedPlanWords(plan: Plan): string {
  const state = plan.status === "done" ? "paid" : plan.status;
  const on = plan.closedOn ? ` on ${formatMedium(plan.closedOn)}` : "";
  return `"${plan.title}" is ${state} already${on}${plan.reason ? ` (${plan.reason})` : ""}, so there is nothing to ${plan.status === "done" ? "pay" : "skip or move"}. To open it again, say "put the ${plan.title.toLowerCase()} plan back"${plan.status === "done" ? ', or "plan it again" on its sheet for a new one' : ""}.`;
}

/**
 * One month's plans still to pay (`plannedForBudget`, the figure the Budget
 * screen shows), which of them safe to spend holds money back for, and what
 * the month's budget has left for them.
 */
export function plannedMonthWords(
  planned: PlannedMonth,
  input: {
    readonly name: string;
    readonly asOf: IsoDate;
    /** Left of the month's spending budget; null when none is set. */
    readonly spendingLeft: Centavos | null;
    /** How far the money lets the spending budget rise, for the month running; null otherwise. */
    readonly room?: Centavos | null | undefined;
  },
): string {
  const { name, asOf } = input;
  // Plans to save or move money: said apart, never in the budget's figure (P11).
  const saves = planned.savingViews.map((v) => `- ${v.plan.title}: ${formatMoney(v.left)} into ${v.plan.into}, ${whenOf(v.plan).replace(/^Sometime/, "sometime")}${v.plan.due < asOf ? " (overdue)" : ""}`);
  const savesWords = saves.length > 0 ? [`**${formatMoney(planned.saving)} to save or move** in ${name}, apart from spending:`, ...saves] : [];
  // Payments planned on a loan or credit line (P12): apart from spending too.
  const repays = planned.debtViews.map((v) => `- ${v.plan.title}: ${formatMoney(v.left)}, ${whenOf(v.plan).replace(/^Sometime/, "sometime")}${v.plan.due < asOf ? " (overdue)" : ""}`);
  if (repays.length > 0) savesWords.push(`**${formatMoney(planned.debt)} to pay on debts** in ${name}, apart from spending:`, ...repays);
  if (planned.views.length === 0)
    return savesWords.length > 0 ? [`Nothing to spend is planned in ${name}.`, ...savesWords].join("\n") : `Nothing is planned in ${name} that is still to pay. Say "plan tuition 9000 on nov 15" to add one, or open the Planner.`;
  const lines = planned.views.slice(0, 12).map((v) => {
    const notes = [
      v.plan.due < asOf ? "overdue" : "",
      v.paid > 0 ? `${formatMoney(v.paid)} paid` : "",
      v.plan.goalId ? "from its goal" : !v.plan.setAside ? "not in safe to spend" : "",
    ].filter(Boolean);
    return `- ${v.plan.title}: ${formatMoney(v.left)}, ${whenOf(v.plan).replace(/^Sometime/, "sometime")}${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`;
  });
  const setAside = planned.views.filter((v) => v.plan.setAside && !v.plan.goalId && v.plan.due.slice(0, 7) <= asOf.slice(0, 7)).reduce((s, v) => s + v.left, 0);
  const out = [
    `**${formatMoney(planned.total)} is planned in ${name} and not paid yet**, ${planned.views.length === 1 ? "one plan" : `${planned.views.length} plans`}${planned.billsSubs > 0 ? `, ${formatMoney(planned.billsSubs)} of it under bills and subscriptions` : ""}:`,
    ...lines,
  ];
  if (setAside > 0 && setAside < planned.total) out.push(`Safe to spend holds back ${formatMoney(setAside)} of it; the rest is not set aside.`);
  else if (setAside > 0) out.push("Safe to spend holds back all of it until it is paid.");
  if (planned.spending > 0) {
    const left = input.spendingLeft;
    if (left === null) out.push(`${name} has no spending budget yet: "Usual + plans" on the Budget screen sets one with these in it.`);
    else if (left >= planned.spending) out.push(`The spending budget has ${formatMoney(left)} left; after these, ${formatMoney(left - planned.spending)} is free for the rest.`);
    else {
      const short = planned.spending - Math.max(0, left);
      const room = input.room ?? null;
      out.push(
        room !== null && room < short
          ? `They need ${formatMoney(short)} more than the spending budget has left, and your money ${room > 0 ? `lets it rise by only ${formatMoney(room)}` : "does not let it rise"}: move a plan to a later month, or skip one.`
          : `They need ${formatMoney(short)} more than the spending budget has left: raise it on the Budget screen, or move a plan to another month.`,
      );
    }
  }
  return [...out, ...savesWords].join("\n");
}

/** "What's planned?": the open plans, overdue first, each with its state. */
export function plansWords(views: readonly PlanView[], setAside: Centavos): string {
  const open = views.filter((v) => v.state !== "paid" && v.state !== "skipped" && v.state !== "removed").sort((a, b) => a.plan.due.localeCompare(b.plan.due));
  if (open.length === 0) return 'Nothing is planned. Say "plan tuition 9000 by November 15" and it goes on the Planner, or open the Planner to add one.';
  const total = open.reduce((s, v) => s + v.left, 0);
  const lines = open.slice(0, 12).map((v) => {
    const more = [
      v.words === whenOf(v.plan) || v.words === "No date yet" ? "" : v.words,
      v.counts ? "set aside" : "",
      v.goal && !v.goal.missing ? `${v.goal.name} holds ${formatMoney(v.goal.holds)}` : "",
    ].filter(Boolean).join(", ");
    // A plan to save says where the money goes (P11).
    return `- ${v.plan.title}: ${formatMoney(v.left)}${v.plan.into ? ` to save into ${v.plan.into},` : ""} ${byWhen(v.plan)}.${more ? ` ${more.charAt(0).toUpperCase()}${more.slice(1)}.` : ""}`;
  });
  return [
    `**${open.length} ${open.length === 1 ? "plan" : "plans"} open, ${formatMoney(total)} still to pay.**${setAside > 0 ? ` ${formatMoney(setAside)} of it is set aside from this month's safe to spend.` : ""}`,
    ...lines,
    open.length > 12 ? `And ${open.length - 12} more on the Planner.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** "November 15, 2026" with how far off it is. */
export function dueWords(due: IsoDate, asOf: IsoDate): string {
  const month = MONTH_NAMES[Number(due.slice(5, 7)) - 1] ?? "";
  return `${month} ${Number(due.slice(8, 10))}, ${due.slice(0, 4)}${due < asOf ? " (already passed)" : ""}`;
}

/** The Planner's other tabs, said: the paid, skipped, removed or overdue plans (27 October 2026). */
export function closedPlansWords(views: readonly PlanView[], which: "done" | "skipped" | "removed" | "overdue", asOf: IsoDate): string {
  // As the Planner shows them: a plan open again after its payment was binned is open, not paid. The views are worked out for `asOf` already.
  void asOf;
  const pick = views.filter((v) => (which === "overdue" ? v.state === "overdue" : which === "done" ? v.state === "paid" : v.plan.status === which));
  const name = which === "done" ? "paid" : which;
  if (pick.length === 0) return which === "overdue" ? "No plan is overdue: every open plan's day is today or later, or it has no date yet." : `No plan is ${name}.`;
  const sorted = [...pick].sort((a, b) => (which === "overdue" ? a.plan.due.localeCompare(b.plan.due) : (b.plan.closedOn ?? "").localeCompare(a.plan.closedOn ?? "")));
  const lines = sorted.slice(0, 12).map((v) =>
    which === "overdue"
      ? `- ${v.plan.title}: ${formatMoney(v.left)} left, due ${formatMedium(v.plan.due)}`
      : `- ${v.plan.title}: ${formatMoney(v.plan.amount)}${v.plan.closedOn ? `, ${doneWord(v.plan)} on ${formatMedium(v.plan.closedOn)}` : ""}${v.plan.reason ? ` (${v.plan.reason})` : ""}${which === "done" && v.paid > 0 ? `, ${formatMoney(v.paid)} ${doneWord(v.plan)}` : ""}`,
  );
  // A plan to save is done by moving the money: "Deposit to Maya Bank, paid on" read as spending.
  function doneWord(plan: Plan): string {
    return which === "done" && isSave(plan) ? "moved" : name;
  }
  const close = which === "overdue" ? 'To pay one, say "I paid the ... plan"; to give it a new day, "move the ... plan to" a day.' : which === "done" ? 'To do one again, say "plan the ... again" with a day.' : 'To open one again, say "put the ... plan back".';
  const heading = which === "overdue" ? "overdue" : which === "done" && pick.some((v) => isSave(v.plan)) ? (pick.every((v) => isSave(v.plan)) ? "moved" : "done") : name;
  return [`**${pick.length} ${pick.length === 1 ? "plan" : "plans"} ${heading}:**`, ...lines, pick.length > 12 ? `And ${pick.length - 12} more on the Planner.` : "", close].filter(Boolean).join("\n");
}
