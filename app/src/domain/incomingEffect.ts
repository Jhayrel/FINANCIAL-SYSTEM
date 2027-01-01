/**
 * What money coming in changes, across the whole app: "what will happen to
 * my system if I receive a 400 gift", "I expect a 700 gift, how will that
 * affect March's budget".
 *
 * Both were asked in the last week of December 2026. The first made a card
 * for money nobody had received; the second was answered for the bills of
 * the next 30 days and never said a word about the month it named, three times over.
 */
import { dayFigures } from "./monthPlan";
import type { Centavos } from "./money";
import { formatMoney } from "./money";
import type { IsoDate } from "./types";
import { formatMedium } from "./dates";
import { earlyWords, type Incoming } from "./monthNeeds";
import type { MonthMoney } from "./monthMoney";

export interface EffectFacts {
  readonly wallets: Centavos;
  /** Wallets less everything due by `lastsUntil`: below zero when short. */
  readonly free: Centavos;
  readonly days: number;
  readonly spentToday: Centavos;
  readonly lastsUntil: IsoDate;
  readonly monthName: string;
  readonly monthIncome: Centavos;
  readonly netWorth: Centavos;
  readonly budget: { readonly spending: Centavos; readonly spent: Centavos } | null;
  /** The account money like it usually goes into, or "". */
  readonly usualWallet: string;
}

const php = formatMoney;

/** Below zero as a shortfall in words is easier to read than a minus sign in a cell. */
const change = (label: string, now: Centavos, then: Centavos): string => `| ${label} | ${php(now)} | ${php(then)} |`;

export function incomingEffectWords(inc: Incoming, f: EffectFacts, month: MonthMoney | null, what = "it", saidBefore = "", /** It comes in that month itself, not carried into it. */ arrives = false): string {
  const amount = inc.amount;
  const out: string[] = [];
  const freeThen = f.free + amount;
  const short = f.free < 0;
  // The Dashboard's own rate from tomorrow (`dayFigures`), so the two never disagree.
  const perDay = (free: Centavos): Centavos => dayFigures(Math.max(0, free), f.spentToday, f.days).perDayAfter;
  const until = formatMedium(f.lastsUntil);
  out.push(
    !short
      ? `**All ${php(amount)} is free to use.** Your wallets already cover everything due by ${until}, so ${what} goes on top.`
      : freeThen <= 0
        ? `**All ${php(amount)} is already needed.** Your wallets are ${php(-f.free)} short of what falls due by ${until}, so ${what} brings that down to ${php(-freeThen)} and leaves nothing free to spend yet.`
        : `**${php(-f.free)} of the ${php(amount)} is already needed, and ${php(freeThen)} is free to use.** Your wallets are ${php(-f.free)} short of what falls due by ${until}, so that is covered first.`,
  );
  if (inc.pays.length > 0) out.push([`**Where it goes first**, nearest due first:`, ...inc.pays.map((p) => `- ${p.name}: ${php(p.amount)}${p.partly ? " (part of it)" : p.rest ? " (the rest of it)" : ""}${p.due ? `, due ${formatMedium(p.due).replace(/, \d{4}$/, "")}` : ""}`)].join("\n"));
  if (inc.early.length > 0) out.push(earlyWords(inc, php, (d) => formatMedium(d).replace(/, \d{4}$/, "")));
  out.push(
    [
      "**What changes in the app**",
      "",
      "| | Now | With it |",
      "| :-- | --: | --: |",
      change("In your wallets", f.wallets, f.wallets + amount),
      ...(short ? [change(`Still short by ${until.replace(/, \d{4}$/, "")}`, -f.free, Math.max(0, -freeThen))] : []),
      change("Safe to spend", Math.max(0, f.free), Math.max(0, freeThen)),
      change("A day, from tomorrow", perDay(f.free), perDay(freeThen)),
      change(`${arrives && month ? month.name.split(" ")[0]! : f.monthName}'s income`, arrives ? 0 : f.monthIncome, (arrives ? 0 : f.monthIncome) + amount),
      change("Net worth", f.netWorth, f.netWorth + amount),
    ].join("\n"),
  );
  if (month) {
    const name = month.name.split(" ")[0]!;
    // What is left of today's money for that month: the wallets after this month's own bills, never less than nothing.
    const nowFor = Math.max(0, month.wallets);
    const thenFor = Math.max(0, month.wallets + amount);
    const expected = month.incomes.reduce((s, i) => s + i.amount, 0);
    const needNow = Math.max(0, month.outAll - expected - nowFor);
    const needThen = Math.max(0, month.outAll - expected - thenFor);
    const parts = month.outs.slice(0, 4).map((o) => `${o.label} ${php(o.amount)}`);
    out.push(
      [
        `**What it does to ${name}**`,
        month.outs.length > 0
          ? `${name} already has ${php(month.outAll)} to pay: ${parts.join(", ")}${month.outs.length > 4 ? ` and ${month.outs.length - 4} more` : ""}.${expected > 0 ? ` You ${saidBefore || "said you"} expect ${php(expected)} in it (${month.incomes.map((i) => i.label.toLowerCase()).join(" and ")}).` : ""}`
          : `Nothing is due in ${name} yet.`,
        ...(month.outs.length > 0
          ? [
              needNow > 0
                ? `${arrives ? `Coming in ${name}` : `Carried into ${name} whole`}, ${what} lowers what ${name} still needs from ${php(needNow)} to ${php(needThen)}${needThen === 0 ? ", so everything due in it is covered" : ""}.`
                : `${name}'s dues are covered without it, so ${what} raises what is left for the month from ${php(expected + nowFor - month.outAll)} to ${php(expected + thenFor - month.outAll)}, before any everyday spending.`,
            ]
          : []),
        `The budget for ${name} does not move by itself: a budget is a limit on spending, not money. ${what === "it" ? "It" : `${what.charAt(0).toUpperCase()}${what.slice(1)}`} pays for more of it.`,
      ].join("\n\n"),
    );
  } else if (f.budget) {
    const over = f.budget.spent - f.budget.spending;
    out.push(`**The budget stays the same**: ${f.monthName}'s spending limit is ${php(f.budget.spending)}, and ${over > 0 ? `you are ${php(over)} over it, money or not` : `${php(-over)} of it is left`}. Money coming in does not raise it by itself.`);
  }
  out.push(`Nothing is saved: this is only what would happen. When it comes in, it is saved as Revenue${f.usualWallet ? ` into ${f.usualWallet}, where money like it usually goes` : ""}, and every figure above moves at once.`);
  return out.join("\n\n");
}
