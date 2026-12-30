/**
 * Add / edit a transaction: style guide §3.3.
 *
 * Everything on one page, like the Excel INPUT PAGE it replaces: flow tiles
 * across the top, a two-column field grid, and a live balances panel beside
 * it. No scrolling on a desktop viewport.
 *
 * Flow first: the one choice at the top decides which fields exist. All the
 * rules live in `domain/entry.ts`; this file renders and decides nothing.
 */

import { editImpact } from "../domain/editImpact";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { changedFields } from "../domain/activity";

import {
  Alert,
  Button,
  FlowBadge,
  Money,
  StatusPill,
  type Flow as FlowTone,
} from "../components/primitives";
import { AmountInput, Select, Switch, TextInput } from "../components/forms";
import { Figures } from "../components/Figures";
import { Icon, type IconName } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { byWhen, isSave, paidSoFar, paysDebt, planPaidBy, type Plan } from "../domain/planner";
import { suggest } from "../domain/autofill";
import { categoryOf, formSuggest, type SuggestedItem } from "../domain/formSuggest";
import type { Debt, DebtEffect, FeeWasOwed } from "../domain/debt";
import { billClosingFor, choicesFor, debtDue, effectsFor, feeWasOwed, interestOnTop, makeDebtId, movementsOf, outstandingOf, owedChange, parentOf, partOf, positionOf, positionsOf, unpaidCharges, withFeeCounted, withFeesPaid } from "../domain/debt";
import { archivedNamed } from "../domain/debtFill";
import { creditRoom, limitOn, takesLimit, usedAfterOne, usedOn } from "../domain/creditLimit";
import { BEHALF_EFFECTS, BEHALF_SIDE_LABEL, ON_BEHALF, effectInline, effectLabel, effectMeaning, lineLabel, partWords, type BehalfSide } from "../domain/debtWords";
import { formatMoney, type Centavos } from "../domain/money";
import type { Settlement } from "../domain/settleLine";
import {
  categoriesFor,
  checkDraft,
  draftToTransactions,
  emptyDraft,
  itemsFor,
  needs,
  debtWalletDirection,
  arrivingBalance,
  runningBalance,
  withDebtEffect,
  transactionToDraft,
  type Draft,
  type Flow,
} from "../domain/entry";
import type { AiSettings, AppSettings } from "../domain/settings";
import { classifyItem, describeDraft, suggestCategory } from "../data/aiClient";
import { AskPanel } from "./AskPanel";
import { useMediaQuery } from "./useMediaQuery";
import { useProposalSink, type ChatHands } from "./useProposalSink";
import { useConfirm } from "../components/Confirm";
import type { Provenance } from "../domain/activity";
import type { CategoryResult } from "../data/aiClient";
import { predictAmount, steadyValue, type DueBill } from "../domain/predict";
import { monthBills } from "../domain/budgetView";
import { accountGroups } from "../domain/accounts";
import { underNamesNow } from "../domain/connected";
import { addDays, formatMedium, getMonth, getYear, MONTH_NAMES } from "../domain/dates";
import { coversOn, insideCoverWords, savedInsideWords, savedWithin } from "../domain/covers";
import { duplicateHeadline, duplicatesOf } from "../domain/duplicates";
import { draftChanges } from "../domain/draftChanges";
import { formLines } from "../domain/formPairs";
import { connectionWords } from "../domain/syncState";
import { entryImpact, limitLine } from "../domain/entryImpact";
import { whenWords } from "./Dashboard";
import { useReportScreen } from "./screenReport";
import { cashAndFee, cashWallet } from "../domain/withdrawal";
import { entryAllocationNote } from "../domain/monthAllocation";
import type { Budgets, DeletedTransaction, ReferenceLists, Transaction, TransactionCategory, WalletBalance } from "../domain/types";

/**
 * The four things that can happen to money.
 *
 * ── Why "Opening" is not here any more ────────────────────────────────────
 *
 * A starting balance is not something that happens on a Tuesday. It is what an
 * account already held on the day you began recording, which makes it a
 * property of the account rather than an entry you add. Offering it beside
 * Spending invited it to be used later, and adding one halfway through a month
 * silently invents money.
 *
 * It lives on the account now, in Settings, where it is set once. See
 * `AccountsSection`.
 *
 * ── Why Transfer no longer says "between wallets" ─────────────────────────
 *
 * Because it does more than that, and saying so hid the feature completely.
 * Sending money to a person has always worked here: pick a destination that is
 * not one of your accounts and the whole amount counts as spending. But it was
 * the last entry in a list of wallets, under a heading that told you it was
 * only for moving money between your own, so it was never found.
 */
/*
 * Five types. On behalf was a choice inside Debt ("Money passing through"),
 * and the owner found it in the wrong place: paying for a friend who pays
 * back later is not a loan from a bank. It is stored as a debt movement on a
 * person whose form is `pass-through`, so every balance and total rule is the
 * one already tested, and it is its own button here.
 */
const FLOWS: { id: Flow | typeof ON_BEHALF; tone: FlowTone; icon: IconName; hint: string }[] = [
  { id: "Spending", tone: "spending", icon: "send", hint: "Money out" },
  { id: "Revenue", tone: "revenue", icon: "arrowDown", hint: "Money in" },
  { id: "Transfer", tone: "transfer", icon: "transfer", hint: "Move or send" },
  { id: "Debt", tone: "debt", icon: "debt", hint: "Bank, credit, loans" },
  { id: ON_BEHALF, tone: "debt", icon: "behalf", hint: "For another person" },
];

/** A debt movement on someone's behalf opens as On behalf, on the side its person is on. */
function withBehalf(d: Draft, debts: readonly Debt[]): Draft {
  if (d.flow !== "Debt" || d.behalf) return d;
  const debt = debts.find((x) => x.id === d.debtId);
  if (debt?.form !== "pass-through") return d;
  return { ...d, behalf: debt.kind === "receivable" ? "owed" : "held" };
}

/** Due now chips shown before "Show all": enough to act on, not a wall. */
const DUE_SHOWN = 3;

const STATUSES = ["Paid", "Done", "Received", "Transferred", "Withdrawn"];

/** The status a kind of entry gets when the ledger has none to learn from. */
const FALLBACK_STATUS: Record<string, string> = { Spending: "Paid", Revenue: "Received", Transfer: "Transferred" };

export function AddTransaction({
  transactions,
  reference,
  debts,
  balances,
  onSave,
  onUpdate,
  onBin,
  deleted,
  reserved,
  editing: editingProp,
  countFeeOnOpen = false,
  openAs = null,
  onCancelEdit,
  ai,
  uid,
  settings,
  budgets,
  asOf,
  showChat,
  askSeed = null,
  incoming,
  lastSaved,
  onSaved,
  onLinkPlan,
  onEditRow,
  onAddDebt,
  onOpenBudget,
  onShowRows,
  sync,
  settlementFor,
  onSettle,
  assist,
}: {
  transactions: readonly Transaction[];
  reference: ReferenceLists;
  debts: readonly Debt[];
  balances: readonly WalletBalance[];
  onSave: (rows: Transaction[], by?: Provenance) => void;
  /** A new entry counted as an open plan's payment, once saved (`planPaidBy`). */
  /** `makesSaving`: the plan was saved as spending, and its words name the account the money went into (`misfiledSaving`). */
  onLinkPlan?: ((plan: Plan, rows: readonly Transaction[], makesSaving?: string, settles?: boolean) => void) | undefined;
  onUpdate: (rows: Transaction[], by?: Provenance) => void;
  /** Soft delete: the interest row of a payment whose interest was taken off here. */
  onBin: (id: string) => void;
  deleted: readonly DeletedTransaction[];
  /** Numbers still taken by rows outside the ledger. See `useProposalSink`. */
  reserved?: readonly Transaction[] | undefined;
  /** A saved row being corrected, rather than a new entry. */
  editing: Transaction | null;
  /**
   * Open the debt payment being edited with the fee typed in it counted in
   * the payment (`feeWasOwed`), from the finding that says it looks owed but
   * was paid. Nothing is saved until Save.
   */
  countFeeOnOpen?: boolean | undefined;
  /** The entry being edited with a finding's change in it: what the form opens with. Never saved by itself. */
  openAs?: Transaction | null | undefined;
  onCancelEdit: () => void;
  ai: AiSettings;
  /** Signed in, so the conversation has somewhere to live. */
  uid: string | null;
  /** For the assistant beside the form, which reads figures and nothing else. */
  settings: AppSettings;
  budgets: Budgets;
  asOf: string;
  /**
   * Whether the assistant sits beside the form.
   *
   * Only on a computer, and only while AI and its chat are on. A phone has the
   * assistant on a tab of its own, so the form there is just the form.
   */
  showChat: boolean;
  /** Words put in the assistant's box from an entry's sheet (`AskPanel`, `seed`). */
  askSeed?: { readonly text: string; readonly at: number } | null;
  /** A card the assistant sent to the form from elsewhere ("Edit first"). */
  incoming: { draft: Draft; at: number; cardId?: string | undefined } | null;
  /** The last row this form saved, shared so a card anywhere can say so. */
  lastSaved: { draft: Draft; at: number; recordNumber?: number; cardId?: string | undefined } | null;
  onSaved: (saved: { draft: Draft; at: number; recordNumber?: number }) => void;
  /** Loads a saved row back into this form, from the latest entries beside it. */
  onEditRow?: ((row: Transaction) => void) | undefined;
  /**
   * A new record for money passing through, added from the form: the person
   * money is held for, or sent for. Only that kind: credit lines and loans
   * are set up in Settings.
   */
  onAddDebt?: ((debt: Debt) => void) | undefined;
  /** How to clear what is left on a line in one step, and the step itself. See domain/settleLine.ts. */
  settlementFor?: ((debt: Debt) => Settlement | null) | undefined;
  onSettle?: ((debt: Debt) => void) | undefined;
  /** What the assistant beside the form can do beyond entries, as everywhere else (App.tsx). */
  assist: ChatHands;
  /** The Budget screen, for a month that has no budget yet. */
  onOpenBudget?: (() => void) | undefined;
  /** The Database searched for these words, such as a record number. */
  onShowRows?: ((query: string) => void) | undefined;
  /** Signed in, online, and saves not yet confirmed: for the note beside the form. */
  sync?: { signedIn: boolean; online: boolean; pending: number } | undefined;
}) {
  /**
   * Opens on Spending, rather than on nothing.
   *
   * The screen used to render an empty panel and a line telling you to pick a
   * type first. That is a click and a blank page before you can type anything,
   * every single time, for the one screen used most. Spending is the large
   * majority of entries, so it is the right thing to be ready for.
   */
  const [draft, setDraft] = useState<Draft>(() => restoreDraft() ?? { ...emptyDraft(), flow: "Spending" });
  /*
   * The row being edited: the one opened for editing, or the one a chat card
   * loaded into the form (its draft carries the row's id). A chat edit looked
   * like a new entry, with no "Editing #" and no Stop editing (12 October
   * 2026 audit, C2).
   */
  const editing: Transaction | null = editingProp ?? (draft.id ? (transactions.find((t) => t.id === draft.id) ?? null) : null);
  /**
   * The entry either side of the last type change, for the tap that was meant
   * for the button beside it. Null once there is nothing to offer.
   */
  const [undoSwitch, setUndoSwitch] = useState<{ was: Draft; now: Draft } | null>(null);

  /**
   * A half-typed entry survives leaving the screen.
   *
   * Clicking Database and coming back, or reloading, threw away whatever was
   * in the form: the component unmounts and its state goes with it. Half an
   * entry is work, and losing it silently is the kind of thing that makes
   * someone stop trusting a form.
   *
   * `sessionStorage`, not local: it should survive a reload and a walk
   * through the app, and it should not still be sitting there tomorrow
   * pretending to be today's entry. Cleared the moment a row is saved.
   */
  useEffect(() => {
    keepDraft(draft);
  }, [draft]);
  const [submitted, setSubmitted] = useState(false);
  const { confirm, dialog } = useConfirm();

  /**
   * A computer: the whole form on one screen, whatever the entry.
   *
   * The owner, 22 December 2026: "the add section that should not be
   * scrollable like its only in 1 screen so all transactions will be done
   * fast", and of the phone's, "in phone thats good". So on a computer the
   * fields go two to a line, the bills due sit beside the title, and what the
   * form has to say about an entry goes in the panel beside it, where it moves
   * nothing. A phone and a tablet keep the one column.
   */
  const pc = useMediaQuery("(min-width: 1024px)");

  /**
   * Chosen "Someone else" as the destination, rather than left it empty.
   *
   * Read off the draft rather than held beside it. As component state
   * `checkDraft` could not see it, so every Money Send failed validation with
   * "Pick the wallet the money lands in" and the Save button quietly did
   * nothing. See `Draft.sentOut`.
   */
  const sentOut = draft.flow === "Transfer" && draft.sentOut === true;

  /**
   * Which wallet a debt movement actually touches.
   *
   * Borrowing 5,000 into Gcash was refused with "Pick the wallet the money
   * leaves". There is no such wallet: the money comes from the credit line,
   * which is why the field above asks which line rather than which account.
   *
   * So the form shows the one side the effect implies and hides the other.
   * A draw lands somewhere; a repayment is paid from somewhere; a write-off
   * moves nothing and needs neither.
   */
  const debtSide = draft.flow === "Debt" ? debtWalletDirection(draft.debtEffect) : null;

  /**
   * The last row this form saved, so the card that supplied it can say so.
   *
   * Pressing "Edit first" puts a proposal in the form, and pressing Save
   * there saved it while the card still read "In the form" for the rest of
   * the session. Both are the same entry and should agree about what happened
   * to it.
   */
  // Held by the app now (`lastSaved` in the props), because the card that
  // supplied a row may be in the floating chat or on the phone's AI tab.

  const [categoryHint, setCategoryHint] = useState<CategoryResult | null>(null);

  /**
   * Suggestions arrive on their own, the way the VBA did it.
   *
   * Module8 ran `DoAutofill` from the sheet's change event, wrote each
   * proposal into the field in grey, never overwrote anything typed in
   * black, and accepted the grey after fifteen seconds. There was no button
   * anywhere, and that is the part that made it feel quick.
   *
   * The two rules that matter are carried over exactly:
   *
   *   1. It only ever fills a field that is still empty. Anything typed is
   *      yours and is never touched, which is what made the Excel safe to
   *      leave running on every keystroke.
   *   2. Changing something upstream clears what was proposed downstream,
   *      so a suggestion never survives the answer it was based on.
   *
   * The delay is a debounce rather than an accept timer. Excel needed the
   * timer because grey text was not yet a real value; here the proposal is
   * the field's value from the moment it appears, so there is nothing to
   * accept. What the pause is for is not asking a model about an item that
   * is still being typed.
   */
  const AUTOFILL_DELAY_MS = 700;

  /** Fields filled by a suggestion, so they can be styled and cleared. */
  const [suggested, setSuggested] = useState<Set<string>>(new Set());
  /** A description the history or the model offers, shown in the empty field and never typed in for you. */
  const [descriptionIdea, setDescriptionIdea] = useState("");
  /** The fee counted in the payment as the row was opened (`countFeeOnOpen`), said above the form until it is saved or left. */
  const [feeCountedOnOpen, setFeeCountedOnOpen] = useState<FeeWasOwed | null>(null);
  /** The kind the model read in a description history does not recognise, kept with the words it was read from. */
  const [aiItem, setAiItem] = useState<{ readonly for: string; readonly idea: SuggestedItem } | null>(null);

  const markSuggested = (field: string): void =>
    setSuggested((current) => new Set(current).add(field));

  const unmark = (field: string): void =>
    setSuggested((current) => {
      if (!current.has(field)) return current;
      const next = new Set(current);
      next.delete(field);
      return next;
    });

  /**
   * The form is both the entry screen and the editor, as the Excel's was.
   *
   * Keyed on the row's id so switching from one row to another reloads,
   * while typing into the loaded row does not throw the edits away.
   */
  useEffect(() => {
    if (!editingProp) return;
    // `transactionToDraft` reads a blank destination back as Money Send, so
    // there is nothing to set separately any more.
    const loaded = withBehalf(draftForEditing(openAs ?? editingProp, transactions), debts);
    const owedFee = countFeeOnOpen ? feeWasOwed(loaded, transactions) : null;
    setDraft(owedFee ? withFeeCounted(loaded, owedFee) : loaded);
    setFeeCountedOnOpen(owedFee);
    setSuggested(new Set());
    setSubmitted(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingProp?.id, countFeeOnOpen, openAs]);

  // An account renamed while this was half filled in, or in a draft kept from before: the name it has now.
  useEffect(() => setDraft((d) => underNamesNow(d, settings.accounts)), [settings.accounts]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]): void =>
    setDraft((d) => ({ ...d, [key]: value }));


  /**
   * The autofill pass. Runs itself, fills only what is empty.
   *
   * A category is filled only when the answer is confident, because a wrong
   * one does not look like an error once saved: it looks like a fact, and it
   * moves a figure in every report that groups by category. Anything less
   * confident is offered under the field and left alone.
   */
  const latest = useRef(0);

  useEffect(() => {
    if (!draft.flow || !draft.item.trim()) {
      // An idea for one item is not an idea for the next, or for no item at all.
      setDescriptionIdea("");
      return;
    }

    const run = ++latest.current;
    const timer = setTimeout(() => {
      void (async () => {
        const allowModel = ai.enabled && ai.features.descriptions;

        if (!draft.category) {
          const result = await suggestCategory(draft, transactions, { allowModel });
          // A slower earlier request must never land on a newer draft.
          if (latest.current !== run) return;

          /*
           * Only a category this flow can actually carry.
           *
           * This was a cast, and the list the answer came from was the
           * owner's spending types, so a confident "Food" went straight into
           * the field and the database refused the row on save. The list is
           * the track now (`domain/categorise.ts`), and this checks rather
           * than asserts, because a cast is a promise the compiler cannot
           * keep about a value that came off the network.
           */
          const offered = categoriesFor(draft.flow).find((c) => c === result.category);
          setCategoryHint(offered ? result : null);
          if (offered && (result.source === "history" || result.confidence === "high")) {
            setDraft((d) => (d.category ? d : { ...d, category: offered }));
            markSuggested("category");
          }
        }

        if (!draft.description) {
          const result = await describeDraft(draft, transactions, { allowModel, tone: ai.tone });
          if (latest.current !== run) return;

          /**
           * An idea, not an entry.
           *
           * It was written into the field, so Item "Food" saved with the
           * description "food", and a green bar beside it said the app had
           * done it. A description is what this one was, which only you
           * know. The idea waits in the empty field, and Tab takes it.
           */
          const idea = (result.text ?? "").trim();
          setDescriptionIdea(idea && idea.toLowerCase() !== draft.item.trim().toLowerCase() ? idea : "");
        }
      })();
    }, AUTOFILL_DELAY_MS);

    return () => clearTimeout(timer);
    // Deliberately keyed on the answers a suggestion depends on, not on the
    // whole draft: including `description` here would retrigger the pass
    // with every character typed into it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.flow, draft.item, draft.category, draft.fromWallet, draft.toWallet, draft.description, transactions, reference, ai]);

  /**
   * Fill the form from a draft the assistant read, and mark what arrived.
   *
   * The fields did update the moment a card was sent over, but they updated
   * silently, and on a wide screen the panel sits beside the form: half a
   * dozen fields change at once, several rows apart, and nothing says which of
   * them moved.
   *
   * `fms-suggested` is the marker the form already uses for a field the app
   * filled in rather than you, and it clears itself the moment you edit the
   * field. That is exactly this: it came from the card, it is yours to change,
   * and once you change it the mark goes.
   *
   * Only the fields the card actually carried. Marking a blank one would claim
   * something was filled in when nothing was.
   */
  const debtsRef = useRef(debts);
  debtsRef.current = debts;
  /*
   * The chat card the form was filled from, so its save is told to that card
   * by its id and not by its figures. Matched on date and amount, a card
   * whose amount was changed here was never marked added, opened again, and
   * offered Add to ledger for a row already saved (owner, 27 October 2026:
   * "in manually edit make it sync like the add").
   */
  const fromCard = useRef<string | null>(null);
  const applyDraft = useCallback((d: Draft, cardId?: string): void => {
    fromCard.current = cardId ?? null;
    setDraft(withBehalf(d, debtsRef.current));
    const carried: [string, string][] = [
      ["fromWallet", d.fromWallet],
      ["toWallet", d.toWallet],
      ["category", d.category],
      ["item", d.item],
      ["description", d.description],
      ["notes", d.notes],
      ["status", d.status],
    ];
    const filled = carried.filter(([, value]) => value.trim() !== "").map(([field]) => field);
    if (d.amount !== null) filled.push("amount");
    setSuggested(new Set(filled));
    setSubmitted(false);
  }, []);

  /**
   * What the assistant beside this form may do: the same actions, through
   * the same checks, as the floating chat and the phone's AI tab
   * (features/useProposalSink.ts). "Edit first" fills this form.
   */
  const sink = useProposalSink({
    transactions,
    reference,
    debts,
    reserved,
    onSave,
    onUse: applyDraft,
    onUpdate,
    ...assist,
  });
  const nextRecordNumber = sink.nextRecordNumber;

  /**
   * A card sent here from outside this screen: "Edit first" in the floating
   * chat or on the phone's AI tab. Keyed on when it was sent, so sending the
   * same card twice fills the form twice.
   */
  useEffect(() => {
    /*
     * Once each. The app keeps the last card it sent, so coming back to Add
     * after saving it refilled the form with the same entry and warned it
     * was already in the ledger: one more tap on Save would have doubled it.
     */
    if (!incoming || incoming.at === appliedAt) return;
    appliedAt = incoming.at;
    applyDraft(incoming.draft, incoming.cardId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming?.at]);


  /** The name typed for someone not on the list yet. Null while picking from the list. */
  const [newPerson, setNewPerson] = useState<string | null>(null);
  /** "Someone new" chosen on the On behalf dropdown: only then is there a name box to type in. */
  const [freeName, setFreeName] = useState(false);
  /** For a new person on an ordinary debt: borrowed from them, or lent to them. */
  const [personKind, setPersonKind] = useState<Debt["kind"] | null>(null);

  /**
   * Someone new, saved in the same tap as the entry.
   *
   * There was an "Add Stephen" button to press first, and until it was
   * pressed Save said "Pick which debt this belongs to". A typed name is the
   * answer. A name already on the list, on the same side, is that person and
   * never a second one.
   */
  const typedName = draft.flow === "Debt" && newPerson !== null ? newPerson.trim() : "";
  const newKind: Debt["kind"] = draft.behalf
    ? draft.behalf === "owed"
      ? "receivable"
      : "payable"
    : (personKind ?? (draft.debtEffect === "lend" || draft.debtEffect === "collect" ? "receivable" : "payable"));
  const namedAlready = typedName
    ? debts.find(
        (d) =>
          !d.archived &&
          d.name.trim().toLowerCase() === typedName.toLowerCase() &&
          d.kind === newKind &&
          (d.form === "pass-through") === Boolean(draft.behalf),
      )
    : undefined;
  const provisional = useMemo<Debt | null>(() => {
    if (!typedName || namedAlready) return null;
    // Named before and archived since: reopened with their history, never a second one (`archivedNamed`).
    const before = archivedNamed(typedName, newKind, Boolean(draft.behalf), debts);
    if (before) return { ...before, archived: false };
    let id = makeDebtId(typedName);
    for (let n = 2; debts.some((d) => d.id === id); n += 1) id = `${makeDebtId(typedName)}-${n}`;
    return {
      id,
      name: typedName,
      kind: newKind,
      form: draft.behalf ? "pass-through" : "informal",
      counterparty: typedName,
      counterpartyType: "person",
      openedDate: draft.date,
      wallet: draft.fromWallet || draft.toWallet || reference.wallets[0] || "",
      interestType: "none",
      interestRate: 0,
      notes: "",
      archived: false,
    };
  }, [typedName, namedAlready, newKind, draft.behalf, draft.date, draft.fromWallet, draft.toWallet, debts, reference.wallets]);
  const effective = useMemo<Draft>(
    () => (provisional ? { ...draft, debtId: provisional.id } : namedAlready ? { ...draft, debtId: namedAlready.id } : draft),
    [draft, provisional, namedAlready],
  );
  const debtsNow = useMemo(
    () => (provisional ? [...debts.filter((d) => d.id !== provisional.id), provisional] : debts),
    [debts, provisional],
  );

  const check = useMemo(
    () => checkDraft(effective, transactions, reference, debtsNow, asOf),
    [effective, transactions, reference, debtsNow, asOf],
  );
  const ghost = useMemo(() => suggest(draft, transactions), [draft, transactions]);
  const balance = runningBalance(draft, transactions, draft.id);
  const arriving = arrivingBalance(draft, transactions, draft.id);

  /**
   * VBA rule 5a, which was written and never wired up.
   *
   * A bill due today outranks whatever you buy most often. If Globe was paid
   * on the 30th for a year then on the 30th the item is almost certainly
   * Globe, and proposing "Food" because food is more frequent overall is
   * confidently wrong. One tap fills the whole row from last month's.
   */
  /**
   * Bills to log now: the Budget screen's own list for this month.
   *
   * This strip used its own prediction with a four-day window, so the Add form
   * showed two bills due while the Budget screen showed three, and Microsoft
   * Office 365 was due on one screen and nowhere on the other. It reads
   * `monthBills` now, the one definition, and shows the unpaid ones due within
   * a week, late first. The wallet is still the one each bill is usually paid from.
   */
  const due = useMemo<DueBill[]>(() => {
    const month = monthBills(transactions, reference, getYear(asOf), getMonth(asOf), asOf);
    return month.bills
      .filter((b) => (b.state === "late" || b.state === "soon" || b.state === "due") && (b.daysToDue ?? 0) <= 7)
      .map((b) => {
        const days = b.daysToDue ?? 0;
        return {
          item: b.item,
          category: b.category,
          expected: b.amount,
          dueDate: asOf,
          daysAway: days,
          wallet: steadyValue(
            transactions.filter((t) => t.type === "Spending" && t.item === b.item).map((t) => t.fromWallet),
          ),
          why:
            days < 0
              ? `${-days} ${days === -1 ? "day" : "days"} late, going by last month`
              : days === 0
                ? "Due today, going by last month"
                : `Due in ${days} ${days === 1 ? "day" : "days"}, going by last month`,
        };
      });
  }, [transactions, reference, asOf]);

  /**
   * Debt payments late or due within a week, beside the bills.
   *
   * A credit line's payment is as much a thing due now as the Wi-Fi bill, and
   * it was the one thing the strip never offered: Maya Credit went twelve days
   * past its date on 2026-09-15 with nothing on this screen saying so.
   */
  const debtDues = useMemo(
    () =>
      positionsOf(
        debts.filter((d) => !d.archived),
        transactions,
        asOf,
      )
        .map((p) => debtDue(p, transactions, asOf))
        .filter((d) => d.daysToDue !== undefined && d.daysToDue <= 7),
    [debts, transactions, asOf],
  );

  /**
   * Everything due now, late first, as one list.
   *
   * It showed at most four bills and dropped the rest without a word, so the
   * fifth bill due never appeared anywhere on the form. All of them are here;
   * three show until "Show all" is pressed, so ten due bills do not push the
   * form off the screen.
   */
  const [allDue, setAllDue] = useState(false);
  /** The same list on a computer, over the page rather than pushing the fields down it. */
  const [dueOpen, setDueOpen] = useState(false);

  /**
   * As many as fit on one line, then "Show all".
   *
   * It showed three, always: "Show all 4" beside three chips and room for two
   * more. The line is measured, so a wide form shows what fits and a phone
   * shows one or two.
   */
  const [chipEl, setChipEl] = useState<HTMLDivElement | null>(null);
  const [perRow, setPerRow] = useState(DUE_SHOWN);
  /** The narrowest a chip gets: a name with its amount beside it on a computer, over it on a phone. */
  const chipWidth = pc ? 200 : 180;
  useEffect(() => {
    if (!chipEl || typeof ResizeObserver === "undefined") return;
    const measure = (): void => setPerRow(Math.max(1, Math.floor((chipEl.clientWidth + 8) / (chipWidth + 8))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(chipEl);
    return () => observer.disconnect();
  }, [chipEl, chipWidth]);
  const chips = useMemo<DueChip[]>(() => {
    const fromDebts: DueChip[] = debtDues.map((d) => {
      const { debt } = d.position;
      const owed = debt.kind === "payable";
      const effect: DebtEffect = owed ? "repay" : "collect";
      return {
        key: `debt-${debt.id}`,
        name: debt.name,
        amount: d.amountDue,
        late: (d.daysToDue ?? 0) < 0,
        why: `${whenWords(d.daysToDue)}${
          d.basis === "last-payment" || d.basis === "borrowed" ? ", going by the last payment" : ""
        }`,
        inForm: (x) => x.flow === "Debt" && x.debtId === debt.id && x.debtEffect === effect,
        fill: () => ({
          ...emptyDraft(asOf),
          flow: "Debt",
          debtId: debt.id,
          debtEffect: effect,
          fromWallet: owed ? debt.wallet : "",
          toWallet: owed ? "" : debt.wallet,
          amount: d.amountDue > 0 ? d.amountDue : null,
        }),
      };
    });
    const fromBills: DueChip[] = due.map((b) => ({
      key: `bill-${b.item}`,
      name: b.item,
      amount: b.expected,
      late: b.daysAway < 0,
      why: b.why,
      inForm: (x) => x.flow === "Spending" && x.item === b.item && x.category === b.category,
      fill: () => ({
        ...emptyDraft(asOf),
        flow: "Spending",
        category: b.category,
        item: b.item,
        // Filled because the point is one tap; it is in the field for checking before saving.
        amount: b.expected,
        fromWallet: b.wallet,
        status: "Paid",
      }),
    }));
    return [...fromDebts, ...fromBills].sort((a, b) => Number(b.late) - Number(a.late));
  }, [debtDues, due, asOf]);

  /** The same entry already in the ledger, as the assistant's cards have always checked. */
  const dupe = useMemo(
    () =>
      draft.flow
        ? duplicatesOf(draft, transactions, { ignoreId: draft.id ?? editing?.id, most: 1, typed: true })[0]
        : undefined,
    [draft, transactions, editing],
  );

  /** What this entry does to its month's budget, while the amount is still in the field. */
  const impact = useMemo(
    () => entryImpact(draft, transactions, budgets, asOf, { debts, accounts: [...reference.wallets, ...reference.savings] }),
    [draft, transactions, budgets, asOf, debts, reference],
  );

  const guess = useMemo(() => predictAmount(transactions, draft), [transactions, draft]);

  /**
   * Every wallet a row can use, once each, with what it holds today, under
   * the heading Settings gives it: Spending, Reserve, Savings or Goal. A row
   * being corrected keeps a wallet deactivated since it was saved, under
   * "Not active".
   */
  const walletChoices = useMemo(() => {
    const { options, groups } = accountGroups(
      [...reference.wallets, ...reference.savings, draft.fromWallet, draft.toWallet],
      settings.accounts,
      reference,
    );
    return options.map((name) => ({ name, balance: balances.find((b) => b.name === name)?.balance ?? null, group: groups[name] ?? "" }));
  }, [reference, settings.accounts, balances, draft.fromWallet, draft.toWallet]);

  /**
   * What to offer for each empty field, and why (`domain/formSuggest.ts`).
   *
   * The same reading the chat uses, from the words typed, the amount and the
   * history, so the form and the chat agree. Scored on the owner's own last
   * 486 entries (18 November 2026), the kind it offers was right 87% of the
   * time where the old count was right 33%, and the wallet 77% against 50%.
   * A wallet that cannot cover the amount is never offered.
   */
  const smart = useMemo(
    () => formSuggest(draft, transactions, reference, { balanceOf: (w) => balances.find((b) => b.name === w)?.balance ?? Number.MAX_SAFE_INTEGER }),
    [draft, transactions, reference, balances],
  );
  /** The kind to offer: from history first, else what the model read in the description. */
  const itemIdea: SuggestedItem | undefined = smart.item ?? (aiItem && aiItem.for === draft.description.trim() ? aiItem.idea : undefined);
  /*
   * A description history does not recognise ("capcut on marketplace"),
   * read by the model against the owner's own kinds and the note on each.
   * Once the typing stops, once per description, only with the AI on for
   * suggestions, and only when nothing here already offers a kind. The
   * answer is an offer under the field, never filled in for you.
   */
  const asked = useRef(new Map<string, SuggestedItem | null>());
  const wantsModel =
    (draft.flow === "Spending" || draft.flow === "Revenue") &&
    !draft.item.trim() &&
    !smart.item &&
    (draft.description.match(/[a-z]/gi)?.length ?? 0) >= 3 &&
    ai.enabled &&
    ai.features.descriptions;
  useEffect(() => {
    if (!wantsModel) return;
    const words = draft.description.trim();
    const flow = draft.flow;
    if (asked.current.has(words)) {
      const known = asked.current.get(words);
      setAiItem(known ? { for: words, idea: known } : null);
      return;
    }
    const timer = setTimeout(() => {
      const kinds =
        flow === "Revenue"
          ? reference.revenueCategories.map((name) => ({ name, remark: "" }))
          : [
              ...reference.spendingTypes.map((t) => (typeof t === "string" ? { name: t, remark: "" } : { name: t.name, remark: t.remark })),
              ...reference.bills.map((name) => ({ name, remark: "a bill" })),
              ...reference.subscriptions.map((name) => ({ name, remark: "a subscription" })),
            ];
      void classifyItem(words, kinds).then((got) => {
        const home = got ? categoryOf(got.item, flow, reference) : null;
        const idea: SuggestedItem | null = got && home ? { value: got.item, category: home, why: `The AI read "${words}" as ${got.item}.` } : null;
        asked.current.set(words, idea);
        setAiItem(idea ? { for: words, idea } : null);
      });
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsModel, draft.description, draft.flow, reference]);

  /** Take a kind, with its category when it lives under another one. */
  const takeItem = (idea: SuggestedItem): void => {
    unmark("item");
    setDraft((d) => ({ ...d, item: idea.value, ...(d.flow === "Spending" && d.category !== idea.category ? { category: idea.category } : {}) }));
  };

  /**
   * One wallet field and the list it opens.
   *
   * Every wallet was a box of its own with its balance under the name. The
   * owner, looking at five of them twice over on a debt: with ten or more
   * banks that area is a wall, and it made the form hard to look at. A wallet
   * is one field again. Its list carries what the boxes did: each balance on
   * the right, below zero in red, the usual one tagged, spending and savings
   * under their own headings, and a search box once there are more than eight.
   */
  /** The side panel's balances, under the same headings. */
  const sideGroups = useMemo(() => {
    const { options, groups } = accountGroups(
      balances.map((b) => b.name),
      settings.accounts,
      reference,
    );
    const byHeading = new Map<string, WalletBalance[]>();
    for (const name of options) {
      const row = balances.find((b) => b.name === name);
      if (!row) continue;
      const heading = groups[name] ?? "";
      byHeading.set(heading, [...(byHeading.get(heading) ?? []), row]);
    }
    return [...byHeading];
  }, [balances, settings.accounts, reference]);

  const walletSelect = (usual: string | undefined, exclude?: string) => {
    const list = walletChoices.filter((w) => w.name !== exclude);
    const kinds = new Set(list.map((w) => w.group));
    return {
      options: list.map((w) => w.name),
      details: Object.fromEntries(list.filter((w) => w.balance !== null).map((w) => [w.name, formatMoney(w.balance ?? 0)])),
      detailTones: Object.fromEntries(list.filter((w) => (w.balance ?? 0) < 0).map((w) => [w.name, "var(--over)"])),
      tags: usual ? { [usual]: "Usual" } : {},
      groups: kinds.size > 1 ? Object.fromEntries(list.map((w) => [w.name, w.group])) : undefined,
    };
  };

  /** "Use Cash": the wallet this is usually paid from or into, one tap away while nothing is chosen. */
  const usualLink = (
    usual: string | undefined,
    current: string,
    pick: (v: string) => void,
    exclude?: string,
    why?: string,
  ): React.ReactNode =>
    usual && !current && usual !== exclude && walletChoices.some((w) => w.name === usual) ? (
      <button type="button" className="t-micro fms-linkbtn fms-truncate" title={why} aria-label={why ? `Use ${usual}. ${why}` : undefined} onClick={() => pick(usual)}>
        Use {usual}
      </button>
    ) : undefined;

  /**
   * The status a row is saved with when none was picked.
   *
   * The box showed "Paid" in grey and saved an empty status, so the ledger
   * filled with rows whose status was blank while the form had said otherwise.
   * What the box shows is what is saved now: the one picked, else the item's
   * usual one, else the one this kind of entry is usually saved with.
   */
  const usualStatus = useMemo(() => {
    const counts = new Map<string, Map<string, number>>();
    for (const t of transactions) {
      if (!t.status) continue;
      const byStatus = counts.get(t.type) ?? new Map<string, number>();
      byStatus.set(t.status, (byStatus.get(t.status) ?? 0) + 1);
      counts.set(t.type, byStatus);
    }
    const out: Record<string, string> = {};
    for (const [type, byStatus] of counts) out[type] = [...byStatus].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    return out;
  }, [transactions]);
  const effectiveStatus = needs(draft.flow, "status")
    ? draft.status || ghost.status || usualStatus[draft.flow] || FALLBACK_STATUS[draft.flow] || ""
    : "";

  /** Status, a spending fee and notes: asked for rarely, so folded away until wanted. */
  const [moreOpen, setMoreOpen] = useState(false);
  /** The row as it was saved, so a correction can say what it changes. */
  const original = useMemo(() => (editing ? draftForEditing(editing, transactions) : null), [editing, transactions]);
  const changes = original ? draftChanges(original, draft) : [];
  /*
   * What saving this edit does to the balances and to each month's spending,
   * said before Save (`editImpact.ts`). "If I edit it manually then save,
   * does it count as an expense? Minus balance? Break my budget?" (20
   * October 2026). An entry saved with linked rows is left to the lines below.
   */
  const editEffect = useMemo(() => {
    if (!editing || draft.amount === null) return null;
    try {
      const rows = draftToTransactions(draft, editing.recordNumber, editing.id);
      if (rows.length !== 1 || rows[0]?.id !== editing.id) return null;
      return editImpact([{ before: editing, after: rows[0] }], [...reference.wallets, ...reference.savings]);
    } catch {
      return null;
    }
  }, [editing, draft, reference]);
  const editMoves = editEffect !== null && editEffect.wallets.length + editEffect.spending.length > 0;

  /** A change in words: a debt by its name, an effect by its label, a date as a date. */
  const changeWords = (field: string, value: string): string => {
    if (value === "none") return "none";
    if (field === "debtId") return debts.find((d) => d.id === value)?.name ?? value;
    if (field === "debtEffect") return effectLabel(value as DebtEffect, debts.find((d) => d.id === draft.debtId));
    if (field === "date") return formatMedium(value);
    return value;
  };


  const items = itemsFor(draft.flow, draft.category, reference);
  const categories = categoriesFor(draft.flow);

  /** What the amount box says is wrong with what is typed: said for the amount instead of "must be more than ₱0.00". */
  const [amountProblem, setAmountProblem] = useState<string | null>(null);
  const errorFor = (field: string): string | undefined =>
    submitted ? check.errors.find((e) => e.field === field)?.message : undefined;
  const errorWords = (e: { readonly field: string; readonly message: string }): string => (e.field === "amount" && amountProblem ? amountProblem : e.message);

  /** A debt payment, which is the one movement that can carry interest inside it. */
  /*
   * Not On behalf, whether or not the person is picked yet. "Released" is a
   * repayment underneath, and before a person was chosen nothing said it was
   * theirs, so "Interest included" showed and then vanished on picking Tita
   * (owner, 27 September 2026: "it dissapear when theres entry").
   */
  const passingThrough = Boolean(draft.behalf) || debts.find((d) => d.id === draft.debtId)?.form === "pass-through";
  const paying = draft.flow === "Debt" && draft.debtEffect === "repay" && !passingThrough;
  /** A borrowing, which can carry fees the lender added on top of it. */
  const borrowing = draft.flow === "Debt" && draft.debtEffect === "draw" && !passingThrough;
  /**
   * Money leaving a wallet for a debt or for someone: a payment sent, money
   * lent or advanced, someone's money passed on. The app that sent it may
   * charge a fee, paid from the owner's own money (owner, 27 September 2026:
   * "what if thats transaction fee and I paid it my self").
   */
  const sendsMoney = draft.flow === "Debt" && (draft.debtEffect === "repay" || draft.debtEffect === "lend");
  const chargesError = borrowing
    ? (submitted || (draft.charges ?? null) !== null
        ? check.errors.find((e) => e.field === "charges")?.message
        : undefined)
    : undefined;
  /**
   * Interest larger than the payment it is part of, said as soon as it is
   * typed: it is a contradiction between two fields side by side, not a
   * forgotten field that should wait for Save.
   */
  const interestError = paying
    ? (submitted || (draft.interest ?? null) !== null
        ? check.errors.find((e) => e.field === "interest")?.message
        : undefined)
    : undefined;

  /**
   * Warnings wait for an amount.
   *
   * The form opened saying "No item, so this will not appear in any breakdown
   * by item. Save it without one?" before anything had been typed at all. A
   * form with nothing in it has nothing to warn about yet.
   */
  const showWarnings = submitted || draft.amount !== null;

  /*
   * ── Spending over several days (`covers.ts`) ─────────────────────────────
   * The owner, 12 October 2026: on a trip the money is counted at the end,
   * "10,000, 500 left, then I spent 9,500". The days it covers, the count
   * that works out the figure, and entries already saved in those days.
   */
  const [takeOut, setTakeOut] = useState<string | null>(null);
  /*
   * A new spending entry that looks like an open plan's payment: offered as
   * that payment, so the plan is not left open and set aside a second time
   * (owner, 27 October 2026: "make sure the planner is connected also in add
   * too"). On by itself only when the entry names the plan or is exactly
   * what is left of it; otherwise it waits for a tap.
   */
  const planMatch = useMemo(() => {
    // Spending pays a plan to spend; a transfer into one of their accounts does a plan to save into it (P11).
    // And a repayment on a loan, a plan to pay that debt (P12).
    const repaying = draft.flow === "Debt" && draft.debtEffect === "repay";
    if (!onLinkPlan || editing || draft.id || (draft.flow !== "Spending" && draft.flow !== "Transfer" && draft.flow !== "Revenue" && !repaying) || !draft.amount || draft.amount <= 0 || !draft.date) return null;
    try {
      // Split as it will be saved: a repayment's interest is a row of its own beside it.
      const rows = draftToTransactions(withFeesPaid(draft, transactions), 0, "plan-check", check.repaymentSplit);
      // The repayment itself, not its interest row; with the interest beside it, as it will be saved.
      const row = rows.find((r) => r.type !== "Debt" || r.debtEffect === "repay");
      return row ? planPaidBy(row, reference.plans ?? [], [...transactions, ...rows.filter((r) => r !== row)], [...reference.wallets, ...reference.savings]) : null;
    } catch {
      return null;
    }
  }, [onLinkPlan, editing, draft, reference.plans, transactions, check.repaymentSplit]);
  /*
   * The allocation this entry counts against (docs/17 A8): what is left of it,
   * and, before saving, whether this takes it over. The entry being edited is
   * left out of what is already spent, so it is not counted twice.
   */
  const allocationNote = useMemo(() => {
    if (!reference.allocations || reference.allocations.length === 0 || !draft.item || !draft.date || draft.flow !== "Spending") return null;
    let rows: Transaction[] = [];
    if (draft.amount !== null && draft.amount > 0) {
      try {
        rows = draftToTransactions(draft, 0, editing?.id ?? "allocation-check", check.repaymentSplit);
      } catch {
        rows = [];
      }
    }
    // Before an amount is typed: the kind and words alone, at no cost, so the note says what is left.
    const entry: Transaction[] = rows.length > 0 ? rows : [{ id: "allocation-check", recordNumber: 0, date: draft.date, type: "Spending", fromWallet: draft.fromWallet, toWallet: "", category: "Spending", item: draft.item, description: draft.description, amount: 0, fee: 0, total: 0, notes: draft.notes, status: "Paid" }];
    return entryAllocationNote(reference.allocations, transactions, entry, editing?.id ?? null, asOf);
  }, [reference.allocations, draft, editing, transactions, asOf, check.repaymentSplit]);
  /*
   * Editing an entry that is a plan's payment: said, so it is plain that this
   * is the entry itself, edited like any other, and that the plan follows it
   * (owner, 3 November 2026: "if I record payment then in database i edited
   * it, would it go to plan or in add? Make sure it work like a normal entry").
   */
  const paysAPlan = useMemo(() => {
    const id = editing?.id;
    if (!id) return null;
    const base = id.split("@")[0] ?? id;
    const plan = (reference.plans ?? []).find((p) => p.entryIds.includes(base));
    if (!plan) return null;
    return { plan, paid: paidSoFar(plan, transactions).amount };
  }, [editing, reference.plans, transactions]);
  const [linkChoice, setLinkChoice] = useState<{ readonly planId: string; readonly on: boolean } | null>(null);
  const linkOn = planMatch ? (linkChoice?.planId === planMatch.plan.id ? linkChoice.on : planMatch.sure) : false;
  /*
   * Paying a plan for less than planned: whether that is all it cost. A
   * payment a little under the plan's amount left it part paid, the small
   * rest still set aside (owner, 14 November 2026). On by itself only for a small
   * difference (a tenth of the plan, or PHP 50.00), always shown, and the
   * plan can be opened again.
   */
  const planShort = planMatch && linkOn && draft.flow === "Spending" && !planMatch.plan.into && !planMatch.makesSaving ? planMatch.left - ((draft.amount ?? 0) + draft.fee) : 0;
  const [settleChoice, setSettleChoice] = useState<{ readonly planId: string; readonly on: boolean } | null>(null);
  const settles = planMatch !== null && planShort > 0 ? (settleChoice?.planId === planMatch.plan.id ? settleChoice.on : planShort <= Math.max(5000, Math.round(planMatch.plan.amount / 10))) : false;
  const covering = draft.flow === "Spending" && draft.coversTo !== undefined;
  const coverHere = draft.flow === "Spending" && !covering && (draft.amount ?? 0) > 0 && !draft.id ? (coversOn(draft.date, transactions, draft.id)[0] ?? null) : null;
  /*
   * A take-out applies only to the range it was asked for, and only when the
   * money left the same wallet: taking a Maya payment out of a Cash trip moved
   * money between wallets (12 October 2026 audit). A pick the entry no longer
   * matches, after the date or wallet changed, is dropped.
   */
  const sameWallet = !!coverHere && coverHere.fromWallet === draft.fromWallet;
  useEffect(() => {
    if (takeOut && (takeOut !== coverHere?.id || !sameWallet)) setTakeOut(null);
  }, [takeOut, coverHere?.id, sameWallet]);
  const savedInside =
    covering && draft.coversTo && draft.coversTo > draft.date && draft.fromWallet.trim() ? savedWithin(transactions, draft.date, draft.coversTo, draft.fromWallet, draft.id) : [];
  const savedInsideSum = savedInside.reduce((a, t) => a + t.total, 0);

  /**
   * Who can be picked. Debt lists banks, credit lines and personal loans; On
   * behalf lists the people on the side chosen. Maya Credit was offered for a
   * friend's meal, which is the confusion the owner pointed at.
   */
  const debtOptions = debts.filter(
    (d) =>
      d.id === draft.debtId ||
      (!d.archived &&
        (draft.behalf
          ? d.form === "pass-through" && d.kind === (draft.behalf === "owed" ? "receivable" : "payable")
          : d.form !== "pass-through")),
  );
  const selectedDebt = debts.find((d) => d.id === draft.debtId);
  /** The Debt dropdown: every loan and credit line, archived ones too (they reopen when an entry saves). */
  const debtChoices = debts.filter((d) => d.form !== "pass-through" && d.name.trim() !== "");
  /**
   * Everyone money is paid, sent or held for, once each by name, with their
   * line on each side and what is left on it. One person can have both: a
   * bill paid for Father, and money held for him.
   */
  const behalfPeople = (() => {
    const people = new Map<string, { name: string; lines: { debt: Debt; left: Centavos }[] }>();
    for (const d of debts) {
      if (d.form !== "pass-through") continue;
      const left = transactions.filter((t) => t.debtId === d.id).reduce((sum, t) => sum + owedChange(t), 0);
      // Archived people stay on the list, under Archived: picking one reopens them when the entry saves.
      const name = d.counterparty.trim() || d.name.trim();
      const at = people.get(name.toLowerCase()) ?? { name, lines: [] };
      at.lines.push({ debt: d, left });
      people.set(name.toLowerCase(), at);
    }
    return [...people.values()];
  })();
  /** What is held of theirs: on the line for it, or paid back past what they owed. */
  const heldFor = (p: (typeof behalfPeople)[number]): Centavos => p.lines.reduce((sum, l) => sum + Math.max(0, l.debt.kind === "payable" ? l.left : -l.left), 0);
  /** The debt the choices are worded for: the one picked, or the person being added. */
  const debtShape = selectedDebt ?? (draft.behalf || personKind ? { kind: newKind, form: draft.behalf ? ("pass-through" as const) : ("informal" as const) } : undefined);
  const effects = choicesFor(debtShape?.kind ?? "payable", draft.debtEffect, debtShape?.form);

  /** A debt into the draft: its effect kept only if that debt takes it, and its account as the wallet when none is chosen. */
  const pickDebt = (d: Draft, debt: Debt): Draft => {
    // Another direction cannot keep an effect it does not take.
    const effect = d.debtEffect && effectsFor(debt.kind).includes(d.debtEffect) ? d.debtEffect : undefined;
    const next: Draft = { ...d, debtId: debt.id, debtEffect: effect };
    // The account the debt moves through, when no wallet is picked yet.
    if (next.fromWallet || next.toWallet || !debt.wallet) return next;
    return effect ? withDebtEffect({ ...next, fromWallet: debt.wallet }, effect) : { ...next, fromWallet: debt.wallet };
  };

  /**
   * On someone's behalf, chosen from Revenue or Transfer.
   *
   * Money a client sends to a personal account, or money sent for a mother
   * who pays it back: the bank records it and none of it is income or
   * spending. One tap turns the entry into On behalf, on the right side, with
   * the wallet and amount kept.
   */
  const passThrough = (effect: "draw" | "lend"): void => {
    setDraft((d) => {
      const wallet = effect === "draw" ? d.toWallet : d.fromWallet;
      const base: Draft = {
        ...d,
        flow: "Debt",
        behalf: effect === "draw" ? "held" : "owed",
        category: "",
        item: "",
        sentOut: undefined,
        debtId: undefined,
        fromWallet: effect === "lend" ? wallet : "",
        toWallet: effect === "draw" ? wallet : "",
      };
      return withDebtEffect(base, effect);
    });
    setNewPerson(null);
  };

  /** What happened, on either side. Changing side clears the person, who belongs to the other list. */
  const chooseBehalf = (side: BehalfSide, effect: DebtEffect): void => {
    if (draft.behalf !== side) setNewPerson(null);
    setDraft((d) => {
      const moved = d.behalf !== side;
      const next: Draft = {
        ...d,
        behalf: side,
        debtId: moved ? undefined : d.debtId,
        item: effect === "writeoff" ? d.item : "",
        category: "",
      };
      return withDebtEffect(next, effect);
    });
  };

  /** The person or debt, with someone new typed in place. */
  const renderPerson = () => {
    /*
     * The name box only for someone new: with people already there it sat
     * open under Father's button and read as a second question (13 October 2026).
     */
    const known = debtOptions.length > 0 || (Boolean(draft.behalf) && behalfPeople.length > 0);
    // On behalf, a person picked from the list who needs a new line here is not typed: the box is for someone new.
    const typing = (newPerson !== null && (!draft.behalf || freeName || !known)) || (!known && Boolean(onAddDebt));
    /*
     * "Kept as yours" is only for someone whose money is held. Everyone was on
     * the list, so money already given out of the owner's own account could be
     * counted as income a second time (29 December 2026).
     */
    const keeping = draft.behalf === "held" && draft.debtEffect === "writeoff" && !editing;
    if (keeping && !behalfPeople.some((p) => heldFor(p) > 0)) {
      return (
        <Field label="Whose money" {...share("who")} error={errorFor("debt")}>
          <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
            You hold nobody's money now, so there is nothing to keep. Money given to you to have is Revenue.
          </p>
          <div>
            <Button size="sm" onClick={() => chooseBehalf("held", "draw")}>
              Received for them
            </Button>
          </div>
        </Field>
      );
    }
    return (
      <Field
        label={draft.behalf ? (draft.behalf === "owed" ? "On whose behalf" : "Whose money") : "Which debt"}
        {...(draft.behalf ? share("who") : {})}
        beside={!draft.behalf}
        required
        error={errorFor("debt")}
        aside={
          draft.behalf && known ? undefined : draft.behalf && onAddDebt && newPerson === null && known ? (
            <button
              type="button"
              className="t-micro fms-linkbtn"
              onClick={() => {
                setNewPerson("");
                setDraft((d) => ({ ...d, debtId: undefined }));
              }}
            >
              {draft.behalf ? "Someone new" : "New personal loan"}
            </button>
          ) : newPerson !== null && known ? (
            <button
              type="button"
              className="t-micro fms-linkbtn"
              onClick={() => {
                setNewPerson(null);
                setPersonKind(null);
              }}
            >
              Pick from the list
            </button>
          ) : undefined
        }
      >
        {/*
          Everyone money is paid, sent or held for, on either side, by name:
          the owner could not find Father under "You hold theirs" because he
          is on "They owe you" (13 October 2026). A tap moves the form to his
          side and picks him.
        */}
        {draft.behalf && behalfPeople.length > 0 && (() => {
          /*
           * One dropdown for everyone, however many: who has money on this
           * side, who is settled, who is only on the other side, who is
           * archived (picking them reopens them when the entry saves), and
           * "Someone new" last, which alone opens a name box. Buttons did not
           * scale, and a picked person beside an empty name box read as two
           * questions (13 October 2026).
           *
           * The side picked stays: picking Father after "Kept as yours" starts
           * his line on this side rather than moving the form to his other one.
           */
          const kindHere = draft.behalf === "owed" ? "receivable" : "payable";
          const NEW = "Someone new";
          const lineHere = (p: (typeof behalfPeople)[number]) =>
            p.lines.find((l) => l.debt.kind === kindHere && !l.debt.archived) ?? p.lines.find((l) => l.debt.kind === kindHere);
          const statusOf = (p: (typeof behalfPeople)[number]): string => {
            if (keeping) return `you hold ${formatMoney(heldFor(p))}`;
            const here = lineHere(p);
            if (!here) return p.lines.every((l) => l.debt.archived) ? "archived, reopens" : "new on this side";
            if (here.debt.archived) return "archived, reopens";
            const left = here.left;
            if (left === 0) return "settled";
            return here.debt.kind === "receivable"
              ? left > 0 ? `owes you ${formatMoney(left)}` : `gave you ${formatMoney(-left)} extra`
              : left > 0 ? `you hold ${formatMoney(left)}` : `you gave ${formatMoney(-left)} extra`;
          };
          const people = behalfPeople.filter((p) => !keeping || heldFor(p) > 0).sort((a, b) => {
            const rank = (p: (typeof behalfPeople)[number]) => {
              const st = statusOf(p);
              return st === "archived, reopens" ? 3 : st === "new on this side" ? 2 : st === "settled" ? 1 : 0;
            };
            return rank(a) - rank(b) || a.name.localeCompare(b.name);
          });
          const groupOf = (p: (typeof behalfPeople)[number]): string => {
            if (keeping) return "Money still open";
            const st = statusOf(p);
            return st === "archived, reopens" ? "Archived" : st === "new on this side" ? "On the other side" : st === "settled" ? "Settled" : "Money still open";
          };
          const picked = people.find((p) => p.lines.some((l) => l.debt.id === draft.debtId));
          const value = picked ? picked.name : freeName && newPerson !== null ? NEW : newPerson ? (people.find((p) => p.name.toLowerCase() === newPerson.trim().toLowerCase())?.name ?? "") : "";
          return (
            <Select
              value={value}
              onChange={(name) => {
                if (name === NEW) {
                  setFreeName(true);
                  setNewPerson("");
                  setDraft((d) => ({ ...d, debtId: undefined }));
                  return;
                }
                const person = people.find((p) => p.name === name);
                if (!person) return;
                setFreeName(false);
                const here = lineHere(person);
                const there = person.lines.find((l) => l.debt.kind !== kindHere && !l.debt.archived);
                if (here) {
                  setNewPerson(null);
                  setDraft((d) => pickDebt(d, here.debt));
                } else if (there && !draft.debtEffect) {
                  setNewPerson(null);
                  setDraft((d) => pickDebt({ ...d, behalf: there.debt.kind === "receivable" ? "owed" : "held" }, there.debt));
                } else {
                  setNewPerson(person.name);
                  setDraft((d) => ({ ...d, debtId: undefined }));
                }
              }}
              options={keeping ? people.map((p) => p.name) : [...people.map((p) => p.name), NEW]}
              details={Object.fromEntries(people.map((p) => [p.name, statusOf(p)]))}
              groups={{ ...Object.fromEntries(people.map((p) => [p.name, groupOf(p)])), [NEW]: "Add" }}
              placeholder="Pick a person"
              ariaLabel="Which person"
              invalid={Boolean(errorFor("debt"))}
            />
          );
        })()}
        {draft.behalf && newPerson && !freeName && known && (
          <p className="t-micro" style={{ margin: 0, color: "var(--ink-3)" }}>
            {debts.some((d) => d.archived && d.form === "pass-through" && (d.counterparty.trim() || d.name).toLowerCase() === newPerson.trim().toLowerCase() && d.kind === (draft.behalf === "owed" ? "receivable" : "payable"))
              ? `${newPerson} was archived. Saving this reopens them, with everything recorded before.`
              : `${newPerson} has nothing on "${draft.behalf === "owed" ? "They owe you" : "You hold theirs"}" yet. Saving this starts it.`}
          </p>
        )}
        {draft.behalf && selectedDebt && settlementFor && onSettle && settlementFor(selectedDebt) && (
          <div className="fms-settle">
            <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
              {settlementFor(selectedDebt)!.words}
            </p>
            <Button size="sm" onClick={() => onSettle(selectedDebt)}>
              {settlementFor(selectedDebt)!.action}
            </Button>
          </div>
        )}
        {typing ? (
          <div className="fms-notebox fms-newperson">
            <TextInput
              value={newPerson ?? ""}
              onChange={setNewPerson}
              placeholder={draft.behalf ? "Their name" : "Who you borrowed from or lent to"}
              ariaLabel="Their name"
              maxLength={60}
              invalid={Boolean(errorFor("debt"))}
            />
            {!draft.behalf && (
              <div className="fms-choicerow" role="radiogroup" aria-label="Which way the loan goes">
                {[
                  { kind: "payable" as const, label: "I borrowed from them" },
                  { kind: "receivable" as const, label: "I lent to them" },
                ].map((o) => (
                  <button
                    key={o.kind}
                    type="button"
                    role="radio"
                    aria-checked={newKind === o.kind}
                    className={newKind === o.kind ? "fms-choice t-body-strong" : "fms-choice t-body"}
                    onClick={() => {
                      setPersonKind(o.kind);
                      setDraft((d) =>
                        d.debtEffect && effectsFor(o.kind).includes(d.debtEffect) ? d : withDebtEffect(d, o.kind === "payable" ? "draw" : "lend"),
                      );
                    }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}
            <p className="t-micro" style={{ margin: 0, color: "var(--ink-3)" }}>
              {namedAlready
                ? `Already on your list, so it is filed there.`
                : provisional && debts.some((d) => d.id === provisional.id && d.archived)
                  ? `${provisional.name} was archived. Saving this reopens them, with everything recorded before.`
                  : typedName
                  ? "Saved with this entry, and kept under Credit and loans in Settings."
                  : draft.behalf
                    ? "The person you paid, sent or hold money for."
                    : "A person. Banks, credit lines and bank loans are added in Settings, under Credit and loans."}
            </p>
          </div>
        ) : draft.behalf && behalfPeople.length > 0 ? null : debtOptions.length === 0 && debtChoices.length === 0 ? (
          <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
            Nothing to file this against yet. Add a bank loan or credit line in Settings, under Credit and loans.
          </p>
        ) : draft.behalf ? (
          <Select
            value={selectedDebt?.name ?? ""}
            onChange={(name) =>
              setDraft((d) => {
                const debt = debtOptions.find((x) => x.name === name);
                return debt ? pickDebt(d, debt) : { ...d, debtId: undefined };
              })
            }
            options={debtOptions.map((d) => d.name)}
            placeholder="Pick a person"
            ariaLabel="Which person"
            invalid={Boolean(errorFor("debt"))}
          />
        ) : (() => {
          /*
           * Every loan and credit line in one dropdown, as On behalf lists its
           * people: what is owed now, what is owed to you, what is paid off,
           * what is archived (picking it reopens it when the entry saves, with
           * its history), and a new personal loan last. Archived loans could
           * not be picked at all (20 October 2026).
           */
          const NEW = "New personal loan";
          const leftOf = (d: Debt): Centavos => outstandingOf(transactions, d.id);
          const statusOf = (d: Debt): string => {
            if (d.archived) return "archived, reopens";
            const left = leftOf(d);
            const room = creditRoom(d, transactions, draft.date || asOf);
            // Past zero reads as the extra, never as a minus owed: "-PHP 1.00 owed to you" confused the owner (13 October 2026).
            const said =
              left === 0
                ? "paid off"
                : left < 0
                  ? `${formatMoney(-left)} extra ${d.kind === "payable" ? "given" : "given back"}`
                  : `${formatMoney(left)} ${d.kind === "payable" ? "owed" : "owed to you"}`;
            return `${said}${room ? `, ${formatMoney(room.available)} left to borrow` : ""}`;
          };
          const groupOf = (d: Debt): string =>
            d.archived ? "Archived" : leftOf(d) === 0 ? "Paid off" : d.kind === "receivable" ? "Owed to you" : "You owe";
          const rank = (d: Debt): number => ({ "You owe": 0, "Owed to you": 1, "Paid off": 2, Archived: 3 })[groupOf(d)] ?? 4;
          const listed = [...debtChoices].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
          // One person can have a line on each side: told apart, so the one picked is the one meant.
          const labelOf = (d: Debt): string => lineLabel(d, listed);
          return (
            <Select
              value={selectedDebt ? labelOf(selectedDebt) : ""}
              onChange={(name) => {
                if (name === NEW) {
                  setNewPerson("");
                  setDraft((d) => ({ ...d, debtId: undefined }));
                  return;
                }
                setNewPerson(null);
                setPersonKind(null);
                setDraft((d) => {
                  const debt = listed.find((x) => labelOf(x) === name);
                  return debt ? pickDebt(d, debt) : { ...d, debtId: undefined };
                });
              }}
              options={[...listed.map(labelOf), ...(onAddDebt ? [NEW] : [])]}
              details={Object.fromEntries(listed.map((d) => [labelOf(d), statusOf(d)]))}
              groups={{ ...Object.fromEntries(listed.map((d) => [labelOf(d), groupOf(d)])), [NEW]: "Add" }}
              placeholder="Pick a debt"
              ariaLabel="Which debt"
              invalid={Boolean(errorFor("debt"))}
            />
          );
        })()}
        {!draft.behalf && selectedDebt?.archived && newPerson === null && (
          <p className="t-micro" style={{ margin: 0, color: "var(--ink-3)" }}>
            {selectedDebt.name} is archived. Saving this reopens it, with everything recorded before.
          </p>
        )}
      </Field>
    );
  };

  /**
   * One debt open: choosing Debt picks it, since there is nothing to choose
   * between. Not a line that is paid off: with archived loans and a new one
   * in the same dropdown, "Maya Credit, paid off" came up already chosen
   * (20 October 2026).
   */
  const onlyDebt = debtOptions.length === 1 && outstandingOf(transactions, debtOptions[0]!.id) !== 0 ? debtOptions[0] : undefined;
  useEffect(() => {
    /*
     * Not while a person is being added, and not when the movement already
     * chosen does not fit that debt: "For someone who pays me back" set
     * "sent for them", and picking Maya Credit for it threw that away.
     */
    if (draft.flow !== "Debt" || draft.behalf || draft.debtId || !onlyDebt || newPerson !== null) return;
    if (draft.debtEffect && !effectsFor(onlyDebt.kind).includes(draft.debtEffect)) return;
    if (personKind !== null) return;
    setDraft((d) => (d.flow === "Debt" && !d.debtId ? pickDebt(d, onlyDebt) : d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.flow, draft.behalf, draft.debtId, draft.debtEffect, onlyDebt?.id, newPerson, personKind]);
  const namedDebt = check.debtPayment ? debts.find((d) => d.id === check.debtPayment?.debtId) : undefined;

  /** The number shown while correcting: the payment's own, when a split pair was opened by its interest row. */
  const editingNumber = editing
    ? (transactions.find((t) => t.id === draft.id)?.recordNumber ?? editing.recordNumber)
    : 0;

  /** What this entry does to the debt it is filed against. */
  const debtAfter = (() => {
    if (draft.flow !== "Debt" || !selectedDebt || !draft.debtEffect || draft.amount === null) return null;
    const editedRow = draft.id ? transactions.find((t) => t.id === draft.id) : undefined;
    const editedPart = editedRow ? partOf(editedRow, transactions) : undefined;
    const base = draft.id
      ? transactions.filter((t) => t.id !== draft.id && t.id !== editedPart?.id)
      : transactions;
    const before = outstandingOf(base, selectedDebt.id);
    const amount = draft.amount;
    // The rows this entry would save, read by the same rule the balance is.
    const change =
      draft.debtEffect === "repay"
        ? -(check.repaymentSplit?.principal ?? amount)
        : owedChange({ debtEffect: draft.debtEffect, amount }) +
          (draft.debtEffect === "draw" ? Math.max(0, draft.charges ?? 0) : 0);
    /*
     * The limit, for a credit line whose lender sets one: what is left to
     * borrow before this and after it, judged by the limit of its day.
     */
    const limit = takesLimit(selectedDebt) ? limitOn(selectedDebt, draft.date || asOf) : null;
    const moves = draft.debtEffect === "draw" || draft.debtEffect === "repay" || draft.debtEffect === "charge" || draft.debtEffect === "writeoff";
    const room =
      limit !== null && moves
        ? {
            limit,
            leftBefore: limit - usedOn(selectedDebt, base, draft.date || asOf),
            leftAfter:
              limit -
              usedAfterOne(selectedDebt, base, {
                date: draft.date || asOf,
                effect: draft.debtEffect as "draw" | "repay" | "charge" | "writeoff",
                amount: draft.debtEffect === "repay" ? (check.repaymentSplit?.principal ?? amount) : amount,
                charges: draft.debtEffect === "draw" ? (draft.charges ?? 0) : 0,
              }),
          }
        : null;
    return {
      name: selectedDebt.name,
      owed: selectedDebt.kind === "payable",
      room,
      before,
      after: before + change,
      /** What of a payment is interest, which counts as spending and not against the balance. */
      interest: draft.debtEffect === "repay" ? (check.repaymentSplit?.interest ?? 0) : 0,
      /** The payment as it would be with the stated interest on top, when that is the likelier reading. */
      onTop: draft.debtEffect === "repay" && !check.feesPaid ? interestOnTop(amount, before, draft.interest) : null,
      /** The lender's fees still inside what is owed, which a payment clears first. */
      fees: draft.debtEffect === "repay" ? unpaidCharges(base, selectedDebt.id, draft.date || asOf) : 0,
      bill: billLine(),
    };

    /*
     * On a line with a billing day, which bill this is on: a borrowing or a
     * charge goes on the bill that closes next, a payment goes against the
     * bill already closed (owner, 27 September 2026: "make it work thru out
     * the system like make sure it work ai, add").
     */
    function billLine(): string | null {
      const billing = selectedDebt?.billingDay;
      if (!selectedDebt || billing === undefined || billing < 1 || billing > 31) return null;
      if (draft.debtEffect === "draw" || draft.debtEffect === "charge") {
        return `Goes on the bill that closes ${formatMedium(billClosingFor(draft.date || asOf, billing))}.`;
      }
      if (draft.debtEffect !== "repay") return null;
      const bill = debtDue(positionOf(selectedDebt, base, asOf), base, asOf).bill;
      if (!bill || bill.billed <= 0 || !bill.last) return null;
      const paid = check.repaymentSplit?.principal ?? amount;
      return `The bill that closed ${formatMedium(bill.last)} has ${formatMoney(bill.billed)} left to pay. ${
        paid >= bill.billed ? "This pays it." : `${formatMoney(bill.billed - paid)} of it is still left after this.`
      }`;
    }
  })();

  /**
   * A spending row that names a debt, turned into the debt movement it is.
   *
   * The amount carries the fee with it, since a debt row has no fee field and
   * all of it left the wallet. What was written in the description moves to
   * the notes. A row being corrected keeps its id, so saving changes that row
   * rather than adding one: this is how the Maya Credit bills filed as
   * spending are put right, one at a time, from the Database.
   */
  const bookAsDebt = (): void => {
    if (!namedDebt) return;
    const owed = namedDebt.kind === "payable";
    setDraft((d) => ({
      ...emptyDraft(d.date),
      id: d.id,
      flow: "Debt",
      debtId: namedDebt.id,
      debtEffect: owed ? "repay" : "lend",
      fromWallet: d.fromWallet || namedDebt.wallet,
      amount: d.amount === null ? null : d.amount + d.fee,
      notes: [d.description, d.notes].filter((x) => x.trim()).join(". "),
    }));
    setSuggested(new Set());
    setSubmitted(false);
  };

  /** One tap on something due: into the form, asking first when that would replace typing. */
  const fillFrom = async (chip: DueChip): Promise<void> => {
    if (chip.inForm(draft)) return;
    if (!isBlankDraft(draft)) {
      const ok = await confirm({
        title: `Put ${chip.name} in the form?`,
        body: "What is in the form now is replaced. Nothing has been saved yet, so nothing else changes.",
        confirmLabel: "Replace it",
        tone: "normal",
      });
      if (!ok) return;
    }
    applyDraft(chip.fill());
  };

  /** When the last save went through, so a second press of the same button is not a second entry. */
  const lastPress = useRef(0);

  useReportScreen(
    () => ({
      screen: "Add",
      lines: [
        editing ? `Editing saved record #${String(editingNumber).padStart(4, "0")}.` : "Adding a new entry.",
        draft.flow
          ? `The form holds: ${draft.flow}${draft.item ? `, ${draft.item}` : ""}${
              draft.amount !== null ? `, ${formatMoney(draft.amount + draft.fee)}` : ", no amount yet"
            }${draft.fromWallet ? `, from ${draft.fromWallet}` : ""}${draft.toWallet ? `, into ${draft.toWallet}` : ""}, dated ${draft.date}.`
          : "",
        ...(showWarnings ? check.warnings.map((w) => `The form warns: ${w.message}`) : []),
        impact
          ? `Effect on the budget: ${MONTH_NAMES[impact.month - 1]} ${impact.track === "billsSubs" ? "bills and subscriptions" : "spending"} goes from ${formatMoney(
              impact.budget - impact.spentBefore,
            )} left to ${formatMoney(impact.leftAfter)}${impact.budget === 0 ? ", with no budget set" : ""}.`
          : "",
        chips.length > 0 ? `Due now: ${chips.map((c) => `${c.name} ${formatMoney(c.amount)} (${c.why})`).join(", ")}.` : "",
      ],
    }),
    [draft, check, impact, chips, editing, showWarnings, editingNumber],
  );

  /** Every check on the form, once, each with the one thing to do about it. */
  const checks: { key: string; text: string; action?: React.ReactNode }[] = [];
  if (showWarnings) {
    for (const w of check.warnings) {
      if (check.debtPayment && w.field === "item") continue;
      // Said below with their own buttons.
      if (coverHere && w.field === "date" && w.message === insideCoverWords(coverHere, (draft.amount ?? 0) + draft.fee)) continue;
      if (savedInside.length > 0 && w.field === "amount" && w.message.startsWith("Already saved from")) continue;
      checks.push({ key: w.message, text: w.message });
    }
  }
  if (showWarnings && coverHere) {
    const total = (draft.amount ?? 0) + draft.fee;
    const name = coverHere.item || "that entry";
    checks.push({
      key: "inside-cover",
      text:
        takeOut === coverHere.id
          ? `${formatMoney(total)} will be taken out of ${name} (#${String(coverHere.recordNumber).padStart(4, "0")}) when you save, so it is counted once: ${name} becomes ${formatMoney(Math.max(0, coverHere.amount - total))}.`
          : sameWallet
            ? insideCoverWords(coverHere, total)
            : `${insideCoverWords(coverHere, total)} ${name} was paid from ${coverHere.fromWallet || "no wallet"} and this is from ${draft.fromWallet || "no wallet yet"}, so it stays a separate entry.`,
      action: sameWallet ? (
        <>
          {" "}
          <button type="button" className="t-caption fms-linkbtn" onClick={() => setTakeOut(takeOut === coverHere.id ? null : coverHere.id)}>
            {takeOut === coverHere.id ? "Keep it separate" : `Take it out of ${name}`}
          </button>
        </>
      ) : null,
    });
  }
  if (showWarnings && savedInside.length > 0) {
    checks.push({
      key: "saved-inside",
      text: savedInsideWords(savedInside, (draft.amount ?? 0) + draft.fee, draft.fromWallet),
      action: (draft.amount ?? 0) > savedInsideSum ? (
        <>
          {" "}
          <button type="button" className="t-caption fms-linkbtn" onClick={() => set("amount", Math.max(0, (draft.amount ?? 0) - savedInsideSum))}>
            Take {formatMoney(savedInsideSum)} off
          </button>
        </>
      ) : undefined,
    });
  }
  if (check.debtPayment) {
    checks.push({
      key: "debt-named",
      text: check.warnings.find((w) => w.field === "item")?.message ?? `${check.debtPayment.name} is a debt, not spending.`,
      action: (
        <>
          {" "}
          <button type="button" className="t-caption fms-linkbtn" onClick={bookAsDebt}>
            {namedDebt?.kind === "receivable" ? "Book it as lending" : "Book it as a repayment"}
          </button>
        </>
      ),
    });
  }
  if (dupe) {
    const number = `#${String(dupe.row.recordNumber).padStart(4, "0")}`;
    checks.push({
      key: "dupe",
      text: `${duplicateHeadline(dupe)} ${dupe.evidence.map((e) => e.replace(/\.+$/, "")).join("; ")}. Save anyway if it is a second, separate one.`,
      ...(onShowRows
        ? {
            action: (
              <>
                {" "}
                <button type="button" className="t-caption fms-linkbtn" onClick={() => onShowRows(number)}>
                  Open {number}
                </button>
              </>
            ),
          }
        : {}),
    });
  }
  if (borrowing && (draft.charges ?? 0) > 0 && draft.amount !== null) {
    checks.push({
      key: "charges",
      text: `Saved as one borrowing in two linked rows: ${formatMoney(draft.amount)} received, and ${formatMoney(draft.charges ?? 0)} of fees added to what you owe, which counts as spending today.`,
    });
  }
  // Not while the interest typed is the fees already owed: the split it describes is the mistake.
  if (check.repaymentSplit && check.repaymentSplit.interest > 0 && check.repaymentSplit.principal > 0) {
    const clears = debtAfter !== null && debtAfter.after === 0;
    checks.push({
      key: "split",
      text: clears
        ? `Pays off ${debtAfter?.name ?? "the debt"}: ${formatMoney(check.repaymentSplit.principal)} clears what you owe, and the other ${formatMoney(check.repaymentSplit.interest)} is interest, which counts as spending.`
        : `Saved as one payment in two linked rows: ${formatMoney(check.repaymentSplit.principal)} off what you owe, and ${formatMoney(check.repaymentSplit.interest)} interest, which counts as spending.`,
    });
  }
  /**
   * What is owed on the line a payment is typed against, in its two parts:
   * what was borrowed, and the interest and fees the lender already added.
   * Null for anything else, and for a line with no interest or fees in it.
   */
  /** A fee that is the lender's interest and fees already owed (`feeWasOwed`). */
  const feeOwed = paying ? feeWasOwed(draft, transactions) : null;
  const owedSplit =
    // With only interest and fees left there are no two parts to type: the payment is the amount.
    debtAfter && draft.debtEffect === "repay" && debtAfter.fees > 0 && debtAfter.before > debtAfter.fees
      ? { owed: debtAfter.before, fees: debtAfter.fees, borrowed: debtAfter.before - debtAfter.fees }
      : null;

  /*
   * What was borrowed as the amount and the interest and fees as interest:
   * the owner's way of saying one payment (`withFeesPaid`). Said back as one
   * payment, with what it clears (27 September 2026: "that should be 4000
   * only in the amount and the interest is 302.06").
   */
  if (check.feesPaid && debtAfter) {
    const paid = check.feesPaid;
    checks.push({
      key: "fees-paid",
      text: `One payment of ${formatMoney(paid.total)}: ${formatMoney(paid.total - paid.fees)} off what you borrowed and ${formatMoney(paid.fees)} of the interest and fees ${
        selectedDebt?.counterparty || debtAfter.name
      } already added, counted once. ${debtAfter.after <= 0 ? `${debtAfter.name} is cleared.` : `${formatMoney(debtAfter.after)} still owed after it.`}`,
    });
  }
  /*
   * The lender's interest and fees typed in Fee: the amount and the fee make
   * up exactly what was owed (owner, 2 December 2026, a whole Maya Credit
   * balance typed as a round amount and the rest as Fee, which left the rest
   * looking owed: "look why theres owe but I allready paid"). Said with the
   * fix, never made for them (`feeWasOwed`).
   */
  /** How to type a payment on a line with fees in it: under the box on a phone, with the checks on a computer. */
  const owedSplitWords = owedSplit
    ? `${selectedDebt?.counterparty || selectedDebt?.name || "The lender"} added ${formatMoney(owedSplit.fees)} when you borrowed. Put it here, and what you borrowed (${formatMoney(owedSplit.borrowed)}) as the amount: one payment of ${formatMoney(owedSplit.owed)}.`
    : "";
  if (pc && owedSplit && !check.feesPaid && !feeOwed && !(draft.interest === owedSplit.fees && draft.amount === owedSplit.borrowed)) {
    checks.push({
      key: "owed-split",
      text: owedSplitWords.replace("Put it here,", "Put it in Interest and fees,"),
      action: (
        <>
          {" "}
          <button
            type="button"
            className="t-caption fms-linkbtn"
            onClick={() => setDraft((d) => ({ ...d, amount: owedSplit.borrowed, interest: owedSplit.fees }))}
          >
            Fill in {formatMoney(owedSplit.borrowed)} + {formatMoney(owedSplit.fees)}
          </button>
        </>
      ),
    });
  }
  /*
   * Cash taken out with the machine's fee inside the figure: a machine gives
   * whole hundreds, so PHP 1,018.00 is PHP 1,000.00 of cash and PHP 18.00 of
   * fee. One tap splits it (4 October 2026: four September withdrawals were
   * saved whole).
   */
  const cashSplit = (() => {
    if (draft.flow !== "Transfer" || draft.fee || draft.amount === null) return null;
    const cashName = cashWallet(reference.wallets);
    const withdrawing = draft.status === "Withdrawn" || (cashName !== "" && draft.toWallet === cashName && !/\bcash\b/i.test(draft.fromWallet));
    return withdrawing ? cashAndFee(draft.amount) : null;
  })();
  const cashSplitWords = `A machine gives whole hundreds: ${formatMoney(draft.amount ?? 0)} is likely cash and a fee.`;
  const splitCash = (): void => {
    if (cashSplit) setDraft((d) => ({ ...d, amount: cashSplit.cash, fee: cashSplit.fee }));
  };
  if (pc && cashSplit) {
    checks.push({
      key: "cash-split",
      text: cashSplitWords,
      action: (
        <>
          {" "}
          <button type="button" className="t-caption fms-linkbtn" onClick={splitCash}>
            Split: {formatMoney(cashSplit.cash)} cash + {formatMoney(cashSplit.fee)} fee
          </button>
        </>
      ),
    });
  }
  if (feeOwed && debtAfter) {
    const lender = selectedDebt?.counterparty || debtAfter.name;
    checks.push({
      key: "fee-owed",
      text: `${formatMoney(draft.amount ?? 0)} and the ${formatMoney(feeOwed.fee)} fee make up exactly the ${formatMoney(feeOwed.total)} you owed. A fee is the charge for sending it, so as typed ${formatMoney(feeOwed.fee)} stays owed on ${debtAfter.name} and counts as spending again. If it is ${lender}'s interest and fees, it is part of the payment, and ${debtAfter.name} is paid off.`,
      action: (
        <>
          {" "}
          <button type="button" className="t-caption fms-linkbtn" onClick={() => setDraft((d) => withFeeCounted(d, feeOwed))}>
            Count it in the payment
          </button>
        </>
      ),
    });
  }
  if (debtAfter?.onTop) {
    const total = debtAfter.onTop;
    checks.push({
      key: "on-top",
      text: `${formatMoney(draft.amount ?? 0)} is everything owed, so with ${formatMoney(draft.interest ?? 0)} of it interest, ${formatMoney(draft.interest ?? 0)} stays owed. If the interest was on top, you paid ${formatMoney(total)}.`,
      action: (
        <>
          {" "}
          <button type="button" className="t-caption fms-linkbtn" onClick={() => set("amount", total)}>
            Make it {formatMoney(total)}
          </button>
        </>
      ),
    });
  }

  const save = async (): Promise<void> => {
    setSubmitted(true);
    if (!check.ok) return;

    // One entry per press: a double tap on a slow phone saved the row twice.
    const pressed = Date.now();
    if (pressed - lastPress.current < 1500) return;
    lastPress.current = pressed;

    /**
     * Extra zeros are asked about once, before they move every total.
     * See `domain/unusual.ts`: a real windfall saves with one more tap.
     */
    if (check.unusual) {
      const total = (draft.amount ?? 0) + draft.fee;
      const ok = await confirm({
        title: `Save ${formatMoney(total)}?`,
        body: `That is ${check.unusual.times.toLocaleString("en-US")} times the largest entry of its kind so far (${formatMoney(check.unusual.largest)}). If a zero slipped in, go back and edit the amount first.`,
        confirmLabel: `Save ${formatMoney(total)}`,
        tone: "normal",
      });
      if (!ok) {
        lastPress.current = 0;
        return;
      }
    }

    /**
     * An edit is an edit however the row got here.
     *
     * This used to key on the `editing` prop alone, which is only set by the
     * Database screen. A row loaded from the chat carries its id in the draft
     * and would have been saved as a brand new entry with a new record
     * number, quietly duplicating it. The id is the fact; the prop is one way
     * of arriving at it.
     */
    /** What the Status box showed is what is saved (see `effectiveStatus`). */
    // A payment typed as what was borrowed plus the interest and fees already owed is saved as the one payment it is (`withFeesPaid`).
    const final: Draft = withFeesPaid(effectiveStatus && !effective.status ? { ...effective, status: effectiveStatus as Draft["status"] } : effective, transactions);
    // Someone new is saved in the same tap, before the row that names them.
    if (provisional && onAddDebt) onAddDebt(provisional);

    const target = (draft.id ? transactions.find((t) => t.id === draft.id) : undefined) ?? editing;

    if (target) {
      /**
       * Same id, same record number. An edit is the entry corrected, not a
       * new one, and reissuing either would break every reference to it.
       */
      const rows = draftToTransactions(final, target.recordNumber, target.id, check.repaymentSplit);
      /*
       * Saved with nothing changed: no write and no line in Activity, which
       * otherwise said "Changed #0123" for a row nobody changed (12 October
       * 2026 audit, C2).
       */
      const unchanged = rows.length === 1 && rows[0] !== undefined && rows[0].id === target.id && changedFields(target, rows[0]).length === 0;
      if (!unchanged) onUpdate(rows);
      /**
       * A split repayment corrected so it no longer covers interest: its old
       * interest row would stay behind, booking interest that the payment no
       * longer includes. It goes to the bin, where it can still be restored.
       */
      const part = partOf(target, transactions);
      if (part && !rows.some((r) => r.id === part.id)) onBin(part.id);
    } else {
      const saved = draftToTransactions(final, nextRecordNumber, `t-${Date.now()}`, check.repaymentSplit);
      onSave(saved);
      if (planMatch && linkOn) onLinkPlan?.(planMatch.plan, saved, planMatch.makesSaving, settles);
      // Paid from the money an entry over several days already counts: taken out of it, so it is counted once.
      const cover = takeOut && coverHere?.id === takeOut && sameWallet ? transactions.find((t) => t.id === takeOut) : undefined;
      const spent = saved.reduce((a, t) => a + t.total, 0);
      if (cover && cover.amount > spent) onUpdate([{ ...cover, amount: cover.amount - spent, total: cover.amount - spent + cover.fee }]);
    }
    setTakeOut(null);
    setLinkChoice(null);
    setSettleChoice(null);

    // The card that supplied this row can now say it was saved, and as which number.
    onSaved({ draft: final, at: Date.now(), recordNumber: target ? target.recordNumber : nextRecordNumber, ...(fromCard.current ? { cardId: fromCard.current } : {}) });
    fromCard.current = null;
    forgetDraft();
    setNewPerson(null);
    setPersonKind(null);
    setDraft({ ...emptyDraft(draft.date), flow: "Spending" });
    setSuggested(new Set());
    setSubmitted(false);
  };

  const cancelEdit = (): void => {
    fromCard.current = null;
    onCancelEdit();
    setDraft({ ...emptyDraft(draft.date), flow: "Spending" });
    setSuggested(new Set());
    setSubmitted(false);
  };

  /**
   * Clearing asks first when there is something to lose.
   *
   * The workbook's ClearForm asked "Do you want to clear the form?" every
   * time. Clear here threw a half-typed entry away on one tap, beside the
   * Save button, which is exactly where a thumb slips. An empty form clears
   * without a question, because there is nothing to protect.
   */
  const clearForm = async (): Promise<void> => {
    if (!isBlankDraft(draft)) {
      const ok = await confirm({
        title: "Clear the form?",
        body: "What you have typed is removed. Nothing has been saved yet, so nothing else changes.",
        confirmLabel: "Clear the form",
        tone: "danger",
      });
      if (!ok) return;
    }
    // Cleared by hand: what is typed next is not the card's, so its save is not told to the card.
    fromCard.current = null;
    setDraft({ ...emptyDraft(draft.date), flow: "Spending" });
    setSuggested(new Set());
    setSubmitted(false);
  };

  /**
   * Changing the type keeps what you typed that still means the same thing.
   *
   * It emptied the whole form, so typing an amount and then noticing it was a
   * Transfer, not Spending, threw the amount away. The date, the amount, and a
   * description or notes you wrote yourself carry over when the new type has
   * those fields. Wallets, items and categories do not: they belong to the
   * type being left, and carrying them would file money under the wrong one.
   */
  const switchFlow = (flow: Flow, side?: BehalfSide): void => {
    if (flow === draft.flow && Boolean(side) === Boolean(draft.behalf)) return;
    setNewPerson(null);
    setPersonKind(null);

    /**
     * What the entry was, before the type changed under it.
     *
     * ── Why this is kept ────────────────────────────────────────────────
     *
     * Changing the type empties the form: the fields a Transfer needs are not
     * the fields Spending needs, so both wallets, the category, the item, the
     * fee and the status all go. That is right, and it is also unrecoverable,
     * and these four buttons sit in a row where the one you want is next to
     * the one you do not. The owner filled in a transfer, tapped Spending by
     * accident, and lost the lot with nothing on screen offering it back.
     *
     * Both halves are remembered: what it was, and what it became. The offer
     * appears only while the form still matches what the switch produced, so
     * undoing can never throw away something typed afterwards. Start typing
     * and the offer goes, because by then it would cost more than it returns.
     */
    const was = draft;
    /*
     * The wallet the money left, or landed in, is the same wallet whatever
     * the type: money out of Maya is out of Maya as Spending or as a
     * Transfer. Switching a card's Spending to Transfer emptied From, and
     * the owner's edit "didn't change" (15 November 2026). Kept between
     * Spending and Transfer (out of), and Revenue and Transfer (into);
     * never to or from a debt, whose wallet means which side it is on.
     */
    const outOf = (f: Flow | ""): boolean => f === "Spending" || f === "Transfer";
    const into = (f: Flow | ""): boolean => f === "Revenue" || f === "Transfer";
    const plain = !side && !draft.behalf;
    const now: Draft = {
      ...emptyDraft(draft.date),
      flow,
      ...(side ? { behalf: side } : {}),
      ...(plain && outOf(draft.flow) && outOf(flow) && draft.fromWallet ? { fromWallet: draft.fromWallet } : {}),
      ...(plain && into(draft.flow) && into(flow) && draft.toWallet ? { toWallet: draft.toWallet } : {}),
      amount: draft.amount,
      // On behalf shows a description too, though its flow is Debt: turning a saved entry into one lost what it was for (30 December 2026).
      description:
        (needs(flow, "description") || Boolean(side)) && !suggested.has("description") ? draft.description : "",
      notes: needs(flow, "notes") ? draft.notes : "",
    };

    // Offered only when the switch threw something away: an empty form has nothing to give back.
    const lost =
      [was.fromWallet, was.toWallet, was.category, was.item, was.status, was.debtId ?? ""].some((v) => v.trim() !== "") ||
      was.fee > 0 ||
      was.debtEffect !== undefined ||
      (was.interest ?? null) !== null ||
      (was.charges ?? null) !== null;
    setUndoSwitch(lost ? { was, now } : null);
    setDraft(now);
    setSuggested((s) => (s.has("amount") ? new Set(["amount"]) : new Set()));
    setCategoryHint(null);
    setSubmitted(false);
  };

  /** Put the entry back as it was before the type changed. */
  const undoFlow = (): void => {
    if (!undoSwitch) return;
    setDraft(undoSwitch.was);
    setUndoSwitch(null);
    setSubmitted(false);
  };

  const tone = FLOWS.find((f) => f.id === draft.flow)?.tone;
  const connection = sync ? connectionWords(sync) : null;

  // Which fields are on the form, so two that belong together can share a line on a wide one.
  /*
   * A debt shows the one wallet its effect moves money through, and none until
   * an effect is picked: both lists at once, before anything was chosen, was
   * the most crowded the form ever got.
   */
  const showFrom = draft.flow === "Debt" ? debtSide === "out" : needs(draft.flow, "fromWallet");
  const showTo = draft.flow === "Debt" ? debtSide === "in" : needs(draft.flow, "toWallet");
  /** Description shares a line with the one wallet field: Paid from, From, or Received into. */
  const pairsDescription = !draft.behalf && (draft.flow === "Spending" || draft.flow === "Transfer" ? showFrom : draft.flow === "Revenue" ? showTo && !showFrom : false);
  const showCategory = needs(draft.flow, "category") && categories.length > 1;
  const showItem = needs(draft.flow, "item");
  const showFee = needs(draft.flow, "fee");
  // The total only says something when there is a fee in it.
  const showTotal = showFee && draft.fee > 0;
  const showStatus = needs(draft.flow, "status");
  // A transfer's fee sits beside its amount; a spending fee is rare, so it waits in the fold.
  const feeInDetails = showFee && draft.flow !== "Transfer";
  const hasMore = showStatus || needs(draft.flow, "notes") || feeInDetails;
  const showDescription = needs(draft.flow, "description") || Boolean(draft.behalf);
  // On a computer notes alone are one field, shown as one: a fold holding a single box is a press for nothing.
  const folds = pc ? showStatus || feeInDetails : hasMore;
  const plainNotes = pc && !folds && needs(draft.flow, "notes");
  /** "It is mine", asked beside the wallet on a computer and under it on a phone. */
  const asksWhose = draft.flow === "Revenue" && Boolean(onAddDebt);
  /** The fields that can share a line on a computer, in the order they are answered. */
  const sharing = (
    [
      ["who", Boolean(draft.behalf)],
      ["counts", Boolean(draft.behalf) && draft.debtEffect === "writeoff"],
      ["amount", draft.flow === "Debt" || draft.flow === "Transfer"],
      ["charges", borrowing],
      ["interest", paying],
      ["fee", sendsMoney || draft.flow === "Transfer"],
      ["category", showCategory],
      ["item", showItem],
      ["from", showFrom],
      ["to", showTo && draft.flow !== "Opening" && !sentOut],
      ["whose", asksWhose],
      ["description", showDescription],
      ["date", true],
      ["covers", draft.flow === "Spending"],
      ["more", folds],
      ["notes", plainNotes],
    ] as const
  )
    .filter(([, shown]) => shown)
    .map(([field]) => field);
  const lines = formLines(sharing, ["date", "covers", "more"], draft.behalf ? "first" : "last");
  /** What sits beside the day's buttons gives them the larger part of a narrow line. */
  const byDay = lines.beside("date");
  /** Half a line: by the two arrangements above on a computer, and as it was on a phone or a tablet. */
  const share = (field: (typeof sharing)[number], elsewhere?: boolean): Place =>
    pc
      ? { half: lines.roomy.has(field), close: lines.close.has(field), part: field === "date" ? "day" : field === byDay ? "byday" : undefined }
      : { half: elsewhere };
  // A problem inside the fold opens it: an error nobody can see cannot be fixed.
  const detailsOpen = moreOpen || (feeInDetails && Boolean(errorFor("fee")));
  const moreSummary = [
    showStatus ? effectiveStatus || "no status" : "",
    feeInDetails ? (draft.fee > 0 ? `fee ${formatMoney(draft.fee)}` : "no fee") : "",
    needs(draft.flow, "notes") ? (draft.notes.trim() ? "has notes" : "no notes") : "",
  ]
    .filter(Boolean)
    .join(" · ");
  /** The button says what it will do: the amount for a new entry, the count of changes for a correction. */
  const saveLabel = editing
    ? changes.length === 0
      ? "Save"
      : `Save ${changes.length} ${changes.length === 1 ? "change" : "changes"}`
    : draft.amount !== null && draft.amount > 0
      ? // What leaves the wallet, as it is saved: a payment with fees already owed is one payment (19 October 2026 audit, "Save ₱4,000.00" for ₱4,302.06).
        (() => {
          const saved = withFeesPaid(draft, transactions);
          return `Save ${formatMoney((saved.amount ?? draft.amount) + saved.fee)}`;
        })()
      : "Save";

  /** A transfer reads from, to, then what it was for on a computer, so the two accounts share a line. On behalf the wallet comes first the same way. */
  const accountsFirst = pc && (draft.flow === "Transfer" || Boolean(draft.behalf));
  const descriptionField = showDescription && (
    <Field
      label="Description"
      /*
       * Beside the wallet on a wide form: one line each, they left
       * the Add screen taller than a 1080px screen with the AI off
       * (owner, 15 December 2026: "it also scrolls").
       */
      {...share("description", pairsDescription)}
      aside={
        descriptionIdea && !draft.description ? (
          <button
            type="button"
            className="t-micro fms-linkbtn fms-truncate"
            onClick={() => set("description", descriptionIdea)}
          >
            Use "{descriptionIdea}"
          </button>
        ) : undefined
      }
    >
      <div className={suggested.has("description") ? "fms-suggested" : undefined}>
        <TextInput
          value={draft.description}
          onChange={(v) => {
            unmark("description");
            set("description", v);
          }}
          placeholder={descriptionIdea || "What was it for?"}
          ariaLabel="Description"
          maxLength={160}
          onKeyDown={(e) => {
            // Tab takes the idea in the empty field; a second Tab moves on as usual.
            if (e.key === "Tab" && !e.shiftKey && !draft.description && descriptionIdea) {
              e.preventDefault();
              set("description", descriptionIdea);
            }
          }}
        />
      </div>
    </Field>
  );

  /**
   * "Am I moving this or sending it away", because it is the answer that
   * changes what the entry means: a line of its own before the accounts on a
   * computer, and inside To on a phone.
   */
  const whereChoice = (
    <div className={onAddDebt ? "fms-choicerow fms-choicerow--3" : "fms-choicerow"} role="radiogroup" aria-label="Where the money goes">
      {[
        { out: false, label: "To my own account" },
        { out: true, label: "To someone else" },
      ].map((option) => (
        <button
          key={option.label}
          type="button"
          role="radio"
          aria-checked={sentOut === option.out}
          className={sentOut === option.out ? "fms-choice t-body-strong" : "fms-choice t-body"}
          onClick={() => setDraft((d) => ({ ...d, sentOut: option.out, toWallet: "" }))}
        >
          {option.label}
        </button>
      ))}
      {onAddDebt && (
        <button type="button" role="radio" aria-checked={false} className="fms-choice t-body" onClick={() => passThrough("lend")}>
          On someone's behalf
        </button>
      )}
    </div>
  );
  /** What the transfer counts as, worked out from that answer. */
  const whereMeans = sentOut
    ? "It leaves your accounts, so the whole amount is spending."
    : draft.fee > 0
      ? "Still your money, in another pocket. Only the fee is spending."
      : "Still your money, in another pocket. Nothing here is spending.";
  const whoseChoice = (
    <div className="fms-choicerow" role="radiogroup" aria-label="Whose money it is">
      <button type="button" role="radio" aria-checked={true} className="fms-choice t-body-strong">
        It is mine
      </button>
      <button type="button" role="radio" aria-checked={false} className="fms-choice t-body" onClick={() => passThrough("draw")}>
        On someone's behalf
      </button>
    </div>
  );

  /**
   * The row being edited is what paid a plan. Beside the form on a computer,
   * where it takes no field's room, and over Save on a phone.
   */
  const planNote = paysAPlan && (
    <Alert status="info" title={`The ${isSave(paysAPlan.plan) ? "money moved" : "payment"} for the "${paysAPlan.plan.title}" plan`}>
      {`${isSave(paysAPlan.plan) ? "Moved" : "Paid"} so far: ${formatMoney(paysAPlan.paid)} of ${formatMoney(paysAPlan.plan.amount)}. A new amount changes that. ${
        isSave(paysAPlan.plan)
          ? `Sent into another account than ${paysAPlan.plan.into}, or moved to the bin, it no longer counts and the plan opens again.`
          : paysDebt(paysAPlan.plan)
            ? "Made anything but a repayment on its loan, or moved to the bin, it no longer counts and the plan opens again."
            : "Moved to the bin, the plan opens again."
      } To stop counting it as it is, unlink it on the plan's sheet.`}
    </Alert>
  );

  /** This entry could be what an open plan is for: counted as its payment or not, and closed by it or not. */
  const planLink = planMatch && (
    <div className="fms-addplanlink">
      <PlanAnswer
        name={`${planMatch.plan.into || planMatch.makesSaving ? "Does" : "Pays"} the "${planMatch.plan.title}" plan`}
        label={`Count it as the "${planMatch.plan.title}" plan's payment`}
        checked={linkOn}
        onChange={(on) => setLinkChoice({ planId: planMatch.plan.id, on })}
        words={
          linkOn
            ? planMatch.plan.into || planMatch.makesSaving
              ? `${planMatch.makesSaving ? `It was saved as a plan to spend; its words say ${planMatch.makesSaving}, so counting this makes it a plan to save into it. ` : ""}${formatMoney(planMatch.left)} is left to move into ${planMatch.plan.into || planMatch.makesSaving}, ${byWhen(planMatch.plan)}. Saved, ${(draft.amount ?? 0) >= planMatch.left ? "the plan is marked done" : `${formatMoney(planMatch.left - (draft.amount ?? 0))} of it is still to move`}${planMatch.plan.setAside ? ", and safe to spend stops holding this money back" : ""}.`
              : (() => {
                  // A repayment counts with its interest, never a fee; spending with its fee (P12).
                  const counts = draft.flow === "Debt" ? (draft.amount ?? 0) + (draft.interest ?? 0) : (draft.amount ?? 0) + draft.fee;
                  return `${formatMoney(planMatch.left)} is left of it, ${byWhen(planMatch.plan)}. Saved, ${counts >= planMatch.left ? "the plan is marked paid" : settles ? `the plan is marked paid, ${formatMoney(planMatch.left - counts)} less than planned` : `${formatMoney(planMatch.left - counts)} of it is still to pay`}${planMatch.plan.setAside && !planMatch.plan.goalId ? (counts >= planMatch.left || settles ? ", and safe to spend stops setting its money aside" : ", and that part stays set aside") : ""}.${counts > planMatch.left ? ` It is ${formatMoney(counts - planMatch.left)} more than was left, so the extra counts as spending on the day, not the plan's.` : ""}`;
                })()
            : `Off: saved as an entry only. The plan stays open${planMatch.plan.setAside && !planMatch.plan.goalId ? " and its money stays set aside" : ""}.`
        }
      />
      {planShort > 0 && (
        <PlanAnswer
          name="Paid in full"
          label="Paid in full: close the plan as paid"
          checked={settles}
          onChange={(on) => setSettleChoice({ planId: planMatch.plan.id, on })}
          words={settles ? `On: this payment completes the plan. It closes as paid, ${formatMoney(planShort)} below the planned amount.` : `Off: ${formatMoney(planShort)} remains to be paid, and the plan stays open.`}
        />
      )}
      {/* What the plan already knows, one tap away when the form has it blank. */}
      {linkOn && ((!draft.item && planMatch.plan.item) || (!draft.fromWallet && planMatch.plan.wallet && reference.wallets.concat(reference.savings).includes(planMatch.plan.wallet))) && (
        <button
          type="button"
          className="t-micro fms-linkbtn"
          onClick={() =>
            setDraft((d) => ({
              ...d,
              ...(!d.item && planMatch.plan.item
                ? { item: planMatch.plan.item, category: reference.bills.includes(planMatch.plan.item) ? "Bills" : reference.subscriptions.includes(planMatch.plan.item) ? "Subscriptions" : "Spending" }
                : {}),
              ...(!d.fromWallet && planMatch.plan.wallet && reference.wallets.concat(reference.savings).includes(planMatch.plan.wallet) ? { fromWallet: planMatch.plan.wallet } : {}),
            }))
          }
        >
          Fill in from the plan: {[!draft.item ? planMatch.plan.item : "", !draft.fromWallet ? planMatch.plan.wallet && `from ${planMatch.plan.wallet}` : ""].filter(Boolean).join(", ")}
        </button>
      )}
    </div>
  );

  const notesField = (place: Place = {}): React.ReactNode => (
    <Field label="Notes" {...place}>
      <TextInput
        value={draft.notes}
        onChange={(v) => set("notes", v)}
        placeholder="Anything worth remembering"
        ariaLabel="Notes"
        maxLength={500}
      />
    </Field>
  );

  /*
   * An edit says what it changes before it is saved, and what to look at
   * before saving is one quiet list.
   *
   * Each check was a box of its own, and a repayment against a line already
   * paid off showed three, one of them "Principal ₱0.00 · Interest
   * ₱8,950.00", which only restated the first. The list keeps every check,
   * says each once, and puts its action beside it.
   *
   * Under the fields on a phone. On a computer both are at the top of the
   * panel beside the form, with the rest of what the entry does: under the
   * fields they pushed Save, or the fields, off a form that is one screen.
   */
  const changeList = editing && (
    <div className={changes.length > 0 ? "fms-notebox fms-changes" : "fms-changes"} role="status" aria-live="polite">
      <span className={changes.length > 0 ? "t-body-strong" : "t-caption"} style={{ color: changes.length > 0 ? "var(--ink)" : "var(--ink-2)" }}>
        {changes.length === 0
          ? editMoves
            ? `Saving #${String(editingNumber).padStart(4, "0")} as it is puts its saved total right.`
            : `Nothing changed yet. Change what is wrong in #${String(editingNumber).padStart(4, "0")}, then save.`
          : `${changes.length} ${changes.length === 1 ? "change" : "changes"} to #${String(editingNumber).padStart(4, "0")}`}
      </span>
      {changes.length > 0 && (
        <ul>
          {changes.map((c) => (
            <li key={c.field} className="t-caption">
              <span className="fms-changes-label">{c.label}</span>
              <span className="fms-changes-before">{changeWords(c.field, c.before)}</span>
              <span aria-hidden className="fms-changes-arrow">→</span>
              <span className="fms-changes-after">{changeWords(c.field, c.after)}</span>
            </li>
          ))}
        </ul>
      )}
      {editEffect && (changes.length > 0 || editMoves) && (
        <p className="t-caption fms-changes-effect">
          <strong>When saved:</strong> {editEffect.words}
          {editEffect.spending.length > 0 ? " The budget's own figures stay as they are." : ""}
        </p>
      )}
    </div>
  );
  /** On a computer a field says its own mistake, so the box is for what no field on the form says. */
  const unsaid = pc ? check.errors.filter((e) => !SAID_BY_FIELD.has(e.field) && !(e.field === "item" && draft.behalf)) : check.errors;
  const checkList = (
    <div className="fms-checks">
      {submitted && unsaid.length > 0 && (
        <Alert status="over" title={`${unsaid.length} thing${unsaid.length === 1 ? "" : "s"} to fix`}>
          {unsaid.map(errorWords).join(" ")}
        </Alert>
      )}
      {checks.length > 0 && (
        <div className="fms-notebox fms-checklist" role="status">
          <span className="t-body-strong fms-notebox-title">
            <Icon name="statusWarn" size={18} />
            Before you save
          </span>
          <ul>
            {checks.map((c) => (
              <li key={c.key} className="t-caption">
                <Figures text={c.text} />
                {c.action}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  /** The days one press away, and the last day of an entry that covers several. */
  const dayChoices = [
    { label: "Today", date: asOf },
    { label: "Yesterday", date: addDays(asOf, -1) },
  ];
  const dayRow = (
    <div className="fms-datechips">
      {dayChoices.map((c) => (
        <button key={c.label} type="button" className="fms-datechip t-body" aria-pressed={draft.date === c.date} onClick={() => set("date", c.date)}>
          {c.label}
        </button>
      ))}
      <input type="date" aria-label="Date" value={draft.date} onChange={(e) => set("date", e.target.value)} className="t-body fms-control fms-datechips-input" />
    </div>
  );
  const spanRow = (
    <div className="fms-datechips" role="radiogroup" aria-label="One day or a date range">
      <button type="button" role="radio" className="fms-datechip t-body" aria-checked={!covering} aria-pressed={!covering} onClick={() => set("coversTo", undefined)}>
        One day
      </button>
      <button
        type="button"
        role="radio"
        className="fms-datechip t-body"
        aria-label="Date range"
        aria-checked={covering}
        aria-pressed={covering}
        onClick={() => set("coversTo", draft.coversTo ?? addDays(draft.date, 2))}
      >
        <span className="fms-datechip-long">Date range</span>
        <span className="fms-datechip-short">Range</span>
      </button>
    </div>
  );
  const spreadWords = "The amount is spread evenly over these days in the reports, the budget and the limits.";
  const rangeEnd = (
    <input
      type="date"
      aria-label="To"
      min={addDays(draft.date, 1)}
      value={draft.coversTo ?? ""}
      onChange={(e) => set("coversTo", e.target.value || undefined)}
      className="t-body fms-control"
    />
  );

  /** What the chosen movement does, in a sentence: under the choices on a phone, in the panel beside the form on a computer. */
  const meaning =
    draft.flow === "Debt" && draft.debtEffect
      ? effectMeaning(draft.debtEffect, debtShape, draft.debtId ? outstandingOf(editing ? transactions.filter((t) => t.id !== editing.id) : transactions, draft.debtId) : undefined)
      : undefined;

  const month = impact ? MONTH_NAMES[impact.month - 1]! : "";
  const say = (key: string, text: string, tone?: "over" | "warn" | "quiet"): React.ReactNode => (
    <p key={key} className={`t-caption fms-afterrow-say${tone ? ` is-${tone}` : ""}`}>
      <Figures text={text} />
    </p>
  );
  const afterRows: React.ReactNode[] = [];
  if (debtAfter) {
    afterRows.push(
      <AfterRow
        key="debt"
        name={`${debtAfter.name}, ${debtAfter.owed ? "owed" : "owed to you"}`}
        note={`now ${formatMoney(debtAfter.before)}`}
        value={debtAfter.after}
        tone={debtAfter.after < 0 ? "var(--over)" : debtAfter.owed ? "var(--flow-debt-text)" : "var(--ink)"}
      >
        {debtAfter.after < 0 && say("below", `Below zero after this: more ${debtAfter.owed ? "paid back than was borrowed" : "collected than was lent"}.`, "over")}
        {/*
          The extra on a payment is interest, said here beside the debt it
          belongs to, as what it is. It is not an overpayment and not a budget
          problem: the owner, 26 September 2026, "only show the over in the
          credit, as its interest".
        */}
        {debtAfter.owed &&
          debtAfter.before > 0 &&
          debtAfter.after === 0 &&
          say("paid", `Paid off${debtAfter.interest > 0 ? `, with ${formatMoney(debtAfter.interest)} of interest on top` : ""}.`)}
        {debtAfter.owed && debtAfter.after > 0 && debtAfter.interest > 0 && say("interest", `${formatMoney(debtAfter.interest)} of this is interest, so it does not come off what you owe.`)}
        {debtAfter.bill && say("bill", debtAfter.bill)}
      </AfterRow>,
    );
    if (debtAfter.room) {
      const { limit, leftBefore, leftAfter } = debtAfter.room;
      afterRows.push(
        <AfterRow
          key="room"
          name="Left to borrow"
          note={`of the ${formatMoney(limit)} limit, now ${formatMoney(Math.max(0, leftBefore))}`}
          value={Math.max(0, leftAfter)}
          tone={leftAfter <= 0 ? "var(--ink-3)" : "var(--ink)"}
        >
          {leftAfter < 0
            ? say("past", `${formatMoney(-leftAfter)} past the limit after this.`, "over")
            : leftAfter === 0 && leftBefore > 0
              ? say("used", "This uses up the limit: nothing more can be borrowed until it is paid down.", "warn")
              : null}
        </AfterRow>,
      );
    }
  }
  if (balance) {
    afterRows.push(
      <AfterRow key="wallet" name={balance.wallet} note={`now ${formatMoney(balance.before)}`} value={balance.after}>
        {balance.dips &&
          balance.after >= 0 &&
          say(
            "dips",
            `Dated ${formatMedium(draft.date)}, it takes ${balance.wallet} to ${formatMoney(balance.dips.after)} at the close of ${formatMedium(balance.dips.day)}. Check the date, or an entry for money that came in before then.`,
            "over",
          )}
      </AfterRow>,
    );
  }
  // The other end of a transfer between your own accounts.
  if (arriving) afterRows.push(<AfterRow key="arriving" name={arriving.wallet} note={`now ${formatMoney(arriving.before)}`} value={arriving.after} />);
  if (impact && draft.flow === "Debt") {
    /*
     * A debt's interest or fees, measured against the month quietly.
     *
     * This was the budget panel as it is for a purchase, so paying off a
     * credit line in a month already over its budget showed the whole overrun
     * in red beside the payment, as if clearing a debt were overspending. The
     * interest does count as spending and is said so, in ordinary ink, with
     * the month's position after it.
     */
    afterRows.push(
      <AfterRow
        key="month"
        name={`${month} spending`}
        note={
          // What the cost is, by what the row does: a write-off is not interest (3 October 2026).
          draft.debtEffect === "writeoff"
            ? "written off, which counts as spending"
            : draft.debtEffect === "charge"
              ? "added to what you owe, and counts as spending"
              : `${
                  draft.debtEffect === "draw"
                    ? "the fees"
                    : // A fee on a payment is the charge for sending it, not interest (2 December 2026: a fee was called interest here).
                      draft.fee > 0
                      ? (check.repaymentSplit?.interest ?? 0) > 0
                        ? "the interest and your transfer fee"
                        : "your transfer fee"
                      : "the interest"
                } in this, which counts as spending`
        }
        value={impact.cost}
        signed
      >
        {impact.budget > 0 &&
          say(
            "budget",
            impact.leftAfter < 0
              ? `The month is ${formatMoney(-impact.leftAfter)} past its ${formatMoney(impact.budget)} budget with it.`
              : `${formatMoney(impact.leftAfter)} of the ${formatMoney(impact.budget)} budget is left after it.`,
          )}
      </AfterRow>,
    );
  } else if (impact) {
    // The same line the chat's entry card says (`limitLine`).
    const limit = limitLine(impact);
    const over = impact.budget > 0 && impact.leftAfter < 0;
    afterRows.push(
      <AfterRow
        key="month"
        name={`${month} ${impact.track === "billsSubs" ? "bills and subscriptions" : "spending"}`}
        note={
          impact.budget <= 0
            ? `no budget for ${month} yet`
            : `${over ? "over" : "left of"} its ${formatMoney(impact.budget)} budget, now ${
                impact.spentBefore > impact.budget ? `${formatMoney(impact.spentBefore - impact.budget)} over` : `${formatMoney(impact.budget - impact.spentBefore)} left`
              }`
        }
        value={impact.budget > 0 ? Math.abs(impact.leftAfter) : undefined}
        tone={over ? "var(--over)" : "var(--ink)"}
        action={
          onOpenBudget && impact.lock.state !== "closed" ? (
            <button type="button" className="t-caption fms-linkbtn" onClick={onOpenBudget}>
              Set a budget
            </button>
          ) : undefined
        }
      >
        {impact.later > 0 && say("later", `The other ${formatMoney(impact.later)} falls in the days after ${month}, and counts there.`)}
        {limit && say("limit", limit.text, limit.over ? "over" : undefined)}
        {impact.kind && impact.limit === null && impact.kindBefore > 0 && say("kind", `${impact.kind} so far in ${month}: ${formatMoney(impact.kindBefore)}`, "quiet")}
        {pc && allocationNote && say("allocation", allocationNote.text, allocationNote.over ? "warn" : undefined)}
        {impact.borrowed &&
          say(
            "borrowed",
            `${formatMoney(impact.borrowed.amount)} of this would be ${
              impact.borrowed.held ? `money held for ${impact.borrowed.from}` : `borrowed money, from ${impact.borrowed.from}`
            }: your own money in ${draft.fromWallet || "that account"} runs out first.`,
            "warn",
          )}
        {impact.paidAlready &&
          say(
            "paid",
            `${draft.item.trim()} was already paid on ${formatMedium(impact.paidAlready.date)}, ${formatMoney(impact.paidAlready.cost)}. Save only if this is a second payment for ${month}.`,
            "warn",
          )}
        {impact.lock.state === "closed" && say("closed", `${month} ${impact.year} is closed. This still counts against its budget as it stood.`, "quiet")}
      </AfterRow>,
    );
  } else if (pc && allocationNote) {
    // Before an amount is typed, what is left of the kind's allocation is still worth knowing.
    afterRows.push(
      <div key="allocation" className="fms-afterrow">
        {say("allocation", allocationNote.text, allocationNote.over ? "warn" : undefined)}
      </div>,
    );
  }

  /** One thing due now: a press puts it in the form. */
  const pickDue = (chip: DueChip): void => {
    setDueOpen(false);
    void fillFrom(chip);
  };
  const dueChip = (chip: DueChip): React.ReactNode => {
    const here = chip.inForm(draft);
    return (
      <button
        key={chip.key}
        type="button"
        className={here ? "fms-duechip is-in-form" : "fms-duechip"}
        aria-pressed={here}
        title={`${chip.name}, ${formatMoney(chip.amount)}. ${here ? "In the form" : chip.why}`}
        onClick={() => pickDue(chip)}
      >
        <span className="t-body-strong fms-truncate fms-duechip-name" style={{ maxWidth: "100%" }}>
          {chip.name}
        </span>
        <span className="t-num-s fms-duechip-amount">{formatMoney(chip.amount)}</span>
        <span className={chip.late && !here ? "t-micro fms-duechip-why is-late" : "t-micro fms-duechip-why"}>{here ? "In the form" : chip.why}</span>
      </button>
    );
  };

  return (
    <div className={showChat ? "fms-entry" : "fms-entry fms-entry--nochat"}>
      {dialog}
      {dueOpen && (
        <Sheet
          title="Due now"
          subtitle={`${chips.length} to pay or collect, ${formatMoney(chips.reduce((sum, c) => sum + c.amount, 0))} in all. One press fills the form, for checking before saving.`}
          dialog={pc}
          onClose={() => setDueOpen(false)}
        >
          <ul className="fms-duelist">
            {chips.map((chip) => (
              <li key={chip.key}>
                <button type="button" className="fms-entryrow" onClick={() => pickDue(chip)}>
                  <span className="fms-entryrow-what">
                    <span className="t-body-strong">{chip.name}</span>
                    <span className={chip.late ? "t-micro fms-duechip-why is-late" : "t-micro fms-duechip-why"}>{chip.inForm(draft) ? "In the form" : chip.why}</span>
                  </span>
                  <Money value={chip.amount} size="s" />
                  <Icon name="chevronRight" size={16} />
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {/* ── Left: the form ─────────────────────────────────────────────── */}
      <section className="fms-panel fms-entryform">
        {/*
          Which entry this is, before anything else.

          Correcting a row from the Database opened the same form with "Correcting
          a saved entry" in small type under a record number, so a correction
          looked like a new entry until Save. It says so at the top now, with the
          row as it was saved, and the list above Save says what will change.
        */}
        <div className="fms-entrytop">
        <div className={editing ? "fms-entryhead is-editing" : "fms-entryhead"}>
          <div className="fms-entryhead-text">
            <span className="t-body-strong">
              {editing ? `Editing #${String(editingNumber).padStart(4, "0")}` : "New entry"}
            </span>
            <span className="t-caption fms-truncate" style={{ color: editing ? "var(--ink-2)" : "var(--ink-3)" }}>
              {editing
                ? `As saved: ${editing.type === "Debt" ? recentTitle(editing, debts) : `${editing.type}, ${editing.item || editing.description || "no item"}`}, ${formatMoney(original ? (original.amount ?? 0) + original.fee : editing.total)}, ${formatMedium(editing.date)}`
                : `Saves as #${String(nextRecordNumber).padStart(4, "0")}`}
            </span>
          </div>
          <div className="fms-entryhead-end">
            {/* Where a save goes, said beside the form (domain/syncState.ts). A computer's title bar says it, always in view. */}
            {connection && !pc && (
              <span className={`t-micro fms-conn fms-conn--${connection.tone}`} role="status">
                {connection.text}
              </span>
            )}
            {editing && (
              <Button size="sm" onClick={cancelEdit}>
                Stop editing
              </Button>
            )}
          </div>
        </div>
        {/* On a computer what is due is one line of chips: under the title on a tall window, beside it on any other. */}
        {!editing && pc && chips.length > 0 && (
          <div className="fms-dueline" role="group" aria-label="Due now">
            <span className="t-caption fms-dueline-say">{chips.length} due now. One press fills the form, for checking before saving.</span>
            <div className="fms-duechips" ref={setChipEl}>
              {chips.slice(0, perRow).map(dueChip)}
            </div>
            {chips.length > perRow && (
              <button type="button" className="t-caption fms-linkbtn" onClick={() => setDueOpen(true)}>
                Show all {chips.length}
              </button>
            )}
          </div>
        )}
        </div>

        {countFeeOnOpen && editingProp && feeCountedOnOpen && draft.fee === 0 && (
          <p className="t-caption fms-proposalnote" role="status" style={{ margin: 0 }}>
            Opened with the {formatMoney(feeCountedOnOpen.fee)} fee counted in the payment: it was the interest and fees already owed, not a fee for sending it. Nothing is
            saved yet. Press Save to keep it, or Stop editing to leave #{String(editingNumber).padStart(4, "0")} as it was.
          </p>
        )}

        {openAs && editingProp && (
          <p className="t-caption fms-proposalnote" role="status" style={{ margin: 0 }}>
            The suggested change is filled in. Nothing is saved until you press Save.
          </p>
        )}

        {/* Not while correcting a saved row: a tap here would turn that row into the bill. */}
        {!editing && !pc && chips.length > 0 && (
          <div className="fms-duestrip">
            <div className="fms-duestrip-head">
              <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                {chips.length} due now. One tap fills the form, for checking before saving.
              </span>
              {chips.length > perRow && (
                <button
                  type="button"
                  className="t-caption fms-linkbtn"
                  aria-expanded={allDue}
                  onClick={() => setAllDue((x) => !x)}
                >
                  {allDue ? "Show fewer" : `Show all ${chips.length}`}
                </button>
              )}
            </div>
            <div className="fms-duechips" ref={setChipEl}>
              {(allDue ? chips : chips.slice(0, perRow)).map(dueChip)}
            </div>
          </div>
        )}

        {/*
          Four choices on one row, not five tiles on two.

          The tiles took a quarter of the form's height to ask a question with
          four answers, and the form below them was empty until one was picked,
          so the screen opened saying nothing and offering nothing to type. The
          flow now starts on Spending, which is most entries, and the fields
          are there from the first frame.
        */}
        <div className="fms-flowrow">
          {FLOWS.map((f) => {
            const active =
              f.id === ON_BEHALF
                ? draft.flow === "Debt" && Boolean(draft.behalf)
                : f.id === "Debt"
                  ? draft.flow === "Debt" && !draft.behalf
                  : draft.flow === f.id;
            return (
              <button
                key={f.id}
                onClick={() => (f.id === ON_BEHALF ? switchFlow("Debt", "owed") : switchFlow(f.id))}
                aria-pressed={active}
                className="fms-flowtile"
                style={{
                  background: active ? `var(--flow-${f.tone}-bg)` : "var(--surface)",
                  borderColor: active ? `var(--flow-${f.tone})` : "var(--hairline-strong)",
                  borderWidth: active ? 2 : 1,
                  color: active ? `var(--flow-${f.tone}-text)` : "var(--ink)",
                }}
              >
                <span className="t-body-strong fms-flowname">
                  <span className="fms-flowglyph"><Icon name={f.icon} size={16} /></span>
                  {f.id}
                </span>
                <span
                  className="t-micro fms-flowhint"
                  style={{ color: active ? `var(--flow-${f.tone}-text)` : "var(--ink-3)" }}
                >
                  {f.hint}
                </span>
              </button>
            );
          })}
        </div>

        {/*
          Only while the form still holds exactly what the switch produced.
          Once anything has been typed, putting the old entry back would take
          that typing with it, so the offer withdraws instead.
        */}
        {undoSwitch && JSON.stringify(draft) === JSON.stringify(undoSwitch.now) && (
          <p className="t-micro fms-flowundo">
            <span>
              Changed to {draft.behalf ? ON_BEHALF : draft.flow}, which empties the fields {undoSwitch.was.behalf ? ON_BEHALF : undoSwitch.was.flow} was using.
            </span>
            <button type="button" onClick={undoFlow}>
              Undo, back to {undoSwitch.was.behalf ? ON_BEHALF : undoSwitch.was.flow}
            </button>
          </p>
        )}

        {!draft.flow ? (
          <p className="t-caption" style={{ color: "var(--ink-3)", margin: "var(--space-6) 0", textAlign: "center" }}>
            Pick a type above and only the fields it needs will appear.
          </p>
        ) : (
          <>
            {/*
              One path down the form, in the order a person answers it.

              The owner found the form hard to move through, and it was: labels
              in a column of their own a hand's width from their fields, two
              fields on a line with their labels at different heights, "Usually
              Maya" in a wallet box that looked chosen and was not, and Status,
              Fee and Notes given the same weight as the amount. It reads top to
              bottom now: how much, what for, which wallet, when, and the rest
              folded under "More details". A label sits on its field. A wallet
              is one tap on a button that shows what it holds, the usual one says
              so, and nothing looks chosen that is not.
            */}
            <div className="fms-fields">
              {needs(draft.flow, "debt") && draft.behalf && (
                <>
                  {/*
                    What happened first: it decides which people are listed and
                    which wallet appears. Both sides are in view, because the
                    wrong side moves a balance the wrong way.
                  */}
                  <Field
                    label="What happened"
                    required
                    error={errorFor("debtEffect")}
                    hint={meaning ? (pc ? undefined : meaning) : "Pick one. The wallet it moves through appears below."}
                    brief={pc && !meaning ? "Pick one, then the wallet" : undefined}
                  >
                    <div className="fms-behalf">
                      {(["owed", "held"] as const).map((side) => {
                        const shape = { kind: side === "owed" ? ("receivable" as const) : ("payable" as const), form: "pass-through" as const };
                        return (
                          <div key={side} className="fms-behalf-side">
                            <span className="t-micro fms-behalf-label">{BEHALF_SIDE_LABEL[side]}</span>
                            <div className="fms-segpills" role="radiogroup" aria-label={BEHALF_SIDE_LABEL[side]}>
                              {BEHALF_EFFECTS[side].map((effect) => (
                                <button
                                  key={effect}
                                  type="button"
                                  role="radio"
                                  aria-checked={draft.behalf === side && draft.debtEffect === effect}
                                  title={effectMeaning(effect, shape)}
                                  className="t-body fms-segpill"
                                  onClick={() => chooseBehalf(side, effect)}
                                >
                                  {effectLabel(effect, shape)}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Field>
                  {renderPerson()}
                  {draft.debtEffect === "writeoff" &&
                    (draft.behalf === "owed" ? (
                      /*
                       * Optional: money given to someone is Money Send, the
                       * name money sent away already goes by. A kind only when
                       * it bought something, such as their meal (3 October 2026).
                       */
                      <Field
                        label="What it bought (optional)"
                        {...share("counts")}
                        hint={draft.item ? `Counts as spending on ${draft.item}.` : "Left empty, it counts as Money Send: money given to them."}
                        error={errorFor("item")}
                      >
                        <Select
                          value={draft.item}
                          onChange={(v) => set("item", v)}
                          options={reference.spendingTypes.map((s) => s.name)}
                          placeholder="Money given (Money Send)"
                          ariaLabel="What it bought"
                        />
                      </Field>
                    ) : (
                      <Field label="Counts as income from" {...share("counts")} required error={errorFor("item")}>
                        <Select
                          value={draft.item}
                          onChange={(v) => set("item", v)}
                          options={reference.revenueCategories}
                          placeholder="Pick an item"
                          ariaLabel="What it counts as"
                        />
                      </Field>
                    ))}
                </>
              )}

              {needs(draft.flow, "debt") && !draft.behalf && (
                <>
                  {renderPerson()}
                  {/*
                    Every effect in view rather than behind a dropdown: there are
                    three or four, and the wrong one moves a balance by twice the
                    amount. Picking one moves the wallet to the side it implies
                    (`withDebtEffect`), as the chat card does.
                  */}
                  <Field
                    label="What it does"
                    beside
                    required
                    error={errorFor("debtEffect")}
                    hint={meaning ? (pc ? undefined : meaning) : "Pick one, and the wallet it moves money through appears."}
                  >
                    <div className="fms-segpills" role="radiogroup" aria-label="What this does to the debt">
                      {effects.map((effect) => (
                        <button
                          key={effect}
                          type="button"
                          role="radio"
                          aria-checked={draft.debtEffect === effect}
                          title={effectMeaning(effect, debtShape)}
                          className="t-body fms-segpill"
                          onClick={() => setDraft((d) => withDebtEffect(d, effect))}
                        >
                          {effectLabel(effect, debtShape)}
                        </button>
                      ))}
                    </div>
                  </Field>
                </>
              )}

              <Field
                label={paying ? "Amount paid" : "Amount"}
                required
                {...share("amount", draft.flow === "Transfer" || sendsMoney)}
                error={amountProblem ? undefined : errorFor("amount")}
              >
                <div className="fms-amounthero">
                  <AmountInput
                    value={draft.amount}
                    onChange={(v) => set("amount", v)}
                    invalid={Boolean(errorFor("amount"))}
                    ariaLabel="Amount"
                    onProblem={setAmountProblem}
                  />
                </div>
                {/*
                  Offered, never filled. An amount that is silently almost right
                  is the one mistake here that quietly corrupts a balance, so it
                  takes a deliberate tap.
                */}
                {guess && draft.amount === null && (
                  <button type="button" className="fms-guesschip t-caption" onClick={() => set("amount", guess.amount)}>
                    Usually <span className="t-num-s">{formatMoney(guess.amount)}</span>, tap to use it
                  </button>
                )}
              </Field>

              {/*
                The interest inside a payment, as the bill says it.

                "I paid my credit 1,000" says nothing about how much of it was
                interest, and no rate can be assumed, because every lender
                counts it differently. So it is asked, beside the amount, and
                read off the bill or the lender's app. Blank is fine: then only
                a payment larger than what is owed has interest in it (rule
                D2). The two rows it saves are linked (see `Transaction.partOf`).
              */}
              {/*
                Fees added on top of a borrowing, as the lender's app lists them.

                Maya Credit adds a service fee and documentary stamp tax each
                time money is taken, and other lenders add a processing fee or
                a first month's interest. They are owed, so they go into what is
                owed; they are a cost, so they count as spending today. Blank
                is fine for a lender that adds nothing.
              */}
              {borrowing && (
                <Field
                  label="Fees added"
                  {...share("charges", true)}
                  error={chargesError}
                  hint={chargesError ? undefined : "Service fee, tax or interest added. Blank if none."}
                  brief={pc ? "Blank if none" : undefined}
                >
                  <div className="fms-amounthero fms-amounthero--quiet">
                    <AmountInput
                      value={draft.charges ?? null}
                      onChange={(v) => set("charges", v)}
                      invalid={Boolean(chargesError)}
                      ariaLabel="Fees added to what you owe"
                    />
                  </div>
                </Field>
              )}

              {paying && (
                <Field
                  label={owedSplit ? "Interest and fees" : "Interest included"}
                  {...share("interest", true)}
                  error={interestError}
                  hint={
                    interestError
                      ? undefined
                      : owedSplit
                        ? owedSplitWords
                        : "From the bill or app. Blank if none."
                  }
                  brief={pc ? "Blank if none" : undefined}
                >
                  <div className="fms-amounthero fms-amounthero--quiet">
                    <AmountInput
                      value={draft.interest ?? null}
                      onChange={(v) => set("interest", v)}
                      invalid={Boolean(interestError)}
                      ariaLabel="Interest included in the payment"
                    />
                  </div>
                  {owedSplit && !pc && !(draft.interest === owedSplit.fees && draft.amount === owedSplit.borrowed) && (
                    <button
                      type="button"
                      className="t-caption fms-linkbtn"
                      onClick={() => setDraft((d) => ({ ...d, amount: owedSplit.borrowed, interest: owedSplit.fees }))}
                    >
                      Fill in {formatMoney(owedSplit.borrowed)} + {formatMoney(owedSplit.fees)}
                    </button>
                  )}
                </Field>
              )}

              {sendsMoney && (
                <Field
                  label="Fee"
                  {...share("fee", true)}
                  error={errorFor("fee")}
                  brief={pc ? (passingThrough ? "From your own money" : "For sending it") : undefined}
                  hint={
                    errorFor("fee")
                      ? undefined
                      : feeOwed
                        ? `With the amount, exactly what you owed: ${selectedDebt?.counterparty || selectedDebt?.name || "the lender"}'s interest and fees, not a fee for sending it?`
                        : passingThrough
                          ? "Paid from your own money, so it is your transfer fee. If it came out of their money, add it to the amount."
                          : "What the app charged to send it, on top. Your transfer fee, not interest."
                  }
                >
                  <div className="fms-amounthero fms-amounthero--quiet">
                    <AmountInput
                      value={draft.fee}
                      onChange={(v) => set("fee", v ?? 0)}
                      invalid={Boolean(errorFor("fee"))}
                      ariaLabel="Fee paid to send it"
                    />
                  </div>
                  {feeOwed && !pc && (
                    <button type="button" className="t-caption fms-linkbtn" onClick={() => setDraft((d) => withFeeCounted(d, feeOwed))}>
                      Count it in the payment
                    </button>
                  )}
                </Field>
              )}

              {draft.flow === "Transfer" && (
                <Field
                  label="Fee"
                  {...share("fee", true)}
                  error={errorFor("fee")}
                  hint={cashSplit && !pc && !errorFor("fee") ? cashSplitWords : undefined}
                >
                  <div className="fms-amounthero fms-amounthero--quiet">
                    <AmountInput
                      value={draft.fee}
                      onChange={(v) => set("fee", v ?? 0)}
                      invalid={Boolean(errorFor("fee"))}
                      ariaLabel="Fee"
                    />
                  </div>
                  {cashSplit && !pc && (
                    <button type="button" className="t-caption fms-linkbtn" onClick={splitCash}>
                      Split: {formatMoney(cashSplit.cash)} cash + {formatMoney(cashSplit.fee)} fee
                    </button>
                  )}
                </Field>
              )}

              {draft.flow === "Transfer" && pc && (
                <Field label="Where it goes" brief={sentOut ? "The whole amount is spending" : draft.fee > 0 ? "Only the fee is spending" : "Nothing here is spending"}>
                  {whereChoice}
                </Field>
              )}

              {showCategory && (
                <Field
                  label="Category"
                  required
                  {...share("category", showItem)}
                  aside={
                    !draft.category && (itemIdea?.category || smart.category?.value || categoryHint?.category) ? (
                      <button
                        type="button"
                        className="t-micro fms-linkbtn fms-truncate"
                        title={itemIdea ? itemIdea.why : smart.category?.why}
                        onClick={() => {
                          const pick = (itemIdea?.category || smart.category?.value || categoryHint?.category || "") as TransactionCategory;
                          setCategoryHint(null);
                          unmark("category");
                          setDraft((d) => ({ ...d, category: pick, item: "" }));
                        }}
                      >
                        Use {itemIdea?.category || smart.category?.value || categoryHint?.category}
                      </button>
                    ) : undefined
                  }
                >
                  <div className={suggested.has("category") ? "fms-suggested" : undefined}>
                    <Select
                      value={draft.category}
                      onChange={(v) => {
                        setCategoryHint(null);
                        // Choosing it makes it yours, so autofill leaves it alone.
                        unmark("category");
                        setDraft((d) => ({ ...d, category: v as TransactionCategory, item: "" }));
                      }}
                      options={categories}
                      placeholder="Pick a category"
                      ariaLabel="Category"
                    />
                  </div>
                </Field>
              )}

              {showItem && (
                <Field
                  label="Item"
                  {...share("item", showCategory)}
                  aside={
                    itemIdea && !draft.item ? (
                      <button type="button" className="t-micro fms-linkbtn fms-truncate" title={itemIdea.why} aria-label={`Use ${itemIdea.value}. ${itemIdea.why}`} onClick={() => takeItem(itemIdea)}>
                        Use {itemIdea.value}
                      </button>
                    ) : undefined
                  }
                >
                  <Select value={draft.item} onChange={(v) => set("item", v)} options={items} placeholder="Pick an item" ariaLabel="Item" />
                  {itemIdea && !draft.item && !pc && (
                    <p className="t-micro fms-field-hint">{itemIdea.why}</p>
                  )}
                  {allocationNote && !pc && (
                    <p className={allocationNote.over ? "t-caption fms-allocnote fms-allocnote--over" : "t-micro fms-field-hint fms-allocnote"} role="status">
                      {allocationNote.text}
                    </p>
                  )}
                </Field>
              )}

              {!accountsFirst && descriptionField}

              {showFrom && (
                <Field
                  label={draft.flow === "Transfer" ? "From" : "Paid from"}
                  {...share("from", pairsDescription)}
                  required={draft.flow !== "Debt" || debtSide === "out"}
                  error={errorFor("fromWallet")}
                  aside={usualLink(smart.fromWallet?.value, draft.fromWallet, (v) => set("fromWallet", v), undefined, smart.fromWallet?.why)}
                >
                  <Select
                    value={draft.fromWallet}
                    onChange={(v) => set("fromWallet", v)}
                    placeholder="Pick a wallet"
                    ariaLabel="The wallet the money comes from"
                    invalid={Boolean(errorFor("fromWallet"))}
                    {...walletSelect(smart.fromWallet?.value)}
                  />
                </Field>
              )}

              {showTo && !(pc && sentOut) && (
                <Field
                  label={draft.flow === "Transfer" ? "To" : draft.flow === "Debt" ? "Lands in" : "Received into"}
                  {...share("to", pairsDescription && draft.flow === "Revenue")}
                  required={draft.flow !== "Debt" || debtSide === "in"}
                  error={errorFor("toWallet")}
                  aside={
                    draft.flow === "Transfer" && sentOut
                      ? undefined
                      : usualLink(smart.toWallet?.value, draft.toWallet, (v) => set("toWallet", v), draft.flow === "Transfer" ? draft.fromWallet : undefined, smart.toWallet?.why)
                  }
                >
                  {draft.flow === "Transfer" && !pc ? (
                    <div className="fms-stack">
                      {/*
                        "Am I moving this or sending it away" first, because it is
                        the answer that changes what the entry means.
                      */}
                      {whereChoice}
                      {!sentOut && (
                        <Select
                          value={draft.toWallet}
                          onChange={(v) => set("toWallet", v)}
                          placeholder="Pick a wallet"
                          ariaLabel="The wallet the money goes to"
                          invalid={Boolean(errorFor("toWallet"))}
                          {...walletSelect(smart.toWallet?.value, draft.fromWallet)}
                        />
                      )}
                      {/* What the row counts as, worked out from the answer above. */}
                      <div className="fms-derived">
                        <StatusPill status={sentOut ? "over" : "none"}>
                          {sentOut ? "Money Send" : draft.fee > 0 ? "Transaction Fee" : "Not spending"}
                        </StatusPill>
                        <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                          {whereMeans}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="fms-stack">
                      <Select
                        value={draft.toWallet}
                        onChange={(v) => set("toWallet", v)}
                        placeholder="Pick a wallet"
                        ariaLabel="The wallet the money goes to"
                        invalid={Boolean(errorFor("toWallet"))}
                        {...walletSelect(smart.toWallet?.value, draft.flow === "Transfer" ? draft.fromWallet : undefined)}
                      />
                      {asksWhose && !pc && whoseChoice}
                    </div>
                  )}
                </Field>
              )}

              {asksWhose && pc && (
                <Field label="Whose money it is" {...share("whose")}>
                  {whoseChoice}
                </Field>
              )}

              {accountsFirst && descriptionField}

              {draft.flow === "Opening" && (
                <Field label="Counts as">
                  <div className="fms-derived">
                    <StatusPill status="none">Starting balance</StatusPill>
                    <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                      Money you already had. It sets the account's balance without counting as income, so your revenue
                      figures stay true.
                    </span>
                  </div>
                </Field>
              )}

              <Field label={covering ? "From" : "Date"} {...share("date")} required error={errorFor("date")}>
                {dayRow}
              </Field>

              {/* One day, or several: under the date, and on a computer the last day is on the same line as the choice. */}
              {draft.flow === "Spending" &&
                (pc ? (
                  <Field label="Covers" {...share("covers")} covers hint={covering ? spreadWords : undefined}>
                    <div className="fms-datespan">
                      {spanRow}
                      {covering && (
                        <span className="fms-datespan-end">
                          <span className="t-label" aria-hidden>
                            To
                          </span>
                          {rangeEnd}
                        </span>
                      )}
                    </div>
                  </Field>
                ) : (
                  <div className="fms-covers">
                    {spanRow}
                    {covering && (
                      <Field label="To" required error={errorFor("date")} hint={spreadWords}>
                        {rangeEnd}
                      </Field>
                    )}
                  </div>
                ))}

              {folds && (
                <button
                  type="button"
                  className={`fms-more${pc && lines.close.has("more") ? ` fms-field--close${byDay === "more" ? " fms-field--byday" : ""}` : ""}`}
                  aria-expanded={detailsOpen}
                  onClick={() => setMoreOpen((open) => !open)}
                >
                  <span className="t-body-strong">More details</span>
                  <span className="t-caption fms-more-sum fms-truncate">{moreSummary}</span>
                </button>
              )}
              {plainNotes && notesField(share("notes"))}

              {folds && detailsOpen && (
                <Details row={pc} onShut={() => setMoreOpen(false)}>
                  {feeInDetails && (
                    <Field label="Fee" half={showStatus} error={errorFor("fee")}>
                      <div className="fms-amounthero fms-amounthero--quiet">
                        <AmountInput
                          value={draft.fee}
                          onChange={(v) => set("fee", v ?? 0)}
                          invalid={Boolean(errorFor("fee"))}
                          ariaLabel="Fee"
                        />
                      </div>
                    </Field>
                  )}
                  {showStatus && (
                    <Field label="Status" half={feeInDetails}>
                      <Select
                        value={effectiveStatus}
                        onChange={(v) => set("status", v as Draft["status"])}
                        options={STATUSES}
                        placeholder="Pick a status"
                        ariaLabel="Status"
                      />
                    </Field>
                  )}
                  {needs(draft.flow, "notes") && notesField()}
                </Details>
              )}

              {showTotal && !pc && (
                <div className="fms-totalline">
                  <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                    Total, with the fee
                  </span>
                  <Money value={(draft.amount ?? 0) + draft.fee} />
                </div>
              )}
            </div>

            {!pc && changeList}

            {!pc && checkList}

            {!pc && planNote}

            {!pc && planLink}

            <div className="fms-actions">
              {tone && <FlowBadge flow={tone} label={draft.behalf ? ON_BEHALF : undefined} />}
              {pc && (
                <span className="t-caption fms-actions-said" role="status">
                  {submitted && check.errors.length > 0 ? (
                    <span className="fms-actions-fix">
                      {check.errors.length} {check.errors.length === 1 ? "thing" : "things"} to fix
                    </span>
                  ) : showTotal ? (
                    <>
                      Total, with the fee <Money value={(draft.amount ?? 0) + draft.fee} size="s" />
                    </>
                  ) : null}
                </span>
              )}
              <span className="fms-actions-spacer" />
              {editing ? (
                <Button onClick={cancelEdit}>Cancel</Button>
              ) : (
                <Button onClick={() => void clearForm()}>
                  Clear
                </Button>
              )}
              <Button variant="primary" onClick={() => void save()}>
                {saveLabel}
              </Button>
            </div>
          </>
        )}
      </section>

      {/* ── Right: balances, exactly like the Excel INPUT PAGE ──────────── */}
      <aside className="fms-panel fms-side">
        {pc && (changeList || planNote || planLink || checks.length > 0 || (submitted && unsaid.length > 0)) && (
          <div className="fms-sidesaid">
            {changeList}
            {planNote}
            {checkList}
            {planLink}
          </div>
        )}
        {/* What a movement means, while it is being chosen. Once an amount is in, what it does is said in figures below. */}
        {pc && meaning && draft.amount === null && (
          <div className="fms-after">
            <h2 className="t-label fms-after-title">{effectLabel(draft.debtEffect!, debtShape)}</h2>
            <p className="t-caption fms-afterrow-say">{meaning}</p>
          </div>
        )}
        {/*
          What this entry leaves behind, in one list: the account, the debt
          and the month's budget, each its name on the left and one figure on
          the right, like the balances under it. The figures are the ones the
          Budget and Debt screens show, before saving rather than after.
        */}
        {afterRows.length > 0 && (
          <section className="fms-after" aria-label="After this entry">
            <h2 className="t-label fms-after-title">After this entry</h2>
            {afterRows}
          </section>
        )}

        {/*
          Under the headings Settings gives each account, the same as the wallet
          list above. On a short window they step aside once the entry has
          something of its own to say here: the picker beside them has every
          balance, and a list cut off halfway is a list to scroll.
        */}
        <div className="fms-sidebal">
          {sideGroups.map(([heading, list], i) => (
            <Fragment key={heading}>
              <div className="t-label" style={{ color: "var(--ink-2)", margin: i === 0 ? "0 0 var(--space-2)" : "var(--space-4) 0 var(--space-2)" }}>
                {heading}
              </div>
              {list.map((w) => (
                <BalanceRow key={w.name} wallet={w} />
              ))}
            </Fragment>
          ))}

          {debts.some((d) => !d.archived && d.form !== "pass-through") && (
            <>
              <div className="t-label" style={{ color: "var(--ink-2)", margin: "var(--space-4) 0 var(--space-2)" }}>
                Debts
              </div>
              {debts
                .filter((d) => !d.archived && d.form !== "pass-through")
                .map((d) => (
                  <div key={d.id} className="fms-balrow">
                    <span className="t-caption">
                      {d.name}
                      {d.kind === "receivable" && <span style={{ color: "var(--ink-3)" }}> · owed to you</span>}
                    </span>
                    <Money
                      value={outstandingOf(transactions, d.id)}
                      size="s"
                      tone={d.kind === "payable" ? "var(--flow-debt-text)" : undefined}
                    />
                  </div>
                ))}
            </>
          )}

          {/* On behalf, apart from Debts: only the people with something still open. */}
          {(() => {
            const open = debts
              .filter((d) => !d.archived && d.form === "pass-through")
              .map((d) => ({ d, owed: outstandingOf(transactions, d.id) }))
              .filter((x) => x.owed !== 0);
            return open.length === 0 ? null : (
              <>
                <div className="t-label" style={{ color: "var(--ink-2)", margin: "var(--space-4) 0 var(--space-2)" }}>
                  {ON_BEHALF}
                </div>
                {open.map(({ d, owed }) => (
                  <div key={d.id} className="fms-balrow">
                    <span className="t-caption">
                      {d.name}
                      <span style={{ color: "var(--ink-3)" }}>
                        {owed < 0 ? (d.kind === "receivable" ? " · gave you extra" : " · you gave extra") : d.kind === "receivable" ? " · owes you" : " · you hold"}
                      </span>
                    </span>
                    <Money value={Math.abs(owed) as Centavos} size="s" tone={d.kind === "payable" ? "var(--flow-debt-text)" : undefined} />
                    {owed < 0 && onSettle && settlementFor?.(d) && (
                      <button type="button" className="t-micro fms-linkbtn" title={settlementFor(d)!.words} onClick={() => onSettle(d)}>
                        {settlementFor(d)!.action}
                      </button>
                    )}
                  </div>
                ))}
              </>
            );
          })()}
        </div>
      </aside>

      {/*
        The latest entries, where the assistant would otherwise sit.

        With the chat switched off, a wide screen had a column of nothing to
        the right of the balances. The last few rows are what a new entry gets
        checked against: the same bill twice, a fee typed as a row of its own,
        yesterday's lunch entered again today.
      */}
      {!showChat && (
        <aside className="fms-panel fms-recent" aria-label="Latest entries">
          <div className="fms-recent-head">
            <span className="t-label" style={{ color: "var(--ink-2)" }}>
              Latest entries
            </span>
            <span className="t-micro fms-badge fms-badge--count">{transactions.length} in all</span>
          </div>
          {transactions.length === 0 ? (
            <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
              Nothing saved yet. What you save shows here.
            </p>
          ) : (
            <ol className="fms-recent-list">
              {latestOf(transactions).map(({ row: t, part, total }) => (
                <li key={t.id}>
                  {/* Opens the row in this form, to correct it, the way the Database's edit does. */}
                  <button
                    type="button"
                    className="fms-recent-row"
                    disabled={!onEditRow}
                    onClick={() => onEditRow?.(t)}
                    title={onEditRow ? `Open #${String(t.recordNumber).padStart(4, "0")} to edit it` : undefined}
                  >
                  <div className="fms-recent-text">
                    <span className="t-body fms-truncate">{recentTitle(t, debts)}</span>
                    <span className="t-micro fms-truncate" style={{ color: "var(--ink-3)" }}>
                      #{String(t.recordNumber).padStart(4, "0")} · {shortDay(t.date)} · {walletsOf(t)}
                      {part ? ` · ${formatMoney(part.total)} ${partWords(t.debtEffect)}` : ""}
                    </span>
                  </div>
                  <Money value={total} size="s" tone={AMOUNT_TONE[t.type]} />
                  </button>
                </li>
              ))}
            </ol>
          )}
          {onShowRows && transactions.length > 0 && (
            <button type="button" className="t-caption fms-linkbtn fms-recent-more" onClick={() => onShowRows("")}>
              See every entry in the Database
            </button>
          )}
        </aside>
      )}

      {showChat && (
        <AskPanel
          sink={sink}
          /*
            What the form holds right now, so a card sent to the form stops
            being a photograph of it and starts being a view of it.
          */
          formDraft={draft}
          seed={askSeed}
          deleted={deleted}
          debts={debts}
          lastSaved={lastSaved}
          uid={uid}
          settings={settings}
          transactions={transactions}
          budgets={budgets}
          reference={reference}
          asOf={asOf}
        />
      )}
    </div>
  );
}

/** Direction of money in its own colour, rule D3: a transfer stays grey. */
const AMOUNT_TONE: Record<Transaction["type"], string> = {
  Revenue: "var(--flow-revenue-text)",
  Spending: "var(--flow-spending-text)",
  Transfer: "var(--ink-3)",
  Debt: "var(--flow-debt-text)",
};

/**
 * Newest by date, then by number within a day.
 *
 * More than a card holds on purpose: the card shows as many whole rows as fit
 * beside the form (see "As many whole entries as the card has room for" in
 * layout.css), which is two on the short Debt form and twelve on a tall
 * screen.
 */
function latestOf(transactions: readonly Transaction[], count = 24) {
  /*
   * A debt payment with interest in it is one line, as it was one payment:
   * "Maya Credit, paid ₱2,688.79", not a ₱2,500.00 line and a ₱188.79 line
   * that read as two separate things. A borrowing with fees added is one
   * line the same way.
   */
  return movementsOf(
    [...transactions].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber),
  ).slice(0, count);
}

/**
 * A line's name. A debt row had no item and showed the word "Debt", so three
 * borrowings and a payment on Maya Credit read as four lines saying "Debt".
 */
function recentTitle(t: Transaction, debts: readonly Debt[]): string {
  if (t.type === "Debt") {
    const debt = debts.find((d) => d.id === t.debtId);
    const name = debt?.name || t.item;
    const did = t.debtEffect ? effectInline(t.debtEffect, debt) : "";
    return [name || "Debt", did].filter(Boolean).join(", ");
  }
  return t.item || t.description || t.type;
}

function shortDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
}

function walletsOf(t: Transaction): string {
  if (t.fromWallet && t.toWallet) return `${t.fromWallet} to ${t.toWallet}`;
  return t.fromWallet || t.toWallet || "No wallet";
}

/**
 * One thing an entry changes: what it is, what it is now, and what it comes to.
 *
 * Its name on the left and one figure on the right, as the balances under it
 * read. Each was a tinted box with two figures and an arrow in it, so an
 * entry put two or three slabs of green and red beside the form (owner, 22
 * December 2026: "the ui also is ugly in the cash after this"). The only
 * colour left is a figure's own, when it is below zero, over, or a debt.
 */
function AfterRow({
  name,
  note,
  value,
  tone,
  signed,
  action,
  children,
}: {
  name: string;
  note: string;
  value?: Centavos | undefined;
  tone?: string | undefined;
  signed?: boolean | undefined;
  /** What stands in the figure's place when there is none, such as "Set a budget". */
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="fms-afterrow">
      <span className="fms-afterrow-what">
        <span className="t-caption fms-afterrow-name">{name}</span>
        <span className="t-micro fms-afterrow-note">
          <Figures text={note} />
        </span>
      </span>
      {value !== undefined ? <Money value={value} size="m" signed={signed} tone={tone} /> : action}
      {children}
    </div>
  );
}

function BalanceRow({ wallet }: { wallet: WalletBalance }) {
  const empty = wallet.balance === 0;
  return (
    <div className="fms-balrow">
      <span className="t-caption" style={{ color: empty ? "var(--ink-3)" : "var(--ink)" }}>
        {wallet.name}
      </span>
      <Money value={wallet.balance} size="s" tone={empty ? "var(--ink-3)" : undefined} />
    </div>
  );
}

/**
 * One field, its label on top.
 *
 * Labels sat in a right-aligned column beside the controls, so on every line
 * the eye went left for the label and right for the field, and two fields
 * sharing a line had their labels at different heights. On top, a label and
 * its field read as one thing and a pair lines up. A one-tap suggestion sits
 * at the end of the label line, where it is seen without being in the way.
 */
interface FieldProps {
  label: string;
  children: React.ReactNode;
  required?: boolean | undefined;
  error?: string | undefined;
  hint?: string | undefined;
  /** The hint in a word or two on the label's own line, instead of a line under the box. */
  brief?: string | undefined;
  /** A suggestion beside the label, such as "Use Food". */
  aside?: React.ReactNode;
  /** Shares a line with the field beside it, on a form wide enough for both. */
  half?: boolean | undefined;
  /** The same on a wide form in a short window, where the rows of buttons share lines too (`formLines`). */
  close?: boolean | undefined;
  /** Shares a line only on a computer's widest forms: a row of choices needs the room. */
  beside?: boolean | undefined;
  /** The day's row of buttons, or what sits beside it, on a line the two share. */
  part?: "day" | "byday" | undefined;
  /** One day or a date range, which sits under the date and needs its name only beside it. */
  covers?: boolean | undefined;
}

/**
 * One yes or no about the plan an entry pays: its name and the switch on a
 * line, and under both what the answer does, across the whole width.
 *
 * The two questions used to share one line with their switches, which on a
 * phone left each about 100px of words, ten lines tall.
 */
function PlanAnswer({ name, words, checked, onChange, label }: { name: string; words: string; checked: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <div className="fms-planlinkrow">
      <span className="t-body">{name}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
      <span className="t-caption fms-planlinkrow-words">{words}</span>
    </div>
  );
}

/** Where a field goes on its line. */
type Place = Pick<FieldProps, "half" | "close" | "part">;

function Field({ label, children, required, error, hint, brief, aside, half, close, beside, part, covers }: FieldProps) {
  // Said in a word or two on the label's line, it needs no line under the box.
  const under = error || (brief ? undefined : hint);
  return (
    <div
      className={`fms-field${half ? " fms-field--half" : ""}${close ? " fms-field--close" : ""}${beside ? " fms-field--beside" : ""}${part ? ` fms-field--${part}` : ""}${covers ? " fms-field--covers" : ""}`}
    >
      <div className="fms-field-head">
        <span className="t-label fms-field-label">
          {label}
          {required && (
            <span aria-hidden className="fms-req">
              {" "}
              *
            </span>
          )}
        </span>
        {aside ?? (brief && <span className="t-micro fms-field-brief">{brief}</span>)}
      </div>
      {children}
      {under && (
        <p className={error ? "t-caption fms-field-error" : "t-micro fms-field-hint"} role={error ? "alert" : undefined}>
          {under}
        </p>
      )}
    </div>
  );
}

/**
 * What "More details" holds: one line of its own on a computer, more lines of
 * the form elsewhere.
 *
 * On a short window the bar that opened it gives its line to them, and what
 * shuts them again is a link on their own line (`onShut`). The style sheet
 * shows one or the other; the keyboard is put on whichever is there.
 */
function Details({ row, onShut, children }: { row: boolean; onShut: () => void; children: React.ReactNode }) {
  const shut = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const link = shut.current;
    // Shown only when the bar is not, so the bar just pressed is gone from under the keyboard.
    if (link && link.offsetParent !== null && (document.activeElement === document.body || document.activeElement === null)) link.focus({ preventScroll: true });
  }, []);
  if (!row) return <>{children}</>;
  return (
    <div className="fms-details">
      {children}
      <button ref={shut} type="button" className="t-micro fms-linkbtn fms-details-shut" onClick={onShut}>
        Hide details
      </button>
    </div>
  );
}

/** The mistakes said under the field they are in, which on a computer is all that needs to say them. */
const SAID_BY_FIELD: ReadonlySet<string> = new Set(["amount", "charges", "interest", "fee", "fromWallet", "toWallet", "date", "debt", "debtEffect"]);

/**
 * Keeping a half-typed entry across a navigation or a reload.
 *
 * `sessionStorage` is the right scope: it survives moving around the app and
 * refreshing the page, and it is gone when the tab closes, so yesterday's
 * abandoned draft is not waiting to be mistaken for today's entry.
 *
 * Every read and write is guarded. Storage throws in a private window and in
 * a few embedded browsers, and a form that refuses to render because it could
 * not save a draft is a worse outcome than a draft that was not saved.
 */
/** One thing due now, above the flow tiles: a bill or a debt payment. */
interface DueChip {
  readonly key: string;
  readonly name: string;
  readonly amount: Centavos;
  readonly why: string;
  readonly late: boolean;
  /** Whether the form already holds it, so a second tap does nothing. */
  readonly inForm: (draft: Draft) => boolean;
  /**
   * The form with it filled in, dated today. Something due now is paid now,
   * and the date field keeps the last entry's date, which could be a month
   * already closed.
   */
  readonly fill: () => Draft;
}

/**
 * A saved row into the form, with a split repayment put back together.
 *
 * A repayment larger than what was owed is saved as two rows: the principal,
 * and an interest row beside it. Opening either one showed only its own part,
 * so correcting the ₱2,500.00 principal re-split ₱2,500.00 with no interest,
 * and opening the interest row saved it as a repayment of its own. The form
 * holds the whole payment now, the principal's row is the one saved, and the
 * split is worked out again from what is owed.
 *
 * The interest goes back in as stated interest. Worked out again from what is
 * owed, PHP 120.00 of interest inside a PHP 1,000.00 payment on a PHP 1,000.00
 * balance came back as no interest at all, and saving the correction would
 * have binned the interest row the owner had typed.
 */
function draftForEditing(row: Transaction, transactions: readonly Transaction[]): Draft {
  const parent = parentOf(row, transactions) ?? row;
  const part = partOf(parent, transactions);
  if (part && parent.debtEffect === "repay") {
    return { ...transactionToDraft(parent), amount: parent.amount + part.amount, interest: part.amount };
  }
  // A borrowing's fees were added on top of it, so the amount stays what was received.
  if (part && parent.debtEffect === "draw") {
    return { ...transactionToDraft(parent), charges: part.amount };
  }
  return transactionToDraft(row);
}

const DRAFT_KEY = "fms.add.draft";

/** When the last card sent to the form was put in it, so remounting the form does not put it in again. */
let appliedAt = 0;

/** Nothing typed that clearing the form or leaving it would lose. */
function isBlankDraft(draft: Draft): boolean {
  return (
    draft.amount === null &&
    !draft.item.trim() &&
    !draft.description.trim() &&
    !draft.notes.trim() &&
    !draft.fromWallet &&
    !draft.toWallet
  );
}

function keepDraft(draft: Draft): void {
  try {
    // Nothing worth keeping, and nothing worth restoring into an empty form.
    if (isBlankDraft(draft)) {
      window.sessionStorage.removeItem(DRAFT_KEY);
      return;
    }
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // A convenience is not worth a broken screen.
  }
}

function restoreDraft(): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    // Shaped, not trusted: a stored draft is still input.
    if (!parsed || typeof parsed !== "object" || typeof parsed.date !== "string") return null;
    /**
     * A correction left half done is not brought back as a new entry. It
     * carries the saved row's id, so it would have saved over that row under
     * a "Save transaction" button, with the next record number showing.
     */
    if (parsed.id) return null;
    return { ...emptyDraft(), ...parsed } as Draft;
  } catch {
    return null;
  }
}

/**
 * What the form holds now, for a chat that is not beside it: the phone's AI
 * screen, or the chat over another screen. A blank draft when it holds
 * nothing, or an edit of a saved row, which is no card's.
 */
export function formDraftNow(): Draft {
  return restoreDraft() ?? emptyDraft();
}

function forgetDraft(): void {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to do, and nothing worth telling anyone about.
  }
}
