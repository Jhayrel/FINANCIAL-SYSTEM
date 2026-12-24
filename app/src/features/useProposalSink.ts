/**
 * What the assistant may do with a row it read, wherever it is shown.
 *
 * It used to be built inside the Add screen, which made the Add screen the
 * only place the assistant could live. There are three now: beside the Add
 * form on a computer, floating over the other screens on a computer, and a
 * tab of its own on a phone. All three save through this, so an entry added
 * from the floating chat passes exactly the checks one added beside the form
 * does.
 *
 * Every action is the app's own machinery. `check` is the same `checkDraft`
 * the Save button obeys, `add` goes through `draftToTransactions` and
 * `onSave`, which is the single writer in this app, and `use` hands the draft
 * to the form. There is no second path and nothing here skips validation, so
 * an AI row is a typed row that someone else did the typing for.
 */

import type { RenameKind } from "../domain/kindRenameCard";
import type { KindList } from "../domain/kindRename";
import type { GoalForPlan } from "../domain/planGoal";
import type { OwnerDetails } from "../domain/owner";
import { useEffect, useMemo, useRef } from "react";

import type { Provenance } from "../domain/activity";
import { withFeesPaid, type Debt } from "../domain/debt";
import type { ExportAsk } from "../domain/exportAsk";
import type { GoPlace } from "../domain/goAsk";
import type { Plan } from "../domain/planner";
import type { AllocationChange } from "../domain/monthAllocation";
import type { Restored } from "../domain/binItems";
import {
  checkDraft,
  draftToTransactions,
  nextRecordNumber as numberAfter,
  type Draft,
} from "../domain/entry";
import { offListProblem } from "../domain/onList";
import type { BudgetYear, ReferenceLists, Transaction } from "../domain/types";
import type { ProposalSink } from "./AskPanel";

export interface SinkInput {
  readonly transactions: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly debts: readonly Debt[];
  /**
   * Rows whose numbers stay taken though they are not live: the bin, where
   * the ledger keeps its numbers. Left out where every write renumbers.
   */
  readonly reserved?: readonly Transaction[] | undefined;
  readonly onSave: (rows: Transaction[], by?: Provenance) => void;
  readonly onBin: (id: string) => void;
  readonly onBinMany: (ids: readonly string[]) => void;
  /** Put a draft in the form, for a correction before saving. */
  readonly onUse: (draft: Draft, cardId?: string) => void;
  /** Replace saved rows: the app's own correction path, which keeps ids and numbers. */
  readonly onUpdate?: ((rows: Transaction[], by?: Provenance) => void) | undefined;
  /** Replace a year's budget, with a line per month it changed. */
  readonly onBudget?: ((year: number, plan: BudgetYear, changes: readonly string[]) => void) | undefined;
  /** Add a person or lender to the debt list. */
  readonly onAddDebt?: ((debt: Debt) => void) | undefined;
  /** Write a file to this device: a backup, a spreadsheet, or a statement. */
  readonly onExport?: ((ask: ExportAsk) => void) | undefined;
  /** Clear what is left on a line in one step (domain/settleLine.ts). */
  readonly onSettle?: ((debtId: string) => void) | undefined;
  /** Anything out of the bin by its key, entries and plans and limits alike, after the Bin's own question; null when nothing came back. */
  readonly onRestoreItems?: ((keys: readonly string[]) => Promise<Restored | null>) | undefined;
  /** What was just restored, back in the bin as it was there. */
  readonly onBinAgain?: ((done: Restored) => void) | undefined;
  /** A line's details saved, as the Debt screen's Details form saves them. */
  readonly onUpdateDebt?: ((debt: Debt) => void) | undefined;
  /** Open a screen. Changes nothing. */
  readonly onGo?: ((place: GoPlace) => void) | undefined;
  /** A notice under the top bar: "Chat cleared", with Undo. */
  readonly onTell?: ((words: string, action?: { readonly label: string; readonly run: () => void }) => void) | undefined;
  /** A plan saved in the Planner, with its line for the activity trail (docs/16-PLANNER.md). */
  readonly onSavePlan?: ((plan: Plan, action: PlanAction, summary: string) => void) | undefined;
  /** A plan paid: the entry saved and linked. Returns what stopped it, or null. */
  readonly onPayPlan?: ((plan: Plan, draft: Draft, settles: boolean) => string | null) | undefined;
  /** A goal for a plan, made as `goalForPlan` worked it out, or the one already there (domain/planGoal.ts). */
  readonly onMakeGoal?: ((goal: GoalForPlan) => { readonly id: string; readonly name: string }) | undefined;
  /** The owner's details saved from the chat (domain/owner.ts). */
  readonly onSaveOwner?: ((owner: OwnerDetails) => void) | undefined;
  /** A new category its card was pressed for (domain/kindAdd.ts); why it was refused, or null when it was added. */
  readonly onAddKind?: ((list: KindList, name: string) => string | null) | undefined;
  /** A category renamed once its card is pressed (domain/kindRenameCard.ts); why it was refused, or null when it was done. */
  readonly onRenameKind?: ((rename: RenameKind) => string | null) | undefined;
  /** An allocation changed from the chat, through App's one path; why it was refused, or null (docs/17 A9). */
  readonly onAllocation?: ((change: AllocationChange) => string | null) | undefined;
}

/**
 * What the chat may do beyond adding an entry, the same from the floating
 * chat, the phone's AI tab and the one beside the Add form. The one beside
 * the form had its own list, and an entry it binned was on the trail as the
 * owner's own press.
 */
export type ChatHands = Omit<SinkInput, "transactions" | "reference" | "debts" | "reserved" | "onSave" | "onUse" | "onUpdate">;

export type PlanAction = "plan.create" | "plan.update" | "plan.move" | "plan.paid" | "plan.skip" | "plan.remove" | "plan.restore";

/** Makes ids unique within one millisecond, when a batch saves together. */
let proposed = 0;

export function useProposalSink(input: SinkInput): ProposalSink {
  const { transactions, reference, debts, reserved } = input;

  /**
   * The handlers, read at the moment they are called.
   *
   * The screen that owns them recreates them on every render. Keying the sink
   * on them would rebuild it on every render too, and keying it on anything
   * less would call a handler still holding the previous render's ledger.
   */
  const handlers = useRef(input);
  handlers.current = input;

  const nextRecordNumber = useMemo(
    () => numberAfter(transactions, reserved),
    [transactions, reserved],
  );

  /**
   * How many numbers have been handed out since `transactions` last moved.
   *
   * A ref rather than state: it is read and written inside one event handler
   * and must not cause a render of its own, or a batch of saves would render
   * between each one and the offset would be pointless.
   */
  const taken = useRef(0);
  /*
   * The highest number handed out this session. The ledger can briefly come
   * back without the newest rows (the database's answer to an earlier save
   * arriving after a later one), which moved `nextRecordNumber` back and
   * reset the offset: two cards added in a row were saved under one number
   * (29 November 2026 catch-up robot). A number is never handed out twice.
   */
  const given = useRef(0);

  /**
   * Reset the within-batch offset once the saved rows are actually here.
   *
   * `nextRecordNumber` has moved past everything handed out by then, so the
   * offset has done its job and starting it again from zero is what keeps the
   * next batch from skipping numbers.
   */
  useEffect(() => {
    taken.current = 0;
  }, [nextRecordNumber]);

  /** Save a card's draft; the rows saved, or null when it does not pass the Add form's checks. */
  const addRows = (d: Draft, by?: Provenance): readonly Transaction[] | null => {
    const c = checkDraft(d, transactions, reference, debts);
    // Belt and braces: the button is already disabled when this fails.
    if (!c.ok) return null;
    proposed += 1;
    const number = Math.max(nextRecordNumber + taken.current, given.current + 1);
    given.current = number;
    taken.current += 1;
    const rows = draftToTransactions(withFeesPaid(d, transactions), number, `t-${Date.now()}-${proposed}`, c.repaymentSplit);
    handlers.current.onSave(
      rows,
      // Recorded as the assistant's, because it was: the owner approved
      // it, but they did not type it, and six months from now that is the
      // difference worth being able to look up.
      by ?? { actor: "ai", via: "ai_chat" },
    );
    return rows;
  };

  return useMemo<ProposalSink>(
    () => ({
      nextRecordNumber,
      check: (d, extra, above) => {
        const waiting = (above ?? []).flatMap((a, i) => draftToTransactions(a, 0, `above-${i}`));
        const c = checkDraft(d, transactions, reference, extra && extra.length > 0 ? [...debts, ...extra] : debts, undefined, waiting);
        /*
         * A kind on none of the owner's lists is not added from a card, as the
         * Add form's picker offers only theirs: saved, it was a row no total
         * or filter finds (3 October 2026, `domain/onList.ts`).
         */
        const offList = offListProblem(d, reference);
        return {
          ok: c.ok && offList === "",
          problems: [...c.errors.map((e) => e.message), ...(offList ? [offList] : [])],
          warnings: c.warnings.map((w) => w.message),
          unusual: c.unusual?.times,
          split: c.repaymentSplit,
          ...(c.feesPaid ? { feesPaid: c.feesPaid } : {}),
        };
      },
      use: (d, cardId) => handlers.current.onUse(d, cardId),
      canUpdate: Boolean(input.onUpdate),
      update: (rows, by) => handlers.current.onUpdate?.([...rows], by ?? { actor: "ai", via: "ai_chat" }),
      canBudget: Boolean(input.onBudget),
      budget: (year, plan, changes) => handlers.current.onBudget?.(year, plan, changes),
      canAddDebt: Boolean(input.onAddDebt),
      addDebt: (debt) => handlers.current.onAddDebt?.(debt),
      exportFile: (ask) => handlers.current.onExport?.(ask),
      canSettle: Boolean(input.onSettle),
      settle: (debtId) => handlers.current.onSettle?.(debtId),
      bin: (id) => handlers.current.onBin(id),
      binMany: (ids) => handlers.current.onBinMany(ids),
      restoreItems: async (keys) => (await handlers.current.onRestoreItems?.(keys)) ?? null,
      binAgain: (done) => handlers.current.onBinAgain?.(done),
      canUpdateDebt: Boolean(input.onUpdateDebt),
      updateDebt: (debt) => handlers.current.onUpdateDebt?.(debt),
      go: (place) => handlers.current.onGo?.(place),
      tell: (words, action) => handlers.current.onTell?.(words, action),
      canPlan: Boolean(input.onSavePlan),
      savePlan: (plan, action, summary) => handlers.current.onSavePlan?.(plan, action, summary),
      /*
       * The handler answers null when it paid. `?? "cannot be reached"` read
       * that null as no handler: every plan paid from the chat said "Not paid:
       * The Planner cannot be reached from here." and left its card open to be
       * pressed again, paying twice (3 November 2026 process test).
       */
      payPlan: (plan, draft, settles) => (handlers.current.onPayPlan ? handlers.current.onPayPlan(plan, draft, settles) : "The Planner cannot be reached from here."),
      makeGoal: input.onMakeGoal ? (goal) => handlers.current.onMakeGoal?.(goal) ?? null : undefined,
      canSaveOwner: Boolean(input.onSaveOwner),
      saveOwner: (owner) => handlers.current.onSaveOwner?.(owner),
      canAddKind: Boolean(input.onAddKind),
      // Null when it was added, so never read through `??` (see payPlan above).
      addKind: (list, name) => (handlers.current.onAddKind ? handlers.current.onAddKind(list, name) : "Categories cannot be added from here. Open Settings, under Categories."),
      canRenameKind: Boolean(input.onRenameKind),
      // Null when it was done, as above.
      renameKind: (rename) => (handlers.current.onRenameKind ? handlers.current.onRenameKind(rename) : "Categories cannot be renamed from here. Open Settings, under Categories."),
      canAllocate: Boolean(input.onAllocation),
      // Null when it was saved: never read through `??`, which took that null for no handler (see payPlan above).
      allocate: (change) => (handlers.current.onAllocation ? handlers.current.onAllocation(change) : "Allocations cannot be changed from here. Open Budget, under Allocations."),
      /**
       * Save it, and say which number it got.
       *
       * ── Two faults, one cause ───────────────────────────────────────────
       *
       * `nextRecordNumber` is worked out from `transactions` and captured in
       * this closure, so it does not move until React has re-rendered with
       * the saved row in it. That is fine for one save and wrong for two in
       * the same tick, which is exactly what "Add the 7 ready" does: seven
       * rows off one statement all took the same record number.
       *
       * The owner saw the display half of it first, every card in a batch
       * showing 0505. The rows underneath were worse.
       *
       * `taken` counts the ones handed out since the last render, so numbers
       * advance within a batch, and the number is returned so the card can
       * show what it actually got rather than what is next.
       */
      add: (d, by) => addRows(d, by)?.[0]?.recordNumber ?? null,
      addRows: (d, by) => addRows(d, by),
    }),
    [transactions, reference, debts, nextRecordNumber],
  );
}
