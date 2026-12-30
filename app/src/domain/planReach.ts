/**
 * "Will I have enough for the school fees": a plan that is ahead, weighed
 * against what is held, what comes and what goes until its day.
 *
 * It was answered as a buy tonight, with what past ones had cost, while the
 * plan stood in the Planner with its own amount and month (1 January 2027,
 * read ahead). Pure. What comes is what a usual month brings, never money in
 * hand, and the answer says so.
 */
import type { Centavos } from "./money";
import { daysBetween, formatMedium, MONTH_NAMES } from "./dates";
import type { IsoDate } from "./types";

export interface PlanAhead {
  readonly title: string;
  readonly left: Centavos;
  readonly due: IsoDate;
  /** A plan for a month or a year has no day of its own. */
  readonly dayKnown: boolean;
}

const ASKS = /\b(?:will|would|do|can|could|am|is|are|kaya|sapat|enough)\b/i;
const REACH = /\b(?:enough|afford|cover(?:ed)?|ready\s+for|on\s+track\s+for|make\s+it\s+(?:to|for)|sapat|kasya|kaya)\b/i;

/** The plan asked about, or null. A price or a day of their own is another question (`affordAsk.ts`). */
export function readPlanReach(text: string, plans: readonly PlanAhead[], asOf: IsoDate): PlanAhead | null {
  const t = text.trim();
  if (!t || /^\s*\/\//.test(t) || t.split(/\s+/).length > 18) return null;
  if (!ASKS.test(t) || !REACH.test(t) || /\d{3,}|\b(?:if|today|tonight|now|tomorrow)\b/i.test(t.replace(/\b20\d{2}\b/g, " "))) return null;
  const said = ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const names = plans
    .filter((p) => p.left > 0 && p.due > asOf)
    .filter((p) => {
      const name = p.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      return name.length > 2 && said.includes(` ${name} `);
    })
    .sort((a, b) => b.title.length - a.title.length || a.due.localeCompare(b.due));
  return names[0] ?? null;
}

export interface ReachData {
  readonly asOf: IsoDate;
  readonly wallets: Centavos;
  /** Debts and other plans to pay before it, which a usual month does not hold. */
  readonly before: readonly { readonly name: string; readonly amount: Centavos }[];
  /** What a usual month brings in, and spends on everything, bills included. */
  readonly brings: Centavos;
  readonly spends: Centavos;
  /** Pay they said is not coming before it. */
  readonly gone: { readonly what: string; readonly amount: Centavos } | null;
}

export function planReachWords(plan: PlanAhead, d: ReachData, money: (c: Centavos) => string): string {
  const days = Math.max(1, daysBetween(d.asOf, plan.due));
  const part = (c: Centavos): Centavos => Math.round((c * days * 10) / 304);
  const [comes, goes] = [Math.max(0, part(d.brings) - (d.gone?.amount ?? 0)), part(d.spends)];
  const owed = d.before.reduce((s, b) => s + b.amount, 0);
  const left = d.wallets - owed + comes - goes;
  const over = left - plan.left;
  const when = plan.dayKnown ? formatMedium(plan.due) : `${MONTH_NAMES[Number(plan.due.slice(5, 7)) - 1]} ${plan.due.slice(0, 4)}`;
  const minus = (c: Centavos): string => (c === 0 ? money(0) : `\u2212${money(c)}`);
  const rows: [string, string][] = [
    ["In your wallets now", money(d.wallets)],
    ...d.before.map((b): [string, string] => [`${b.name}, due before it`, minus(b.amount)]),
    [`A usual month's income, over ${days} days`, money(comes + (d.gone?.amount ?? 0))],
    ...(d.gone ? [[`${d.gone.what}, which you said is not coming`, minus(d.gone.amount)] as [string, string]] : []),
    [`A usual month's spending and bills, over ${days} days`, minus(goes)],
    ["Left for it by then", left < 0 ? minus(-left) : money(left)],
    [plan.title, minus(plan.left)],
  ];
  const lead =
    d.wallets - owed >= plan.left
      ? `**Yes, if you keep it aside: ${plan.title} is ${money(plan.left)}, ${plan.dayKnown ? "due" : "planned for"} ${when}, and what you hold covers it after what is due before it.**`
      : over >= 0
        ? `**It should be enough, but not from what you hold now.** ${plan.title} is ${money(plan.left)}, ${plan.dayKnown ? "due" : "planned for"} ${when}. If the usual income comes and spending stays usual, ${money(over)} is left after it.`
        : `**Not at this pace: about ${money(-over)} short.** ${plan.title} is ${money(plan.left)}, ${plan.dayKnown ? "due" : "planned for"} ${when}.`;
  const ways =
    over >= 0
      ? `Income still to come is not money yet: put ${money(Math.ceil(plan.left / days / 100) * 100)} aside a day from now, or set the plan to be held back in the Planner, so it is not spent first.`
      : `To close it, one of these: keep ${money(Math.ceil(-over / days / 100) * 100)} a day out of what you usually spend, bring in ${money(-over)} more before then, pay part of it and ask for the rest later, or move the plan to a later month.`;
  return [lead, [`| What | Amount |`, `| --- | ---: |`, ...rows.map(([a, b]) => `| ${a} | ${b} |`)].join("\n"), ways].join("\n\n");
}
