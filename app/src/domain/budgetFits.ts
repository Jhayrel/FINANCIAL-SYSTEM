/**
 * Whether a budget adds up: what comes in, what must be left, and the budget
 * between them.
 *
 * "Make my January budget 12,000. I expect 18,000 to come in and I want at
 * least 8,000 left. Food 4,000, gas 1,500 ... Does that add up? If not, fix
 * it." (the owner's test, 28 December 2026) was read as 12,000 coming in,
 * and the words and the card then gave two different budgets.
 */

import { formatMoney, parseAmount, type Centavos } from "./money";

export interface FitAsk {
  readonly budget: Centavos;
  readonly income: Centavos;
  readonly keep: Centavos;
  readonly kinds: readonly { readonly name: string; readonly amount: Centavos }[];
  /** They asked for it to be put right, so the budget that fits is offered as a card. */
  readonly fix: boolean;
}

const FIG = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(k?)\b`;
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const figure = (m: RegExpExecArray | null, at = 1): Centavos | null => {
  const read = m?.[at] ? parseAmount(m[at]!) : null;
  return read === null ? null : /k/i.test(m?.[at + 1] ?? "") ? read * 1000 : read;
};

export function readBudgetFits(text: string, kinds: readonly string[]): FitAsk | null {
  if (/\?\s*$/.test(text) === false && !/\badd(?:s)?\s+up\b|\bfix\s+it\b|\bdoes\s+(?:that|it|this)\s+(?:fit|work)\b/i.test(text)) return null;
  const budget = figure(new RegExp(String.raw`\bbudget\b[^\d.?!]{0,24}?${FIG}`, "i").exec(text)) ?? figure(new RegExp(String.raw`${FIG}\s+(?:pesos?\s+)?(?:as\s+(?:my|the)\s+)?budget\b`, "i").exec(text));
  const income =
    figure(new RegExp(String.raw`\b(?:expect(?:ing)?|earn(?:ing)?|receiv(?:e|ing)|income\s+(?:is|of|will\s+be)|coming\s+in\s+is)\b[^\d.?!]{0,20}?${FIG}(?!\s*(?:left|over))`, "i").exec(text)) ??
    figure(new RegExp(String.raw`${FIG}\s*(?:pesos?\s+)?(?:to\s+)?(?:(?:will\s+)?com(?:e|es|ing)\s+in|income|in\s+income)\b`, "i").exec(text));
  const keep =
    figure(new RegExp(String.raw`${FIG}\s*(?:pesos?\s+)?(?:left(?:\s*over)?|remaining|to\s+remain|saved|in\s+savings)\b`, "i").exec(text)) ??
    figure(new RegExp(String.raw`\b(?:save|keep|leave|set\s+aside)\b[^\d.?!]{0,16}?${FIG}`, "i").exec(text));
  if (budget === null || income === null || keep === null || budget <= 0 || income <= 0 || keep <= 0) return null;
  const named = kinds.flatMap((name) => {
    if (name.length < 3) return [];
    const amount = figure(new RegExp(String.raw`\b${escaped(name)}\b\s*(?:is|at|to|for|=|:)?\s*${FIG}`, "i").exec(text)) ?? figure(new RegExp(String.raw`${FIG}\s*(?:pesos?\s+)?(?:for|on)\s+(?:my\s+)?${escaped(name)}\b`, "i").exec(text));
    return amount !== null && amount > 0 ? [{ name, amount }] : [];
  });
  return { budget, income, keep, kinds: named, fix: /\b(?:fix|make|set|adjust|change)\b/i.test(text) };
}

export interface FitWorked {
  /** What the spending budget can be, and the bills beside it. */
  readonly spending: Centavos;
  readonly bills: Centavos;
  readonly kinds: readonly { readonly name: string; readonly said: Centavos; readonly fits: Centavos }[];
  readonly most: Centavos;
  readonly addsUp: boolean;
}

/** The budget that leaves what they want left, after the debts and the bills of the month. */
export function workBudgetFit(ask: FitAsk, month: { readonly bills: Centavos; readonly debts: Centavos; readonly wants: readonly string[] }): FitWorked {
  const most = Math.max(0, ask.income - ask.keep - month.debts);
  const total = Math.min(ask.budget, most);
  const bills = Math.min(month.bills, total);
  const spending = total - bills;
  let over = ask.kinds.reduce((s, k) => s + k.amount, 0) - spending;
  // What is wanted goes before what is needed, the smallest first, so as little as possible is touched.
  const want = (name: string): number => (month.wants.includes(name) ? 0 : 1);
  const order = [...ask.kinds].sort((a, b) => want(a.name) - want(b.name) || (want(a.name) === 0 ? a.amount - b.amount : b.amount - a.amount));
  const cut = new Map<string, Centavos>();
  for (const k of order) {
    if (over <= 0) break;
    const off = Math.min(k.amount, over);
    cut.set(k.name, off);
    over -= off;
  }
  return {
    spending,
    bills,
    kinds: ask.kinds.map((k) => ({ name: k.name, said: k.amount, fits: k.amount - (cut.get(k.name) ?? 0) })),
    most,
    addsUp: ask.budget <= most && ask.kinds.reduce((s, k) => s + k.amount, 0) <= spending,
  };
}

export function budgetFitWords(
  ask: FitAsk,
  fit: FitWorked,
  month: { readonly name: string; readonly debts: readonly { readonly name: string; readonly amount: Centavos }[]; readonly plans: readonly { readonly name: string; readonly amount: Centavos }[]; readonly wallets: Centavos },
): string {
  const left = ask.income - ask.budget;
  const debts = month.debts.reduce((s, d) => s + d.amount, 0);
  const real = left - debts;
  const head = fit.addsUp
    ? `**Yes, it adds up.** ${formatMoney(ask.income)} in, less the ${formatMoney(ask.budget)} budget${debts > 0 ? ` and ${formatMoney(debts)} of debt due` : ""}, leaves ${formatMoney(real)}, and you want ${formatMoney(ask.keep)}.`
    : ask.budget <= fit.most
      ? `**The month adds up, the kinds do not.** ${formatMoney(ask.kinds.reduce((s, k) => s + k.amount, 0))} is named, and ${formatMoney(fit.spending)} is there for spending once ${formatMoney(fit.bills)} of bills is out of the ${formatMoney(ask.budget)}.`
      : `**No, it does not add up.** ${formatMoney(ask.income)} in less a ${formatMoney(ask.budget)} budget leaves ${formatMoney(left)}${left < ask.keep ? `, ${formatMoney(ask.keep - left)} short of the ${formatMoney(ask.keep)} you want` : ""}${debts > 0 ? `${left < ask.keep ? ", and" : ", but"} ${formatMoney(debts)} of debt is due that month too (${month.debts.map((d) => d.name).join(", ")}), so ${formatMoney(real)} would be left` : ""}.`;
  const steps = [
    `- Coming in: ${formatMoney(ask.income)}`,
    `- To be left at the end: ${formatMoney(ask.keep)}`,
    ...(debts > 0 ? [`- Debt due, not part of a budget: ${formatMoney(debts)}`] : []),
    `- **The most the budget can be: ${formatMoney(fit.most)}**`,
    `- Bills and subscriptions in it: ${formatMoney(fit.bills)}`,
    `- **For spending: ${formatMoney(fit.spending)}**`,
  ];
  const named = fit.kinds.reduce((s, k) => s + k.said, 0);
  const cuts = fit.kinds.filter((k) => k.fits < k.said);
  const table = fit.kinds.length > 0 ? ["| Kind | You said | Fits |", "|---|---:|---:|", ...fit.kinds.map((k) => `| ${k.name} | ${formatMoney(k.said)} | ${formatMoney(k.fits)} |`), `| Total | ${formatMoney(named)} | ${formatMoney(fit.kinds.reduce((s, k) => s + k.fits, 0))} |`].join("\n") : "";
  const how = cuts.length > 0 ? `You named ${formatMoney(named)}, ${formatMoney(named - fit.spending)} more than there is. The fix that touches the least: ${cuts.map((k) => (k.fits === 0 ? `no ${k.name} that month` : `${k.name} down to ${formatMoney(k.fits)}`)).join(", then ")}.` : "";
  const plans = month.plans.reduce((s, p) => s + p.amount, 0);
  return [
    head,
    steps.join("\n"),
    table,
    how,
    plans > 0 ? `Not in this: ${month.plans.map((p) => `${p.name} ${formatMoney(p.amount)}`).join(", ")}, planned for ${month.name}. Paid from the same money, it comes out of what is left.` : "",
    month.wallets > 0 ? `This counts only the money coming in. Your spending wallets hold ${formatMoney(month.wallets)} now, before the rest of this month.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
