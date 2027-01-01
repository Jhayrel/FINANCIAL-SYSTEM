/**
 * What is done with a credit line, said in the chat before it is done
 * (owner, 30 December 2026: "run every scenario of those and how can they be
 * used").
 *
 * With one line these were rare; with a second lender they are the ordinary
 * ones: which line to borrow on, whether a sum fits, what paying only a part
 * leaves, what not paying means, one line paid with another, two lines made
 * one, and a new line opened. The model was handed no figures for them, and
 * three were read as something else altogether: a new card's limit became
 * the month's budget.
 *
 * Every figure is the Debt screen's. A penalty, a rate or a smallest payment
 * the app does not hold is said to be the lender's to give, never guessed.
 */
import { creditRoom, takesLimit } from "./creditLimit";
import { amountSaid, creditWhatIf, type CreditOutcome } from "./creditWhatIf";
import { dayInWords, daysBetween, formatMedium } from "./dates";
import { debtDue, owedParts, paymentCovers, positionsOf, type Debt } from "./debt";
import { isQuestion } from "./intent";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

export type LineTalk =
  /** "Can I borrow 6000 on my Pay Later?", "which card should I use for 5500?", "Pay Later or Store Card for 1000?" */
  | { readonly kind: "borrow"; readonly amount: Centavos; readonly named: readonly Debt[] }
  /** "I will pay only 500 on my Store Card", "what if I pay 500 of it?" */
  | { readonly kind: "part"; readonly amount: Centavos; readonly debt: Debt }
  /** "What happens if I don't pay my Store Card tomorrow?" */
  | { readonly kind: "unpaid"; readonly debt: Debt }
  /** "I transferred my Store Card balance to Pay Later": one line paid with another. */
  | { readonly kind: "swap"; readonly from: Debt; readonly to: Debt; readonly amount: Centavos | null }
  /** "Merge Store Card into Pay Later." */
  | { readonly kind: "merge"; readonly from: Debt; readonly to: Debt }
  /** "Open a new credit card with Acme with 20000 limit." */
  | { readonly kind: "open"; readonly name: string; readonly limit: Centavos | null };

const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const BORROW = /\b(?:borrow(?:ing)?|loan|utang(?:in)?|umutang|hiram(?:in)?|humiram|cash\s+advance|draw)\b/i;
const WHICH = /\b(?:which|what|alin|aling)\s+(?:of\s+(?:my|the)\s+)?(?:credit\s+)?(?:card|cards|credit|credits|line|lines|lender|bank|one)\b/i;
const NOT_PAY = /\b(?:don'?t|do\s+not|can'?t|cannot|won'?t|will\s+not|not|never|skip(?:ping)?|miss(?:ing)?|forgot?|forget|di(?:\s+ko)?|hindi(?:\s+ko)?)\b[^.?!]{0,24}\b(?:pay(?:ing|ment)?|paid|bayad(?:an)?|mabayaran|settle)\b|\b(?:skip|miss)\b[^.?!]{0,24}\bdue\b|\bpay(?:ing)?\b[^.?!]{0,30}\blate\b/i;
const PAID = /\b(?:paid|nagbayad|binayaran|bayad\s+na)\b/i;

/** The lines a message names, in the order it names them, the longer name first where two start alike. */
export function linesIn(text: string, debts: readonly Debt[]): Debt[] {
  const found: { readonly at: number; readonly end: number; readonly debt: Debt }[] = [];
  for (const debt of debts.filter((d) => !d.archived).sort((a, b) => b.name.length - a.name.length)) {
    const m = debt.name.trim().length > 1 ? new RegExp(String.raw`(?<![a-z0-9])${esc(debt.name)}(?![a-z0-9])`, "i").exec(text) : null;
    if (!m || found.some((f) => m.index < f.end && m.index + m[0].length > f.at)) continue;
    found.push({ at: m.index, end: m.index + m[0].length, debt });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.debt);
}

/** The new line's name: "with Acme", "called Travel", "an Acme card". */
function newName(t: string): string {
  const of = /\b(?:called|named|with|from|at|by|sa)\s+["'\u201c]?([a-z][\w&'. -]{0,40}?)(?=["'\u201d]?\s*(?:$|[,.!?]|\b(?:with|and|that|which|has|for|limit|of|due|bill\w*|at)\b|\u20b1|php|\d))/i.exec(t)?.[1];
  const beside = /\b(?:new|another)\s+(?!credit\b|card\b|line\b|loan\b)([a-z][\w&'-]*(?:\s+(?!credit\b|card\b|line\b)[a-z][\w&'-]*)?)\s+(?:credit\s+)?(?:card|line)\b/i.exec(t)?.[1];
  const name = (of ?? beside ?? "").trim().replace(/^(?:a|an|the|my)\s+/i, "");
  return name === name.toLowerCase() ? name.replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase()) : name;
}

export function readLineTalk(said: string, debts: readonly Debt[]): LineTalk | null {
  const t = said.trim().replace(/\u2019/g, "'").replace(/\s+/g, " ");
  if (!t || t.length > 180 || /#\s*\d/.test(t)) return null;
  const mine = debts.filter((d) => !d.archived && d.kind === "payable" && d.form !== "pass-through" && d.form !== "informal");
  const spelt = linesIn(t, mine);
  // "My credit", "the loan": the one line there is, when there is one (1 January 2027).
  const named = spelt.length === 0 && mine.length === 1 && /\b(?:my|the|ang|sa)\s+(?:credit|loan|debt|utang)\b(?!\s+(?:limit|score|room))/i.test(t) ? mine : spelt;
  const amount = amountSaid(t);
  const asked = isQuestion(t);

  // A new card or credit line: its limit is the line's, never the budget's.
  if (/\b(?:open(?:ed|ing)?|add(?:ing)?|creat(?:e|ing)|register|set\s+up|start|got|get(?:ting)?|have|applied\s+for)\b/i.test(t) && /\b(?:new|another|a|an)\s+(?:[\w&'-]+\s+){0,2}?(?:credit\s+(?:card|line)|card|pay\s+later)\b/i.test(t) && /\b(?:new|another|credit\s+line|limit)\b/i.test(t) && named.length === 0 && !asked && !/\b(?:for|bought|buy|gift|load|sim)\b/i.test(t)) {
    return { kind: "open", name: newName(t), limit: /\blimit\b/i.test(t) ? amount : null };
  }

  const [first, second] = named;
  if (first && second && named.length === 2) {
    if (/\b(?:merge|combine|join|consolidate)\b/i.test(t)) return { kind: "merge", from: first, to: second };
    // One line paid with the other. "I borrowed 1000 from Pay Later, then paid my Store Card 1000" is two entries already.
    if (!BORROW.test(t.replace(new RegExp(named.map((d) => esc(d.name)).join("|"), "gi"), " ")) && !/\bborrowed\b|\b(?:or|vs\.?|versus|and|then)\b/i.test(t)) {
      const before = new RegExp(String.raw`\b(to|into|with|using|from|via|through)\s+(?:my\s+|the\s+)?${esc(second.name)}(?![a-z0-9])`, "i").exec(t)?.[1]?.toLowerCase();
      // "Transfer to Pay Later from Store Card": the one it comes from is the one paid off.
      if (before && /\b(?:balance\s+transfer|transfer(?:red|ring)?|mov(?:e|ed|ing))\b/i.test(t)) return before === "from" ? { kind: "swap", from: second, to: first, amount } : { kind: "swap", from: first, to: second, amount };
      if (before && before !== "to" && before !== "into" && /\b(?:pa(?:y|id|ying)|settled?)\b/i.test(t)) return { kind: "swap", from: first, to: second, amount };
    }
  }

  if (amount !== null && !PAID.test(t)) {
    const borrows = BORROW.test(t);
    if ((asked && ((borrows && named.length > 0) || (WHICH.test(t) && (borrows || /\b(?:card|credit|line|lender)s?\b/i.test(t))))) || (named.length > 1 && asked)) {
      const lines = named.length > 0 ? named : mine;
      if (lines.some(takesLimit)) return { kind: "borrow", amount, named };
    }
    const pays = /\b(?:pay(?:ing)?|bayad(?:an)?|magbabayad)\s+(?:(?:only|just|them|it|the|my|a|part|of|for|on|lang|muna|[a-z]+)\s+){0,6}?(?:\u20b1|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(t)?.[1];
    if (first && named.length === 1 && pays && (/\b(?:only|just|part(?:ial(?:ly)?)?|lang|muna|instead)\b/i.test(t) || /\b(?:if|kung)\b/i.test(t))) {
      const part = amountSaid(`php ${pays}`);
      if (part !== null) return { kind: "part", amount: part, debt: first };
    }
  }

  if (first && named.length === 1 && amount === null && NOT_PAY.test(t) && (asked || /\bif\b/i.test(t))) return { kind: "unpaid", debt: first };
  return null;
}

export interface LineTalkFacts {
  readonly debts: readonly Debt[];
  readonly transactions: readonly Transaction[];
  readonly asOf: IsoDate;
  readonly wallets: Centavos;
}

export interface LineTalkTold {
  readonly words: string;
  /** Buttons, each said as a message: the entries that record it. */
  readonly makes: readonly { readonly label: string; readonly words: string }[];
}

const plain = (c: Centavos): string => (c % 100 === 0 ? String(c / 100) : `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, "0")}`);
const until = (asOf: IsoDate, on: IsoDate): string => {
  const n = daysBetween(asOf, on);
  return n < 0 ? `${-n} ${n === -1 ? "day" : "days"} ago` : n === 0 ? "today" : `in ${n} ${n === 1 ? "day" : "days"}`;
};
const list = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

function borrowAnswer(amount: Centavos, named: readonly Debt[], f: LineTalkFacts): LineTalkTold {
  const money = formatMoney;
  const all = f.debts.filter((d) => !d.archived && takesLimit(d));
  const read = (d: Debt) => ({ d, room: creditRoom(d, f.transactions, f.asOf), o: creditWhatIf({ debt: d, amount, on: f.asOf }, f.transactions, f.asOf) });
  const lines = all.map(read);
  const fits = (l: { readonly o: CreditOutcome }): boolean => l.o.leftAfter === null || l.o.leftAfter >= 0;
  const asked = named.length > 0 ? lines.filter((l) => named.some((d) => d.id === l.d.id)) : lines;
  const ok = asked.filter(fits);
  const known = ok.filter((l) => l.o.lastPair !== null).sort((a, b) => a.o.charge - b.o.charge);
  const short = (l: (typeof lines)[number]): string => `${money(l.room?.available ?? 0)} is left to borrow there, ${money(-(l.o.leftAfter ?? 0))} less than it needs${l.o.charge > 0 && l.room?.counts === "fees" ? " with its fees" : ""}`;

  let head: string;
  if (asked.length === 1) {
    const one = asked[0]!;
    const others = lines.filter((l) => l !== one && fits(l) && l.room);
    head = fits(one)
      ? `**Yes, ${money(amount)} fits on ${one.d.name}${one.room ? "" : ", as far as the app knows: no limit is set for it"}.**${one.room && one.o.leftAfter !== null ? ` ${money(one.o.leftAfter)} would be left to borrow.` : ""}`
      : `**No, ${money(amount)} does not fit on ${one.d.name}:** ${short(one)}.${others.length > 0 ? ` It fits on ${list(others.map((l) => l.d.name))}.` : ""}`;
  } else if (ok.length === 0) {
    head = `**${money(amount)} fits on none of them.** ${asked.map((l) => `${l.d.name}: ${short(l)}`).join(". ")}.`;
  } else if (ok.length === 1) {
    head = `**${ok[0]!.d.name}: it is the only one ${money(amount)} fits on.**`;
  } else if (known.length > 1 && known[0]!.o.charge < known[1]!.o.charge) {
    head = `**${known[0]!.d.name} costs less:** about ${money(known[0]!.o.charge)} in fees on ${money(amount)}, against ${money(known[1]!.o.charge)} on ${known[1]!.d.name}, going by what each charged last time.`;
  } else {
    const later = [...ok].filter((l) => l.o.due).sort((a, b) => b.o.due!.localeCompare(a.o.due!))[0];
    head = later ? `**It fits on ${list(ok.map((l) => l.d.name))}.** ${later.d.name} is due last, ${dayInWords(later.o.due!)}.` : `**It fits on ${list(ok.map((l) => l.d.name))}.**`;
  }

  const rows = asked.map(
    (l) => `| ${l.d.name} | ${l.room ? money(l.room.available) : "No limit set"} | ${l.o.leftAfter === null ? "" : l.o.leftAfter >= 0 ? money(l.o.leftAfter) : "Does not fit"} | ${l.o.lastPair ? money(l.o.charge) : "None yet"} | ${l.o.due ? formatMedium(l.o.due) : "No billing day set"} |`,
  );
  const out = [head, ["| Line | Left to borrow | Left after it | Fees, about | Due |", "| --- | ---: | ---: | ---: | --- |", ...rows].join("\n")];
  if (f.wallets >= amount) out.push(`Your wallets hold ${money(f.wallets)}. Borrowed money is paid back out of a later month, so use your own first if that part of it is free.`);
  out.push("The fees are worked out from the last borrowing on each line. The lender sets the real figure.");
  const on = asked.length === 1 ? (fits(asked[0]!) ? asked[0]! : null) : (ok.length === 1 ? ok[0]! : known.length > 1 ? known[0]! : null);
  return { words: out.join("\n\n"), makes: on ? [{ label: `Record borrowing on ${on.d.name}`, words: `I borrowed ${plain(amount)} from ${on.d.name} to ${on.d.wallet}` }] : [] };
}

export function lineTalkAnswer(ask: Exclude<LineTalk, { kind: "open" }>, f: LineTalkFacts): LineTalkTold {
  const money = formatMoney;
  if (ask.kind === "borrow") return borrowAnswer(ask.amount, ask.named, f);

  if (ask.kind === "merge") {
    return {
      words: `**${ask.from.name} and ${ask.to.name} stay two lines.** Each has its own limit, bill and due date, so making them one would mix what each lender is owed. If ${ask.to.name} paid off ${ask.from.name}, record that instead: what is owed moves over, and ${ask.from.name} can be archived once nothing is left on it.`,
      makes: owedParts(f.transactions, ask.from.id, f.asOf).owed > 0 ? [{ label: `${ask.to.name} paid it off`, words: `I transferred my ${ask.from.name} balance to ${ask.to.name}` }] : [],
    };
  }

  if (ask.kind === "swap") {
    const owed = owedParts(f.transactions, ask.from.id, f.asOf).owed;
    if (owed <= 0) return { words: `**Nothing is owed on ${ask.from.name}**, so there is no balance to move to ${ask.to.name}.`, makes: [] };
    const sum = Math.min(ask.amount ?? owed, owed);
    const room = creditRoom(ask.to, f.transactions, f.asOf);
    const past = room && sum > room.available ? ` ${ask.to.name} has ${money(room.available)} left to borrow, so ${money(sum)} is past its limit: check that the lender let it through.` : "";
    const wallet = ask.to.wallet;
    return {
      words: `**That is two entries, so both lines read right:** ${money(sum)} borrowed on ${ask.to.name}, then ${money(sum)} paid on ${ask.from.name}. Both go through ${wallet}, so no account balance moves, and what you owe in all stays the same.${past} Any fee ${ask.to.name} added for it goes on its borrowing.`,
      makes: [{ label: "Make both entries", words: `I borrowed ${plain(sum)} from ${ask.to.name} to ${wallet} and paid my ${ask.from.name} ${plain(sum)} from ${wallet}` }],
    };
  }

  const { debt } = ask;
  const position = positionsOf([debt], f.transactions, f.asOf)[0]!;
  const due = debtDue(position, f.transactions, f.asOf);
  const parts = owedParts(f.transactions, debt.id, f.asOf);
  if (parts.owed <= 0) return { words: `**Nothing is owed on ${debt.name}**, so nothing has to be paid.`, makes: [] };
  const asks = due.nextDue ? `${money(due.amountDue)} is due ${dayInWords(due.nextDue)}, ${until(f.asOf, due.nextDue)}` : `${money(parts.owed)} is owed, with no due date set for it`;
  const lender = "The app does not hold what the lender charges for that: its app or its bill says it.";

  if (ask.kind === "unpaid") {
    return {
      words: [
        `**${asks}.** Left unpaid, the lender can add a late fee or interest, and what you owe of ${money(parts.owed)} grows by it. ${lender}`,
        `Here it stays under What needs you as late until a payment is recorded, and nothing else changes: no balance moves by itself.${f.wallets >= due.amountDue && due.amountDue > 0 ? ` Your wallets hold ${money(f.wallets)}, so it can be paid now.` : ` Your wallets hold ${money(f.wallets)}. Paying a part before the day usually costs less than paying nothing: ask the lender for the smallest payment.`}`,
        `If a late fee is added, say "${debt.name} charged me 50 late fee" and it goes on what you owe.`,
      ].join("\n\n"),
      makes: [],
    };
  }

  const covers = paymentCovers(ask.amount, parts);
  const over = ask.amount > parts.owed;
  if (over) return { words: `**Only ${money(parts.owed)} is owed on ${debt.name}**, so ${money(ask.amount)} is ${money(ask.amount - parts.owed)} more than it takes to clear it.`, makes: [{ label: `Record paying ${money(parts.owed)}`, words: `I paid my ${debt.name} ${plain(parts.owed)} from ${debt.wallet}` }] };
  const stillDue = Math.max(0, due.amountDue - ask.amount);
  const goes = covers.fees > 0 && covers.borrowed > 0 ? `${money(covers.fees)} of it covers interest and fees first, then ${money(covers.borrowed)} of what you borrowed.` : covers.fees > 0 ? "All of it goes to interest and fees, which are taken first." : "All of it comes off what you borrowed.";
  return {
    words: [
      `**${money(covers.left)} would still be owed on ${debt.name}** after paying ${money(ask.amount)}. ${goes}`,
      stillDue > 0
        ? `${asks}, so ${money(stillDue)} of that is left to pay by then. If it is not, the lender can add interest or a late fee to the rest. ${lender}`
        : `${asks}, and this covers it.`,
    ].join("\n\n"),
    makes: [{ label: `Record paying ${money(ask.amount)}`, words: `I paid my ${debt.name} ${plain(ask.amount)} from ${debt.wallet}` }],
  };
}

/** What a new line needs, said once: the rest is filled in on Settings. */
export function newLineWords(name: string, limit: Centavos | null): string {
  return `**A new credit line is added in Settings, Credit and loans.** ${name ? `${name} is in the box there: pick` : "Give it a name and pick"} the account it pays into and press Add. Then set${limit !== null && limit > 0 ? ` its ${formatMoney(limit)} limit,` : " its limit,"} when its bill closes and when it is due on the Debt screen. It is not part of the budget: only what you spend is.`;
}
