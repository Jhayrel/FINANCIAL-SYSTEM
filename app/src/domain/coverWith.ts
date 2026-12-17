/**
 * "With my 1,250.40 what can I cover only": which of what is due a sum pays,
 * in the order it falls due, and what is left after.
 *
 * The owner asked it on 17 December 2026 with the model out of reach, and
 * the sentence was read as a ₱1,250.40 spending entry. It is a question with
 * a figure in it, and the answer is worked out here from the same lists safe
 * to spend holds back, so the chat and the Dashboard never disagree.
 *
 * Needs first: this month's bills and debt payments, due order, late ones at
 * the top; then next month's first days; then plans; then allocations, which
 * are spending budgets rather than payments. One that does not fit is said
 * and skipped, so a smaller one after it can still be covered.
 */
import type { Centavos } from "./money";
import { figuresIn } from "./money";
import type { IsoDate } from "./types";
import type { MonthBrief } from "./monthPlan";
import { isOpenBill } from "./monthPlan";

export interface DueThing {
  readonly kind: "bill" | "debt" | "ahead" | "plan" | "allocation";
  readonly name: string;
  readonly amount: Centavos;
  /** Absent for an allocation, which is held to the month's end. */
  readonly dueOn?: IsoDate | undefined;
}

export interface Cover {
  readonly with: Centavos;
  readonly covered: readonly DueThing[];
  readonly short: readonly DueThing[];
  /** What the sum has left once the covered ones are paid. */
  readonly left: Centavos;
}

const RANK: Record<DueThing["kind"], number> = { bill: 0, debt: 0, ahead: 1, plan: 2, allocation: 3 };

/** Everything safe to spend holds back, needs first, each in due order. */
export function dueThings(brief: Pick<MonthBrief, "bills" | "debts" | "safe">): DueThing[] {
  const safe = brief.safe;
  const things: DueThing[] = [
    ...brief.bills.bills.filter((b) => isOpenBill(b) && b.amount > 0).map((b) => ({ kind: "bill" as const, name: b.item, amount: b.amount, dueOn: b.dueOn })),
    ...brief.debts.filter((d) => d.kind === "payable" && d.amount > 0).map((d) => ({ kind: "debt" as const, name: d.name, amount: d.amount, dueOn: d.dueOn })),
    ...(safe?.ahead ?? []).filter((a) => a.amount > 0 && (a.kind === "bill" || a.kind === "debt")).map((a) => ({ kind: "ahead" as const, name: a.name, amount: a.amount, dueOn: a.dueOn })),
    ...(safe?.plansDue ?? []).filter((p) => p.left > 0).map((p) => ({ kind: "plan" as const, name: p.title, amount: p.left, dueOn: p.due })),
    ...(safe?.allocations?.lines ?? []).filter((l) => l.held > 0).map((l) => ({ kind: "allocation" as const, name: l.name, amount: l.held })),
  ];
  return things
    .map((t, i) => ({ t, i }))
    .sort((a, b) => RANK[a.t.kind] - RANK[b.t.kind] || (a.t.dueOn ?? "9999").localeCompare(b.t.dueOn ?? "9999") || a.i - b.i)
    .map((x) => x.t);
}

/** "Is 1500 enough for my bills": bills and debt payments only, this month's and early next month's. */
export function billsOnlyAsked(text: string): boolean {
  return /\b(?:bills?|dues?|payments?|subscriptions?)\b/i.test(text) && !/\b(?:plans?|allocations?|everything|all)\b/i.test(text);
}

export function coverWith(sum: Centavos, things: readonly DueThing[]): Cover {
  let left = sum;
  const covered: DueThing[] = [];
  const short: DueThing[] = [];
  for (const t of things) {
    if (t.amount <= left) {
      covered.push(t);
      left -= t.amount;
    } else short.push(t);
  }
  return { with: sum, covered, short, left };
}

/**
 * The sum asked about, or null when the message does not ask what a sum
 * covers. "with my 1,250.40 what can I cover", "what can 3000 pay",
 * "is 1500 enough for my bills", "what bills can I pay with 2000".
 */
export function asksWhatCovers(text: string): Centavos | null {
  const asks =
    /\bwhat\s+(?:can|could|will|would|does|do)\s+(?:i|it|this|that|my\b[^?.!]*?|[₱p]?\s*[\d,.]+)\s*(?:cover|pay(?:\s+for)?|settle|afford)\b/i.test(text) ||
    /\b(?:which|what)\s+(?:bills?|payments?|ones?|things?|dues?)\s+(?:can|could|will|would|does)\b[^?.!]*\b(?:cover|pay|settle|afford)\b/i.test(text) ||
    /\b(?:is|are|would)\s+[₱p]?\s*[\d,.]+\s+(?:be\s+)?enough\b/i.test(text) ||
    /\b(?:enough|cover)\s+(?:for\s+)?(?:my\s+|the\s+)?(?:bills|dues|payments)\b[^?.!]*\bwith\b/i.test(text);
  if (!asks) return null;
  const figures = figuresIn(text).filter((f) => f > 0);
  return figures.length === 1 ? (figures[0] as Centavos) : null;
}

const KIND_WORD: Record<DueThing["kind"], string> = { bill: "bill", debt: "debt payment", ahead: "due early next month", plan: "plan", allocation: "allocation" };

/** The answer, plain: what it covers, what it does not, what is left. */
export function coverWords(cover: Cover, money: (c: Centavos) => string, day: (d: IsoDate) => string): string {
  const line = (t: DueThing): string => `${t.name} ${money(t.amount)} (${KIND_WORD[t.kind]}${t.dueOn ? `, ${day(t.dueOn)}` : ""})`;
  if (cover.covered.length === 0 && cover.short.length === 0) {
    return `Nothing is due that safe to spend holds back, so all ${money(cover.with)} is yours to spend.`;
  }
  const parts: string[] = [];
  if (cover.covered.length === 0) {
    parts.push(`${money(cover.with)} does not cover any of them on its own. The smallest is ${line([...cover.short].sort((a, b) => a.amount - b.amount)[0]!)}.`);
  } else {
    const paid = cover.covered.reduce((s, t) => s + t.amount, 0);
    parts.push(`**${money(cover.with)} covers ${cover.covered.length === 1 ? "this" : `these ${cover.covered.length}`}, ${money(paid)} in all**, in the order they fall due:`);
    parts.push(cover.covered.map((t) => `- ${line(t)}`).join("\n"));
  }
  if (cover.short.length > 0) {
    const owe = cover.short.reduce((s, t) => s + t.amount, 0);
    parts.push(`Not covered, ${money(owe)} together:`);
    parts.push(cover.short.map((t) => `- ${line(t)}`).join("\n"));
  }
  parts.push(
    cover.short.length === 0
      ? `**${money(cover.left)} is left** after all of them, free to spend.`
      : `${money(cover.left)} is left over, not enough for the next one${cover.short.length === 1 ? "" : "s"}.`,
  );
  return parts.join("\n\n");
}
