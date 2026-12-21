/**
 * The assistant, beside the entry form.
 *
 * ── Two jobs, and how it works out which one you meant ────────────────────
 *
 * "How much did I spend on food" wants sentences. "I spent 500 at McDonalds"
 * wants a row. Both are typed into the same box, so the difference has to be
 * worked out rather than declared, and `domain/intent.ts` does it locally,
 * from the words, before anything is sent. Attaching a photo settles it
 * outright: a picture is always something to read.
 *
 * The guess is shown on a chip above the box, and one tap changes it. A
 * visible wrong guess you can correct beats an invisible right one, and it
 * means the wrong answer costs a tap instead of a round trip.
 *
 * This is the bug that made the feature useless: "I buy food ealier at
 * mcdonalds i spent 500" came back as "the data does not contain a record of
 * a PHP 500 food purchase", which is true, unhelpful, and precisely backwards.
 *
 * ── Reading the ledger before asking anything ─────────────────────────────
 *
 * "I spent 100 today buying load using maya" was answered with "What was it
 * for?", which the ledger could already answer: there are rows for load, they
 * have an item, a usual category, a usual wallet and a usual status.
 *
 * So `domain/infer.ts` runs first and fills what history can fill, counted,
 * with the reason shown on the card. Only what the ledger genuinely does not
 * know gets asked about.
 *
 * ── Asking rather than giving up ──────────────────────────────────────────
 *
 * "I have paid my load today" is an entry with one detail missing. It used to
 * come back as "the data does not include a figure for the load payment you
 * made today". Now it asks how much, holds what it already read, and puts the
 * card up when you answer. The answers are parsed on this device by
 * `domain/capture.ts`: reading "500" as five hundred pesos does not need a
 * model, and a round trip to be told so is a round trip wasted.
 *
 * ── The one thing it will never do ────────────────────────────────────────
 *
 * Write. There is no path from here to the database: the only writer is the
 * save handler, which runs when a person presses a button. A proposal is a
 * filled-in form that has not been submitted. Pressing Add on one runs the
 * identical `checkDraft` a typed entry runs, and the button is disabled while
 * that reports a problem, so an unreadable receipt cannot become a row by
 * being confident.
 *
 * That is a property of the wiring, not a promise in a prompt. The prompt says
 * it too, so a model asked to record something says it cannot rather than
 * pretending it did.
 *
 * ── Why the panel never grows ─────────────────────────────────────────────
 *
 * It is a fixed frame the height of the row, and everything scrolls inside it.
 * A first version stretched to fit its answer, which turned a narrow column
 * into a wall of text taller than the form beside it. A long answer, or five
 * proposals off one screenshot, changes what is in the box and never the shape
 * of the page.
 *
 * ── Why the history travels with the question ─────────────────────────────
 *
 * The endpoint keeps no conversation, on purpose: nothing accumulates on the
 * server and there is no session to leak. So a follow-up like "what about last
 * month" carries the last few turns with it, bounded, and the server still
 * treats every call as its own.
 */

import { raiseQuestion, raisesFromSave, raiseWords } from "../domain/budgetRaise";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button, Money } from "../components/primitives";
import { PlainBox } from "../components/PlainBox";
import {
  amend,
  applyReply,
  usualAmountFor,
  leftoverFigure,
  detectAlsoIn,
  matchItem,
  nextQuestion,
  type Blank,
} from "../domain/capture";
import { daysIn, readEntry, readParts, splitEntries } from "../domain/readEntry";
import { sameAsBefore, withoutAside, type RecentEntry } from "../domain/entryAside";
import { aboutLast, correctsSaved, discardedNamed, disputedFigure, pastedDiscarded } from "../domain/cardAgain";
import { namedIn, partsTheModelMissed, readTotals, totalWords, withSaidItem, withoutTheTotal, withoutTheWhole } from "../domain/entryTotals";
import { cashWallet, slipsIn, withdrawalSource } from "../domain/withdrawal";
import { cardAccount, cardSlipsIn } from "../domain/cardSlip";
import { checkCardSlips, refusalWords } from "../domain/proposal";
import { readReceipt } from "../domain/receipt";
import { Rich, withPeso } from "../components/Rich";
import {
  talksArithmetic,
  saysLatestIsWrong,
  detectRecall,
  detectSweep,
  findRows,
  sweepRows,
  wantsDiscardAll,
  wantsDiscardOpen,
  type Candidate,
  type RecallAction,
} from "../domain/recall";
import {
  buildChart,
  chartAbout,
  chartTopic,
  comparedPeriods,
  comparisonWorked,
  noPicture,
  periodsSaid,
  wantsBothDirections,
  chartDirection,
  chartAsText,
  chartInWords,
  isChartFollowUp,
  groupingOf,
  windowOf,
  versusPair,
  percentOf,
  asksChartColour,
  namesWindow,
  pointsAtScreen,
  asksForProse,
  wantsReport,
  wantsChart,
  presentationFor,
  drawReply,
  drawsBack,
  overTime,
  asksPie,
  narrowsChart,
  saysOverTime,
  wantsStatement,
  withoutTheFilePart,
  type Chart,
  type ComparedPeriods,
} from "../domain/charts";
import { asksForecast, BUDGET_PURPOSE, buildAllocationChart, buildMeasureChart, forecastEmptyWords, chartHelps, chartReading, chartsWorked, incomeWithDebt, inWords, localHint, measureOf, mergeHint, type ChartHint } from "../domain/chartAsk";
import { questionMeant } from "../domain/drawBack";
import { asksUpcoming, buildUpcomingChart, upcomingOf, upcomingWords } from "../domain/upcoming";
import { billNamed } from "../domain/billsAsk";
import { asKinds, asksBoth, buildNecessityChart, kindsNote, necessityAsked, necessitySplit, necessityWords } from "../domain/wantsAsk";
import { asksRunway, recentPace, runwayWords } from "../domain/runwayAsk";
import { asksWeekday, buildWeekdayChart, saysWindow, weekdaySplit, weekdayWords } from "../domain/weekdayAsk";
import { asksBiggestDay, asksDearest, dearestWords, eitherAsked, eitherWords } from "../domain/pickAsk";
import { rampFor } from "../components/charts";
import { Icon } from "../components/Icon";
import { AttachMenu } from "../components/AttachMenu";
import { readSmallTalk, smallTalkAnswer } from "../domain/smallTalk";
import { fileAsBefore } from "../domain/fileAsBefore";
import { asksAboutDeleted, deletedRows, deletedWindowIn, deletedWords, onlyAWindow } from "../domain/deletedAsk";
import { asksBinReview, binReview, binReviewWords, holdsBack } from "../domain/binReview";
import { asksSubscriptionStops, subscriptionStops, subscriptionStopWords, subscriptionsNamed } from "../domain/subscriptionStops";
import { creditWhatIf, creditWhatIfWords, readCreditWhatIf } from "../domain/creditWhatIf";
import { plansNamedAll, readScheduleAsk, schedulePlans, scheduleWords } from "../domain/plansSchedule";
import { certainEntry } from "../domain/entryCertain";
import { planWhatIfWords } from "../domain/planWhatIf";
import { answerChart, INVENTED_RULE, MADE_UP } from "../domain/answerChart";
import { asksChartIn, bareMeasure, forecastMeant, oneBar, sentencesOf } from "../domain/chartParts";
import { inferFromHistory } from "../domain/infer";
import { categoryLimits, monthBills } from "../domain/budgetView";
import { debtWalletDirection, emptyDraft, itemsFor, withDebtEffect } from "../domain/entry";
import { allPaidScope, correctsWhatWasSaid, detectIntent, entriesInside, isAdvice, isBudgetCommand, isEssay, isPlan, isQuestion, meantInstead, notMeantIn, plainlyDone, sayInstead, saysItHappened, saysItWasAQuestion, saysItWasAStatement, wantsThoseEntries, type Intent } from "../domain/intent";
import { isOpenBill, lastsWords, monthBrief, spendable } from "../domain/monthPlan";
import { expectedSaid, expectedState } from "../domain/expected";
import { savedAtMs } from "../domain/alerts";
import { localDay, timeInWords } from "../domain/dates";
import { asksRecall, recallFrom, recallWords } from "../domain/chatRecall";
import { asksWhyBelowZero, belowZero, belowZeroWords } from "../domain/belowZero";
import { asksWhatCovers, billsOnlyAsked, coverWith, coverWords, dueThings } from "../domain/coverWith";
import { asksCoverByWallet, lastPaidFrom, walletCover, walletCoverWords } from "../domain/walletCover";
import { asksMonthNeeds, asksWhereIncomingGoes, incomingWords, leftOutIn, monthNeeds, needsWords, saysAnswerWasWrong, whereIncomingGoes, type NeedKey } from "../domain/monthNeeds";
import { addsTheCard, asksPlanOpinion, planOpinion, priceSaid, readPlanCardChange, wishOpinion, type PlanOpinionFacts } from "../domain/planCard";
import { pictureDay } from "../domain/pictureDay";
import { asksToUseAi, quickAnswer, readQuickAsk } from "../domain/quickAsk";
import { financeAlerts } from "../domain/alerts";
import { billStatuses } from "../domain/bills";
import { spentFromLeft } from "../domain/leftOver";
import { readSettleAsk, settleLine } from "../domain/settleLine";
import { wholeRows } from "../domain/covers";
import { costOf, incomeOf } from "../domain/totals";
import { asksIncomeBudget, budgetFromIncome, checkSplit, holdToMoney, incomeBudget, incomeStillToCome, incomeBudgetWords, mostWords, overWords, readBudgetMove, readIncomePlan, answerMoveIn, type BudgetMove } from "../domain/incomeBudget";
import { asksBeforePlans, asksCarryOver, asksNextMonth, asksSafeToSpend, nextMonthWords, rateIn, safeWords } from "../domain/safeAsk";
import { challengedAnswer, challengesAnswer, everydayPrices } from "../domain/dayFit";
import { eatOutAnswer, mealPrice, readEatOutAsk } from "../domain/eatOutAsk";
import { billsAnswer, readBillsAsk } from "../domain/billsAsk";
import { goalAnswer, readGoalAsk } from "../domain/goalAsk";
import { readWeekAsk, weekAnswer } from "../domain/weekAsk";
import { asksLastTime, itemNamed, lastTimeAnswer, readLastTimeAsk } from "../domain/lastTimeAsk";
import { asksToRenameName, asksToSignOut, asksToStopBill, readGoAsk, settingsPlaceFor, type GoPlace } from "../domain/goAsk";
import { creditRoomAnswer, debtDetailChange, readDebtDetailAsk } from "../domain/debtDetailAsk";
import { numbersInWords, readReviewRowAsk, reviewRowAnswer } from "../domain/reviewAsk";
import { asksToShowHere, rowsNamedIn } from "../domain/shownHere";
import { activityAnswer, asksUndoLast, readActivityAsk } from "../domain/activityAsk";
import { activityStore } from "../data/activityStore";
import type { PlanAction } from "./useProposalSink";
import { PlanForm } from "./Planner";
import { entryImpact, limitLine } from "../domain/entryImpact";
import { NO_OWNER, normaliseOwner, OWNER_FIELD_LABEL, ownerAnswer, readOwnerAsk, type OwnerDetails } from "../domain/owner";
import { asSaving, asSavingWords, misfiledSaving, paysPlan, plansAsNow, checkPlan, inputOf, isSave, kindFromHistory, paysDebt, planPaidBy, makePlan, movePlan, plannedForBudget, plansSetAside, removePlan, reopenPlan, skipPlan, viewOf, walletToPayFrom, editPlan, plannedIn, planKinds, byWhen, countedWords, countsSentence, likelyPayments, linkPayments, unlinkPayment, planAgain, dueFor, whenOf, NO_DATE, type DueKind, type Plan, type PlanInput } from "../domain/planner";
import { alreadyPlannedWords, closedPlanWords, closedPlansWords, moveSaid, NO_DAY, plannedMonthWords, planNamed, planStatusWords, plansWords, readPlannerAsk, sumIn } from "../domain/plannerAsk";
import { splitPlanClause, withoutPlanClause } from "../domain/planClause";
import { asksForGoal, goalForPlan, type GoalForPlan } from "../domain/planGoal";
import { askAmountWords, asksToPlan, costHint, whenFor, namesIt, planInputFor, planLineIn, planLinesIn, readPlanIntent, readPlanLine, readSaveIntent, thingToPlan } from "../domain/planIntent";
import { asksAboutLimit, limitAnswer, limitLines } from "../domain/limitAsk";
import { borrowedMoney, lenderNames, ownIn } from "../domain/borrowed";
import { planWorked } from "../domain/planRate";
import { notPaidIn, notPaidWords, paidAlready, paidDraftFor, paperDueDay, pastDueWords, planToPay, saysItWasPaid, type NotPaid } from "../domain/notPaid";
import { classifyPaper, PAPER_KINDS, PAPER_WORDS, UNPAID, type PaperKind } from "../domain/paperKind";
import { maskNumbers, nearestTaught, paperEvent, papersFrom, printedIn, taughtFromCard, trainingFrom, wantsTraining, type TaughtPaper } from "../domain/paperMemory";
import { addressesEveryCard, asksToReadAgain, asksToRename, saysAllOfIt, saysOneWasMissed, POINTS_ELSEWHERE, startsNewEntry, titleFrom, walletInside, WORDED_AS_CORRECTION } from "../domain/capture";
import { asksCatchUp, asksWhetherAdded, balancesChecked, inLedgerOrNot } from "../domain/checkPicture";
import { kindSaidForAll } from "../domain/saidForAll";
import { modelLabel } from "../domain/modelName";
import { formatMoney, type Centavos } from "../domain/money";
import { describeFile, summariseFile } from "../domain/photoNote";
import { categoryFor, kindAsSaid, partsForCards, reconcile } from "../domain/reconcile";
import { kindsByLine } from "../domain/batchKinds";
import { isQuestionList, listWorked, questionLines, withoutDoneClaims } from "../domain/questionList";
import { readAgainst, statementAccount } from "../domain/statement";
import { useMediaQuery } from "./useMediaQuery";
import { ownNamesIn, senseStatementRows } from "../domain/statementSense";
import { allWalletBalances, totalSavingsBalance, totalWalletBalance, walletBalance, walletBalances } from "../domain/balances";
import {
  draftForClue,
  feeFixes,
  fixForClue,
  investigate,
  investigationWords,
  linesFromDrafts,
  readHistory,
  type Clue,
  type StatementLine,
} from "../domain/investigate";
import { buildSheet } from "../domain/statementSheet";
import { asksToAddTheDifference, differenceNextStep, namedForTheDifference, spreadForTheDifference } from "../domain/differenceFollowUp";
import { withoutFalseDenial } from "../domain/aiText";
import { ownFile, ownFileWords } from "../domain/ownFile";
import { planSheetForAsk } from "../domain/planSheet";
import { asksAboutAFile, exportWords, fileOfAnswer, readExportAsk, sheetRequestOf, statementBrief, statementWords, withCut, withSheet, type ExportAsk } from "../domain/exportAsk";
import { readInvestigateAsk, type InvestigateAsk } from "../domain/investigateAsk";
import { affordAnswer, followsUpDecision, goesByBalance, isAffordQuestion, readAffordAsk, recurringLaterAnswer, recurringNamed, usualCost } from "../domain/affordAsk";
import {
  duplicateHeadline,
  groupDuplicates,
  duplicatesOf,
  repeatsWithin,
  togetherAsOne,
  type Duplicate,
} from "../domain/duplicates";
import {
  classifyItem,
  extractProposals,
  itemsLastUsed,
  downSentence,
  MODEL_DOWN,
  routeMessage,
  type Intent as Routed,
} from "../data/aiClient";
import { checkWords, withCheckWords, type AnswerCheck } from "../domain/answerCheck";
import { budgetLineIn, completedCommand, suggestedCommands, withoutCommandLines } from "../domain/answerCommands";
import { chatStore } from "../data/chatStore";
import { readOriginal, readPicture } from "../data/ocr";
import { holdUpdates } from "../data/updateCheck";
import { useBackToClose } from "../data/backButton";
import { aiLogStore } from "../data/aiLogStore";
import { aiEvent, correctionsFrom, taughtFor, type AiEvent, type AiWhere, type AttachmentNote } from "../domain/aiLog";
import { clauseFor, followNamedKind, verifyReading } from "../domain/verify";
import { interestIfWords, readInterestIf } from "../domain/interestIf";
import { applyCreditConfirms, creditConfirmsIn } from "../domain/creditConfirm";
import { pairCreditPurchases } from "../domain/creditPurchase";
import { cashedOut, joinedCard } from "../domain/payback";
import { asksSetAside, imaginedWords, setAsideFor, setAsideWords } from "../domain/setAside";
import { isWhatIf } from "../domain/chatMeant";
import { feeForTransferSaid, feeHome, feeHomeWords, noFeeHomeWords } from "../domain/feeFor";
import { moneyImagined, readScenario, scenarioWords } from "../domain/scenarioCost";
import { onScreenTimeout } from "../data/onScreen";
import { fitItem, itemOnList } from "../domain/onList";
import { carded, cardsIn, drawn, drew, proposed, said, workingIn, type ChatMessage, type StoredCard } from "../domain/chat";
import { formatBytes, readFiles, totalBytes, type Attachment } from "../data/attachments";
import { useAi } from "./useAi";
import { currentScreen } from "./screenReport";
import { clearPick, currentPick, notePick } from "../chartPick";
import { asksAboutPick, pickAnswer, pickText } from "../domain/chartPick";
import { aboutTheScreen, screenText } from "../domain/screenContext";
import { figuresIn, parseAmount } from "../domain/money";
import { notEditable, transactionToDraft } from "../domain/entry";
import { notArrivedWords, placeSentMoney } from "../domain/destination";
import { carryWords, dayFigures, nextMonthStart, safeOverDays, yesterdayOf } from "../domain/monthPlan";
import { daysAskedAbout } from "../domain/safeAsk";
import { allocationMeant, allocationWords, asksAllocations, asksTimesLeft, followsAllocation, kindAsked, kindLeftWords, lineTalkedAbout, linesNamed, monthAsked, SAFE_RULE } from "../domain/allocationAsk";
import { readAllocationChange } from "../domain/allocationChange";
import type { AllocationChange } from "../domain/monthAllocation";
import { billPayWords, incomeIfWords, noSpendWords, readBillPayIf, readIncomeIf, readNoSpendDays, readSkipIf, skipWords } from "../domain/whatIfAsk";
import { monthAllocations, monthOfDay, monthWords } from "../domain/monthAllocation";
import { sameMoney, typedOnce } from "../domain/typedOnce";
import { readSavedAsk, savedAnswer } from "../domain/savedAsk";
import { debtAnswer, readDebtAsk } from "../domain/debtAsk";
import { bridgeAnswer, readBridgeAsk, type BridgeAsk } from "../domain/bridgeAsk";
import { periodOnly } from "../domain/spendAsk";
import { balanceFromPicture, interestFromPicture } from "../domain/interestFromPicture";
import { asksBudgetHistory, budgetChangeWords } from "../domain/settingsContext";
import { spreadCovered } from "../domain/covers";
import { rowSavedFor } from "../domain/formSaved";
import type { Draft } from "../domain/entry";
import type { Proposal } from "../domain/proposal";
import { choicesFor, effectsFor, feeWasOwed, interestOnTop, netWorth, outstandingOf, owedChange, asAmountAndFees, owedParts, parentOf, positionsOf, withFeeCounted, withFeesPaid, feeReadTwice, type Debt, type DebtEffect } from "../domain/debt";
import { planDebtLines } from "../domain/planDebt";
import { BEHALF_EFFECTS, BEHALF_SIDE_LABEL, ON_BEHALF, effectInline, effectLabel, effectMeaning, type BehalfSide } from "../domain/debtWords";
import { debtCardIntro } from "../domain/debtSentence";
import { splitsWhose } from "../domain/behalfFor";
import { entryLineIn } from "../domain/intent";
import { fillDebt, personDebt } from "../domain/debtFill";
import { foldInterestWith } from "../domain/interestFold";
import { afterFigureChange } from "../domain/cardEdit";
import { currentNotes } from "../domain/cardNotes";
import { accountIn, interestFromBalance } from "../domain/interestAsk";
import { saysWhen } from "../domain/when";
import { describedAs, lessonsFrom } from "../domain/learning";
import { AmountInput, Field as FormField } from "../components/forms";
import type { Provenance } from "../domain/activity";
import { imageLimits, type AppSettings } from "../domain/settings";
import type { BudgetYear, Budgets, DeletedTransaction, IsoDate, ReferenceLists, Transaction } from "../domain/types";
import { changeWords, planEdit, readEditAsk, type EditPlan } from "../domain/chatChanges";
import {
  asksRatherThanTells,
  confirmsProposal,
  isBudgetForm,
  namesBudgetCommand,
  limitKinds,
  limitTalk,
  planBudget,
  proposedBudgetIn,
  readBudgetTotal,
  tracksIn,
  proposedMonthIn,
  readBudgetAsk,
  namesMoneyFigure,
  saysMoneyMoved,
  spanIn,
  swappedMonthIn,
  type BudgetAsk,
  type BudgetPlan,
  type CardFigures,
  editedAsk,
} from "../domain/budgetAsk";
import { readSpendAsk, spendAnswer } from "../domain/spendAsk";
import { paceAnswer, readPaceAsk } from "../domain/paceAsk";
import { earnAnswer, readEarnAsk } from "../domain/earnAsk";
import { readLedgerSearch, searchLedger } from "../domain/ledgerSearch";
import { adviceMonthIn, adviceWords, asksBudgetAdvice, asksShortBudget, asksForTheSplit, budgetAdvice, expectedIncomeIn, judgeWords, judgesSetBudget, keepWords, needWords, newestBudgetChange, savingsGoalIn, type BudgetAdvice } from "../domain/budgetAdvice";
import { aheadMonthIn, asksWhatItNeeds, plannedSpendIn } from "../domain/plannedSpend";
import { asksAboutSignIn, asksSettingsChange, howItWorksAnswer, asksWhatChartsExist, capabilitiesAnswer, chartsAnswer, settingsReplyFor, SIGN_IN_IS_GOOGLE, wantsCapabilities, withAccountWord } from "../domain/assistantScope";
import { assessMonthFor, budgetForMonth, budgetForYear } from "../domain/budget";
import { addDays, daysInMonth, daysLeftInMonth, formatMedium, lastOfMonth, MONTH_NAMES } from "../domain/dates";
import { chatHistory, earlierSessions, keepInMind } from "../domain/memory";
import { alikeKey, answerCard, cardAnswerNote, cardQuestion, confirmsIncome, keepTheMoney, looksLikeAnswer, pendingChoices, SKIP_CARD, STOP_ASKING, whatChanged, type CardToAsk, type LineToName } from "../domain/cardQuestions";
import { discardedWords } from "../domain/discarded";
import { outlookFor } from "../domain/outlook";
import { withCommandWordsFixed } from "../domain/typos";
import { asksForWrongRows, asksWhetherToDelete, flaggedRows } from "../domain/integrity";
import { consistentRow, reviewFixes } from "../domain/reviewFixes";
import { editImpact } from "../domain/editImpact";

/**
 * What the panel is allowed to do with a proposal.
 *
 * Deliberately narrow. The panel cannot save; it can ask the form to check a
 * draft, to load one, or to save one, and every one of those is implemented
 * in `AddTransaction` with the same functions the form itself uses.
 */
export interface ProposalSink {
  /** `extraDebts`: someone new the card will add in the same tap, so the check knows them. */
  readonly check: (draft: Draft, extraDebts?: readonly Debt[]) => {
    readonly ok: boolean;
    readonly problems: readonly string[];
    readonly warnings: readonly string[];
    /** Far larger than any row of its kind: how many times. The card asks twice before adding it. */
    readonly unusual?: number | undefined;
    /** A debt payment's two parts, what lowers the balance and what is interest. */
    readonly split?: { readonly principal: number; readonly interest: number } | undefined;
    /** What was borrowed plus the interest and fees already owed, read as one payment (`withFeesPaid`). */
    readonly feesPaid?: { readonly fees: number; readonly total: number } | undefined;
  };
  /** Put it in the form, for a correction before saving. */
  readonly use: (draft: Draft, cardId?: string) => void;
  /**
   * Save it, through the same path a typed entry takes.
   *
   * `by` records where it came from. It defaults to the assistant, because
   * that is what this panel is, and it is a record of what happened rather
   * than a permission to do it.
   */
  readonly add: (draft: Draft, by?: Provenance) => number | null;
  /** The same, with the rows it saved: a plan they look like the payment of is offered after (`planPaidBy`). */
  readonly addRows?: ((draft: Draft, by?: Provenance) => readonly Transaction[] | null) | undefined;
  /**
   * Move a row to the bin, and bring one back.
   *
   * Both are the app own handlers. A delete here is the same soft delete the
   * Database screen does: the row moves to the Bin with deletedAt set and
   * nothing is ever removed, which is what makes acting on a sentence about
   * deleting acceptable at all.
   */
  readonly bin: (id: string) => void;
  /**
   * Several at once, as one move with one record of it.
   *
   * Not a loop over `bin`. Forty rows through that is forty state updates and
   * forty toasts where the last one wins, which is how "delete all data
   * entered by ai" would report itself as having removed one row.
   */
  readonly binMany: (ids: readonly string[]) => void;
  readonly restore: (id: string) => void;
  /** The number this entry would take, shown before it is saved. */
  readonly nextRecordNumber: number;
  /** Whether saved rows can be corrected from here. */
  readonly canUpdate: boolean;
  /** Correct saved rows, through the app's own correction path. */
  readonly update: (rows: readonly Transaction[], by?: Provenance) => void;
  /** Whether a budget can be set from here. */
  readonly canBudget: boolean;
  /** Replace a year's budget, as the Budget screen does. */
  readonly budget: (year: number, plan: BudgetYear, changes: readonly string[]) => void;
  /** Whether a person or lender can be added to the debt list from here. */
  readonly canAddDebt: boolean;
  /** Add someone to the debt list, as the Add form's "Someone new" does. */
  readonly addDebt: (debt: Debt) => void;
  /**
   * Hand over a file, the way the buttons on Settings and Statements do.
   *
   * The owner asked for every part to be reachable by saying it, and export
   * was the one that was not: a backup lives on Settings, a spreadsheet of
   * everything lives beside it, and a statement for one month lives on a
   * third screen. It goes to the browser's own download and nowhere else.
   */
  readonly exportFile: (ask: ExportAsk) => void;
  /** Whether a line can be cleared from here, and the clearing itself (domain/settleLine.ts). */
  readonly canSettle?: boolean | undefined;
  readonly settle?: ((debtId: string) => void) | undefined;
  /** Several rows out of the bin at once, as one move. */
  readonly restoreMany?: ((ids: readonly string[]) => void) | undefined;
  /** Whether a line's details can be saved from here, and the saving (domain/debtDetailAsk.ts). */
  readonly canUpdateDebt?: boolean | undefined;
  readonly updateDebt?: ((debt: Debt) => void) | undefined;
  /** Open a screen (domain/goAsk.ts). Changes nothing. */
  readonly go?: ((place: GoPlace) => void) | undefined;
  /** The Planner (docs/16-PLANNER.md): save a plan, or pay one. */
  readonly canPlan?: boolean | undefined;
  readonly savePlan?: ((plan: Plan, action: PlanAction, summary: string) => void) | undefined;
  readonly payPlan?: ((plan: Plan, draft: Draft, settles: boolean) => string | null) | undefined;
  /** A goal for a plan, made when its card is pressed (domain/planGoal.ts). */
  readonly makeGoal?: ((goal: GoalForPlan) => { readonly id: string; readonly name: string } | null) | undefined;
  /** The owner's details (Settings, Data, You; domain/owner.ts). */
  readonly canSaveOwner?: boolean | undefined;
  readonly saveOwner?: ((owner: OwnerDetails) => void) | undefined;
  readonly canAllocate?: boolean | undefined;
  /** Why it was refused, or null when it was saved. */
  readonly allocate?: ((change: AllocationChange) => string | null) | undefined;
}

/** A person's or lender's line about to be cleared in one step. See domain/settleLine.ts. */
interface Settling {
  readonly kind: "settle";
  readonly debtId: string;
  readonly words: string;
  readonly action: string;
  readonly state: "open" | "applied" | "discarded";
  readonly cardId?: string;
  /**
   * A detail of the line changed rather than the line cleared: its limit,
   * due day or billing day (domain/debtDetailAsk.ts). `next` and `before`
   * live in this session only, so one that comes back from the record is
   * shown and never applied blind.
   */
  readonly detail?: { readonly label: string; readonly now: string; readonly then: string; readonly next?: Debt; readonly before?: Debt };
  /**
   * A plan added, changed or paid from the chat (domain/plannerAsk.ts). The
   * rows are what the card shows; `save` and `pay` live in this session
   * only, so a card that comes back from the record is shown, not applied.
   */
  /** A part of the owner's details changed from the chat; `next` lives in this session only. */
  readonly owner?: { readonly next?: OwnerDetails };
  /**
   * An allocation added, changed, extended, stopped, removed, put back or
   * marked done from the chat (domain/allocationChange.ts). `change` lives in
   * this session only: a card that comes back from the record is shown, not
   * applied, and App checks it again when it is pressed.
   */
  readonly allocation?: { readonly rows: readonly { readonly label: string; readonly value: string }[]; readonly change?: AllocationChange };
  readonly planner?: {
    readonly rows: readonly { readonly label: string; readonly value: string }[];
    readonly save?: { readonly plan: Plan; readonly action: PlanAction; readonly summary: string; readonly before?: Plan | undefined } | undefined;
    readonly pay?: { readonly plan: Plan; readonly draft: Draft; readonly settles: boolean } | undefined;
    /** A goal to make for the plan when the card is pressed, never before (owner, 27 October 2026). */
    readonly goal?: GoalForPlan | undefined;
  };
}

/** Saved entries about to change: each one before, and after. */
interface Changing {
  readonly kind: "change";
  readonly plan: EditPlan;
  readonly state: "open" | "applied" | "discarded";
  /** Fixes of one row that exclude each other: applying one sets the others aside. */
  readonly group?: string;
  /** A fix's own heading and what it does, said inside the card rather than in a message above it. */
  readonly title?: string;
  readonly note?: string;
  /** What must be true for it to be right, shown apart. */
  readonly onlyIf?: string;
  /** Stable across a refresh. See `DebtChoice.cardId`. Given by `say` when missing. */
  readonly cardId?: string;
  /**
   * Came back from the record: the row ids and the fields that change, read
   * against the ledger as it is now rather than as it was when this was said.
   */
  readonly restored?: StoredChange;
}

/** A budget about to change. */
interface Budgeting {
  readonly kind: "budget";
  readonly plan: BudgetPlan;
  readonly state: "open" | "applied" | "discarded";
  /** What was asked, so an open card that comes back is worked out again against today's budget. */
  readonly ask?: BudgetAsk;
  readonly cardId?: string;
  /** Came back from the record. An open one is planned again before it can be applied. */
  readonly restored?: boolean;
  /** Where the figures came from, under the table: the income they are held to, a different figure the answer said. */
  readonly note?: string;
  /** Changed on the card by the owner. */
  readonly edited?: boolean;
}

/** A file the owner asked for, waiting to be saved. */
interface Exporting {
  readonly kind: "export";
  readonly ask: ExportAsk;
  readonly state: "open" | "applied" | "discarded";
  readonly cardId?: string;
}

/** A change card as it is kept: ids and fields, never whole rows. */
interface StoredChange {
  readonly rows: readonly {
    readonly id: string;
    /** The changed fields as they were. */
    readonly b: Partial<Transaction>;
    /** The changed fields as they will be. */
    readonly a: Partial<Transaction>;
  }[];
  readonly refused: readonly { readonly id: string; readonly reason: string }[];
}

interface Said {
  readonly kind: "you" | "assistant";
  readonly text: string;
  /**
   * The app's own working behind a model's answer: every figure it was
   * built on, as the device worked them out, opened with "Show the app's
   * working" (owner, 10 November 2026: "fast but still think deep and can
   * share detailed and accurate results"). Kept with the answer in the
   * record, so a refresh brings it back (`chat.ts`, `said`).
   */
  readonly working?: string | undefined;
  /**
   * Every peso figure in a model's answer, checked against the app's own
   * (`useAi.ts`, `checkApart`): said on a line of its own under the answer,
   * where it can be read without opening anything (owner, 10 November 2026:
   * "the Show the app's working is so confusing ... I need to expand it").
   */
  readonly checked?: AnswerCheck | undefined;
  /**
   * An answer with its second look still running (`useAi.ts`, `onRevised`):
   * shown, not yet written to the record, so whichever is final is the one
   * kept, and the conversation reads as one answer, not two (owner, 10
   * November 2026: "It gives me 2 response ... why 2 response?").
   */
  readonly held?: string | undefined;
  /**
   * What any attached photos turned out to be, one line each.
   *
   * The photo itself lives in `shown` and only for this session: an image is
   * never stored. On a refresh `shown` is gone and the message read as
   * somebody saying nothing about nothing, so these are what comes back in
   * its place, and they are what is written to the database.
   */
  readonly described?: readonly string[];
  /**
   * True for a line that only makes sense beside something transient.
   *
   * "One entry. Check it, then add it." and "Which one did it come out of?"
   * both refer to a card or a question that lives only in this session. The
   * lines were being stored and the cards were not, so a reload brought back
   * a conversation full of instructions pointing at nothing.
   *
   * They were said, read back to the model as history, and never written
   * down. Every card is kept now, so these are written like any other line
   * and come back beside the card they point at. The flag stays as a label
   * on the line; nothing reads it to leave a line out any more.
   */
  readonly ephemeral?: boolean;
  /** Assistant turns: which model, or that this device wrote it. */
  readonly from?: string;
  /** A screen this answer offers to open, as a button under it (domain/goAsk.ts). Not kept across a refresh. */
  readonly go?: GoPlace;
  /**
   * The question this answer failed to answer, for its Try again button
   * (27 October 2026, the owner: "what happen if a promnt is not answered
   * like is there an option to try again??").
   */
  readonly retry?: string;
  /**
   * The pictures that went with it, for this session only.
   *
   * A row of filenames tells you what you sent; the pictures show you, which
   * is the point of having sent them. Kept in memory and never written: the
   * database gets a description (`domain/aiLog.ts`), not the bytes.
   */
  readonly shown?: readonly Attachment[];
}

/**
 * Rows found by a sentence about deleting or restoring one.
 *
 * Never acted on by itself. It is a list to look at with a button beside each
 * one, because a sentence that matches three rows must not pick one, and
 * binning the wrong entry is a quiet loss even when it is recoverable.
 */
interface Found {
  readonly kind: "found";
  /**
   * `edit` loads the row into the form rather than binning it.
   *
   * The routing already recognised "edit the last one" and then handed it to
   * the finder, which only knew how to bin and restore, so the button said
   * "Move to bin" for a request to change something.
   */
  readonly action: RecallAction | "edit";
  readonly candidates: readonly Candidate[];
  /** An edit list that also offers the bin: "that last entry is a mistake" can mean either. */
  readonly alsoBin?: boolean;
  /** The app's checks' list, Needs review: each row says what to do. */
  readonly review?: boolean;
  /** A whole named set, so the card offers one button for all of them. */
  readonly sweep?: boolean;
  /** Ids already acted on, so a button does not offer the same row twice. */
  readonly done: readonly string[];
  readonly cardId?: string;
  /**
   * Came back from the record: which rows, and why each matched.
   *
   * The rows are looked up in the ledger and the bin when the list is drawn,
   * not when it is loaded, because the conversation comes back before the
   * ledger has finished arriving, and a list resolved then would be empty.
   */
  readonly restored?: readonly { readonly id: string; readonly why: readonly string[] }[];
}

/** A chart the owner asked to see. */
interface Drawn {
  readonly kind: "chart";
  readonly chart: Chart;
}

/**
 * A debt movement, waiting on the two things nobody may guess.
 *
 * The credit line and the effect are not in a sentence, and reading either
 * wrong misfiles borrowing as income: that mistake put PHP 5,450 of borrowed
 * money into the income line for eight months. So they are chosen, not
 * inferred, and they are chosen here rather than by sending you to the form.
 */
interface DebtChoice {
  readonly kind: "debt";
  readonly draft: Draft;
  /** Settled is saved; discarded is thrown away, and is never said to be in the Database. */
  readonly state: "open" | "settled" | "discarded";
  /** Someone the sentence named who is not on the debt list yet, offered as a button. */
  readonly newPerson?: string | undefined;
  /**
   * What the reading found, said on the card: "₱X of fees from the screen
   * added", "#0090 was saved without these fees". A debt card showed only its
   * fixed line, so a fee card said nothing about which borrowing it was for
   * (owner's 18 November 2026 backup, replayed).
   */
  readonly notes?: readonly string[] | undefined;
  /**
   * Stable across a refresh, so the record can say what became of this card.
   *
   * The array index cannot do this job: it identifies a card within one
   * render and means nothing to the next session. Every state change writes
   * a message carrying this id, and the last one wins on load.
   */
  readonly cardId: string;
}

interface Offered {
  readonly kind: "proposal";
  /**
   * What was read, and it never changes.
   *
   * This is the way back. It used to be overwritten while the card followed
   * the form, which destroyed the only copy of the entry as it was first
   * read: switching Transfer to Spending by accident cleared the wallet and
   * the status, the card followed it down, and "Put back in the form" had
   * nothing left to put back.
   */
  readonly proposal: Proposal;
  /**
   * What the form holds right now, while this card is the one in it.
   *
   * Separate from `proposal` on purpose. The card shows this, and adds this,
   * because it is what you can see; but the original above survives
   * underneath it, so an accidental change is always undoable.
   */
  readonly live?: Draft | undefined;
  /**
   * `used` keeps the card. Sending it to the form used to replace it with one
   * line of text, so the thing you had just asked to look at disappeared at
   * the moment you asked to look at it. It stays, marked, with its buttons
   * gone.
   */
  readonly state: "open" | "added" | "used" | "discarded" | "taught";
  /**
   * The picture it was read off, for teaching the paper reader: its kind as
   * the trained reader saw it and what the phone read, numbers masked.
   * `teach` when the message asked to train rather than add, so the card
   * keeps an example instead of adding a row (`domain/paperMemory.ts`).
   */
  readonly paper?: { readonly kind: PaperKind; readonly text: string; readonly teach: boolean } | undefined;
  /**
   * When it was sent to the form, so a save in the form is matched only to
   * a card sent before it, never to one sent after (`lastSaved`).
   */
  readonly usedAt?: number;
  /**
   * The number this card's row was actually given, once it has one.
   *
   * Absent while the card is open, because it does not have one yet: what is
   * shown then is a prediction, worked out from where the card sits in the
   * stack. Fixed the moment it saves, so a settled card stops following a
   * figure that has moved on to the next entry.
   */
  readonly recordNumber?: number;
  /** Stable across a refresh. See `DebtChoice.cardId`. */
  readonly cardId: string;
}

type Turn = Said | Offered | Found | Drawn | DebtChoice | Changing | Budgeting | Exporting | Settling;

/** How an answer that never came starts, so a reload can find it and give it back its Try again. */
const NOT_ANSWERED = "That one was not answered:";

/** The longest a question waits for the AI before it is called off with Try again under it. */
const CHAT_DEADLINE_MS = 60_000;
/** "give me it again", "redo the entry", "do it again": the cards just discarded, made again. */
const AGAIN =
  /\b(?:(?:retry|redo|reopen|bring\s+back|give\s+(?:me\s+)?back)\s+(?:the\s+|that\s+|my\s+)?(?:discard(?:ed)?|last|thrown[\s-]?away|closed)\s*(?:entry|entries|card|cards|one|ones)?|give\s+(?:me\s+)?(?:it\s+|that\s+|them\s+|the\s+(?:entry|entries|card|cards)\s+)?again|(?:re)?do\s+(?:it|that|them|the\s+(?:entry|entries|card|cards))\s+again|redo\s+(?:it|that|them|the\s+(?:entry|entries|card|cards))|make\s+(?:it|them|the\s+(?:entry|entries|card|cards))\s+again|ulitin)\b/i;

/**
 * The message whose cards were all just discarded, for "give me it again":
 * the last cards in the conversation, discarded, and the owner's message
 * before the first of them. Null when the last card was kept or is still
 * open, so a card nobody discarded is never made twice.
 */
function messageOfDiscarded(turns: readonly Turn[]): string | null {
  let first = -1;
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const t = turns[i] as Turn;
    if (isSaid(t)) {
      if (t.kind === "you" && first >= 0) return t.text.trim() || null;
      continue;
    }
    if (isChart(t)) continue;
    if (!isOffer(t) || t.state !== "discarded") return null;
    first = i;
  }
  return null;
}

/** "I mean allocation", "allocation not budget", "not the budget, the allocation". */
const MEANT_ALLOCATION =
  /^\s*(?:no[,.!]?\s+)?(?:i\s+)?(?:mean|meant)\s+(?:the\s+)?(?:\w+\s+)?allocation\b|^\s*(?:the\s+)?(?:\w+\s+)?allocation\s+(?:not|hindi)\s+(?:the\s+)?budget\b|^\s*not\s+(?:the\s+)?budget\b[^.?!]{0,20}\ballocation\b/i;

/** How long an answer waits on its second look before it is said as it is (`settleHeld`). */
const SECOND_LOOK_WAIT_MS = 15_000;

/** Words a question is never about, however often the entries use them. */
const SUBJECT_STOP = new Set(
  // "break down": "Down" was taken as the subject of a trend after a breakdown (3 November 2026, and 31 October before it).
  "the and for with from that this what how much many can could would should will did does have has had was were are you your my mine our today yesterday tomorrow tonight morning usual usually last time times month months week weeks year years day days spend spent spending pay paid buy bought afford cost costs money budget going based consistent see trend chart show again more less also just only really like want need get got make made take took give gave keep left still about over under into onto then than when where which who why not yes okay please pls lang naman yung ang mga sa ng na po break down breakdown categories category kinds kind items item expenses expense budgeting total totals pie bars graph income revenue earned saved savings so me do".split(" "),
);

const isOffer = (t: Turn): t is Offered => t.kind === "proposal";

/** A card read off a picture or a statement, rather than from something typed. */
const readOffPicture = (p: Proposal): boolean =>
  // "user text" is what a model's card from a typed message is sourced to, kept by cards saved before `typed` was.
  // "the difference" is worked out from the ledger: a card from it was never in a picture (3 October 2026).
  !p.typed && !/^(user text|this message|the difference|balance\b)/i.test(p.sourceRef.trim()) && (!p.said || /\b(image|picture|photo|screenshot|receipt|statement|part \d)/i.test(p.sourceRef));
const isFound = (t: Turn): t is Found => t.kind === "found";
const isChart = (t: Turn): t is Drawn => t.kind === "chart";
const isDebt = (t: Turn): t is DebtChoice => t.kind === "debt";
const isChanging = (t: Turn): t is Changing => t.kind === "change";
const isBudgeting = (t: Turn): t is Budgeting => t.kind === "budget";
const isExporting = (t: Turn): t is Exporting => t.kind === "export";
const isSettling = (t: Turn): t is Settling => t.kind === "settle";

/**
 * A card still waiting, as it reads once it is thrown away; null for anything else.
 *
 * A debt card is discarded like any other. It used to be "settled", the
 * word for saved, so a cleared card was recorded as "Added: 2026-10-06 Debt
 * PHP 600.00" with nothing saved (backup of 7 October 2026, three cards).
 */
function closedCard(t: Turn): Offered | DebtChoice | Changing | Budgeting | Exporting | Settling | null {
  if (isOffer(t)) return t.state === "open" ? { ...t, state: "discarded" } : null;
  if (isDebt(t)) return t.state === "open" ? { ...t, state: "discarded" } : null;
  if (isChanging(t) || isBudgeting(t) || isExporting(t) || isSettling(t)) return t.state === "open" ? { ...t, state: "discarded" } : null;
  return null;
}

/**
 * A turn that is actually words, said by one of us.
 *
 * ── The bug this replaces ─────────────────────────────────────────────────
 *
 * The conversation sent to the model was built by *subtracting*: everything
 * that is not a proposal, or not a proposal and not a chart. Written that way
 * it is wrong the moment a new kind of turn is added, and it was: cards,
 * charts, found lists and debt cards all carry no `text`, so they arrived as
 *
 *     found: undefined
 *     chart: undefined
 *
 * with a role the model has never been told about. That is what "it does not
 * read the chat" was. It was reading it, and half of what it read was noise
 * from this function.
 *
 * Positive, not negative. A turn is history when it is words, and a kind of
 * turn added later has to opt in rather than leak in.
 */
const isSaid = (t: Turn): t is Said => t.kind === "you" || t.kind === "assistant";

/**
 * A question about what was spent or earned: the kind a chart or a table can
 * show. Not one about cooking that happens to say "my budget 500", which was
 * offered a chart (21 October 2026).
 */
/**
 * A figure on a chart drawn in the chat, written the way every answer and
 * screen writes money ("₱1,250.40"). It said "PHP 1,250.40" over an answer
 * saying "₱1,250.40", and the two read as different results (owner, 17
 * December 2026). `chartLabel` keeps "PHP" for the words handed to the model.
 */
const chartMoney = (c: number): string => formatMoney(c);

const aboutMoney = (q: string): boolean =>
  /\b(?:spend\w*|spent|expens\w*|gastos|gastusin|income|earn\w*|revenue|received|bills?|subscriptions?|where (?:did )?(?:my |the )?money)\b/i.test(q) &&
  !/\b(?:recipes?|cook\w*|luto\w*|lutuin)\b/i.test(q);

/** "I want to see that in figures", "show it in numbers", "as a table": the last answer's figures, laid out. */
const asksForFigures = (q: string): boolean => {
  const t = q.trim().replace(/[.!?]+$/, "");
  return t.split(/\s+/).length <= 9 && /\b(?:figures|numbers|digits|table|breakdown)\b/i.test(t) && /\b(?:that|it|this|them|those|in|as)\b/i.test(t) && !/\d/.test(t) && !aboutMoney(t);
};

/** The conversation, as the model should see it: words, in order, no gaps. */
const spokenHistory = (turns: readonly Turn[], most: number) =>
  turns
    .filter(isSaid)
    .filter((t) => t.text.trim() !== "")
    .slice(-most)
    .map((t) => ({ role: t.kind, text: t.text.length > 500 ? `${t.text.slice(0, 500)}...` : t.text }));

/**
 * How much of the thread goes back with each question.
 *
 * Enough to follow a pronoun, not so much that a long session quietly grows
 * every request until it hits the token limit.
 */
/**
 * What a stored card's message says it is.
 *
 * The encoded half is for rebuilding the card. This half is for a reader, and
 * for the model when the turn goes back as history: "Added: 2026-09-05
 * Spending Food PHP 500.00" is a fact about the ledger, where "New entry"
 * would be a fact about a form nobody can see any more.
 */
/**
 * The destination that is not an account.
 *
 * Money sent to another person leaves the accounts, which this ledger books
 * as a Money Send: the whole amount counts as spending rather than just the
 * fee. It is a choice about the row, not a wallet, so it is a label here and
 * never a value that could be mistaken for one of the owner's accounts.
 */
const SOMEONE_ELSE = "Someone else";

const CARD_WORD: Record<string, string> = {
  open: "New entry",
  added: "Added",
  used: "Sent to the form",
  discarded: "Discarded",
  settled: "Added",
  applied: "Applied",
};

/**
 * A card id, stable across a refresh.
 *
 * The clock plus a counter, like message ids: two cards off one statement
 * land in the same millisecond, and a collision would merge two entries into
 * one on the next load.
 */
let cards = 0;
const newCardId = (): string => {
  cards += 1;
  return `c-${Date.now()}-${cards.toString(36)}`;
};

/**
 * A stored card, back into a turn on screen.
 *
 * Defensive about what comes out of the database: this is JSON written by an
 * older build of the app, and a field that used to exist may not any more.
 * Everything missing falls back to something safe rather than throwing, since
 * one bad card must not take the whole conversation down with it.
 */
/**
 * The conversation as stored, back into turns: the said lines in order, and
 * each card once, where it first appeared, in the state it ended in.
 */
/** This device's last question, so a load can tell its own unanswered one at once (`lostQuestion`). */
const ASKED_HERE = "fms-asked-here";
/** Past the minute an answer is given, so a question another device is still answering is left to it. */
const UNANSWERED_AFTER_MS = 2 * 60_000;
/**
 * Questions asked since this page was loaded. A chat drawn again without a
 * reload (the Add screen's, after the floating one) may have the answer
 * still on its way, so only a load after the page was thrown away says at
 * once that one was lost.
 */
const askedThisLoad = new Set<string>();

/**
 * What every chat drawn on this page is doing, shared between them.
 *
 * The owner, 2 December 2026, on a computer, the Add screen's chat: "I switch
 * tab or change from a to b then this happen", the question with "Not
 * answered. Nothing was saved from it." under it. A computer has two chats on
 * one conversation, the floating one and the Add screen's, and a screen
 * change throws one away and draws the other. A question keeps going after
 * its chat is gone and its answer is saved, but the chat drawn next knew
 * nothing of it: it called the question unanswered, with Try again, while
 * the answer was on its way, and never showed the answer when it came, since
 * a message this page writes is not read back as another device's
 * (`chatStore.watch`). Each chat now says here what it is answering, and
 * each message it keeps, so the others wait for it and show it.
 */
type PageNews = { readonly kind: "answering" } | { readonly kind: "kept"; readonly by: string };
const pageChats = {
  /** Messages being answered, by the chat answering them, and since when. */
  answering: new Map<string, { readonly count: number; readonly since: number }>(),
  hearing: new Set<(news: PageNews) => void>(),
  drawn: 0,
};
/** Past this, an answer still counted as on its way is taken as lost: every request gives up long before. */
const ANSWERING_AT_MOST_MS = 5 * 60_000;
function tellPage(news: PageNews): void {
  for (const hear of [...pageChats.hearing]) hear(news);
}
/** Whether a chat on this page other than `me` is answering something (any chat, for `me` of ""). */
function answeringElsewhere(me: string): boolean {
  const now = Date.now();
  for (const [by, at] of pageChats.answering) if (by !== me && at.count > 0 && now - at.since < ANSWERING_AT_MOST_MS) return true;
  return false;
}
function countAnswering(me: string, by: 1 | -1): void {
  const was = pageChats.answering.get(me);
  const count = Math.max(0, (was?.count ?? 0) + by);
  if (count === 0) pageChats.answering.delete(me);
  else pageChats.answering.set(me, { count, since: by > 0 || !was ? Date.now() : was.since });
  tellPage({ kind: "answering" });
}

/**
 * A question the app was closed on: the conversation ends with it, and no
 * answer is coming. The owner, 2 December 2026: "the ai like if I close it
 * or switch to another tab or something it is failing even in phone". A
 * phone may throw a page away while it is out of sight, and the question
 * came back with nothing under it and no way to ask again. It gets the
 * Try again a failed answer has.
 *
 * Only for a question this device asked, or one old enough that nothing is
 * still answering it: the other device may be.
 */
function lostQuestion(all: readonly ChatMessage[], rebuilt: readonly Turn[]): string | null {
  const last = all[all.length - 1];
  const shown = rebuilt[rebuilt.length - 1];
  if (!last || last.role !== "you" || shown?.kind !== "you" || !last.text.trim()) return null;
  // Another chat on this page is still answering: it is not lost.
  if (answeringElsewhere("")) return null;
  let mine = false;
  try {
    mine = !askedThisLoad.has(last.text) && window.localStorage.getItem(ASKED_HERE) === last.text;
  } catch {
    // Not known here: the age decides.
  }
  const age = Date.now() - Date.parse(last.at);
  return mine || age > UNANSWERED_AFTER_MS ? last.text : null;
}

function rebuildThread(all: readonly ChatMessage[], since: string | null): Turn[] {
  const history = since ? all.filter((m) => m.at > since) : [...all];

  /**
   * Cards come back where they were, in the state they ended in.
   *
   * A card that changed wrote a second message with the same id, so
   * the final state is worked out first and the card is then emitted
   * once, at its first appearance. Without that, a card added after
   * three corrections would come back four times.
   */
  const final = cardsIn(history);
  const rebuilt: Turn[] = [];
  const done = new Set<string>();

  for (const m of history) {
    const chart = drawn(m) as Chart | null;
    if (chart) {
      rebuilt.push({ kind: "chart", chart });
      continue;
    }

    // `carded` rather than JSON.parse: a malformed card must lose
    // that one card, not the whole conversation.
    const here = carded(m);
    const stored = here ? final.get(here.id) : undefined;
    if (stored) {
      if (done.has(stored.id)) continue;
      done.add(stored.id);
      rebuilt.push(turnFromCard(stored));
      continue;
    }

    // A failed answer comes back with its Try again: the question is the one said just before it.
    const before = rebuilt[rebuilt.length - 1];
    const failedBefore = m.role === "assistant" && (m.text === MODEL_DOWN || m.text.startsWith(NOT_ANSWERED)) && before?.kind === "you" ? (before as Said).text : "";
    rebuilt.push({
      kind: m.role,
      text: m.text,
      ...(m.from ? { from: m.from } : {}),
      ...(m.files && m.files.length > 0 ? { described: m.files } : {}),
      ...(workingIn(m) !== null ? { working: workingIn(m) ?? undefined } : {}),
      ...(failedBefore ? { retry: failedBefore } : {}),
    });
  }
  return withoutRetried(rebuilt);
}

/**
 * Try again leaves its question once. The record keeps everything said, so
 * the question, its failed answer and the question asked again all came
 * back on the next load or live update, the same words twice in a row
 * (owner, 17 December 2026: "if I click try again it should try again, not
 * re send 2 messages"). A question with a failed answer, asked again later,
 * goes with that answer; the same words said twice with nothing between
 * them are one.
 */
export function withoutRetried(turns: readonly Turn[]): Turn[] {
  const drop = new Set<number>();
  for (let i = 1; i < turns.length; i += 1) {
    const t = turns[i];
    const before = turns[i - 1];
    if (!t || !before || before.kind !== "you" || !("text" in before)) continue;
    const q = (before as Said).text;
    if (t.kind === "assistant" && "retry" in t && t.retry === q && turns.slice(i + 1).some((x) => x.kind === "you" && (x as Said).text === q)) {
      drop.add(i - 1);
      drop.add(i);
    }
    if (t.kind === "you" && (t as Said).text === q && q.trim() !== "") drop.add(i - 1);
  }
  return turns.filter((_, k) => !drop.has(k));
}

function turnFromCard(card: StoredCard): Turn {
  const draft = card.draft as unknown as Draft;
  const data = (card.data ?? {}) as Record<string, unknown>;
  const settled = (state: StoredCard["state"]): "open" | "applied" | "discarded" =>
    state === "open" ? "open" : state === "discarded" ? "discarded" : "applied";
  const list = <T,>(value: unknown): readonly T[] => (Array.isArray(value) ? (value as T[]) : []);

  if (card.kind === "found") {
    const shared = list<string>(data["why"]);
    const restored = list<{ id: string; why?: readonly string[] }>(data["rows"])
      .filter((r) => r && typeof r.id === "string")
      .map((r) => ({ id: r.id, why: r.why ? list<string>(r.why) : shared }));
    const action = data["action"];
    return {
      kind: "found",
      action: action === "edit" || action === "restore" || action === "bin" ? action : "bin",
      candidates: [],
      done: list<string>(data["done"]),
      ...(data["alsoBin"] === true ? { alsoBin: true } : {}),
      ...(data["review"] === true ? { review: true } : {}),
      ...(data["sweep"] === true ? { sweep: true } : {}),
      cardId: card.id,
      restored,
    };
  }

  if (card.kind === "change") {
    return {
      kind: "change",
      plan: { rows: [], refused: [] },
      state: settled(card.state),
      cardId: card.id,
      ...(typeof data["group"] === "string" ? { group: data["group"] } : {}),
      ...(typeof data["title"] === "string" ? { title: data["title"] } : {}),
      ...(typeof data["note"] === "string" ? { note: data["note"] } : {}),
      ...(typeof data["onlyIf"] === "string" ? { onlyIf: data["onlyIf"] } : {}),
      restored: {
        rows: list<StoredChange["rows"][number]>(data["rows"]).filter((r) => r && typeof r.id === "string"),
        refused: list<StoredChange["refused"][number]>(data["refused"]).filter((r) => r && typeof r.id === "string"),
      },
    };
  }

  if (card.kind === "budget") {
    const ask = data["ask"] as BudgetAsk | undefined;
    const year = typeof ask?.year === "number" ? ask.year : new Date().getFullYear();
    const skipped = typeof data["skipped"] === "number" ? data["skipped"] : 0;
    return {
      kind: "budget",
      plan: {
        year,
        outcome: {
          plan: budgetForYear({}, year),
          written: [],
          skipped: Array.from({ length: skipped }, (_, i) => i + 1),
          revisions: [],
        },
        words: typeof data["words"] === "string" ? data["words"] : "A change to the budget.",
        changes: list<string>(data["changes"]),
      },
      state: settled(card.state),
      ...(ask ? { ask } : {}),
      ...(typeof data["note"] === "string" && data["note"] ? { note: data["note"] } : {}),
      cardId: card.id,
      restored: true,
    };
  }

  if (card.kind === "settle") {
    const debtId = typeof data["debtId"] === "string" ? data["debtId"] : "";
    const words = typeof data["words"] === "string" ? data["words"] : "A line to clear.";
    const action = typeof data["action"] === "string" ? data["action"] : "Clear it";
    // An open one that comes back is not pressed blind: what is left may have moved since.
    const kept = data["detail"] as { label?: unknown; now?: unknown; then?: unknown } | undefined;
    const detail =
      kept && typeof kept.label === "string" && typeof kept.now === "string" && typeof kept.then === "string" ? { label: kept.label, now: kept.now, then: kept.then } : undefined;
    const keptPlanner = data["planner"] as { rows?: unknown } | undefined;
    const planner = keptPlanner && Array.isArray(keptPlanner.rows) ? { rows: (keptPlanner.rows as { label?: unknown; value?: unknown }[]).filter((r) => typeof r.label === "string" && typeof r.value === "string") as { label: string; value: string }[] } : undefined;
    const keptAlloc = data["allocation"] as { rows?: unknown } | undefined;
    const allocation = keptAlloc && Array.isArray(keptAlloc.rows) ? { rows: (keptAlloc.rows as { label?: unknown; value?: unknown }[]).filter((r) => typeof r.label === "string" && typeof r.value === "string") as { label: string; value: string }[] } : undefined;
    return { kind: "settle", debtId, words, action, state: card.state === "applied" ? "applied" : "discarded", cardId: card.id, ...(detail ? { detail } : {}), ...(planner ? { planner } : {}), ...(allocation ? { allocation } : {}) };
  }

  if (card.kind === "export") {
    const ask = data["ask"] as ExportAsk | undefined;
    if (!ask || typeof ask.kind !== "string") return { kind: "assistant", text: "A file was offered here.", from: "this device" };
    return { kind: "export", ask, state: settled(card.state), cardId: card.id };
  }

  if (card.kind === "debt") {
    return {
      kind: "debt",
      draft,
      state: card.state === "open" ? "open" : card.state === "discarded" ? "discarded" : "settled",
      cardId: card.id,
      ...(card.adjustments && card.adjustments.length > 0 ? { notes: card.adjustments.filter((n): n is string => typeof n === "string").slice(0, 8) } : {}),
    };
  }

  const state: Offered["state"] =
    card.state === "added" || card.state === "used" || card.state === "discarded" || card.state === "taught"
      ? card.state
      : "open";
  const paperKind = card.paper && (PAPER_KINDS as readonly string[]).includes(card.paper.kind) ? (card.paper.kind as PaperKind) : null;

  return {
    kind: "proposal",
    proposal: {
      draft,
      confidence: (card.confidence as Proposal["confidence"]) ?? "medium",
      sourceRef: card.sourceRef ?? "an earlier session",
      adjustments: card.adjustments ?? [],
      ...(card.said ? { said: card.said } : {}),
      ...(card.typed ? { typed: true } : {}),
    },
    state,
    cardId: card.id,
    ...(card.recordNumber === undefined ? {} : { recordNumber: card.recordNumber }),
    // A training card comes back a training card, never with Add to ledger on it. Its reading stayed on the device it was read on.
    ...(paperKind && card.paper ? { paper: { kind: paperKind, text: "", teach: card.paper.teach } } : {}),
  };
}

/** The fields of a row that a change touches, before and after. */
function changedFields(before: Transaction, after: Transaction): { b: Partial<Transaction>; a: Partial<Transaction> } {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    const was = (before as unknown as Record<string, unknown>)[key];
    const now = (after as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(was) === JSON.stringify(now)) continue;
    b[key] = was ?? null;
    a[key] = now ?? null;
  }
  return { b: b as Partial<Transaction>, a: a as Partial<Transaction> };
}

/**
 * How many rows a kept list may name.
 *
 * A message is held to 4,000 characters by the rule, and a row id with its
 * JSON around it is about thirty. A sweep of more than this still says how
 * many it was in the sentence above it, and still moves every one of them.
 */
const MOST_KEPT_ROWS = 100;

/** A card as it goes into the record. Null for a turn that is not a card. */
function storedFrom(turn: Turn): StoredCard | null {
  if (isOffer(turn)) {
    return {
      id: turn.cardId,
      kind: "proposal",
      state: turn.state,
      // Once saved, what was saved: a card corrected in the form comes back as the row it became.
      draft: (turn.state === "added" ? (turn.live ?? turn.proposal.draft) : turn.proposal.draft) as unknown as Record<string, unknown>,
      sourceRef: turn.proposal.sourceRef,
      confidence: turn.proposal.confidence,
      adjustments: turn.proposal.adjustments,
      ...(turn.proposal.said ? { said: turn.proposal.said } : {}),
      ...(turn.proposal.typed ? { typed: true } : {}),
      ...(turn.recordNumber === undefined ? {} : { recordNumber: turn.recordNumber }),
      // The kind and the training flag only: the reading stays on this device, and a training card never comes back with Add on it.
      ...(turn.paper ? { paper: { kind: turn.paper.kind, teach: turn.paper.teach } } : {}),
    };
  }
  if (isDebt(turn)) {
    // The notes, while they fit: a card over the record's limit is not kept at all (`proposed`).
    let room = 1200;
    const kept = (turn.notes ?? []).filter((n) => (room -= n.length) >= 0);
    return { id: turn.cardId, kind: "debt", state: turn.state, draft: turn.draft as unknown as Record<string, unknown>, ...(kept.length > 0 ? { adjustments: kept } : {}) };
  }
  if (!("cardId" in turn) || !turn.cardId) return null;

  if (isFound(turn)) {
    const rows =
      turn.candidates.length > 0
        ? turn.candidates.map((c) => ({ id: c.row.id, why: c.why }))
        : (turn.restored ?? []);
    const whys = new Set(rows.map((r) => r.why.join(", ")));
    const shared = whys.size === 1 ? rows[0]?.why : undefined;
    const kept = rows.slice(0, MOST_KEPT_ROWS);
    return {
      id: turn.cardId,
      kind: "found",
      state: kept.length > 0 && kept.every((r) => turn.done.includes(r.id)) ? "applied" : "open",
      draft: {},
      data: {
        action: turn.action,
        rows: kept.map((r) => (shared ? { id: r.id } : { id: r.id, why: r.why })),
        ...(shared ? { why: shared } : {}),
        done: turn.done.filter((id) => kept.some((r) => r.id === id)),
        ...(turn.alsoBin ? { alsoBin: true } : {}),
        ...(turn.review ? { review: true } : {}),
        ...(turn.sweep ? { sweep: true } : {}),
      },
    };
  }

  if (isChanging(turn)) {
    const change: StoredChange =
      turn.plan.rows.length > 0 || turn.plan.refused.length > 0
        ? {
            rows: turn.plan.rows.map((r) => ({ id: r.before.id, ...changedFields(r.before, r.after) })),
            refused: turn.plan.refused.map((r) => ({ id: r.row.id, reason: r.reason })),
          }
        : (turn.restored ?? { rows: [], refused: [] });
    return {
      id: turn.cardId,
      kind: "change",
      state: turn.state,
      draft: {},
      data: {
        ...change,
        ...(turn.group !== undefined ? { group: turn.group } : {}),
        ...(turn.title ? { title: turn.title } : {}),
        ...(turn.note ? { note: turn.note } : {}),
        ...(turn.onlyIf ? { onlyIf: turn.onlyIf } : {}),
      },
    };
  }

  if (isBudgeting(turn)) {
    return {
      id: turn.cardId,
      kind: "budget",
      state: turn.state,
      draft: {},
      data: {
        ...(turn.ask ? { ask: turn.ask } : {}),
        ...(turn.note ? { note: turn.note } : {}),
        words: turn.plan.words,
        changes: turn.plan.changes,
        skipped: turn.plan.outcome.skipped.length,
      },
    };
  }

  if (isExporting(turn)) {
    return { id: turn.cardId, kind: "export", state: turn.state, draft: {}, data: { ask: turn.ask } };
  }

  if (isSettling(turn)) {
    return {
      id: turn.cardId,
      kind: "settle",
      state: turn.state,
      draft: {},
      data: {
        debtId: turn.debtId,
        words: turn.words,
        action: turn.action,
        ...(turn.detail ? { detail: { label: turn.detail.label, now: turn.detail.now, then: turn.detail.then } } : {}),
        ...(turn.planner ? { planner: { rows: turn.planner.rows } } : {}),
        ...(turn.allocation ? { allocation: { rows: turn.allocation.rows } } : {}),
      },
    };
  }

  return null;
}

/** What a card says in words, for anyone reading the record without the card. */
function cardWords(turn: Turn, state: StoredCard["state"]): string {
  if (isOffer(turn)) {
    /*
     * Once saved, what was saved: "I spent 30 pesos washing my motorcycle"
     * was sent to the form, saved there as Random necessities, and the chat
     * said "Added: ... Repairs" (owner's backup, 18 December 2026). The fee
     * is said too, so ₱50.00 and a ₱1.00 fee is not read as ₱50.00 in all.
     */
    const d = state === "added" ? (turn.live ?? turn.proposal.draft) : turn.proposal.draft;
    const fee = d.fee ?? 0;
    return `${CARD_WORD[state]}: ${d.date} ${d.flow} ${d.item} ${formatMoney(d.amount ?? 0)}${fee > 0 ? ` and a ${formatMoney(fee)} fee` : ""}`;
  }
  // What leaves the wallet: a payment split into borrowed and interest on the card is one sum ("Added: Debt ₱1,000.00" for ₱1,075.52 paid, 3 November 2026).
  if (isDebt(turn)) return `${CARD_WORD[state]}: ${turn.draft.date} Debt ${formatMoney((turn.draft.amount ?? 0) + (turn.draft.debtEffect === "repay" ? (turn.draft.interest ?? 0) : 0))}`;
  if (isFound(turn)) {
    const n = turn.candidates.length || turn.restored?.length || 0;
    const verb = turn.action === "edit" ? "to edit" : turn.action === "restore" ? "to restore" : "to move to the bin";
    return `${n} ${n === 1 ? "entry" : "entries"} found ${verb}.`;
  }
  if (isChanging(turn)) {
    const words = turn.plan.rows.map(changeWords).join("; ");
    return `${state === "applied" ? "Changed" : state === "discarded" ? "Left as it was" : "A change to saved entries"}${words ? `${state === "discarded" ? ". Not applied" : ""}: ${words}` : "."}`;
  }
  if (isBudgeting(turn)) return `${state === "applied" ? "Budget set" : state === "discarded" ? "Budget left as it was. Not applied" : "Budget change"}: ${turn.plan.words}`;
  if (isExporting(turn)) return `${state === "applied" ? "File saved" : state === "discarded" ? "File not saved" : "File offered"}: ${turn.ask.said}`;
  if (isSettling(turn) && turn.planner) return `${state === "applied" ? "Planner, done" : state === "discarded" ? "Planner left as it was. Not applied" : "Planner"}: ${turn.words}`;
  if (isSettling(turn) && turn.allocation) return `${state === "applied" ? "Allocation, done" : state === "discarded" ? "Allocation left as it was. Not applied" : "Allocation"}: ${turn.words}`;
  if (isSettling(turn) && turn.detail) return `${state === "applied" ? "Changed" : state === "discarded" ? "Left as it was. Not applied" : "To change"}: ${turn.words}`;
  if (isSettling(turn)) return `${state === "applied" ? "Cleared" : state === "discarded" ? "Left as it was. Not applied" : "To clear"}: ${turn.words}`;
  return "";
}

/*
 * Ten turns, each cut at 500 characters. Six lost the thread of an ordinary
 * back and forth ("can you read your own history, so it feels real", 27
 * September 2026); the cut keeps a long answer from crowding out the rest.
 */
const HISTORY_TURNS = 10;

/** "based on my income", "within my allowance", "income and spending": a budget held to what usually comes in. */
const BY_INCOME =
  /\b(?:based on|base(?:d)? sa|from|within|fit(?:s|ting)?(?: in| into| to)?|according to)\s+(?:my\s+|the\s+|ang\s+)?(?:usual\s+|monthly\s+)?(?:income|allowance|salary|sahod|kita|earnings)\b|\bincome and (?:spending|expenses|gastos)\b|\b(?:realistic|kaya ko|can i (?:really )?afford|sustainable)\b[^.?!]{0,30}\bbudget\b|\bbudget\b[^.?!]{0,30}\b(?:realistic|kaya|sustainable)\b/i;

/** "that would fit", "does it fit", "can I afford it": with no income named, the usual income is the measure. */
const FITS = /\b(?:fit(?:s|ting)?|afford\w*|kaya|realistic|sustainable|validat\w*)\b/i;

/** Asked to set a budget, not only told one: "can you set a plan", "adjust my budget this month". */
const SETS_BUDGET = /\b(?:set|adjust\w*|make|create|build|plan|apply|update|change|fix|redo|gawa\w*|ayusin)\b/i;

/** The recommendation's own words, without the line saying how to get the card that is already under it. */
const withoutSetIt = (text: string): string => text.replace(/\s*Say "set it"[^.]*\.\s*/g, " ").replace(/\s{2,}/g, " ").trim();

/** Asking what it should be, which the answer gives and "add it" applies. */
const ASKS_ONLY = /\b(?:re?c+om+e?n?d\w*|sug+est\w*|propos\w*|should i|what budget|how much should)\b/i;

/** Openers, because a blank box invites nothing. */
const STARTERS = ["How is this month going?", "What needs attention?"] as const;

/** How long a card's question waits for its answer before the next message is read on its own. */
const ASKING_GOES_STALE_MS = 2 * 60 * 60_000;

export function AskPanel({
  settings,
  transactions,
  budgets,
  reference,
  asOf,
  sink,
  lastSaved,
  uid,
  deleted,
  debts,
  formDraft,
  ownerName = "",
}: {
  settings: AppSettings;
  transactions: readonly Transaction[];
  budgets: Budgets;
  reference: ReferenceLists;
  asOf: string;
  sink: ProposalSink;
  /** Signed in, so the conversation has somewhere to live. Null in local mode. */
  uid: string | null;
  /** The bin, so "bring back the groceries" has somewhere to look. */
  deleted: readonly DeletedTransaction[];
  /** The credit lines, so a debt movement can be finished in the chat. */
  debts: readonly Debt[];
  /**
   * The last row the form saved.
   *
   * A card sent to the form with "Edit first" stayed reading "In the form"
   * even after you pressed Save there, so the two halves of one entry
   * disagreed about what had happened to it.
   */
  lastSaved: { draft: Draft; at: number; recordNumber?: number; cardId?: string | undefined } | null;
  /**
   * What the form beside this holds, right now.
   *
   * The card sent to the form was a photograph of the entry at the moment it
   * was sent. Change the amount in the form from PHP 1,000.00 to PHP
   * 10,000.00 and the card went on saying PHP 1,000.00, so the two halves of
   * one entry disagreed on screen and the owner had no way to tell which one
   * was about to be saved.
   */
  formDraft?: Draft | undefined;
  /** The name the owner signed in with, which is how their bank prints them on a statement. */
  ownerName?: string;
}) {
  /**
   * Gated on its own setting, not on the Insights panel's.
   *
   * It was reading `insightSummary`, so switching off the summary on the
   * Insights screen silently switched off the conversation here: every
   * follow-up came back with "I cannot read your question without the
   * model" while the model was perfectly available.
   */
  const ai = useAi({ settings, transactions, budgets, reference, feature: "chat", asOf, deleted });
  /*
   * The ledger as reports read it: spending over several days spread over
   * them (`covers.ts`). Every figure the chat works out reads this; finding,
   * editing and binning a row read the ledger itself.
   */
  const reportRows = useMemo(() => spreadCovered(transactions), [transactions]);

  /**
   * A computer's screen, where a card shows every field and a copy is set
   * beside the row it repeats. The phone keeps the three line summary: the
   * owner asked for both, "the ui in phone and pc should be different. more
   * detailed it pc" (27 September 2026).
   */
  const wide = useMediaQuery("(min-width: 1024px)");

  const [turns, setTurns] = useState<Turn[]>([]);
  /** A Planner card open in the plan form, by its Edit (owner, 27 October 2026: "add manually edit"). */
  const [planEditing, setPlanEditing] = useState<{ readonly cardId: string; readonly plan: Plan; readonly action: PlanAction; readonly before?: Plan | undefined } | null>(null);

  /**
   * The last message that was answered as a question and had entries in it.
   *
   * Kept so "add them" has something to point at. A ref rather than state:
   * nothing on screen depends on it, and a render for it would be a render
   * for nothing.
   */
  const entriesLeftBehind = useRef<string | null>(null);
  /**
   * A question answered in words whose picture was offered, not drawn: a
   * short "pie", "bars" or "trend" next draws that same question
   * (`drawReply`, 13 October 2026).
   */
  const offeredDraw = useRef<string | null>(null);
  /**
   * The last question about money answered in words, offered or not, so
   * "In pie", "Chart" or "in figures" after it is about it (21 October 2026:
   * "In pie" after a summary by item drew the kinds; "Chart" after a food
   * comparison drew all spending; "I want to see that in figures" got the
   * same two figures again). A follow-up with no subject of its own never
   * replaces it, and it lapses after a quarter of an hour.
   */
  const drawnNext = useRef<{ readonly question: string; readonly at: number } | null>(null);
  /** When the chat last drew a chart: a question answered after it is what "chart it" means, not the chart. */
  const lastDrawnAt = useRef(0);
  /** Set while an answer is being given, when a picture of it should be offered after it. */
  const offerAfter = useRef<string | null>(null);
  /**
   * A message the assistant asked about rather than guessed at ("I paid all
   * my balances": which ones?). The short reply after it is read into it.
   */
  const clarifying = useRef<string | null>(null);

  /**
   * What this conversation put in the bin, newest first.
   *
   * Live, 20 September 2026: a row was binned from the chat, and the next
   * message, "restore it", came back with "nothing in the bin matches that.
   * There are 144 entries in it." A search needs words to look for, and "it"
   * has none: what it points at is the thing that just happened, which only
   * the conversation knows.
   */
  const binnedHere = useRef<string[]>([]);

  /**
   * The card in the form follows the form.
   *
   * ── Why the card's own draft moves, rather than just its display ────────
   *
   * Showing the live figure while the buttons still held the old one would be
   * worse than the staleness it fixes: the card would read PHP 10,000.00 and
   * Add to ledger would save PHP 1,000.00. So the card's draft is what moves.
   * Everything downstream then agrees by construction: the fields, the
   * checks, the warning about extra zeros, and the figure on the button.
   *
   * ── Why a cleared form stops it ─────────────────────────────────────────
   *
   * An empty form is not an edit, it is the entry being put down, and a card
   * that followed it there would erase the only remaining copy of what was
   * read. So clearing stops the tracking and the card keeps what it last
   * held, which is what makes "Put back in the form" a way back from a Clear
   * pressed by accident.
   *
   * Only the most recent card sent to the form, because only one entry can be
   * in the form at a time. Older ones keep what they held.
   */
  /** The card most recently sent to the form, by id: the effect below runs again when it arrives. */
  const inFormCardId = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const t = turns[i];
      if (t && isOffer(t) && t.state === "used") return t.cardId;
    }
    return "";
  }, [turns]);
  useEffect(() => {
    if (!formDraft) return;

    const empty =
      formDraft.amount === null &&
      formDraft.item.trim() === "" &&
      formDraft.description.trim() === "";
    /*
     * An emptied form with nothing saved is the edit called off. 4 October
     * 2026, the owner on a phone: "i cancel editing it manually but it look
     * like this", a card still reading "In the form" and "Following the form
     * beside this" over a form that held nothing. The card is open again, as
     * it was read, with Add to ledger and Edit first on it. Released in the
     * effect below, once a save has had its chance to claim it.
     */
    if (empty) return;

    setTurns((prev) => {
      let at = -1;
      for (let i = prev.length - 1; i >= 0; i -= 1) {
        const t = prev[i];
        if (t && isOffer(t) && t.state === "used") {
          at = i;
          break;
        }
      }
      if (at < 0) return prev;

      const card = prev[at];
      if (!card || !isOffer(card)) return prev;
      // Same entry, so nothing to do. Without this the effect would set state
      // on every render and never settle.
      const showing = card.live ?? card.proposal.draft;
      if (JSON.stringify(showing) === JSON.stringify(formDraft)) return prev;

      // Only `live` moves. The reading stays where it is, so there is always
      // something to go back to.
      return prev.map((t, i) => (i === at && isOffer(t) ? { ...t, live: formDraft } : t));
    });
    /*
     * Run again when the card arrives, not only when the form changes. On a
     * phone this panel is built afresh each time the AI screen opens, and its
     * cards load a moment after: run once, before they were there, the card
     * never took the form's edit. It went on showing Food after the form was
     * changed to another kind, and Add to ledger on it saved Food (owner, 18
     * November 2026: "i go edit and change food to other expense ... it
     * stick").
     */
  }, [formDraft, inFormCardId]);
  const [draft, setDraftState] = useState("");
  /*
   * The box is emptied the moment a message is sent (`sendNow`), and stays
   * open to type in while it is answered, so the keyboard does not drop and
   * the page does not jump (6 October 2026, "the chat box is hard to use").
   * Every branch that answers still says "clear the box" when it is done;
   * by then the box may hold the next message, typed while waiting, so a
   * clear asked for while a message is on its way is already done and is
   * not done again.
   */
  const sending = useRef(0);
  /** The words of each message still being read, so the same message sent again waits for the first. */
  const reading = useRef(new Set<string>());
  const setDraft = (text: string): void => {
    if (text === "" && sending.current > 0) return;
    setDraftState(text);
  };
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  /*
   * The message just sent, shown at once while it is read. The box empties on
   * Send, and the bubble used to wait for the router (up to 3.5 seconds), so
   * on a phone the message seemed to vanish (12 October 2026 audit, A2).
   */
  const [inFlight, setInFlight] = useState<{ readonly text: string; readonly from: number } | null>(null);
  /** Messages still being worked on, so a question is called unanswered only once nothing is. */
  const [answering, setAnswering] = useState(0);
  /** This chat, among the chats drawn on this page (`pageChats`). */
  const [me] = useState(() => `chat-${(pageChats.drawn += 1)}`);
  /** Another chat on this page answering, one since thrown away by a screen change included. */
  const [elsewhere, setElsewhere] = useState(() => answeringElsewhere(me));
  /** A message kept in the conversation, and the other chats on this page told, so they show it too. */
  /** Kept in this session, for "what did we talk about today" before the store reads them back (and with no session at all). */
  const keptHere = useRef<ChatMessage[]>([]);
  const keep = (message: ChatMessage): Promise<void> => {
    keptHere.current = [...keptHere.current.filter((m) => m.id !== message.id), message].slice(-400);
    const written = chatStore(uid).record(message);
    tellPage({ kind: "kept", by: me });
    void written.then(
      () => tellPage({ kind: "kept", by: me }),
      () => {},
    );
    return written;
  };
  /*
   * Guards on Send and Stop, for a thumb. When Send was pressed, so a second
   * tap of the same thumb is not taken for Stop ("Stopped. Nothing was
   * saved.", 5 October 2026, 23:45, and the message sent again twice); when
   * the keyboard last opened or closed or the box was touched, since the
   * page moves under the thumb then; and what was last sent, so a double tap
   * does not send it twice.
   */
  const sentAt = useRef(0);
  const settledAt = useRef(0);
  const lastSent = useRef<{ readonly text: string; readonly at: number } | null>(null);
  const touch = useMemo(() => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false), []);
  useEffect(() => {
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    if (!viewport) return;
    const moved = (): void => {
      settledAt.current = Date.now();
    };
    viewport.addEventListener("resize", moved);
    return () => viewport.removeEventListener("resize", moved);
  }, []);
  // Pictures waiting or an answer on its way: a new version waits until they are done (data/updateCheck.ts).
  useEffect(() => {
    holdUpdates("ask", files.length > 0 || busy);
    return () => holdUpdates("ask", false);
  }, [files.length, busy]);

  /**
   * What is happening right now, in words.
   *
   * "Thinking" sat there unchanged for as long as the work took, whether it
   * was routing a sentence, reading a receipt, counting entries or waiting on
   * a provider. It is the same word for every one of those, so it says
   * nothing, and after ten seconds of it the honest question is whether
   * anything is happening at all.
   *
   * Every word this shows is set at the point the work it names really
   * starts, and none of them is on a timer pretending to be progress. The
   * one thing that is time based is the "still" wording, which is true by
   * construction: it only appears while the same call is still running.
   */
  const [stage, setStage] = useState("");
  /*
   * The app's own figures were shown in grey under the waiting line from 10
   * November 2026 while the model wrote. The owner, the same day: "I dont
   * like the grey text to show, just make it normal like thinking". The
   * waiting line says what is being done and for how long; the figures stay
   * under the answer, in "Show the app's working".
   */
  /**
   * When the wait on screen began: a send that goes from reading the
   * question straight to answering it is one wait, not two, so the seconds
   * do not start again in the middle.
   */
  const wait = useRef({ from: 0, ended: 0, on: false });
  if (busy && !wait.current.on) {
    if (Date.now() - wait.current.ended > 1500) wait.current.from = Date.now();
    wait.current.on = true;
  }
  if (!busy && wait.current.on) {
    wait.current.on = false;
    wait.current.ended = Date.now();
  }

  /**
   * Run something, saying what it is while it runs.
   *
   * `still` replaces the words once the call has been going for eight
   * seconds. That is not a second phase invented to look busy: the first
   * phase has not finished, and the new words say exactly that.
   */
  const during = async <T,>(words: string, run: () => Promise<T>, still?: string): Promise<T> => {
    setStage(words);
    const timer = still === undefined ? undefined : setTimeout(() => setStage(still), 8_000);
    try {
      return await run();
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
  /**
   * A half-read entry and the blank being asked about.
   *
   * While this is set the box is answering a question, not starting a new
   * one, which is why the intent chip hides and the placeholder changes.
   */
  const [pending, setPending] = useState<{
    draft: Draft;
    blank: Blank;
    /** Blanks that are blank on purpose, carried so they stay unasked. */
    settled: readonly Blank[];
    /**
     * The sentence the questions are about, and the entry as first read.
     *
     * The card an answer finishes was keyed on the answer ("food"), so the
     * sentence it answered was lost: nothing was learned, the description
     * was blank, and "bought kwek kwek 45 cash" asked the same question as
     * "bought kwek kwek 60 cash" had a minute before.
     */
    said: string;
    first: Draft;
  } | null>(null);
  /**
   * The cards a picture made that need an answer, and the one just asked
   * about. One card at a time, like a person going down the list with you
   * (domain/cardQuestions.ts).
   */
  const [asking, setAsking] = useState<{
    readonly cards: readonly CardToAsk[];
    readonly at: number;
    readonly blank: Blank;
    /** Cards the owner said skip to, with the rows like them, never asked again. */
    readonly skipped: ReadonlySet<string>;
    /** The question, shown above the box while it waits. */
    readonly text: string;
    /** Its answers, as buttons, and which question of how many it is. */
    readonly choices: readonly string[];
    readonly count: string;
    /** When it was asked: a question hours old is not what the next message answers. */
    readonly since: number;
  } | null>(null);
  /** A file is over the panel right now. */
  const [dragging, setDragging] = useState(false);
  /**
   * Set while a request is in flight, so it can be called off.
   *
   * A free model can sit there for the better part of a minute, and watching
   * three dots with no way to stop is the app holding you hostage to a
   * provider's queue.
   */
  const stopper = useRef<AbortController | null>(null);
  /**
   * Counts Stop and Clear this view, so an answer to something called off is
   * dropped when it lands rather than shown.
   *
   * 28 September 2026: "why that number?" was stopped at 08:53:48, said
   * "Stopped. Nothing was saved.", and its answer appeared anyway at
   * 08:54:20, under a question asked after it. Stop only aborted picture
   * reads; a chat question ran on regardless.
   */
  const generation = useRef(0);

  /** Abandon whatever is in flight and hand the box back. */
  const stop = (): void => {
    // The second tap of the thumb that pressed Send is not a Stop.
    if (Date.now() - sentAt.current < 1200) return;
    generation.current += 1;
    stopper.current?.abort();
    stopper.current = null;
    setBusy(false);
    setStage("");
    say({
      kind: "assistant",
      ephemeral: true,
      text: "Stopped. Nothing was saved.",
      from: "this device",
    });
  };
  /** An attachment being looked at full size. Session only, never stored. */
  const [previewing, setPreviewing] = useState<Attachment | null>(null);
  // Back closes a picture shown full size (data/backButton.ts).
  useBackToClose(previewing !== null, () => setPreviewing(null));
  /** What has been corrected before, so the same guess is not made twice. */
  /**
   * The corrections, kept as events rather than as a finished lookup.
   *
   * Working them out here, against the current lists, is what stops a
   * correction to a field value being applied as if it taught something about
   * the word. Kept raw because the lists can change while the panel is open.
   */
  const [learnedEvents, setLearnedEvents] = useState<readonly AiEvent[]>([]);
  /** The papers the owner taught, and the paper reader trained on them (domain/paperMemory.ts). */
  const [taught, setTaught] = useState<readonly TaughtPaper[]>([]);
  const training = useMemo(() => trainingFrom(taught), [taught]);
  /**
   * The picture being read right now: what the phone read off it, and
   * whether the message asked to train rather than add. Cards offered while
   * it is set carry their paper, so adding one teaches the reader and a
   * training card keeps an example instead of a row.
   */
  const pictureNow = useRef<{ readonly readings: readonly string[]; readonly teach: boolean } | null>(null);

  const learnedItems = useMemo(
    () =>
      correctionsFrom(learnedEvents, "item", [
        ...reference.spendingTypes.map((s) => s.name),
        ...reference.bills,
        ...reference.subscriptions,
        ...reference.revenueCategories,
      ]),
    [learnedEvents, reference],
  );
  /** The wallets corrected before, keyed on the words, never on a wallet's own name. */
  const learnedFrom = useMemo(
    () => correctionsFrom(learnedEvents, "fromWallet", [...reference.wallets, ...reference.savings]),
    [learnedEvents, reference],
  );
  const learnedTo = useMemo(
    () => correctionsFrom(learnedEvents, "toWallet", [...reference.wallets, ...reference.savings]),
    [learnedEvents, reference],
  );

  /**
   * Everything the assistant did, and what was done about it.
   *
   * Separate from the activity trail, which records what happened to the
   * money. This records what happened to the assistant, including the
   * corrections it learns from. Never awaited and never able to fail a turn:
   * the answer is already on screen.
   */
  const log = (event: AiEvent): void => {
    void aiLogStore(uid).record(event).catch(() => {});
  };

  /*
   * Every correction ever made, on any device, kept up to date, so a guess
   * already put right is not made a second time. It was the last 400 events
   * read once a session: older lessons fell out, and one made on the phone
   * reached the computer only after a reload (26 October 2026).
   */
  useEffect(() => aiLogStore(uid).subscribeCorrections((events) => setLearnedEvents(events)), [uid]);
  useEffect(() => {
    let live = true;
    // Every paper taught, however far back: the reader is trained on them.
    aiLogStore(uid)
      .papers()
      .then((events) => {
        if (live) setTaught(papersFrom(events));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [uid]);
  const threadRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);
  /** The phone's camera, opened straight to taking a picture (owner, 26 September 2026). */
  const cameraRef = useRef<HTMLInputElement>(null);
  /** The phone's photos and screenshots, from + (owner, 27 October 2026). */
  const photosRef = useRef<HTMLInputElement>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const closeAttach = useCallback(() => setAttachOpen(false), []);

  /**
   * Mark a card added once the form saves the row it supplied.
   *
   * Matched on the fields that identify an entry rather than on a token: the
   * draft may have been corrected in the form before saving, and it is still
   * the same card. The date, the amount and the item agreeing is enough, and
   * a wrong match here costs a label, never a row.
   */
  /*
   * ── Saved, and said so everywhere ───────────────────────────────────────
   *
   * 29 September 2026: a Mang Inasal receipt's card was sent to the form,
   * corrected there and saved as #3859, and the card still read "In the form"
   * with Add to ledger on it; pressing Put back in the form then filled the
   * form with the reading again, a copy of #3859. The card was marked added
   * on this screen only and never written down, so the chat on any other
   * screen, or this one after a reload, brought it back as waiting.
   *
   * So the change is recorded like any other settling, with the number the
   * row was given, and it is looked for again whenever the conversation
   * changes: a chat that was not open when the form saved (the phone's AI
   * tab, the chat on another screen) finds its card once it has loaded. Only
   * a card sent to the form before the save, so a later one of the same
   * figure is never taken for it.
   */
  useEffect(() => {
    if (!lastSaved) return;
    const saved = lastSaved.draft;
    /*
     * The card the form was following, when there is one. Matched on the
     * item as well, it missed exactly the cards worth learning from: the ones
     * whose item was corrected in the form before saving.
     */
    const same = (t: Turn): t is Offered => {
      if (!isOffer(t) || t.state !== "used") return false;
      // The form says which card it was filled from: that one, whatever was changed in the form.
      if (lastSaved.cardId) return t.cardId === lastSaved.cardId;
      if (t.usedAt !== undefined && t.usedAt > lastSaved.at) return false;
      const shown = t.live ?? t.proposal.draft;
      const first = t.proposal.draft;
      const matches = (d: Draft): boolean => d.date === saved.date && d.amount === saved.amount && d.flow === saved.flow;
      return matches(shown) || matches(first);
    };
    const card = [...turns].reverse().find(same);
    if (!card) return;
    learnFrom(card, saved);
    const added: Offered = {
      ...card,
      state: "added",
      live: saved,
      ...(lastSaved.recordNumber !== undefined ? { recordNumber: lastSaved.recordNumber } : {}),
    };
    recordCard(added);
    setTurns((prev) => prev.map((t) => (isOffer(t) && t.cardId === card.cardId ? added : t)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastSaved, turns]);

  /*
   * A change card opened in the form and saved there: the card says so, as
   * an entry card does, rather than still offering Apply for a row already
   * edited (27 October 2026, "make sure everything is sync").
   */
  useEffect(() => {
    const id = lastSaved?.cardId;
    if (!id) return;
    const card = turns.find((t): t is Changing => isChanging(t) && t.cardId === id && t.state === "open");
    if (!card) return;
    const done: Changing = { ...card, state: "applied", note: "Edited in the form and saved there." };
    recordCard(done);
    setTurns((prev) => prev.map((t) => (isChanging(t) && t.cardId === id ? done : t)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastSaved, turns]);

  /*
   * The form emptied with no save behind it: the edit was called off, so the
   * card is open again (see the follow effect above). Never a card the form
   * saved, by the save the form reported or by a row the ledger already has:
   * that one is added, and opening it again would invite the same row twice.
   */
  useEffect(() => {
    if (!formDraft) return;
    const empty = formDraft.amount === null && formDraft.item.trim() === "" && formDraft.description.trim() === "";
    if (!empty) return;
    // Not in the moment between Edit first and the form filling, when it is still empty.
    const settledIn = (card: Offered): boolean => card.usedAt === undefined || Date.now() - card.usedAt > 1_500;
    const inForm = turns.filter((t): t is Offered => isOffer(t) && t.state === "used" && !addedCards.current.has(t.cardId) && settledIn(t));
    if (inForm.length === 0) return;
    const savedByForm = (card: Offered): boolean => {
      if (!lastSaved || (card.usedAt !== undefined && card.usedAt > lastSaved.at)) return false;
      if (lastSaved.cardId) return lastSaved.cardId === card.cardId;
      const s0 = lastSaved.draft;
      return [card.live ?? card.proposal.draft, card.proposal.draft].some((d) => d.date === s0.date && d.amount === s0.amount && d.flow === s0.flow);
    };
    const back = inForm.filter(
      (card) => !savedByForm(card) && !rowSavedFor(card.cardId, [card.live ?? card.proposal.draft, card.proposal.draft], transactions, new Set()),
    );
    if (back.length === 0) return;
    const ids = new Set(back.map((c) => c.cardId));
    for (const card of back) recordCard({ ...card, state: "open", live: undefined });
    setTurns((prev) => prev.map((t) => (isOffer(t) && ids.has(t.cardId) ? { ...t, state: "open", live: undefined } : t)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formDraft, turns, lastSaved, transactions]);

  /*
   * A card still in the form whose row the ledger already has, saved after
   * it while this chat was not open to hear of it (domain/formSaved.ts).
   */
  useEffect(() => {
    /*
     * Not a card the form's own save has just settled. Both run on the same
     * update, so a card saved from the form was written down as added twice,
     * once as the form held it and once as the ledger row, and the chat
     * record carried two "Added" lines for one row (#3860, #3865, #3876 on
     * 30 September to 2 October 2026).
     */
    const waiting = turns.filter((t): t is Offered => isOffer(t) && t.state === "used" && !addedCards.current.has(t.cardId));
    if (waiting.length === 0) return;
    const claimed = new Set<string>();
    const settledNow = new Map<string, Offered>();
    for (const card of waiting) {
      const row = rowSavedFor(card.cardId, [card.live ?? card.proposal.draft, card.proposal.draft], transactions, claimed);
      if (!row) continue;
      claimed.add(row.id);
      // What the form changed is a lesson, found this way as much as through `lastSaved` (the washing card above taught nothing).
      learnFrom(card, transactionToDraft(row));
      const added: Offered = { ...card, state: "added", live: transactionToDraft(row), recordNumber: row.recordNumber };
      recordCard(added);
      settledNow.set(card.cardId, added);
    }
    if (settledNow.size === 0) return;
    setTurns((prev) => prev.map((t) => (isOffer(t) && settledNow.has(t.cardId) ? (settledNow.get(t.cardId) ?? t) : t)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns, transactions]);

  /*
   * Money said to be coming has come: a revenue entry just saved, here or in
   * the form, that meets what the owner said was on its way (`expected.ts`).
   * The chat says so, and what the month looks like with it in (owner, 17
   * December 2026: "the 5000 arrived in your account, this is the things I
   * can help you"). Only an entry saved in the last ten minutes, and each
   * once, so an old arrival never greets again.
   */
  useEffect(() => {
    const said = [
      ...savedChat.current.filter((m) => m.role === "you").map((m) => ({ text: m.text, day: localDay(m.at) })),
      ...turns.filter((t): t is Said => t.kind === "you").map((t) => ({ text: t.text, day: asOf })),
    ];
    const states = expectedState(expectedSaid(said, asOf), transactions, asOf);
    const fresh = states.filter((st) => st.arrived && Date.now() - (savedAtMs(st.arrived) ?? 0) < 10 * 60_000);
    if (fresh.length === 0) return;
    let greeted: string[] = [];
    try {
      greeted = JSON.parse(localStorage.getItem("fms.greetedArrivals") ?? "[]") as string[];
    } catch {
      greeted = [];
    }
    const due = fresh.filter((st) => st.arrived && !greeted.includes(st.arrived.id));
    if (due.length === 0) return;
    try {
      localStorage.setItem("fms.greetedArrivals", JSON.stringify([...greeted, ...due.map((st) => st.arrived!.id)].slice(-50)));
    } catch {
      /* Without storage it may greet again after a reload; nothing is lost. */
    }
    const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
    const needs = monthNeeds(brief);
    for (const st of due) {
      const row = st.arrived!;
      const head = `You mentioned on ${formatMedium(st.saidOn)} that ${formatMoney(st.amount)} was coming${st.on ? ` on ${formatMedium(st.on)}` : ""}. **It came in: #${String(row.recordNumber).padStart(4, "0")}, ${formatMoney(row.total)} into ${row.toWallet || "your wallet"}.**`;
      const after = needs ? `With it in your wallets:\n\n${needsWords(needs, formatMoney, new Set(), MONTH_NAMES[Number(asOf.slice(5, 7)) - 1] ?? "This month")}` : "";
      const words = [head, after, "Ask what it covers, how much is safe a day, or to plan where it goes."].filter(Boolean).join("\n\n");
      say({ kind: "assistant", text: words, from: "this device" });
      log(aiEvent("answered", "add", { text: words, model: "this device" }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions]);

  /**
   * Escape closes the picture.
   *
   * A dialog you can only leave with the mouse is a dialog someone gets stuck
   * in, and this one covers the whole screen.
   */
  useEffect(() => {
    if (!previewing) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setPreviewing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewing]);

  /**
   * Follow the conversation, unless you have scrolled up to read something.
   *
   * ── What this used to do ────────────────────────────────────────────────
   *
   * It jumped to the bottom on every change, including the ones you caused
   * while reading. The owner wrote it down: "why if I scroll up then click
   * discard and it just scroll back again in the bottom fix it". Pressing a
   * button on a card you had scrolled up to look at threw you back to the
   * end, so the result of the thing you just did was off screen.
   *
   * Near the bottom means you are following along and a new line should
   * follow you. Scrolled up means you are reading something, and the page
   * should hold still. Sixty pixels of tolerance, so a line arriving while
   * you sit at the end still counts as being at the end.
   *
   * ── Why that was not enough ─────────────────────────────────────────────
   *
   * It fixed the case where you had scrolled away, and missed the one where
   * you had not. The owner described it exactly: three cards stacked, add the
   * first, and the view lands on the third. Add the second, and the view
   * lands on the third again.
   *
   * Nothing scrolled. A card that is added loses its buttons and a card that
   * is discarded collapses to one line, so the content above the fold got
   * shorter, and a browser whose `scrollTop` is now past the end of a shorter
   * document clamps it to the new end. The view moved because the page
   * shrank underneath it, which no amount of tolerance can detect after the
   * fact: by the time the effect runs, the clamp has already happened and it
   * reads as being at the bottom.
   *
   * So the position is taken before the change instead. `hold` remembers
   * where on screen the card you pressed was sitting, and the layout effect
   * puts it back there before the browser paints. Press Add on the first of
   * three and it stays exactly where it is, saying it saved, with the second
   * card following it up the screen. Nothing jumps, and the next thing to
   * decide arrives where you are already looking.
   */
  const NEAR_BOTTOM = 60;

  /** The live card elements, by their index in `turns`. */
  const cardElements = useRef(new Map<number, HTMLDivElement>());
  /** Where the card being acted on sat, measured before the state changed. */
  const held = useRef<{ readonly index: number; readonly offset: number } | null>(null);

  /**
   * Whether the thread has been put at the latest message yet.
   *
   * A refresh restores the whole conversation in one render, and the rules
   * below only hold the view at the end when it is already near the end. On
   * the render where the history arrives the view is at the top, so that is
   * where it stayed: the owner opened the panel above months of conversation
   * and had to scroll all the way down to what they were last reading.
   *
   * Once, on the first render that has anything in it. After that the rules
   * below own the position again, so following along still follows and
   * reading something further up still holds still.
   */
  const landed = useRef(false);

  /**
   * How far below the top of the thread this element starts.
   *
   * Measured off the rectangles rather than `offsetTop`, so it does not
   * depend on which ancestor happens to be positioned.
   */
  const topWithin = (el: HTMLElement, thread: HTMLElement): number =>
    el.getBoundingClientRect().top - thread.getBoundingClientRect().top;

  /**
   * Remember where a card is, so pressing a button on it does not move it.
   *
   * Called from the button, before the state update. React has not touched
   * the DOM yet at that point, so this measures what the owner can still see.
   */
  const hold = (index: number): void => {
    const thread = threadRef.current;
    const el = cardElements.current.get(index);
    if (!thread || !el) return;
    held.current = { index, offset: topWithin(el, thread) };
  };

  /**
   * A card, registering itself so it can be measured.
   *
   * Indexes are stable: a settled card keeps its place in `turns` rather than
   * being removed, which is what lets the anchor survive the very update it
   * is anchoring against.
   */
  const keepCard = (index: number, el: HTMLDivElement | null): void => {
    if (el) cardElements.current.set(index, el);
    else cardElements.current.delete(index);
  };

  /*
   * Whether the view was at the end before this change, kept as it happens.
   *
   * Measured after the change, a reply and a card arriving together were
   * taller than the tolerance by themselves, so the view read as scrolled
   * away and stopped: a budget card's Apply sat under the message box until
   * it was scrolled to (3 October 2026). What counts is where the owner was,
   * so it is noted on every scroll and after every placement.
   */
  const atEnd = useRef(true);
  const distanceToEnd = (thread: HTMLElement): number => thread.scrollHeight - thread.scrollTop - thread.clientHeight;
  const noteScroll = (): void => {
    const thread = threadRef.current;
    if (thread) atEnd.current = distanceToEnd(thread) <= NEAR_BOTTOM;
  };

  useLayoutEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;

    const anchor = held.current;
    held.current = null;
    const follow = atEnd.current;

    const placed = ((): boolean => {
      if (anchor) {
        const el = cardElements.current.get(anchor.index);
        if (el) {
          thread.scrollTop = Math.max(0, thread.scrollTop + topWithin(el, thread) - anchor.offset);
          return true;
        }
      }
      // The restored conversation, opened at its latest message.
      if (!landed.current && turns.length > 0) {
        landed.current = true;
        thread.scrollTop = thread.scrollHeight;
        return true;
      }
      return false;
    })();

    if (!placed && follow) thread.scrollTop = thread.scrollHeight;
    atEnd.current = distanceToEnd(thread) <= NEAR_BOTTOM;
  }, [turns, busy]);

  /*
   * The thread itself changing size: the bar under it grows or shrinks once
   * an answer is in, and the view was left 52px short of the end, a card's
   * buttons under the message box. At the end stays at the end.
   */
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => {
      if (atEnd.current) thread.scrollTop = thread.scrollHeight;
    });
    watch.observe(thread);
    return () => watch.disconnect();
  }, []);

  /*
   * The card a question is about, brought into view. With a batch of
   * twenty four the question would otherwise be about a card the owner has
   * to go looking for.
   */
  const askedCard = asking ? asking.cards[asking.at]?.cardId : undefined;
  useEffect(() => {
    const thread = threadRef.current;
    if (!askedCard || !thread) return;
    const index = turns.findIndex((t) => isOffer(t) && t.cardId === askedCard);
    const el = cardElements.current.get(index);
    if (el) thread.scrollTop = Math.max(0, thread.scrollTop + topWithin(el, thread) - 8);
    // Only when the question moves to another card, not on every change to the thread.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedCard]);

  /**
   * Say it, and keep it.
   *
   * Only the said turns are stored. A proposal card is a decision in
   * progress: once it is decided the entry is in the ledger and the fact that
   * the assistant read it is in the activity trail, and a card that came back
   * tomorrow would be offering to add a row that already exists.
   *
   * The write is not awaited and cannot fail the turn. The answer is on
   * screen; a failed record of it is not the reader's problem.
   */
  /**
   * A card into the record, in whatever state it is in.
   *
   * Called when a card appears and again every time it changes, because the
   * chat collection takes creates and refuses updates: the state is replayed
   * on load rather than edited in place, and the last message carrying a
   * given card id is the truth about that card.
   */
  /**
   * The last thing written for each card, so the same state is not written twice.
   *
   * Pressing "Put back in the form" six times in a second wrote six identical
   * "Sent to the form" messages, which then read in the record as six entries.
   */
  const lastRecorded = useRef(new Map<string, string>());
  /** The last question about the bin, so a period said alone after it ("last month?") narrows the same list. */
  const lastDeletedAsk = useRef<string | null>(null);
  /**
   * The rows the last picture showed, all of them, and the account they
   * moved: "wait my original balance is 176.56" after a Maya history is
   * Maya's, and its rows are the history to check the ledger against, those
   * already in as much as those added (2 October 2026).
   */
  const lastRead = useRef<{ readonly account: string; readonly drafts: readonly Draft[]; readonly at: number; readonly balance?: Centavos } | null>(null);
  /** A told balance's guess at the difference, made a card only when the next message asks (`differenceFollowUp.ts`). */
  const heldDifference = useRef<{ readonly draft: Draft; readonly at: number } | null>(null);
  /** "Which account is it?" asked, with the figure told: the next message naming an account answers it. */
  const whichAccount = useRef<{ readonly actual: Centavos | null; readonly at: number; readonly said: string } | null>(null);
  /** A bill, a fee assessment or a checkout just read, held for "paid it" (`domain/notPaid.ts`). */
  const heldPaper = useRef<{ readonly docs: readonly NotPaid[]; readonly at: number } | null>(null);
  /** Plans to pay a bill just read, offered once what the bill is has been said. */
  const paperPlans = useRef<{ readonly plan: Plan; readonly words: string }[]>([]);
  /** What a paper's payment check found, said after what the paper is (`pastDueWords`). */
  const paperSays = useRef<string[]>([]);
  /** Cards already written down as added, so a second path never writes the same one again. */
  const addedCards = useRef(new Set<string>());

  const recordCard = (turn: Offered | DebtChoice | Found | Changing | Budgeting | Exporting | Settling): void => {
    const card = storedFrom(turn);
    if (!card) return;
    if (card.state === "added") addedCards.current.add(card.id);

    const signature = JSON.stringify(card);
    if (lastRecorded.current.get(card.id) === signature) return;
    lastRecorded.current.set(card.id, signature);

    void keep(proposed(card, cardWords(turn, card.state)))
      .catch(() => {});
  };

  /**
   * A debt card, with the line and the amount filled where only one answer fits.
   *
   * "I paid my credit" names the one credit line and the Debt screen already
   * knows what is due on it. Every path that makes a debt card comes through
   * here, so a model reading and the rules reading end in the same card.
   */
  const debtCard = (draft: Draft, text: string, said: readonly string[] = []): { turn: DebtChoice; notes: readonly string[] } => {
    const fill = fillDebt(draft, text, debts, transactions, [...reference.wallets, ...reference.savings], asOf);
    const notes = [...new Set(said.map((n) => n.trim()).filter((n) => n !== ""))];
    /*
     * A payment of the whole of what is owed, filled in its two parts: what
     * was borrowed, and the interest and fees the lender added (owner, 2
     * December 2026, a card of the whole Maya Credit balance with "Interest
     * and fees" left at 0.00: "fix this like proper filling like fees").
     * Saved as the one payment it is either way (`withFeesPaid`). Only for
     * an amount said: a payment with none is not guessed to be the whole.
     */
    const once = feeReadTwice(fill.draft, transactions);
    const filled = once.amount !== null ? asAmountAndFees(once, transactions) : once;
    return {
      turn: {
        kind: "debt",
        draft: filled,
        state: "open",
        cardId: newCardId(),
        ...(fill.newPerson ? { newPerson: fill.newPerson } : {}),
        ...(notes.length > 0 ? { notes } : {}),
      },
      notes: fill.newPerson
        ? [...fill.notes, `**${fill.newPerson}** is not on your debt list yet. Press **Add ${fill.newPerson}** on the card and every movement with them adds up in one place.`]
        : fill.notes,
    };
  };

  /**
   * Each card as it was first read, by card id.
   *
   * What the owner changed before saving is the lesson, so the first reading
   * has to outlive the card's own edits.
   */
  const firstRead = useRef(new Map<string, Draft>());

  /** Learn from a card whose row was saved: every field changed is a lesson (domain/learning.ts). */
  const learnFrom = (turn: Offered, saved: Draft): void => {
    /*
     * A picture card added is an example too: this paper, filed this way.
     * Added means paid, whatever kind of paper it was read as.
     */
    if (turn.paper?.text && !turn.paper.teach) {
      const paper = taughtFromCard(turn.paper.kind, turn.paper.text, saved, true);
      log(paperEvent(paper));
      setTaught((prev) => [...prev, { ...paper, at: new Date().toISOString() }]);
    }
    const first = firstRead.current.get(turn.cardId) ?? turn.proposal.draft;
    const lessons = lessonsFrom(first, saved, turn.proposal.said ?? "", reference);
    if (lessons.length === 0) return;
    for (const lesson of lessons) log(lesson);
    // Used from the next sentence on, not from the next visit.
    setLearnedEvents((prev) => [...prev, ...lessons]);
  };

  const say = (given: Turn): void => {
    // Every card gets an id it keeps across a refresh, so its later states replay onto it.
    const turn: Turn =
      (isFound(given) || isChanging(given) || isBudgeting(given) || isExporting(given) || isSettling(given)) && !given.cardId
        ? { ...given, cardId: newCardId() }
        : given;
    if (isOffer(turn) && !firstRead.current.has(turn.cardId)) firstRead.current.set(turn.cardId, turn.proposal.draft);
    setTurns((prev) => [...prev, turn]);
    if (turn.kind === "you") {
      askedThisLoad.add(turn.text);
      try {
        window.localStorage.setItem(ASKED_HERE, turn.text);
      } catch {
        // Not remembered: a lost question is offered again once it is old enough.
      }
    }
    // Only what was said is kept. A card and a found list are decisions in
    // progress, and the entry or the bin already holds their outcome.
    /**
     * A chart is kept. A card is not.
     *
     * A card is a decision in progress, and storing one means it comes back
     * tomorrow offering to add a row that was already added. A chart is not a
     * decision, it is an answer, and asking to see the year by item only to
     * find the picture gone on the next visit loses the half of the
     * conversation that was hardest to ask for.
     *
     * The figures are stored, never an image: at most eight rows of label and
     * centavos, redrawn by the same renderer. Photos stay the one thing never
     * kept, described in the AI log with the bytes thrown away.
     */
    if (isChart(turn)) {
      void keep(drew(turn.chart, turn.chart.title, chartInWords(turn.chart)))
        .catch(() => {});
      return;
    }
    /**
     * A card is kept too, now, and every change to it.
     *
     * ── What changed, and why the old reasoning stopped holding ─────────
     *
     * Cards were not stored because a card is a decision in progress, and one
     * that came back tomorrow would offer to add a row already added. That
     * was right when nothing could tell the difference. It is not right now:
     * `duplicatesOf` puts a warning on any card whose row is already in the
     * ledger, naming the record and the fields that agree.
     *
     * Meanwhile the cost of not storing them was landing on the owner. Eight
     * cards read off a statement, one interruption, and a refresh threw all
     * eight away. That is lost work, not a stale decision, and they asked for
     * it to stop.
     *
     * The state is replayed rather than updated, because this collection
     * takes creates and refuses updates: settling writes a second message
     * carrying the same card id, and the last one wins. Append only is what
     * makes it a record, so it stays append only.
     */
    if (isOffer(turn) || isDebt(turn) || isFound(turn) || isChanging(turn) || isBudgeting(turn) || isExporting(turn) || isSettling(turn)) {
      recordCard(turn);
      return;
    }

    /*
     * A line said beside a card or a question is kept too.
     *
     * These were left out because the card they pointed at was not kept, and
     * a reload brought back "Apply it on the card" with no card under it.
     * Every card is kept now, so the line and its card come back together,
     * and leaving the line out was the other half of the same gap: "How much
     * was it?" and "I could not find an entry in that" were on screen, and
     * gone after a refresh (the owner, 26 September 2026).
     */

    /**
     * A message carrying photos waits until it knows what they were.
     *
     * ── Why the descriptions kept vanishing on a refresh ────────────────
     *
     * The photo is read after the message is on screen, which is right: the
     * owner sees what they sent immediately and the answer follows. But the
     * write happened here, at the moment it was said, and the descriptions
     * were attached to the turn a second or two later. So the stored message
     * had no `files` on it, and this collection is append only at the
     * database, deliberately, so the later update had nowhere to go.
     *
     * Nothing was broken about the writing or the rules. The message was
     * simply written a moment too early, every time.
     *
     * So a message with photos on it is not written here. `describeUpload`
     * writes it once the descriptions exist, which is the first moment the
     * message is complete.
     */
    if (isSaid(turn) && turn.shown && turn.shown.length > 0) return;
    // Its second look decides what is kept (`settleHeld`).
    if (isSaid(turn) && turn.held) return;

    void keep(said(turn.kind, withCheckWords(turn.text, turn.checked), turn.from, turn.described, turn.working))
      .catch(() => {});
  };

  /**
   * The answer a second look was running for, settled: the better answer in
   * its place when one came, else the first as it was, and either way the
   * one written to the record.
   */
  type HeldAnswer = { readonly text: string; readonly from: string | undefined; readonly checked?: AnswerCheck | undefined; readonly working?: string | undefined };
  const heldAnswers = useRef(new Map<string, HeldAnswer & { readonly settled?: HeldAnswer | null }>());
  /** Held answers already settled: a second look that comes back after its wait is over changes nothing. */
  const settledHeld = useRef(new Set<string>());
  /*
   * The answer is said once, when it is final. The first was shown and then
   * swapped for the second look a few seconds later, and the owner, 10
   * November 2026: "it gives me already a response then few seconds later it
   * changed ... longer response then few seconds later gives me shorter ...
   * i think its a glitch". While the second look runs the turn says only
   * that the figures are being checked.
   */
  const settleHeld = (key: string, better: HeldAnswer | null): void => {
    if (settledHeld.current.has(key)) return;
    const first = heldAnswers.current.get(key);
    // Arrived before the first was said: kept for when it is.
    if (!first) {
      heldAnswers.current.set(key, { text: "", from: undefined, settled: better });
      return;
    }
    settledHeld.current.add(key);
    heldAnswers.current.delete(key);
    const kept: HeldAnswer = { ...(better ?? { text: first.text, from: first.from, checked: first.checked }), working: first.working };
    setTurns((prev) => prev.map((t) => (isSaid(t) && t.held === key ? { ...t, text: kept.text, ...(kept.from !== undefined ? { from: kept.from } : {}), checked: kept.checked, held: undefined } : t)));
    void keep(said("assistant", withCheckWords(kept.text, kept.checked), kept.from, undefined, kept.working))
      .catch(() => {});
  };

  /**
   * What was said last time.
   *
   * Loaded into an empty thread, so a reload picks up where you left off
   * without a conversation already in progress being pushed down by its own
   * history.
   *
   * Twice: first the copy this device holds, which is there at once, then
   * the server's, which replaces it only while the thread is still just that
   * history. Asking the server first left the phone's AI screen empty for
   * seconds after every refresh (the owner, 26 September 2026).
   */
  const shownHistory = useRef<Turn[] | null>(null);
  /** Every saved message, cleared or not, for what earlier sessions said (`domain/memory.ts`). */
  const savedChat = useRef<readonly ChatMessage[]>([]);
  /**
   * The conversation as another device left it, waiting for this one to be
   * free: never over an answer on its way, a question waiting for its reply,
   * or a card being asked about (data/chatStore.ts, `watch`).
   */
  const remoteThread = useRef<Turn[] | null>(null);
  const idle = useRef(true);
  idle.current = !busy && pending === null && asking === null;
  const takeRemote = (): void => {
    const next = remoteThread.current;
    if (!next || !idle.current) return;
    remoteThread.current = null;
    shownHistory.current = next;
    setTurns(next);
  };
  useEffect(() => {
    takeRemote();
    // Only when this device becomes free.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, pending, asking]);
  useEffect(() => {
    let live = true;
    /*
     * The mark read as each answer comes, not once when the chat opens: a
     * conversation that finished loading after "Clear this view" was put
     * back on screen with everything that had just been cleared (29
     * November 2026 robot, clearing within two seconds of opening).
     */
    const rebuild = (all: readonly ChatMessage[]): Turn[] => rebuildThread(all, clearedAt());

    // Worked out once, outside the updater: React may call an updater twice.
    const show = (all: readonly ChatMessage[]): void => {
      if (!live) return;
      savedChat.current = all;
      const rebuilt = rebuild(all);
      if (rebuilt.length === 0) return;
      const lost = lostQuestion(all, rebuilt);
      if (lost !== null) rebuilt.push({ kind: "assistant", text: `${NOT_ANSWERED} the app was closed before the answer came. Your question is kept; press Try again.`, from: "this device", retry: lost });
      const was = shownHistory.current;
      shownHistory.current = rebuilt;
      setTurns((prev) => (prev.length === 0 || prev === was ? rebuilt : prev));
    };

    const store = chatStore(uid);
    void store
      .cached()
      .then(show)
      .catch(() => {})
      .finally(() => {
        void store.recent().then(show).catch(() => {});
      });
    // Said on the other device: shown here as it is said.
    const stop = store.watch((all) => {
      if (!live) return;
      savedChat.current = all;
      const rebuilt = rebuild(all);
      if (rebuilt.length === 0) return;
      remoteThread.current = rebuilt;
      takeRemote();
    });
    /*
     * Said in another chat on this page, the one a screen change threw away
     * included: shown here as it is kept, the same way, and whether one is
     * still answering (`pageChats`).
     */
    const hear = (news: PageNews): void => {
      if (!live) return;
      setElsewhere(answeringElsewhere(me));
      if (news.kind !== "kept" || news.by === me) return;
      void store
        .cached()
        .then((all) => {
          if (!live) return;
          savedChat.current = all;
          const rebuilt = rebuild(all);
          if (rebuilt.length === 0) return;
          remoteThread.current = rebuilt;
          takeRemote();
        })
        .catch(() => {});
    };
    pageChats.hearing.add(hear);
    setElsewhere(answeringElsewhere(me));
    return () => {
      live = false;
      stop();
      pageChats.hearing.delete(hear);
    };
  }, [uid]);

  /**
   * What became of a card, on screen and in the record.
   *
   * ── Why the write is out here and not inside the updater ───────────────
   *
   * A state updater must be pure. React calls it more than once in
   * development, and may re-invoke it under concurrent rendering, so a
   * database write inside one is a write that happens an unpredictable
   * number of times. The same mistake made the card replay drop every card
   * earlier today, which is how I know what it looks like when it bites.
   *
   * The turn is read from `turns` instead, which is the same value the
   * updater would have seen: nothing else settles a card, so there is no
   * newer state to miss.
   */
  /**
   * An entry just added from a card that looks like an open plan's payment,
   * or the money moved for a plan to save: offered as that, with a button,
   * never linked by itself (P4.9). "Transfer 1500 from gcash to maya bank"
   * with "Save into Maya Bank" open was saved and the plan left open, so
   * safe to spend held the PHP 1,500.00 back after it had already left the
   * wallet (3 November 2026). The Add form asked; the chat did not.
   */
  const offerPlanLink = (rows: readonly Transaction[]): void => {
    if (!sink.canPlan) return;
    // The payment itself: a repayment's fee rows are not it (P12).
    const row = rows.find((r) => r.type === "Debt" && r.debtEffect === "repay") ?? rows.find((r) => r.type === "Spending" || r.type === "Transfer" || r.type === "Revenue");
    if (!row) return;
    const plans = settings.plans ?? [];
    const match = planPaidBy(row, plans, transactions, [...reference.wallets, ...reference.savings]);
    if (!match) return;
    const { left, makesSaving } = match;
    const all = [...transactions, ...rows];
    // Saved as spending, named as a saving into where this went: counting it makes it one (`misfiledSaving`).
    const plan = makesSaving ? asSaving(match.plan, makesSaving, reference.wallets, all, asOf) : match.plan;
    const next = linkPayments(plan, [row.id], all, asOf);
    const saving = isSave(plan);
    // A repayment with its interest saved beside it is one payment (P12).
    const counted = saving ? row.amount : paysDebt(plan) ? row.amount + (rows.find((r) => r.debtEffect === "interest" && r.id !== row.id)?.amount ?? 0) : row.total;
    const no = `#${String(row.recordNumber).padStart(4, "0")}`;
    const rest = Math.max(0, left - counted);
    /*
     * Paid more than the plan had left: the plan held back only what was
     * left, so the extra comes out of the day like any spending. A payment
     * a little over its plan was linked with nothing said about the extra
     * (owner, 21 December 2026).
     */
    const extra = counted > left ? counted - left : 0;
    const extraWords = extra === 0 ? "" : saving ? ` It is ${formatMoney(extra)} more than the plan had left; the extra is saved too, beyond the plan.` : ` It is ${formatMoney(extra)} more than the plan had left, so the extra ${formatMoney(extra)} counts as today's spending, not the plan's.`;
    // "₱1,075.52, with ₱1,075.52 left to pay" read as if nothing would be paid (3 November 2026): what is left is the plan's.
    const words = saving
      ? `${no}, ${formatMoney(counted)} into ${plan.into}, looks like the money for "${plan.title}", which has ${formatMoney(left)} left to move.${makesSaving ? ` The plan was saved as spending; counting this makes it a plan to save into ${plan.into}, as its words say.` : ""} Count it, and the plan ${next.status === "done" ? "is done" : `has ${formatMoney(rest)} left to move`} and stops being held back from safe to spend${next.status === "done" ? "" : " for this part"}.${extraWords} No entry is added or changed.`
      : `${no}, ${formatMoney(counted)}, looks like the payment for "${plan.title}", which has ${formatMoney(left)} left to pay. Count it, and the plan ${next.status === "done" ? "is paid" : `has ${formatMoney(rest)} left to pay`}${plan.setAside ? " and stops being held back from safe to spend" : ""}.${extraWords} No entry is added or changed.`;
    say({
      kind: "settle",
      debtId: "",
      words,
      action: saving ? "Count it as moved" : "Count it as paid",
      state: "open",
      planner: {
        rows: [
          { label: "Plan", value: plan.title },
          { label: "Entry", value: `${no}, ${formatMoney(counted)}` },
          { label: saving ? "Left to move" : "Left to pay", value: next.status === "done" ? "Nothing" : formatMoney(rest) },
        ],
        save: { plan: next, action: "plan.paid", summary: makesSaving ? `Made "${plan.title}" a plan to save into ${plan.into}, and linked ${no} to it as its money moved, from the chat.` : `Linked ${no} to "${plan.title}" as its ${saving ? "money moved" : "payment"}, from the chat.`, before: match.plan },
      },
    });
    log(aiEvent("proposed", "budget", { entry: words }));
  };

  const settle = (index: number, state: Offered["state"], recordNumber?: number): void => {
    const at = Date.now();
    const change = (t: Offered): Offered => ({
      ...t,
      state,
      ...(recordNumber === undefined ? {} : { recordNumber }),
      ...(state === "used" ? { usedAt: at } : {}),
    });

    const was = turns[index];
    if (was && isOffer(was)) recordCard(change(was));

    setTurns((prev) => prev.map((t, i) => (i === index && isOffer(t) ? change(t) : t)));
  };

  /**
   * Throw away every open card, and mean it.
   *
   * ── Why this is a function and not three copies of one line ─────────────
   *
   * Discarding a card one at a time went through `settle`, which calls
   * `recordCard` and writes the new state to the database. Discarding all of
   * them did not: all three bulk paths, the button and the two typed
   * commands, only called `setTurns`. The cards went grey on screen and
   * nothing was written, so the next refresh loaded them back from the
   * database exactly as they were, still open.
   *
   * The owner hit this on 21 September 2026: "I dicarded them all then
   * refresh then they are back." Work thrown away that reappears is worse
   * than work that was never thrown away, because the second time you are
   * not sure whether you already dealt with it.
   *
   * The button also logged nothing, so a batch thrown away never reached the
   * record the coderview calls "the list to fix next". Every discard is a
   * rejection now, however many went at once.
   */
  /*
   * Every kind of card, not only entries.
   *
   * 26 September 2026: "when I discard all or discard something then I
   * refresh some of them returning back". Only entry cards were written as
   * thrown away. A debt, budget, change or file card still open was set
   * aside on screen and nowhere else, so it came back open on the next load.
   */
  const discardEveryOpen = (said?: string): number => {
    let count = 0;
    for (const t of turns) {
      const closed = closedCard(t);
      if (!closed) continue;
      count += 1;
      if (isOffer(t)) {
        const d = t.proposal.draft;
        log(
          aiEvent("rejected", "add", {
            entry: `${d.date} ${d.flow} ${d.item} ${formatMoney(d.amount ?? 0)}`,
            ...(said ? { text: said } : {}),
          }),
        );
      }
      // The write that was missing. Without it the card comes back.
      recordCard(closed);
    }

    setTurns((prev) => prev.map((t) => closedCard(t) ?? t));
    setAsking(null);
    return count;
  };

  /**
   * Everything the conversation was holding, let go with it.
   *
   * 28 September 2026: "Clear this view" emptied the screen and nothing
   * else. A question still in flight answered into the empty view, an entry
   * still waiting on "which wallet?" took the next message as its answer, and
   * "set it" could reach a recommendation no longer on screen. A cleared
   * view is a new conversation, so nothing from before it is waited on.
   */
  const forgetConversation = (): void => {
    generation.current += 1;
    stopper.current?.abort();
    stopper.current = null;
    setBusy(false);
    setStage("");
    setPending(null);
    setAsking(null);
    entriesLeftBehind.current = null;
    clarifying.current = null;
    binnedHere.current = [];
    lastAdvice.current = null;
    budgetQuestion.current = null;
    renaming.current = null;
    lastPictures.current = [];
    lastWasPicture.current = false;
    lastPictureWords.current = "";
    wordsOfferedAlone.current = null;
  };

  /** The credit lines an answer can name ("borrowed on Maya Credit"): not the people money is held for. */
  const creditLines: readonly LineToName[] = debts
    .filter((d) => !d.archived && d.form !== "pass-through")
    .map((d) => ({ id: d.id, name: d.name, wallet: d.wallet }));

  /** Every item name the ledger and the lists use, for "how much did I spend on food" (`spendAsk.ts`). */
  const knownItems = useMemo(
    () => [
      ...new Set(
        [
          ...transactions.map((t) => t.item.trim()),
          ...reference.spendingTypes.map((s) => (typeof s === "string" ? s : s.name).trim()),
          ...reference.bills,
          ...reference.subscriptions,
        ].filter((name) => name !== ""),
      ),
    ],
    [transactions, reference],
  );
  /**
   * Figures asked to be made up ("random data", "a sample budget", "make up
   * five months"), never a word of the owner's own items: "Random
   * necessities 50 cash" is an entry, and "Random" is an income item.
   */
  const asksInvented = (text: string): boolean => {
    // The owner's own names of two words or more go first: "random necessities 50 cash" is an entry.
    const own = [...knownItems]
      .filter((k) => k.trim().includes(" "))
      .sort((a, b) => b.length - a.length)
      .reduce((t, k) => t.replace(new RegExp(`\\b${k.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), " "), text);
    const DATA = String.raw`(?:data|figures?|numbers?|budgets?|spending|expenses?|income|earnings?|savings?|plans?|list|table|charts?|graph|pie|scenarios?|examples?|samples?|months?|weeks?|years?|amounts?|breakdown)`;
    // Said as a thing to make: "random data", "a sample budget", "fake numbers for 3 months". Never "random 200 from mom".
    const madeThing = new RegExp(String.raw`\b(?:random|sample|example|fake|dummy|mock|made[\s-]?up|imaginary|hypothetical|pretend)\s+(?:\w+\s+){0,3}?${DATA}\b`, "i");
    // Or asked to be made: "make up", "come up with", "generate", "invent", with something to make.
    const makeIt = new RegExp(String.raw`\b(?:make\s+up|come\s+up\s+with|generate|invent|create\s+(?:a|some)\s+(?:random|sample|fake))\b[^.?!]*\b${DATA}\b`, "i");
    /*
     * A statement, report or export is of the owner's own records, whatever
     * verb asks for it: "Generate a statement of spending last month only"
     * came back as made-up figures (owner, 17 November 2026). Only a word
     * that says the figures are invented makes it so.
     */
    const ownRecords = /\b(?:statements?|reports?|summary|summari[sz]e|pdf|csv|spreadsheet|sheet|export|my|mine|last\s+month|this\s+month|last\s+year|this\s+year|records?|ledger|entries)\b/i.test(own);
    return madeThing.test(own) || (makeIt.test(own) && !ownRecords);
  };

  /** How many spending entries use each word, item and description, for finding what a question is about. */
  const ledgerWords = useMemo(() => {
    const count = new Map<string, number>();
    for (const t of transactions) {
      if (t.type !== "Spending") continue;
      for (const w of new Set(`${t.item} ${t.description}`.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/\s+/))) {
        if (w.length >= 3) count.set(w, (count.get(w) ?? 0) + 1);
      }
    }
    return count;
  }, [transactions]);

  /**
   * What the conversation is about: the item the last few questions named,
   * newest first. "Let see it in trend" after a gym question drew all
   * spending, and "how much i spent last time?" after the gym chart gave
   * September's total (26 October 2026). Read from what was said, so it
   * holds across a reload and however long ago it was asked.
   */
  const subjectSaid = (): string | null => {
    /*
     * Only the question just asked, past a shape said alone or a thanks
     * (`drawBack.ts`). Three questions back, "can you show that in chart?"
     * after a forecast drew the gym from the question before it (owner,
     * 9 November 2026).
     */
    const text = questionMeant(turns.filter((t): t is Said => t.kind === "you").map((t) => t.text).reverse(), "");
    if (!text) return null;
    // A breakdown of everything has no one subject: its words are not one to draw.
    if (/\bbreak\s*down\b|\bbreakdown\b|\bcategor(?:y|ies)\b|\bby\s+(?:kind|item|type)\b/i.test(text) && !itemNamed(text, knownItems)) return null;
    // A forecast is of every item: a word in it is not the subject.
    if (asksForecast(text)) return null;
    const item = itemNamed(text, knownItems);
    if (item) return item;
    // Or a word the spending entries use, "gym" for Self Care (Gym): the rarest one said.
    const said = text.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !SUBJECT_STOP.has(w) && (ledgerWords.get(w) ?? 0) >= 2);
    return said.sort((a, b) => (ledgerWords.get(a) ?? 0) - (ledgerWords.get(b) ?? 0))[0] ?? null;
  };
  /**
   * The chart said last, when nothing has been asked since but the shape of
   * a picture: what "bars" or "pie" said next is about.
   */
  const recentChart = (): Chart | undefined => {
    for (let i = turns.length - 1; i >= 0 && i >= turns.length - 4; i -= 1) {
      const t = turns[i]!;
      if (isChart(t)) return t.chart;
      if (t.kind === "you" && (drawReply(t.text) ?? drawsBack(t.text)) === null) return undefined;
    }
    return undefined;
  };
  /** The question a chart was drawn from, without the shape it was drawn in, and keeping its grouping over time. */
  const redrawAsked = (chart: Chart): string | null => {
    /*
     * A comparison redrawn is the later period, by what it was split by:
     * "show that as a pie" after November against June drew all of June,
     * the period the question named (9 November 2026 sweep).
     */
    const periods = chart.against?.periods;
    if (periods && !chart.measure) {
      const subject = chart.title.split(",")[0] ?? "";
      // A whole month by its name, so the pie is titled "October 2026", not "Oct 1 to Oct 31 2026" (10 November 2026 sweep).
      const when = /^[A-Z][a-z]+ \d{4}$/.test(periods.now.name) ? periods.now.name : `${periods.now.from} to ${periods.now.to}`;
      return `${subject} ${when}`.trim();
    }
    if (!chart.asked) return null;
    const base = chart.asked
      .replace(/\b(?:as\s+(?:a|an)\s+)?(?:pie(?:\s+chart)?|donut|doughnut|bar\s+(?:chart|graph)|bars?|line(?:\s+chart)?|trend|chart|graph|plot)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!base) return null;
    const over: Partial<Record<Chart["by"], string>> = { day: "daily", week: "weekly", month: "by month", year: "by year" };
    const asked = overTime(chart.by) && groupingOf(base) !== chart.by ? `${base} ${over[chart.by] ?? ""}`.trim() : base;
    /*
     * And its period, which the words may only have implied: "pie" after a
     * trend of the gym across the whole ledger drew 2026 alone, "by month"
     * reading as this year (4 November 2026 sweep). The title ends with it.
     */
    const marker = ` by ${chart.by}, `;
    const at = chart.title.indexOf(marker);
    const period = at >= 0 && !chart.measure && !chart.against ? chart.title.slice(at + marker.length) : "";
    if (!period) return asked;
    const want = windowOf(`in ${period}`, asOf);
    const got = windowOf(asked, asOf);
    return got.from === want.from && got.to === want.to ? asked : `${asked} in ${period}`;
  };
  /** When each item was last used, so the reader is told which ones are years old (aiClient.ts). */
  const lastUsed = useMemo(() => itemsLastUsed(transactions), [transactions]);

  /**
   * The owner's own name, as a statement prints it: the one they signed in
   * with, and any they have filed as their own before. "Received money from"
   * it is money moved between their accounts (domain/statementSense.ts).
   */
  const ownNames = useMemo(
    () => [...(ownerName.trim() && !ownerName.includes("@") ? [ownerName.trim()] : []), ...ownNamesIn(transactions)],
    [ownerName, transactions],
  );

  /** The card a correction would apply to: the last one still open. */
  /** The drafts of a batch being offered, and the cards still open: what one card's money can be placed by. */
  const batchDrafts = useRef<Draft[]>([]);
  const openDrafts = (): Draft[] => [
    ...turns.filter((t): t is Offered => isOffer(t) && t.state === "open").map((t) => t.proposal.draft),
    ...batchDrafts.current,
  ];

  const openCard = (): { index: number; turn: Offered } | null => {
    for (let i = turns.length - 1; i >= 0; i--) {
      const turn = turns[i];
      if (turn && isOffer(turn) && turn.state === "open") return { index: i, turn };
    }
    return null;
  };

  /** The running month's budget against the money held, as the Budget screen works it out. */
  const moneyThisMonth = () => {
    const y = Number(asOf.slice(0, 4));
    const m = Number(asOf.slice(5, 7));
    const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: y, month: m, asOf });
    return incomeBudget({ transactions: reportRows, reference, plan: budgets[String(y)], year: y, month: m, safe: brief.safe ? brief.safe.safe : null, spendable: brief.safe ? spendable(brief.safe) : null, plans: brief.safe?.reservedPlans, spent: assessMonthFor(reportRows, budgets, y, m).spending.spent, asOf });
  };
  /** The bills a month keeps inside a total: the latest month before it with bills set, back across New Year, else the month's own bills. */
  const latestBills = (year: number, month: number): Centavos => {
    for (let back = 1; back <= 12; back += 1) {
      const i = year * 12 + (month - 1) - back;
      const b = budgets[String(Math.floor(i / 12))]?.billsSubs?.[i % 12] ?? 0;
      if (b > 0) return b;
    }
    return monthBills(transactions, reference, year, month, asOf).total;
  };
  /** A budget proposed for the running month, held to what the money covers (`holdToMoney`). */
  const heldToMoney = (ask: BudgetAsk): { readonly ask: BudgetAsk; readonly note: string } => {
    if (ask.kind !== "tracks" || ask.by) return { ask, note: "" };
    if (ask.year !== Number(asOf.slice(0, 4)) || ask.month !== Number(asOf.slice(5, 7))) return { ask, note: "" };
    const ib = moneyThisMonth();
    return ib ? holdToMoney(ask, ib, incomeStillToCome(reportRows, ask.year, ask.month, ib.cameIn)) : { ask, note: "" };
  };

  /**
   * The open cards that are the same entry as the one at `index`: the same
   * day, amount and type, with the kind or the description in common. One
   * message read twice (on this device, then by the model) leaves two such
   * cards, the later folded as "Same as card 1".
   *
   * ── Why a change goes to all of them ────────────────────────────────────
   *
   * The owner, 18 November 2026: "I have food 50", then changed it to
   * another kind, "like the ai wouldn't change like it stick". The change
   * went to one card, which then arrived at the bottom; the other, still
   * Food, was now the earlier of the two, so it was the one shown in full
   * and the edited card was folded under it as its repeat. What was on
   * screen never changed. Now the change is carried to every copy, and the
   * edited card comes first with its copies folded after it.
   */
  const twinsOf = (index: number, before: Draft): Offered[] =>
    turns.flatMap((t, i) => {
      if (i === index || !isOffer(t) || t.state !== "open") return [];
      const other = t.proposal.draft;
      return repeatsWithin([before, other]).size > 0 || repeatsWithin([other, before]).size > 0 ? [t] : [];
    });

  /** A copy of a card, given the fields one change moved on it, written so a refresh keeps it. */
  const carryTo = (twin: Offered, before: Draft, after: Draft, what: string): Offered => {
    const moved = (Object.keys(after) as (keyof Draft)[]).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
    const draft = { ...twin.proposal.draft } as Record<string, unknown>;
    for (const k of moved) draft[k] = after[k];
    const next: Offered = { ...twin, live: undefined, proposal: { ...twin.proposal, draft: draft as unknown as Draft, adjustments: [...twin.proposal.adjustments, what] } };
    recordCard(next);
    return next;
  };

  /**
   * The card at `index`, changed, arriving again at the bottom under what was
   * said, as the corrections further down do: the same card, keeping its id.
   * Its copies follow it, changed the same way (`twinsOf`).
   */
  const reviseCard = (index: number, turn: Offered, draft: Draft, what: string, said: string): void => {
    const proposal = { ...turn.proposal, draft, adjustments: [...turn.proposal.adjustments, what] };
    recordCard({ ...turn, proposal, state: "open", live: undefined });
    const twins = twinsOf(index, turn.proposal.draft).map((t) => carryTo(t, turn.proposal.draft, draft, what));
    const gone = new Set(twins.map((t) => t.cardId));
    setTurns((prev) => [
      ...prev.filter((t, i) => i !== index && !(isOffer(t) && gone.has(t.cardId))),
      { kind: "you", text: said },
      { kind: "proposal", proposal, state: "open", cardId: turn.cardId },
      ...twins,
    ]);
  };

  /** Mark one found row as dealt with, so its button does not offer twice. */
  const settleFound = (index: number, ...ids: readonly string[]): void => {
    const was = turns[index];
    // Kept, like a card's state, so a row binned from this list is not offered again after a refresh.
    if (was && isFound(was)) recordCard({ ...was, done: [...was.done, ...ids] });
    setTurns((prev) =>
      prev.map((t, i) =>
        i === index && isFound(t) ? { ...t, done: [...t.done, ...ids] } : t,
      ),
    );
  };

  /**
   * A change, budget or file card decided, on screen and in the record.
   *
   * Written from `turns` rather than inside the updater, for the reason given
   * at `settle`: an updater must be pure.
   */
  /**
   * Applied changes as they were before, from each card's own before and
   * after, for "put it back" (20 October 2026: review fixes moved balances
   * that were right). A row edited again since is left alone and named.
   */
  const putBackRows = (cards: readonly Changing[]): { back: { before: Transaction; after: Transaction }[]; moved: string[] } => {
    const byId = new Map(transactions.map((t) => [t.id, t] as const));
    const keys = (a: Transaction, b: Transaction): (keyof Transaction)[] =>
      (Object.keys({ ...a, ...b }) as (keyof Transaction)[]).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    const back: { before: Transaction; after: Transaction }[] = [];
    const moved: string[] = [];
    for (const card of cards) {
      for (const r of card.plan.rows) {
        const now = byId.get(r.before.id);
        if (!now || back.some((x) => x.before.id === now.id)) continue;
        const fields = keys(r.before, r.after);
        if (fields.some((k) => JSON.stringify(now[k]) !== JSON.stringify(r.after[k]))) {
          if (!fields.every((k) => JSON.stringify(now[k]) === JSON.stringify(r.before[k]))) moved.push(`#${String(now.recordNumber).padStart(4, "0")}`);
          continue;
        }
        // Already back as it was: nothing to do and nothing to say.
        if (fields.every((k) => JSON.stringify(now[k]) === JSON.stringify(r.before[k]))) continue;
        const original = { ...now } as Record<string, unknown>;
        for (const k of fields) original[k] = r.before[k];
        // In the shape the database takes, every wallet moved as before (`consistentRow`).
        back.push({ before: now, after: consistentRow(original as unknown as Transaction) });
      }
    }
    return { back, moved };
  };

  const decide = (index: number, state: "applied" | "discarded"): void => {
    const was = turns[index];
    if (was && (isChanging(was) || isBudgeting(was) || isExporting(was) || isSettling(was))) recordCard({ ...was, state });
    setTurns((prev) =>
      prev.map((t, i) => (i === index && (isChanging(t) || isBudgeting(t) || isExporting(t) || isSettling(t)) ? { ...t, state } : t)),
    );
  };

  /**
   * A card that came back from the record, read against the ledger as it is now.
   *
   * Only the ids and the changed fields are kept, so the rows are looked up
   * here, when the card is drawn, rather than when the conversation loaded:
   * the conversation arrives before the ledger does, and a list resolved at
   * load time came back empty. A row that has since gone from both the
   * ledger and the bin simply drops out of the card.
   */
  const current = (turn: Turn): Turn => {
    if (isFound(turn) && turn.restored && turn.candidates.length === 0) {
      const everywhere = new Map<string, Transaction>();
      for (const row of deleted) everywhere.set(row.id, row);
      for (const row of transactions) everywhere.set(row.id, row);
      // A review list keeps its "What to do" and its Edit-only rows after a reload, read from the checks as they are now.
      const flaggedNow = turn.review ? new Map(flaggedRows(transactions, { wallets: [...reference.wallets, ...reference.savings] }).map((f) => [f.row.id, f] as const)) : null;
      const candidates = turn.restored.flatMap(({ id, why }, n) => {
        const row = everywhere.get(id);
        const f = flaggedNow?.get(id);
        return row ? [{ row, score: 100 - n, why: [...why], ...(f ? { todo: [...f.todo], noBin: !f.binnable } : flaggedNow ? { noBin: true } : {}) }] : [];
      });
      return { ...turn, candidates };
    }
    if (isChanging(turn) && turn.restored && turn.plan.rows.length === 0 && turn.plan.refused.length === 0) {
      const byId = new Map(transactions.map((t) => [t.id, t] as const));
      const rows = turn.restored.rows.flatMap(({ id, b, a }) => {
        const row = byId.get(id);
        return row ? [{ before: { ...row, ...b } as Transaction, after: { ...row, ...a } as Transaction }] : [];
      });
      const refused = turn.restored.refused.flatMap(({ id, reason }) => {
        const row = byId.get(id);
        return row ? [{ row, reason }] : [];
      });
      return { ...turn, plan: { rows, refused } };
    }
    if (isBudgeting(turn) && turn.restored && turn.state === "open" && turn.ask) {
      // Planned again against today's budget: the month may have closed, or the change been made since.
      const plan = planBudget(turn.ask, budgets, asOf, new Date().toISOString());
      if (plan.outcome.refused) return { ...turn, plan: { ...turn.plan, words: `${turn.plan.words} ${plan.outcome.refused}` }, state: "discarded" };
      if (plan.outcome.written.length === 0) return { ...turn, state: "applied" };
      return { ...turn, plan };
    }
    return turn;
  };

  /** The month after the one `asOf` is in. */
  const nextOf = (day: string): { year: number; month: number } => {
    const y = Number(day.slice(0, 4));
    const m = Number(day.slice(5, 7));
    return m === 12 ? { year: y + 1, month: 1 } : { year: y, month: m + 1 };
  };

  /** The last budget this device recommended, so "set it" takes both parts and "the separation" shows them. */
  const lastAdvice = useRef<{ advice: BudgetAdvice; text: string; asked: string } | null>(null);
  /**
   * A plan said with no amount ("I'm planning a trip next month"): asked
   * for, and the next short reply with a figure ("5000", "around 5k by dec
   * 20") makes its Planner card (planIntent.ts).
   */
  const pendingPlan = useRef<{ readonly input: PlanInput; readonly dueSaid: boolean; readonly at: number; readonly asked?: boolean } | null>(null);
  /** The saved plan the conversation is about, so "move it", "skip it", "I paid it" need no name (`plannerAsk.ts`, focus). */
  const planFocus = useRef<{ readonly id: string; readonly at: number } | null>(null);
  /** The thing last talked about as a plan, with its price once said, so "add it as a plan" after "Not now" still knows it. */
  const lastWish = useRef<{ readonly input: PlanInput; readonly at: number } | null>(null);
  /** While an answer is the app's own working said by the model (`aiFirst`): its Plan and Entry lines are not offered or shown. */
  const linesOff = useRef(false);
  /**
   * Planner cards to show under the answer being worked out, so "how much do
   * I need next month? add it as a plan" is answered and then carded, in that
   * order (27 October 2026).
   */
  /*
   * A plan on the Planner already, said again with a question: said back
   * after the answer, as a Move card when another time was said
   * (`alreadyPlannedWords`, `moveSaid`).
   */
  const queuedPlans = useRef<({ readonly plan: Plan; readonly words: string } | { readonly ask: string } | { readonly move: Plan; readonly to: { readonly due: IsoDate; readonly kind: DueKind } | null; readonly words: string })[]>([]);
  /** The last "money until my salary" question, for its follow-ups ("what about gas", "that's confusing"). */
  const bridgeRef = useRef<{ readonly ask: BridgeAsk; readonly asked: string } | null>(null);
  /** When Needs review was last asked about here, for "fix it" and "what to do" after it. */
  const reviewAsked = useRef<number | null>(null);
  /** The question the budget-against-income answer replied to, for "ok add that new budget" after it. */
  const incomeAnswered = useRef<string | null>(null);
  /** The budget question just asked, so the next message can answer it. */
  const budgetQuestion = useRef<{ year: number; month: number; toMonth?: number; scope: "month" | "rest" | "year" } | null>(null);

  /** A total, its parts and what was said about all of them, in a typed message (domain/entryTotals.ts). */
  const totalsIn = (text: string) => {
    const totals = readTotals(text);
    const kinds = reference.spendingTypes.map((t) => t.name);
    // "Just make it random" beside the entry names its kind (`entryAside.ts`).
    const aside = withoutAside(text, kinds).kind;
    return {
      totals,
      item: namedIn(totals.restated, kinds) ?? aside,
      aside: aside !== null,
      words: totalWords(totals, formatMoney),
    };
  };
  const saidItemWords = (item: string, aside = false): string => (aside ? `Booked as ${item}, as you said.` : `Booked as ${item}: you said they were all ${item}.`);
  /** The spending card made last within the message being read, for "also" in a message of several entries. Cleared at each send. */
  const offeredInSend = useRef<RecentEntry | null>(null);
  /** The commands pressed under each answer, so each makes its card once (`AnswerWords`). */
  const pressedCommands = useRef(new WeakMap<object, ReadonlySet<string>>());
  const [, setPressedTick] = useState(0);
  /** The entry card said last in this conversation, added or still open, for "also" (`entryAside.ts`). */
  const entryJustBefore = (): RecentEntry | null => {
    for (const t of [...turns].reverse().slice(0, 8)) {
      if (!isOffer(t) || (t.state !== "added" && t.state !== "open")) continue;
      const d = t.live ?? t.proposal.draft;
      return { amount: d.amount, item: d.item, description: d.description, said: t.proposal.said ?? "", ...(t.recordNumber !== undefined ? { recordNumber: t.recordNumber } : {}) };
    }
    return null;
  };
  /** The entries in a message, without a sentence that only names their kind ("Just make it random", `entryAside.ts`). */
  const entriesIn = (note: string): string[] => splitEntries(withoutAside(note, reference.spendingTypes.map((t) => t.name)).rest);
  /** A reading filed under the kind the owner said they all were, saying so. */
  const fileAsSaid = <R extends { draft: Draft; because: readonly string[] }>(read: R, item: string | null, aside = false): R => {
    const filed = withSaidItem(read, item);
    return filed === read ? read : { ...filed, because: [...read.because.filter((b) => !/^Booked as /.test(b)), saidItemWords(item ?? "", aside)] };
  };

  /**
   * What the Budget screen's forecast plans for a month: the figure "use the
   * forecast" means. The same usual month (`domain/outlook.ts`), read from
   * the same months, so the chat and the screen give one figure.
   */
  const forecastFor = (year: number, month: number): { spending: number; billsSubs: number } | null => {
    const nowYear = Number(asOf.slice(0, 4));
    // A month already running or over has no forecast, only what it spent.
    if (year * 12 + month <= nowYear * 12 + Number(asOf.slice(5, 7))) return null;
    const o = outlookFor(transactions, budgets, year, month, asOf, { stopped: settings.stopped ?? [], debts, readBefore: nextOf(asOf) });
    return o.read.length > 0 && o.total > 0 ? { spending: o.spending, billsSubs: o.billsSubs } : null;
  };

  const replaceProposal = (index: number, proposal: Proposal): void =>
    setTurns((prev) =>
      prev.map((t, i) => (i === index && isOffer(t) ? { ...t, proposal: afterFigureChange(t.proposal, proposal) } : t)),
    );

  /**
   * Put one wallet on every open card that is missing one.
   *
   * A statement screenshot is one account, so picking the wallet eight times
   * is eight taps to say the same thing once.
   */
  const applyToAll = (source: Draft): void =>
    setTurns((prev) =>
      prev.map((t) => {
        if (!isOffer(t) || t.state !== "open") return t;
        const draft = t.proposal.draft;
        /*
         * The side each card's money moves on. A borrowing lands in a wallet;
         * putting the wallet on its "from" side as well made "Maya -> Maya",
         * which moves nothing, and two Maya Credit borrowings were saved that
         * way on 27 September 2026.
         */
        const side = draft.flow === "Debt" ? debtWalletDirection(draft.debtEffect) : draft.flow === "Revenue" ? "in" : "out";
        if (side === "none") return t;
        const wants = side === "in" ? "toWallet" : "fromWallet";
        if (draft[wants]) return t;
        const value = source.fromWallet || source.toWallet;
        if (!value) return t;
        const other = side === "in" ? "fromWallet" : "toWallet";
        return { ...t, proposal: { ...t.proposal, draft: { ...draft, [wants]: value, ...(draft.flow === "Debt" ? { [other]: "" } : {}) } } };
      }),
    );

  /** From Settings, clamped there, so a typo cannot ask for a hundred. */
  const limits = imageLimits(settings.ai);

  /**
   * Pictures already sent in this session, by fingerprint.
   *
   * ── Why the message-level check was not enough ────────────────────────
   *
   * `readFiles` refuses the same file twice in one message, which is the
   * case where three identical copies go up together. The owner hit the other
   * one: send a receipt, read the card, and send the same receipt again a few
   * minutes later in a new message. Nothing compared them, because by then
   * the first message's attachments were gone.
   *
   * Said, not refused. Re-sending a photo is often deliberate: the first read
   * came back "nothing readable" and the owner is trying again, and refusing
   * that would break the retry. What is wrong is doing it without noticing,
   * so this notices out loud and leaves the decision alone.
   */
  const sentBefore = useRef(new Map<string, string>());
  /**
   * The pictures last sent, this session, for reading again when asked.
   *
   * 28 September 2026: "Read it", "Read the receipt" and "look at the
   * receipt" were each sent with no picture attached, reached the chat, and
   * were told it "cannot read a physical receipt", or were given a receipt
   * that was never there. The picture was a message above. Kept in memory
   * only, like every picture: nothing is stored.
   */
  const lastPictures = useRef<readonly Attachment[]>([]);
  /** The last message was those pictures, so a bare "again" means them. */
  const lastWasPicture = useRef(false);
  /**
   * The words sent with those pictures, read with them again on "try again".
   *
   * 5 November 2026: "I spent 280 on food too" went with two receipts, the
   * model could not be reached, and nothing was read at all, the sentence
   * included. "Try again" then read the receipts with the words "Try again",
   * and the ₱280.00 was never offered. It is not in the ledger.
   */
  const lastPictureWords = useRef("");
  /** The model could not be reached for the pictures just sent, so their words are read here (`offerWordsAlone`). */
  const picturesUnread = useRef(false);
  /** What was offered from those words while the pictures were unread: not offered again when the pictures are. */
  const wordsOfferedAlone = useRef<{ readonly note: string; readonly drafts: readonly Draft[] } | null>(null);
  /**
   * "Change the title" was asked with no words after it: the next message is
   * the title, for the entry waiting on a question or for this card.
   */
  const renaming = useRef<"pending" | { readonly cardId: string } | { readonly rowId: string } | null>(null);

  const attach = async (given: ArrayLike<File> | null): Promise<void> => {
    if (!given || given.length === 0) return;
    /*
     * Copied now. The picker is cleared straight after it hands the files
     * over, and a FileList is live: by the time the files were read it was
     * empty, so the full-size original of a long screenshot was never found
     * and only the shrunk copy, where no letter is legible, was read.
     */
    const picked = Array.from(given);
    const { attachments, rejected } = await readFiles(picked, files, limits);

    const seenAgain = attachments.filter(
      (a) => a.digest !== undefined && sentBefore.current.has(a.digest),
    );

    if (attachments.length > 0) setFiles((prev) => [...prev, ...attachments]);
    /*
     * Read now, on this device, while the note is still being typed: by the
     * time Send is pressed the text is ready and only the AI step is left
     * (data/ocr.ts). Nothing is sent anywhere by this.
     */
    for (const a of attachments) {
      if (a.kind !== "image" || !a.dataUrl) continue;
      // The file as it arrived, not the copy shrunk for sending: a long screenshot is only legible at full size.
      const original = picked.find((f) => f.name === a.name);
      if (original) void readOriginal(a.digest ?? a.dataUrl, original);
      else void readPicture(a.dataUrl, a.digest);
    }
    for (const r of rejected) {
      say({ kind: "assistant", text: `${r.name}: ${r.reason}`, from: "this device" });
    }

    for (const a of seenAgain) {
      const when = a.digest ? sentBefore.current.get(a.digest) : undefined;
      say({
        kind: "assistant",
        text: `${a.name} is the same picture you sent at ${when}. Send it again if that is what you meant: anything it reads that is already in the ledger will say so on the card.`,
        from: "this device",
      });
    }
  };

  /**
   * Put a read row in front of the owner, or ask for what is missing from it.
   *
   * One question at a time: a card with three blanks on it is a form, and a
   * form is what the assistant exists to avoid.
   */
  /**
   * The paper a card was read off, while a picture is being read: the
   * reading that holds the card's amount (or the first), its kind as the
   * trained reader or the nearest taught example says, numbers masked.
   */
  const paperOf = (draft: Draft): Offered["paper"] => {
    const now = pictureNow.current;
    if (!now || now.readings.length === 0) return undefined;
    const pairs: string[] = [];
    for (let k = 0; k < now.readings.length; k += 2) pairs.push(`${now.readings[k] ?? ""}\n${now.readings[k + 1] ?? ""}`);
    /*
     * The picture whose reading shows the card's amount. With several
     * pictures and none showing it, none is guessed: the first picture's
     * reading was kept for another's card, and taught the next receipt from
     * that shop the wrong amount and wallet (6 October 2026, `filedOnItsOwn`).
     */
    const amount = draft.amount;
    const text = (amount ? pairs.find((p) => printedIn(p, amount)) : undefined) ?? (pairs.length === 1 ? pairs[0] : undefined) ?? "";
    if (!text.trim()) return undefined;
    const near = nearestTaught(text, training.taught, 0.5);
    const kind = near ? near.paper.kind : classifyPaper(text, training.model).kind;
    return { kind, text: maskNumbers(text).slice(0, 1800), teach: now.teach };
  };

  /** A training card taught: the example kept, nothing added (domain/paperMemory.ts). */
  const teachCard = (index: number, turn: Offered, kind: PaperKind): void => {
    hold(index);
    const draft = turn.live ?? turn.proposal.draft;
    const text = turn.paper?.text ?? "";
    if (!text) {
      say({
        kind: "assistant",
        ephemeral: true,
        text: 'This card came back after a refresh without what was read off its picture, so it cannot be taught. Send the picture again with "train".',
        from: "this device",
      });
      return;
    }
    const paper = taughtFromCard(kind, text, draft, !UNPAID.has(kind));
    log(paperEvent(paper));
    setTaught((prev) => [...prev, { ...paper, at: new Date().toISOString() }]);
    const taughtTurn: Offered = { ...turn, state: "taught", paper: { kind, text, teach: true } };
    recordCard(taughtTurn);
    setTurns((prev) => prev.map((t, j) => (j === index && isOffer(t) ? taughtTurn : t)));
    const filed = UNPAID.has(kind)
      ? "not paid, so papers like it make no entry until you say they were paid"
      : [draft.item, draft.fromWallet ? `from ${draft.fromWallet}` : ""].filter(Boolean).join(", ");
    say({
      kind: "assistant",
      ephemeral: true,
      text: `Taught: ${PAPER_WORDS[kind]}${filed ? `, ${filed}` : ""}. Papers that read like it will be read the same way. Nothing was added to the ledger.`,
      from: "this device",
    });
  };

  const offer = async (
    given: Proposal,
    hint: string,
    useHistory = true,
    batch = false,
    settled: readonly Blank[] = [],
    /** What the reading is checked against, when not the words it came from. */
    against?: string,
  ): Promise<CardToAsk | null> => {
    // Steps 2 and 3 below are the work this names: your corrections, then the
    // ledger and Settings. It is set here because it starts here.
    setStage("Checking it against your ledger");
    /*
     * "I also treated my friend gym" after paying for the gym: the same
     * amount as the entry just before, said on the card (`entryAside.ts`).
     * Two PHP 0.00 cards came of it on 10 November 2026.
     */
    /*
     * In one message of several entries too: "paid jeep fare ... cash. I also
     * paid fare for my classmate" asked how much the second was (owner, 11
     * November 2026). The entry before is then the card made a moment ago in
     * the same message (`offeredInSend`), not yet in the conversation.
     */
    const carried = given.draft.flow === "Spending" && (given.draft.amount ?? 0) <= 0 ? sameAsBefore(given.said ?? hint, offeredInSend.current ?? entryJustBefore()) : null;
    if ((given.draft.amount ?? 0) > 0 && given.draft.flow === "Spending") offeredInSend.current = { amount: given.draft.amount, item: given.draft.item, description: given.draft.description, said: given.said ?? hint };
    const proposal: Proposal = carried
      ? {
          ...given,
          draft: { ...given.draft, amount: carried.amount },
          adjustments: [...given.adjustments.filter((a) => !/^No amount was in that|needs one thing: the amount/i.test(a)), carried.because],
        }
      : given;
    /*
     * A card for the entry a question is still waiting on answers it.
     * 5 October 2026: "Transfer extra cash to cash" was asked how much, the
     * chat then wrote the same transfer with its amount as a card, and the
     * question stayed, so "That's yesterday" went to it and was told there
     * was no figure in that. The card is the entry now; the question goes.
     */
    if (pending && (proposal.draft.amount ?? 0) > 0) {
      const was = pending.draft;
      const fits = (a: string, b: string): boolean => !a.trim() || a.trim().toLowerCase() === b.trim().toLowerCase();
      if (was.flow === proposal.draft.flow && fits(was.fromWallet, proposal.draft.fromWallet) && fits(was.toWallet, proposal.draft.toWallet) && (was.amount === null || was.amount === proposal.draft.amount)) {
        setPending(null);
      }
    }
    /**
     * ── Step 2 of 4: what you have already corrected ────────────────────
     *
     * Every card goes through the same four steps, in this order:
     *
     *   1. ANALYSE  the model reads the sentence, or the rules do when it
     *               cannot be reached. That happens before this function.
     *   2. LEARN    your own corrections, applied here.
     *   3. GROUND   the ledger fills the blanks and Settings constrains the
     *               item, just below.
     *   4. RESULT   a card, with every field visible before anything saves.
     *
     * Step 2 was missing. `learnedItems` was consulted when you answered
     * "what was it for?" and nowhere else, so telling it once that a phrase
     * means Food did nothing at all when the model or the reader guessed the
     * item directly, which is almost every time. The whole point of keeping
     * corrections is that they outrank the next guess, and they were not.
     *
     * Only when the taught item is one the flow actually offers, so a
     * correction made against a Spending card cannot put a spending type on
     * a Revenue row.
     */
    // A plan said after the entry is not the entry's words (planClause.ts).
    const said = withoutPlanClause(proposal.said ?? hint).trim().toLowerCase();
    // Matched on the words that carry the meaning, not on the whole sentence:
    // the figure changes every time and an exact lookup never fired twice.
    const taught = said ? taughtFor(said, learnedItems) : undefined;
    const flow = proposal.draft.flow;
    /*
     * The list the taught item is on decides the category: an item corrected
     * to a bill is a bill next time, even when the reading said Spending.
     */
    const taughtCategory: Draft["category"] | null =
      !taught || !flow
        ? null
        : flow === "Revenue"
          ? reference.revenueCategories.includes(taught) ? proposal.draft.category : null
          : flow === "Spending"
            ? reference.bills.includes(taught)
              ? "Bills"
              : reference.subscriptions.includes(taught)
                ? "Subscriptions"
                : reference.spendingTypes.some((s) => s.name === taught)
                  ? "Spending"
                  : null
            : null;
    const teachable = taught !== undefined && taughtCategory !== null;

    const accounts = [...reference.wallets, ...reference.savings];
    const taughtFrom = said ? taughtFor(said, learnedFrom) : undefined;
    const taughtTo = said ? taughtFor(said, learnedTo) : undefined;
    const fromTaught =
      !proposal.draft.fromWallet && taughtFrom && accounts.includes(taughtFrom) && (flow === "Spending" || flow === "Transfer")
        ? taughtFrom
        : "";
    const toTaught =
      !proposal.draft.toWallet && taughtTo && accounts.includes(taughtTo) && (flow === "Revenue" || (flow === "Transfer" && !proposal.draft.sentOut))
        ? taughtTo
        : "";

    // The words that named it, as the description, when the reading wrote none.
    // Without the words of a date range ("span of", "the last 3 days"), which say when, not what (`daysIn`).
    const rangeSaid = daysIn(said, asOf)?.said ?? "";
    const named = proposal.draft.description.trim()
      ? ""
      : describedAs((rangeSaid ? said.replace(rangeSaid, " ") : said).replace(/\b(?:in\s+)?(?:a\s+)?span\s+of\b|\b(?:the\s+)?(?:last|past)\s+days?\b/gi, " "), reference);
    const start: Draft = {
      ...proposal.draft,
      ...(named ? { description: named } : {}),
      ...(teachable ? { item: taught, category: taughtCategory } : {}),
      ...(fromTaught ? { fromWallet: fromTaught } : {}),
      ...(toTaught ? { toWallet: toTaught } : {}),
    };
    const learned = [
      ...(teachable ? [`Booked as ${taught}, which is what you changed this to last time.`] : []),
      ...(fromTaught ? [`Paid from ${fromTaught}, which is what you changed this to last time.`] : []),
      ...(toTaught ? [`Into ${toTaught}, which is what you changed this to last time.`] : []),
    ];

    /**
     * ── Step 3 of 4: the ledger, then Settings ─────────────────────────
     *
     * Asking a question the ledger already answers is the assistant failing
     * to read its own data. `readEntry` has already done this pass on the
     * offline path, so it says so rather than having it run twice.
     */
    /*
     * A card read off a picture has no typed words to go by, so its own
     * description is read for the item when the reading left the item blank:
     * two Maya cashback notifications asked "What was it?" though every
     * cashback before them was Random (28 September 2026).
     */
    /*
     * On the owner's own lists before anything else reads the item: a kind
     * they do not have is put back on one of theirs, or left for the ledger,
     * a model and then the owner to fill. Saving it as typed made a row no
     * list, total or filter knows (3 October 2026, `domain/onList.ts`).
     */
    const fitted = fitItem(start, against ?? proposal.said ?? clauseFor(hint, start.amount, reference), reference, learnedItems);
    const onTheirList = fitted.draft;
    const historyHint = onTheirList.item.trim() || !onTheirList.description.trim() || hint.toLowerCase().includes(onTheirList.description.trim().toLowerCase()) ? hint : `${hint} ${onTheirList.description}`.trim();
    const { draft, because } = useHistory
      ? inferFromHistory(onTheirList, transactions, reference, historyHint)
      : { draft: onTheirList, because: learned };

    /**
     * ── Between step 3 and step 4: check the reading against what was said ─
     *
     * Everything above this line builds the row: the model reads the
     * sentence, your corrections are applied, then the ledger and Settings
     * fill and constrain it. Every one of those steps checks a field against
     * a list. None of them looks back at the sentence.
     *
     * So a row could pass every check and still be wrong about the message,
     * which is the failure the owner kept hitting: the right shape built from
     * the wrong half of what they said. This asks the questions only the
     * sentence can answer. Did you write a larger figure than the one that
     * was read. Did you name a wallet other than this one. Did you name one
     * of your own items other than this one. Is it dated after today. And is
     * every field this flow needs actually filled in.
     *
     * It changes nothing and refuses nothing: every answer is a line on the
     * card, beside the field it is about, and `checkDraft` is still the only
     * thing that can stop a save. A reading with a question over it drops to
     * low confidence, which is what the card already uses to say "look at
     * this one".
     *
     * No second call to the model. These are answerable from the sentence and
     * your own lists, which is string matching and arithmetic: it runs in
     * well under a millisecond, with no key and no network, and it cannot be
     * wrong about the ledger in the way a model can.
     */
    const clause = /^(?:balance|the balance in the picture|the difference)\b/i.test(proposal.sourceRef.trim()) ? "" : (against ?? proposal.said ?? clauseFor(hint, draft.amount, reference));
    const firstCheck = verifyReading(
      draft,
      // The clause this row came from, not the whole message. A card the
      // model returned carries no `said`, so it is worked out from the
      // amount; see `clauseFor`.
      // A figure the app worked out (balance less ledger) is checked by its own sum, not against the sentence's bigger figure (20 October 2026).
      clause,
      reference,
      asOf,
      proposal.confidence,
    );

    /**
     * The kind you named is the kind it is booked as.
     *
     * "106 in food" came back from the model as Online Buy, with a line under
     * it saying you named Food (owner's 17 November 2026 chat). The check was
     * right and the card stayed wrong, so the owner had to open the form and
     * change it. When the clause for this card is one entry and names exactly
     * one of your own kinds, the card takes that kind and says so. Only for
     * one entry: a whole message read against one card could name a kind that
     * belongs to another card.
     */
    // A kind you taught for these words stays: a correction you made is never undone by the word it corrected.
    const { draft: kept, named: namedKind, checked } = teachable ? { draft, named: undefined, checked: firstCheck } : followNamedKind(draft, clause, firstCheck, reference, asOf, proposal.confidence);

    const filled: Proposal = {
      ...proposal,
      draft: kept,
      confidence: checked.confidence,
      adjustments: [
        // One reason, said once: the ledger agreeing with a lesson is not a second note about the same item.
        ...proposal.adjustments.filter((note) => !(teachable && note.startsWith(`Booked as ${taught}`))),
        ...(fitted.note ? [fitted.note] : []),
        ...(useHistory ? [...learned, ...because] : because),
        ...(namedKind !== undefined ? [`Booked as ${namedKind}, which you named.`] : []),
        ...checked.notes,
      ],
    };

    /**
     * Debt gets its own card, whoever read it.
     *
     * An ordinary card would show a debt row with Add greyed out and no way
     * to un-grey it, because the two things it is missing are not fields the
     * card has. This is the same branch the local reader takes, so a model
     * reading "borrowed 500 from maya credit" and the rules reading it end up
     * in the same place.
     */
    if (filled.draft.flow === "Debt") {
      /**
       * A debt card is a proposal, and it was recorded as nothing.
       *
       * Five sentences about borrowing looked completely silent in the
       * record: no card, no answer, no chart. They were not silent, they
       * produced a debt card, and nothing wrote it down. That gap sent me
       * looking for a fault in the reader that was not there.
       */
      log(
        aiEvent("proposed", "add", {
          entry: `${filled.draft.date} Debt ${formatMoney(filled.draft.amount ?? 0)}`,
          text: hint,
        }),
      );
      say(debtCard(filled.draft, hint, proposal.adjustments).turn);
      return null;
    }

    /**
     * One entry gets a question. A batch gets cards.
     *
     * A screenshot of a statement produced eight rows, four of them missing a
     * wallet, and each one set the same pending question and overwrote the
     * last: four identical "which one did it come out of" with no way to tell
     * which row any of them meant. A conversation cannot hold four questions
     * at once, and it should not try. The cards carry their own blanks, in
     * red, with a picker on each one.
     */
    /**
     * About to ask what it was for, when a model could say.
     *
     * "I paid 300 Jollibee today at Sevilla" names the thing plainly; nothing
     * local recognises it because the ledger has never seen it and no note
     * mentions it. Asking what kind of thing it is, from the owner's own
     * list, beats asking the owner a question they already answered.
     */
    let ready = filled;

    /*
     * A bill at a fraction of what it costs is not that bill. Maya's "Globe
     * ₱50.00" was filed as Globe at Home Wifi, which is ₱999.00 every month
     * (27 September 2026): it was load. Filed as the bill it would have
     * marked the month's wifi paid. Left for the owner to say what it was.
     */
    const billed = ready.draft;
    if ((billed.category === "Bills" || billed.category === "Subscriptions") && billed.item.trim() && billed.amount !== null) {
      const usual = usualAmountFor(billed, transactions);
      if (usual !== null && usual >= billed.amount * 3) {
        ready = {
          ...ready,
          draft: { ...billed, item: "", category: "Spending" },
          confidence: "low",
          adjustments: [
            ...ready.adjustments,
            `${formatMoney(billed.amount)} is far below what ${billed.item} costs (usually ${formatMoney(usual)}), so it was not filed as that ${billed.category === "Bills" ? "bill" : "subscription"}. Say what it was for.`,
          ],
        };
      }
    }

    // Money sent with no destination: placed from the ledger and the other cards before anyone is asked (`destination.ts`).
    {
      const placed = placeSentMoney(ready.draft, transactions, [...reference.wallets, ...reference.savings], openDrafts());
      if (placed) ready = { ...ready, draft: placed.draft, adjustments: [...ready.adjustments, placed.note] };
      else if (ready.draft.flow === "Transfer" && !ready.draft.toWallet.trim() && !ready.draft.sentOut) {
        const words = notArrivedWords(ready.draft);
        if (words) ready = { ...ready, adjustments: [...ready.adjustments, words] };
      }
    }

    // Whatever filled the item since, it is one of theirs or it is left empty.
    const still = fitItem(ready.draft, "", reference, learnedItems);
    if (still.note) ready = { ...ready, draft: still.draft, adjustments: [...ready.adjustments, still.note] };

    /**
     * Whatever else is missing, work out what the thing was.
     *
     * Tried whenever the item is blank rather than only when the item is the
     * next question. "I paid 300 Jollibee today at Sevilla" names no wallet,
     * so the wallet is asked about first, and waiting until after that to
     * wonder what Jollibee is means asking two questions where the ledger and
     * a model between them can answer one.
     */
    const wantsItem =
      (ready.draft.flow === "Spending" || ready.draft.flow === "Revenue") &&
      !ready.draft.item.trim();

    /*
     * Not for a row of a batch. The hint there was the whole message ("add
     * these"), and a model reading the picture already had their list and
     * chose to leave it blank, which is what the questions after the batch
     * are for (domain/cardQuestions.ts).
     */
    if (wantsItem && ready.draft.flow && !ai.disabled && !batch) {
      const known = itemsFor(ready.draft.flow, ready.draft.category, reference);
      const withNotes = known.map((name) => ({
        name,
        remark: reference.spendingTypes.find((t) => t.name === name)?.remark ?? "",
      }));
      const guessed = await classifyItem(hint, withNotes);
      if (guessed) {
        ready = {
          ...ready,
          draft: { ...ready.draft, item: guessed.item },
          adjustments: [
            ...ready.adjustments,
            `Booked as ${guessed.item}, going by what it is.`,
          ],
        };
      }
    }

    // A training card asks nothing: it is there to be taught, not saved.
    const asked = batch || pictureNow.current?.teach ? null : nextQuestion(ready.draft, reference, settled, ready.said ?? "");

    if (!asked) {
      const cardId = newCardId();
      const paper = paperOf(ready.draft);
      say({ kind: "proposal", proposal: ready, state: "open", cardId, ...(paper ? { paper } : {}) });
      log(
        aiEvent("proposed", "add", {
          entry: `${ready.draft.date} ${ready.draft.flow} ${ready.draft.item} ${formatMoney(ready.draft.amount ?? 0)}`,
          model: ready.sourceRef,
        }),
      );
      return { cardId, draft: ready.draft };
    }
    setPending({ draft: ready.draft, blank: asked.blank, settled, said: proposal.said ?? hint, first: ready.draft });
    /*
     * Why the item is asked, when a bill was named and set aside for its
     * amount: "spent 20 water cash" was answered only "What was it for?"
     * (14 December 2026 chat run), and the reason sat on no card anyone saw.
     */
    // And why the amount is, when a figure was typed and refused: "spent 0", "1,00", extra zeros (`amountTrouble`).
    const whyAsked =
      asked.blank === "item"
        ? ready.adjustments.find((a) => / is far below what .* costs /.test(a))
        : asked.blank === "amount"
          ? ready.adjustments.find((a) => / Say how much it was\.$/.test(a))
          : undefined;
    say({ kind: "assistant", ephemeral: true, text: whyAsked ? whyAsked.replace(/ Say (?:what it was for|how much it was)\.$/, ` ${asked.question}`) : asked.question, from: "this device" });
    return null;
  };

  /**
   * Ask about the next card from `from` on that still needs something.
   *
   * `known` holds a card's draft that the screen has not caught up with yet:
   * the one an answer has just changed. A card added or discarded meanwhile
   * is passed over.
   */
  const askFrom = (
    cards: readonly CardToAsk[],
    from: number,
    known: ReadonlyMap<string, Draft> = new Map(),
    skipped: ReadonlySet<string> = new Set(),
  ): void => {
    for (let i = from; i < cards.length; i += 1) {
      const card = cards[i];
      if (!card || skipped.has(card.cardId)) continue;
      const shown = turns.find((t): t is Offered => isOffer(t) && t.cardId === card.cardId);
      if (shown && shown.state !== "open") continue;
      const draft = known.get(card.cardId) ?? shown?.proposal.draft ?? card.draft;
      const q = cardQuestion(draft, reference, i + 1, cards.length, card.confirm ? { lines: creditLines.map((l) => l.name) } : undefined);
      if (!q) continue;
      /*
       * Asked once, in the bar above the box, with its answers as buttons.
       * It was said in the thread as well, the same words twice on screen.
       */
      setAsking({ cards, at: i, blank: q.blank, skipped, text: q.text, choices: q.choices, count: q.count, since: Date.now() });
      return;
    }
    setAsking(null);
    if (from > 0) {
      say({ kind: "assistant", ephemeral: true, text: "That was the last question. Check the cards, then add them.", from: "this device" });
    }
  };

  /**
   * A reply to a question about one card of a batch.
   *
   * False when it is not an answer, so the message goes on to be read as
   * whatever else it is: a correction, a question, a new entry.
   */
  const answerAsked = async (note: string): Promise<boolean> => {
    if (!asking) return false;
    const card = asking.cards[asking.at];
    const shown = card ? turns.find((t): t is Offered => isOffer(t) && t.cardId === card.cardId) : undefined;
    if (!card || !shown || shown.state !== "open") {
      setAsking(null);
      return false;
    }
    if (STOP_ASKING.test(note)) {
      setDraft("");
      say({ kind: "you", text: note });
      setAsking(null);
      say({ kind: "assistant", ephemeral: true, text: "No more questions. What each card still needs is marked on it.", from: "this device" });
      return true;
    }
    if (SKIP_CARD.test(note)) {
      setDraft("");
      say({ kind: "you", text: note });
      // The rows like it are skipped with it: the same question about the same shop is the same answer.
      const sameAs = alikeKey(shown.proposal.draft);
      const twins = asking.cards.filter((c) => {
        const t = turns.find((u): u is Offered => isOffer(u) && u.cardId === c.cardId);
        return sameAs !== "" && alikeKey(t?.proposal.draft ?? c.draft) === sameAs;
      });
      askFrom(asking.cards, asking.at + 1, new Map(), new Set([...asking.skipped, card.cardId, ...twins.map((c) => c.cardId)]));
      return true;
    }

    const before = shown.proposal.draft;
    /*
     * The model reads the answer, with the row and the question it answers;
     * the device holds it to the row and applies it (domain/cardQuestions.ts).
     * The rules below it are what is left when no model can be reached.
     */
    let filled: Draft | null = null;
    let readBy = "this device";
    /*
     * How much is read here: "Today" and a figure in pesos went to the model, which
     * changed the kind to Treat, and the amount was held to the card's blank
     * one (10 November 2026). A figure needs no model.
     */
    const amountHere = asking.blank === "amount" ? answerCard(before, "amount", note, reference, transactions, creditLines) : null;
    if (amountHere) filled = amountHere;
    /*
     * One of the answers offered, tapped or typed: applied here, at once, and
     * nothing else on the card moves. A tap on "Maya" went to the model to be
     * read with the pictures again; on a phone that was ten seconds of a
     * button that seemed to do nothing, and the card came back without its
     * ₱18.00 fee (owner, 18 November 2026: "un responsive ... un clickable").
     */
    const offered = asking.choices.find((c) => c.trim().toLowerCase() === note.trim().toLowerCase());
    if (!filled && offered) filled = answerCard(before, asking.blank, offered, reference, transactions, creditLines);
    if (!filled && !ai.disabled) {
      const read = await extractProposals({
        note: cardAnswerNote(before, asking.text, note),
        attachments: [],
        reference,
        asOf,
        lastUsed,
      });
      const first = read.source === "model" ? read.proposals[0] : undefined;
      if (first) {
        filled = keepTheMoney(before, first.draft, note);
        readBy = modelLabel(read.model ?? "") || "the model";
      }
    }
    const byModel = filled !== null;
    filled ??= answerCard(before, asking.blank, note, reference, transactions, creditLines);
    if (!filled) return false;
    // Answered: money in is not asked about again for being money in.
    const cards = asking.cards.map((c) => (c.cardId === card.cardId ? { ...c, confirm: false } : c));

    /*
     * Borrowed, not earned: the card becomes a debt card in its place, with
     * the line and the wallet filled and the lender's fees left to add. The
     * old card is closed and recorded, so it does not come back on refresh.
     */
    if (filled.flow === "Debt") {
      setDraft("");
      say({ kind: "you", text: note });
      const { turn: debt } = debtCard(filled, note);
      const closed = closedCard(shown);
      if (closed) recordCard(closed);
      recordCard(debt);
      setTurns((prev) => prev.map((t) => (isOffer(t) && t.cardId === card.cardId ? debt : t)));
      say({ kind: "assistant", ephemeral: true, text: whatChanged(before, filled), from: readBy });
      askFrom(cards, asking.at + 1, new Map(), asking.skipped);
      return true;
    }

    // Not one of their kinds by name: a model says which one it is, as for a single entry.
    const flow = filled.flow;
    if (!byModel && asking.blank === "item" && flow === before.flow && (flow === "Spending" || flow === "Revenue") && !ai.disabled) {
      if (!matchItem(note, flow, filled.category, reference, learnedItems).matched) {
        const known = itemsFor(flow, filled.category, reference);
        const withNotes = known.map((name) => ({
          name,
          remark: reference.spendingTypes.find((t) => t.name === name)?.remark ?? "",
        }));
        const guessed = await classifyItem(note, withNotes);
        if (guessed) filled = { ...filled, item: guessed.item };
      }
    }
    // One of their kinds, or the card is left to pick one: never a kind made up on the way (`domain/onList.ts`).
    const kept = fitItem(filled, note, reference, learnedItems);
    filled = kept.draft;

    setDraft("");
    say({ kind: "you", text: note });
    const what = [whatChanged(before, filled), kept.note].filter(Boolean).join(" ");

    /*
     * The same answer for the rows like it still to come: five cash backs
     * from Maya, or two payments to the same shop, are one question, not
     * five. Only rows with the same kind and the same words, waiting on the
     * same blank.
     */
    const answered = filled;
    const sameAs = alikeKey(before);
    const alike = sameAs
      ? asking.cards.slice(asking.at + 1).flatMap((c) => {
          const t = turns.find((u): u is Offered => isOffer(u) && u.cardId === c.cardId);
          if (!t || t.state !== "open" || alikeKey(t.proposal.draft) !== sameAs) return [];
          if (cardQuestion(t.proposal.draft, reference, 1, 1)?.blank !== asking.blank) return [];
          // The same answer, held to this row's own day, amount and words.
          const row = t.proposal.draft;
          return [{ turn: t, draft: keepTheMoney(row, { ...answered, description: row.description }) }];
        })
      : [];

    const changes = [{ turn: shown, draft: filled }, ...alike].filter((c) => whatChanged(c.turn.proposal.draft, c.draft) !== "");
    const updated = new Map(
      changes.map((c) => [
        c.turn.cardId,
        {
          ...c.turn,
          proposal: { ...c.turn.proposal, draft: c.draft, adjustments: [...c.turn.proposal.adjustments, whatChanged(c.turn.proposal.draft, c.draft)] },
        } satisfies Offered,
      ]),
    );
    setTurns((prev) => prev.map((t) => (isOffer(t) ? updated.get(t.cardId) ?? t : t)));
    for (const turn of updated.values()) recordCard(turn);
    /*
     * The field's own values, as every other correction is written. The whole
     * row went here once, and "2026-09-15 Revenue" was learned as a phrase
     * meaning the item "2026-09-15 Revenue //fix this".
     */
    const valueOf = (d: Draft): string => (asking.blank === "amount" ? (d.amount === null ? "" : formatMoney(d.amount)) : d[asking.blank]);
    if (valueOf(before) !== valueOf(filled)) {
      log(
        aiEvent("edited", "add", {
          field: asking.blank,
          proposed: valueOf(before),
          corrected: valueOf(filled),
          entry: `${filled.date} ${filled.flow} ${filled.item} ${formatMoney(filled.amount ?? 0)}`,
        }),
      );
    }
    const others = changes.length - (updated.has(card.cardId) ? 1 : 0);
    const told = [
      /*
       * The answer was what the card already says: said as kept, not as a
       * failure. Tapping "Allowance" under a card filed as Allowance was told
       * "That did not change the card", which read as the button not working
       * (owner, 14 November 2026: "the follow-up question is not responding
       * properly even I click it").
       */
      what ||
        (asking.blank === "item" && filled.item.trim()
          ? `Kept as ${filled.item}.`
          : asking.blank === "amount" && filled.amount !== null
            ? `Kept at ${formatMoney(filled.amount)}.`
            : (asking.blank === "fromWallet" || asking.blank === "toWallet") && filled[asking.blank].trim()
              ? `Kept as ${filled[asking.blank]}.`
              : "That did not change the card, so it stays as it is. Fix it on the card if it needs it."),
      others > 0 ? `The same for the ${others === 1 ? "other row" : `other ${others} rows`} like it.` : "",
    ].filter(Boolean).join(" ");
    say({ kind: "assistant", ephemeral: true, text: told, from: readBy });

    // The same card again when the answer opened a new blank (a transfer from which account); the next when not.
    const again = cardQuestion(filled, reference, asking.at + 1, cards.length);
    const stuck = again !== null && again.blank === asking.blank;
    const known = new Map<string, Draft>([[card.cardId, filled], ...alike.map((a) => [a.turn.cardId, a.draft] as const)]);
    askFrom(cards, stuck ? asking.at + 1 : asking.at, known, asking.skipped);
    return true;
  };

  /*
   * The card being asked about was added or discarded from its own buttons:
   * the question moves on to the next card that needs something, or goes
   * away when none does. Add all leaves nothing to ask about.
   */
  useEffect(() => {
    if (!asking) return;
    const card = asking.cards[asking.at];
    const shown = card ? turns.find((t): t is Offered => isOffer(t) && t.cardId === card.cardId) : undefined;
    if (!shown || shown.state === "open") return;
    const more = asking.cards.slice(asking.at + 1).some((c) => {
      const t = turns.find((u): u is Offered => isOffer(u) && u.cardId === c.cardId);
      return t?.state === "open" && !asking.skipped.has(c.cardId) && cardQuestion(t.proposal.draft, reference, 1, 1, c.confirm ? { lines: [] } : undefined) !== null;
    });
    if (more) askFrom(asking.cards, asking.at + 1, new Map(), asking.skipped);
    else setAsking(null);
    // Only when the cards change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns]);

  /** An answer to the question the assistant just asked. */
  const answerPending = async (reply: string): Promise<void> => {
    if (!pending) return;
    say({ kind: "you", text: reply });

    let filled = applyReply(pending.draft, pending.blank, reply, reference, transactions);
    /*
     * No figure in the reply, and one left in the message it was asked about:
     * that is the answer ("add it", "you already know it").
     */
    let fromMessage: number | null = null;
    if (!filled && pending.blank === "amount") {
      const taken = turns.flatMap((t) =>
        isOffer(t) ? [t.proposal.draft.amount, t.proposal.draft.fee] : isDebt(t) ? [t.draft.amount, t.draft.charges] : [],
      );
      fromMessage = leftoverFigure(pending.said, taken);
      if (fromMessage !== null) filled = { ...pending.draft, amount: fromMessage };
    }
    /*
     * A wallet, when the question was what it was for: "cash", 28 September
     * 2026, twice. Kept on the entry, and the question asked again, rather
     * than the same question with nothing said about the answer.
     */
    if (!filled && pending.blank === "item" && (pending.draft.flow === "Spending" || pending.draft.flow === "Revenue")) {
      const wallet = walletInside(reply, [...reference.wallets, ...reference.savings]);
      const rest = wallet
        ? reply
            .toLowerCase()
            .replace(wallet.toLowerCase(), " ")
            .replace(/\b(?:from|using|via|thru|in|into|to|sa|gamit|my|the|wallet|account|only|lang|po|its|it|is|was|that|thats|s|this|paid|pay|with|yung|ang|na)\b|[^a-z0-9]+/g, " ")
            .trim()
        : "x";
      if (wallet && !rest) {
        const side = pending.draft.flow === "Revenue" ? "toWallet" : "fromWallet";
        setPending({ ...pending, draft: { ...pending.draft, [side]: wallet } });
        say({ kind: "assistant", text: `${side === "toWallet" ? "Into" : "From"} ${wallet}. What was it for?`, from: "this device" });
        return;
      }
    }
    /*
     * A change to the entry rather than the answer: "That's yesterday",
     * "make it gcash". The owner, 5 October 2026, asked how much a transfer
     * was: "That's yesterday" was told "I could not find a figure in that".
     * The entry takes the change, and the same question is asked again.
     */
    if (!filled) {
      const changed = amend(pending.draft, reply, reference, asOf);
      if (changed && JSON.stringify(changed.draft) !== JSON.stringify(pending.draft) && (changed.draft.amount ?? null) === (pending.draft.amount ?? null)) {
        const again = nextQuestion(changed.draft, reference, pending.settled);
        setPending({ ...pending, draft: changed.draft, ...(again ? { blank: again.blank } : {}) });
        say({ kind: "assistant", ephemeral: true, text: [changed.what, again?.question ?? ""].filter(Boolean).join(" "), from: "this device" });
        return;
      }
    }
    if (!filled) {
      say({
        kind: "assistant",
        text:
          pending.blank === "amount"
            ? figuresIn(reply).length > 1
              ? `That reads as ${figuresIn(reply).length} separate amounts (${figuresIn(reply)
                  .map((c) => formatMoney(c))
                  .join(", ")}), not one. Send each one on its own with what it was for, such as "wifi 999".`
              : "I could not find a figure in that. Type only the amount, like 900, or say never mind to drop this entry."
            : pending.blank === "item"
              ? "What was it for?"
              : `That is not one of your accounts. ${[...reference.wallets, ...reference.savings].join(", ")}`,
        from: "this device",
      });
      return;
    }

    // Answered with what it was for rather than which kind: not asked again, the card offers the kinds.
    const settledNow: readonly Blank[] =
      pending.blank === "item" && !filled.item.trim() ? [...pending.settled, "item"] : pending.settled;
    const asked = nextQuestion(filled, reference, settledNow);
    if (asked) {
      setPending({ ...pending, draft: filled, blank: asked.blank, settled: settledNow });
      say({ kind: "assistant", ephemeral: true, text: asked.question, from: "this device" });
      return;
    }

    setPending(null);
    // One more pass: an answered blank often unlocks the rest. Telling it the
    // item is Load is enough to know the wallet and the status too.
    const read = inferFromHistory(filled, transactions, reference, reply);
    let complete = read.draft;
    const because = [...read.because];

    /**
     * Nothing local recognised it. Ask what kind of thing it is.
     *
     * "Jolibee" went into the ledger as a brand new spending type, because
     * neither the ledger nor the owner's notes mention it. A model knows what
     * Jollibee is, and is given nothing but the owner's own list to choose
     * from, so the worst it can do is put a wrong type on a card that shows
     * every field before anything is saved.
     */
    if (pending.blank === "item" && complete.flow) {
      /*
       * "read it", "look at the product name": what it was is what the card
       * already says, from the receipt or the message, not the reply.
       */
      const pointing = POINTS_ELSEWHERE.test(reply);
      const about = pointing ? [complete.description, pending.said].filter((s) => s.trim()).join(". ") || reply : reply;
      const local = matchItem(about, complete.flow, complete.category, reference, learnedItems);
      if (local.matched && pointing) {
        complete = { ...complete, item: local.item };
      } else if (!local.matched && !ai.disabled) {
        const known = itemsFor(complete.flow, complete.category, reference);
        const withNotes = known.map((name) => ({
          name,
          remark: reference.spendingTypes.find((t) => t.name === name)?.remark ?? "",
        }));
        const guessed = await classifyItem(about, withNotes);
        if (guessed) {
          complete = { ...complete, item: guessed.item };
          because.push(`"${about.trim().slice(0, 60)}" reads as ${guessed.item}, going by what it is.`);
        }
      }

      /**
       * Decided from the item that will actually be saved: one of their
       * kinds, or left for them to pick on the card. A reply that named no
       * kind of theirs was saved as a new one and said so, and nothing put it
       * on any list (3 October 2026, `domain/onList.ts`).
       */
      const kept = fitItem(complete, about, reference, learnedItems);
      complete = kept.draft;
      if (kept.note) because.push(kept.note);
    }
    // The words that named it, as the description, when nothing else wrote one.
    const named = pending.said ? describedAs(pending.said, reference) : "";
    if (!complete.description.trim() && named) complete = { ...complete, description: named };

    const cardId = newCardId();
    // Learned from when it is saved: what was blank before the answers is what was taught.
    firstRead.current.set(cardId, pending.first);
    say({
      kind: "proposal",
      proposal: {
        draft: complete,
        confidence: "high",
        sourceRef: "what you told me",
        said: pending.said || reply,
        adjustments: fromMessage !== null ? [`${formatMoney(fromMessage)}, the figure in your message that no other card took.`, ...because] : because,
      },
      state: "open",
      cardId,
    });
  };

  /**
   * The words sent with pictures the model could not read, read on this
   * device: "I spent 280 on food too" is an entry of its own whatever the
   * receipts beside it hold (5 November 2026, where it was lost). Said as
   * the words only; "try again" reads the pictures with them, and what these
   * cards hold is not offered twice.
   */
  const offerWordsAlone = async (note: string): Promise<void> => {
    picturesUnread.current = false;
    const parts = entriesIn(note);
    const lines = parts.length > 1 ? parts : [note];
    const reads = readParts(lines, transactions, reference, asOf).map((read, i) => ({ line: lines[i] ?? "", read }));
    const usable = reads.filter((r) => r.read.worthOffering && !r.read.readsAsDebt && (r.read.draft.amount ?? 0) > 0);
    if (usable.length === 0) return;
    const drafts: Draft[] = [];
    for (const { line, read } of usable) {
      await offer(
        {
          draft: read.draft,
          confidence: "low",
          sourceRef: "your words, read on this device without the model",
          said: line,
          typed: true,
          adjustments: [...read.because, 'Your words only: the pictures were not read. Say "try again" to read them; what this card holds is not offered twice.'],
        },
        line,
        false,
        usable.length > 1,
        read.settled,
      );
      drafts.push(read.draft);
    }
    wordsOfferedAlone.current = { note, drafts };
  };

  /** Read the attached files into proposals. Returns false when there were none. */
  /** Read what was sent; the picture being read is let go however it ends (`pictureNow`). */
  const readAttached = async (note: string, again?: readonly Attachment[], words?: string): Promise<boolean> => {
    paperPlans.current = [];
    paperSays.current = [];
    try {
      return await readSent(note, again, words);
    } finally {
      pictureNow.current = null;
      // Whether a letter's or a bill's payment is in the ledger already (`paidAlready`).
      for (const w of paperSays.current.splice(0)) say({ kind: "assistant", text: w, from: "this device" });
      // A bill's plan to pay it, under what the bill is (`planToPay`).
      for (const p of paperPlans.current.splice(0)) offerPlan(p.plan, p.words);
    }
  };

  /**
   * `typedNow` is what was typed and is shown; `words`, when given, is what
   * the pictures are read with instead: on "try again", the words first sent
   * with them.
   */
  const readSent = async (typedNow: string, again?: readonly Attachment[], words?: string): Promise<boolean> => {
    const note = words ?? typedNow;
    batchDrafts.current = [];
    picturesUnread.current = false;
    const attached = again ? [...again] : files;
    if (!again) setFiles([]);
    /*
     * A statement or Activity record this app made, sent back: said for what
     * it is, on this device, and never read into entries, which are in the
     * ledger already (`ownFile.ts`).
     */
    const ownMade = attached.flatMap((f) => {
      const made = f.kind === "text" && f.text ? ownFile(f.text) : null;
      return made ? [{ name: f.name, made }] : [];
    });
    const sent = attached.filter((f) => !ownMade.some((o) => o.name === f.name));
    if (ownMade.length > 0) {
      say({ kind: "you", text: typedNow, shown: attached });
      for (const o of ownMade) {
        const words = ownFileWords(o.name, o.made);
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
      }
      if (sent.length === 0) return true;
    }
    // Kept for "read it again" and "look at the receipt", which name no file (see READ_AGAIN).
    const pictures = sent.filter((a) => a.kind === "image" && a.dataUrl);
    if (pictures.length > 0) {
      lastPictures.current = pictures;
      lastPictureWords.current = note;
    }
    lastWasPicture.current = pictures.length > 0;

    // Remembered on the way out, so the next message can recognise them.
    const clock = new Date().toTimeString().slice(0, 5);
    for (const f of sent) if (f.digest) sentBefore.current.set(f.digest, clock);
    // Only once: if this falls through to the question path, that path must
    // not echo the same message a second time.
    if ((sent.length > 0 || note) && ownMade.length === 0) {
      say({
        kind: "you",
        // The pictures speak for themselves; a list of filenames beside them
        // is the same information twice, in the less useful form.
        text: typedNow,
        ...(sent.length > 0 ? { shown: sent } : {}),
      });
    }

    const control = new AbortController();
    stopper.current = control;
    const began = generation.current;
    const read = await during(
      sent.length > 0 ? "Reading what you sent" : "Working out the entry",
      () =>
        extractProposals({
          // A plan said after the entry is the Planner's, never an entry the model reads (planClause.ts).
          note: withoutPlanClause(note),
          attachments: sent,
          reference,
          asOf,
          signal: control.signal,
          lastUsed,
          ownNames,
          training,
        }),
      "Still reading it",
    );
    stopper.current = null;
    /*
     * Stopped, or the view cleared, while it was being read: "Stopped. Nothing
     * was saved." has already been said, and cards arriving under it would
     * make it untrue (backup of 7 October 2026: three debt cards for one
     * repayment, 25 seconds after Stop).
     */
    if (control.signal.aborted || generation.current !== began) return true;
    // The cards offered from here on carry their picture's paper (`paperOf`).
    if (sent.length > 0) pictureNow.current = { readings: read.readings ?? [], teach: wantsTraining(note) };
    // A screenful of daily interest is one entry, not sixty cards (domain/interestFold.ts).
    // The typed words' entries once, however many pictures came with them (`typedOnce.ts`).
    // With the account's balance in the same pictures, the balance decides what is missing (`foldInterestWith`).
    /*
     * Read again with the words first sent with them: what the device
     * already offered from those words, while the pictures could not be
     * read, is not offered a second time.
     */
    const offeredAlone = wordsOfferedAlone.current && wordsOfferedAlone.current.note === note && sent.length > 0 ? wordsOfferedAlone.current.drafts : [];
    const unseen = offeredAlone.length > 0 ? read.proposals.filter((p) => !offeredAlone.some((d) => sameMoney(d, p.draft))) : read.proposals;
    if (unseen.length < read.proposals.length) {
      wordsOfferedAlone.current = null;
      const words = `${offeredAlone.map((d) => formatMoney(d.amount ?? 0)).join(" and ")} from your words is the card offered already, so it is not offered again.`;
      say({ kind: "assistant", text: words, from: "this device", ephemeral: true });
    }
    const foldedWith = foldInterestWith(typedOnce(unseen, sent.map((f) => f.name), note), transactions, reference, read.balances ?? []);
    const folded = foldedWith.proposals;
    for (const n of foldedWith.notes) {
      say({ kind: "assistant", text: n, from: "this device" });
      log(aiEvent("answered", "add", { text: n, model: "this device" }));
    }
    /*
     * A typed message that names no day is today's, whatever the model dated
     * it (domain/when.ts). Pictures keep the dates printed on them.
     */
    const today = sent.length === 0 && note.trim() !== "" && !saysWhen(note);
    const dated = today
      ? folded.map((p) =>
          p.draft.date === asOf
            ? p
            : { ...p, draft: { ...p.draft, date: asOf }, adjustments: [...p.adjustments, "Dated today: your message named no day."] },
        )
      : folded;
    /*
     * A run of days the message names ("from October 10 to 12", "the last 3
     * days"): spending the model read without it gets it here, so a range is
     * never saved as one day (`covers.ts`, 12 October 2026).
     */
    const span = sent.length === 0 && note.trim() !== "" ? daysIn(note, asOf) : null;
    const ranged = span
      ? dated.map((p) =>
          p.draft.flow === "Spending" && !p.draft.coversTo && (p.draft.date === asOf || p.draft.date === span.from)
            ? { ...p, draft: { ...p.draft, date: span.from, coversTo: span.to }, adjustments: [...p.adjustments.filter((n) => !n.startsWith("Dated today")), `Covers ${formatMedium(span.from)} to ${formatMedium(span.to)}, as your message said: spread over those days in every report.`] }
            : p,
        )
      : dated;
    // "note: for the funeral": kept in the entry's Notes, as the Add form keeps it (12 October 2026 audit, A13).
    const noteSaid = /\b(?:notes?|remarks?)\s*[:=]\s*([^\n]+)$/i.exec(note)?.[1]?.trim() ?? "";
    const notedCards = noteSaid && ranged.length === 1 ? ranged.map((p) => (p.draft.notes.trim() ? p : { ...p, draft: { ...p.draft, notes: noteSaid.slice(0, 200) } })) : ranged;
    /*
     * A total and its parts (domain/entryTotals.ts): a card that is only the
     * total of the others is the same money twice, and "All school category"
     * files each one as School.
     */
    const typed = sent.length === 0 && note.trim() !== "" ? totalsIn(note) : null;
    // Sent to someone who handed the same back is cash got through them: one transfer, only the fee spent (`payback.ts`).
    const through = sent.length === 0 && note.trim() !== "" ? cashedOut(notedCards, note, cashWallet(reference.wallets)) : null;
    // A whole and the parts it was split into: the whole's card goes (`withoutTheWhole`).
    const whole = withoutTheWhole(through ? through.proposals : notedCards);
    const backed =
      whole.dropped === null
        ? whole.cards
        : whole.cards.map((p, i) => (i === 0 ? { ...p, adjustments: [...p.adjustments, `${formatMoney(whole.dropped ?? 0)} came in whole and is split across these cards, so it has no card of its own.`] } : p));
    // That card stands for two parts of the message, so a reading of the whole sentence is not its reading.
    const joinedThrough = through !== null && through.backAt >= 0;
    const typedRead = {
      ...read,
      proposals: (typed ? withoutTheTotal(backed, typed.totals).cards : backed).map((p) => {
        if (!typed) return p;
        const filed = withSaidItem(p, typed.item);
        return filed === p ? { ...p, typed: true } : { ...filed, typed: true, adjustments: [...p.adjustments.filter((a) => !/^Booked as /.test(a)), saidItemWords(typed.item ?? "", typed.aside)] };
      }),
    };
    /*
     * A credit line's confirm screen, read on this device (domain/creditConfirm.ts):
     * the borrowing with its fees, or the fees a saved borrowing is missing.
     * The amount and fees must add up to the total on the screen to the
     * centavo, or nothing is read. Works with the model down, since the
     * figures are checked here (owner's 18 November 2026 backup).
     */
    const confirmsRead = sent.length > 0 ? creditConfirmsIn(typedRead.readings ?? []) : [];
    const withConfirms = confirmsRead.length > 0
      ? applyCreditConfirms(typedRead.proposals, confirmsRead, {
          text: (typedRead.readings ?? []).join("\n"),
          lines: creditLines,
          wallets: [...reference.wallets, ...reference.savings],
          transactions,
          asOf,
        })
      : typedRead.proposals;
    // A purchase paid with a credit line, read as two cards: the spend from where the borrowing lands, on its day (`creditPurchase.ts`).
    const paired = sent.length > 0 ? pairCreditPurchases(withConfirms) : withConfirms;
    const result =
      paired === typedRead.proposals
        ? typedRead
        : { ...typedRead, proposals: paired, ...(typedRead.source === "offline" && paired.length > 0 ? { source: "device" as const } : {}) };
    /** Read on this device and then by a text model, said wherever the answer is (data/aiClient.ts). */
    const route = result.readOnDevice ? `, read on this device${result.sightMissed ? ` (Gemini could not: ${result.sightMissed.split(/[.:]/)[0]?.trim() ?? result.sightMissed})` : ""}` : "";

    /**
     * The photo, as a description of itself.
     *
     * Never the bytes: a picture is a megabyte and a document is capped at
     * one. What is worth keeping is which file produced which rows, so the
     * name, what it turned out to be and what was read out of it go in, and
     * the image stays in this session and nowhere else.
     */
    if (sent.length > 0) {
      const found = result.proposals;
      const drafts = found.map((p) => p.draft);
      const notes: AttachmentNote[] = sent.map((f) => ({
        name: f.name,
        kind: f.kind === "text" ? "file" : found.length > 0 ? "receipt" : "photo",
        bytes: f.bytes,
        details: summariseFile(drafts),
      }));
      /*
       * Which route read it, in the record and on the answer: the device and
       * then a text model, or a model that looked at the picture itself. The
       * next "not working" can then be traced to the step that failed.
       */
      log(aiEvent("uploaded", "add", { text: note, files: notes, model: `${result.model ?? ""}${route}` }));

      /**
       * The same description, onto the message, so it survives a refresh.
       *
       * The picture is in `shown` and lives only in this session. Written
       * beside the message it becomes the thing that comes back:
       *
       *   IMG_123.png, a receipt: Food, PHP 300.00
       *
       * One line per file, which is what the owner asked for when several
       * are sent at once.
       */
      /**
       * Written out in full, because this is what replaces the picture.
       *
       * Every row it produced, with its date, its kind, its item, its figure
       * and its wallets, plus the total and the file's own size. A few
       * hundred bytes against the megabyte the photo would have cost, and it
       * answers "which receipt was that" a month later, which the old
       * three-item summary could not.
       */
      const described = sent.map((f) => describeFile(f, drafts, asOf));
      setTurns((prev) => {
        let at = -1;
        for (let i = prev.length - 1; i >= 0; i -= 1) {
          const turn = prev[i];
          if (turn && isSaid(turn) && turn.kind === "you") {
            at = i;
            break;
          }
        }
        if (at < 0) return prev;
        return prev.map((t, i) => (i === at && isSaid(t) ? { ...t, described } : t));
      });

      /**
       * Now write it, complete, and make sure something lands either way.
       *
       * `say` deliberately skipped this message when it went up, because at
       * that moment nobody knew what the photos were and the chat collection
       * takes creates and refuses updates. This is the first point at which
       * the message is whole, so this is where it is written.
       *
       * ── Why there is a second attempt ───────────────────────────────────
       *
       * Skipping the first write made this the only one, so anything that
       * rejects it loses the message rather than just its descriptions. The
       * `files` field is the part a database rule can refuse: it is the
       * newest thing on a chat message, and rules are deployed by hand and by
       * a separate command from the app.
       *
       * So a refusal is retried without it. The owner gets a message that
       * says a picture was sent, rather than a blank bubble or nothing at
       * all, and the descriptions are the only thing lost.
       */
      void keep(said("you", typedNow, undefined, described))
        .catch(() => {
          void keep(said("you", typedNow || `${described.length} attached, not kept.`))
            .catch(() => {});
        });
    }

    // Paper that asks for money, read just now: "paid it" or "placed it" next makes its card.
    if (sent.length > 0) {
      const docs = notPaidIn(result.readings ?? [], training);
      const teaching = pictureNow.current?.teach === true;
      heldPaper.current = docs.length > 0 && !teaching && !saysItWasPaid(note) ? { docs, at: Date.now() } : null;
      /*
       * A bill or an invoice not paid yet, with the day it is due: offered as
       * a plan to pay it by then, so it is set aside and the bell says when it
       * comes (owner, 27 October 2026: "allow scanning of documents invoice
       * etc"). Nothing is saved until the card is pressed; paid later, the
       * payment is linked to it on the Planner.
       */
      /*
       * Paid already? A school's letter asking PHP 14,950.00 by February 28
       * was sent in on November 1 (owner, 2026: "what if thats not a plan or
       * like thats a acknowledgement ... be accurate"). Its day had passed and
       * the ledger had paid it on February 17: said, with the entry, and no
       * plan or card is offered for money already gone. A day passed with no
       * payment found is said too, rather than a plan for a day gone.
       */
      const settled = new Set<NotPaid>();
      if (!teaching) {
        for (const doc of docs) {
          if (doc.kind === "checkout" || doc.kind === "quote") continue;
          const dueDay = doc.due ? paperDueDay(doc.due, asOf) : null;
          if (!dueDay) continue;
          const found = paidAlready(doc, dueDay, transactions.filter((t) => t.date <= asOf), paidDraftFor(doc, "", reference, asOf).item);
          const words = pastDueWords(doc, dueDay, found, asOf);
          if (words) {
            paperSays.current.push(words);
            settled.add(doc);
          }
        }
      }
      if (heldPaper.current && sink.canPlan) {
        for (const doc of docs) {
          if (settled.has(doc)) continue;
          const pay = planToPay(doc, doc.due ? paperDueDay(doc.due, asOf) : null, asOf);
          if (!pay) continue;
          const plans = plansAsNow(settings.plans ?? [], transactions);
          if (plans.some((p) => p.status === "open" && p.amount === pay.amount && p.due === pay.due)) continue;
          const input = planInputFor(pay.title, pay.amount, pay.due, { reference, transactions, asOf }, doc.from);
          const plan = makePlan({ ...input, title: pay.title }, asOf, "ai");
          // Offered after what the paper is has been said (`readAttached`).
          paperPlans.current.push({ plan, words: `Not paid yet, so it is not an entry. Add it to the Planner to pay it by ${formatMedium(pay.due)}: no money moves until you pay, and when you do, the payment is linked to it. ${countsSentence(plan, asOf)}` });
        }
      }
      // Sent to train: a bill or a checkout gets its card too, to be taught as what it is.
      if (teaching) {
        for (const doc of docs) {
          await offer({ draft: paidDraftFor(doc, "", reference, asOf), confidence: "medium", sourceRef: "the picture", adjustments: [notPaidWords(doc)] }, note, false, true);
        }
      }
    }

    if (result.source === "offline") {
      // A picture that could not be sent is worth saying so about. A sentence
      // that could not be sent is better answered by the question path, which
      // has its own offline reply, so this stays quiet and lets it try.
      if (sent.length > 0) {
        // Off in Settings is not broken: "The AI model is not working. Please try again." was said of a PDF with the AI off (4 November 2026).
        const offWords = `The AI is off in Settings, so ${sent.length === 1 ? "this file was" : "these files were"} not read into entries. Turn it on in Settings, AI, or type the entries in a message.`;
        // A picture held this session can be read again from here, with the words sent with it.
        const again = !ai.disabled && pictures.length > 0;
        say(ai.disabled && sent.every((f) => f.kind === "text") ? { kind: "assistant", text: offWords, from: "this device", go: { screen: "settings", tab: "ai", label: "Settings, AI" } } : { kind: "assistant", text: downSentence(result.reason), from: result.reason ?? "this device", ...(again ? { retry: "try again" } : {}) });
        // The words typed with them can still be read here (`offerWordsAlone`).
        picturesUnread.current = note.trim() !== "";
      }
      return false;
    }

    if (result.proposals.length === 0 && result.refused.length === 0 && (result.balances?.length ?? 0) === 0) {
      /*
       * No entry, no figure, nothing done in the past tense: a question
       * worded as a statement, answered as one. The owner, 27 September
       * 2026, "I need gas for tommorrow ... I cannot travel if I dont have
       * gas", was told there was no entry in it and asked how much it was.
       */
      if (sent.length === 0 && note.trim() && !/\d/.test(note) && detectIntent(note) === "ask") {
        await askQuestion(note, false);
        return true;
      }
      /*
       * The model found nothing, but the rules here can: let them, without
       * saying first that nothing was found. "6 unknown spending" was told
       * "I could not find an entry in that" and then, a moment later by the
       * rules, "How much was it?" (28 September 2026). One message, one reply.
       */
      if (sent.length === 0 && readEntry(note, transactions, reference, asOf).worthOffering) return false;
      /*
       * A sentence goes on to the rules and then the question path, which
       * always answers: saying "I could not find an entry in that" first made
       * two replies to "Probably 100k i think" (27 October 2026).
       */
      if (sent.length === 0) return false;
      /*
       * Say so either way.
       *
       * With a photo it explained itself; with a sentence it returned in
       * silence. Live, 20 September 2026: "restore the snack from may 7" was
       * echoed into the thread and nothing came back at all, twice. A message
       * that produces no card, no answer and no reason reads as the app
       * having crashed, and there is no way to tell that from it having
       * decided there was nothing there (rule D8).
       */
      say({
        kind: "assistant",
        ephemeral: true,
        text:
          sent.length > 0
            ? "No transaction was readable in that. A clearer photo of the amount and the date usually works."
            : "I could not find an entry in that. Say it with the amount and the wallet, or use the form beside this.",
        from: sent.length > 0 ? `${result.source === "device" ? "this device" : `${modelLabel(result.model ?? "") || "the provider"}${route}`}` : "this device",
      });
      return false;
    }

    /**
     * ── The model may not return fewer entries than the sentence holds ──
     *
     * "I borrowed 2000 on maya credit into gcash, then paid 500 for food from
     * gcash, then gave 300 to my mom" is three movements of three different
     * kinds, and it came back as one debt card. The other two were dropped
     * without a word. The owner hit this six times across four sessions, and
     * every fix so far has been to a path the model was not taking.
     *
     * The rules can already see there are three, because the sentence says
     * "then" twice and each clause reads on its own. So when the local reader
     * finds strictly more parts than the model returned, the model lost
     * something and the split is used instead.
     *
     * Only for a typed sentence. A photo's contents are not in the message,
     * so there is nothing for the rules to count and nothing to compare.
     *
     * The reverse is never done: the model returning more than the rules
     * found is the model reading better, which is what it is for.
     */
    const noteParts = sent.length === 0 && note ? entriesIn(note) : [];
    const partsRead = readParts(noteParts, transactions, reference, asOf).map((read, i) => ({
      line: noteParts[i] ?? "",
      read: fileAsSaid(read, typed?.item ?? null, typed?.aside ?? false),
    }));
    // Sent to someone and handed straight back is one part here too, as it is one card above (`payback.ts`).
    const partsThrough = cashedOut(
      partsRead.map((p, i) => ({ draft: p.read.draft, confidence: "high" as const, sourceRef: `part ${i + 1}`, adjustments: p.read.because })),
      note,
      cashWallet(reference.wallets),
    );
    const partThrough = joinedCard(partsThrough);
    const parts = partThrough
      ? partsRead.flatMap((p, i) =>
          i === partsThrough.backAt ? [] : i === partsThrough.sentAt ? [{ ...p, read: { ...p.read, draft: partThrough.draft, readsAsDebt: false, worthOffering: true, because: partThrough.adjustments } }] : [p],
        )
      : partsRead;
    const usable = parts.filter((p) => p.read.readsAsDebt || p.read.worthOffering);
    /*
     * The model returned cards, but fewer than the message holds: its cards
     * stay, and only what it left out is added from the reading here
     * (domain/entryTotals.ts, `partsTheModelMissed`).
     */
    const extras =
      usable.length > result.proposals.length && result.proposals.length > 0
        ? partsTheModelMissed(usable.map((p) => p.read.draft), result.proposals.map((p) => p.draft))
            .map((i) => usable[i]!)
            .filter(Boolean)
            /*
             * Only a part with its own figure: the model read the message,
             * and a part it left out with no amount is a remark, not an
             * entry. "I spent ... in phone repair cash. its an emergency"
             * added a second, empty Emergency card (12 November 2026).
             */
            .filter((p) => p.read.readsAsDebt || (p.read.draft.amount ?? 0) > 0)
        : [];

    if (usable.length > result.proposals.length && usable.length > 1 && result.proposals.length === 0) {
      say({
        kind: "assistant",
        ephemeral: true,
        text: `${usable.length} entries. Check each one, then add it.${typed?.words ? ` ${typed.words}` : ""}`,
        from: "this device",
      });

      for (const { line, read } of usable) {
        if (read.readsAsDebt) {
          log(
            aiEvent("proposed", "add", {
              entry: `${read.draft.date} Debt ${formatMoney(read.draft.amount ?? 0)}`,
              text: line,
            }),
          );
          say(debtCard(read.draft, line).turn);
          continue;
        }
        await offer(
          {
            draft: read.draft,
            confidence: "high",
            sourceRef: `part of what you said: ${line}`,
            typed: true,
            said: line,
            adjustments: read.because,
          },
          line,
          false,
          true,
          read.settled,
        );
      }
      return true;
    }

    if (result.proposals.length > 0) {
      say({
        kind: "assistant",
        ephemeral: true,
        text:
          (result.proposals.length + extras.length === 1
            ? "One entry. Check it, then add it."
            : `${result.proposals.length + extras.length} entries. Check each one, then add it.`) +
          (typed?.words && result.proposals.length + extras.length > 1 ? ` ${typed.words}` : "") +
          (result.repeated
            ? ` The picture shows ${result.repeated === 1 ? "one row" : `${result.repeated} rows`} twice, where the screenshot was stitched together, and each was read once.`
            : ""),
        from: `${result.source === "device" ? "this device" : `${modelLabel(result.model ?? "") || "the provider"}${route}`}`,
      });
      /*
       * A picture that gave nothing is named, never dropped without a word.
       * On 18 November 2026 a credit screen went with two receipts, the
       * receipts came back as cards and the credit screen left no trace, so
       * the borrowing and its fees were never offered.
       */
      // A confirm screen read here came off one of them: said on its card instead.
      const empty = confirmsRead.length > 0 ? [] : (result.emptyPictures ?? []);
      if (empty.length > 0) {
        say({
          kind: "assistant",
          text: `Nothing came off ${empty.length === 1 ? empty[0] : `${empty.slice(0, -1).join(", ")} or ${empty[empty.length - 1]}`}. Say "${empty.length === 1 ? "read the other one" : "read the missing ones"}" to try ${empty.length === 1 ? "it" : "them"} again, or type what ${empty.length === 1 ? "it shows" : "they show"}.`,
          from: "this device",
        });
      }
    }

    /**
     * ── One statement is one account, all the way down ─────────────────
     *
     * A Maya statement holding eight rows came back with Maya on the first
     * two cards and Gcash on the rest. Nothing about the picture changed
     * halfway down: the model drifted, which is what a small model does over
     * eight repetitive rows, and every drifted row is money booked against
     * the wrong wallet. That is the exact failure this reading layer exists
     * to prevent.
     *
     * The phone named the file `Screenshot_20260905_132223_Maya.jpg`. That
     * is not a guess about the contents, it is a fact the device recorded
     * when the picture was taken. Failing a name, the rows vote.
     *
     * Blanks get filled, which is what "same for all" was a button for.
     * Disagreements are flagged and left alone, because this cannot tell a
     * drift from a genuine transfer into another pocket and the owner can.
     */
    const fromOneFile = sent.length === 1 ? sent[0] : undefined;
    const account = fromOneFile
      ? statementAccount(
          fromOneFile.name,
          result.proposals.map((p) => p.draft),
          [...reference.wallets, ...reference.savings],
        )
      : "";

    const readings = readAgainst(
      account,
      result.proposals.map((p) => p.draft),
    );

    /**
     * ── The device's reading corrects the model's ──────────────────────
     *
     * Every sentence is read twice, here and by a model, and the device
     * reading was only ever used when the model could not be reached. In
     * ordinary use it was therefore never used at all, and every improvement
     * made to it was dead the moment a provider answered.
     *
     * The record shows the cost. "nag bayad ako ng tricycle 500 kanina cash
     * gamit ko" came back as a Transfer from Maya; the device reads it as
     * Spending on Travel from Cash. "bumuli ako ng pagkain 200 gcash" came
     * back as a Transfer from Maya to Gcash; the device reads Food from
     * Gcash. Both were corrected by hand, and the owner wrote "wrong it
     * recognize it as transfer" and then "same again".
     *
     * Only for a single typed sentence. A batch off a photo is several rows
     * against one message and there is nothing to compare them with.
     */
    /*
     * Nor when the message is money sent and handed straight back: the
     * model's one withdrawal was turned into Revenue by "he gave me" (owner,
     * 2 December 2026, "this transaction like withdrawal").
     */
    const oneSentence =
      sent.length === 0 && note && result.proposals.length === 1 && !joinedThrough && !partThrough
        ? readEntry(note, transactions, reference, asOf)
        : null;

    // Several cards off one typed message: each checked against its own part (`partsForCards`).
    const cardParts =
      sent.length === 0 && result.proposals.length > 1 && usable.length > 1
        ? partsForCards(result.proposals.map((p) => p.draft), usable.map((p) => p.read))
        : [];

    const eachRead = result.proposals.map((proposal, i) => {
      const reading = readings[i];
      const read = reading
        ? {
            ...proposal,
            draft: reading.draft,
            adjustments: reading.note
              ? [...proposal.adjustments, reading.note]
              : proposal.adjustments,
          }
        : proposal;
      // A screenshot's day against the day the phone saved it: "27 Oct" read as October 7 (`pictureDay.ts`).
      const day = sent.length > 0 ? pictureDay(read.draft, read.sourceRef || fromOneFile?.name || "") ?? (fromOneFile ? pictureDay(read.draft, fromOneFile.name) : null) : null;
      const base = day ? { ...read, draft: { ...read.draft, date: day.date }, adjustments: [...read.adjustments, day.note] } : read;

      const part = cardParts[i];
      if (!oneSentence && part) {
        const notes: string[] = [];
        const draft = kindAsSaid(base.draft, part, notes, reference);
        return notes.length === 0 ? base : { ...base, draft, adjustments: [...base.adjustments, ...notes] };
      }
      if (!oneSentence) return base;

      const agreed = reconcile(base.draft, oneSentence, reference);
      return agreed.notes.length === 0
        ? base
        : { ...base, draft: agreed.draft, adjustments: [...base.adjustments, ...agreed.notes] };
    });
    // A typed list the model filed under one kind throughout: each line's own kind (`batchKinds.ts`).
    const onDevice = sent.length === 0
      ? kindsByLine(eachRead, (_card, i) => {
          const part = cardParts[i];
          if (!part || !part.worthOffering) return null;
          return { flow: part.draft.flow, item: part.draft.item, category: categoryFor(part.draft.flow, part.draft.item, part.draft.category, reference) };
        })
      : eachRead;

    /*
     * What the statement's own words and the ledger say about each row: the
     * owner's own name is a transfer between their accounts, a payment to a
     * lender they owe is a payment on that line, and "Withdrawal from" is
     * cash taken out (27 September 2026: "it cant recognized the transfer
     * from gcash earlier, it doenst recognized the debt being paid").
     */
    const sensed =
      sent.length > 0
        ? senseStatementRows(onDevice, { account, readings: result.readings ?? [], ownNames, debts, transactions, reference })
        : onDevice;
    // A row with no money in it is not a row: a PHP 0.00 card came off a Maya history (28 September 2026).
    const nonZero = sent.length > 0 ? sensed.filter((p) => p.draft.amount !== 0) : sensed;
    /*
     * An ATM slip's card, with the account it came out of: by the balance the
     * slip prints, or where the owner's withdrawals come from (domain/withdrawal.ts).
     */
    const slips = sent.length > 0 ? slipsIn(result.readings ?? []) : [];
    const withdrawn =
      slips.length === 0
        ? nonZero
        : nonZero.map((p) => {
            const cashIn = cashWallet(reference.wallets);
            const w = slips.find((s) => p.draft.flow === "Transfer" && p.draft.toWallet === cashIn && p.draft.amount === s.cash && p.draft.fee === s.fee);
            if (!w) return p;
            const source = withdrawalSource(w, allWalletBalances(transactions), transactions, [...reference.wallets, ...reference.savings], cashIn);
            if (!source) {
              return p.draft.fromWallet ? p : { ...p, adjustments: [...p.adjustments, "Which account the card belongs to is not on the slip, and your past withdrawals do not say, so pick it."] };
            }
            const exact = source.off === 0 && w.balanceAfter !== undefined;
            if (p.draft.fromWallet && p.draft.fromWallet !== source.account && !exact) {
              return { ...p, adjustments: [...p.adjustments, `Check the account: ${source.how}.`] };
            }
            return { ...p, draft: { ...p.draft, fromWallet: source.account }, adjustments: [...p.adjustments, `From ${source.how}.`] };
          });
    /*
     * Paid by card: a terminal's slip, or a shop receipt that says card. The
     * account is where the owner's own card payments come from
     * (domain/cardSlip.ts, `cardAccount`), never what the slip calls the card.
     */
    const readingsList = result.readings ?? [];
    const cardAmounts = new Set<number>(sent.length > 0 ? cardSlipsIn(readingsList).map((c) => c.amount) : []);
    for (let i = 0; sent.length > 0 && i < readingsList.length; i += 2) {
      const r = readReceipt([readingsList[i] ?? "", readingsList[i + 1] ?? ""], asOf);
      if (r?.paidWith === "card") cardAmounts.add(r.total);
    }
    const byCard = cardAmounts.size > 0 ? cardAccount(transactions, [...reference.wallets, ...reference.savings]) : null;
    /*
     * Each picture may go to the model in its own request, so a slip and its
     * receipt can come back as a card each: they are one payment, and are
     * made one again here, across the requests (domain/proposal.ts).
     */
    /*
     * A new kind the model named, filed where the ledger has filed that word
     * before: water under Food, not a new "Water" (domain/fileAsBefore.ts).
     */
    const filedAsBefore = fileAsBefore(
      sent.length > 1 ? checkCardSlips(withdrawn, cardSlipsIn(readingsList), reference, asOf) : withdrawn,
      transactions,
      reference,
    );
    /*
     * "all that entry is load": the kind the owner said for every row goes on
     * every spending card, filed where the ledger files that word
     * (domain/saidForAll.ts). Five cards of Unknown came back on 2 October 2026.
     */
    const forAll = sent.length > 0 && note ? kindSaidForAll(note, transactions, reference, asOf) : null;
    const onePerPayment = forAll
      ? filedAsBefore.map((p) => {
          const d = p.draft;
          if (d.flow !== "Spending" || (d.category && d.category !== "Spending") || d.item === forAll.item) return p;
          const word = forAll.word.charAt(0).toUpperCase() + forAll.word.slice(1);
          const description = d.description.toLowerCase().includes(forAll.word) ? d.description : d.description.trim() ? `${word}, ${d.description.trim()}` : word;
          return {
            ...p,
            draft: { ...d, category: "Spending" as const, item: forAll.item, description },
            adjustments: [...p.adjustments, `Filed as ${forAll.item}: you said all of them are ${forAll.word}${forAll.because}.`],
          };
        })
      : filedAsBefore;
    const checked =
      cardAmounts.size === 0
        ? onePerPayment
        : onePerPayment.map((p) => {
            if (p.draft.flow !== "Spending" || p.draft.amount === null || !cardAmounts.has(p.draft.amount)) return p;
            // Nothing in the ledger says: the usual history check fills it, or the card asks.
            if (!byCard) return p;
            if (byCard.line) {
              return { ...p, adjustments: [...p.adjustments, `Your card payments are usually bought on ${byCard.line}: check the account.`] };
            }
            if (p.draft.fromWallet === byCard.account) {
              return { ...p, adjustments: [...p.adjustments, `Paid by card: your card payments come out of ${byCard.account}.`] };
            }
            if (p.draft.fromWallet && byCard.count < 3) {
              return { ...p, adjustments: [...p.adjustments, `Your recent card payments came out of ${byCard.account}: check the account.`] };
            }
            return {
              ...p,
              draft: { ...p.draft, fromWallet: byCard.account },
              adjustments: [...p.adjustments, `Paid by card: your card payments come out of ${byCard.account}, the last ${byCard.count === 1 ? "one did" : `${byCard.count} did`}.`],
            };
          });

    /*
     * A balance screenshot and "how much interest did I earn": the balance on
     * screen less the ledger's, one card, never the month's interest total
     * the screen also shows (`interestFromPicture.ts`).
     */
    /*
     * What accounts hold, apart from what a credit line is owed ("Outstanding
     * balance" on Maya Credit), which only the catch-up check reads.
     */
    const held = (read.balances ?? []).filter((b) => !b.owed);
    const owedShown = (read.balances ?? []).filter((b) => b.owed);
    const fromBalance = sent.length > 0 ? interestFromPicture(note, checked, held, [...reference.savings, ...reference.wallets], (a) => walletBalance(transactions, a)) : null;
    let cards: readonly Proposal[] = checked;
    if (fromBalance) {
      const cap = Math.max(10_000, Math.floor(fromBalance.told / 20));
      const words =
        fromBalance.gap <= 0
          ? `${fromBalance.account} shows ${formatMoney(fromBalance.told)} in the picture and the ledger has ${formatMoney(fromBalance.ledger)}${fromBalance.gap < 0 ? `, ${formatMoney(-fromBalance.gap)} more than the picture` : ""}, so there is no interest to add.${fromBalance.gap < 0 ? ' Say "find the difference" and I will look for why.' : ""}`
          : fromBalance.gap > cap
            ? `${fromBalance.account} shows ${formatMoney(fromBalance.told)} in the picture and the ledger has ${formatMoney(fromBalance.ledger)}: ${formatMoney(fromBalance.gap)} more, too much to be interest alone. Say "find the difference" and I will look for where it came from.`
            : `${fromBalance.account} shows ${formatMoney(fromBalance.told)} in the picture and the ledger has ${formatMoney(fromBalance.ledger)}, so ${formatMoney(fromBalance.gap)} is the interest to add.`;
      say({ kind: "assistant", text: words, from: "this device" });
      log(aiEvent("answered", "add", { text: words, model: "this device" }));
      const item = reference.revenueCategories.find((c) => /interest/i.test(c)) ?? "Bank interest";
      cards =
        fromBalance.gap > 0 && fromBalance.gap <= cap
          ? [
              ...fromBalance.others,
              {
                draft: {
                  ...emptyDraft(asOf),
                  flow: "Revenue",
                  category: "Revenue",
                  toWallet: fromBalance.account,
                  item,
                  description: `Interest earned, ${formatMedium(fromBalance.date > asOf ? asOf : fromBalance.date)}`,
                  amount: fromBalance.gap,
                  notes: `Balance ${formatMoney(fromBalance.told)} in the picture; the ledger had ${formatMoney(fromBalance.ledger)}.`,
                  status: "Received",
                  date: fromBalance.date > asOf ? asOf : fromBalance.date,
                },
                confidence: "high",
                sourceRef: "the balance in the picture",
                adjustments: [`The balance in the picture less the ledger's: ${formatMoney(fromBalance.told)} less ${formatMoney(fromBalance.ledger)}.`],
              },
            ]
          : fromBalance.others;
    }

    /*
     * A balance and nothing else, sent with no question: what it holds against
     * the ledger, never "No transaction was readable" (19 October 2026, a Maya
     * savings screen, twice). A few centavos more on a savings account is its
     * interest, as `findDifference` offers it; anything else waits to be asked.
     */
    const shownOnly =
      sent.length > 0 && !fromBalance && cards.length === 0 && extras.length === 0 && foldedWith.notes.length === 0
        ? balanceFromPicture(note, [], held, [...reference.savings, ...reference.wallets], (a) => walletBalance(transactions, a))
        : null;
    if (shownOnly) {
      const interestItem = reference.revenueCategories.find((c) => /interest/i.test(c)) ?? "";
      const small = shownOnly.gap > 0 && shownOnly.gap <= 10_000 && reference.savings.includes(shownOnly.account) && interestItem !== "";
      const words =
        shownOnly.gap === 0
          ? `${shownOnly.account} shows ${formatMoney(shownOnly.told)} in the picture, the same as the ledger. Nothing to add.`
          : `${shownOnly.account} shows ${formatMoney(shownOnly.told)} in the picture and the ledger has ${formatMoney(shownOnly.ledger)}: ${formatMoney(Math.abs(shownOnly.gap))} ${shownOnly.gap > 0 ? "more in the picture" : "less in the picture"}.${
              small ? " On a savings account that is most likely interest, so the card adds it." : ' Say "find the difference" and I will look for why.'
            }`;
      say({ kind: "assistant", text: words, from: "this device" });
      log(aiEvent("answered", "add", { text: words, model: "this device" }));
      if (small) {
        const date = shownOnly.date > asOf ? asOf : shownOnly.date;
        cards = [
          {
            draft: {
              ...emptyDraft(asOf),
              flow: "Revenue",
              category: "Revenue",
              toWallet: shownOnly.account,
              item: interestItem,
              description: `Interest earned, ${formatMedium(date)}`,
              amount: shownOnly.gap,
              notes: `Balance ${formatMoney(shownOnly.told)} in the picture; the ledger had ${formatMoney(shownOnly.ledger)}.`,
              status: "Received",
              date,
            },
            confidence: "medium",
            sourceRef: "the balance in the picture",
            adjustments: [`The balance in the picture less the ledger's: ${formatMoney(shownOnly.told)} less ${formatMoney(shownOnly.ledger)}.`],
          },
        ];
      }
    } else if (sent.length > 0 && cards.length === 0 && extras.length === 0 && !fromBalance && held.length === 0 && owedShown.length > 0) {
      // A credit line's own screen alone: what it says is owed, against the ledger.
      const words = balancesChecked(owedShown, transactions);
      if (words) {
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
      }
    } else if (sent.length > 0 && cards.length === 0 && extras.length === 0 && !fromBalance && held.length > 0) {
      const b = held[0]!;
      const words = `The picture shows a balance of ${formatMoney(b.amount)}${b.account ? ` on ${b.account}` : ""}, and none of your accounts matches that name. Say which account it is (it is my Maya savings) and I will compare it with the ledger.`;
      say({ kind: "assistant", text: words, from: "this device" });
      log(aiEvent("answered", "add", { text: words, model: "this device" }));
    }

    if (sent.length > 0) {
      const drafts = cards.map((p) => p.draft);
      const moved = account || shownOnly?.account || fromBalance?.account || held[0]?.account || mostMoved(drafts);
      // The balance on screen too, for "compared to the screenshot" next (13 October 2026: it was asked for again).
      const shown = held.find((b) => b.account === moved) ?? ((shownOnly ?? fromBalance)?.account === moved ? { amount: (shownOnly ?? fromBalance)!.told } : undefined);
      lastRead.current = moved ? { account: moved, drafts, at: Date.now(), ...(shown ? { balance: shown.amount } : {}) } : null;
    }

    /*
     * "Can you check only if this is added?": a question about the picture,
     * answered from the ledger, with cards for the missing rows only
     * (domain/checkPicture.ts).
     */
    /*
     * Or a catch-up: said as one, or a list long enough that most of it is
     * likely in already. Six screenshots of Maya's wallet, credit line and
     * savings made 28 cards, 17 of them rows already saved (owner, 29
     * November 2026: "know what only to leave and add"). The balances on the
     * screenshots are checked once the missing rows are added.
     */
    const catchingUp = sent.length > 0 && (asksWhetherAdded(note) || asksCatchUp(note) || cards.length >= 6);
    if (catchingUp) {
      const verdict = inLedgerOrNot(cards.map((p) => p.draft), transactions, read.balances ?? []);
      say({ kind: "assistant", text: verdict.words, from: "this device" });
      log(aiEvent("answered", "add", { text: verdict.words, model: "this device" }));
      const missing = verdict.missing.map((i) => cards[i]).filter((p): p is Proposal => p !== undefined);
      for (const proposal of missing) await offer(proposal, note, true, missing.length > 1, []);
      return true;
    }

    const odd = readings.filter((r) => r.note.includes("but reads as")).length;
    if (odd > 0) {
      say({
        kind: "assistant",
        ephemeral: true,
        text: `${odd} of these name a different account than the ${account} statement they came off. They are marked, and nothing was changed for you.`,
        from: "this device",
      });
    }

    const batch = cards.length + extras.length > 1;
    const made: CardToAsk[] = [];
    // The whole batch, so one card's money can be placed by another's ("Received" in Gcash the same day).
    batchDrafts.current = cards.map((p) => p.draft);
    for (const proposal of cards) {
      /*
       * A row of a batch is about its own words, not the whole message: the
       * ledger, the owner's lessons and the checks read "Purchased on
       * JOLLIBEE", where the message only said "add these".
       */
      const own = batch && sent.length > 0 && !proposal.said && proposal.draft.description.trim() ? proposal.draft.description.trim() : "";
      /*
       * Its words are the shop's name, not something the owner wrote, so the
       * reading is not cards against them: "7-Eleven-ST4817" is a store
       * code, not a figure of PHP 4,817.00 that the ₱174.00 was misread from.
       */
      const card = await offer(own ? { ...proposal, said: own } : proposal, own || note, true, batch, [], own ? "" : undefined);
      if (card) made.push(card);
    }
    // What the model left out of the message, read here from the owner's own words.
    for (const { line, read } of extras) {
      if (read.readsAsDebt) {
        say(debtCard(read.draft, line).turn);
        continue;
      }
      const card = await offer(
        {
          draft: read.draft,
          confidence: "medium",
          sourceRef: `part of what you said: ${line}`,
          said: line,
          typed: true,
          adjustments: [...read.because, "The model's reading left this one out, so it was read from your words on this device."],
        },
        line,
        false,
        true,
        read.settled,
      );
      if (card) made.push(card);
    }
    /*
     * The questions, one card at a time, for every card that needs
     * something. The owner, 27 September 2026: "it should ask following
     * question like the entry on this have send money to?".
     */
    const matchedAlone = made.map((c) => duplicatesOf(c.draft, transactions).length > 0);
    const matchedTogether = togetherAsOne(made.map((c) => c.draft), transactions, (i) => matchedAlone[i] === true);
    const toAsk = batch
      ? made
          // A row already in the ledger is not asked about: its card says which row it is.
          .filter((_, i) => !matchedAlone[i] && !matchedTogether.has(i))
          /*
           * Not when the owner's own words named what it was: "I recieved my
           * allowance gcash", with its receipt, was asked "Filed as Allowance
           * for now. What was it?" (14 November 2026). Their word for it is
           * the answer already.
           */
          .map((c) => (sent.length > 0 && confirmsIncome(c.draft) && !(c.draft.item.trim().length >= 3 && new RegExp(`(?<![a-z0-9])${c.draft.item.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`).test(note.toLowerCase())) ? { ...c, confirm: true } : c))
          .filter((c) => cardQuestion(c.draft, reference, 1, 1, c.confirm ? { lines: [] } : undefined) !== null)
      : [];
    if (toAsk.length > 0) {
      say({
        kind: "assistant",
        ephemeral: true,
        text: `${toAsk.length === 1 ? "One card needs" : `${toAsk.length} cards need`} an answer from you: ${toAsk.length === 1 ? "the question is" : "the questions are"} above the box.`,
        from: "this device",
      });
      askFrom(toAsk, 0);
    } else if (batch) {
      /*
       * Name what is actually missing.
       *
       * It said "need a wallet picked" whatever the blank was, so a card
       * waiting for an amount or for what the money was for was reported as
       * waiting for a wallet, and the owner went looking for a picker that
       * was already filled in.
       */
      const missing = cards
        .map((p) => nextQuestion(p.draft, reference)?.blank)
        .filter((b): b is NonNullable<typeof b> => Boolean(b));

      if (missing.length > 0) {
        const WORDS: Record<string, string> = {
          amount: "an amount",
          item: "what it was for",
          fromWallet: "a wallet",
          toWallet: "a wallet",
        };
        const kinds = [...new Set(missing.map((b) => WORDS[b] ?? "something"))];
        const needs =
          kinds.length === 1
            ? kinds[0]
            : `${kinds.slice(0, -1).join(", ")} or ${kinds[kinds.length - 1]}`;

        say({
          kind: "assistant",
          ephemeral: true,
          text: `${missing.length} of them still ${missing.length === 1 ? "needs" : "need"} ${needs}. Fill it in on the card, or say it here.`,
          from: "this device",
        });
      }
    }
    for (const words of refusalWords(result.refused)) {
      say({ kind: "assistant", text: words, from: "this device" });
    }
    return result.proposals.length > 0;
  };

  /**
   * Where a difference went, in the chat.
   *
   * Screenshots attached are read for two things: the balance on screen,
   * which is what the account really holds, and the history, which is each
   * movement to check against the ledger. Then `investigate` does the work
   * on this device and the answer comes back as sentences with what each
   * finding accounts for, and cards for the ones that can be put right: an
   * entry to add, or rows to open or bin. Nothing is changed until a button
   * is pressed.
   */
  const findDifference = async (note: string, ask: InvestigateAsk, saidBefore = ""): Promise<void> => {
    const sent = files;
    setFiles([]);
    setDraft("");
    say({ kind: "you", text: note, ...(sent.length > 0 ? { shown: sent } : {}) });

    const accounts = [...reference.wallets, ...reference.savings];
    let account = ask.account;
    let actual = ask.actual;
    let readOn = asOf;
    let statement: StatementLine[] = [];

    if (sent.length > 0) {
      const control = new AbortController();
      stopper.current = control;
      setBusy(true);
      const read = await during(
        "Reading what you sent",
        () => extractProposals({ note, attachments: sent, reference, asOf, signal: control.signal, lastUsed, training }),
        "Still reading it",
      ).finally(() => {
        stopper.current = null;
        setBusy(false);
      });
      const drafts = read.proposals.map((p) => p.draft);
      if (!account) {
        account =
          (sent.length === 1 && sent[0] ? statementAccount(sent[0].name, drafts, accounts) : "") ||
          read.balances?.find((b) => !b.owed)?.account ||
          "";
      }
      const balance = read.balances?.find((b) => b.account === account && !b.owed);
      if (balance && actual === null) {
        actual = balance.amount;
        readOn = balance.date > asOf ? asOf : balance.date;
      }
      if (account) statement = linesFromDrafts(drafts, account);
      log(
        aiEvent("uploaded", "add", {
          text: note,
          files: sent.map((f) => ({ name: f.name, kind: f.kind === "text" ? "file" : "photo", bytes: f.bytes, details: `${statement.length} movements read for ${account || "no account"}` })),
          model: read.model ?? "",
        }),
      );
      if (read.source === "offline" && read.reason) {
        say({ kind: "assistant", text: `The pictures could not be read: ${read.reason}`, from: "this device", ephemeral: true });
      }
    }

    // History pasted under the question, one movement a line. Never the first
    // line: "my maya on Sep 10 is 30000" is the balance, not a movement.
    if (sent.length === 0 && account) {
      statement = readHistory(note.split(/\r?\n/).slice(1).join("\n"), Number(asOf.slice(0, 4)));
    }
    // Nothing sent and nothing pasted: the picture just read, when it was this account's (`lastRead`).
    const recent = lastRead.current;
    let fromPicture = false;
    // "Compared to the screenshot": the balance the picture just showed is what it really holds.
    if (sent.length === 0 && actual === null && recent && recent.balance !== undefined && (!account || recent.account === account) && Date.now() - recent.at < 60 * 60_000) {
      account = recent.account;
      actual = recent.balance;
    }
    if (sent.length === 0 && account && statement.length === 0 && recent && recent.account === account && Date.now() - recent.at < 60 * 60_000) {
      statement = linesFromDrafts(recent.drafts, account);
      fromPicture = statement.length > 0;
    }

    if (!account) {
      /*
       * Which one, with what each holds by the ledger, so the owner can see
       * at a glance which it is ("my wallet is ... only" named none).
       */
      const holding = [...reference.wallets, ...reference.savings].map((a) => ({ a, holds: walletBalance(transactions, a) })).filter((x) => x.holds !== 0);
      const told = actual;
      const nearest = told !== null && holding.length > 0 ? holding.reduce((b, x) => (Math.abs(x.holds - told) < Math.abs(b.holds - told) ? x : b)) : null;
      const reply = [
        `Which account is it${actual !== null ? `, the one that holds ${formatMoney(actual)}` : ", and what does it really hold right now"}? By the ledger: ${holding.map((x) => `${x.a} ${formatMoney(x.holds)}`).join(", ") || "every account holds nothing yet"}.`,
        nearest && actual !== null ? `Say its name, like "${nearest.a}".` : `For example: my ${holding[0]?.a ?? "Maya"} balance is 30,000. A screenshot of the balance works too, with its transaction history if you have it.`,
      ].join(" ");
      whichAccount.current = { actual, at: Date.now(), said: note };
      say({ kind: "assistant", text: reply, from: "this device" });
      log(aiEvent("answered", "add", { text: reply, model: "this device" }));
      return;
    }

    // Read today, the ledger's figure is the sidebar's, entries dated ahead included (`countAhead`).
    const today = readOn === asOf;
    const ledgerThen = walletBalance(transactions.filter((t) => today || t.date <= readOn), account);
    if (actual === null && ask.gap !== null) actual = ledgerThen - ask.gap;
    if (actual === null) {
      const reply = `The ledger says **${account}** holds **${formatMoney(ledgerThen)}**. What does it really hold? Say the figure, or send a screenshot of the balance, and its history if you have it, and I will look for where the difference went.`;
      say({ kind: "assistant", text: reply, from: "this device" });
      log(aiEvent("answered", "add", { text: reply, model: "this device" }));
      return;
    }

    const result = investigate({ transactions, account, actual, asOf: readOn, statement, matchedOn: ask.matchedOn ?? undefined, countAhead: today });
    const interestItem = reference.revenueCategories.find((c) => /interest/i.test(c)) ?? "";
    const words = investigationWords(result);
    const bold = (text: string): string => text.replace(formatMoney(Math.abs(result.gap)), (m) => `**${m}**`);

    /*
     * What can be put right, as cards. Money nobody wrote down is a card only
     * when nothing in the ledger could be the answer instead: beside two
     * entries that add up to it, a ready-made income card was a guess that
     * would have counted the money twice (3 October 2026, "Random PHP 220.00").
     *
     * And only rows the screen or the history shows, or a few centavos of
     * interest on a savings account. A guess at the rest is held, not
     * offered: "MY BALANCE NOW IN MAYA IS 6000" came back with a card saving
     * PHP 2,040.56 as unknown spending (5 October 2026, "it should know if I
     * am asking or adding entry or investigation"), and every such card
     * before it had been thrown away. "add it", or what it was ("it was
     * food"), makes the card (`differenceFollowUp.ts`).
     */
    const ledgerCouldSay = result.possible.some((c) => c.kind === "together" || c.kind === "estimate" || c.kind === "wrong-account" || c.kind === "fee-inside" || c.kind === "ahead");
    const shown = (clue: Clue): boolean =>
      clue.kind === "missing" || (clue.kind === "unrecorded" && clue.direction === "in" && !clue.cash && interestItem !== "" && Math.abs(clue.explains) <= 10000);
    const clues = [...result.found, ...result.possible].filter((clue) => !(clue.kind === "unrecorded" && ledgerCouldSay));
    const adds = clues
      .filter(shown)
      .map((clue) => draftForClue(clue, account, readOn, interestItem))
      .filter((draft): draft is Draft => draft !== null);
    /*
     * The guess at the rest is held even when the ledger offers rows that
     * could be the answer: if none of them is, "add it" still records the
     * difference (owner, 9 November 2026: "sometimes its bad at helping fix
     * it"). It was dropped, and "add it" then had nothing to add.
     */
    const guessClue = adds.length === 0 ? [...result.possible].find((c) => (c.kind === "unrecorded" || c.kind === "cash") && !shown(c)) : undefined;
    const guess = guessClue ? draftForClue(guessClue, account, readOn, interestItem) : null;
    /*
     * Asked for in the same breath: "fix it ... just make it unknown
     * spending" (owner, 27 September 2026). The card is made now rather
     * than held for an "add it" that was already said.
     */
    const wantsItAdded = /\b(?:make|add|record|put|book|save)\s+(?:it|the difference|the rest|that)\s+(?:as\s+|into\s+|an?\s+)*(?:unknown|spending|unknown spending|expense)\b|\bjust\s+(?:add|record)\s+it\b/i.test(`${saidBefore} ${note}`);
    heldDifference.current = guess && !wantsItAdded ? { draft: guess, at: Date.now() } : null;

    const reply = [
      bold(words.headline),
      ...(statement.length > 0
        ? [`Checked ${statement.length} ${statement.length === 1 ? "movement" : "movements"} from ${fromPicture ? "the picture you sent before" : "what you sent"} against the ledger.`]
        : []),
      ...words.lines.map((line) => (line.endsWith(":") ? line : `- ${line}`)),
      ...(guess && !wantsItAdded ? [ledgerCouldSay ? `If none of those is it: ${differenceNextStep(guess, account)}` : differenceNextStep(guess, account)] : []),
      ...(guess && wantsItAdded ? [`As you asked, the ${formatMoney(guess.amount ?? 0)} is on the card below as ${guess.flow === "Revenue" ? "money that came in" : "spending not written down"}. Check it, then add it.`] : []),
    ].join("\n");
    say({ kind: "assistant", text: reply, from: "this device" });
    log(aiEvent("answered", "add", { text: `Investigated ${account}: gap ${formatMoney(result.gap)}, found ${formatMoney(result.explained)}.`, model: "this device" }));

    /*
     * Each card is checked against its own line, not the whole message: the
     * message holds the balance, and comparing a ₱500.00 cinema line with
     * "5000" said the card had misread the amount. The wallet is known, so no
     * batch wallet picker either.
     */
    const toAdd = guess && wantsItAdded ? [...adds, guess.flow === "Spending" && /\bunknown\b/i.test(`${saidBefore} ${note}`) ? { ...guess, item: reference.spendingTypes.find((t) => /^unknown$/i.test(t.name))?.name ?? guess.item } : guess] : adds;
    for (const draft of toAdd) {
      await offer(
        {
          draft,
          confidence: statement.length > 0 ? "high" : "medium",
          sourceRef: statement.length > 0 ? "the history you sent" : "the difference",
          adjustments: ["Found while looking for the difference. Check it before adding."],
        },
        draft.description,
        true,
        false,
      );
    }
    // Each reason a whole sentence, so the card says it as it is rather than "Matched on entered twice".
    const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
    const twins = result.found.flatMap((c) =>
      c.kind === "duplicate"
        ? [{ row: c.row, score: 100, why: [`Looks like ${no(c.twin)} entered a second time.`] }]
        : c.kind === "inside"
          ? [{ row: c.row, score: 100, why: [`Already part of ${no(c.whole)}.`] }]
          : [],
    );
    if (twins.length > 0) say({ kind: "found", action: "bin", candidates: twins, done: [] });
    const seen = new Set<string>();
    const toCheck = [...result.found, ...result.possible]
      .flatMap((c) =>
        c.kind === "amount-differs" || c.kind === "not-on-statement"
          ? [{ row: c.row, score: 90, why: [c.kind === "amount-differs" ? "The statement shows a different figure." : "Not on the statement."] }]
          : c.kind === "estimate"
            ? [{ row: c.row, score: 80, why: [`An estimate of spending not written down: if ${formatMoney(Math.abs(c.explains))} of it was never spent, lower it.`] }]
            : c.kind === "together"
              ? c.rows.map((row) => ({
                  row,
                  score: 50,
                  why: [c.rows.length > 1 ? `With ${c.rows.filter((r) => r.id !== row.id).map(no).join(" and ")}, adds up to the difference. Check it was on this account.` : "Adds up to the difference. Check it was on this account."],
                }))
              : c.kind === "wrong-account"
                ? [{ row: c.row, score: 60, why: [`Filed on ${c.other}. Check it was not this account.`] }]
                : c.kind === "fee-inside"
                  ? c.rows.map((row) => ({ row, score: 85, why: ["The machine's fee is inside this withdrawal's figure. Edit it: the cash in Amount and the rest in Fee."] }))
                  : c.kind === "ahead"
                    ? c.rows.map((row) => ({ row, score: 70, why: ["Dated after today. If it has already happened, edit its date."] }))
                    : [],
      )
      .filter((c) => !seen.has(c.row.id) && Boolean(seen.add(c.row.id)));
    /*
     * And each one with a single edit, worked out to the centavo, as a card
     * to press: the statement's figure, the fee out of a withdrawal, an
     * estimate lowered, a row moved here. Nothing changes until it is
     * pressed, and every one can be put back (owner, 9 November 2026). A row
     * with one is not listed again to open and check by hand.
     */
    const fixes = [...result.found, ...result.possible].flatMap((c) => {
      const one = fixForClue(c, account);
      return one ? [{ rows: [{ before: one.before, after: one.after }], note: one.why }] : feeFixes(c, account).length > 0 ? [{ rows: feeFixes(c, account), note: "The cash in Amount and the machine's fee in Fee: the account moves the same, and Cash gets only the cash." }] : [];
    });
    const withFix = new Set(fixes.flatMap((f) => f.rows.map((r) => r.before.id)));
    const byHand = toCheck.filter((c) => !withFix.has(c.row.id));
    if (byHand.length > 0) say({ kind: "found", action: "edit", candidates: byHand, done: [] });
    const fixed = new Set<string>();
    for (const f of fixes) {
      const fresh = f.rows.filter((r) => !fixed.has(r.before.id));
      if (fresh.length === 0) continue;
      for (const r of fresh) fixed.add(r.before.id);
      say({ kind: "change", plan: { rows: fresh, refused: [] }, state: "open", title: `Edit ${numbersInWords(fresh.map((r) => r.before))}`, note: f.note });
    }
  };

  /** Ask a question about the figures. */
  /**
   * Ask the model, always first.
   *
   * The owner, 28 September 2026, after a budget answered on the device:
   * "this is not what I want I want ai first not system always ai". So the
   * device does the arithmetic and the model gives the answer: `worked` is
   * what the app worked out for this question (a budget, a sum, whether
   * something is affordable), sent above everything else as figures the
   * model must build on, and `fallback` is said only when no model answers.
   */
  /**
   * The charts for what was asked: a budget, a balance or a debt when the
   * hint names one (`chartAsk.ts`), else money in or out over the window,
   * both directions as two charts when both were asked for (rule D3: one
   * chart is one direction). Every figure is added up here.
   */
  const chartsFor = (asked: string, hint: ChartHint | null, pair: ComparedPeriods | null): Chart[] => {
    /*
     * "My bad spending": the kinds marked Discretionary, drawn as Wants with
     * the kinds named under it (owner, 9 November 2026: it drew every peso).
     */
    const marked = measureOf(hint) ? null : asKinds(asked, reference.spendingTypes);
    if (marked && marked.kinds.length === 0) return [];
    if (marked) {
      return chartsFor(marked.text, hint, pair).map((c) => {
        const cut = c.title.indexOf(" by ");
        return {
          ...c,
          title: cut > 0 && marked.kinds.some((k) => c.title.startsWith(k)) ? `${marked.label}${c.title.slice(cut)}` : c.title,
          scope: kindsNote(marked.label, marked.kinds, marked.unmarked),
          asked: asked,
        };
      });
    }
    if (measureOf(hint) === "upcoming") {
      const drawn = buildUpcomingChart(upcomingNow(), /\b(?:pie|donut|doughnut|circle)\b/i.test(asked));
      return drawn ? [{ ...drawn, asked: "spending still to come" }] : [];
    }
    if (measureOf(hint)) {
      const ym = monthAsked(asked, asOf);
      const allocationMonth = measureOf(hint) === "allocation" ? monthAllocations(reference.allocations, reportRows, ym, asOf) : null;
      const drawn = buildMeasureChart(asked, hint, {
        transactions,
        budgets,
        reference,
        debts,
        asOf,
        stopped: settings.stopped ?? [],
        // Plans due in a month are spent in it: a forecast counts them (`buildForecastChart`).
        plansIn: (y: number, m: number) => plannedIn(plansAsNow(settings.plans ?? [], transactions).map((p) => viewOf(p, { transactions, accounts: settings.accounts, asOf })), y, m),
        ...(allocationMonth ? { allocations: { month: allocationMonth, named: linesNamed(asked, allocationMonth.lines.map((l) => l.line)).map((l) => l.id) } } : {}),
        ...(measureOf(hint) === "safe"
          ? { safe: monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf }).safe }
          : {}),
      });
      return drawn ? [{ ...drawn, asked }] : [];
    }
    const said = inWords(asked, hint);
    const both = wantsBothDirections(said);
    const income = buildChart(said, reportRows, asOf, both ? "revenue" : undefined, pair);
    const spending = both ? buildChart(said, reportRows, asOf, "spending", pair) : null;
    // Each keeps the question it was drawn from, for "bars" or "pie" said next (`redrawAsked`).
    return [spending, income].filter((c): c is Chart => c !== null).map((c) => ({ ...c, asked: said }));
  };

  /**
   * The questions in the other sentences of a long message, each worked out
   * here, so the answer has the app's figures for every part and not only
   * for the chart. "How is November going against the same days of
   * October", "how does today compare to a usual day", "list every bill and
   * plan still coming" and "will December be short" were answered from the
   * model's own sums, two of them wrong, beside a chart of something else
   * (10 November 2026; `chartParts.ts`).
   */
  const partsWorked = (sentences: readonly string[]): string => {
    const out: string[] = [];
    for (const s of sentences) {
      const found: string[] = [];
      const pair = comparedPeriods(s, asOf);
      if (pair) found.push(comparisonWorked(s, reportRows, pair));
      if (/\btoday\b/i.test(s) && /\b(?:usual|normal|average|typical|ordinary)\b/i.test(s)) {
        // Like with like: the usual day leaves bills and subscriptions out (`recentPace`), so today does too.
        const spent = reportRows
          .filter((t) => t.date === asOf && t.type === "Spending" && t.category !== "Bills" && t.category !== "Subscriptions")
          .reduce((x, t) => x + Math.max(0, costOf(t)), 0);
        const pace = recentPace(reportRows, asOf);
        found.push(
          `Spent today, ${formatMedium(asOf)}, bills and subscriptions apart: ${formatMoney(spent)}. A usual day over the last 30 days: about ${formatMoney(pace)}. Today is ${spent === pace ? "the same as a usual day" : `${formatMoney(Math.abs(spent - pace))} ${spent > pace ? "above" : "below"} a usual day`}, and it is not over.`,
        );
      }
      if (asksUpcoming(s) || /\b(?:bills?|plans?)\b[^.?!]*\b(?:still|coming|left|due|between now)\b/i.test(s)) {
        const next = nextOf(asOf);
        const usual = forecastFor(next.year, next.month);
        found.push(upcomingWords(upcomingNow(), asOf, usual ? { name: `${MONTH_NAMES[next.month - 1] ?? ""} ${next.year}`, total: usual.spending + usual.billsSubs } : null));
        /*
         * "Between now and the end of December": the later months' bills too,
         * each on its own day in its month. Only November's were listed
         * (10 November 2026).
         */
        const until = new RegExp(`\\b(?:end\\s+of|until|till|through|thru|by|before|to)\\s+(?:the\\s+end\\s+of\\s+)?(${MONTH_NAMES.join("|")})\\b`, "i").exec(s)?.[1];
        if (until) {
          const target = MONTH_NAMES.findIndex((m) => m.toLowerCase() === until.toLowerCase()) + 1;
          const y0 = Number(asOf.slice(0, 4));
          const now0 = Number(asOf.slice(5, 7));
          const last = (target >= now0 ? y0 : y0 + 1) * 12 + target - 1;
          for (let k = y0 * 12 + now0; k <= last && k < y0 * 12 + now0 + 12; k += 1) {
            const yy = Math.floor(k / 12);
            const mm = (k % 12) + 1;
            const ym = `${yy}-${String(mm).padStart(2, "0")}`;
            const due = monthBills(reportRows, reference, yy, mm, asOf)
              .bills.filter((b) => b.state !== "paid" && !(settings.stopped ?? []).some((x) => x.name === b.item))
              .map((b) => ({ item: b.item, amount: b.amount, on: b.dueOn && b.dueOn.slice(0, 7) < ym ? `${ym}-${b.dueOn.slice(8, 10)}` : (b.dueOn ?? "") }));
            if (due.length > 0) found.push(`Bills and subscriptions due in ${MONTH_NAMES[mm - 1] ?? ""} ${yy}, ${formatMoney(due.reduce((x, b) => x + b.amount, 0))}: ${due.map((b) => `${b.item} ${formatMoney(b.amount)}${b.on ? `, ${formatMedium(b.on)}` : ""}`).join("; ")}.`);
          }
        }
      }
      const ahead = forecastMeant(s, sentences, asOf);
      if (ahead) {
        const c = chartsFor(ahead, { money: "forecast" }, null);
        if (c.length > 0) found.push(chartsWorked(c, chartAsText));
      }
      if (found.length > 0) out.push(`For "${s}":\n${found.join("\n")}`);
    }
    return out.length > 0 ? `Worked out by the app for the other questions in the message, each in turn. Answer every one with these figures:\n\n${out.join("\n\n")}` : "";
  };

  /**
   * The charts a long message asks for, each from its own sentence
   * (`chartParts.ts`), never one with a single bar. Empty for a message of
   * one sentence, which is read whole as before.
   */
  const sentenceCharts = (text: string): Chart[] => {
    const sentences = sentencesOf(text);
    if (sentences.length < 2) return [];
    return sentences.filter(asksChartIn).flatMap((s) => {
      const meant = forecastMeant(s, sentences, asOf) ?? s;
      const h = localHint(meant, reference.credits ?? []);
      return chartsFor(meant, h, measureOf(h) ? null : comparedPeriods(meant, asOf)).flatMap((c) => {
        if (!oneBar(c)) return [c];
        return c.by === "item" ? [] : chartsFor(`${c.asked ?? meant} by item`, null, null).filter((x) => !oneBar(x));
      });
    });
  };

  /**
   * Spending still to come, from the screens' own figures: open plans, bills
   * and subscriptions not paid this month, what allocations still hold, and
   * debt payments due (`upcoming.ts`).
   */
  const upcomingNow = () => {
    const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
    const views = plansAsNow(settings.plans ?? [], transactions).map((p) => viewOf(p, { transactions, accounts: settings.accounts, asOf }));
    return upcomingOf({ views, bills: brief.bills, allocations: brief.safe?.allocations ?? monthAllocations(reference.allocations, reportRows, asOf.slice(0, 7), asOf), debts: brief.debts });
  };

  /** Why nothing was drawn, said for what was asked: a forecast, an allocation and safe to spend each have their own reason. */
  const emptyChartWords = (asked: string): string => {
    const marked = asKinds(asked, reference.spendingTypes);
    if (marked && marked.kinds.length === 0) return `None of your kinds of spending is marked ${marked.label === "Wants" ? "Discretionary" : "Essential"} yet, so there is nothing to count as ${marked.label.toLowerCase()}. Mark each kind in Settings, Categories, and this draws them.`;
    const measure = measureOf(localHint(asked, reference.credits ?? []));
    if (measure === "forecast") return forecastEmptyWords(asked, asOf);
    if (measure === "allocation") return `There are no allocations for ${monthWords(monthAsked(asked, asOf))} to draw. Add one on Budget, under Allocations, or say "allocate 300 a week for gas".`;
    if (measure === "safe") return "The spending wallets hold nothing now, so there is no safe to spend to draw.";
    if (measure === "upcoming") return 'Nothing is still to come: no open plans, no bills left this month, and no allocations holding money. Say "plan tuition 9000 by December 15" to add one.';
    /*
     * Which days, and which wallet, so "chart it" after "my gcash spending
     * this month" does not answer "nothing in that period" with no period
     * named (10 November 2026 sweep).
     */
    const w = windowOf(asked, asOf);
    const wallet = [...reference.wallets, ...reference.savings].find((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(asked));
    const money = /\b(?:income|revenue|earn\w*|received)\b/i.test(asked) ? "came in" : "was spent";
    const when = /^(?:today|yesterday|this |last |the last )/i.test(w.name) ? w.name : `in ${w.name}`;
    return `Nothing ${money}${wallet ? ` ${money === "came in" ? "to" : "from"} ${wallet}` : ""} ${when}, so there is nothing to draw. Try a wider window, like "last 30 days" or "this year".`;
  };

  /** The same chart, the same shape and the same figures, among the last few things said. */
  const drawnAlready = (chart: Chart): boolean =>
    turns
      .slice(-8)
      .filter(isChart)
      .some((t) => t.chart.title === chart.title && t.chart.kind === chart.kind && t.chart.total === chart.total && (t.chart.against?.total ?? null) === (chart.against?.total ?? null));
  /** Where a chart asked for again already is, what it shows, and the other ways to see it. */
  const alreadyDrawnWords = (charts: readonly Chart[]): string => {
    const names = charts.map((c) => `"${c.title}"`);
    const said = charts.map((c) => (chartReading(c).split(/(?<=\.)\s+/)[0] ?? "").trim()).filter(Boolean);
    const other = charts.every((c) => c.kind === "pie") ? '"bars" or "trend"' : charts.every((c) => c.kind === "line") ? '"bars" or "pie"' : '"pie" or "trend"';
    return `${names.length === 1 ? `${names[0]} is` : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} are`} drawn just above, with the same figures, so ${names.length === 1 ? "it is" : "they are"} not drawn again. ${said.join(" ")} To see it another way, say ${other}, or name a period or a kind, like "by month this year" or "food only".`;
  };

  /** A chart said in the conversation, and kept in the record with its figures. */
  const drawChart = (chart: Chart): void => {
    lastDrawnAt.current = Date.now();
    say({ kind: "chart", chart });
    log(aiEvent("answered", "add", { text: `Drew ${chart.title}. ${chartInWords(chart)}`, entry: chart.title }));
  };

  const askQuestion = async (
    question: string,
    echo = true,
    worked: { readonly text: string; readonly fallback?: string } | null = null,
    /**
     * Charts drawn for this question, above the answer. The owner, 4 October
     * 2026: "if the result need to show charts or pie or tend etc show
     * them". The model is handed their figures (`chartsWorked`), so the
     * words and the picture are the same answer.
     */
    drawn: readonly Chart[] = [],
    /** Given the model's answer once it is said: "make up a budget and chart it" draws the answer's own figures (`answerChart.ts`). */
    after?: (answer: string) => void,
  ): Promise<void> => {
    if (echo) say({ kind: "you", text: question });
    for (const chart of drawn) drawChart(chart);
    /*
     * "Can you explain that?" straight after a chart is about that chart.
     * The model is sent the conversation as words, and a chart is not words:
     * after a trend of Maya's spending in September it explained all of
     * September instead, PHP 24,502.71 against the chart's PHP 9,689.65
     * (3 October 2026).
     */
    const chartJustShown = drawn.length === 0 && !worked ? [...turns.slice(-3)].reverse().find(isChart)?.chart : undefined;
    if (chartJustShown && question.split(/\s+/).length <= 15 && /\b(?:that|this|it|these|those|the (?:chart|graph|trend|pie|bars?|line)|explain|why|what does|what do you (?:think|see)|meaning|mean|summari[sz]e|tell me more|ano ibig)\b/i.test(question)) {
      worked = {
        text: `The chart just shown, which "that", "this" and "it" in the message mean. Answer about it and its figures, not the whole month:\n${chartsWorked([chartJustShown], chartAsText)}`,
        fallback: chartReading(chartJustShown),
      };
    }
    if (drawn.length > 0) {
      const shown = chartsWorked(drawn, chartAsText);
      worked = {
        text: worked ? `${worked.text}\n\n${shown}` : shown,
        fallback: worked?.fallback ?? drawn.map(chartReading).filter(Boolean).join(" "),
      };
    }
    /*
     * "But why you suggested it?" is about the answer before, and that
     * answer was wrong: a PHP 95.00 meal "within" PHP 80.64 a day. The reply
     * explained how PHP 80.64 was worked out, as if the meal had fitted
     * (7 October 2026). The answer is checked first and what the app found
     * goes on top, so the reply starts by owning the mistake (`dayFit.ts`).
     */
    if (challengesAnswer(question)) {
      // The last few answers, newest first: the one questioned may be two back (`challengedAnswer`).
      const before = [...turns].reverse().filter((t): t is Said => t.kind === "assistant" && "text" in t).map((t) => t.text);
      const safe = before.length > 0 ? monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf }).safe : null;
      const checked = challengedAnswer(question, before, safe ? { today: safe.perDay, after: safe.perDayAfter } : null, formatMoney);
      if (checked) {
        worked = worked
          ? { text: `${checked.text}\n\n${worked.text}`, ...(checked.fallback || worked.fallback ? { fallback: [checked.fallback, worked.fallback].filter(Boolean).join("\n\n") } : {}) }
          : checked;
      }
    }
    const asked = generation.current;
    const control = new AbortController();
    stopper.current = control;
    /*
     * One minute at most. Three tries of 25 seconds each meant a question
     * could sit on "Reading your ledger" for well over a minute, long enough
     * to look stuck and be sent again (27 October 2026). Past this it is
     * called off and said so, with Try again under it.
     */
    let tookTooLong = false;
    // A minute on screen: time with the app put away does not count (`onScreen.ts`).
    const deadline = onScreenTimeout(CHAT_DEADLINE_MS, () => {
      tookTooLong = true;
      control.abort();
    });

    // The newest turns whole, so a follow-up is sent what it follows (domain/memory.ts).
    /*
     * The cards and charts in the conversation, one line each, beside what
     * was said: "wrong again, fix it" after a budget card was answered "I
     * cannot see the card" (13 October 2026), because only spoken turns went.
     */
    const history = chatHistory(
      turns.flatMap((t): { role: "you" | "assistant"; text: string }[] => {
        // A failed answer says nothing about the question, so the model is not shown it.
        if (isSaid(t)) return t.retry ? [] : [{ role: t.kind, text: t.text }];
        if (isChart(t)) return [{ role: "assistant", text: `(Chart drawn: ${t.chart.title}. ${chartInWords(t.chart)})` }];
        const state = (t as { state?: string }).state;
        const words = state ? cardWords(t, state as StoredCard["state"]) : "";
        return words ? [{ role: "assistant", text: `(Card on screen, ${state}: ${words})` }] : [];
      }),
    );
    /*
     * A budget recommended a few messages ago stays in front of the model,
     * so "why 14K" is answered from how 14K was worked out. On 28 September
     * it was answered "I do not have the figures for October".
     */
    const advised = lastAdvice.current;
    const standing =
      // Only for a question about that budget ("why 14K", "is that too much"): an unrelated question was handed it as its own figures (A7).
      !worked && advised && turns.slice(-12).some((t) => t.kind === "you" && t.text === advised.asked) &&
      (asksBudgetAdvice(question) || /\b(?:budget|why|how come|too much|too little|too high|too low|enough|recommend\w*|suggest\w*|explain)\b/i.test(question) && question.trim().split(/\s+/).length <= 12)
        ? `The budget recommended earlier in this conversation, as the app worked it out:\n${advised.text}`
        : "";
    // A pasted list of questions: every line answered, in order (`questionList.ts`).
    const listed = questionLines(question);
    const figures = [listed.length > 0 ? listWorked(listed) : "", worked?.text ?? standing].filter(Boolean).join("\n\n");
    const earlier = earlierSessions(savedChat.current, [...history.map((h) => h.text.replace(/\.\.\.$/, "")), question]);

    // The part of a chart they tapped, when the question points at it (domain/chartPick.ts).
    const picked = asksAboutPick(question) ? currentPick() : null;
    // What the owner has open, so "what do you think" is about that screen (domain/screenContext.ts).
    const heldKey = `held-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const answer = await during(
      // The model has the question and the app's figures, and is writing.
      "Thinking",
      () =>
        ai.ask("chat", {
          question,
          history,
          earlier,
          // The owner's words and the device's own answers: a model's earlier figure is not a source (useAi.ts).
          trusted: [
            question,
            ...turns.filter(isSaid).filter((t) => t.kind === "you" || t.from === "this device").map((t) => t.text),
            /*
             * The cards are the app's own working too: PHP 100,045.74 short,
             * from a Planner card, was flagged as "not figures this app worked
             * out" under the model's answer (27 October 2026).
             */
            ...turns.flatMap((t) => {
              if (isSaid(t) || isChart(t)) return [];
              const state = (t as { state?: string }).state;
              return state ? [cardWords(t, state as StoredCard["state"])] : [];
            }),
            /*
             * The charts drawn in this conversation are the app's figures:
             * The total spent since the records began, from the yearly
             * chart above, was flagged as "not a figure this app worked out"
             * under the next answer (10 November 2026). A chart drawn from an
             * answer's own figures is the model's, and is not a source.
             */
            ...turns.filter(isChart).filter((t) => !t.chart.fromAnswer).map((t) => chartInWords(t.chart)),
          ].join("\n"),
          /*
           * Only when the question points at it.
           *
           * The block tells the model to answer about the screen, so sending
           * it with every question made every answer about the screen: "how
           * much did I spend today" came back describing the empty amount
           * field on the Add form.
           */
          screen: [aboutTheScreen(question) ? screenText(currentScreen()) : "", picked ? pickText(picked) : ""].filter(Boolean).join("\n\n"),
          ...(figures ? { worked: figures } : {}),
          /*
           * A Plan or Entry line that makes no card is not shown: under an
           * `aiFirst` answer the card is the app's, and elsewhere a line with
           * no price, or for a thing nobody said ("Plan: New phone, PHP 0.00"
           * under a question about an iPhone, 27 October 2026), is noise.
           */
          tidy: (text: string) => {
            const lines = linesOff.current ? /^\s*(?:[-*]\s*)?\**(?:plan|entry)\**\s*:.*$/gim : planLineIn(text) && !planFromAnswer(text, question) ? /^\s*(?:[-*]\s*)?\**plan\**\s*:.*$/gim : null;
            // "I have updated your plans": nothing is, until a card is pressed (`questionList.ts`).
            return withoutDoneClaims(lines ? text.replace(lines, "").replace(/\n{3,}/g, "\n\n").trim() : text);
          },
          // What it must not forget: what they told it, and this conversation in outline (domain/memory.ts).
          pinned: keepInMind(savedChat.current, turns.filter(isSaid).map((t) => ({ role: t.kind, text: t.text })).concat([{ role: "you" as const, text: question }]), asOf, transactions),
          signal: control.signal,
          // Figures asked to be made up are not flagged as untraced (`useAi.ts`).
          ...(asksInvented(question) ? { madeUp: true } : {}),
          // The check on a line of its own under the answer, not a paragraph in it.
          checkApart: true,
          /*
           * A second look, said under the first when it holds fewer figures
           * the app cannot trace (`useAi.ts`). Only while nothing else has
           * been asked: a late answer is never said under the next question.
           */
          /*
           * A second look, put in the first answer's place when it holds
           * fewer figures the app cannot trace (`useAi.ts`): one answer, not
           * two, and only the final one written to the record.
           */
          onRevised: (revised) => {
            if (!revised) {
              settleHeld(heldKey, null);
              return;
            }
            const text = withoutFalseDenial(revised.text);
            const by = modelLabel(revised.model ?? "") || "the provider";
            // The model's name only: the check line under the answer says what was checked.
            settleHeld(heldKey, { text, from: by, checked: revised.checked });
            log(aiEvent("answered", "add", { text: `Second look: ${text}`, model: by }));
          },
        }),
      // True by construction: it only shows while the same call is still running.
      "Still thinking",
    ).finally(() => deadline());
    if (stopper.current === control) stopper.current = null;
    // Asked of a model that is on, and none answered: Try again goes under what is said instead.
    const failed = answer.source !== "model" && settings.ai.enabled && settings.ai.features.chat !== false && !/^Not signed in/i.test(answer.reason ?? "");
    const why = tookTooLong ? `no answer came within ${CHAT_DEADLINE_MS / 1000} seconds` : (answer.reason ?? "no model answered");
    // Stopped, or the view cleared, while it was on its way: it is not said.
    if (generation.current !== asked) {
      log(aiEvent("answered", "add", { text: `Not shown, stopped before it arrived: ${answer.text.slice(0, 160)}`, model: "this device" }));
      return;
    }

    /**
     * A failed answer says so, and says why underneath.
     *
     * The text is `MODEL_DOWN` when no model answered, and the reason (busy,
     * unreachable, too slow) goes on the line that would otherwise name the
     * model, which is the line read to see who answered.
     */
    const model =
      answer.source === "model" ? modelLabel(answer.model ?? "") || "the provider" : "this device";
    /*
     * No model answered: the app's own working is the answer, and the line
     * under it says why the model is not the one answering.
     */
    const fallback = worked?.fallback ?? (picked ? pickAnswer(picked) : undefined);
    if (answer.source !== "model" && fallback) {
      say({ kind: "assistant", text: fallback, from: `this device, because ${why.replace(/\.$/, "").replace(/^([A-Z])(?![A-Z])/, (c) => c.toLowerCase())}`, ...(failed ? { retry: question } : {}) });
      log(aiEvent("answered", "add", { text: fallback, model: "this device" }));
      return;
    }
    const from = answer.source === "model" ? model : tookTooLong ? `No answer came within ${CHAT_DEADLINE_MS / 1000} seconds.` : (answer.reason ?? model);
    /*
     * A budget the answer proposes, ended with its "set November spending
     * to ..." line, becomes the card under it. The line was printed for the
     * owner to type, under "Pressing the card below will update your
     * November budget", with no card below (18 November 2026).
     */
    const proposedLine = answer.source === "model" ? budgetLineIn(answer.text) : null;
    const answerText = answer.source === "model" ? withoutFalseDenial(proposedLine ? proposedLine.rest : answer.text) : tookTooLong ? `${NOT_ANSWERED} the AI took too long. Your question is kept; press Try again.` : answer.text;
    /*
     * An answer with nothing left to read, empty or only a Plan line, is no
     * answer: the app's own working is said instead, as when no model
     * answers. Any model, however small, then leaves a reply worth reading.
     */
    if (answer.source === "model" && !answerText.trim()) {
      const own = worked?.fallback;
      say({ kind: "assistant", text: own ?? `${NOT_ANSWERED} the AI sent an empty answer. Your question is kept; press Try again.`, from: own ? "this device, because the AI sent an empty answer" : model, ...(own ? {} : { retry: question }) });
      log(aiEvent("answered", "add", { text: own ?? "Empty answer", model: "this device" }));
      return;
    }
    // The app's working beside a model's answer built on it, to open when the figures matter.
    const working = answer.source === "model" && worked?.fallback && worked.fallback.trim() !== answerText.trim() ? worked.fallback : undefined;
    // A second look on its way: the answer is held from the record until it settles (`settleHeld`).
    const holding = answer.source === "model" && answer.revising === true;
    // Held: nothing shown but the check running, until the final answer is known (`settleHeld`).
    say({ kind: "assistant", text: holding ? "" : answerText, from, ...(failed ? { retry: question } : {}), ...(working ? { working } : {}), ...(holding ? { held: heldKey } : {}), ...(answer.checked && !holding ? { checked: answer.checked } : {}) });
    if (answer.source === "model" && after) after(answerText);
    if (holding) {
      const early = heldAnswers.current.get(heldKey);
      heldAnswers.current.set(heldKey, { text: answerText, from, checked: answer.checked, working });
      if (early && early.settled !== undefined) settleHeld(heldKey, early.settled);
      // Never held for long: past the wait the first answer is said as it is, its check with it.
      else setTimeout(() => settleHeld(heldKey, null), SECOND_LOOK_WAIT_MS);
    }
    log(aiEvent("answered", "add", { text: answerText, model }));
    /*
     * An entry the answer worked out, offered as a card at once.
     *
     * 27 September 2026: the model found ₱6.25 of interest on Maya Bank and
     * answered "I cannot add it from here; press the Add entry button", and
     * "add it" then found nothing. It now ends such an answer with an
     * "Entry:" line (ai.ts), read here by the same rules as a typed one.
     */
    /*
     * Never from a plan. "I will be spending 1000 cash" was answered with an
     * Entry line and a PHP 1,000.00 card for money not yet spent (4 October
     * 2026). It is a decision; it becomes an entry when the money moves.
     */
    if (proposedLine && sink.canBudget) {
      const limitedNow = Object.keys(budgets[asOf.slice(0, 4)]?.categories ?? {});
      const said = readBudgetAsk(proposedLine.line, reference, asOf, limitedNow);
      /*
       * "set December to (a figure) total" keeps the month's bills inside
       * the total, as typed totals do: the card made the whole figure
       * spending and PHP 0.00 of bills, from an answer that had split it
       * into spending and bills (owner, 19 November 2026).
       */
      const read =
        said && said.kind === "tracks" && said.total !== undefined && said.billsSubs === undefined && said.billsHint === undefined
          ? { ...said, billsHint: forecastFor(said.year, said.month)?.billsSubs ?? latestBills(said.year, said.month) }
          : said;
      if (read) {
        const held = heldToMoney(read);
        const plan = planBudget(held.ask, budgets, asOf, new Date().toISOString());
        // The same change already on an open card is not offered twice (owner, 30 November 2026: two cards for one ask).
        const shownAlready = turns.some((t) => t.kind === "budget" && t.state === "open" && t.plan.words === plan.words);
        if (shownAlready) {
          // Nothing more to say: the card above is this change.
        } else if (!plan.outcome.refused && plan.outcome.written.length > 0) {
          say({ kind: "budget", plan, state: "open", ask: held.ask, ...(held.note ? { note: held.note } : {}) });
          log(aiEvent("proposed", "add", { entry: plan.words, text: proposedLine.line }));
        } else if (plan.outcome.written.length === 0 && !plan.outcome.refused) {
          say({ kind: "assistant", text: "That budget is already set: nothing to change.", from: "this device", ephemeral: true });
        }
      }
    }
    if (linesOff.current) return;
    if (answer.source === "model" && !isPlan(question)) await offerFromAnswer(answerText);
    // A plan for today is today's money: a Plan line under it is not offered.
    if (answer.source === "model" && readPlanIntent(question, { reference, transactions, asOf })?.kind !== "today") offerPlanFromAnswer(answerText, question);
  };

  /**
   * The Planner card waiting for a press, when it is the last card in the
   * conversation: what a reply after it is about. A card further up, under
   * an entry card or a chart since, is not.
   */
  const openPlanCard = (): { index: number; turn: Settling; plan: Plan } | null => {
    for (let i = turns.length - 1; i >= 0 && i >= turns.length - 12; i--) {
      const t = turns[i];
      if (!t || t.kind === "you" || t.kind === "assistant") continue;
      if (isSettling(t) && t.state === "open" && t.planner?.save && t.planner.save.action === "plan.create") return { index: i, turn: t, plan: t.planner.save.plan };
      return null;
    }
    return null;
  };

  /** The plan card at `index`, changed, arriving again at the bottom under what was said, as an entry card does (`reviseCard`). */
  const revisePlanCard = (index: number, turn: Settling, plan: Plan, words: string, said: string): void => {
    const changed: Settling = {
      ...turn,
      words,
      planner: { rows: planRows(plan), save: { plan, action: "plan.create", summary: `Planned "${plan.title}", ${formatMoney(plan.amount)} ${byWhen(plan)}, from the chat.` } },
    };
    recordCard(changed);
    setTurns((prev) => [...prev.filter((_, i) => i !== index), { kind: "you", text: said }, changed]);
  };

  /** What an opinion on a plan is worked from: its month as "how much do I need" reads it, today's money, the savings. */
  const planOpinionFacts = (
    plan: Pick<Plan, "due" | "title"> & { readonly amount: Centavos | null },
    said = "",
    /** Money out in a month the question adds ("if I put [an amount] on Maya Credit"): paid from that month like a plan. */
    extra: readonly { readonly name: string; readonly amount: Centavos; readonly ym: string }[] = [],
  ): PlanOpinionFacts => {
    const brief = monthBrief({ transactions, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
    const savings = reference.savings.reduce((sum, a) => sum + Math.max(0, walletBalance(transactions, a)), 0);
    let month: PlanOpinionFacts["month"] = null;
    let wants: { name: string; usual: Centavos }[] = [];
    const monthEnd = lastOfMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)));
    if (plan.due !== NO_DATE && plan.due > monthEnd) {
      const y = Number(plan.due.slice(0, 4));
      const m = Number(plan.due.slice(5, 7));
      if (y * 12 + m - (Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7))) <= 12) {
        const ym = `${y}-${String(m).padStart(2, "0")}`;
        const others = [
          ...plannedIn((settings.plans ?? []).map((p) => viewOf(p, { transactions, accounts: settings.accounts, asOf })), y, m).filter((o) => !(o.amount === plan.amount && namesIt(o.name, plan.title))),
          ...extra.filter((e) => e.ym === ym).map((e) => ({ name: e.name, amount: e.amount })),
        ];
        const nextUp = nextOf(asOf);
        const readFrom = y * 12 + m > nextUp.year * 12 + nextUp.month ? { readBefore: { year: nextUp.year, month: nextUp.month } } : {};
        const a = budgetAdvice({ transactions: reportRows, year: y, month: m, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes, planned: others, ...readFrom });
        const othersSum = others.reduce((sum, o) => sum + o.amount, 0);
        if (a.typicalIncome > 0) month = { name: a.name, usual: a.total + a.debtDue - othersSum, others: othersSum, income: a.typicalIncome };
        // The owner's wants in that usual month, largest first: what a cut comes from, never a need.
        wants = a.items.filter((l) => (a.wants ?? []).includes(l.name)).map((l) => ({ name: l.name, usual: l.amount })).sort((x, z) => z.usual - x.usual);
      }
    }
    /*
     * What the question set as given, worked out here so the answer starts
     * from it (owner's hard question, 10 November 2026): a bill it names
     * already held back, an allocation it names already set aside, the
     * savings left out when it says so, and a cut when it asks for one.
     */
    const conditions: string[] = [];
    if (said) {
      const bill = billNamed(said, [...reference.bills, ...reference.subscriptions]);
      const status = bill ? brief.bills.bills.find((b) => b.item === bill) : undefined;
      if (bill && status) {
        conditions.push(
          status.state === "paid"
            ? `${bill} is paid already this month${status.paidOn ? `, on ${formatMedium(status.paidOn)}` : ""}: nothing more is due for it.`
            : `${bill}, ${formatMoney(status.amount)}${status.dueOn ? `, due ${formatMedium(status.dueOn)}` : ""}, is already held back in safe to spend, so paying it changes nothing here.`,
        );
      }
      for (const s of brief.safe?.allocations?.lines ?? []) {
        if (s.twinOf || !linesNamed(said, [s.line]).length) continue;
        const each = s.line.each ?? 0;
        const more = each > 0 ? Math.floor(Math.max(0, s.left) / each) : 0;
        conditions.push(
          `The ${s.name} allocation has ${formatMoney(Math.max(0, s.left))} left this month and is already set aside${each > 0 ? `: at ${formatMoney(each)} a time that is ${more} more` : ""}, so it does not come out of this.${month ? ` ${month.name}'s is in its usual month.` : ""}`,
        );
      }
    }
    // What carries over is this month's money only: next month's usual month already pays its own first days (2 December 2026).
    const free = brief.safe ? Math.max(0, brief.safe.free + brief.safe.reservedAhead) : null;
    return {
      asOf,
      month,
      freeNow: brief.safe?.free ?? null,
      lastsUntil: brief.safe?.lastsUntil ?? null,
      savings,
      carry: free,
      ...(said && /\b(?:without|not|never|no)\s+(?:touching|using|touch|use|tapping|dipping\s+into)\b[^.?!]{0,40}\bsavings?\b|\b(?:keep|leave)\s+(?:my\s+)?savings?\b|\bdon'?t\s+(?:touch|use)\s+(?:my\s+)?savings?\b/i.test(said) ? { keepSavings: true } : {}),
      ...(conditions.length > 0 ? { conditions } : {}),
      ...(wants.length > 0 ? { wants } : {}),
      ...(said && /\b(?:cut|trim|reduce|lessen|less\s+on|bawasan|tipid)\b/i.test(said) ? { askedCut: true } : {}),
    };
  };

  /**
   * How the message was read, said first, so a misreading is caught at once:
   * a question or a plan to add, the month and where it came from, the price
   * and whether it was a guess, need or want. The owner had to say "I am
   * asking a question" when it was read as adding (27 October 2026); the
   * reasoning references call it stating the assumptions.
   */
  const readAsWords = (input: Pick<PlanInput, "title" | "amount" | "due" | "dueKind" | "need">, said: string, guessed = false): string => {
    const when = input.due === NO_DATE ? "no date yet" : whenOf({ due: input.due, dueKind: input.dueKind }).replace(/^S/, "s");
    const from = /\bnext\s+month\b/i.test(said) ? ' (from "next month")' : /\bnext\s+year\b/i.test(said) ? ' (from "next year")' : /\bnext\s+week\b/i.test(said) ? ' (from "next week")' : "";
    const price = input.amount === null ? "no price yet" : `${formatMoney(input.amount)}${guessed ? ", your estimate" : ""}`;
    return `How I read it: a question, not a plan to add yet. ${input.title}, ${when}${from}, ${price}, ${input.need ? "read as a need" : "a want"}.`;
  };

  /** A new plan's card rows, the same on every route that offers one. */
  const planRows = (plan: Plan): { label: string; value: string }[] =>
    // A plan to pay a debt says which line, and is not spending (P12).
    paysDebt(plan)
      ? [
          { label: "What", value: plan.title },
          { label: "Amount", value: formatMoney(plan.amount) },
          { label: "Paid to", value: debts.find((d) => d.id === plan.debtId)?.name ?? "A debt" },
          ...(plan.wallet ? [{ label: "From", value: plan.wallet }] : []),
          { label: "Pay by", value: whenOf(plan) },
          { label: "Safe to spend", value: countedWords(plan) },
        ]
      : // A plan to save says where the money goes, and is not spending (P11).
    isSave(plan)
      ? [
          { label: "What", value: plan.title },
          { label: "Amount", value: formatMoney(plan.amount) },
          { label: "Into", value: plan.into ?? "" },
          ...(plan.wallet ? [{ label: "From", value: plan.wallet }] : []),
          { label: "Move by", value: whenOf(plan) },
          { label: "Safe to spend", value: countedWords(plan) },
        ]
      : [
          { label: "What", value: plan.title },
          { label: "Amount", value: formatMoney(plan.amount) },
          { label: "Pay by", value: whenOf(plan) },
          ...(plan.item ? [{ label: "Kind", value: plan.item }] : []),
          ...(plan.wallet ? [{ label: "From", value: plan.wallet }] : []),
          { label: "Safe to spend", value: countedWords(plan) },
        ];

  /** A Planner card for a new plan (docs/16-PLANNER.md, P4.23). Nothing is saved until it is pressed. */
  const offerPlan = (plan: Plan, words: string): void => {
    lastWish.current = { input: plan, at: Date.now() };
    say({
      kind: "settle",
      debtId: "",
      words,
      action: "Add to the planner",
      state: "open",
      planner: { rows: planRows(plan), save: { plan, action: "plan.create", summary: `Planned "${plan.title}", ${formatMoney(plan.amount)} ${byWhen(plan)}, from the chat.` } },
    });
    log(aiEvent("proposed", "budget", { entry: `Plan ${plan.title}, ${formatMoney(plan.amount)}`, text: words }));
  };

  /**
   * A plan on the Planner already, moved to the time said: a card to press,
   * the Planner's own Move. Nothing changes until it is pressed.
   */
  const offerMove = (p: Plan, to: { readonly due: IsoDate; readonly kind: DueKind }, words: string): void => {
    const next = movePlan(p, to.due, asOf, to.kind);
    // "Sometime in March", "No date yet" mid-sentence; never "november".
    const lower = (w: string): string => w.replace(/^(Sometime|No date)\b/, (m) => m.toLowerCase());
    planFocus.current = { id: p.id, at: Date.now() };
    say({
      kind: "settle",
      debtId: "",
      words,
      action: "Move it",
      state: "open",
      planner: {
        rows: [
          { label: "Pay by, now", value: whenOf(p) },
          { label: "New", value: whenOf(next) },
        ],
        save: { plan: next, action: "plan.move", summary: `Moved "${p.title}" from ${lower(whenOf(p))} to ${lower(whenOf(next))}, from the chat.`, before: p },
      },
    });
    log(aiEvent("proposed", "budget", { entry: `Move ${p.title} to ${whenOf(next)}`, text: words }));
  };

  /** A plan said again that is on the Planner already: said back, with a Move card when another time was said. */
  const sayPlanned = (p: Plan, to: { readonly due: IsoDate; readonly kind: DueKind } | null, words = alreadyPlannedWords(p, to)): void => {
    planFocus.current = { id: p.id, at: Date.now() };
    if (to) offerMove(p, to, words);
    else say({ kind: "assistant", text: words, from: "this device", go: { screen: "planner", label: "the Planner" } });
  };

  /** The Planner cards waiting on an answer, shown now, in order. */
  const flushPlans = (): void => {
    const waiting = queuedPlans.current;
    queuedPlans.current = [];
    for (const q of waiting) {
      if ("ask" in q) say({ kind: "assistant", text: q.ask, from: "this device", go: { screen: "planner", label: "the Planner" } });
      else if ("move" in q) sayPlanned(q.move, q.to, q.words);
      else offerPlan(q.plan, q.words);
    }
  };

  /**
   * A plan question answered AI first: whichever model is on is handed the
   * app's own answer as its figures and says it in its own words, and the
   * app's words are the answer when no model is on or none answers. A card is
   * the app's, under the answer; never one from a Plan line.
   *
   * The owner, 27 October 2026: "i want ai first always like it should always
   * work to any ai". Handed only the question, a small model named the wrong
   * month ("January 2027" for next month) and wrote "Plan: New phone, PHP
   * 0.00"; another worked its own figures from a card's and had them flagged.
   * Given the working, any model has nothing to work out, so a small one
   * answers as a large one does.
   */
  const aiFirst = async (
    question: string,
    worked: string,
    opts: {
      readonly go?: GoPlace;
      readonly where?: AiWhere;
      readonly cards?: readonly { readonly plan: Plan; readonly words: string }[];
      readonly rules?: string;
      /** Charts drawn above the answer, when a picture shows it better (owner, 9 November 2026). */
      readonly charts?: readonly Chart[];
    } = {},
  ): Promise<void> => {
    const cards = opts.cards ?? [];
    if (ai.disabled) {
      for (const chart of opts.charts ?? []) drawChart(chart);
      say({ kind: "assistant", text: worked, from: "this device", ...(opts.go ? { go: opts.go } : {}) });
      log(aiEvent("answered", opts.where ?? "budget", { text: worked, model: "this device" }));
      for (const c of cards) offerPlan(c.plan, c.words);
      return;
    }
    const rules =
      opts.rules ??
      `The app worked out the answer below from the ledger and the Planner, for this message. Today is ${formatMedium(asOf)}. Answer what they asked first, in your own words and briefly, using only the figures, months and days written below: do no arithmetic of your own, never move a month or a day, and never guess a price. When it opens with How I read it, start with that in a short clause of your own, so a misreading is caught at once. Use its What-ifs where they help the decision, and name the main risk. When no price is known, say what the month can take, and that they can say the price if they want it added. Never write a Plan line or an Entry line: the app shows its own card under your answer when there is one, and nothing is saved until they press it.`;
    queuedPlans.current = [...queuedPlans.current, ...cards];
    linesOff.current = true;
    setBusy(true);
    try {
      await askQuestion(question, false, { text: `${rules}\n\n${worked}`, fallback: worked }, opts.charts ?? []);
    } finally {
      linesOff.current = false;
      setBusy(false);
    }
    flushPlans();
  };

  /**
   * The "Plan:" line of a model's answer, as a Planner card: "Plan: Tuition,
   * PHP 9,000.00, by 2026-11-15". Before it, the model could only tell the
   * owner to type "plan tuition 9000 by nov 15" (27 October 2026).
   */
  /** The owner's last message, for what it was: a what-if is never made into a card. */
  const lastOwnerWords = (): string => ([...turns].reverse().find((t): t is Said => t.kind === "you")?.text ?? "");
  /** The plan an answer's Plan line names, when it is one to offer; null otherwise. */
  const planFromAnswer = (text: string, question = "", nth = 0): PlanInput | null => {
    if (!sink.canPlan || queuedPlans.current.length > 0) return null;
    // A plan card already waiting is the one to act on: the answer's Plan line is not offered again beside it (27 October 2026).
    if (nth === 0 && turns.slice(-12).some((t) => isSettling(t) && t.state === "open" && t.planner?.save?.action === "plan.create")) return null;
    const line = planLinesIn(text)[nth] ?? "";
    if (!line) return null;
    // A what-if gets an answer, never a plan card: "i want a car worth millions ... what will you say?" (owner, 20 December 2026).
    if (isWhatIf(question || lastOwnerWords())) return null;
    const read = readPlanLine(line, { reference, transactions, asOf, accounts: settings.accounts });
    if (!read || read.amount === null) return null;
    /*
     * Something they spoke of: "Plan: iPhone, PHP 100,000.00" under "can I
     * afford a 9k tuition next month?" was a card for a phone nobody asked
     * about (27 October 2026, a small model). The question or their last few
     * messages must name it.
     */
    const spoken = [question, ...[...turns].reverse().filter((t): t is Said => t.kind === "you").slice(0, 6).map((t) => t.text)].join(" ");
    if (!namesIt(spoken, read.title)) return null;
    /*
     * The month they said wins over the model's: "next month" was written
     * "in January 2027" by a small model on 27 October 2026. The question's
     * own day or month, when it says one, is the plan's.
     */
    const said = question ? (whenFor(question, asOf) ?? (aheadMonthIn(question, asOf) ? { due: lastOfMonth(aheadMonthIn(question, asOf)!.year, aheadMonthIn(question, asOf)!.month), kind: "month" as const } : null)) : null;
    const input = said && said.due >= asOf && said.due.slice(0, 7) !== read.due.slice(0, 7) ? { ...read, due: said.due, dueKind: said.kind } : read;
    const plans = plansAsNow(settings.plans ?? [], transactions);
    if (plans.some((p) => p.status === "open" && p.amount === input.amount && namesIt(p.title, input.title))) return null;
    return input;
  };

  const offerPlanFromAnswer = (text: string, question = ""): boolean => {
    /*
     * Every Plan line, up to three: "Plan to buy shoes for 2000 next month"
     * and "Plan to save 1000 into Maya Bank on the 30th" in one message came
     * back as two Plan lines and made one card, named only "a new plan"
     * (owner, 21 December 2026: "it cannot create properly").
     */
    const count = Math.min(3, planLinesIn(text).length);
    let made = 0;
    for (let nth = 0; nth < count; nth++) {
      const input = planFromAnswer(text, question, nth);
      if (!input) continue;
      const plan = makePlan(input, asOf, "ai");
      const which = count > 1 ? ` (${nth + 1} of ${count})` : "";
      offerPlan(plan, `A new plan from the answer above${which}: ${plan.title}. No money moves until you pay.${plan.setAside ? " It is counted in safe to spend in its month, like a bill still to pay." : ""}`);
      made += 1;
    }
    return made > 0;
  };

  /** The "Entry:" line of an answer, as a card. False when there is none, or it reads as nothing. */
  const offerFromAnswer = async (text: string): Promise<boolean> => {
    if (isWhatIf(lastOwnerWords())) return false;
    const line = entryLineIn(text);
    if (!line) return false;
    const read = readEntry(line, transactions, reference, asOf);
    if (read.draft.amount === null || (!read.worthOffering && !read.readsAsDebt)) return false;
    await offer({ draft: read.draft, confidence: "medium", sourceRef: "answer", adjustments: ["Worked out in the answer above."], said: line }, line);
    return true;
  };

  /**
   * Every message gets a reply, even when the code under it fails.
   *
   * 28 September 2026: "what budget do you recommend for October if I only
   * expect 8000 allowance?" threw while its figures were being put together,
   * the promise was dropped, and the box simply came back empty, five times.
   * A fault now says so, in the conversation and in the record, where the
   * Coder view can find it.
   */
  const send = async (typed?: string, as?: Intent): Promise<void> => {
    /*
     * The same words again while the first are still being read: "I recieved
     * (an amount) gcash allowance and (an amount) cash as allowance" was sent twice, 13
     * seconds apart, while the first was read, and made two sets of cards to
     * add (owner's 26 November chat). The first answer is on its way.
     */
    const words = (typed ?? draft).trim().toLowerCase().replace(/\s+/g, " ");
    if (words && files.length === 0 && reading.current.has(words)) {
      if (typed === undefined) setDraft("");
      say({ kind: "assistant", text: "Still reading that one: its cards come as soon as it is read, so it is not sent twice.", from: "this device", ephemeral: true });
      return;
    }
    if (words) reading.current.add(words);
    sending.current += 1;
    setAnswering((n) => n + 1);
    // Counted for the page too: this chat may be thrown away by a screen change while it answers.
    countAnswering(me, 1);
    queuedPlans.current = [];
    try {
      await sendNow(typed, as);
      // A Planner card waiting on an answer that took a route of its own still comes.
      flushPlans();
    } catch (error) {
      queuedPlans.current = [];
      if (stopper.current) stopper.current = null;
      setBusy(false);
      setStage("");
      const what = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      say({
        kind: "assistant",
        text: "That one could not be answered: the app hit a fault working it out, so nothing was sent and nothing was saved. Ask it another way, and the fault is kept in the Coder view so it can be fixed.",
        from: "this device",
      });
      log(aiEvent("answered", "add", { text: `Fault: ${what}`.slice(0, 400), model: "this device" }));
    } finally {
      if (words) reading.current.delete(words);
      sending.current = Math.max(0, sending.current - 1);
      setAnswering((n) => Math.max(0, n - 1));
      countAnswering(me, -1);
      setInFlight(null);
    }
  };

  /*
   * A chip or a choice sends on a tap, and they sit where the page moves when
   * the keyboard opens or closes: a tap in that moment is not taken (A1).
   */
  /**
   * Ask a question again that got no answer. The failed answer and the
   * question leave the view, and the question is sent as if just typed, so
   * the conversation reads as one question and its answer.
   */
  const tryAgain = (index: number, question: string): void => {
    if (busy) return;
    setTurns((prev) => {
      const drop = new Set<number>([index]);
      if (prev[index]?.kind === "assistant") {
        for (let k = index - 1; k >= 0; k -= 1) {
          const t = prev[k];
          if (t?.kind === "you") {
            if ((t as Said).text === question) drop.add(k);
            break;
          }
        }
      }
      return prev.filter((_, k) => !drop.has(k));
    });
    log(aiEvent("asked", "add", { text: `Try again: ${question}`.slice(0, 400) }));
    // Only what they typed: a note the app added for the model ("(They say ...)") is never sent as theirs.
    void send(question.split("\n(")[0] ?? question);
  };

  const tapSend = (text: string, as?: Intent): void => {
    if (touch && Date.now() - settledAt.current < 350) return;
    void send(text, as);
  };
  /*
   * An answer chosen from the buttons under a question. Not held back after
   * the keyboard moves: the tap that closes the keyboard is the tap on the
   * choice, and it was dropped, so every choice took two taps (owner, 21
   * December 2026: "the choices button work but its not smooth"). A click
   * only lands when the finger went down and up on the same button, so a
   * page moving under the thumb cannot pick one. The tapped one shows as
   * chosen until the next question.
   */
  const [chosen, setChosen] = useState<string | null>(null);
  const pickChoice = (choice: string): void => {
    if (busy) return;
    setChosen(choice);
    void send(choice);
  };

  const sendNow = async (typed?: string, as?: Intent): Promise<void> => {
    const began = generation.current;
    offeredInSend.current = null;
    const note = (typed ?? draft).trim();
    /*
     * "it" is the entry just added, when the latest card is one: "I buy food
     * 85 gcash", Add to ledger, then "change it to 95", "move it to maya",
     * "delete it" and "put it back" were each answered "No saved entry
     * matches that" (10 November 2026 sweep). Read as its record number;
     * what is shown and stored is still what was typed.
     */
    const latestCard = [...turns].reverse().find((t) => !(isSaid(t) || isChart(t)));
    /*
     * And the same entry through the cards that follow it: a change card for
     * it ("change it to 95", then "move it to maya"), or a list of one from
     * the bin or the finder ("delete it", then "put it back").
     */
    const cardNumber = (t: Turn | undefined): number | null => {
      if (!t) return null;
      if (isOffer(t)) return t.state === "added" && t.recordNumber !== undefined ? t.recordNumber : null;
      if (isChanging(t)) return t.plan.rows.length === 1 ? (t.plan.rows[0]?.before.recordNumber ?? null) : null;
      if (isFound(t)) return t.candidates.length === 1 ? (t.candidates[0]?.row.recordNumber ?? null) : null;
      return null;
    };
    const itsRecord = cardNumber(latestCard);
    const itsNumber = itsRecord !== null ? `#${String(itsRecord).padStart(4, "0")}` : null;
    const IT = /\b(?:that one|this one|the last one|that entry|this entry|it|that|this)\b/i;
    const pointsAtIt =
      itsNumber !== null &&
      files.length === 0 &&
      !/#\s*\d/.test(note) &&
      note.split(/\s+/).length <= 12 &&
      IT.test(note) &&
      /\b(?:change|edit|make|set|move|switch|transfer|delete|remove|bin|trash|undo|put\s+(?:it\s+|that\s+)?back|restore|recover|bring\s+(?:it\s+)?back|fix|correct)\b/i.test(note);
    const aboutIt = pointsAtIt && itsNumber
      ? /\b(?:put\s+(?:it|that|this)\s+back|bring\s+(?:it|that|this)\s+back|restore|recover|undelete)\b/i.test(note)
        ? `restore ${itsNumber}`
        : note.replace(IT, itsNumber)
      : note;
    /**
     * The sentence with its command words spelled right, for the rules to
     * read (`domain/typos.ts`). What is shown and stored is always `note`.
     */
    const ruled = withCommandWordsFixed(aboutIt);
    /*
     * A long message is read whole by the model; the shortcuts below see only
     * its first line (`isEssay`), so a paragraph about a ₱40,000 arrival is
     * not taken for a balance check or a budget.
     */
    const essay = files.length === 0 && isEssay(note);
    const lead = essay ? (ruled.split(/\n/).find((l) => l.trim()) ?? ruled) : ruled;
    /*
     * A "//" note is kept and never acted on, before any reader sees it. It
     * was checked only further down, so "//it say it want to draw a chart",
     * straight after a chart was offered, drew one (owner, 21 December 2026).
     */
    if (files.length === 0 && !as && /^\s*\/\//.test(note)) {
      setDraft("");
      if (typed === undefined) setDraftState("");
      if (offeredDraw.current) offeredDraw.current = null;
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      say({ kind: "assistant", text: "Noted, and kept in the record rather than acted on.", from: "this device", ephemeral: true });
      log(aiEvent("answered", "add", { text: "Noted, not acted on.", model: "this device" }));
      return;
    }
    /*
     * "pie", "bars please", "yes as a trend" right after a picture was
     * offered: the question that was answered in words, drawn that way.
     */
    /*
     * The routes above the line that empties the box (below) empty it
     * themselves: `setDraft("")` is ignored while a message is on its way, so
     * "pie" and "in figures" stayed in the box after they were answered.
     */
    const emptyBox = (): void => {
      if (typed === undefined) setDraftState("");
    };
    /*
     * Figures asked to be made up are the model's to make, never an entry, a
     * budget or the ledger: "come up with random data for my monthly
     * spending" asked how much it was, "make up a sample budget ... in a pie"
     * offered to set December's budget, and "make up income vs spending for 5
     * months" became a PHP 5.00 entry (10 November 2026). Read first, before
     * anything that reads entries. The model writes them in lines the app can
     * read, and a chart asked for is drawn from its answer exactly as written
     * (`answerChart.ts`).
     */
    /*
     * "Fix the entry give me again", just after discarding the cards a
     * message made: that message read again, now that it reads right. It
     * found three entries in the ledger to edit instead (10 November 2026).
     */
    const againFrom = !as && files.length === 0 && note.split(/\s+/).length <= 10 && AGAIN.test(lead) ? messageOfDiscarded(turns) : null;
    if (againFrom) {
      setDraft("");
      emptyBox();
      say({ kind: "you", text: note });
      say({ kind: "assistant", ephemeral: true, text: `Reading "${againFrom}" again.`, from: "this device" });
      log(aiEvent("asked", "add", { text: `Again: ${againFrom}`.slice(0, 400) }));
      await sendNow(againFrom, "log");
      return;
    }
    /*
     * A bare yes straight after a list of entries found is about that list.
     * "Replace the last entry to cashback" found the entry to edit, and "Yes"
     * made a budget card from an answer the model had given the day before,
     * reading "within your budget" as a proposal (owner, 5 December 2026:
     * "fix this"). An edit of one entry opens it in the form, which changes
     * nothing until Save; a bin or a restore is never done on a yes alone,
     * so the card's own buttons are named instead.
     */
    const yesCardAt = (() => {
      for (let i = turns.length - 1; i >= 0; i -= 1) {
        const t = turns[i];
        if (t && !("ephemeral" in t && t.ephemeral)) return i;
      }
      return -1;
    })();
    const yesCard = yesCardAt >= 0 ? turns[yesCardAt] : undefined;
    if (!as && files.length === 0 && yesCard && isFound(yesCard) && confirmsProposal(ruled)) {
      const left = yesCard.candidates.filter((c) => !yesCard.done.includes(c.row.id));
      if (left.length > 0) {
        setDraft("");
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const only = left.length === 1 ? left[0] : undefined;
        const row = only && yesCard.action === "edit" ? transactions.find((t) => t.id === only.row.id) : undefined;
        const locked = row ? notEditable(row) : null;
        let words: string;
        if (row && !locked) {
          sink.use(transactionToDraft(row));
          settleFound(yesCardAt, row.id);
          words = `Opened #${row.recordNumber} in the form. Change it there and press Save: nothing is changed until then.`;
        } else if (locked) {
          words = locked;
        } else {
          words = `Press the button beside the entry you mean on the card above. A yes alone does not ${yesCard.action === "restore" ? "put entries back" : yesCard.action === "edit" ? "pick one of several entries" : "move entries to the bin"}, so nothing was done.`;
        }
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
        return;
      }
    }
    /*
     * "yes", "add it", "apply" with an entry, budget, change, planner or
     * allocation card the last thing said: the card's own button is named,
     * as for a found list above. It went to the model, which once made a
     * budget card of it (owner, 5 December 2026) and offline said only that
     * the model was not working (14 December 2026 chat run).
     */
    if (
      !as &&
      files.length === 0 &&
      !pending &&
      yesCard &&
      (isOffer(yesCard) || isBudgeting(yesCard) || isChanging(yesCard) || isSettling(yesCard)) &&
      yesCard.state === "open" &&
      (confirmsProposal(ruled) || /^\s*(?:ok(?:ay)?|k|apply(?:\s+it)?|confirm(?:ed)?|save(?:\s+it)?|go|go\s+ahead|sige|oo|g)\s*[.!]*\s*$/i.test(ruled))
    ) {
      const button = isOffer(yesCard)
        ? "Add to ledger"
        : isBudgeting(yesCard)
          ? "Apply"
          : isChanging(yesCard)
            ? "Apply the change"
            : isSettling(yesCard)
              ? yesCard.action
              : "";
      const words = `${button ? `Press ${button} on the card above` : "Press the button on the card above"} to go ahead, or ${isSettling(yesCard) ? "Not now" : "Discard"} to drop it. A reply alone changes nothing, so nothing was done.`;
      setDraft("");
      emptyBox();
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      say({ kind: "assistant", text: words, from: "this device", ephemeral: true });
      log(aiEvent("answered", "add", { text: words, model: "this device" }));
      return;
    }
    /*
     * Money questions worked out whole on this device, so no part is left
     * out (`monthNeeds.ts`, `coverWith.ts`): where money coming in goes, what
     * a sum covers, and what the month needs, with or without each part.
     * The owner, 17 December 2026: "make sure the ai help me actually".
     */
    const needsAnswer = (leftOut: ReadonlySet<NeedKey>): string | null => {
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
      const needs = monthNeeds(brief);
      return needs ? needsWords(needs, formatMoney, leftOut, (MONTH_NAMES[Number(asOf.slice(5, 7)) - 1] ?? "This month")) : null;
    };
    const moneyAnswer = (text: string): string | null => {
      /*
       * "Do you remember what we talked about yesterday?": from the kept
       * conversation, in the owner's words (`chatRecall.ts`). The model is
       * sent only the last few turns and answered as if it remembered
       * (owner, 21 December 2026).
       */
      // "Why is my cash below zero?": where it first went under, from the ledger (`belowZero.ts`).
      const underWallet = asksWhyBelowZero(text, [...reference.wallets, ...reference.savings]);
      if (underWallet !== null) return belowZeroWords(belowZero(underWallet, transactions, asOf), formatMoney, formatMedium);
      // The chat's own clock, not the ledger's day: messages carry the time they were sent.
      const chatToday = localDay(new Date().toISOString());
      const recallDay = asksRecall(text, chatToday);
      if (recallDay !== null) return recallWords(recallFrom([...savedChat.current.filter((m) => !keptHere.current.some((k) => k.id === m.id)), ...keptHere.current], recallDay, localDay, (at) => timeInWords(new Date(at)).split(",")[0] ?? ""), chatToday, formatMedium);
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
      const needs = monthNeeds(brief);
      const coming = asksWhereIncomingGoes(text, asOf);
      if (coming && needs) return incomingWords(whereIncomingGoes(needs, coming.amount, coming.on), formatMoney, formatMedium, needs.lastsUntil);
      /*
       * "How much can I set aside without breaking my safe to spend?": a
       * usual day kept for every day, the rest offered (`setAside.ts`), the
       * Dashboard's figure. Two asks gave two answers (owner, 18 December
       * 2026: "the answer is inconsistent and sometimes changing").
       */
      if (asksSetAside(text) && brief.safe) {
        const s = setAsideFor({ transactions: reportRows, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes }, brief.safe);
        return setAsideWords(s, brief.safe.safe, formatMoney, formatMedium);
      }
      /*
       * "What can I cover with my balances, per wallet": each spending
       * wallet and what it pays, savings left out (`walletCover.ts`). It drew
       * a chart of every account, savings and all, and said nothing about
       * what each could cover (owner, 21 December 2026).
       */
      if (asksCoverByWallet(text)) {
        const spending = new Set(reference.wallets);
        const balances = walletBalances(reportRows, reference.wallets).map((b) => ({ name: b.name, balance: b.balance }));
        const owed = dueThings(brief).filter((t) => !billsOnlyAsked(text) || t.kind === "bill" || t.kind === "debt" || t.kind === "ahead");
        return walletCoverWords(walletCover(balances, owed, (name) => lastPaidFrom(name, reportRows, spending)), formatMoney, formatMedium);
      }
      const sum = asksWhatCovers(text);
      if (sum !== null) {
        const owed = dueThings(brief).filter((t) => !billsOnlyAsked(text) || t.kind === "bill" || t.kind === "debt" || t.kind === "ahead");
        return coverWords(coverWith(sum, owed), formatMoney, formatMedium);
      }
      if (asksMonthNeeds(text) && needs) return needsWords(needs, formatMoney, leftOutIn(text), (MONTH_NAMES[Number(asOf.slice(5, 7)) - 1] ?? "This month"));
      return null;
    };
    /*
     * A fee said for a transfer ("I spent 18 pesos gcash use that as fee to
     * a transaction"): found on its transfer, never a second row of Unknown
     * spending (`feeFor.ts`, owner, 18 December 2026).
     */
    const feeSaid = files.length === 0 && !as && !/^\s*\/\//.test(note) ? feeForTransferSaid(note) : null;
    if (feeSaid !== null) {
      const home = feeHome(transactions, feeSaid, asOf);
      const words = feeHomeWords(feeSaid, home, formatMoney, formatMedium);
      const row = home.counted ?? home.bare;
      if (words && row) {
        setDraft("");
        emptyBox();
        if (pending) setPending(null);
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        say({ kind: "assistant", text: words, from: "this device" });
        say({ kind: "found", action: "edit", candidates: [{ row, score: 1, why: [home.counted ? "carries this fee already" : "a transfer with no fee"] }], done: [] });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
        return;
      }
      // No transfer to put it on: said so, never asked what it was for as if it were a purchase.
      setDraft("");
      emptyBox();
      if (pending) setPending(null);
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      const none = noFeeHomeWords(feeSaid, formatMoney);
      say({ kind: "assistant", text: none, from: "this device" });
      log(aiEvent("answered", "add", { text: none, model: "this device" }));
      return;
    }
    // One question is the device's to answer; a list of them goes whole to the model (`questionList.ts`).
    const deviceAnswer = files.length === 0 && !as && !/^\s*\/\//.test(note) && !isQuestionList(note) ? moneyAnswer(note) : null;
    if (deviceAnswer !== null) {
      setDraft("");
      emptyBox();
      if (pending) setPending(null);
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      say({ kind: "assistant", text: deviceAnswer, from: "this device" });
      log(aiEvent("answered", "add", { text: deviceAnswer, model: "this device" }));
      return;
    }
    /*
     * "wrong you forget some parts", straight after an answer: the question
     * before it answered again, never a new entry. It went to the entry
     * reader as "Working out the entry" (owner, 17 December 2026). What the
     * device works out whole is said again from the figures; anything else
     * goes back to the model with the owner's words beside it.
     */
    /*
     * "Thats a question", after a message that made a card: the card goes,
     * nothing is saved, and the message before is answered. It became the
     * card's description (owner, 17 December 2026). `chatMeant.ts`.
     */
    if (files.length === 0 && !as && saysItWasAQuestion(note)) {
      let beforeAt = -1;
      for (let i = turns.length - 1; i >= 0 && beforeAt < 0; i--) {
        const t = turns[i];
        if (t && t.kind === "you" && !saysItWasAQuestion(t.text) && !/^\s*\/\//.test(t.text) && t.text.trim() !== "") beforeAt = i;
      }
      const before = beforeAt >= 0 ? (turns[beforeAt] as Said) : undefined;
      // With no card open from it, the answer further down takes it as before.
      const cardOpen = turns.some((t, i) => i > beforeAt && isOffer(t) && t.state === "open") || pending !== null;
      if (before && cardOpen) {
        setDraft("");
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const made = turns.filter((t, i): t is Offered => i > beforeAt && isOffer(t) && t.state === "open");
        for (const t of made) {
          const d = t.live ?? t.proposal.draft;
          log(aiEvent("rejected", "add", { entry: `${d.date} ${d.flow} ${d.item} ${formatMoney(d.amount ?? 0)}`, text: "It was a question, not an entry" }));
          recordCard({ ...t, state: "discarded" });
        }
        if (made.length > 0) setTurns((prev) => prev.map((t) => (isOffer(t) && made.includes(t) ? { ...t, state: "discarded" as const } : t)));
        if (pending) setPending(null);
        if (made.length > 0) say({ kind: "assistant", ephemeral: true, text: `Put the card aside, nothing added. Answering "${before.text.trim()}" as a question.`, from: "this device" });
        const again = isQuestionList(before.text) ? null : moneyAnswer(before.text);
        if (again !== null) {
          say({ kind: "assistant", text: again, from: "this device" });
          log(aiEvent("answered", "add", { text: again, model: "this device" }));
          return;
        }
        setBusy(true);
        try {
          await askQuestion(`${before.text}\n(It is a question, not an entry: answer it, and add or propose nothing.)`, false);
        } finally {
          setBusy(false);
        }
        return;
      }
    }
    const lastSaid = [...turns].reverse().find((t) => t.kind === "assistant" || t.kind === "you");
    if (files.length === 0 && !as && !pending && lastSaid?.kind === "assistant" && saysAnswerWasWrong(note)) {
      const before = [...turns].reverse().find((t): t is Said => t.kind === "you" && !saysAnswerWasWrong(t.text) && !/^\s*\/\//.test(t.text) && t.text.trim() !== "");
      if (before) {
        setDraft("");
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const again = isQuestionList(before.text) ? null : moneyAnswer(before.text) ?? (asksSafeToSpend(before.text) || asksMonthNeeds(before.text) ? needsAnswer(new Set()) : null);
        if (again !== null) {
          const words = `Worked out again from your figures, every part counted:\n\n${again}`;
          say({ kind: "assistant", text: words, from: "this device" });
          log(aiEvent("answered", "add", { text: words, model: "this device" }));
          return;
        }
        setBusy(true);
        try {
          await askQuestion(`${before.text}\n(They say the answer above was wrong or left something out: "${note}". Answer again from the figures, with every part counted, and say what was missing.)`, false);
        } finally {
          setBusy(false);
        }
        return;
      }
    }

    /*
     * "Can you show me here", after an answer about entries: those entries,
     * on a list to open, edit or bin (`shownHere.ts`). It was answered with
     * safe to spend (owner, 4 December 2026: "ai can show everything I
     * want"). Only when the answer names them clearly; else on as before.
     */
    if (!as && files.length === 0 && asksToShowHere(ruled)) {
      const said = [...turns].reverse().find((t) => t.kind === "assistant" && "text" in t && !("ephemeral" in t && t.ephemeral));
      const shown = said && "text" in said ? rowsNamedIn(said.text, transactions, asOf) : [];
      if (shown.length > 0) {
        setDraft("");
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "database", { text: note }));
        say({ kind: "found", action: "edit", alsoBin: true, candidates: shown, done: [] });
        log(aiEvent("answered", "database", { text: `Showed ${shown.length} entries named in the answer above.`, model: "this device" }));
        return;
      }
    }
    /*
     * About a card already here rather than a new entry (`cardAgain.ts`,
     * owner, 16 November 2026): "There's no 5650 there" discards the card
     * that says it, "Re add the food" and "The 650 earlier" bring back the
     * card discarded, and "Thats treat my friends at the diner" straight
     * after an entry was added is an Edit of that entry.
     */
    if (!as && files.length === 0) {
      const cardOf = (t: Offered): Draft => t.live ?? t.proposal.draft;
      const disputed = disputedFigure(lead);
      if (disputed !== null) {
        const open = turns.filter((t): t is Offered => isOffer(t) && t.state === "open" && cardOf(t).amount === disputed);
        const gone = turns.some((t) => isOffer(t) && t.state === "discarded" && cardOf(t).amount === disputed);
        if (open.length > 0 || gone) {
          setDraft("");
          emptyBox();
          say({ kind: "you", text: note });
          log(aiEvent("asked", "add", { text: note }));
          if (open.length > 0) {
            for (const t of open) {
              const d = cardOf(t);
              log(aiEvent("rejected", "add", { entry: `${d.date} ${d.flow} ${d.item} ${formatMoney(d.amount ?? 0)}`, text: "Not on the picture, the owner said" }));
              recordCard({ ...t, state: "discarded" });
            }
            setTurns((prev) => prev.map((t) => (isOffer(t) && open.includes(t) ? { ...t, state: "discarded" as const } : t)));
            const ids = new Set(open.map((t) => t.cardId));
            if (asking && asking.cards.some((c) => ids.has(c.cardId))) setAsking(null);
            if (pending && pending.draft.amount === disputed) setPending(null);
            const flagged = open.some((t) => t.proposal.adjustments.some((a) => /not printed on the picture/i.test(a)));
            const words = `Discarded the ${formatMoney(disputed)} card${open.length > 1 ? "s" : ""}. Nothing was saved from ${open.length > 1 ? "them" : "it"}.${flagged ? " The picture, as read on this device, does not show this amount either." : ""}${turns.some((t) => isOffer(t) && t.state === "open" && !open.includes(t)) ? " The other cards are still open for you to review." : ""}`;
            say({ kind: "assistant", text: words, from: "this device" });
            log(aiEvent("answered", "add", { text: words, model: "this device" }));
          } else {
            const words = `The ${formatMoney(disputed)} card was already discarded. Nothing was saved from it.`;
            say({ kind: "assistant", text: words, from: "this device" });
            log(aiEvent("answered", "add", { text: words, model: "this device" }));
          }
          return;
        }
      }

      const discarded = turns.filter((t): t is Offered => isOffer(t) && t.state === "discarded");
      const back = pastedDiscarded(note, discarded.map((t) => ({ draft: cardOf(t) }))) ?? discardedNamed(lead, discarded.map((t) => ({ draft: cardOf(t) })));
      const wanted = back !== null ? discarded[back] : undefined;
      if (wanted) {
        setDraft("");
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        say({ kind: "assistant", ephemeral: true, text: "Here is the card you discarded, unchanged. Review it, then add it.", from: "this device" });
        await offer(
          { ...wanted.proposal, draft: cardOf(wanted), adjustments: [...wanted.proposal.adjustments.filter((a) => !/^Restored from a card discarded/.test(a)), "Restored from a card discarded earlier."] },
          wanted.proposal.said ?? note,
          false,
        );
        return;
      }

      const lastCard = [...turns].reverse().find((t) => !(isSaid(t) || isChart(t)));
      const askedNow = asking !== null && Date.now() - asking.since <= ASKING_GOES_STALE_MS;
      /*
       * The card still open, before it is added: "Thats treat my friends at
       * the diner" said beside an open Treat card made a new card asking how
       * much (owner's backup, 16 November 2026). The words are its
       * description, or its kind when they name one; the card changes and
       * nothing is saved.
       */
      const openCard = !pending && !askedNow && lastCard && isOffer(lastCard) && lastCard.state === "open" ? lastCard : undefined;
      const openDraft = openCard ? cardOf(openCard) : undefined;
      /*
       * A day, and nothing else, is the card's date: "Yesterday" beside a
       * receipt's card became its description (owner, 20 November 2026: "the
       * card changes the description rather than date").
       */
      const dayOnly = openCard && openDraft && SAYS_A_DAY_ONLY.test(lead) ? amend(openDraft, lead, reference, asOf) : null;
      if (openCard && openDraft && dayOnly && dayOnly.draft.date !== openDraft.date) {
        setDraft("");
        emptyBox();
        log(aiEvent("asked", "add", { text: note }));
        reviseCard(turns.indexOf(openCard), openCard, { ...openDraft, date: dayOnly.draft.date }, `Dated ${formatMedium(dayOnly.draft.date)}, as you said.`, note);
        say({ kind: "assistant", ephemeral: true, text: `The card is now dated ${formatMedium(dayOnly.draft.date)}. Check it, then add it.`, from: "this device" });
        return;
      }
      const aboutOpen = openCard && openDraft && openDraft.flow === "Spending" ? aboutLast(lead, openDraft, reference.spendingTypes.map((k) => k.name)) : null;
      if (openCard && openDraft && aboutOpen) {
        setDraft("");
        emptyBox();
        log(aiEvent("asked", "add", { text: note }));
        if (aboutOpen.same) {
          say({ kind: "you", text: note });
          say({ kind: "assistant", text: "The card already says that. Add it when it is right.", from: "this device" });
          return;
        }
        const next: Draft = aboutOpen.item ? { ...openDraft, item: aboutOpen.item } : { ...openDraft, description: aboutOpen.description ?? openDraft.description };
        reviseCard(turns.indexOf(openCard), openCard, next, aboutOpen.item ? `Filed as ${aboutOpen.item}, as you said.` : `Described as "${next.description}", as you said.`, note);
        say({ kind: "assistant", ephemeral: true, text: aboutOpen.item ? `The card is now ${aboutOpen.item}. Check it, then add it.` : "The card has the new description. Check it, then add it.", from: "this device" });
        return;
      }
      const justAdded = !pending && !askedNow && lastCard && isOffer(lastCard) && lastCard.state === "added" && lastCard.recordNumber !== undefined ? lastCard : undefined;
      const savedAt = (t: Transaction): number => Number(/^t-(\d{13})/.exec(t.id)?.[1] ?? 0);
      const addedRow = justAdded ? [...transactions].reverse().find((t) => t.recordNumber === justAdded.recordNumber && Date.now() - savedAt(t) < 3 * 3600_000) : undefined;
      const about = addedRow && correctsSaved(note) ? aboutLast(lead, addedRow, addedRow.type === "Spending" ? reference.spendingTypes.map((k) => k.name) : []) : null;
      if (addedRow && about) {
        setDraft("");
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const number = `#${String(addedRow.recordNumber).padStart(4, "0")}`;
        if (about.same) {
          const words = `${number} already reads that way: ${addedRow.item}${addedRow.description ? `, "${addedRow.description}"` : ""}. No changes are needed.`;
          say({ kind: "assistant", text: words, from: "this device" });
          log(aiEvent("answered", "add", { text: words, model: "this device" }));
          return;
        }
        const after: Transaction = about.item ? { ...addedRow, item: about.item } : { ...addedRow, description: about.description ?? addedRow.description };
        say({ kind: "assistant", ephemeral: true, text: `Here is ${number}, the entry just added, with the new ${about.item ? "category" : "description"}. Review it, then apply.`, from: "this device" });
        say({ kind: "change", plan: { rows: [{ before: addedRow, after }], refused: [] }, state: "open", title: `Edit ${number}`, note: about.item ? `The category changes to ${about.item}. The amount, date and wallet stay the same.` : "Only the description changes. The amount, date and wallet stay the same." });
        log(aiEvent("proposed", "add", { entry: `Edit ${number}: ${about.item ?? about.description ?? ""}`.slice(0, 200), text: note }));
        return;
      }
    }
    /*
     * "I mean allocation", after a message about a budget: that message read
     * again with the allocation, and the budget card it made closed, so it
     * cannot be applied by mistake. "make the gym budget higher" and a figure set
     * November's whole budget, and "I mean allocation" drew the allocation
     * chart again (10 November 2026).
     */
    // Only after a budget card: one that already made an allocation card is not made twice.
    const lastCardTurn = [...turns].reverse().find((t) => !(isSaid(t) || isChart(t)));
    if (!as && files.length === 0 && MEANT_ALLOCATION.test(lead) && lastCardTurn && isBudgeting(lastCardTurn)) {
      const before = [...turns].reverse().find((t): t is Said => isSaid(t) && t.kind === "you" && /\bbudget\b/i.test(t.text) && !/\ballocat/i.test(t.text));
      if (before) {
        const again = before.text.replace(/\bbudget\b/i, "allocation");
        setDraft("");
        emptyBox();
        const at = turns.map((t) => isBudgeting(t) && t.state === "open").lastIndexOf(true);
        const open = turns[at];
        if (open && isBudgeting(open)) {
          const closed: Budgeting = { ...open, state: "discarded" };
          recordCard(closed);
          setTurns((prev) => prev.map((t) => (t === open ? closed : t)));
        }
        say({ kind: "you", text: note });
        say({ kind: "assistant", ephemeral: true, text: `The budget card is closed. Reading "${again}".`, from: "this device" });
        log(aiEvent("asked", "add", { text: `Meant: ${again}`.slice(0, 400) }));
        await sendNow(again);
        return;
      }
    }
    /*
     * "plan: Emergency Fund," an amount, "no date yet", typed the way the
     * assistant writes a plan: a Planner card, never an entry. With the
     * model away it was read here as that much spending (owner, 12
     * November 2026: "it register as entry").
     */
    if (!as && files.length === 0 && /^\s*plan\s*:/i.test(note) && sink.canPlan) {
      const line = planLineIn(note);
      const read = line ? readPlanLine(line, { reference, transactions, asOf, accounts: settings.accounts }) : null;
      if (read && read.amount !== null) {
        setDraft("");
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "budget", { text: note }));
        const plan = makePlan(read, asOf, "owner");
        offerPlan(plan, `A new plan, as you wrote it. No money moves until you pay.${plan.setAside && plan.due !== NO_DATE ? " It is counted in safe to spend in its month, like a bill still to pay." : ""}`);
        return;
      }
    }
    // Even with a question waiting: a request to make figures up is never its answer.
    if (!as && files.length === 0 && asksInvented(lead)) {
      const drawIt = wantsChart(lead) || /\b(?:chart|graph|pie|trend|plot|bars?|visuali[sz]e)\b/i.test(lead);
      setDraft("");
      emptyBox();
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      setBusy(true);
      try {
        await askQuestion(
          note,
          false,
          { text: `${INVENTED_RULE}${drawIt ? " The app draws the chart from your lines, so never describe a chart of your own." : ""} Never write a Plan line or an Entry line: nothing made up is saved.` },
          [],
          drawIt
            ? (answer) => {
                const chart = answerChart(answer, lead);
                if (chart) drawChart(chart);
                else say({ kind: "assistant", text: 'That answer has no list of figures to draw. Ask for them as a list, like "make up a monthly budget as a list".', from: "this device" });
              }
            : undefined,
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    /*
     * "Use ai", straight after an answer written on this device: the AI
     * answers that same question, from the figures the device worked out. It
     * got "Sure, I'm here to help." and nothing else (owner's phone, 3
     * November 2026).
     */
    if (!as && files.length === 0 && asksToUseAi(lead)) {
      const said = turns.filter((t): t is Said => (t as Said).kind === "you" || (t as Said).kind === "assistant");
      const lines: string[] = [];
      let question = "";
      for (let k = said.length - 1; k >= 0; k -= 1) {
        const t = said[k]!;
        if (t.kind === "you") {
          question = t.text;
          break;
        }
        if (!t.from?.startsWith("this device")) {
          lines.length = 0;
          break;
        }
        if (!/^Want to see it drawn\?/.test(t.text)) lines.unshift(t.text);
      }
      if (question && lines.length > 0) {
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "budget", { text: note }));
        if (ai.disabled) {
          say({ kind: "assistant", text: "The AI is off, so the answer above is this device's. Turn it on in Settings, AI, then say \"use ai\" again.", from: "this device", go: { screen: "settings", tab: "ai", label: "Settings, AI" } });
          return;
        }
        await aiFirst(question, lines.join("\n\n"), {
          rules: `The app worked out the answer below on this device, for the question "${question}"; they asked for the AI to answer it. Today is ${formatMedium(asOf)}. Answer that question in your own words, using only the figures, months and days written below: do no arithmetic of your own and never move a month or a day. Lead with what matters most for what they said they want it for. Never write a Plan line or an Entry line.`,
        });
        return;
      }
      // Nothing of this device's to hand over: say where the AI stands rather than send "use ai" as a question.
      const lastModel = said.length > 0 && said[said.length - 1]!.kind === "assistant" ? said[said.length - 1]!.from : undefined;
      emptyBox();
      say({ kind: "you", text: note });
      say(
        ai.disabled
          ? { kind: "assistant", text: "The AI is off, so this device answers. Turn it on in Settings, AI.", from: "this device", go: { screen: "settings", tab: "ai", label: "Settings, AI" } }
          : { kind: "assistant", text: lastModel && !lastModel.startsWith("this device") ? `The AI is on: the answer above is from ${lastModel}. Ask your question and it answers.` : "The AI is on. Ask your question and it answers.", from: "this device" },
      );
      return;
    }
    const lastAnswered = drawnNext.current && Date.now() - drawnNext.current.at < 15 * 60_000 && drawnNext.current.at > lastDrawnAt.current ? drawnNext.current.question : null;
    // Else the item the last questions named, when this names none ("let see it in trend" after the gym).
    const bareDraw = !offeredDraw.current && !lastAnswered && files.length === 0 && (drawReply(lead) ?? drawsBack(lead)) !== null && itemNamed(lead, knownItems) === null;
    const subjectNow = bareDraw ? subjectSaid() : null;
    /*
     * Else the last question a chart can draw, whoever answered it: "Can you
     * give me a break down of expenses based on categories ... last month",
     * answered by the model, then "I want pie", drew the year by month (owner,
     * 3 November 2026). Only the model answered, so nothing was kept to draw.
     */
    /*
     * Only the question just asked (`drawBack.ts`): when it has nothing to
     * draw, nothing older is drawn in its place. A forecast asked, then
     * "show that in chart", drew the gym from the question before it
     * (owner, 9 November 2026).
     */
    const meant = bareDraw ? questionMeant([...turns].reverse().filter((t): t is Said => t.kind === "you").map((t) => t.text), note) : null;
    const askedToDraw =
      meant && (/\b(?:break\s*down|breakdown|categor\w*|by\s+(?:kind|item|type|wallet)|spen[dt]\w*|expenses?|income|revenue|earn\w*|receiv\w*|where\s+(?:did\s+)?my\s+money|bills?|subscriptions?|subs)\b/i.test(meant) || measureOf(localHint(meant, reference.credits ?? [])) !== null)
        ? // What it was for is not what to draw ("so I can do Budgeting").
          meant.replace(BUDGET_PURPOSE, " ").replace(/\s+/g, " ").trim() || null
        : null;
    // A breakdown asked for is the subject before any one word guessed from it.
    // Not for a trend, which is about time: "trend" after "a breakdown of my spending this month" drew nothing, where it drew the year by month.
    const shapeSaid = drawReply(lead) ?? drawsBack(lead);
    /*
     * The chart just drawn, in the shape said now: "pie" of the year's food,
     * then "bars", drew this month's food day by day, and "chart" after a
     * comparison drew one month (4 November 2026 sweep). A trend of a chart
     * across items is a question about time, read as before.
     */
    const lastChart = bareDraw ? recentChart() : undefined;
    const redrawn = lastChart && shapeSaid && (shapeSaid !== "trend" || overTime(lastChart.by)) ? redrawAsked(lastChart) : null;
    const fromQuestion = shapeSaid !== "trend" ? askedToDraw : null;
    const breakdownAsked = fromQuestion && /\b(?:break\s*down|breakdown|categor\w*|by\s+(?:kind|item|type|wallet)|where\s+(?:did\s+)?my\s+money)\b/i.test(fromQuestion) ? fromQuestion : null;
    /*
     * A balance, a budget or a debt asked about, drawn as that: "show me my
     * balance" then "chart" said there was nothing to draw, and "show me my
     * budget" then "chart" drew the month's spending by item.
     */
    const measureAsked = askedToDraw && measureOf(localHint(askedToDraw, reference.credits ?? [])) ? askedToDraw : null;
    /*
     * The answer just given, when it was one the device works out: safe to
     * spend is drawn as where the wallets' money stands, an allocation as its
     * spending against what it holds. "How many gym sessions are left", then
     * "show that in chart", drew the gym's spending over the whole ledger
     * (owner, 9 November 2026).
     */
    const safeAsked = meant && !measureAsked && !redrawn && (asksSafeToSpend(meant) || asksShortBudget(meant, asOf)) ? "safe to spend chart" : null;
    const allocationAsked =
      meant && !measureAsked && !redrawn && !safeAsked && (reference.allocations ?? []).length > 0
        ? (() => {
            const mo = monthAllocations(reference.allocations, reportRows, monthAsked(meant, asOf), asOf);
            const named = linesNamed(meant, mo.lines.map((l) => l.line));
            return asksAllocations(meant, mo) || (named.length > 0 && asksTimesLeft(meant)) ? `${named.map((l) => l.name).join(" ")} allocation chart ${monthAsked(meant, asOf) === monthOfDay(asOf) ? "" : meant}`.trim() : null;
          })()
        : null;
    const drawTopic = offeredDraw.current ?? lastAnswered ?? redrawn ?? measureAsked ?? safeAsked ?? allocationAsked ?? breakdownAsked ?? (subjectNow ? `${subjectNow} spending` : fromQuestion);
    const guessedTopic = drawTopic !== null && (drawTopic === fromQuestion || drawTopic === measureAsked || drawTopic === safeAsked || drawTopic === allocationAsked);
    /*
     * The answer's own figures, when they are what was asked about: made up
     * on request, a what-if laid out, or an answer whose figures are not the
     * ledger's. "Come up with random data", then "chart that", drew the
     * ledger (owner, 10 November 2026; `answerChart.ts`).
     */
    const answerBefore = bareDraw && !as && files.length === 0 ? [...turns].reverse().find((t): t is Said => isSaid(t) && t.kind === "assistant" && Boolean(t.from) && !(t.from ?? "").startsWith("this device")) : undefined;
    const ownFigures = answerBefore && meant && (MADE_UP.test(meant) || drawTopic === null) ? answerChart(answerBefore.text, lead) : null;
    if (ownFigures) {
      emptyBox();
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      if (drawnAlready(ownFigures)) say({ kind: "assistant", text: alreadyDrawnWords([ownFigures]), from: "this device" });
      else drawChart(ownFigures);
      return;
    }
    /*
     * "Show that in a chart" after an answer with nothing of its own to draw:
     * said so, with what can be drawn, rather than a chart of something else.
     */
    if (bareDraw && drawTopic === null && meant && !as && !turns.slice(-4).some(isChart)) {
      emptyBox();
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      const short = meant.length > 70 ? `${meant.slice(0, 67).trim()}...` : meant;
      say({
        kind: "assistant",
        text: `"${short}" was answered in words: it has no figures of its own to draw. I can draw your spending or income by item, day, week or month, a forecast of the months ahead, spending against the budget, safe to spend, balances, what is owed, or your allocations. Say which, like "chart my food this month".`,
        from: "this device",
      });
      return;
    }
    const drawAs = drawTopic && !as && files.length === 0 ? (drawReply(lead) ?? drawsBack(lead)) : null;
    // An offer is for the next message only.
    if (!drawAs) offeredDraw.current = null;
    if (drawAs && drawTopic) {
      const question = `${drawTopic} ${drawAs === "pie" ? "as a pie" : drawAs === "trend" ? "trend" : drawAs === "bars" ? "bar chart" : "chart"}`;
      offeredDraw.current = null;
      drawnNext.current = null;
      // Two periods asked about are drawn side by side, not as one (21 October 2026); a comparison redrawn keeps its two.
      const pair = drawAs === "pie" ? null : drawTopic === redrawn ? (lastChart?.against?.periods ?? comparedPeriods(drawTopic, asOf)) : comparedPeriods(drawTopic, asOf);
      const charts = chartsFor(question, mergeHint(localHint(question, reference.credits ?? []), null, question, reference.credits ?? []), pair);
      // A subject taken from an earlier question that draws nothing is let go: the request is drawn as said, as before.
      if (!(charts.length === 0 && guessedTopic)) {
      emptyBox();
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      if (charts.length === 0) {
        say({ kind: "assistant", text: emptyChartWords(question), from: "this device" });
        return;
      }
      /*
       * Already drawn: "Chart that" after "Yearly earnings vs spending" drew
       * the same two charts a second time, one under the other (owner,
       * 10 November 2026: "why this keeps happening"). Said where they are,
       * with what they show, and what else can be drawn.
       */
      const fresh = charts.filter((c) => !drawnAlready(c));
      if (fresh.length === 0) {
        say({ kind: "assistant", text: alreadyDrawnWords(charts), from: "this device" });
        return;
      }
      for (const chart of fresh) drawChart(chart);
      return;
      }
    }

    /*
     * "I want to see that in figures", straight after a question answered in
     * words: the app's own table for that question, every row, and for two
     * periods the whole of the earlier one too. The model was asked and gave
     * the same two figures again, one of them "≈ 1,417.00" (21 October 2026).
     */
    if (lastAnswered && !as && files.length === 0 && asksForFigures(lead)) {
      const pair = comparedPeriods(lastAnswered, asOf);
      const table = buildChart(lastAnswered, reportRows, asOf, undefined, pair, 200);
      if (table && table.rows.length > 0) {
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "insights", { text: note }));
        const whole = pair
          ? comparisonWorked(lastAnswered, reportRows, pair)
              .split("\n")
              .filter((l) => /^(?:Spent|Received)(?: on [^:]+)? in all of /.test(l))
          : [];
        const words = [chartAsText(table), ...whole].join("\n");
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "insights", { text: words, model: "this device" }));
        return;
      }
    }

    /*
     * "You forgot the 16 fee", straight after an entry the chat added: that
     * entry with the fee, as a change card. It was answered "I could not
     * find an entry in that" (13 October 2026), and the model said the fee
     * was already there.
     */
    const feeMatch = !as && files.length === 0 && /\bfees?\b/i.test(lead) && /\b(?:forgot|forget|missed|missing|without|left out|no|did ?n'?t (?:add|include|put|count)|add|include|with)\b/i.test(lead)
      ? /(\d+(?:\.\d{1,2})?)\s*(?:pesos?\s*|php\s*)?(?:transaction\s+|transfer\s+|withdrawal\s+)?fees?\b|\bfees?\b[^\d.?!]{0,16}(?:₱|php\s*)?(\d+(?:\.\d{1,2})?)/i.exec(lead)
      : null;
    const lastAdded = feeMatch ? [...turns].reverse().slice(0, 12).find((t): t is Offered => isOffer(t) && t.state === "added" && t.recordNumber !== undefined) : undefined;
    // By its number, or else the newest row saved in the last three hours (the save time is in the id).
    const savedAt = (t: Transaction): number => Number(/^t-(\d{13})/.exec(t.id)?.[1] ?? 0);
    const newest = lastAdded ? transactions.reduce<Transaction | undefined>((best, t) => (savedAt(t) > (best ? savedAt(best) : 0) ? t : best), undefined) : undefined;
    const feeRow = lastAdded
      ? ([...transactions].reverse().find((t) => t.recordNumber === lastAdded.recordNumber && Date.now() - savedAt(t) < 3 * 3600_000) ??
        (newest && Date.now() - savedAt(newest) < 3 * 3600_000 ? newest : undefined))
      : undefined;
    if (feeMatch && feeRow) {
      const fee = parseAmount(feeMatch[1] ?? feeMatch[2] ?? "") ?? 0;
      emptyBox();
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      const number = `#${String(feeRow.recordNumber).padStart(4, "0")}`;
      if (fee > 0 && feeRow.fee === fee) {
        const words = `${number} already has the ${formatMoney(fee)} fee: ${formatMoney(feeRow.amount)} plus ${formatMoney(fee)}, ${formatMoney(feeRow.amount + fee)} in all.`;
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
        return;
      }
      if (fee > 0 && fee < feeRow.amount) {
        say({ kind: "assistant", text: `${number} with the ${formatMoney(fee)} fee. Check it, then apply.`, from: "this device", ephemeral: true });
        say({ kind: "change", plan: { rows: [{ before: feeRow, after: { ...feeRow, fee, total: feeRow.amount + fee } }], refused: [] }, state: "open" });
        log(aiEvent("proposed", "add", { entry: `${number} fee ${formatMoney(fee)}`, text: note }));
        return;
      }
    }

    if (busy) return;
    if (!note && files.length === 0) return;
    if (typed === undefined) {
      // The same words again within a few seconds is a double tap, not a second message.
      const now = Date.now();
      if (files.length === 0 && lastSent.current && lastSent.current.text === note && now - lastSent.current.at < 1500) return;
      lastSent.current = { text: note, at: now };
      sentAt.current = now;
      // Emptied now, so what is typed while this is answered is the next message.
      setDraftState("");
      if (note) setInFlight({ text: note, from: turns.length });
    }
    setStage("");

    /*
     * A line starting with "//" is a note to the developer, read before any
     * other reader: a note about the budget was answered as budget history
     * or a budget to set (12 October 2026 audit, A5).
     */
    if (files.length === 0 && !as && /^\s*\/\//.test(note)) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      say({ kind: "assistant", text: "Noted, and kept in the record rather than acted on.", from: "this device", ephemeral: true });
      log(aiEvent("answered", "add", { text: "Noted, not acted on.", model: "this device" }));
      return;
    }

    /*
     * The owner's own details (Settings, Data, You): "who am I", "what's my
     * email", answered from them; "my email is ...", "call me Jay", "change
     * my address to ...", a card to press (owner, 27 October 2026: "even ai
     * knows me ... make it all parts"). Read early: "my phone is 0917 123
     * 4567" is not an entry of PHP 9,171,234,567.
     */
    const ownerAsk = files.length === 0 && !as ? readOwnerAsk(lead) : null;
    if (ownerAsk) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      const yours: GoPlace = { screen: "settings", label: "Settings, Data", tab: "data" };
      if (ownerAsk.kind === "show") {
        const reply = ownerAnswer(settings.owner, ownerAsk.field, ownerName);
        say({ kind: "assistant", text: reply, from: "this device", go: yours });
        log(aiEvent("answered", "add", { text: reply, model: "this device" }));
        return;
      }
      const before = settings.owner ?? NO_OWNER;
      const next = normaliseOwner({ ...before, [ownerAsk.field]: ownerAsk.value });
      const label = OWNER_FIELD_LABEL[ownerAsk.field];
      say({
        kind: "settle",
        debtId: "",
        words: `${label}, saved with your settings on every device.${ownerAsk.field === "email" ? " This is the e-mail you can be reached at; the Google account you sign in with stays as it is, since only it opens your ledger." : ""}${
          ownerAsk.field === "email" || ownerAsk.field === "phone" || ownerAsk.field === "address"
            ? before.shareContact
              ? " The AI model sees it with your questions, as you allowed."
              : " The AI model is not given it unless you turn that on in Settings, Data, You."
            : ""
        }`,
        action: "Save it",
        state: "open",
        detail: { label, now: before[ownerAsk.field] || "Not set", then: next[ownerAsk.field] },
        owner: { next },
      });
      return;
    }

    /*
     * A Planner card still waiting, and something said back to it (owner, 27
     * October 2026): "Before adding that what do you think?" is an opinion on
     * that plan, and "Its not safe spend" changes it. Both went elsewhere, to
     * where the month's money went and to today's safe to spend, and a
     * second card for the same plan came with the first (`planCard.ts`).
     */
    const planOpen = files.length === 0 && !as && sink.canPlan ? openPlanCard() : null;
    if (planOpen) {
      const { index: at, turn: card, plan } = planOpen;
      const input: PlanInput = inputOf(plan);
      const change = readPlanCardChange(lead, input, { reference, asOf });
      /*
       * The card is "it". "can you add it as plan maybe next year february?"
       * (owner, 27 October 2026) was answered "What should go on the
       * Planner, how much, and by when?" with the card right above it. Now:
       * a day or month said in the same breath changes it, with or without
       * "on" or "in", and "add it" adds it, as pressing the button would.
       */
      /*
       * "Make a goal for it" with the card open: the card carries the goal,
       * made when it is pressed, never before (owner, 27 October 2026: "it
       * will not do goal until it is actually created").
       */
      if (asksForGoal(lead)) {
        setDraft("");
        log(aiEvent("asked", "budget", { text: note }));
        const g = goalForPlan(input, { accounts: settings.accounts, plans: settings.plans ?? [], transactions, asOf });
        if (g.problems.length > 0) {
          say({ kind: "you", text: note });
          say({ kind: "assistant", text: `${g.problems.join(" ")} The card above is unchanged.`, from: "this device" });
          return;
        }
        const next: Plan = { ...makePlan({ ...input, setAside: false }, asOf, "ai"), id: plan.id, createdOn: plan.createdOn };
        const changedCard: Settling = {
          ...card,
          words: `${g.notes.join(" ")} The goal is made and the plan saved in it when you press Add to the planner.`,
          planner: { rows: [...planRows(next), { label: "Goal", value: `${g.name}${g.reuse ? "" : " (new)"}` }], save: { plan: next, action: "plan.create", summary: `Planned "${next.title}", ${formatMoney(next.amount)} ${byWhen(next)}, saved in the goal ${g.name}, from the chat.` }, goal: g },
        };
        recordCard(changedCard);
        setTurns((prev) => [...prev.filter((_, i) => i !== at), { kind: "you", text: note }, changedCard]);
        return;
      }
      const adds = asksToPlan(lead) || addsTheCard(lead);
      const whatIf = !adds && /\?\s*$|^\s*(?:what\s+(?:if|about)|how\s+about|kung|paano\s+kung)\b/i.test(lead);
      let nextInput: PlanInput = change?.input ?? input;
      const changed = [...(change?.changed ?? [])];
      const bare = (adds || whatIf) && !NO_DAY.test(lead) ? whenFor(lead, asOf) : null;
      if (bare && bare.due >= asOf && dueFor(bare.kind, bare.due) !== nextInput.due) {
        nextInput = { ...nextInput, due: dueFor(bare.kind, bare.due), dueKind: bare.kind };
        changed.push(whenOf({ due: nextInput.due, dueKind: bare.kind }).replace(/^S/, "s"));
      }
      if (adds) {
        setDraft("");
        log(aiEvent("asked", "budget", { text: note }));
        // A goal the card carries is made now, and the plan saved in it.
        const made = card.planner?.goal ? (sink.makeGoal?.(card.planner.goal) ?? null) : null;
        const saved: Plan = { ...makePlan(nextInput, asOf, "ai"), id: plan.id, createdOn: plan.createdOn, ...(made ? { goalId: made.id, wallet: made.name, setAside: false } : {}) };
        const summary = `Planned "${saved.title}", ${formatMoney(saved.amount)} ${byWhen(saved)}${made ? `, saved in the goal ${made.name}` : ""}, from the chat.`;
        sink.savePlan?.(saved, "plan.create", summary);
        planFocus.current = { id: saved.id, at: Date.now() };
        const done: Settling = { ...card, words: `Added to the Planner.${changed.length > 0 ? ` Changed first: ${changed.join(", ")}.` : ""} ${countsSentence(saved, asOf)}`, state: "applied", planner: { rows: planRows(saved), save: { plan: saved, action: "plan.create", summary } } };
        recordCard(done);
        setTurns((prev) => [...prev.filter((_, i) => i !== at), { kind: "you", text: note }, done]);
        log(aiEvent("accepted", "budget", { entry: `Plan ${saved.title}, ${formatMoney(saved.amount)}`, text: summary }));
        say({ kind: "assistant", text: `Added "${saved.title}", ${formatMoney(saved.amount)}, ${whenOf(saved).replace(/^S/, "s")}, to the Planner.${changed.length > 0 ? ` Changed first: ${changed.join(", ")}.` : ""} To change it, say so ("move it to march", "make it 90k"), or "remove it" to take it off.`, from: "this device", go: { screen: "planner", label: "the Planner" } });
        return;
      }
      if (whatIf && changed.length > 0) {
        // "What about december?": that month's view, and the card made to match it; nothing is saved.
        setDraft("");
        log(aiEvent("asked", "budget", { text: note }));
        const next: Plan = { ...makePlan(nextInput, asOf, "ai"), id: plan.id, createdOn: plan.createdOn };
        setTurns((prev) => prev.filter((_, i) => i !== at));
        say({ kind: "you", text: note });
        await aiFirst(note, planOpinion(next, planOpinionFacts(next)), { cards: [{ plan: next, words: `For this what-if: ${changed.join(", ")}. Nothing is saved until you add it. ${countsSentence(next, asOf)}` }] });
        return;
      }
      if (change) {
        setDraft("");
        log(aiEvent("asked", "budget", { text: note }));
        if (change.changed.length === 0) {
          say({ kind: "you", text: note });
          say({ kind: "assistant", text: `${change.already.join(" ")} The card above is unchanged; press Add to the planner when it looks right.`, from: "this device" });
          return;
        }
        const next: Plan = { ...makePlan(change.input, asOf, "ai"), id: plan.id, createdOn: plan.createdOn };
        const words = [`Changed: ${change.changed.join(", ")}.`, ...change.already, isSave(next) ? `No money moves until you move it into ${next.into}.` : "No money moves until you pay.", countsSentence(next, asOf)].join(" ");
        revisePlanCard(at, card, next, words, note);
        log(aiEvent("edited", "budget", { entry: `Plan ${next.title}, ${formatMoney(next.amount)}`, text: words }));
        return;
      }
      if (asksPlanOpinion(lead)) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "budget", { text: note }));
        await aiFirst(note, planOpinion(input, planOpinionFacts(plan)), { go: { screen: "planner", label: "the Planner" } });
        return;
      }
    }

    /*
     * "Add them", about the entries inside the last question.
     *
     * Read before anything else, because on its own it is two words that
     * mean nothing to any other reader here, and after this point every
     * branch would try to make an entry out of them.
     */
    if (entriesLeftBehind.current && wantsThoseEntries(note)) {
      const message = entriesLeftBehind.current;
      entriesLeftBehind.current = null;
      setDraft("");
      await send(message, "log");
      return;
    }

    /*
     * "add it", or what it was ("it was food"), straight after a difference
     * was found: the guess held back from that answer becomes the card. Any
     * other message lets it go, so a later "add it" means something else.
     */
    const heldGuess = heldDifference.current && Date.now() - heldDifference.current.at < 30 * 60_000 ? heldDifference.current.draft : null;
    heldDifference.current = null;
    if (heldGuess && files.length === 0 && !as) {
      /*
       * "add that as span spending to the last cash entry to before
       * December" (owner, 2 December 2026): the difference over the days it
       * went missing in, as one covering entry.
       */
      const spread = spreadForTheDifference(note, heldGuess, transactions);
      if (spread && "problem" in spread) {
        heldDifference.current = { draft: heldGuess, at: Date.now() };
        setDraft("");
        say({ kind: "you", text: note });
        say({ kind: "assistant", text: spread.problem, from: "this device" });
        log(aiEvent("answered", "add", { text: spread.problem, model: "this device" }));
        return;
      }
      if (spread) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        await offer(
          { draft: spread.draft, confidence: "medium", sourceRef: "the difference", adjustments: ["The difference found above, added because you asked.", spread.words] },
          spread.draft.description || note,
          true,
        );
        return;
      }
      const named = namedForTheDifference(note, heldGuess, reference);
      if (named || asksToAddTheDifference(note)) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        await offer(
          { draft: named ?? heldGuess, confidence: "medium", sourceRef: "the difference", adjustments: ["The difference found above, added because you asked."] },
          named ? note : (heldGuess.description || note),
          !named,
        );
        return;
      }
    }

    /*
     * "placed it, paid with gcash", "paid it from cash", after a bill, a fee
     * assessment or a checkout screen was read and nothing was added: its
     * card, as the answer said it would be.
     */
    const paper = heldPaper.current && Date.now() - heldPaper.current.at < 60 * 60_000 ? heldPaper.current.docs : null;
    if (paper && files.length === 0 && !as && saysItWasPaid(note) && note.trim().split(/\s+/).length <= 14) {
      heldPaper.current = null;
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      for (const doc of paper) {
        const card = paidDraftFor(doc, note, reference, asOf);
        // Already in the ledger: the card says so with the entry, so it is not added twice by mistake.
        const dueDay = doc.due ? paperDueDay(doc.due, asOf) : null;
        const found = dueDay ? paidAlready(doc, dueDay, transactions.filter((t) => t.date <= asOf), card.item) : null;
        const twice = found ? [`${pastDueWords(doc, dueDay!, found, asOf).split(" Nothing is added")[0]} Add this only if it is a second payment.`] : [];
        await offer(
          { draft: card, confidence: "medium", sourceRef: "the picture above", adjustments: [...twice, "From the picture above, now that you say it was paid."] },
          note,
          true,
        );
      }
      return;
    }

    /*
     * "Add it again", straight after a card was thrown away: that card, as it
     * was. 4 October 2026: it went to the model, which said it could not add
     * entries and made a different one (Online Buy, "spending online") in
     * place of the load the picture showed.
     */
    if (files.length === 0 && !as && /^\s*(?:ok(?:ay)?|pls|please|sige)?[\s,]*(?:add|save|log|record|put)\s+(?:it|that|this|that one)\s+(?:again|back)\b|^\s*re-?add\b/i.test(note)) {
      const lastCard = [...turns].reverse().find(isOffer);
      if (lastCard && lastCard.state === "discarded") {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const again = lastCard.live ?? lastCard.proposal.draft;
        await offer({ ...lastCard.proposal, draft: again, adjustments: [...lastCard.proposal.adjustments.filter((a) => !/^Added again/.test(a)), "Added again, as it was before you discarded it."] }, lastCard.proposal.said ?? again.description, false);
        return;
      }
    }

    /*
     * "Add it", about the entry the last answer worked out ("Entry:" line).
     * Its card is offered with the answer; this brings it back after a
     * discard, or on a device that read the answer before this existed.
     */
    if (files.length === 0 && !as && wantsThoseEntries(note)) {
      const answered = [...turns].reverse().find((t) => t.kind === "assistant" && entryLineIn(t.text));
      if (answered && answered.kind === "assistant") {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        if (await offerFromAnswer(answered.text)) return;
      }
    }

    /*
     * Safe to spend, and "that's a question" after one read as something else.
     *
     * 5 and 6 October 2026: "Make me a breakdown of how much i can spend
     * today" was drawn as an empty chart three times, "remove the subscription
     * and bills" was told Settings are the owner's, and the budget's pace was
     * given as what was safe. The figures are the Dashboard's (`safeAsk.ts`),
     * handed to the model, which answers; the device says them when no model
     * does. "Thats a question" then answers the message before it, and any
     * card it wrongly made is put aside.
     */
    const answerSafe = async (question: string): Promise<void> => {
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
      // Their own money beside what is borrowed, in the spending wallets (`borrowed.ts`).
      const lent = borrowedMoney(transactions, debts, [...reference.wallets, ...reference.savings]);
      const ownMoney =
        lent.inHand > 0
          ? {
              own: ownIn(lent, reference.wallets, (w) => walletBalance(transactions, w)),
              borrowed: reference.wallets.reduce((s, w) => s + (lent.byAccount.get(w) ?? 0), 0),
              from: lenderNames(new Map([...lent.byLender].filter(([id]) => debts.find((d) => d.id === id)?.form !== "pass-through")), debts),
            }
          : null;
      /*
       * A run of days asked about ("from oct 15 to oct 20"): what is safe over
       * it, each day at its figure, and with nothing spent before it starts
       * (`safeOverDays`, 12 October 2026).
       */
      const over =
        brief.safe && daysAskedAbout(question, asOf)
          ? (() => {
              const w = daysAskedAbout(question, asOf)!;
              const o = safeOverDays(brief.safe, asOf, w.from, w.to);
              // A run past the month's end is worked out to its last day only, and said so (B4).
              const cut = o && o.to < w.to ? ` That is to ${formatMedium(o.to)}; the days after it depend on the money that comes in next month.` : "";
              const name = o && (o.from !== w.from || o.to !== w.to) ? `${formatMedium(o.from)} to ${formatMedium(o.to)}` : w.name;
              return o
                ? o.saving > o.keeping
                  ? `**${name}, ${o.days} ${o.days === 1 ? "day" : "days"}: ${formatMoney(o.keeping)}** if every day until then keeps to its figure; ${formatMoney(o.saving)} if nothing more is spent before it starts.${cut}`
                  : `**${name}, ${o.days} ${o.days === 1 ? "day" : "days"}: ${formatMoney(o.keeping)}**, every day keeping to its figure.${cut}`
                : `${w.name} is past this month's last day, and what will be safe then depends on the money that comes in by then.`;
            })()
          : "";
      /*
       * Money held for someone sits in the wallets and safe to spend counts it
       * (handoff 7.11, kept on purpose): said by name, borrowed or not, so it
       * is never spent without knowing (12 October 2026 audit, B1).
       */
      const heldIds = [...lent.byLender].filter(([id, v]) => v > 0 && debts.find((d) => d.id === id)?.form === "pass-through");
      const heldWords =
        lent.heldForOthers > 0
          ? `${formatMoney(lent.heldForOthers)} in your accounts is held for ${[...new Set(heldIds.map(([id]) => debts.find((d) => d.id === id)?.counterparty.trim() || debts.find((d) => d.id === id)?.name || "someone"))].join(" and ") || "someone else"}: it is theirs, and safe to spend counts it, so keep that much back.`
          : "";
      /*
       * "What if I didn't spend yesterday?": today's share worked out again as
       * if yesterday's spending were still in the wallets (12 October 2026
       * audit, A9). Unspent money carries over, so this is the figure.
       */
      const yesterdayAsked = /\b(?:didn'?t|did not|hadn'?t|had not|not|never|no)\s+(?:spen[dt]|gastos)\b[^.?!]*\byesterday\b|\byesterday\b[^.?!]*\b(?:didn'?t|did not|hadn'?t|had not|not)\s+spen[dt]\b/i.test(question);
      const ifNotYesterday = (() => {
        if (!yesterdayAsked || !brief.safe) return "";
        const y = addDays(asOf, -1);
        const spentY = wholeRows(reportRows)
          .filter((t) => t.date === y && reference.wallets.includes(t.fromWallet) && t.type === "Spending" && t.category === "Spending")
          .reduce((sum, t) => sum + t.total, 0);
        // Nothing went yesterday: what carried over is said below (`carryWords`), never "today is unchanged".
        if (spentY <= 0) return "";
        const then = dayFigures(brief.safe.safe + spentY, brief.safe.spentToday, brief.safe.daysLeft);
        return `Had you spent nothing yesterday (${formatMoney(spentY)} went), ${formatMoney(brief.safe.safe + spentY)} would be safe now and today's figure would be ${formatMoney(then.perDay)} instead of ${formatMoney(brief.safe.perDay)}: unspent money carries over to the days after it.`;
      })();
      /*
       * What yesterday's unspent share did, and what using it today would
       * leave (`carryWords`): "I didn't spend yesterday, should it be 72?"
       * was told "today's allowance is unchanged" (15 October 2026).
       */
      const carry = brief.safe && (yesterdayAsked || asksCarryOver(question)) ? carryWords(brief.safe, yesterdayOf({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf }), formatMoney).join(" ") : "";
      // "What happens to it when next month sets in?" is answered first (25 October 2026).
      const nextAsked = brief.safe && asksNextMonth(question, asOf) ? nextMonthWords(nextMonthStart({ transactions: reportRows, reference, budgets, debts, asOf }, brief.safe)) : "";
      // Every part the month keeps back, step by step, so an answer never leaves one out (17 December 2026).
      const ladder = (() => {
        const needs = monthNeeds(brief);
        return needs ? `What the month needs, step by step:\n${needsWords(needs, formatMoney, leftOutIn(question), MONTH_NAMES[Number(asOf.slice(5, 7)) - 1] ?? "This month")}` : "";
      })();
      const words = [nextAsked, over, ifNotYesterday, carry, safeWords(brief, rateIn(question), ownMoney), heldWords, ladder].filter(Boolean).join("\n\n");
      setBusy(true);
      try {
        await askQuestion(
          question,
          false,
          {
            text: `Safe to spend, worked out by the app exactly as the Dashboard shows it: the spending wallets less the bills, subscriptions and debt payments still to pay this month; today's share less what today already spent; then a day from tomorrow; the spending budget said apart, as the plan. Answer with these figures, today's first. If the message proposes its own figure a day, say whether it fits, using the line that checks it. Never answer with the budget's pace in place of these. When they ask what happens to money not spent, or say they did not spend, answer with the carry-over lines and their figures as they are: unspent money is never lost and never "unchanged", it is spread over the days left, and the owner may use it today instead. When they ask about next month, answer with the From 1 lines first: nothing resets on the 1st.\n${words}`,
            fallback: words,
          },
          // "Safe to spend as a pie": the picture with the words (9 November 2026 sweep).
          wantsChart(question) && !noPicture(question) ? chartsFor(`safe to spend chart ${/\b(?:pie|donut|doughnut)\b/i.test(question) ? "pie" : ""}`.trim(), { money: "safe" }, null) : [],
        );
      } finally {
        setBusy(false);
      }
    };
    const remark = files.length === 0 && !as && saysItWasAStatement(note);
    if (files.length === 0 && !as && (saysItWasAQuestion(note) || remark)) {
      const before = [...turns]
        .reverse()
        .find((t): t is Said => t.kind === "you" && !saysItWasAQuestion(t.text) && !saysItWasAStatement(t.text) && !/^\s*\/\//.test(t.text) && t.text.trim() !== "");
      if (before) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        // A card or a waiting question it wrongly made goes, without a word: the answer is what was asked.
        if (pending) setPending(null);
        // Only when every open card came from that message: one left open from before stays.
        const from = turns.lastIndexOf(before);
        const open = turns.map((t, i) => ({ open: closedCard(t) !== null, i })).filter((x) => x.open);
        if (open.length > 0 && open.every((x) => x.i > from)) discardEveryOpen(note);
        if (!remark && asksSafeToSpend(before.text)) {
          await answerSafe(before.text);
          return;
        }
        /*
         * A plan said, then "I am asking": an opinion on it, from the figures,
         * never the summary the model's absence gives. The price is asked for
         * only as the way to add it (owner, 27 October 2026).
         */
        const wished = !remark ? readPlanIntent(before.text, { reference, transactions, asOf, debtNames: debts.flatMap((d) => [d.name, d.counterparty]) }) : null;
        if (wished?.kind === "later" && wished.plans.length === 1) {
          const input = wished.plans[0]!;
          if (input.amount === null) {
            pendingPlan.current = { input, dueSaid: wished.dueSaid, at: Date.now(), asked: true };
            lastWish.current = { input, at: Date.now() };
            const text = wishOpinion(input, planOpinionFacts(input.due === NO_DATE ? { ...input, due: lastOfMonth(nextOf(asOf).year, nextOf(asOf).month) } : input), wished.hint, { readAs: readAsWords(input, before.text) });
            await aiFirst(before.text, text, { go: { screen: "planner", label: "the Planner" } });
            return;
          }
          if (sink.canPlan) {
            const plan = makePlan(input, asOf, "ai");
            await aiFirst(before.text, planOpinion(plan, planOpinionFacts(plan), undefined, { readAs: readAsWords(plan, before.text) }), {
              cards: [{ plan, words: `A new plan${(plan.dueKind ?? "day") === "day" ? "" : ` for ${whenOf(plan).replace(/^S/, "s")}`}, if you want it. ${countsSentence(plan, asOf)}` }],
            });
            return;
          }
        }
        setBusy(true);
        try {
          // A remark is answered as one: never a file, a card or an entry.
          await askQuestion(remark ? `${before.text}\n(They say this was a remark, not a question or a request: reply to it as a remark.)` : before.text, false);
        } finally {
          setBusy(false);
        }
        return;
      }
    }
    /*
     * "What needs attention?": the bell's own findings, most urgent first,
     * handed to the model as the worked answer. Without them it made up its
     * own figures (backup of 12 October 2026: flagged "not a figure this app
     * worked out").
     */
    if (files.length === 0 && !as && /\b(?:what\s+needs\s+(?:my\s+)?attention|anything\s+(?:i\s+should|to)\s+(?:watch|worry|fix|check)|what\s+should\s+i\s+(?:watch|worry\s+about|fix|check)|any\s+(?:problems?|issues?|warnings?|alerts?)|(?:my|any|the)\s+notifications?|what\s+(?:are\s+)?(?:my\s+)?notifications?|anything\s+urgent|what(?:'s|\s+is)\s+urgent|the\s+bell)\b/i.test(ruled)) {
      const found = financeAlerts({
        transactions: reportRows,
        accounts: settings.accounts,
        budgets,
        debts,
        bills: billStatuses(transactions, reference, asOf),
        lowBalanceThreshold: settings.lowBalanceThreshold,
        asOf,
        spendingTypes: reference.spendingTypes,
        safe: monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf }).safe,
      });
      const order = { over: 0, warn: 1, info: 2 } as Record<string, number>;
      /*
       * What has a date comes first, whatever its level: the subscription due
       * in two days was cut for two "reached zero" patterns (19 October 2026
       * audit). Patterns last.
       */
      const dated = (a: (typeof found)[number]): number => (a.area === "bills" || a.id.startsWith("debt-") ? 0 : a.area === "pattern" ? 2 : 1);
      const top = [...found].sort((x, y) => dated(x) - dated(y) || (order[x.level] ?? 3) - (order[y.level] ?? 3) || y.weight - x.weight).slice(0, 6);
      const words = top.length > 0 ? top.map((a) => `- ${a.title}. ${a.detail}`).join("\n") : "Nothing needs attention: the app has no warnings for you right now.";
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      setBusy(true);
      try {
        await askQuestion(note, false, { text: `What needs attention, as the app found it (the bell), most urgent first. Answer from these only, in order, and say what to do about each:\n${words}`, fallback: words });
      } finally {
        setBusy(false);
      }
      return;
    }
    /*
     * "how many times did I change my budget": the history, counted by the
     * app, never budget advice (12 October 2026).
     */
    if (files.length === 0 && !as && asksBudgetHistory(ruled)) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      const words = budgetChangeWords(budgets, asOf).join("\n");
      setBusy(true);
      try {
        await askQuestion(note, false, { text: `Every change to a budget or limit made in the app, counted by the app; answer from these, the count first:\n${words}`, fallback: words });
      } finally {
        setBusy(false);
      }
      return;
    }
    /*
     * "I earned 10k, adjust my budget": the budget against the money that
     * came in, worked out by the app (`incomeBudget.ts`), so a raise and a
     * saving are never the same peso (owner, 12 October 2026).
     */
    /*
     * Not when it asks about another month, or for a recommendation held to
     * an income it names: "what budget do you recommend for november if I
     * only expect 8000" got October's money-in figures (19 October 2026 audit).
     */
    /*
     * The month's figures asked plainly: the biggest expense, over or within
     * the budget, what is left of it, the savings, what was kept. Said from
     * the screens' own figures, model or no model (`quickAsk.ts`, 27 October
     * 2026 sweep: these got the month's summary, and "magkano natitira sa
     * budget ko?" next month's suggested budget).
     */
    /*
     * Not a picture asked for by name: "chart my maya balance" was answered
     * as one figure (9 November 2026 sweep). The chart route draws it.
     */
    /*
     * Spending still to come: "Can you show me a list of future spending"
     * was read as this month's spending, answered by the model adding the
     * plans up itself, and "Pie" then drew November (owner, 9 November
     * 2026). Worked out here, every total the app's own, and drawn beside
     * the words; "pie" or "bars" next redraws this.
     */
    /*
     * "Since I stopped Netflix and Spotify, how much have I saved?": each one
     * named, looked up, and the question corrected where the ledger says
     * otherwise. Spotify was still paid, Netflix had not been paid in over
     * a year, and the answer counted both as saved, Netflix at Office's
     * price (10 November 2026; domain/subscriptionStops.ts).
     */
    /*
     * "Earning" straight after "Yearly spending in graph": the same window
     * and grouping, measured the other way (`bareMeasure`). It drew November's
     * income by item (10 November 2026).
     */
    const chartBefore = turns.slice(-4).reverse().find(isChart)?.chart;
    if (files.length === 0 && !as && pending === null && chartBefore && !chartBefore.measure && !chartBefore.against && bareMeasure(ruled)) {
      const carried = `${ruled.trim()}${chartBefore.title.replace(/^[^,]*?(?=\s+by\s)/i, "")}`;
      const drawn = chartsFor(carried, localHint(carried, reference.credits ?? []), null).filter((c) => !oneBar(c));
      // Already on screen ("income vs spending", then "Earning"): said where, not drawn again (`drawnAlready`).
      if (drawn.length > 0 && drawn.every(drawnAlready)) {
        setDraft("");
        say({ kind: "you", text: note });
        say({ kind: "assistant", text: alreadyDrawnWords(drawn), from: "this device" });
        return;
      }
      if (drawn.length > 0) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "insights", { text: note }));
        await aiFirst(note, chartsWorked(drawn, chartAsText), {
          where: "insights",
          charts: drawn,
          rules: `The message follows the chart before it ("${chartBefore.title}"): the same periods and grouping, measured the way the message says. The app worked out the chart below for it. Answer with these figures, in your own words and briefly, the latest period's place among the others first: never add figures up yourself. Never write a Plan line or an Entry line.`,
        });
        return;
      }
    }
    const billNames = [...reference.bills, ...reference.subscriptions];
    if (files.length === 0 && !as && pending === null && !isEssay(note) && !plainlyDone(note) && asksSubscriptionStops(ruled, billNames)) {
      const words = subscriptionStopWords(subscriptionStops(subscriptionsNamed(ruled, billNames), reportRows, settings.stopped ?? [], asOf), asOf);
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "budget", { text: note }));
      await aiFirst(note, words, {
        where: "budget",
        rules: `The app looked up each bill and subscription the message names, in the ledger and in Settings, for this message. Today is ${formatMedium(asOf)}. When the message says something these do not show (one it calls stopped that is still being paid, or a saving that never happened), say so first, plainly and kindly. Then answer what was asked with these figures only: never add figures up yourself, and never use one item's price for another. Never write a Plan line or an Entry line.`,
      });
      return;
    }
    if (files.length === 0 && !as && pending === null && !isEssay(note) && !plainlyDone(note) && asksUpcoming(ruled)) {
      const u = upcomingNow();
      const next = nextOf(asOf);
      const usual = forecastFor(next.year, next.month);
      const words = upcomingWords(u, asOf, usual ? { name: `${MONTH_NAMES[next.month - 1] ?? ""} ${next.year}`, total: usual.spending + usual.billsSubs } : null);
      const drawn = noPicture(note) ? null : buildUpcomingChart(u, /\b(?:pie|donut|doughnut|circle)\b/i.test(ruled));
      if (!drawn && u.lines.length > 0) drawnNext.current = { question: "spending still to come", at: Date.now() };
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "budget", { text: note }));
      await aiFirst(note, words, {
        where: "budget",
        go: { screen: "planner", label: "the Planner" },
        charts: drawn ? [{ ...drawn, asked: "spending still to come" }] : [],
        rules: `The app worked out the spending still to come below, from the Planner, the bills, the allocations and the debts, for this message. Today is ${formatMedium(asOf)}. Answer with these figures and these totals, in your own words and briefly: never add figures up yourself. Plans with no date are not set aside anywhere; say so when there are some. Never write a Plan line or an Entry line.`,
      });
      return;
    }
    /*
     * "Biggest spending day this month", "most expensive purchase", "did I
     * spend more on food or treats": each worked out here and drawn where a
     * picture helps. They drew spending by kind, went to the model, or said
     * a line about an earlier chart (9 November 2026 sweep).
     */
    if (files.length === 0 && !as && pending === null && !isEssay(note) && !plainlyDone(note)) {
      const either = eitherAsked(ruled, knownItems);
      const day = !either && asksBiggestDay(ruled);
      const dearest = !either && !day && asksDearest(ruled);
      if (either || day || dearest) {
        const w = windowOf(ruled, asOf);
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "insights", { text: note }));
        if (either) {
          const charts = noPicture(note) ? [] : chartsFor(`${either.join(" and ")} ${w.name}`, { by: "item" }, null);
          await aiFirst(note, eitherWords(either, reportRows, w), { where: "insights", charts, rules: "The app worked out the two kinds below, for this message. Answer which was more and by how much, with these figures: never add figures up yourself. Never write a Plan line or an Entry line." });
          return;
        }
        if (day) {
          const charts = chartsFor(`spending daily ${w.name}`, { by: "day" }, null);
          const top = charts[0] ? [...charts[0].rows].sort((a, b) => b.value - a.value)[0] : undefined;
          const words = charts[0] && top ? `**${top.label} was the biggest spending day in ${w.name}: ${formatMoney(top.value)}.** ${chartReading(charts[0])}` : `Nothing was spent in ${w.name}.`;
          await aiFirst(note, words, { where: "insights", charts: noPicture(note) ? [] : charts, rules: "The app worked out the days below, for this message. Answer with these figures: never add figures up yourself. Never write a Plan line or an Entry line." });
          return;
        }
        await aiFirst(note, dearestWords(reportRows, w), { where: "insights", rules: "The app found the largest entries below, for this message. Answer with them as they are. Never write a Plan line or an Entry line." });
        return;
      }
    }
    /*
     * "Which day do I spend the most": by day of the week, over the window
     * said or the last twelve weeks. It drew spending by kind (9 November
     * 2026 sweep).
     */
    if (files.length === 0 && !as && pending === null && !isEssay(note) && !plainlyDone(note) && asksWeekday(ruled)) {
      const said = saysWindow(ruled) ? windowOf(ruled, asOf) : null;
      const from = said?.from ?? addDays(asOf, -83);
      const to = said?.to ?? asOf;
      const name = said?.name ?? "the last 12 weeks";
      const split = weekdaySplit(reportRows, from, to);
      const picture = noPicture(note) ? null : buildWeekdayChart(split, name);
      const words = weekdayWords(split, name);
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      await aiFirst(note, words, {
        where: "insights",
        charts: picture ? [{ ...picture, asked: `spending by day of the week ${name}` }] : [],
        rules: "The app worked out spending by day of the week below, for this message. Answer with these figures, briefly, and say what the pattern suggests in one sentence: never add figures up yourself. Never write a Plan line or an Entry line.",
      });
      return;
    }
    /*
     * Wants and needs asked about: "how much did I spend on wants vs needs",
     * "how much did I spend on bad stuff". The first went to the model with
     * nothing worked out and the second searched the descriptions for "bad
     * stuff" (9 November 2026 sweep). By the owner's own marks, said and
     * drawn. A chart of one side alone ("a trend of my bad spending") is
     * the chart route's.
     */
    const sideAsked = necessityAsked(ruled);
    if (files.length === 0 && !as && pending === null && !isEssay(note) && !plainlyDone(note) && (asksBoth(ruled) || (sideAsked && !wantsChart(ruled)))) {
      const w = windowOf(ruled, asOf);
      const split = necessitySplit(reportRows, w.from, w.to, reference.spendingTypes);
      const side = asksBoth(ruled) ? null : sideAsked;
      const total = split.needs + split.wants + split.emergency + split.unmarked;
      const sideTotal = side ? (side.label === "Wants" ? split.wants : split.needs) : 0;
      const lead = side ? `**${side.label} in ${w.name}: ${formatMoney(sideTotal)}${total > 0 ? `, ${Math.round((sideTotal * 100) / total)}% of day-to-day spending` : ""}.**` : "";
      const words = [lead, necessityWords(split, w.name)].filter(Boolean).join("\n");
      const picture = noPicture(note) ? null : buildNecessityChart(split, w.name, /\b(?:pie|donut|doughnut)\b/i.test(ruled));
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      await aiFirst(note, words, {
        where: "insights",
        charts: picture ? [{ ...picture, asked: `needs and wants ${w.name}` }] : [],
        rules: `The app worked out the split below by the owner's own marks on each kind of spending, for this message. Answer with these figures and shares, briefly, and say which kinds count as wants when it helps: never add figures up yourself. Never write a Plan line or an Entry line.`,
      });
      return;
    }
    /*
     * "How long will my money last", worked out here: the wallets after what
     * is still due, at the pace of the last thirty days (9 November 2026
     * sweep: it went to the model with nothing worked out).
     */
    if (files.length === 0 && !as && pending === null && !isEssay(note) && !plainlyDone(note) && asksRunway(ruled)) {
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
      if (brief.safe) {
        const words = runwayWords(brief.safe, recentPace(reportRows, asOf), asOf);
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "budget", { text: note }));
        await aiFirst(note, words, { where: "budget", go: { screen: "dashboard", label: "Dashboard" }, rules: `The app worked out how long the money lasts below, for this message. Today is ${formatMedium(asOf)}. Answer with these figures and days, briefly: never work out a figure or a date yourself. Never write a Plan line or an Entry line.` });
        return;
      }
    }
    const quickChartAsked = wantsChart(ruled) && !noPicture(ruled);
    const quickRead = files.length === 0 && !as && pending === null && !isEssay(note) && !plainlyDone(note) ? readQuickAsk(ruled, knownItems, [...reference.wallets, ...reference.savings]) : null;
    const quick =
      (quickRead && quickChartAsked && (quickRead.kind === "balance" || quickRead.kind === "worth" || quickRead.kind === "savings")) ||
      // Two periods asked about are a comparison, and "biggest spending day" is a day: neither is the quick answer's (9 November 2026 sweep).
      (quickRead && (comparedPeriods(ruled, asOf) !== null || asksBiggestDay(ruled))) ||
      /*
       * "How much bank interest i earn this month?" names one source: its own
       * figure, worked out by the earnings reader below. "I mean my total
       * income +debt" puts borrowing beside income, which the month's income
       * leaves out. Each was answered with the whole month's income on a
       * chart (owner, 24 November 2026: "it keep showing me the income chart
       * like i didn't ask for it").
       */
      (quickRead?.kind === "received" && ((readEarnAsk(ruled, reference.revenueCategories, asOf)?.only ?? null) !== null || /\b(?:debts?|borrow\w*|loans?|utang|credit)\b/i.test(ruled))) ||
      // "My usable balance without the plans" is safe to spend before plans, not the wallets' balance (8 December 2026).
      (quickRead?.kind === "balance" && asksBeforePlans(ruled))
        ? null
        : quickRead;
    if (quick) {
      const y = Number(asOf.slice(0, 4));
      const m = Number(asOf.slice(5, 7));
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: y, month: m, asOf });
      const savingsNames = new Set(reference.savings);
      const reply = quickAnswer(
        quick,
        {
          brief,
          name: `${MONTH_NAMES[m - 1] ?? ""} ${y}`,
          transactions: reportRows,
          debts,
          asOf,
          savings: reference.savings.map((a) => ({ name: a, holds: walletBalance(transactions, a) })),
          movedToSavings: transactions.filter((r) => r.type === "Transfer" && savingsNames.has(r.toWallet) && r.date.startsWith(asOf.slice(0, 7)) && r.date <= asOf).reduce((s, r) => s + r.amount, 0),
          // The top bar's own figures: each wallet, and net worth (`netWorth`).
          wallets: reference.wallets.map((w) => ({ name: w, holds: walletBalance(transactions, w) })),
          worth: netWorth(totalWalletBalance(transactions, reference.wallets), totalSavingsBalance(transactions, reference.savings), positionsOf(debts, transactions, asOf)),
        },
        formatMoney,
      );
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "budget", { text: note }));
      const place: GoPlace | null =
        quick.kind === "budget"
          ? { screen: "budget", label: "Budget" }
          : quick.kind === "biggest" || quick.kind === "received"
            ? { screen: "insights", label: "Insights" }
            : quick.kind === "recurring"
              ? { screen: "settings", label: "Settings, Categories", tab: "categories" }
              : quick.kind === "balance" || quick.kind === "worth"
                ? { screen: "dashboard", label: "Dashboard" }
                : null;
      /*
       * The picture of it, drawn beside the words without being asked when it
       * shows the answer better (owner, 9 November 2026): where the money
       * went as shares, what came in by source, the budget against spending,
       * what each account holds. One wallet's balance is one figure, said
       * alone.
       */
      const quickChart = ((): Chart[] => {
        if (noPicture(note) || presentationFor(note) === "text") return [];
        const month = quick.kind === "received" ? (quick.month === "last" ? "last month" : "this month") : "";
        const asked =
          quick.kind === "biggest"
            ? ruled
            : quick.kind === "received"
              ? `income by item ${month}`
              : quick.kind === "budget"
                ? "budget against spending this month chart"
                : quick.kind === "balance" && quick.wallet === null
                  ? "balance of each account"
                  : null;
        if (!asked) return [];
        const hint = quick.kind === "biggest" ? (mergeHint(localHint(asked, reference.credits ?? []), null, asked, reference.credits ?? []) ?? { by: "item" as const }) : localHint(asked, reference.credits ?? []) ?? (quick.kind === "received" ? { by: "item" as const, money: "income" as const } : null);
        return chartsFor(asked, hint, null).filter((c) => c.rows.length > 1 || c.measure !== undefined);
      })();
      // AI first, as every question is: the model says the app's figures; these words are the fallback (3 November 2026).
      await aiFirst(note, reply, { ...(place ? { go: place } : {}), charts: quickChart, rules: `The app worked out the answer below from the ledger and the screens' own figures, for this message. Today is ${formatMedium(asOf)}. Answer what they asked first, in your own words and briefly, using only the figures written below: do no arithmetic of your own. Never write a Plan line or an Entry line.` });
      return;
    }
    const askedMonth = adviceMonthIn(ruled, asOf);
    const aboutAnotherMonth = (askedMonth !== null && (askedMonth.year !== Number(asOf.slice(0, 4)) || askedMonth.month !== Number(asOf.slice(5, 7)))) || /\bnext\s+month\b/i.test(ruled);
    const plansFromIncome = expectedIncomeIn(ruled) !== null && asksBudgetAdvice(ruled);
    if (files.length === 0 && !as && asksIncomeBudget(ruled) && !aboutAnotherMonth && !plansFromIncome && !readIncomePlan(ruled) && !readBudgetMove(ruled)) {
      const y = Number(asOf.slice(0, 4));
      const m = Number(asOf.slice(5, 7));
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: y, month: m, asOf });
      const ib = incomeBudget({ transactions: reportRows, reference, plan: budgets[String(y)], year: y, month: m, safe: brief.safe ? brief.safe.safe : null, spendable: brief.safe ? spendable(brief.safe) : null, plans: brief.safe?.reservedPlans, spent: assessMonthFor(reportRows, budgets, y, m).spending.spent, asOf });
      if (ib) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        // The newest budget answer: "add that" after it means this, never an older recommendation (19 October 2026).
        incomeAnswered.current = note;
        lastAdvice.current = null;
        const words = [...incomeBudgetWords(ib, MONTH_NAMES[m - 1] ?? "this month"), "Split it here, say \"add the money that came in to my budget, keep 2000 for savings\", or on the Budget screen under Budget and your money: it checks each part before it saves."].join("\n");
        setBusy(true);
        try {
          await askQuestion(note, false, {
            text: `The budget against the money that came in, worked out by the app. Answer from these, suggest a split that keeps to them, and never add a saving to the spending budget:\n${words}`,
            fallback: words,
          });
        } finally {
          setBusy(false);
        }
        return;
      }
    }
    /*
     * "I expect 10k salary on the 7th, will I have money the first week,
     * should I loan?": the money until it arrives, worked out by the app
     * (`bridgeAsk.ts`), and its follow-ups: "what can you recommend, I have
     * subscriptions and gas to cover", "that's confusing, fix your response".
     */
    const bridge = files.length === 0 && !as && !/^\s*\/\//.test(note) ? readBridgeAsk(note, asOf) : null;
    /*
     * Only straight after that answer, and only about it. It held for eight
     * turns and took any "how much" or "what can": "How much did I spend this
     * month?" and the Needs review question were each given the salary
     * answer again (20 October 2026 replay).
     */
    const lastYou = [...turns].reverse().find((t): t is Said => t.kind === "you")?.text ?? "";
    const lastBridge = bridgeRef.current && lastYou === bridgeRef.current.asked ? bridgeRef.current : null;
    const aboutBridge =
      (/\b(?:recommend\w*|cover|first week|subscriptions?|gas|food|loan|borrow|confus\w*|fix (?:your|the|that) (?:response|answer)|(?:until|before) (?:the |my )?(?:salary|allowance|pay\w*))\b/i.test(note) ||
        (note.split(/\s+/).length <= 6 && /\b(?:explain|again|why|how come|so what)\b/i.test(note))) &&
      !/\b(?:database|review|earn\w*|income|this month|last month|budget|chart|pie|trend|delete|edit)\b/i.test(note);
    const bridgeFollow = !bridge && lastBridge && files.length === 0 && !as && note.split(/\s+/).length <= 30 && aboutBridge ? lastBridge : null;
    if (bridge || bridgeFollow) {
      const ask: BridgeAsk = bridge ?? { ...bridgeFollow!.ask, said: `${bridgeFollow!.ask.said ?? ""} ${note}` };
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      bridgeRef.current = { ask, asked: note };
      const held = monthAllocations(reference.allocations, reportRows, asOf.slice(0, 7), asOf).lines.map((l) => ({ name: l.name, kind: l.line.kind, held: l.held }));
      const words = bridgeAnswer(ask, { transactions: reportRows, reference, debts, stopped: settings.stopped ?? [], asOf, allocations: held });
      setBusy(true);
      try {
        await askQuestion(note, false, {
          text: `The money from today until the income they expect arrives, worked out by the app from their wallets, the bills and subscriptions due before it, and their debt lines. Answer with these figures in short, plain sentences, the figure a day first. The wallets hold what is written here: never call them empty. Never say a payment is due when nothing is owed. Never cover days before the money arrives with money that has not arrived yet.${bridgeFollow ? " This follows up the same question: answer what this message asks from the same figures." : ""}\n${words}`,
          fallback: words,
        });
      } finally {
        setBusy(false);
      }
      return;
    }
    // A budget for a day or a week is what is safe to spend over it, never next month's budget (`asksShortBudget`).
    /*
     * "Should I eat outside tomorrow?": the day's figure against what a meal
     * usually costs, worked out here. The model answered it from an earlier
     * answer's figure, PHP 51.97, no longer true (19 October 2026).
     */
    const eatOut = files.length === 0 && !as ? readEatOutAsk(note) : null;
    if (eatOut) {
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
      if (brief.safe) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const reply = eatOutAnswer(eatOut, { today: brief.safe.perDay, after: brief.safe.perDayAfter, daysLeft: brief.safe.daysLeft }, mealPrice(everydayPrices(reportRows, asOf)), formatMoney);
        say({ kind: "assistant", text: reply, from: "this device" });
        log(aiEvent("answered", "add", { text: reply, model: "this device" }));
        return;
      }
    }

    /*
     * Allocations (docs/17 A8): "how much is left for gas", "my allocations",
     * and "if I spend what I allocated, is it still safe to spend?" (owner, 8
     * November 2026). Worked out here from the Budget card's figures; the
     * model words them when one is on.
     */
    /*
     * An allocation added, changed, extended, stopped, removed, put back or
     * marked done, said in words (docs/17 A9; owner, 9 November 2026: "ai
     * should able to do it"). Read here, worked out by the same function
     * Budget uses, and shown as a card: nothing changes until it is pressed.
     * Questions and what-ifs are not read as changes; they go on below.
     */
    /*
     * A talk about one allocation carries on in the messages after it: "gym
     * budget" and "the budget" in it mean the allocation, and "how much to
     * add?" or "what are you proposing?" are about it (`allocationAsk.ts`,
     * owner's chat of 10 November 2026).
     */
    const liveLines = monthAllocations(reference.allocations, reportRows, monthOfDay(asOf), asOf).lines.map((l) => l.line);
    const recentTurns = turns.slice(-10);
    const talkedLine = lineTalkedAbout(recentTurns.filter((t): t is Said => isSaid(t) && t.kind === "you").map((t) => t.text), liveLines);
    /*
     * "change the gym allocation", just after an answer that said to type
     * it with a figure: the command it suggested, figure and all.
     */
    const lastModelAnswer = [...turns].reverse().find((t): t is Said => isSaid(t) && t.kind === "assistant" && !/^this device/i.test(t.from ?? ""));
    const completed = files.length === 0 && !as && lastModelAnswer ? completedCommand(note, lastModelAnswer.text) : null;
    const mended = withCommandWordsFixed(completed ?? note);
    const allocationTalk =
      liveLines.length > 0 &&
      (/\ballocat/i.test(mended) ||
        recentTurns.some((t) => (isChart(t) && t.chart.measure === "allocation") || (t.kind === "settle" && Boolean((t as { allocation?: unknown }).allocation)) || (isSaid(t) && t.kind === "you" && /\ballocat/i.test(withCommandWordsFixed(t.text)))));
    // Read with its typos mended ("alloaction"): what is shown and stored is still `note`.
    const allocNote = files.length === 0 && !as ? allocationMeant(mended, liveLines, allocationTalk ? talkedLine : null) : note;
    const safeNow = (): number | undefined => monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf }).safe?.safe;
    if (files.length === 0 && !as && pending === null && !isEssay(note)) {
      const read = readAllocationChange(allocNote, { lines: settings.allocations ?? [], reference, transactions, asOf, ...(/\ballocat/i.test(allocNote) ? { safe: safeNow() } : {}) });
      /*
       * "can you make it until the months end? like the gym allocation" asks
       * what it takes to last the month, and was answered "What should change
       * on Gym?" (10 November 2026). With nothing to change read, it is a
       * question, answered below with what lasting the month takes.
       */
      /*
       * And in a talk about one line, a request the reader cannot finish
       * ("can you make a alloaction per week ... the week that already used
       * and the week still covered") is about that line: answered below,
       * week by week, rather than asked "for which kind of spending?".
       */
      const unfinished = read?.kind === "ask";
      /*
       * Asking for help with where the money goes ("Help me make a
       * allocation to the money I have now, where it will go ... Like gas,
       * etc food") is advice across lines, never a change to the one line it
       * happens to name: it was asked "What should change on Gas?" (owner,
       * 14 November 2026).
       */
      const wantsAdvice = unfinished && /\b(?:help\s+me|can\s+you\s+help|where\s+(?:it|they|the\s+money)\s+(?:will|should|would|can)\s+go|suggest|propos\w*|recommend|what\s*so\s*ever|whatever|so\s+i\s+can)\b/i.test(note);
      const said =
        wantsAdvice ? null : unfinished && (/\b(?:until|till|to|by)\s+(?:the\s+)?(?:months?'?s?|end\s+of\s+(?:the\s+)?month)\s*(?:end)?\b|\bend\s+of\s+(?:the\s+)?month\b|\blast\b|\bcover\b|\benough\b/i.test(note) || (allocationTalk && talkedLine !== null && /\b(?:weeks?|weekly|per|how|can you|could you)\b/i.test(note)))
          ? null
          : read;
      if (said) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "budget", { text: note }));
        if (said.kind === "ask") {
          say({ kind: "assistant", text: said.text, from: "this device", go: { screen: "budget", label: "Budget" } });
          log(aiEvent("answered", "budget", { text: said.text, model: "this device" }));
          return;
        }
        if (!sink.canAllocate) {
          say({ kind: "assistant", text: "Allocations cannot be changed from this view. Open Budget, under Allocations.", from: "this device", go: { screen: "budget", label: "Budget" } });
          return;
        }
        say({ kind: "settle", debtId: "", words: said.words, action: said.action, state: "open", allocation: { rows: said.rows, change: said.change } });
        log(aiEvent("proposed", "budget", { entry: said.words }));
        return;
      }
    }

    if (files.length === 0 && !as && !/^\s*\/\//.test(note) && !isEssay(note) && !plainlyDone(note)) {
      const ym = monthAsked(note, asOf);
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
      const month = ym === monthOfDay(asOf) && brief.safe?.allocations ? brief.safe.allocations : monthAllocations(reference.allocations, reportRows, ym, asOf);
      /*
       * What-ifs the device answers from these figures (whatIfAsk.ts): money
       * coming in, no spending for some days, paying a bill already set
       * aside, skipping what an allocation is for. Each was answered wrongly
       * or by a model that was not there (owner's data, 9 November 2026).
       */
      if (ym === monthOfDay(asOf) && brief.safe) {
        const sNow = { safe: brief.safe.safe, perDay: brief.safe.perDay, perDayAfter: brief.safe.perDayAfter, spentToday: brief.safe.spentToday, daysLeft: brief.safe.daysLeft, wallets: brief.safe.wallets, lastsUntil: brief.safe.lastsUntil, monthDaysLeft: brief.safe.monthDaysLeft };
        const monthName = `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
        const openBills = brief.bills.bills.filter(isOpenBill);
        const income = readIncomeIf(note);
        const noSpend = income === null ? readNoSpendDays(note) : null;
        const billName = income === null && noSpend === null ? readBillPayIf(note, openBills) : null;
        const skipped = income === null && noSpend === null && billName === null ? readSkipIf(note, month) : null;
        const bill = billName ? openBills.find((b) => b.item === billName) : undefined;
        const words =
          income !== null
            ? incomeIfWords(income, sNow, monthName)
            : noSpend !== null
              ? noSpendWords(noSpend, sNow, asOf, monthName)
              : bill
                ? billPayWords({ item: bill.item, amount: bill.amount }, sNow)
                : skipped
                  ? skipWords(skipped, sNow, monthName)
                  : null;
        if (words) {
          setDraft("");
          say({ kind: "you", text: note });
          log(aiEvent("asked", "add", { text: note }));
          setBusy(true);
          try {
            await askQuestion(note, false, { text: `A what-if, worked out by the app from the Dashboard's figures. Answer with these figures, in this order, and never subtract or add anything yourself. ${SAFE_RULE}\n${words}`, fallback: words });
          } finally {
            setBusy(false);
          }
          return;
        }
      }
      const carriesOn = allocationTalk && !asksAllocations(allocNote, month) && followsAllocation(note) && !plainlyDone(note);
      if (asksAllocations(allocNote, month) || carriesOn) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        // A follow-up is about the line being talked about, named so the words are about it.
        const about = allocationTalk && talkedLine && linesNamed(allocNote, month.lines.map((l) => l.line)).length === 0 ? `${allocNote} (${talkedLine.name} allocation)` : allocNote;
        const words = allocationWords(about, month, brief.safe ? { safe: brief.safe.safe, perDay: brief.safe.perDay, wallets: brief.safe.wallets, bills: brief.safe.reservedBills, debts: brief.safe.reservedDebt, plans: brief.safe.reservedPlans } : null, asOf);
        /*
         * Drawn beside the words when a picture helps (owner, 9 November
         * 2026): asked for by name, every allocation at once, or how many
         * times a line has left. "Gas left" is one figure, said alone.
         */
        /*
         * Once, not under every question. The owner, 10 November 2026, after
         * the same chart was drawn under "is my allocation accurate?", "do I
         * need to add to the allocation", "can we afford that proposed
         * allocation?" and "I mean allocation": "it keep showing the chart
         * and it doesnt know what is the proper way to show it". Unasked, it
         * is drawn only when no allocation chart is in the conversation's
         * last turns, and never for a yes or no, a what to do, or a follow-up.
         */
        const namedLines = linesNamed(about, month.lines.map((l) => l.line));
        const shownLately = turns.slice(-14).some((t) => isChart(t) && t.chart.measure === "allocation");
        const yesNo = /^\s*(?:is|are|do|does|did|can|could|should|would|will|so|am)\b/i.test(note) || isAdvice(note) || /\?\s*$/.test(note) && !/^\s*(?:how much|how many|what|which|show)\b/i.test(note);
        const drawIt = !noPicture(note) && (wantsChart(note) || (!carriesOn && !shownLately && !yesNo && (namedLines.length === 0 || asksTimesLeft(note))));
        const pictured = drawIt ? buildAllocationChart(month, namedLines.map((l) => l.id)) : null;
        setBusy(true);
        try {
          await askQuestion(note, false, {
            text: `Allocations, worked out by the app exactly as Budget shows them. Answer with these figures. Say each figure once, as what it is: how many the money left pays for, how many the allocation counts, and how many the schedule needs are three different things, never the same finding twice. Name any use that cost more than its share. ${SAFE_RULE} Safe to spend is already after the allocations: never subtract them again. To add, change, extend, mark done, stop, remove or put back an allocation, the owner says it here ("allocate 300 a week for gas", "make the gym allocation every month", "the gym allocation is done") and presses the card the app shows, or uses Budget, under Allocations. Never say a change was made: only the card makes it.\n${words}`,
            fallback: words,
          }, pictured ? [{ ...pictured, asked: `${namedLines.map((l) => l.name).join(" ")} allocation chart`.trim() }] : []);
        } finally {
          setBusy(false);
        }
        return;
      }
      // A kind with no allocation: what it has spent and any limit, said here rather than left to a model that may not answer.
      const kind = kindAsked(note, reference.spendingTypes.map((t) => t.name), month);
      if (kind) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const y = Number(ym.slice(0, 4));
        const m = Number(ym.slice(5, 7));
        const spent = reportRows
          .filter((t) => t.date.slice(0, 7) === ym && t.item.trim().toLowerCase() === kind.toLowerCase())
          .reduce((sum, t) => sum + Math.max(0, costOf(t)), 0);
        const limit = budgets[String(y)]?.categories?.[kind]?.[m - 1] ?? null;
        const words = kindLeftWords(kind, month, spent, limit, ym === monthOfDay(asOf) && brief.safe ? { safe: brief.safe.safe, perDay: brief.safe.perDay, until: lastsWords(brief.safe, Number(asOf.slice(5, 7))) } : null);
        setBusy(true);
        try {
          await askQuestion(note, false, { text: `Worked out by the app from the entries. Answer with these figures. ${SAFE_RULE}\n${words}`, fallback: words });
        } finally {
          setBusy(false);
        }
        return;
      }
    }

    /*
     * Supposing something goes on a credit line: what it costs to pay back,
     * when, and from which month (domain/creditWhatIf.ts). "If I put [an
     * amount] of the motorcycle repair on Maya Credit on November 20" was
     * answered as that amount back, the line's charge left out, from safe to spend's
     * figures (10 November 2026). Read before safe to spend, which "can I
     * still afford ... in December" also matches. A plan asked about in the
     * same message is worked with the repayment in its month.
     */
    /*
     * Saving a sum a month toward plans named together: the order, and when
     * each is done (domain/plansSchedule.ts). "Kung [a sum] lang kaya kong
     * itabi kada buwan simula December, alin ang uunahin" was read as a
     * plan to spend that sum this month (10 November 2026).
     */
    const scheduleAsk = files.length === 0 && !as && pending === null ? readScheduleAsk(ruled, plansAsNow(settings.plans ?? [], transactions), asOf) : null;
    if (scheduleAsk) {
      const left = new Map(scheduleAsk.plans.map((p) => [p.id, viewOf(p, { transactions, accounts: settings.accounts, asOf }).left] as const));
      const words = scheduleWords(schedulePlans(scheduleAsk, left, asOf));
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "budget", { text: note }));
      await aiFirst(note, words, {
        where: "budget",
        go: { screen: "planner", label: "the Planner" },
        rules: `The app put the plans named below in order and paid them month by month from the saving they said, for this message. Today is ${formatMedium(asOf)}. Answer in the language they asked in, with this order, these months and these figures: never add figures up yourself, never move a month, and give the reason for the order. Never write a Plan line or an Entry line.`,
      });
      return;
    }
    const credit = files.length === 0 && !as && pending === null ? readCreditWhatIf(ruled, debts, asOf) : null;
    if (credit) {
      const outcome = creditWhatIf(credit, transactions, asOf);
      const parts = [creditWhatIfWords(outcome)];
      const plansNow = plansAsNow(settings.plans ?? [], transactions);
      // The plan may be asked in a sentence of its own: "After that, can I still afford the keychains in December?"
      const asked = [ruled, ...ruled.split(/(?<=[?.!])\s+/).slice(1)].map((t) => readPlannerAsk(t, { plans: plansNow, reference, transactions, asOf })).find((a) => a?.kind === "opinion") ?? null;
      if (asked?.kind === "opinion") {
        const p = asked.plan;
        const v = viewOf(p, { transactions, accounts: settings.accounts, asOf });
        const extra = outcome.due ? [{ name: `Paying back ${credit.debt.name}`, amount: outcome.repay + outcome.owedNow, ym: outcome.due.slice(0, 7) }] : [];
        const facts = planOpinionFacts(p, ruled, extra);
        const lands = outcome.due !== null && p.due !== NO_DATE && outcome.due.slice(0, 7) === p.due.slice(0, 7);
        parts.push(
          `"${p.title}", asked about in the same message${outcome.due ? (lands ? `, with the ${formatMoney(outcome.repay + outcome.owedNow)} paid back in the same month` : `: the repayment falls on ${formatMedium(outcome.due)}, not in its month, so it does not change this`) : ""}:`,
          planOpinion(inputOf(p, { due: p.due, dueKind: p.dueKind }), { ...facts, freeNow: facts.freeNow === null ? null : facts.freeNow + (v.counts ? v.left : 0) }, { paid: v.paid, left: v.left }),
        );
      }
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "budget", { text: note }));
      await aiFirst(note, parts.join("\n\n"), { where: "budget", go: { screen: "debt", label: "Debt" } });
      return;
    }

    /*
     * "With my 1,250.40 what can I cover only": which of what is due that sum
     * pays, due order, and what is left (`coverWith.ts`). With the model out
     * of reach it was read as a ₱1,250.40 spending entry (owner, 17 December
     * 2026). Worked out here, from the lists safe to spend holds back.
     */
    // "Don't count the trip plan in safe to spend" is a change to a plan, not the safe-to-spend question.
    const editsAPlanCount = /\bplan\b/i.test(note) && /\b(?:count|counted|counting|set\s+aside)\b/i.test(note);
    // "What happens next month": the From 1 figures, which this answer leads with (`asksNextMonth`).
    const nextMonthAsked = asksNextMonth(note, asOf) && /\b(?:what\s+happens?|happen|how\s+much|can\s+i\s+spend|safe|left|carr(?:y|ies)|natira|reset)\b/i.test(note);
    // Money imagined in the wallets is a what-if, answered further down at that money (`scenarioCost.ts`), never today's figure.
    const imaginesMoney = moneyImagined(note).each !== null || moneyImagined(note).all !== null;
    if (files.length === 0 && !as && !/^\s*\/\//.test(note) && !isEssay(note) && (asksSafeToSpend(note) || asksShortBudget(ruled, asOf) || nextMonthAsked) && !plainlyDone(note) && !editsAPlanCount && !imaginesMoney) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      await answerSafe(note);
      return;
    }

    /*
     * Four things the app answers itself, worked out from the entries (26
     * October 2026: "I want it to do more"): what bills are due, a savings
     * goal, how the week went, and the last time something was bought.
     */
    if (files.length === 0 && !as && pending === null && !/^\s*\/\//.test(note) && !isEssay(note) && !plainlyDone(note)) {
      const billsAsked = readBillsAsk(lead, [...reference.bills, ...reference.subscriptions]);
      const goalAsked = billsAsked ? null : readGoalAsk(lead, asOf);
      const weekAsked = billsAsked || goalAsked ? null : readWeekAsk(lead);
      /*
       * "How much i spent last time?" naming nothing is about what the
       * conversation is about, and "I mean on gym" straight after it names
       * the thing (26 October 2026).
       */
      const prevYou = [...turns].reverse().find((t): t is Said => t.kind === "you")?.text ?? "";
      const meantNow = meantInstead(lead);
      const lastAsked =
        billsAsked || goalAsked || weekAsked
          ? null
          : (readLastTimeAsk(lead, knownItems) ??
            (asksLastTime(lead) ? (() => {
              const subject = subjectSaid();
              return subject ? readLastTimeAsk(`${lead} ${subject}`, knownItems) : null;
            })() : null) ??
            (meantNow && asksLastTime(prevYou) ? readLastTimeAsk(`${prevYou} ${meantNow}`, knownItems) : null));
      const reply = billsAsked
        ? billsAnswer(
            billsAsked,
            {
              transactions: reportRows,
              reference,
              asOf,
              plans: (settings.plans ?? [])
                .filter((p) => p.status === "open" && p.due !== NO_DATE && (p.dueKind ?? "day") === "day")
                .map((p) => ({ title: p.title, left: viewOf(p, { transactions, accounts: settings.accounts, asOf }).left, due: p.due })),
            },
            formatMoney,
          )
        : goalAsked
          ? goalAnswer(goalAsked, { transactions: reportRows, reference, budgets, debts, asOf }, formatMoney)
          : weekAsked
            ? weekAnswer(weekAsked, reportRows, asOf, formatMoney)
            : lastAsked
              ? lastTimeAnswer(lastAsked, reportRows, asOf, formatMoney)
              : null;
      if (reply) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", billsAsked || goalAsked ? "budget" : "insights", { text: note }));
        /*
         * AI first (owner, 3 November 2026: "Fix the reasoning and make it ai
         * first"): with a model on, it says the app's working in its own
         * words; this device's words are the answer only with none on, or
         * when none answers. "I am planning to save 1500 from my salary" was
         * "Answered on this device" beside a Gemini answer just before it.
         */
        await aiFirst(note, reply, { where: billsAsked || goalAsked ? "budget" : "insights", rules: `The app worked out the answer below from the ledger, for this message. Today is ${formatMedium(asOf)}. Answer what they asked first, in your own words and briefly, using only the figures, months and days written below: do no arithmetic of your own and never move a month or a day. Never write a Plan line or an Entry line.` });
        // "Chart it" next draws the same subject.
        if (weekAsked) drawnNext.current = { question: weekAsked.last ? "spending last week" : "spending this week", at: Date.now() };
        if (lastAsked) drawnNext.current = { question: `${lastAsked.item ?? lastAsked.word ?? ""} spending`, at: Date.now() };
        return;
      }
    }

    /*
     * Every screen's own moves, from the chat (26 October 2026: "look at all
     * the features of my system and make sure ai can do it all like
     * everything"). Each is read before the model is asked and before the
     * entry, edit and budget readers, which took three of them for something
     * else: a credit limit became a budget card, a billing day an edit to a
     * PHP 0.10 entry, and "undo the last change" an offer to bin the newest
     * entry.
     */
    /**
     * A plan for today said in passing ("I plan to buy food at the mall
     * today", "my plan today is to buy groceries"): the thing, answered with
     * today's money further down, as the afford question is. Never an entry
     * or a Planner card (planIntent.ts, 27 October 2026).
     */
    let todayPlan: string | null = null;
    /*
     * A plan on the Planner, named, with an entry's question still open: the
     * plan is what this is about. "I deposited the money for the deposit to
     * maya bank plan from maya", said while "What was it for?" waited on an
     * earlier entry, was made a new plan and asked its amount (3 November
     * 2026 process test). New plans were read either way; acting on one was
     * not.
     */
    const aboutAPlan = pending !== null && /\bplans?\b/i.test(lead) && planNamed(lead, plansAsNow(settings.plans ?? [], transactions).filter((p) => p.status === "open"), ["open"]) !== null;
    if (files.length === 0 && !as && (pending === null || aboutAPlan) && !/^\s*\/\//.test(note) && !isEssay(note)) {
      const answer = (text: string, where: AiWhere, go?: GoPlace): void => {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", where, { text: note }));
        say({ kind: "assistant", text, from: "this device", ...(go ? { go } : {}) });
        log(aiEvent("answered", where, { text, model: "this device" }));
      };
      // A question asked, not a change: AI first, with the app's words as its figures (`aiFirst`).
      const answerAi = async (text: string, where: AiWhere, go?: GoPlace): Promise<void> => {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", where, { text: note }));
        await aiFirst(note, text, { where, ...(go ? { go } : {}) });
      };

      // "Undo", "undo that": the last thing done from this chat, as a card that puts it back.
      if (asksUndoLast(lead)) {
        const done = turns
          .map(current)
          .map((t, i) => ({ t, i }))
          .reverse()
          .find(
            ({ t }) =>
              (isOffer(t) && t.state === "added") ||
              (isChanging(t) && t.state === "applied") ||
              (isSettling(t) && t.state === "applied") ||
              (isBudgeting(t) && t.state === "applied") ||
              (isDebt(t) && t.state === "settled") ||
              (isFound(t) && t.done.length > 0 && t.action !== "edit"),
          )?.t;
        // The review fixes are put back together, by their own reader further down.
        const reviewFix = done && isChanging(done) && (done.group !== undefined || (done.title !== undefined && done.title !== "Put it back as it was"));
        if (!reviewFix) {
          const activity: GoPlace = { screen: "activity", label: "Activity" };
          if (!done) {
            answer("Nothing has been changed from this chat yet, so there is nothing here to undo. A change made on a screen is undone with Undo on the notice that appears, or with Edit in the Database. Activity lists every change, newest first.", "add", activity);
            return;
          }
          if (isOffer(done)) {
            /*
             * The row the card saved: what it is, saved in the last day (the save
             * time is in the id), newest first. A copy without the database
             * renumbers on every save, so the card's number alone can miss it.
             */
            const d = done.live ?? done.proposal.draft;
            const savedAt = (t: Transaction): number => Number(/^t-(\d{13})/.exec(t.id)?.[1] ?? 0);
            const row =
              [...transactions]
                .filter((t) => Date.now() - savedAt(t) < 24 * 3600_000 && t.date === d.date && t.amount === d.amount && t.item === d.item)
                .sort((a, b) => savedAt(b) - savedAt(a))[0] ?? transactions.find((t) => t.recordNumber === done.recordNumber && t.date === d.date);
            if (!row) {
              answer(`#${String(done.recordNumber ?? 0).padStart(4, "0")} is no longer in the ledger: it was moved to the bin or edited since. Activity says which.`, "add", activity);
              return;
            }
            setDraft("");
            say({ kind: "you", text: note });
            log(aiEvent("asked", "add", { text: note }));
            say({ kind: "assistant", text: `The last thing done here was adding #${String(row.recordNumber).padStart(4, "0")}. Moving it to the bin takes it back out of your balances; it stays restorable from the Bin.`, from: "this device", ephemeral: true });
            say({ kind: "found", action: "bin", candidates: [{ row, score: 100, why: ["Added from this chat."] }], done: [] });
            return;
          }
          if (isChanging(done)) {
            const { back, moved } = putBackRows([done]);
            if (back.length === 0) {
              answer(moved.length > 0 ? `${moved.join(", ")} ${moved.length === 1 ? "was" : "were"} edited again since, so ${moved.length === 1 ? "it is" : "they are"} left as ${moved.length === 1 ? "it is" : "they are"}. Open ${moved.length === 1 ? "it" : "them"} in the Database to check.` : "That change is already undone: each entry reads as it did before.", "add", activity);
              return;
            }
            setDraft("");
            say({ kind: "you", text: note });
            log(aiEvent("asked", "add", { text: note }));
            say({ kind: "assistant", text: `This puts ${back.map((r) => `#${String(r.before.recordNumber).padStart(4, "0")}`).join(", ")} back as ${back.length === 1 ? "it was" : "they were"} before the change. Check it, then apply.`, from: "this device", ephemeral: true });
            say({ kind: "change", plan: { rows: back, refused: [] }, state: "open", title: "Put it back as it was" });
            return;
          }
          if (isSettling(done) && done.planner?.save) {
            const was = done.planner.save;
            setDraft("");
            say({ kind: "you", text: note });
            log(aiEvent("asked", "budget", { text: note }));
            const current = (settings.plans ?? []).find((x) => x.id === was.plan.id);
            const back = was.before ?? (current ? removePlan(current, asOf) : null);
            if (!back) {
              say({ kind: "assistant", text: "That plan is no longer on the Planner, so there is nothing to put back.", from: "this device" });
              return;
            }
            say({
              kind: "settle",
              debtId: "",
              words: was.before ? `"${was.before.title}" back as it was before the change.` : `Take "${was.plan.title}" off the Planner again: it was just added. It is kept under Removed.`,
              action: "Put it back",
              state: "open",
              planner: { rows: [], save: { plan: back, action: was.before ? "plan.update" : "plan.remove", summary: was.before ? `Put "${was.before.title}" back as it was, from the chat.` : `Removed "${was.plan.title}", just added, from the chat.` } },
            });
            return;
          }
          if (isSettling(done) && done.detail?.before && done.detail.next) {
            setDraft("");
            say({ kind: "you", text: note });
            log(aiEvent("asked", "debt", { text: note }));
            say({
              kind: "settle",
              debtId: done.debtId,
              words: `Puts it back as it was before the change: ${done.detail.now}.`,
              action: "Put it back",
              state: "open",
              detail: { label: done.detail.label, now: done.detail.then, then: done.detail.now, next: done.detail.before, before: done.detail.next },
            });
            return;
          }
          if (isFound(done)) {
            const back = done.action === "bin" ? deleted.filter((t) => done.done.includes(t.id)) : transactions.filter((t) => done.done.includes(t.id));
            if (back.length === 0) {
              answer("That is already undone: nothing from it is left to put back.", "add", activity);
              return;
            }
            setDraft("");
            say({ kind: "you", text: note });
            log(aiEvent("asked", "add", { text: note }));
            say({ kind: "assistant", text: done.action === "bin" ? `${back.length === 1 ? "That entry is" : `Those ${back.length} are`} in the bin. Restore puts ${back.length === 1 ? "it" : "them"} back with ${back.length === 1 ? "its number" : "their numbers"}.` : `${back.length === 1 ? "That entry is" : `Those ${back.length} are`} back in the ledger. Moving ${back.length === 1 ? "it" : "them"} to the bin again undoes the restore.`, from: "this device", ephemeral: true });
            say({ kind: "found", action: done.action === "bin" ? "restore" : "bin", candidates: back.map((row, n) => ({ row, score: 100 - n, why: [done.action === "bin" ? "Moved to the bin from this chat." : "Restored from this chat."] })), done: [] });
            return;
          }
          // A budget, a cleared line or a debt movement: undone where it was made, with what that screen shows.
          answer(
            isBudgeting(done)
              ? `The last thing done here was a budget change: ${done.plan.words} To undo it, say the figure it was before ("set October to 15000"), or change it on the Budget screen. Activity has the figures before and after.`
              : isSettling(done)
                ? "The last thing done here was clearing a line, which added an entry. Open Activity to see it, then move that entry to the bin in the Database to undo it."
                : "The last thing done here was a debt movement. Open Activity to see the entry it added, then move it to the bin in the Database to undo it.",
            isBudgeting(done) ? "budget" : "debt",
            isBudgeting(done) ? { screen: "budget", label: "Budget" } : activity,
          );
          return;
        }
      }

      // "Open the budget", "go to needs review": done at once, since opening a screen changes nothing.
      const place = readGoAsk(lead, asOf);
      if (place && sink.go) {
        setDraft("");
        say({ kind: "you", text: note });
        say({ kind: "assistant", text: `Opened ${place.label}.`, from: "this device", go: place });
        log(aiEvent("answered", "dashboard", { text: `Opened ${place.label}.`, model: "this device" }));
        sink.go(place);
        return;
      }

      if (asksToSignOut(lead)) {
        answer("Sign out is on Settings, under Data, so it is never pressed by mistake from here. It signs this device out only; your entries stay in the database.", "settings", { screen: "settings", tab: "data", label: "Settings, Data" });
        return;
      }

      // "Stop my electric bill": Settings, Categories, never an entry with no amount.
      const stopping = asksToStopBill(lead, [...reference.bills, ...reference.subscriptions]);
      if (stopping) {
        const resume = /\b(?:resume|start again|restart)\b/i.test(lead);
        answer(
          `${resume ? "Starting" : "Stopping"} ${stopping} is done on Settings, under Categories, beside the bill: press ${resume ? "Start again" : "Stop"} there. ${resume ? "It is expected again from its next payment." : "It is then no longer expected: safe to spend stops setting money aside for it, and the bell stops asking. Its past payments stay as they are."}`,
          "settings",
          { screen: "settings", tab: "categories", label: "Settings, Categories" },
        );
        return;
      }

      // "Rename food to meals": on Settings, which says what it rewrites and asks first.
      const renaming = asksToRenameName(lead, planKinds(reference).options, [...reference.wallets, ...reference.savings]);
      if (renaming) {
        const rows = transactions.filter((t) => (renaming.what === "kind" ? t.item === renaming.from : t.fromWallet === renaming.from || t.toWallet === renaming.from)).length;
        answer(
          `Renaming ${renaming.from} to ${renaming.to} rewrites the ${rows === 1 ? "one entry" : `${rows} entries`} that ${renaming.what === "kind" ? "are filed under it" : "use it"}, in the ledger and the bin; amounts and dates stay, so no balance moves. It is done on Settings, under ${renaming.what === "kind" ? "Categories" : "Accounts"}: press Rename beside ${renaming.from}, and it asks before changing anything.`,
          "settings",
          { screen: "settings", tab: renaming.what === "kind" ? "categories" : "accounts", label: `Settings, ${renaming.what === "kind" ? "Categories" : "Accounts"}` },
        );
        return;
      }

      // A credit line's limit, due day or billing day, as the Debt screen's Details form sets them.
      const detailAsk = readDebtDetailAsk(lead, debts, asOf);
      if (detailAsk) {
        const change = debtDetailChange(detailAsk, debts, asOf);
        if ("refused" in change) {
          answer(change.refused, "debt", detailAsk.detail === "rate" ? { screen: "settings", tab: "credit", label: "Settings, Credit and loans" } : undefined);
          return;
        }
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "debt", { text: note }));
        if (!sink.canUpdateDebt) {
          say({ kind: "assistant", text: `${change.words} Set it on the Debt screen: this view cannot change a line.`, from: "this device", go: { screen: "debt", label: "Debt" } });
          return;
        }
        say({
          kind: "settle",
          debtId: change.debt.id,
          words: change.words,
          action: "Apply",
          state: "open",
          detail: { label: `${change.debt.name}: ${change.label}`, now: change.now, then: change.then, next: change.next, before: change.debt },
        });
        log(aiEvent("proposed", "debt", { entry: change.words, text: note }));
        return;
      }

      const room = creditRoomAnswer(lead, debts, reportRows, asOf, limitKinds(reference, Object.keys(budgets[asOf.slice(0, 4)]?.categories ?? {})));
      if (room) {
        answer(room, "debt");
        return;
      }

      // "What's wrong with #3831?", "keep #3831 as it is": the Database's "i" and Keep.
      const reviewAsk = readReviewRowAsk(lead);
      if (reviewAsk) {
        const reply = reviewRowAnswer(reviewAsk, transactions, { wallets: [...reference.wallets, ...reference.savings], asOf });
        if (reply.keep && sink.canUpdate) {
          setDraft("");
          say({ kind: "you", text: note });
          log(aiEvent("asked", "database", { text: note }));
          say({ kind: "assistant", text: reply.words, from: "this device", ephemeral: true });
          say({ kind: "change", plan: { rows: reply.keep.rows, refused: [] }, state: "open", title: `Keep ${numbersInWords(reply.keep.rows.map((r) => r.before))} as ${reply.keep.rows.length > 1 ? "they are" : "it is"}`, note: reply.keep.note });
          log(aiEvent("proposed", "database", { entry: `Keep ${reply.keep.rows.length} as they are`, text: note }));
          return;
        }
        answer(reply.words, "database", reply.flagged && !reply.keep ? { screen: "database", review: true, label: "Needs review" } : undefined);
        return;
      }

      // "What did I change today?", "what did the AI add this week?": the activity trail, read here.
      const activityAsked = readActivityAsk(lead, asOf);
      if (activityAsked) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "dashboard", { text: note }));
        setBusy(true);
        let events: Awaited<ReturnType<ReturnType<typeof activityStore>["recent"]>> = [];
        let loaded = true;
        try {
          setStage("Reading the activity trail");
          events = await activityStore(uid).recent();
        } catch {
          loaded = false;
        } finally {
          setBusy(false);
        }
        if (generation.current !== began) return;
        const reply = activityAnswer(activityAsked, events, loaded);
        say({ kind: "assistant", text: reply, from: "this device", go: { screen: "activity", label: "Activity" } });
        log(aiEvent("answered", "dashboard", { text: reply, model: "this device" }));
        return;
      }

      /*
       * The Planner from the chat (docs/16-PLANNER.md, P4.23): list, add, move,
       * change, pay, skip, remove and put back, each change a card to press.
       */
      // As the Planner shows them (`plansAsNow`): one open again after its payment was binned is open here too.
      const plans = plansAsNow(settings.plans ?? [], transactions);
      /** A plan for a day gone, and an entry that looks like its payment already: said, so it is not paid twice. */
      const pastLooksPaid = (plan: Plan): string => {
        if (plan.due === NO_DATE || plan.due >= asOf) return "";
        const seen = likelyPayments(plan, transactions, plans)[0];
        return seen ? ` #${String(seen.recordNumber).padStart(4, "0")} on ${formatMedium(seen.date)}, ${seen.item} ${formatMoney(seen.total)}, looks like it is paid already: after adding, link it on the Planner instead of paying again.` : "";
      };
      const focused = planFocus.current && Date.now() - planFocus.current.at < 30 * 60_000 ? (plans.find((p) => p.id === planFocus.current?.id) ?? null) : null;
      /*
       * A view of a plan on the Planner already, for the time asked about.
       * "Can I afford my tuition next month?" with Tuition there with no
       * date was answered from today's wallets and a price from past
       * entries (2 November 2026): it is worked for next month, at the
       * plan's own amount, and a Move card follows for the time said.
       */
      const savedOpinion = async (p: Plan, said: { readonly due: IsoDate; readonly kind: DueKind } | null): Promise<void> => {
        const v = viewOf(p, { transactions, accounts: settings.accounts, asOf });
        const to = moveSaid(p, said, asOf);
        const asked = to ? movePlan(p, to.due, asOf, to.kind) : p;
        const facts = planOpinionFacts(asked, lead);
        const readAs = to ? `"${p.title}" is on the Planner ${byWhen(p)}. You asked about ${byWhen(asked).replace(/^by /, "")}, so this is worked for then.` : "";
        // Safe to spend has this plan held back already when it counts: its own money is not "less than this".
        const reply = planOpinion(
          inputOf(p, { due: asked.due, dueKind: asked.dueKind }),
          { ...facts, freeNow: facts.freeNow === null ? null : facts.freeNow + (v.counts ? v.left : 0) },
          { paid: v.paid, left: v.left },
          to ? { readAs, moved: true } : {},
        );
        planFocus.current = { id: p.id, at: Date.now() };
        /*
         * Asked about another time, answered for it, and nothing more: a
         * Move card under "can I afford it if I move it this month?" read as
         * the app wanting to move it (owner, 18 December 2026: "it show me a
         * planner moving to this month and thats shouldn't the question").
         * How to move it is said; moving it is the owner's to ask for.
         */
        if (to)
          queuedPlans.current = [
            ...queuedPlans.current,
            { move: p, to: null, words: `Nothing was moved: "${p.title}" stays ${byWhen(p)}. To move it, say "move the ${p.title.toLowerCase()} plan to ${byWhen(asked).replace(/^(?:by|sometime in)\s+/i, "")}".` },
          ];
        await answerAi(reply, "budget", { screen: "planner", label: "the Planner" });
      };
      const planCtx0 = { plans, reference, transactions, asOf, goals: settings.accounts.filter((a) => a.kind === "goal" && !a.archived).map((a) => ({ id: a.id, name: a.name })), focus: focused };
      /*
       * A what-if that names a plan without saying "plan": "what if I move
       * tuition to january", "what if the keychains plan was 1500". Said again
       * the way the Planner reads it, so it is worked out rather than
       * answered from nothing (10 November 2026 sweep).
       */
      const whatIfNamed = (): string | null => {
        if (!/^\s*(?:what\s+(?:if|happens\s+if|would\s+happen\s+if)|suppose|supposing|kung|paano\s+kung)\b/i.test(lead)) return null;
        const p = plansNamedAll(lead, plans)[0];
        if (!p) return null;
        const t = p.title.toLowerCase();
        const to = /\b(?:move|push|delay|postpone|reschedule|shift)\b[^?]*?\bto\s+([^?.!]+)/i.exec(lead)?.[1]?.trim();
        if (to) return `move the ${t} plan to ${to}`;
        const amount = /\b(?:was|were|is|cost|costs|became|be)\s+(?:only\s+|just\s+)?(?:php|₱)?\s*(\d[\d,]*(?:\.\d{1,2})?)\b/i.exec(lead)?.[1];
        if (amount) return `make the ${t} plan ${amount.replace(/,/g, "")}`;
        if (/\b(?:skip|drop|cancel|forget)\b/i.test(lead)) return `skip the ${t} plan`;
        if (/\b(?:remove|delete)\b/i.test(lead)) return `remove the ${t} plan`;
        return null;
      };
      const reworded = whatIfNamed();
      const planAsk = readPlannerAsk(lead, planCtx0) ?? (reworded ? readPlannerAsk(reworded, planCtx0) : null);
      if (planAsk) {
        const planner: GoPlace = { screen: "planner", label: "the Planner" };
        const views = plans.map((p) => viewOf(p, { transactions, accounts: settings.accounts, asOf }));
        /*
         * A what-if is a question, not an order: "what if I skip the keychains
         * plan?" put up a Skip card and said nothing of what skipping would do
         * (10 November 2026 sweep). Moving it is worked for the new day, with
         * the Move card after; skipping or a new amount, the month with the
         * change against the month as it is (`planWhatIf.ts`).
         */
        const supposing = /^\s*(?:what\s+(?:if|happens\s+if|would\s+happen\s+if)|suppose|supposing|kung|paano\s+kung)\b/i.test(lead);
        if (supposing && planAsk.kind === "move") {
          await savedOpinion(planAsk.plan, { due: planAsk.to, kind: planAsk.toKind });
          return;
        }
        if (supposing && (planAsk.kind === "skip" || planAsk.kind === "remove" || planAsk.kind === "amount")) {
          const p = planAsk.plan;
          const v = views.find((x) => x.plan.id === p.id) ?? viewOf(p, { transactions, accounts: settings.accounts, asOf });
          const facts = planOpinionFacts(p);
          const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
          const words = planWhatIfWords(
            {
              title: p.title,
              left: v.left,
              month: facts.month,
              undated: p.due === NO_DATE,
              heldNow: v.counts && p.due !== NO_DATE && p.due.slice(0, 7) === asOf.slice(0, 7) && brief.safe ? { daysLeft: brief.safe.daysLeft } : null,
              due: whenOf(p).replace(/^S/, "s"),
            },
            planAsk.kind === "amount" ? { kind: "amount", amount: planAsk.amount } : { kind: "skip" },
          );
          await answerAi(words, "budget", planner);
          return;
        }
        if (planAsk.kind === "list") {
          await answerAi(planAsk.which ? closedPlansWords(views, planAsk.which, asOf) : plansWords(views, plansSetAside(views).total), "budget", planner);
          return;
        }
        if (planAsk.kind === "payIf") {
          // What paying it now would do, from the same figures the Pay card checks; nothing is saved.
          const p = planAsk.plan;
          const v = views.find((x) => x.plan.id === p.id) ?? viewOf(p, { transactions, accounts: settings.accounts, asOf });
          const item = p.item || kindFromHistory(p.title, transactions, planKinds(reference).options) || "";
          const goalName = p.goalId ? settings.accounts.find((a) => a.id === p.goalId)?.name : undefined;
          const from = planAsk.wallet || goalName || walletToPayFrom({ wallet: p.wallet, item }, v.left, transactions, reference.wallets);
          const holds = walletBalance(transactions, from);
          const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
          const wallets = brief.safe?.wallets ?? null;
          const safe = brief.safe ? Math.max(0, brief.safe.safe) : null;
          const lines = [
            holds >= v.left
              ? `**Yes, ${from} can pay it.** "${p.title}" has ${formatMoney(v.left)} left to pay; ${from} holds ${formatMoney(holds)}, so ${formatMoney(holds - v.left)} would stay in it.`
              : `**${from} would be ${formatMoney(v.left - holds)} short.** "${p.title}" has ${formatMoney(v.left)} left to pay and ${from} holds ${formatMoney(Math.max(0, holds))}.`,
            wallets !== null && from !== goalName ? `All your spending wallets together hold ${formatMoney(wallets)}${wallets < v.left ? `, ${formatMoney(v.left - wallets)} less than it` : ""}.` : "",
            v.counts
              ? "It is set aside in safe to spend already, so paying it does not lower your daily figure."
              : safe !== null && !goalName
                ? `It is not set aside this month, so paying it now comes out of safe to spend (${formatMoney(safe)} until the month ends)${safe < v.left ? `, ${formatMoney(v.left - safe)} more than it` : ""}.`
                : "",
            holds >= v.left
              ? `To pay it, say "I paid the ${p.title.toLowerCase()} plan${planAsk.wallet ? ` from ${from.toLowerCase()}` : ""}".`
              : `Before paying, move money into ${from}, pay part of it now, or move its day${p.due !== NO_DATE ? ` (now ${whenOf(p).replace(/^S/, "s")})` : ""}.`,
          ].filter(Boolean);
          await answerAi(lines.join(" "), "budget", planner);
          return;
        }
        if (planAsk.kind === "closed") {
          answer(closedPlanWords(planAsk.plan), "budget", planner);
          return;
        }
        if (planAsk.kind === "opinion") {
          await savedOpinion(planAsk.plan, whenFor(lead, asOf));
          return;
        }
        if (planAsk.kind === "status") {
          const v = viewOf(planAsk.plan, { transactions, accounts: settings.accounts, asOf });
          const linked = planAsk.plan.entryIds.map((id) => transactions.find((t) => t.id === id)).filter((t): t is Transaction => Boolean(t));
          planFocus.current = { id: planAsk.plan.id, at: Date.now() };
          await answerAi(planStatusWords(v, linked, asOf, debts.find((d) => d.id === planAsk.plan.debtId)?.name ?? ""), "budget", planner);
          return;
        }
        if (planAsk.kind === "month") {
          // The Budget screen's own figures for the month: its plans, its budget left, and for the month running how far the money lets it rise.
          const { year: py, month: pm } = planAsk;
          const running = py === Number(asOf.slice(0, 4)) && pm === Number(asOf.slice(5, 7));
          const tracks = assessMonthFor(reportRows, budgets, py, pm);
          const brief = running ? monthBrief({ transactions: reportRows, reference, budgets, debts, year: py, month: pm, asOf }) : null;
          const ib = brief ? incomeBudget({ transactions: reportRows, reference, plan: budgets[String(py)], year: py, month: pm, safe: brief.safe ? brief.safe.safe : null, spendable: brief.safe ? spendable(brief.safe) : null, plans: brief.safe?.reservedPlans, spent: tracks.spending.spent, asOf }) : null;
          const name = `${MONTH_NAMES[pm - 1]} ${py}`;
          await answerAi(
            plannedMonthWords(plannedForBudget(views, py, pm, reference, asOf), { name, asOf, spendingLeft: tracks.spending.budget > 0 ? tracks.spending.remaining : null, room: ib ? ib.room : null }),
            "budget",
            { screen: "budget", label: "Budget" },
          );
          return;
        }
        if (planAsk.kind === "saveFor") {
          // The Planner's own figure for it: what is left, over the whole months to its day (`viewOf`, perMonth).
          const p = planAsk.plan;
          const v = views.find((x) => x.plan.id === p.id) ?? viewOf(p, { transactions, accounts: settings.accounts, asOf });
          const months = p.due === NO_DATE ? 0 : Math.max(1, (Number(p.due.slice(0, 4)) - Number(asOf.slice(0, 4))) * 12 + (Number(p.due.slice(5, 7)) - Number(asOf.slice(5, 7))));
          const days = p.due === NO_DATE ? 0 : Math.max(1, Math.round((Date.parse(`${p.due}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / 86_400_000));
          const weeks = Math.max(1, Math.ceil(days / 7));
          await answerAi(
            p.due === NO_DATE
              ? `"${p.title}" has no date yet, so there is nothing to divide it by. ${formatMoney(v.left)} is left to pay. Give it a month, like "move the ${p.title.toLowerCase()} plan to March", and I will work out a monthly amount.`
              : v.left <= 0
                ? `"${p.title}" is paid in full, so nothing more needs saving.`
                : `**About ${formatMoney(Math.ceil(v.left / Math.max(1, months)))} a month** for ${months === 1 ? "the month" : `the next ${months} months`}, or ${formatMoney(Math.ceil(v.left / weeks))} a week for ${weeks} ${weeks === 1 ? "week" : "weeks"}, to have the ${formatMoney(v.left)} still to pay for "${p.title}" by ${formatMedium(p.due)}.${v.goal ? ` ${v.goal.name} holds ${formatMoney(v.goal.holds)} for it.` : ""}`,
            "budget",
            planner,
          );
          return;
        }
        if (planAsk.kind === "recurring") {
          // A plan is one payment; one every month is a bill, expected and set aside each month on its own.
          const isBill = [...reference.bills, ...reference.subscriptions].some((b) => b.toLowerCase() === planAsk.title.toLowerCase());
          answer(
            isBill
              ? `${planAsk.title} is on your bills already, so it is expected every month and set aside in safe to spend without a plan. To plan one payment of it, say a day, like "plan ${planAsk.title.toLowerCase()} ${Math.round(planAsk.amount / 100)} on nov 5".`
              : `A plan is one payment. ${planAsk.title}, ${formatMoney(planAsk.amount)} every month, is a bill: add "${planAsk.title}" to your bills in Settings, Categories, and it is expected every month and set aside in safe to spend after its first payment is entered. To plan just the next one, say a day, like "plan ${planAsk.title.toLowerCase()} ${Math.round(planAsk.amount / 100)} on nov 5".`,
            "budget",
            { screen: "settings", label: "Settings, Categories", tab: "categories" },
          );
          return;
        }
        if (planAsk.kind === "none") {
          answer(`No plan by that name is on the Planner. ${plans.filter((p) => p.status === "open").length > 0 ? `Open ones: ${plans.filter((p) => p.status === "open").map((p) => p.title).join(", ")}.` : "Nothing is planned yet."}`, "budget", planner);
          return;
        }
        if (!sink.canPlan) {
          answer("The Planner cannot be changed from this view. Open it to make the change.", "budget", planner);
          return;
        }
        const card = (words: string, action: string, rows: { label: string; value: string }[], op: Settling["planner"]): void => {
          setDraft("");
          say({ kind: "you", text: note });
          log(aiEvent("asked", "budget", { text: note }));
          say({ kind: "settle", debtId: "", words, action, state: "open", planner: { ...(op ?? {}), rows } });
          log(aiEvent("proposed", "budget", { entry: words, text: note }));
        };
        const money = formatMoney;
        if (planAsk.kind === "add") {
          // "Plan deposit 3000 to maya bank next week": a plan to save, read as one (P11), not a purchase called "Deposit".
          const asSave = readSaveIntent(lead, { reference, transactions, asOf, accounts: settings.accounts });
          const saveInput = asSave?.kind === "later" ? asSave.plans[0] : undefined;
          const addInput: PlanInput = saveInput?.into ? { ...saveInput, amount: saveInput.amount ?? planAsk.input.amount, ...(saveInput.dueKind === "none" && planAsk.input.dueKind !== "none" ? { due: planAsk.input.due, dueKind: planAsk.input.dueKind } : {}) } : planAsk.input;
          /*
           * The same plan, by its name and amount, is there already: said
           * back with a Move card for the time said, as every other route
           * does. "plan the blazer 1500 for december" with "Buy blazer",
           * PHP 1,500.00, on November 14 made a second blazer (2 November 2026).
           */
          const same = plans.find((x) => x.status === "open" && x.amount === addInput.amount && namesIt(x.title, addInput.title) && namesIt(addInput.title, x.title));
          if (same) {
            setDraft("");
            say({ kind: "you", text: note });
            log(aiEvent("asked", "budget", { text: note }));
            sayPlanned(same, moveSaid(same, { due: addInput.due, kind: addInput.dueKind ?? "day" }, asOf));
            return;
          }
          const plan = makePlan(addInput, asOf, "ai");
          card(
            isSave(plan)
              ? `A plan to move ${money(plan.amount)} into ${plan.into}${plan.due === NO_DATE ? ", with no date yet" : ""}. No money moves until you do it; then it is saved as a transfer. ${countsSentence(plan, asOf)}`
              : `A new plan${plan.due === NO_DATE ? " with no date yet" : ""}. No money moves until you pay. ${countsSentence(plan, asOf)}${pastLooksPaid(plan)}`,
            "Add to the planner",
            planRows(plan),
            { rows: [], save: { plan, action: "plan.create", summary: `Planned "${plan.title}", ${money(plan.amount)} ${byWhen(plan)}, from the chat.` } },
          );
          return;
        }
        const p = planAsk.plan;
        planFocus.current = { id: p.id, at: Date.now() };
        const no = (n: number): string => `#${String(n).padStart(4, "0")}`;
        if (planAsk.kind === "link") {
          /*
           * The Planner's "Link a payment I added", said: the entry named, or
           * the one that looks like it. "I already paid the haircut plan"
           * made a second entry for a payment already in the ledger.
           */
          const said = planAsk.records.map((n) => transactions.find((t) => t.recordNumber === n));
          const missing = planAsk.records.filter((_, i) => !said[i]);
          const rows = planAsk.records.length > 0 ? said.filter((t): t is Transaction => Boolean(t)) : likelyPayments(p, transactions, plans).slice(0, 1);
          if (missing.length > 0 || rows.length === 0) {
            answer(
              missing.length > 0
                ? `${missing.map(no).join(", ")} ${missing.length === 1 ? "is" : "are"} not in the ledger, so ${missing.length === 1 ? "it" : "they"} cannot be linked to "${p.title}". Check the number on Database.`
                : `No entry in the ledger looks like the payment for "${p.title}" (${money(p.amount)}). If it is there, say its number, like "link #0123 to the ${p.title.toLowerCase()} plan". If it is not entered yet, say "I paid the ${p.title.toLowerCase()} plan ${Math.round(p.amount / 100)} from cash" and it is entered and linked in one go.`,
              "budget",
              planner,
            );
            return;
          }
          /*
           * An entry of the other kind: money moved does not pay a plan to
           * spend, nor spending a saving. A plan saved as spending whose words
           * name the account it went into is offered as made a saving, with it
           * counted (owner, 3 November 2026); anything else is said.
           */
          const spends = !isSave(p) && !paysDebt(p);
          const wrongKind = rows.filter((r) => !paysPlan(p, r) || (spends && (r.type === "Transfer" || r.type === "Revenue")));
          if (wrongKind.length > 0) {
            const r = wrongKind[0]!;
            const misfiled = misfiledSaving(p, [...reference.wallets, ...reference.savings], transactions, plans);
            const into = misfiled && (r.type === "Transfer" || r.type === "Revenue") && (misfiled.into === r.toWallet || (misfiled.into === null && misfiled.options.includes(r.toWallet))) ? r.toWallet : null;
            if (into && wrongKind.length === rows.length && rows.length === 1) {
              const next = asSaving(p, into, reference.wallets, transactions, asOf, r.id);
              const words = asSavingWords(p, next, transactions, r);
              card(`${words} It was saved as a plan to spend, and money moved into ${into} cannot pay one; as its words say, it becomes a plan to save. No entry is added or changed.`, "Make it a saving and count it", [], {
                rows: [],
                save: { plan: next, action: "plan.paid", summary: `${words} From the chat.`, before: p },
              });
              return;
            }
            answer(
              `${no(r.recordNumber)} is ${r.type === "Spending" ? "spending" : r.type === "Debt" ? "a debt movement" : `money moved into ${r.toWallet || "an account"}`}, and "${p.title}" is a plan to ${isSave(p) ? `save into ${p.into}` : paysDebt(p) ? "pay a debt" : "spend"}, so it cannot count as its ${isSave(p) ? "money moved" : "payment"}. ${isSave(p) || paysDebt(p) ? "" : `If the plan is really a saving, say "make the ${p.title.toLowerCase()} plan a saving into" and the account. `}Or link an entry of its own kind.`,
              "budget",
              planner,
            );
            return;
          }
          // An entry already counted for another plan is that plan's: never counted twice (#3933 was the Abra trip's, 27 October 2026).
          const taken = rows.flatMap((r) => {
            const other = plans.find((x) => x.id !== p.id && x.entryIds.includes(r.id));
            return other ? [{ r, other }] : [];
          });
          if (taken.length > 0) {
            answer(
              taken.map(({ r, other }) => `${no(r.recordNumber)} is the payment for "${other.title}" already.`).join(" ") +
                ` If it belongs to "${p.title}" instead, unlink it there first ("unlink ${no(taken[0]!.r.recordNumber)} from the ${taken[0]!.other.title.toLowerCase()} plan"), then link it here.`,
              "budget",
              planner,
            );
            return;
          }
          const fresh = rows.filter((r) => !p.entryIds.includes(r.id));
          if (fresh.length === 0) {
            answer(`${rows.map((r) => no(r.recordNumber)).join(", ")} ${rows.length === 1 ? "is" : "are"} linked to "${p.title}" already.`, "budget", planner);
            return;
          }
          const next = linkPayments(p, fresh.map((r) => r.id), transactions, asOf);
          const paid = viewOf(next, { transactions, accounts: settings.accounts, asOf });
          card(
            `Count ${fresh.map((r) => `${no(r.recordNumber)} (${formatMedium(r.date)}, ${r.item || "no kind"}, ${money(r.total)})`).join(", ")} as the payment for "${p.title}". No entry is added or changed.${fresh.reduce((s, r) => s + r.total, 0) > p.amount * 1.5 ? ` It is ${money(fresh.reduce((s, r) => s + r.total, 0) - p.amount)} more than the plan's ${money(p.amount)}: check it is the right entry.` : ""}${next.status === "done" ? " That covers it, so it is marked paid." : ` ${money(paid.left)} is left to pay; it stays open.`}${planAsk.records.length === 0 ? " It was picked as the entry that looks like it; if it is the wrong one, say its number instead." : ""}`,
            "Link it",
            [],
            { rows: [], save: { plan: next, action: "plan.paid", summary: `Linked ${fresh.map((r) => no(r.recordNumber)).join(", ")} to "${p.title}" as its payment, from the chat.`, before: p } },
          );
          return;
        }
        if (planAsk.kind === "unlink") {
          const linked = p.entryIds.map((id) => transactions.find((t) => t.id === id)).filter((t): t is Transaction => Boolean(t));
          const rows = planAsk.records.length > 0 ? linked.filter((t) => planAsk.records.includes(t.recordNumber)) : linked.length === 1 ? linked : [];
          if (rows.length === 0) {
            answer(
              linked.length === 0
                ? `"${p.title}" has no payment linked, so there is nothing to unlink.`
                : `Which one? "${p.title}" has ${linked.map((t) => `${no(t.recordNumber)} (${money(t.total)})`).join(", ")} linked. Say "unlink ${no(linked[0]!.recordNumber)} from the ${p.title.toLowerCase()} plan".`,
              "budget",
              planner,
            );
            return;
          }
          const next = rows.reduce((acc, r) => unlinkPayment(acc, r.id, transactions), p);
          card(
            `Stop counting ${rows.map((r) => no(r.recordNumber)).join(", ")} as the payment for "${p.title}". The entry stays in the ledger as it is.${p.status === "done" && next.status === "open" ? " It is no longer paid in full, so it opens again." : ""}`,
            "Unlink it",
            [],
            { rows: [], save: { plan: next, action: "plan.update", summary: `Unlinked ${rows.map((r) => no(r.recordNumber)).join(", ")} from "${p.title}", from the chat.`, before: p } },
          );
          return;
        }
        if (planAsk.kind === "makeGoal") {
          // The Planner's "Make a goal for it", said: worked out and checked now, made only when the card is pressed.
          if (p.goalId) {
            const g = settings.accounts.find((a) => a.id === p.goalId);
            answer(`"${p.title}" is saving in ${g?.name ?? "a goal"} already.`, "budget", planner);
            return;
          }
          const g = goalForPlan(p, { accounts: settings.accounts, plans, transactions, asOf });
          if (g.problems.length > 0) {
            answer(g.problems.join(" "), "budget", { screen: "settings", tab: "accounts", label: "Settings, Accounts" });
            return;
          }
          card(
            `${g.notes.join(" ")} Nothing is made until you press it.`,
            g.reuse ? "Save it in the goal" : "Make the goal",
            [
              { label: "Goal", value: g.name },
              { label: "Target", value: money(g.target) },
              { label: "Deadline", value: g.deadline ? formatMedium(g.deadline) : "None until the plan has a date" },
            ],
            { rows: [], save: { plan: { ...p, setAside: false }, action: "plan.update", summary: `Saved "${p.title}" in the goal ${g.name}, from the chat.`, before: p }, goal: g },
          );
          return;
        }
        if (planAsk.kind === "again") {
          // The Planner's "Plan it again": a copy, nothing paid, for the day said or no date yet.
          const copy = planAgain(p, planAsk.due, asOf, "ai");
          const plan: Plan = { ...copy, amount: planAsk.amount ?? p.amount, ...(planAsk.dueKind === "day" ? {} : { dueKind: planAsk.dueKind }) };
          card(
            `"${p.title}" again, as a new plan: ${money(plan.amount)}, ${whenOf(plan).replace(/^S/, "s")}${planAsk.amount === null ? `, the same amount as last time` : ""}. The ${p.status === "done" ? "paid" : p.status} one stays as it was. ${countsSentence(plan, asOf)}`,
            "Add to the planner",
            planRows(plan),
            { rows: [], save: { plan, action: "plan.create", summary: `Planned "${plan.title}" again, ${money(plan.amount)} ${byWhen(plan)}, from the chat.` } },
          );
          return;
        }
        if (planAsk.kind === "move") {
          const next = movePlan(p, planAsk.to, asOf, planAsk.toKind);
          // "Sometime in March", "No date yet" mid-sentence; never "November".
          const lower = (w: string): string => w.replace(/^(Sometime|No date)\b/, (m) => m.toLowerCase());
          // A move is to a later day, as on the Planner's Move sheet: one already gone leaves it overdue.
          if (next.due !== NO_DATE && next.due < asOf) {
            answer(
              `${whenOf(next)} has passed, so moving "${p.title}" there leaves it overdue. Say today or a later day, like "move the ${p.title.toLowerCase()} plan to ${formatMedium(addDays(asOf, 7)).replace(/, \d{4}$/, "").toLowerCase()}". If it was really due then, open it on the Planner and Edit its day.`,
              "budget",
              planner,
            );
            return;
          }
          card(
            `"${p.title}" from ${lower(whenOf(p))} to ${lower(whenOf(next))}.${next.due === NO_DATE ? " With no date it is counted nowhere until it has one." : p.due === NO_DATE ? ` ${countsSentence(next)}` : p.status === "open" && p.due < asOf ? " It is no longer overdue; the move is kept on the plan." : " The move is kept on the plan."}`,
            next.due === NO_DATE ? "Save with no date" : "Move it",
            [{ label: "Pay by, now", value: whenOf(p) }, { label: "New", value: whenOf(next) }],
            {
            rows: [],
            save: { plan: next, action: "plan.move", summary: `Moved "${p.title}" from ${lower(whenOf(p))} to ${lower(whenOf(next))}, from the chat.`, before: p },
          });
          return;
        }
        if (planAsk.kind === "amount") {
          // Never below what is paid on it; at exactly that it is paid in full (`checkPlan`, `editPlan`).
          const paidOn = views.find((v) => v.plan.id === p.id)?.paid ?? 0;
          if (paidOn > 0 && planAsk.amount < paidOn) {
            answer(`${money(paidOn)} is paid on "${p.title}" already, so it cannot cost ${money(planAsk.amount)}. Say ${money(paidOn)} or more, or unlink a payment on the Planner first.`, "budget", planner);
            return;
          }
          const next = editPlan(p, inputOf(p, { amount: planAsk.amount }), asOf, transactions);
          const settled = p.status === "open" && next.status === "done";
          card(
            `"${p.title}" from ${money(p.amount)} to ${money(planAsk.amount)}.${settled ? ` ${money(paidOn)} is paid on it, so at this amount it is paid in full and is marked paid.` : paidOn > 0 ? ` ${money(paidOn)} is paid on it; ${money(planAsk.amount - paidOn)} is left.` : ""}`,
            "Change it",
            [{ label: "Amount, now", value: money(p.amount) }, { label: "New", value: money(planAsk.amount) }],
            {
              rows: [],
              save: { plan: next, action: settled ? "plan.paid" : "plan.update", summary: `Edited "${p.title}": amount ${money(p.amount)} to ${money(planAsk.amount)}${settled ? ", paid in full" : ""}, from the chat.`, before: p },
            },
          );
          return;
        }
        if (planAsk.kind === "skip") {
          card(`Skip "${p.title}" (${money(p.amount)}, ${byWhen(p)}). It goes under Skipped in the Planner and can be put back.`, "Skip it", [], {
            rows: [],
            save: { plan: skipPlan(p, asOf), action: "plan.skip", summary: `Skipped "${p.title}", from the chat.`, before: p },
          });
          return;
        }
        if (planAsk.kind === "remove") {
          card(`Take "${p.title}" off the Planner. It is kept under Removed and can be put back; nothing is deleted.`, "Remove it", [], {
            rows: [],
            save: { plan: removePlan(p, asOf), action: "plan.remove", summary: `Removed "${p.title}" from the plan list, from the chat. It can be put back.`, before: p },
          });
          return;
        }
        if (planAsk.kind === "edit") {
          // A change that cannot be made as said: the question instead ("Which one: Maya Bank (Drone), ...?").
          if (planAsk.ask) {
            answer(planAsk.ask, "budget", planner);
            return;
          }
          /*
           * Spending to saving or back (P11): stopped while payments of the
           * other kind are linked, as the Planner's own form stops it.
           */
          if (isSave(planAsk.input) !== isSave(p)) {
            const switchCheck = checkPlan(planAsk.input, { plans, reference, asOf, editing: p.id, linked: transactions.filter((t) => p.entryIds.includes(t.id)), wasSaving: isSave(p), closedAccounts: settings.accounts.filter((a) => a.archived).map((a) => a.name) });
            const stop = switchCheck.problems.find((x) => x.includes("linked as its payment") || x.includes("is closed in Settings"));
            if (stop) {
              answer(stop, "budget", planner);
              return;
            }
          }
          // Spending made a saving: what is linked from the bin let go, as the Planner's button does (`asSaving`).
          const switching = isSave(planAsk.input) && !isSave(p);
          const next = switching ? asSaving(p, planAsk.input.into ?? "", reference.wallets, transactions, asOf) : editPlan(p, planAsk.input, asOf, transactions);
          // Money already moved for it: said, so it is counted next, never twice (owner, 3 November 2026).
          const fits = switching ? likelyPayments(next, transactions, plans)[0] : undefined;
          const said = planAsk.changes.map((c) => `${c.label.toLowerCase()} "${c.before}" to "${c.after}"`).join(", ");
          const WORD: Record<string, string> = { Name: "name", "Need or want": "need or want", "Safe to spend": "counting in safe to spend", Kind: "kind", "Pay from": "wallet", Goal: "goal", Notes: "note", "Pay by": "date", "Plan to": "kind of plan" };
          const what = planAsk.changes.map((c) => WORD[c.label] ?? c.label.toLowerCase());
          /*
           * Counted in safe to spend or not, said by what it does: safe to
           * spend moves, the Budget does not (owner, 27 October 2026: "what
           * if I click in plan safe to spend or not safe to spend off").
           */
          const effect = ((): string => {
            if (!planAsk.changes.some((c) => c.label === "Safe to spend") || planAsk.changes.some((c) => c.label === "Goal")) return "";
            const before = viewOf(p, { transactions, accounts: settings.accounts, asOf });
            const after = viewOf(next, { transactions, accounts: settings.accounts, asOf });
            const month = next.due === NO_DATE ? "" : `${MONTH_NAMES[Number(next.due.slice(5, 7)) - 1]} ${next.due.slice(0, 4)}`;
            const budget = month ? ` The Budget counts it as planned spending in ${month} either way.` : "";
            if (before.counts && !after.counts) return ` Safe to spend rises by ${money(before.left)}: nothing is held back for it, so that money can go on other things.${budget}`;
            if (!before.counts && after.counts) return ` Safe to spend drops by ${money(after.left)}, held back for it until it is paid.${budget}`;
            if (next.setAside) return month ? ` Nothing changes today; from ${month}, safe to spend holds back ${money(after.left)} for it.${budget}` : " Once it has a month or a day, safe to spend holds its money back.";
            return ` When its month comes, nothing is held back for it.${budget}`;
          })();
          card(
            `Edit "${p.title}": its ${what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what[what.length - 1]}` : what[0]}, as below. Nothing else about it changes.${planAsk.changes.some((c) => c.label === "Goal") ? " Its money is in the goal, so it is no longer counted in safe to spend." : ""}${effect}${
              planAsk.changes.some((c) => c.label === "Plan to")
                ? isSave(next)
                  ? ` As a plan to save it leaves the budget's planned spending and is done by moving the money into ${next.into}; ${next.setAside ? "safe to spend holds it back until then" : "nothing is held back for it"}.${
                      fits ? ` ${`#${String(fits.recordNumber).padStart(4, "0")}`}, ${money(fits.amount)} into ${next.into} on ${formatMedium(fits.date)}, looks like its money: once this is saved, say "link #${String(fits.recordNumber).padStart(4, "0")} to it" and it is counted.` : ""
                    }${p.entryIds.length > next.entryIds.length ? " The payment linked to it from the bin is let go: spending does not pay a saving." : ""}`
                  : " As a plan to spend it counts in its month's planned spending and is paid by spending, not by a transfer."
                : ""
            }`,
            "Save the change",
            planAsk.changes.flatMap((c) => [{ label: `${c.label}, now`, value: c.before }, { label: "New", value: c.after }]),
            { rows: [], save: { plan: next, action: "plan.update", summary: `Edited "${p.title}": ${said}, from the chat.`, before: p } },
          );
          return;
        }
        if (planAsk.kind === "restore") {
          const gone = p.due !== NO_DATE && p.due < asOf;
          card(`Put "${p.title}" back on the Planner as open, ${money(p.amount)} ${byWhen(p)}.${gone ? ` That day has passed, so it comes back overdue: after putting it back, say "move the ${p.title.toLowerCase()} plan to" a later day.` : ""}`, "Put it back", [], {
            rows: [],
            save: { plan: reopenPlan(p), action: "plan.restore", summary: `Put "${p.title}" back on the plan list, from the chat.`, before: p },
          });
          return;
        }
        // Paying: the entry it makes, checked as the Add form checks one.
        const view = views.find((v) => v.plan.id === p.id);
        const left = view?.left ?? p.amount;
        const amount = planAsk.amount ?? left;
        /*
         * A plan to save is done by moving the money: a transfer into its
         * account, never spending (P11). "I did the deposit plan", "move the
         * money for the maya bank plan".
         */
        /*
         * A plan to pay a debt is paid by a repayment on its line (P12), the
         * Debt screen's own row: what is owed broken into borrowed and fees.
         */
        /*
         * Named as a saving, saved as spending (`misfiledSaving`): moved, never
         * booked as spending; and an entry already added for it is counted,
         * never added a second time. The owner told the chat about the
         * transfer, then confirmed the plan, and it booked ₱1,500.00 of
         * "Random necessities" beside it (3 November 2026).
         */
        const misfit = !isSave(p) && !paysDebt(p) ? misfiledSaving(p, [...reference.wallets, ...reference.savings], transactions, plans) : null;
        if (misfit && !misfit.into) {
          answer(`"${p.title}" says the money goes into ${misfit.options.join(" or ")}, but it is saved as a plan to spend, so paying it would book spending for money moved. Which account? Say "make the ${p.title.toLowerCase()} plan a saving into" and the whole name, then move it.`, "budget", planner);
          return;
        }
        const asP = misfit?.into ? asSaving(p, misfit.into, reference.wallets, transactions, asOf) : p;
        const countsAs = (t: Transaction): Centavos => (isSave(asP) ? t.amount : paysDebt(asP) ? t.amount + (transactions.find((r) => r.debtEffect === "interest" && r.partOf === t.id)?.amount ?? 0) : t.total);
        const seen = likelyPayments(asP, transactions, plans).find((t) => countsAs(t) === amount);
        if (seen) {
          const next = misfit?.into ? asSaving(p, misfit.into, reference.wallets, transactions, asOf, seen.id) : linkPayments(p, [seen.id], transactions, asOf);
          const did = isSave(asP) ? "move" : "payment";
          card(
            `${no(seen.recordNumber)}, ${money(countsAs(seen))} on ${formatMedium(seen.date)}${seen.description ? `, "${seen.description.slice(0, 48)}"` : ""}, is already in your entries and looks like this ${did}. Count it, and no second entry is added.${misfit ? ` "${p.title}" was saved as a plan to spend; its words say ${misfit.into}, so it becomes a plan to save.` : ""} If you ${isSave(asP) ? "moved the money" : "paid"} twice, add the second one on the Add form.`,
            `Count ${no(seen.recordNumber)}`,
            [
              { label: "Plan", value: p.title },
              { label: "Entry", value: `${no(seen.recordNumber)}, ${money(countsAs(seen))}` },
              { label: isSave(asP) ? "Left to move" : "Left to pay", value: next.status === "done" ? "Nothing" : money(Math.max(0, left - countsAs(seen))) },
            ],
            { rows: [], save: { plan: next, action: "plan.paid", summary: misfit ? `${asSavingWords(p, next, transactions, seen)} From the chat.` : `Counted ${no(seen.recordNumber)} as the ${did} for "${p.title}", from the chat: no new entry added.`, before: p } },
          );
          return;
        }
        if (paysDebt(p)) {
          const debt = debts.find((d) => d.id === p.debtId);
          if (!debt) {
            answer(`The debt "${p.title}" pays is no longer in Settings, so no repayment can be recorded for it. Edit the plan on the Planner to pick another, or make it a plan to spend.`, "budget", planner);
            return;
          }
          const from = planAsk.wallet || p.wallet || debt.wallet;
          const repay = asAmountAndFees(
            { ...emptyDraft(asOf), flow: "Debt", date: asOf, debtId: debt.id, debtEffect: "repay", fromWallet: from, toWallet: "", description: p.title, amount, notes: `Paid from the Planner: ${p.title}.` },
            transactions,
          );
          const okRepay = sink.check(repay);
          card(
            `Pay ${money(amount)} on ${debt.name} from ${from || "a wallet to pick"}, today, for "${p.title}". Saved as a repayment, as the Debt screen saves one, and linked to the plan. It lowers what you owe; it is not spending.${amount < left ? ` ${money(left - amount)} is left after it; the plan stays open.` : ""}${okRepay.warnings.length > 0 ? ` ${okRepay.warnings.join(" ")}` : ""}`,
            okRepay.ok ? "Pay it" : "Fix it in the Planner",
            [
              { label: "Amount", value: money(amount) },
              { label: "From", value: from || "not picked" },
              { label: "Paid to", value: debt.name },
              { label: "On", value: formatMedium(asOf) },
            ],
            okRepay.ok ? { rows: [], pay: { plan: p, draft: repay, settles: amount >= left } } : { rows: [] },
          );
          if (!okRepay.ok) say({ kind: "assistant", text: `${okRepay.problems.join(" ")} Open the Planner to pay it with a wallet picked.`, from: "this device", go: planner });
          return;
        }
        if (isSave(asP)) {
          const fromSave = planAsk.wallet && planAsk.wallet !== asP.into ? planAsk.wallet : asP.wallet || walletToPayFrom({ wallet: "", item: "" }, amount, transactions, reference.wallets);
          const moveDraft: Draft = {
            ...emptyDraft(asOf),
            flow: "Transfer",
            date: asOf,
            fromWallet: fromSave,
            toWallet: asP.into ?? "",
            description: asP.title,
            amount,
            status: "Transferred",
            notes: `Moved from the Planner: ${asP.title}.`,
          };
          const okMove = sink.check(moveDraft);
          card(
            `Move ${money(amount)} from ${fromSave || "a wallet to pick"} into ${asP.into}, today, for "${asP.title}". Saved as a transfer, checked as the Add form checks one, and linked to the plan. It is saving, not spending.${misfit ? ` The plan was saved as a plan to spend; its words say ${asP.into}, so it becomes a plan to save.` : ""}${amount < left ? ` ${money(left - amount)} is left to move after it; the plan stays open.` : ""}${okMove.warnings.length > 0 ? ` ${okMove.warnings.join(" ")}` : ""}`,
            okMove.ok ? "Move it" : "Fix it in the Planner",
            [
              { label: "Amount", value: money(amount) },
              { label: "From", value: fromSave || "not picked" },
              { label: "Into", value: asP.into ?? "" },
              { label: "On", value: formatMedium(asOf) },
            ],
            okMove.ok ? { rows: [], pay: { plan: asP, draft: moveDraft, settles: amount >= left } } : { rows: [] },
          );
          if (!okMove.ok) say({ kind: "assistant", text: `${okMove.problems.join(" ")} Open the Planner to move it with a wallet picked.`, from: "this device", go: planner });
          return;
        }
        const item = p.item || kindFromHistory(p.title, transactions, planKinds(reference).options) || "";
        const goalName = p.goalId ? settings.accounts.find((a) => a.id === p.goalId)?.name : undefined;
        const from = planAsk.wallet || goalName || walletToPayFrom({ wallet: p.wallet, item }, amount, transactions, reference.wallets);
        const draft: Draft = {
          ...emptyDraft(asOf),
          flow: "Spending",
          date: asOf,
          fromWallet: from,
          category: reference.bills.includes(item) ? "Bills" : reference.subscriptions.includes(item) ? "Subscriptions" : "Spending",
          item,
          description: p.title,
          amount,
          status: "Paid",
          notes: `Paid from the Planner: ${p.title}.`,
        };
        const checked = sink.check(draft);
        card(
          `Pay "${p.title}": ${money(amount)} from ${from || "a wallet to pick"}, today. Saved as an entry, checked as the Add form checks one, and linked to the plan.${amount < left ? ` ${money(left - amount)} is left after it; the plan stays open.` : ""}${checked.warnings.length > 0 ? ` ${checked.warnings.join(" ")}` : ""}`,
          checked.ok ? "Pay it" : "Fix it in the Planner",
          [
            { label: "Amount", value: money(amount) },
            { label: "From", value: from || "not picked" },
            ...(item ? [{ label: "Kind", value: item }] : []),
            { label: "On", value: formatMedium(asOf) },
          ],
          checked.ok ? { rows: [], pay: { plan: p, draft, settles: amount >= left } } : { rows: [] },
        );
        if (!checked.ok) say({ kind: "assistant", text: `${checked.problems.join(" ")} Open the Planner to pay it with a wallet picked.`, from: "this device", go: planner });
        return;
      }

      /*
       * Plans said in passing (planIntent.ts). The owner, 27 October 2026:
       * "make sure it knows if I want to plan something like 'I am planning a
       * trip or etc or tuition etc' ... But be careful what if I said I plan
       * to buy good today at mall but what I meant is just a budget breakdown
       * for today". A later one is a Planner card to press; one for today is
       * today's money, answered below as the afford question is. And "add it
       * as a plan", which made a Budget change card the same day, puts on the
       * Planner what was just said.
       */
      const planCtx = { reference, transactions, asOf, debtNames: debts.flatMap((d) => [d.name, d.counterparty]), accounts: settings.accounts, debtLines: planDebtLines(debts, transactions, asOf) };
      const onPlanner = (input: PlanInput): boolean => plans.some((p) => p.status === "open" && p.amount === input.amount && namesIt(p.title, input.title));
      const nowBrief = monthBrief({ transactions, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
      const monthEnd = lastOfMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)));
      // Due this month and counted: what safe to spend has for it, said on the card.
      const fitWords = (plan: Plan): string => {
        const free = nowBrief.safe?.free;
        // Safe to spend lasts 30 days, so a plan due in them is held in it too (2 December 2026).
        const lastDay = nowBrief.safe?.lastsUntil ?? monthEnd;
        if (free === undefined || plan.due > lastDay || !plan.setAside) return "";
        const after = free - plan.amount;
        return after >= 0
          ? ` Safe to spend until ${formatMedium(lastDay)} is ${formatMoney(free)}; with this set aside, ${formatMoney(after)} is left.`
          : ` Safe to spend until ${formatMedium(lastDay)} is ${formatMoney(Math.max(0, free))}, ${formatMoney(-after)} less than this.`;
      };
      /*
       * A later month within a year: what that month needs with it, against
       * what usually comes in, as "how much do I need" works it out
       * (budgetAdvice, with the month's other plans). "I'm planning a trip
       * next month, can I afford it?" then "4000" is answered on the card.
       */
      const monthWords = (plan: Plan): string => {
        if (plan.due <= monthEnd || !plan.setAside) return "";
        const y = Number(plan.due.slice(0, 4));
        const m = Number(plan.due.slice(5, 7));
        if (y * 12 + m - (Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7))) > 12) return "";
        const others = plannedIn(plans.map((p) => viewOf(p, { transactions, accounts: settings.accounts, asOf })), y, m).filter((o) => !(o.amount === plan.amount && namesIt(o.name, plan.title)));
        const nextUp = nextOf(asOf);
        const readFrom = y * 12 + m > nextUp.year * 12 + nextUp.month ? { readBefore: { year: nextUp.year, month: nextUp.month } } : {};
        const a = budgetAdvice({ transactions: reportRows, year: y, month: m, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes, planned: [...others, { name: plan.title, amount: plan.amount }], ...readFrom });
        if (a.typicalIncome <= 0) return "";
        const need = a.total + a.debtDue;
        const gap = a.typicalIncome - need;
        return ` With it, ${a.name} needs ${formatMoney(need)} (your usual month${others.length > 0 ? ", its other plans" : ""} and this), against the ${formatMoney(a.typicalIncome)} you usually receive: ${gap >= 0 ? `${formatMoney(gap)} to spare` : `${formatMoney(-gap)} short`}.`;
      };
      /*
       * Said as the plan's own when: a day, sometime in a month or a year, or
       * no date yet, which is counted nowhere. It said "set for November 30,
       * 2026 as no day was said" and passed a day nobody chose off as the
       * plan's (owner, 27 October 2026).
       */
      const planCardWords = (plan: Plan, _dueSaid?: boolean): string => {
        const kind = plan.dueKind ?? "day";
        // A payment planned on a debt (P12): which line, what is owed, and where it counts.
        if (paysDebt(plan)) {
          const line = planDebtLines(debts, transactions, asOf).find((d) => d.id === plan.debtId);
          const when = plan.due === NO_DATE ? "with no date yet" : kind === "day" ? `by ${formatMedium(plan.due)}` : whenOf(plan).replace(/^S/, "s");
          return `A plan to pay ${formatMoney(plan.amount)} on ${line?.name ?? "the debt"}, ${when}. No money moves until you record the repayment.${line ? ` ${line.name} has ${formatMoney(line.owed)} owed now${line.scheduled ? `; its next payment, ${formatMoney(line.scheduled.amount)}, is due ${formatMedium(line.scheduled.on)}` : ""}.` : ""} ${countsSentence(plan, asOf)}`;
        }
        /*
         * A plan to save (P11): where the money goes and what safe to spend
         * does about it. Never "what the month needs with it": saving is not
         * the month's spending.
         */
        if (isSave(plan)) {
          const when = plan.due === NO_DATE ? "with no date yet" : kind === "day" ? `by ${formatMedium(plan.due)}` : whenOf(plan).replace(/^S/, "s");
          const goal = settings.accounts.find((a) => a.kind === "goal" && a.name === plan.into);
          const holds = goal ? walletBalance(transactions, goal.name) : null;
          const toGoal = goal && holds !== null ? ` ${goal.name} holds ${formatMoney(holds)}; with this it holds ${formatMoney(holds + plan.amount)}${goal.target ? ` of its ${formatMoney(goal.target)} target${holds + plan.amount >= goal.target ? ", reached" : ""}` : ""}.` : "";
          return `A plan to move ${formatMoney(plan.amount)} into ${plan.into}, ${when}. No money moves until you do it; then say so, or press Record the move on the Planner, and it is saved as a transfer.${plan.notes ? ` ${plan.notes}` : ""} ${countsSentence(plan, asOf)}${plan.setAside && plan.due <= monthEnd ? fitWords(plan) : ""}${toGoal}`;
        }
        const lead =
          plan.due === NO_DATE
            ? `A new plan with no date yet, kept on the Planner. ${countsSentence(plan)}`
            : `A new plan${kind === "day" ? "" : ` for ${whenOf(plan).replace(/^S/, "s")}`}. No money moves until you pay. ${countsSentence(plan, asOf)}`;
        return plan.due < asOf ? `${lead}${pastLooksPaid(plan)}` : `${lead}${fitWords(plan)}${monthWords(plan)}`;
      };
      const youAsked = (): void => {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "budget", { text: note }));
      };
      const plannerPlace: GoPlace = { screen: "planner", label: "the Planner" };

      // The amount for a plan said a moment ago with none: "5000", "around 5k by dec 20".
      const waitingPlan = pendingPlan.current && Date.now() - pendingPlan.current.at < 20 * 60_000 ? pendingPlan.current : null;
      if (waitingPlan) {
        pendingPlan.current = null;
        // "but i thinks thats around 100k?" is the price with a guess in it, not a new question (27 October 2026).
        const guessed = priceSaid(lead);
        const amount = guessed ?? sumIn(lead);
        if (amount !== null && amount > 0 && lead.split(/\s+/).length <= 12 && (guessed !== null || !/\?/.test(lead)) && !asksToPlan(lead) && !/\b(?:spent|paid|bought|received|got)\b/i.test(lead) && sink.canPlan) {
          const said = whenFor(lead, asOf);
          const plan = makePlan({ ...waitingPlan.input, amount, ...(said ? { due: said.due, dueKind: said.kind } : {}) }, asOf, "ai");
          youAsked();
          const words = planCardWords(plan, said !== null || waitingPlan.dueSaid);
          // Asked for a view first ("what do you think?"): the view with the price, then the card to add if they want it.
          if (waitingPlan.asked) {
            await aiFirst(note, planOpinion(plan, planOpinionFacts(plan), undefined, { readAs: readAsWords(plan, `${lead} ${[...turns].reverse().find((t): t is Said => t.kind === "you")?.text ?? ""}`, guessed !== null) }), { cards: [{ plan, words }] });
            return;
          }
          offerPlan(plan, words);
          return;
        }
      }

      /** What a message says to plan: the plans it reads as, else each sum it says is coming. */
      const plansIn = (text: string): PlanInput[] => {
        const intent = readPlanIntent(text, planCtx);
        if (intent?.kind === "later") return intent.plans.filter((p) => p.amount !== null);
        const ahead = aheadMonthIn(text, asOf);
        const said = whenFor(text, asOf);
        const when = said ?? (ahead ? { due: lastOfMonth(ahead.year, ahead.month), kind: "month" as const } : { due: NO_DATE, kind: "none" as const });
        return plannedSpendIn(text).map((x) => planInputFor(x.name, x.amount, when.due, planCtx, text, when.kind));
      };

      if (asksToPlan(lead)) {
        // This message first, then the last few things said, then the budget just worked out.
        let inputs = plansIn(lead);
        /*
         * The thing just talked about, its price once said (`lastWish`): "can
         * you add it as plan maybe next year february?" after "Not now", or
         * after a view. Added as asked, with the month said; it was answered
         * "What should go on the Planner?" (owner, 27 October 2026).
         */
        const wished = inputs.length === 0 && sink.canPlan && lastWish.current && Date.now() - lastWish.current.at < 30 * 60_000 ? lastWish.current.input : null;
        if (wished) {
          const when = NO_DAY.test(lead) ? null : whenFor(lead, asOf);
          const input: PlanInput = when && when.due >= asOf ? { ...wished, due: dueFor(when.kind, when.due), dueKind: when.kind } : wished;
          youAsked();
          if (input.amount === null) {
            pendingPlan.current = { input, dueSaid: when !== null || (input.dueKind ?? "day") !== "none", at: Date.now() };
            say({ kind: "assistant", text: askAmountWords(input.title, "", input.due, when !== null || (input.dueKind ?? "day") !== "none"), from: "this device", go: plannerPlace });
            return;
          }
          if (onPlanner(input)) {
            const p = plans.find((x) => x.status === "open" && x.amount === input.amount && namesIt(x.title, input.title));
            if (p) sayPlanned(p, moveSaid(p, when, asOf));
            else say({ kind: "assistant", text: "That is on the Planner already.", from: "this device", go: plannerPlace });
            return;
          }
          const saved = makePlan(input, asOf, "ai");
          const summary = `Planned "${saved.title}", ${formatMoney(saved.amount)} ${byWhen(saved)}, from the chat.`;
          sink.savePlan?.(saved, "plan.create", summary);
          planFocus.current = { id: saved.id, at: Date.now() };
          log(aiEvent("accepted", "budget", { entry: `Plan ${saved.title}, ${formatMoney(saved.amount)}`, text: summary }));
          say({ kind: "assistant", text: `Added "${saved.title}", ${formatMoney(saved.amount)}, ${whenOf(saved).replace(/^S/, "s")}, to the Planner. ${countsSentence(saved, asOf)} To change it, say so ("move it to march", "make it 90k"), or "remove it" to take it off.`, from: "this device", go: plannerPlace });
          return;
        }
        if (inputs.length === 0) {
          for (const said of [...turns].reverse().filter((t): t is Said => t.kind === "you").slice(0, 6).map((t) => t.text)) {
            inputs = plansIn(said);
            if (inputs.length > 0) break;
          }
        }
        const advised = lastAdvice.current;
        if (inputs.length === 0 && advised?.advice.planned && advised.advice.planned.length > 0) {
          inputs = advised.advice.planned.map((x) => planInputFor(x.name, x.amount, lastOfMonth(advised.advice.year, advised.advice.month), planCtx, advised.asked));
        }
        // "Add the tuition as a plan": the one named, when several were said.
        const named = inputs.filter((i) => namesIt(lead, i.title));
        if (named.length > 0) inputs = named;
        const fresh = inputs.filter((i) => !onPlanner(i));
        // The rest of the message, with the asking-to-plan part taken out: is there a question to answer first?
        const rest = lead.replace(/[^.?!]*\b(?:add|put|save|make|plan|include|schedule|ilagay)\b[^.?!]*\b(?:plan|planner|it|that|this)\b[^.?!]*[.?!]?\s*$/i, " ").trim();
        const questionToo = rest.split(/\s+/).length >= 4 && (asksWhatItNeeds(rest) || asksBudgetAdvice(rest) || isAffordQuestion(rest) || /\?/.test(rest));
        if (!sink.canPlan) {
          youAsked();
          say({ kind: "assistant", text: "The Planner cannot be changed from this view. Open it to add the plan.", from: "this device", go: plannerPlace });
          return;
        }
        // "Add the tuition as a plan" with nothing said before it: the amount is asked, with what it cost before.
        const namedThing = inputs.length === 0 ? thingToPlan(lead) : "";
        if (inputs.length === 0 && namedThing) {
          const said = whenFor(lead, asOf);
          const input = planInputFor(namedThing, null, said?.due ?? NO_DATE, planCtx, lead, said?.kind ?? "none");
          pendingPlan.current = { input, dueSaid: said !== null, at: Date.now() };
          youAsked();
          say({ kind: "assistant", text: askAmountWords(input.title, costHint(namedThing, input.item, planCtx), input.due, said !== null), from: "this device", go: plannerPlace });
          return;
        }
        if (inputs.length === 0) {
          const pendingThing = pendingPlan.current;
          youAsked();
          say({
            kind: "assistant",
            text: pendingThing
              ? askAmountWords(pendingThing.input.title, "", pendingThing.input.due, pendingThing.dueSaid)
              : 'What should go on the Planner, how much, and by when? Like "tuition, 9000, by November 15". It comes back as a card to press.',
            from: "this device",
            go: plannerPlace,
          });
          return;
        }
        /*
         * On the Planner already. With a question too ("how much do I need
         * next month with my 9k tuition? add it as a plan"), the question is
         * answered and the plan said after it; it was "is on the Planner
         * already" and nothing else (owner's chat, 1 November 2026). With
         * another time said, a Move card.
         */
        const already = fresh.length === 0 ? plans.find((x) => x.status === "open" && inputs.some((i) => i.amount === x.amount && namesIt(x.title, i.title))) : undefined;
        const ahead = aheadMonthIn(lead, asOf);
        const saidWhen = whenFor(lead, asOf) ?? (ahead ? { due: lastOfMonth(ahead.year, ahead.month), kind: "month" as const } : null);
        if (fresh.length === 0 && !(questionToo && already)) {
          youAsked();
          if (already) sayPlanned(already, moveSaid(already, saidWhen, asOf));
          else say({ kind: "assistant", text: "That is on the Planner already.", from: "this device", go: plannerPlace });
          return;
        }
        const made = fresh.map((i) => makePlan(i, asOf, "ai"));
        const dueSaid = saidWhen !== null;
        if (questionToo) {
          // Answered first, by whichever route the question takes; the cards come after it.
          const said = already ? moveSaid(already, saidWhen, asOf) : null;
          queuedPlans.current = [...(already ? [{ move: already, to: said, words: alreadyPlannedWords(already, said) }] : []), ...made.map((plan) => ({ plan, words: planCardWords(plan, dueSaid) }))];
        } else {
          youAsked();
          // AI first (3 November 2026): with a model on, it says the app's working and the card follows; with none, the card alone.
          if (ai.disabled) for (const plan of made) offerPlan(plan, planCardWords(plan, dueSaid));
          else await aiFirst(note, made.map((plan) => planCardWords(plan, dueSaid)).join("\n\n"), { go: plannerPlace, cards: made.map((plan) => ({ plan, words: planCardWords(plan, dueSaid) })) });
          return;
        }
      } else {
        const intent = readPlanIntent(lead, planCtx);
        /*
         * An entry with a plan after it ("I bought shoes 2500 and I plan to buy
         * a bag next month 1500"): the entry goes on as an entry, and the plan
         * comes after it, as a card to press or a question for its amount.
         */
        const mixed = intent === null ? splitPlanClause(lead) : null;
        const after = mixed && sink.canPlan ? readPlanIntent(mixed.plan, planCtx) : null;
        if (after?.kind === "later") {
          const fresh = after.plans.filter((p) => p.amount === null || !onPlanner(p));
          const priced = fresh.filter((p) => p.amount !== null);
          queuedPlans.current = priced.map((i) => makePlan(i, asOf, "ai")).map((plan) => ({ plan, words: planCardWords(plan, after.dueSaid) }));
          const unpriced = fresh.find((p) => p.amount === null);
          if (priced.length === 0 && unpriced) {
            pendingPlan.current = { input: unpriced, dueSaid: after.dueSaid, at: Date.now() };
            queuedPlans.current = [{ ask: askAmountWords(after.title, after.hint, unpriced.due, after.dueSaid) }];
          }
        }
        if (intent?.kind === "today") todayPlan = intent.thing || "it";
        else if (intent?.kind === "past" && sink.canPlan) {
          /*
           * A plan for a day already gone (27 October 2026, the owner: "what
           * happen if I plan in the past?"). Paid already is an entry, and one
           * that looks like it is named so it is not added twice; still to pay
           * is a plan that shows as overdue, or a new day.
           */
          youAsked();
          const day = formatMedium(intent.plan.due);
          const short = `${MONTH_NAMES[Number(intent.plan.due.slice(5, 7)) - 1]?.slice(0, 3).toLowerCase() ?? ""} ${Number(intent.plan.due.slice(8, 10))}`;
          const thing = intent.title.toLowerCase();
          const plan = intent.plan.amount !== null ? makePlan(intent.plan, asOf, "ai") : null;
          const seen = plan ? likelyPayments(plan, transactions, plans)[0] : undefined;
          if (seen) {
            say({ kind: "assistant", text: `${day} has passed, and #${String(seen.recordNumber).padStart(4, "0")} on ${formatMedium(seen.date)}, ${seen.item} ${formatMoney(seen.total)}, looks like it: it is in your entries already, so nothing needs adding. If this is another one still to pay, say the new day, like "plan ${thing} ${Math.round((plan?.amount ?? 0) / 100)} by" a day ahead.`, from: "this device", go: plannerPlace });
            return;
          }
          if (!plan) {
            say({ kind: "assistant", text: `${day} has passed, so it is not a plan for later. Paid already? Type it as an entry, like "${thing} 500 cash ${short}". Still to pay? Say the new day, like "plan ${thing} 500 by" a day ahead.`, from: "this device", go: plannerPlace });
            return;
          }
          offerPlan(plan, `${day} has passed. Paid already? Then it is an entry, not a plan: type it like "${thing} ${Math.round(plan.amount / 100)} cash ${short}". Still to pay? Add it here and it shows as overdue until it is paid, or say a new day.`);
          return;
        }
        else if (intent?.kind === "saveWhere") {
          // Money to save with nowhere said, and more than one place it could go (P11): asked, never guessed.
          youAsked();
          const places = [...reference.savings, ...settings.accounts.filter((a) => a.kind === "goal" && !a.archived).map((a) => a.name)];
          const pesos = intent.amount !== null ? Math.round(intent.amount / 100) : 3000;
          const text = `Into which account or goal?${places.length > 0 ? ` Yours: ${places.join(", ")}.` : ""} Say it with the place, like "${intent.verb === "deposit" ? "deposit" : "save"} ${pesos} to ${(places[0] ?? "Maya Bank").replace(/\s*\(.*\)\s*$/, "").toLowerCase()} next week", and it comes back as a Planner card to press.`;
          say({ kind: "assistant", text, from: "this device", go: plannerPlace });
          log(aiEvent("answered", "budget", { text, model: "this device" }));
          return;
        }
        else if (intent?.kind === "income") {
          // "I will get my salary on the 30th": booked when it arrives, never before (27 October 2026 sweep).
          youAsked();
          const pesos = intent.amount !== null ? Math.round(intent.amount / 100) : 5000;
          const text = `Money coming in is saved when it arrives, not before, so nothing is booked now${intent.amount !== null ? ` for the ${formatMoney(intent.amount)}` : ""}${intent.due ? ` (expected ${formatMedium(intent.due)})` : ""}. Safe to spend counts it once it is in your wallets. When it comes in, say so, like "${intent.what ? `got my ${intent.what} ${pesos}` : `received ${pesos}`} gcash", and it is saved then. To see what a month looks like with it, ask "if I get ${pesos} next month, what budget fits?".`;
          await aiFirst(note, text);
          return;
        }
        else if (intent?.kind === "bill") {
          /*
           * One of their own bills, said ahead ("I need to pay the electric
           * bill on nov 5, around 1200"): no plan and no entry. It was booked
           * as paid on November 5 (27 October 2026 sweep).
           */
          youAsked();
          const usual = usualCost(transactions, intent.name, asOf);
          const differs = intent.amount !== null && usual !== null && Math.abs(intent.amount - usual) * 4 > usual;
          const text = `${intent.name} is one of your ${reference.subscriptions.includes(intent.name) ? "subscriptions" : "bills"}, so safe to spend holds it back every month already: it needs no plan, and nothing is booked until you pay it.${usual !== null ? ` It usually comes to ${formatMoney(usual)}${differs && intent.amount !== null ? `, so ${formatMoney(intent.amount)} is ${intent.amount > usual ? "more" : "less"} than usual` : ""}.` : ""} When you pay it, say so (like "paid ${intent.name.toLowerCase()} ${intent.amount !== null ? Math.round(intent.amount / 100) : Math.round((usual ?? 50000) / 100)} gcash") and it is saved then.`;
          await aiFirst(note, text);
          return;
        }
        else if (intent?.kind === "later" && sink.canPlan) {
          // "I'm getting a haircut tomorrow" with a Haircut plan already open: said back, not asked for again.
          const named = intent.plans.length === 1 && intent.plans[0]!.amount === null ? plans.find((p) => p.status === "open" && namesIt(p.title, intent.plans[0]!.title) && namesIt(intent.plans[0]!.title, p.title)) : undefined;
          const fresh = named ? [] : intent.plans.filter((p) => p.amount === null || !onPlanner(p));
          const onIt = named ?? (fresh.length === 0 ? plans.find((x) => x.status === "open" && intent.plans.some((i) => i.amount === x.amount && namesIt(x.title, i.title))) : undefined);
          // The time they said, when they said one: another than the plan's is offered as a Move card (`moveSaid`).
          const first = intent.plans[0];
          const saidFor = intent.dueSaid && first ? { due: first.due, kind: first.dueKind ?? ("day" as const) } : null;
          if (fresh.length === 0) {
            if (!intent.asked) {
              youAsked();
              if (onIt) sayPlanned(onIt, moveSaid(onIt, saidFor, asOf));
              else say({ kind: "assistant", text: "That is on the Planner already.", from: "this device", go: plannerPlace });
              return;
            }
            /*
             * Asked about ("I plan to buy the blazer in december, can I afford
             * it?"): the view of the plan on the Planner, for the time said.
             * Another question ("how much do I need next month?") takes its
             * own route below, and the plan is said after the answer.
             */
            if (onIt && (asksPlanOpinion(lead) || isAffordQuestion(lead))) {
              await savedOpinion(onIt, saidFor);
              return;
            }
            if (onIt) {
              const to = moveSaid(onIt, saidFor, asOf);
              queuedPlans.current = [...queuedPlans.current, { move: onIt, to, words: alreadyPlannedWords(onIt, to) }];
            }
          } else if (!intent.amountSaid && intent.asked && !asksToPlan(lead)) {
            /*
             * A question about something with no price yet ("I plan next month
             * to get iphone 18 pro max what do you think?"): answered as a
             * question, with what the month can take. Adding it is theirs to
             * ask for, by saying the price (owner, 27 October 2026: "I am
             * asking a question, I said the ai knows if I am asking or
             * adding").
             */
            const first = fresh[0]!;
            pendingPlan.current = { input: first, dueSaid: intent.dueSaid, at: Date.now(), asked: true };
            lastWish.current = { input: first, at: Date.now() };
            youAsked();
            const text = wishOpinion(first, planOpinionFacts(first.due === NO_DATE ? { ...first, due: lastOfMonth(nextOf(asOf).year, nextOf(asOf).month) } : first), intent.hint, { readAs: readAsWords(first, lead) });
            await aiFirst(note, text, { go: plannerPlace });
            return;
          } else if (!intent.amountSaid) {
            const first = fresh[0]!;
            pendingPlan.current = { input: first, dueSaid: intent.dueSaid, at: Date.now() };
            /*
             * Asked too ("I'm planning a trip next month, can I afford it?"):
             * with no amount there is nothing to judge, and today's wallets
             * are not next month's money, so the amount comes first.
             */
            const ask = `${intent.asked ? `To say whether ${first.due > monthEnd ? `${MONTH_NAMES[Number(first.due.slice(5, 7)) - 1] ?? "that month"} can cover it` : "the money covers it"}, I need the amount first. ` : ""}${askAmountWords(intent.title, intent.hint, first.due, intent.dueSaid)}`;
            youAsked();
            say({ kind: "assistant", text: ask, from: "this device", go: plannerPlace });
            log(aiEvent("answered", "budget", { text: ask, model: "this device" }));
            return;
          } else {
            const made = fresh.map((i) => makePlan(i, asOf, "ai"));
            // "... for 80000, what do you think?": the opinion, then the card to add if they want it.
            // "Can I afford a 2000 jacket next month?": the same, for that month; today's wallets are not its money (3 November 2026).
            const later = made.length === 1 && made[0]!.due !== NO_DATE && made[0]!.due > monthEnd;
            if (intent.asked && made.length === 1 && ((asksPlanOpinion(lead) && !isAffordQuestion(lead)) || (later && isAffordQuestion(lead)))) {
              youAsked();
              const plan = made[0]!;
              await aiFirst(note, planOpinion(plan, planOpinionFacts(plan), undefined, { readAs: readAsWords(plan, lead) }), { cards: [{ plan, words: planCardWords(plan, intent.dueSaid) }] });
              return;
            }
            if (intent.asked) queuedPlans.current = made.map((plan) => ({ plan, words: planCardWords(plan, intent.dueSaid) }));
            else {
              youAsked();
              // AI first (3 November 2026): with a model on, it says the app's working and the card follows; with none, the card alone.
              if (ai.disabled) for (const plan of made) offerPlan(plan, planCardWords(plan, intent.dueSaid));
              else await aiFirst(note, made.map((plan) => planCardWords(plan, intent.dueSaid)).join("\n\n"), { go: plannerPlace, cards: made.map((plan) => ({ plan, words: planCardWords(plan, intent.dueSaid) })) });
              return;
            }
          }
        }
      }
    }

    /*
     * A follow-up that only makes sense with the message before it.
     *
     * The owner, 27 September 2026: "I paid all my balances", then "I mean
     * subscription", answered "I could not find an entry in that". It was
     * read alone. "I mean X" is the last thing they said with X in place of
     * the word that was wrong, and so is the short reply to a question the
     * assistant asked instead of guessing. Not while a card or a question is
     * waiting: "I mean 300" there is a correction to it, handled below.
     */
    const waiting = pending !== null || asking !== null || turns.some((t) => (isOffer(t) || isDebt(t)) && t.state === "open");
    const clarified = clarifying.current;
    clarifying.current = null;
    /*
     * "All years", "this year", "2025" alone: the question before, over that
     * period. "All years" after a school total was answered "I do not have
     * the figures for all years" (13 October 2026).
     */
    const period = files.length === 0 && !as && !waiting ? periodOnly(note) : null;
    const periodOf = period ? ([...turns].reverse().find((t): t is Said => t.kind === "you" && !periodOnly(t.text) && !/^\s*\/\//.test(t.text))?.text ?? "") : "";
    if (period && periodOf.trim().split(/\s+/).length >= 3) {
      setDraft("");
      await send(`${periodOf.trim().replace(/[\s?.!]+$/, "")} ${period}`);
      return;
    }
    if (files.length === 0 && !as && !waiting) {
      const meant = meantInstead(note);
      const lastSaid = [...turns].reverse().find((t): t is Said => t.kind === "you")?.text ?? "";
      const reply = note.trim();
      const shortReply = reply.split(/\s+/).length <= 4 && !/\d/.test(reply) && !isQuestion(reply) ? reply : null;
      // A question already goes to the model with the conversation, which reads "I mean" better than a swap of words.
      const previous = clarified ?? (meant && lastSaid && !isQuestion(lastSaid) ? lastSaid : "");
      const word = meant ?? (clarified ? shortReply : null);
      if (previous && word) {
        const both = /^(?:both|all|all of them|lahat|everything)$/i.test(word) ? "bills and subscriptions" : word;
        const again = sayInstead(previous, both, notMeantIn(note));
        setDraft("");
        await send(again);
        return;
      }
    }

    /*
     * An answer to a question about one card of a batch. Read before the
     * router, because "school" or "sent to my friend" means nothing without
     * the question above it; a question or a new entry typed instead is not
     * an answer and goes on as usual (`looksLikeAnswer`).
     */
    /*
     * A question asked hours ago stops waiting: on 15 October 2026 one left
     * from a picture the night before took "but look I havent spend
     * yesterday" as its answer. The card stays open to fix by hand.
     */
    const askedLongAgo = asking !== null && Date.now() - asking.since > ASKING_GOES_STALE_MS;
    if (askedLongAgo) setAsking(null);
    if (asking && !askedLongAgo && files.length === 0 && !as && !wantsDiscardOpen(note) && looksLikeAnswer(note, asking.blank)) {
      setBusy(true);
      try {
        if (await during("Checking your answer", () => answerAsked(note), "Still checking it")) return;
      } finally {
        setBusy(false);
      }
    }

    /**
     * A budget, which is changed on the Budget screen and never from here.
     *
     * "add buget same as last month" came back as "Dropped it.": an entry was
     * waiting for its amount and the sentence was taken as giving up on it.
     * The assistant writes entries only, so the answer is where the button
     * is, and the entry being asked about is left waiting, untouched.
     */
    /**
     * ── The model reads it first, before any rule in this file ──────────
     *
     * This used to run below the two gates underneath it, which meant a
     * pattern decided what a sentence was and the model was asked second,
     * about whatever the pattern had left. The owner asked for the other
     * order, in these words: analyse, then hand to the code that does the
     * work, then show the result.
     *
     * So it is asked first, about the message as typed. The rules below
     * are still here and still matter, but they are now a refinement of
     * one answer rather than the first opinion: they run when the model
     * said this is an entry, or when there was no model to ask.
     *
     * That is also why moving it costs nothing in time. It was already on
     * the critical path for every message that reached it; it is the same
     * one call, asked earlier.
     */
    /**
     * What does this message want.
     *
     * The model decides. Every branch below used to be a regular expression
     * and every one of them got things wrong: "Delete that last" found
     * nothing because "last" was stripped as filler, "how about this week"
     * was answered in prose because the chart follow-up pattern knew nothing
     * about weeks, and "edit the last one" was told the assistant cannot
     * change anything. Those are not patterns, they are sentences that mean
     * something only next to what came before them.
     *
     * `routed` is null when there is no model or it could not answer, and
     * then the local rules run exactly as they did. Wrong sometimes beats
     * absent.
     */
    /*
     * "Change the title", and then the words.
     *
     * 28 September 2026: a receipt's card had been read with the title "Read
     * it" and discarded, and "Change the title" went to the finder for saved
     * rows, which came back with three entries to correct. It was about the
     * card: the one waiting on a question, the one open, or the one just
     * discarded, which comes back for it. Nothing is guessed. The question is
     * what it should say, and the next message is the title.
     */
    const renameFor = renaming.current;
    renaming.current = null;
    if (
      renameFor &&
      files.length === 0 &&
      !as &&
      !/^\s*\/\//.test(note) &&
      !isQuestion(note) &&
      !wantsDiscardOpen(note) &&
      !SKIP_CARD.test(note) &&
      note.trim().split(/\s+/).length <= 24
    ) {
      const title = titleFrom(note);
      const done = `Title set to "${title}".`;
      if (title && renameFor === "pending" && pending) {
        const renamed = { ...pending.draft, description: title };
        setDraft("");
        say({ kind: "you", text: note });
        setPending({ ...pending, draft: renamed });
        const still = nextQuestion(renamed, reference, pending.settled);
        say({ kind: "assistant", text: still ? `${done} ${still.question}` : done, from: "this device" });
        log(aiEvent("asked", "add", { text: note }));
        log(aiEvent("answered", "add", { text: done, model: "this device" }));
        return;
      }
      /*
       * An entry saved a moment ago: its new description as an Edit card,
       * nothing changed until it is applied ("Fix the description of the
       * entry", owner, 14 November 2026: "make sure the description will be
       * editable by ai").
       */
      if (title && renameFor !== "pending" && "rowId" in renameFor) {
        const row = transactions.find((t) => t.id === renameFor.rowId);
        if (row) {
          const number = `#${String(row.recordNumber).padStart(4, "0")}`;
          setDraft("");
          say({ kind: "you", text: note });
          log(aiEvent("asked", "add", { text: note }));
          say({ kind: "change", plan: { rows: [{ before: row, after: { ...row, description: title } }], refused: [] }, state: "open", title: `Edit ${number}`, note: "Only the description changes. The amount, date and wallet stay the same." });
          log(aiEvent("proposed", "add", { entry: `Edit ${number}: ${title}`.slice(0, 200), text: note }));
          return;
        }
      }
      if (title && renameFor !== "pending" && "cardId" in renameFor) {
        const index = turns.findIndex((t) => isOffer(t) && t.state === "open" && t.cardId === renameFor.cardId);
        const turn = turns[index];
        if (turn && isOffer(turn)) {
          setDraft("");
          reviseCard(index, turn, { ...(turn.live ?? turn.proposal.draft), description: title }, done, note);
          log(aiEvent("asked", "add", { text: note }));
          log(aiEvent("answered", "add", { text: done, model: "this device" }));
          return;
        }
      }
    }
    if (files.length === 0 && !as && asksToRename(note)) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      const reads = (d: Draft): string => (d.description.trim() ? ` It reads "${d.description.trim()}" now.` : "");
      let reply = "";
      if (pending) {
        renaming.current = "pending";
        reply = `What should the title say?${reads(pending.draft)}`;
      } else {
        const shown = openCard();
        // The card discarded a moment ago, when none is open: the rename is about it.
        const lastCard = shown
          ? null
          : turns
              .map((t, index) => ({ t, index }))
              .slice(-8)
              .reverse()
              .find(({ t }) => isOffer(t));
        const discarded = lastCard && isOffer(lastCard.t) && lastCard.t.state === "discarded" ? { index: lastCard.index, turn: lastCard.t } : null;
        if (shown) {
          renaming.current = { cardId: shown.turn.cardId };
          reply = `What should the title say?${reads(shown.turn.live ?? shown.turn.proposal.draft)}`;
        } else if (discarded) {
          const back: Offered = { ...discarded.turn, state: "open", live: undefined };
          recordCard(back);
          setTurns((prev) => prev.map((t, i) => (i === discarded.index ? back : t)));
          renaming.current = { cardId: back.cardId };
          reply = `The card you discarded is open again above. What should its title say?${reads(back.proposal.draft)}`;
        } else {
          // No card: the entry this conversation saved last, within the hour, is the one meant.
          const savedAt = (t: Transaction): number => Number(/^t-(\d{13})/.exec(t.id)?.[1] ?? 0);
          const lastAdded = [...turns].reverse().slice(0, 12).find((t): t is Offered => isOffer(t) && t.state === "added" && t.recordNumber !== undefined);
          const row = lastAdded ? [...transactions].reverse().find((t) => t.recordNumber === lastAdded.recordNumber && Date.now() - savedAt(t) < 3600_000) : undefined;
          if (row) {
            renaming.current = { rowId: row.id };
            reply = `What should the description of #${String(row.recordNumber).padStart(4, "0")}, the entry just added, say?${row.description.trim() ? ` It currently reads "${row.description.trim()}".` : ""}`;
          } else {
            reply =
              "There is no card open to rename. For a saved entry, name the day, the item or the amount, or give the record number, and I will find it for you to edit.";
          }
        }
      }
      say({ kind: "assistant", text: reply, from: "this device" });
      log(aiEvent("answered", "add", { text: reply, model: "this device" }));
      return;
    }

    /*
     * A reply to the question under a card goes to that card, first.
     *
     * 28 September 2026, a receipt's card asking "What was it for?": "Cash,
     * i purchase it for my room" became a new entry asking how much it was,
     * "Reed defuser wood and santal" was answered by the chat as a question,
     * and "cash" was answered with the balance of the Cash wallet. Each went
     * to the router, which read it without the question beside it. A short
     * reply that is not itself a question is the answer to the one on
     * screen; a whole new entry with its own figure still starts afresh,
     * further down.
     */
    const answersPending =
      pending !== null &&
      files.length === 0 &&
      !as &&
      !wantsDiscardOpen(note) &&
      // "discard all" with a question open throws the cards away; it was read as the answer, a kind called "Discard all" (14 December 2026 chat run).
      !wantsDiscardAll(note) &&
      (looksLikeAnswer(note, pending.blank) || pendingOptions.includes(note) || (pending.blank === "amount" && saysAllOfIt(note))) &&
      !(
        pending.blank === "amount" &&
        note.trim().split(/\s+/).length >= 4 &&
        !saysAllOfIt(note) &&
        !pendingOptions.includes(note) &&
        readEntry(note, transactions, reference, asOf).draft.flow !== ""
      );
    if (answersPending) {
      setDraft("");
      setBusy(true);
      try {
        await during("Checking your answer", () => answerPending(note), "Still checking it");
      } finally {
        setBusy(false);
      }
      return;
    }

    /*
     * A correction to the entry the question is about, while the question
     * waits: "Its 109", when a receipt read ₱108.00 and asked what it was for.
     * 28 September 2026 it was read as a new entry with no wallet, then by the
     * chat, which printed its own reasoning. Only a reply worded as a
     * correction, and only a change `amend` can name; the question stays.
     */
    if (
      pending !== null &&
      files.length === 0 &&
      !as &&
      !/^\s*\/\//.test(note) &&
      !isQuestion(note) &&
      WORDED_AS_CORRECTION.test(note) &&
      note.trim().split(/\s+/).length <= 10
    ) {
      const change = amend(pending.draft, note, reference, asOf);
      const still = change ? nextQuestion(change.draft, reference, pending.settled) : null;
      if (change && still) {
        setDraft("");
        say({ kind: "you", text: note });
        setPending({ ...pending, draft: change.draft, blank: still.blank });
        say({ kind: "assistant", text: `${change.what} ${still.question}`, from: "this device" });
        log(aiEvent("asked", "add", { text: note }));
        log(aiEvent("answered", "add", { text: change.what, model: "this device" }));
        return;
      }
    }

    /*
     * "read it", "read it again", "look at the receipt": the last picture,
     * read again, with whatever else was said as its context.
     */
    const bareAgain = /^\s*(?:again|try\s+again|read\s+again)\s*[.!]*\s*$/i.test(note);
    const againWasPicture = lastWasPicture.current;
    lastWasPicture.current = false;
    if (
      pending === null &&
      files.length === 0 &&
      !as &&
      asksToReadAgain(note) &&
      (!bareAgain || againWasPicture) &&
      note.trim().split(/\s+/).length <= 14 &&
      lastPictures.current.length > 0
    ) {
      setDraft("");
      /*
       * "You didn't read the other one": only the pictures no card came off,
       * when some did. Every card names the file it was read from.
       */
      const unread = saysOneWasMissed(note) || /\bthe\s+(?:other|rest|missing|failed)\b/i.test(note)
        ? lastPictures.current.filter((p) => !turns.some((t) => isOffer(t) && t.proposal.sourceRef.includes(p.name)))
        : [];
      const again = unread.length > 0 && unread.length < lastPictures.current.length ? unread : lastPictures.current;
      setBusy(true);
      try {
        await during(
          again.length < lastPictures.current.length ? `Reading ${again.map((p) => p.name).join(" and ")} again` : "Reading the picture again",
          // A bare "try again" says nothing about the pictures: they are read with the words first sent with them.
          () => readAttached(note, again, bareAgain && lastPictureWords.current.trim() ? lastPictureWords.current : undefined),
          "Still reading it",
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    /*
     * Asked to read a picture again when none is held: a picture is read and
     * let go, never stored, so after a reload or Clear this view there is
     * nothing to read. "Rescan the other one", half an hour after a list whose
     * first part could not be read, got no answer at all (6 October 2026).
     */
    if (
      pending === null &&
      files.length === 0 &&
      !as &&
      asksToReadAgain(note) &&
      !bareAgain &&
      note.trim().split(/\s+/).length <= 8 &&
      lastPictures.current.length === 0 &&
      turns.some((t) => t.kind === "you" && ((t.described?.length ?? 0) > 0 || /\.(?:jpe?g|png|webp|heic|gif)\b/i.test(t.text)))
    ) {
      setDraft("");
      say({ kind: "you", text: note });
      const reply =
        "That picture is no longer held: pictures are read and let go, never stored, so after the app reloads or the view is cleared there is nothing to read again. Attach it again with + or the camera. Anything it shows that is already in the ledger says so on its card, so nothing is added twice.";
      say({ kind: "assistant", text: reply, from: "this device" });
      log(aiEvent("asked", "add", { text: note }));
      log(aiEvent("answered", "add", { text: reply, model: "this device" }));
      return;
    }

    /*
     * A what-if with money in it, worked out here before anything could
     * read it as an entry or a plan (`scenarioCost.ts`, `setAside.ts`): a
     * price and what it costs to keep, or money imagined in the wallets.
     * "Example i want a car worth millions, then gas is a few thousand a
     * week ... Based on the scenario were running" made two spending cards,
     * and the answer before it forgot the money imagined in each wallet
     * (owner, 20 December 2026: "the ai lost in historical fix it").
     */
    if (files.length === 0 && !as && !/^\s*\/\//.test(note) && isWhatIf(note) && !plainlyDone(note)) {
      const earlier = [...turns].reverse().filter((t): t is Said => t.kind === "you").slice(0, 8).map((t) => t.text);
      const scenario = readScenario(note, earlier);
      const said = moneyImagined(note);
      const stillIn = /\b(?:scenario|same|still|based\s+on|that\s+balance)\b/i.test(note);
      const imagined = said.each !== null || said.all !== null ? said : stillIn ? (earlier.map(moneyImagined).find((m) => m.each !== null || m.all !== null) ?? null) : null;
      const big = scenario !== null && (scenario.once.length > 0 || scenario.running.length > 1 || scenario.eachWallet !== null || scenario.inAll !== null);
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
      if (brief.safe && (big || imagined)) {
        const advice = budgetAdvice({ transactions: reportRows, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes });
        const savings = totalSavingsBalance(transactions, reference.savings);
        const count = Math.max(1, reference.wallets.length);
        const worked =
          scenario && big
            ? scenarioWords(scenario, { wallets: brief.safe.wallets, walletCount: count, savings, usualIncome: advice.typicalIncome, usualOut: advice.total }, formatMoney)
            : imaginedWords(
                { total: imagined!.each !== null ? imagined!.each * count : (imagined!.all ?? 0), each: imagined!.each, count },
                brief.safe,
                setAsideFor({ transactions: reportRows, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes }, brief.safe).usualDay,
                formatMoney,
                formatMedium,
              );
        setDraft("");
        emptyBox();
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        setBusy(true);
        try {
          await askQuestion(note, false, { text: `A what-if, worked out by the app from the owner's figures. Answer with these figures, in this order; never add, subtract or invent one, and add no entry and no plan. ${SAFE_RULE}\n${worked}`, fallback: worked });
        } finally {
          setBusy(false);
        }
        return;
      }
    }

    let routed: { intent: Routed; target: string; period: string; compare: readonly [string, string] | readonly []; draw: ChartHint | null } | null = null;
    /*
     * Said plainly enough to need no model to sort it, with nothing on
     * screen it could be answering: a plan is a question, and money that has
     * moved, with its figure, is an entry. That sorting round trip was the
     * wait before every answer (4 October 2026, "make the system powerful and
     * instant"). The entry is still read by the model, and the question
     * still answered by one: only the sorting is skipped.
     */
    // `waiting`, above: a question, a card or a debt card still open.
    /*
     * A plain question, with nothing on screen it could be answering and no
     * word that changes, removes, sets or draws anything, needs no model to
     * say it is a question: "how am I doing this month?", "is my spending
     * normal?". The sorting round trip came before every such answer (10
     * November 2026, the owner: "make it faster but still think deep"). It
     * is still answered by the model, with everything it had.
     */
    const askedPlainly =
      files.length === 0 &&
      /\?\s*$/.test(note) &&
      /^\s*(?:how|what|why|when|where|which|who|is|are|am|was|do|does|did|can|could|should|would|will)\b/i.test(note) &&
      note.trim().split(/\s+/).length <= 30 &&
      !wantsChart(note) &&
      !turns.slice(-4).some(isChart) &&
      !/\b(?:add|record|log|save|delete|remove|bin|restore|recover|put\s+back|undo|edit|change|move|switch|set|make|raise|lower|plan|allocate|export|pdf|download|print|paid|bought|spent\s+\d|received\s+\d)\b/i.test(note);
    // Read whole on this device: no sorting call, and no model read either, further down (`certainEntry`).
    /*
     * With a card still open too, when the words are a whole new entry of
     * their own: begun with the money's verb, every word read, and no
     * question waiting on an answer. "I transfer from mayabank to maya" with
     * its figure, typed under an open card waited on the model, which is what the open
     * card was for (29 November 2026 robot).
     */
    const newOfItsOwn = pending === null && asking === null && /^\s*(?:i\s+|we\s+)?(?:transfer\w*|sent|paid|spent|bought|withdr[ae]w\w*|received|recieved|got|deposit\w*)\b/i.test(note);
    const certain = (!waiting || newOfItsOwn) && files.length === 0 && !as && certainEntry(note, transactions, reference, asOf);
    const sortedAlready = (!waiting && (isPlan(note) || plainlyDone(note) || todayPlan !== null || askedPlainly)) || certain;
    // A "//" line is a note to the developer: nothing to route, and nothing to wait on a model for.
    if (files.length === 0 && !as && !ai.disabled && !/^\s*\/\//.test(note) && !sortedAlready) {
      setBusy(true);
      try {
        setStage("Reading what you asked");
        routed = await routeMessage({
          text: note,
          history: spokenHistory(turns, HISTORY_TURNS),
          onScreen: {
            openCard: turns.some((t) => isOffer(t) && t.state === "open"),
            chart: turns.some(isChart),
            awaitingAnswer: pending?.blank ?? "",
          },
        });
      } finally {
        setBusy(false);
      }
      // Stopped, or the view cleared, while it was being read: nothing more happens.
      if (generation.current !== began) return;
    }

    /**
     * Whether the rules below get a say.
     *
     * A budget instruction and "paid all my bills" both read as entries to
     * the router, which is exactly the case those two rules exist to catch,
     * so they still run then. A message the model read as a delete, a chart
     * or a question is none of their business and they stand down: that is
     * what asking first is for.
     */
    const modelSawEntry = routed === null || routed.intent === "entry";

    /**
     * A chart beside a question answered in words, when one shows the answer
     * better: where the money went, what cost most, how something moved, two
     * periods side by side. What the model said to draw is used for what the
     * words leave open (`chartAsk.ts`). Not the same chart again, and not for
     * a question about the chart already on screen.
     */
    const credits = reference.credits ?? [];
    const besideFor = (question: string, pair: ComparedPeriods | null = null): Chart[] => {
      const recent = turns.slice(-4).filter(isChart).map((t) => t.chart.title);
      const justShown = recent.length > 0;
      /*
       * A list of questions: a chart only for a line that names one ("Show a
       * chart of my daily spending this month"), drawn from that line alone.
       * The list of eight got none and an answer about another message
       * (owner, 21 December 2026).
       */
      const listed = questionLines(question);
      if (listed.length > 0) {
        const named = listed.filter((l) => wantsChart(l) && !noPicture(l)).slice(0, 3);
        const drawn = named.flatMap((l) => chartsFor(l, localHint(l, credits), null).filter((c) => !oneBar(c)).slice(0, 1));
        return drawn.filter((c, i) => !recent.includes(c.title) && drawn.findIndex((d) => d.title === c.title) === i);
      }
      /*
       * Two periods side by side are drawn beside the words, unless a picture
       * was said not to be wanted. They were only offered (13 October 2026);
       * then "compare my food this month and last month" was answered in
       * words alone, and the owner: "the ai and system should know if to see
       * a chart or text or combine" (21 October 2026). A comparison is both.
       */
      if (pair && !justShown && noPicture(question)) return [];
      /*
       * "Earning" after "Yearly spending in graph": the same window and
       * grouping, the other way round (`bareMeasure`). It drew November's
       * income by item (10 November 2026).
       */
      const lastShown = [...turns].reverse().find(isChart)?.chart;
      const carriedOver = justShown && lastShown && !lastShown.measure && bareMeasure(question) ? `${question}${lastShown.title.replace(/^[^,]*?(?=\s+by\s)/i, "")}` : null;
      if (carriedOver) return chartsFor(carriedOver, localHint(carriedOver, credits), null).filter((c) => !recent.includes(c.title) && !oneBar(c));
      const charts = pair
        ? justShown
          ? []
          : [buildChart(question, reportRows, asOf, undefined, pair)].filter((c): c is Chart => c !== null).map((c) => ({ ...c, asked: question }))
        : (() => {
            const hint = mergeHint(localHint(question, credits), routed?.draw ?? null, question, credits);
            /*
             * Income and debt asked for together are two pictures: what came
             * in by month, and what is owed by month. "Can you show me all
             * revenue and also debt" drew only what was owed (owner's "//it
             * shows me a trend chart but only", 24 November 2026).
             */
            if (measureOf(hint) === "owed" && /\b(?:revenue|income|earn\w*|came\s+in|received)\b/i.test(question) && !justShown && !noPicture(question)) {
              const rest = question.replace(/\b(?:debts?|owed|owe|borrow\w*|loans?|credit|utang|revenue|income|earn\w*|all|also|and|show|me|my|can|you)\b/gi, " ").replace(/\s+/g, " ").trim();
              const asked = `income by month ${rest}${namesWindow(question) ? "" : " this year"}`;
              const income = chartsFor(asked, { by: "month", money: "income" } as ChartHint, null).filter((c) => !oneBar(c));
              return [...income, ...chartsFor(question, hint, null)];
            }
            /*
             * Drawn beside the words when a picture helps, without waiting to
             * be asked (owner, 9 November 2026). A question about cooking with
             * "my budget 500" in it is not one to draw (21 October 2026).
             */
            /*
             * The situation decides, not a word in the message: when the
             * model read the question as one a picture answers (a split, a
             * ranking, a trend, a comparison) and said what to draw, that
             * reading counts as much as a money word would. "can you show me
             * revenu this year by category" had no word the rules knew, and
             * the model's own "draw by category, income" was dropped (owner,
             * 17 December 2026: "it will decide base on situation not on a
             * keyword"). One figure, a yes or no, and advice still get none:
             * `chartHelps` and the model's own empty draw say so.
             */
            const modelSawOne = Boolean(routed?.draw?.by || routed?.draw?.money);
            if (chartHelps(question, hint, justShown) && (presentationFor(question) === "chart" || aboutMoney(question) || measureOf(hint) !== null || modelSawOne)) return chartsFor(question, hint, null);
            return [];
          })();
      return charts.filter((c) => !recent.includes(c.title));
    };
    /** One line after a written answer, when its picture was offered rather than drawn. */
    const offerPicture = (): void => {
      const question = offerAfter.current;
      offerAfter.current = null;
      if (!question) return;
      offeredDraw.current = question;
      say({ kind: "assistant", text: 'Want to see it drawn? Say "pie", "bars" or "trend".', from: "this device" });
    };

    /**
     * What the assistant can do, and where it stops.
     *
     * Answered on this device, from one list (`assistantScope.ts`), so the
     * answer is the same every time and never promises what is not built.
     */
    // A line starting with "//" is a note, handled further down, and never an instruction.
    const isNoteLine = /^\s*\/\//.test(note);

    if (files.length === 0 && !as && !isNoteLine && (wantsCapabilities(note) || asksWhatChartsExist(note))) {
      setDraft("");
      say({ kind: "you", text: note });
      const reply = asksWhatChartsExist(note) ? chartsAnswer() : capabilitiesAnswer();
      say({ kind: "assistant", text: reply, from: "this device" });
      log(aiEvent("asked", "add", { text: note }));
      log(aiEvent("answered", "add", { text: "Said what the assistant can do.", model: "this device" }));
      return;
    }

    const howItWorks = files.length === 0 && !as && !isNoteLine ? howItWorksAnswer(note) : null;
    if (howItWorks) {
      setDraft("");
      say({ kind: "you", text: note });
      say({ kind: "assistant", text: howItWorks, from: "this device" });
      log(aiEvent("asked", "add", { text: note }));
      log(aiEvent("answered", "add", { text: "Said how editing and the bin work.", model: "this device" }));
      return;
    }

    if (files.length === 0 && !as && !isNoteLine && asksAboutSignIn(note)) {
      setDraft("");
      say({ kind: "you", text: note });
      say({ kind: "assistant", text: SIGN_IN_IS_GOOGLE, from: "this device", go: { screen: "settings", tab: "data", label: "Settings, Data" } });
      log(aiEvent("asked", "add", { text: note }));
      log(aiEvent("answered", "add", { text: "Sign-in is Google's.", model: "this device" }));
      return;
    }

    const settingsWords = withAccountWord(note, [...reference.wallets, ...reference.savings]);
    if (files.length === 0 && !as && !isNoteLine && asksSettingsChange(settingsWords)) {
      setDraft("");
      say({ kind: "you", text: note });
      say({ kind: "assistant", text: settingsReplyFor(settingsWords), from: "this device", go: settingsPlaceFor(settingsWords) });
      log(aiEvent("asked", "add", { text: note }));
      log(aiEvent("answered", "add", { text: "Settings are changed on the Settings screen.", model: "this device" }));
      return;
    }

    /**
     * The model answers, with what the app worked out in front of it; the
     * app's own words only when no model does (`askQuestion`).
     */
    const answerWithModel = async (worked: string, fallback: string, drawn: readonly Chart[] = []): Promise<void> => {
      setBusy(true);
      try {
        await askQuestion(note, false, { text: worked, fallback }, drawn);
        flushPlans();
        offerPicture();
      } finally {
        setBusy(false);
      }
    };

    /*
     * The recommended budget as a card to apply, right after the answer that
     * recommends it, when the message asked for one to be set: "can you set a
     * plan?" (4 October 2026). The app's own parts, as "set it" would put
     * them; every figure can be changed on the card before Apply.
     */
    const offerAdvisedBudget = (advice: BudgetAdvice, months?: { readonly toMonth?: number | undefined }): void => {
      if (!sink.canBudget) return;
      const spendingAt = advice.fit && !advice.fit.fits ? advice.fit.spending : advice.spending;
      const ask: BudgetAsk = {
        kind: "tracks",
        year: advice.year,
        month: advice.month,
        spending: spendingAt,
        billsSubs: advice.billsSubs,
        scope: "month",
        ...(months?.toMonth && months.toMonth > advice.month ? { toMonth: months.toMonth } : {}),
      };
      const plan = planBudget(ask, budgets, asOf, new Date().toISOString());
      if (plan.outcome.refused || plan.outcome.written.length === 0) return;
      const note = advice.fit
        ? `From the ${formatMoney(advice.fit.income)} ${advice.fit.income === advice.typicalIncome ? "you usually receive" : "you expect"}: ${formatMoney(advice.billsSubs)} for bills and subscriptions, ${formatMoney(spendingAt)} for spending.`
        : undefined;
      say({ kind: "budget", plan, state: "open", ask, ...(note ? { note } : {}) });
      log(aiEvent("proposed", "add", { entry: plan.words, text: note ?? plan.words }));
    };

    /**
     * Questions the app can work figures out for, always answered by the model.
     *
     * The owner, 28 September 2026: "I want ai first not system always ai",
     * and then "make it better ai first allways" after "but based on my
     * current budget and give me realistic costing", asked about eating out,
     * was answered with October's whole budget because it said "realistic"
     * and "budget". The device is not the one to decide what a sentence
     * means. It works out what the question may need, whether something is
     * affordable (`affordAsk.ts`), a budget (`budgetAdvice.ts`), a sum
     * (`spendAsk.ts`), and hands that to the model, which reads the question
     * and answers it. The device's own words are said only when no model
     * answers.
     */
    /*
     * "That's treat", with a Food card open, is a correction to the card. It
     * was read as a question about Treat spending and answered with the
     * month's Treat total, and the card was saved as Food (7 October 2026).
     * A short message that changes something on the open card goes to the
     * card, further down; a question mark keeps it a question.
     */
    const correctsOpenCard = (() => {
      const card = openCard();
      return card !== null && files.length === 0 && !as && !/\?\s*$/.test(note) && note.trim().split(/\s+/).length <= 8 && amend(card.turn.proposal.draft, note, reference, asOf) !== null;
    })();
    if (files.length === 0 && !as && !isNoteLine && !correctsOpenCard && (!essay || entriesInside(note) < 2)) {
      /** "should I go eat outside today?": a decision about spending, like "can I afford". */
      // And "can I go to gym?", "pwede ba ako kumain sa labas": the same decision, worked by the app (13 October 2026 audit).
      const SHOULD_I = /\bshould i (?:go|eat|buy|get|order|spend|pay|try|treat|grab|have)\b|\bis it (?:ok|okay|fine|wise) (?:to|if i) (?:buy|eat|spend|get|order|go)\b/i;
      const CAN_I = /\b(?:can|could|may) i (?:go|eat|buy|get|order|try|treat|grab|have|afford)\b|\bpwede (?:ba )?(?:ako|akong) (?:mag|kumain|bumili|pumunta)/i;
      // "how much can I ...", "what can I buy with": the safe figure's question, not one decision.
      const decides = (t: string): boolean => isAffordQuestion(t) || SHOULD_I.test(t) || (CAN_I.test(t) && !/\b(?:how (?:much|many)|what can i)\b/i.test(t));
      const recentAsked = [...turns].reverse().slice(0, 8).filter((t): t is Said => t.kind === "you").map((t) => t.text);
      const earlierAfford = recentAsked.find((t) => isAffordQuestion(t)) ?? null;
      const decisionBefore = recentAsked.slice(0, 2).find(decides) ?? null;
      // "based on balance not budget", "so is it an option?", "but based on my current budget": the same decision.
      const again =
        !decides(lead) && goesByBalance(lead) && earlierAfford
          ? earlierAfford
          : !decides(lead) && decisionBefore && followsUpDecision(lead)
            ? decisionBefore
            : null;
      /*
       * Spending said to be coming in a month ahead, asked about: "If I expect
       * 15000 allowance and have 9k tuition pending, is it enough for
       * November?", "can I afford a 9k tuition next month?", "I will spend
       * 2000 for my birthday on November 5, can I still keep my budget?". Each
       * is about that month's money and budget, never about today's wallets
       * (the first two were answered against today's PHP 700.85) and never a
       * budget to set (the third made a PHP 2,000.00 budget card), 26 October
       * 2026.
       */
      const comingSaid = plannedSpendIn(ruled);
      const ahead = aheadMonthIn(ruled, asOf) !== null;
      const planQuestion =
        !essay && comingSaid.length > 0 && ahead && (isQuestion(ruled) || /\b(?:can|could|will|would|should|is|am|do)\s+(?:i|it|that|my)\b/i.test(ruled)) && !/^\s*(?:please\s+|pls\s+)?(?:set|make|change|put|raise|lower|use)\b/i.test(ruled);
      /*
       * "does my plan next month and my spending and budget align properly?"
       * (27 October 2026): the Planner's plans, the usual month and the budget
       * set, side by side for that month. It got the running month's headline.
       * With a budget set it is the "does it hold" answer; without one, what
       * the month needs.
       */
      const plansAlign =
        !essay &&
        todayPlan === null &&
        /\b(?:my|the|these|those|our)\s+(?:\w+\s+)?(?:plans?|planner)\b|\bplanned\b/i.test(ruled) &&
        // "let me know if I can afford my plan next month?" (27 October 2026) is the same question without the word budget.
        ((/\bbudget/i.test(ruled) &&
          /\b(?:align\w*|aligned|match\w*|line\s+up|in\s+line|fit\w*|on\s+track|add\s+up|work\s+out|enough|cover\w*|ok(?:ay)?|balanced?|consistent|make\s+sense|realistic|kaya|tugma)\b/i.test(ruled)) ||
          /\b(?:afford|enough\s+(?:money|for)|cover|kaya(?:ng|ko)?|pay\s+for)\b/i.test(ruled)) &&
        !/^\s*(?:please\s+)?(?:add|put|move|change|edit|rename|skip|remove|delete|pay|mark)\b/i.test(ruled);
      const keepsBudget =
        (planQuestion && /\b(?:keep|stay\s+(?:within|in|under|on)|fit|within|over|break|blow|still\s+(?:in|on|within))\b[^?.!]{0,30}\bbudget\b|\bbudget\b[^?.!]{0,25}\b(?:enough|hold|still|ok(?:ay)?|cover)\b/i.test(ruled)) || plansAlign;
      const affordish = (!essay && !planQuestion && !plansAlign && !asksWhatItNeeds(ruled) && (decides(lead) || again !== null)) || todayPlan !== null;

      const advised = lastAdvice.current;
      const stillHere = advised !== null && turns.slice(-12).some((t) => t.kind === "you" && t.text === advised.asked);
      const income = expectedIncomeIn(ruled);
      const splitAgain = stillHere && asksForTheSplit(ruled) && ruled.split(/\s+/).length <= 16;
      // "what if I get 10000 instead": the same month again, held to the new figure.
      const newIncome =
        stillHere && income !== null && !asksBudgetAdvice(ruled) && ruled.split(/\s+/).length <= 14 && !saysMoneyMoved(ruled) && !/^\s*(?:please\s+)?(?:remember|tandaan|keep in mind|note that|take note|fyi)\b/i.test(ruled);
      /*
       * "Can you run some checks and validate that budget if fits?" after a
       * recommendation: the same month, checked against the income, by the
       * app. It went to the model, which then offered the same budget again
       * and invented a ₱14,000 limit (13 October 2026).
       */
      const checksFit = stillHere && income === null && !splitAgain && /\b(?:validat\w*|verify|check\w*|fits?|fitting|realistic|sustainable|kaya)\b/i.test(ruled) && ruled.split(/\s+/).length <= 18;
      /*
       * "If I have 9k in tuition pending how much do i need including my budget
       * to survive next month?": what the month takes against the money for it,
       * worked out step by step (26 October 2026). Not a question about today.
       */
      const needs = !affordish && !essay && ((!keepsBudget && (asksWhatItNeeds(ruled) || planQuestion)) || plansAlign);
      /*
       * "Work out my budget with my new revenue", "can we just adjust my
       * budget based on income this month and not debt" ask for the budget
       * built from the money that came in: the income plan's card below, not
       * advice with a median figure (owner, 24 November 2026).
       */
      const fromIncome = readIncomePlan(ruled) !== null;
      const budgetish = !affordish && ((asksBudgetAdvice(ruled) && !fromIncome) || splitAgain || newIncome || checksFit || needs || keepsBudget);
      const spent = !affordish && !budgetish && !essay && !wantsChart(note) ? readSpendAsk(ruled, knownItems, asOf, reference.wallets) : null;
      // "how much have I earned since the beginning", "all income since 2022, not only Framelink" (earnAsk.ts).
      const earned = !affordish && !budgetish && !spent && !wantsChart(note) ? readEarnAsk(ruled, reference.revenueCategories, asOf) : null;

      // "How much do I owe?", "when is my Maya Credit due?", "how much does Father owe me?" (`debtAsk.ts`).
      const owes = !affordish && !budgetish && !spent && !earned && !wantsChart(note) ? readDebtAsk(ruled, debts) : null;
      // "Am I spending too much on food?": this month against the same days of the three before (paceAsk.ts).
      const pace = !affordish && !budgetish && !spent && !earned && !owes && !essay && !wantsChart(note) ? readPaceAsk(ruled, knownItems) : null;
      // "What did I save this month?": moved into savings, from the ledger (`savedAsk.ts`).
      const savedQ = !affordish && !budgetish && !spent && !earned && !owes && !pace && !essay && !wantsChart(note) ? readSavedAsk(ruled, asOf) : null;
      /*
       * "If I have 1 million in Maya Bank, how much interest will it gain?":
       * at the rate the account actually earned, worked out here. The model
       * made a rate from one credit and answered about a tenth of what the
       * account's own rate gave (owner, 20 November 2026).
       */
      const interestIf = !affordish && !budgetish && !essay ? readInterestIf(ruled, [...reference.wallets, ...reference.savings]) : null;
      if (interestIf) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const reply = interestIfWords(interestIf, reportRows, asOf);
        await answerWithModel(`What the money would earn, worked out by the app from the interest the account was actually credited and the balance it held each day. Answer with these figures, in your own words, and do no arithmetic of your own:\n${reply}`, reply);
        return;
      }
      if (savedQ) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const reply = savedAnswer(savedQ, reportRows, reference.wallets, reference.savings);
        await answerWithModel(`What they saved, worked out by the app from the ledger: money moved from their wallets into savings, less what came back out, and what landed in savings on its own. Answer with these figures, in your own words, and do no arithmetic of your own:\n${reply}`, reply);
        return;
      }
      if (affordish || budgetish || spent || earned || owes || pace) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", budgetish ? "budget" : "add", { text: note }));
        // A chart asked for next ("chart it", "in a pie") is of this.
        if (spent || earned || owes) drawnNext.current = { question: ruled, at: Date.now() };

        if (affordish) {
          /*
           * A bill or subscription asked about for a later month: counted in
           * every month already, said so with what it last cost. "Can I
           * afford my wifi bill next month?" was answered from November's
           * wallets (3 November 2026).
           */
          const thisEnd = lastOfMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)));
          const ahead = aheadMonthIn(lead, asOf);
          const laterDue = whenFor(lead, asOf)?.due ?? "";
          const laterMonth = /\bnext\s+month\b/i.test(lead) ? "next month" : ahead ? `${MONTH_NAMES[ahead.month - 1]} ${ahead.year}` : laterDue > thisEnd ? `${MONTH_NAMES[Number(laterDue.slice(5, 7)) - 1]} ${laterDue.slice(0, 4)}` : null;
          const recurring = laterMonth && todayPlan === null && !again ? recurringNamed(lead, reference) : [];
          if (laterMonth && recurring.length > 0) {
            const reply = recurringLaterAnswer(recurring, laterMonth, reportRows, formatMoney);
            await answerWithModel(`A bill or subscription they asked about for ${laterMonth}, as the app reads it: it is counted in every month already. Say so, with what it last cost, in your own words; do no arithmetic of your own and never answer from today's wallets.`, reply);
            return;
          }
          const read = readAffordAsk(again ? `${again} ${lead}` : lead, transactions, reference, asOf);
          // A plan for today is a breakdown, not a yes or no: "Food usually costs you", the day's figures after it.
          const asked = todayPlan !== null ? { ...read, yesNo: false, when: read.when ?? ("today" as const) } : read;
          // What "see it in trend" next is about: the things named, not all spending (26 October 2026).
          drawnNext.current = { question: asked.items.length > 0 ? `${asked.items.join(" and ")} spending` : ruled, at: Date.now() };
          const reply = affordAnswer(asked, { transactions: reportRows, reference, budgets, debts, asOf });
          await answerWithModel(
            [
              todayPlan !== null
                ? `They are planning to spend today (${todayPlan}) and want today's money laid out, not an entry and not a plan for the Planner: nothing has moved. Give today's breakdown from these figures: what it usually costs them going by their own entries, whether it fits today's safe to spend, what the month's money can cover and what that leaves a day from tomorrow, and the budget said apart. Never write an Entry line or a Plan line under it.`
                : `Whether they can afford it, as the app reads it: what the spending wallets hold less the bills and debt payments still due, what the thing usually costs going by their own entries, and the budget said apart.${again ? ` This message follows up on "${again}": it is the same decision.` : ""} Use it for the call and for what it would realistically cost; if they ask to go by the budget, give the budget's side too, and then the overall call. Answer what the message actually asks.`,
              reply,
            ].join("\n"),
            reply,
          );
          return;
        }

        if (budgetish) {
          /*
           * Asked to set one, not only for one: "can you set a plan?", "adjust
           * my budget this month". The answer recommends it and the card to
           * apply it comes with the answer, one step rather than "add it".
           */
          // "Add it as a plan" is the Planner, never a budget to set (27 October 2026: it made a Budget change card).
          const setsIt = !splitAgain && SETS_BUDGET.test(ruled) && !ASKS_ONLY.test(ruled) && !asksToPlan(ruled);
          // The month beside the word budget first: a long message names others.
          const named = adviceMonthIn(ruled, asOf) ?? (planQuestion || plansAlign ? aheadMonthIn(ruled, asOf) : null) ?? (essay ? null : (() => {
            // "Is my budget too tight compared to last month": last month is what it is measured against, not the month asked about (21 December 2026 sweep, a July card in August).
            const span = spanIn(lead.replace(/\b(?:compared\s+(?:to|with)|than|vs\.?|versus|against|from)\s+(?:the\s+|my\s+)?(?:last|previous)\s+month(?:'s)?\b/gi, " "), asOf);
            return span && span.anchored !== false ? { year: span.year, month: span.month } : null;
          })());
          const next = nextOf(asOf);
          /*
           * "if I received my salary worth 10k today, how can I budget it": money
           * that arrives now is budgeted from now, in the month running. It was
           * planned for the month after (3 October 2026, a November card).
           */
          const arrivesNow = income !== null && /\b(?:today|now|ngayon|kanina|this month)\b/i.test(ruled);
          /*
           * "Work out my budget based on the new balance": the money held now
           * is this month's, so the budget is this month's. It recommended
           * December on 18 November 2026, and "November" had to be said.
           */
          /*
           * "Rework my budget based on the one that I recieved": the money that
           * came in, and the budget already set, are this month's. It
           * recommended January on 3 December 2026, and "That is this month"
           * had to be said.
           */
          const fromHeldNow =
            (/\b(?:(?:new|current|my|the)\s+balances?|what\s+i\s+(?:have|hold)\s+(?:now|left)|money\s+(?:i\s+have\s+)?(?:now|left)|wallets?\s+(?:now|hold)|remaining|left\s+this\s+month)\b/i.test(ruled) ||
              /\b(?:the\s+one|what|the\s+money|money|income|salary|pay)\s+(?:that\s+)?i\s+(?:just\s+)?(?:re?c(?:ie|ei)ved?|got|earned)\b/i.test(ruled) ||
              /\b(?:re-?work|redo|re-?do|revise|adjust|update|fix)\s+(?:my|the)\s+(?:current\s+)?budget\b/i.test(ruled)) &&
            !/\bnext\s+month\b/i.test(ruled);
          /*
           * "is the new budget reasonable?" is about the budget that is set:
           * the month named, else the one whose budget changed last, else
           * this month. It went to next month by default (5 October 2026).
           */
          const judging = judgesSetBudget(ruled) && !splitAgain && !newIncome;
          const thisMonth = { year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)) };
          /*
           * "can I afford my plan?" with no month said: the month of the plan
           * it names ("my tuition plan"), else of the next open plan ahead.
           */
          const planMonth = (() => {
            if (!plansAlign || named) return null;
            const ahead = (settings.plans ?? [])
              .filter((p) => p.status === "open" && p.due !== NO_DATE && p.due.slice(0, 7) > asOf.slice(0, 7))
              .sort((a, b) => (a.due < b.due ? -1 : 1));
            const lowered = ruled.toLowerCase();
            const pick = ahead.find((p) => p.title.toLowerCase().split(/\s+/).some((w) => w.length > 3 && lowered.includes(w))) ?? ahead[0];
            return pick ? { year: Number(pick.due.slice(0, 4)), month: Number(pick.due.slice(5, 7)) } : null;
          })();
          const target =
            named ??
            planMonth ??
            (judging ? (newestBudgetChange(budgets, asOf) ?? thisMonth) : null) ??
            ((splitAgain || newIncome || checksFit) && advised
              ? { year: advised.advice.year, month: advised.advice.month }
              : arrivesNow || fromHeldNow
                ? { year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)) }
                : { year: next.year, month: next.month });
          const said = income ?? (advised && stillHere && advised.advice.fit ? advised.advice.fit.income : null);
          const keep = savingsGoalIn(ruled) ?? (advised && stillHere && advised.advice.fit ? advised.advice.fit.keep : null);
          // What they said is coming (tuition, a trip), kept for the follow-ups on the same budget.
          const saidComing = plannedSpendIn(ruled);
          const typedPlans = saidComing.length > 0 ? saidComing : advised && stillHere ? (advised.advice.planned ?? []) : [];
          /*
           * And the Planner's own plans for that month, so "how much do I need
           * next month" counts the tuition already planned (docs/16-PLANNER.md,
           * P5). One said now with the same amount is not counted twice.
           */
          const onPlanner = plannedIn((settings.plans ?? []).map((p) => viewOf(p, { transactions, accounts: settings.accounts, asOf })), target.year, target.month);
          const planned = [...typedPlans, ...onPlanner.filter((p) => !typedPlans.some((x) => x.amount === p.amount))];
          /*
           * A month after next is read from the same months next month is, as
           * the Budget screen's forecast reads it: December said a usual month
           * of PHP 14,672.00 in the chat and PHP 15,172.00 there (19 October
           * 2026 audit).
           */
          const nextUp = nextOf(asOf);
          const readFrom = target.year * 12 + target.month > nextUp.year * 12 + nextUp.month ? { readBefore: { year: nextUp.year, month: nextUp.month } } : {};
          const first = budgetAdvice({ transactions: reportRows, year: target.year, month: target.month, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes, income: said, keep, planned, ...readFrom });
          /*
           * "based on my income and spending" with no figure: held to the
           * income they usually receive, the median month over the same
           * months the spending is read from (4 October 2026).
           */
          // "one that would fit my needs", "does it fit" when it does not: held to the usual income too.
          // "How much do I need" is answered against the money too, so its budget is held to the income as well.
          const byIncome = said === null && first.typicalIncome > 0 && (needs || BY_INCOME.test(ruled) || (FITS.test(ruled) && first.total + first.debtDue > first.typicalIncome));
          const held = byIncome ? first.typicalIncome : said;
          const advice = byIncome ? budgetAdvice({ transactions: reportRows, year: target.year, month: target.month, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes, income: held, keep, planned, ...readFrom }) : first;
          if (keepsBudget) {
            const set = budgetForMonth(budgets, target.year, target.month);
            if (set.spending + set.billsSubs > 0) {
              const held = budgetAdvice({ transactions: reportRows, year: target.year, month: target.month, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes, income: set.spending + set.billsSubs + first.debtDue, planned, ...readFrom });
              const kept = keepWords(first, held, set);
              lastAdvice.current = { advice: first, text: kept, asked: note };
              await answerWithModel(
                [
                  `Whether the budget already set for ${first.name} holds with what they said is coming, worked out by the app: the budget set, their usual month, what is coming on top, and what keeping it would take. These figures are correct: quote them, never recompute them, and never recommend setting the budget to the planned amount alone.`,
                  planned.length > 0
                    ? `What is coming (${planned.map((l) => `${l.name} ${formatMoney(l.amount)}`).join(", ")}, from what they said and the Planner) is money they will pay out, on top of the usual month.`
                    : `Nothing is planned for ${first.name} on the Planner and they said nothing coming: say so, and judge the budget against the usual month alone.`,
                  ...(plansAlign ? ["They asked whether their plans, their spending and the budget line up: answer yes or no first, then each of the three in one line, from these figures."] : []),
                  kept,
                ].join("\n"),
                kept,
              );
              return;
            }
          }
          if (judging) {
            const tracks = assessMonthFor(reportRows, budgets, target.year, target.month);
            const phase = target.year * 12 + target.month - (thisMonth.year * 12 + thisMonth.month);
            const daysLeft = phase < 0 ? 0 : phase > 0 ? daysInMonth(target.year, target.month) : daysLeftInMonth(asOf);
            // The money as well as the plan, for the month running (`judgeWords`).
            const running = phase === 0 ? monthBrief({ transactions: reportRows, reference, budgets, debts, year: target.year, month: target.month, asOf }).safe : null;
            const judged = judgeWords(advice, tracks, daysLeft, running ? { safe: running.safe, perDay: running.perDay } : null);
            if (judged !== null) {
              await answerWithModel(
                [
                  `They are asking whether the budget already set for ${advice.name} is reasonable. The app set it against their usual month, what is left of it and the money they hold; these figures are correct, so quote them and never recompute them. Answer yes or no on whether it can hold, judging the plan and the money both: when the money is less than the budget left, say the budget cannot be kept from what is held, and give the money's figure a day. Never judge from the first days' average. Do not recommend a different budget unless they ask for one.`,
                  judged,
                ].join("\n"),
                judged,
              );
              return;
            }
          }
          /*
           * "validate that budget if it fits": yes or no on the one recommended
           * before, then the one held to the income (13 October 2026).
           */
          const php = (c: Centavos): string => formatMoney(c).replace("₱", "PHP ");
          const prior = checksFit && advised ? advised.advice : null;
          const priorTotal = prior ? (prior.fit && !prior.fit.fits ? prior.fit.spending : prior.spending) + prior.billsSubs : 0;
          const verdict = !prior
            ? ""
            : prior.fit
              ? `${prior.fit.fits ? "Yes" : "No"}: the ${php(priorTotal)} budget ${prior.fit.fits ? "fits" : "does not fit"} the ${php(prior.fit.income)} you expect. `
              : prior.typicalIncome > 0
                ? priorTotal + prior.debtDue > prior.typicalIncome
                  ? `No: the ${php(priorTotal)} budget is ${php(priorTotal + prior.debtDue - prior.typicalIncome)} more than your usual month brings in (${php(prior.typicalIncome)}). Held to that income instead: `
                  : `Yes: the ${php(priorTotal)} budget fits your usual month's ${php(prior.typicalIncome)}, with ${php(prior.typicalIncome - priorTotal - prior.debtDue)} to spare. `
                : "";
          /*
           * What the month needs, step by step, before the budget: the usual
           * month, what is coming, the debt due, against the income, what
           * carries over and the savings (`needWords`).
           */
          const nextUpMonth = nextOf(asOf);
          const isNext = target.year === nextUpMonth.year && target.month === nextUpMonth.month;
          // This month's money only: the month asked about already counts its own bills and debt (2 December 2026).
          const nowSafe = isNext ? monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf }).safe : null;
          const carry = nowSafe ? Math.max(0, nowSafe.free + nowSafe.reservedAhead) : null;
          const needText = needs
            ? needWords(first, {
                incomeSaid: said,
                carry,
                savings: reference.savings.map((name) => ({ name, amount: walletBalance(transactions, name) })),
                verdict: /\b(?:afford|enough|kaya|kakayanin|can\s+i|will\s+i\s+(?:have|make|survive))\b/i.test(ruled),
              })
            : "";
          const text = `${verdict}${needText ? `${needText}\n\n` : ""}${adviceWords(advice, { plannedSaid: needText !== "" })}`;
          lastAdvice.current = { advice, text, asked: note };
          incomeAnswered.current = null;
          await answerWithModel(
            [
              `A budget for ${advice.name}, as the app works it out from the ledger: each item's median month over the months it names, the bills and subscriptions still running, one-offs and stopped ones left out${byIncome ? `, held to the income they usually receive, ${formatMoney(advice.typicalIncome)} a month` : held ? ", held to the income they said" : ""}. Its figures are correct: never change or recompute them.`,
              /*
               * 3 October 2026: held to a PHP 10,000.00 salary, the answer
               * recommended the usual month, PHP 15,122.00, "leaving room for
               * the salary and your wallets", and that went on the card.
               */
              held
                ? `It is held to ${byIncome ? "their usual income" : "the income they said"}: the total to recommend is the one in its first sentence, never the usual month's, and money already in their wallets is not part of it. Say what the income covers first (bills, then spending), and what is left to save.`
                : "",
              planned.length > 0
                ? `What they said is coming (${planned.map((l) => `${l.name} ${formatMoney(l.amount)}`).join(", ")}) is money they will pay out, counted in full on top of the usual month and never cut: never call it income, money they have or money they expect to receive.`
                : "",
              needs
                ? "They asked how much the month needs: open with that figure and keep every step of the working as it is laid out (each part, the total, the money for it, short or to spare, what carries over, the savings), then the budget held to the money. Never skip a step or combine figures yourself."
                : "",
              setsIt ? "A card with these figures is shown under your answer for them to apply: say so in one short sentence, and never say it is set or applied." : "",
              queuedPlans.current.some((q) => "plan" in q)
                ? `A Planner card for ${queuedPlans.current.flatMap((q) => ("plan" in q ? [`${q.plan.title} ${formatMoney(q.plan.amount)}`] : [])).join(" and ")} is shown under your answer for them to press: say so in one short sentence at the end. Never tell them to type a command, and never write a Plan line.`
                : "",
              splitAgain
                ? "They are asking for the parts of the budget recommended earlier: give the split, grouped as it is."
                : `If they are asking for a budget, open with "I recommend a budget of" and its total and month, give the split, and explain why in your own words, naming the months it read and what was left out. If the message asks something else, answer that and use this only where it helps.`,
              text,
            ].join("\n"),
            // The card is under the answer already, so the line saying how to get one goes.
            setsIt ? withoutSetIt(text) : text,
          );
          if (setsIt) offerAdvisedBudget(advice);
          return;
        }

        if (owes) {
          const reply = debtAnswer(owes, debts, reportRows, asOf);
          await answerWithModel(
            `What is owed, worked out by the app from the debt and On behalf lines exactly as the Debt screen shows them: each line's balance, its next due date and amount. Answer with these figures, in your own words, and do no arithmetic of your own:\n${reply}`,
            reply,
          );
          return;
        }

        if (earned) {
          const reply = earnAnswer(earned, reportRows, debts, asOf);
          await answerWithModel(
            `The income the message asks about, worked out by the app from the whole ledger, and nothing carried over from an earlier question: a source is counted only if this message names it. Answer with these figures, in your own words, and do no arithmetic of your own:\n${reply}`,
            reply,
          );
          return;
        }

        if (pace) {
          const reply = paceAnswer(pace, reportRows, asOf, pace.item ? (categoryLimits(budgets[asOf.slice(0, 4)], Number(asOf.slice(5, 7))).get(pace.item) ?? null) : null);
          await answerWithModel(`Whether they spend too much, worked out by the app from the ledger: this month to today against the same days of the three months before, and the limit when one is set. Answer with these figures, in your own words, and do no arithmetic of your own:\n${reply}`, reply);
          return;
        }

        if (spent) {
          const reply = spendAnswer(spent, reportRows, asOf, reference.spendingTypes);
          // "how much did I spend each month this year": the months drawn as well as summed.
          await answerWithModel(`The sum the message asks about, worked out by the app from the ledger. Answer with it, in your own words:\n${reply}`, reply, besideFor(ruled));
          return;
        }
      }
    }

    /**
     * A budget, set from here.
     *
     * "add buget same as last month" used to be refused with directions to
     * the Budget screen. The owner asked for the assistant to change
     * everything but Settings, so the change is worked out with the Budget
     * screen's own rules and shown on a card to apply.
     */
    /*
     * "So why did you add that?", "Now are you sure with that? Look 28k all
     * total": questions about what was just done, answered, never a card. The
     * second made a budget card for the wrong month, and the owner had to say
     * "I am asking a question" (19 October 2026).
     */
    const challenges =
      /\b(?:why|how come|are you (?:sure|certain)|is (?:that|it|this) (?:right|correct|true|enough)|did you)\b/i.test(ruled) &&
      !/^\s*(?:please\s+|pls\s+)?(?:set|make|change|put|raise|lower)\b/i.test(ruled);
    const couldBudget = files.length === 0 && !as && !isNoteLine && sink.canBudget && !challenges;
    // Kinds already limited are limitable by name, whatever the list says (7 October 2026 limits audit).
    const limited = Object.keys(budgets[asOf.slice(0, 4)]?.categories ?? {});
    // A form of lines ("Bills and subscriptions: 1641", "Spending: 6359") is read whole, not by its first line.
    let budgetAsk = couldBudget ? readBudgetAsk(isBudgetForm(ruled) ? ruled : lead, reference, asOf, limited) : null;

    /*
     * A limit asked about, or one on something a limit cannot count. "did I
     * go over my 3000 food limit?" made a card; "limit grab to 500" became
     * PHP 500.00 for the whole spending budget; "limit subscriptions to 500"
     * made a limit nothing could reach (7 October 2026 limits audit). Each
     * is answered here, with the Budget screen's own figures.
     */
    if (couldBudget && !budgetAsk) {
      const kinds = limitKinds(reference, limited);
      const talk = /\b(?:limit|cap)\b/i.test(ruled) ? limitTalk(ruled, kinds) : null;
      const [ly, lm] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))];
      const reply = talk
        ? talk.kind === "structural"
          ? `Subscriptions and bills have no limit of their own: they are budgeted together, ${formatMoney(budgetForYear(budgets, ly).billsSubs[lm - 1] ?? 0)} for ${MONTH_NAMES[lm - 1]}, and each is followed by name on the Budget screen. To change it, say "set bills and subscriptions to 2000".`
          : (() => {
              // A bill or subscription by name ("limit spotify to 100"): its own track, followed one by one (27 October 2026).
              const recurring = [...reference.bills, ...reference.subscriptions].find((b) => b.toLowerCase() === talk.name.toLowerCase());
              if (recurring) {
                const isSub = reference.subscriptions.some((b) => b.toLowerCase() === talk.name.toLowerCase());
                return `${recurring} is a ${isSub ? "subscription" : "bill"}, so it has no limit of its own: bills and subscriptions share one budget, ${formatMoney(budgetForYear(budgets, ly).billsSubs[lm - 1] ?? 0)} for ${MONTH_NAMES[lm - 1]}, and each is checked by name on the Budget screen. To change that budget, say "set bills and subscriptions to 2000".`;
              }
              return `There is no kind of spending called "${talk.name}" to limit. Kinds you can limit: ${kinds.slice(0, 10).join(", ")}. Say one of them, for example "limit ${(kinds[0] ?? "Food").toLowerCase()} to 3000".`;
            })()
        : asksAboutLimit(ruled, kinds)
          ? limitAnswer(ruled, limitLines(reportRows, budgets, debts, ly, lm), lm, asOf, kinds)
          : null;
      if (reply) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "budget", { text: note }));
        say({ kind: "assistant", text: reply, from: "this device" });
        log(aiEvent("answered", "budget", { text: reply, model: "this device" }));
        return;
      }
    }
    /** What the card says under its figures: where they came from, when that is worth saying. */
    let budgetNote = "";
    /*
     * "base my budget on my 10k income, save 20%": the budget worked out from
     * income (`budgetFromIncome`), made as the usual card, which the owner
     * applies. For the month that is running it is held to what the money
     * keeps; a refused plan says why and makes no card (13 October 2026).
     */
    const incomePlan = couldBudget ? readIncomePlan(ruled) : null;
    /*
     * "lower my budget to what my money can keep", "add the money that came
     * in to my budget, keep 2000 for savings": the Budget screen's two moves,
     * worked out by the app and made as the usual card (13 October 2026).
     */
    const lastWasBudgetCard = [...turns].reverse().find((t) => t.kind !== "you")?.kind === "budget";
    /*
     * "Ok add that new budget" after the budget-against-income answer: the
     * money that came in added to spending, as far as the money keeps, as
     * that answer said. It put up an older November recommendation for
     * October instead, ₱12,528.00 down (19 October 2026).
     */
    const afterIncome =
      incomeAnswered.current !== null &&
      turns.slice(-12).some((t) => t.kind === "you" && t.text === incomeAnswered.current) &&
      !/\b(?:lower|reduce|cut)\b/i.test(ruled) &&
      /\b(?:add|apply|set|use|do|go|yes|ok(?:ay)?|sige|update|change|raise)\b/i.test(ruled) &&
      /\b(?:that|it|this|budget|suggest\w*|propos\w*|change|raise)\b/i.test(ruled) &&
      ruled.split(/\s+/).length <= 14;
    /*
     * The model's own last answer proposing this month's raise or cut ("you
     * can raise your October spending budget by PHP 1,229.51 at most"): "add
     * the proposed budget changes" does that, the app working the figures out.
     */
    const answered = [...turns].reverse().slice(0, 6).find((t): t is Said => t.kind === "assistant" && "text" in t && (t as Said).from !== "this device");
    const modelMove = answered ? answerMoveIn(answered.text, Number(asOf.slice(5, 7))) : null;
    const asksToApply =
      !/\b(?:lower|reduce|cut)\b/i.test(ruled) &&
      /\b(?:add|apply|set|use|do|go|yes|ok(?:ay)?|sige|update|change|raise)\b/i.test(ruled) &&
      /\b(?:that|it|this|budget|suggest\w*|propos\w*|change|raise)\b/i.test(ruled) &&
      ruled.split(/\s+/).length <= 14;
    const typedMove = couldBudget && !incomePlan ? readBudgetMove(ruled, lastWasBudgetCard) : null;
    /*
     * An answer that names the budget it proposes ("I recommend a budget of
     * PHP 10,100.00 for November") is applied as proposed, further down. It
     * was read as "fit" from the "lower my budget to my money" it quoted, and
     * "Update it add it" was told the budget already fits (owner, 18 November
     * 2026).
     */
    const answerProposes = answered !== undefined && proposedBudgetIn(answered.text) !== null;
    const byAnswer = !typedMove && couldBudget && !incomePlan && (afterIncome || (modelMove !== null && asksToApply && !answerProposes));
    const budgetMove: BudgetMove | null =
      typedMove ??
      (byAnswer
        ? modelMove === "fit" && !afterIncome
          ? { kind: "fit" }
          : { kind: "addIncome", keep: readIncomePlan(`plan ${ruled} budget income`)?.keep ?? null, toBills: /\bbills?\b|\bsubscriptions?\b/i.test(ruled) }
        : null);
    if (budgetMove) {
      const y = Number(asOf.slice(0, 4));
      const m = Number(asOf.slice(5, 7));
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: y, month: m, asOf });
      const ib = incomeBudget({ transactions: reportRows, reference, plan: budgets[String(y)], year: y, month: m, safe: brief.safe ? brief.safe.safe : null, spendable: brief.safe ? spendable(brief.safe) : null, plans: brief.safe?.reservedPlans, spent: assessMonthFor(reportRows, budgets, y, m).spending.spent, asOf });
      const answer = (words: string): void => {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
      };
      if (!ib) {
        answer("The budget is moved against the money only for the month that is running.");
        return;
      }
      // "Add that" after an answer that said the budget is over the money: what it proposed was lowering it.
      const move: BudgetMove = byAnswer && ib.over > 0 ? { kind: "fit" } : budgetMove;
      if (move.kind === "fit") {
        /*
         * "Add that" after an answer, on a day the usual income has not come
         * yet: the budget may well hold, so nothing is lowered unasked. On
         * November 1 it offered to lower the budget to PHP 0.00 (owner's
         * data). "Lower my budget to my money", said, still does it.
         */
        const come = ib.toCome;
        if (byAnswer && come && ib.over > 0 && ib.over <= come.toCome) {
          answer(`${overWords(ib.over, ib.most, come)} Say "lower my budget to my money" if you want it lowered now anyway.`);
          return;
        }
        if (ib.over <= 0) {
          /*
           * Spent past the budget is not "fits": a month spent past its
           * budget was told it "already fits your money" (owner, 18
           * November 2026). What the money covers is said either way.
           */
          const past = ib.spent - ib.budget;
          answer(
            past > 0
              ? `You have spent ${formatMoney(ib.spent)}, ${formatMoney(past)} more than your ${formatMoney(ib.budget)} spending budget. Your money covers spending of up to ${formatMoney(ib.most)} this month (${mostWords(ib)}), so the budget can go up by ${formatMoney(ib.room)}. Say "set ${MONTH_NAMES[m - 1] ?? "this month"} spending to ${ib.most / 100}" for a card that does it.`
              : `Your money covers your ${formatMoney(ib.budget)} spending budget: ${formatMoney(ib.spent)} spent and ${formatMoney(ib.safe)} safe to spend keep up to ${formatMoney(ib.most)}${ib.room > 0 ? `, so it could go up by ${formatMoney(ib.room)}` : ""}.`,
          );
          return;
        }
        budgetAsk = { kind: "tracks", year: y, month: m, spending: ib.most, billsSubs: ib.billsBudget, scope: "month" };
        budgetNote = `Lowered to what your money keeps: ${mostWords(ib)} is ${formatMoney(ib.most)}, ${formatMoney(ib.over)} under the ${formatMoney(ib.budget)} budget.`;
      } else {
        if (ib.cameIn <= 0) {
          answer(`Nothing has come into your wallets ${ib.setOn ? `since you set the budget on ${formatMedium(ib.setOn)}` : "this month"}, so there is no new money to add.${ib.intoSavings > 0 ? ` ${formatMoney(ib.intoSavings)} went into savings (${ib.savingsSources.map((s) => s.name).join(", ")}): savings growing, which stays out of the budget.` : ""} ${ib.over > 0 ? overWords(ib.over, ib.most, ib.toCome ?? null) : `It can rise by ${formatMoney(ib.room)} from the money you hold, if you want: say "raise my budget by" a figure.`}`);
          return;
        }
        const keep = move.keep ? ("percent" in move.keep ? Math.floor((ib.cameIn * move.keep.percent) / 100) : move.keep.amount) : 0;
        const give = Math.max(0, Math.min(ib.cameIn - keep, ib.room - keep));
        // Nothing can go to spending: said plainly, never "Put some of it into a part first".
        if (give === 0 && keep === 0 && !move.toBills) {
          answer(`None of the ${formatMoney(ib.cameIn)} that came in can go to spending: the spending budget of ${formatMoney(ib.budget)} ${ib.over > 0 ? `is more than the money held now covers. ${overWords(ib.over, ib.most, ib.toCome ?? null)}` : "already uses all the money you hold."}`);
          return;
        }
        const check = checkSplit(ib, move.toBills ? { toSpending: 0, toBills: Math.max(0, ib.cameIn - keep), keepAside: keep } : { toSpending: give, toBills: 0, keepAside: keep });
        if (!check.ok) {
          answer(check.errors.join(" "));
          return;
        }
        budgetAsk = { kind: "tracks", year: y, month: m, spending: check.value.spending, billsSubs: check.value.billsSubs, scope: "month" };
        budgetNote = [`${check.reason}.`, ...check.notes, give < ib.cameIn - keep && !move.toBills ? `Only ${formatMoney(give)} goes to spending: more would be more than your money can cover.` : ""].filter(Boolean).join(" ");
      }
    }
    // The income plan wins over a figure the budget reader took from the same sentence ("10k" is the income, not the budget).
    if (incomePlan) {
      const target = spanIn(ruled, asOf) ?? { year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)) };
      const running = target.year === Number(asOf.slice(0, 4)) && target.month === Number(asOf.slice(5, 7));
      const plan = budgets[String(target.year)];
      const prefix = `${target.year}-${String(target.month).padStart(2, "0")}`;
      const cameIn = reportRows.filter((t) => t.date.startsWith(prefix)).reduce((sum, t) => sum + incomeOf(t), 0);
      const income = incomePlan.income ?? cameIn;
      const prevBills = target.month > 1 ? (plan?.billsSubs[target.month - 2] ?? 0) : (budgets[String(target.year - 1)]?.billsSubs[11] ?? 0);
      const bills = (plan?.billsSubs[target.month - 1] ?? 0) || prevBills;
      const keep = incomePlan.keep ? ("percent" in incomePlan.keep ? Math.floor((income * incomePlan.keep.percent) / 100) : incomePlan.keep.amount) : 0;
      let most: Centavos | null = null;
      const spentNow = assessMonthFor(reportRows, budgets, target.year, target.month).spending.spent;
      if (running) {
        const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: target.year, month: target.month, asOf });
        most = incomeBudget({ transactions: reportRows, reference, plan, year: target.year, month: target.month, safe: brief.safe ? brief.safe.safe : null, spendable: brief.safe ? spendable(brief.safe) : null, plans: brief.safe?.reservedPlans, spent: spentNow, asOf })?.most ?? null;
        /*
         * An income said for this month and not all in yet is money still to
         * come: "base my budget on my 10k income" on the 2nd was held to the
         * money in hand, a small part of it (2 December 2026).
         */
        if (most !== null && incomePlan.income !== null) most += Math.max(0, incomePlan.income - cameIn);
      }
      const worked = budgetFromIncome({ income, keep, bills, most });
      const name = `${MONTH_NAMES[target.month - 1] ?? ""} ${target.year}`;
      /*
       * Early in the month, what came in so far is not what the month brings:
       * "redo my budget using what I earned" on 2 December had only a first
       * allowance to go on, and left nothing to spend. The usual month is said
       * beside it, with the words to plan from that instead.
       */
      const usual = running && incomePlan.income === null ? incomeStillToCome(reportRows, target.year, target.month, 0) : 0;
      const soFar =
        usual > cameIn && cameIn > 0
          ? ` Only ${formatMoney(cameIn)} has come in for ${name} so far; a usual month brings ${formatMoney(usual)}. To plan from that, say "base my budget on my ${usual / 100} income".`
          : "";
      if (!worked.ok) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const words = `${worked.errors.join(" ")}${incomePlan.income === null && cameIn === 0 ? ` Nothing has come in for ${name} yet: say the income you expect, like "base my budget on my 10k income, save 20%".` : soFar}`;
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
        return;
      }
      budgetAsk = { kind: "tracks", year: target.year, month: target.month, spending: worked.spending, billsSubs: bills, scope: "month" };
      budgetNote = `${formatMoney(income)} income${incomePlan.income === null ? ` (what came in for ${name} so far)` : ""}, less ${formatMoney(keep)} for savings and ${formatMoney(bills)} for bills and subscriptions, leaves ${formatMoney(worked.uncapped)} to spend.${worked.capped ? ` Your money keeps ${formatMoney(worked.spending)} at most this month, so spending is held to that.` : ""}${spentNow > worked.spending ? ` ${name} has already spent ${formatMoney(spentNow)} on spending, so this budget starts ${formatMoney(spentNow - worked.spending)} over.` : ""}${soFar}`;
    }
    /*
     * "thats budget", straight after a message that was read as an entry:
     * that message was a budget. 28 September 2026: the form above became a
     * PHP 1,641.00 spending entry, "thats budget" asked what September's
     * budget should be, and the figures were typed a third time. The message
     * before is read again as a budget, and the entry card it made is put
     * aside.
     */
    const meantBudget =
      /^\s*(?:no[,.!\s]+|hindi[,.!\s]+)?(?:that'?s|thats|that is|that was|it'?s|its|it is|it was|this is)\s+(?:a\s+|the\s+|my\s+|for\s+(?:the\s+|my\s+)?)?budget\b|^\s*budget\s+(?:yan|iyan|yun|iyon|yon|to|po)\b|^\s*(?:i meant|i mean)\s+(?:a\s+|the\s+|my\s+)?budget\b/i.test(ruled);
    if (!budgetAsk && couldBudget && meantBudget) {
      const before = [...turns].reverse().find((t): t is Said => t.kind === "you");
      const again = before ? readBudgetAsk(`set budget ${before.text}`, reference, asOf, limited) : null;
      if (before && again) {
        budgetAsk = again;
        const fromIt = (t: Turn): boolean => isOffer(t) && t.state === "open" && t.proposal.said !== undefined && t.proposal.said !== "" && before.text.includes(t.proposal.said);
        for (const t of turns) {
          if (!fromIt(t) || !isOffer(t)) continue;
          const d = t.proposal.draft;
          log(aiEvent("rejected", "add", { entry: `${d.date} ${d.flow} ${d.item} ${formatMoney(d.amount ?? 0)}`, text: "It was a budget, not an entry" }));
          recordCard({ ...t, state: "discarded" });
        }
        setTurns((prev) => prev.map((t) => (fromIt(t) && isOffer(t) ? { ...t, state: "discarded" as const } : t)));
      }
    }
    const span = couldBudget ? spanIn(lead, asOf) : null;
    /*
     * The router saying "budget" is not enough for a question. "how about
     * budget last month then upto december" was made a card, refused because
     * August is closed (28 September 2026). A question goes to the model.
     */
    const asksAboutBudget = isQuestion(note) || /^\s*(?:how about|what about|why|what|how|is|are|can|could|should|would)\b/i.test(ruled);
    /*
     * Nor is the router saying "budget" enough for talk about spending.
     * 5 October 2026, after a weekly plan was answered: "Just usual not too
     * deep, safe to spend" (a plainer answer, please) opened a budget change
     * for May 2027. A change is asked for in words that name the budget or
     * say to set something; anything else goes to the model as talk.
     */
    const namesTheBudget = /\b(?:budget|buget|budjet|bugdet|limit|allocation|allot\w*)\b|\b(?:set|apply|use|change|update|adjust|raise|lower|increase|decrease|cut)\b/i.test(ruled);
    /*
     * "Use the forecast for November" is the Budget screen's own button said
     * in words, budget or no budget in the sentence: it went to the month's
     * headline (26 October 2026).
     */
    const usesForecast = !essay && /^\s*(?:(?:please|pls|ok(?:ay)?|sige|can you|could you)[\s,]+)*(?:use|apply|take|set(?: it to)?|go with)\s+(?:the\s+)?(?:forecast|forecasted|projection)\b/i.test(lead);
    const saysBudget = couldBudget && (namesBudgetCommand(lead) || usesForecast || (!essay && routed?.intent === "budget" && !asksAboutBudget && namesTheBudget));

    /**
     * "add that budget", with the figure sitting in the answer above it.
     *
     * `readBudgetAsk` wants a figure in the sentence, and this sentence has
     * none, because it was already said one message ago. That is how anyone
     * would ask, and on 21 September 2026 it produced the worst exchange in
     * the log: no card was made, so the model answered the request itself
     * with "Yes, the entries will be added to your budget", and then "the
     * budget still not change".
     *
     * Only a figure the answer called a budget is taken, never just the
     * first number in it, and the month is carried across when the answer
     * named one and the request did not. Nothing is saved either way: it
     * becomes the same card with the same button as any other budget
     * change, which is what the owner asked for ("the ai can add budget but
     * It need my approval").
     */
    const lastAnswer = (() => {
      const said = [...turns].reverse().find((t) => t.kind === "assistant");
      return said && "text" in said ? said.text : "";
    })();
    /** The most recent answer in the last few turns that recommended a budget, and its figure. */
    const recentProposal = (() => {
      for (const t of [...turns].reverse().slice(0, 12)) {
        if (t.kind !== "assistant" || !("text" in t)) continue;
        const value = proposedBudgetIn(t.text);
        if (value !== null) return { value, text: t.text };
      }
      return null;
    })();
    /** The last budget card, if one is still near: the thing "make it long term" is about. */
    const lastBudgetAt = (() => {
      for (let i = turns.length - 1; i >= Math.max(0, turns.length - 10); i -= 1) {
        const t = turns[i];
        if (t && isBudgeting(t)) return i;
      }
      return -1;
    })();
    const lastBudget = lastBudgetAt >= 0 ? (turns[lastBudgetAt] as Budgeting) : undefined;
    /** A figure of money in the message, leaving out dates and counts of months (budgetAsk.ts). */
    const namesFigure = namesMoneyFigure(ruled);
    /*
     * "make it 14000", "make it equal to 14000", "make me a card equal to that
     * 14000", right after a budget card or a recommended budget: the same
     * month at that total. Sent to the entry editor three times on 13 October
     * 2026 ("No saved entry matches that"), and read as spending alone twice.
     */
    if (!budgetAsk && couldBudget && (lastBudget?.ask || recentProposal) && !saysMoneyMoved(ruled)) {
      const total = readBudgetTotal(ruled);
      if (total !== null) {
        const from = span ?? (lastBudget?.ask ? { year: lastBudget.ask.year, month: lastBudget.ask.month, scope: "month" as const } : null) ?? (recentProposal ? proposedMonthIn(recentProposal.text, asOf) : null) ?? { ...nextOf(asOf), scope: "month" as const };
        budgetAsk = { kind: "tracks", year: from.year, month: from.month, total, scope: "month" };
        if (lastBudget && lastBudget.state === "open") decide(lastBudgetAt, "discarded");
      }
    }
    /** Money moving, in the owner's words: an entry, never a budget (budgetAsk.ts). */
    const movesMoney = saysMoneyMoved(ruled);
    /** The span a message names, laid over an ask, so "September to December" moves a card rather than making a new one. */
    const over = (ask: BudgetAsk, s: NonNullable<typeof span>): BudgetAsk => {
      const { toMonth: _dropped, ...rest } = ask;
      // "make it long term" says how long, not when it starts: the card keeps its own first month.
      const start = s.anchored === false ? { year: ask.year, month: ask.month } : { year: s.year, month: s.month };
      return { ...rest, ...start, scope: s.scope, ...(s.toMonth && s.toMonth > start.month ? { toMonth: s.toMonth } : {}) } as BudgetAsk;
    };

    /*
     * The answer to "What should the budget be for October?", asked by the
     * branch below. "use the forecast", "use that" or a bare "9000" is that
     * answer, and went to the model instead ("The AI model is not working")
     * because none of them says "budget".
     */
    const asked = budgetQuestion.current;
    budgetQuestion.current = null;
    if (!budgetAsk && couldBudget && asked) {
      const target = span ? { ...span, year: span.anchored === false ? asked.year : span.year, month: span.anchored === false ? asked.month : span.month } : asked;
      const base = { kind: "tracks" as const, year: target.year, month: target.month, scope: target.scope };
      if (/\b(forecast|expected|projection|projected)\b/i.test(ruled)) {
        const f = forecastFor(target.year, target.month) ?? forecastFor(nextOf(asOf).year, nextOf(asOf).month);
        if (f) budgetAsk = over({ ...base, spending: f.spending, billsSubs: f.billsSubs }, { ...target, anchored: true });
      } else if (recentProposal && /\b(that|it|this|recommend\w*|suggest\w*|what you said)\b/i.test(ruled) && !namesFigure) {
        budgetAsk = over({ ...base, spending: recentProposal.value }, { ...target, anchored: true });
      } else if (namesFigure) {
        const read = readBudgetAsk(`set budget ${ruled}`, reference, asOf, limited);
        if (read && read.kind === "tracks") budgetAsk = over({ ...read }, span ? { ...target, anchored: true } : { ...target, anchored: true });
      }
    }

    /*
     * "ok add it", straight after an answer that proposed a budget, is the
     * same request without the word. Only then: a yes after a card or a
     * question is theirs, and nothing here takes it from them.
     */
    /*
     * A list of entries found, an entry change or a settle card shown in
     * answer to the last message waits for its yes too: "Yes" after "1 entry
     * found to edit" made a budget card (owner, 5 December 2026). Only the
     * last answer's: one left open further up is not what "yes" is about.
     */
    const lastAskAt = (() => {
      for (let i = turns.length - 1; i >= 0; i -= 1) if (turns[i]?.kind === "you") return i;
      return -1;
    })();
    const noCardWaiting =
      !pending &&
      !turns.some((t) => (isOffer(t) || isDebt(t)) && t.state === "open") &&
      !turns
        .slice(lastAskAt + 1)
        .some((t) => ((isChanging(t) || isSettling(t)) && t.state === "open") || (isFound(t) && t.candidates.some((c) => !t.done.includes(c.row.id))));
    /*
     * Unless the proposal is the last thing said.
     *
     * 26 September 2026, 01:41 and again at 01:50: "ok add it", straight
     * after "PHP 41,694.36 is a recommended budget for next month", did
     * nothing both times, because a Debt card from 01:20 was still open
     * further up. "it" is the last thing said, and a card twenty minutes up
     * the conversation is not that.
     */
    const lastTurn = turns[turns.length - 1];
    const answerIsLast = lastTurn?.kind === "assistant" && "text" in lastTurn && lastTurn.text === lastAnswer;
    const yesToBudget = couldBudget && (noCardWaiting || answerIsLast) && confirmsProposal(ruled) && proposedBudgetIn(lastAnswer) !== null;
    /*
     * "Can you recommend budget?", answered with what to cut and no budget
     * figure, then "Add it" (04:11 that day). There is nothing to add, so it
     * asks for the figure, offering the forecast, rather than saying nothing.
     */
    const askedBefore = [...turns].reverse().find((t) => t.kind === "you");
    const yesAfterBudgetTalk =
      couldBudget &&
      !yesToBudget &&
      answerIsLast &&
      confirmsProposal(ruled) &&
      askedBefore !== undefined &&
      "text" in askedBefore &&
      /\b(budget|buget|budjet|bugdet|limit)\b/i.test(askedBefore.text);

    /*
     * "how about add it to september to december", "make it long term",
     * right after a budget card: the same budget over different months. It
     * went to the entry reader on 26 September 2026 ("No entry matches
     * that"). The card is planned again over the months named, and the old
     * one, if still open, is put aside so only one waits to be applied.
     */
    /*
     * Only when it says to do something. "how about december what budget you
     * proporse?" moved the card above to December (28 September 2026): it
     * asked for a proposal, and a proposal is the model's to give.
     */
    const doesSomething = /\b(add|apply|set|make|use|put|copy|extend|move|change|carry|long[- ]?term|from now on)\b/i.test(ruled) && !asksBudgetAdvice(ruled);
    /*
     * About an entry, not the budget: "Can you add that as span spending to
     * the last cash entry to before December" re-planned the open budget card
     * over December and answered "Nothing to change: the budget already
     * reads that way" (owner, 2 December 2026).
     */
    const aboutAnEntry =
      /\b(?:entry|entries|transaction|transactions|record(?:ed)?|spa[nm]{1,2}(?:ed|ing)?|spread(?:ing)?|covering|difference|gap)\b/i.test(ruled) ||
      [...reference.wallets, ...reference.savings].some((w) => w.trim() !== "" && new RegExp(`(?:^|\\W)${w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\W|$)`, "i").test(ruled));
    if (!budgetAsk && couldBudget && noCardWaiting && lastBudget?.ask && span && doesSomething && !namesFigure && !movesMoney && !aboutAnEntry && ruled.split(/\s+/).length <= 16) {
      budgetAsk = over(lastBudget.ask, span);
      if (lastBudget.state === "open") decide(lastBudgetAt, "discarded");
    }
    /*
     * "The card above is January discard that and give me December": the
     * open card thrown away and the same budget offered for the month named.
     * It found two January entries to move to the bin (owner, 3 December
     * 2026: "error it show me bin").
     */
    const swapTo = !budgetAsk && couldBudget && lastBudget?.ask && lastBudget.state === "open" && !movesMoney ? swappedMonthIn(ruled, lastBudget.ask, asOf) : null;
    if (swapTo && lastBudget?.ask) {
      const was = `${MONTH_NAMES[lastBudget.ask.month - 1] ?? ""} ${lastBudget.ask.year}`;
      budgetAsk = over(lastBudget.ask, { year: swapTo.year, month: swapTo.month, scope: "month", anchored: true });
      decide(lastBudgetAt, "discarded");
      budgetNote = [budgetNote, `The ${was} card is discarded. These are its figures, now for ${MONTH_NAMES[swapTo.month - 1] ?? ""} ${swapTo.year}: change them on the card before Apply if that month needs others.`].filter(Boolean).join(" ");
    }

    /*
     * "set it" after the device's own recommendation: both parts, as worked
     * out. The figure in the sentence is the total, and setting that as the
     * spending line would count the bills twice.
     */
    const advisedLast = lastAdvice.current;
    const advisedHere = advisedLast !== null && turns.slice(-12).some((t) => t.kind === "you" && t.text === advisedLast.asked);
    if (
      !budgetAsk &&
      couldBudget &&
      advisedLast &&
      advisedHere &&
      recentProposal !== null &&
      !namesFigure &&
      // "add that as span spending to the last cash entry" is about the difference, not the budget (2 December 2026).
      !(aboutAnEntry && !/\bbudget\b/i.test(ruled)) &&
      // The answer above is about the month the recommendation was for, never another month's (19 October 2026).
      (() => {
        const named = proposedMonthIn(recentProposal.text, asOf);
        return !named || (named.year === advisedLast.advice.year && named.month === advisedLast.advice.month);
      })() &&
      (yesToBudget || saysBudget || confirmsProposal(ruled) || /\b(use|set|apply|add)\b[^.]{0,20}\b(that|it|this|recommend\w*|suggest\w*|what you said)\b/i.test(ruled))
    ) {
      /*
       * The model said the figure; the app knows its parts. The app's own
       * total goes in as its two parts. A different total the model chose
       * keeps the bills as worked out and puts the rest to spending.
       */
      const a = advisedLast.advice;
      const spendingAt = a.fit && !a.fit.fits ? a.fit.spending : a.spending;
      const said = recentProposal.value;
      /*
       * The month that is running, with a different figure proposed since:
       * the usual month's median is no budget for a month already past it.
       * "Update it add it" made a card for spending below what November had
       * already spent, where the answer it followed proposed the most the
       * money covered (owner, 18 November 2026). That figure is
       * taken instead, held to what the money covers (`heldToMoney`).
       */
      const running = a.year === Number(asOf.slice(0, 4)) && a.month === Number(asOf.slice(5, 7));
      const spentNow = running ? assessMonthFor(reportRows, budgets, a.year, a.month).spending.spent : 0;
      if (running && said !== spendingAt + a.billsSubs && (spendingAt <= spentNow || said > spendingAt + a.billsSubs)) {
        const held = heldToMoney({ kind: "tracks", year: a.year, month: a.month, total: said, scope: "month" });
        budgetAsk = held.ask;
        if (held.note) budgetNote = [budgetNote, held.note].filter(Boolean).join(" ");
      } else {
      /*
       * The app's own parts, always: the figure is arithmetic and the model
       * does none. A different total in the answer was put on the card as
       * said, and on 3 October 2026 that was the usual month, PHP 15,122.00,
       * against the PHP 10,000.00 the owner expected. The card says so, and
       * the figures can be changed on it before Apply.
       */
      const parts = { spending: spendingAt, billsSubs: a.billsSubs };
      const ours = spendingAt + a.billsSubs;
      budgetNote = [
        a.fit
          ? `From the ${formatMoney(a.fit.income)} you expect: ${formatMoney(a.billsSubs)} for bills and subscriptions${a.debtDue > 0 ? `, ${formatMoney(a.debtDue)} of debt payments due` : ""}${a.fit.keep > 0 ? `, ${formatMoney(a.fit.keep)} kept to save` : ""}, ${formatMoney(spendingAt)} for spending${a.fit.income - ours - a.debtDue - a.fit.keep > 0 ? `, and ${formatMoney(a.fit.income - ours - a.debtDue - a.fit.keep)} left to save` : ""}${a.fit.short > 0 ? `. Even so it is ${formatMoney(a.fit.short)} short` : ""}.`
          : "",
        said !== ours && said > a.billsSubs ? `The answer above said ${formatMoney(said)}; these are the app's own figures${a.fit ? `, held to the ${formatMoney(a.fit.income)} you expect` : ""}. Change them before you apply if you want another.` : "",
      ]
        .filter(Boolean)
        .join(" ");
      const month = proposedMonthIn(recentProposal.text, asOf) ?? { year: a.year, month: a.month };
      budgetAsk = over(
        { kind: "tracks", year: month.year, month: month.month, ...parts, scope: "month" },
        span ?? { year: month.year, month: month.month, scope: "month", anchored: true },
      );
      }
    }
    if (!budgetAsk && couldBudget && (saysBudget || yesToBudget)) {
      /*
       * "use the forecast", "the recommended one": the figure is the app's own
       * forecast for the month, or the one the answer above recommended.
       */
      const target = span ?? proposedMonthIn(recentProposal?.text ?? lastAnswer, asOf) ?? (() => {
        const next = Number(asOf.slice(5, 7)) === 12 ? { year: Number(asOf.slice(0, 4)) + 1, month: 1 } : { year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)) + 1 };
        const now = { year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)) };
        return { ...(/\bnext month\b/i.test(recentProposal?.text ?? lastAnswer) || /\bnext month\b/i.test(ruled) ? next : now), scope: "month" as const };
      })();
      const wantsForecast = /\b(forecast|expected|projection|projected)\b/i.test(ruled);
      const proposed = wantsForecast ? null : yesToBudget ? proposedBudgetIn(lastAnswer) : recentProposal?.value ?? null;
      if (wantsForecast) {
        const f = forecastFor(target.year, target.month) ?? forecastFor(nextOf(asOf).year, nextOf(asOf).month);
        if (f) budgetAsk = over({ kind: "tracks", year: target.year, month: target.month, spending: f.spending, billsSubs: f.billsSubs, scope: "month" }, target);
      } else if (proposed !== null && (yesToBudget || /\b(it|that|this|those|recommend\w*|suggest\w*|what you said)\b/i.test(ruled))) {
        /*
         * Both lines when the answer named both ("Bills and subscriptions: PHP
         * 1,522.00, Spending: PHP 12,478.00"); otherwise the figure is the
         * month's total with the bills kept. On 13 October 2026 "add that"
         * made PHP 14,000.00 of spending and PHP 0.00 for bills from an answer
         * that had split it.
         */
        const lines = tracksIn((yesToBudget ? lastAnswer : recentProposal?.text ?? lastAnswer).replace(/\*\*/g, ""));
        budgetAsk = over(
          lines.spending !== undefined && lines.billsSubs !== undefined
            ? { kind: "tracks", year: target.year, month: target.month, spending: lines.spending, billsSubs: lines.billsSubs, scope: "month" }
            : { kind: "tracks", year: target.year, month: target.month, total: proposed, scope: "month" },
          target,
        );
        // What the model proposed for the running month, held to what the money covers (`heldToMoney`).
        const held = heldToMoney(budgetAsk);
        budgetAsk = held.ask;
        if (held.note) budgetNote = [budgetNote, held.note].filter(Boolean).join(" ");
      }
    }
    /*
     * A budget request with no figure anywhere reaches the same branch, so
     * it gets the reply below saying what to type, rather than falling
     * through to the model to be answered with a yes it cannot honour.
     */
    /*
     * A running month's spending budget under what it already spent cannot be
     * kept, whoever proposed it: said on the card (19 October 2026, a card
     * set October to exactly what was spent).
     */
    if (budgetAsk && budgetAsk.kind === "tracks" && budgetAsk.year === Number(asOf.slice(0, 4)) && budgetAsk.month === Number(asOf.slice(5, 7))) {
      /*
       * The spending budget the card makes, not the figure said: "raise my
       * budget by 1000" was checked as a budget of PHP 1,000.00 ("leaves
       * nothing to spend"), and "set my budget to 20000", a total, was not
       * checked at all though its spending was under what was spent (27
       * October 2026 sweep).
       */
      const set = budgets[String(budgetAsk.year)];
      const nowSpending = set?.spending[budgetAsk.month - 1] ?? 0;
      const nowBills = set?.billsSubs[budgetAsk.month - 1] ?? budgetAsk.billsHint ?? 0;
      const bills = budgetAsk.billsSubs === undefined ? nowBills : budgetAsk.by ? nowBills + budgetAsk.billsSubs : budgetAsk.billsSubs;
      const spending =
        budgetAsk.spending !== undefined
          ? budgetAsk.by
            ? nowSpending + budgetAsk.spending
            : budgetAsk.spending
          : budgetAsk.total !== undefined
            ? budgetAsk.by
              ? nowSpending + budgetAsk.total
              : budgetAsk.total - bills
            : null;
      const spentSoFar = assessMonthFor(reportRows, budgets, budgetAsk.year, budgetAsk.month).spending.spent;
      if (spending !== null && spending <= spentSoFar) {
        budgetNote = [budgetNote, `${formatMoney(spentSoFar)} is already spent this month, so a spending budget of ${formatMoney(Math.max(0, spending))} leaves nothing to spend. Change the figures before you apply.`].filter(Boolean).join(" ");
      }
      // A figure you typed above what the money covers is yours to set, and said (a proposal was already brought down to it).
      /*
       * With the income a usual month still brings in: on 2 December "set it"
       * was told the usual month's budget was more than the money covered, a
       * few hundred pesos on the month's second day, before any allowance.
       */
      const ib = spending !== null ? moneyThisMonth() : null;
      const most = ib ? ib.most + incomeStillToCome(reportRows, budgetAsk.year, budgetAsk.month, ib.cameIn) : 0;
      if (spending !== null && ib && spending > most + 100) {
        budgetNote = [budgetNote, `${formatMoney(spending)} is more than your money covers for spending this month, ${formatMoney(most)}. Apply sets it anyway; change it first if you want it to match.`].filter(Boolean).join(" ");
      }
    }
    if (budgetAsk || saysBudget || yesAfterBudgetTalk || (files.length === 0 && !as && modelSawEntry && isBudgetCommand(ruled))) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      if (!budgetAsk) {
        /*
         * What to set it to, with the figures that could answer it.
         *
         * "chnage the budget last month i think I changed it or something"
         * got the entry reader and then the model saying it could not change
         * the budget. It asks now, and names the two figures the app has: the
         * last one recommended here and what it forecasts for the month.
         */
        const target = span ?? { year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), scope: "month" as const };
        /*
         * AI first: a budget asked for with no figure gets the app's own
         * recommendation for the month, answered by the model, with the card
         * to apply it under the answer. The owner, 4 October 2026, of the
         * question this used to ask instead: "Ai first. Fix this".
         */
        if (!ai.disabled && !yesAfterBudgetTalk) {
          const advice = budgetAdvice({ transactions: reportRows, year: target.year, month: target.month, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes });
          const text = adviceWords(advice);
          lastAdvice.current = { advice, text, asked: note };
          incomeAnswered.current = null;
          await answerWithModel(
            [
              `A budget for ${advice.name}, as the app works it out from the ledger: each item's median month over the months it names, the bills and subscriptions still running, one-offs and stopped ones left out. Its figures are correct: never change or recompute them.`,
              `They asked for the budget to be set or changed and gave no figure. Open with "I recommend a budget of" and its total and month, give the split, and explain why in your own words. A card with these figures is shown under your answer for them to apply or change: say so in one short sentence, and never say it is set or applied.`,
              text,
            ].join("\n"),
            withoutSetIt(text),
          );
          offerAdvisedBudget(advice, span ?? undefined);
          return;
        }
        budgetQuestion.current = { year: target.year, month: target.month, scope: target.scope, ...(span?.toMonth ? { toMonth: span.toMonth } : {}) };
        /*
         * A month already running has no forecast, only what it has spent so
         * far, so the next month's forecast is offered in its place.
         */
        const own = forecastFor(target.year, target.month);
        const next = nextOf(asOf);
        const f = own ?? forecastFor(next.year, next.month);
        const name = `${MONTH_NAMES[target.month - 1] ?? ""} ${target.year}`;
        const forecastName = own ? name : `${MONTH_NAMES[next.month - 1] ?? ""} ${next.year}, the next month to start,`;
        const reply = [
          `What should the budget be for ${name}${span?.toMonth ? ` to ${MONTH_NAMES[span.toMonth - 1] ?? ""}` : ""}?`,
          recentProposal ? `The last figure recommended here was **${formatMoney(recentProposal.value)}**: say "use that".` : "",
          f ? `The forecast plans ${forecastName} as your usual month: **${formatMoney(f.spending)}** for spending and ${formatMoney(f.billsSubs)} for bills and subscriptions. Say "use the forecast".` : "",
          `Or give a figure and the months: "set October to December to 9000", "limit food to 3000 from now on".`,
          pending ? "The entry I asked about is still waiting for its answer." : "",
        ]
          .filter(Boolean)
          .join(" ");
        say({ kind: "assistant", text: reply, from: "this device", ephemeral: true });
        log(aiEvent("answered", "add", { text: reply, model: "this device" }));
        return;
      }
      // A total keeps the bills the usual month plans when the month has none set yet.
      if (budgetAsk.kind === "tracks" && budgetAsk.total !== undefined && budgetAsk.billsSubs === undefined && budgetAsk.billsHint === undefined) {
        const f = forecastFor(budgetAsk.year, budgetAsk.month);
        /*
         * The latest month before with bills set, back across New Year: in
         * January it looked in the new year only, found none, and "set my
         * budget for this month to 12000" put all of it in spending and none
         * in bills (2 November 2026, testing 15 January 2027). With none set
         * in a year, the month's own bills, as the Budget screen lists them.
         */
        const latest = (() => {
          for (let back = 1; back <= 12; back += 1) {
            const i = budgetAsk.year * 12 + (budgetAsk.month - 1) - back;
            const b = budgets[String(Math.floor(i / 12))]?.billsSubs?.[i % 12] ?? 0;
            if (b > 0) return b;
          }
          return monthBills(transactions, reference, budgetAsk.year, budgetAsk.month, asOf).total;
        })();
        budgetAsk = { ...budgetAsk, billsHint: f?.billsSubs ?? latest };
      }
      if (span?.cut) {
        const next = budgetAsk.year + 1;
        budgetNote = [budgetNote, `${span.cut === 1 ? "January" : `January to ${MONTH_NAMES[span.cut - 1] ?? ""}`} ${next} ${span.cut === 1 ? "is" : "are"} next year's budget, not on this card: say "set January ${next} to" a figure for ${span.cut === 1 ? "it" : "them"}.`].filter(Boolean).join(" ");
      }
      /*
       * A month's whole budget below its own bills leaves nothing to spend:
       * "make the gym budget higher" and a figure offered November at that figure in
       * all, PHP 0.00 of it for spending (10 November 2026). A figure that
       * small is for one thing, so it is said, and no card is made.
       */
      const hint = budgetAsk.kind === "tracks" ? budgetAsk.billsHint ?? 0 : 0;
      if (budgetAsk.kind === "tracks" && budgetAsk.total !== undefined && hint > 0 && budgetAsk.total < hint) {
        const lineFor = talkedLine ?? liveLines[0];
        const lineName = (lineFor?.name.trim() || lineFor?.kind.trim() || "gym").toLowerCase();
        const text = `${formatMoney(budgetAsk.total)} is less than the ${formatMoney(hint)} that ${MONTH_NAMES[budgetAsk.month - 1] ?? "the month"}'s bills and subscriptions take, so as the month's budget it would leave nothing for spending. For one thing, it is an allocation or a limit: say "change the ${lineName} allocation to ${budgetAsk.total / 100}" or "limit food to ${budgetAsk.total / 100}".`;
        setDraft("");
        say({ kind: "you", text: note });
        say({ kind: "assistant", text, from: "this device" });
        log(aiEvent("answered", "add", { text, model: "this device" }));
        return;
      }
      const plan = planBudget(budgetAsk, budgets, asOf, new Date().toISOString());
      if (plan.outcome.refused) {
        say({ kind: "assistant", text: `${plan.outcome.refused} Edits to a closed month are made on the Budget screen, where the reason is kept with them.`, from: "this device" });
        log(aiEvent("answered", "add", { text: plan.outcome.refused, model: "this device" }));
        return;
      }
      if (plan.outcome.written.length === 0) {
        say({ kind: "assistant", text: "Nothing to change: the budget already reads that way.", from: "this device" });
        log(aiEvent("answered", "add", { text: "Budget already set.", model: "this device" }));
        return;
      }
      // The same change already open above is that card, not a second one ("set it" after the recommendation, 2 December 2026).
      if (turns.some((t) => t.kind === "budget" && t.state === "open" && t.plan.words === plan.words)) {
        setDraft("");
        say({ kind: "assistant", text: "That is the card above: check its figures, then press Apply on it.", from: "this device", ephemeral: true });
        log(aiEvent("answered", "add", { text: "Same as the open budget card.", model: "this device" }));
        return;
      }
      // The figures are on the card, as a table; said once is enough.
      say({ kind: "assistant", text: "Here is the change. Check the figures on the card, then press Apply.", from: "this device", ephemeral: true });
      say({ kind: "budget", plan, state: "open", ask: budgetAsk, ...(budgetNote ? { note: budgetNote } : {}) });
      log(aiEvent("proposed", "add", { entry: plan.words, text: note }));
      return;
    }

    /**
     * A correction to saved entries: an amount, a wallet, a date, an item.
     *
     * "change the treat yesterday to 1200" or "move all grab rides this month
     * to cash". Worked out and checked as the form would check it, then shown
     * before and after on a card. A request with no change in it that the
     * router called an edit still goes to the finder below, which opens the
     * row in the form.
     */
    /*
     * "should I set my budget to 9000?" was read as editing a saved entry
     * and answered "No saved entry matches that" (28 September 2026). Asking
     * what to do is the model's; only telling it to do something is a card.
     */
    const advising = asksRatherThanTells(ruled);
    const editAsk = files.length === 0 && !as && !isNoteLine && sink.canUpdate && !advising ? readEditAsk(ruled, reference, asOf) : null;
    if (editAsk && (routed === null || routed.intent === "editEntry" || routed.intent === "correction" || routed.intent === "entry" || routed.intent === "question")) {
      const onScreen = turns.some((t) => isOffer(t) && t.state === "open");
      /*
       * "make it 300" with a card open is about the card, not the ledger,
       * whatever the router called it. "change the description to Buy food"
       * was routed as an edit of saved rows with a card on screen, found none,
       * and the card never changed. A saved row is meant when one is named.
       */
      if (!(onScreen && !/#\s*\d|\b(all|every|entry|entries|record|records|saved|yesterday|last)\b/i.test(note))) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        /*
         * "that entry", "it": the entry this chat last saved, never the
         * newest in the ledger, which may be another one (17 December 2026).
         * Asked when the chat has shown none.
         */
        const shown = editAsk.target === "that" ? [...turns].reverse().find((t): t is Offered => t.kind === "proposal" && t.state === "added" && t.recordNumber !== undefined)?.recordNumber : undefined;
        if (editAsk.target === "that" && shown === undefined) {
          const reply = "Which entry? Say its record number, as in #0482 to december 14, or find it in the Database and press Edit.";
          say({ kind: "assistant", text: reply, from: "this device" });
          log(aiEvent("answered", "add", { text: reply, model: "this device" }));
          return;
        }
        const plan = planEdit(shown === undefined ? editAsk : { ...editAsk, target: `#${shown}` }, transactions, reference, debts, asOf);
        if (plan.rows.length === 0) {
          const reply =
            plan.refused.length > 0
              ? `Found ${plan.refused.length === 1 ? "the entry" : `${plan.refused.length} entries`}, and could not change ${plan.refused.length === 1 ? "it" : "them"}: ${plan.refused
                  .map((r) => `#${String(r.row.recordNumber).padStart(4, "0")}: ${r.reason}`)
                  .join(" ")}`
              : "No saved entry matches that. Name the day, the item, the amount or the record number.";
          say({ kind: "assistant", text: reply, from: "this device" });
          log(aiEvent("answered", "add", { text: reply, model: "this device" }));
          return;
        }
        say({
          kind: "assistant",
          text: `${plan.rows.length === 1 ? "One entry" : `${plan.rows.length} entries`} to change. ${plan.rows.length === 1 ? "Check it" : "Check each one"}, then apply.${
            plan.refused.length > 0 ? ` ${plan.refused.length} more matched and cannot take the change, listed on the card.` : ""
          }`,
          from: "this device",
          ephemeral: true,
        });
        say({ kind: "change", plan, state: "open" });
        log(aiEvent("proposed", "add", { entry: plan.rows.map(changeWords).join("; "), text: note }));
        return;
      }
    }

    /**
     * "paid all my bills": a card for each bill still open this month.
     *
     * It names no bill and no figure, so it was read as one entry with every
     * blank empty and asked "How much was it?", which has no single answer.
     * The open bills are known, and so is what each cost last time.
     */
    const paidAll = files.length === 0 && !as ? allPaidScope(note) : null;
    if (paidAll && (modelSawEntry || routed?.intent === "chat" || routed?.intent === "question")) {
      setDraft("");
      setPending(null);
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      const due = monthBills(transactions, reference, Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)), asOf).bills.filter(
        (b) => b.state !== "paid" && b.amount > 0,
      );
      /*
       * "All my balances" names neither list: ask which, with what each one
       * holds, rather than guess. The short reply is read into this message.
       */
      if (paidAll === "unclear") {
        const names = (category: string): string =>
          due.filter((b) => b.category === category).map((b) => b.item).join(", ");
        const owed = debts
          .filter((d) => !d.archived && d.form !== "pass-through")
          .map((d) => ({ name: d.name, left: outstandingOf(transactions, d.id) }))
          .filter((d) => d.left > 0);
        const options = [
          names("Bills") ? `your bills still open (${names("Bills")})` : "",
          names("Subscriptions") ? `your subscriptions still open (${names("Subscriptions")})` : "",
          ...owed.map((d) => `what you owe on ${d.name} (${formatMoney(d.left)})`),
        ].filter(Boolean);
        const reply =
          options.length === 0
            ? "Every bill and subscription this month is already recorded as paid, and nothing is owed on a credit line, so there is nothing to add."
            : `Which ones did you pay: ${options.join("; ")}? Say bills, subscriptions, both${owed[0] ? `, or ${owed[0].name}` : ""}.`;
        if (options.length > 0) clarifying.current = note;
        say({ kind: "assistant", text: reply, from: "this device" });
        log(aiEvent("answered", "add", { text: reply, model: "this device" }));
        return;
      }
      const open = due.filter((b) =>
        paidAll === "both" ? true : paidAll === "bills" ? b.category === "Bills" : b.category === "Subscriptions",
      );
      const which = paidAll === "bills" ? "bill" : paidAll === "subscriptions" ? "subscription" : "bill and subscription";
      const reply =
        open.length === 0
          ? `Every ${which} this month is already recorded as paid, so there is nothing to add.`
          : `${open.length === 1 ? "One is" : `${open.length} are`} still open this month, one card each at what it cost last time. Change an amount before adding it if it was different.`;
      say({ kind: "assistant", text: reply, from: "this device", ephemeral: true });
      for (const bill of open) {
        const start: Draft = { ...emptyDraft(asOf), flow: "Spending", category: bill.category, item: bill.item, amount: bill.amount };
        const { draft: filled, because } = inferFromHistory(start, transactions, reference, bill.item);
        say({
          kind: "proposal",
          proposal: {
            draft: filled,
            confidence: "medium",
            adjustments: [`${bill.item} at its last amount, ${formatMoney(bill.amount)}.`, ...because],
            sourceRef: "this month's open bills",
            said: note,
          },
          state: "open",
          cardId: newCardId(),
        });
      }
      log(aiEvent("answered", "add", { text: reply, model: "this device" }));
      return;
    }


    /**
     * Every message, whatever it turns out to be.
     *
     * Logged here rather than down each branch, because a question, an entry,
     * a correction and an instruction to delete something all start as a
     * typed line, and a record with only the questions in it would say
     * nothing about the times this got it wrong.
     */
    if (note) log(aiEvent("asked", "add", { text: note }));

    /**
     * A line starting with "//" is a note, not an instruction.
     *
     * The owner writes them constantly while testing: "// fix this it didnt
     * know what wallet it came from", "// it should now the amount access the
     * database". One of them was read as a chart request, because it happened
     * to contain the word "shows", and answered with "No chart drawn: nothing
     * in that period", which is a reply to a question nobody asked.
     *
     * They are still recorded, and they should be: they are the clearest
     * account of what went wrong and when, written at the moment it happened.
     * They are just not commands.
     */
    if (files.length === 0 && !as && /^\s*\/\//.test(note)) {
      setDraft("");
      say({ kind: "you", text: note });
      say({
        kind: "assistant",
        text: "Noted, and kept in the record rather than acted on.",
        from: "this device",
        ephemeral: true,
      });
      /**
       * Recorded as answered, because it was.
       *
       * Coderview lists a message with no card and no answer under "Said, and
       * nothing happened", which is the list of failures worth chasing. Every
       * note the owner wrote while testing landed in it, because the reply is
       * ephemeral and nothing else was logged. Forty of the last forty lines
       * in that list were notes, so the list stopped being readable and the
       * real silences hid inside it.
       *
       * Deliberately not acting is not the same as doing nothing.
       */
      log(aiEvent("answered", "add", { text: "Noted, not acted on.", model: "this device" }));
      return;
    }

    /**
     * "my maya balance is 30000, where's the rest?"
     *
     * The owner, 2026-09-17: the account holds a different amount than the
     * ledger says, and they want to know where the difference went, with
     * screenshots of the balance and the history if they have them. Before
     * the entry rules, because "maya 30000" in that sentence is a balance,
     * not a payment.
     */
    /*
     * "Export my data", before anything that reads figures out of a sentence.
     *
     * "Save my september spending as csv" holds a month and a kind of
     * spending, and every reader below would happily make an entry out of it.
     * A request for a file is not a movement of money.
     */
    /*
     * A question about the statement just made, answered from its figures.
     * "What do you think about that statement?" was offered a new statement
     * for 2026 (the owner, 4 October 2026: "Fix the reasoning").
     */
    const aboutAFile = !as && asksAboutAFile(ruled);
    const lastStatement = aboutAFile
      ? [...turns].reverse().find((t): t is Exporting => isExporting(t) && t.ask.kind === "statement")?.ask
      : undefined;
    if (aboutAFile && lastStatement) {
      setDraft("");
      const sheetOf = buildSheet(transactions, sheetRequestOf(lastStatement, asOf), reference, debts, budgets);
      await askQuestion(note, true, { text: statementBrief(sheetOf), fallback: statementBrief(sheetOf, true) });
      return;
    }

    // The question before this one, for "pdf" or "export that" said after its answer (`fileOfAnswer`).
    const saidBefore = [...turns]
      .reverse()
      .slice(0, 10)
      .filter((t): t is Said => t.kind === "you")
      .map((t) => t.text)
      .filter((text) => text.trim() !== "");
    /*
     * A statement asked for just before is the one meant: "Generate a
     * statement of spending last month only", then "Pdf", made a statement
     * of the whole year, January to today (owner, 17 November 2026).
     */
    const justAsked = saidBefore[0] !== undefined && readExportAsk(saidBefore[0], asOf)?.kind === "statement" ? saidBefore[0] : undefined;
    const fileSubject = justAsked ?? saidBefore.find((text) => !readExportAsk(text, asOf));
    const readAsked = as || aboutAFile ? null : fileOfAnswer(ruled, fileSubject, asOf) ?? readExportAsk(ruled, asOf) ?? (routed?.intent === "export" ? readExportAsk(`export ${ruled}`, asOf) : null);
    // "Subscriptions only", "Spotify", "cash withdrawals": the part of the statement named (`withCut`).
    /*
     * A file offered: which one, the exact days, what is in it, and the
     * button that saves it. A statement is fitted to what is recorded and
     * said to the day, with what is in it: "Can you be specific? Like look it
     * say January" (the owner, 4 October 2026, of a statement that began four
     * months before the first entry).
     */
    const offerFile = (read: ExportAsk): void => {
      const exportAsked = withCut(read, transactions, reference, debts);
      // The plans are laid out from the Planner, never the ledger: "pdf of my plans" was said to hold 0 entries (4 November 2026).
      const offeredSheet =
        exportAsked.kind === "statement"
          ? exportAsked.type === "plans"
            ? planSheetForAsk(settings.plans ?? [], { transactions, accounts: settings.accounts, asOf }, exportAsked)
            : buildSheet(transactions, sheetRequestOf(exportAsked, asOf), reference, debts, budgets)
          : null;
      const askedToExport = offeredSheet ? withSheet(exportAsked, offeredSheet) : exportAsked;
      const words = offeredSheet ? statementWords(offeredSheet, askedToExport.format) : exportWords(askedToExport, asOf);
      // Said and cleared like every other message: it stayed in the box, unsent-looking (28 September 2026).
      setDraft("");
      say({ kind: "you", text: note });
      say({ kind: "assistant", text: words, from: "this device" });
      say({ kind: "export", ask: askedToExport, state: "open" });
      log(aiEvent("answered", "statements", { text: words, model: "this device" }));
    };
    if (readAsked) {
      offerFile(readAsked);
      return;
    }

    const findable = [...reference.wallets, ...reference.savings];
    /*
     * The account the last few messages named, for a message that names one
     * ambiguously ("my maya") or not at all ("Read the chat", "compare that
     * in the photo"). Backup of 7 October 2026: both were asked which account
     * it was, one message after naming Maya Bank and its balance.
     */
    const recentlySaid = [...turns].reverse().filter((t): t is Said => t.kind === "you").slice(0, 3);
    const talkedAbout = recentlySaid.map((t) => accountIn(t.text, findable)).find((a) => a !== "") || undefined;
    /*
     * "My Maya Bank is 3,500.42 now, I earned interest": the interest is the
     * balance less what the ledger holds, worked out here. It was made into a
     * card for the whole balance (7 October 2026). A gap too big to be
     * interest is a difference to find, and none at all is said plainly.
     */
    /*
     * "Clear Father", "keep the 1 peso from Father": a line cleared in one
     * step, the same step as the button beside the name on Home and Debt
     * (13 October 2026). The words say what happens before the press.
     */
    // "Can you search Framelink Media": the ledger searched here; the model said it could not (13 October 2026).
    const searchFor = !as && files.length === 0 ? readLedgerSearch(lead) : null;
    if (searchFor) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      const words = searchLedger(searchFor, transactions);
      say({ kind: "assistant", text: words, from: "this device" });
      log(aiEvent("answered", "insights", { text: words, model: "this device" }));
      return;
    }

    /*
     * "Not a chart, I want it in text here in chat": the chart just drawn,
     * written out row by row. It was read as a search for "Chat" (13 October 2026).
     */
    const chartShown = [...turns].reverse().slice(0, 6).find(isChart);
    if (!as && files.length === 0 && chartShown && /\b(?:not? (?:a |the |in )?(?:chart|graph|pie)|no (?:chart|graph)|in text|as text|in words|text only|in a list|as a list|list (?:it|them|all|everything)|write (?:it|them) (?:out|down)|type it|here in (?:the )?chat|sa text)\b|^\s*(?:(?:show|give|send)\s+(?:me\s+)?(?:the\s+)?)?(?:data|the data|raw data|numbers|the numbers|figures|the figures|table|as a table|in a table|details?|breakdown)\s*[?.!]*\s*$/i.test(lead)) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      // Every row, not the eight a chart has room for: rebuilt from its own title, and kept only if it is the same chart.
      const full = chartShown.chart.othersCount > 0 && chartShown.chart.kind !== "pie" && !chartShown.chart.against && !chartShown.chart.measure
        ? buildChart(chartShown.chart.title, reportRows, asOf, chartShown.chart.direction, null, 200)
        : null;
      const words = chartAsText(full && full.total === chartShown.chart.total && full.by === chartShown.chart.by ? full : chartShown.chart);
      say({ kind: "assistant", text: words, from: "this device" });
      log(aiEvent("answered", "insights", { text: words, model: "this device" }));
      return;
    }
    /*
     * The same words with no chart on screen: the question before, answered in
     * words. Replayed on 20 October 2026, it was read as an entry and asked
     * "How much was it?".
     */
    const textBefore = [...turns].reverse().find((t): t is Said => t.kind === "you" && t.text.trim() !== note.trim())?.text ?? "";
    if (!as && files.length === 0 && !chartShown && textBefore.trim().split(/\s+/).length >= 3 && /\b(?:not? (?:a |the |in )?(?:chart|graph|pie)|no (?:chart|graph)|in text|as text|in words|text only|here in (?:the )?chat|sa text)\b/i.test(lead) && !/\d/.test(lead)) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "insights", { text: note }));
      await askQuestion(`${textBefore.trim().replace(/[\s?.!]+$/, "")}. ${note.trim()}`, false, {
        text: "They want this answered in words in the chat, as a list with each figure on its own line, not as a chart.",
      });
      return;
    }
    const toClear = !as && files.length === 0 ? readSettleAsk(lead, debts, (d) => transactions.filter((t) => t.debtId === d.id).reduce((sum, t) => sum + owedChange(t), 0), [...reference.wallets, ...reference.savings]) : null;
    if (toClear) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      const found = settleLine(toClear, transactions, reference, asOf);
      const who = toClear.counterparty.trim() || toClear.name;
      const words = found ? found.words : `${who} reads ${formatMoney(0)}: there is nothing left to clear.`;
      say({ kind: "assistant", text: words, from: "this device" });
      log(aiEvent("answered", "add", { text: words, model: "this device" }));
      if (found) say({ kind: "settle", debtId: toClear.id, words: found.words, action: found.action, state: "open" });
      return;
    }

    /*
     * "518 is what's left of my cash, all used on travel": what went is the
     * ledger's balance less what is left, worked out here and offered as an
     * entry. The model was asked this and said it could not (12 October 2026).
     */
    const fromLeft = !as && files.length === 0 ? spentFromLeft(lead, reference, (a) => walletBalance(transactions, a)) : null;
    if (fromLeft) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      if (fromLeft.spent <= 0) {
        const words = `${fromLeft.account} has ${formatMoney(fromLeft.ledger)} in the ledger, ${fromLeft.spent === 0 ? "the same as" : `${formatMoney(-fromLeft.spent)} less than`} the ${formatMoney(fromLeft.left)} you have left, so there is no spending missing.${fromLeft.spent < 0 ? ' Say "find the difference" and I will look for why.' : ""}`;
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
        return;
      }
      const words = `${fromLeft.account} has ${formatMoney(fromLeft.ledger)} in the ledger and ${formatMoney(fromLeft.left)} is left in hand, so ${formatMoney(fromLeft.spent)} went${fromLeft.item ? ` on ${fromLeft.item}` : ""}.`;
      say({ kind: "assistant", text: words, from: "this device" });
      log(aiEvent("answered", "add", { text: words, model: "this device" }));
      const span = daysIn(lead, asOf);
      await offer(
        {
          draft: {
            ...emptyDraft(asOf),
            flow: "Spending",
            category: "Spending",
            fromWallet: fromLeft.account,
            item: fromLeft.item,
            description: note.trim().slice(0, 120),
            amount: fromLeft.spent,
            notes: `Worked out from what is left: ${formatMoney(fromLeft.ledger)} in ${fromLeft.account} less ${formatMoney(fromLeft.left)} left.`,
            status: "Paid",
            ...(span ? { date: span.from, coversTo: span.to } : {}),
          },
          confidence: "high",
          sourceRef: "balance",
          adjustments: [`Worked out from what is left: ${formatMoney(fromLeft.ledger)} less ${formatMoney(fromLeft.left)}.`],
        },
        note,
      );
      return;
    }
    /*
     * "What do you recommend?", "what's this?", "should I apply it?" with a
     * change card open just above: answered about that card. 20 October
     * 2026: asked beside the put-back card, the model recommended a budget
     * for November.
     */
    const openChange = [...turns].slice(-4).reverse().map(current).find((t): t is Changing => isChanging(t) && t.state === "open");
    if (
      files.length === 0 &&
      !as &&
      !pending &&
      openChange &&
      !/\d/.test(ruled) &&
      /\b(?:what (?:do|d|would|should) (?:you|u|i) (?:recommend|suggest|do|press)|what should i do|should i (?:apply|press|click|accept|discard|do (?:it|this|that))|which (?:one|should)|what(?:'s| is|s)? (?:this|that|it)\b|whats this|what does (?:this|it|that) do|explain (?:this|it|that)|is (?:this|it|that) (?:safe|right|ok|okay|correct)|do i (?:apply|press|click))/i.test(ruled)
    ) {
      setDraft("");
      say({ kind: "you", text: note });
      const ids = openChange.plan.rows.map((r) => `#${String(r.before.recordNumber).padStart(4, "0")}`).join(", ");
      const effect = editImpact(openChange.plan.rows, [...reference.wallets, ...reference.savings]);
      const fromTo = effect.wallets.map((w) => `${w.name} ${formatMoney(walletBalance(transactions, w.name))} → ${formatMoney(walletBalance(transactions, w.name) + w.change)}`).join(", ");
      const putBack = openChange.title === "Put the review fixes back";
      const reply = putBack
        ? `It puts ${ids} back exactly as they were before the review fixes${fromTo ? `: ${fromTo}` : ""}. My recommendation: press **Apply** if ${effect.wallets.map((w) => `${w.name} really holds ${formatMoney(walletBalance(transactions, w.name) + w.change)}`).join(" and ") || "those are your real figures"}, which is what your balances were before the fixes. Nothing changes until you press it; Discard leaves everything as it is now.`
        : `${openChange.title ? `${openChange.title}. ` : ""}It changes ${ids}${fromTo ? `: ${fromTo}` : ""}. ${effect.words}${openChange.onlyIf ? ` Apply it only if ${openChange.onlyIf}.` : ""} Nothing changes until you press Apply; Discard leaves everything as it is now.`;
      say({ kind: "assistant", text: reply, from: "this device" });
      log(aiEvent("answered", "add", { text: reply, model: "this device" }));
      return;
    }

    /*
     * "My balance is off now", "undo the fixes": the review fixes applied
     * here, put back exactly as they were, from each card's own before and
     * after. 20 October 2026: the owner's Cash and Maya matched their real
     * balances, and the fee fixes took PHP 52.00 and PHP 18.00 off them.
     */
    // Cards made before fixes carried their own heading count too: every change applied after the review answer.
    const reviewAt = turns.reduce((at, t, i) => (t.kind === "assistant" && "text" in t && /flagged by the app's checks/.test((t as Said).text) ? i : at), -1);
    const appliedFixes = turns
      .map(current)
      // A put-back card is never itself put back: that would apply the fixes again.
      .filter((t, i): t is Changing => isChanging(t) && t.state === "applied" && t.title !== "Put the review fixes back" && (t.title !== undefined || t.group !== undefined || (reviewAt >= 0 && i > reviewAt)));
    const wantsUndo =
      /\b(?:undo|revert|put (?:it|them|those|these|everything|all) back|restore (?:it|them|my balances?|the balances?)|go back to (?:the )?(?:original|before))\b|\bba\w{0,3}nces?\b[^.?!]{0,30}\b(?:off|wrong|changed|incorrect|back)\b|\b(?:off|wrong)\b[^.?!]{0,20}\bba\w{0,3}nces?\b|\b(?:fix|correct|repair|return|ayusin)\w*\b[^.?!]{0,15}\bba\w{0,3}nces?\b/i.test(ruled);
    if (files.length === 0 && !as && !pending && wantsUndo && appliedFixes.length > 0) {
      setDraft("");
      say({ kind: "you", text: note });
      const { back, moved } = putBackRows(appliedFixes);
      if (back.length === 0) {
        const words = moved.length > 0 ? `${moved.join(", ")} were edited again since the fixes, so they are left as they are. Open them in the Database to check them.` : "Nothing from the review fixes is left to put back: each entry already reads as it did before.";
        say({ kind: "assistant", text: words, from: "this device" });
        return;
      }
      const effect = editImpact(back, [...reference.wallets, ...reference.savings]);
      // Where each balance stands now and where the card takes it, so the card says what pressing it does.
      const fromTo = effect.wallets.map((w) => `${w.name} ${formatMoney(walletBalance(transactions, w.name))} → ${formatMoney(walletBalance(transactions, w.name) + w.change)}`).join(", ");
      say({
        kind: "assistant",
        text: `Sorry: those fixes moved money your real balances did not. Press **Apply ${back.length === 1 ? "the change" : `${back.length} changes`}** on the card below to put ${back.length === 1 ? "it" : "them"} back exactly as before${fromTo ? `: ${fromTo}` : ""}. Discard leaves everything as it is now.${moved.length > 0 ? ` ${moved.join(", ")} ${moved.length === 1 ? "was" : "were"} edited again since and ${moved.length === 1 ? "is" : "are"} left as ${moved.length === 1 ? "it is" : "they are"}.` : ""}`,
        from: "this device",
      });
      say({ kind: "change", plan: { rows: back, refused: [] }, state: "open", title: "Put the review fixes back", note: `${fromTo ? `Balances: ${fromTo}. ` : ""}${effect.words}` });
      log(aiEvent("proposed", "add", { text: `Put back ${back.length} rows from the review fixes. Asked: ${note}` }));
      return;
    }

    const interest = !as && files.length === 0 ? interestFromBalance(lead, findable, (a) => walletBalance(transactions, a), talkedAbout) : null;
    if (interest) {
      const cap = Math.max(10_000, Math.floor(interest.told / 20));
      if (interest.gap > 0 && interest.gap <= cap) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        const words = `${interest.account} holds ${formatMoney(interest.told)} by your count and ${formatMoney(interest.ledger)} in the ledger, so ${formatMoney(interest.gap)} is the interest to add.`;
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
        const item = reference.revenueCategories.find((c) => /interest/i.test(c)) ?? "Bank interest";
        await offer(
          {
            draft: {
              ...emptyDraft(asOf),
              flow: "Revenue",
              category: "Revenue",
              toWallet: interest.account,
              item,
              description: `Interest earned, ${formatMedium(asOf)}`,
              amount: interest.gap,
              notes: `Balance ${formatMoney(interest.told)}; the ledger had ${formatMoney(interest.ledger)}.`,
              status: "Received",
            },
            confidence: "high",
            sourceRef: "balance",
            adjustments: [`Worked out from the balance you gave: ${formatMoney(interest.told)} less ${formatMoney(interest.ledger)}.`],
          },
          note,
        );
        return;
      }
      if (interest.gap <= 0) {
        setDraft("");
        say({ kind: "you", text: note });
        const words = `The ledger already has ${formatMoney(interest.ledger)} in ${interest.account}${interest.gap < 0 ? `, ${formatMoney(-interest.gap)} more than the ${formatMoney(interest.told)} you said` : ", the same as you said"}, so there is no interest to add.${interest.gap < 0 ? " Say \"find the difference\" and I will look for why." : ""}`;
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
        return;
      }
      // Too big to be interest: what the account holds, against the ledger.
      await findDifference(note, { account: interest.account, actual: interest.told, gap: null });
      return;
    }
    /*
     * The answer to "Which account is it?": its name, alone or in a few
     * words ("cash", "the maya one"), with the figure told before.
     */
    const which = whichAccount.current && Date.now() - whichAccount.current.at < 30 * 60_000 && !as && files.length === 0 && note.trim().split(/\s+/).length <= 5 ? whichAccount.current : null;
    whichAccount.current = null;
    const whichNamed = which ? [...findable].sort((a, b) => b.length - a.length).find((a) => new RegExp(`(?<![a-z0-9])${a.toLowerCase().replace(/\s*\([^)]*\)/g, "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "i").test(note)) : undefined;
    if (which && whichNamed) {
      await findDifference(note, { account: whichNamed, actual: which.actual, gap: null }, which.said);
      return;
    }
    /*
     * "Can you check if that number is accurate", just after a budget card:
     * the card's figure worked out in front of the owner. It was taken for a
     * balance to check and answered "Which account is it?" (owner, 17
     * November 2026).
     */
    const cardBefore = [...turns].reverse().find((t) => t.kind !== "you");
    if (
      !as &&
      files.length === 0 &&
      cardBefore !== undefined &&
      isBudgeting(cardBefore) &&
      /\b(?:accurate|correct|right|true|add\s+up|adds\s+up|how\s+did\s+you\s+get|where\s+(?:does|did)\s+(?:it|that|this)\s+come)\b/i.test(note) &&
      /\b(?:that|this|it|the)\b/i.test(note) &&
      note.trim().split(/\s+/).length <= 16
    ) {
      const y = Number(asOf.slice(0, 4));
      const m = Number(asOf.slice(5, 7));
      const brief = monthBrief({ transactions: reportRows, reference, budgets, debts, year: y, month: m, asOf });
      const ib = incomeBudget({ transactions: reportRows, reference, plan: budgets[String(y)], year: y, month: m, safe: brief.safe ? brief.safe.safe : null, spendable: brief.safe ? spendable(brief.safe) : null, plans: brief.safe?.reservedPlans, spent: assessMonthFor(reportRows, budgets, y, m).spending.spent, asOf });
      if (ib) {
        const held = ib.most - ib.spent - ib.safe - ib.plans;
        const parts = [
          `${formatMoney(ib.spent)} already spent`,
          ...(held > 0 ? [`${formatMoney(held)} held for allocations`] : []),
          ...(ib.plans > 0 ? [`${formatMoney(ib.plans)} set aside for plans`] : []),
          `${formatMoney(ib.safe)} safe to spend now`,
        ];
        const lastPart = parts.pop();
        const text = [
          `The most your spending budget can be this month is **${formatMoney(ib.most)}**: ${parts.join(", ")} and ${lastPart}.${held < 0 ? ` Less ${formatMoney(-held)} kept for savings.` : ""}`,
          `Your spending budget now is ${formatMoney(ib.budget)}, so ${ib.room > 0 ? `it can rise by ${formatMoney(ib.room)}` : ib.over > 0 ? `it is ${formatMoney(ib.over)} more than your money can cover` : "it is exactly what your money keeps"}. Bills and subscriptions are budgeted on their own.`,
        ].join("\n\n");
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "add", { text: note }));
        say({ kind: "assistant", text, from: "this device" });
        log(aiEvent("answered", "add", { text, model: "this device" }));
        return;
      }
    }

    const askedToFind = as
      ? null
      : readInvestigateAsk(lead, findable, (account) => walletBalance(transactions, account), asOf, talkedAbout ?? lastRead.current?.account) ??
        (!essay && routed?.intent === "investigate" && !challengesAnswer(ruled) && !asksRatherThanTells(ruled) && talksBalance(ruled)
          ? (readInvestigateAsk(`${note} doesn't match`, findable, (account) => walletBalance(transactions, account), asOf) ?? {
              account: "",
              actual: null,
              gap: null,
            })
          : null);
    /*
     * "Maya banks not maya", straight after "my real balance in my maya is
     * 3536.16" (5 October 2026): the account put right, the figure the same.
     * It asked for the figure again. A short message that names an account
     * and no figure takes the balance said in the last few messages.
     */
    const withFigure = ((): InvestigateAsk | null => {
      if (!askedToFind || askedToFind.actual !== null || askedToFind.gap !== null) return askedToFind;
      /*
       * No account at all: "Read the chat", "look how much balance I have in
       * the system and compare that in the photo". The account and the figure
       * are the ones said in the last few messages.
       */
      if (!askedToFind.account) {
        for (const t of recentlySaid) {
          const before =
            readInvestigateAsk(`${t.text} doesn't match`, findable, (account) => walletBalance(transactions, account), asOf) ??
            null;
          if (before?.account) return { ...askedToFind, account: before.account, actual: before.actual, gap: before.gap };
          const earned = interestFromBalance(t.text, findable, (a) => walletBalance(transactions, a));
          if (earned) return { ...askedToFind, account: earned.account, actual: earned.told };
        }
        return askedToFind;
      }
      // Putting the account right ("not maya", "I mean maya bank", or the name alone), never a new question about another one.
      const words = note.trim().split(/\s+/).length;
      if (words > 10 || (words > 3 && !/\b(?:not|i mean|i meant|hindi|instead|sorry)\b/i.test(note))) return askedToFind;
      const said = [...turns].reverse().filter((t): t is Said => t.kind === "you").slice(0, 2);
      for (const t of said) {
        const before = readInvestigateAsk(t.text, findable, (account) => walletBalance(transactions, account), asOf);
        if (before && before.actual !== null) return { ...askedToFind, actual: before.actual };
      }
      return askedToFind;
    })();
    if (withFigure) {
      await findDifference(note, withFigure);
      return;
    }

    /**
     * "discard all", before anything else looks at the sentence.
     *
     * Eleven cards came back off a screenshot of a statement and none of them
     * were wanted. Typing it did nothing, so they went one at a time: eleven
     * clicks between 09:31:27 and 09:31:48.
     *
     * First, because every branch below is about making or finding something
     * and this is about wanting none of it. Nothing is confirmed either: a
     * card has not been added to anything, so throwing one away is the
     * cheapest action in the app, and the sentence has already said so.
     */
    /**
     * "also in gcash 100000000 too": that again, somewhere else.
     *
     * Typed at 12:14:41 and 12:15:01, straight after an entry was added, and
     * both did nothing. Each was read as a fresh sentence, found nothing to
     * work with, and produced no card at all.
     *
     * Answered from the last entry actually added, not from the last card on
     * screen: "that again" means the thing that happened, and a card that was
     * rejected or is still open did not happen.
     *
     * The wallet goes on the side the flow uses, so income lands in it and
     * spending comes out of it. A new figure replaces the old one; without
     * one, the previous amount carries over, which is what "also in cash"
     * means when nothing else is said.
     */
    if (files.length === 0 && !as) {
      const also = detectAlsoIn(note, reference);
      const previous = [...turns]
        .reverse()
        .find((t): t is Offered => isOffer(t) && t.state === "added");

      if (also && previous) {
        const was = previous.proposal.draft;
        const into = was.flow === "Revenue" ? "toWallet" : "fromWallet";
        const repeated: Draft = {
          ...was,
          id: undefined,
          [into]: also.wallet,
          ...(also.amount === null ? {} : { amount: also.amount }),
        };

        setDraft("");
        say({ kind: "you", text: note });
        say({
          kind: "assistant",
          text: `The same again, ${
            was.flow === "Revenue" ? "into" : "out of"
          } ${also.wallet}${also.amount === null ? ` for ${formatMoney(was.amount ?? 0)}` : ""}.`,
          from: "this device",
          ephemeral: true,
        });
        say({
          kind: "proposal",
          proposal: {
            draft: repeated,
            confidence: "high",
            adjustments: [`Copied from the ${was.item || was.flow} entry above.`],
            sourceRef: "the entry before this one",
            said: note,
          },
          state: "open",
          cardId: newCardId(),
        });
        return;
      }
    }

    const openCards = turns.filter((t) => isOffer(t) && t.state === "open");

    /**
     * "discard", meaning the card in front of you.
     *
     * The word is in the delete list, so a bare "discard" searched the ledger
     * and offered real rows for binning. The owner wrote it down while
     * testing: "I said the word discard then it show data from database and
     * it moved to bin". One is throwing away a guess; the other is moving
     * money records out of the ledger.
     *
     * Above the finder, so the card wins whenever there is one. With no card
     * open it falls through and "discard" means the ledger again, which is
     * the only reading left.
     */
    /**
     * "discard" cancels a question in progress, not only a card.
     *
     * ── The trap this closes ────────────────────────────────────────────
     *
     * A half-read entry lives in `pending`, not as a card, so with a question
     * outstanding there are no open cards and the gate below never fired.
     * "discard" and "nevermind" fell through to the answering path and were
     * read as answers to the question:
     *
     *   13:00:59  discard    "I could not find a figure in that. How much
     *                         was it, in pesos?"
     *   13:01:07  nevermind   the same reply, word for word
     *
     * There is no way out of that loop from the box. The escape has to work
     * wherever it is typed, so it is checked before the answering path and
     * regardless of whether a card exists.
     */
    if (pending && files.length === 0 && !as && wantsDiscardOpen(note)) {
      setPending(null);
      setDraft("");
      say({ kind: "you", text: note });
      say({
        kind: "assistant",
        text: "Dropped it. Nothing was added, so there is nothing to undo.",
        from: "this device",
        ephemeral: true,
      });
      log(aiEvent("cleared", "add", { text: note }));
      return;
    }

    if (openCards.length > 0 && files.length === 0 && !as && wantsDiscardOpen(note)) {
      setDraft("");
      say({ kind: "you", text: note });
      discardEveryOpen(note);
      say({
        kind: "assistant",
        text:
          openCards.length === 1
            ? "Thrown away. Nothing was added to the ledger, so there is nothing to undo."
            : `Thrown away, all ${openCards.length}. Nothing reached the ledger.`,
        from: "this device",
        ephemeral: true,
      });
      return;
    }

    /*
     * "add it" with a card already open: that card, named, and where to press.
     * 19 October 2026: the model answered "Press the add button" with no word
     * of which card or what it held. Saving stays the owner's press, so a
     * card that asks something or warns of a copy is still read first.
     */
    if (openCards.length > 0 && files.length === 0 && !as && !heldDifference.current && asksToAddTheDifference(note)) {
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      const named = openCards.map((t) => (isOffer(t) ? t.live ?? t.proposal.draft : null)).filter((d): d is Draft => d !== null);
      const one = named.length === 1 ? named[0]! : null;
      say({
        kind: "assistant",
        text: one
          ? `The card above is ready: ${formatMoney(one.amount ?? 0)}, ${one.item || one.flow}, ${one.flow === "Revenue" ? `into ${one.toWallet || "the account"}` : `from ${one.fromWallet || "the account"}`}. Press **Add** on it to save it. Nothing is saved until you do.`
          : `${named.length} cards above are ready. Press **Add** on each one you want saved, or **Add all**. Nothing is saved until you do.`,
        from: "this device",
      });
      return;
    }

    /**
     * "cancel" with nothing open.
     *
     * It went on to the bin search with nothing left to search for and came
     * back "No entry matches that", which reads as the app not listening.
     */
    if (
      !pending &&
      openCards.length === 0 &&
      files.length === 0 &&
      !as &&
      /^(?:please\s+)?(?:cancel|nevermind|never mind|discard|scrap)(?:\s+(?:this|it|that|this one|that one))?[.!]*$/i.test(note.trim())
    ) {
      setDraft("");
      say({ kind: "you", text: note });
      say({
        kind: "assistant",
        text: 'Nothing is open, so nothing changed. To remove a saved entry, name it: "delete the Jollibee on Monday", or "delete the last one".',
        from: "this device",
        ephemeral: true,
      });
      return;
    }

    /**
     * "that last transaction is a mistake", "the input earlier is wrong".
     *
     * Both were answered with nothing. They name no field to change, so the
     * newest entries are shown with both ways to fix them: correct it in the
     * form, or move it to the bin. Nothing moves until a button is pressed.
     */
    /*
     * "find the wrong transactions", "delete those wrong transactions": the
     * rows the app's own checks flag, the Database's "Needs review", each
     * with the check that caught it and a button to correct it or bin it.
     * Never binned as a set: a flagged row is often right and merely odd.
     */
    /*
     * "Like what to do?", "Can you implement a fix so I can just click it",
     * "do I re-enter it?", straight after that list: the same answer with its
     * fix cards. The model said it could not fix rows from here and named
     * rows that were not on the list (20 October 2026).
     */
    // Recent here, or a review list or fix card still in the conversation after a reload.
    const reviewRecent =
      (reviewAsked.current !== null && Date.now() - reviewAsked.current < 30 * 60_000) ||
      turns.slice(-20).some((t) => (isFound(t) && t.review === true) || (isChanging(t) && t.group !== undefined)) ||
      // "FIX THIS" straight after an answer about the flagged rows, the model's included.
      turns.slice(-4).some((t) => t.kind === "assistant" && "text" in t && /\bneeds review\b|\bflagged\b/i.test((t as Said).text));
    const reviewFollow =
      reviewRecent &&
      /\b(?:fix\w*|what to do|implement|click|re-?add|re-?enter|edit what|how (?:do i|to|can i)|do (?:it|that|them)|apply|ayusin)\b/i.test(ruled) &&
      ruled.split(/\s+/).length <= 20;
    /*
     * "Can you implement a fix?" with rows waiting in Needs review: those
     * rows' fixes, whatever came before. The model said it could not fix rows
     * from here (20 October 2026, after a reload lost the thread).
     */
    const asksForFixes =
      /\b(?:implement|apply|make|give me|show me)\s+(?:a |the |some )?fix(?:es)?\b|\bfix (?:them|those|these|the (?:rows|entries|flagged|review\w*|errors?|problems?|data|mistakes?))\b|\bcan you fix\b/i.test(ruled) &&
      ruled.split(/\s+/).length <= 20;
    /*
     * "Should I just click Edit and Save? Would that break my budget or my
     * balances?": what each fix and the same edit by hand do, worked out
     * (`editImpact.ts`). The model answered with the month's totals (20
     * October 2026).
     */
    if (files.length === 0 && !as && !pending && reviewRecent && /\b(?:break|budget|balances?|expense|affect\w*|happen\w*|minus|negative|safe|count(?:ed|s)? as|mess(?: up)?|ruin|change (?:my|the) (?:money|balance|budget))\b/i.test(ruled) && /\?|\b(?:would|will|does|do|is|should|what)\b/i.test(ruled)) {
      setDraft("");
      say({ kind: "you", text: note });
      const ready = reviewFixes(transactions, { wallets: [...reference.wallets, ...reference.savings] });
      const reply =
        ready.fixes.length === 0
          ? "Nothing in Needs review has a fix waiting. Editing a saved entry changes only that entry: the Edit form says, under the changes, what saving does to each balance and to each month's spending before you press Save."
          : [
              "No, nothing breaks: an edit changes only what that entry itself changes, and the budget's figures never change, only what is counted against them. Here is what each fix does:",
              ...ready.fixes.map((f) => `- ${f.words.replace(/^.*?:\s/, (m) => m)}`),
              "Pressing **Apply** on a card and making the same edit by hand (Database, Edit, Save) give the same result. The Edit form now says this under the changes, before you save. Re-entering them instead would count the money twice.",
            ].join("\n");
      say({ kind: "assistant", text: reply, from: "this device" });
      log(aiEvent("answered", "add", { text: reply, model: "this device" }));
      return;
    }
    const fixesOpen = turns.filter((t) => isChanging(t) && t.state === "open").length;
    if (files.length === 0 && !as && !pending && reviewFollow && !asksForWrongRows(ruled) && fixesOpen > 0) {
      setDraft("");
      say({ kind: "you", text: note });
      const reply = `They are ready: the ${fixesOpen === 1 ? "card" : `${fixesOpen} cards`} just above, each with **Apply**. One press edits the entry itself and keeps its record number, so there is nothing to re-enter. Where two cards fix the same entry, apply the one that is true and the other is set aside.`;
      say({ kind: "assistant", text: reply, from: "this device" });
      log(aiEvent("answered", "add", { text: reply, model: "this device" }));
      return;
    }
    if (files.length === 0 && !as && !pending && (asksForWrongRows(ruled) || reviewFollow || (asksForFixes && flaggedRows(transactions, { wallets: [...reference.wallets, ...reference.savings] }).length > 0))) {
      reviewAsked.current = Date.now();
      const flagged = flaggedRows(transactions, { wallets: [...reference.wallets, ...reference.savings] });
      setDraft("");
      say({ kind: "you", text: note });
      if (flagged.length === 0) {
        const reply = "The app's checks find nothing wrong in the ledger: every total adds up, and every row has its wallet, its item and its category. If one entry looks wrong to you, name it and I will find it.";
        say({ kind: "assistant", text: reply, from: "this device" });
        log(aiEvent("answered", "add", { text: reply, model: "this device" }));
        return;
      }
      const keep = flagged.filter((f) => !f.binnable).length;
      const count = `${flagged.length} ${flagged.length === 1 ? "entry is" : "entries are"} flagged by the app's checks, the same list as **Needs review** in the Database.`;
      // "Should I delete it?" is answered first: most flagged rows are real entries with one part wrong.
      const advice =
        keep === flagged.length
          ? `No, do not delete ${flagged.length === 1 ? "it" : "them"}: ${flagged.length === 1 ? "it is a real entry" : "they are real entries"} with one part saved wrong, and binning would take real money out of your balances. Edit each one as its card says.`
          : keep === 0
            ? "Some of these may be copies: each card says how to tell, and Move to bin is there for those."
            : `Do not delete the ${keep} that only need editing: they are real entries. The other ${flagged.length - keep} may be copies, and their cards say how to tell.`;
      /*
       * The fix for each, ready to apply: the same entries edited, record
       * numbers kept, what each does to the wallets said, nothing changed
       * until Apply (`reviewFixes.ts`). The checks still only report.
       */
      const ready = reviewFixes(transactions, { wallets: [...reference.wallets, ...reference.savings] });
      const fixing = ready.fixes.length > 0;
      const askedToFix = (asksForFixes || reviewFollow) && !asksWhetherToDelete(note);
      const reply = [
        askedToFix && fixing
          ? `Yes. ${count}`
          : asksWhetherToDelete(note) || keep > 0
            ? `${advice} ${count}`
            : `${count} Each says what is wrong with it and what to do.`,
        fixing
          ? "Do not re-enter them: that would count the money twice. Check your real balances first. If they already match what the app shows, press **Keep** on each card: nothing moves, and Needs review stops listing them. Apply a fix only if it is true, and only one that moves money once you have checked that balance: each card says where it ends up. Nothing changes until you press, and Undo is on the notice after."
          : "",
      ]
        .filter(Boolean)
        .join(" ");
      say({ kind: "assistant", text: reply, from: "this device" });
      // One card per fix, its heading, what it does and when it is right inside it: no message above each (20 October 2026, "the UI is messy").
      for (const fix of ready.fixes) {
        say({
          kind: "change",
          plan: { rows: fix.rows, refused: [] },
          state: "open",
          title: fix.title,
          note: fix.words.replace(/^[^:]*#\d{4}[^:]*:\s*/, ""),
          ...(fix.onlyIf ? { onlyIf: fix.onlyIf } : {}),
          ...(fix.group !== undefined ? { group: fix.group } : {}),
        });
      }
      const rest = fixing ? flagged.filter((f) => ready.unfixed.some((u) => u.row.id === f.row.id)) : flagged;
      if (rest.length > 0) {
        if (fixing) say({ kind: "assistant", text: `${rest.length === 1 ? "This one has" : "These have"} no fix the app can work out from the ledger alone:`, from: "this device" });
        say({
          kind: "found",
          action: "edit",
          alsoBin: true,
          review: true,
          candidates: rest.map(({ row, why, todo, binnable }, i) => ({ row, score: 100 - i, why: [...why], todo: [...todo], noBin: !binnable })),
          done: [],
        });
      }
      log(aiEvent("answered", "add", { text: `Listed ${flagged.length} flagged rows with ${ready.fixes.length} fixes. Asked: ${note}`, model: "this device" }));
      return;
    }

    /*
     * The bin, by date: "I think I deleted a wrong entry", "what did I delete
     * last week", and a period said alone right after ("last month?"). It was
     * answered with the newest saved rows, by the rule for "my last entry is
     * wrong", because the sentence says "wrong entry" (domain/deletedAsk.ts).
     */
    const lastYouSaid = [...turns].reverse().find((t): t is Said => t.kind === "you")?.text ?? "";
    const deletedFollowUp = lastDeletedAsk.current !== null && lastYouSaid === lastDeletedAsk.current ? onlyAWindow(note, asOf) : null;
    /*
     * About the bin rather than for it: "which ones would be a mistake to put
     * back, and what would each do to my balances? Don't put anything back"
     * was answered with the list under a Restore all 12 (10 November 2026).
     * Each entry is weighed instead, and no button offers to put any back
     * (domain/binReview.ts).
     */
    if (openCards.length === 0 && !pending && files.length === 0 && !as && !deletedFollowUp && asksAboutDeleted(ruled) && asksBinReview(ruled)) {
      const words = binReviewWords(binReview(deleted, transactions), holdsBack(ruled));
      setDraft("");
      say({ kind: "you", text: note });
      log(aiEvent("asked", "add", { text: note }));
      await aiFirst(note, words, {
        rules: `The app weighed every entry in the bin below, for this message: what putting each back would do to each wallet, against what the wallets hold now, and whether the ledger already has it. Nothing was put back, and nothing is put back from the chat unless they say "restore" and the number. Answer which would be a mistake to put back and why, then what the rest would do, with these figures and these record numbers; never add figures up yourself, and never suggest putting them all back. Never write a Plan line or an Entry line.`,
      });
      lastDeletedAsk.current = null;
      return;
    }
    if (openCards.length === 0 && !pending && files.length === 0 && !as && (deletedFollowUp || (asksAboutDeleted(ruled) && !talksArithmetic(ruled)))) {
      const window = deletedFollowUp ?? deletedWindowIn(note, asOf);
      const found = deletedRows(deleted, window);
      setDraft("");
      say({ kind: "you", text: note });
      const reply = deletedWords(found, deleted.length, window);
      say({ kind: "assistant", text: reply, from: "this device" });
      if (found.length > 0) {
        say({ kind: "found", action: "restore", candidates: found.map((f, i) => ({ row: f.row, score: 100 - i, why: [...f.why] })), done: [] });
      }
      log(aiEvent("answered", "add", { text: `Listed ${found.length} rows from the bin. Asked: ${note}`, model: "this device" }));
      lastDeletedAsk.current = note;
      return;
    }
    lastDeletedAsk.current = null;

    if (openCards.length === 0 && !pending && files.length === 0 && !as && saysLatestIsWrong(ruled)) {
      const newest = [...transactions].sort((x, y) => y.recordNumber - x.recordNumber).slice(0, 3);
      setDraft("");
      say({ kind: "you", text: note });
      if (newest.length === 0) {
        say({ kind: "assistant", text: "The ledger has no entries yet, so there is nothing to edit.", from: "this device" });
        return;
      }
      say({
        kind: "assistant",
        text: "Here are your newest entries. **Edit this** puts one in the form to edit, keeping its record number. **Move to bin** removes it, and the Bin can bring it back.",
        from: "this device",
      });
      say({
        kind: "found",
        action: "edit",
        alsoBin: true,
        candidates: newest.map((row, n) => ({ row, score: 100 - n, why: [n === 0 ? "the newest entry" : "a recent entry"] })),
        done: [],
      });
      log(aiEvent("answered", "add", { text: `Offered the ${newest.length} newest entries to edit. Asked: ${note}`, model: "this device" }));
      return;
    }

    if ((openCards.length > 0 || pending) && files.length === 0 && !as && wantsDiscardAll(ruled)) {
      setDraft("");
      say({ kind: "you", text: note });
      discardEveryOpen(note);
      // The card still asking its question goes too (14 December 2026 chat run).
      const thrown = openCards.length + (pending ? 1 : 0);
      if (pending) setPending(null);
      say({
        kind: "assistant",
        text: `Thrown away, ${thrown === 1 ? "the one card" : `all ${thrown} of them`}. Nothing was added to the ledger, so there is nothing to undo.`,
        from: "this device",
        ephemeral: true,
      });
      return;
    }

    // A starter button is always a question, whatever the box happens to say.
    /**
     * While a question is outstanding, what you type is the answer to it. An
     * attachment overrides that: a picture is a new thing to read, not a
     * reply, so the half-finished row is dropped rather than confused with it.
     */
    /**
     * Two places the model is reliably wrong, and the local rule is not.
     *
     * The instruction says to prefer these, and it still picks `question`
     * and `chat` for them, so it is overruled here rather than argued with.
     * Both overrides are narrow enough to be safe: they only fire when the
     * model chose the one intent that ends the conversation in prose, and
     * only when a precise local rule fires as well.
     *
     * 1. "Delete that last", then "edit the last cata", were answered with
     *    "I cannot add, change or delete anything here." That is not a
     *    misreading, it is the assistant denying something it can do: both
     *    those sentences have buttons waiting behind them.
     *
     * 2. "how about this month", "also in this month", "i want pie", each
     *    straight after a chart, were answered in prose. `isChartFollowUp`
     *    is deliberately strict: a short fragment, naming a period, with no
     *    question word in it, and a chart already on screen.
     */
    const modelGaveUp = routed?.intent === "question" || routed?.intent === "chat";
    /**
     * A delete is read here, whatever the router said.
     *
     * ── The three messages this closes ──────────────────────────────────
     *
     *   delete my latest spending thats wrong
     *   delete it
     *   I said delete it now show me more data to delete
     *
     * All three produced nothing at all. Not because the finder failed:
     * `detectRecall` reads the first one correctly and `findRows` finds the
     * row. They never reached it. This was only consulted when the router had
     * given up and answered "question" or "chat", and the router had instead
     * answered "entry", so a message whose first word is "delete" was on its
     * way to becoming a new row.
     *
     * A sentence carrying a delete verb and a target is not ambiguous, and
     * the local rule is exact where the router is guessing. The one thing
     * that outranks it is the sentence reading as an entry on its own, which
     * is checked at the point of use below.
     */
    // "should I delete my netflix?" asks; it is not a delete (`asksRatherThanTells`).
    const localRecall = files.length === 0 && !as && !asksRatherThanTells(ruled) ? detectRecall(ruled) : null;
    /*
     * "edit entry - 3818", "change #3818": an edit of a saved row named by its
     * number, read on the device whatever the model makes of it. Twice on 7
     * October 2026 it came back "No entry matches that".
     */
    const localEdit =
      files.length === 0 && !as && /\b(?:edit|change|update|correct|fix|modify|amend)\b/i.test(ruled) &&
      /#\s*\d{1,5}\b|\b(?:entry|record|row)\s*(?:no\.?|number|#)?\s*[-:#]?\s*\d{1,5}\b/i.test(ruled)
        ? { action: "edit" as const, phrase: ruled }
        : null;

    const saysAnswer = routed?.intent === "answer";
    const saysCorrection = routed?.intent === "correction";

    /**
     * A whole entry is a new entry, not an answer to "how much was it".
     *
     * The answering path takes over whenever the router could not be reached,
     * which is often, and then everything typed goes into the half-finished
     * row. "I transferred 2000 from maya to gcash" was answered with "That is
     * not one of your accounts. Gcash, Maya, Cash, ..." because the whole
     * sentence had been offered as a wallet name. Both of those wallets are
     * of course accounts, which is what makes that reply so baffling to read.
     *
     * A reply to a question is short and partial: "500", "gcash", "the usual".
     * A sentence that reads as a complete entry on its own, with its flow, its
     * figure and its wallet, is not a reply to anything. It starts a new row
     * and the half-finished one is dropped.
     */
    /**
     * ── The figure is what makes it a new entry ──────────────────────────
     *
     * The owner typed "I earn 1000", was asked what it was for, answered
     * "maya and income from my business", and was then asked how much it was.
     * They had said how much in their first word of it.
     *
     * This gate is why. The reply is six words, names income and names a
     * wallet, so it read as a whole entry, the half finished one was dropped,
     * and the PHP 1,000 went with it. The paragraph above already says what a
     * fresh start needs: its flow, its figure and its wallet. The figure was
     * never actually required, so an answer that happened to be wordy was
     * mistaken for a new row.
     *
     * A reply carrying no figure of its own cannot be a new entry. It is an
     * answer to the question that was asked, which is the far commoner thing
     * to be typing while a question is on screen.
     */
    const afresh =
      pending !== null && files.length === 0 && !as && note.trim().split(/\s+/).length >= 4
        ? readEntry(note, transactions, reference, asOf)
        : null;

    const startsAfresh = afresh !== null && afresh.worthOffering && afresh.draft.amount !== null;

    if (startsAfresh) setPending(null);

    if (
      pending &&
      !startsAfresh &&
      files.length === 0 &&
      !as &&
      !isNoteLine &&
      /*
       * With no router, only a reply that could be an answer. "delete the
       * breakfast I just added" was taken as what the breakfast was for
       * (28 September 2026, model unreachable): an instruction or a question
       * is never the answer to the question on screen.
       */
      (routed === null
        ? localRecall === null && !isQuestion(note) && looksLikeAnswer(note, pending.blank)
        : saysAnswer || saysCorrection)
    ) {
      setDraft("");
      setBusy(true);
      try {
        await during("Checking your answer", () => answerPending(note), "Still checking it");
      } finally {
        setBusy(false);
      }
      return;
    }

    /**
     * "show me a chart of this month".
     *
     * Drawn here, from figures added up in TypeScript. A chart is a claim
     * about money, and a wrong bar is a wrong figure drawn large, so no model
     * is involved in the arithmetic or in choosing what to draw.
     */
    /**
     * A chart, or the same chart over a different window.
     *
     * "How about this month?" straight after a chart was answered in prose,
     * which is reading the words and ignoring the conversation. A short
     * message naming a period, with a chart already on screen, is asking for
     * that chart again.
     */
    /**
     * "give me a pdf of my financial status this month".
     *
     * It cannot produce a file and says so correctly. What it did not do was
     * say where one lives: Statements is the printable view of a month, and
     * a flat no is a worse answer than a pointer.
     *
     * Said first, then the question is answered normally, so the figures
     * still arrive rather than being replaced by a signpost.
     */
    if (files.length === 0 && !as && wantsStatement(note)) {
      /*
       * The app makes the file itself now: the statement for the period said,
       * this month when none is, offered with its button. "I cannot make a
       * file here ... print it to PDF from your browser" was no longer true
       * (4 November 2026).
       */
      const statement = readExportAsk(`statement ${withoutTheFilePart(note)} as pdf`, asOf);
      offerFile(
        statement?.kind === "statement"
          ? statement
          : { kind: "statement", type: "account", year: Number(asOf.slice(0, 4)), fromMonth: Number(asOf.slice(5, 7)), toMonth: Number(asOf.slice(5, 7)), format: "pdf", said: note },
      );
      setBusy(true);
      try {
        // The file half has just been answered. What goes to the model is
        // the half about money, or it refuses the file a second time.
        await askQuestion(withoutTheFilePart(note), false);
      } finally {
        setBusy(false);
      }
      return;
    }

    /*
     * "make it blue", "change the colors", with a chart on screen.
     *
     * The colour of a chart is the direction of its money (rule D3), which
     * is what lets a red bar be read without a legend on every screen and in
     * both themes. So the answer says why it stays, and offers what can
     * change instead, rather than a model promising a recolour it cannot do.
     */
    if (files.length === 0 && !as && asksChartColour(ruled) && (turns.some(isChart) || wantsChart(ruled))) {
      setDraft("");
      say({ kind: "you", text: note });
      say({
        kind: "assistant",
        text:
          "Chart colours say which way the money went, so they stay the same everywhere: red is money out, green is money in, grey is a transfer and amber is debt. They follow the light and dark theme on their own. What I can change is the shape and the window: say \"as a line\", \"as a pie\" or \"as bars\", or name a period such as \"this week\" or \"since July\".",
        from: "this device",
      });
      log(aiEvent("answered", "add", { text: `Explained chart colours. Asked: ${note}` }));
      return;
    }

    /*
     * "gas only" straight after a chart narrows that chart, whatever the
     * router made of it: on 27 September 2026 it became an entry card
     * asking how much the gas was.
     */
    const lastShown = [...turns].reverse().find((t) => t.kind !== "you");
    /*
     * Or a chart with the answer said under it: "show my food spending this
     * year", answered in words beside its chart, then "only gas", became a
     * card asking how much the gas was (10 November 2026 sweep).
     */
    const chartJustAbove = (lastShown !== undefined && isChart(lastShown)) || turns.slice(-3).some(isChart);
    /*
     * "total income including borrowed this month" after an income chart
     * narrowed it to entries mentioning "borrowed" and said there was nothing
     * to draw (24 November 2026 what-if run): income with borrowing beside it
     * is a question, answered in words.
     */
    const besideDebt = incomeWithDebt(ruled);
    const narrows = files.length === 0 && !as && chartJustAbove && !besideDebt && narrowsChart(ruled);
    // A chart drawn in the last few turns, not ten hours ago (backup of 7 October 2026).
    const followUp = (!besideDebt && isChartFollowUp(ruled, turns.slice(-6).some(isChart))) || narrows;
    const saysChart = routed?.intent === "chart";

    /**
     * A question about a credit line is never a chart.
     *
     * "check my maya credit draw by draw" was routed to a chart and answered
     * with "There is no spending in that period to draw". It is a request to
     * go through a debt movement by movement, which is prose, and the ledger
     * now sends every one of those movements along with the question.
     *
     * The model routed it, so the model is overruled here rather than argued
     * with, the same way it is for a delete and for a chart follow-up.
     */
    const flat = ` ${note.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
    const aboutADebt = (reference.credits ?? []).some((line) => {
      const name = line.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      return name !== "" && flat.includes(` ${name} `);
    });

    /*
     * A request to be told something is not satisfied by being shown one.
     *
     * "tell me what actually caused the difference rather than just stating
     * the totals" was answered with a bar chart of August (20 September
     * 2026). The router calling it a chart is understandable, since it names
     * a comparison and a grouping; the sentence still says what it wants.
     */
    /*
     * And a question asked as a question, with no word for a chart in it and
     * no chart to follow up, is answered in words: "so since starting I didnt
     * have good budgeting?" was routed to a chart of September (28
     * September 2026).
     */
    const plainQuestion = /\?\s*$/.test(note) && !wantsChart(note) && !followUp && !narrows;
    /*
     * "Summary that i need a clearer picture", 5 October 2026, after three
     * questions about what was safe to spend, was drawn as October's spending
     * by item; "//error i said summary the questions". A summary asked for in
     * words, with no word for a chart, is said, and a chart that helps comes
     * beside it (`besideFor`).
     */
    const wantsWords = asksForProse(note) || plainQuestion || presentationFor(note) === "text" || (wantsReport(note) && !asksPie(note) && !narrows && !followUp);
    /*
     * Except a chart of what is owed: "chart my maya credit" is a picture of
     * the line over time, which the app now draws (`chartAsk.ts`). Going
     * through it draw by draw is still a question.
     */
    const owedChart = measureOf(localHint(ruled, credits)) === "owed";

    /*
     * A summary of spending or income asked for in words, or not said either
     * way ("show my spending this month like detailed", "where did my money
     * go?"): the app's own table, every row with its share, written; the
     * picture offered after it when the format was not said (13 October 2026).
     */
    const presentation = presentationFor(note);
    /*
     * Or said as a bare subject and a period: "gym spending", "spending by
     * wallet last month", "spending in cash last month", "my subscriptions
     * this year". With the AI off each got "I need the AI model ... here is
     * a summary of the month instead" (4 November 2026 sweep). Never an
     * entry: no amount, and no word that books one.
     */
    const bareSubject =
      note.trim().split(/\s+/).length <= 8 &&
      !/\d/.test(note.replace(/\b20\d{2}\b/g, "").replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b/gi, "")) &&
      !/^\s*(?:i\s+|i've\s+|ive\s+)?(?:bought|paid|pay|spent|got|received|sent|send|transfer\w*|add|record|log|plan|budget|set)\b/i.test(note) &&
      !/\?\s*$/.test(note);
    const writtenHint =
      files.length === 0 && !as && !aboutADebt && !besideDebt && (presentation === "text" || (!followUp && !narrows)) && presentation !== "chart" &&
      /\b(?:spend|spent|spending|expenses?|gastos|income|incoming|earn\w*|revenue|money (?:went|go)|subscriptions?|bills)\b/i.test(ruled) &&
      (bareSubject || /\b(?:summary|summari[sz]e|overview|breakdown|break down|detailed|details|list|show|where|what did i|vs\.?|versus|compared?)\b/i.test(ruled))
        ? (localHint(ruled, credits) ?? { by: "item" })
        : null;
    if (writtenHint && !measureOf(writtenHint)) {
      /*
       * "Show my income vs spending this year": both sides and what was kept.
       * Only the income was written (19 October 2026).
       */
      const asked = inWords(ruled, writtenHint);
      const both = wantsBothDirections(asked);
      const table = buildChart(asked, reportRows, asOf, both ? "revenue" : undefined, null, 200);
      const out = both ? buildChart(asked, reportRows, asOf, "spending", null, 200) : null;
      if (table && table.rows.length > 0) {
        setDraft("");
        say({ kind: "you", text: note });
        log(aiEvent("asked", "insights", { text: note }));
        const php = (c: Centavos): string => formatMoney(c).replace(/^([−-]?)₱/, "$1PHP ");
        const words = out
          ? [chartAsText(table), chartAsText(out), `Came in ${php(table.total)}, went out ${php(out.total)}: ${table.total >= out.total ? `${php(table.total - out.total)} kept` : `${php(out.total - table.total)} more went out than came in`}.`].join("\n\n")
          : chartAsText(table);
        /*
         * Drawn with the words when the format was left open (owner, 9
         * November 2026: "they know the right time to show charts"); not when
         * words were asked for ("Summary my spending", then "In pie", 21
         * October 2026), when it is still offered.
         */
        // One row is said, never drawn as a single bar, the same as a chart asked for by name.
        const drawNow = presentation === "either" && !noPicture(note) && !asksForProse(note) && table.rows.length >= 2;
        if (!noPicture(note) && !drawNow && table.rows.length >= 2) offerAfter.current = ruled;
        // A pie or a chart said next draws this table, offered or not ("In pie" drew the kinds instead, 21 October 2026).
        drawnNext.current = { question: asked, at: Date.now() };
        /*
         * The smaller rows, added up here: "Other smaller items: PHP 1,452.05"
         * was the model's own sum, and flagged as one (21 October 2026).
         */
        const restOf = (c: Chart): string => {
          const after = [...c.rows].sort((a, b) => b.value - a.value).slice(8);
          if (after.length === 0) return "";
          const sum = after.reduce((x, r) => x + r.value, 0) + Math.max(0, c.total - c.rows.reduce((x, r) => x + r.value, 0));
          return `To group the smaller ones, the rows after the largest 8 come to ${php(sum)} (${after.length + c.othersCount} rows, ${after.reduce((x, r) => x + r.count, 0)} entries).`;
        };
        const rests = [restOf(table), out ? restOf(out) : ""].filter(Boolean).join(" ");
        /*
         * With the chart drawn above, the rows are on screen: the words
         * explain them rather than list them a second time (owner, 17
         * December 2026: "it didnt explain the chart"). Asked in words, with
         * no chart, the rows are the answer and are listed.
         */
        const drawnHere = drawNow ? chartsFor(ruled, writtenHint, null) : [];
        const how =
          drawnHere.length > 0
            ? "The chart drawn above your answer shows every one of these rows: do not list them again. Explain what they show, in a few sentences, as the note about the chart says."
            : `Answer in words with them: lead with what matters most, then the rows they asked for, with each one's share.${rests ? ` ${rests}` : ""}`;
        await answerWithModel(
          `The figures the message asks about, worked out by the app from the ledger, every row. ${how} Do no arithmetic of your own.\n${words}`,
          words,
          drawnHere,
        );
        return;
      }
    }

    /*
     * "With the current status and everything can you run some analysis like
     * what are paid, what needs to cover etc like all things i need to know",
     * a balance chart on screen, was routed as a chart: "Nothing in your
     * entries mentions Cover" (owner, 20 December 2026: "//fix this"). A
     * question about everything wants words, unless it asks for a picture.
     */
    const asksEverything =
      /\b(?:all\s+(?:the\s+)?things?|everything|current\s+status|my\s+status|what\s+(?:are|is|was|were)\s+(?:already\s+)?paid|needs?\s+(?:to\s+)?(?:cover|pay)|run\s+(?:some\s+|an?\s+|the\s+|a\s+full\s+)?analysis|full\s+analysis|overview|i\s+need\s+to\s+know|what\s+(?:can|could)\s+(?:i|my\s+\w+)\s+cover)\b/i.test(note) && !wantsChart(note);
    if (
      files.length === 0 &&
      !as &&
      !asksEverything &&
      (!aboutADebt || owedChart) &&
      !wantsWords &&
      // The model routing it as a chart is not the owner asking for one: drawn only when asked for by name (13 October 2026).
      ((saysChart && presentationFor(note) !== "text" && (presentationFor(note) === "chart" || turns.slice(-3).some(isChart))) ||
        narrows ||
        (routed === null && (wantsChart(note) || followUp)) ||
        // The model said prose; a chart is on screen and this names a period.
        (modelGaveUp && followUp) ||
        // "i want pie", "pie chart": asking to see it, however it was routed.
        (modelGaveUp && wantsChart(note)))
    ) {
      /**
       * The period the model read out of it, if it read one.
       *
       * "how about this week" was answered in prose because no pattern here
       * knew about weeks. The model names the window in the owner's own
       * words and `buildChart` reads that, so the vocabulary is theirs and
       * not a list somebody remembered to write down.
       */
      /**
       * A follow-up narrows the chart on screen, it does not replace it.
       *
       * "chart my treats from may to august" then "treat only" drew Treat
       * across September, because the second message named no period and
       * fell back to this month. The window was on screen a second earlier
       * and the follow-up threw it away.
       *
       * So the previous chart's own title is carried into the question. It
       * already holds the period in words ("May 2026 to August 2026"), which
       * is exactly what `windowOf` reads, so the window survives and only
       * what the new message says changes.
       */
      const shownChart = [...turns].reverse().find(isChart)?.chart;
      /*
       * A pie is a split of the whole, so "show me a chart like pie" after a
       * chart of the months is the same window split by item, not the months
       * as slices, unless the new message itself says by month or by day.
       */
      const shown =
        shownChart && asksPie(ruled) && !saysOverTime(ruled)
          ? { ...shownChart, title: shownChart.title.replace(/\bby (?:month|day)\b/i, "by item") }
          : shownChart;
      // "by week" is a grouping, not a period: read so, "by week" after "Food by day, October 2026" drew all spending over twelve weeks (10 November 2026 sweep).
      const namesPeriod = /\b(20\d{2}|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|month|year|week|today|yesterday|all|everything|days?|since|quarter|q[1-4])\b/i.test(
        ruled.replace(/\b(?:by|per|each|every)\s+(?:day|week|month|year|quarter)s?\b|\b(?:daily|weekly|monthly|yearly|annually)\b/gi, " "),
      );
      /*
       * A follow-up that names only a new period keeps what the chart was:
       * its grouping and its direction, which are the part of the title
       * before the comma ("Spending by month", then ", 2026"). "show me
       * trend this year" then "2025" drew 2025 by item (28 September 2026).
       */
      const saysGrouping = /\b(?:by|per)\s+(?:items?|months?|days?|weeks?|wallets?|accounts?|categor(?:y|ies)|years?)\b|\b(?:monthly|daily|weekly|yearly|trend|over time|pie|donut|bars?|line)\b/i.test(ruled);
      const namesDirection = /\b(income|incomes|revenue|earn(?:ed|ings|s)?|received|came in|money in|spend(?:ing|s)?|spent|expenses?|money out|went out|cash ?flow|vs|versus)\b/i.test(ruled);
      /*
       * The title carried over keeps its window and grouping, never its
       * direction when the message names one: "show my trend of income"
       * after a spending chart carried "Spending by item" and drew both
       * (28 September 2026).
       */
      /*
       * A comparison's title names both periods; carried as words they read
       * as "compare two months" and drew one bar (3 October 2026). Its own
       * window goes as dates instead, and the earlier one comes along as
       * `pair` below when the follow-up keeps comparing.
       */
      // A whole month by its name: "pie" after October against September was titled "Oct 1 to Oct 31 2026" (10 November 2026 sweep).
      const shownTitle = !shown
        ? ""
        : shown.against?.periods
          ? `${shown.title.split(",")[0] ?? ""}, ${/^[A-Z][a-z]+ \d{4}$/.test(shown.against.periods.now.name) ? shown.against.periods.now.name : `${shown.against.periods.now.from} to ${shown.against.periods.now.to}`}`
          : shown.title;
      /*
       * A new grouping replaces the old one rather than sitting beside it:
       * "by category" after "Spending by wallet" kept wallet, because the
       * title's "by wallet" was read first.
       */
      const namesGrouping = /\b(?:by|per)\s+(?:items?|months?|days?|weeks?|wallets?|accounts?|categor(?:y|ies)|years?)\b|\b(?:monthly|daily|weekly|yearly)\b/i.test(ruled);
      const regrouped = namesGrouping ? shownTitle.replace(/\s+by\s+(?:item|wallet|category|month|day|week|year)\b/i, "") : shownTitle;
      /*
       * A message that names its own direction and no item is about all of
       * it: "compare october and november spending", after a trend of food,
       * drew food again, and "income vs spending this year" drew food beside
       * no income (9 November 2026 sweep). The item goes; the window and the
       * grouping stay.
       */
      const ownSubject = namesDirection && !itemNamed(ruled, knownItems) && !/^(?:spending|income)\b/i.test(regrouped);
      /*
       * "only gas" after a chart of food is gas in food's place, never both:
       * it drew "Food and Gas by month" (10 November 2026 sweep).
       */
      const replacesItem = itemNamed(ruled, knownItems) !== null && /\b(?:only|just|lang|instead)\b/i.test(ruled) && !/^(?:spending|income)\b/i.test(regrouped);
      const unItemed = ownSubject || replacesItem ? regrouped.replace(/^[^,]*?(?=\s+by\s+)/i, "Spending") : regrouped;
      const title = !shown ? "" : namesDirection ? unItemed.replace(/^(?:spending|income)\s+/i, "") : unItemed;
      /*
       * A snapshot hands on nothing. "Balance by account, today" carried its
       * "today" into "I want graphs", "Chart" and "Spending", each answered
       * "nothing in that period", and into "my chart in maya balance", drawn
       * as one point (5 October 2026). What a snapshot measured is kept
       * below (`keptMeasure`); its day is not.
       */
      const snapshot = shown?.measure === "balance" && shown.by === "wallet";
      /*
       * Read from the words with their typos mended: "Trand" is "trend", and
       * read raw it drew spending by item (backup of 7 October 2026). The
       * text is only read, never shown.
       */
      /*
       * A level, a budget, a forecast or an allocation hands nothing to a
       * request for money in or out: "income vs spending this year" after a
       * Maya balance by day drew income by day across the year (9 November
       * 2026 sweep).
       */
      const measureToFlow = shown?.measure !== undefined && namesDirection;
      /*
       * "and by month" after a chart of one month: the months of the year,
       * said so. Its one month, by month, was drawn day by day instead,
       * which is not what was asked (17 December 2026 sweep).
       */
      const shownWindow = shown ? windowOf(shownTitle.split(", ").pop() ?? "", asOf) : null;
      const byMonthAsked = /\b(?:by|per)\s+months?\b|\bmonthly\b/i.test(ruled);
      const byYearAsked = /\b(?:by|per)\s+years?\b|\byearly\b|\bannually\b/i.test(ruled);
      const monthsOfOne =
        !namesPeriod && byMonthAsked && shownWindow !== null && shownWindow.from.slice(0, 7) === shownWindow.to.slice(0, 7);
      /*
       * "by year" after a chart inside one year: every year there is, said
       * so. It kept "Aug 1 to Aug 29" and was told the chart on screen was
       * already drawn (18 December 2026 sweep).
       */
      const yearsOfOne =
        !namesPeriod && byYearAsked && shownWindow !== null && shownWindow.from.slice(0, 4) === shownWindow.to.slice(0, 4);
      const overYear = monthsOfOne
        ? `${shownWindow?.name ?? "That"} is one month, so this is each month of ${asOf.slice(0, 4)}.`
        : yearsOfOne
          ? `${shownWindow?.name ?? "That"} is inside one year, so this is every year in your records.`
          : "";
      /*
       * A message that names both periods to compare is a question of its
       * own: "compare my earnings this month with last month" after a chart
       * of the year by month carried "by month" and drew July alone, day by
       * day (18 December 2026 sweep). Its direction and item still come
       * from the words.
       */
      const ownComparison = namesPeriod && comparedPeriods(ruled, asOf) !== null && !shown?.against;
      const carriedTitle = !shown || snapshot || measureToFlow || ownComparison
        ? ruled
        : monthsOfOne
          ? `${ruled} ${title.split(",")[0] ?? ""} this year`
        : yearsOfOne
          ? `${ruled} ${title.split(",")[0] ?? ""} all`
        : !namesPeriod
          ? `${ruled} ${title}`
          : followUp && !saysGrouping
            ? `${ruled} ${title.split(",")[0] ?? ""}`
            : ruled;
      /*
       * And its direction, whatever else changes. "show my trend of income"
       * then "by year" drew spending by year (28 September 2026): the new
       * grouping replaced the title, and with it the word income. Only for a
       * chart drawn in the last few turns, and only when the message names
       * neither direction itself.
       */
      const recentChart = turns.slice(-6).some(isChart);
      const carried =
        shown && recentChart && !namesDirection && carriedTitle === ruled && chartDirection(shown) === "revenue" ? `${ruled} income` : carriedTitle;

      /*
       * "chart what I picked" on Insights is the calendar's pick, not this
       * month. Only when the message names no window of its own: "chart
       * this week" means this week wherever it is asked.
       */
      const pick = currentScreen()?.range;
      const onPick =
        pick !== undefined &&
        pointsAtScreen(ruled, turns.some(isChart)) &&
        !namesWindow(ruled.replace(/\b(picked|selected|highlighted|those|these)\s+days?\b/gi, " "));
      const asked = onPick
        ? `${ruled} ${pick.from === pick.to ? pick.from : `${pick.from} to ${pick.to}`}`
        : /*
           * The router's period only when this message names one, or no chart
           * is on screen to follow. It reads the history too, and handed "pie"
           * and "spending only" the window of the first chart, three charts
           * back (28 September 2026).
           */
          routed?.period && (namesPeriod || !shown)
          ? `${carried} ${routed.period}`
          : carried;
      /*
       * Money in and money out together ("income vs spending", "cash flow")
       * is two charts, each in its own colour, rather than one of them.
       */
      /*
       * Two periods side by side, as the assistant read them: "this month
       * compared to last month" however it is worded (3 October 2026, the
       * owner: "sometimes the grammar will change so identify first"). A
       * follow-up that names no period of its own ("by wallet", "pie") keeps
       * comparing the two on screen.
       */
      const [laterSaid, earlierSaid] = routed?.compare ?? [];
      const saidPair = laterSaid && earlierSaid ? periodsSaid(laterSaid, earlierSaid, asOf) : null;
      // A pie is one period split up, so "pie" after a comparison draws this period alone.
      // "Vs june" after a chart: the chart's window against the one named, a running month against the same days (9 November 2026).
      const versus = !saidPair && shown && !asksPie(ruled) ? versusPair(ruled, shown.title, asOf) : null;
      // "vs last month", "vs last year" after a chart: those two periods, set side by side (10 November 2026 sweep).
      const pair = saidPair ?? versus ?? (!asksPie(ruled) ? comparedPeriods(ruled, asOf) : null) ?? (followUp && !namesPeriod && !asksPie(ruled) ? shown?.against?.periods ?? null : null);
      /*
       * What to draw, read from this message and, for a new request, from
       * what the model said to draw (`chartAsk.ts`). A follow-up keeps what
       * the chart on screen measured: "by day" after a budget chart is the
       * budget by day, not spending.
       */
      const fresh = !followUp && !narrows;
      const keptMeasure: ChartHint | null =
        !fresh && shown?.measure && !namesDirection ? { money: shown.measure, ...(shown.by === "wallet" ? { by: "wallet" as const } : {}) } : null;
      /*
       * "I want graphs", "Chart", nothing else, after a snapshot of what each
       * account holds: the same money over time, which a second snapshot
       * would not show.
       */
      const bare = !namesPeriod && !namesDirection && !saysGrouping && localHint(ruled, credits) === null;
      const overTime = snapshot && bare;
      const hint = overTime
        ? ({ money: "balance" } as ChartHint)
        : mergeHint(localHint(ruled, credits) ?? (snapshot ? null : keptMeasure), fresh ? (routed?.draw ?? null) : null, ruled, credits);
      /*
       * Two windows side by side are compared kind by kind: "Vs june" after a
       * chart by day drew June by day alone, since a series over time is
       * not set beside another (9 November 2026 sweep).
       */
      const askedNow = overTime
        ? `${ruled} balance this year`
        : versus
          ? `${asked.replace(/\b(?:by|per)\s+(?:days?|weeks?|months?|years?)\b|\b(?:daily|weekly|monthly|yearly|trend|over time)\b/gi, " ").replace(/\s+/g, " ").trim()} by item`
          : asked;
      let drawn = chartsFor(askedNow, hint, measureOf(hint) ? null : pair);
      /*
       * A long message is drawn sentence by sentence (domain/chartParts.ts):
       * each sentence that asks for a picture, read alone, so a word from
       * another sentence never filters it. "Bills by month, last week", one
       * bar, was drawn for a message whose chart sentence asked for last week
       * against the week before, item by item (10 November 2026).
       */
      const sentences = sentencesOf(ruled);
      if (fresh && sentences.length >= 2) {
        const parts = sentenceCharts(ruled);
        if (parts.length > 0) drawn = parts;
      }
      /*
       * One bar is not a chart. The same window by item, when that has more
       * than one; otherwise nothing is drawn and the words say it.
       */
      /*
       * Kept to be said in words when nothing else is drawn: "income this year
       * by category" after a spending chart had one row, Salary, and was told
       * nothing was received (17 December 2026 sweep).
       */
      const singles = drawn.filter(oneBar);
      drawn = drawn.flatMap((c) => {
        if (!oneBar(c)) return [c];
        // One year of entries, by year, is one bar: said in words below, never the chart before it again (18 December 2026 sweep).
        if (c.by === "item" || c.by === "year") return [];
        const again = chartsFor(`${c.asked ?? askedNow} by item`, null, null).filter((x) => !oneBar(x));
        return again;
      });
      if (drawn.length === 0 && singles.length > 0) {
        setDraft("");
        say({ kind: "you", text: note });
        const read = singles.map((c) => `${c.title}: ${withPeso(chartReading(c))}`).join(" ");
        say({ kind: "assistant", text: `${read} One row is not worth a chart, so it is said here.`, from: "this device" });
        log(aiEvent("answered", "insights", { text: `One row, said instead of drawn: ${read} Asked: ${note}`, model: "this device" }));
        return;
      }
      // Asked again, the same charts are not drawn twice: said where they are (`drawnAlready`).
      if (drawn.length > 0 && drawn.every(drawnAlready)) {
        setDraft("");
        say({ kind: "you", text: note });
        say({ kind: "assistant", text: alreadyDrawnWords(drawn), from: "this device" });
        log(aiEvent("answered", "insights", { text: `Already drawn: ${drawn.map((c) => c.title).join(", ")}. Asked: ${note}`, model: "this device" }));
        return;
      }
      drawn = drawn.filter((c) => !drawnAlready(c));
      /*
       * A window carried over from the chart before, with nothing in it, or a
       * budget chart of years with no budget ("Budget vs spending" after
       * "2022"), is widened to this month and then this year, and says so.
       * A window the message named itself is drawn as named.
       */
      let widened = "";
      const noBudget = measureOf(hint) === "budget" && drawn.length > 0 && !drawn.some((c) => c.rows.some((r) => (r.previous ?? 0) > 0));
      if (!namesPeriod && askedNow !== ruled && (drawn.length === 0 || noBudget)) {
        for (const window of noBudget ? ["this year"] : ["this month", "this year"]) {
          const wider = chartsFor(`${ruled} ${window}`, hint, null);
          if (wider.length > 0 && (!noBudget || wider.some((c) => c.rows.some((r) => (r.previous ?? 0) > 0)))) {
            // Never "Nothing in November 2026, so this is this month": the same window is not a wider one.
            const wasNamed = shown?.title.split(", ").pop() ?? "that period";
            const sameWindow = windowOf(wasNamed, asOf).from === windowOf(window, asOf).from && windowOf(wasNamed, asOf).to === windowOf(window, asOf).to;
            widened = sameWindow
              ? ""
              : noBudget
                ? `No budget was set in ${wasNamed}, so this is ${window}.`
                : `Nothing in ${wasNamed} to draw, so this is ${window}.`;
            drawn = wider;
            break;
          }
        }
      }
      setDraft("");
      say({ kind: "you", text: note });
      if (widened || overYear) say({ kind: "assistant", text: widened || overYear, from: "this device" });
      for (const chart of drawn) drawChart(chart);

      const measure = measureOf(hint);
      const both = !measure && wantsBothDirections(inWords(asked, hint));
      if (drawn.length === 0 || (both && drawn.length === 1 && chartDirection(drawn[0] as Chart) === "spending")) {
        say({
          kind: "assistant",
          text:
            drawn.length > 0
              ? "There is no income in that period to draw beside it."
              : measure === "budget"
                ? "There is no spending or budget in that period to draw. Name a month that has started, or the year."
                : measure === "balance"
                  ? "No entry moves that account in that period. Try a wider window, or name the account the way Settings does."
                  : measure === "owed"
                    ? "Nothing has been borrowed on that line yet, so there is nothing owed to draw."
                    : measure === "forecast" || measure === "allocation" || measure === "safe"
                      ? emptyChartWords(asked)
                      : chartTopic(asked, transactions)
                      ? `Nothing in your entries mentions ${chartTopic(asked, transactions).replace(/^./, (c) => c.toUpperCase())}. Say it the way the entry's description does, or name the item instead.`
                      : (() => {
                          // Which days were looked at, so "this week" on a Monday is not a mystery (9 November 2026 sweep).
                          const w = windowOf(asked, asOf);
                          const about = chartAbout(asked, transactions);
                          if (about) return `No entry in ${w.name} mentions "${about}", so there is nothing to draw. Name the kind instead, like Travel or Food, or say it the way the entry's description does.`;
                          return `Nothing was ${/\b(?:income|revenue|earn|received)/i.test(asked) ? "received" : "spent"} in the days asked about (${w.name}), so there is nothing to draw. Try a wider window, like "last 7 days", a month, or the year.`;
                        })(),
          from: "this device",
        });
        log(aiEvent("answered", "add", { text: `No chart drawn: nothing in that period. Asked: ${note}` }));
      }

      /*
       * The chart, and the question as well when the message asks one:
       * "How much did I spend on my trip to Abra? show me a chart" wants the
       * figure said, not only drawn. The model answers from the chart's own
       * figures, so the two agree.
       */
      const asksMore = /\b(?:how much|how many|how is|how does|how did|why|explain|tell me|which|what (?:did|was|is|are|were|caused)|did i|am i|is it|was it|will|list|magkano|bakit|ilan)\b/i.test(note) || (sentences.length >= 2 && /\?/.test(note));
      if (drawn.length > 0 && asksMore && !ai.disabled) {
        setBusy(true);
        try {
          // The other sentences' questions, each worked out here too, so the answer has the app's figures for every part (`partsWorked`).
          const others = sentences.length >= 2 ? partsWorked(sentences.filter((x) => !asksChartIn(x))) : "";
          const words = [chartsWorked(drawn, chartAsText), others].filter(Boolean).join("\n\n");
          await askQuestion(note, false, { text: words, fallback: [drawn.map(chartReading).filter(Boolean).join(" "), others].filter(Boolean).join("\n\n") });
        } finally {
          setBusy(false);
        }
      }
      return;
    }

    /**
     * "delete the data I created yesterday about the groceries".
     *
     * Finds and shows; it never bins anything by itself. A sentence that
     * matches three rows must not pick one, so the rows come back as a list
     * with a button beside each, and a sentence that matches nothing says so
     * rather than offering the ledger sorted arbitrarily.
     */
    /*
     * A correction the card on screen can take is about that card, even when
     * the router calls it an edit of saved rows: the card is what is being
     * looked at. A saved row is meant when one is named.
     */
    const shownCard = openCard();
    // A whole new entry is not a correction to the card above it (`startsNewEntry`).
    const fresh = shownCard !== null && files.length === 0 && !as ? readEntry(note, transactions, reference, asOf) : null;
    const saysNewEntry =
      fresh !== null &&
      (startsNewEntry(note, fresh) ||
        // The router read a new entry ("lunch 150 gcash"), with its own figure, not worded as a correction.
        (routed?.intent === "entry" && /\d/.test(note) && note.trim().split(/\s+/).length >= 3 && !WORDED_AS_CORRECTION.test(note)));
    const cardTakesIt =
      !saysNewEntry &&
      shownCard !== null &&
      files.length === 0 &&
      !as &&
      /*
       * A sentence about deleting or restoring is never an amendment.
       *
       * Live, 20 September 2026: "restore the snack from may 7" was taken as
       * a correction to the card on screen, and "may 7" set its amount to
       * PHP 7.00. The restore was never answered, the card quietly changed,
       * and the only sign of either was a line reading "Amount changed."
       *
       * `amend` reads figures, and it will find one in almost any sentence.
       * What decides this is the verb: a message carrying a delete or restore
       * verb is about a saved row, whatever figures happen to be in it.
       */
      localRecall === null &&
      !/#\s*\d|\b(entry|entries|record|records|saved|yesterday)\b/i.test(note) &&
      amend(shownCard.turn.proposal.draft, note, reference, asOf) !== null;
    /*
     * The router's guess at a delete, a restore or an edit is not taken for a
     * question, a dispute of the last answer, or arithmetic: "Like remove debt
     * in the equation only real revenue" and "Can you help me change?" were
     * answered "No entry matches that" (owner, 19 November 2026).
     */
    const saysRecall =
      !cardTakesIt && !asksRatherThanTells(ruled) && !challengesAnswer(ruled) && !talksArithmetic(ruled) && (routed?.intent === "delete" || routed?.intent === "restore" || routed?.intent === "editEntry");
    const recall =
      files.length > 0 || as
        ? null
        : localEdit && !cardTakesIt
          ? localEdit
          : saysRecall
          ? {
              action: (routed?.intent === "restore"
                ? "restore"
                : routed?.intent === "editEntry"
                  ? "edit"
                  : "bin") as RecallAction | "edit",
              phrase: routed?.target || note,
            }
          : routed === null
            ? localRecall
            : /**
               * The local reading wins unless the sentence is an entry.
               *
               * "I paid 500 for food from gcash" carries no delete verb and
               * never reaches here. "cancel my netflix" carries one and does,
               * which is why an entry outranks it: a sentence that reads as a
               * complete row is a row.
               */
              localRecall && !readEntry(note, transactions, reference, asOf).worthOffering
              ? localRecall
              : null;

    if (recall) {
      const pool = recall.action === "restore" ? deleted : transactions;

      /**
       * A whole set named at once: "delete all data entered by ai".
       *
       * Asked three times in three minutes and answered "no entry matches
       * that" each time, because the finder below is built to pick one row
       * out of many and this names all of them. `entrySource` is written on
       * every row when it is saved, so the answer is already in the data.
       *
       * Offered, never done. It is the largest delete in the app and it
       * still goes through the same buttons as every other one: the rows are
       * listed with what they add up to, and nothing moves until it is
       * pressed.
       */
      const sweep = recall.action === "bin" ? detectSweep(recall.phrase) : null;
      if (sweep) {
        const found = sweepRows(sweep, pool);
        setDraft("");
        say({ kind: "you", text: note });

        if (found.length === 0) {
          say({
            kind: "assistant",
            text: "Nothing in the ledger is marked as entered by me, so there is nothing to remove. Rows saved before I existed carry no source, and I leave those alone.",
            from: "this device",
          });
          return;
        }

        say({
          kind: "assistant",
          text: `${found.length} ${found.length === 1 ? "row is" : "rows are"} marked ${
            sweep.label
          }, totalling ${formatMoney(found.reduce((sum, r) => sum + r.total, 0))}. They are listed below. Nothing moves until you press the button, and everything goes to the bin, where it can be restored.`,
          from: "this device",
        });
        say({
          kind: "found",
          action: "bin",
          candidates: found.map((row) => ({ row, score: 100, why: [sweep.label] })),
          done: [],
          sweep: true,
        });
        return;
      }

      /**
       * "the last one" means the most recent, not a word to search for.
       *
       * "Delete that last" came back with "No entry matches that", because
       * "last" was stripped as a filler word and the search was left with
       * nothing to look for. It is not filler: it is the whole instruction.
       */
      /**
       * "latest" anywhere in the phrase, not only as the whole of it.
       *
       * "delete my latest spending thats wrong" came back with five rows
       * from August, matched on the word "spending". The phrase was not
       * exactly "latest", so recency was never used, and "spending" is the
       * name of a flow rather than a description of a row: every spending row
       * in the ledger answers to it.
       */
      /**
       * Tested against what was typed, not against what survived stripping.
       *
       * `recall.phrase` is the message with the instruction words taken out,
       * and "last" is one of those words. So the phrase could never contain
       * it and this could never fire, however it was written: "delete that
       * last" and "undelete the last one" strip to nothing at all and both
       * came back with "no entry matches that". The instruction lives in the
       * original message, so that is what is read.
       */
      const wantsLatest =
        /\b(last|latest|most recent|newest|recent|huli)\b/i.test(note);

      /*
       * "Restore it", about the row this conversation just binned.
       *
       * Before anything is searched for, because there is nothing to search
       * for: the words are "it" or "that", and what they point at is the
       * thing that happened a moment ago in this same thread.
       */
      const justBinned =
        recall.action === "restore" && binnedHere.current.length > 0 && !wantsLatest
          ? deleted.filter((row) => binnedHere.current.includes(row.id))
          : [];
      /*
       * Read on the device as well: the model may hand back the whole
       * sentence as its target ("put it back"), which is nothing but
       * instruction words once they are taken out.
       */
      const bare = (detectRecall(note)?.phrase ?? recall.phrase).trim();
      const pointsAtWhatHappened = justBinned.length > 0 && (recall.phrase.trim().length <= 3 || bare.length <= 3);

      const candidates = pointsAtWhatHappened
        ? justBinned.slice(0, 1).map((row) => ({ row, score: 100, why: ["the one you just binned"] }))
        : wantsLatest
        ? [...pool]
            .sort((a, b) => b.recordNumber - a.recordNumber)
            .slice(0, 1)
            .map((row) => ({ row, score: 100, why: ["the most recent one"] }))
        : findRows(recall.phrase, pool, asOf).filter((c, _, all) => {
            /*
             * A borrowing's fees, or a payment's interest, listed beside it is
             * one entry: binning or restoring either moves both. "delete
             * #(a number)" listed a borrowing and its fees as two,
             * each with its own button (29 November 2026).
             */
            const parent = parentOf(c.row, pool);
            return !parent || !all.some((o) => o.row.id === parent.id);
          });

      setDraft("");
      say({ kind: "you", text: note });

      if (candidates.length === 0) {
        say({
          kind: "assistant",
          text:
            recall.action === "restore"
              ? `Nothing in the bin matches that. There ${deleted.length === 1 ? "is 1 entry" : `are ${deleted.length} entries`} in it.`
              : /^\s*(?:delete|remove|bin|erase|clear|wipe)\s+(?:out\s+)?(?:everything|all(?:\s+(?:of\s+)?(?:it|them|my\s+entries|the\s+entries|entries|my\s+data|data))?|the\s+(?:whole|entire)\s+(?:ledger|database)|my\s+(?:whole|entire)\s+(?:ledger|database)|lahat)\s*[.!]*\s*$/i.test(note)
              ? // "Delete everything" (21 December 2026 sweep) was told no entry matches: it names no entry, by design.
                "I do not bin everything at once: each entry goes to the Bin on its own card, so nothing leaves by one tap. Name what to delete, as in \"all food entries this month\", and every match is listed to check first."
              : "No entry matches that. Naming the day, the item or the amount is usually enough, or give the record number.",
          from: "this device",
        });
        /**
         * Recorded, because looking and finding nothing is an answer.
         *
         * Coderview lists a message with no card and no answer under "Said,
         * and nothing happened", which is meant to be the list of real
         * failures. Every correct refusal landed in it, because this reply
         * was never logged, and the list filled with searches that had worked
         * exactly as intended. Deliberately finding nothing is not the same
         * as doing nothing.
         */
        log(
          aiEvent("answered", "add", {
            text: `Searched and found nothing for "${recall.phrase}".`,
            model: "this device",
          }),
        );
        return;
      }

      log(
        aiEvent("answered", "add", {
          text: `Found ${candidates.length} row${candidates.length === 1 ? "" : "s"} to ${recall.action === "restore" ? "restore" : recall.action === "edit" ? "edit" : "bin"}.`,
          model: "this device",
        }),
      );
      say({ kind: "found", action: recall.action, candidates, done: [] });
      return;
    }

    /**
     * A correction to the card already showing.
     *
     * "make it 300" was being read as a new question and answered with a
     * summary of the month. There is a card on screen with an amount on it,
     * and that is what "it" refers to.
     *
     * Only for a message that is not itself an entry. "I paid my debt
     * yesterday 2950 using maya" mentions a wallet, and without this guard it
     * silently changed the wallet on an unrelated card instead of being read
     * as the new entry it is. A correction is "gcash", "food", "make it 300":
     * no verb, nothing that happened, which is exactly what `detectIntent`
     * already calls a question.
     */
    if (files.length === 0 && !as && !saysNewEntry && detectIntent(note) === "ask") {
      /**
       * "edit them 2026 and make also I use maya to all".
       *
       * A screenshot of a statement makes one card per line, all from the
       * same account and often all needing the same year, and both of the
       * sentences above say so plainly. Each changed exactly one card: the
       * record holds a single correction for that whole session, against
       * eleven cards on screen.
       *
       * The amendment is worked out per card rather than copied, because
       * "2026" means a different date on each one: the year changes and the
       * day does not. A card the sentence does not apply to is left alone,
       * so a wallet correction never touches a card that already has one.
       */
      const everyCard = turns.flatMap((t, index) =>
        isOffer(t) && t.state === "open" ? [{ index, turn: t }] : [],
      );
      if (everyCard.length > 1 && addressesEveryCard(note)) {
        const changed = everyCard.flatMap((c) => {
          const change = amend(c.turn.proposal.draft, note, reference, asOf);
          return change ? [{ ...c, change }] : [];
        });

        if (changed.length > 0) {
          setDraft("");
          const touched = new Set(changed.map((c) => c.index));
          /*
           * Written, so a refresh brings back the card as corrected. "Change
           * all waller to maya only" changed five cards on screen and none in
           * the record, and the next load showed them without a wallet.
           */
          for (const c of changed) {
            recordCard({
              ...c.turn,
              proposal: { ...c.turn.proposal, draft: c.change.draft, adjustments: [...c.turn.proposal.adjustments, c.change.what] },
            });
          }
          /*
           * Each field that moved, with its own values, as the single card's
           * correction below writes it. "several" with a date and a wallet
           * joined into one string recorded eight changes on 26 September
           * 2026 whose before and after read the same. Wallets and items are
           * learned when the card is saved (`learnFrom`).
           */
          for (const c of changed) {
            const was = c.turn.proposal.draft;
            const now = c.change.draft;
            const entry = `${now.date} ${now.flow} ${now.item}`;
            if (was.date !== now.date) log(aiEvent("edited", "add", { field: "date", proposed: was.date, corrected: now.date, entry }));
            if (was.amount !== now.amount) {
              log(aiEvent("edited", "add", { field: "amount", proposed: formatMoney(was.amount ?? 0), corrected: formatMoney(now.amount ?? 0), entry }));
            }
          }
          setTurns((prev) => [
            ...prev.filter((_, i) => !touched.has(i)),
            { kind: "you", text: note },
            {
              kind: "assistant",
              text: `Changed on all ${changed.length}: ${changed[0]?.change.what ?? ""}`,
              from: "this device",
              ephemeral: true,
            },
            // The same cards, corrected. They keep their ids, so the record
            // shows one card that changed rather than a second card.
            ...changed.map((c) => ({
              kind: "proposal" as const,
              proposal: {
                ...c.turn.proposal,
                draft: c.change.draft,
                adjustments: [...c.turn.proposal.adjustments, c.change.what],
              },
              state: "open" as const,
              cardId: c.turn.cardId,
            })),
          ]);
          return;
        }
      }

      /*
       * The newest card first, then the ones above it.
       *
       * "Fix the entry its not subscription" on 26 September 2026 had two
       * cards open: the purchase, filed as a subscription, and the refund
       * under it. Only the newest was tried, a refund cannot stop being a
       * subscription, and nothing happened. A correction goes to the newest
       * card it can apply to, so "make it 300" still means the one in front
       * of you and a correction only one card fits finds that card.
       */
      const card = (() => {
        const open = turns.flatMap((t, index) => (isOffer(t) && t.state === "open" ? [{ index, turn: t }] : [])).reverse();
        for (const c of open) {
          const found = amend(c.turn.proposal.draft, note, reference, asOf);
          if (found) return { ...c, change: found };
        }
        return null;
      })();
      if (card) {
        const change = card.change;
        setDraft("");
        // Written, like the cards above, so the correction survives a refresh.
        recordCard({
          ...card.turn,
          proposal: afterFigureChange(card.turn.proposal, { ...card.turn.proposal, draft: change.draft, adjustments: [...card.turn.proposal.adjustments, change.what] }),
        });
        /**
         * The old card goes, and the corrected one arrives at the bottom.
         *
         * Changing the card in place worked and looked like nothing had
         * happened: the card sits above the message that changed it, so
         * the one field that moved was off screen. Leaving a collapsed
         * stub behind was not much better, because two versions of one
         * entry on screen is one more than there are. So the order reads
         * as the conversation did:
         *
         *   what you said, then the entry as it now stands.
         */
        /**
         * The training signal.
         *
         * What was proposed and what it became, as a pair. Read back by
         * `correctionsFrom`, so telling it once that a word means Food is
         * enough: it does not ask a second time. This is the whole of what
         * "learning" means here, and it is a table of your own corrections
         * in your own database.
         */
        const was = card.turn.proposal.draft;
        const now = change.draft;

        /**
         * Learned under the words that produced the card, not the value it
         * guessed.
         *
         * Keying on the guess taught "gas is Food" after one correction,
         * and applying that would have turned every future Gas entry into
         * Food. What the correction actually says is that the sentence
         * meant Food, so the sentence is the key, and a phrase that is
         * itself one of the owner's item names is never learned from.
         */
        // The item and the wallets are learned when the card is saved (`learnFrom`), so only a saved correction teaches.
        if (was.amount !== now.amount || was.date !== now.date) {
          log(
            aiEvent("edited", "add", {
              field: was.amount !== now.amount ? "amount" : "date",
              proposed: was.amount !== now.amount ? formatMoney(was.amount ?? 0) : was.date,
              corrected: was.amount !== now.amount ? formatMoney(now.amount ?? 0) : now.date,
            }),
          );
        }

        // Its copies, changed the same way and folded after it (`twinsOf`).
        const twins = twinsOf(card.index, was).map((t) => carryTo(t, was, now, change.what));
        const gone = new Set(twins.map((t) => t.cardId));
        setTurns((prev) => [
          ...prev.filter((t, i) => i !== card.index && !(isOffer(t) && gone.has(t.cardId))),
          { kind: "you", text: note },
          {
            kind: "proposal",
            proposal: afterFigureChange(card.turn.proposal, {
              ...card.turn.proposal,
              draft: change.draft,
              adjustments: [...card.turn.proposal.adjustments, change.what],
            }),
            state: "open",
            // The same card, corrected, so it keeps its id.
            cardId: card.turn.cardId,
          },
          ...twins,
        ]);
        return;
      }
    }
    if (files.length > 0) setPending(null);

    /**
     * Try reading it as an entry unless it is plainly a question.
     *
     * `detectIntent` decides from the words alone, so it called "I gas today
     * usual ammount cash" a question: no verb in it. The reader has the
     * ledger and recognises Gas and Cash at once, and running it costs
     * nothing, so anything that is not phrased as a question gets offered to
     * it first and falls through to the conversation if it finds nothing.
     */
    /**
     * Entry or question, decided by the model when there is one.
     *
     * `chat` and `question` both mean answer it in words; everything else
     * that reaches this line is something to record. The local rules only
     * decide when no model could be reached.
     */
    /**
     * An entry the model called a question is still an entry.
     *
     * "I withdraw also 5000 and the fee is 18 maya to cash" at 09:36:57
     * produced no card. Nor did "maya to cash" ten seconds later, nor "I
     * withdraw" eight seconds after that. What came back at 09:38:17 was a
     * paragraph about a different withdrawal from two weeks earlier. Three
     * attempts, twenty seconds, no entry.
     *
     * That sentence is money that moved, said in the past tense, with an
     * amount and both wallets in it. `worthOffering` is the conservative
     * test for exactly that, and it is not satisfied by a question: it wants
     * a flow verb and a figure, and `isQuestion` vetoes it besides.
     *
     * So the model's `question` is overruled here in the same narrow way as
     * the chart and delete overrides above: only when it chose prose, and
     * only when a strict local rule disagrees. Being shown a card that can
     * be discarded is a smaller failure than being told about the wrong
     * withdrawal three times.
     */
    /*
     * And with no model at all, the same. "6 pesos unknown spending cash" has
     * no verb, so the word rules called it a question, and the question path
     * had nothing to answer with but "The AI model is not working" (28
     * September 2026, with the model unreachable). The entry reader can read
     * it on its own, so it gets the sentence.
     */
    /*
     * "I said 250 not 450", with no card on screen for it to correct, puts
     * right what the last answer understood: the conversation goes on, and
     * no row is read from it (4 October 2026, a PHP 250.00 card "said not").
     */
    const correctsAnswer = files.length === 0 && !as && !pending && shownCard === null && correctsWhatWasSaid(ruled);
    const readsAsEntry =
      (modelGaveUp || routed === null) &&
      files.length === 0 &&
      !as &&
      !isQuestion(note) &&
      !correctsAnswer &&
      ((() => {
        const r = readEntry(note, transactions, reference, asOf);
        /*
         * Or a debt movement whose effect the words leave no doubt about, with
         * its figure: "maya waived the 50 late fee", "took a 5000 loan from
         * the bank", "forget the 100 mom owes me". Each went to the model and,
         * with none, ended "The AI model is not working" (21 December 2026
         * sweep). The debt card still asks for the line when none was named.
         */
        // Or asked for as the Debt screen's buttons ask, with no figure yet: "record borrowing", "add a charge on maya credit". The card asks how much.
        const asked = /^\s*(?:please\s+|pls\s+|can\s+you\s+)?(?:record|add|log|enter|note|make)\b/i.test(note);
        return r.worthOffering || (r.readsAsDebt && r.draft.debtEffect !== undefined && ((r.draft.amount ?? 0) > 0 || asked));
      })() ||
        /*
         * A list, one entry a line, none with a verb: "coffee 85 cash /
         * jeepney 13 cash / bread 40 cash". Each line reads on its own, as
         * one line does, but the three together read as nothing, and with no
         * model it ended "The AI model is not working" (21 December 2026
         * sweep). Every line has a figure and asks nothing, and half of
         * them at least read as an entry by themselves.
         */
        (() => {
          const lines = note.split(String.fromCharCode(10)).map((l) => l.trim()).filter(Boolean);
          const read = lines.map((l) => readEntry(l, transactions, reference, asOf));
          return lines.length > 1 && lines.length <= 30 && lines.every((l) => /\d/.test(l) && !isQuestion(l)) && read.filter((r) => r.worthOffering).length * 2 >= lines.length;
        })());

    /*
     * "remember that my allowance is 8000 a month" is said to the assistant,
     * not money moving: it became an income card (28 September 2026). The
     * model acknowledges it, and `keepInMind` carries it from then on.
     */
    const tellsToRemember = /^\s*(?:please\s+|pls\s+|ok(?:ay)?\s+)?(?:remember|tandaan|keep in mind|note that|take note|fyi|for your info(?:rmation)?)\b/i.test(ruled);
    const job =
      as ??
      (files.length > 0
        ? "log"
        : tellsToRemember || correctsAnswer
          ? "ask"
          : /**
           * Advice outranks a sentence that also reads as an entry.
           *
           * "should I go to mcdonalds today spend 30k?" has a verb, a figure
           * and something bought, so it reads as a PHP 30,000 entry, and this
           * check used to come first. Nobody asks "should I" about money that
           * has already moved. The scoreboard in `domain/eval` found three of
           * these, the same class of fault that once filed a question about
           * tuition as two PHP 20,000 rows.
           */
          readsAsEntry && !isAdvice(note)
          ? "log"
          : /**
             * ── A question is never filed, whatever the router says ───────
             *
             * "I have 20000 saved and tuition is 18000 next month, what
             * should I do" became two ledger entries, Spending School PHP
             * 20,000.00 and Spending Parking PHP 20,000.00. Neither happened.
             * It is a question about a decision, and being asked for advice
             * is a feature rather than a thing to file.
             *
             * The router is a model and it answered "entry", and its answer
             * won outright: `isQuestion` sat in the branch below and was
             * never reached, because that branch only runs when the router
             * could not be reached at all.
             *
             * So a plain question is decided here, above the router. It is
             * narrow on purpose: the local reader has already been asked and
             * did not see an entry, which is what `readsAsEntry` above means.
             * A sentence that reads as both, "I paid 500 for food, which
             * wallet should I use", is an entry and never reaches this line.
             */
            isQuestion(note)
            ? "ask"
            : routed
              ? routed.intent === "question" || routed.intent === "chat" || routed.intent === "budget"
                ? "ask"
                : "log"
              : detectIntent(note));

    setDraft("");
    setBusy(true);
    try {
      if (job === "ask") {
        // A greeting, a thanks or a sum asked: answered here, before the model or its summary (`smallTalk.ts`).
        const small = files.length === 0 && !as ? readSmallTalk(note) : null;
        if (small) {
          say({ kind: "you", text: note });
          const reply = smallTalkAnswer(small, (settings.owner?.callMe || settings.owner?.name || "").trim().split(/\s+/)[0] ?? "");
          say({ kind: "assistant", text: reply, from: "this device" });
          log(aiEvent("answered", "dashboard", { text: reply, model: "this device" }));
          return;
        }
        /*
         * Two periods set against each other, asked in words: both, the same
         * days of each, worked out here (`comparisonWorked`). The router names
         * the periods however the question is put; the device's own reading
         * is the fallback.
         */
        const [laterSaid, earlierSaid] = routed?.compare ?? [];
        /*
         * A long message: the comparison from the sentence that makes it, the
         * other sentences' questions worked out as well, and the charts each
         * sentence asks for (`sentenceCharts`, `partsWorked`). Read whole,
         * "list every bill" in its fourth sentence filtered the first one's
         * comparison down to one bill (10 November 2026).
         */
        const parts = sentencesOf(ruled);
        const long = parts.length >= 2;
        const comparing = long ? (parts.find((x) => comparedPeriods(x, asOf) !== null) ?? null) : ruled;
        const pair = (laterSaid && earlierSaid ? periodsSaid(laterSaid, earlierSaid, asOf) : null) ?? (comparing ? comparedPeriods(comparing, asOf) : null);
        const others = long ? partsWorked(parts.filter((x) => x !== comparing && !asksChartIn(x))) : "";
        const compared = [pair ? comparisonWorked(comparing ?? ruled, transactions, pair) : "", others].filter(Boolean).join("\n\n");
        if (pair || aboutMoney(ruled)) drawnNext.current = { question: ruled, at: Date.now() };
        /*
         * A plan said by the week or the day ("250 per week ... would that
         * work?"), and a correction of one ("I said 250 not 450"): the app's
         * own arithmetic against what is left of the spending budget, so the
         * model chooses the reading and works out nothing (`planRate.ts`).
         */
        const saidBefore = [...turns].reverse().filter((t): t is Said => t.kind === "you").slice(0, 3).map((t) => t.text);
        const plan = compared
          ? ""
          : planWorked(ruled, {
              transactions,
              budgets,
              asOf,
              safe: monthBrief({ transactions: reportRows, reference, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf }).safe,
              ...(correctsAnswer || saidBefore.length > 0 ? { before: correctsAnswer ? saidBefore : [] } : {}),
            });
        await askQuestion(
          note,
          true,
          compared
            ? { text: `${pair ? "Two periods side by side, worked out by the app from the ledger" : "Worked out by the app from the ledger"}, for every part of the message. Answer each part, in the order asked, with these figures:\n${compared}`, fallback: compared }
            : plan
              ? {
                  text: correctsAnswer ? `They are correcting a figure your last answer took. Answer again with the figure they say.\n${plan}` : plan,
                  // With no model, the app's own lines, without the one addressed to the model.
                  fallback: plan.split("\n").slice(1).join(" "),
                }
              : correctsAnswer
                ? { text: "They are correcting what your last answer took them to mean. Answer the same question again with what they say now, and never treat it as a new entry." }
                : null,
          long && sentenceCharts(ruled).length > 0 ? sentenceCharts(ruled) : besideFor(comparing ?? ruled, pair),
        );
        offerPicture();

        /*
         * A message can be both, and the entries in it must not be lost.
         *
         * Live, 20 September 2026: thirty purchases in Taglish and then
         * "pakisagot din: magkano lahat ng ginastos ko". It ends in a
         * question, so it was answered, and the thirty entries were dropped
         * without a word. A question mark at the end is not a reason to throw
         * away what someone typed.
         *
         * Offered rather than read straight away: an answer and a screenful
         * of cards at once is its own kind of mess, and the offer costs one
         * word. `wantsThoseEntries` takes it from there.
         */
        const alsoEntries = entriesInside(note);
        if (alsoEntries >= 2) {
          entriesLeftBehind.current = note;
          say({
            kind: "assistant",
            ephemeral: true,
            text: `That message has ${alsoEntries} entries in it as well. Say "add them" and I will read them out; nothing is saved until you press the button on each card.`,
            from: "this device",
          });
        }
        return;
      }

      /**
       * This device first.
       *
       * `readEntry` reads the sentence against the owner's own ledger, which
       * is instant, free, works with the model off or rate limited, and is
       * better than a free model at this particular job because it is reading
       * data rather than guessing at English. The model is called only when
       * this finds too little, which is mostly photos.
       */
      /**
       * Several lines, several entries.
       *
       * Shift plus Enter makes a message like:
       *
       *   I pay 100
       *   I paid gas 200
       *
       * Each line is its own row. Only when every line reads as one: a single
       * line that happens to wrap, or a question with a line break in it,
       * stays one message and goes down the ordinary path.
       */
      /**
       * Line breaks, and the words that do the same job in a paragraph.
       *
       * "Transfer 1000 to my firend maya payment for things I bought and also
       * add spending treat food 1000 paid gcash and also I paid my spotify
       * and globe at home for next month" is four things, typed as one line,
       * and it made one row. Splitting only ever looked at line breaks.
       *
       * Splitting liberally is safe because of the test below: a piece is
       * kept only when it reads as an entry on its own, so "I paid 250 for
       * gas and food" splits, fails, and goes back to being one message. The
       * cost of a wrong split is a discarded guess, not a wrong row.
       */
      if (files.length === 0) {
        const local = readEntry(note, transactions, reference, asOf);

        /**
         * Borrowing and repaying go to the form, always.
         *
         * A debt row needs the credit line and whether it is a draw, a
         * repayment, interest or a write-off. Neither is in a sentence, and
         * reading either wrong misfiles borrowing as income, which is the
         * mistake this whole app was built to stop.
         */
        /**
         * Only when the whole sentence is the debt movement.
         *
         * "I acquire a debt at maya credit 5000 to be paid soon, I received
         * that in maya, then I transferred 2000 of it to gcash with 15 fee"
         * contains the word debt, so this gate matched, showed one debt card
         * and returned. The transfer at the end was dropped without a word.
         * The owner hit it five times across three sessions.
         *
         * A sentence that splits into two usable parts is not one movement,
         * whatever words it contains, so it goes to the splitter below and
         * each part gets what it needs: a debt card for the borrowing, an
         * ordinary card for the transfer.
         */
        const parts = readParts(entriesIn(note), transactions, reference, asOf);
        const severalParts =
          parts.length > 1 &&
          parts.filter((r) => r.readsAsDebt || r.worthOffering).length > 1;

        /**
         * A question about borrowing is a question, not a borrowing.
         *
         * "if I loan 1 billion for treat is it good??" contains "loan", so
         * this gate matched and put a debt card on screen asking which credit
         * line a hypothetical billion pesos belongs to. Nobody borrowed
         * anything. They asked whether they should, which is advice, which is
         * the thing the assistant is meant to be good at.
         *
         * Checked here as well as in the routing below, because this gate
         * runs first and returns: by the time the router's answer is looked
         * at, the card is already up.
         */
        /*
         * Part someone else's money and part the owner's, in one transfer, is
         * two entries: the model is taught to split it (ai.ts), and this card
         * would have filed the lot as theirs. See `splitsWhose`.
         */
        /*
         * "Like remove debt in the equation only real revenue" and "That's
         * not the real revenue, thats a revenue with debt" (owner, 24
         * November 2026) name debt while asking about a figure: each opened
         * an empty Debt card. Sums, disputes and requests are questions.
         */
        const aboutAFigure = talksArithmetic(ruled) || challengesAnswer(ruled) || (asksRatherThanTells(ruled) && !/\d/.test(ruled));
        if (local.readsAsDebt && !severalParts && !isQuestion(note) && !splitsWhose(note) && !essay && !aboutAFigure) {
          say({ kind: "you", text: note });
          /**
           * Finished here, not by being sent to the form.
           *
           * The two things missing are the credit line and the effect, and
           * neither is in a sentence: reading either wrong misfiles borrowing
           * as income. They are the one part of an entry that has to be
           * chosen rather than inferred, so they are offered as buttons and
           * the rest of the row is already filled in.
           */
          // A payment of what the line owes, filled in as what was borrowed plus its interest and fees.
          const card = debtCard(asAmountAndFees(local.draft, transactions), note);
          /*
           * The same money, said again as a debt movement: the open card or
           * the question about it is set aside, never left beside this one
           * to be added twice. "spent 1075.52 from maya", then "The 1075.52
           * is the pay of my credit", left "What was it for?" open beside the
           * Maya Credit card (3 November 2026, from the owner's chat).
           */
          const same = card.turn.draft.amount;
          const setAside: string[] = [];
          if (same && pending && pending.draft.amount === same && pending.draft.flow !== "Debt") {
            setPending(null);
            setAside.push("the question about it");
          }
          if (same) {
            turns.forEach((t, i) => {
              if (isOffer(t) && t.state === "open" && t.proposal.draft.amount === same && t.proposal.draft.flow !== "Debt") {
                settle(i, "discarded");
                setAside.push(`the ${t.proposal.draft.flow.toLowerCase()} card`);
              }
            });
          }
          const asideWords = setAside.length > 0 ? ` The ${formatMoney(same ?? 0)} you said before is this one, so ${setAside.join(" and ")} is set aside: nothing is added twice.` : "";
          const intro = debtCardIntro(
            card.turn.draft,
            local.interestUnstated ?? false,
            debts,
            local.passThrough,
            card.turn.draft.debtId ? owedParts(transactions, card.turn.draft.debtId, asOf) : undefined,
            card.turn.draft.debtId ? outstandingOf(transactions, card.turn.draft.debtId) : undefined,
          );
          say({
            kind: "assistant",
            text:
              (card.notes.length > 0
                ? intro.replace(/Check the card, then add it\.$/, `${card.notes.join(" ")} Check the card, then add it.`)
                : intro) + asideWords,
            from: "this device",
            ephemeral: true,
          });
          log(
            aiEvent("proposed", "add", {
              entry: `${local.draft.date} Debt ${formatMoney(local.draft.amount ?? 0)}`,
              text: note,
            }),
          );
          say(card.turn);
          /*
           * Bought with the line: the purchase beside the borrowing, from the
           * wallet the borrowing lands in and on its day, so the two cancel
           * in that wallet and the spending is counted once (owner, 20
           * November 2026: "if i pay using credit add it like paying using
           * credit").
           */
          if (local.boughtWith) {
            /*
             * The wallet the borrowing card lands in: the one the message
             * named, else the line's own wallet, which is what that card
             * fills in. Left blank here, the purchase was filled from the
             * usual wallet for the kind (Cash), so the borrowing landed in
             * one wallet and was spent from another (21 December 2026 sweep).
             */
            const lands =
              card.turn.draft.toWallet || debts.find((d) => d.id === card.turn.draft.debtId)?.wallet || local.boughtWith.fromWallet;
            await offer(
              {
                draft: { ...local.boughtWith, date: card.turn.draft.date, amount: card.turn.draft.amount ?? local.boughtWith.amount, fromWallet: lands },
                confidence: "medium",
                sourceRef: "your message, read on this device",
                adjustments: [`Paid with ${debts.find((d) => d.id === card.turn.draft.debtId)?.name ?? "the credit line"}: the borrowing card above brings the money into ${lands || "the wallet"}, and this spends it there. Add both.`],
                said: note,
              },
              note,
            );
          }
          return;
        }

        /**
         * ── Step 1 of 4: the model reads it, unless it cannot ──────────────
         *
         * The rules used to go first for anything with more than one part in
         * it, and the model was never asked at all. So "I transfer 1000 to
         * cash 15 fee then use that 1000 to pay my food today" was split by
         * pattern rather than read for meaning, and the reply was "you give
         * wrong entry fix this".
         *
         * The order is now the one that was asked for: analyse, then apply
         * what was learned, then ground it in the ledger and Settings, then
         * show the result. The rules are the floor underneath, for a model
         * that is switched off or rate limited, not the first opinion.
         *
         * Debt is the one exception and it is above this line: it never
         * reaches a model, because the credit line and the effect are not in
         * a sentence and reading either wrong turns borrowing into income.
         */
        /**
         * One sentence, one card, even when it was three payments.
         *
         * This shortcut existed so a switched-off model still records an
         * entry, and it returned before the splitter below ever ran. So with
         * the model off, "I paid 500 for food from gcash, then 300 for gas
         * from cash, then 250 for fun from maya" produced a single PHP 500
         * card and the other two payments were dropped in silence: the same
         * class of failure as the debt sentence above, from the same cause,
         * a gate that matched the whole message when the message was several.
         *
         * `severalParts` is already worked out above for the debt gate, so
         * both gates now stand down for the same reason and the splitter gets
         * what it was written for.
         */
        /*
         * And an entry read whole on this device makes its card at once, the
         * model unasked: "I buy food 100" took 25 seconds for the card this
         * reading makes in a millisecond (10 November 2026, `certainEntry`).
         * The card is checked before anything is added, as every card is.
         */
        /*
         * Sent to a friend for cash in hand, said in one message: one
         * withdrawal, worked out here whether or not the model is on. The
         * model read "I send 500 maya + 10 fee to my friend's bank wallet
         * in exchange she gave me 500 in cash" as an income of ₱500.00, and
         * the owner put it right by hand (19 December 2026: "the ai and
         * system dont know what to do"). `payback.ts` joins the halves.
         */
        const swapped = severalParts && !isQuestion(note)
          ? joinedCard(cashedOut(parts.map((r, i) => ({ draft: r.draft, confidence: "high" as const, sourceRef: `part ${i + 1}`, adjustments: r.because })), note, cashWallet(reference.wallets)))
          : undefined;
        if (swapped) {
          say({ kind: "you", text: note });
          await offer({ ...swapped, sourceRef: "your message, read on this device", said: note }, note, false);
          return;
        }
        if ((ai.disabled || certain) && local.worthOffering && !severalParts && !isAdvice(note) && !isWhatIf(note)) {
          say({ kind: "you", text: note });
          await offer(
            {
              draft: local.draft,
              confidence: "high",
              sourceRef: "your message, read on this device",
              said: note,
              adjustments: local.because,
            },
            note,
            false,
            false,
            local.settled,
          );
          return;
        }
      }

      /**
       * Read it as an entry, and answer it as a question if there was no
       * entry in it after all.
       *
       * "I paid Maya 500" and "I paid too much for Maya" are one word apart,
       * and a guess that costs a wrong answer is worse than one that quietly
       * tries the other job.
       */
      const found = await readAttached(note);
      if (found || !note) return;
      if (files.length > 0) {
        if (picturesUnread.current) await offerWordsAlone(note);
        return;
      }

      /**
       * The model could not be reached. Try the rules rather than give up.
       *
       * Only now, and only for a sentence: with no key, or every provider
       * rate limited, a rough reading of "I paid 300 for gas" beats telling
       * someone their entry cannot be recorded because a provider is busy.
       */
      /**
       * The model could not be reached, so the rules take over, and only
       * here. Several parts in one sentence are split by pattern at this
       * point, which the model does for itself when it is available.
       */
      /*
       * The model out of reach, and the message a what-if: no card is read
       * out of it by pattern (owner, 20 December 2026, two spending cards
       * out of "i want a car worth millions ... what will you say?").
       */
      if (files.length === 0 && isWhatIf(note)) {
        const words = "That reads as a what-if, so nothing was added. The model is out of reach to talk it through: ask again in a moment, or give it a price and how often it costs (like \"a 25k phone and 599 a month\") and it is worked out here.";
        say({ kind: "assistant", text: words, from: "this device" });
        log(aiEvent("answered", "add", { text: words, model: "this device" }));
        return;
      }
      const lines = entriesIn(note);

      if (files.length === 0 && lines.length > 1) {
        const { item: said, aside } = totalsIn(note);
        const each = readParts(lines, transactions, reference, asOf).map((r) => fileAsSaid(r, said, aside));

        /**
         * A sentence can be part debt and part not, and it was all or nothing.
         *
         * "I acquire a debt at maya credit 5000 to be paid soon, I received
         * that in maya, then I transferred 2000 of it to gcash with 15 fee"
         * splits into a debt clause, a fragment, and a transfer. The debt
         * clause cannot be offered as an ordinary card, `every` was therefore
         * false, and the whole split was thrown away: the transfer went with
         * it and the owner got one card instead of two. They hit this five
         * times across three sessions.
         *
         * A part is usable when it is a debt movement or reads as an entry.
         * Two usable parts is a real split; one is a sentence that happens to
         * contain the word "then". Fragments in between are skipped and said
         * out loud, rather than taking the rest down with them.
         */
        /*
         * A piece with no figure and no word that money moved is a fragment,
         * and a piece that asks is a question: neither is offered. 5 October
         * 2026, "Thats apply today or this week? A gas can last a week or 4
         * days" came back as a Parking card and a Gas card with no amount.
         */
        const fragment = (i: number): boolean => {
          const line = lines[i] ?? "";
          const r = each[i];
          return isQuestion(line) || (r !== undefined && !r.readsAsDebt && (r.draft.amount ?? 0) <= 0 && !saysItHappened(line));
        };
        each.forEach((r, i) => {
          if (fragment(i)) each[i] = { ...r, worthOffering: false, readsAsDebt: false };
        });
        /*
         * Sent to someone who handed the same amount straight back, read part
         * by part: cash got through them, one transfer, never the sum given
         * away and the payback as income (owner, 2 December 2026;
         * `payback.ts`). The payback's line goes, as its money is in the
         * transfer.
         */
        const joined = cashedOut(
          each.map((r, i) => ({ draft: r.draft, confidence: "high" as const, sourceRef: `part ${i + 1}`, adjustments: r.because })),
          note,
          cashWallet(reference.wallets),
        );
        const through = joinedCard(joined);
        const sentRead = each[joined.sentAt];
        if (through && sentRead && joined.backAt >= 0) {
          each[joined.sentAt] = { ...sentRead, draft: through.draft, readsAsDebt: false, worthOffering: true, because: through.adjustments };
          each.splice(joined.backAt, 1);
          lines.splice(joined.backAt, 1);
        }
        const usable = each.filter((r) => r.readsAsDebt || r.worthOffering);

        if (usable.length > 1) {
          const total = totalWords(readTotals(note), formatMoney);
          if (total) say({ kind: "assistant", ephemeral: true, text: `${usable.length} entries. ${total}`, from: "this device" });
          const skipped = lines.filter((_, i) => {
            const r = each[i];
            return r ? !r.readsAsDebt && !r.worthOffering : true;
          });

          for (const [i, r] of each.entries()) {
            if (r.readsAsDebt) {
              log(
                aiEvent("proposed", "add", {
                  entry: `${r.draft.date} Debt ${formatMoney(r.draft.amount ?? 0)}`,
                  text: lines[i] ?? "",
                }),
              );
              say(debtCard(r.draft, lines[i] ?? "").turn);
              continue;
            }
            if (!r.worthOffering) continue;
            await offer(
              {
                draft: r.draft,
                confidence: "high",
                sourceRef: `part ${i + 1}: ${lines[i] ?? ""}`,
                typed: true,
                said: lines[i] ?? "",
                adjustments: r.because,
              },
              lines[i] ?? "",
              false,
              true,
              r.settled,
            );
          }

          if (skipped.length > 0) {
            say({
              kind: "assistant",
              text: `I could not make an entry out of ${skipped
                .map((line) => `"${line}"`)
                .join(" or ")}. Say it again on its own if it was one.`,
              from: "this device",
              ephemeral: true,
            });
          }
          return;
        }

        if (each.every((r) => r.worthOffering)) {
          // No echo: `readAttached` above already put the message on screen
          // before it tried the model. Saying it again here printed it twice.
          for (const [i, r] of each.entries()) {
            await offer(
              {
                draft: r.draft,
                confidence: "high",
                sourceRef: `line ${i + 1}: ${lines[i] ?? ""}`,
                typed: true,
                said: lines[i] ?? "",
                adjustments: r.because,
              },
              lines[i] ?? "",
              false,
              true,
              r.settled,
            );
          }
          return;
        }
      }


      const offline = readEntry(note, transactions, reference, asOf);
      if (offline.worthOffering) {
        await offer(
          {
            draft: offline.draft,
            confidence: "low",
            sourceRef: "your message, read on this device without the model",
            said: note,
            adjustments: [
              ...offline.because,
              "The model could not be reached, so this was read here. Check it more carefully than usual.",
            ],
          },
          note,
          false,
          false,
          offline.settled,
        );
        return;
      }

      /*
       * "hello", "thanks", a bare "100", "what's 150+80": no summary for any
       * of them (`smallTalk.ts`). Last, so a figure that answers a card's
       * question or a plan's "how much" reaches them first: placed early, an
       * answer of "85000" to "How much will the iPhone 18 Pro Max be?" was
       * met with "PHP 85,000.00 for what?" (27 October 2026).
       */
      const small = files.length === 0 && !as ? readSmallTalk(note) : null;
      if (small) {
        const reply = smallTalkAnswer(small, (settings.owner?.callMe || settings.owner?.name || "").trim().split(/\s+/)[0] ?? "");
        say({ kind: "assistant", text: reply, from: "this device" });
        log(aiEvent("answered", "dashboard", { text: reply, model: "this device" }));
        return;
      }

      await askQuestion(note, false);
    } finally {
      setBusy(false);
    }
  };

  /** The answers to tap under the question an entry is waiting on (`pendingChoices`). */
  const pendingOptions = useMemo(
    () => (pending ? pendingChoices(pending.draft, pending.blank, reference, transactions) : []),
    [pending, reference, transactions],
  );

  /** Cards still waiting on a decision. */
  const open = turns.filter((t): t is Offered => isOffer(t) && t.state === "open" && !t.paper?.teach);
  /*
   * Debt cards are cards too: the bar counted only entry cards, so a Maya
   * Credit borrowing beside two entries was never added by it, and the bar
   * vanished with one entry card and one debt card on screen (owner, 30
   * November 2026: "clicked add above it wouldn't register").
   */
  const openDebts = turns.filter((t): t is DebtChoice => isDebt(t) && t.state === "open");
  const openCount = open.length + openDebts.length;

  /**
   * Have I got this one already.
   *
   * ── The failure this answers ────────────────────────────────────────────
   *
   * The owner uploads a receipt, reads the card, and later uploads the same
   * receipt again. The record has it three times over: one message carrying
   * three byte-identical copies of the same screenshot, another carrying two,
   * every one of them read separately into an identical PHP 1,447.90 card,
   * and nothing anywhere saying they were the same picture. The only thing
   * standing between the ledger and three identical rows was the owner
   * noticing.
   *
   * Two different checks, because there are two ways to end up with the same
   * row twice:
   *
   *   `alreadyInLedger`  it is already saved, from an earlier upload.
   *   `repeatOfCard`     it is not saved yet, but the card above says it too.
   *
   * Neither one blocks anything. A duplicate warning that refused to save
   * would be wrong the first time the owner genuinely bought the same lunch
   * twice, and CLAUDE.md is explicit that an integrity check reports and
   * never corrects. So both of these carry their evidence and leave the
   * decision alone.
   *
   * Recomputed only when the cards or the ledger move, since it is a pass
   * over every transaction per open card.
   */
  const alreadyInLedger = useMemo(() => {
    const found = new Map<number, readonly Duplicate[]>();
    /** Open cards off a picture with no match of their own, for the check below. */
    const unmatched: number[] = [];
    turns.forEach((t, i) => {
      if (!isOffer(t) || t.state !== "open") return;
      const offPicture = readOffPicture(t.proposal);
      const matches = duplicatesOf(t.proposal.draft, transactions, { typed: !offPicture });
      if (matches.length > 0) found.set(i, matches);
      else if (offPicture) unmatched.push(i);
    });
    /*
     * Cards that are one row here together: three load purchases the owner
     * logged as one ₱408.00 row, offered and added again one by one on 2
     * October 2026 (`togetherAsOne`).
     */
    const drafts = unmatched.map((i) => (turns[i] as Offered).proposal.draft);
    for (const [k, match] of togetherAsOne(drafts, transactions)) {
      const at = unmatched[k];
      if (at !== undefined) found.set(at, [match]);
    }
    return found;
  }, [turns, transactions]);

  /**
   * The earlier card a card repeats, as the entry it holds.
   *
   * Its position was the obvious thing to carry, and it was the wrong thing:
   * settled cards stay in the thread, so "the second card" counts one way in
   * the code and another way on screen. The entry itself cannot be
   * miscounted, and it is evidence rather than a reference.
   */
  /**
   * The number each open card would get, counting the ones above it.
   *
   * Three cards in a batch all printed the same figure, and a card that had
   * already saved went on printing whatever was next rather than what it got.
   * Both came from reading `sink.nextRecordNumber` at render time, which is a
   * live value about the future and not a fact about the card.
   */
  const predictedNumber = useMemo(() => {
    const byTurn = new Map<number, number>();
    let ahead = 0;
    turns.forEach((t, i) => {
      if (!isOffer(t) || t.state !== "open") return;
      byTurn.set(i, sink.nextRecordNumber + ahead);
      ahead += 1;
    });
    return byTurn;
  }, [turns, sink.nextRecordNumber]);

  const { repeatOfCard, repeatTwinAt } = useMemo(() => {
    const indexes: number[] = [];
    turns.forEach((t, i) => {
      if (isOffer(t) && t.state === "open") indexes.push(i);
    });
    const drafts = indexes.map((i) => (turns[i] as Offered).proposal.draft);
    const byTurn = new Map<number, Draft>();
    const twinAt = new Map<number, number>();
    for (const [later, earlier] of repeatsWithin(drafts)) {
      const at = indexes[later];
      const twin = drafts[earlier];
      const twinIndex = indexes[earlier];
      if (at !== undefined && twin) byTurn.set(at, twin);
      if (at !== undefined && twinIndex !== undefined) twinAt.set(at, twinIndex);
    }
    return { repeatOfCard: byTurn, repeatTwinAt: twinAt };
  }, [turns]);

  /**
   * Why Add all leaves a card for the owner, or null when it takes it.
   *
   * 27 September 2026: a Maya history of 29 cards was added with one press
   * of Add all, and 13 of them were already in the ledger, 6 were the
   * stitched screenshot repeating itself, and 8 were still waiting on a
   * question. Maya went from PHP 369.96 to minus PHP 3,311.55. Each of those
   * cards said so on its face; Add all did not read it. Now a card already in
   * the ledger, a repeat of a card above it, or a card with a question still
   * open is left for its own buttons. A card with extra zeros never was.
   */
  const heldBack = (t: Offered, i: number): Exclude<Standing, "ready"> | null => {
    // A copy first: whatever else is wrong with it, the answer is the same (skip it or add it anyway).
    if (alreadyInLedger.has(i)) return "ledger";
    if (repeatOfCard.has(i)) return "repeat";
    if (nextQuestion(t.proposal.draft, reference) !== null) return "question";
    const c = sink.check(t.proposal.draft);
    if (!c.ok || c.unusual !== undefined) return "check";
    return null;
  };

  /**
   * Where each open card stands, and its number in the list.
   *
   * 27 September 2026, the owner, of "Add the 2 ready", "Discard the 4
   * copies" and "Discard all 7": "they are so misleading fix it make it
   * connect". The bar counted cards the owner could not find: which two were
   * ready, which four were copies of what. Every open card now carries its
   * number and its standing, in the bar's own words, and the bar names the
   * cards each button acts on.
   */
  const openIndexes: number[] = [];
  turns.forEach((t, i) => {
    // A training card is taught, never added: it stays out of the batch.
    if ((isOffer(t) && t.state === "open" && !t.paper?.teach) || (isDebt(t) && t.state === "open")) openIndexes.push(i);
  });
  /** A debt card's standing, by the same tests its own Add button makes. */
  const debtStanding = (t: DebtChoice): Standing => {
    const d = t.draft;
    if (!d.debtId || !d.debtEffect || !d.amount || d.amount <= 0 || t.newPerson) return "question";
    const day = 86_400_000;
    const twin = duplicatesOf(d, transactions).some(
      (m) => m.certainty === "same" && m.row.debtId === d.debtId && m.row.debtEffect === d.debtEffect && Math.abs(Date.parse(`${m.row.date}T00:00:00Z`) - Date.parse(`${d.date}T00:00:00Z`)) <= day,
    );
    if (twin) return "ledger";
    return sink.check(d).ok ? "ready" : "check";
  };
  const standing = new Map<number, Standing>();
  for (const i of openIndexes) {
    const t = turns[i];
    standing.set(i, t && isDebt(t) ? debtStanding(t) : heldBack(t as Offered, i) ?? "ready");
  }
  const placeOf = new Map(openIndexes.map((i, k) => [i, k + 1]));
  const groups = STANDING_ORDER.map((key) => ({ key, cards: openIndexes.filter((i) => standing.get(i) === key) })).filter((g) => g.cards.length > 0);
  const readyCount = groups.find((g) => g.key === "ready")?.cards.length ?? 0;

  /** The number of the card the question bar is asking about, in the same count as the cards and the batch bar. */
  const askedPlace = openCount > 1 && askedCard ? placeOf.get(turns.findIndex((t) => isOffer(t) && t.cardId === askedCard)) : undefined;

  /**
   * The batch bar on a phone: one line until it is opened.
   *
   * Opened, it listed every group with its own 44px button, and with a
   * question under the thread that left the cards a strip about a hundred
   * pixels tall between the two (owner, 28 September 2026, a screenshot of
   * seven cards: "this is too much in phone, fix it"). Closed, it says how
   * many cards, what they are in a few words, and the one button most
   * wanted, adding the ready ones. A computer has the room and keeps it open.
   */
  const [barOpen, setBarOpen] = useState(false);
  const barFull = wide || barOpen;

  /** Bring a card into view and put the focus on it, so the bar's "card 4" is one tap from card 4. */
  const jumpTo = (index: number): void => {
    const thread = threadRef.current;
    const el = cardElements.current.get(index);
    if (!thread || !el) return;
    thread.scrollTop = Math.max(0, thread.scrollTop + topWithin(el, thread) - 8);
    el.focus({ preventScroll: true });
    // On a phone the bar folds again, so the card it went to has the room.
    if (!wide) setBarOpen(false);
  };

  /** Close the given cards without adding them: the copies, when the owner says skip them. */
  const skipCards = (indexes: readonly number[]): void => {
    const skipped = new Set(indexes);
    turns.forEach((t, i) => {
      if (!skipped.has(i)) return;
      // A debt card skipped is discarded, as its own Skip it does.
      if (isDebt(t) && t.state === "open") {
        recordCard({ ...t, state: "discarded" });
        return;
      }
      if (!isOffer(t) || t.state !== "open") return;
      const closed = closedCard(t);
      if (closed) recordCard(closed);
    });
    setTurns((prev) =>
      prev.map((t, i) =>
        !skipped.has(i) ? t : isDebt(t) && t.state === "open" ? { ...t, state: "discarded" as const } : isOffer(t) && t.state === "open" ? (closedCard(t) ?? t) : t,
      ),
    );
  };

  /**
   * Add every card that would save, and leave the rest showing.
   *
   * One pass over the list rather than one setState per card, so eight rows
   * are one render and one batch of writes rather than eight of each.
   */
  /*
   * Each card the way its own Add to ledger button does it: what is on the
   * card (an edit made on it included), logged as accepted, learned from,
   * and written down as added.
   *
   * It only changed the screen. The rows were saved and the cards were not
   * recorded, so after a reload they came back open: on 2 October 2026 two
   * Maya Bank interest cards added this way at 05:08 were back ten minutes
   * later, were discarded, and stayed in the ledger as #3869 and #3870; the
   * two added by hand in between were warned as copies of them. It also
   * saved the card as first read, so a figure corrected on the card was lost.
   */
  const addReady = (): void => {
    // Each card keeps the number its own row was given. Reading the next one
    // afterwards showed every card in the batch the same figure.
    const given = new Map<number, Offered>();
    const settledDebts = new Map<number, DebtChoice>();
    const numbers: number[] = [];
    turns.forEach((t, i) => {
      // A debt card, as its own Add to ledger saves it.
      if (isDebt(t) && t.state === "open" && standing.get(i) === "ready") {
        const paidAsSaved = withFeesPaid(t.draft, transactions);
        const rows = sink.addRows ? sink.addRows(t.draft, { actor: "ai", via: "ai_chat" }) : null;
        if (!rows || rows.length === 0) return;
        const done: DebtChoice = { ...t, draft: paidAsSaved, state: "settled" };
        recordCard(done);
        settledDebts.set(i, done);
        if (rows[0]) numbers.push(rows[0].recordNumber);
        offerPlanLink(rows);
        return;
      }
      if (!isOffer(t) || t.state !== "open" || standing.get(i) !== "ready") return;
      const draft = t.live ?? t.proposal.draft;
      log(
        aiEvent("accepted", "add", {
          entry: `${draft.date} ${draft.flow} ${draft.item} ${formatMoney(draft.amount ?? 0)}`,
          text: "Added with the batch's Add ready",
        }),
      );
      learnFrom(t, draft);
      const number = sink.add(draft, {
        actor: "ai",
        via: t.proposal.sourceRef.toLowerCase().includes("image") ? "ai_image" : "ai_chat",
      });
      const added: Offered = {
        ...t,
        state: "added",
        ...(number === null || number === undefined ? {} : { recordNumber: number }),
      };
      recordCard(added);
      given.set(i, added);
      if (number !== null && number !== undefined) numbers.push(number);
    });
    setTurns((prev) => prev.map((t, i) => (given.has(i) && isOffer(t) ? (given.get(i) ?? t) : settledDebts.has(i) && isDebt(t) ? (settledDebts.get(i) ?? t) : t)));
    /*
     * Said, so the press is seen to have done something, and what it left
     * is named with why: a card waiting on an answer or a fix, or already in
     * the ledger, stays for its own buttons.
     */
    const left = groups.filter((g) => g.key !== "ready");
    const no = (n: number): string => `#${String(n).padStart(4, "0")}`;
    const done = numbers.length > 0 ? `Added ${numbers.length === 1 ? "1 entry" : `${numbers.length} entries`}: ${[...numbers].sort((a, b) => a - b).map(no).join(", ")}.` : "Nothing was added.";
    const rest = left.map((g) => `${cardsWord(g.cards.map((i) => placeOf.get(i) ?? 0)).replace(/^c/, "C")}: ${STANDING_WORDS[g.key].toLowerCase()}.`);
    say({ kind: "assistant", text: [done, ...(rest.length > 0 ? [`Left on screen for their own buttons. ${rest.join(" ")}`] : [])].join(" "), from: "this device" });
  };

  const discardOpen = (): void => {
    discardEveryOpen();
  };

  const attached = files.length > 0;
  const weight = totalBytes(files);

  /**
   * A picture is always something to read. Otherwise the words decide.
   *
   * There used to be a chip here offering to change it. It appeared and
   * vanished as you typed, it was tiny, and it asked you to make a decision
   * the app can make on its own. So it decides, and when it decides wrong it
   * corrects itself: see the fallback in `send`.
   */
  const intent: Intent = attached ? "log" : detectIntent(draft);

  return (
    /**
     * Dropping and pasting, as well as the button.
     *
     * A screenshot is almost always already on the clipboard, and dragging one
     * from a folder is how anyone would try first. Both end up in the same
     * `readFiles`, so the size caps, the compression and the rejection
     * messages are identical however the file arrived.
     */
    <aside
      className={dragging ? "fms-panel fms-ask fms-ask--drop" : "fms-panel fms-ask"}
      data-thinking={busy ? "true" : undefined}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        // Only when the pointer has actually left the panel, not a child.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        setDragging(false);
        void attach(e.dataTransfer.files);
      }}
      onPaste={(e) => {
        /*
         * The files, and the items as files: an Android keyboard pasting a
         * screenshot often leaves `files` empty and puts it in `items`
         * (4 October 2026, "allow copy paste ... I screenshot then I can
         * attach it directly").
         */
        const fromItems = [...e.clipboardData.items]
          .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
          .map((i) => i.getAsFile())
          .filter((f): f is File => f !== null);
        const pasted = e.clipboardData.files.length > 0 ? [...e.clipboardData.files] : fromItems;
        if (pasted.length === 0) return;
        // Let a pasted screenshot in without also pasting its filename.
        e.preventDefault();
        void attach(pasted.map((f, i) => (f.name && f.name !== "image.png" ? f : new File([f], `Pasted picture ${i + 1}.${f.type.split("/")[1] === "jpeg" ? "jpg" : (f.type.split("/")[1] ?? "png")}`, { type: f.type }))));
      }}
    >
      <div className="fms-askhead">
        <div className="t-label" style={{ color: "var(--ink-2)" }}>
          Ask
        </div>
        <p className="t-caption" style={{ margin: "2px 0 0", color: "var(--ink-3)" }}>
          Reads your figures and receipts. It suggests; you decide what to save.
        </p>
      </div>

      {/*
        A batch gets one bar rather than eight decisions.

        Eight cards off two screenshots is a lot of scrolling to find out how
        many are ready, and "add the ready ones" is the thing you actually
        want to press. It sits above the thread so it stays put while the
        cards scroll under it.
      */}
      {openCount > 1 && (
        <div className={wide ? "fms-batchbar fms-batchbar--wide" : barOpen ? "fms-batchbar is-open" : "fms-batchbar is-folded"}>
          <div className="fms-batchbar-head">
            {wide ? (
              <span className="t-body-strong">{openCount} cards to check</span>
            ) : (
              <button
                type="button"
                className="fms-batchbar-toggle"
                aria-expanded={barOpen}
                onClick={() => setBarOpen((o) => !o)}
              >
                <span className="fms-batchbar-count">
                  <span className="t-body-strong">{openCount} cards to check</span>
                  <span className="t-micro fms-batchbar-brief">
                    {groups.map((g) => `${g.cards.length} ${STANDING_SHORT[g.key]}`).join(" · ")}
                  </span>
                </span>
                <span aria-hidden className="fms-batchbar-chev">
                  <Icon name="chevronDown" size={18} />
                </span>
              </button>
            )}
            {/*
              Throwing them all away is a quiet button, not a link, and it
              says how many it throws away: every open card, the ready ones
              included. Folded on a phone, the button beside the count is the
              ready ones instead, the thing most often wanted.
            */}
            {barFull ? (
              <Button size="sm" tone="danger" disabled={busy} onClick={discardOpen}>
                {`Discard all ${openCount}`}
              </Button>
            ) : readyCount > 0 ? (
              <Button size="sm" variant="primary" onClick={addReady}>
                {readyCount > 1 ? `Add ${readyCount} ready` : "Add the ready one"}
              </Button>
            ) : null}
          </div>
          {barFull && (
          <div className="fms-batchgroups">
          {groups.map((g) => {
            const places = g.cards.map((i) => placeOf.get(i) ?? 0);
            const many = g.cards.length > 1;
            const action =
              g.key === "ready"
                ? { label: many ? `Add these ${g.cards.length}` : "Add it", press: addReady, primary: true }
                : g.key === "ledger" || g.key === "repeat"
                  ? { label: many ? `Skip these ${g.cards.length}` : "Skip it", press: () => skipCards(g.cards), primary: false }
                  : { label: `Go to card ${places[0]}`, press: () => jumpTo(g.cards[0]!), primary: false };
            return (
              <div key={g.key} className="fms-batchset">
                <div className="fms-batchgroup">
                  <button type="button" className="fms-batchgroup-what" onClick={() => jumpTo(g.cards[0]!)} title="Show the first of these">
                    <span className="t-caption fms-batchgroup-label">{STANDING_WORDS[g.key]}</span>
                    <span className="t-micro fms-batchgroup-cards">{cardsWord(places)}</span>
                  </button>
                  {/* Never held while an answer is being worked out: adding a ready card does not wait on it, and a tap that did nothing read as broken. */}
                  <Button size="sm" {...(action.primary ? { variant: "primary" as const } : {})} onClick={action.press}>
                    {action.label}
                  </Button>
                </div>
                {/*
                  On a computer, each card in the group as a row: its number,
                  day, words, kind and amount, and for a copy the row it
                  repeats. A row shows its card.
                */}
                {wide && (
                  <ul className="fms-batchrows">
                    {g.cards.map((i) => {
                      const t = turns[i] as Offered | DebtChoice;
                      const d = isDebt(t) ? t.draft : (t.live ?? t.proposal.draft);
                      const match = alreadyInLedger.get(i)?.[0];
                      const kind = d.flow || "Spending";
                      const tone = kind === "Revenue" ? "revenue" : kind === "Transfer" ? "transfer" : kind === "Debt" ? "debt" : "spending";
                      return (
                        <li key={i}>
                          <button type="button" className="fms-batchrow" onClick={() => jumpTo(i)}>
                            <span className="t-micro fms-batchrow-n">{placeOf.get(i)}</span>
                            <span className="t-micro fms-batchrow-date">{shortDay(d.date)}</span>
                            <span className="t-caption fms-batchrow-what">
                              {d.description || d.item || kind}
                              {match && <span className="fms-batchrow-match"> = #{String(match.row.recordNumber).padStart(4, "0")}</span>}
                            </span>
                            <span className={`fms-proposalkind fms-proposalkind--${tone} fms-batchrow-kind`}>{d.behalf ? "On behalf" : kind === "Transfer" && d.status === "Withdrawn" ? "Withdrawal" : kind}</span>
                            {d.amount === null ? (
                              <span className="t-caption" style={{ color: "var(--over)" }}>
                                No amount
                              </span>
                            ) : (
                              <Money value={d.amount} size="s" className="fms-batchrow-money" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
          </div>
          )}
        </div>
      )}

      <div className="fms-thread" ref={threadRef} onScroll={noteScroll}>
        {turns.length === 0 && !busy && (
          <div className="fms-askempty">
            <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
              {ai.disabled
                ? "The model is off in Settings, so answers come from this device."
                : "Ask about the month, type an entry, or attach a receipt."}
            </p>
            {STARTERS.map((q) => (
              <Button key={q} size="sm" onClick={() => tapSend(q, "ask")}>
                {q}
              </Button>
            ))}
          </div>
        )}

        {turns.map((raw, i) => {
          const turn = current(raw);
          return isChanging(turn) ? (
            <ChangeCard
              key={i}
              turn={turn}
              onApply={() => {
                sink.update(turn.plan.rows.map((r) => r.after), { actor: "ai", via: "ai_chat" });
                const done = `Changed ${turn.plan.rows
                  .map((r) => `#${String(r.before.recordNumber).padStart(4, "0")} ${changeWords(r)}`)
                  .join("; ")}.`;
                log(aiEvent("accepted", "add", { entry: done }));
                decide(i, "applied");
                // The other fix for the same row no longer applies (`reviewFixes`).
                if (turn.group !== undefined) {
                  turns.forEach((other, j) => {
                    if (j !== i && isChanging(other) && other.group === turn.group && other.state === "open") decide(j, "discarded");
                  });
                }
                say({ kind: "assistant", text: done, from: "this device" });
              }}
              onDiscard={() => decide(i, "discarded")}
              onOpen={(row) => sink.use(transactionToDraft(row), turn.cardId)}
              onPutBack={() => {
                const { back, moved } = putBackRows([turn]);
                if (back.length === 0) {
                  say({ kind: "assistant", text: moved.length > 0 ? `${moved.join(", ")} ${moved.length === 1 ? "was" : "were"} edited again since, so ${moved.length === 1 ? "it is" : "they are"} left as ${moved.length === 1 ? "it is" : "they are"}.` : "Already as it was: nothing to put back.", from: "this device" });
                  return;
                }
                sink.update(back.map((r) => r.after), { actor: "ai", via: "ai_chat" });
                const effect = editImpact(back, [...reference.wallets, ...reference.savings]);
                log(aiEvent("accepted", "add", { entry: `Put back ${back.map((r) => `#${String(r.before.recordNumber).padStart(4, "0")}`).join(", ")}` }));
                decide(i, "discarded");
                say({ kind: "assistant", text: `Put back as it was: ${back.map((r) => `#${String(r.before.recordNumber).padStart(4, "0")}`).join(", ")}. ${effect.words}${moved.length > 0 ? ` ${moved.join(", ")} edited again since, left as ${moved.length === 1 ? "it is" : "they are"}.` : ""}`, from: "this device" });
              }}
            />
          ) : isBudgeting(turn) ? (
            <BudgetCard
              key={i}
              turn={turn}
              raise={(() => {
                // The Budget screen's question, said on the card: Apply is the answer (owner, 21 December 2026).
                if (turn.state !== "open") return undefined;
                const month = turn.ask?.month ?? turn.plan.outcome.written[0];
                if (!month) return undefined;
                const added = raisesFromSave({ before: budgets[String(turn.plan.year)], after: turn.plan.outcome.plan, year: turn.plan.year, month, transactions });
                return added[0] ? raiseQuestion(added[0], month, formatMoney).body : undefined;
              })()}
              onApply={() => {
                /*
                 * Planned again against the budget as it is now. The card held
                 * the whole year as it was when the card was made, so a limit
                 * set since, a second card, or a rename was wiped on Apply (7
                 * October 2026 limits audit).
                 */
                const plan = turn.ask ? planBudget(turn.ask, budgets, asOf, new Date().toISOString()) : turn.plan;
                if (plan.outcome.refused) {
                  say({ kind: "assistant", text: plan.outcome.refused, from: "this device" });
                  return;
                }
                if (turn.ask && plan.outcome.written.length === 0) {
                  decide(i, "applied");
                  say({ kind: "assistant", text: "The budget already reads that way, so nothing needed changing.", from: "this device" });
                  return;
                }
                const raisedMonth = turn.ask?.month ?? plan.outcome.written[0];
                const raised = raisedMonth ? raiseWords(raisesFromSave({ before: budgets[String(plan.year)], after: plan.outcome.plan, year: plan.year, month: raisedMonth, transactions }), raisedMonth, formatMoney) : [];
                sink.budget(plan.year, plan.outcome.plan, plan.changes);
                log(aiEvent("accepted", "add", { entry: plan.words }));
                decide(i, "applied");
                say({ kind: "assistant", text: `Budget set: ${budgetBlocks(plan).map((b) => b.label).join(", ") || plan.words}. The Budget screen shows it now.${raised.length > 0 ? ` ${raised.join(" ")}` : ""}`, from: "this device" });
              }}
              onDiscard={() => decide(i, "discarded")}
              onEdit={
                turn.ask
                  ? (figures) => {
                      const ask = editedAsk(turn.ask!, figures);
                      const plan = planBudget(ask, budgets, asOf, new Date().toISOString());
                      if (plan.outcome.refused) return plan.outcome.refused;
                      if (plan.outcome.written.length === 0) return "The budget already reads that way, so there is nothing to apply. Give other figures, or discard the card.";
                      const { note: _was, ...rest } = turn;
                      const changed: Budgeting = { ...rest, plan, ask, edited: true, note: "Your figures, changed on the card." };
                      setTurns((prev) => prev.map((t, j) => (j === i ? changed : t)));
                      recordCard(changed);
                      log(aiEvent("edited", "add", { field: "budget", entry: plan.words }));
                      return null;
                    }
                  : undefined
              }
            />
          ) : isSettling(turn) ? (
            <SettleCard
              key={i}
              turn={turn}
              onEdit={
                turn.cardId && sink.canPlan && turn.planner?.save && (turn.planner.save.action === "plan.create" || turn.planner.save.action === "plan.update")
                  ? () => {
                      const save = turn.planner?.save;
                      if (save && turn.cardId) setPlanEditing({ cardId: turn.cardId, plan: save.plan, action: save.action, before: save.before });
                    }
                  : undefined
              }
              canSettle={
                turn.allocation
                  ? Boolean(sink.canAllocate && turn.allocation.change)
                  : turn.owner
                  ? Boolean(sink.canSaveOwner && turn.owner.next)
                  : turn.planner
                  ? Boolean(sink.canPlan && (turn.planner.save || turn.planner.pay))
                  : turn.detail
                    ? Boolean(sink.canUpdateDebt && sink.updateDebt && turn.detail.next)
                    : Boolean(sink.canSettle && sink.settle)
              }
              onSettle={() => {
                if (turn.allocation) {
                  // Checked again by App's one path at the press: the month may have moved on since the card was made.
                  const change = turn.allocation.change;
                  if (!change || !sink.allocate) return;
                  const why = sink.allocate(change);
                  if (why) {
                    say({ kind: "assistant", text: `Not changed: ${why}`, from: "this device", go: { screen: "budget", label: "Budget" } });
                    return;
                  }
                  log(aiEvent("accepted", "budget", { entry: turn.words }));
                  decide(i, "applied");
                  return;
                }
                if (turn.owner) {
                  if (!turn.owner.next) return;
                  sink.saveOwner?.(turn.owner.next);
                  log(aiEvent("accepted", "add", { entry: turn.words }));
                  decide(i, "applied");
                  return;
                }
                if (turn.planner) {
                  const op = turn.planner;
                  // The goal first, made only now that the card is pressed; the plan then saves in it.
                  const made = op.goal && op.save ? (sink.makeGoal?.(op.goal) ?? null) : null;
                  if (op.goal && op.save && !made) {
                    say({ kind: "assistant", text: "The goal could not be made from here. Open the plan on the Planner and pick Make a goal for it.", from: "this device", go: { screen: "planner", label: "the Planner" } });
                    return;
                  }
                  if (op.save) sink.savePlan?.(made ? { ...op.save.plan, goalId: made.id, wallet: made.name, setAside: false } : op.save.plan, op.save.action, op.save.summary);
                  // What "move it", "skip it" and "I paid it" mean next.
                  const pressed = op.save?.plan ?? op.pay?.plan;
                  if (pressed) planFocus.current = { id: pressed.id, at: Date.now() };
                  if (op.pay) {
                    const stopped = sink.payPlan?.(op.pay.plan, op.pay.draft, op.pay.settles) ?? null;
                    if (stopped) {
                      say({ kind: "assistant", text: `Not paid: ${stopped}`, from: "this device", go: { screen: "planner", label: "the Planner" } });
                      return;
                    }
                  }
                  log(aiEvent("accepted", "budget", { entry: turn.words }));
                  decide(i, "applied");
                  return;
                }
                if (turn.detail) {
                  // The line as the Details form would save it, and the change on the trail.
                  if (!turn.detail.next) return;
                  sink.updateDebt?.(turn.detail.next);
                  log(aiEvent("accepted", "debt", { entry: turn.words }));
                  decide(i, "applied");
                  return;
                }
                // Worked out again at the press, against the ledger as it is now.
                sink.settle?.(turn.debtId);
                log(aiEvent("accepted", "add", { entry: turn.words }));
                decide(i, "applied");
              }}
              onDiscard={() => decide(i, "discarded")}
            />
          ) : isExporting(turn) ? (
            <ExportCard
              key={i}
              turn={turn}
              onSave={() => {
                sink.exportFile(turn.ask);
                log(aiEvent("accepted", "statements", { entry: turn.ask.said }));
                decide(i, "applied");
              }}
              onDiscard={() => decide(i, "discarded")}
            />
          ) : isDebt(turn) ? (
            <DebtCard
              key={i}
              onAdded={offerPlanLink}
              turn={turn}
              debts={debts}
              wallets={[...reference.wallets, ...reference.savings]}
              reference={reference}
              transactions={transactions}
              sink={sink}
              hostRef={(el) => keepCard(i, el)}
              onSettle={(final) => {
                hold(i);
                // Recorded here, outside the updater, because an updater must
                // be pure and React may run it more than once.
                // No draft back means Discard was pressed: nothing was saved.
                const state = final ? "settled" : "discarded";
                recordCard({ ...turn, draft: final ?? turn.draft, state });
                setTurns((prev) =>
                  prev.map((t, j) =>
                    j === i && isDebt(t) ? { ...t, draft: final ?? t.draft, state } : t,
                  ),
                );
              }}
              onChange={(draft) =>
                setTurns((prev) => prev.map((t, j) => (j === i && isDebt(t) ? { ...t, draft } : t)))
              }
              onNewPerson={(name) =>
                setTurns((prev) =>
                  prev.map((t, j) => (j === i && isDebt(t) ? { ...t, newPerson: name.trim() ? name : undefined } : t)),
                )
              }
            />
          ) : isChart(turn) ? (
            <ChartView key={i} chart={turn.chart} />
          ) : isFound(turn) ? (
            <FoundList
              key={i}
              found={turn}
              onAct={(id, how) => {
                if (how === "bin") {
                  binnedHere.current = [id, ...binnedHere.current];
                  sink.bin(id);
                } else if (turn.action === "edit") {
                  const row = transactions.find((t) => t.id === id);
                  const locked = row ? notEditable(row) : null;
                  if (locked) say({ kind: "assistant", text: locked, from: "this device" });
                  else if (row) sink.use(transactionToDraft(row));
                } else if (turn.action === "bin") {
                  binnedHere.current = [id, ...binnedHere.current];
                  sink.bin(id);
                } else {
                  sink.restore(id);
                }
                settleFound(i, id);
              }}
              onRestoreAll={
                turn.action === "restore" && sink.restoreMany
                  ? (ids) => {
                      sink.restoreMany?.(ids);
                      settleFound(i, ...ids);
                    }
                  : undefined
              }
              onActAll={(ids) => {
                /**
                 * One move, one record of it.
                 *
                 * `binMany` is the Database screen's own bulk handler, so a
                 * set removed from the chat behaves exactly like a set
                 * removed from the table: one toast, one audit batch, and
                 * every row restorable together from the Bin.
                 */
                binnedHere.current = [...ids, ...binnedHere.current];
                sink.binMany(ids);
                log(
                  aiEvent("accepted", "add", {
                    entry: `Moved ${ids.length} rows to the bin`,
                  }),
                );
                settleFound(i, ...ids);
              }}
            />
          ) : isOffer(turn) ? (
            <ProposalCard
              key={i}
              offered={turn}
              sink={sink}
              reference={reference}
              limitNote={turn.state === "open" ? (() => {
                const impact = entryImpact(turn.proposal.draft, transactions, budgets, asOf);
                return impact ? limitLine(impact) : null;
              })() : null}
              hostRef={(el) => keepCard(i, el)}
              alreadyInLedger={alreadyInLedger.get(i) ?? []}
              repeatOfCard={repeatOfCard.get(i)}
              wide={wide}
              place={
                openCount > 1 && standing.has(i)
                  ? { at: placeOf.get(i) ?? 0, of: openCount, standing: standing.get(i)!, twin: placeOf.get(repeatTwinAt.get(i) ?? -1) }
                  : undefined
              }
              recordNumber={
                turn.recordNumber ?? predictedNumber.get(i) ?? sink.nextRecordNumber
              }
              onChange={(draft) => replaceProposal(i, { ...turn.proposal, draft })}
              onChangeAll={
                turns.some((t, j) => j !== i && isOffer(t) && t.state === "open") ? (draft) => applyToAll(draft) : undefined
              }
              onAdd={() => {
                hold(i);
                log(
                  aiEvent("accepted", "add", {
                    entry: `${turn.proposal.draft.date} ${turn.proposal.draft.flow} ${turn.proposal.draft.item} ${formatMoney(turn.proposal.draft.amount ?? 0)}`,
                    /**
                     * Added anyway, over a duplicate warning.
                     *
                     * Worth recording on its own: a warning the owner
                     * overrides every time is a warning that is wrong, and
                     * without this the record cannot tell the difference
                     * between a warning that worked and one nobody heeded.
                     */
                    ...(alreadyInLedger.get(i)?.length
                      ? { text: `Added over a duplicate warning: ${duplicateHeadline(alreadyInLedger.get(i)![0]!)}` }
                      : {}),
                  }),
                );
                // What is on the card, which is what the form holds if it is
                // following it. Adding the original here would save something
                // other than the figures being looked at.
                learnFrom(turn, turn.live ?? turn.proposal.draft);
                const by: Provenance = {
                  actor: "ai",
                  // A picture and a sentence are different enough to tell
                  // apart when reading the trail back.
                  via: turn.proposal.sourceRef.toLowerCase().includes("image")
                    ? "ai_image"
                    : "ai_chat",
                };
                const rows = sink.addRows ? sink.addRows(turn.live ?? turn.proposal.draft, by) : null;
                const given = sink.addRows ? (rows?.[0]?.recordNumber ?? null) : sink.add(turn.live ?? turn.proposal.draft, by);
                settle(i, "added", given ?? undefined);
                if (rows && rows.length > 0) offerPlanLink(rows);
              }}
              onUse={() => {
                hold(i);
                sink.use(turn.proposal.draft, turn.cardId);
                settle(i, "used");
              }}
              onTeach={turn.paper?.teach ? (kind) => teachCard(i, turn, kind) : undefined}
              onDiscard={() => {
                hold(i);
                log(
                  aiEvent("rejected", "add", {
                    entry: `${turn.proposal.draft.date} ${turn.proposal.draft.flow} ${turn.proposal.draft.item} ${formatMoney(turn.proposal.draft.amount ?? 0)}`,
                  }),
                );
                settle(i, "discarded");
                /*
                 * Skipped because it is in the ledger already: that entry may
                 * be what an open plan was waiting for. Told "I deposited 1500
                 * to my maya bank already" with "Save into Maya Bank" just
                 * planned, the chat started a second entry and never offered
                 * #3974 to the plan (3 November 2026). Offered, never linked.
                 */
                const twin = alreadyInLedger.get(i)?.[0]?.row;
                if (twin) offerPlanLink([twin]);
              }}
            />
          ) : (
            <div key={i} className={turn.kind === "you" ? "fms-turn fms-turn--you" : "fms-turn"}>
              {turn.kind === "assistant" ? (
                <>
                  <AnswerWords
                    text={turn.text}
                    from={turn.from}
                    held={Boolean(turn.held)}
                    busy={busy}
                    done={pressedCommands.current.get(turn) ?? NONE_PRESSED}
                    onCommand={(c) => {
                      const pressed = pressedCommands.current.get(turn) ?? new Set<string>();
                      if (pressed.has(c)) return;
                      pressedCommands.current.set(turn, new Set([...pressed, c]));
                      setPressedTick((n) => n + 1);
                      void send(c);
                    }}
                  />
                  {!turn.held && (turn.checked || turn.working) && <FigureCheck checked={turn.checked} working={turn.working} />}
                  {turn.go && sink.go && (
                    <div className="fms-proposalactions">
                      <Button size="sm" onClick={() => turn.go && sink.go?.(turn.go)}>
                        Open {turn.go.label}
                      </Button>
                    </div>
                  )}
                  {turn.retry && !turns.slice(i + 1).some((t) => t.kind === "you" && (t as Said).text === turn.retry) && (
                    <div className="fms-proposalactions">
                      <Button size="sm" disabled={busy} onClick={() => turn.retry && tryAgain(i, turn.retry)}>
                        Try again
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {turn.shown && turn.shown.length > 0 && (
                    <div className="fms-saidfiles">
                      {turn.shown.map((f) =>
                        f.kind === "image" && f.dataUrl ? (
                          <button
                            key={f.id}
                            type="button"
                            className="fms-thumbopen"
                            title={`${f.name}, ${formatBytes(f.bytes)}`}
                            aria-label={`Look at ${f.name}`}
                            onClick={() => setPreviewing(f)}
                          >
                            <img src={f.dataUrl} alt="" />
                          </button>
                        ) : (
                          <span key={f.id} className="fms-thumbfile t-micro" title={f.name}>
                            {f.name.split(".").pop()?.toUpperCase().slice(0, 4) ?? "FILE"}
                          </span>
                        ),
                      )}
                    </div>
                  )}
                  {/*
                    What the photo said, once the photo is gone.

                    The picture above lives only in this session: an image is
                    never stored. After a refresh these lines are what comes
                    back in its place, one per file, so a message that was a
                    receipt still says which receipt and what was on it.

                    Only when the picture is not showing, so the same thing is
                    never said twice in one message.
                  */}
                  {turn.described && turn.described.length > 0 && !turn.shown && (
                    <div className="fms-described">
                      {turn.described.map((line) => (
                        <p key={line} className="t-micro fms-describedline">
                          {line}
                        </p>
                      ))}
                    </div>
                  )}
                  {turn.text && (
                    <p className="t-caption" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                      {turn.text}
                    </p>
                  )}
                  {/*
                    Never an empty bubble.

                    A photo sent with no words is a message whose entire
                    content is the picture, and the picture is never stored.
                    If its description did not come back either, this rendered
                    as a small blank pill: something was clearly there and
                    there was no way to tell what. The owner circled it.

                    This is the floor. It says what the bubble is even when
                    everything that made it interesting is gone.
                  */}
                  {!turn.text &&
                    !(turn.shown && turn.shown.length > 0) &&
                    !(turn.described && turn.described.length > 0) && (
                      <p className="t-micro" style={{ margin: 0, color: "var(--ink-3)" }}>
                        A picture, which is not kept.
                      </p>
                    )}
                </>
              )}
              {/*
                A second look on its way (`settleHeld`): said where the
                answer's source goes, with the same dots, until it settles
                and the line names who answered.
              */}
              {isSaid(turn) && turn.held ? (
                <p className="t-micro fms-checking" role="status">
                  <span className="fms-dots" aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                  Checking every figure against your records
                </p>
              ) : (
                turn.from && (
                  <p className="t-micro" style={{ margin: "var(--space-1) 0 0", color: "var(--ink-3)" }}>
                    {answeredBy(turn.from)}
                  </p>
                )
              )}
            </div>
          );
        })}
        {/*
          A question left with no answer: the app was closed or reloaded while
          it was on its way, or it was stopped. Said, with Try again, rather
          than left looking as if it is still being worked on.
        */}
        {(() => {
          const last = turns[turns.length - 1];
          if (!last || last.kind !== "you" || busy || inFlight || answering > 0 || elsewhere || !(last as Said).text) return null;
          const question = (last as Said).text;
          return (
            <div className="fms-turn fms-turn--unanswered" role="status">
              <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
                Not answered. Nothing was saved from it.
              </p>
              <div className="fms-proposalactions">
                <Button size="sm" onClick={() => tryAgain(turns.length - 1, question)}>
                  Try again
                </Button>
              </div>
            </div>
          );
        })()}
        {inFlight && !turns.slice(inFlight.from).some((t) => t.kind === "you" && (t as { text?: string }).text === inFlight.text) && (
          <div className="fms-turn fms-turn--you" aria-busy="true">
            <p className="t-caption" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
              {inFlight.text}
            </p>
          </div>
        )}

        {/*
          A question this page is still answering in another chat: the one
          on the screen before this one, thrown away by the screen change,
          or the floating one beside it. Said with the same dots, and the
          answer shows here when it comes; asked again, it would be answered
          twice.
        */}
        {!busy && answering === 0 && elsewhere && (
          <div className="fms-working" role="status" aria-live="polite">
            <span className="fms-dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span className="t-caption fms-working-words">Still answering your last question. The answer shows here when it comes.</span>
          </div>
        )}
        {busy && (
          <div className="fms-working" role="status" aria-live="polite">
            {/*
              Three dots rather than a word that sits still.

              "Thinking" with nothing moving reads as a message, not as work
              in progress, and a receipt can take fifteen seconds. Motion is
              minimal and stops entirely under reduced motion (rule D9),
              where the words alone still say what is happening.
            */}
            <span className="fms-dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span className="t-caption fms-working-words">
              {stage || (attached ? "Reading the picture" : intent === "log" ? "Reading" : "Thinking")}
            </span>
            <Waited since={wait.current.from} />
            {/*
              A way out of the queue, on the line that says what is being
              waited on, well away from Send.

              A free model can sit there for the better part of a minute, and
              three dots with no way to stop is the app holding you to a
              provider's queue. Stopping abandons the request; nothing was
              going to be saved by it either way. In Send's place, the second
              tap of a thumb that pressed Send stopped what it had just sent
              (5 October 2026); beside it, Stop and a greyed "Working" were two
              pills in the box ("its ugly", 6 October 2026).
            */}
            <button type="button" className="t-caption fms-askstop" onClick={stop}>
              Stop
            </button>
          </div>
        )}
      </div>

      {attached && (
        <div className="fms-askfiles">
          {files.map((f) => (
            <span key={f.id} className="fms-thumb">
              {f.kind === "image" && f.dataUrl ? (
                <button
                  type="button"
                  className="fms-thumbopen"
                  title={`${f.name}, ${formatBytes(f.bytes)}`}
                  aria-label={`Look at ${f.name}`}
                  onClick={() => setPreviewing(f)}
                >
                  <img src={f.dataUrl} alt="" />
                </button>
              ) : (
                <span className="fms-thumbfile t-micro" title={f.name}>
                  {f.name.split(".").pop()?.toUpperCase().slice(0, 4) ?? "FILE"}
                </span>
              )}
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                className="fms-thumbclose"
                onClick={() => setFiles((prev) => prev.filter((x) => x.id !== f.id))}
              >
                ×
              </button>
            </span>
          ))}
          <span className="t-micro" style={{ color: "var(--ink-3)" }}>
            {files.length} of {limits.maxCount}, {formatBytes(weight)}
          </span>
        </div>
      )}

      {/*
        Full size, over everything, with a way out.

        Only for this session: the picture lives in memory and is never
        written anywhere, which is the whole point of describing photos
        rather than storing them.
      */}
      {/*
        A Planner card's Edit: the Planner's own form, filled from the card.
        Saving there adds the plan, as saving the Add form adds an entry sent
        to it with Edit first, and the card says what was saved.
      */}
      {planEditing && (
        <PlanForm
          editing={planEditing.plan}
          plans={settings.plans ?? []}
          transactions={transactions}
          budgets={budgets}
          debts={debts}
          reference={reference}
          accounts={settings.accounts}
          asOf={asOf}
          dialog={wide}
          onClose={() => setPlanEditing(null)}
          onSave={(input) => {
            const editing = planEditing;
            setPlanEditing(null);
            const at = turns.findIndex((t) => isSettling(t) && t.cardId === editing.cardId);
            const card = turns[at];
            if (!card || !isSettling(card) || card.state !== "open") return;
            const creating = editing.action === "plan.create";
            const base = editing.before ?? (settings.plans ?? []).find((p) => p.id === editing.plan.id) ?? editing.plan;
            const next: Plan = creating ? { ...makePlan(input, asOf, "ai"), id: editing.plan.id, createdOn: editing.plan.createdOn } : editPlan(base, input, asOf, transactions);
            sink.savePlan?.(next, creating ? "plan.create" : "plan.update", creating ? `Planned "${next.title}", ${formatMoney(next.amount)} ${byWhen(next)}, from the chat, filled in by hand.` : `Edited "${next.title}" from the chat, by hand.`);
            // "Now record that plan paid", "move it": the plan just saved is the one meant (14 November 2026: "No plan by that name").
            planFocus.current = { id: next.id, at: Date.now() };
            const done: Settling = { ...card, state: "applied", words: creating ? "Added to the planner, as you filled it in." : "Saved, as you filled it in.", planner: { rows: planRows(next) } };
            recordCard(done);
            setTurns((prev) => prev.map((t) => (isSettling(t) && t.cardId === editing.cardId ? done : t)));
            log(aiEvent("accepted", "budget", { entry: `Plan ${next.title}, ${formatMoney(next.amount)}`, text: "Edited on the card, then saved" }));
          }}
        />
      )}

      {previewing?.dataUrl &&
        /*
         * On the page itself, not inside the chat. Drawn inside it, "fixed"
         * was measured from the chat panel rather than the screen, and on a
         * phone the picture ran off the right edge with its caption over the
         * composer (26 September 2026). A bar with the name and the way out,
         * then a frame the picture is fitted inside, whatever its shape.
         */
        createPortal(
          <div
            className="fms-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={previewing.name}
            onClick={() => setPreviewing(null)}
          >
            <div className="fms-lightboxbar" onClick={(e) => e.stopPropagation()}>
              <p className="fms-lightboxname">
                <span className="t-body-strong">{previewing.name}</span>
                <span className="t-micro">{formatBytes(previewing.bytes)}. This picture is not saved anywhere.</span>
              </p>
              <button
                type="button"
                className="fms-lightboxclose"
                aria-label="Close"
                onClick={() => setPreviewing(null)}
              >
                <Icon name="close" size={22} />
              </button>
            </div>
            <div className="fms-lightboxframe">
              <img src={previewing.dataUrl} alt={previewing.name} onClick={(e) => e.stopPropagation()} />
            </div>
          </div>,
          document.body,
        )}

      {/*
        * The question about a card, where the thumb and the eye already are.
        * Twenty four cards push the question itself far down the thread; the
        * card it is about is scrolled into view above, and the question stays
        * here with the two answers that need no typing.
        */}
      {asking && !pending && (
        <div className="fms-askq" role="status" aria-live="polite">
          <div className="fms-askq-head">
            <span className="t-label" style={{ color: "var(--ink-2)" }}>
              {asking.count ? `Question ${asking.count}` : "One question"}
              {askedPlace ? `, about card ${askedPlace}` : ""}
            </span>
            <span className="fms-askq-skip">
              <button type="button" className="t-caption fms-linkbtn" disabled={busy} onClick={() => tapSend("skip")}>
                Skip
              </button>
              <button type="button" className="t-caption fms-linkbtn" disabled={busy} onClick={() => tapSend("stop")}>
                Stop asking
              </button>
            </span>
          </div>
          <p className="t-body-strong fms-askq-text">{asking.text}</p>
          {asking.choices.length > 0 && (
            <div className="fms-askq-choices" role="group" aria-label="Answers">
              {asking.choices.map((choice) => (
                <button key={choice} type="button" className="fms-choice t-body" aria-pressed={chosen === choice && busy} disabled={busy} onClick={() => pickChoice(choice)}>
                  {choice}
                </button>
              ))}
            </div>
          )}
          {/* The box under it already says "Your answer, or skip"; a phone has no room to say it twice. */}
          <span className="t-caption fms-askq-hint" style={{ color: "var(--ink-3)" }}>
            Or type the answer below.
          </span>
        </div>
      )}

      {pending && pendingOptions.length > 0 && (
        <div className="fms-askq-choices fms-pending-choices" role="group" aria-label="Answers">
          {pendingOptions.map((choice) => (
            <button key={choice} type="button" className="fms-choice t-body" aria-pressed={chosen === choice && busy} disabled={busy} onClick={() => pickChoice(choice)}>
              {choice}
            </button>
          ))}
        </div>
      )}
      {pending && (
        <div className="fms-intent">
          <span className="t-micro" style={{ color: "var(--ink-3)" }}>
            Finishing an entry
          </span>
          <button
            type="button"
            className="fms-intentpick t-micro"
            onClick={() => {
              setPending(null);
              say({ kind: "assistant", text: "Dropped it.", from: "this device" });
            }}
          >
            never mind
          </button>
        </div>
      )}

      <form
        className="fms-askform"
        onSubmit={(e) => {
          e.preventDefault();
          /*
           * A tap while the keyboard is opening or closing, or a moment after
           * the box was touched, landed where the page was, not where it went:
           * on a phone it is not taken for Send.
           */
          if (touch && Date.now() - settledAt.current < 350) return;
          void send();
        }}
        /*
         * Pressing Send or Stop keeps the focus in the field.
         *
         * On a phone the navigation hides while a field has focus, and the
         * keyboard takes the bottom of the screen. Pressing Send moved the
         * focus to the button first: the field lost it, the navigation came
         * back, the keyboard went down, the page jumped, and the tap landed
         * where the button had been. "I cannot click the send button in ai
         * when I am using keyboard", 26 September 2026. Kept in the field,
         * nothing moves, the tap lands, and the keyboard stays up for the
         * next message, as in any chat.
         */
        onMouseDown={(e) => {
          // Every button sits inside the box now: none of them takes the focus from the words.
          if ((e.target as HTMLElement).closest("button")) e.preventDefault();
        }}
      >
        {/*
          Files. On a computer + opens this one, pictures included. On a
          phone + asks first, Photos and screenshots or Files (`AttachMenu`),
          and this is Files: documents only, so the phone opens its files
          straight away. A picker that also takes pictures makes Android
          offer the camera beside them, the camera button twice over (owner,
          27 October 2026: "the + is only for file"), and cut to PDFs only it
          hid the screenshots ("before i can see screenshots and photos").
        */}
        <input
          ref={pickerRef}
          type="file"
          multiple
          accept={wide ? "image/jpeg,image/png,image/webp,application/pdf,.pdf,.csv,.txt,.md,.json,.tsv" : "application/pdf,text/csv,text/plain"}
          hidden
          onChange={(e) => {
            void attach(e.target.files);
            // Cleared so picking the same file twice in a row still fires.
            e.target.value = "";
          }}
        />
        {/*
          The camera, on a phone only.

          "in phone only add access to camera like direct to take picture in
          ai" (owner, 26 September 2026). `capture` opens the camera itself
          rather than the file picker, so a receipt is one tap and one shot
          from being read. A computer has no camera worth pointing at a
          receipt, so the button is not drawn there (layout.css).
        */}
        {/*
          `capture` again: the camera straight away, now that photos and
          screenshots have their own place under +.
        */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void attach(e.target.files);
            e.target.value = "";
          }}
        />
        {/* Photos and screenshots, from + on a phone: pictures only, so the phone opens its photos. */}
        <input
          ref={photosRef}
          type="file"
          multiple
          accept="image/*"
          hidden
          onChange={(e) => {
            void attach(e.target.files);
            e.target.value = "";
          }}
        />
        {/*
          One field on a phone, the way a phone's chat apps draw it: the text,
          then attach and the camera inside the same rounded box, and Send
          beside it. Three separate round buttons left the text so narrow that
          "Ask, or type an entry" wrapped onto two lines and the composer read
          as zoomed in (owner, 26 September 2026). On a computer the box is
          not drawn and the pieces sit in a row as before (layout.css).
        */}
        {/*
          One rounded box, the way the phone's own chat apps draw one: the
          words across the whole width on top, so "Ask, or type an entry"
          fits on one line, and under them attach, the camera and Send. The
          owner, 4 October 2026, beside the Claude app: "Fix the chat area
          ui ... I dont want that paste icon thats just clutter". A copied
          screenshot is pasted from the keyboard's own Paste, which the box
          is built to take (`PlainBox`).
        */}
        <div
          className="fms-askfield"
          onPointerDown={(e) => {
            // Touching the words, even with the keyboard already up, settles before Send can be taken (A1).
            if (!(e.target as HTMLElement).closest("button")) settledAt.current = Date.now();
          }}
        >
          {/*
            Several entries fit in one message. Enter sends and Shift plus
            Enter starts a line, which is what every chat does. It grows to a
            few lines and then scrolls, so a long paste cannot push the
            composer over the conversation.
          */}
          <PlainBox
            className="t-caption fms-askinput"
            value={draft}
            onChange={setDraftState}
            onEnter={() => void send()}
            enterSends={!touch}
            onFocus={() => {
              settledAt.current = Date.now();
            }}
            placeholder={
              asking && !pending
                ? "Your answer, or skip"
                : pending
                ? pending.blank === "amount"
                  ? "How much?"
                  : "Your answer"
                : attached
                  ? "Add a note"
                  : "Ask, or type an entry"
            }
            label={attached ? "A note about the attached files" : "Ask a question, or type an entry"}
          />
          {!wide && (
            <AttachMenu
              open={attachOpen}
              onClose={closeAttach}
              choices={[
                { label: "Photos and screenshots", icon: "image", run: () => photosRef.current?.click() },
                { label: "Files: PDF, CSV or text", icon: "statements", run: () => pickerRef.current?.click() },
              ]}
            />
          )}
          <div className="fms-asktools">
            <button
              type="button"
              className="fms-attach"
              aria-label={wide ? "Attach a picture, a PDF or a file" : "Attach photos, screenshots or files"}
              title={wide ? "Attach a picture, a PDF or a file" : "Attach photos, screenshots or files"}
              aria-haspopup={wide ? undefined : "menu"}
              aria-expanded={wide ? undefined : attachOpen}
              data-attach-toggle=""
              disabled={busy || files.length >= limits.maxCount}
              onClick={() => (wide ? pickerRef.current?.click() : setAttachOpen((o) => !o))}
            >
              +
            </button>
            <button
              type="button"
              className="fms-attach fms-askcamera"
              aria-label="Take a photo"
              title="Take a photo"
              disabled={busy || files.length >= limits.maxCount}
              onClick={() => cameraRef.current?.click()}
            >
              <Icon name="camera" size={22} />
            </button>
            {/*
              Send is one round arrow, as in a phone's messaging apps, and it
              stays where it is, greyed, while an answer comes: Stop is on the
              line above that says what is being waited on. What it will do
              (send, read the picture, answer the card, log) is its name.
            */}
            <Button
              size="sm"
              variant="primary"
              type="submit"
              iconLeft={<Icon name="send" size={22} />}
              ariaLabel={busy ? "Working on it" : attached ? "Read" : pending ? "Answer" : intent === "log" ? "Log" : "Send"}
              title={busy ? "Working on it" : attached ? "Read" : pending ? "Answer" : intent === "log" ? "Log" : "Send"}
              disabled={busy || (!draft.trim() && !attached)}
            />
          </div>
        </div>
      </form>

      {turns.length > 0 && (
        <button
          type="button"
          className="t-micro fms-linkish"
          onClick={() => {
            log(aiEvent("cleared", "add"));
            /**
             * Cleared here, kept there.
             *
             * The record is append only and nothing in this app can remove
             * it, so clearing marks where you cleared rather than deleting
             * anything: what comes back next time is what was said after
             * that mark. Without it, clearing looked like it worked and then
             * the whole conversation reappeared on the next visit.
             *
             * The mark is per device on purpose. It is a view preference,
             * not a fact about the money, so it has no business in the
             * database.
             */
            /*
             * What is still open is thrown away first, in the record. The
             * mark is per device, so a card left open behind it came back on
             * the phone after being cleared on the laptop, and after a
             * refresh wherever the mark was lost (26 September 2026).
             */
            discardEveryOpen("Clear this view");
            forgetConversation();
            markCleared();
            setTurns([]);
          }}
        >
          {/*
            Clears the screen, not the record. The collection is append only
            at the database, so there is no gesture here that could delete
            what was said, and pretending otherwise would be a lie about
            where your data is.
          */}
          Clear this view
        </button>
      )}
    </aside>
  );
}


/**
 * One proposed row, as the form it is.
 *
 * ── Why every field is shown, including the empty ones ────────────────────
 *
 * This is an entry about to go into a ledger of real money, and a card that
 * shows four of its eleven fields is asking to be trusted about the other
 * seven. So it shows the row: the number it will take, its type, both
 * wallets, the category, the item, the amount, the fee, the status. A field
 * that is empty says so, in the colour that means "this stops it saving",
 * because knowing what is missing is the point of looking.
 *
 * ── Why it fits any width ─────────────────────────────────────────────────
 *
 * It is a two column grid that becomes one column when there is no room, and
 * every value can break inside its own cell. The panel it sits in is a fixed
 * frame that scrolls, so a card can be as tall as it likes and nothing else
 * on the page moves.
 *
 * The check is the form's own, run on every render, so the Add button
 * reflects the ledger as it stands rather than as it stood when the model
 * answered.
 */
/**
 * A blank the card already names in its "Still needs" line, said again in
 * red underneath: "Still needs one thing: the wallet it went to" and then
 * "Pick the wallet the money lands in." (owner, 27 September 2026: "fix the
 * ui its ugly"). The line says it once, and the question above the box asks.
 */
/**
 * How long the wait on screen has run, in whole seconds, from the second
 * one on: the same honest measure as Claude's own "Thinking", which a word
 * that never changes is not. Its own component, so the tick redraws one
 * line and not the whole conversation; hidden from screen readers, which
 * would otherwise read a number out every second.
 */
function Waited({ since }: { readonly since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  const seconds = Math.floor((now - since) / 1000);
  if (since <= 0 || seconds < 1) return null;
  return (
    <span className="t-caption fms-waited" aria-hidden>
      {seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`}
    </span>
  );
}

/**
 * A model's answer, with any command it tells the owner to type as a button
 * (`answerCommands.ts`): pressing it sends the command, which shows its card,
 * and nothing changes until the card is pressed as well.
 */
/*
 * Each suggested command is pressed once. Four presses of "allocate 1500 for
 * Food" made four Food cards, and three of the Parking one made three
 * (owner, 21 December 2026: "it keep creating allocation without me
 * noticing"). Once pressed it says its card is below and cannot be pressed
 * again; typing the words again still works, on purpose.
 */
const NONE_PRESSED: ReadonlySet<string> = new Set();

function AnswerWords({ text, from, held, busy, done, onCommand }: { readonly text: string; readonly from: string | undefined; readonly held: boolean; readonly busy: boolean; readonly done: ReadonlySet<string>; readonly onCommand: (command: string) => void }) {
  if (held && !text) return null;
  const commands = from && !/^this device/i.test(from) ? suggestedCommands(text) : [];
  return (
    <>
      <Rich text={commands.length > 0 ? withoutCommandLines(text, commands) : text} />
      {commands.length > 0 && (
        <div className="fms-answeractions">
          {commands.map((c) => {
            const pressed = done.has(c);
            const words = c.charAt(0).toUpperCase() + c.slice(1);
            return (
              <Button key={c} size="sm" variant="secondary" disabled={busy || pressed} iconLeft={pressed ? <Icon name="statusOk" size={16} /> : undefined} {...(pressed ? { ariaLabel: `${words}: its card is below` } : {})} onClick={() => onCommand(c)}>
                {pressed ? `${words} · card below` : words}
              </Button>
            );
          })}
        </div>
      )}
    </>
  );
}

/**
 * Under a model's answer: what the check found, always in view, and the
 * app's own figures behind it, opened when wanted.
 *
 * The owner, 10 November 2026: "the Show the app's working is so confusing
 * like i dont know what is the purpose of this like I need to expand it and
 * it just from the same model". It was a closed box over the model's name,
 * so it read as more of the model. The check is said where it can be read,
 * and the box says what it holds and who worked it out.
 */
function FigureCheck({ checked, working }: { readonly checked: AnswerCheck | undefined; readonly working: string | undefined }) {
  const said = checked ? checkWords(checked) : "";
  const off = Boolean(checked && (checked.loose.length > 0 || checked.slip));
  if (!said && !checked?.slip && !working) return null;
  /*
   * One column on every width: the check, then the figures to open under it.
   * It sat side by side in a squeezed row and opened into a narrow right
   * column (owner, 10 November 2026: "Clean the ui of those make it suitable
   * for phone and pc").
   */
  return (
    <div className="fms-figcheck">
      {said && <p className={`t-micro fms-figcheck-line${off ? " fms-figcheck-line--off" : ""}`}>{said}</p>}
      {checked?.slip && <p className="t-micro fms-figcheck-line fms-figcheck-line--off">{checked.slip}</p>}
      {working && (
        <details className="fms-figcheck-more">
          <summary className="t-micro">
            <span className="fms-figcheck-mark" aria-hidden />
            See the figures behind this answer
          </summary>
          <div className="fms-figcheck-body">
            <p className="t-micro fms-figcheck-lead">Worked out on this device from your ledger, not by the AI. The answer above was written from these, and each of its peso figures was checked against them.</p>
            <div className="t-caption">
              <Rich text={working} />
            </div>
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * An allocation's one-line summary ("Gym, ₱560.00 for November 2026 (₱70.00
 * a time, 8 times), paid from Cash", `lineSummary`) in its parts, for the
 * card; null when it reads otherwise, and the line is then shown as it is.
 */
function summaryParts(value: string): { readonly amount: number; readonly pace: string; readonly rest: string } | null {
  const m = /^(.+?), ₱([\d,]+\.\d{2}) for ([A-Z][a-z]+ \d{4})(?: \(([^)]*)\))?(?:, ((?:every month|until|from|for)[^,]*))?(?:, paid from (.+))?$/.exec(value.trim());
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const amount = Math.round(Number(m[2].replace(/,/g, "")) * 100);
  const rest = [m[1], m[5] ?? m[3], m[6] ? `paid from ${m[6]}` : ""].filter(Boolean).join(" · ");
  return { amount, pace: m[4] ?? "", rest };
}

/** An allocation card's words without what its rows already show: the change said again, and that nothing is saved yet. */
function settleCardWords(words: string): string {
  const effect = /\s(?=It sets aside|Safe to spend this month is unchanged)/.exec(words);
  const rest = /^Change\s/.test(words) && effect ? words.slice(effect.index + 1) : words;
  return rest.replace(/\s*Nothing is saved until you press [^.]+\.\s*$/, "").trim();
}

/** The line under an answer: "this device" said as a sentence; a model's name as it is. */
function answeredBy(from: string): string {
  if (from === "this device") return "Answered on this device";
  const because = /^this device, because (.+)$/.exec(from);
  return because ? `Answered on this device: ${because[1]?.replace(/\.$/, "")}.` : from;
}

const RESTATES_BLANK: ReadonlySet<string> = new Set([
  "Pick the wallet the money goes to.",
  "Pick the wallet the money comes from.",
  "Pick a date.",
]);

/** One labelled field on a card, on a computer's screen. `money` renders as money (rule D4). */
interface Detail {
  readonly label: string;
  readonly value: string;
  readonly money?: number;
  readonly missing?: boolean;
  readonly full?: boolean;
}

/** Where an open card stands: what the batch bar groups it under, in the same words on the card. */
type Standing = "ready" | "question" | "check" | "ledger" | "repeat";
const STANDING_ORDER: readonly Standing[] = ["ready", "question", "check", "ledger", "repeat"];
const STANDING_WORDS: Readonly<Record<Standing, string>> = {
  ready: "Ready to add",
  question: "Needs your answer",
  check: "Needs a fix on the card",
  ledger: "Already in your ledger",
  repeat: "Same as a card above",
};

/** The same, in a few words, for the folded bar on a phone: "1 ready · 4 already in". */
const STANDING_SHORT: Readonly<Record<Standing, string>> = {
  ready: "ready",
  question: "to answer",
  check: "to fix",
  ledger: "already in",
  repeat: "repeated",
};

/** "Sep 26": the day of a row in the batch bar's list, where the year is the same for all of them. */
function shortDay(date: string): string {
  const month = Number(date.slice(5, 7));
  return `${(MONTH_NAMES[month - 1] ?? "").slice(0, 3)} ${Number(date.slice(8, 10))}`;
}

/** "card 4", "cards 1 and 2", "cards 3, 5, 6 and 7", and past six "cards 1, 2, 3, 4, 5 and 9 more". */
function cardsWord(places: readonly number[]): string {
  if (places.length === 1) return `card ${places[0]}`;
  if (places.length > 6) return `cards ${places.slice(0, 5).join(", ")} and ${places.length - 5} more`;
  return `cards ${places.slice(0, -1).join(", ")} and ${places[places.length - 1]}`;
}

function ProposalCard({
  offered,
  sink,
  reference,
  limitNote = null,
  hostRef,
  alreadyInLedger,
  repeatOfCard,
  place,
  wide = false,
  recordNumber,
  onChange,
  onChangeAll,
  onAdd,
  onUse,
  onDiscard,
  onTeach,
}: {
  offered: Offered;
  sink: ProposalSink;
  reference: ReferenceLists;
  /** The entry against its kind's limit, as the Add form says it (`limitLine`). */
  limitNote?: { readonly text: string; readonly over: boolean } | null;
  /** So the panel can measure this card and hold it still when it changes. */
  hostRef: (el: HTMLDivElement | null) => void;
  /** Rows in the ledger this card looks like it repeats. Usually empty. */
  alreadyInLedger: readonly Duplicate[];
  /**
   * The number to print.
   *
   * An open card shows the number it would get, counting the cards above it
   * that are also waiting. A settled one shows the number it actually got.
   * Reading `sink.nextRecordNumber` directly showed every card in a batch the
   * same figure, and went on changing it after the row was saved.
   */
  recordNumber: number;
  /** The entry an earlier card already holds, when this one repeats it. */
  repeatOfCard?: Draft | undefined;
  /** Its number among the open cards, and where it stands, in the batch bar's words. Absent for a card on its own. */
  place?: { readonly at: number; readonly of: number; readonly standing: Standing; readonly twin?: number | undefined } | undefined;
  /** A computer's screen: every field labelled, and a copy set beside the row it repeats. */
  wide?: boolean;
  onChange: (draft: Draft) => void;
  /** Absent when this is the only open card, so there is nothing to apply it to. */
  onChangeAll?: ((draft: Draft) => void) | undefined;
  onAdd: () => void;
  onUse: () => void;
  onDiscard: () => void;
  /** A training card: keep it as an example of this kind instead of adding it. */
  onTeach?: ((kind: PaperKind) => void) | undefined;
}) {
  const { proposal, state } = offered;
  /** The kind of paper a training card says it is, changeable before Teach. */
  const [paperKind, setPaperKind] = useState<PaperKind>(offered.paper?.kind ?? "receipt");
  const kindPickerId = useId();
  const teaching = offered.paper?.teach === true && onTeach !== undefined;
  /**
   * What is on the card: the form while it is following it, and otherwise
   * what was read. Everything below reads this one binding, so the fields,
   * the checks, the duplicate warning and the figure on the button cannot
   * disagree with each other.
   */
  const draft = offered.live ?? proposal.draft;
  // Only the notes that still describe the card: an edited kind drops "Booked as" the old one (`cardNotes.ts`).
  const shownNotes = currentNotes(proposal.adjustments, draft);
  /** The form has been changed since this was read, so there is an undo to offer. */
  const changedInForm =
    offered.live !== undefined &&
    JSON.stringify(offered.live) !== JSON.stringify(proposal.draft);
  const check = sink.check(draft);

  /**
   * Extra zeros take a second tap.
   *
   * The Add form asks before saving an amount far larger than anything of its
   * kind. A card saved it on the first tap with the warning printed above it,
   * which is all it took for PHP 1,000,000.00 to land in the income line. The
   * first tap now only says the figure was read; the second adds it.
   */
  const [sure, setSure] = useState(false);
  /** A card already in the ledger shows as one line until the owner asks to see all of it. */
  const [unfolded, setUnfolded] = useState(false);
  const cardTotal = (draft.amount ?? 0) + draft.fee;
  const askFirst = check.unusual !== undefined && !sure;
  const addLabel = askFirst
    ? `Check ${formatMoney(cardTotal)} first`
    : check.unusual !== undefined
      ? `Yes, add ${formatMoney(cardTotal)}`
      : "Add to ledger";
  const pressAdd = (): void => {
    if (askFirst) setSure(true);
    else onAdd();
  };
  // Stable and unique per card, so each label points at its own select.
  const pickerId = useId();
  const itemPickerId = useId();
  const toPickerId = useId();

  /**
   * A discarded card goes. A settled one stays.
   *
   * Sending a card to the form used to replace it with one line of text, so
   * the entry you had just asked to look at vanished at the moment you asked
   * to look at it. It stays now, showing the same fields, with the buttons
   * replaced by what happened to it.
   */
  if (state === "discarded") {
    // What it was, not only that it went (domain/discarded.ts).
    const gone = discardedWords(draft);
    return (
      <div ref={hostRef} className="fms-turn fms-discarded">
        <span className="t-caption">
          <span className="t-body-strong">Discarded, not added:</span> {gone.what}
        </span>
        {gone.detail && <span className="t-micro">{gone.detail}</span>}
      </div>
    );
  }

  const settled = state !== "open";
  const flow = draft.flow || "Spending";

  /**
   * The wallet, pickable on the card.
   *
   * Eight rows off one screenshot cannot be resolved by a conversation that
   * holds one question at a time. Each card carries its own, and "for all of
   * them" exists because a statement screenshot is one account and saying so
   * eight times is seven taps too many.
   */
  const accounts = [...reference.wallets, ...reference.savings];
  /**
   * Which end of this row the owner picks.
   *
   * Spending has one wallet, Revenue has one, and a Transfer has two but only
   * ever one blank at a time by the time a card is shown. The row stays on an
   * open card even once it is filled, so a wrong wallet can be corrected and
   * so "same for all" is still reachable.
   */
  const walletField: "fromWallet" | "toWallet" = flow === "Revenue" ? "toWallet" : "fromWallet";
  const walletLabel = flow === "Revenue" ? "Which wallet received it" : "Which wallet paid";
  /** A transfer that left the accounts has no destination to show or ask for. */
  const moneySend = flow === "Transfer" && draft.sentOut === true;

  /**
   * The item, when the card is missing one and the flow has the field.
   *
   * Spending and Revenue both classify by item and neither total works
   * without it. Transfer and Debt do not have one, so nothing is asked.
   */
  const itemChoices =
    flow === "Spending" || flow === "Revenue" ? itemsFor(flow, draft.category, reference) : [];
  // Empty, or a kind on none of their lists (a card kept from before 3 October 2026): picked from theirs.
  const needsItem = itemChoices.length > 0 && (draft.item.trim() === "" || !itemOnList(draft, reference));

  /**
   * Where a transfer went, which the card could not ask.
   *
   * ── The row that could not be saved ────────────────────────────────────
   *
   * "Sent money via InstaPay, PHP 130.00" came off a statement as a Transfer
   * from Maya with no destination. The card asked which wallet *paid*, which
   * was already filled in, and printed "Pick the wallet the money lands in"
   * in the colour that means this stops it saving. There was no control for
   * that field anywhere on the card. The only exit was Discard.
   *
   * Worse, the answer was usually not an account at all. Money sent to
   * another person leaves the accounts entirely, which this ledger calls a
   * Money Send: a blank destination books the whole amount as spending, a
   * named one books only the fee. The form has always offered that choice.
   * The card never did, so a card could not express the commonest kind of
   * transfer there is.
   *
   * `SOMEONE_ELSE` is a label, never a wallet name. Choosing it sets the flag
   * the ledger actually reads and leaves the destination blank.
   */
  const needsDestination = flow === "Transfer" && !moneySend && draft.toWallet.trim() === "";
  /*
   * How sure the reading is, in words that fit where it came from. "Hard to
   * read" was printed on a card for the typed words "6 peosos unknown
   * spending" (owner, 28 September 2026: "whats the 'Hard to read' in
   * there??"). A picture can be hard to read; a sentence can only leave the
   * reading unsure. Nothing is said when it is sure.
   */
  const fromPicture = readOffPicture(proposal);
  const confidence =
    proposal.confidence === "high"
      ? "clear"
      : proposal.confidence === "medium"
        ? fromPicture ? "mostly clear in the picture" : "fairly sure"
        : fromPicture ? "hard to make out in the picture" : "unsure, check it";

  /** The summary's words: which kind, what it was, and the facts worth a glance. */
  const flowTone = flow === "Revenue" ? "revenue" : flow === "Transfer" ? "transfer" : flow === "Debt" ? "debt" : "spending";
  // Cash taken out says so: a transfer, grey as one, named as the owner names it (2 December 2026).
  const kindWord = draft.behalf ? "On behalf" : flow === "Transfer" && draft.status === "Withdrawn" ? "Withdrawal" : flow;
  const listed = draft.category === "Bills" || draft.category === "Subscriptions" ? `${draft.category === "Bills" ? "Bill" : "Subscription"}: ` : "";
  const what =
    flow === "Transfer"
      ? `${draft.fromWallet || "?"} to ${moneySend ? "someone else" : draft.toWallet || "?"}`
      : flow === "Debt"
        ? draft.item || "Debt"
        : draft.item.trim()
          ? `${listed}${draft.item}`
          : flow === "Revenue"
            ? "What was it?"
            : "What was it for?";
  const whatMissing = (flow === "Spending" || flow === "Revenue") && !draft.item.trim();
  const walletShown = flow === "Revenue" ? draft.toWallet : flow === "Transfer" ? "" : draft.fromWallet;
  const meta = [
    flow === "Transfer" ? "" : walletShown ? `${flow === "Revenue" ? "Into" : "From"} ${walletShown}` : "No wallet yet",
    // An entry over several days says both ends (`covers.ts`).
    draft.coversTo && draft.coversTo > draft.date ? `${formatMedium(draft.date)} to ${formatMedium(draft.coversTo)}` : formatMedium(draft.date),
    draft.fee > 0 ? `${formatMoney(draft.fee)} fee` : "",
    state === "added" ? `Added as #${String(recordNumber).padStart(4, "0")}` : state === "used" ? "In the form" : "",
    !settled && confidence !== "clear" ? confidence : "",
  ].filter(Boolean);
  /** The wallet read is in doubt: a statement's own account, or a name that is not one of yours. */
  const walletDoubt = proposal.adjustments.some((a) => /reads as|not one of your accounts|which wallet|statement/i.test(a));

  /**
   * Every field worth reading, labelled, for a screen with room for them.
   * The phone shows the same facts as one line under the headline.
   */
  const pad = (n: number): string => `#${String(n).padStart(4, "0")}`;
  const details: readonly Detail[] = [
    { label: draft.coversTo && draft.coversTo > draft.date ? "Days" : "Date", value: draft.coversTo && draft.coversTo > draft.date ? `${formatMedium(draft.date)} to ${formatMedium(draft.coversTo)}` : formatMedium(draft.date) },
    { label: "Status", value: draft.status || "Not set" },
    ...(flow === "Transfer"
      ? [
          { label: "From", value: draft.fromWallet || "Not picked", missing: !draft.fromWallet },
          { label: "To", value: moneySend ? "Someone else" : draft.toWallet || "Not picked", missing: !moneySend && !draft.toWallet },
        ]
      : flow === "Debt"
        ? [
            { label: draft.behalf ? "For" : "Line", value: draft.item || "Not picked", missing: !draft.item && !draft.debtId },
            { label: "Movement", value: draft.debtEffect ? effectLabel(draft.debtEffect) : "Not said", missing: !draft.debtEffect },
            ...(draft.fromWallet ? [{ label: "From", value: draft.fromWallet }] : []),
            ...(draft.toWallet ? [{ label: "Into", value: draft.toWallet }] : []),
          ]
        : [
            { label: flow === "Revenue" ? "Into" : "From", value: walletShown || "Not picked", missing: !walletShown },
            { label: "Category", value: draft.category || flow },
            { label: "Item", value: draft.item.trim() || "Not picked", missing: !draft.item.trim() },
          ]),
    { label: "Fee", value: "", money: draft.fee },
    ...(draft.fee > 0 && draft.amount !== null ? [{ label: "Total", value: "", money: draft.amount + draft.fee }] : []),
    { label: state === "added" ? "Added as" : "Saves as", value: state === "used" ? "In the form" : pad(recordNumber) },
    ...(!settled && confidence !== "clear" ? [{ label: "Check", value: confidence }] : []),
    ...(draft.description.trim() ? [{ label: "Description", value: draft.description, full: true }] : []),
    ...(draft.notes ? [{ label: "Notes", value: draft.notes, full: true }] : []),
  ];
  const detailGrid = (
    <dl className="fms-pdetails">
      {details.map((d) => (
        <div key={d.label} className={d.full ? "fms-pdetail fms-pdetail--full" : "fms-pdetail"}>
          <dt className="t-micro">{d.label}</dt>
          <dd className="t-caption" style={d.missing ? { color: "var(--over)" } : undefined}>
            {d.money !== undefined ? <Money value={d.money} size="s" /> : d.value}
          </dd>
        </div>
      ))}
    </dl>
  );

  /** Its number and standing, in the batch bar's words, so "cards 3, 5 and 6" in the bar is these cards. */
  const placeLine = place ? (
    <p className="t-micro fms-cardplace">
      <span className="t-body-strong">
        Card {place.at} of {place.of}
      </span>
      {" · "}
      {place.standing === "repeat" && place.twin ? `Same as card ${place.twin}` : STANDING_WORDS[place.standing]}
    </p>
  ) : null;

  const summaryTop = (
    <div className="fms-proposalsum-top">
      <span className={`fms-proposalkind fms-proposalkind--${flowTone}`}>{kindWord}</span>
      <span className="t-body-strong fms-proposalsum-what" style={whatMissing ? { color: "var(--over)" } : undefined}>
        {what}
      </span>
      {draft.amount === null ? (
        <span className="t-body-strong" style={{ color: "var(--over)" }}>
          No amount
        </span>
      ) : (
        <span className="t-body-strong fms-proposalmoney">{formatMoney(draft.amount)}</span>
      )}
    </div>
  );

  /*
   * Already got this one: one line, not a new entry.
   *
   * The owner, 27 September 2026, of a Maya history where four of seven rows
   * were already saved: "it cant recognized the data that allready added. it
   * just give me the entry". Each of those was a full card with a warning at
   * the bottom, the same as a new one. Now it says which row it is, first,
   * and the card behind it is one tap away. Nothing is decided for the
   * owner: "Add anyway" is right there for the second coffee of the day.
   */
  const copyOf = alreadyInLedger[0];
  if (!settled && !unfolded && (copyOf || repeatOfCard)) {
    const number = (n: number): string => `#${String(n).padStart(4, "0")}`;
    const where = (from: string, to: string): string => (from && to ? `${from} to ${to}` : to ? `into ${to}` : from ? `out of ${from}` : "");
    const line = copyOf
      ? `${copyOf.certainty === "same" ? "Saved as" : "Looks like"} ${number(copyOf.row.recordNumber)}, ${formatMedium(copyOf.row.date)}: ${[
          copyOf.row.item || copyOf.row.type,
          copyOf.row.description.trim().toLowerCase() === (copyOf.row.item || copyOf.row.type).toLowerCase() ? "" : copyOf.row.description,
          where(copyOf.row.fromWallet, copyOf.row.toWallet),
        ]
          .filter(Boolean)
          .join(", ")}.${alreadyInLedger.length > 1 ? ` Also like ${alreadyInLedger.slice(1).map((d) => number(d.row.recordNumber)).join(" and ")}.` : ""}`
      : `A card above already says this${place?.twin ? ` (card ${place.twin})` : ""}: the same day, amount and kind.`;
    const otherKind = copyOf && copyOf.row.type !== flow;
    /*
     * On a computer, this card and the row it repeats side by side, field by
     * field, with what differs marked: which of them is right is then a
     * glance, not a sentence to unpick.
     */
    const theirs = copyOf
      ? { title: `${number(copyOf.row.recordNumber)} in your ledger`, date: copyOf.row.date, kind: copyOf.row.type, item: copyOf.row.item, from: copyOf.row.fromWallet, to: copyOf.row.toWallet, amount: copyOf.row.amount, fee: copyOf.row.fee, description: copyOf.row.description }
      : repeatOfCard
        ? { title: place?.twin ? `Card ${place.twin}` : "The card above", date: repeatOfCard.date, kind: repeatOfCard.flow || "Spending", item: repeatOfCard.item, from: repeatOfCard.fromWallet, to: repeatOfCard.toWallet, amount: repeatOfCard.amount ?? 0, fee: repeatOfCard.fee, description: repeatOfCard.description }
        : null;
    const kindOfRow = (kind: string, item: string): string => (item ? `${kind}, ${item}` : kind);
    const compare = theirs
      ? [
          { label: "Date", mine: formatMedium(draft.date), other: formatMedium(theirs.date) },
          { label: "Kind", mine: kindOfRow(flow, draft.item), other: kindOfRow(theirs.kind, theirs.item) },
          { label: "Wallet", mine: where(draft.fromWallet, moneySend ? "someone else" : draft.toWallet) || "Not picked", other: where(theirs.from, theirs.to) || "None" },
          { label: "Amount", mine: formatMoney(draft.amount ?? 0), other: formatMoney(theirs.amount), money: [draft.amount ?? 0, theirs.amount] as const },
          { label: "Fee", mine: formatMoney(draft.fee), other: formatMoney(theirs.fee), money: [draft.fee, theirs.fee] as const },
          { label: "Description", mine: draft.description || "None", other: theirs.description || "None" },
        ]
      : [];
    const differing = compare.filter((r) => r.mine.toLowerCase() !== r.other.toLowerCase());
    const splitMatch = Boolean(copyOf?.also?.length);
    return (
      <div ref={hostRef} tabIndex={-1} className="fms-proposal fms-proposal--copy">
        {placeLine ?? <p className="t-micro fms-cardplace">{copyOf ? "Already in your ledger" : "Same as a card above"}</p>}
        <div className="fms-proposalsum">
          {summaryTop}
          {!wide && <p className="t-caption fms-proposalsum-meta">{[formatMedium(draft.date), draft.description].filter(Boolean).join(" · ")}</p>}
        </div>
        {/*
          Only what differs. With every field side by side, a receipt sent
          twice showed "Reed diffuser" beside "reed diffuser" and read as the
          description written twice (28 September 2026). When nothing
          differs, one line says so; a line matched by two rows names both.
        */}
        {wide && theirs && !splitMatch && differing.length > 0 ? (
          <table className="fms-cmp">
            <thead>
              <tr>
                <th scope="col" className="t-micro">
                  <span className="sr-only">Field</span>
                </th>
                <th scope="col" className="t-micro">
                  This card
                </th>
                <th scope="col" className="t-micro">
                  {theirs.title}
                </th>
              </tr>
            </thead>
            <tbody>
              {differing.map((r) => {
                return (
                  <tr key={r.label} className="fms-cmp-diff">
                    <th scope="row" className="t-micro">
                      {r.label}
                      <span className="fms-cmp-flag">differs</span>
                    </th>
                    <td className="t-caption">{r.money ? <Money value={r.money[0]} size="s" /> : r.mine}</td>
                    <td className="t-caption">{r.money ? <Money value={r.money[1]} size="s" /> : r.other}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="t-caption fms-copyline">
            {splitMatch && copyOf
              ? `${duplicateHeadline(copyOf)} ${copyOf.evidence[0] ?? ""}`
              : theirs && differing.length === 0
                ? `${line} Everything on this card matches it.`
                : line}
          </p>
        )}
        {wide && theirs && !splitMatch && differing.length > 0 && differing.length < compare.length && (
          <p className="t-micro fms-proposalnote">The {compare.length - differing.length === 1 ? "other field matches" : `other ${compare.length - differing.length} fields match`}.</p>
        )}
        {otherKind && !splitMatch && (
          <p className="t-micro fms-proposalnote">
            It is filed there as {copyOf.row.type}
            {copyOf.row.item ? `, ${copyOf.row.item}` : ""}, and this reads as {flow}. If the kind there is wrong, open {number(copyOf.row.recordNumber)} in the Database and fix it there.
          </p>
        )}
        <div className="fms-proposalactions">
          <Button size="sm" onClick={onDiscard}>
            Skip it
          </Button>
          <Button size="sm" disabled={!check.ok} onClick={pressAdd}>
            {check.ok ? "Add anyway" : "Add anyway (fix it first)"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setUnfolded(true)}>
            Show the card
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div ref={hostRef} tabIndex={-1} className={settled ? "fms-proposal fms-proposal--settled" : "fms-proposal"}>
      {!settled && placeLine}
      {/*
        What it is, in three lines: the kind, what it was and the amount;
        the description; the wallet, the day and anything unusual.

        It was ten labelled fields in a grid (record number, type, date, from
        wallet, category, item, amount, fee, description, status), a phone
        screen for one entry, and the owner said it was too crowded to read
        on a phone (27 September 2026). The names are the form's and the
        database's; only the ones that say something are shown.
      */}
      <div className="fms-proposalsum">
        {summaryTop}
        {wide ? (
          detailGrid
        ) : (
          <>
            {draft.description.trim() && <p className="t-caption fms-proposalsum-desc">{draft.description}</p>}
            <p className="t-caption fms-proposalsum-meta">{meta.join(" · ")}</p>
            {draft.notes && <p className="t-caption fms-proposalsum-desc">{draft.notes}</p>}
          </>
        )}
      </div>

      {!settled && flow !== "Transfer" && (walletDoubt || !draft[walletField]) && (
        <div className="fms-proposalpick">
          <label className="t-micro fms-pfieldlabel" htmlFor={pickerId}>
            {walletLabel}
          </label>
          <select
            id={pickerId}
            className="t-caption fms-proposalselect"
            value={draft[walletField]}
            onChange={(e) => onChange({ ...draft, [walletField]: e.target.value })}
          >
            <option value="">Pick one</option>
            {accounts.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          {draft[walletField] && onChangeAll && (
            <button
              type="button"
              className="t-micro fms-linkish"
              onClick={() => onChangeAll(draft)}
              title="Put this wallet on every other card that still needs one"
            >
              Same for all
            </button>
          )}
        </div>
      )}

      {/*
        A card that needs an item has to offer one.
        
        The card marked Item as "you pick" in the red that means this stops it
        saving, and then the only control on it was a wallet picker. The owner
        wrote it down: "error in entry like its say item but in which wallet it
        say wallet instead of item". There was no way to answer the question
        being asked, so the card was unsaveable and the only exit was Discard.
        
        Shown only when it is missing, and only where an item is a field at
        all: a Transfer has none, and a card that already read one correctly
        does not need a picker for it.
      */}
      {!settled && (needsDestination || moneySend) && (
        <div className="fms-proposalpick">
          <label className="t-micro fms-pfieldlabel" htmlFor={toPickerId}>
            Where it went
          </label>
          <select
            id={toPickerId}
            className="t-caption fms-proposalselect"
            value={moneySend ? SOMEONE_ELSE : draft.toWallet}
            onChange={(e) => {
              const picked = e.target.value;
              onChange(
                picked === SOMEONE_ELSE
                  ? { ...draft, toWallet: "", sentOut: true }
                  : { ...draft, toWallet: picked, sentOut: false },
              );
            }}
          >
            <option value="">Pick one</option>
            {accounts
              .filter((a) => a !== draft.fromWallet)
              .map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            <option value={SOMEONE_ELSE}>{SOMEONE_ELSE}</option>
          </select>
        </div>
      )}

      {!settled && needsItem && (
        <div className="fms-proposalpick">
          <label className="t-micro fms-pfieldlabel" htmlFor={itemPickerId}>
            {flow === "Revenue" ? "Where it came from" : "What it was for"}
          </label>
          <select
            id={itemPickerId}
            className="t-caption fms-proposalselect"
            value={itemChoices.includes(draft.item) ? draft.item : ""}
            onChange={(e) => onChange({ ...draft, item: e.target.value })}
          >
            <option value="">Pick one</option>
            {itemChoices.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      )}

      {shownNotes.length > 0 && (
        <div className="fms-proposalnotes">
          {shownNotes.map((a) => (
            <p key={a} className="t-micro fms-proposalnote">
              {a}
            </p>
          ))}
        </div>
      )}

      {/*
        Only while it is open. A saved card is checked against a ledger that
        now holds its own row, so "This puts Maya at ... Save anyway?" read
        as saving it a second time (4 October 2026, the phone scenario).
      */}
      {!settled && [...new Set(check.problems)].filter((p) => !RESTATES_BLANK.has(p)).map((p) => (
        <p key={p} className="t-micro fms-proposalnote fms-proposalnote--stop">
          {p}
        </p>
      ))}
      {/* Each once: the same warning twice made two rows with one key, and said nothing more (17 November 2026 robot). */}
      {!settled && [...new Set(check.warnings)].map((w) => (
        <p key={w} className="t-micro fms-proposalnote fms-proposalnote--warn">
          {w}
        </p>
      ))}
      {!settled && limitNote && (
        <p className={limitNote.over ? "t-micro fms-proposalnote fms-proposalnote--warn" : "t-micro fms-proposalnote"}>{limitNote.text}</p>
      )}

      {/*
        Already got this one.

        Shown on an open card only. Once a card is decided the warning has
        done its work, and a saved row carrying "this might be a duplicate"
        for the rest of the session is an alarm about a settled question.

        It sits directly above the buttons because that is the last thing
        read before pressing one. Nothing is disabled: the evidence is here so
        the owner can tell in two seconds whether it is a repeat or a genuine
        second purchase, and only the owner knows which.
      */}
      {!settled && repeatOfCard !== undefined && (
        <div className="fms-dupe">
          <p className="t-micro fms-dupehead">A card above already says this.</p>
          <p className="t-micro fms-dupeline">
            {repeatOfCard.date} {repeatOfCard.item || repeatOfCard.flow || "entry"},{" "}
            {formatMoney(repeatOfCard.amount ?? 0)}
            {repeatOfCard.fromWallet ? ` out of ${repeatOfCard.fromWallet}` : ""}
            {repeatOfCard.toWallet ? ` into ${repeatOfCard.toWallet}` : ""}.
          </p>
          <p className="t-micro fms-dupeline">
            Same date, same amount, same thing. If the receipt went up twice, discard this one.
          </p>
        </div>
      )}

      {!settled && repeatOfCard === undefined && alreadyInLedger.length > 0 && (
        <div className="fms-dupe">
          {/*
            Three identical rows are one warning, not three.

            The reasons are printed once per group rather than once per row:
            when the matched rows are identical, so are their reasons, and
            the card was repeating five lines three times over. See
            `groupDuplicates`.
          */}
          {groupDuplicates(alreadyInLedger).map((group) => (
            <div key={group.rows.map((d) => d.row.id).join()}>
              <p className="t-micro fms-dupehead">{group.headline}</p>
              <p className="t-micro fms-dupeline">
                {group.rows[0]!.row.date} {group.rows[0]!.row.item || group.rows[0]!.row.type}
                {group.rows[0]!.row.description ? `, ${group.rows[0]!.row.description}` : ""}
              </p>
              <ul className="fms-dupewhy">
                {group.evidence.map((line) => (
                  <li key={line} className="t-micro fms-dupeline">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="t-micro fms-dupeline">
            Add it anyway if you really paid twice. Nothing here is blocked.
          </p>
        </div>
      )}

      {settled ? (
        <>
          <p className="t-micro fms-proposalfrom">
            {state === "taught"
              ? `Taught as ${PAPER_WORDS[offered.paper?.kind ?? "receipt"]}. Nothing was added to the ledger.`
              : state === "added"
              ? "Saved to the ledger. It is in the Database and in the activity trail."
              : changedInForm
                ? "Following the form beside this, which no longer matches what I read. Put the original back to undo what changed there."
                : "Following the form beside this: whatever you change there shows here. Check it and press Save transaction."}
          </p>
          {/*
            A way back.

            Pressing Edit first and then Clear on the form emptied the form
            and left this card with no buttons: the entry was on screen and
            there was no way to get it back. The card keeps what it read, so
            it can always load it again.
          */}
          {state === "used" && (
            <div className="fms-proposalactions">
              <Button size="sm" onClick={onUse}>
                {changedInForm ? "Put the original back" : "Put back in the form"}
              </Button>
              <Button size="sm" variant="primary" disabled={!check.ok} onClick={pressAdd}>
                {addLabel}
              </Button>
              <Button size="sm" onClick={onDiscard}>
                Discard
              </Button>
            </div>
          )}
        </>
      ) : teaching ? (
        <>
          {/*
            Training, not adding: the owner sent this picture to teach the
            reader ("train", "don't add"). Teach keeps it as an example of
            the kind picked here, filed as the card says; nothing is saved
            to the ledger (domain/paperMemory.ts).
          */}
          <p className="t-micro fms-proposalnote">Training: nothing is added to the ledger. Fix the kind, the account or the item here if they are wrong, then teach it.</p>
          <label className="t-micro fms-pfieldlabel" htmlFor={kindPickerId}>
            Kind of paper
          </label>
          <select id={kindPickerId} className="t-caption fms-proposalselect" value={paperKind} onChange={(e) => setPaperKind(e.target.value as PaperKind)}>
            {PAPER_KINDS.map((k) => (
              <option key={k} value={k}>
                {PAPER_WORDS[k].replace(/^an? /, "").replace(/^./, (c) => c.toUpperCase())}
              </option>
            ))}
          </select>
          <div className="fms-proposalactions">
            <Button size="sm" variant="primary" onClick={() => onTeach?.(paperKind)}>
              Teach this
            </Button>
            <Button size="sm" onClick={onDiscard}>
              Discard
            </Button>
          </div>
          <p className="t-micro fms-proposalfrom">From {proposal.sourceRef}</p>
        </>
      ) : (
        <>
          <div className="fms-proposalactions">
            <Button size="sm" variant="primary" disabled={!check.ok} onClick={pressAdd}>
              {addLabel}
            </Button>
            <Button size="sm" onClick={onUse}>
              Edit first
            </Button>
            <Button size="sm" onClick={onDiscard}>
              Discard
            </Button>
          </div>
          <p className="t-micro fms-proposalfrom">From {proposal.sourceRef}</p>
        </>
      )}
    </div>
  );
}

/**
 * One labelled value.
 *
 * A required field left empty is shown in the "stops it saving" colour with
 * the words that say what to do, rather than as an empty cell you have to
 * notice.
 */
function Field({
  label,
  value,
  required,
  mono,
}: {
  label: string;
  value: string;
  required?: boolean;
  mono?: boolean;
}) {
  const missing = !value.trim();
  return (
    <div className="fms-pfield">
      <dt className="t-micro fms-pfieldlabel">{label}</dt>
      <dd
        className={mono && !missing ? "t-caption fms-proposalmoney" : "t-caption"}
        style={{
          margin: 0,
          color: missing ? (required ? "var(--over)" : "var(--ink-3)") : "var(--ink)",
        }}
      >
        {value.trim() || (required ? "you pick" : "none")}
      </dd>
    </div>
  );
}

/**
 * The rows a sentence about deleting or restoring turned up.
 *
 * Every one is shown whole, with what matched, and every one has its own
 * button. Nothing here acts on more than one at a time and nothing acts
 * without being pressed: a sentence is evidence about which row was meant,
 * not permission to remove it.
 */
/** Saved entries about to change, each shown before and after. */
function ChangeCard({
  turn,
  onApply,
  onDiscard,
  onOpen,
  onPutBack,
}: {
  turn: Changing;
  onApply: () => void;
  onDiscard: () => void;
  onOpen: (row: Transaction) => void;
  /** An applied change undone from its own card, any time later (`putBackRows`). */
  onPutBack?: () => void;
}) {
  const { plan, state } = turn;
  const number = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
  return (
    <div className="fms-proposal">
      <div className="fms-proposalhead">
        <span className="t-label" style={{ color: "var(--ink-2)" }}>
          {turn.title ?? (plan.rows.length === 1 ? "Change one entry" : `Change ${plan.rows.length} entries`)}
        </span>
        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
          {state === "applied" ? "changed" : state === "discarded" ? "left as it was" : "nothing is changed yet"}
        </span>
      </div>
      {turn.note && <p className="t-caption fms-changenote">{turn.note}</p>}
      {turn.onlyIf && state === "open" && <p className="t-caption fms-changeonlyif">Apply this only if {turn.onlyIf}.</p>}
      <ul className="fms-changelist">
        {plan.rows.map((r) => (
          <li key={r.before.id} className="fms-changerow">
            <span className="t-body-strong">
              {number(r.before)} {r.before.item || r.before.description || r.before.type}
            </span>
            <span className="t-caption" style={{ color: "var(--ink-2)" }}>
              {changeWords(r)}
            </span>
            {state === "open" && plan.rows.length === 1 && (
              <button type="button" className="t-micro fms-linkish" onClick={() => onOpen(r.after)}>
                Edit in the form instead
              </button>
            )}
          </li>
        ))}
        {plan.refused.map((r) => (
          <li key={`x${r.row.id}`} className="fms-changerow">
            <span className="t-body" style={{ color: "var(--ink-2)" }}>
              {number(r.row)} {r.row.item || r.row.description || r.row.type}
            </span>
            <span className="t-caption" style={{ color: "var(--warn)" }}>
              {r.reason}
            </span>
          </li>
        ))}
      </ul>
      {state === "open" && (
        <div className="fms-proposalactions">
          <Button size="sm" variant="primary" onClick={onApply}>
            {turn.title && /^keep|: keep it as it is$/i.test(turn.title)
              ? plan.rows.length === 1
                ? "Keep it as it is"
                : "Keep them as they are"
              : plan.rows.length === 1
                ? "Apply the change"
                : `Apply ${plan.rows.length} changes`}
          </Button>
          <Button size="sm" onClick={onDiscard}>
            Discard
          </Button>
        </div>
      )}
      {/* Applied and later found wrong: one press puts every entry back (20 October 2026). */}
      {state === "applied" && onPutBack && (
        <div className="fms-proposalactions">
          <Button size="sm" onClick={onPutBack}>
            Put it back as it was
          </Button>
        </div>
      )}
      <p className="t-micro fms-proposalfrom">
        {state === "applied"
          ? "Applied. Put it back as it was undoes it at any time, entry by entry, as long as the entry has not been edited since."
          : "A change keeps each entry's record number and goes in the activity trail. Undo is on the notice that appears when it is applied."}
      </p>
    </div>
  );
}

/** A budget about to change. */
/**
 * A file, offered rather than written.
 *
 * The same shape as every other card here: it says what the file will be and
 * waits. Nothing is downloaded until the button is pressed, because a file
 * appearing in the downloads folder because of a sentence is a surprise, and
 * this one holds the owner's whole financial history.
 */
function SettleCard({
  turn,
  canSettle,
  onSettle,
  onDiscard,
  onEdit,
}: {
  turn: Settling;
  canSettle: boolean;
  onSettle: () => void;
  onDiscard: () => void;
  /** A Planner card filled in by hand in the plan form. */
  onEdit?: (() => void) | undefined;
}) {
  const { detail, planner, owner, allocation } = turn;
  const rows = planner?.rows ?? allocation?.rows ?? [];
  /*
   * An allocation card with its Now and After rows says the change once:
   * the sentence that said it again, and "Nothing is saved until you press",
   * which the head already says, are left to the record (owner, 10 November
   * 2026: "clean the ui of this entry").
   */
  const shown = allocation && rows.length > 0 ? settleCardWords(turn.words) : turn.words;
  return (
    <div className="fms-proposal">
      <div className="fms-proposalhead">
        <span className="t-label" style={{ color: "var(--ink-2)" }}>
          {owner ? "Your details" : planner ? "Planner" : allocation ? "Allocation" : detail ? "Change a line" : "Clear a line"}
        </span>
        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
          {turn.state === "applied" ? (owner ? "saved" : planner || allocation ? "done" : detail ? "changed" : "cleared") : turn.state === "discarded" ? "left as it was" : "nothing is saved yet"}
        </span>
      </div>
      {rows.length > 0 && (
        <dl className="fms-pdetails fms-pdetails--rows">
          {rows.map((r) => {
            // An allocation said whole: the amount first, in the money face, and the rest under it.
            const line = allocation ? summaryParts(r.value) : null;
            return (
              <div key={r.label} className="fms-pdetail">
                <dt className="t-micro">{r.label}</dt>
                {line ? (
                  <dd className="fms-allocrow">
                    <span className="fms-allocrow-main">
                      <Money value={line.amount} size="s" />
                      {line.pace && <span className="t-caption">{line.pace}</span>}
                    </span>
                    <span className="t-micro fms-allocrow-sub">{line.rest}</span>
                  </dd>
                ) : (
                  <dd className="t-caption">{r.value}</dd>
                )}
              </div>
            );
          })}
        </dl>
      )}
      {detail && (
        <>
          <p className="t-body-strong" style={{ margin: 0 }}>
            {detail.label}
          </p>
          <dl className="fms-pdetails">
            <div className="fms-pdetail">
              <dt className="t-micro">Now</dt>
              <dd className="t-caption">{detail.now}</dd>
            </div>
            <div className="fms-pdetail">
              <dt className="t-micro">New</dt>
              <dd className="t-caption">{detail.then}</dd>
            </div>
          </dl>
        </>
      )}
      {allocation && rows.length > 0 ? (
        <p className={`t-caption fms-settle-effect${/below zero/.test(shown) ? " fms-settle-effect--over" : ""}`}>{shown}</p>
      ) : (
        <p className="t-body" style={{ margin: 0 }}>
          {shown}
        </p>
      )}
      {turn.state === "open" && (
        <div className="fms-proposalactions">
          {canSettle && (
            <Button size="sm" variant="primary" onClick={onSettle}>
              {turn.action}
            </Button>
          )}
          {onEdit && (
            <Button size="sm" onClick={onEdit}>
              Edit
            </Button>
          )}
          <Button size="sm" onClick={onDiscard}>
            Not now
          </Button>
        </div>
      )}
    </div>
  );
}

function ExportCard({ turn, onSave, onDiscard }: { turn: Exporting; onSave: () => void; onDiscard: () => void }) {
  const { ask, state } = turn;
  const what =
    ask.kind === "backup" ? "Backup file" : ask.kind === "csv" ? "Spreadsheet of everything" : ask.kind === "activity" ? "Activity, as a PDF" : "Statement";

  return (
    <div className="fms-proposal">
      <div className="fms-proposalhead">
        <span className="t-label" style={{ color: "var(--ink-2)" }}>
          {what}
        </span>
        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
          {state === "applied" ? "saved to this device" : state === "discarded" ? "not saved" : "nothing is saved yet"}
        </span>
      </div>
      {ask.summary && (
        <p className="t-body" style={{ margin: 0 }}>
          {ask.summary}
        </p>
      )}
      <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
        It goes to this device's downloads and nowhere else.
      </p>
      {state === "open" && (
        <div className="fms-proposalactions">
          <Button size="sm" variant="primary" onClick={onSave}>
            Save the file
          </Button>
          <Button size="sm" onClick={onDiscard}>
            Not now
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * One block of a budget change: a month, or several changed the same way.
 *
 * The card was a sentence, "November 2026: ₱12,750.00 for spending and
 * ₱1,522.00 for bills and subscriptions, was ₱0.00 and ₱0.00", and the owner
 * said it was confusing (28 September 2026). It is a table now: each part,
 * what it is and what it becomes, the total, and the difference.
 */
interface BudgetBlock {
  readonly label: string;
  readonly rows: readonly { readonly name: string; readonly was: Centavos; readonly now: Centavos }[];
  readonly total?: { readonly was: Centavos; readonly now: Centavos };
}

function budgetBlocks(plan: BudgetPlan): BudgetBlock[] {
  const { written, revisions } = plan.outcome;
  const shown: { month: number; key: string; block: Omit<BudgetBlock, "label"> }[] = [];
  revisions.forEach((r, i) => {
    const month = written[i];
    if (month === undefined) return;
    const block: Omit<BudgetBlock, "label"> =
      r.what === "limit"
        ? { rows: [{ name: `${r.name ?? "Limit"} limit`, was: r.wasLimit ?? 0, now: r.limit ?? 0 }] }
        : {
            rows: [
              { name: "Spending", was: r.wasSpending ?? 0, now: r.spending ?? 0 },
              { name: "Bills and subscriptions", was: r.wasBillsSubs ?? 0, now: r.billsSubs ?? 0 },
            ],
            total: { was: (r.wasSpending ?? 0) + (r.wasBillsSubs ?? 0), now: (r.spending ?? 0) + (r.billsSubs ?? 0) },
          };
    shown.push({ month, key: JSON.stringify(block), block });
  });
  // Months in a row that change the same way are one block: "October to December 2026, each month".
  const blocks: BudgetBlock[] = [];
  for (let i = 0; i < shown.length; ) {
    let j = i;
    while (j + 1 < shown.length && shown[j + 1]?.key === shown[i]?.key && (shown[j + 1]?.month ?? 0) === (shown[j]?.month ?? 0) + 1) j += 1;
    const first = shown[i];
    const last = shown[j];
    if (!first || !last) break;
    const label =
      first.month === last.month
        ? `${MONTH_NAMES[first.month - 1] ?? ""} ${plan.year}`
        : `${MONTH_NAMES[first.month - 1] ?? ""} to ${MONTH_NAMES[last.month - 1] ?? ""} ${plan.year}, each month`;
    blocks.push({ label, ...first.block });
    i = j + 1;
  }
  return blocks;
}

function BudgetCard({
  turn,
  raise,
  onApply,
  onDiscard,
  onEdit,
}: {
  turn: Budgeting;
  /** Asked before Apply when it raises a budget nearly or already spent (`budgetRaise.ts`). */
  raise?: string | undefined;
  onApply: () => void;
  onDiscard: () => void;
  /** Plan the card again with these figures; the reason when it cannot be, or null. */
  onEdit?: ((figures: CardFigures) => string | null) | undefined;
}) {
  const { plan, state } = turn;
  const blocks = budgetBlocks(plan);
  const skipped = plan.outcome.skipped;

  /*
   * The figures, changed on the card before Apply (3 October 2026: "make
   * sure it's editable too"). Every month on the card takes them, and the
   * table shows the change again before anything is set.
   */
  const isLimit = turn.ask?.kind === "limit";
  const first = blocks[0];
  const nowOf = (name: string): Centavos => first?.rows.find((r) => r.name === name)?.now ?? 0;
  const [editing, setEditing] = useState(false);
  const [spending, setSpending] = useState<Centavos | null>(null);
  const [billsSubs, setBillsSubs] = useState<Centavos | null>(null);
  const [limit, setLimit] = useState<Centavos | null>(null);
  const [problem, setProblem] = useState("");
  const months = plan.outcome.written.length;

  const begin = (): void => {
    setSpending(nowOf("Spending"));
    setBillsSubs(nowOf("Bills and subscriptions"));
    setLimit(first?.rows[0]?.now ?? 0);
    setProblem("");
    setEditing(true);
  };
  const update = (): void => {
    if (!onEdit) return;
    const figures: CardFigures = isLimit ? { limit: limit ?? 0 } : { spending: spending ?? 0, billsSubs: billsSubs ?? 0 };
    const why = onEdit(figures);
    if (why) {
      setProblem(why);
      return;
    }
    setEditing(false);
  };

  return (
    <div className="fms-proposal">
      <div className="fms-proposalhead">
        <span className="t-label" style={{ color: "var(--ink-2)" }}>
          Budget change
        </span>
        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
          {state === "applied" ? "set" : state === "discarded" ? "left as it was" : "nothing is changed yet"}
        </span>
      </div>
      {blocks.length === 0 ? (
        // A card stored before the table, or one with nothing to change: its words.
        <p className="t-body" style={{ margin: 0 }}>
          {plan.words}
        </p>
      ) : (
        blocks.map((b) => (
          <div key={b.label} className="fms-budgettable" role="group" aria-label={`Budget for ${b.label}`}>
            <div className="fms-budgettable-row fms-budgettable-head">
              <span className="t-body" style={{ fontWeight: 600 }}>
                {b.label}
              </span>
              <span className="t-micro">
                Now
              </span>
              <span className="t-micro">
                {state === "applied" ? "Set to" : "New"}
              </span>
            </div>
            {b.rows.map((r) => (
              <div key={r.name} className="fms-budgettable-row">
                <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                  {r.name}
                </span>
                <Money value={r.was} size="s" tone="var(--ink-3)" />
                <Money value={r.now} size="s" tone={r.now === r.was ? "var(--ink-2)" : "var(--ink)"} />
              </div>
            ))}
            {b.total && (
              <div className="fms-budgettable-row fms-budgettable-total">
                <span className="t-caption" style={{ fontWeight: 600 }}>
                  Total
                </span>
                <Money value={b.total.was} size="s" tone="var(--ink-3)" />
                <Money value={b.total.now} size="s" />
              </div>
            )}
            {b.total && b.total.now !== b.total.was && (
              <p className="t-micro fms-budgettable-diff">
                {b.total.now > b.total.was ? "Up" : "Down"} <Money value={Math.abs(b.total.now - b.total.was)} size="s" tone="var(--ink-2)" />
                {b.label.endsWith("each month") ? " a month" : ""}
              </p>
            )}
          </div>
        ))
      )}
      {skipped.length > 0 && (
        <p className="t-micro fms-proposalnote fms-proposalnote--warn">
          Left as it was, already over: {skipped.map((m) => `${MONTH_NAMES[m - 1] ?? ""} ${plan.year}`).join(", ")}.
        </p>
      )}
      {plan.outcome.refused && <p className="t-micro fms-proposalnote fms-proposalnote--warn">{plan.outcome.refused}</p>}
      {turn.note && !editing && <p className="t-micro fms-proposalnote">{turn.note}</p>}
      {raise && state === "open" && !editing && (
        <p className="t-caption fms-safe-sum-check is-short">
          <Icon name="statusWarn" size={16} />
          <span>{raise}</span>
        </p>
      )}
      {state === "open" && editing && (
        <div className="fms-budgetedit" role="group" aria-label="Change the figures">
          {isLimit && turn.ask?.kind === "limit" ? (
            <FormField label={`${turn.ask.name} limit, a month`}>
              <AmountInput value={limit} onChange={setLimit} ariaLabel={`${turn.ask.name} limit`} />
            </FormField>
          ) : (
            <>
              <FormField label="Spending, a month">
                <AmountInput value={spending} onChange={setSpending} ariaLabel="Spending budget" />
              </FormField>
              <FormField label="Bills and subscriptions, a month">
                <AmountInput value={billsSubs} onChange={setBillsSubs} ariaLabel="Bills and subscriptions budget" />
              </FormField>
              <p className="t-micro fms-budgetedit-total">
                Total <Money value={(spending ?? 0) + (billsSubs ?? 0)} size="s" />
                {months > 1 ? ", on every month on this card" : ""}
              </p>
            </>
          )}
          {problem && <p className="t-micro fms-proposalnote fms-proposalnote--stop">{problem}</p>}
          <div className="fms-proposalactions">
            <Button size="sm" variant="primary" onClick={update}>
              Update the card
            </Button>
            <Button size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {state === "open" && !editing && (
        <div className="fms-proposalactions">
          <Button size="sm" variant="primary" onClick={onApply}>
            Apply
          </Button>
          {onEdit && blocks.length > 0 && (
            <Button size="sm" onClick={begin}>
              Change the figures
            </Button>
          )}
          <Button size="sm" onClick={onDiscard}>
            Discard
          </Button>
        </div>
      )}
    </div>
  );
}

function FoundList({
  found,
  onAct,
  onActAll,
  onRestoreAll,
}: {
  found: Found;
  onAct: (id: string, how?: "bin") => void;
  onActAll: (ids: readonly string[]) => void;
  /** Every row still in the bin, out at once. Absent where several cannot be restored together. */
  onRestoreAll?: ((ids: readonly string[]) => void) | undefined;
}) {
  const { action, candidates, done, sweep } = found;
  const verb = action === "edit" ? "Edit this" : action === "bin" ? "Move to bin" : "Restore";

  /**
   * A named set gets one button, and a shortened list.
   *
   * Forty rows with a button each is not an offer, it is a chore, and the
   * point of asking for all of them was not to press forty things. Enough
   * rows are shown to recognise what is about to go, and the total is in the
   * sentence above the card.
   */
  const settledAll = candidates.length > 0 && candidates.every((c) => done.includes(c.row.id));
  const shown = sweep ? candidates.slice(0, 6) : candidates;
  const hidden = candidates.length - shown.length;

  return (
    <div className="fms-proposal">
      <div className="fms-proposalhead">
        <span className="t-label" style={{ color: "var(--ink-2)" }}>
          {found.review
            ? candidates.length === 1
              ? "One entry to review"
              : `${candidates.length} entries to review`
            : candidates.length === 1
              ? "One entry matches"
              : `${candidates.length} entries match`}
        </span>
        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
          {/* Past tense once it has happened: "nothing is deleted yet" stayed
              on screen after the rows had gone, which is a card contradicting
              itself about money. */}
          {settledAll
            ? action === "edit"
              ? "loaded into the form"
              : action === "bin"
                ? "moved to the bin"
                : "restored"
            : action === "edit"
              ? "nothing is changed yet"
              : action === "bin"
                ? "nothing is deleted yet"
                : "from the bin"}
        </span>
      </div>

      {/*
        Several rows out of the bin with one press, as the Bin screen does.
        "Restore all deleted entries from last week" offered them one at a
        time (26 October 2026).
      */}
      {action === "restore" && onRestoreAll && candidates.filter((c) => !done.includes(c.row.id)).length > 1 && (
        <div className="fms-proposalactions">
          <Button size="sm" variant="primary" onClick={() => onRestoreAll(candidates.filter((c) => !done.includes(c.row.id)).map((c) => c.row.id))}>
            Restore all {candidates.filter((c) => !done.includes(c.row.id)).length}
          </Button>
        </div>
      )}

      {sweep && action === "bin" && (
        <div className="fms-proposalactions">
          {settledAll ? (
            <p className="t-micro fms-proposalfrom" style={{ margin: 0 }}>
              All {candidates.length} moved to the bin. They are restorable from the Bin screen.
            </p>
          ) : (
            <Button
              size="sm"
              variant="danger"
              onClick={() => onActAll(candidates.map((c) => c.row.id))}
            >
              Move all {candidates.length} to bin
            </Button>
          )}
        </div>
      )}

      {shown.map(({ row, why, todo, noBin }) => {
        const settled = done.includes(row.id);
        return (
          <div key={row.id} className="fms-foundrow">
            <div className="t-caption">
              #{String(row.recordNumber).padStart(4, "0")} · {row.date} · {row.type} ·{" "}
              {row.item || row.description || "no item"} · {formatMoney(row.total)}
            </div>
            {/* A check's own sentence is shown as it is; a matched word gets "Matched on". */}
            <p className="t-micro fms-proposalnote">
              {why.some((w) => w.includes(" ") && /[.]$/.test(w))
                ? why.join(" ")
                : `Matched on ${why.map((w) => w.replace(/\.+$/, "")).join(", ")}.`}
            </p>
            {todo && todo.length > 0 && !settled && (
              <p className="t-micro fms-foundtodo">
                <strong>What to do:</strong> {todo.join(" ")}
              </p>
            )}
            {settled ? (
              <p className="t-micro fms-proposalfrom">
                {found.alsoBin
                  ? "Done. An edited entry keeps its number, and a binned one can be restored from the Bin screen."
                  : action === "edit"
                  ? "Loaded into the form beside this. Change it and press Save transaction."
                  : action === "bin"
                    ? "Moved to the bin. It is restorable from the Bin screen."
                    : "Restored. It is back in the Database."}
              </p>
            ) : sweep ? null : found.alsoBin && !noBin ? (
              <div className="fms-proposalactions">
                <Button size="sm" onClick={() => onAct(row.id)}>
                  {verb}
                </Button>
                <Button size="sm" variant="danger" onClick={() => onAct(row.id, "bin")}>
                  Move to bin
                </Button>
              </div>
            ) : found.review ? (
              <div className="fms-proposalactions">
                <Button size="sm" onClick={() => onAct(row.id)}>
                  {verb}
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={() => onAct(row.id)}>
                {verb}
              </Button>
            )}
          </div>
        );
      })}

      {hidden > 0 && (
        <p className="t-micro fms-proposalnote">
          and {hidden} more, all of them {candidates[0]?.why[0] ?? "in this set"}.
        </p>
      )}

      <p className="t-micro fms-proposalfrom">
        {action === "edit"
          ? found.review
            ? "Edit this opens the entry in the form. Editing keeps its record number, and the check runs again when you save."
            : "Editing keeps the same record number: it is the same entry, edited, not a new one."
          : action === "bin"
            ? "A deleted entry moves to the Bin and can be brought back. Nothing is ever removed."
            : "Restoring puts it back where it was, with its own record number."}
      </p>
    </div>
  );
}

/**
 * A chart, as bars.
 *
 * ── Why not a pie ─────────────────────────────────────────────────────────
 *
 * This column is 280px. A pie of a month's spending is a dozen slices, most
 * of them a few degrees across, and reading one needs a legend, which in that
 * space is a list of labels beside a circle nobody can read. These are the
 * same figures sorted, each with its own number printed next to it.
 *
 * ── Why one colour ───────────────────────────────────────────────────────
 *
 * Flow colour means direction of money in this app (rule D3), so a chart may
 * not spend colour telling one bar from another. Length carries the
 * comparison, which is what a bar chart is for, and it stays readable to
 * anyone who cannot separate the hues a legend would have needed.
 */
/**
 * The category palette, by rank.
 *
 * Style guide 3.9: category colours are assigned by rank and fixed, so the
 * largest kind keeps its colour across every chart and every render. The
 * palette runs greens, then ambers, then greys, which is deliberate and is
 * why there is no red in it: red means money going out (rule D3), so a red
 * bar would read as a direction rather than as the eighth largest item.
 *
 * Length still carries the comparison. Colour only tells one row from
 * another, which is what a legend would otherwise have to do.
 */
/**
 * A chart's colour is the colour of its money (rule D3).
 *
 * Every chart was drawn in the brand green, so a chart of spending looked
 * like good news. Spending is red and income is green, the same as on every
 * other screen, and the rows step lighter from the largest so they stay
 * apart without borrowing a colour that means something else.
 */
const toneOf = (chart: Chart): string => `var(--flow-${flowOf(chart)})`;

/**
 * The flow a chart's colour comes from (rule D3). A balance is money held,
 * neither gain nor loss, so it takes the grey a transfer has; what is owed
 * is a liability, so it takes the amber debt has everywhere else.
 */
function flowOf(chart: Chart): "revenue" | "spending" | "transfer" | "debt" {
  // What the wallets hold, by what it is for: money held, neither gain nor loss.
  if (chart.measure === "balance" || chart.measure === "safe") return "transfer";
  if (chart.measure === "owed") return "debt";
  return chartDirection(chart) === "revenue" ? "revenue" : "spending";
}

/** A level is read at the end of a period; a day is read on it. */
const levelWhen = (chart: Chart, label: string): string => (chart.by === "day" ? `on ${label}` : chart.by === "wallet" ? "today" : `at the end of ${label}`);

/**
 * How strongly a row is drawn, when the chart is months.
 *
 * A month above the average is the point of that chart, so those are full
 * strength and the rest are quieter. A ranking uses colour for this instead
 * (`rampFor`), because fading a bar to a third of itself over a dark track
 * turns it grey, which is the colour of a transfer.
 */
const monthStrength = (value: number, average: number): number => (value > average ? 1 : 0.55);

/**
 * The figures for whichever part is being pointed at.
 *
 * A chart says the shape and hides the arithmetic: a bar three quarters
 * along is "about three quarters of something". This says the rest of it,
 * in one line that is always there, so the reading never depends on
 * hovering and never moves the layout when you do.
 *
 * The share is of the total, not of the largest. The bar length is already
 * of the largest, and printing that number beside it would be the same
 * fact twice while the more useful one went unsaid.
 */
function ChartRead({ chart, at }: { chart: Chart; at: number | null }) {
  const row = at === null ? undefined : chart.rows[at];

  if (!row) {
    return (
      <p className="t-micro fms-chartread fms-chartread--idle">
        Point at any part of it, or tap, for its own figures.
      </p>
    );
  }

  const share = percentOf(row.value, chart.total);

  if (chart.measure === "budget") {
    const budget = row.previous ?? 0;
    const gap = budget - row.value;
    return (
      <p className="t-micro fms-chartread">
        <span className="fms-chartread-label">{row.label}</span>
        <span className="fms-proposalmoney fms-chartread-money">{chartMoney(row.value)}</span>
        <span className="fms-chartread-of">
          {chart.by === "day"
            ? budget > 0
              ? `spent by then, against a steady pace of ${chartMoney(budget)}`
              : "spent by then"
            : budget > 0
              ? `of ${chartMoney(budget)}, ${gap >= 0 ? `${chartMoney(gap)} left` : `${chartMoney(-gap)} over`}`
              : "with no budget set"}
        </span>
      </p>
    );
  }

  if (chart.measure === "upcoming") {
    return (
      <p className="t-micro fms-chartread">
        <span className="fms-chartread-label">{row.label}</span>
        <span className="fms-proposalmoney fms-chartread-money">{chartMoney(row.value)}</span>
        <span className="fms-chartread-of">{`${share} of what is still to come`}</span>
      </p>
    );
  }

  if (chart.measure === "safe") {
    return (
      <p className="t-micro fms-chartread">
        <span className="fms-chartread-label">{row.label}</span>
        <span className="fms-proposalmoney fms-chartread-money">{chartMoney(row.value)}</span>
        <span className="fms-chartread-of">{`${share} of what the spending wallets hold`}</span>
      </p>
    );
  }

  if (chart.measure === "allocation") {
    const holds = row.previous ?? 0;
    return (
      <p className="t-micro fms-chartread">
        <span className="fms-chartread-label">{row.label}</span>
        <span className="fms-proposalmoney fms-chartread-money">{chartMoney(row.value)}</span>
        <span className="fms-chartread-of">
          {`spent of ${chartMoney(holds)}, ${row.value > holds ? `${chartMoney(row.value - holds)} over` : `${chartMoney(holds - row.value)} left`}${row.count > 0 ? `, ${row.count} ${row.count === 1 ? "entry" : "entries"}` : ""}`}
        </span>
      </p>
    );
  }

  if (chart.measure === "forecast") {
    return (
      <p className="t-micro fms-chartread">
        <span className="fms-chartread-label">{row.label}</span>
        <span className="fms-proposalmoney fms-chartread-money">{chartMoney(row.value)}</span>
        <span className="fms-chartread-of">
          {chart.by === "item"
            ? `in a usual month, ${share} of the forecast`
            : `forecast, against ${chartMoney(row.previous ?? 0)} a usual month brings in: ${(row.previous ?? 0) >= row.value ? `${chartMoney((row.previous ?? 0) - row.value)} to spare` : `${chartMoney(row.value - (row.previous ?? 0))} short`}`}
        </span>
      </p>
    );
  }

  if (chart.measure === "balance" || chart.measure === "owed") {
    return (
      <p className="t-micro fms-chartread">
        <span className="fms-chartread-label">{row.label}</span>
        <span className="fms-proposalmoney fms-chartread-money">{chartMoney(row.value)}</span>
        <span className="fms-chartread-of">
          {chart.measure === "owed" ? "owed" : "held"} {levelWhen(chart, row.label)}
          {chart.by === "wallet" && chart.total > 0 && row.value > 0 ? `, ${share} of what these accounts hold` : ""}
        </span>
      </p>
    );
  }

  if (chart.against) {
    const was = row.previous ?? 0;
    const moved = row.value - was;
    return (
      <p className="t-micro fms-chartread">
        <span className="fms-chartread-label">{row.label}</span>
        <span className="fms-proposalmoney fms-chartread-money">{chartMoney(row.value)}</span>
        <span className="fms-chartread-of">
          {moved === 0
            ? `the same as ${chart.against.name}`
            : `${chartMoney(Math.abs(moved))} ${moved > 0 ? "more" : "less"} than ${chart.against.name}, ${was === 0 ? "which had none" : `which was ${chartMoney(was)}`}`}
        </span>
      </p>
    );
  }

  return (
    <p className="t-micro fms-chartread">
      <span className="fms-chartread-label">{row.label}</span>
      <span className="fms-proposalmoney fms-chartread-money">{chartMoney(row.value)}</span>
      <span className="fms-chartread-of">
        {share} of the total, {row.count} {row.count === 1 ? "entry" : "entries"}
      </span>
    </p>
  );
}

function ChartView({ chart }: { chart: Chart }) {
  /**
   * Which part is being read, shared by every shape.
   *
   * Hover sets it and tapping pins it, because a phone has no hover and the
   * owner asked to be able to tap a chart and see the figure. Pinned means
   * pinned: tapping the same part again lets it go.
   */
  const [at, setAt] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false);

  const point = (i: number): void => {
    if (!pinned) setAt(i);
  };
  const pin = (i: number): void => {
    if (pinned && at === i) {
      setPinned(false);
      setAt(null);
      clearPick(chart.title);
      return;
    }
    setPinned(true);
    setAt(i);
    // What "that" means in the next question (features/chartPick.ts).
    const row = chart.rows[i];
    if (row) {
      const whole = chart.rows.reduce((sum, r) => sum + r.value, 0);
      notePick({
        chart: chart.title,
        part: row.label,
        lines: [
          `${row.label}: ${formatMoney(row.value)}${row.count > 0 ? `, ${row.count} ${row.count === 1 ? "entry" : "entries"}` : ""}`,
          ...(whole > 0 && chart.kind === "pie" ? [`${percentOf(row.value, whole)} of the ${formatMoney(whole)} the chart shows`] : []),
        ],
      });
    }
  };
  const leave = (): void => {
    if (!pinned) setAt(null);
  };

  return (
    <div className="fms-proposal">
      <div className="fms-proposalhead">
        <span className="t-label" style={{ color: "var(--ink-2)" }}>
          {chart.title}
        </span>
        <span className="t-micro fms-proposalmoney" style={{ color: "var(--ink-3)" }}>
          {(chart.measure === "balance" || chart.measure === "owed") && chart.by !== "wallet" ? `Now ${chartMoney(chart.total)}` : chartMoney(chart.total)}
        </span>
      </div>

      {/* What the chart says, in a sentence worked out from its own rows (`chartAsk.ts`). */}
      {chartReading(chart) && <p className="t-caption fms-chartsays">{withPeso(chartReading(chart))}</p>}

      {chart.against && (
        <p className="t-micro fms-chartkey">
          <span className="fms-chartkey-entry">
            <span className="fms-chartkey-swatch" style={{ background: toneOf(chart) }} aria-hidden />
            {chart.against.now}: <span className="fms-proposalmoney">{chartMoney(chart.total)}</span>
          </span>
          <span className="fms-chartkey-entry">
            <span className="fms-chartkey-swatch fms-chartkey-swatch--before" aria-hidden />
            {chart.measure === "budget" ? "Budget" : chart.against.name}: <span className="fms-proposalmoney">{chartMoney(chart.against.total)}</span>
          </span>
        </p>
      )}
      {chart.kind === "pie" ? (
        <PieView chart={chart} at={at} point={point} pin={pin} leave={leave} />
      ) : chart.kind === "line" ? (
        <LineView chart={chart} at={at} point={point} pin={pin} leave={leave} />
      ) : (
        <div className="fms-chartrows" onMouseLeave={leave}>
          {chart.rows.map((r, i) => {
            /*
             * Months are a series, so their order is the calendar's and rank
             * means nothing. A month above the average is drawn at full
             * strength: for spending that is the red that needs looking at.
             */
            const average = chart.total / Math.max(chart.rows.length, 1);
            // Days are a series too: shaded by rank they would read as a ranking.
            const months = overTime(chart.by);
            // Against a budget, full colour is a month over it; otherwise a period above the average.
            const strength =
              chart.measure === "budget" || chart.measure === "forecast" || chart.measure === "allocation"
                ? (r.previous ?? 0) > 0 && r.value > (r.previous ?? 0)
                  ? 1
                  : chart.measure === "forecast" && chart.by === "item"
                    ? 1
                    : 0.55
                : months
                  ? monthStrength(r.value, average)
                  : 1;
            // Two periods side by side: one ink for now, so rank does not read as a third thing.
            const colour = months || chart.against
              ? toneOf(chart)
              : rampFor(flowOf(chart), i, chart.rows.length);
            return (
            <button
              key={r.label}
              type="button"
              className={chart.against ? "fms-chartrow fms-chartrow--compare" : "fms-chartrow"}
              aria-pressed={pinned && at === i}
              onMouseEnter={() => point(i)}
              onFocus={() => point(i)}
              onBlur={leave}
              onClick={() => pin(i)}
            >
              <span className="fms-chartlabel t-micro">{r.label}</span>
              <span className="fms-charttrack">
                {/* Width carries the comparison; the colour says which way the money went. */}
                <span
                  className="fms-chartbar"
                  style={{
                    width: r.value === 0 ? 0 : `${Math.max(r.share * 100, 1.5)}%`,
                    background: colour,
                    opacity: at === null || at === i ? strength : strength * 0.6,
                  }}
                />
              </span>
              {chart.against && (
                /* The earlier period, under it in grey: neither gain nor loss, only what it was. */
                <span className="fms-charttrack fms-charttrack--before">
                  <span className="fms-chartbar fms-chartbar--before" style={{ width: !r.previous ? 0 : `${Math.max((r.previousShare ?? 0) * 100, 1.5)}%` }} />
                </span>
              )}
              <span className="t-micro fms-chartvalue fms-proposalmoney">
                {chartMoney(r.value)}
                {chart.against && (
                  <span className="fms-chartbefore">
                    {chart.measure === "budget"
                      ? r.previous
                        ? ` of ${chartMoney(r.previous)}`
                        : " no budget"
                      : chart.measure === "forecast"
                        ? ` of ${chartMoney(r.previous ?? 0)} in`
                        : chart.measure === "allocation"
                          ? ` of ${chartMoney(r.previous ?? 0)}`
                          : chart.fromAnswer
                            ? ` vs ${chartMoney(r.previous ?? 0)}`
                            : ` was ${chartMoney(r.previous ?? 0)}`}
                  </span>
                )}
              </span>
            </button>
            );
          })}
        </div>
      )}

      <ChartRead chart={chart} at={at} />

      {chart.scope ? <p className="t-micro fms-proposalfrom">{withPeso(chart.scope)}</p> : null}
      <p className="t-micro fms-proposalfrom">
        {chart.measure === "budget"
          ? "Spending as the budget counts it: spending, bills, subscriptions, fees and interest. Worked out on this device."
          : chart.measure === "balance"
            ? "Balances worked out on this device, from your entries, the same way every screen does."
            : chart.measure === "owed"
              ? "What is owed: borrowed and charges added, less what was paid and written off. Interest paid is not owed. Worked out on this device."
              : chart.measure === "upcoming"
                ? "Open plans, bills and subscriptions still to pay this month, what allocations still hold, and debt payments due. Worked out on this device."
                : chart.measure === "safe"
                ? "The Dashboard's safe to spend: what the spending wallets hold, less what is still due this month. Worked out on this device."
                : chart.measure === "allocation"
                ? "Allocations as Budget shows them: what each has spent of what it holds this month. Worked out on this device."
                : chart.measure === "forecast"
                ? `The Budget screen's forecast: each item at its usual month over ${chart.plan?.readFrom ?? "the months read"}, one-offs left out, bills at their latest amount. Worked out on this device.`
                : chart.othersCount > 0
                ? `The ${chart.rows.length} largest, with ${chart.othersCount} smaller left off. Totals worked out on this device.`
                : "Totals worked out on this device, from your entries."}
        {chart.kind === "bars" && chart.measure === "budget"
          ? " Full colour marks the months over their budget."
          : chart.measure === "forecast"
          ? chart.by === "item" ? "" : " Full colour marks a month forecast to cost more than a usual month brings in."
          : chart.measure === "allocation"
          ? " Full colour marks an allocation spent past what it holds."
          : chart.kind === "bars" && overTime(chart.by)
          ? ` Full colour marks the ${chart.by === "day" ? "days" : chart.by === "week" ? "weeks" : chart.by === "year" ? "years" : "months"} above the average of ${chartMoney(Math.round(chart.total / Math.max(chart.rows.length, 1)))}.`
          : ""}
      </p>
    </div>
  );
}

/**
 * Where the conversation was last cleared, on this device.
 *
 * The record itself is append only and nothing in the app can remove it, so
 * "Clear this view" marks a point rather than deleting anything: the panel
 * shows what was said after the mark, and Settings still shows all of it.
 *
 * Per device, and in the browser rather than the database, because it is a
 * view preference and not a fact about the money. Storage can throw in a
 * private window, and a cleared view that quietly comes back is a smaller
 * problem than a screen that will not render.
 */
const CLEARED_KEY = "fms.chat.clearedAt";

function clearedAt(): string | null {
  try {
    return window.localStorage.getItem(CLEARED_KEY);
  } catch {
    return null;
  }
}

function markCleared(): void {
  try {
    window.localStorage.setItem(CLEARED_KEY, new Date().toISOString());
  } catch {
    // A view preference is not worth a broken screen.
  }
}

/**
 * Shares of a whole, as a donut.
 *
 * ── Why a donut and not a pie ─────────────────────────────────────────────
 *
 * The hole is where the total goes. In a 280px column that saves the line of
 * text a pie would need underneath it, and the figure everyone looks at first
 * ends up in the middle rather than off to one side.
 *
 * ── Why one hue ──────────────────────────────────────────────────────────
 *
 * Flow colour means direction of money in this app (rule D3), so slices may
 * not be told apart by hue: a red slice would read as spending and a grey one
 * as a transfer. They are told apart by lightness, in order, largest first,
 * which also means the chart survives being printed or read by someone who
 * cannot separate the hues a legend would have needed.
 *
 * Every slice is labelled underneath with its own figure, so the drawing is a
 * summary of the list rather than the only way to read it.
 */
function PieView({
  chart,
  at,
  point,
  pin,
  leave,
}: {
  chart: Chart;
  at: number | null;
  point: (i: number) => void;
  pin: (i: number) => void;
  leave: () => void;
}) {
  /*
   * Room in the hole for the total: at 132 the figure ran over the ring
   * (owner, 27 September 2026: "fix pie layout and ui its ugly"). A thin gap
   * of the card's own colour between slices, so neighbours of one hue read
   * as two.
   */
  const size = 160;
  const radius = 64;
  const centre = size / 2;
  const circumference = 2 * Math.PI * radius;
  const GAP = chart.rows.length > 1 ? 1.5 : 0;

  let offset = 0;
  const slices = chart.rows.map((r, i) => {
    const fraction = chart.total > 0 ? r.value / chart.total : 0;
    const slice = {
      label: r.label,
      value: r.value,
      dash: Math.max(0, fraction * circumference - GAP),
      offset,
      // Largest strongest, then stepping toward grey, in the colour of the
      // money (`rampFor`). Fading one hue over a dark background turned the
      // small slices the colour of a transfer.
      colour: rampFor(flowOf(chart), i, chart.rows.length),
      percent: percentOf(r.value, chart.total),
    };
    offset += fraction * circumference;
    return slice;
  });

  return (
    <div className="fms-pie" onMouseLeave={leave}>
      <svg viewBox={`0 0 ${size} ${size}`} className="fms-piesvg" role="img" aria-label={chart.title}>
        {/* Rotated so the first slice starts at the top, where reading starts. */}
        <g transform={`rotate(-90 ${centre} ${centre})`}>
          {slices.map((s, i) => (
            <circle
              key={s.label}
              cx={centre}
              cy={centre}
              r={radius}
              fill="none"
              stroke={s.colour}
              strokeOpacity={at === null || at === i ? 1 : 0.55}
              strokeWidth={at === i ? 22 : 18}
              strokeDasharray={`${s.dash} ${circumference - s.dash}`}
              strokeDashoffset={-s.offset}
              onMouseEnter={() => point(i)}
              onClick={() => pin(i)}
              style={{ cursor: "pointer" }}
            />
          ))}
        </g>
        {/* The slice being read, or the total: whole pesos past ten thousand, so the figure fits the hole. */}
        <text x={centre} y={centre + 1} className="fms-pietotal" textAnchor="middle">
          {pieFigure(at !== null ? (slices[at]?.value ?? chart.total) : chart.total)}
        </text>
        <text x={centre} y={centre + 17} className="fms-pieunit" textAnchor="middle">
          {at !== null ? `${slices[at]?.percent ?? 0}% of the total` : "in total"}
        </text>
      </svg>

<ul className="fms-pielegend">
        {slices.map((s, i) => (
          <li key={s.label}>
            <button
              type="button"
              className="t-micro fms-legendrow"
              aria-pressed={at === i}
              onMouseEnter={() => point(i)}
              onFocus={() => point(i)}
              onBlur={leave}
              onClick={() => pin(i)}
            >
              <span className="fms-pieswatch" style={{ background: s.colour }} aria-hidden />
              <span className="fms-pielabel">{s.label}</span>
              <span className="fms-piefigure fms-proposalmoney">
                {s.percent} · {chartMoney(s.value)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A month label, shortened when the year goes without saying: "January 2026" to "Jan". */
function shortLabel(label: string, sameYear: boolean): string {
  if (!sameYear) return label;
  const m = /^([A-Za-z]{3})[a-z]*\s+\d{4}$/.exec(label);
  return m?.[1] ?? label;
}

/** A figure for the middle of a donut: centavos below ten thousand pesos, whole pesos above. */
function pieFigure(centavos: number): string {
  const text = chartMoney(centavos).replace("PHP ", "");
  return centavos >= 1_000_000 ? text.replace(/\.\d{2}$/, "") : text;
}

/**
 * A series over time, as a line.
 *
 * Only ever months, because a line says "this followed that" and items have
 * no order for it to say that about. Points are drawn as well as the line, so
 * a month with one entry is still a thing you can see and not just a bend.
 *
 * The axis starts at zero. A line chart of money that starts at the lowest
 * value makes a quiet month look like a collapse, which is a lie told with
 * geometry rather than with a figure.
 */
function LineView({
  chart,
  at,
  point,
  pin,
  leave,
}: {
  chart: Chart;
  at: number | null;
  point: (i: number) => void;
  pin: (i: number) => void;
  leave: () => void;
}) {
  const width = 260;
  const height = 110;
  const pad = 6;
  const top = pad;
  const bottom = height - pad;

  /*
   * The axis runs from zero, or from below it when a balance went under:
   * a line that starts at its own lowest point makes a quiet month look like
   * a collapse. The budget's steady pace, when there is one, is on the same
   * scale, so where the two lines cross is where the month went over.
   */
  // Against a forecast, the usual income is the guide: where the line passes it, the month is short.
  const pace = chart.measure === "budget" || chart.measure === "forecast" ? chart.rows.map((r) => r.previous ?? 0) : [];
  const highest = Math.max(...chart.rows.map((r) => r.value), ...pace, 1);
  const lowest = Math.min(0, ...chart.rows.map((r) => r.value));
  const yOf = (value: number): number => bottom - ((value - lowest) / (highest - lowest)) * (bottom - top);

  /**
   * One month is drawn in the middle, not in the corner.
   *
   * The step was zero for a single row, so the only point landed hard against
   * the left edge with a polygon of no width behind it: a stray dot in the
   * corner of an empty box, which is what the owner was looking at when they
   * said the trend was broken. A series of one has no slope to show, so it is
   * placed where a reading is, and the figure beside it does the talking.
   */
  const single = chart.rows.length < 2;
  const step = single ? 0 : (width - pad * 2) / (chart.rows.length - 1);

  const points = chart.rows.map((r, i) => ({
    label: r.label,
    value: r.value,
    count: r.count,
    x: single ? width / 2 : pad + i * step,
    y: yOf(r.value),
  }));
  const paceLine = pace.some((v) => v > 0) ? points.map((p, i) => `${p.x.toFixed(1)},${yOf(pace[i] ?? 0).toFixed(1)}`).join(" ") : "";
  const zeroY = yOf(0);

  const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  // "January 2026" to "Jan" when every point is in one year: the title already says which.
  const years = new Set(points.map((p) => /\b(\d{4})$/.exec(p.label)?.[1] ?? ""));
  const sameYear = years.size === 1 && !years.has("");
  const firstX = points[0]?.x ?? pad;
  const lastX = points[points.length - 1]?.x ?? width - pad;
  const area = `${firstX.toFixed(1)},${zeroY.toFixed(1)} ${line} ${lastX.toFixed(1)},${zeroY.toFixed(1)}`;

  /*
   * Which points get a line in the list. A flow lists every period with
   * money in it. A level lists where it changed, with the first and the
   * last, or thirty days of one balance read as thirty rows of the same
   * figure. Spending against the budget lists the days that had some.
   */
  const level = chart.measure === "balance" || chart.measure === "owed";
  const worth = (i: number): boolean => {
    const r = chart.rows[i];
    if (!r) return false;
    if (level) return i === 0 || i === chart.rows.length - 1 || r.value !== chart.rows[i - 1]?.value;
    if (chart.measure === "budget") return r.count > 0 || i === chart.rows.length - 1;
    if (chart.measure === "forecast") return true;
    return r.value !== 0;
  };
  /*
   * A long line lists about eight of its points, evenly through it, with the
   * first and the last: a month against the budget listed all thirty-one
   * running totals under the chart (owner, 4 November 2026: "fix the
   * charting"). Any point is still read by pointing at it or tapping it.
   */
  const worthy = chart.rows.map((_, i) => i).filter(worth);
  const every = worthy.length > 12 ? Math.ceil(worthy.length / 8) : 1;
  const shown = new Set(worthy.filter((_, k) => k % every === 0 || k === worthy.length - 1));
  const listed = (i: number): boolean => shown.has(i);

  /** Half a step either side, so the whole width of the chart is pointable. */
  const grab = single ? width / 2 : step / 2;

  return (
    <div className="fms-line" onMouseLeave={leave}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="fms-linesvg"
        role="img"
        aria-label={chart.title}
      >
        {single ? null : <polygon points={area} className="fms-linefill" style={{ fill: toneOf(chart) }} />}
        {/* Zero, drawn only when the line goes under it. */}
        {lowest < 0 ? <line x1={pad} y1={zeroY} x2={width - pad} y2={zeroY} className="fms-linezero" /> : null}
        {/* The steady pace to the budget: a guide, in the quiet ink, dashed. */}
        {paceLine && !single ? <polyline points={paceLine} className="fms-linepace" /> : null}
        {single ? null : <polyline points={line} className="fms-linestroke" style={{ stroke: toneOf(chart) }} />}

        {/* The one being read, marked down the full height so it is findable. */}
        {at !== null && points[at] ? (
          <line
            x1={points[at]?.x ?? 0}
            y1={top}
            x2={points[at]?.x ?? 0}
            y2={bottom}
            className="fms-lineat"
          />
        ) : null}

        {points.map((p, i) => (
          <circle
            key={p.label}
            cx={p.x}
            cy={p.y}
            r={at === i ? 4 : 2.5}
            className="fms-linedot"
            style={{ fill: toneOf(chart) }}
          />
        ))}

        {/*
          The part you actually point at.

          A 2.5px dot is not a target on a phone, and the owner asked to be
          able to tap the chart. Each band is the full height of the drawing
          and half a step wide, so anywhere above a month reads that month.
        */}
        {points.map((p, i) => (
          <rect
            key={`${p.label}-hit`}
            x={p.x - grab}
            y={0}
            width={grab * 2}
            height={height}
            fill="transparent"
            style={{ cursor: "pointer" }}
            onMouseEnter={() => point(i)}
            onClick={() => pin(i)}
          />
        ))}
      </svg>

      {/*
        The figures, because a line says the shape and not the numbers.
        A quiet day is on the line at zero and left out of the list, or a
        month of days reads as thirty rows of PHP 0.00.
      */}
      <ul className="fms-linelegend">
        {points.map((p, i) => (!listed(i) ? null : (
          <li key={p.label}>
            <button
              type="button"
              className="t-micro fms-legendrow"
              aria-pressed={at === i}
              onMouseEnter={() => point(i)}
              onFocus={() => point(i)}
              onBlur={leave}
              onClick={() => pin(i)}
            >
              <span className="fms-pielabel" title={p.label}>{shortLabel(p.label, sameYear)}</span>
              <span className="fms-piefigure fms-proposalmoney">{chartMoney(p.value)}</span>
            </button>
          </li>
        )))}
      </ul>
    </div>
  );
}

/**
 * The same movement, for a debt owed the other way.
 *
 * "Paid" picked from the sentence and then a debt chosen that is money lent
 * to someone left the card on an effect that debt cannot take, with a
 * refusal and no way to see why. A payment on money you are owed is them
 * paying you back, and borrowing is lending.
 */
function effectFor(effect: DebtEffect | undefined, kind: Debt["kind"]): DebtEffect | undefined {
  if (!effect) return undefined;
  if (effectsFor(kind).includes(effect)) return effect;
  const mirrored: Partial<Record<DebtEffect, DebtEffect>> =
    kind === "receivable" ? { repay: "collect", draw: "lend" } : { collect: "repay", lend: "draw" };
  return mirrored[effect];
}

/**
 * A debt movement, finished in the chat.
 *
 * ── Why these two are chosen and never inferred ───────────────────────────
 *
 * Which credit line, and what the movement does to it. Neither is in a
 * sentence: "I paid my debt 2950" says nothing about whether that was
 * principal, interest, or a line being written off, and reading it wrong
 * misfiles borrowing as income. That is the mistake that put PHP 5,450 of
 * borrowed money into this ledger's income line for eight months.
 *
 * So they are buttons. Everything else the sentence gave up is already
 * filled in, and `checkDraft` still decides whether Add may be pressed:
 * rule D1 refuses a debt row without both of these anyway, so the card
 * cannot be saved half-answered even if this component let it.
 */
function DebtCard({
  turn,
  debts,
  wallets,
  reference,
  transactions,
  sink,
  hostRef,
  onSettle,
  onChange,
  onNewPerson,
  onAdded,
}: {
  turn: DebtChoice;
  debts: readonly Debt[];
  wallets: readonly string[];
  reference: ReferenceLists;
  /** The ledger, so a movement already in it says so before it is added twice. */
  transactions: readonly Transaction[];
  sink: ProposalSink;
  /** So the panel can measure this card and hold it still when it changes. */
  hostRef: (el: HTMLDivElement | null) => void;
  /** Done, with the entry as it was saved when it differs from the card. */
  onSettle: (final?: Draft) => void;
  onChange: (draft: Draft) => void;
  /** A name typed for someone not on the list, added with the entry. */
  onNewPerson: (name: string) => void;
  /** The rows saved, so a plan they pay is offered after (`offerPlanLink`, P12). */
  onAdded?: ((rows: readonly Transaction[]) => void) | undefined;
}) {
  const { draft, state } = turn;
  const behalf = draft.behalf;
  // Archived people too, last: picking one reopens them when the entry saves (App.tsx handleSave).
  const live = [...debts].sort((a, b) => Number(a.archived) - Number(b.archived));
  const direction = debtWalletDirection(draft.debtEffect);
  // The wallet on the side this movement uses: a borrowing's "from" is never shown as where it lands.
  const named = direction === "in" ? draft.toWallet : direction === "out" ? draft.fromWallet : draft.fromWallet || draft.toWallet;
  const chosen = debts.find((d) => d.id === draft.debtId);
  /*
   * Money lent is owed to you, so before a person is picked the choices are
   * the ones for money owed to you. They read Borrowed and Paid, with nothing
   * chosen, on "I lent 500 to Juan".
   */
  const toYou = behalf ? behalf === "owed" : draft.debtEffect === "lend" || draft.debtEffect === "collect";
  const kind: Debt["kind"] = chosen?.kind ?? (toYou ? "receivable" : "payable");
  const effects = choicesFor(kind, draft.debtEffect, chosen?.form ?? (turn.newPerson ? "informal" : undefined));

  /*
   * Someone new is added in the same tap as the entry, as the form does.
   * The card had a button with their name on it to press first, and the
   * owner asked for names to stay off buttons.
   */
  const NEW = "new-person";
  const person = !draft.debtId && turn.newPerson && sink.canAddDebt ? personDebt(turn.newPerson, draft, debts, wallets[0] ?? "") : null;
  const ready: Draft = person ? { ...draft, debtId: person.id } : draft;
  const check = sink.check(ready, person ? [person] : undefined);
  /*
   * The same ₱2,000.00 borrowing on Maya Credit was entered on 18 September
   * and again on the 19th, and the debt card said nothing: only entry cards
   * looked for their twin in the ledger. The same debt and movement, amount
   * and nearby date is the same row.
   */
  /*
   * Within a day: a borrowing on the 26th is not one of the same amount on
   * the 19th, though a picture's wider window would pair them. Maya Credit
   * lends in round amounts week after week (owner's catch-up, 29 November
   * 2026, where the missing borrowing was called "already in the ledger").
   */
  const twins = ready.debtId
    ? duplicatesOf(ready, transactions).filter(
        (m) => m.row.debtId === ready.debtId && m.row.debtEffect === ready.debtEffect && Math.abs(Date.parse(`${m.row.date}T00:00:00Z`) - Date.parse(`${ready.date}T00:00:00Z`)) <= 86_400_000,
      )
    : [];
  // The same row exactly: day, amount, line and what it does.
  const copy = state === "open" && twins[0]?.certainty === "same";
  const borrowing = !behalf && draft.debtEffect === "draw" && chosen?.form !== "pass-through";
  const paying = !behalf && draft.debtEffect === "repay" && chosen?.form !== "pass-through";
  const parts = paying && draft.debtId ? owedParts(transactions, draft.debtId, draft.date) : null;


  /*
   * The wallet a line uses, when nothing was said: Maya for Maya Credit.
   * The card left "Paid from" on Pick one, in red, for a payment whose line
   * only ever moves money through one wallet (27 September 2026).
   */
  const lineWallet = chosen?.wallet && wallets.includes(chosen.wallet) ? chosen.wallet : "";
  useEffect(() => {
    if (state !== "open" || !lineWallet || direction === "none" || named) return;
    onChange(direction === "in" ? { ...draft, toWallet: lineWallet, fromWallet: "" } : { ...draft, fromWallet: lineWallet, toWallet: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.debtId, direction, lineWallet, state]);

  /** Who can be picked: people on this side for On behalf; banks, credit lines and loans otherwise. */
  const options = live.filter(
    (d) =>
      d.id === draft.debtId ||
      (behalf
        ? d.form === "pass-through" && d.kind === (behalf === "owed" ? "receivable" : "payable")
        : d.form !== "pass-through" && (!toYou || d.kind === "receivable")),
  );

  const chooseSide = (side: BehalfSide, effect: DebtEffect): void => {
    const moved = behalf !== side;
    onChange(
      withDebtEffect(
        { ...draft, behalf: side, debtId: moved ? undefined : draft.debtId, item: effect === "writeoff" ? draft.item : "", category: "" },
        effect,
      ),
    );
  };

  if (state === "discarded") {
    return (
      <div ref={hostRef} className="fms-turn t-micro" style={{ color: "var(--ink-3)" }}>
        Discarded: {debts.find((d) => d.id === draft.debtId)?.name ?? (behalf ? ON_BEHALF.toLowerCase() : "a debt movement")}, {formatMoney(draft.amount ?? 0)}. Nothing was saved.
      </div>
    );
  }

  if (state === "settled") {
    return (
      <div ref={hostRef} className="fms-turn t-micro" style={{ color: "var(--ink-3)" }}>
        Added{behalf ? `, ${ON_BEHALF.toLowerCase()}` : ""}: {debts.find((d) => d.id === draft.debtId)?.name ?? "the movement"}
        {draft.debtEffect ? `, ${effectInline(draft.debtEffect, debts.find((d) => d.id === draft.debtId))}` : ""}, {formatMoney(draft.amount ?? 0)}
        {draft.debtEffect === "draw" && (draft.charges ?? 0) > 0 ? `, ${formatMoney(draft.charges ?? 0)} in fees added` : ""}
        {draft.debtEffect === "repay" && (draft.interest ?? 0) > 0 ? `, ${formatMoney(draft.interest ?? 0)} of it interest` : ""}. It
        is in the Database and in the activity trail.
      </div>
    );
  }

  const left = (ready.debtId ? 0 : 1) + (draft.debtEffect ? 0 : 1) + (behalf === "held" && draft.debtEffect === "writeoff" && !draft.item ? 1 : 0);

  return (
    <div ref={hostRef} className="fms-proposal">
      <div className="fms-proposalhead">
        <span className="t-label" style={{ color: "var(--ink-2)" }}>
          {behalf ? ON_BEHALF : "Debt movement"}
        </span>
        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
          {left === 0 ? "check, then add" : left === 1 ? "one thing to pick" : `${left} things to pick`}
        </span>
      </div>

      <dl className="fms-proposalfields">
        <Field label="Date" value={draft.date} mono />
      </dl>

      {/*
        What happened first on someone's behalf: both sides in view, because
        the wrong side moves a balance the wrong way.
      */}
      {behalf ? (
        <div className="fms-debteffects">
          <span className="t-micro fms-pfieldlabel">What happened</span>
          {(["owed", "held"] as const).map((side) => {
            const shape = { kind: side === "owed" ? ("receivable" as const) : ("payable" as const), form: "pass-through" as const };
            return (
              <div key={side} className="fms-behalf-side">
                <span className="t-micro fms-behalf-label">{BEHALF_SIDE_LABEL[side]}</span>
                <div className="fms-choicerow" role="radiogroup" aria-label={BEHALF_SIDE_LABEL[side]}>
                  {BEHALF_EFFECTS[side].map((effect) => (
                    <button
                      key={effect}
                      type="button"
                      role="radio"
                      aria-checked={behalf === side && draft.debtEffect === effect}
                      className={
                        behalf === side && draft.debtEffect === effect
                          ? "fms-choice fms-choice--debt t-body-strong"
                          : "fms-choice fms-choice--debt t-body"
                      }
                      onClick={() => chooseSide(side, effect)}
                    >
                      {effectLabel(effect, shape)}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {draft.debtEffect && (
            <p className="t-micro fms-proposalnote">
              {effectMeaning(draft.debtEffect, { kind: behalf === "owed" ? "receivable" : "payable", form: "pass-through" }, draft.debtId ? outstandingOf(transactions, draft.debtId) : undefined)}
            </p>
          )}
        </div>
      ) : null}

      {/*
        The amount and the wallet are changed here, not only in the form.

        A figure filled from what is due, or read off a sentence, is the part
        most likely to need one number changed, and sending the whole entry to
        the form for that was the long way round.
      */}
      <div className="fms-debtpick">
        <label className="t-micro fms-pfieldlabel" htmlFor={`debt-amount-${turn.cardId}`}>
          Amount
        </label>
        <AmountInput
          id={`debt-amount-${turn.cardId}`}
          value={draft.amount}
          onChange={(v) => onChange({ ...draft, amount: v })}
          ariaLabel="Amount"
        />
      </div>

      {direction !== "none" && (
        <div className="fms-debtpick">
          <label className="t-micro fms-pfieldlabel" htmlFor={`debt-wallet-${turn.cardId}`}>
            {direction === "in" ? "Lands in" : "Paid from"}
          </label>
          <select
            id={`debt-wallet-${turn.cardId}`}
            className="t-caption fms-proposalselect"
            value={named}
            onChange={(e) =>
              onChange(
                direction === "in"
                  ? { ...draft, toWallet: e.target.value, fromWallet: "" }
                  : { ...draft, fromWallet: e.target.value, toWallet: "" },
              )
            }
          >
            <option value="">Pick one</option>
            {wallets.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
          {state === "open" && named !== "" && named === lineWallet && (
            <span className="t-micro" style={{ color: "var(--ink-3)" }}>
              The wallet {chosen?.name} uses. Change it if the money {direction === "in" ? "went" : "came from"} somewhere else.
            </span>
          )}
        </div>
      )}

      <div className="fms-debtpick">
        <label className="t-micro fms-pfieldlabel" htmlFor={`debt-line-${turn.cardId}`}>
          {behalf
            ? behalf === "owed"
              ? "On whose behalf"
              : "Whose money"
            : toYou || turn.newPerson
              ? "Who it is"
              : live.some((d) => d.counterpartyType === "person")
                ? "Which debt or person"
                : "Which credit line"}
        </label>
        <select
          id={`debt-line-${turn.cardId}`}
          className="t-caption fms-proposalselect"
          value={draft.debtId ?? (person ? NEW : "")}
          onChange={(e) => {
            if (e.target.value === NEW) {
              onChange({ ...draft, debtId: undefined });
              return;
            }
            const debt = live.find((d) => d.id === e.target.value);
            const effect = debt ? effectFor(draft.debtEffect, debt.kind) : draft.debtEffect;
            const next = {
              ...draft,
              debtId: e.target.value || undefined,
              ...(debt?.form === "pass-through" ? { behalf: debt.kind === "receivable" ? ("owed" as const) : ("held" as const) } : {}),
            };
            onChange(effect && effect !== draft.debtEffect ? withDebtEffect(next, effect) : next);
          }}
        >
          <option value="">Pick one</option>
          {person && <option value={NEW}>{person.name} (new, added with this entry)</option>}
          {options.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
              {d.archived ? " (archived, reopens)" : ""}
            </option>
          ))}
        </select>
        {/* Someone not on the list: typed here, and added in the same tap as the entry. */}
        {!draft.debtId && sink.canAddDebt && (behalf || toYou || turn.newPerson) && (
          <input
            type="text"
            className="t-caption fms-proposalselect"
            value={turn.newPerson ?? ""}
            maxLength={60}
            placeholder="Or type a new name"
            aria-label="A new name"
            onChange={(e) => onNewPerson(e.target.value)}
          />
        )}
      </div>

      {behalf && draft.debtEffect === "writeoff" && (
        <div className="fms-debtpick">
          <label className="t-micro fms-pfieldlabel" htmlFor={`debt-item-${turn.cardId}`}>
            {behalf === "owed" ? "What it bought" : "Counts as income from"}
          </label>
          <select
            id={`debt-item-${turn.cardId}`}
            className="t-caption fms-proposalselect"
            value={draft.item}
            onChange={(e) => onChange({ ...draft, item: e.target.value })}
          >
            {/* Written off with no kind is money given away: Money Send (`kinds.ts`). */}
            <option value="">{behalf === "owed" ? "Money given (Money Send)" : "Pick one"}</option>
            {(behalf === "owed" ? reference.spendingTypes.map((t) => t.name) : reference.revenueCategories).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}

      {!behalf && (
        <div className="fms-debteffects">
          <span className="t-micro fms-pfieldlabel">What it does</span>
          {/*
            The form's own choice control, in the debt colour.

            It was four buttons with the chosen one filled in brand green,
            which is the colour this app spends on income (rule D3).
          */}
          <div className="fms-choicerow" role="radiogroup" aria-label="What this debt movement does">
            {effects.map((effect) => (
              <button
                key={effect}
                type="button"
                role="radio"
                aria-checked={draft.debtEffect === effect}
                className={
                  draft.debtEffect === effect
                    ? "fms-choice fms-choice--debt t-body-strong"
                    : "fms-choice fms-choice--debt t-body"
                }
                onClick={() => onChange(withDebtEffect(draft, effect))}
              >
                {effectLabel(effect, chosen)}
              </button>
            ))}
          </div>
        </div>
      )}

      {borrowing && (
        <div className="fms-debtpick">
          <label className="t-micro fms-pfieldlabel" htmlFor={`debt-charges-${turn.cardId}`}>
            Fees added
          </label>
          <div className="fms-debtinterest">
            <AmountInput
              id={`debt-charges-${turn.cardId}`}
              value={draft.charges ?? null}
              onChange={(v) => onChange({ ...draft, charges: v })}
              ariaLabel="Fees added to what you owe"
            />
            <span className="t-micro" style={{ color: "var(--ink-3)" }}>
              {(draft.charges ?? 0) > 0 && draft.amount !== null
                ? `${formatMoney(draft.amount + (draft.charges ?? 0))} added to what you owe, ${formatMoney(draft.charges ?? 0)} of it fees.`
                : "Service fee, tax or interest the lender added. Blank if none."}
            </span>
          </div>
        </div>
      )}

      {paying && (
        <div className="fms-debtpick">
          <label className="t-micro fms-pfieldlabel" htmlFor={`debt-interest-${turn.cardId}`}>
            {parts && parts.fees > 0 ? "Interest and fees" : "Interest included"}
          </label>
          <div className="fms-debtinterest">
            <AmountInput
              id={`debt-interest-${turn.cardId}`}
              value={draft.interest ?? null}
              onChange={(v) => onChange({ ...draft, interest: v })}
              ariaLabel="Interest included in the payment"
            />
            <span className="t-micro" style={{ color: "var(--ink-3)" }}>
              {check.feesPaid && parts
                ? `One payment of ${formatMoney(check.feesPaid.total)}: ${formatMoney(check.feesPaid.total - check.feesPaid.fees)} off what you borrowed and ${formatMoney(check.feesPaid.fees)} of the interest and fees ${chosen?.counterparty || chosen?.name || "the lender"} already added, counted once. ${check.feesPaid.total >= parts.owed ? `${chosen?.name ?? "It"} is cleared.` : `${formatMoney(parts.owed - check.feesPaid.total)} still owed after it.`}`
                : check.split && check.split.interest > 0 && check.split.principal > 0
                  ? `${formatMoney(check.split.principal)} off the balance, ${formatMoney(check.split.interest)} interest.`
                  : parts && parts.fees > 0
                    ? `${chosen?.counterparty || chosen?.name || "The lender"} added ${formatMoney(parts.fees)} when you borrowed. Put it here, and what you borrowed (${formatMoney(parts.borrowed)}) as the amount.`
                    : "From the bill or the app. Blank if none."}
            </span>
          </div>
          {parts && parts.fees > 0 && !check.feesPaid && !(draft.interest === parts.fees && draft.amount === parts.borrowed) && (
            <button type="button" className="t-micro fms-linkish" onClick={() => onChange({ ...draft, amount: parts.borrowed, interest: parts.fees })}>
              Fill in {formatMoney(parts.borrowed)} + {formatMoney(parts.fees)}
            </button>
          )}
          {/*
            Exactly what is owed, with interest as well: the interest was most
            likely on top. See `interestOnTop` for the payment that left PHP
            500.00 owed on a credit line the owner had just paid off.
          */}
          {(() => {
            const total = draft.debtId && !check.feesPaid ? interestOnTop(draft.amount, outstandingOf(transactions, draft.debtId), draft.interest) : null;
            return total ? (
              <p className="t-micro fms-proposalnote">
                {formatMoney(draft.amount ?? 0)} is everything owed, so {formatMoney(draft.interest ?? 0)} would stay owed. If the interest was on top, you paid {formatMoney(total)}.{" "}
                <button type="button" className="t-micro fms-linkish" onClick={() => onChange({ ...draft, amount: total })}>
                  Make it {formatMoney(total)}
                </button>
              </p>
            ) : null;
          })()}
        </div>
      )}

      {/*
        The fee the app charged to send it, from the owner's own money: on a
        payment, on money lent or advanced, on someone's money passed on.
        Their transfer fee, never interest and never the other person's.
      */}
      {(draft.debtEffect === "repay" || draft.debtEffect === "lend") && (
        <div className="fms-debtpick">
          <label className="t-micro fms-pfieldlabel" htmlFor={`debt-fee-${turn.cardId}`}>
            Fee
          </label>
          <div className="fms-debtinterest">
            <AmountInput
              id={`debt-fee-${turn.cardId}`}
              value={draft.fee > 0 ? draft.fee : null}
              onChange={(v) => onChange({ ...draft, fee: v ?? 0 })}
              ariaLabel="Fee paid to send it"
            />
            <span className="t-micro" style={{ color: "var(--ink-3)" }}>
              {draft.fee > 0 && draft.amount !== null
                ? `${formatMoney(draft.amount + draft.fee)} leaves ${draft.fromWallet || "the wallet"}, ${formatMoney(draft.fee)} of it your transfer fee.`
                : "Paid from your own money to send it. Blank if none."}
            </span>
          </div>
          {/*
            The lender's interest and fees typed as the fee: the two make up
            exactly what was owed (`feeWasOwed`, owner, 2 December 2026: "look
            why theres owe but I allready paid"). Offered, never made for them.
          */}
          {(() => {
            const found = paying && state === "open" ? feeWasOwed(draft, transactions) : null;
            if (!found) return null;
            const lender = chosen?.counterparty || chosen?.name || "the lender";
            return (
              <p className="t-micro fms-proposalnote fms-proposalnote--warn">
                {formatMoney(draft.amount ?? 0)} and this {formatMoney(found.fee)} make up exactly the {formatMoney(found.total)} you owed. As a fee it stays owed and counts as spending again. If it is {lender}&apos;s interest and fees, it is part of the payment.{" "}
                <button type="button" className="t-micro fms-linkish" onClick={() => onChange(withFeeCounted(draft, found))}>
                  Count it in the payment
                </button>
              </p>
            );
          })()}
        </div>
      )}

      {/* Only while open: a saved card is checked against a ledger that holds its own rows. */}
      {state === "open" && [...new Set(check.problems)].map((p) => (
        <p key={p} className="t-micro fms-proposalnote fms-proposalnote--stop">
          {p}
        </p>
      ))}
      {state === "open" && [...new Set(check.warnings)].map((w) => (
        <p key={w} className="t-micro fms-proposalnote fms-proposalnote--warn">
          {w}
        </p>
      ))}
      {state === "open" && twins[0] && (
        <p className="t-micro fms-proposalnote fms-proposalnote--warn">
          {copy ? "Already in your ledger. " : ""}
          {duplicateHeadline(twins[0])} {copy ? `${twins[0].evidence.slice(0, 2).join(" ")} ` : ""}Add it only if it is a second, separate one.
        </p>
      )}

      {(turn.notes ?? []).map((note) => (
        <p key={note} className="t-micro fms-proposalnote">
          {note}
        </p>
      ))}

      <div className="fms-proposalactions">
        {/*
          The same borrowing as one saved, on the same day, for the same
          amount: skipping it is the first button, as on every other card
          already in the ledger. The Maya Credit purchase of 21 November was
          read again from a picture on the 26th and added again over a
          warning line, under an "Add to ledger" that was still the main
          button (owner's 29 November backup).
        */}
        {copy && (
          <Button size="sm" variant="primary" onClick={() => onSettle()}>
            Skip it
          </Button>
        )}
        <Button
          size="sm"
          variant={copy ? "secondary" : "primary"}
          disabled={!check.ok}
          onClick={() => {
            // Someone new first, then the row that names them.
            if (person) sink.addDebt(person);
            // Said back as saved: a payment in its two parts is one payment of the whole (`withFeesPaid`).
            const saved = withFeesPaid(ready, transactions);
            const rows = sink.addRows ? sink.addRows(ready, { actor: "ai", via: "ai_chat" }) : (sink.add(ready, { actor: "ai", via: "ai_chat" }), null);
            onSettle(saved);
            if (rows && rows.length > 0) onAdded?.(rows);
          }}
        >
          {copy ? "Add anyway" : "Add to ledger"}
        </Button>
        <Button size="sm" onClick={() => sink.use(draft)}>
          Open in the form
        </Button>
        <Button size="sm" onClick={() => onSettle()}>
          Discard
        </Button>
      </div>

      <p className="t-micro fms-proposalfrom">
        {behalf
          ? "On someone's behalf is never income or spending, until it is written off (spending) or retained (income). Check who it is and what happened before adding."
          : draft.debtId && draft.debtEffect
            ? toYou
              ? "Who it is and what it does were read from your words. Check both before adding: lending read as paid back would say they owe you less."
              : "The line and what it does were read from your words. Check both before adding: reading either wrong turns borrowing into income."
            : "Who it is with and what it does are the two things nobody should guess at with money that is owed, so they are picked unless your words said them plainly."}
      </p>
    </div>
  );
}

/** The account most of a picture's rows moved, when most of them agree, or "". */
function mostMoved(drafts: readonly Draft[]): string {
  const count = new Map<string, number>();
  for (const d of drafts) {
    const wallet = (d.flow === "Revenue" ? d.toWallet : d.fromWallet || d.toWallet).trim();
    if (wallet) count.set(wallet, (count.get(wallet) ?? 0) + 1);
  }
  const [best, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  return n * 2 > drafts.length ? best : "";
}

/**
 * A message about what an account holds: the only kind the difference finder
 * takes from the router's guess. "That's not the real revenue, thats a revenue
 * with debt" was sent there and asked for a balance to check (owner, 19
 * November 2026, replayed 24 November).
 */
function talksBalance(text: string): boolean {
  return /\b(?:balance|holds?|held|in\s+my\s+(?:wallet|account|bank|cash|gcash|maya)|really\s+(?:have|has|hold)|actual(?:ly)?\s+(?:have|has|hold)|missing|difference|mismatch|(?:does\s*n'?t|don'?t|not)\s+match|reconcile|discrepanc\w*|off\s+by|short\s+by)\b/i.test(text);
}

/** A day, said on its own: "Yesterday", "it was last Sunday", "Nov 19", "2026-11-19". */
const SAYS_A_DAY_ONLY =
  /^\s*(?:(?:no[,.]?\s+)?(?:it|that|this)\s+(?:was|is)\s+|(?:on|dated?|date\s+(?:is|was)|make\s+it|change\s+(?:the\s+)?date\s+to)\s+)?(?:yesterday|today|kahapon|ngayon|(?:last\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}\s+days?\s+ago|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+20\d{2})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|20\d{2}-\d{2}-\d{2})\s*[.!]?\s*$/i;
