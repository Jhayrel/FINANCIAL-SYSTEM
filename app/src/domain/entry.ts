/**
 * Transaction entry: spec 5.11 (write path) and style guide §3.3.
 *
 * Pure. Given a draft and the ledger, it says which fields the chosen flow
 * needs, what is invalid, and what the user should be warned about. The screen
 * renders the result; it decides nothing itself.
 *
 * Warnings are proceed-able by design. The Excel let you record whatever
 * actually happened, including going negative, and taking that away would make
 * the app lie about reality rather than reflect it.
 */

import { walletBalance, walletDelta } from "./balances";
import type { Debt, DebtEffect } from "./debt";
import { debtNamedBy, effectsFor, outstandingOf, partOf, splitRepayment, withFeesPaid } from "./debt";
import { countsOf, limitOn, takesLimit, usedOn } from "./creditLimit";
import { stopOf } from "./bills";
import { daysBetween, formatMedium, getMonth, getYear, monthName, today } from "./dates";
import { coversOn, insideCoverWords, MOST_DAYS_COVERED, savedInsideWords, savedWithin } from "./covers";
import { formatMoney as money, MAX_MONEY, type Centavos } from "./money";
import { kindKey, unusualAgainst, type Unusual } from "./unusual";
import type {
  IsoDate,
  ReferenceLists,
  Transaction,
  TransactionCategory,
  TransactionStatus,
} from "./types";

/**
 * `Opening` is a starting balance: money you already had on the day you began
 * counting. It is not income, and it is the thing the Excel had no name for.
 * See `domain/opening.ts`.
 */
export type Flow = "Revenue" | "Spending" | "Transfer" | "Debt" | "Opening";

export interface Draft {
  id?: string | undefined;
  flow: Flow | "";
  date: IsoDate;
  /** Spending only: the last day it covers, when it covers several (`covers.ts`). */
  coversTo?: IsoDate | undefined;
  fromWallet: string;
  toWallet: string;
  category: TransactionCategory;
  item: string;
  description: string;
  amount: Centavos | null;
  fee: Centavos;
  notes: string;
  status: TransactionStatus;
  debtId?: string | undefined;
  debtEffect?: DebtEffect | undefined;
  /**
   * A debt payment only: how much of `amount` was interest, as the lender's
   * bill or app shows it.
   *
   * Absent or null means the owner has not said, and only a payment larger
   * than what is owed has any interest in it (rule D2). There is no rate to
   * work it out from: every lender counts interest its own way, so the figure
   * is read off the bill, never guessed. See `splitRepayment`.
   */
  interest?: Centavos | null | undefined;
  /**
   * A borrowing only: fees, tax or interest the lender added to what is owed
   * when the money was taken, on top of the amount received.
   *
   * Maya Credit adds a service fee and documentary stamp tax to every draw:
   * ₱1,050.00 received on August 13 was ₱1,129.29 owed. Saved as a linked
   * `charge` row, so what is owed matches the lender's app and the payment
   * that clears it is not counted as spending a second time.
   */
  charges?: Centavos | null | undefined;
  /**
   * On behalf of someone, and which side: money they owe you, or money you
   * hold of theirs. Absent on an ordinary debt. Never saved as a field: the
   * row is a movement on a debt whose form is `pass-through`, and this only
   * tells the form and the chat which words and choices to show, and which
   * people to list, before a person is picked.
   */
  behalf?: "owed" | "held" | undefined;
  /**
   * Transfer only: the money left your accounts.
   *
   * A transfer with no destination is Money Send, which is a documented,
   * saveable row (CLAUDE.md, "Transfers are derived"): a blank destination
   * books the whole amount as spending, a named one books only the fee.
   *
   * It lives on the draft because `checkDraft` has to be able to tell it
   * apart from a destination you have not chosen yet, and those look
   * identical in every other field. It used to be component state in
   * `AddTransaction`, invisible from here, so every Money Send failed
   * validation with "Pick the wallet the money lands in" and the Save button
   * silently did nothing.
   */
  sentOut?: boolean | undefined;
}

export function emptyDraft(date: IsoDate = today()): Draft {
  return {
    flow: "",
    date,
    fromWallet: "",
    toWallet: "",
    category: "",
    item: "",
    description: "",
    amount: null,
    fee: 0,
    notes: "",
    status: "",
  };
}

/**
 * Load a saved row back into the form.
 *
 * The Excel's input page did this with the up and down arrows: the form was
 * both the entry screen and the record browser, and `AddOrUpdateRecord` wrote
 * an insert or an update depending on whether the number already existed.
 * That is why correcting a mistake there took a moment and here took deleting
 * the row and typing it again.
 *
 * The flow is read back from the stored `type`, with one exception. An
 * `Opening` row is stored as Revenue so the balance rules credit its
 * destination, so the category is what identifies it, not the type.
 */
/**
 * Why a saved row cannot be opened for editing, or null when it can.
 *
 * The rows a year's close writes, filed under Opening but stored as
 * Spending or Debt ("Balance at the end of 2025"), opened in the form as a
 * starting balance. Saved, a PHP 779.00 Cash row became income into Cash
 * twice over, and the opening debt became new money (backup of 7 October
 * 2026: 22 such rows). They are worked out from the rows before them, so
 * they are not edited by hand.
 */
export function notEditable(t: Pick<Transaction, "type" | "category" | "recordNumber"> & Partial<Pick<Transaction, "fromWallet" | "toWallet" | "notes">>): string | null {
  // A "Cleared" row only brings an On behalf line to zero, with no money moving (settleLine.ts).
  if (t.type === "Debt" && !t.fromWallet && !t.toWallet && t.notes === "Cleared: no money moved.") {
    return `#${String(t.recordNumber).padStart(4, "0")} only cleared a line to zero and moved no money, so there is nothing in it to edit. Move it to the bin to undo the clear.`;
  }
  if (t.category === "Opening" && t.type !== "Revenue") {
    return `#${String(t.recordNumber).padStart(4, "0")} is a balance the app carried over when a year closed. It is worked out from the entries before it, so it is not edited by hand: edit those entries instead.`;
  }
  return null;
}

/**
 * A saved row, back into the form.
 *
 * A Transfer with no destination is read back as Money Send, so editing one
 * does not silently turn into "you forgot to pick a wallet".
 */
export function transactionToDraft(t: Transaction): Draft {
  // A starting balance is a Revenue row filed under Opening; a year-end row filed there is not one (`notEditable`).
  const flow: Flow =
    t.category === "Opening" && t.type === "Revenue" ? "Opening" : (t.type as Flow);

  /*
   * A category its kind cannot take, from the old workbook: 233 of the
   * owner's transfers are filed under Spending. The form hides a transfer's
   * category and then refused every edit to those rows with "Transfer is
   * filed under Transfer, not Spending" (7 October 2026, #3818: a fee could
   * not be raised from PHP 11.00 to PHP 18.00). The edit starts from the
   * category the kind takes; no total moves, since a transfer, spending and
   * income are each counted by their kind and destination.
   */
  const category =
    flow === "Transfer" && t.category !== "Transfer" && t.category !== ""
      ? "Transfer"
      : flow === "Revenue" && t.category !== "Revenue" && t.category !== ""
        ? "Revenue"
        : flow === "Spending" && !["Spending", "Bills", "Subscriptions", ""].includes(t.category)
          ? "Spending"
          : t.category;

  return {
    id: t.id,
    flow,
    date: t.date,
    fromWallet: t.fromWallet,
    toWallet: t.toWallet,
    category,
    item: t.item,
    description: t.description,
    amount: t.amount,
    fee: t.fee,
    notes: t.notes,
    status: t.status,
    ...(t.debtId ? { debtId: t.debtId } : {}),
    ...(t.debtEffect ? { debtEffect: t.debtEffect } : {}),
    ...(flow === "Transfer" && !t.toWallet.trim() ? { sentOut: true } : {}),
    ...(t.coversTo ? { coversTo: t.coversTo } : {}),
  };
}

// ── Which fields the flow needs, style guide §3.3 ─────────────────────────

export type FieldName =
  | "date"
  | "fromWallet"
  | "toWallet"
  | "category"
  | "item"
  | "description"
  | "amount"
  | "fee"
  | "notes"
  | "status"
  | "debt"
  | "debtEffect"
  | "interest"
  | "charges";

/**
 * Only the fields that flow actually needs.
 *
 * Deliberately not one form with everything disabled, a Revenue row has no
 * source wallet, and showing a greyed-out box for it just adds noise.
 */
export function fieldsFor(flow: Flow | ""): FieldName[] {
  switch (flow) {
    /*
     * Notes on every kind. Income and spending had none on the form, so a
     * card's notes ("2 credits: PHP 0.27 + PHP 0.23") could be saved from the
     * chat but never seen or changed on the form (7 October 2026). The style
     * guide folds notes under More details for every entry (§3.3).
     */
    case "Revenue":
      return ["date", "toWallet", "category", "item", "description", "amount", "notes", "status"];
    case "Spending":
      return ["date", "fromWallet", "category", "item", "description", "amount", "fee", "notes", "status"];
    case "Transfer":
      return ["date", "fromWallet", "toWallet", "description", "amount", "fee", "notes", "status"];
    case "Debt":
      return ["date", "debt", "debtEffect", "fromWallet", "toWallet", "amount", "notes"];
    case "Opening":
      // No source: the money was already there. Nothing came from anywhere.
      return ["date", "toWallet", "amount", "notes"];
    default:
      return [];
  }
}

export const needs = (flow: Flow | "", field: FieldName): boolean =>
  fieldsFor(flow).includes(field);

/** Categories offered for a flow. Spending is the only one with a choice. */
export function categoriesFor(flow: Flow | ""): TransactionCategory[] {
  if (flow === "Spending") return ["Spending", "Bills", "Subscriptions"];
  if (flow === "Revenue") return ["Revenue"];
  if (flow === "Opening") return ["Opening"];
  return [];
}

/** Items offered, given the flow and category. */
export function itemsFor(
  flow: Flow | "",
  category: TransactionCategory,
  reference: ReferenceLists,
): string[] {
  if (flow === "Revenue") return [...reference.revenueCategories];
  if (flow === "Spending") {
    if (category === "Bills") return [...reference.bills];
    if (category === "Subscriptions") return [...reference.subscriptions];
    return reference.spendingTypes.map((s) => s.name);
  }
  return [];
}

/** Which wallet a debt effect moves money through. */
export function debtWalletDirection(effect: DebtEffect | undefined): "in" | "out" | "none" {
  switch (effect) {
    case "draw":
    case "collect":
      return "in";
    case "repay":
    case "interest":
    case "fee":
    case "lend":
      return "out";
    default:
      return "none";
  }
}

/**
 * Set a debt effect, and put the wallet on the side that effect implies.
 *
 * A sentence names one wallet and says nothing about direction: "I paid my
 * debt 2950 using maya" and "borrowed 2950 into maya" both give up Maya and
 * nothing else, so the reader parks it in `fromWallet` and waits for the
 * effect to say which way the money went.
 *
 * Once it is known, the wallet has to move. Borrowing puts money **into** an
 * account; left on the from side, the same row would take the amount out
 * instead, and the wallet would be wrong by twice the draw in the wrong
 * direction. `runningBalance` reads the side, not the effect, so this is the
 * function that keeps the two agreeing.
 *
 * A write-off moves no money at all: it is a line being forgiven, not a
 * payment, so it clears both sides rather than guessing at one.
 */
export function withDebtEffect(draft: Draft, effect: DebtEffect): Draft {
  const named = draft.fromWallet || draft.toWallet;
  const side = debtWalletDirection(effect);
  return {
    ...draft,
    debtEffect: effect,
    fromWallet: side === "out" ? named : "",
    toWallet: side === "in" ? named : "",
  };
}

// ── Running balance, style guide §3.3 ─────────────────────────────────────

export interface RunningBalance {
  readonly wallet: string;
  readonly before: Centavos;
  readonly after: Centavos;
  readonly goesNegative: boolean;
  /**
   * A back-dated entry that takes a day from its own date onward below zero
   * at its close, when that day was not below zero already: the first such
   * day and what it would close at. Today's balance alone missed it.
   */
  readonly dips?: { readonly day: IsoDate; readonly after: Centavos } | undefined;
}

/**
 * The first day from `from` on that this outgoing amount takes below zero at
 * its close, and was not below zero before. Days already below zero in old
 * history are said by the integrity check, never again on every new entry.
 */
function firstDip(rows: readonly Transaction[], wallet: string, from: IsoDate, total: Centavos): RunningBalance["dips"] {
  if (!from || total <= 0) return undefined;
  const isIt = (w: string): boolean => w === wallet;
  const moving = rows.filter((t) => walletDelta(t, isIt) !== 0);
  let balance = 0;
  const later: { date: IsoDate; delta: Centavos }[] = [];
  for (const t of moving) {
    if (t.date < from) balance += walletDelta(t, isIt);
    else later.push({ date: t.date, delta: walletDelta(t, isIt) });
  }
  later.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // The entry's own day closes even when nothing else moved on it.
  const days: { day: IsoDate; close: Centavos }[] = [];
  let i = 0;
  if (later.length === 0 || later[0]!.date > from) days.push({ day: from, close: balance });
  while (i < later.length) {
    const day = later[i]!.date;
    while (i < later.length && later[i]!.date === day) {
      balance += later[i]!.delta;
      i += 1;
    }
    days.push({ day, close: balance });
  }
  for (const d of days) {
    if (d.close >= 0 && d.close - total < 0) return { day: d.day, after: d.close - total };
  }
  return undefined;
}

/** "This puts Cash at ...", the day said when it is a past day's close and not today's. */
export function overdraftWords(balance: RunningBalance, /** Counted with the cards waiting above it. */ withAbove = false): string {
  const puts = withAbove ? "With the cards above it, this puts" : "This puts";
  return balance.after < 0 || !balance.dips
    ? `${puts} ${balance.wallet} at ${money(balance.after)}. Save anyway?`
    : `${puts} ${balance.wallet} at ${money(balance.dips.after)} at the close of ${formatMedium(balance.dips.day)}. Save anyway?`;
}

/**
 * What the source wallet looks like before and after this draft.
 *
 * `excludeId` drops the transaction being edited, so editing an entry
 * compares against the balance without it rather than double-counting.
 */
export function runningBalance(
  draft: Draft,
  transactions: readonly Transaction[],
  excludeId?: string,
): RunningBalance | null {
  const outgoing = draft.flow === "Debt"
    ? debtWalletDirection(draft.debtEffect) === "out"
    : draft.flow === "Spending" || draft.flow === "Transfer";

  const wallet = outgoing ? draft.fromWallet : draft.toWallet;
  if (!wallet) return null;

  const base = withoutEdited(transactions, excludeId);
  const before = walletBalance(base, wallet);
  const total = (draft.amount ?? 0) + (draft.fee || 0);
  const after = outgoing ? before - total : before + (draft.amount ?? 0);
  const dips = outgoing ? firstDip(base, wallet, draft.date, total) : undefined;

  return { wallet, before, after, goesNegative: after < 0 || dips !== undefined, ...(dips ? { dips } : {}) };
}

/**
 * The other end of a transfer between the owner's own accounts: what arrives
 * is the amount, never the fee, which leaves the account it is sent from.
 * Null for anything else, and for one account sent to itself.
 */
export function arrivingBalance(
  draft: Draft,
  transactions: readonly Transaction[],
  excludeId?: string,
): Pick<RunningBalance, "wallet" | "before" | "after"> | null {
  if (draft.flow !== "Transfer" || !draft.toWallet || draft.toWallet === draft.fromWallet) return null;
  const before = walletBalance(withoutEdited(transactions, excludeId), draft.toWallet);
  return { wallet: draft.toWallet, before, after: before + (draft.amount ?? 0) };
}

/**
 * The ledger without the row being corrected.
 *
 * A payment being corrected is two rows when some of it was interest, and
 * the draft holds both. Leaving the interest row in counted it twice: the
 * wallet read PHP 120.00 lower before the correction and after it.
 */
function withoutEdited(transactions: readonly Transaction[], id: string | undefined): readonly Transaction[] {
  if (!id) return transactions;
  const edited = transactions.find((t) => t.id === id);
  const itsPart = edited ? partOf(edited, transactions) : undefined;
  return transactions.filter((t) => t.id !== id && t.id !== itsPart?.id);
}

// ── Validation, spec 5.11, rules D1 to D3 ────────────────────────────────────

/**
 * The largest figure this ledger stores, in centavos.
 *
 * Kept in step with `firestore.rules`, which bounds money at the same value.
 * The rule is the one that actually holds; this exists so the refusal can be
 * a sentence next to the field rather than a permissions error at the write.
 */
export const MOST_MONEY = 100_000_000_000;

export interface EntryIssue {
  readonly field: FieldName | "flow";
  readonly message: string;
}

export interface EntryCheck {
  readonly ok: boolean;
  /** Block the save. */
  readonly errors: readonly EntryIssue[];
  /** Proceed-able: shown inline, never blocking. */
  readonly warnings: readonly EntryIssue[];
  /** Principal/interest breakdown, shown before saving a repayment. */
  readonly repaymentSplit?: { principal: Centavos; interest: Centavos } | undefined;
  /**
   * A spending row whose item names a debt: most likely a payment to it, or
   * money lent, filed as spending. The form offers to book it properly.
   */
  readonly debtPayment?: { readonly debtId: string; readonly name: string } | undefined;
  /** Far larger than any row of its kind before. The form asks before saving it. */
  readonly unusual?: Unusual | undefined;
  /**
   * A payment typed as what was borrowed plus the interest and fees already
   * owed (`withFeesPaid`): the interest and fees, and the whole payment it is
   * saved as.
   */
  readonly feesPaid?: { readonly fees: Centavos; readonly total: Centavos } | undefined;
}

export function checkDraft(
  draft: Draft,
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  debts: readonly Debt[] = [],
  /** Today, for a date far ahead of it or far behind. */
  asOf: IsoDate = today(),
  /**
   * What the cards waiting above this one would write. "Withdrew 1000 and
   * spent it all on groceries" is two cards, and the second said Cash would
   * go below zero, without the ₱1,000.00 the first puts there (24 December
   * 2026). Counted in the account's balance, and in what is held for the
   * person on an On behalf card: received on one card, passed on by the next.
   */
  above: readonly Transaction[] = [],
): EntryCheck {
  const errors: EntryIssue[] = [];
  const warnings: EntryIssue[] = [];
  let repaymentSplit: { principal: Centavos; interest: Centavos } | undefined;
  let feesPaid: { fees: Centavos; total: Centavos } | undefined;

  if (!draft.flow) {
    return { ok: false, errors: [{ field: "flow", message: "Pick what kind of transaction this is." }], warnings: [] };
  }

  // ── Required fields ──────────────────────────────────────────────────────
  /*
   * An entry being edited is held to what it was saved with: 389 transfers
   * from 2022 to 2024 have no source wallet, and a few rows are a fee alone.
   * Edit refused to save them at all (12 October 2026 audit, C2), so they
   * could not even be renamed. A side or an amount the saved entry never had
   * may stay blank; a new entry still needs it.
   */
  const stored = draft.id ? transactions.find((t) => t.id === draft.id) : undefined;
  const feeOnly = !!stored && stored.amount === 0 && draft.amount === 0 && draft.fee > 0;
  if (draft.amount === null || draft.amount < 0 || (draft.amount === 0 && !feeOnly)) {
    errors.push({ field: "amount", message: "Amount must be more than ₱0.00." });
  }
  // Extra zeros, from any path (the form, the chat, a receipt): refused, never saved (`MAX_MONEY`).
  if ((draft.amount ?? 0) > MAX_MONEY) errors.push({ field: "amount", message: `${money(draft.amount ?? 0)} is more than ${money(MAX_MONEY)}, too large to be right. Check for extra zeros.` });
  if (draft.fee > MAX_MONEY) errors.push({ field: "fee", message: `A fee of ${money(draft.fee)} is too large to be right. Check for extra zeros.` });

  /**
   * A negative fee, which nothing checked.
   *
   * The amount is guarded and the fee was not, and `total = amount + fee`, so
   * a fee of minus fifty turned a hundred peso row into a fifty peso one. The
   * database agrees with the arithmetic and stores it, because the rule
   * checks that the parts add up rather than which way they point. Every
   * total in the app then quietly understates by the difference.
   */
  if (draft.fee < 0) {
    errors.push({ field: "fee", message: "A fee cannot be negative." });
  }

  /**
   * Bigger than the database will take.
   *
   * `firestore.rules` bounds money at ±₱1,000,000,000, so a larger figure is
   * refused at the write with "Missing or insufficient permissions": true,
   * unhelpful, and indistinguishable from the rules not being deployed. The
   * limit belongs where it can be explained, next to the field it applies to.
   */
  const total = (draft.amount ?? 0) + draft.fee;
  if (total >= MOST_MONEY) {
    errors.push({
      field: "amount",
      message: `That is over ${money(MOST_MONEY)}, which is more than this ledger stores. Check the figure.`,
    });
  }
  if (!draft.date) {
    errors.push({ field: "date", message: "Pick a date." });
  }

  /*
   * Spending over several days (`covers.ts`): the last day after the first,
   * within a quarter of a year, and only spending.
   */
  // Only spending covers several days; on any other kind the last day is ignored, and never saved.
  if (draft.coversTo && draft.flow === "Spending") {
    if (draft.coversTo <= draft.date) {
      errors.push({ field: "date", message: `The last day, ${formatMedium(draft.coversTo)}, has to be after the first, ${formatMedium(draft.date)}.` });
    } else if (daysBetween(draft.date, draft.coversTo) + 1 > MOST_DAYS_COVERED) {
      errors.push({ field: "date", message: `That covers ${daysBetween(draft.date, draft.coversTo) + 1} days. Up to ${MOST_DAYS_COVERED} can be covered by one entry; split it into more.` });
    }
  }

  /**
   * A kind and a category that disagree.
   *
   * 28 September 2026: "revenue 14 pesos change of the electric bill payment"
   * was saved as Spending filed under Revenue. Every total that splits by
   * category then read it one way and every total that splits by kind the
   * other. Blank stays allowed, because 64 of the imported rows have none.
   */
  const CATEGORIES_OF: Partial<Record<Flow, readonly string[]>> = {
    Spending: ["Spending", "Bills", "Subscriptions", ""],
    Revenue: ["Revenue", ""],
    Transfer: ["Transfer", ""],
  };
  const fits = CATEGORIES_OF[draft.flow];
  if (fits && !fits.includes(draft.category)) {
    errors.push({
      field: "category",
      message:
        draft.flow === "Spending"
          ? `Spending cannot be filed under ${draft.category}. Pick Spending, Bills or Subscriptions, or change the kind to ${draft.category}.`
          : `${draft.flow} is filed under ${draft.flow}, not ${draft.category}. Change the category, or change the kind.`,
    });
  }

  /**
   * Longer than the database will take, said before the save.
   *
   * The same reasoning as the money bound above: `validTransaction` refuses
   * an item over 80 characters, a description over 500 and notes over 1,000,
   * and a refusal after the form has cleared reads as "the database refused
   * it" with nothing to say why. A receipt read by the assistant can easily
   * produce a long description. The form says which field and how long.
   */
  for (const [field, value, most, name] of [
    ["item", draft.item, 80, "The item"],
    ["description", draft.description, 500, "The description"],
    ["notes", draft.notes, 1000, "The notes"],
  ] as const) {
    if (value.length > most) {
      errors.push({ field, message: `${name} is ${value.length} characters, and the database takes ${most}. Shorten it.` });
    }
  }

  /**
   * A debt movement has one wallet, and which one depends on the effect.
   *
   * ── The refusal this fixes ────────────────────────────────────────────
   *
   * Borrowing 5,000 on Maya Credit into Gcash was refused with "Pick the
   * wallet the money leaves". There is no such wallet. The money comes from
   * the credit line, which is the whole meaning of a draw: that is why the
   * card asks which credit line rather than which account.
   *
   * So the required side follows the direction, exactly as
   * `debtWalletDirection` and `runningBalance` already read it:
   *
   *   draw, collect      money arrives, so it needs somewhere to land
   *   repay, interest,
   *   fee, lend          money leaves, so it needs somewhere to leave from
   *   write-off          nothing moves, so neither is required
   *
   * The other side stays optional rather than forbidden. A repayment made
   * straight from a wallet into the line has no destination account, and a
   * draw has no source account, and saying so with a blank is correct.
   */
  const debtSide = draft.flow === "Debt" ? debtWalletDirection(draft.debtEffect) : null;

  const keptBlank = (field: "fromWallet" | "toWallet"): boolean => !!stored && !stored[field].trim();
  if (debtSide) {
    if (debtSide === "out" && !draft.fromWallet && !keptBlank("fromWallet")) {
      errors.push({ field: "fromWallet", message: "Pick the wallet the money comes from." });
    }
    if (debtSide === "in" && !draft.toWallet && !keptBlank("toWallet")) {
      errors.push({ field: "toWallet", message: "Pick the wallet the money goes to." });
    }
  } else if (needs(draft.flow, "fromWallet") && !draft.fromWallet) {
    if (keptBlank("fromWallet")) warnings.push({ field: "fromWallet", message: "Saved with no wallet the money left, as it was. Pick one if you know it." });
    else errors.push({ field: "fromWallet", message: "Pick the wallet the money comes from." });
  }
  /**
   * A transfer that left your accounts has no destination, and that is the
   * answer rather than a gap. Anything else with a `toWallet` field needs one.
   */
  const moneySend = draft.flow === "Transfer" && draft.sentOut === true;
  if (needs(draft.flow, "toWallet") && !draft.toWallet && draft.flow !== "Debt" && !moneySend) {
    errors.push({ field: "toWallet", message: "Pick the wallet the money goes to." });
  }

  if (draft.flow === "Transfer" && draft.fromWallet && draft.fromWallet === draft.toWallet) {
    errors.push({ field: "toWallet", message: "A transfer needs two different wallets." });
  }

  // Rule D1: a Debt row is meaningless without both.
  if (draft.flow === "Debt") {
    if (!draft.debtId) {
      errors.push({ field: "debt", message: draft.behalf ? "Pick who it is for, or type a new name." : "Pick which debt this belongs to." });
    }
    if (!draft.debtEffect) {
      errors.push({
        field: "debtEffect",
        message:
          draft.behalf === "owed"
            ? "Pick what happened: advance, reimbursed or write off."
            : draft.behalf === "held"
              ? "Pick what happened: held, released or retained."
              : "Pick what this does: borrowed, charge added, paid or waived.",
      });
    }
    /*
     * Retained on someone's behalf becomes income, so it needs the kind it
     * counts under, like any other income.
     *
     * Written off needs none. The owner, 3 October 2026: "In write off why do
     * I need to add a spending? ... mostly use is the logic of giving money to
     * someone." Money given to someone already has a name, Money Send, the
     * one money sent away by transfer counts under, and a write-off left
     * without a kind is filed there (`kinds.ts`). It is spending either way;
     * a kind is picked only when the money bought something.
     */
    if (draft.behalf === "held" && draft.debtEffect === "writeoff" && !draft.item.trim()) {
      errors.push({ field: "item", message: "Pick what it counts as in your income." });
    }

    const debt = draft.debtId ? debts.find((d) => d.id === draft.debtId) : undefined;

    /**
     * The effect has to suit the direction.
     *
     * A "draw" against money lent to a friend put the money into a wallet
     * and raised what they owed at the same time, so the same PHP 500 was
     * counted twice. Money you owe is drawn and repaid; money owed to you is
     * lent and collected.
     */
    if (debt && draft.debtEffect && !effectsFor(debt.kind).includes(draft.debtEffect)) {
      errors.push({
        field: "debtEffect",
        message:
          debt.kind === "payable"
            ? `${debt.name} is money you owe. Pick borrowed, charge added, paid or waived.`
            : `${debt.name} is money owed to you. Pick lend, collect or write-off.`,
      });
    }

    /**
     * An archived debt takes no new rows. Settings says archiving removes it
     * from the entry form; the form still listed it, so a movement could be
     * filed against a line that no longer shows anywhere. Editing a row that
     * is already filed against it is still allowed.
     */
    /*
     * Archived, and named again: saving reopens it, with everything recorded
     * before (App.tsx handleSave). It was refused with "reopen it in
     * Settings"; the owner asked for it to reopen by itself (13 October 2026).
     */
    if (debt?.archived && !draft.id) {
      warnings.push({ field: "debt", message: `${debt.counterparty.trim() || debt.name} was archived. Saving this reopens them, with everything recorded before.` });
    }
  }

  // ── Warnings ─────────────────────────────────────────────────────────────

  /**
   * A Spending or Revenue row with no item.
   *
   * Record #442 is in the ledger as Spending, PHP 371.00, with the item field
   * empty. It is real money and it is invisible to every report that groups
   * by item: the monthly split, the rankings, the year by category. It is not
   * wrong, it is unfindable, which is worse, because nothing flags it.
   *
   * A warning and not an error, deliberately. `fieldsFor` has always allowed a
   * blank item and there are rows in the imported history without one, so
   * refusing to save would make part of the owner's own past unwritable. This
   * says it out loud at the moment it would happen and lets them decide.
   *
   * Transfer and Debt are excluded: neither names a thing bought, and their
   * items are derived rather than typed.
   */
  if ((draft.flow === "Spending" || draft.flow === "Revenue") && !draft.item.trim()) {
    warnings.push({
      field: "item",
      message:
        "No item, so this will not appear in any breakdown by item. Save it without one?",
    });
  }

  /*
   * Dated inside an entry that covers several days: counted twice if it was
   * paid from that money (`covers.ts`). The owner chooses; the form offers to
   * take it out of that entry.
   */
  if (draft.flow === "Spending" && !draft.coversTo && (draft.amount ?? 0) > 0) {
    const cover = coversOn(draft.date, transactions, draft.id)[0];
    if (cover) warnings.push({ field: "date", message: insideCoverWords(cover, (draft.amount ?? 0) + draft.fee) });
  }
  if (draft.flow === "Spending" && draft.coversTo && draft.coversTo > draft.date && draft.fromWallet.trim()) {
    const inside = savedWithin(transactions, draft.date, draft.coversTo, draft.fromWallet, draft.id);
    if (inside.length > 0) {
      warnings.push({ field: "amount", message: savedInsideWords(inside, (draft.amount ?? 0) + draft.fee, draft.fromWallet) });
    }
  }

  const balance = runningBalance(draft, above.length > 0 ? [...transactions, ...above] : transactions, draft.id);
  const overdraftSaid = balance?.goesNegative ? overdraftWords(balance, above.some((t) => t.fromWallet === balance.wallet || t.toWallet === balance.wallet)) : "";

  if (balance?.goesNegative) {
    warnings.push({
      field: "fromWallet",
      message: overdraftSaid,
    });
  }

  // Spec 5.11: withdrawing from savings.
  const savings = new Set(reference.savings.map((s) => s.toLowerCase()));
  const source = draft.fromWallet.toLowerCase();
  if (
    draft.fromWallet &&
    (savings.has(source) || source.includes("saving")) &&
    (draft.amount ?? 0) > 0
  ) {
    // Said as Settings files it: a reserve is set aside, a goal is a goal, and only savings is savings.
    const kind = reference.accountKinds?.[draft.fromWallet];
    const is = kind === "reserve" ? "a reserve, set aside" : kind === "goal" ? "a goal" : "savings";
    /*
     * Goal money spent on something else ("use it to buy food instead of
     * the phone", owner, 13 November 2026): said with what the goal is
     * left holding, and that giving the goal up is closing it.
     */
    const left = kind === "goal" && draft.flow === "Spending" ? runningBalance(draft, transactions, draft.id) : null;
    warnings.push({
      field: "fromWallet",
      message:
        left && left.after >= 0
          ? `${draft.fromWallet} is a goal. Spending ${money((draft.amount ?? 0) + draft.fee)} from it leaves ${money(left.after)} saved toward it. If you are cancelling the goal, close it in Settings, Accounts, and choose where the rest goes.`
          : `${draft.fromWallet} is ${is}. Taking ${money((draft.amount ?? 0) + draft.fee)} out of it?`,
    });
  }

  /**
   * The borrowing catch: spec 5.11.
   *
   * This is the mistake that put ₱5,450 of borrowed money into the income
   * line for eight months. Catch it at the keystroke, not at year end.
   */
  if (draft.flow === "Revenue" && draft.item) {
    const match = debts.find(
      (d) => !d.archived && d.name.trim().toLowerCase() === draft.item.trim().toLowerCase(),
    );
    if (match) {
      warnings.push({
        field: "item",
        message: `"${match.name}" is a debt you owe. Money in from it is borrowing, not income. Book it as a debt draw instead?`,
      });
    }
  }

  /**
   * A spending row named after a debt.
   *
   * The Excel filed the Maya Credit bill under Bills, and the habit carries
   * over: the money leaves the wallet, counts as spending, and what is owed
   * never comes down, so the Debt screen reports a balance already paid.
   */
  let debtPayment: EntryCheck["debtPayment"];
  if (draft.flow === "Spending") {
    const named = debtNamedBy(
      debts.filter((d) => !d.archived),
      draft.item,
    );
    if (named) {
      debtPayment = { debtId: named.id, name: named.name };
      warnings.push({
        field: "item",
        message:
          named.kind === "payable"
            ? `"${named.name}" is a debt. Paying it lowers what you owe and is not spending, so as spending it would count twice. Book it as a repayment instead?`
            : `"${named.name}" is money owed to you. Handing them more is lending, not spending. Book it as lending instead?`,
      });
    }
  }

  /**
   * Far more than anything of its kind before: extra zeros, most likely.
   * See `domain/unusual.ts`. The screen asks before saving it.
   */
  let unusual: Unusual | undefined;
  if (draft.flow && draft.flow !== "Opening" && total < MOST_MONEY) {
    const type: Transaction["type"] = draft.flow;
    const key = kindKey({ type, category: draft.category, debtEffect: draft.debtEffect });
    if (key !== null) {
      const peers = transactions.filter(
        (t) => t.id !== draft.id && t.id !== `${draft.id}-interest` && kindKey(t) === key,
      );
      const found = unusualAgainst(total, peers);
      if (found) {
        unusual = found;
        const kind =
          type === "Revenue" ? "income" : type === "Debt" ? `${draft.debtEffect ?? "debt"} row` : type.toLowerCase();
        /*
         * One question, not two: "spent 99999999 on food cash" asked "This
         * puts Cash at ... Save anyway?" and "Check the zeros" on one card
         * (21 December 2026). The overdraft follows from the zeros, so it is
         * said inside the one question.
         */
        const overdraft = balance?.goesNegative
          ? warnings.findIndex((w) => w.field === "fromWallet" && w.message === overdraftSaid)
          : -1;
        if (overdraft >= 0) warnings.splice(overdraft, 1);
        const puts =
          overdraft >= 0 && balance
            ? balance.after < 0 || !balance.dips
              ? `, and would put ${balance.wallet} at ${money(balance.after)}`
              : `, and would put ${balance.wallet} at ${money(balance.dips.after)} at the close of ${formatMedium(balance.dips.day)}`
            : "";
        warnings.push({
          field: "amount",
          message: `${money(total)} is ${found.times.toLocaleString("en-US")} times the largest ${kind} ever recorded (${money(found.largest)})${puts}. Check the zeros before saving.`,
        });
      }
    }
  }

  /**
   * A date far from today, on a new entry.
   *
   * The date field keeps whatever it was last set to, and typing 2025 for
   * 2026 files a row a year away from its month. Neither is refused: a
   * receipt from last year is real. Editing a saved row says nothing, since
   * old rows are old on purpose.
   */
  if (draft.date && !draft.id) {
    const ahead = daysBetween(asOf, draft.date);
    if (ahead > 3) {
      warnings.push({
        field: "date",
        message: `This is dated ${ahead} days from today, so it counts in ${monthName(getMonth(draft.date))} ${getYear(draft.date)}, not now. Is the date right?`,
      });
    } else if (ahead < -365) {
      warnings.push({
        field: "date",
        message: `This is dated ${formatMedium(draft.date)}, more than a year ago. Is the year right?`,
      });
    }
  }

  /*
   * A payment for a bill or subscription the owner stopped. Not refused:
   * paying again is how it starts again (`bills.ts`), so the card says so.
   */
  if (draft.flow === "Spending" && (draft.category === "Bills" || draft.category === "Subscriptions") && draft.item) {
    const stop = stopOf(draft.item, reference.stopped);
    if (stop && (draft.date || asOf) > stop.since) {
      warnings.push({
        field: "item",
        message: `You stopped ${draft.item} on ${formatMedium(stop.since)}. Saving this counts it as running again, expected every month from now.`,
      });
    }
  }

  // A fee bigger than what it was charged on: the two boxes swapped, usually.
  if (
    (draft.flow === "Transfer" || draft.flow === "Spending") &&
    draft.amount !== null &&
    draft.amount > 0 &&
    draft.fee > draft.amount
  ) {
    warnings.push({
      field: "fee",
      message: `The fee (${money(draft.fee)}) is more than the amount (${money(draft.amount)}). Are the two the wrong way round?`,
    });
  }

  // Rules D2 and D3.
  if (draft.flow === "Debt" && draft.debtId) {
    const debt = debts.find((d) => d.id === draft.debtId);
    /**
     * What is owed without the row being edited.
     *
     * Editing the ₱2,500.00 repayment up to ₱3,500.00 split it into
     * ₱2,950.00 principal and ₱550.00 interest, because the ₱2,950.00 still
     * owed had already been reduced by the very payment being corrected.
     * Without it ₱5,450.00 is owed and the whole ₱3,500.00 is principal.
     * Saving the edit would have booked a ₱550.00 interest row that never
     * happened. A draw being edited had the same fault against the credit
     * limit. `runningBalance` already leaves the edited row out; this does
     * the same.
     */
    const others = draft.id ? transactions.filter((t) => t.id !== draft.id) : transactions;
    const outstanding = outstandingOf(others, draft.debtId);
    /*
     * A payment typed as what was borrowed plus the interest and fees already
     * owed is one payment of the two together (`withFeesPaid`), and is
     * checked, split and saved as that.
     */
    const asPaid = withFeesPaid(draft, transactions);
    if (asPaid !== draft) feesPaid = { fees: draft.interest ?? 0, total: asPaid.amount ?? 0 };
    const amount = asPaid.amount ?? 0;

    const charges = draft.debtEffect === "draw" ? (draft.charges ?? null) : null;
    if (charges !== null && charges < 0) {
      errors.push({ field: "charges", message: "Fees can not be less than ₱0.00." });
    }

    const stated = draft.debtEffect === "repay" ? (asPaid.interest ?? null) : null;
    if (stated !== null && stated < 0) {
      errors.push({ field: "interest", message: "Interest can not be less than ₱0.00." });
    } else if (stated !== null && amount > 0 && stated > amount) {
      errors.push({
        field: "interest",
        message: `The interest (${money(stated)}) is more than the whole payment (${money(amount)}). The amount is everything you paid, interest included.`,
      });
    }

    /*
     * Someone's own money passed on has no interest in it (spec 5.6.1: it is
     * neither income nor spending). Passing on more than was held booked the
     * rest as interest, so ₱500.00 of a mother's money became spending while
     * the card said she owed it back (29 December 2026). It is one row, and
     * what is past what was held is theirs to pay back.
     */
    const passing = Boolean(draft.behalf) || debt?.form === "pass-through";
    if (passing && draft.debtEffect === "repay" && amount > 0) {
      const holds = Math.max(0, outstandingOf([...others, ...above], draft.debtId));
      if (amount > holds) {
        const who = debt?.counterparty.trim() || debt?.name || "them";
        warnings.push({
          field: "amount",
          message: `You hold ${holds > 0 ? `only ${money(holds)}` : "nothing"} for ${who}, so ${holds > 0 ? `${money(amount - holds)} of this` : "this"} is your own money and ${who} will owe it to you. If they sent it, add what you received first.`,
        });
      }
    } else if (draft.debtEffect === "repay" && amount > 0 && !(stated !== null && stated > amount)) {
      const split = splitRepayment(amount, outstanding, stated);
      repaymentSplit = split;
      if (outstanding <= 0 && split.principal === 0 && (stated ?? 0) < amount) {
        warnings.push({
          field: "amount",
          message: `Nothing is owed on ${debt?.name ?? "this debt"}, so all ${money(amount)} would be recorded as interest. If you borrowed first, record that borrowing before this payment.`,
        });
      }
      /*
       * Paying more than is owed is not a warning any more.
       *
       * On a credit line it is the usual case: the balance and the lender's
       * interest go out together. It was listed under "Before you save" as
       * something to check, and said a second time by the line that explains
       * the split, and the owner read it as the app calling the payment
       * wrong: "why it show the over?? I credit and when I paid I need to
       * pay extra", 26 September 2026. The split line says it once, as what
       * will happen: the balance cleared, and the rest is interest.
       */
    }

    /*
     * Nothing owed and a write-off: there is nothing to clear, and no money
     * moves, so the spending would be booked from no wallet. Money given to
     * someone now is a transfer to no account of yours (3 October 2026, the
     * owner writing off PHP 500.00 against a name with nothing outstanding).
     */
    // Someone's money received on the card above is there to be kept or given by this one.
    const stands = passing && above.length > 0 ? outstandingOf([...others, ...above], draft.debtId) : outstanding;
    if (draft.debtEffect === "writeoff" && draft.behalf === "owed" && Math.max(0, stands) === 0) {
      warnings.push({
        field: "amount",
        message: `${debt?.name ?? "They"} ${debt ? "owes" : "owe"} you nothing yet, so there is nothing to write off and no money leaves a wallet. Giving them money now? Use Transfer with no destination: it leaves your wallet and counts as Money Send.`,
      });
    } else if (draft.debtEffect === "writeoff" && draft.behalf === "held") {
      /*
       * Only what is held can be kept: past that the row is income that never
       * came in. The owner had given their own money in place of what was sent,
       * and was about to save it as kept (29 December 2026, then "fix the
       * logic of this so this wont happen"). It is not saved, and it says what to do.
       * Money of theirs can also stand on their other line, paid back past
       * what they owed.
       */
      const same = (d: Debt): boolean => d.id !== draft.debtId && d.form === "pass-through" && d.kind === "receivable" && d.name.trim().toLowerCase() === (debt?.name ?? "").trim().toLowerCase();
      const holds = Math.max(0, stands) + debts.filter(same).reduce((sum, d) => sum + Math.max(0, -outstandingOf(others, d.id)), 0);
      const who = debt?.name.trim() || "them";
      if (amount > holds) {
        errors.push({
          field: "amount",
          message:
            holds === 0
              ? `You hold nothing for ${who}, so there is nothing to keep. If you gave your own money in place of theirs, what they sent is yours already and nothing more is to be added. Money given to you to have is Revenue.`
              : `You hold ${money(holds)} for ${who}, so that is the most you can keep. If more came in, add it first with Received for them.`,
        });
      }
    } else if ((draft.debtEffect === "collect" || draft.debtEffect === "writeoff") && amount > Math.max(0, stands)) {
      // Collecting or forgiving more than is outstanding takes it below zero.
      warnings.push({
        field: "amount",
        message: `Only ${money(Math.max(0, stands))} is outstanding on ${debt?.name ?? "this debt"}. ${
          draft.debtEffect === "collect" ? "Collecting" : "Writing off"
        } ${money(amount)} takes it below zero.`,
      });
    }

    /*
     * Rule D3, against the limit the line had on the day, counting what its
     * lender counts (`creditLimit.ts`): only what was borrowed, and the
     * fees too on a line whose lender counts them.
     */
    if (draft.debtEffect === "draw" && debt && takesLimit(debt)) {
      const on = draft.date || asOf;
      const limit = limitOn(debt, on);
      if (limit !== null) {
        const before = usedOn(debt, others, on);
        const adds = amount + (countsOf(debt) === "fees" ? Math.max(0, charges ?? 0) : 0);
        const over = before + adds - limit;
        if (over > 0) {
          warnings.push({
            field: "amount",
            message: `This goes ${money(over)} over the ${money(limit)} limit on ${debt.name}${
              before >= limit ? ", which was already used up" : `, which had ${money(limit - before)} left`
            }. The lender may refuse it: check the amount, or raise the limit under Details on the Debt screen.`,
          });
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings, repaymentSplit, debtPayment, unusual, ...(feesPaid ? { feesPaid } : {}) };
}

// ── Commit ─────────────────────────────────────────────────────────────────

/**
 * Turn an approved draft into ledger rows.
 *
 * A repayment that covers interest becomes two rows, so the split is visible
 * in the ledger rather than hidden inside one row's metadata, the same shape
 * the migration produces.
 */
/**
 * What a debt row counts as, which is nothing, with one exception.
 *
 * Written off on someone's behalf is spending, and retained on someone's
 * behalf is income (owner's instruction, 2026-09-17). The category is what
 * says so to every total, so the rest of the app needs no second rule.
 */
function debtCategory(draft: Draft): TransactionCategory {
  if (draft.debtEffect !== "writeoff" || !draft.behalf) return "";
  return draft.behalf === "owed" ? "Spending" : "Revenue";
}

export function draftToTransactions(
  draft: Draft,
  recordNumber: number,
  id: string,
  split?: { principal: Centavos; interest: Centavos },
): Transaction[] {
  const amount = draft.amount ?? 0;
  /**
   * A starting balance is stored as Revenue so rule 3.1 credits its
   * destination wallet, and carries `category: "Opening"` so every income
   * figure leaves it out. One row, two jobs, no new balance rule.
   */
  const type: Transaction["type"] =
    draft.flow === "" ? "Spending" : draft.flow === "Opening" ? "Revenue" : draft.flow;

  /**
   * A transfer classifies itself.
   *
   * Money Send and Transaction Fee used to be spending types the owner picked,
   * and forgetting to pick one silently lost the money from every total. They
   * are consequences of where the money went, so they are set here from the
   * destination rather than asked for. See `domain/transfers.ts`.
   */
  const opening = draft.flow === "Opening";

  const derived =
    type === "Transfer"
      ? draft.toWallet.trim() === ""
        ? { category: "Spending" as const, item: "Money Send" }
        : draft.fee > 0
          ? { category: "Spending" as const, item: "Transaction Fee" }
          : { category: "" as const, item: "" }
      : null;

  /*
   * A debt movement keeps only the wallet its effect moves money through. A
   * borrowing saved with a "from" wallet as well as its "to" wallet moved
   * nothing ("Maya -> Maya", 27 September 2026), whichever screen let the
   * stray side in.
   */
  const debtSide = type === "Debt" && draft.debtEffect ? debtWalletDirection(draft.debtEffect) : null;
  /*
   * A fee only where money left a wallet: sending a payment, or passing
   * money on. On a movement that brought money in, or moved none, there is
   * no wallet for it to leave, so it would be counted and never paid.
   */
  const fee = type === "Debt" && debtSide !== "out" ? 0 : draft.fee;
  const base: Transaction = {
    id,
    recordNumber,
    date: draft.date,
    type,
    /*
     * Income and a starting balance land in the "to" account, the only one
     * the form shows for them. A hidden "from" kept alongside it credited
     * the account twice (backup of 7 October 2026).
     */
    fromWallet: debtSide === "in" || ((type === "Revenue" || opening) && draft.toWallet.trim() !== "") ? "" : draft.fromWallet,
    toWallet: debtSide === "out" ? "" : draft.toWallet,
    category: opening
      ? ("Opening" as const)
      : derived
        ? derived.category
        : type === "Debt"
          ? debtCategory(draft)
          : // Income has one category, so it is set rather than left blank: the form hides a field with one choice (backup of 7 October 2026, six rows).
            type === "Revenue" && draft.category === ""
            ? "Revenue"
            : draft.category,
    item: opening ? "Opening balance" : derived ? derived.item : draft.item,
    // Saved without the spaces round it: "Treat my friends at the diner " kept its last space (backup of 16 November 2026).
    description: draft.description.trim(),
    amount,
    fee,
    total: amount + fee,
    notes: draft.notes.trim(),
    status: draft.status,
    debtId: draft.debtId,
    debtEffect: draft.debtEffect,
    // Only spending covers several days, and only when the last day is after the first.
    ...(type === "Spending" && draft.coversTo && draft.coversTo > draft.date ? { coversTo: draft.coversTo } : {}),
  };

  /*
   * Fees added on top of a borrowing: the money received, and a charge row
   * beside it with no wallet, because the lender added it to the balance and
   * nothing left an account.
   */
  if (draft.flow === "Debt" && draft.debtEffect === "draw" && (draft.charges ?? 0) > 0) {
    const charges = draft.charges ?? 0;
    return [
      base,
      {
        ...base,
        id: `${id}-charge`,
        fromWallet: "",
        toWallet: "",
        amount: charges,
        fee: 0,
        total: charges,
        description: `Fees on ${draft.item || "debt"}`,
        debtEffect: "charge",
        partOf: id,
      },
    ];
  }

  if (draft.flow === "Debt" && draft.debtEffect === "repay" && split && split.interest > 0) {
    const interest: Transaction = {
      ...base,
      amount: split.interest,
      fee: 0,
      total: split.interest,
      description: `Interest on ${draft.item || "debt"}`,
      debtEffect: "interest",
    };
    /**
     * All of it interest: one row, and nothing to link it to. A PHP 0.00
     * repayment row beside it was saved before, which is a row that says
     * nothing happened.
     */
    /*
     * A transfer fee paid from the owner's own wallet stays on the payment
     * (the principal row, or the interest row when there is no principal):
     * it left the wallet with it and is the owner's own cost, not interest.
     */
    if (split.principal === 0) return [{ ...interest, fee, total: split.interest + fee }];
    return [
      { ...base, amount: split.principal, fee, total: split.principal + fee, debtEffect: "repay" },
      /**
       * The link. The interest row names the payment it was part of, so the
       * database holds that the two went out together, not just that they
       * share a date (see `Transaction.partOf`).
       */
      { ...interest, id: `${id}-interest`, partOf: id },
    ];
  }

  return [base];
}

/**
 * Insert chronologically and renumber: spec 5.11.
 *
 * The Excel kept the ledger sorted by date and reassigned every record number
 * on each write. Preserved because the record number is a display ordinal, not
 * an identity; `id` is what anything else refers to.
 */
export function insertChronologically(
  transactions: readonly Transaction[],
  additions: readonly Transaction[],
  /**
   * `false` sorts without renumbering, for a ledger whose numbers are stored
   * rather than rewritten (Firebase). Renumbering there lasted only until the
   * database answered with the stored numbers, so every earlier row's number
   * flickered on each back-dated save.
   */
  options: { readonly renumber?: boolean } = {},
): Transaction[] {
  const merged = [...transactions, ...additions].sort((a, b) =>
    a.date === b.date ? a.recordNumber - b.recordNumber : a.date.localeCompare(b.date),
  );
  if (options.renumber === false) return merged;
  return merged.map((t, i) => ({ ...t, recordNumber: i + 1 }));
}

/**
 * The number a new row gets: one past every number in use.
 *
 * `binned` is for a ledger that keeps its numbers. A binned row keeps its
 * number and restoring it brings that number back, so counting only the live
 * rows handed the newest row's number straight back out the moment it was
 * binned: bin it, add another, restore it, and two rows carried one number.
 * Where the ledger is renumbered on every write the restore renumbers anyway,
 * and the bin is left out so the form shows the number the row will get.
 */
export function nextRecordNumber(
  live: readonly Transaction[],
  binned: readonly Transaction[] = [],
): number {
  let highest = 0;
  for (const t of live) if (t.recordNumber > highest) highest = t.recordNumber;
  for (const t of binned) if (t.recordNumber > highest) highest = t.recordNumber;
  return highest + 1;
}
