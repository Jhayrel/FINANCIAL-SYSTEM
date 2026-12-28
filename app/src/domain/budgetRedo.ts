/**
 * "Redo my budget based on my income": from what usually comes in, not from
 * what is already spent.
 *
 * The owner, 29 December 2026, with everything spent and three days left,
 * was offered December's budget raised to exactly what December had already
 * spent. That is not a budget from income: it leaves nothing to spend and
 * only hides that the month went over. A month with nothing left to give
 * cannot be planned again, so it is said to be over and stays as it is, and
 * the month ahead is planned from the income a usual month brings, less the
 * debt due and the bills, with what is planned counted in.
 */
import { BUDGET_STEP, type BudgetAdvice } from "./budgetAdvice";
import { daysInMonth, formatMedium, MONTH_NAMES } from "./dates";
import type { Centavos } from "./money";
import type { RunningBudget } from "./runningBudget";
import type { IsoDate } from "./types";

type Money = (c: Centavos) => string;

/** Nothing the wallets hold is free for spending, so the running month's budget has nothing to be made from. */
export const nothingToPlanWith = (r: Pick<RunningBudget, "free" | "was">): boolean => r.free < BUDGET_STEP && r.was.spending > 0;

/** Why the running month is left as it is. */
export function overAlreadyWords(r: RunningBudget, money: Money): string {
  const name = MONTH_NAMES[r.month - 1] ?? "This month";
  const past = r.spent - r.was.spending;
  const held = r.wallets > 0 ? `the ${money(r.wallets)} in your wallets is ${r.spokenFor >= r.wallets ? "all" : "mostly"} for bills and debt still to pay` : "your wallets are empty";
  return past > 0
    ? `${name} stays at ${money(r.was.spending)}: ${money(r.spent)} is spent, ${money(past)} past it, and ${held}. Raising it to what is already spent would add no money and only hide that it went over.`
    : `${name} stays at ${money(r.was.spending)}: ${held}, so there is nothing to raise it with.`;
}

/** The month ahead, worked from the income: a table that adds up, then what was cut to fit. */
export function fromIncomeWords(input: {
  readonly advice: BudgetAdvice;
  /** The income was said, not read from the usual month. */
  readonly said: boolean;
  /** The running month first, when it is why the month ahead is planned. */
  readonly running?: RunningBudget | null;
  /** The regular pay, when it is known, as "usually comes". */
  readonly pay?: { readonly item: string; readonly amount: Centavos; readonly next: IsoDate } | null;
  readonly money: Money;
}): string {
  const { advice: a, said, money } = input;
  const month = MONTH_NAMES[a.month - 1] ?? "";
  const fit = a.fit;
  const income = fit?.income ?? a.typicalIncome;
  const spending = fit && !fit.fits ? fit.spending : a.spending;
  const keep = fit?.keep ?? 0;
  const planned = (a.planned ?? []).reduce((v, l) => v + l.amount, 0);
  const daily = Math.max(0, spending - planned);
  const spare = income - keep - a.debtDue - a.billsSubs - spending;
  const row = (what: string, amount: string): string => `| ${what} | ${amount} |`;
  const minus = (c: Centavos): string => `\u2212${money(c)}`;
  const parts: string[] = [];
  if (input.running) parts.push(overAlreadyWords(input.running, money));
  const title = `**${a.name}, from your income: ${money(spending)} for spending and ${money(a.billsSubs)} for bills and subscriptions.**`;
  if (input.running) parts.unshift(title);
  else parts.push(title);
  parts.push(
    [
      "| Worked out from | Amount |",
      "| --- | ---: |",
      row(said ? "Income you said" : "Income in a usual month", money(income)),
      ...(keep > 0 ? [row("Kept to save", minus(keep))] : []),
      ...(a.debtDue > 0 ? [row(`Debt due in ${month}`, minus(a.debtDue))] : []),
      row("Bills and subscriptions", minus(a.billsSubs)),
      row("Spending budget", minus(spending)),
      row(spare >= 0 ? "Left over" : "Short", spare >= 0 ? money(spare) : minus(-spare)),
    ].join("\n"),
  );
  const perDay = Math.floor(daily / daysInMonth(a.year, a.month) / 100) * 100;
  parts.push(
    planned > 0
      ? `Of the spending, ${money(planned)} is for ${(a.planned ?? []).map((l) => l.name).join(", ")}, already planned. That leaves ${money(daily)} for day to day, about ${money(perDay)} a day.`
      : `That is about ${money(perDay)} a day.`,
  );
  if (fit && fit.short > 0) parts.push(`Even with every want cut it is ${money(fit.short)} short, so something planned has to move or more has to come in.`);
  else if (fit && !fit.fits && fit.cuts.length > 0)
    parts.push([`Your usual month costs more than that, so these come down:`, "", "| Kind | Usual | In this budget |", "| --- | ---: | ---: |", ...fit.cuts.slice(0, 6).map((c) => `| ${c.name} | ${money(c.from)} | ${money(c.to)} |`)].join("\n"));
  if (!said)
    parts.push(
      `The income is the middle of your last ${a.read.length} full months, not a promise.${input.pay ? ` ${money(input.pay.amount)} from ${input.pay.item} usually comes about ${formatMedium(input.pay.next)}.` : ""} If you expect another figure, say it, like "I expect 15000", and it is worked out again.`,
    );
  return parts.join("\n\n");
}
