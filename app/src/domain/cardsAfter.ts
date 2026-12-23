/**
 * What would be left once the cards still waiting are added: "how much will
 * be left", "what will Wallet A have after this", "how much will I still owe".
 *
 * 23 December 2026 sweep: under an open card all three went to the model, and
 * "how much will be left in Wallet B" was answered with what it holds now, as
 * if the card were not there.
 */
import { accountsIn } from "./betweenAccounts";
import { walletBalance } from "./balances";
import { outstandingOf, type Debt } from "./debt";
import { formatMoney } from "./money";
import type { ReferenceLists, Transaction } from "./types";

const LEAD = String.raw`(?:(?:and|so|then|but|ok(?:ay)?|wait|hey)\s*,?\s+)*`;
const AFTER = String.raw`(?:\s+(?:after|once|when|if)\s+(?:(?:this|that|it|these|those|them|i\s+add\s+(?:it|this|that|them|these)|(?:this|that|it)(?:'s|\s+is)\s+(?:added|saved|paid)|(?:i\s+)?pay(?:ing)?\s+(?:it|this|that)|adding\s+(?:it|this|them))|all\s+(?:of\s+)?(?:this|that|these|them)))`;

/** Whether the words ask what the open cards would leave. Never one with a sum of its own, or about a budget or a kind of spending. */
export function asksWhatIsLeft(said: string): boolean {
  const t = said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
  if (!t || t.length > 90 || /\d/.test(t) || /\b(?:budget|limit|allocations?|month|week|goal|plans?|bills?)\b/i.test(t)) return false;
  const whole = (body: string): boolean => new RegExp(`^${LEAD}(?:${body})$`, "i").test(t);
  if (/\bto\s+(?:pay|spend|save|buy)\b/i.test(t)) return false;
  return (
    whole(String.raw`(?:how\s+much|what|what's|magkano)\s+(?:(?:will|would)\s+|is\s+(?:going\s+to\s+)?)?(?:(?:i|there|that)\s+)?(?:(?:still\s+)?(?:be|have|get|become)\s+)?(?:still\s+)?(?:left|remain(?:ing)?|matitira|natitira|matira)(?:\s+(?:in|on|sa|with)\s+[a-z0-9 ]{2,30}?)?${AFTER}?`) ||
    whole(String.raw`(?:how\s+much|what|what's)\s+(?:will|would|do|does|is|are)\s+[a-z0-9 ']{1,40}?(?:have|hold|be|has|holds|balance)?(?:\s+left)?${AFTER}`) ||
    whole(String.raw`(?:how\s+much|what)\s+(?:will|would)\s+[a-z0-9 ]{1,30}\s+(?:have|hold)(?:\s+(?:left|then|now))?`) ||
    whole(String.raw`how\s+much\s+(?:cash|money|[a-z0-9 ]{2,20}?)\s+(?:will|would)\s+i\s+(?:still\s+)?(?:have|hold)(?:\s+(?:left|then|now))?${AFTER}?`) ||
    asksStillOwed(t)
  );
}
/** "How much do I owe" is today's; "will I still owe" is after the cards. */
const asksStillOwed = (t: string): boolean => {
  const owed = String.raw`(?:i|he|she|they)\s+(?:still\s+|then\s+)*(?:owe|be\s+owed)(?:\s+(?:me|then|left|on\s+it|them|him|her))*`;
  return new RegExp(String.raw`^${LEAD}(?:how\s+much|what)\s+(?:(?:will|would)\s+${owed}${AFTER}?|do\s+${owed}${AFTER})$`, "i").test(t);
};

export interface CardsAfter {
  /** The ledger as it is, and the rows the open cards would add to it. */
  readonly now: readonly Transaction[];
  readonly added: readonly Transaction[];
  readonly cards: number;
  /** Cards that cannot be counted yet: no amount, or no account. */
  readonly unread: number;
  readonly reference: ReferenceLists;
  readonly debts: readonly Debt[];
}

/** What each account the cards touch would hold, the one asked about first, and what stays owed. Null when no card says enough. */
export function leftAfter(said: string, f: CardsAfter): string | null {
  if (f.added.length === 0) return null;
  const then = [...f.now, ...f.added];
  const once = f.cards === 1 ? "once this card is added" : `once the ${f.cards} cards above are added`;
  const accounts = [...f.reference.wallets, ...f.reference.savings];
  const named = accountsIn(said, accounts);
  const touched = accounts.filter((a) => f.added.some((t) => t.fromWallet === a || t.toWallet === a));
  const owedOn = [...new Set(f.added.flatMap((t) => (t.debtId ? [t.debtId] : [])))].flatMap((id) => {
    const d = f.debts.find((x) => x.id === id);
    return d ? [{ d, now: outstandingOf(f.now, id), then: outstandingOf(then, id) }] : [];
  });
  const debtLine = ({ d, now, then: after }: (typeof owedOn)[number], strong: boolean): string => {
    const theirs = d.kind === "receivable";
    const words = after <= 0 ? `${d.name} would be cleared` : theirs ? `${d.name} would owe you ${formatMoney(after)}` : `${formatMoney(after)} would still be owed on ${d.name}`;
    return `${strong ? `**${words}**` : words}, from ${formatMoney(now)}`;
  };
  const line = (a: string, strong: boolean): string => {
    const now = walletBalance(f.now, a);
    const after = walletBalance(then, a);
    if (now === after) return strong ? `**${a} stays at ${formatMoney(now)}**: ${f.cards === 1 ? "this card does" : "these cards do"} not touch it` : "";
    const words = `${a} would hold ${formatMoney(after)}`;
    return `${strong ? `**${words}**` : words}, from ${formatMoney(now)}`;
  };
  const order = [...named, ...touched.filter((a) => !named.includes(a))];
  const owe = /\bowe[ds]?\b/i.test(said);
  const parts = [...(owe ? owedOn.map((o, i) => debtLine(o, i === 0)) : []), ...order.map((a, i) => line(a, i === 0 && !(owe && owedOn.length > 0))), ...(owe ? [] : owedOn.map((o) => debtLine(o, order.length === 0)))].filter(Boolean);
  if (parts.length === 0) return null;
  const spend = (rows: readonly Transaction[]): number => f.reference.wallets.reduce((s, w) => s + walletBalance(rows, w), 0);
  const wallets = touched.some((a) => f.reference.wallets.includes(a)) && f.reference.wallets.length > 1 && named.length === 0 ? ` Your spending wallets would hold ${formatMoney(spend(then))} in all.` : "";
  const missing = f.unread > 0 ? ` ${f.unread === 1 ? "One card is" : `${f.unread} cards are`} left out: ${f.unread === 1 ? "it has" : "they have"} no amount or account yet.` : "";
  // Said once, with the first figure the cards change.
  const at = parts.findIndex((p) => !p.includes(" stays at "));
  return `${parts.map((p, i) => `${p}${i === at ? `, ${once}` : ""}.`).join(" ")}${wallets}${missing}`;
}
