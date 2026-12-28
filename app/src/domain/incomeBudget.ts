/**
 * The budget, moved by the money that came in.
 *
 * The owner, 12 October 2026: "I set it before the month then I have more
 * received money, like Nov 1 budget is 5000 then I earn 10k, then I can
 * adjust like income based. But be careful, make sure everything is
 * reasonable, not just random inputs. Like what will happen if I earn 10k,
 * the budget is 5k original, then that 10k I split to savings etc., like the
 * budget will be broken."
 *
 * Their own October shows it: the spending budget went from PHP 15,000.00 to
 * PHP 26,000.00 on the 12th, three days after PHP 10,000.00 came in.
 *
 * ── The rules ──────────────────────────────────────────────────────────────
 *
 * 1. Income is what `incomeOf` counts: never an opening balance, never money
 *    borrowed, never a move between the owner's own accounts.
 * 2. "Since the budget was set" is income dated on or after the day the
 *    spending and bills budget was last saved for the month (its local day);
 *    a budget set before the month began counts the whole month.
 * 3. The budget can never promise more than the money. What is left of the
 *    spending budget must fit in what is safe to spend (the wallets less the
 *    bills and debt payments still due, `monthPlan.ts`). So the most the
 *    spending budget can be is what it has already spent plus what is safe.
 * 4. Money kept aside for savings and not moved yet still sits in a wallet,
 *    so safe to spend still counts it. It is taken off the most the budget
 *    can be, so a raise and a saving are never the same peso. Once it is
 *    moved to a savings account, the wallets drop and it is out by itself.
 * 5. A split can never hand out more than came in. A raise beyond that is an
 *    ordinary budget change, made on the Budget screen.
 * 6. Nothing is saved without the owner pressing the button, and every
 *    change is one revision in the budget's history, with the reason.
 */
import type { BudgetAsk } from "./budgetAsk";
import { wholeRows } from "./covers";
import { formatMedium, localDay } from "./dates";
import { formatMoney, parseAmount, type Centavos } from "./money";
import { incomeOf } from "./totals";
import type { BudgetYear, IsoDate, ReferenceLists, Transaction } from "./types";

export interface IncomeBudget {
  readonly year: number;
  readonly month: number;
  /** The local day the month's budget was last saved, or null when it never was. */
  readonly setOn: IsoDate | null;
  /**
   * Income dated on or after `setOn` in the month (the whole month when it
   * was set before) that landed in a spending wallet: money that can be
   * spent, so money a budget can grow by.
   */
  readonly cameIn: Centavos;
  /** Each of it, largest first. `someOf` names the first few and says what the rest come to. */
  readonly sources: readonly { readonly name: string; readonly amount: Centavos; readonly date: IsoDate }[];
  /**
   * Income that landed in savings or a goal instead: bank interest, mostly.
   * Savings growing, not money to spend, so never offered to the budget
   * (owner, 27 October 2026: "I received an interest in my bank and now it's
   * saying to add to the budget").
   */
  readonly intoSavings: Centavos;
  readonly savingsSources: readonly { readonly name: string; readonly amount: Centavos; readonly date: IsoDate }[];
  /** Moved from the spending wallets into savings since then, less what came back. */
  readonly toSavings: Centavos;
  /** The spending budget now. */
  readonly budget: Centavos;
  /** The bills and subscriptions budget now. */
  readonly billsBudget: Centavos;
  /** Spent on the spending track this month. */
  readonly spent: Centavos;
  /** Safe to spend for the rest of the month (wallets less what is due). */
  readonly safe: Centavos;
  /** The Planner's plans counted in safe to spend: spending the budget pays too, so back in `most`. */
  readonly plans: Centavos;
  /** The most the spending budget can be with the money held now: spent + safe + the plans counted in safe (rule 3). */
  readonly most: Centavos;
  /** What the wallets can still pay this month, before any split kept for savings (`spendable`). */
  readonly payable?: Centavos | undefined;
  /** Kept for savings by a saved split and not moved yet: taken off the most. */
  readonly keptBack?: Centavos | undefined;
  /** How far the budget already promises more than the money. 0 when it does not. */
  readonly over: Centavos;
  /** How much the spending budget could still rise. 0 when it cannot. */
  readonly room: Centavos;
  /** Income the usual month still brings, when the month is running (`incomeToCome`). A what-if, never money held. */
  readonly toCome?: { readonly usual: Centavos; readonly soFar: Centavos; readonly toCome: Centavos } | undefined;
}

export function incomeBudget(input: {
  readonly transactions: readonly Transaction[];
  readonly reference: Pick<ReferenceLists, "wallets" | "savings">;
  readonly plan: BudgetYear | undefined;
  readonly year: number;
  readonly month: number;
  /** Safe to spend for the month, from `monthBrief`. Null for a month that is not running. */
  readonly safe: Centavos | null;
  /**
   * What the spending wallets can still pay this month, the plans counted in
   * safe to spend included (`spendable`), and those plans. A plan is spending
   * the budget pays, so counting it in safe to spend never lowers the most
   * the budget can be (27 October 2026). Absent, it is safe to spend.
   */
  readonly spendable?: Centavos | null | undefined;
  readonly plans?: Centavos | undefined;
  /** Spent on the spending track this month, from the month's assessment. */
  readonly spent: Centavos;
  /** Today, for the income still to come; absent, none is worked out. */
  readonly asOf?: IsoDate | undefined;
}): IncomeBudget | null {
  const { reference, plan, year, month, safe, spent } = input;
  if (safe === null) return null;
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  const first = `${prefix}-01` as IsoDate;
  const rows = wholeRows(input.transactions);

  const last = [...(plan?.revisions?.[String(month)] ?? [])].filter((r) => r.what === "tracks").sort((a, b) => a.at.localeCompare(b.at)).pop();
  const setOn = last ? localDay(last.at) : null;
  const since = setOn && setOn > first ? setOn : first;

  // On the day it was set, only income saved after the change: the change may already have counted it.
  const setAtMs = last ? new Date(last.at).getTime() : 0;
  const income = rows.filter(
    (t) => t.date.startsWith(prefix) && t.date >= since && incomeOf(t) > 0 && (t.date > since || since !== setOn || (savedAt(t) ?? Infinity) > setAtMs),
  );
  const wallets = new Set(reference.wallets);
  // Where it landed decides what it is: a spending wallet is money to spend; savings or a goal is savings growing.
  const usable = income.filter((t) => wallets.has(t.toWallet));
  const saved = income.filter((t) => !wallets.has(t.toWallet));
  // Every one, largest first: a list of three under a total of more read as if they made it (owner, 17 November 2026).
  const named = (rows: readonly Transaction[]) =>
    [...rows]
      .sort((a, b) => incomeOf(b) - incomeOf(a))
      .map((t) => ({ name: t.item.trim() || t.description.trim() || "Income", amount: incomeOf(t), date: t.date }));
  const cameIn = usable.reduce((sum, t) => sum + incomeOf(t), 0);
  const sources = named(usable);
  const intoSavings = saved.reduce((sum, t) => sum + incomeOf(t), 0);
  const savingsSources = named(saved);

  const savings = new Set(reference.savings);
  let toSavings = 0;
  for (const t of rows) {
    if (t.type !== "Transfer" || !t.date.startsWith(prefix) || t.date < since) continue;
    if (wallets.has(t.fromWallet) && savings.has(t.toWallet)) toSavings += t.amount;
    if (savings.has(t.fromWallet) && wallets.has(t.toWallet)) toSavings -= t.amount;
  }

  /*
   * Money a split kept for savings and not moved yet is spoken for: it came
   * back as room to rise the moment the split was saved (19 October 2026
   * audit). Read from the saved reasons, less what went to savings since.
   */
  const keptRevs = [...(plan?.revisions?.[String(month)] ?? [])].filter((r) => r.what === "tracks" && /kept for savings/.test(r.reason ?? ""));
  const kept = keptRevs.reduce((sum, r) => sum + (parseAmount(/(?:₱|PHP\s*)([\d,]+(?:\.\d{1,2})?)\s+kept for savings/.exec(r.reason ?? "")?.[1] ?? "") ?? 0), 0);
  const keptFrom = keptRevs.map((r) => localDay(r.at)).sort()[0];
  let movedSince = 0;
  if (keptFrom) {
    for (const t of rows) {
      if (t.type !== "Transfer" || t.date < keptFrom || !t.date.startsWith(prefix)) continue;
      if (wallets.has(t.fromWallet) && savings.has(t.toWallet)) movedSince += t.amount;
      if (savings.has(t.fromWallet) && wallets.has(t.toWallet)) movedSince -= t.amount;
    }
  }
  const pending = Math.max(0, kept - Math.max(0, movedSince));

  const budget = plan?.spending[month - 1] ?? 0;
  const billsBudget = plan?.billsSubs[month - 1] ?? 0;
  const plans = input.spendable !== undefined && input.spendable !== null ? (input.plans ?? 0) : 0;
  const payable = Math.max(0, input.spendable ?? safe);
  const keptBack = Math.min(pending, payable);
  const most = spent + payable - keptBack;
  return {
    payable,
    keptBack,
    year,
    month,
    setOn,
    cameIn,
    sources,
    intoSavings,
    savingsSources,
    toSavings: Math.max(0, toSavings),
    budget,
    billsBudget,
    spent,
    safe,
    plans,
    most,
    over: Math.max(0, budget - most),
    room: Math.max(0, most - budget),
    ...(input.asOf ? { toCome: incomeToCome(input.transactions, reference.wallets, year, month, input.asOf) } : {}),
  };
}

export interface IncomeSplit {
  /** Added to the spending budget. */
  readonly toSpending: Centavos;
  /** Added to the bills and subscriptions budget. */
  readonly toBills: Centavos;
  /** Kept aside for savings and not moved yet (rule 4). */
  readonly keepAside: Centavos;
}

export interface SplitCheck {
  readonly ok: boolean;
  readonly errors: readonly string[];
  /** Said beside the button: what is left free, and what to do with the money kept aside. */
  readonly notes: readonly string[];
  /** The two budgets after it. */
  readonly value: { readonly spending: Centavos; readonly billsSubs: Centavos };
  /** Kept in the budget's history with the change. */
  readonly reason: string;
}

/**
 * Whether a split of the money that came in is reasonable, and the budget it
 * makes. Refuses, with the reason, a split that hands out more than came in
 * or a spending budget the money cannot keep (the owner's "broken budget").
 */
export function checkSplit(ib: IncomeBudget, split: IncomeSplit): SplitCheck {
  const errors: string[] = [];
  const notes: string[] = [];
  const parts = [split.toSpending, split.toBills, split.keepAside];
  if (parts.some((p) => !Number.isInteger(p) || p < 0)) errors.push("Each part must be zero or more.");
  const given = split.toSpending + split.toBills + split.keepAside;
  if (given > ib.cameIn) {
    errors.push(`That splits ${formatMoney(given)}, but ${formatMoney(ib.cameIn)} came in. Take ${formatMoney(given - ib.cameIn)} off one of the parts.`);
  }
  const spending = ib.budget + split.toSpending;
  const ceiling = ib.most - split.keepAside;
  if (split.toSpending > 0 && spending > ceiling) {
    errors.push(
      split.keepAside > 0
        ? `A spending budget of ${formatMoney(spending)} would count the ${formatMoney(split.keepAside)} kept for savings twice: with it set aside, your money keeps a spending budget of ${formatMoney(Math.max(0, ceiling))} at most.`
        : ib.plans > 0
          ? `A spending budget of ${formatMoney(spending)} is more than your money can cover: ${formatMoney(ib.spent)} is spent and the wallets can pay ${formatMoney(Math.max(0, ib.most - ib.spent))} more this month, the plans counted in safe to spend included, so ${formatMoney(Math.max(0, ceiling))} at most.`
          : `A spending budget of ${formatMoney(spending)} is more than your money can cover: ${formatMoney(ib.spent)} is spent and ${formatMoney(ib.safe)} is safe to spend, so ${formatMoney(Math.max(0, ceiling))} at most.`,
    );
  }
  if (given === 0) errors.push("Put some of it into a part first.");
  const free = ib.cameIn - given;
  if (free > 0 && errors.length === 0) notes.push(`${formatMoney(free)} stays free: in your wallets, in no budget.`);
  if (split.keepAside > 0 && errors.length === 0) {
    notes.push(`Move the ${formatMoney(split.keepAside)} into a savings account when you can. Until you do, it is still in a wallet and safe to spend still counts it.`);
  }
  const reason = [
    `From income: ${formatMoney(ib.cameIn)} came in`,
    split.toSpending > 0 ? `${formatMoney(split.toSpending)} to spending` : "",
    split.toBills > 0 ? `${formatMoney(split.toBills)} to bills and subscriptions` : "",
    split.keepAside > 0 ? `${formatMoney(split.keepAside)} kept for savings` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return {
    ok: errors.length === 0,
    errors,
    notes,
    value: { spending, billsSubs: ib.billsBudget + split.toBills },
    reason,
  };
}

/** How `most` is made up, in words: plans counted in safe to spend are paid from the budget too. */
/**
 * What the most is made of, every part named with its figure, so the parts
 * add up to it. "Spent plus safe to spend" left out the money held for
 * allocations (18 November 2026), and the model filled the
 * gap by calling it bills.
 */
export function mostWords(ib: Pick<IncomeBudget, "plans" | "most" | "spent" | "safe" | "payable" | "keptBack">): string {
  const p = mostParts(ib);
  const parts = [
    `${formatMoney(p.spent)} spent`,
    ...(p.held > 0 ? [`${formatMoney(p.held)} held for allocations`] : []),
    ...(p.plans > 0 ? [`${formatMoney(p.plans)} set aside for plans`] : []),
    `${formatMoney(p.safe)} safe to spend`,
  ];
  const last = parts.pop() ?? "";
  const sum = parts.length > 0 ? `${parts.join(", ")} and ${last}` : last;
  return `${sum}${p.kept > 0 ? `, less ${formatMoney(p.kept)} kept for savings` : ""}`;
}

/**
 * The parts of the most, each only as far as the wallets really cover it.
 *
 * The card listed every plan as "+" and then took the shortfall back off as
 * "Kept for savings", a figure nobody had kept: the wallets could not cover
 * the bills, the credit line's payment and a plan, and the plan was shown as
 * if they could (owner's Budget screen, 14 December 2026). A plan counts for
 * the part the wallets cover, and the rest is said as not covered yet.
 * spent + held + plans + safe - kept = most, always.
 */
export function mostParts(ib: Pick<IncomeBudget, "plans" | "most" | "spent" | "safe" | "payable" | "keptBack">): {
  readonly spent: Centavos;
  readonly held: Centavos;
  readonly plans: Centavos;
  readonly plansShort: Centavos;
  readonly safe: Centavos;
  readonly kept: Centavos;
} {
  const kept = Math.max(0, ib.keptBack ?? 0);
  const payable = ib.payable ?? Math.max(0, ib.most - ib.spent + kept);
  const safe = Math.max(0, Math.min(ib.safe, payable));
  const plans = Math.max(0, Math.min(ib.plans, payable - safe));
  const held = Math.max(0, payable - safe - plans);
  return { spent: ib.spent, held, plans, plansShort: Math.max(0, ib.plans - plans), safe, kept };
}

/**
 * The first few of a total's parts, and what the rest come to, so a list
 * never reads as the whole: three bank interest rows under a total of more
 * read as if they made it (owner's Budget screen, 17 November 2026).
 */
export function someOf(parts: readonly { readonly name: string; readonly amount: Centavos }[], total: Centavos, shown = 3, on?: (p: { readonly name: string; readonly amount: Centavos; readonly date?: IsoDate }) => string): string {
  const first = parts.slice(0, shown);
  const words = first.map((p) => (on ? on(p) : `${p.name} ${formatMoney(p.amount)}`));
  const rest = total - first.reduce((sum, p) => sum + p.amount, 0);
  const more = parts.length - first.length;
  if (more > 0 && rest > 0) words.push(`${more} more, ${formatMoney(rest)}`);
  return words.join(", ");
}

/** Less than this coming in is too little to change a budget for: said, never offered with a button. */
export const WORTH_ADDING: Centavos = 10_000;

/** The figures in words, for the chat and the model. */
export function incomeBudgetWords(ib: IncomeBudget, monthName: string): string[] {
  const out: string[] = [];
  const since = ib.setOn ? `since the budget was last set on ${formatMedium(ib.setOn)}` : `in ${monthName}, with no budget saved for it yet`;
  out.push(
    ib.cameIn > 0
      ? `Came in ${since}: ${formatMoney(ib.cameIn)}${ib.sources.length > 0 ? ` (${someOf(ib.sources, ib.cameIn, 3, (s) => `${s.name} ${formatMoney(s.amount)}${s.date ? ` on ${formatMedium(s.date)}` : ""}`)})` : ""}.`
      : `Nothing has come in ${since}.`,
  );
  if (ib.intoSavings > 0)
    out.push(`Went straight into savings ${since}, not money to spend and not for the budget: ${formatMoney(ib.intoSavings)} (${someOf(ib.savingsSources, ib.intoSavings)}).`);
  if (ib.toSavings > 0) out.push(`Moved into savings since then: ${formatMoney(ib.toSavings)}.`);
  out.push(
    `Spending budget ${formatMoney(ib.budget)}, ${formatMoney(ib.spent)} spent; safe to spend ${formatMoney(ib.safe)}${ib.plans > 0 ? `, after ${formatMoney(ib.plans)} set aside for plans` : ""}. The most the spending budget can be with the money held now: ${formatMoney(ib.most)} (${mostWords(ib)}).`,
  );
  /*
   * Spent past the budget, said plainly, and how far the budget can go from
   * the money held, which is not only the money that came in. The model read
   * "it can rise by" a few pesos "at most from this income" as the whole of it and
   * told the owner the budget could not go up, where the money covered PHP
   * thousands more (18 November 2026).
   */
  if (ib.spent > ib.budget) out.push(`${formatMoney(ib.spent - ib.budget)} has been spent past the spending budget already.`);
  if (ib.over > 0) out.push(overWords(ib.over, ib.most, ib.toCome ?? null));
  else {
    out.push(
      `From the money held now the spending budget can go up to ${formatMoney(ib.most)}, ${formatMoney(ib.room)} above what it is. That is what is held, not only what came in${ib.cameIn > 0 ? `: ${formatMoney(Math.min(ib.room, ib.cameIn))} of it came in since the budget was set, and any part kept for savings comes off that` : ""}.`,
    );
  }
  out.push(
    `Bills and subscriptions have their own budget${ib.billsBudget > 0 ? `, ${formatMoney(ib.billsBudget)}` : ""}: never take them out of the figure above. To propose a change, end the answer with one line on its own, "set ${monthName} spending to" the figure: the app turns that line into a card under the answer, held to what the money covers.`,
  );
  return out;
}

/**
 * "I got 10k, adjust my budget", "split my income", "is my budget still
 * right after this income?": the budget against the money that came in,
 * answered with the figures above, never a budget set from words alone.
 */
export function asksIncomeBudget(text: string): boolean {
  const t = text.trim();
  if (!/\bbudget\b/i.test(t)) return false;
  if (!/\b(?:income|earn(?:ed|ings?)?|salary|sahod|kita|received|receive|got|came in|natanggap|money in|allowance|paid me|payment)\b/i.test(t)) return false;
  return /\b(?:adjust|split|raise|increase|change|update|add|based|put|move|allocate|divide|hati(?:in)?|still|enough|right|reasonable|should|how much|what)\b/i.test(t);
}

export interface FromIncome {
  readonly ok: boolean;
  readonly errors: readonly string[];
  /** The spending budget the income leaves. */
  readonly spending: Centavos;
  /** True when it was lowered to what the money held now can keep (rule 3). */
  readonly capped: boolean;
  /** What the income would have left before the cap. */
  readonly uncapped: Centavos;
  readonly reason: string;
}

/**
 * A month's budget worked out from its income: "Nov 1 budget is 5000 then I
 * earn 10k" (owner, 12 October 2026). Spending is what the income leaves
 * after savings and bills. For the month that is running it is never more
 * than the money held now can keep (`most`); a month ahead is planned from
 * the income expected, and is checked again by "Money that came in" once
 * the month runs.
 */
export function budgetFromIncome(input: {
  readonly income: Centavos;
  readonly keep: Centavos;
  readonly bills: Centavos;
  /** The most the spending budget can be with the money held now; null for a month ahead. */
  readonly most: Centavos | null;
}): FromIncome {
  const { income, keep, bills, most } = input;
  const errors: string[] = [];
  if (![income, keep, bills].every((v) => Number.isInteger(v) && v >= 0)) errors.push("Each figure must be zero or more.");
  if (income <= 0) errors.push("Put in the income for the month first.");
  if (keep + bills > income && income > 0) {
    errors.push(`Savings and bills come to ${formatMoney(keep + bills)}, more than the ${formatMoney(income)} income: nothing is left to spend. Keep less for savings, or put in more income.`);
  }
  const uncapped = Math.max(0, income - keep - bills);
  const capped = most !== null && uncapped > most;
  const spending = capped ? Math.max(0, most ?? 0) : uncapped;
  return {
    ok: errors.length === 0,
    errors,
    spending,
    capped,
    uncapped,
    reason: `From income: ${formatMoney(income)} income, ${formatMoney(keep)} kept for savings, ${formatMoney(bills)} for bills and subscriptions${capped ? `, spending held to ${formatMoney(spending)}, what the money keeps now` : ""}`,
  };
}

/** When a row was saved, from its id ("t-1791764690917"); null for rows from the workbook or a card. */
function savedAt(t: Transaction): number | null {
  const m = /^t-(\d{13})\b/.exec(t.id);
  return m ? Number(m[1]) : null;
}

/** Income dated on or after the day the month's budget was last set: what the bell says came in since. */
export function incomeSinceSet(
  transactions: readonly Transaction[],
  plan: BudgetYear | undefined,
  year: number,
  month: number,
  /** The spending wallets: only what landed in one is money a budget can grow by (`incomeBudget`, cameIn). */
  wallets?: readonly string[],
): { readonly setOn: IsoDate | null; readonly amount: Centavos } {
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  const last = [...(plan?.revisions?.[String(month)] ?? [])].filter((r) => r.what === "tracks").sort((a, b) => a.at.localeCompare(b.at)).pop();
  const setOn = last ? localDay(last.at) : null;
  if (!setOn) return { setOn: null, amount: 0 };
  // On the day it was set, only income saved after the change counts: the change may already have used it.
  const after = new Date(last!.at).getTime();
  const amount = wholeRows(transactions)
    .filter((t) => t.date.startsWith(prefix) && t.date >= setOn && incomeOf(t) > 0)
    .filter((t) => !wallets || wallets.includes(t.toWallet))
    .filter((t) => t.date > setOn || (savedAt(t) ?? Infinity) > after)
    .reduce((sum, t) => sum + incomeOf(t), 0);
  return { setOn, amount };
}

export interface IncomePlanAsk {
  /** The income said, or null to use what has come in this month. */
  readonly income: Centavos | null;
  /** Kept for savings, as an amount or a share of the income. */
  readonly keep: { readonly amount: Centavos } | { readonly percent: number } | null;
}

const AMOUNT = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k\b)?`;
const toCentavosSaid = (digits: string, k: string | undefined): Centavos => {
  const value = Number(digits.replace(/,/g, ""));
  return Math.round(value * (k ? 1000 : 1) * 100);
};

/**
 * "base my budget on my 10k income, save 20%", "budget from my salary of
 * 15000, keep 3000 for savings", "make my budget income based": a budget
 * worked out from income, made as a card the owner confirms.
 */
export function readIncomePlan(text: string): IncomePlanAsk | null {
  const t = text.trim();
  if (!/\bbudget\b/i.test(t)) return null;
  /*
   * "Work out my budget with my new revenue", "Re work my budget based on the
   * money that I recieved", "adjust my budget based on income this month and
   * not debt" (owner, 19 and 20 November 2026): income said every way they
   * say it, and the verbs they use. Each went to a usual-month median, for
   * December, or below what November had already spent.
   */
  if (!/\b(?:income|salary|sahod|kita|earn(?:ing|ings)?|earned|revenue|money\s+(?:that\s+)?(?:i\s+)?(?:received|recieved|recived|got|earned)|what\s+(?:came|comes)\s+in|what\s+(?:i|we)\s+(?:earn(?:ed)?|receive|received|recieved?|get|got|make|made)|(?:how\s+)?much\s+(?:i|we)\s+(?:earn|make|receive))\b/i.test(t)) return null;
  if (!/\b(?:base[sd]?|from|out of|using|with|set|make|plan|split|income[- ]based|work(?:ed)?\s+out|re-?\s*work|adjust|redo|recompute|recalculate|re-?do|re-?build|re-?create|re-?plan|fix|change|update|fit|match|align|gawin|ibase)\b/i.test(t)) return null;
  // "Does my budget match my income", with no question mark, asks all the same.
  if (/^\s*(?:does|do|did|is|are|was|will|has|have)\b/i.test(t)) return null;
  // A question about the budget against income is answered, never made a card (`asksIncomeBudget`).
  if (/\?\s*$/.test(t) && !/\b(?:can you|could you|please|pls)\b/i.test(t)) return null;

  let keep: IncomePlanAsk["keep"] = null;
  let rest = t;
  const pct = /(\d{1,2}(?:\.\d+)?)\s*%\s*(?:(?:for|to|in(?:to)?)\s+)?(?:savings?|save|ipon)?|\b(?:save|keep|set aside|ipon)\s+(\d{1,2}(?:\.\d+)?)\s*%/i.exec(t);
  if (pct) {
    keep = { percent: Number(pct[1] ?? pct[2]) };
    rest = t.replace(pct[0], " ");
  } else {
    const amt = new RegExp(String.raw`\b(?:save|keep|set aside|ipon)\s+${AMOUNT}|${AMOUNT}\s+(?:for|to|in(?:to)?)\s+savings?`, "i").exec(t);
    if (amt) {
      const digits = amt[1] ?? amt[3];
      const k = amt[1] ? amt[2] : amt[4];
      if (digits) keep = { amount: toCentavosSaid(digits, k) };
      rest = t.replace(amt[0], " ");
    }
  }
  const said = new RegExp(AMOUNT, "i").exec(rest.replace(/\b(?:19|20)\d{2}\b/g, " "));
  const income = said && said[1] ? toCentavosSaid(said[1], said[2]) : null;
  if (keep && "percent" in keep && (keep.percent <= 0 || keep.percent >= 100)) keep = null;
  /*
   * "With my recent income what can you propose in budget change?" asks, and
   * names no figure: the budget against what came in answers it
   * (`asksIncomeBudget`). Read as a plan, it went to next month's
   * recommendation, and "add that" put November's figures on October
   * (19 October 2026).
   */
  /*
   * Asked without a question mark: "Based on current balance and income let
   * me know if we can higher up the budget this month" was a budget card
   * (owner, 17 November 2026: "Thats Question").
   */
  // "can we just adjust my budget based on income" asks for it done; "let me know if we can" asks whether.
  const request = /\b(?:can|could)\s+(?:we|you|i)\s+(?:just\s+|please\s+)?(?:adjust|set|change|base|make|update|re-?\s*work|redo|work\s+out)\b/i.test(t);
  // "what I earned" and "what came in" name the income; they do not ask.
  const asking = t.replace(/\b(?:what|how\s+much)\s+(?:i|we)\s+(?:earn(?:ed)?|receive|received|recieved?|get|got|make|made)\b|\bwhat\s+(?:came|comes)\s+in\b/gi, " ");
  if ((income === null || income <= 0) && keep === null && !request && /\b(?:what|how|propos\w*|suggest\w*|recommend\w*|should|any|let\s+me\s+know|tell\s+me|can\s+(?:we|i)|could\s+(?:we|i)|whether|if\s+(?:we|i)\s+can|is\s+it|do\s+you\s+think|possible)\b/i.test(asking)) return null;
  return { income: income !== null && income > 0 ? income : null, keep };
}

export type BudgetMove =
  /** "lower my budget to what my money can keep", "fit my budget to my money", "lower it". */
  | { readonly kind: "fit" }
  /** "add the money that came in to my budget, keep 2000 for savings". */
  | { readonly kind: "addIncome"; readonly keep: IncomePlanAsk["keep"]; readonly toBills: boolean };

/**
 * The two budget moves the Budget screen's card makes, said in chat (owner,
 * 13 October 2026: "make sure ai can do this like lower or add"). Each is
 * worked out by the app and made as the usual budget card to apply.
 */
export function readBudgetMove(text: string, cardJustShown = false): BudgetMove | null {
  const t = text.trim();
  if (/\?\s*$/.test(t) && !/\b(?:can you|could you|please|pls)\b/i.test(t)) return null;
  const budget = /\b(?:budget|it)\b/i.test(t);
  if (!budget) return null;
  /*
   * An account's balance said against the app's, with no word of the
   * budget, is a difference to find, not a budget to lower: "my current
   * balance in wallet is [a figure] but here in the system its [another] fix
   * it make it balance" was a budget card (the owner's words of 27 September
   * 2026, replayed 9 November).
   */
  if (!/\bbudget/i.test(t) && /\b(?:current|real|actual|true)\s+balance\b|\bbalance\s+(?:in|of|sa|ng)\b|\b(?:in|on)\s+the\s+(?:system|app)\b|\bhere\s+(?:it\s+)?(?:says|shows)\b|\b(?:wallet|cash|maya|gcash|account|bank)\s+(?:is|has|holds)\s+(?:only\s+)?(?:₱|php\s*)?\d/i.test(t)) return null;
  const fit =
    /\b(?:lower|reduce|cut|bring\s+down|fit|match|adjust|set|fix)\b[^.]*\b(?:to\s+)?(?:what\s+)?(?:my\s+|the\s+)?(?:money|wallets?|balance|can\s+keep|keeps|afford|safe(?:\s+to\s+spend)?|realistic|what\s+i\s+have)\b/i.test(t) ||
    /\bfit\s+(?:my\s+|the\s+)?budget\b|\bmake\s+(?:my\s+|the\s+)?budget\s+fit\b/i.test(t) ||
    (cardJustShown && /^\s*(?:ok(?:ay)?,?\s+)?(?:lower|reduce)\s+it\b/i.test(t));
  if (fit && /\bbudget\b|\bit\b/i.test(t)) return { kind: "fit" };
  const addIncome =
    /\b(?:add|put|move|include|use)\b[^.]*\b(?:income|salary|sahod|money\s+(?:that\s+)?came\s+in|what\s+came\s+in|came\s+in|new\s+money|earnings?|it)\b[^.]*\b(?:to|into|in)\s+(?:my\s+|the\s+)?budget\b/i.test(t) ||
    /\b(?:add|put)\s+(?:the\s+)?(?:new\s+)?(?:income|money)\s+(?:to|into|in)\b/i.test(t);
  if (!addIncome) return null;
  const plan = readIncomePlan(`plan ${t.replace(/\?\s*$/, "")} budget income`);
  return { kind: "addIncome", keep: plan?.keep ?? null, toBills: /\bbills?\b|\bsubscriptions?\b/i.test(t) };
}

const MONTH_WORDS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * What an answer proposed doing to the running month's budget, so "add the
 * proposed budget changes" does that: "raise your October spending budget by
 * PHP 1,229.51 at most" is a raise, "lower it to PHP 25,907.51" is a fit.
 * Null when it names another month, proposes both, or neither.
 *
 * 19 October 2026: the model proposed October's raise, and "add the proposed
 * budget changes" put November's recommendation on October.
 */
export function answerMoveIn(text: string, monthIndex: number): "raise" | "fit" | null {
  const t = text.replace(/\*\*/g, "").toLowerCase();
  const named = MONTH_WORDS.filter((m) => new RegExp(`\\b${m}\\b`).test(t));
  if (named.length > 0 && !named.includes(MONTH_WORDS[monthIndex - 1] ?? "")) return null;
  const raise = /\b(?:raise|increase|add)\w*\b[^.]{0,80}\bbudget\b[^.]{0,80}\bby\s+(?:up\s+to\s+|at\s+most\s+)?(?:php|₱)|\bbudget\b[^.]{0,40}\bcan\s+(?:rise|go\s+up)\s+by\b/.test(t);
  const fit = /\b(?:lower|reduce|cut|bring\s+down)\w*\b[^.]{0,80}\bbudget\b|\bbudget\b[^.]{0,60}\b(?:lower|reduce)\w*\s+(?:it\s+)?to\b/.test(t);
  return raise === fit ? null : raise ? "raise" : "fit";
}


/**
 * Income still to come this month, going by the usual month: the middle of
 * what the last three whole months brought into the spending wallets, less
 * what has come in so far. On November 1 nothing had come yet, and the chat
 * said the most the budget could be was PHP 0.00 and offered to lower it to
 * that (owner's data, 1 November 2026). The money held now is still the
 * rule; this says what may still arrive beside it, as a what-if, never as
 * money in hand.
 */
export function incomeToCome(transactions: readonly Transaction[], wallets: readonly string[], year: number, month: number, asOf: IsoDate): { readonly usual: Centavos; readonly soFar: Centavos; readonly toCome: Centavos } {
  const into = new Set(wallets);
  const inMonth = (y: number, m: number, to?: IsoDate): Centavos => {
    const prefix = `${y}-${String(m).padStart(2, "0")}`;
    return wholeRows(transactions).filter((t) => t.date.startsWith(prefix) && (!to || t.date <= to) && into.has(t.toWallet)).reduce((sum, t) => sum + incomeOf(t), 0);
  };
  const months = [1, 2, 3].map((back) => {
    const k = year * 12 + (month - 1) - back;
    return inMonth(Math.floor(k / 12), (k % 12) + 1);
  });
  const sorted = [...months].sort((a, b) => a - b);
  const usual = sorted[1] ?? 0;
  const soFar = inMonth(year, month, asOf);
  return { usual, soFar, toCome: Math.max(0, usual - soFar) };
}

/** The budget against the money, said with the income still to come beside it when there is some. */
export function overWords(over: Centavos, most: Centavos, come: { readonly usual: Centavos; readonly soFar: Centavos; readonly toCome: Centavos } | null): string {
  if (over <= 0) return "";
  if (!come || come.toCome <= 0) return `The spending budget is already ${formatMoney(over)} more than your money can cover. Lower it to ${formatMoney(most)} to make it workable.`;
  const usualWords = `Your usual month brings about ${formatMoney(come.usual)} into your wallets, and ${formatMoney(come.soFar)} of it has come in so far`;
  return over <= come.toCome
    ? `The spending budget is ${formatMoney(over)} more than the money you hold now can cover. ${usualWords}: if the rest comes as usual, the budget holds, so there is no need to lower it yet. If it will not come, lower it to ${formatMoney(most)}.`
    : `The spending budget is ${formatMoney(over)} more than the money you hold now can cover. ${usualWords}, and even if the rest comes as usual it is ${formatMoney(over - come.toCome)} short: lower it to about ${formatMoney(most + come.toCome)}, or to ${formatMoney(most)} going by the money held now.`;
}

/**
 * A budget proposed for the month that is running, held to what the money
 * covers, the one figure the app works out and the model does not.
 *
 * The owner's 18 November 2026 conversation had the model recommend
 * the same total three times, split differently each time, with a "bills"
 * line taken out of it. That total is what the money covers for spending (spent, held for
 * allocations, plans, safe to spend), and bills and subscriptions have a
 * budget of their own, so taking them out of it short-changed spending.
 * A proposal at that ceiling is spending at the ceiling with the bills
 * budget as set; one above it is brought down to it; one below it is left
 * as proposed. The note says which, and every figure can still be changed
 * on the card before Apply.
 */
/**
 * The income a month usually brings that has not come in yet: the middle of
 * the six months before it, less what has arrived so far. A month just begun
 * has its money still to come. "make ma budghet this month" on 1 December
 * was held to the money in hand, all of it set aside for a credit line due on
 * the 6th, and the card said ₱0.00 for spending (owner, 30 November 2026).
 */
export function incomeStillToCome(transactions: readonly Transaction[], year: number, month: number, cameIn: Centavos): Centavos {
  const totals: number[] = [];
  for (let back = 1; back <= 6; back += 1) {
    const i = year * 12 + (month - 1) - back;
    const key = `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
    totals.push(transactions.filter((t) => t.date.startsWith(key)).reduce((sum, t) => sum + incomeOf(t), 0));
  }
  totals.sort((a, b) => a - b);
  const usual = Math.round(((totals[2] ?? 0) + (totals[3] ?? 0)) / 2);
  return Math.max(0, usual - cameIn);
}

export function holdToMoney(
  ask: BudgetAsk,
  ib: Pick<IncomeBudget, "most" | "spent" | "safe" | "plans" | "billsBudget">,
  /** Income the month usually brings that has not come in yet (`incomeStillToCome`). */
  toCome: Centavos = 0,
): { readonly ask: BudgetAsk; readonly note: string } {
  if (ask.kind !== "tracks" || ask.by) return { ask, note: "" };
  // With income still to come, the ceiling is the money in hand and that income.
  if (toCome > 0) ib = { ...ib, most: ib.most + toCome };
  const said = ask.billsSubs ?? ask.billsHint ?? 0;
  const bills = ib.billsBudget > 0 ? ib.billsBudget : said;
  const spending = ask.spending ?? (ask.total !== undefined ? ask.total - said : undefined);
  if (spending === undefined) return { ask, note: "" };
  // Within a peso of the ceiling is the ceiling: a model rounds.
  const atCeiling = (v: number | undefined): boolean => v !== undefined && Math.abs(v - ib.most) <= 100;
  const { total: _total, billsHint: _hint, ...rest } = ask;
  if (atCeiling(ask.total) || atCeiling(spending + said) || atCeiling(spending)) {
    return {
      ask: { ...rest, spending: ib.most, billsSubs: bills },
      note: `${formatMoney(ib.most)} is what your money covers for spending this month (${mostWords(ib)}). Bills and subscriptions have their own budget${bills > 0 ? `, ${formatMoney(bills)}` : ""}, so nothing is taken out of spending for them.`,
    };
  }
  if (spending > ib.most) {
    return {
      ask: { ...rest, spending: ib.most, billsSubs: bills },
      note: `Brought down to ${formatMoney(ib.most)}, what your money covers for spending this month (${mostWords(ib)}). ${formatMoney(spending)} would be more than you hold.`,
    };
  }
  return { ask, note: "" };
}
