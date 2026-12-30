/**
 * App shell: style guide §3.8.
 *
 * Desktop: a fixed 240px sidebar that never scrolls; only the content column
 * moves. Phone: bottom nav, with the overflow screens on a More sheet.
 *
 * ── Where the data lives ──────────────────────────────────────────────────
 * With Firebase configured and the owner signed in, Firestore is the source of
 * truth: the ledger is a live subscription, and every edit writes through. The
 * Excel fixture is then only the seed for a first, empty database.
 *
 * With no Firebase configuration the same screens run against the fixture in
 * React state, with settings in localStorage. That is not a fallback bolted on
 *, it is how the app runs on a fresh clone and in tests, so it has to work.
 */

import { backupJob, saveReadyBackup, startBackup } from "./data/backupJob";
import { ledgerMark } from "./domain/backupReady";
import { raisesFromSave, raiseWords } from "./domain/budgetRaise";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { AddTransaction, formDraftNow } from "./features/AddTransaction";
import { Bin } from "./features/Bin";
import { RestoreBody, placeFor, type BinPlace } from "./features/BinParts";
import { LoadingScreen, loadingShapeFor } from "./components/LoadingScreen";
import { CoderView } from "./features/CoderView";
import { Budget } from "./features/Budget";
import { Dashboard } from "./features/Dashboard";
import { AlertsSummary } from "./features/AlertsSummary";
import { Database, type LedgerView } from "./features/Database";
import type { LedgerFilter } from "./domain/ledgerFilter";
import { DebtScreen } from "./features/DebtScreen";
import { Insights, type InsightsAt } from "./features/Insights";
import type { GoPlace, GoScreen, SettingsEdit } from "./domain/goAsk";
import { Settings } from "./features/Settings";
import { readIssued, renameSavedStatement, Statements } from "./features/Statements";
import { Button, Card, EmptyState, Money, Notice } from "./components/primitives";
import { SideBalances } from "./components/SideBalances";
import { readShownNotes, rememberNote } from "./data/shownNotes";
import { spendNoteFor } from "./domain/spendNote";
import { phraseNote } from "./data/aiClient";
import { Notifications } from "./components/Notifications";
import { dropWaitingFile, onFileSaved, onWaitingFile, saveFile, saveWaitingFile, type WaitingFile } from "./data/download";
import { holdUpdates, useUpdateAvailable } from "./data/updateCheck";
import { useBackToClose, useScreenHistory } from "./data/backButton";
import { Icon, type IconName } from "./components/Icon";
import { AskPanel } from "./features/AskPanel";
import { useProposalSink, type ChatHands } from "./features/useProposalSink";
import { EntryPeekProvider, askingAbout } from "./features/EntrySheet";
import { copiesFor } from "./domain/copyEntry";
import { useReportScreenFallback } from "./features/screenReport";
import { ScreenBoundary } from "./components/ScreenBoundary";
import { AppBoundary } from "./components/AppBoundary";
import { recoverLists } from "./domain/recovery";
import { changedSections } from "./domain/settingsDiff";
import { refusalWords, syncWords, type Problem } from "./domain/syncState";
import { useMediaQuery } from "./features/useMediaQuery";
import { aiSurfaceOn } from "./domain/aiSurface";
import type { Draft } from "./domain/entry";
import { loadLocalLedger } from "./data/localSource";
import { applyDebtMigration, planDebtMigration } from "./domain/debtMigration";
import { applyOpeningMigration, planOpeningMigration } from "./domain/year";
import { misdatedOpenings, OBSOLETE_REVENUE_CATEGORY } from "./domain/opening";
import { cleanedSettings } from "./domain/settingsCleanup";
import { linesRenamed, renameDebtRows, reopenedBy, underNamesNow, whoOf } from "./domain/connected";
import { asAmountAndFees, netWorth, outstandingOf, owedChange, parentOf, partOf, positionsOf, renameDebtAccount, withDebt, withFeesPaid, type Debt, type DebtEffect } from "./domain/debt";
import { keepSame, keepValue } from "./domain/keepRows";
import { financeAlerts, type Alert as Finding } from "./domain/alerts";
import { isBehalf, landingMonth, landingOf, type Landing } from "./domain/landing";
import { LANDED_MS, landingTarget } from "./features/landingTarget";
import { billStatuses } from "./domain/bills";
import { dropLimitKind, renameLimitKind, type MonthBill } from "./domain/budgetView";
import { checkAdd, checkRename, entriesCategory, limitsAfterEntries, moveEntriesRows, moveRowsBetween, namesOn, renameInLists, type EntriesMove, type MoveCategory } from "./domain/kindRename";
import { canUndo, saveUndo, undoBudgets, undoRecord, undoRows, undoSettings, type KindUndo, type UndoResult } from "./domain/kindUndo";
import { formatMoney, type Centavos } from "./domain/money";
import { costOf } from "./domain/totals";
import { totalSavingsBalance, totalWalletBalance, walletBalance, walletBalances } from "./domain/balances";
import { checkDraft, debtWalletDirection, draftToTransactions, emptyDraft, insertChronologically, notEditable } from "./domain/entry";
import { Planner } from "./features/Planner";
import { asSaving, coveredByEdit, isSave, linkPayments, misfiledSaving, paidSoFar, paysDebt, paysPlan, renamePlans, type Plan } from "./domain/planner";
import { goalInStep, type GoalForPlan } from "./domain/planGoal";
import { planSheetCsv, planSheetFilename, planSheetForAsk } from "./domain/planSheet";
import { sheetSavedNote } from "./domain/savedNote";
import { NO_OWNER, ownerChanges, ownerName as nameOfOwner } from "./domain/owner";
import { spreadCovered } from "./domain/covers";
import { formatMedium, getMonth, getYear, today } from "./domain/dates";
import { monthBrief, nextMonthStart } from "./domain/monthPlan";
import { settleLine, type Settlement } from "./domain/settleLine";
import { systemToCsv } from "./domain/csv";
import { sheetRequestOf, trailOf, type ExportAsk } from "./domain/exportAsk";
import { saveTrail, trailFor } from "./features/trailFile";
import { budgetToCsv, buildStatementBetween, statementFilename, statementToCsv } from "./domain/statements";
import type { StatementPlace } from "./domain/statementPeriod";
import type { StatementPart } from "./pdf/statementPdf";
import { buildSheet } from "./domain/statementSheet";
import { browserSettingsStore, type SettingsStore } from "./data/settingsStore";
import {
  checksum,
  createBackup,
  planStartClean,
  restore,
  type Backup,
  type BackupData,
  type BackupFile,
  type BackupOutcome,
  type RestoreMode,
} from "./domain/backup";
import { mergedWords } from "./domain/mergeBackup";
import { BROWSER_QUOTA, FIRESTORE_QUOTA } from "./domain/storage";
import { getPreference, setPreference } from "./theme";
import {
  firestoreLedger,
  firestoreSettingsStore,
  RowsNotSaved,
  saveBudget,
  seedIfEmpty,
  subscribeBudgets,
} from "./data/firestoreLedger";
import { mergeUnsaved, readUnsaved, unsavedLine, withoutSaved, writeUnsaved } from "./domain/unsaved";
import { useCloud } from "./data/useCloud";
import { SignIn } from "./features/SignIn";
import { accountGroups, KIND_LABEL, migrateAccounts, rememberRename, renameAccount, renameItem, type Account } from "./domain/accounts";
import { defaultSettings, isBlankSettings, type AppSettings } from "./domain/settings";
import { Activity } from "./features/Activity";
import { activityStore } from "./data/activityStore";
import { lineName, lineSummary, monthBefore, monthWords, paceWords, renameAllocations, type AllocationChange, type AllocationLine } from "./domain/monthAllocation";
import { applyAllocationChange } from "./domain/allocationApply";
import {
  binItems,
  binnedAgainWords,
  countWords,
  nameOf,
  restoredWords,
  restoreItems,
  restoreQuestion,
  undoRestore,
  type BinContext,
  type BinSection,
  type BinState,
  type Restored,
} from "./domain/binItems";
import { revisionSummary } from "./domain/budgetLock";
import { chatStore } from "./data/chatStore";
import { FREE_READS, resetsAt, usageLevel, usageToday } from "./data/usage";
import { logRecordCount } from "./data/readAll";
import { backupCost, backupCostWords } from "./domain/backupCost";
import { useUsage } from "./features/useUsage";
import { useConfirm } from "./components/Confirm";
import { aiLogStore } from "./data/aiLogStore";
import { aiEvent, itemsKnown, manualCorrections } from "./domain/aiLog";
import {
  binned as binnedEvent,
  budgetChanged,
  created as createdEvent,
  restored as restoredEvent,
  backupRestored,
  settingsChanged,
  planChanged,
  allocationChanged,
  updated as updatedEvent,
  BY_OWNER,
  dataTaken,
  purged,
  type ActivityEvent,
  type Provenance,
} from "./domain/activity";
import { settingsChanges, settingsChangesSummary } from "./domain/settingsChanges";
import type { BudgetYear, Budgets, DeletedTransaction, ReferenceLists, Transaction } from "./domain/types";

type Screen =
  | "dashboard"
  | "add"
  | "database"
  | "debt"
  | "insights"
  | "budget"
  /** What is planned to be paid later (docs/16-PLANNER.md). */
  | "planner"
  | "statements"
  | "bin"
  | "activity"
  | "settings"
  /** The assistant on a tab of its own: a phone's version of the floating chat. */
  | "ai";

/**
 * Every screen, in sidebar order.
 *
 * The icons are drawn shapes from components/Icon.tsx. They were text
 * characters, which each device draws from whichever font it has, so they
 * came out at mismatched sizes and, on some phones, as colour emoji.
 */
/*
 * One even list. A gap before Statements, to set the record screens apart,
 * read as a mistake (owner, 27 October 2026: "why the spacing is off? fix it").
 */
const NAV: { id: Screen; label: string; icon: IconName; primary?: boolean }[] = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard", primary: true },
  { id: "add", label: "Add", icon: "add", primary: true },
  { id: "database", label: "Database", icon: "ledger", primary: true },
  { id: "debt", label: "Debt", icon: "debt", primary: true },
  { id: "insights", label: "Insights", icon: "insights" },
  { id: "budget", label: "Budget", icon: "budget" },
  { id: "planner", label: "Planner", icon: "planner" },
  { id: "statements", label: "Statements", icon: "statements" },
  { id: "bin", label: "Bin", icon: "bin" },
  { id: "activity", label: "Activity", icon: "activity" },
  { id: "settings", label: "Settings", icon: "settings" },
];

/*
 * Every screen works on a phone.
 *
 * A phone once showed five screens and a note on the rest ("on a bigger
 * screen"). The owner asked twice on 2026-09-15 for nothing crucial to wait for
 * a desk, and for what one screen links to be reachable from it: the Debt
 * screen opens a statement, a notification opens Activity, the Dashboard opens
 * Insights. A screen that answered those with a note was a dead end. The bar
 * holds four or five of them; the rest are in the "More" sheet.
 */

/**
 * The phone bar, left to right, with Add raised in the centre of five.
 *
 * With AI off the bar held four, and Add had no centre: a raised button sat
 * right of it, then a level green pill, and the owner found both unbalanced
 * (25 October 2026: "make it balance or still in the center like before then
 * add another part from the system"). Insights takes the AI tab's place, so
 * Add stays in the middle and the other four keep their slots.
 */
const BAR: readonly Screen[] = ["dashboard", "database", "add", "budget", "insights"];
const BAR_WITH_AI: readonly Screen[] = ["dashboard", "database", "add", "budget", "ai"];

/** Whether this device last saw the chat on, for the moment before the settings arrive. */
const CHAT_SEEN_KEY = "fms.chatOn";

/** The bell while the ledger is still arriving: one array, so its identity never changes. */
const NO_FINDINGS: readonly Finding[] = [];

/** "amount and wallet": what a correction changed, for the message that confirms it. */
function changedWords(was: Transaction, now: Transaction): string {
  const fields: readonly (readonly [keyof Transaction, string])[] = [
    ["type", "type"],
    ["date", "date"],
    ["coversTo", "days covered"],
    ["amount", "amount"],
    ["fee", "fee"],
    ["total", "total"],
    ["category", "category"],
    ["item", "item"],
    ["description", "description"],
    ["fromWallet", "wallet"],
    ["toWallet", "destination"],
    ["status", "status"],
  ];
  const moved = was.amount !== now.amount || was.fee !== now.fee;
  const words = [...new Set(fields.filter(([key]) => was[key] !== now[key] && !(key === "total" && moved)).map(([, word]) => word))];
  if (words.length === 0) return "nothing changed";
  if (words.length === 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/**
 * The fixture is a snapshot ending 2026-08-28, so running against it anchors
 * "today" there: a demo ledger with no rows for the current month reports an
 * empty month, which is true and useless.
 */
const FIXTURE_AS_OF = "2026-08-29";

/** What a row says, for telling when a write has landed whole (`landing`). */
const rowSig = (t: Transaction): string => [t.date, t.type, t.fromWallet, t.toWallet, t.category, t.item, t.description, t.amount, t.fee, t.debtId ?? "", t.debtEffect ?? ""].join("|");

export default function App() {
  const cloud = useCloud();
  const [screen, setScreen] = useState<Screen>("dashboard");
  /** `go`, for the Back button, whose hook runs before `go` is defined (see useScreenHistory below). */
  const goRef = useRef<(id: Screen, place?: GoPlace) => void>(() => {});
  const [dbFilter, setDbFilter] = useState<"all" | "flagged">("all");
  /** A search another screen opened the Database with, such as a kind of spending on Budget. */
  /**
   * A search the Database opens with, and the notice that sent it there when
   * one did: shown above the rows, so they read as what the notice is about
   * (owner, 15 December 2026: "it redirect me to this section like it doesnt
   * even relate").
   */
  const dbView = useRef<LedgerView | null>(null);
  const [dbQuery, setDbQuery] = useState<{ query: string; at: number; filter?: LedgerFilter; notice?: { title: string; detail: string; keepIds?: readonly string[] | undefined } } | null>(null);
  /** Where Insights opens when another screen sends the owner there: a month, a year, a kind's entries. */
  const [insightsAt, setInsightsAt] = useState<{ to: InsightsAt; at: number } | null>(null);
  /**
   * The row the Add screen is editing, if any.
   *
   * Held here rather than in `AddTransaction` because it is set from the
   * Database, on a different screen. Cleared on save and on cancel, so the
   * form goes back to being a new entry.
   */
  const [editing, setEditing] = useState<Transaction | null>(null);
  /** The debt payment opened with its fee counted in the payment, from a finding that says so (`feeFixesFor`). */
  const [feeCountedFor, setFeeCountedFor] = useState<string | null>(null);
  /** The entry being edited, as a finding suggests it: what the form opens with, saved only when Save is pressed. */
  const [openedAs, setOpenedAs] = useState<Transaction | null>(null);
  /**
   * Short confirmations, each with at most one thing to do next (style guide §3.7).
   *
   * A list rather than one slot. With one slot every flash set a six second
   * timer that cleared whatever was showing when it fired, so a second
   * confirmation arriving four seconds after the first was wiped two seconds
   * later by the first one's timer. Each notice now keeps its own clock
   * (`Notice`), paused while it is pointed at, and at most three show.
   */
  const [toasts, setToasts] = useState<
    { id: number; text: string; detail?: string; note?: boolean; action?: { label: string; run: () => void } }[]
  >([]);
  const toastSeq = useRef(0);
  /** The newer version's notice, closed for this tab. It comes back on the next visit if still true. */
  const [updateClosed, setUpdateClosed] = useState(false);
  /** The top bar's height, so the notices start just under it at every width. */
  const topbarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = topbarRef.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const measure = (): void => document.documentElement.style.setProperty("--fms-topbar-h", `${Math.round(bar.getBoundingClientRect().bottom)}px`);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(bar);
    return () => watch.disconnect();
  }, []);
  /** Where to go once the Add form saves, when a screen sent it there ("Record payment"). */
  const [returnTo, setReturnTo] = useState<Screen | null>(null);
  /** Bumped on every recorded event, so the Activity screen refetches. */
  const [activityKey, setActivityKey] = useState(0);
  /** A newer build has been published than the one this tab is running. */
  const updateReady = useUpdateAvailable();
  /** So a missing rules deploy is reported once, not once per row saved. */
  const activityWarned = useRef(false);
  /** Accounts renamed in Settings, waiting for the settings object that renames them. See `handleRename`. */
  const pendingAccountRenames = useRef<[string, string][]>([]);
  /** A kind renamed a moment ago: its plans follow it onto the settings Settings sends next, as the debts follow an account. */
  const pendingItemRenames = useRef<[string, string][]>([]);
  /** A plan another screen opened on the Planner ("Pay" on the Dashboard or in Insights). */
  const [planFocus, setPlanFocus] = useState<{ readonly id: string; readonly pay: boolean; readonly at: number } | null>(null);
  /** The Dashboard's Allocate: the Budget screen opens its form once, at this press. */
  const [allocationFocus, setAllocationFocus] = useState<number | null>(null);
  /** The month a statement or the chat opened Budget at. */
  const [budgetAt, setBudgetAt] = useState<{ readonly month: string; readonly at: number } | null>(null);
  /** The statement its card in the chat opened, and a number that makes the screen anew for each one opened, never for a press on the menu. */
  const [statementAt, setStatementAt] = useState<StatementPlace | null>(null);
  const [statementNo, setStatementNo] = useState(0);
  /** The part of the Bin, and the thing in it, another screen sent the owner to ("2 removed plans are in the bin"). */
  const [binFocus, setBinFocus] = useState<{ readonly section: BinSection; readonly key?: string | undefined; readonly at: number } | null>(null);
  /** The floating chat on a computer: open now, and mounted since it was first opened. */
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMounted, setChatMounted] = useState(false);
  /** Words another screen put in the assistant's box, for the owner to finish: an entry asked about from its sheet. */
  const [askSeed, setAskSeed] = useState<{ readonly text: string; readonly at: number } | null>(null);
  /** The phone's AI tab: kept since it was first opened, hidden while another screen is up. */
  const [aiOpened, setAiOpened] = useState(false);
  /** The phone's list of the screens its bar has no room for. */
  const [moreOpen, setMoreOpen] = useState(false);
  /**
   * A card the assistant sent to the form from outside the Add screen, and the
   * last row the form saved. Held here because the assistant can be in three
   * places and the form is in one.
   */
  const [incoming, setIncoming] = useState<{ draft: Draft; at: number; cardId?: string | undefined } | null>(null);
  const [lastSaved, setLastSaved] = useState<{ draft: Draft; at: number; recordNumber?: number; cardId?: string | undefined } | null>(null);
  /*
   * What the Add form holds, for a chat that is not beside it: the phone's AI
   * screen, or the chat over another screen. Read again each time one of
   * them opens, since the form is on another screen then. Without it a card
   * sent to the form stayed "In the form" after the edit was called off
   * there (4 October 2026).
   */
  const formAway = useMemo(
    // Only while the form is on another screen: beside it, the chat hears the form itself.
    () => (screen !== "add" && (screen === "ai" || chatOpen) ? formDraftNow() : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [screen, chatOpen, lastSaved],
  );
  /** Phone and tablet: the bottom bar, and the phone's shorter list of screens. */
  const compact = useMediaQuery("(max-width: 1023px)");

  /**
   * "Today", which was frozen at 2026-08-29 for everybody.
   *
   * ── What it cost ────────────────────────────────────────────────────────
   *
   * On 2026-09-02 the owner typed "I transfer 1000 to cash 15 fee then use
   * that 1000 to pay my food today" and got two rows dated 2026-08-29, four
   * days earlier. Their reply was "you give wrong entry fix this".
   *
   * It was not only the assistant. The anchor is the whole app's idea of now,
   * so on live data the Dashboard read August 29, "this month" meant August
   * while September was running, and every budget, alert and insight
   * described a month that had already ended.
   *
   * The anchor exists for the fixture, and only the fixture: a demo ledger
   * ending in August has nothing in September, and reporting an empty month
   * would be true and useless. Signed into Firebase the rows are real and
   * current, so today is today.
   */
  const asOf = cloud.uid ? today() : FIXTURE_AS_OF;

  const base = loadLocalLedger();

  const seed = useMemo(() => {
    if (!base.loaded) return { transactions: [] as Transaction[], debts: [] };

    const plan = planDebtMigration(base.transactions, "Maya Credit", {
      debtId: "maya-credit",
      counterparty: "Maya",
      wallet: "Maya",
    });
    const withDebt = applyDebtMigration(base.transactions, plan);

    /**
     * The Excel carried each year's closing balance forward as Revenue, so
     * PHP 953.89 of money already owned was reported as 2026 income. This
     * reclassifies those five rows to `Opening`. Balances do not move by a
     * centavo, which `year.test.ts` asserts across all 440 rows.
     */
    const transactions = applyOpeningMigration(withDebt, planOpeningMigration(withDebt));

    return { transactions, debts: [plan.debt] };
  }, [base]);

  const [transactions, setTransactions] = useState<Transaction[]>(seed.transactions);
  const [deleted, setDeleted] = useState<DeletedTransaction[]>(base.deleted);
  const [budgets, setBudgets] = useState<Budgets>(base.budgets);

  /**
   * Settings persist across refreshes. The store is swapped for the Firestore
   * one in Phase 5: this is the only line that changes.
   */
  const store = useMemo(
    () => (cloud.uid ? firestoreSettingsStore(cloud.uid) : browserSettingsStore()),
    [cloud.uid],
  );
  /**
   * Names the debt migration turned into credit lines.
   *
   * Only used to build the initial category lists, before `settings` exists.
   * From then on `domain/settingsCleanup.ts` does the same job against the
   * live `settings.credits`, so a credit line added later is stripped too.
   */
  const creditNames = useMemo(
    () => new Set(seed.debts.map((d) => d.name.trim().toLowerCase())),
    [seed.debts],
  );
  const isCreditLine = (name: string): boolean =>
    creditNames.has(name.trim().toLowerCase());

  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...defaultSettings(),
    /**
     * Seeded from what this device is already showing.
     *
     * `defaultSettings()` says "system", and starting from that would push
     * "system" over a real choice the moment anything else was edited.
     */
    theme: getPreference(),
    accounts: base.loaded
      ? migrateAccounts(base.reference.wallets, base.reference.savings, base.transactions)
      : [],
    /**
     * A credit line is not a bill and not a revenue source.
     *
     * The Excel had "Maya Credit" in both lists, which is how PHP 5,450.00 of
     * borrowing became income and a PHP 2,688.79 repayment became a bill. The
     * debt module owns it now, so offering it here would invite the same
     * mistake on the next entry.
     */
    bills: base.reference.bills.filter((b) => !isCreditLine(b)),
    subscriptions: base.reference.subscriptions,
    /**
     * "Transfer of balance" is dropped. It was the Excel's way of starting a
     * year, and offering it again would invite booking money you already had
     * as income. The Add screen has a Starting balance flow instead.
     */
    revenueCategories: base.reference.revenueCategories.filter(
      (c) => c !== OBSOLETE_REVENUE_CATEGORY && !isCreditLine(c),
    ),
    spendingTypes: base.reference.spendingTypes,
    // The credit line the migration found, so it is manageable in Settings and
    // visible on the Debt screen from the first render.
    credits: seed.debts,
  }));
  /**
   * Which store has actually been read.
   *
   * A boolean is not enough. The store swaps from the browser to Firestore the
   * moment auth resolves, and a boolean stays true across that swap, so the
   * save effect fired against the NEW store carrying settings read from the
   * OLD one. On a fresh domain that meant writing empty accounts over the real
   * ones in Firestore before the Firestore read had even returned.
   *
   * Holding the store itself means "have I read THIS store", which is the
   * question that actually matters.
   */
  const [loadedStore, setLoadedStore] = useState<SettingsStore | null>(null);
  /** Settings as the database last had them, so a save sends only the sections that differ. */
  const lastSynced = useRef<AppSettings | null>(null);

  useEffect(() => {
    let cancelled = false;
    // A new store has not been read yet, whatever the previous one told us.
    setLoadedStore(null);
    lastSynced.current = null;
    void store.load().then((stored) => {
      // What is stored, before cleaning: whatever the cleaning changes is then saved back.
      if (!cancelled) lastSynced.current = isBlankSettings(stored) ? null : stored;
      /**
       * Clean on every load, not just on the first build.
       *
       * Filtering the lists when they are first constructed never runs again
       * once settings have been saved, so an obsolete entry like "Transfer of
       * balance" survives every reload. See `domain/settingsCleanup.ts`.
       */
      // A store with nothing in it means first run: keep the migrated
      // defaults. Anything else is saved data and wins, even if one of its
      // lists is empty.
      if (!cancelled && !isBlankSettings(stored)) {
        setSettings(cleanedSettings(stored));
        /**
         * The theme is the one setting with an effect outside React state:
         * a class on <html>, set from its own localStorage key so the page
         * does not flash on load. Storing it in settings without applying it
         * here meant it never actually synced, so signing in on a second
         * device showed the wrong theme with the right value saved.
         */
        setPreference(stored.theme);
      }
      if (!cancelled) setLoadedStore(store);
    }).catch((e: unknown) => {
      // Not marked loaded, so nothing is saved over what could not be read.
      if (cancelled) return;
      setSettingsFailed(true);
      setSyncError({ what: "settings-read", message: (e as Error).message });
    });
    return () => { cancelled = true; };
  }, [store]);

  useEffect(() => {
    // Never write to a store that has not been read yet.
    if (loadedStore !== store) return;
    /**
     * Only what changed, where the store can take a part.
     *
     * Settings went up as one document, so a change on the phone and a
     * different change on the laptop at the same time left only the later
     * one: its whole copy, with the other device's section as it was before,
     * replaced the document. Sections travel on their own now
     * (`domain/settingsDiff.ts`), and a settings change counts as waiting
     * until the database confirms it, like any other write.
     */
    const was = lastSynced.current;
    lastSynced.current = settings;
    if (store.savePart && was) {
      const part = changedSections(was, settings);
      if (Object.keys(part).length > 0) track(store.savePart(part, settings), "settings");
      return;
    }
    track(store.save(settings), "settings");
    // `track` only counts and reports; it is not an input to what is saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, settings, loadedStore]);

  /**
   * Settings changed somewhere else.
   *
   * The ledger has been a live subscription since Firestore was wired in, but
   * settings were read once at startup. An account renamed on the phone stayed
   * invisible on the desktop until a reload, which is the kind of split that
   * ends with two devices disagreeing about what an account is called.
   *
   * The store skips snapshots carrying this tab's own pending writes, so
   * saving does not feed back into loading.
   */
  useEffect(() => {
    if (loadedStore !== store || !store.subscribe) return;
    return store.subscribe((incoming) => {
      const next = cleanedSettings(incoming);
      // What the database now holds, so the save this sets off sends nothing back.
      lastSynced.current = incoming;
      setSettings((current) => {
        /**
         * Only accept a genuine change.
         *
         * A write produces two snapshots: a local one carrying
         * `hasPendingWrites` (which the store filters) and a second from the
         * server that does not. That second one echoes back what was just
         * saved. Setting state from it would give `settings` a new identity,
         * retrigger the save effect, and write again, forever, at real cost
         * against the Firestore quota.
         *
         * Comparing content rather than identity stops the echo dead.
         */
        if (checksum(current) === checksum(next)) return current;

        // Same reason as the load path: the theme has an effect outside
        // React state, so a change made on another device has to be applied
        // rather than merely stored.
        if (next.theme !== current.theme) setPreference(next.theme);

        return next;
      });
    });
  }, [store, loadedStore]);

  /** A read or background write the database refused, and what it was (domain/syncState.ts). */
  const [syncError, setSyncError] = useState<{ readonly what: Problem; readonly message: string } | null>(null);
  /** Closed by the owner: out of the corner, still listed under the bell until it is put right. */
  const [problemClosed, setProblemClosed] = useState<string | null>(null);
  /**
   * Where the rows on screen came from.
   *
   * "seed" means they are still the Excel fixture and have not reached
   * Firebase. "live" means they arrived from Firestore, which is the only
   * proof the upload actually landed. A row count alone proves nothing:
   * 441 looks the same either way.
   */
  const [ledgerSource, setLedgerSource] = useState<"seed" | "live">("seed");
  /**
   * Whether the database has answered at all, for the ledger and for the
   * budgets. Separate from `ledgerSource`, which stays "seed" on an empty
   * database: an empty answer is still an answer.
   */
  const [ledgerHeard, setLedgerHeard] = useState(false);
  const [budgetsHeard, setBudgetsHeard] = useState(false);
  /** A settings read that failed still ends the wait: the screens show what they have, and the error says why. */
  const [settingsFailed, setSettingsFailed] = useState(false);
  const [uploading, setUploading] = useState(false);

  /**
   * Live ledger.
   *
   * The snapshot fires immediately from the offline cache, then on every
   * change: including one made on the phone while this tab was open. An empty
   * database is seeded once from the fixture; after that the fixture is never
   * consulted again.
   */
  useEffect(() => {
    const uid = cloud.uid;
    if (!uid) {
      setLedgerSource("seed");
      return;
    }

    let seeding = false;
    const ledger = firestoreLedger(uid);

    const stop = ledger.subscribe(
      (snap) => {
        setLedgerHeard(true);
        if (snap.transactions.length === 0 && snap.deleted.length === 0) {
          // Nothing there yet. Seed once, from what is already in memory.
          if (seeding || seed.transactions.length === 0) return;
          seeding = true;
          void seedIfEmpty(uid, seed.transactions, settingsRef.current)
            .then((r) => { if (r.seeded) flash(`Uploaded ${r.count} transactions to Firebase.`); })
            .catch((e: Error) => setSyncError({ what: "upload", message: e.message }));
          return;
        }
        const wait = landing.current;
        if (wait) {
          if (Date.now() > wait.until) landing.current = null;
          else {
            const live = new Map(snap.transactions.map((t) => [t.id, t]));
            const bin = new Map(snap.deleted.map((t) => [t.id, t]));
            let whole = true;
            for (const [id, sig] of wait.sig) {
              const t = live.get(id) ?? bin.get(id);
              if (!t || rowSig(t) !== sig || (wait.binned !== undefined && wait.binned.has(id) !== bin.has(id))) {
                whole = false;
                break;
              }
            }
            // Part way: the finished result stays on screen.
            if (!whole) return;
            landing.current = null;
          }
        }
        // The same rows as shown stay the same list, so no figure is worked out again for them (`keepRows.ts`).
        setTransactions((held) => keepSame(held, snap.transactions) as Transaction[]);
        setDeleted((held) => keepSame(held, snap.deleted) as DeletedTransaction[]);
        setLedgerSource("live");
        // A live update answers a failed read or upload of the ledger, and nothing else.
        setSyncError((was) => (was && (was.what === "ledger-read" || was.what === "upload") ? null : was));

        /**
         * The row being corrected went to the bin on another device.
         *
         * The form kept it open, and saving would have written the correction
         * onto a row sitting in the bin, live on one screen and binned on the
         * other. It closes now, and says why.
         */
        const open = editingRef.current;
        if (open && snap.deleted.some((t) => t.id === open.id)) {
          setEditing(null);
          flash(
            `#${String(open.recordNumber).padStart(4, "0")} was moved to the bin on another device, so its edit was closed. Restore it from the bin to edit it.`,
          );
        }
      },
      (e) => {
        // An answer, if a refusal: the screens stop waiting and the error says why.
        setLedgerHeard(true);
        setSyncError({ what: "ledger-read", message: e.message });
      },
    );

    const stopBudgets = subscribeBudgets(
      uid,
      (b) => {
        setBudgetsHeard(true);
        if (Object.keys(b).length > 0) setBudgets((held) => keepValue(held, b));
      },
      () => setBudgetsHeard(true),
    );

    return () => { stop(); stopBudgets(); };
    // `settings` is read through a ref so a settings edit does not tear down
    // and rebuild the ledger subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud.uid, seed.transactions]);

  /**
   * Every figure waits for all three parts: the accounts (settings), the
   * entries and the budgets. On a phone the entries arrived first and the
   * screens drew them against no accounts and no budget: net worth PHP
   * 0.00, "No budget set", every wallet empty, for seconds after each
   * refresh. Not signed in, everything is already in memory.
   */
  const ready = !cloud.uid || ((loadedStore === store || settingsFailed) && ledgerHeard && budgetsHeard);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  /** The row being corrected, for the live ledger to check against without resubscribing. */
  const editingRef = useRef(editing);
  editingRef.current = editing;

  /** Writes through to Firestore when connected; a no-op when local. */
  /**
   * Writes the database has not confirmed yet.
   *
   * A write made offline does not fail: the offline cache keeps it and the
   * promise waits. So nothing on screen changed while entries piled up on the
   * device, and a saved entry looked the same as one still waiting. The owner
   * asked what happens when the connection cuts off; this counts what is
   * waiting, so the banner can say how many and that they are safe.
   */
  const [pending, setPending] = useState(0);
  /**
   * A write the database refused, kept until it is dismissed.
   *
   * Apart from `syncError`, which every live update clears: one arrives the
   * moment a refused write is rolled back, so a refusal reported there was
   * gone before it could be read.
   */
  const [writeError, setWriteError] = useState<{ readonly what: Problem; readonly message: string } | null>(null);
  const track = (write: Promise<unknown>, what: Problem): void => {
    setPending((count) => count + 1);
    write
      // A later save of the same kind arriving means the cause was put right.
      .then(() => setWriteError((was) => (was?.what === what ? null : was)))
      .catch((e: Error) => setWriteError({ what, message: e.message }))
      .finally(() => setPending((count) => Math.max(0, count - 1)));
  };

  /**
   * Entries the database refused, kept on this device until they reach it.
   * See `domain/unsaved.ts` for the two days of borrowing this came from.
   */
  /**
   * "Start clean" writing to the database: how far it has got.
   *
   * The owner's first run wrote 900 of 3,070 rows and stopped, with nothing
   * on screen to say it was still going. It now says how far it is, and the
   * browser asks before the page is left while it is.
   */
  const [cleaning, setCleaning] = useState<{ done: number; total: number } | null>(null);
  /**
   * A bulk write landing: the rows it leaves, by what they say. Firestore
   * shows a write of several batches one batch at a time, so a rename of
   * Gcash (857 rows) read −₱441.08 for two seconds between them, half the
   * rows under each name (final test, 9 November 2026). Until a snapshot
   * holds every one of them as written, the finished result stays on screen.
   */
  const landing = useRef<{ readonly sig: ReadonlyMap<string, string>; readonly binned?: ReadonlySet<string>; readonly until: number } | null>(null);
  const writingClean = cleaning !== null;
  // Never reload into a new version halfway through writing a file into the database.
  useEffect(() => {
    holdUpdates("start-clean", writingClean);
  }, [writingClean]);
  useEffect(() => {
    if (!writingClean) return;
    const hold = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [writingClean]);

  const [unsaved, setUnsaved] = useState<Transaction[]>([]);
  useEffect(() => {
    setUnsaved(cloud.uid ? readUnsaved(cloud.uid) : []);
  }, [cloud.uid]);
  const keepUnsaved = (next: Transaction[]): void => {
    setUnsaved(next);
    if (cloud.uid) writeUnsaved(cloud.uid, next);
  };

  /**
   * A write to the database. Given `rows` above 150 (a rename, a move between
   * lists, a merge, a bulk fix), it says how far it has got and the browser
   * asks before the tab closes, as a restore does: a rename of Gcash closed
   * in its first seconds could leave the account split (final test, 9
   * November 2026). `fn` is handed the progress to report.
   */
  const push = (
    fn: (l: ReturnType<typeof firestoreLedger>, progress?: (done: number, total: number) => void) => Promise<void>,
    rows = 0,
    /** The rows this write leaves, as it leaves them: the screen keeps them until the database shows all of them (`landing`). */
    expect?: { readonly rows: readonly Transaction[]; readonly binned?: readonly Transaction[] },
  ): void => {
    if (!cloud.uid) return;
    const uid = cloud.uid;
    const big = rows > 150;
    if (big) setCleaning({ done: 0, total: rows });
    if (expect && expect.rows.length + (expect.binned?.length ?? 0) > 150) {
      const sig = new Map<string, string>();
      for (const t of [...expect.rows, ...(expect.binned ?? [])]) sig.set(t.id, rowSig(t));
      landing.current = { sig, ...(expect.binned ? { binned: new Set(expect.binned.map((t) => t.id)) } : {}), until: Date.now() + 60_000 };
    }
    track(
      fn(firestoreLedger(uid), big ? (done, total) => setCleaning({ done, total }) : undefined).finally(() => {
        if (big) setCleaning(null);
        // Taken by the server: the next snapshot is the truth, whatever it holds.
        if (landing.current) landing.current = { ...landing.current, until: Math.min(landing.current.until, Date.now() + 3_000) };
      }).catch((e: unknown) => {
        if (e instanceof RowsNotSaved) {
          setUnsaved((prev) => {
            const next = mergeUnsaved(prev, e.rows);
            writeUnsaved(uid, next);
            return next;
          });
        }
        throw e;
      }),
      "entries",
    );
  };

  /** Send the kept rows again, after the cause is put right. What arrives leaves the list. */
  const retryUnsaved = (): void => {
    if (!cloud.uid || unsaved.length === 0) return;
    const uid = cloud.uid;
    const rows = unsaved;
    setWriteError(null);
    track(
      firestoreLedger(uid)
        .saveMany(rows)
        .then(() => keepUnsaved(withoutSaved(unsaved, rows)))
        .catch((e: unknown) => {
          if (e instanceof RowsNotSaved) {
            const stillRefused = new Set(e.rows.map((t) => t.id));
            keepUnsaved(rows.filter((t) => stillRefused.has(t.id)));
          }
          throw e;
        }),
      "entries",
    );
  };

  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const up = (): void => setOnline(true);
    const down = (): void => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  /** A save that takes a moment is normal; only one still waiting after three seconds is mentioned. */
  const [slow, setSlow] = useState(false);
  const waiting = pending > 0;
  useEffect(() => {
    if (!waiting) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), 3000);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  /** Closing the tab offline with changes waiting: the browser asks first. */
  useEffect(() => {
    if (!waiting || online) return;
    const hold = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [waiting, online]);

  /**
   * Offline, slow or refused, said once (domain/syncState.ts), for the corner
   * and for the bell alike. Only a signed-in app talks to a database.
   */
  const problem = writeError ?? syncError;
  const sync = syncWords({
    online: cloud.uid ? online : true,
    pending: cloud.uid && (slow || !online) ? pending : 0,
    error: problem?.message ?? null,
    ...(problem ? { what: problem.what } : {}),
  });
  const syncKey = sync ? `${sync.title}|${problem?.message ?? ""}` : null;
  /** The bell's list is open: the corner stays clear so the two never overlap. */
  const [bellOpen, setBellOpen] = useState(false);
  /** The finding a tap on the bell brought to this screen, and whether its part of the screen was found (`bellTarget.ts`). */
  const [landOn, setLandOn] = useState<{ readonly id?: string; readonly title: string; readonly detail: string; readonly at: number; readonly rows?: boolean } | null>(null);
  /** The screen was opened by a press in the chat: what was pressed, and where the chat was. Until they go elsewhere. */
  const [fromChat, setFromChat] = useState<{ readonly said: string; readonly screen: Screen } | null>(null);

  /**
   * Write the audit event beside the data write.
   *
   * Deliberately not awaited and deliberately not able to fail the caller. A
   * ledger write that succeeded must not report an error because its audit
   * entry did not: the owner would be told their money did not save when it
   * did. So a failed event surfaces in the sync banner and nowhere else, and
   * the direction this fails in is the one where the ledger is right.
   */
  const record = (...events: readonly ActivityEvent[]): void => {
    const store = activityStore(cloud.uid ?? null);
    for (const event of events) {
      store.record(event).catch((e: Error) => {
        /**
         * Said once, not once per row.
         *
         * The commonest cause by far is the rules for this collection not
         * being deployed yet, which is one fact about the project rather than
         * a problem with this row. Eight rows off one screenshot would
         * otherwise raise the same banner eight times, and a permission
         * message repeated eight times reads like eight failures.
         */
        if (activityWarned.current) return;
        activityWarned.current = true;
        // Never over a refusal that matters more: the trail is a record, not the ledger.
        setSyncError((was) => was ?? { what: "activity", message: e.message });
      });
    }
    setActivityKey((n) => n + 1);
  };

  /**
   * A change to Settings made anywhere but the Settings screen, said in
   * Activity the way that screen's own saves are (`settingsChanges`).
   */
  const changeSettingsFrom = (where: string, update: (s: AppSettings) => AppSettings, by: Provenance = BY_OWNER): void => {
    const changes = settingsChanges(settings, update(settings));
    if (changes.length > 0) record({ ...settingsChanged(settingsChangesSummary(changes, where), by), after: changes.map((c) => `${c.area}: ${c.line}`).join("\n") });
    setSettings(update);
  };

  /**
   * Reference lists are derived from settings, so every screen keeps working
   * against the shape it already knows while Settings edits the richer model.
   *
   * Names are made unique on the way through. A balance is keyed by name, so
   * two accounts called "Cash" are one wallet as far as money is concerned,
   * and listing both showed the same balance twice on every panel and offered
   * the same choice twice in every picker. New accounts cannot collide,
   * `validateAccount` refuses that, but a pair already in the settings
   * document predates the check and has to render sensibly anyway.
   */
  const reference: ReferenceLists = useMemo(() => {
    const namesOf = (kinds: readonly Account["kind"][]): string[] => [
      ...new Set(
        settings.accounts
          .filter((a) => kinds.includes(a.kind) && !a.archived)
          .map((a) => a.name.trim())
          .filter(Boolean),
      ),
    ];

    /*
     * A list that is empty in Settings is read from the entries meanwhile.
     *
     * 27 September 2026: all four were empty after a restore from files that
     * had none, and the assistant was told there were no kinds, so its
     * questions offered nothing and answers like "//fix this" became items.
     * The entries still name every kind. Nothing is saved by this; Settings,
     * Data, Rebuild categories saves them (domain/recovery.ts).
     */
    const anyEmpty =
      settings.bills.length === 0 ||
      settings.subscriptions.length === 0 ||
      settings.revenueCategories.length === 0 ||
      settings.spendingTypes.length === 0;
    const lists = anyEmpty ? recoverLists(transactions, settings, settings.credits.map((c) => c.name)) : settings;

    return {
      wallets: namesOf(["spending"]),
      savings: namesOf(["savings", "goal", "reserve"]),
      accountKinds: Object.fromEntries(settings.accounts.filter((a) => !a.archived && a.name.trim()).map((a) => [a.name.trim(), a.kind])),
      bills: lists.bills,
      subscriptions: lists.subscriptions,
      revenueCategories: lists.revenueCategories,
      spendingTypes: lists.spendingTypes,
      /**
       * The credit lines, so the reader knows they are not accounts.
       *
       * Without this, "the credit is from maya credit" found the account
       * "Maya" inside those words and produced a transfer from Maya to Maya.
       * A credit line is where borrowed money comes from; naming one is
       * naming debt.
       */
      credits: settings.credits.filter((c) => !c.archived).map((c) => c.name),
      stopped: settings.stopped,
      onBehalf: settings.credits
        .filter((c) => !c.archived && c.form === "pass-through")
        .map((c) => ({ id: c.id, name: c.name, side: c.kind === "receivable" ? ("owed" as const) : ("held" as const) })),
      // The Planner, so every figure that sets money aside reads the same plans (docs/16-PLANNER.md, P5).
      plans: settings.plans ?? [],
      // And the allocations, for the same reason (docs/17-ALLOCATIONS.md, A5).
      allocations: settings.allocations ?? [],
    };
  }, [settings, transactions]);

  const view = useMemo(() => {
    const positions = positionsOf(settings.credits, transactions, asOf);
    const wallets = totalWalletBalance(transactions, reference.wallets);
    const savings = totalSavingsBalance(transactions, reference.savings);
    const worth = netWorth(wallets, savings, positions);
    return {
      worth,
      /**
       * What you owe, not what anyone owes you.
       *
       * This added up every position, whichever way it pointed. Paying a
       * friend's PHP 4.00 meal on 26 September 2026 turned "after PHP
       * 5,000.00 owed" into "after PHP 5,004.00 owed", counting money coming
       * back to you as a debt of yours.
       *
       * Net worth beside it was right the whole time, because `netWorth` has
       * always kept the two sides apart: it adds receivables and subtracts
       * payables, and hands back both. So the figure was already worked out
       * correctly one line above, and this is the one it should always have
       * used.
       */
      owed: worth.youOwe,
      /** Someone else's money the owner holds (On behalf): net worth takes it off too, said apart. */
      held: worth.heldForOthers,
      positions,
      rows: walletBalances(
        transactions,
        [...reference.wallets, ...reference.savings],
        reference.savings,
      ),
    };
  }, [transactions, settings.credits, reference, asOf]);

  /**
   * The balances in the sidebar, on a computer.
   *
   * The space under the menu was empty (owner, 28 September 2026: "add my
   * wallets etc here like make it clean ui"). It holds what can be used now,
   * each account under the heading Settings gives it, and what is owed.
   * Accounts at nothing outside the spending wallets fold into one quiet
   * line, so three empty reserves do not push the rest out of sight.
   */
  const side = useMemo(() => {
    const { options, groups } = accountGroups(view.rows.map((r) => r.name), settings.accounts, reference);
    const byHeading = new Map<string, { name: string; balance: number }[]>();
    for (const name of options) {
      const row = view.rows.find((r) => r.name === name);
      if (!row) continue;
      const heading = groups[name] ?? "";
      byHeading.set(heading, [...(byHeading.get(heading) ?? []), { name, balance: row.balance }]);
    }
    const usable = view.rows.filter((r) => reference.wallets.includes(r.name)).reduce((sum, r) => sum + r.balance, 0);
    /*
     * Each line still owed, either way, as the Debt screen lists them: an
     * archived line still owed counts, and one paid past what was owed is
     * owed by nobody (`owedTotals`), so the father's PHP 600.00 back for PHP
     * 599.00 is not "-PHP 1.00" here and nothing on the Dashboard.
     */
    const owed = view.positions
      .filter((p) => p.debt.form !== "pass-through" && p.outstanding > 0)
      .map((p) => ({ id: p.debt.id, name: p.debt.name, receivable: p.debt.kind === "receivable", amount: p.outstanding }));
    return { groups: [...byHeading], usable, owed };
  }, [view.rows, view.positions, settings.accounts, reference]);

  /**
   * Everything worth a look, worst first: the bell on every screen and the
   * Dashboard's short list read this one list, so the two cannot disagree.
   */
  /*
   * Firestore's free day, as a notification, a toast and a popup (owner,
   * 28 September 2026: "add a pop up when firestore limit is reached also a
   * notification too"). Near it on this device's own count, a notification
   * and one toast a day; refused by Firestore for being over it, a
   * notification and one popup a day. Both open Settings on Data.
   */
  const usage = useUsage();
  const usageAt = usageLevel(usage);
  const [settingsOpenTab, setSettingsOpenTab] = useState<{ tab: string; at: number; edit?: SettingsEdit | undefined } | undefined>(undefined);
  /** Where the assistant's own screen puts its Clear, on a phone and a tablet. */
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const usageAlert: Finding | null = useMemo(
    () =>
    usageAt === "ok"
      ? null
      : {
          id: `firestore-usage-${usage.day}`,
          level: usageAt === "over" ? "over" : "warn",
          area: "settings",
          title: usageAt === "over" ? "The database's free limit for today is used up" : "The database's free limit for today is nearly used",
          detail:
            usageAt === "over"
              ? `Firestore refused ${usage.exhaustedWhat ?? "a request"}. Entries are kept on this device and saved when it starts again at ${resetsAt()}.`
              : `This device has read ${usage.reads.toLocaleString()} of the ${FREE_READS.toLocaleString()} documents Firestore allows free each day. It starts again at ${resetsAt()}.`,
          weight: usageAt === "over" ? 100 : 60,
        },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [usageAt, usage.day, usage.reads, usage.exhaustedWhat],
  );
  const { confirm: confirmUsage, dialog: usageDialog } = useConfirm();
  useEffect(() => {
    if (usageAt === "ok") return;
    const key = `fms.usageSaid.${usage.day}.${usageAt}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Without storage it may be said again after a reload, which is the safer mistake.
    }
    if (usageAt === "near") {
      flash(`The database's free reads for today are nearly used on this device: ${usage.reads.toLocaleString()} of ${FREE_READS.toLocaleString()}.`, {
        label: "See it",
        run: () => {
          go("settings");
          setSettingsOpenTab({ tab: "data", at: Date.now() });
        },
      });
      return;
    }
    void confirmUsage({
      title: "Today's free database limit is used up",
      body: `Firestore has refused ${usage.exhaustedWhat ?? "a request"} because the project used its free allowance for today. Anything you add is kept on this device and saved when the allowance starts again at ${resetsAt()}. Nothing is lost. Settings, Data shows what this device used.`,
      confirmLabel: "Open Settings, Data",
      cancelLabel: "Close",
    }).then((ok) => {
      if (!ok) return;
      go("settings");
      setSettingsOpenTab({ tab: "data", at: Date.now() });
    });
    // `go` and `flash` are stable for this; the level and the day decide it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usageAt, usage.day]);

  /*
   * The ledger as every report reads it: spending over several days spread
   * over them (`covers.ts`). The Database, the form, the Bin and the
   * statements read the ledger itself.
   */
  const reportRows = useMemo(() => spreadCovered(transactions), [transactions]);

  /*
   * Everything in the Bin, read once for the screen, its count in the menu,
   * the chat and the assistant (`domain/binItems.ts`): entries, plans,
   * allocations, limits and a month's budget (owner, 22 December 2026: "put
   * all things removed or deleted here ... sync it to every part").
   */
  const binState = useMemo<BinState>(
    () => ({ transactions, deleted, plans: settings.plans ?? [], allocations: settings.allocations ?? [], budgets }),
    [transactions, deleted, settings.plans, settings.allocations, budgets],
  );
  const binCtx = useMemo<BinContext>(() => ({ reference, accounts: settings.accounts, debts: settings.credits, asOf }), [reference, settings.accounts, settings.credits, asOf]);
  const inBin = useMemo(() => binItems(binState, binCtx), [binState, binCtx]);

  /*
   * The bell follows the screen, a moment behind. Its findings read the whole
   * ledger several times over, and doing that in the same breath as a save
   * held the screen still (owner, 28 December 2026: "it lags a bit then its
   * instantly ok").
   */
  const { accounts, credits, lowBalanceThreshold, plans: plansNow, allocations: allocationsNow } = settings;
  const read = useMemo(
    () => ({ transactions, reportRows, budgets, reference, accounts, credits, lowBalanceThreshold, plans: plansNow ?? [], allocations: allocationsNow ?? [] }),
    [transactions, reportRows, budgets, reference, accounts, credits, lowBalanceThreshold, plansNow, allocationsNow],
  );
  const late = useDeferredValue(read);
  // Turns true in the same pass as the rows it speaks for, so an empty ledger's findings are never shown first.
  const lateReady = useDeferredValue(ready);
  const financeFindings = useMemo(() => {
    const { transactions, reportRows, budgets, reference, accounts, credits, lowBalanceThreshold, plans, allocations } = late;
    const safe = monthBrief({ transactions: reportRows, reference, budgets, debts: credits, year: getYear(asOf), month: getMonth(asOf), asOf }).safe;
    return financeAlerts({
      transactions: reportRows,
      accounts,
      budgets,
      debts: credits,
      bills: billStatuses(transactions, reference, asOf),
      lowBalanceThreshold,
      asOf,
      spendingTypes: reference.spendingTypes,
      safe,
      // The month's last week, as the Dashboard shows it.
      next: safe && safe.monthDaysLeft <= 7 ? nextMonthStart({ transactions: reportRows, reference, budgets, debts: credits, asOf }, safe) : null,
      plans,
      // This month's money before its plans: next month's first days are not this month's plans' to cover (`Planner.tsx`).
      freeBeforePlans: safe ? safe.free + safe.reservedPlans + safe.reservedAhead : null,
      allocations,
    });
  },
    [late, asOf],
  );
  const alerts = useMemo(() => (usageAlert ? [usageAlert, ...financeFindings] : financeFindings), [usageAlert, financeFindings]);

  const flash = (message: string, action?: { label: string; run: () => void }): void => {
    toastSeq.current += 1;
    const id = toastSeq.current;
    setToasts((prev) => [...prev, action ? { id, text: message, action } : { id, text: message }].slice(-3));
  };
  const closeToast = (id: number): void => setToasts((prev) => prev.filter((t) => t.id !== id));

  /**
   * A note after spending, calm and once (`domain/spendNote.ts`).
   *
   * Worked out here from the ledger as it was before the save; worded by the
   * model when AI and its "Budget notes" surface are on and it answers
   * quickly with the note's own figures, and in the device's words when not.
   * Which notes were said is kept on this device, so each is said once.
   */
  const noteAfterSave = (saved: readonly Transaction[], before: readonly Transaction[]): void => {
    if (settings.budgetNotes === false) return;
    const note = spendNoteFor(saved, before, budgets, asOf, readShownNotes(), {
      debts: settings.credits,
      accounts: [...reference.wallets, ...reference.savings],
      spendingTypes: reference.spendingTypes,
    });
    if (!note) return;
    rememberNote(note.id);
    for (const id of note.also ?? []) rememberNote(id);
    const show = (words: string): void => {
      toastSeq.current += 1;
      const id = toastSeq.current;
      setToasts((prev) => [...prev, { id, text: note.title, detail: words, note: true, action: { label: "Budget", run: () => go("budget") } }].slice(-3));
    };
    const worded = settings.ai.enabled && settings.ai.features.notes !== false && online;
    if (!worded) {
      show(note.text);
      return;
    }
    void phraseNote(note, settings.ai.model ? { provider: settings.ai.provider, model: settings.ai.model } : {}).then((words) => show(words ?? note.text));
  };

  /**
   * Whether this ledger renumbers on every write.
   *
   * The Excel did, and the ledger here does until it lives in Firebase (spec
   * 5.11). Firebase keeps the number a row was saved with. Every write path
   * asks this one question, so the numbers on screen never disagree with the
   * numbers stored.
   */
  const renumbers = ledgerSource !== "live";

  /*
   * The ledger as it stands right now, rows saved a moment ago included.
   * "Add ready" saves several cards in one go, before the screen redraws, and
   * each card's note was worked out against the ledger without the cards
   * before it: three Food cards took Food past its limit and none said so
   * (7 October 2026 limits audit).
   */
  const ledgerNow = useRef(transactions);
  ledgerNow.current = transactions;

  const handleSave = (rows: Transaction[], by: Provenance = BY_OWNER): void => {
    /**
     * Stamped here, at the one place provenance is known.
     *
     * `draftToTransactions` builds a row from a draft and has no idea who
     * asked for it, so marking it there would mean threading provenance
     * through the whole domain layer for one field. Every writer comes
     * through here.
     */
    /*
     * "manual" or "ai", which is what a row may carry and what the database
     * rules accept. It was written as the actor ("owner"), and a cast hid the
     * mismatch, so from 2026-09-17 every hand-typed row was refused by the
     * database while the assistant's own rows saved. Nothing on screen said
     * so until the next reload, when the row was simply gone.
     */
    // Under the names the accounts have now: a card or a form left open since a rename still holds the old one (`nameNow`).
    const stamped: Transaction[] = rows.map((r) => ({ ...underNamesNow(r, settings.accounts), entrySource: by.actor === "ai" ? "ai" : "manual" }));
    // A new entry for someone archived reopens them, from the form or the chat alike.
    const reopened = new Set(stamped.flatMap((r) => (r.debtId && settings.credits.some((d) => d.id === r.debtId && d.archived) ? [r.debtId] : [])));
    if (reopened.size > 0) changeSettingsFrom("by a new entry", (s) => ({ ...s, credits: s.credits.map((d) => (reopened.has(d.id) ? { ...d, archived: false } : d)) }), by);

    setTransactions((prev) => insertChronologically(prev, stamped, { renumber: renumbers }));
    push((l) => l.saveMany(stamped));
    record(...stamped.map((r) => createdEvent(r, by, settings.credits)));

    /**
     * The number the row ended up with, not the one it was handed.
     *
     * Where the ledger renumbers, a back-dated entry takes its place among the
     * dates and its number changes with it. "Saved. Record #0442." for a row
     * that landed at #0300 sent you looking for the wrong row.
     */
    const landed = renumbers
      ? // The rows saved a moment ago counted: two cards added together both said "Record #0432" (29 December 2026).
        insertChronologically(ledgerNow.current.filter((t) => !stamped.some((r) => r.id === t.id)), stamped).find((t) => t.id === stamped[0]?.id)
      : stamped[0];
    const number = `#${String(landed?.recordNumber ?? 0).padStart(4, "0")}`;
    flash(
      // Offline, a save is kept on the device and says so, rather than reading like one that arrived.
      cloud.uid && !online
        ? `Saved on this device${rows.length > 1 ? `: ${rows.length} rows` : ` as ${number}`}. It goes to the database when the connection is back.`
        : rows.length > 1
          ? `Saved. ${rows.length} rows added.`
          : `Saved. Record ${number}.`,
      // The saved row, one tap away: the Database searched for its number.
      rows.length === 1
        ? {
            label: "View",
            run: () => {
              go("database");
              setDbFilter("all");
              setDbQuery({ query: number, at: Date.now() });
            },
          }
        : undefined,
    );
    const before = ledgerNow.current;
    ledgerNow.current = [...before, ...stamped];
    noteAfterSave(stamped, before);
  };

  /**
   * Replace a row that already exists.
   *
   * Keyed on id, and the record number is carried over rather than reissued:
   * an edit is the same entry corrected, and renumbering it would break every
   * reference to it, including the one in the toast that just told you what
   * it was.
   *
   * Written through to Firestore by the same `saveMany` an insert uses, which
   * writes by id, so an update overwrites rather than duplicating.
   */
  /*
   * What is left on a line, cleared in one step (`settleLine.ts`): Father's
   * extra PHP 1.00 kept as the owner's (13 October 2026). Offered for money
   * held or paid for someone and for any line paid past zero; a real loan
   * only when what is left is PHP 100.00 or less, so a debt is never one
   * press from being called forgiven.
   */
  const settlementFor = (debt: Debt): Settlement | null => {
    const found = settleLine(debt, transactions, reference, asOf);
    if (!found) return null;
    const left = transactions.filter((t) => t.debtId === debt.id).reduce((sum, t) => sum + owedChange(t), 0);
    return debt.form === "pass-through" || left < 0 || Math.abs(left) <= 10000 ? found : null;
  };
  const settleDebt = (debt: Debt, by: Provenance = BY_OWNER): void => {
    // The limit above is on showing the button; asked for by name in the chat, any line can be cleared.
    const found = settleLine(debt, transactions, reference, asOf);
    if (!found) return;
    if (found.update) handleUpdate([found.update], by);
    handleSave([{ ...found.add, id: `t-${Date.now()}`, recordNumber: sink.nextRecordNumber } as Transaction], by);
  };

  /*
   * The screens' one-tap Clear asks first, saying what it writes: a stray tap
   * saved an entry with no question (owner, 27 October 2026: "Add validation
   * to button like I accidentally click this"). The chat's card is its own
   * question, so it clears without a second one.
   */
  const { confirm: confirmSettle, dialog: settleDialog } = useConfirm();
  const { confirm: confirmRestore, dialog: restoreDialog } = useConfirm();
  const settleAsked = (debt: Debt): void => {
    const found = settlementFor(debt);
    if (!found) return;
    void confirmSettle({
      title: `${found.action}?`,
      body: `${found.words} It is saved as an entry, in the Database and the activity trail, and can be moved to the bin.`,
      confirmLabel: found.action,
      tone: "normal",
    }).then((ok) => {
      if (ok) settleDebt(debt);
    });
  };

  /** Lines a change to their entries opened since the page did: put back when that change is undone. */
  const openedHere = useRef(new Set<string>());

  /**
   * An archived line a change to its entries leaves with money on it is open
   * again (`reopenedBy`), and the notice says so. Binning the payment that
   * settled a loan left the loan owed and on no screen but the bell.
   */
  const keepOpen = (after: readonly Transaction[], by: Provenance): string => {
    const open = reopenedBy(settings.credits, transactions, after);
    // The change that opened one, taken back: settled as before, so archived as before. An Undo that left the line open was half of one.
    const shut = settings.credits.filter((d) => !d.archived && openedHere.current.has(d.id) && outstandingOf(after, d.id) === 0);
    if (open.length === 0 && shut.length === 0) return "";
    const ids = new Map([...open.map((d) => [d.id, false] as const), ...shut.map((d) => [d.id, true] as const)]);
    for (const [id, archived] of ids) {
      if (archived) openedHere.current.delete(id);
      else openedHere.current.add(id);
    }
    changeSettingsFrom("by a change to its entries", (s) => ({ ...s, credits: s.credits.map((d) => (ids.has(d.id) ? { ...d, archived: ids.get(d.id) === true } : d)) }), by);
    const said = (lines: readonly Debt[], one: string, many: string): string => {
      const names = [...new Set(lines.map((d) => d.name.trim()))];
      return names.length === 0 ? "" : ` ${names.join(" and ")} ${names.length === 1 ? one : many}.`;
    };
    return `${said(open, "is open again, with money still on it", "are open again, with money still on them")}${said(shut, "is settled and archived again", "are settled and archived again")}`;
  };

  const handleUpdate = (given: Transaction[], by: Provenance = BY_OWNER, said?: string): void => {
    const rows = given.map((r) => underNamesNow(r, settings.accounts));
    const opened = keepOpen([...transactions.map((t) => rows.find((r) => r.id === t.id) ?? t), ...rows.filter((r) => !transactions.some((t) => t.id === r.id))], by);
    // Read before the state changes, so the event carries what it replaced.
    const previous = new Map(transactions.map((t) => [t.id, t]));
    record(
      ...rows.map((r) => {
        const was = previous.get(r.id);
        return was ? updatedEvent(was, r, by) : createdEvent(r, by, settings.credits);
      }),
    );

    /**
     * Correcting a row the assistant entered is how it learns.
     *
     * The learning reads its own record and applies what it finds, and after
     * 310 events that record held two corrections, neither of them an item.
     * It had learned nothing, because only the chat's own amend path ever
     * wrote one: correcting a card by typing "gcash" was remembered, and
     * correcting the same field in the form beside it was not. Almost every
     * correction happens in the form.
     *
     * Only rows it entered. Fixing your own typo teaches nothing about its
     * guessing and would fill the record with noise.
     */
    for (const r of rows) {
      const was = previous.get(r.id);
      if (!was) continue;
      for (const event of manualCorrections(was, r, "add")) {
        void aiLogStore(cloud.uid ?? null)
          .record(event)
          .catch(() => {});
      }
    }
    setTransactions((prev) => {
      const byId = new Map(rows.map((r) => [r.id, r]));
      const replaced = prev.map((t) => byId.get(t.id) ?? t);
      // A split repayment can turn one row into two, so anything the edit
      // produced that was not already there still has to be inserted.
      const added = rows.filter((r) => !prev.some((t) => t.id === r.id));
      /*
       * With the ledger's own numbering rule. Without it, correcting a
       * payment to include interest renumbered every row on screen in the
       * live ledger, whose numbers are stored and never rewritten, until the
       * database answered and put them all back.
       */
      return added.length ? insertChronologically(replaced, added, { renumber: renumbers }) : replaced;
    });
    push((l, progress) => l.saveMany(rows, progress), rows.length, { rows });
    setEditing(null);
    /*
     * A payment linked to a plan, edited up to cover it: the plan is paid, as
     * linking it would have made it (`coveredByEdit`). Left open it read "Part
     * paid" with nothing left and offered to pay the whole again (owner, 2
     * December 2026: "error pay 0 instead of done"). Edited back down, or
     * undone, it opens again by itself (`statusNow`).
     */
    {
      const edited = new Map(rows.map((r) => [r.id, r]));
      const after = [...transactions.map((t) => edited.get(t.id) ?? t), ...rows.filter((r) => !previous.has(r.id))];
      for (const plan of coveredByEdit(settings.plans ?? [], rows.map((r) => r.id), after, asOf)) {
        const which = rows.filter((r) => plan.entryIds.includes(r.id)).map((r) => `#${String(r.recordNumber).padStart(4, "0")}`).join(", ");
        changePlan(plan, "plan.paid", `Marked "${plan.title}" ${isSave(plan) ? "done" : "paid"}: ${which}, as edited, now covers it.`, by);
      }
    }
    // Says what changed, and takes it back in one tap when every row was already there.
    const first = rows[0];
    const was = first ? previous.get(first.id) : undefined;
    // Every row the edit touched, not only the first: three fixed together read "Edited #3817" (20 October 2026).
    const touched = rows.filter((r) => previous.has(r.id));
    const changed =
      touched.length > 1
        ? [...new Set(touched.flatMap((r) => changedWords(previous.get(r.id)!, r).split(/, | and /)).filter((w) => w && w !== "nothing changed"))].join(", ")
        : first && was
          ? changedWords(was, first)
          : "";
    const undoable = rows.every((r) => previous.has(r.id));
    flash(
      `${said ?? `Edited #${String(first?.recordNumber ?? 0).padStart(4, "0")}${touched.length > 1 ? ` and ${touched.length - 1} more` : ""}${changed ? `: ${changed}` : ""}.`}${opened}`,
      undoable ? { label: "Undo", run: () => handleUpdate(rows.map((r) => previous.get(r.id) ?? r), by, said ? "Undone: back as it was." : undefined) } : undefined,
    );
    /*
     * An edit that makes a row cost more can take a kind past its limit, or
     * pay with borrowed money, as a new entry can. Edits never said so (7
     * October 2026 limits audit). Only rows that now cost more are looked at.
     */
    const grew = rows.filter((r) => {
      const old = previous.get(r.id);
      return !old || costOf(r) > costOf(old) || r.fromWallet !== old.fromWallet;
    });
    if (grew.length > 0) {
      const ids = new Set(rows.map((r) => r.id));
      const before = ledgerNow.current.filter((t) => !ids.has(t.id));
      ledgerNow.current = [...before, ...rows];
      noteAfterSave(grew, [...before, ...rows.filter((r) => !grew.includes(r))]);
    }
  };

  /**
   * Pull a starting balance back inside the ledger, once.
   *
   * An early version dated these the day before the first entry, which put
   * the money in the previous year: counted towards no annual figure, and
   * last in a list sorted newest first, where it looked like it had never
   * saved at all. See `domain/opening.ts`.
   *
   * This runs against whatever is on screen, so it repairs rows that came
   * back from Firestore as well as ones in the fixture, and it writes the
   * correction through so it does not have to run again. It cannot loop: a
   * repaired row is no longer misdated, so the next pass finds nothing.
   */
  useEffect(() => {
    const wrong = misdatedOpenings(transactions);
    if (wrong.length === 0) return;

    const byId = new Map(wrong.map((r) => [r.id, r]));
    setTransactions((prev) => prev.map((t) => byId.get(t.id) ?? t));
    push((l, progress) => l.saveMany(wrong, progress), wrong.length, { rows: wrong });
    flash(
      wrong.length === 1
        ? `Moved a starting balance to ${wrong[0]?.date}, where the ledger begins.`
        : `Moved ${wrong.length} starting balances to where the ledger begins.`,
    );
    // `push` and `flash` are stable for this purpose; keying on the rows
    // themselves is what makes this run once per genuine finding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions]);

  /**
   * A correction goes back to where it was asked for.
   *
   * Pressing Correct in the Database opened the form and, once saved, left you
   * on it, a screen away from the row you were checking. `go` clears the way
   * back, so it is set again after.
   */
  const startEditing = (row: Transaction): void => {
    // A year-end balance row is worked out, not typed: opened as a starting balance it saved as money twice (`notEditable`).
    const locked = notEditable(row);
    if (locked) {
      flash(locked);
      return;
    }
    const from = screen;
    setFeeCountedFor(null);
    setOpenedAs(null);
    setEditing(row);
    go("add");
    if (from !== "add" && from !== "ai") setReturnTo(from);
  };

  /**
   * A debt payment opened with the fee typed in it counted in the payment,
   * from the finding that says it looks owed but was paid. Nothing is saved:
   * the form shows it put right and the owner presses Save. The owner, 2
   * December 2026, on that finding only being reported: "nothing is change".
   */
  const startEditingFeeCounted = (row: Transaction): void => {
    startEditing(row);
    if (!notEditable(row)) setFeeCountedFor(row.id);
  };

  /** An entry opened with the change a finding worked out already in the form ("Change it to PHP 247.00"). Nothing is saved. */
  const startEditingAs = (row: Transaction, as: Transaction): void => {
    // A day's part of an entry over several days stands for the entry itself, whose figure is not the part's.
    const whole = transactions.find((t) => t.id === row.coveredBy);
    startEditing(whole ?? row);
    if (!whole && !notEditable(row)) setOpenedAs(as);
  };

  /**
   * What a notice's button calls, as of the latest render, for Undo.
   *
   * ── Why Undo on a binned row did nothing ─────────────────────────────────
   *
   * The notice's button held the `handleRestore` of the render that binned
   * the row, and that one looked for the row in the bin as it was before the
   * row went in. So Undo found nothing and restored nothing: 93 records, 92
   * after binning one, still 92 after Undo. The button calls through this
   * ref, which always holds the current handlers, so the bin it searches is
   * the bin as it is when the button is pressed.
   */
  const latest = useRef<{ restore: (keys: readonly string[], by?: Provenance, undo?: boolean) => Restored | null; binAgain: (done: Restored, by?: Provenance) => void; planBack: (was: Plan, by: Provenance) => void }>({
    restore: () => null,
    binAgain: () => {},
    planBack: () => {},
  });

  /** Soft delete: the row moves to the bin, never out of existence. */
  const handleDelete = (id: string, by: Provenance = BY_OWNER): void => {
    const row = transactions.find((t) => t.id === id);
    if (!row) return;
    /**
     * A debt payment goes with the interest that was part of it.
     *
     * Binning the payment left its interest row live: the payment gone from
     * the balance and the wallet, and its interest still counted as spending
     * and still taken from the wallet. They left the wallet together, so they
     * go to the bin together, and come back together (see `handleRestore`).
     */
    // A borrowing goes with the fees added on it, the same way, and a part binned by itself takes its movement.
    const part = partOf(row, transactions) ?? parentOf(row, transactions);
    if (part) {
      handleDeleteMany([id, part.id], by);
      return;
    }
    const at = new Date().toISOString();
    /**
     * A row being edited that goes to the bin stops being edited.
     *
     * Otherwise the form kept it, and Save wrote it back into the ledger as
     * an update while its binned copy stayed in the bin: one entry live and
     * binned at once, and a restore that made two.
     */
    if (editing?.id === id) setEditing(null);
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    setDeleted((prev) => [{ ...row, deletedAt: at }, ...prev]);
    push((l) => l.bin(id, at));
    record(binnedEvent(row, by, settings.credits));
    const opened = keepOpen(transactions.filter((t) => t.id !== id), by);
    // Undo, for the tap that was meant for the row beside it.
    flash(`Moved record #${String(row.recordNumber).padStart(4, "0")} to the bin.${opened}`, {
      label: "Undo",
      run: () => latest.current.restore([`entry:${id}`], BY_OWNER, false),
    });
  };

  /**
   * Several rows to the bin in one move.
   *
   * Not a loop over `handleDelete`. Twelve rows through that is twelve state
   * updates, twelve audit writes announced one at a time, and twelve toasts
   * where the last one wins: what the owner would see is "moved record #0412
   * to the bin" after selecting a dozen. One move, one sentence, one record
   * of it, and the ledger writes go out together so a failure halfway is one
   * message rather than six.
   */
  const handleDeleteMany = (ids: readonly string[], by: Provenance = BY_OWNER): void => {
    // Each payment's interest with it, and each interest row's payment, as in `handleDelete`.
    const wanted = new Set(ids);
    for (const t of transactions) {
      if (wanted.has(t.id)) {
        const part = partOf(t, transactions) ?? parentOf(t, transactions);
        if (part) wanted.add(part.id);
      }
    }
    const rows = transactions.filter((t) => wanted.has(t.id));
    if (rows.length === 0) return;
    const at = new Date().toISOString();
    const gone = new Set(rows.map((t) => t.id));

    if (editing && gone.has(editing.id)) setEditing(null);
    setTransactions((prev) => prev.filter((t) => !gone.has(t.id)));
    setDeleted((prev) => [...rows.map((t) => ({ ...t, deletedAt: at })), ...prev]);
    push(async (l) => {
      // One write: a borrowing never goes to the bin without its fees (`binMany`).
      await l.binMany(rows.map((t) => t.id), at);
    });
    record(...rows.map((t) => binnedEvent(t, by, settings.credits)));
    const opened = keepOpen(transactions.filter((t) => !gone.has(t.id)), by);
    /*
     * Undo here too. A payment and its interest went through this path with
     * no Undo on the notice, unlike every other row, and so did a selection
     * binned from the Database or the chat (style guide §3.8: moving to the
     * bin says Undo).
     */
    flash(
      rows.length === 1
        ? `Moved record #${String(rows[0]?.recordNumber ?? 0).padStart(4, "0")} to the bin.${opened}`
        : `Moved ${rows.length} records to the bin.${opened}`,
      { label: "Undo", run: () => latest.current.restore(rows.map((t) => `entry:${t.id}`), BY_OWNER, false) },
    );
  };

  /**
   * Out of the Bin: one thing or thirty, whatever they are.
   *
   * Entries, plans, allocations and limits each had their own way back, with
   * their own words and none with Undo, so three things of two kinds were
   * two moves and two notices. What it does is worked out once
   * (`restoreItems`, the same the question before it showed), read from the
   * Bin as it is at this moment: anything another device restored while the
   * question was open is simply not there. Then one write for each place it
   * lives, a line on the trail for each thing, and one notice with Undo.
   */
  const handleRestoreItems = (keys: readonly string[], by: Provenance = BY_OWNER, undo = true): Restored => {
    const done = restoreItems(keys, binState, binCtx, new Date().toISOString());
    if (done.back.length === 0) return done;
    let opened = "";
    if (done.entries.length > 0) {
      const ids = done.entries.map((t) => t.id);
      const back = new Set(ids);
      const rows = done.entries.map(({ deletedAt: _ignored, ...rest }) => underNamesNow(rest, settings.accounts));
      setDeleted((prev) => prev.filter((t) => !back.has(t.id)));
      setTransactions((prev) => insertChronologically(prev.filter((t) => !back.has(t.id)), rows, { renumber: renumbers }));
      push((l) => l.restoreMany(ids));
      // A row still under an old name in the database is written under the one it came back with.
      const renamed = rows.filter((r) => done.entries.some((t) => t.id === r.id && (t.fromWallet !== r.fromWallet || t.toWallet !== r.toWallet)));
      if (renamed.length > 0) push((l) => l.saveMany(renamed), renamed.length, { rows: renamed });
      opened = keepOpen([...transactions, ...rows], by);
      record(...rows.map((t) => restoredEvent(t, by, settings.credits)));
    }
    if (done.plans.length > 0 || done.allocations.length > 0) {
      const plans = new Map(done.plans.map((p) => [p.now.id, p.now] as const));
      const lines = new Map(done.allocations.map((l) => [l.now.id, l.now] as const));
      setSettings((s) => ({
        ...s,
        ...(plans.size > 0 ? { plans: (s.plans ?? []).map((p) => plans.get(p.id) ?? p) } : {}),
        ...(lines.size > 0 ? { allocations: (s.allocations ?? []).map((l) => lines.get(l.id) ?? l) } : {}),
      }));
      record(
        ...done.plans.map(({ now }) => planChanged("plan.restore", `Restored the plan "${now.title}" from the bin.`, by, { amount: now.amount, targetId: now.id })),
        ...done.allocations.map(({ was, unstopped }) =>
          allocationChanged(
            "allocation.restore",
            `Restored the ${lineName(was)} allocation ${unstopped && was.stoppedFrom ? `from ${monthWords(was.stoppedFrom)} on` : `for ${monthWords(was.month)}`} (${formatMoney(was.amount)}) from the bin.`.slice(0, 300),
            by,
            { amount: was.amount, targetId: was.id, after: lineSummary(was).slice(0, 600) },
          ),
        ),
      );
    }
    for (const b of done.budgets) handleBudgetYear(b.year, b.now, b.written.map((w) => revisionSummary(b.year, w.month, w.revision)), by);
    flash(`${restoredWords(done)}${opened}`, undo ? { label: "Undo", run: () => latest.current.binAgain(done, by) } : undefined);
    return done;
  };

  /**
   * Undo on that notice: each thing back in the Bin as it was there, with the
   * day it was first removed, unless it has been changed since (`undoRestore`).
   */
  const handleBinAgain = (done: Restored, by: Provenance = BY_OWNER): void => {
    const back = undoRestore(done, binState, asOf, new Date().toISOString());
    if (back.entries.length > 0) {
      const gone = new Set(back.entries.map((t) => t.id));
      if (editing && gone.has(editing.id)) setEditing(null);
      setTransactions((prev) => prev.filter((t) => !gone.has(t.id)));
      setDeleted((prev) => [...back.entries, ...prev.filter((t) => !gone.has(t.id))]);
      // One write for each moment they were removed at: a payment and its interest share one, so they never part.
      const at = new Map<string, string[]>();
      for (const t of back.entries) at.set(t.deletedAt ?? "", [...(at.get(t.deletedAt ?? "") ?? []), t.id]);
      push(async (l) => {
        for (const [when, ids] of at) await l.binMany(ids, when);
      });
      record(...back.entries.map((t) => binnedEvent(t, by, settings.credits)));
    }
    if (back.plans.length > 0 || back.allocations.length > 0) {
      const plans = new Map(back.plans.map((p) => [p.id, p] as const));
      const lines = new Map(back.allocations.map((l) => [l.id, l] as const));
      setSettings((s) => ({
        ...s,
        ...(plans.size > 0 ? { plans: (s.plans ?? []).map((p) => plans.get(p.id) ?? p) } : {}),
        ...(lines.size > 0 ? { allocations: (s.allocations ?? []).map((l) => lines.get(l.id) ?? l) } : {}),
      }));
      record(
        ...back.plans.map((p) => planChanged("plan.remove", `Moved the plan "${p.title}" back to the bin.`, by, { amount: p.amount, targetId: p.id })),
        ...back.allocations.map((l) => allocationChanged("allocation.remove", `Moved the ${lineName(l)} allocation back to the bin.`, by, { amount: l.amount, targetId: l.id, before: lineSummary(l).slice(0, 600) })),
      );
    }
    for (const b of back.budgets) handleBudgetYear(b.year, b.now, b.written.map((w) => revisionSummary(b.year, w.month, w.revision)), by);
    flash(binnedAgainWords(back));
  };

  /** A plan removed a moment ago, back exactly as it was, by Undo on that notice. */
  const planBack = (was: Plan, by: Provenance): void => {
    const now = (settings.plans ?? []).find((p) => p.id === was.id);
    if (now?.status !== "removed") {
      flash("Nothing to undo: the plan has been restored or changed since.");
      return;
    }
    changePlan(was, "plan.restore", `Restored the plan "${was.title}" from the bin.`, by);
    flash(`Restored the plan ${was.title}.`);
  };

  /**
   * The one question before anything comes back, asked wherever Restore is
   * pressed: the Bin, an entry's sheet over any screen, a row in the chat
   * (owner, 11 November 2026: "add validation in restoring data ... to avoid
   * accidental clicking"). What cannot come back says why, with the screen
   * where it is put right.
   */
  const askRestore = async (keys: readonly string[], by: Provenance = BY_OWNER): Promise<Restored | null> => {
    const done = restoreItems(keys, binState, binCtx, new Date().toISOString());
    if (done.back.length === 0) {
      const first = done.refused[0];
      if (!first) {
        flash(restoredWords(done));
        return null;
      }
      const place = placeFor(first.item, binCtx);
      const go = await confirmRestore({
        title: done.refused.length === 1 ? `${nameOf(first.item).replace(/^t/, "T")} cannot come back yet` : `${countWords(done.refused.map((r) => r.item))} cannot come back yet`,
        body:
          done.refused.length === 1 ? (
            first.why
          ) : (
            <ul className="fms-restore-said">
              {done.refused.map((r) => (
                <li key={r.item.key}>{r.why}</li>
              ))}
            </ul>
          ),
        confirmLabel: place === "budget" ? "Open Budget" : "Open Settings",
        cancelLabel: "Close",
      });
      if (go) openBinPlace(place);
      return null;
    }
    const q = restoreQuestion(done, binState, binCtx);
    if (!(await confirmRestore({ title: q.title, body: <RestoreBody question={q} />, confirmLabel: q.confirmLabel }))) return null;
    return latest.current.restore(keys, by);
  };

  /** To where something that cannot come back as it is gets put right. */
  const openBinPlace = (place: BinPlace): void =>
    place === "budget" ? goRef.current("budget") : goRef.current("settings", { screen: "settings", tab: "categories", label: "Settings, Categories" });

  latest.current = { restore: handleRestoreItems, binAgain: handleBinAgain, planBack };

  /**
   * Rename an account or an item everywhere it appears.
   *
   * It used to rewrite the rows on screen and nothing else. Binned rows kept
   * the old name, so restoring one brought back an account that no longer
   * existed and split its balance in two, the one thing a rename must never
   * do. And nothing reached the database: signed in, the next change from
   * anywhere replaced the renamed rows with the stored ones and quietly
   * undid it.
   *
   * `saveMany` merges, and a binned row's `deletedAt` is not part of what it
   * writes, so a renamed row in the bin stays in the bin.
   */
  const handleRename = (kind: "account" | "item", from: string, to: string, fromChat = false): void => {
    /**
     * What else names the thing being renamed.
     *
     * A debt names the account it moves through and a limit names its kind of
     * spending, and a rename reached neither: "Record payment" then filled in
     * an account that no longer existed, and a limit sat on a kind no row used.
     *
     * The limits are their own state, so they are renamed here. The debts live
     * in the settings object, and Settings sends its own copy of that object
     * straight after this call, built before it; renaming them here would be
     * written over a moment later. So the rename waits and is applied to that
     * object as it arrives (the Settings `onChange` below).
     */
    // The last custom statement on this device names it too.
    renameSavedStatement(kind, from, to);
    if (kind === "account") {
      pendingAccountRenames.current.push([from, to]);
    } else {
      // Settings sends its lists straight after, and the plans follow then. The chat has already sent its own (`onRenameKind`).
      if (!fromChat) pendingItemRenames.current.push([from, to]);
      const moved = renameLimitKind(budgets, from, to);
      if (moved.years.length > 0) {
        setBudgets(moved.budgets);
        const uid = cloud.uid;
        if (uid) {
          for (const key of moved.years) {
            const plan = moved.budgets[key];
            if (plan) track(saveBudget(uid, key, plan), "budget");
          }
        }
      }
    }

    const rename = <T extends Transaction>(rows: readonly T[]): T[] =>
      kind === "account" ? renameAccount(rows, from, to) : renameItem(rows, from, to);

    const live = rename(transactions);
    const binned = rename(deleted);
    const changed: Transaction[] = [
      ...live.filter((t, i) => t !== transactions[i]),
      ...binned.filter((t, i) => t !== deleted[i]),
    ];
    if (kind === "item") {
      /*
       * On the trail, and kept as a correction of the old name to the new
       * one, so what the assistant learned under the old name follows it
       * (`correctionsFrom`). 3 October 2026: every list can be renamed now.
       */
      record(
        settingsChanged(
          `Renamed the kind "${from}" to "${to}"${fromChat ? " from the chat" : ""}: ${changed.length === 1 ? "1 entry" : `${changed.length.toLocaleString()} entries`} now carry the new name`,
          ...(fromChat ? [{ actor: "ai", via: "ai_chat" } as const] : []),
        ),
      );
      void aiLogStore(cloud.uid ?? null)
        .record(aiEvent("edited", "add", { field: "item", proposed: from, corrected: to, text: fromChat ? "Renamed in the chat" : "Renamed in Settings" }))
        .catch(() => {});
    }
    if (changed.length === 0) return;

    setTransactions(live);
    setDeleted(binned);
    push((l, progress) => l.saveMany(changed, progress), changed.length, { rows: changed });
  };

  /**
   * A debt line or a person renamed in Settings. Rows are filed by the
   * line's id, so no balance can move: the ones that carry the old name as
   * their item take the new one, live and in the bin. Settings changes the
   * line itself, straight after, and Activity says it (`settingsChanges`).
   */
  const handleRenameDebt = (debt: Debt, to: string): void => {
    const lines = linesRenamed(debt, settings.credits);
    const live = renameDebtRows(transactions, lines, to);
    const binned = renameDebtRows(deleted, lines, to);
    const changed: Transaction[] = [
      ...live.filter((t, i) => t !== transactions[i]),
      ...binned.filter((t, i) => t !== deleted[i]),
    ];
    if (changed.length === 0) return;
    setTransactions(live);
    setDeleted(binned);
    push((l, progress) => l.saveMany(changed, progress), changed.length, { rows: changed });
  };

  /** An archived line with money still on it, opened again from the bell. */
  const reopenDebt = (id: string): void => {
    const debt = settings.credits.find((d) => d.id === id);
    if (!debt?.archived) return;
    changeSettingsFrom("from the bell", (s) => ({ ...s, credits: s.credits.map((d) => (d.id === id ? { ...d, archived: false } : d)) }));
    flash(`${whoOf(debt)} is open again, with everything recorded before.`);
  };

  /**
   * The rows a rename left under an account's old name, moved to its name
   * (the bell's "Finish the rename"). Pressed by the owner on a finding that
   * says what it does; the debts, plans and allocations that still name the
   * old name follow, as they do on a rename.
   */
  const finishRename = (from: string, to: string): void => {
    const live = renameAccount(transactions, from, to);
    const binned = renameAccount(deleted, from, to);
    const changed: Transaction[] = [
      ...live.filter((t, i) => t !== transactions[i]),
      ...binned.filter((t, i) => t !== deleted[i]),
    ];
    setSettings((s) => ({ ...s, credits: renameDebtAccount(s.credits, from, to), plans: renamePlans(s.plans ?? [], "wallet", from, to), allocations: renameAllocations(s.allocations, "wallet", from, to) }));
    record(settingsChanged(`Finished renaming "${from}" to "${to}": ${changed.length === 1 ? "1 entry" : `${changed.length.toLocaleString()} entries`} now carry the new name`));
    flash(`Finished the rename: ${changed.length === 1 ? "1 entry" : `${changed.length.toLocaleString()} entries`} moved to ${to}.`);
    if (changed.length === 0) return;
    setTransactions(live);
    setDeleted(binned);
    push((l, progress) => l.saveMany(changed, progress), changed.length, { rows: changed });
  };

  /**
   * A kind moved between Bills, Subscriptions and Spending types (Settings,
   * Categories, Move): every row of it filed under the list it leaves, live
   * and in the bin, takes the new list's category, so the Budget screen, the
   * Dashboard and the statements all count it where it now is
   * (`moveRowsBetween`). Settings changes the lists itself, straight after.
   * Only the category changes on a row; no money moves.
   *
   * A kind of spending that becomes a bill or subscription loses its limits:
   * bills are budgeted as one line, so a limit on one would read nothing
   * (`dropLimitKind`). The dialog said so before the owner pressed Move.
   */
  const handleMoveKind = (name: string, from: MoveCategory, to: MoveCategory): void => {
    if (from === "Spending" && to !== "Spending") {
      const dropped = dropLimitKind(budgets, name);
      if (dropped.years.length > 0) {
        setBudgets(dropped.budgets);
        const uid = cloud.uid;
        if (uid) {
          for (const key of dropped.years) {
            const plan = dropped.budgets[key];
            if (plan) track(saveBudget(uid, key, plan), "budget");
          }
        }
      }
    }
    const live = moveRowsBetween(transactions, name, from, to);
    const binned = moveRowsBetween(deleted, name, from, to);
    const changed: Transaction[] = [
      ...live.filter((t, i) => t !== transactions[i]),
      ...binned.filter((t, i) => t !== deleted[i]),
    ];
    const where = to === "Spending" ? "everyday spending" : to;
    record(settingsChanged(`Moved "${name}" from ${from === "Spending" ? "Spending types" : from} to ${to === "Spending" ? "Spending types" : to}: ${changed.length === 1 ? "1 entry" : `${changed.length.toLocaleString()} entries`} now count under ${where}`));
    if (changed.length === 0) return;
    setTransactions(live);
    setDeleted(binned);
    push((l, progress) => l.saveMany(changed, progress), changed.length, { rows: changed });
  };

  /**
   * A kind's entries moved into another kind (Settings, Categories, Move or
   * Remove). Every row of it, live and in the bin, takes the other kind's
   * name and, when that kind is on another list, that list's category, so
   * the Budget screen, the Dashboard, the statements and safe to spend all
   * count them where they now belong (`moveEntriesRows`). Kept, the old kind
   * stays with its limits, plans and allocations. Taken off, it is a merge:
   * its plans and allocations follow the name (the Settings change right
   * after), its limits follow or come off (`limitsAfterEntries`), and what
   * the assistant learned under it points at the new kind.
   */
  const handleMoveEntries = (m: EntriesMove): void => {
    const category = entriesCategory(m.fromList, m.toList);
    if (!m.keep) {
      pendingItemRenames.current.push([m.from, m.to]);
      const limits = limitsAfterEntries(budgets, m.from, m.to, m.toList, false);
      if (limits.years.length > 0) {
        setBudgets(limits.budgets);
        const uid = cloud.uid;
        if (uid) {
          for (const key of limits.years) {
            const plan = limits.budgets[key];
            if (plan) track(saveBudget(uid, key, plan), "budget");
          }
        }
      }
      void aiLogStore(cloud.uid ?? null)
        .record(aiEvent("edited", "add", { field: "item", proposed: m.from, corrected: m.to, text: "Merged in Settings" }))
        .catch(() => {});
    }
    const live = moveEntriesRows(transactions, m.from, m.to, category);
    const binned = moveEntriesRows(deleted, m.from, m.to, category);
    const changed: Transaction[] = [
      ...live.filter((t, i) => t !== transactions[i]),
      ...binned.filter((t, i) => t !== deleted[i]),
    ];
    const n = changed.length === 1 ? "1 entry" : `${changed.length.toLocaleString()} entries`;
    record(settingsChanged(`Moved the entries of "${m.from}" into "${m.to}"${category ? ` on ${category === "Spending" ? "Spending types" : category}` : ""}: ${n} now carry the name ${m.to}${m.keep ? `, and "${m.from}" stays on the list` : `, and "${m.from}" came off the list`}`));
    if (changed.length === 0) return;
    setTransactions(live);
    setDeleted(binned);
    push((l, progress) => l.saveMany(changed, progress), changed.length, { rows: changed });
  };

  /**
   * The last category change put back (Settings, Categories, Undo;
   * `domain/kindUndo.ts`). Only what is still as the change left it: a row
   * edited since, or a limit set since, is kept and said. Refused whole when
   * the lists changed since, rather than undo that too.
   */
  const handleUndoKind = (undo: KindUndo): UndoResult => {
    const can = canUndo(undo, settings);
    if (!can.ok) return can;
    const live = undoRows(transactions, undo);
    const binned = undoRows(deleted, undo);
    const changed: Transaction[] = [
      ...live.rows.filter((t, i) => t !== transactions[i]),
      ...binned.rows.filter((t, i) => t !== deleted[i]),
    ];
    const limits = undoBudgets(budgets, undo);
    if (limits.years.length > 0) {
      setBudgets(limits.budgets);
      const uid = cloud.uid;
      if (uid) {
        for (const key of limits.years) {
          const plan = limits.budgets[key];
          if (plan) track(saveBudget(uid, key, plan), "budget");
        }
      }
    }
    setSettings((s) => undoSettings(s, undo));
    const restored = live.restored + binned.restored;
    const skipped = live.skipped + binned.skipped;
    record(settingsChanged(`Undid: ${undo.what}. ${restored === 1 ? "1 entry" : `${restored.toLocaleString()} entries`} put back${skipped > 0 ? `, ${skipped} kept as edited since` : ""}`));
    if (changed.length > 0) {
      setTransactions(live.rows);
      setDeleted(binned.rows);
      push((l, progress) => l.saveMany(changed, progress), changed.length, { rows: changed });
    }
    return { ok: true, restored, skipped, kept: limits.kept };
  };

  /**
   * Purge exists only in local mode. Against Firestore the rules deny `delete`
   * outright, so there is no way to lose a money record, and offering a
   * button that always fails would be worse than not offering it.
   */
  const handlePurge = cloud.uid
    ? undefined
    : (id: string): void => {
        const row = deleted.find((t) => t.id === id);
        setDeleted((prev) => prev.filter((t) => t.id !== id));
        if (row) record(purged(row));
        flash("Removed from this browser.");
      };

  /**
   * A year's budget, however many months a save touched.
   *
   * The Budget screen's planner saves to one month, the rest of the year or
   * all of it. Each is one state change and one write, rather than a write
   * per month that each read a budget the previous one had not yet replaced.
   */
  const handleBudgetYear = (year: number, next: BudgetYear, changes: readonly string[] = [], by: Provenance = BY_OWNER): void => {
    const key = String(year);
    setBudgets((prev) => ({ ...prev, [key]: next }));
    if (cloud.uid) {
      track(saveBudget(cloud.uid, key, next), "budget");
    }
    // Each change to a month's budget is on the trail, like a change to a row.
    if (changes.length > 0) record(...changes.map((c) => budgetChanged(c, by)));
    /*
     * A raise made once the month was nearly or already spent, on the trail
     * with its facts, whichever screen made it (`budgetRaise.ts`, 21 December
     * 2026). This month and the one just ended, the only ones it can be.
     */
    const y0 = Number(asOf.slice(0, 4));
    const m0 = Number(asOf.slice(5, 7));
    const months = [[y0, m0], m0 === 1 ? [y0 - 1, 12] : [y0, m0 - 1]].filter(([y]) => y === year).map(([, m]) => m!);
    const raised = months.flatMap((m) => raiseWords(raisesFromSave({ before: budgets[key], after: next, year, month: m, transactions }), m, formatMoney));
    if (raised.length > 0) record(...raised.map((w) => budgetChanged(w, by)));
  };

  /** Download a blob without leaving the page. */
  /** Saved now, or kept for one more tap when making it outlasted the tap (`data/download.ts`). */
  const download = (name: string, body: BlobPart, mime: string, note?: string | null): "saved" | "waiting" => saveFile(name, body, mime, note);
  /*
   * Every file that reaches this device goes on the trail, wherever it was
   * asked for: Statements, Activity, the chat, a backup. Recorded once it is
   * actually saved, so a file left waiting and never saved is not there.
   * A backup file is JSON; everything else the app hands out is an export.
   */
  const recordRef = useRef(record);
  recordRef.current = record;
  useEffect(
    () => onFileSaved((f) => recordRef.current(dataTaken(f.type.startsWith("application/json") ? "data.backup" : "data.export", f.note))),
    [],
  );

  /*
   * Signing in and out, on the trail too. Signing in is recorded once the
   * owner's account is ready (the trail is theirs to write to), and only
   * when it was this device's button, not a session the browser restored.
   * Signing out is written and waited for first: once signed out, the trail
   * can no longer be written to.
   */
  const signingIn = useRef(false);
  const signInHere = async (): Promise<void> => {
    signingIn.current = true;
    try {
      await cloud.signIn();
    } catch (e) {
      signingIn.current = false;
      throw e;
    }
  };
  useEffect(() => {
    if (!cloud.uid || !signingIn.current) return;
    signingIn.current = false;
    recordRef.current(settingsChanged("Signed in on this device."));
  }, [cloud.uid]);
  const signOutHere = async (): Promise<void> => {
    const uid = cloud.uid;
    if (uid) await activityStore(uid).record(settingsChanged("Signed out on this device.")).catch(() => {});
    await cloud.signOut();
  };
  // A file finished after the tap that asked for it: said, with one button to save it.
  const [waitingFile, setWaitingFile] = useState<WaitingFile | null>(null);
  useEffect(() => onWaitingFile(setWaitingFile), []);

  /**
   * The complete system state.
   *
   * Anything a backup must carry lives here, including the parts kept outside
   * the settings document: the theme, and which one-time migrations have run.
   * A restore that missed either would re-run a migration over already
   * converted rows.
   */
  const systemState = (): BackupData => ({
    transactions,
    deleted,
    budgets,
    settings,
    preferences: { theme: getPreference() },
    // The seed applies the debt migration before the app ever renders, and the
    // opening migration runs alongside it.
    migrations: { debt: true, opening: true },
  });

  /**
   * The whole system, including the three records it used to leave out.
   *
   * The button calls this "the whole system in one file" and it exported the
   * ledger, the bin, the budgets and the settings and nothing else. The
   * activity trail, the conversation and the assistant's own record were 604
   * documents against 451 transactions on this database, so more rows were
   * being dropped from the backup than kept in it.
   *
   * Read at the moment of the click rather than held in state, because they
   * are written by three separate stores and anything cached here would be
   * one message out of date the moment it was cached.
   */
  /** The backup file saved to this device, said, and kept in Activity. */
  const saveBackupFile = (file: BackupFile): "saved" | "waiting" => {
    const how = download(file.name, file.body, "application/json", `${file.said.replace(/\.$/, "")}, as a file on this device.`);
    // Said once it is saved; a file kept for one more tap has its own notice.
    if (how === "saved") flash(file.said);
    return how;
  };

  const handleBackup = async (): Promise<BackupOutcome> => {
    try {
      const uid = cloud.uid ?? null;
      // A backup that would use up today's free reads asks first (`domain/backupCost.ts`).
      const records = await logRecordCount(uid);
      if (records !== null) {
        const cost = backupCost(records, usageToday().reads, FREE_READS);
        if (cost.ask) {
          const words = backupCostWords(cost, FREE_READS, resetsAt());
          const go = await confirmUsage({ title: words.title, body: words.body, confirmLabel: "Back up now", cancelLabel: "Not now", tone: cost.leftAfter < 0 ? "danger" : "normal" });
          if (!go) return { kind: "failed", message: "The backup was not made, so today's reads are kept. Back up after the reads reset; it costs the same then." };
        }
      }
      // Every record of what happened, not the newest few hundred (`data/readAll.ts`); the newest if the full read fails.
      const whole = async <T,>(all: () => Promise<T[]>, recent: () => Promise<T[]>): Promise<T[]> => all().catch(() => recent().catch(() => []));
      const [activity, chat, ai] = await Promise.all([
        whole(() => activityStore(uid).everything(), () => activityStore(uid).recent()),
        whole(() => chatStore(uid).everything(), () => chatStore(uid).recent()),
        whole(() => aiLogStore(uid).everything(), () => aiLogStore(uid).recent()),
      ]);
      const backup = createBackup({ ...systemState(), logs: { activity, chat, ai } }, new Date().toISOString());
      const file: BackupFile = {
        name: `fms-backup-${new Date().toISOString().slice(0, 10)}.json`,
        body: JSON.stringify(backup, null, 2),
        said: `Backed up ${transactions.length.toLocaleString()} transactions, every setting, and ${(activity.length + chat.length + ai.length).toLocaleString()} records of what happened.`,
      };
      /*
       * Still inside the tap: saved now. Past it (reading every record took a
       * while), a browser blocks a download the site starts by itself, so it
       * waits for one more tap (`BackupOutcome`).
       */
      const stillTapped = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive === true;
      if (stillTapped) {
        saveBackupFile(file);
        return { kind: "saved", name: file.name };
      }
      return { kind: "ready", file };
    } catch (error) {
      return { kind: "failed", message: `The backup could not be made: ${error instanceof Error ? error.message : String(error)}. Nothing was changed. Check the connection and try again.` };
    }
  };

  const handleRestoreBackup = (backup: Backup, mode: RestoreMode | "clean"): void => {
    if (mode === "clean") {
      void handleStartClean(backup);
      return;
    }
    const before = systemState();
    // The database keeps its record numbers: the trail and the chat name entries by them.
    const result = restore(backup, before, mode, { renumber: renumbers });
    const madeOn = backup.createdAt ? ` of ${formatMedium(backup.createdAt.slice(0, 10))}` : "";
    record(backupRestored(result.merge ? `Merged the backup${madeOn}: ${mergedWords(result.merge)}` : `Replaced everything with the backup${madeOn}: ${result.added.toLocaleString()} entries`));
    setTransactions([...result.transactions]);
    setDeleted([...result.deleted]);
    setBudgets(result.budgets);
    setSettings(result.settings);
    // The theme lives outside settings, so restoring it is a separate call.
    setPreference(result.preferences.theme);

    /*
     * The budget reaches the database too. Replace and Merge set it on screen
     * and never saved it, so the next load had no budget at all (found
     * restoring a file into an empty database, 28 September 2026). Start clean
     * already wrote its years; these are the same call.
     */
    if (cloud.uid) {
      for (const [year, budget] of Object.entries(result.budgets)) {
        if (budget && JSON.stringify(budget) !== JSON.stringify(before.budgets[year])) track(saveBudget(cloud.uid, year, budget), "budget");
      }
    }

    // Firestore is the source of truth when connected, so the restored ledger
    // has to reach it or the next snapshot would undo the restore. A replace
    // also sets aside every row the file does not have: the rules refuse a
    // delete, so without that the next snapshot brought them all back.
    if (mode === "replace") {
      const keep = new Set([...result.transactions, ...result.deleted].map((t) => t.id));
      const discard = [...before.transactions, ...before.deleted].map((t) => t.id).filter((id) => !keep.has(id));
      /*
       * With the progress notice and the browser's "leave this page?" that
       * Start clean has, and "done" said only once it is written. A replace
       * said done at once and was still writing; closed in that time, part of
       * it never reached the database, so rows the file has live stayed in the
       * Bin (final test, 9 November 2026).
       */
      if (!cloud.uid) {
        flash(`Replaced everything. ${result.added.toLocaleString()} transactions restored.`);
        return;
      }
      setCleaning({ done: 0, total: discard.length + result.transactions.length + result.deleted.length });
      push(async (l) => {
        try {
          const r = await l.startClean(result.transactions, result.deleted, discard, new Date().toISOString(), (d, t) => setCleaning({ done: d, total: t }));
          flash(
            r.notDiscarded > 0
              ? `Replaced everything: ${result.added.toLocaleString()} transactions restored. ${r.notDiscarded.toLocaleString()} old ${r.notDiscarded === 1 ? "row was" : "rows were"} refused by the database and still show: replace again with the same file.`
              : `Replaced everything: ${result.added.toLocaleString()} transactions restored and saved.`,
          );
        } finally {
          setCleaning(null);
        }
      }, 0, { rows: result.transactions, binned: result.deleted });
      return;
    }
    /*
     * Only what the file added, and its Bin rows as binned. All of the ledger
     * was written again, and the Bin not at all, so rows binned in the file
     * were on screen until the next load and then gone (30 December 2026).
     */
    const added = result.merge;
    if (!added) return;
    const { rows, binned } = added;
    if (rows.length + binned.length > 0) push(async (l, progress) => void (await l.startClean(rows, binned, [], new Date().toISOString(), progress)), rows.length + binned.length, { rows, binned });
    flash(rows.length + binned.length > 0 ? `Merged. ${mergedWords(added)}` : `Nothing to add. ${mergedWords(added)}`);
  };

  /**
   * Start clean from a file: the ledger becomes the file's rows, and every
   * test row and everything in the Bin leaves every screen (`planStartClean`).
   *
   * A backup of everything as it stands is downloaded first, so the step can
   * be undone by restoring it. Nothing is deleted from the database: the rows
   * cleared are marked `discardedAt` and kept.
   */
  const handleStartClean = async (backup: Backup): Promise<void> => {
    await handleBackup();
    const plan = planStartClean(backup, systemState());
    setTransactions([...plan.transactions]);
    setDeleted([...plan.deleted]);
    setSettings(plan.settings);
    setBudgets(plan.budgets);
    record(
      settingsChanged(
        `Started clean from a backup file: ${plan.transactions.length.toLocaleString()} rows, ${plan.setAside.length.toLocaleString()} test rows and ${plan.binCleared.length.toLocaleString()} bin rows cleared`,
      ),
    );
    const cleared = plan.setAside.length + plan.binCleared.length;
    const done = `Done. Your ledger is the file's ${plan.transactions.length.toLocaleString()} rows, and ${cleared.toLocaleString()} test and bin ${cleared === 1 ? "row is" : "rows are"} cleared. A backup of what was here downloaded first.`;

    const uid = cloud.uid;
    if (!uid) {
      flash(done);
      return;
    }
    // A budget restored from a file was set on screen and never saved, so the
    // next load brought the old one back. The file's years are written now.
    for (const year of plan.budgetYears) {
      const budget = plan.budgets[year];
      if (budget) track(saveBudget(uid, year, budget), "budget");
    }
    const at = new Date().toISOString();
    setCleaning({ done: 0, total: plan.discard.length + plan.transactions.length + plan.deleted.length });
    push(async (l) => {
      try {
        const r = await l.startClean(plan.transactions, plan.deleted, plan.discard, at, (d, t) => setCleaning({ done: d, total: t }));
        flash(
          r.notDiscarded > 0
            ? `${done} ${r.notDiscarded.toLocaleString()} old ${r.notDiscarded === 1 ? "row was" : "rows were"} refused by the database and still show: run Start clean again with the same file.`
            : done,
        );
      } finally {
        setCleaning(null);
      }
    });
  };

  /**
   * Upload everything to Firebase, on purpose.
   *
   * The automatic seed only fires when the database is completely empty, which
   * makes it invisible and unrepeatable. This is the same write, available on
   * demand, and safe to run twice: every row is written by id, so a second run
   * overwrites rather than duplicates.
   */
  const handleUpload = async (): Promise<void> => {
    const uid = cloud.uid;
    if (!uid) return;

    setUploading(true);
    try {
      await firestoreLedger(uid).saveMany(transactions);
      await firestoreSettingsStore(uid).save(settings);
      for (const [year, budget] of Object.entries(budgets)) {
        await saveBudget(uid, year, budget);
      }
      setSyncError(null);
      flash(`Uploaded ${transactions.length.toLocaleString()} transactions and every setting.`);
      record(dataTaken("data.upload", `Uploaded ${transactions.length.toLocaleString()} transactions, every setting and every budget to the cloud.`));
    } catch (e) {
      setSyncError({ what: "upload", message: (e as Error).message });
    } finally {
      setUploading(false);
    }
  };

  /**
   * A file the assistant was asked for, written the way the buttons write it.
   *
   * Three files, one for each thing the owner might mean by "export": the
   * backup a restore reads, the spreadsheet of everything, and a statement
   * for a period. Every one of them is the existing path, so a file asked for
   * in the chat is the same file the screen gives.
   */
  /** Who a statement or PDF is issued to: the name this device last typed, else the one in Settings, Data, You. */
  const issuedNow = (): { to: string; by: string } => {
    const last = readIssued();
    return { ...last, to: last.to || theOwner };
  };

  const handleAskedExport = (ask: ExportAsk): void => {
    /*
     * The same backup as Settings, Data, and its outcome said. The chat threw
     * the outcome away: reading every record took longer than the tap, the
     * browser held the file for one more press, and nothing said so. The
     * card read "File saved" and nothing was (owner, 21 December 2026:
     * "nothing happened"). Kept in the backup job, so Settings shows it too.
     */
    if (ask.kind === "backup") {
      // Saved: `saveBackupFile` says so itself. Ready or failed: said here, with the one more tap the browser needs.
      void startBackup(handleBackup, ledgerMark({ transactions, deleted, budgets, settings })).then(() => {
        const done = backupJob();
        if (done.phase === "ready") flash("The backup is ready. Your browser needs one more tap to save it.", { label: "Save the backup", run: () => saveReadyBackup(saveBackupFile) });
        else if (done.phase === "failed") flash(done.message);
      });
      return;
    }
    if (ask.kind === "csv") {
      handleExport();
      return;
    }
    // The record of what happened, with the filters asked for, by the same function the Activity screen's own export uses.
    if (ask.kind === "activity") {
      const format = ask.format === "csv" ? "csv" : "pdf";
      const filter = trailOf(ask);
      void trailFor(cloud.uid ?? null, filter, null, new Date())
        .then((events) => saveTrail({ events, filter, format, detail: ask.detail ?? "full", ownerName: theOwner, now: new Date(), from: "chat" }))
        .then((made) => {
          if (made.outcome === "empty") flash("Nothing in the activity trail fits that, so there is no file to make.");
          else if (made.outcome === "saved") flash(`Saved the activity trail as ${format === "csv" ? "a spreadsheet" : "a PDF"}: ${made.count.toLocaleString("en-US")} ${made.count === 1 ? "change" : "changes"}.`);
        })
        .catch((e: unknown) => flash(`The file could not be made (${(e as Error).message}). Activity on the menu can save the same record.`));
      return;
    }

    // The plans: the period asked, or with none said, every month something is planned in (`planSheet.ts`).
    if (ask.type === "plans") {
      const sheet = planSheetForAsk(settings.plans ?? [], { transactions, accounts: settings.accounts, asOf }, ask);
      if (ask.format === "csv") {
        download(planSheetFilename(sheet, "csv"), planSheetCsv(sheet), "text/csv;charset=utf-8", sheetSavedNote(sheet, "csv", { plans: true, from: "chat" }));
        flash(`Saved ${sheet.lines.length.toLocaleString()} ${sheet.lines.length === 1 ? "plan" : "plans"} as a spreadsheet.`);
        return;
      }
      const issued = issuedNow();
      void import("./pdf/statementPdf")
        .then(({ statementPdf }) => statementPdf({ sheet, issuedTo: issued.to, issuedBy: issued.by, issuedAt: new Date() }))
        .then((bytes) => {
          if (download(planSheetFilename(sheet, "pdf"), bytes as BlobPart, "application/pdf", sheetSavedNote(sheet, "pdf", { plans: true, from: "chat" })) === "waiting") return;
          flash(sheet.lines.length === 0 ? "Nothing is planned in that period, so the statement says so." : `Saved the plans as a PDF: ${sheet.lines.length.toLocaleString()} ${sheet.lines.length === 1 ? "plan" : "plans"}.`);
        })
        .catch((e: unknown) => flash(`The PDF could not be made (${(e as Error).message}). Statements on the menu can save the same plans as CSV.`));
      return;
    }

    // The period as asked, fitted to what is recorded and ending today at the latest (`fitPeriod`).
    const request = sheetRequestOf(ask, asOf);
    const type = request.type;
    const sheet = buildSheet(transactions, request, reference, settings.credits, budgets);
    const statement = buildStatementBetween(transactions, type, sheet.from, sheet.to, reference, request.debtId, {
      debts: settings.credits,
      wallet: request.wallet,
      only: request.only,
      custom: request.custom,
    });
    const count = statement.rows.length;
    // What the file holds, as Export on Statements works it out: a period with no budget has only the entries.
    const budget = sheet.budget && sheet.budget.months.length > 0 ? sheet.budget : null;
    const holds: StatementPart = budget ? (ask.part ?? "both") : "statement";
    const named = (format: "csv" | "pdf"): string => `${holds === "budget" ? "budget-" : ""}${statementFilename(statement, format, sheet.subject)}`;
    const note = (format: "csv" | "pdf"): string => sheetSavedNote(sheet, format, { part: holds, from: "chat" });
    const budgetSaved = (as: string): string => `Saved the budget as ${as}: ${budget?.months.length ?? 0} ${budget?.months.length === 1 ? "month" : "months"}.`;
    if (ask.format === "csv") {
      download(named("csv"), holds === "budget" && budget ? budgetToCsv(budget) : statementToCsv(statement, holds === "both" ? budget : null), "text/csv;charset=utf-8", note("csv"));
      flash(
        holds === "budget"
          ? budgetSaved("a spreadsheet")
          : count === 0
            ? "That period has no entries, so the sheet has only its headings."
            : `Saved ${count.toLocaleString()} ${count === 1 ? "entry" : "entries"} as a spreadsheet.`,
      );
      return;
    }

    // The same PDF the Statements screen makes, with the name it last used.
    const issued = issuedNow();
    void import("./pdf/statementPdf")
      .then(({ statementPdf }) => statementPdf({ sheet, issuedTo: issued.to, issuedBy: issued.by, issuedAt: new Date(), part: holds }))
      .then((bytes) => {
        if (download(named("pdf"), bytes as BlobPart, "application/pdf", note("pdf")) === "waiting") return;
        flash(
          holds === "budget"
            ? budgetSaved("a PDF")
            : count === 0
              ? "That period has no entries, so the statement says so and nothing follows."
              : `Saved the statement as a PDF: ${sheet.lines.length.toLocaleString()} ${sheet.lines.length === 1 ? "entry" : "entries"}.`,
        );
      })
      .catch((e: unknown) => flash(`The PDF could not be made (${(e as Error).message}). Statements on the menu can save the same rows as CSV.`));
  };

  const handleExport = (): void => {
    // Every part, not just the ledger. The old export wrote one account
    // statement, so opening it showed the database and nothing else.
    download(
      `financial-management-system-${asOf}.csv`,
      systemToCsv(systemState(), new Date().toISOString()),
      "text/csv;charset=utf-8",
      `Exported the whole system as CSV: ${transactions.length.toLocaleString()} transactions, every setting and every budget.`,
    );
    flash("Exported the whole system as CSV.");
  };

  /**
   * The scrolling region, so a screen change can start at the top.
   *
   * The shell never scrolls; this element does. Switching screens left its
   * scrollTop where the previous screen had put it, so arriving at a shorter
   * screen from a scrolled position on a longer one showed a band of empty
   * space with the content already above the fold.
   *
   * ── Why this sits above the sign-in return ──────────────────────────────
   *
   * It did not, and that crashed the app the moment anyone signed in. Hooks
   * have to run in the same order on every render, and these were below the
   * early return: signed out they never ran, signed in they suddenly did,
   * so React counted two extra hooks and threw error 310. The sign-in popup
   * succeeded and the page went white.
   *
   * Every hook belongs above that return. There is nothing special about
   * these two.
   */
  const mainRef = useRef<HTMLElement>(null);
  /*
   * The part of the screen a finding from the bell is about: the smallest
   * piece that says its heading, or a name it mentions, outlined and brought
   * into view once the screen has drawn. Looked for a few times, since a
   * screen fills in after it opens; the outline goes with the note.
   */
  /*
   * Only the outline, for a few seconds: a note repeating the notification
   * stood over the screen it had opened and covered what it pointed at
   * (owner, 17 November 2026: "it shows the notification as distraction").
   */
  const landsOn = useMemo<Landing | null>(
    () =>
      landOn && !landOn.rows
        ? landingOf(screen as GoScreen, landOn, {
            accounts: settings.accounts.map((a) => a.name),
            debts: settings.credits.filter((d) => !d.archived && d.form !== "pass-through").map((d) => ({ id: d.id, name: d.name })),
            behalf: settings.credits.filter((d) => !d.archived && d.form === "pass-through").map((d) => d.name),
            kinds: settings.spendingTypes.map((t) => t.name),
            bills: [...settings.bills, ...settings.subscriptions],
            allocations: (settings.allocations ?? []).map((l) => l.name || l.kind),
            plans: (settings.plans ?? []).map((p) => p.title),
          })
        : null,
    // Worked out once for each press: the lists it reads names from do not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [landOn],
  );
  useEffect(() => {
    if (!landsOn) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let marked: HTMLElement | null = null;
    let timer = 0;
    let tries = 0;
    const end = (): void => {
      marked?.classList.remove("fms-landed");
      setLandOn(null);
    };
    const look = (): void => {
      const main = mainRef.current;
      // The screen may still be arriving, and its rows after it: the exact row is waited for before the part it is in.
      const target = main ? landingTarget(main, landsOn.spots, tries >= 4) : null;
      if (!main || !target) {
        tries += 1;
        if (tries < 9) timer = window.setTimeout(look, tries < 3 ? 80 : 250);
        else setLandOn(null);
        return;
      }
      marked = target;
      target.classList.add("fms-landed");
      const box = target.getBoundingClientRect();
      const view = main.getBoundingClientRect();
      if (box.top < view.top + 8 || box.bottom > view.bottom - 8) {
        target.scrollIntoView({ block: box.height > view.height * 0.7 ? "start" : "center", behavior: still ? "auto" : "smooth" });
      }
      timer = window.setTimeout(end, LANDED_MS);
    };
    timer = window.setTimeout(look, 60);
    return () => {
      window.clearTimeout(timer);
      marked?.classList.remove("fms-landed");
    };
  }, [landsOn]);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [screen]);

  /**
   * What is on screen, for the assistant: a short report for every screen,
   * which a screen with more to say replaces with its own. The assistant's own
   * tab keeps the report of the screen it was opened from (features/screenReport.ts).
   */
  useReportScreenFallback(() => {
    if (screen === "ai") return null;
    const label = NAV.find((n) => n.id === screen)?.label ?? screen;
    const lines: string[] = [];
    if (screen === "database") {
      lines.push(dbFilter === "flagged" ? "Showing the rows flagged for review." : "Showing every row in the ledger.");
      if (dbQuery?.query) lines.push(`Searched for "${dbQuery.query}".`);
      lines.push(`${transactions.length} entries in the ledger.`);
    }
    if (screen === "bin") lines.push(inBin.length === 0 ? "Nothing is in the bin." : `In the bin, each restorable: ${countWords(inBin)}.`);
    if (screen === "statements") lines.push("Statements for a period: an account, a category or a debt, as a PDF or a spreadsheet.");
    if (screen === "activity") lines.push("The trail of every entry added, changed, binned or restored, and every budget change.");
    if (screen === "settings") {
      lines.push(`Active accounts: ${settings.accounts.filter((a) => !a.archived).map((a) => a.name).join(", ") || "none"}.`);
      lines.push(`Debts: ${settings.credits.filter((c) => !c.archived).map((c) => c.name).join(", ") || "none"}.`);
      lines.push(`Low balance warning at ${formatMoney(settings.lowBalanceThreshold)}.`);
    }
    return { screen: label, lines };
  }, [screen, dbFilter, dbQuery, inBin, transactions.length, settings]);

  /**
   * Every AI surface goes when AI or its chat is off (domain/aiSurface.ts).
   *
   * Until the owner's own settings arrive, `settings` holds the defaults,
   * and the default is AI off. So on every refresh the AI button and tab
   * vanished for a moment and came back, and a phone on the AI tab was sent
   * to the Dashboard in between (owner, 28 September 2026: "the ai turns off
   * a bit"). Until the settings are known, the switch as this device last
   * saw it is used instead, and it is remembered each time they are.
   */
  const settingsKnown = !cloud.uid || loadedStore === store || settingsFailed;
  const [chatLastSeen] = useState(() => {
    try {
      return window.localStorage.getItem(CHAT_SEEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const chatOn = settingsKnown ? aiSurfaceOn(settings.ai, "chat") : chatLastSeen;
  const aiKept = compact && chatOn && (screen === "ai" || aiOpened);
  useEffect(() => {
    if (screen === "ai" && compact && chatOn) setAiOpened(true);
    else if (!compact || !chatOn) setAiOpened(false);
  }, [screen, compact, chatOn]);
  useEffect(() => {
    if (!settingsKnown) return;
    try {
      window.localStorage.setItem(CHAT_SEEN_KEY, chatOn ? "1" : "0");
    } catch {
      // Not remembered: the next refresh waits for the settings, as before.
    }
  }, [settingsKnown, chatOn]);

  /**
   * Keep the screen one this device actually offers.
   *
   * A phone has no Insights, a computer has no AI tab, and turning AI off
   * removes the AI tab everywhere. Resizing a window, or switching AI off,
   * could otherwise leave the app on a screen with no way back to it. The
   * computer's version of the AI tab is the floating chat, so arriving there
   * opens it over the screen they were on before, and a tablet turned back
   * upright is on the AI tab again. Above the sign-in return, like every
   * hook here.
   */
  const underChat = useRef<Screen>("dashboard");
  const wasCompact = useRef(compact);
  useEffect(() => {
    const narrowed = compact && !wasCompact.current;
    wasCompact.current = compact;
    if (screen !== "ai") underChat.current = screen;
    // Not before the settings say whether AI is on: the defaults say it is off.
    if (!settingsKnown) return;
    if (screen === "ai" && (!chatOn || !compact)) {
      setScreen(underChat.current);
      // The Add screen has the chat beside the form.
      if (chatOn && underChat.current !== "add") {
        setChatMounted(true);
        setChatOpen(true);
      }
      return;
    }
    if (narrowed && chatOn && chatOpen && screen !== "add") {
      setChatOpen(false);
      setScreen("ai");
    }
    // Every other screen works at every width, so there is nowhere else to send it.
  }, [screen, compact, chatOn, chatOpen, settingsKnown]);

  /** Escape closes the floating chat, unless a picture or a dialog is open over it. */
  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".fms-lightbox, .fms-backdrop, .fms-rowsheet")) return;
      setChatOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [chatOpen]);

  /**
   * The assistant's actions for the chat outside the Add screen.
   *
   * The same path the Add screen's own chat uses (features/useProposalSink.ts).
   * "Edit first" cannot fill a form that is not on screen, so it opens the Add
   * screen with the card already in it.
   */
  /*
   * The Planner (docs/16-PLANNER.md): a plan saved, new or changed, into its
   * own section of settings, and the change on the activity trail.
   */
  /**
   * An allocation added, changed, removed, put back, or a month copied from
   * the one before (docs/17-ALLOCATIONS.md). Checked here as well as in the
   * form, so the Budget screen and the chat are held to one rule. Returns why
   * it could not be saved, or null when it was.
   */
  const handleAllocation = (change: AllocationChange, by: Provenance = BY_OWNER): string | null => {
    // Out of the bin: the one way back everything there has, one notice and one Undo.
    if (change.kind === "restore") {
      const back = handleRestoreItems([`allocation:${change.id}`], by);
      return back.back.length > 0 ? null : (back.refused[0]?.why ?? "That allocation is not in the bin any more.");
    }
    const all = settings.allocations ?? [];
    const short = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most - 3).trimEnd()}...` : text);
    const newId = (): string => `alloc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    // Worked out once, as the chat's card worked it out (domain/allocationApply.ts).
    const done = applyAllocationChange(all, change, { reference, transactions, asOf, newId });
    if (!done.ok) return done.why;
    const save = (lines: AllocationLine[]): void => setSettings((s) => ({ ...s, allocations: lines }));
    // Undo puts back only the line it changed, as it was: anything else changed meanwhile stays.
    const putBack = (previous: AllocationLine, summary: string): void => {
      setSettings((s) => ({ ...s, allocations: (s.allocations ?? []).map((l) => (l.id === previous.id ? previous : l)) }));
      record(allocationChanged("allocation.restore", short(summary, 300), by, { targetId: previous.id }));
    };
    save(done.lines);
    const { was, line } = done;
    if (change.kind === "copy") {
      const copied = done.copied ?? [];
      const total = copied.reduce((t, l) => t + l.amount, 0);
      record(allocationChanged("allocation.copy", short(`Copied ${copied.length} ${copied.length === 1 ? "allocation" : "allocations"} from ${monthWords(change.from)} to ${monthWords(change.to)}, ${formatMoney(total)} in all.`, 300), by, { amount: total, after: short(copied.map(lineSummary).join("\n"), 600) }));
      flash(`Copied ${copied.length} ${copied.length === 1 ? "allocation" : "allocations"} from ${monthWords(change.from)}, ${formatMoney(total)} in all. Change what this month needs on Budget.`);
      return null;
    }
    if (!line) return null;
    if (change.kind === "add") {
      record(allocationChanged("allocation.create", short(`Allocated ${lineSummary(line)}.`, 300), by, { amount: line.amount, targetId: line.id, after: short(lineSummary(line), 600) }));
      flash(short(`Allocated ${lineSummary(line)}.`, 200));
      return null;
    }
    if (!was) return null;
    if (change.kind === "edit") {
      if (done.from) {
        record(allocationChanged("allocation.update", short(`Changed the ${lineName(was)} allocation from ${monthWords(done.from)} on: ${lineSummary(line)}. ${monthWords(monthBefore(done.from))} and before keep ${formatMoney(was.amount)}${paceWords(was) ? ` (${paceWords(was)})` : ""}.`, 300), by, { amount: line.amount, targetId: line.id, before: short(lineSummary(was), 600), after: short(lineSummary(line), 600) }));
        flash(short(`Changed from ${monthWords(done.from)} on: ${lineSummary(line)}. The months before keep what they had.`, 200));
        return null;
      }
      record(allocationChanged("allocation.update", short(`Changed the ${lineName(was)} allocation for ${monthWords(was.month)}: ${formatMoney(was.amount)} to ${formatMoney(line.amount)}.`, 300), by, { amount: line.amount, targetId: line.id, before: short(lineSummary(was), 600), after: short(lineSummary(line), 600) }));
      flash(short(`Changed: ${lineSummary(line)}.`, 200));
      return null;
    }
    if (change.kind === "done") {
      const freed = done.freed ?? 0;
      record(allocationChanged("allocation.update", short(`Marked the ${lineName(was)} allocation done for ${monthWords(change.month)}: ${formatMoney(freed)} it had left is free.`, 300), by, { amount: freed, targetId: was.id, after: short(lineSummary(was), 600) }));
      flash(`${lineName(was)} is done for ${monthWords(change.month)}: ${formatMoney(freed)} is free, in safe to spend.`, {
        label: "Undo",
        run: () => putBack(was, `Held the ${lineName(was)} allocation again for ${monthWords(change.month)}.`),
      });
      return null;
    }
    if (change.kind === "undone") {
      record(allocationChanged("allocation.update", short(`Held the ${lineName(was)} allocation again for ${monthWords(change.month)}.`, 300), by, { targetId: was.id, after: short(lineSummary(was), 600) }));
      flash(`${lineName(was)} holds again what is left of it for ${monthWords(change.month)}.`);
      return null;
    }
    // Removed, or stopped from a month: kept in the bin, to restore (A7).
    if (done.from) {
      record(allocationChanged("allocation.remove", short(`Stopped the ${lineName(was)} allocation from ${monthWords(done.from)}; ${monthWords(was.month)} to ${monthWords(monthBefore(done.from))} keep it.`, 300), by, { amount: was.amount, targetId: was.id, before: short(lineSummary(was), 600) }));
      flash(`Stopped the ${lineName(was)} allocation from ${monthWords(done.from)}. The months before keep it, and the bin has the rest to restore.`, {
        label: "Undo",
        run: () => putBack(was, `Restored the ${lineName(was)} allocation from ${monthWords(done.from!)} on.`),
      });
      return null;
    }
    record(allocationChanged("allocation.remove", short(`Removed the ${lineName(was)} allocation for ${monthWords(was.month)} (${formatMoney(was.amount)}).`, 300), by, { amount: was.amount, targetId: was.id, before: short(lineSummary(was), 600) }));
    flash(`Removed the ${lineName(was)} allocation. Safe to spend no longer holds it, and it is in the bin to restore.`, {
      label: "Undo",
      run: () => putBack(was, `Restored the ${lineName(was)} allocation for ${monthWords(was.month)}.`),
    });
    return null;
  };

  const changePlan = (plan: Plan, action: Parameters<typeof planChanged>[0], summary: string, by: Provenance): void => {
    /*
     * A goal made for the plan follows it: its amount or day changed, the
     * goal's target or deadline moves too, when they were the plan's
     * (`goalInStep`). One set by hand in Settings is left alone.
     */
    const before = (settings.plans ?? []).find((p) => p.id === plan.id);
    const goal = plan.goalId ? settings.accounts.find((a) => a.id === plan.goalId && !a.archived) : undefined;
    const step = before && goal && before.goalId === plan.goalId ? goalInStep(goal, before, plan, asOf) : null;
    setSettings((s) => {
      const list = s.plans ?? [];
      const plans = list.some((p) => p.id === plan.id) ? list.map((p) => (p.id === plan.id ? plan : p)) : [...list, plan];
      return { ...s, plans, ...(step && goal ? { accounts: s.accounts.map((a) => (a.id === goal.id ? { ...a, ...step } : a)) } : {}) };
    });
    record(planChanged(action, summary, by, { amount: plan.amount, targetId: plan.id }));
    // Moving to the bin says Undo, for a plan as for an entry (style guide §3.8).
    if (action === "plan.remove" && before && before.status !== "removed") {
      flash(`Removed the plan ${plan.title}. It is in the bin to restore.`, { label: "Undo", run: () => latest.current.planBack(before, by) });
    }
    if (step && goal) record(settingsChanged(`Kept the goal "${goal.name}" in step with its plan:${step.target !== undefined ? ` target ${formatMoney(step.target)}` : ""}${"deadline" in step ? `${step.target !== undefined ? "," : ""} deadline ${step.deadline ? formatMedium(step.deadline) : "none until the plan has a date"}` : ""}`));
  };

  /**
   * A plan paid: an ordinary entry, checked as the Add form checks one,
   * saved through the one writer, then linked to the plan. Returns what
   * stopped it, or null when saved (P1, P4.2 to P4.6).
   */
  const payPlan = (plan: Plan, draft: Draft, settles: boolean, by: Provenance): string | null => {
    /*
     * Only an entry of the plan's own kind: spending for a plan to spend, money
     * moved into its account for a saving, a repayment on its line for a debt.
     * Anything else is booked and never counted, or booked as the wrong kind:
     * "Save into Maya Bank", saved as spending, booked ₱1,500.00 of "Random
     * necessities" for money moved into the bank (owner, 3 November 2026:
     * "make sure this will never happen again").
     */
    const ownKind = isSave(plan)
      ? (draft.flow === "Transfer" || draft.flow === "Revenue") && draft.toWallet === plan.into
      : paysDebt(plan)
        ? draft.flow === "Debt" && draft.debtEffect === "repay" && draft.debtId === plan.debtId
        : draft.flow === "Spending";
    if (!ownKind) return `This entry would not count for "${plan.title}": a plan to ${isSave(plan) ? `save is done by money moved into ${plan.into}` : paysDebt(plan) ? "pay a debt is done by a repayment on its line" : "spend is paid by spending"}. Nothing was saved.`;
    const misfit = isSave(plan) || paysDebt(plan) ? null : misfiledSaving(plan, settings.accounts.filter((a) => !a.archived).map((a) => a.name), transactions, settings.plans ?? []);
    if (misfit) {
      const no = misfit.fits ? `#${String(misfit.fits.recordNumber).padStart(4, "0")}` : "";
      return `"${plan.title}" says the money goes into ${misfit.into ?? misfit.options.join(" or ")}, but it is saved as a plan to spend, so paying it would book spending for money moved. Nothing was saved. ${misfit.fits ? `${no} is that money already: on the plan's sheet, press "Make it a saving and count ${no}".` : `On the plan's sheet, make it a saving first, then record the move.`}`;
    }
    // Made a plan to save just now, from its Pay sheet: said in Activity with the payment.
    const was = (settings.plans ?? []).find((p) => p.id === plan.id);
    const madeSaving = isSave(plan) && was !== undefined && !isSave(was) ? `Made "${plan.title}" a plan to save into ${plan.into}. ` : "";
    const c = checkDraft(draft, transactions, reference, settings.credits);
    if (!c.ok) return c.errors.map((e) => e.message).join(" ");
    const rows = draftToTransactions(withFeesPaid(draft, transactions), sink.nextRecordNumber, `t-${Date.now()}-plan`, c.repaymentSplit);
    handleSave(rows, by);
    // Only the rows that pay it: a repayment's fees are rows of their own, and not the plan's (`paysPlan`).
    const paying = rows.filter((r) => paysPlan(plan, r));
    const all = [...transactions, ...rows];
    const linked = linkPayments(plan, paying.map((r) => r.id), all, asOf, settles);
    // What it counts as paid: what was moved for a plan to save, the repayment for a debt, the entry for spending (P11, P12).
    const paid = Math.max(0, paidSoFar(linked, all).amount - paidSoFar(plan, transactions).amount);
    const no = `#${String(paying[0]?.recordNumber ?? rows[0]?.recordNumber ?? 0).padStart(4, "0")}`;
    const debtName = paysDebt(plan) ? (settings.credits.find((d) => d.id === plan.debtId)?.name ?? "the debt") : "";
    changePlan(
      linked,
      "plan.paid",
      isSave(plan)
        ? `${madeSaving}Moved ${formatMoney(paid)} into ${plan.into} for "${plan.title}" on ${formatMedium(draft.date)}, ${no}${linked.status === "done" ? "" : ", more to move"}.`
        : paysDebt(plan)
          ? `Paid ${formatMoney(paid)} on ${debtName} for "${plan.title}" on ${formatMedium(draft.date)}, ${no}${linked.status === "done" ? "" : ", more to pay"}.`
          : `Paid "${plan.title}": ${formatMoney(paid)} on ${formatMedium(draft.date)}, ${no}${linked.status === "done" ? "" : ", more to pay"}.`,
      by,
    );
    return null;
  };

  /**
   * A goal for a plan, in Settings' accounts like any other (P4.17), as
   * `goalForPlan` worked it out and checked it: inside a savings account,
   * named as Settings names one, the one already there used rather than a
   * second, and no deadline when the plan has no date. Made only when the
   * plan is saved (owner, 27 October 2026: picking "Make a goal for it" made
   * one each time, with December 31, 9999 as its deadline).
   */
  const makeGoalFor = (goal: GoalForPlan): { id: string; name: string } => {
    if (goal.reuse) return { id: goal.reuse.id, name: goal.reuse.name };
    const id = `goal-${Date.now().toString(36)}`;
    setSettings((s) => ({ ...s, accounts: [...s.accounts, { id, name: goal.name, kind: "goal", parentId: goal.parentId || undefined, target: goal.target, ...(goal.deadline ? { deadline: goal.deadline } : {}), openedDate: asOf, archived: false }] }));
    record(settingsChanged(`Made the goal "${goal.name}" for a plan: ${formatMoney(goal.target)}${goal.deadline ? ` by ${formatMedium(goal.deadline)}` : ", no deadline until the plan has a date"}`));
    return { id, name: goal.name };
  };

  /*
   * What the assistant can do beyond entries, the same wherever it is open:
   * the floating chat, the AI tab and the panel beside the Add form. The Add
   * form's panel had its own list without these, so "I paid my tuition"
   * there was answered "The Planner cannot be changed from this view"
   * (27 October 2026, the owner: "all should ai can do not redirect me").
   */
  /** The owner's name: the one in Settings, Data, You, else the Google account's (`domain/owner.ts`). */
  const theOwner = nameOfOwner(settings.owner, cloud.auth.status === "ready" ? cloud.auth.name : "");
  const assist: ChatHands = {
    // Allocations from the chat: the same one path as Budget, recorded as the assistant's (docs/17 A9).
    onAllocation: (change) => handleAllocation(change, { actor: "ai", via: "ai_chat" }),
    onExport: handleAskedExport,
    // Anything in the bin, by its key, after the question the Bin asks (domain/binItems.ts).
    onRestoreItems: (keys) => askRestore(keys, { actor: "ai", via: "ai_chat" }),
    onBinAgain: (done) => handleBinAgain(done, { actor: "ai", via: "ai_chat" }),
    // Recorded as the assistant's, as what it adds and edits is: approved by the owner, not pressed by them on a screen.
    onBin: (id) => handleDelete(id, { actor: "ai", via: "ai_chat" }),
    onBinMany: (ids) => handleDeleteMany(ids, { actor: "ai", via: "ai_chat" }),
    onBudget: (year, plan, changes) => handleBudgetYear(year, plan, changes, { actor: "ai", via: "ai_chat" }),
    onAddDebt: (debt) => changeSettingsFrom("from the chat", (s) => ({ ...s, credits: withDebt(s.credits, debt) }), { actor: "ai", via: "ai_chat" }),
    // The card said what it writes and its button was the answer, so no second question.
    onSettle: (debtId) => {
      const debt = settings.credits.find((d) => d.id === debtId);
      if (debt) settleDebt(debt, { actor: "ai", via: "ai_chat" });
    },
    onUpdateDebt: (next) => changeSettingsFrom("from the chat", (s) => ({ ...s, credits: s.credits.map((c) => (c.id === next.id ? next : c)) }), { actor: "ai", via: "ai_chat" }),
    onGo: (place) => {
      const at = screen;
      goRef.current(place.screen as Screen, place);
      setFromChat({ said: place.about && !/\?$/.test(place.about.title.trim()) && place.about.title.length <= 60 ? place.about.title.trim() : "", screen: at });
    },
    onTell: flash,
    // The Planner from the chat: recorded as the assistant's, which it was (docs/16-PLANNER.md, P4.23).
    onSavePlan: (plan, action, summary) => changePlan(plan, action, summary, { actor: "ai", via: "ai_chat" }),
    onPayPlan: (plan, draft, settles) => payPlan(plan, draft, settles, { actor: "ai", via: "ai_chat" }),
    onMakeGoal: (goal) => makeGoalFor(goal),
    /*
     * A new category, once its card is pressed (domain/kindAdd.ts; owner, 22
     * December 2026: "Allow with approval"). The check Settings runs, again,
     * against the lists as they are now. The lists come from `reference`: one
     * that is empty in Settings is being read from the entries, and adding to
     * the empty one would have left that single name in place of all of them.
     */
    onAddKind: (list, name) => {
      const check = checkAdd({ ...reference, stopped: settings.stopped }, list, name, { accounts: settings.accounts.map((a) => a.name), credits: settings.credits.map((c) => c.name) }, [...transactions, ...deleted]);
      if (!check.ok) return check.reason;
      changeSettingsFrom(
        "from the chat",
        (s) =>
          list === "spendingTypes"
            ? { ...s, spendingTypes: [...reference.spendingTypes.map((t) => ({ ...t })), { name: check.name, remark: "" }] }
            : { ...s, [list]: [...reference[list], check.name] },
        { actor: "ai", via: "ai_chat" },
      );
      return null;
    },
    /*
     * One renamed (owner, 24 December 2026: "Allow renaming"), as Save on
     * Settings does it: checked again at the press, remembered first so Undo
     * on Settings takes it back too, then its rows, limits, plans and
     * allocations. Two joined into one stay on Settings.
     */
    onRenameKind: ({ list, from, to }) => {
      const lists = { ...reference, stopped: settings.stopped };
      if (!namesOn(lists, list).includes(from)) return `${from} is not on that list any more.`;
      const check = checkRename(lists, list, from, to, { accounts: settings.accounts.map((a) => a.name), credits: settings.credits.map((c) => c.name) });
      if (!check.ok) return check.reason;
      if (check.merge) return `You already have ${check.to}. Joining two into one is done on Settings, under Categories.`;
      const patch = renameInLists(lists, list, from, check.to);
      saveUndo(
        undoRecord({
          what: `Renamed "${from}" to "${check.to}"`,
          at: new Date().toISOString(),
          change: { kind: "name", from, to: check.to, plansFollow: true },
          rows: [...transactions, ...deleted],
          settings,
          listsPatch: patch,
          budgets,
          budgetsAfter: renameLimitKind(budgets, from, check.to).budgets,
        }),
      );
      handleRename("item", from, check.to, true);
      setSettings((s) => ({ ...s, ...patch, plans: renamePlans(s.plans ?? [], "item", from, check.to), allocations: renameAllocations(s.allocations, "kind", from, check.to) }));
      return null;
    },
    // The owner's details from the chat: which parts changed goes on the trail, never what they now say.
    onSaveOwner: (owner) => {
      const touched = ownerChanges(settings.owner ?? NO_OWNER, owner);
      setSettings((s) => ({ ...s, owner }));
      if (touched.length > 0) record(settingsChanged(`Changed your details from the chat: ${touched.join(", ")}`, { actor: "ai", via: "ai_chat" }));
    },
  };
  const sink = useProposalSink({
    transactions,
    reference,
    debts: settings.credits,
    reserved: renumbers ? undefined : deleted,
    onSave: handleSave,
    onUse: (draft, cardId) => {
      setIncoming({ draft, at: Date.now(), ...(cardId ? { cardId } : {}) });
      setChatOpen(false);
      setScreen("add");
    },
    onUpdate: handleUpdate,
    ...assist,
  });

  // With Firebase configured, nothing renders until the owner is signed in,
  // the rules would deny every read anyway, so a half-rendered app would only
  // show empty screens and permission errors.
  /*
   * Back goes to the screen before, and closes the More menu or the chat
   * first (data/backButton.ts).
   *
   * Here, above every early return, and never below one. These three were
   * first placed after the sign-in gate: the first render returned the sign
   * in page before reaching them, the next one called them, React stopped on
   * the changed number of hooks, and the owner's PC showed a black window
   * (27 September 2026). The local copy has no sign-in, so it never showed.
   * `go` is defined below the gate, so it is reached through a ref.
   */
  useScreenHistory(screen, (id) => goRef.current(id as Screen));
  useBackToClose(moreOpen, () => setMoreOpen(false));
  // Escape closes it too, as every other sheet and dialog here closes.
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);
  useBackToClose(chatOpen, () => setChatOpen(false));

  /*
   * Typing, as far as the bottom navigation is concerned.
   *
   * The navigation steps aside while the on-screen keyboard is up, so the
   * keyboard does not push it over the field. It came back the instant focus
   * left, and a tap on Save is what takes focus away: the bar reappeared
   * under the finger, Save moved up 52px in the middle of the tap, and the
   * tap landed on the navigation. On 28 September 2026 a correction typed
   * and saved this way did nothing. So when focus goes, it comes back a
   * moment later, after the tap has landed.
   *
   * It followed focus rather than the keyboard, and on Android the back
   * gesture closes the keyboard and leaves the field focused: the bar stayed
   * gone with no keyboard on screen (3 October 2026, "the buttons at the
   * bottom is disappearing", the amount in Find a difference still
   * outlined). The keyboard is read from the visible height now, which is
   * what it takes away, and the bar comes back the moment the keyboard goes
   * while a field still has focus.
   */
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    let later: ReturnType<typeof setTimeout> | undefined;
    const view = window.visualViewport;
    const height = (): number => view?.height ?? window.innerHeight;
    // The tallest the screen has been at this width: the height with no keyboard.
    let tall = height();
    let wide = window.innerWidth;
    // A keyboard takes far more than the address bar sliding away does.
    const keyboardUp = (): boolean => height() < tall - 150;
    const isField = (el: EventTarget | null): boolean =>
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement && el.type !== "checkbox" && el.type !== "radio" && el.type !== "date" && el.type !== "range") ||
      (el instanceof HTMLElement && el.isContentEditable);
    const onIn = (e: FocusEvent): void => {
      if (!isField(e.target)) return;
      if (later) clearTimeout(later);
      setTyping(true);
      /*
       * No keyboard came up (a hardware one, or a field focused for you):
       * the bar stays. Measured once the keyboard has had time to open.
       */
      later = setTimeout(() => setTyping(isField(document.activeElement) && keyboardUp()), 900);
    };
    const onOut = (e: FocusEvent): void => {
      if (!isField(e.target)) return;
      if (later) clearTimeout(later);
      later = setTimeout(() => setTyping(isField(document.activeElement) && keyboardUp()), 450);
    };
    const onResize = (): void => {
      if (window.innerWidth !== wide) {
        // Turned on its side: a new height with no keyboard.
        wide = window.innerWidth;
        tall = height();
      }
      tall = Math.max(tall, height());
      if (keyboardUp()) {
        if (isField(document.activeElement)) {
          if (later) clearTimeout(later);
          setTyping(true);
        }
        return;
      }
      // Closed with a field still focused (the back gesture): the bar is back at once.
      if (isField(document.activeElement)) {
        if (later) clearTimeout(later);
        setTyping(false);
      }
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    (view ?? window).addEventListener("resize", onResize);
    return () => {
      if (later) clearTimeout(later);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      (view ?? window).removeEventListener("resize", onResize);
    };
  }, []);

  if (cloud.configured && cloud.auth.status !== "ready") {
    return <SignIn auth={cloud.auth} onSignIn={signInHere} onSignOut={cloud.signOut} />;
  }

  /**
   * `?coderview`: the whole database as text, for debugging.
   *
   * After the sign-in gate and before everything else, because it is not a
   * screen of the app: it has no nav item, no state of its own, and it reads
   * straight from Firestore rather than from what the app happens to have
   * loaded. See `features/CoderView.tsx` for why it exists and what makes it
   * safe to leave in.
   */
  if (typeof window !== "undefined" && window.location.search.includes("coderview")) {
    return (
      <CoderView
        uid={cloud.uid ?? null}
        local={{ transactions, deleted, budgets, settings }}
        known={itemsKnown(reference)}
      />
    );
  }

  if (!base.loaded && !cloud.uid) {
    return (
      <Card>
        <EmptyState message="No ledger loaded. Run python tools/extract_fixture.py to load your Excel data." />
      </Card>
    );
  }

  const title = screen === "ai" ? "AI assistant" : (NAV.find((n) => n.id === screen)?.label ?? "");

  const go = (id: Screen): void => {
    // The Database is found as it was left only when coming back from the Add form, where Edit leads.
    if (id !== "add" && id !== screen && !(screen === "add" && id === "database")) dbView.current = null;
    setDbFilter("all");
    setScreen(id);
    setChatOpen(false);
    // The bell's note is about the screen it opened: it ends when you go elsewhere (`openAlert` sets it again after this).
    setLandOn(null);
    setFromChat(null);
    // A search a link opened the Database with ends when you go elsewhere,
    // and so does a pending return to the screen that sent you to Add.
    setDbQuery(null);
    setInsightsAt(null);
    setReturnTo(null);
    setMoreOpen(false);
    // A form another screen asked to open is opened once: coming back later is not a second press.
    setPlanFocus(null);
    setAllocationFocus(null);
    setBudgetAt(null);
    setStatementAt(null);
    setBinFocus(null);
    setSettingsOpenTab(undefined);
    // Leaving the form ends a correction: coming back to Add is a new entry, not the old row.
    if (id !== "add") setEditing(null);
  };

  /** The Bin, at one part of it, with one thing in it opened when it is named. */
  const openBin = (section: BinSection, key?: string): void => {
    go("bin");
    setBinFocus({ section, key, at: Date.now() });
  };

  /** Budget, at one month ("2026-08"). */
  const openBudget = (month: string): void => {
    go("budget");
    setBudgetAt({ month, at: Date.now() });
  };

  /** A plan another screen, the bell or the chat names: on the Planner, or in the Bin once it is removed. */
  const openPlan = (id: string, pay: boolean): void => {
    if ((settings.plans ?? []).some((p) => p.id === id && p.status === "removed")) {
      openBin("planner", `plan:${id}`);
      return;
    }
    go("planner");
    setPlanFocus({ id, pay, at: Date.now() });
  };

  /*
   * A screen opened from the chat ("open the budget", "go to needs review"):
   * the same move as a tap, then the tab, the list or the month it named.
   */
  goRef.current = (asked, place) => {
    const behalf = settings.credits.filter((d) => !d.archived && d.form === "pass-through").map((d) => d.name);
    const id = asked === "debt" && place?.about && isBehalf(place.about.title, behalf) ? "dashboard" : asked;
    go(id);
    if (!place) return;
    // On the part that was pressed, unless the place opens one thing of its own.
    if (place.about && !place.plan && !place.statement && !place.edit && !place.show && !place.review && !place.bin) {
      setLandOn({ ...place.about, at: Date.now() });
      const month = id === "budget" ? landingMonth(place.about.title, asOf) : null;
      if (month) setBudgetAt({ month, at: Date.now() });
    }
    if (place.bin) setBinFocus({ section: place.bin, at: Date.now() });
    if (place.plan) openPlan(place.plan, false);
    if (place.statement) {
      setStatementAt(place.statement);
      setStatementNo((n) => n + 1);
    }
    if (place.tab) setSettingsOpenTab({ tab: place.tab, at: Date.now(), edit: place.edit });
    if (place.screen === "database") setDbFilter(place.review ? "flagged" : "all");
    if (place.show) setDbQuery({ query: place.show.query, filter: place.show.filter, at: Date.now() });
    if (place.month) setInsightsAt({ to: { period: { kind: "month", year: Number(place.month.slice(0, 4)), month: Number(place.month.slice(5, 7)) } }, at: Date.now() });
  };

  /** From a screen a press in the chat opened, back to the chat where it was left. */
  const backToChat = (): void => {
    if (compact) {
      // The step Back itself would take, so the phone's own Back does not lead here again.
      if (fromChat?.screen === "ai") window.history.back();
      else go("ai");
      return;
    }
    if (fromChat?.screen === "add") {
      go("add");
      return;
    }
    setFromChat(null);
    setLandOn(null);
    setChatMounted(true);
    setChatOpen(true);
  };

  /** Where a finding is dealt with: its rows when it names some, otherwise its screen. */
  /*
   * A finding opened from the bell travels with the tap: the screen says
   * which finding brought it there, and the part that names the same thing
   * is outlined (owner, 14 November 2026: "if I click insight or click open
   * budget ... it doesn't show it where or what is that").
   */
  const openAlert = (finding: Finding): void => {
    openAlertScreen(finding);
    // Done where it was pressed, with its own message: no screen opened, so no note to carry.
    if (finding.finishRename || finding.reopenDebt) return;
    // Opened as a search of the Database: the rows shown are what it is about, so none is singled out.
    setLandOn({ id: finding.id, title: finding.title, detail: finding.detail, at: Date.now(), rows: (Boolean(finding.query) || Boolean(finding.topUp)) && !finding.id.startsWith("bills-") && !finding.id.startsWith("debt-below-zero") && !finding.id.startsWith("firestore-usage") });
  };
  /** What was cleared from the bell, kept with the settings so every device leaves it out (`bellTarget.ts`). */
  const clearedInBell = (cleared: Readonly<Record<string, string>>): void => setSettings((s) => ({ ...s, bell: { cleared } }));
  const openAlertScreen = (finding: Finding): void => {
    const feeRow = finding.feeFixId ? transactions.find((t) => t.id === finding.feeFixId) : undefined;
    if (feeRow) {
      startEditingFeeCounted(feeRow);
      return;
    }
    if (finding.id.startsWith("firestore-usage")) {
      go("settings");
      setSettingsOpenTab({ tab: "data", at: Date.now() });
      return;
    }
    /*
     * Where the alert says the fix is (19 October 2026 audit): a bill that
     * stopped or lapsed is marked in Settings, Categories; a line past zero
     * is cleared from the Dashboard's On behalf list.
     */
    if (finding.id.startsWith("bills-lapsed") || finding.id.startsWith("bills-overdue")) {
      go("settings");
      setSettingsOpenTab({ tab: "categories", at: Date.now() });
      return;
    }
    if (finding.id.startsWith("debt-below-zero")) {
      go("dashboard");
      return;
    }
    // A rename cut short: the rows left under the old name move to the account's name, as the rename would have.
    if (finding.finishRename) {
      finishRename(finding.finishRename.from, finding.finishRename.to);
      return;
    }
    if (finding.reopenDebt) {
      reopenDebt(finding.reopenDebt);
      return;
    }
    // A wallet running low: the transfer into it, filled in and never saved, since topping it up is what the notice asks.
    if (finding.topUp) {
      setIncoming({ draft: { ...emptyDraft(asOf), flow: "Transfer", toWallet: finding.topUp }, at: Date.now() });
      go("add");
      setReturnTo("dashboard");
      return;
    }
    if (finding.query) {
      go("database");
      setDbFilter("all");
      setDbQuery({ query: finding.query, at: Date.now(), notice: { title: finding.title, detail: finding.detail, keepIds: finding.keepIds } });
      return;
    }
    switch (finding.area) {
      case "budget":
        go("budget");
        break;
      case "bills":
        // One bill: the form, filled in for it. Several: the Dashboard's list, where each has its Record.
        if (finding.bills?.length === 1) recordBill(finding.bills[0]!, "dashboard");
        else go("dashboard");
        break;
      case "debt":
        go("debt");
        break;
      case "goals":
      case "settings":
        go("settings");
        break;
      case "pattern":
        go("insights");
        break;
      case "planner":
        go("planner");
        break;
      case "review":
        go("database");
        setDbFilter("flagged");
        break;
      default:
        go("dashboard");
    }
  };

  /** A bill into the Add form, filled in and never saved: it is checked there. */
  const recordBill = (bill: Pick<MonthBill, "item" | "category" | "amount">, back: Screen): void => {
    setIncoming({
      draft: {
        ...emptyDraft(asOf),
        flow: "Spending",
        category: bill.category,
        item: bill.item,
        amount: bill.amount,
        status: "Paid",
      },
      at: Date.now(),
    });
    go("add");
    setReturnTo(back);
  };

  /**
   * A debt movement into the Add form, with the wallet on the side the effect
   * moves money: a payment leaves the debt's account, a draw lands in it.
   */
  const recordDebt = (debt: Debt | undefined, effect: DebtEffect, amount: Centavos | null, back: Screen): void => {
    if (!debt) return;
    // A write-off moves no money, so it names no wallet.
    const side = debtWalletDirection(effect);
    setIncoming({
      // A payment of what the line owes, filled in as what was borrowed plus its interest and fees.
      draft: asAmountAndFees({
        ...emptyDraft(asOf),
        flow: "Debt",
        debtId: debt.id,
        debtEffect: effect,
        ...(debt.form === "pass-through" ? { behalf: debt.kind === "receivable" ? ("owed" as const) : ("held" as const) } : {}),
        fromWallet: side === "out" ? debt.wallet : "",
        toWallet: side === "in" ? debt.wallet : "",
        amount,
      }, transactions),
      at: Date.now(),
    });
    go("add");
    setReturnTo(back);
  };

  /** The same entry again, dated today, in the form. Nothing is saved until Save (`copiesFor`). */
  const repeatEntry = (row: Transaction): void => {
    const again = copiesFor({ of: { record: row.recordNumber }, date: asOf, amount: null }, transactions).drafts[0];
    if (!again) return;
    go("add");
    setIncoming({ draft: again.draft, at: Date.now() });
  };
  /** The assistant, with the entry already named in its box (`AskPanel`, `seed`). */
  const askAbout = (row: Transaction): void => {
    setAskSeed({ text: askingAbout(row, settings.credits), at: Date.now() });
    if (compact) {
      if (screen !== "ai") go("ai");
    } else if (screen !== "add") {
      setChatMounted(true);
      setChatOpen(true);
    }
  };
  const keepRows = (rows: readonly Transaction[]): void =>
    handleUpdate(
      [...rows],
      BY_OWNER,
      `Kept ${rows.map((r) => `#${String(r.recordNumber).padStart(4, "0")}`).join(", ")} as ${rows.length > 1 ? "they are" : "it is"}: nothing moved, and Needs review stops listing ${rows.length > 1 ? "them" : "it"}.`,
    );
  const showLike = (words: string): void => {
    go("database");
    setDbFilter("all");
    setDbQuery({ query: words, at: Date.now() });
  };

  return (
    <EntryPeekProvider
      transactions={transactions}
      deleted={deleted}
      debts={settings.credits}
      plans={settings.plans ?? []}
      reference={reference}
      asOf={asOf}
      bin={{ items: inBin, state: binState, ctx: binCtx }}
      onEdit={(row) => {
        startEditing(row);
        setChatOpen(false);
      }}
      onDelete={handleDelete}
      onRestore={(keys) => void askRestore(keys)}
      onPurge={handlePurge}
      onGo={openBinPlace}
      onKeep={keepRows}
      onRepeat={repeatEntry}
      onLike={showLike}
      onAsk={chatOn ? askAbout : undefined}
    >
    <div
      className={[
        "fms-app",
        !compact && chatOn && screen !== "add" && "fms-app--fab",
        typing && "fms-app--typing",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Fixed sidebar. Never scrolls with the content. */}
      <aside className="fms-sidebar">
        <div className="fms-brand">
          <span aria-hidden className="fms-mark">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M4 4.5h8M4 8h8M4 11.5h4.5" stroke="var(--on-brand)" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="t-body-strong">Finances</div>
            <div className="t-caption" style={{ color: "var(--ink-3)" }}>{formatMedium(asOf)}</div>
          </div>
        </div>

        <nav className="fms-nav" aria-label="Screens">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => go(n.id)}
              aria-current={screen === n.id ? "page" : undefined}
              className="fms-navitem"
            >
              <span aria-hidden className="fms-navicon">
                <Icon name={n.icon} />
              </span>
              <span className="fms-navlabel">{n.label}</span>
              {n.id === "bin" && inBin.length > 0 && (
                <span className="t-micro fms-navcount">{inBin.length}</span>
              )}
            </button>
          ))}
        </nav>

        {ready && (
          <SideBalances
            usable={side.usable}
            groups={side.groups}
            owed={side.owed}
            spendingHeading={KIND_LABEL.spending}
            lowThreshold={settings.lowBalanceThreshold}
          />
        )}

        <div className="fms-networth">
          <div className="t-label" style={{ color: "var(--ink-2)" }}>Net worth</div>
          {ready ? <Money value={view.worth.total} size="l" /> : <span className="t-caption" style={{ color: "var(--ink-3)" }}>Loading</span>}
          {(view.owed > 0 || view.held > 0) && (
            <div className="t-caption" style={{ color: "var(--ink-3)", marginTop: 2 }}>
              after{" "}
              {view.owed > 0 && (
                <>
                  <Money value={view.owed} size="s" tone="var(--flow-debt-text)" /> owed
                </>
              )}
              {view.owed > 0 && view.held > 0 && " and "}
              {view.held > 0 && (
                <>
                  <Money value={view.held} size="s" /> held for others
                </>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Scrolling content column */}
      <div className="fms-content">
        <header className="fms-topbar safe-t" ref={topbarRef}>
          {fromChat && chatOn && screen !== "ai" && (
            <button type="button" className="fms-backtochat" onClick={backToChat} title="Back to the chat">
              <Icon name="chevronLeft" size={20} />
              <span>Chat</span>
            </button>
          )}
          <div className="fms-topbar-titles">
            <h1 className="t-display-m" style={{ margin: 0 }}>{title}</h1>
            {/*
              One line, and only what the screen does not say already: beside
              the menu, net worth is at its foot, so the bar has the count.
              Then whether everything is saved (`syncWords`), which the owner
              could only tell from a notice being absent (22 December 2026).
            */}
            <p className="t-caption fms-topbar-line">
              {ready ? (
                <>
                  {fromChat?.said && chatOn && screen !== "ai" ? (
                    <span className="fms-topbar-fact fms-topbar-fact--shown" role="status">
                      <span className="fms-topbar-showing">Showing </span>
                      <strong>{fromChat.said}</strong>
                    </span>
                  ) : (
                    <>
                      <span className="fms-topbar-fact fms-topbar-fact--worth">
                        Net worth <Money value={view.worth.total} size="s" />
                      </span>
                      <span className="fms-topbar-fact fms-topbar-fact--count">
                        {transactions.length.toLocaleString()} {transactions.length === 1 ? "entry" : "entries"}
                      </span>
                    </>
                  )}
                  <span className="fms-topbar-fact fms-topbar-sync" data-level={sync?.level ?? "ok"} title={sync?.detail}>
                    <span className="fms-topbar-dot" aria-hidden />
                    <span className="fms-topbar-synctext">{sync ? sync.title : cloud.uid ? "Saved" : "On this device"}</span>
                  </span>
                </>
              ) : (
                "Loading your figures"
              )}
            </p>
          </div>
          <div className="fms-topbar-actions">
            <span className="fms-topbar-slot" ref={setBarSlot} hidden={screen !== "ai"} />
            {/* What needs attention, on every screen (components/Notifications.tsx). */}
            {/*
              Findings only once everything has arrived. Worked out from half a
              load (the accounts but no entries yet), every wallet read as empty
              and every bill as unpaid, and the bell counted them on every
              refresh (owner, 28 September 2026: "everytime you refresh theres 2
              in the notification"). Opening the list then marked only those as
              seen, so the real ones came back as new.
            */}
            <Notifications
              alerts={ready && lateReady ? alerts : NO_FINDINGS}
              asOf={asOf}
              settled={ready && (loadedStore === store || settingsFailed)}
              cleared={settings.bell?.cleared}
              onCleared={clearedInBell}
              onOpen={openAlert}
              status={unsaved.length === 0 ? sync : null}
              onOpenChange={setBellOpen}
              footer={
                ready && lateReady && alerts.length > 0 && aiSurfaceOn(settings.ai, "alerts") ? (
                  <AlertsSummary
                    settings={settings}
                    transactions={transactions}
                    budgets={budgets}
                    reference={reference}
                    asOf={asOf}
                  />
                ) : undefined
              }
            />
            {/* The screens a phone's bar has no room for, Settings among them. */}
            {compact && (
              <button
                type="button"
                className="fms-topbar-action"
                aria-label="More screens"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((open) => !open)}
              >
                <Icon name="more" size={22} />
              </button>
            )}
          </div>
        </header>

        {/*
          Settings scrolls its own panel at every width. The Database only
          does on a desktop: below that its rows are a plain list and the page
          has to scroll, which the fixed layout was switching off.
        */}
        <main
          ref={mainRef}
          className={`fms-main${
            screen === "settings" || screen === "ai"
              ? " fms-main--fixed"
              : screen === "database" || screen === "statements" || screen === "bin" || screen === "activity" || screen === "planner"
                ? " fms-main--fixed-lg"
                : screen === "add"
                  ? " fms-main--add"
                  : ""
          }`}
        >
          {/*
            The screen's own outline while its figures arrive, and which of
            the three have (components/LoadingScreen.tsx). Nothing reads as
            zero meanwhile, because nothing is drawn from half a load.
          */}
          {!ready && (
            <LoadingScreen
              shape={loadingShapeFor(screen)}
              arrived={{ accounts: settingsKnown, entries: ledgerHeard, budget: budgetsHeard }}
            />
          )}
          {ready && (
          <ScreenBoundary key={screen} where={title} onHome={() => go("dashboard")}>
          {screen === "dashboard" && (
            <Dashboard
              settlementFor={settlementFor}
              onSettle={settleAsked}
              stopped={settings.stopped}
              transactions={reportRows}
              reference={reference}
              budgets={budgets}
              debts={settings.credits}
              balances={view.rows}
              lowBalanceThreshold={settings.lowBalanceThreshold}
              asOf={asOf}
              alerts={alerts}
              onOpenAlert={openAlert}
              onRecordBill={(bill) => recordBill(bill, "dashboard")}
              onFixFee={startEditingFeeCounted}
              onRecordDebt={(debtId, effect, amount) =>
                recordDebt(settings.credits.find((d) => d.id === debtId), effect, amount, "dashboard")
              }
              onGo={(place) => go(place)}
              onOpenInsights={(to) => {
                go("insights");
                setInsightsAt({ to, at: Date.now() });
              }}
              onOpenPlan={openPlan}
              // Each opens its form where it lives, and saving or closing it comes back here (as Add does with `returnTo`).
              onNewPlan={() => {
                go("planner");
                setPlanFocus({ id: "new", pay: false, at: Date.now() });
                setReturnTo("dashboard");
              }}
              onNewAllocation={() => {
                go("budget");
                setAllocationFocus(Date.now());
                setReturnTo("dashboard");
              }}
            />
          )}
          {screen === "add" && (
            <AddTransaction
              transactions={transactions}
              reference={reference}
              debts={settings.credits}
              balances={view.rows}
              uid={cloud.uid ?? null}
              sync={{ signedIn: Boolean(cloud.uid), online, pending }}
              onSave={handleSave}
              onLinkPlan={(found, rows, makesSaving, settles) => {
                // Typed on the Add form, counted as the plan's payment (`planPaidBy`).
                const all = [...transactions, ...rows];
                // Saved as spending, named as a saving into where this went: made one first, as the form said (`misfiledSaving`).
                const plan = makesSaving ? asSaving(found, makesSaving, reference.wallets, all, asOf) : found;
                const paying = rows.filter((r) => paysPlan(plan, r));
                // "That is all it cost" on the form: closed as paid, for less than planned.
                const linked = linkPayments(plan, paying.map((r) => r.id), all, asOf, Boolean(settles));
                // A plan to save is done by what was moved, never its fee (P11), and said as moved.
                const saving = isSave(plan);
                const paid = Math.max(0, paidSoFar(linked, all).amount - paidSoFar(plan, transactions).amount);
                const no = `#${String(paying[0]?.recordNumber ?? rows[0]?.recordNumber ?? 0).padStart(4, "0")}`;
                changePlan(
                  linked,
                  "plan.paid",
                  saving
                    ? `${makesSaving ? `Made "${plan.title}" a plan to save into ${plan.into}. ` : ""}Moved ${formatMoney(paid)} into ${plan.into} for "${plan.title}", ${no}, from the Add form${linked.status === "done" ? "" : ", more to move"}.`
                    : `Paid "${plan.title}": ${formatMoney(paid)}, ${no}, from the Add form${linked.status === "done" ? (linked.settled ? `, ${formatMoney(Math.max(0, plan.amount - paidSoFar(linked, all).amount))} less than planned, paid in full` : "") : ", more to pay"}.`,
                  BY_OWNER,
                );
              }}
              onBin={handleDelete}
              deleted={deleted}
              reserved={renumbers ? undefined : deleted}
              onUpdate={handleUpdate}
              onAddDebt={(debt) => changeSettingsFrom("on the Add form", (s) => ({ ...s, credits: withDebt(s.credits, debt) }))}
              settlementFor={settlementFor}
              onSettle={settleAsked}
              assist={assist}
              editing={editing}
              countFeeOnOpen={editing !== null && editing.id === feeCountedFor}
              openAs={editing !== null && openedAs?.id === editing.id ? openedAs : null}
              onCancelEdit={() => {
                setEditing(null);
                if (returnTo) go(returnTo);
              }}
              ai={settings.ai}
              settings={settings}
              budgets={budgets}
              asOf={asOf}
              showChat={chatOn && !compact}
              askSeed={askSeed}
              incoming={incoming}
              lastSaved={lastSaved}
              onSaved={(saved) => {
                setLastSaved(saved);
                if (returnTo) go(returnTo);
              }}
              onEditRow={startEditing}
              onOpenBudget={() => go("budget")}
              onShowRows={(query) => {
                go("database");
                setDbFilter("all");
                setDbQuery({ query, at: Date.now() });
              }}
            />
          )}
          {screen === "database" && (
            <Database
              key={`${dbFilter}-${dbQuery?.at ?? 0}`}
              transactions={transactions}
              initialFilter={dbFilter}
              debts={settings.credits}
              reference={reference}
              accounts={settings.accounts}
              initialQuery={dbQuery?.query}
              initial={dbQuery?.filter}
              view={dbView}
              asLeft={dbQuery === null && dbFilter === "all"}
              notice={dbQuery?.notice}
              onDelete={handleDelete}
              onDeleteMany={handleDeleteMany}
              onEdit={startEditing}
              onKeep={keepRows}
              onRepeat={repeatEntry}
              onAsk={chatOn ? askAbout : undefined}
              plans={settings.plans ?? []}
              asOf={asOf}
            />
          )}
          {screen === "debt" && (
            <DebtScreen
              transactions={transactions}
              debts={settings.credits}
              openAt={landsOn?.debt && landOn ? { id: landsOn.debt, at: landOn.at } : null}
              asOf={asOf}
              onRecord={(debt, effect, amount) => recordDebt(debt, effect, amount, "debt")}
              onEditRow={startEditing}
              onFixFee={startEditingFeeCounted}
              onUpdateDebt={(next) => changeSettingsFrom("on the Debt screen", (s) => ({ ...s, credits: s.credits.map((c) => (c.id === next.id ? next : c)) }))}
              onManage={() => go("settings")}
              onShowRows={(query) => {
                go("database");
                setDbFilter("all");
                setDbQuery({ query, at: Date.now() });
              }}
              settlementFor={settlementFor}
              onSettle={settleAsked}
            />
          )}
          {screen === "insights" && (
            <Insights
              key={insightsAt?.at ?? 0}
              initial={insightsAt?.to}
              transactions={reportRows}
              reference={reference}
              budgets={budgets}
              debts={settings.credits}
              asOf={asOf}
              settings={settings}
              onOpenBudget={() => go("budget")}
              onOpenPlanner={() => go("planner")}
              onOpenPlan={openPlan}
              // A day's part of an entry over several days stands for the entry itself.
              onEditRow={(row) => startEditing(transactions.find((t) => t.id === row.coveredBy) ?? row)}
              onEditRowAs={startEditingAs}
              onBin={(id) => handleDelete(reportRows.find((r) => r.id === id)?.coveredBy ?? id)}
              onAdd={(draft) => {
                setIncoming({ draft, at: Date.now() });
                go("add");
                setReturnTo("insights");
              }}
              onRecordBill={(bill) => {
                setIncoming({
                  draft: {
                    ...emptyDraft(asOf),
                    flow: "Spending",
                    category: bill.category,
                    item: bill.item,
                    amount: bill.amount,
                    status: "Paid",
                  },
                  at: Date.now(),
                });
                go("add");
                setReturnTo("insights");
              }}
            />
          )}
          {screen === "budget" && (
            <Budget
              transactions={reportRows}
              budgets={budgets}
              debts={settings.credits}
              stopped={settings.stopped}
              ai={
                aiSurfaceOn(settings.ai, "forecast") && online
                  ? settings.ai.model
                    ? { provider: settings.ai.provider, model: settings.ai.model }
                    : {}
                  : undefined
              }
              reference={reference}
              asOf={asOf}
              onAllocation={(change) => handleAllocation(change)}
              allocationFocus={allocationFocus ?? undefined}
              openAt={budgetAt ?? undefined}
              onAllocationFocusDone={() => {
                if (returnTo) go(returnTo);
              }}
              balanceOf={(wallet) => walletBalance(transactions, wallet)}
              onReplaceYear={handleBudgetYear}
              onRecordBill={(bill) => {
                // Filled in and shown, never saved: the Add form is where it is checked.
                setIncoming({
                  draft: {
                    ...emptyDraft(asOf),
                    flow: "Spending",
                    category: bill.category,
                    item: bill.item,
                    amount: bill.amount,
                    status: "Paid",
                  },
                  at: Date.now(),
                });
                go("add");
                // Back to the Budget once it is saved, where the bill now reads as paid.
                setReturnTo("budget");
              }}
              onShowRows={(query) => {
                go("database");
                setDbFilter("all");
                setDbQuery({ query, at: Date.now() });
              }}
              onOpenPlanner={() => go("planner")}
              onOpenBin={() => openBin("budget")}
            />
          )}
          {screen === "planner" && (
            <Planner
              plans={settings.plans ?? []}
              transactions={transactions}
              reference={reference}
              accounts={settings.accounts}
              budgets={budgets}
              debts={settings.credits}
              asOf={asOf}
              onChange={(plan, action, summary) => changePlan(plan, action, summary, BY_OWNER)}
              onPay={(plan, draft, settles) => payPlan(plan, draft, settles, BY_OWNER)}
              onMakeGoal={makeGoalFor}
              focus={planFocus}
              onFocusDone={() => {
                if (returnTo) go(returnTo);
              }}
              onShowEntry={(n) => {
                go("database");
                setDbFilter("all");
                setDbQuery({ query: `#${n}`, at: Date.now() });
              }}
              onEditEntry={startEditing}
              onFixFee={startEditingFeeCounted}
              onOpenBin={() => openBin("planner")}
            />
          )}
          {screen === "statements" && (
            <Statements
              key={statementNo}
              openAt={statementAt ?? undefined}
              transactions={transactions}
              reference={reference}
              accounts={settings.accounts}
              debts={settings.credits}
              year={getYear(asOf)}
              asOf={asOf}
              plans={settings.plans ?? []}
              ownerName={theOwner}
              budgets={budgets}
              onOpenPlan={(id) => openPlan(id, false)}
              onOpenBudget={openBudget}
            />
          )}
          {screen === "bin" && (
            <Bin
              items={inBin}
              state={binState}
              ctx={binCtx}
              focus={binFocus}
              onRestore={(keys) => void askRestore(keys)}
              onOpenScreen={(section) => go(section === "entries" ? "database" : section)}
            />
          )}
          {screen === "activity" && (
            <Activity uid={cloud.uid ?? null} reloadKey={activityKey} onAdd={() => go("add")} ownerName={theOwner} onSaid={flash} />
          )}
          {screen === "settings" && (
            <Settings
              settings={settings}
              transactions={transactions}
              reference={reference}
              deleted={deleted}
              budgets={budgets}
              alerts={alerts}
              asOf={asOf}
              openTab={settingsOpenTab}
              storeName={store.name}
              quota={cloud.uid ? FIRESTORE_QUOTA : BROWSER_QUOTA}
              onBackup={handleBackup}
              onSaveBackup={saveBackupFile}
              onRestore={handleRestoreBackup}
              onAddTransactions={handleSave}
              signedInUid={cloud.auth.status === "ready" ? cloud.auth.uid : undefined}
              signedInAs={cloud.auth.status === "ready" ? cloud.auth.email : undefined}
              onSignOut={cloud.configured ? signOutHere : undefined}
              ledgerSource={cloud.uid ? ledgerSource : undefined}
              uploading={uploading}
              onUpload={cloud.uid ? () => void handleUpload() : undefined}
              onChange={(next) => {
                // The owner's details changed: which parts, never what they now say (the trail is a record, not a copy).
                const touched = ownerChanges(settings.owner ?? NO_OWNER, next.owner ?? NO_OWNER);
                if (touched.length > 0) record(settingsChanged(`Changed your details: ${touched.join(", ")}`));
                // An account renamed a moment ago: its debts and the plans paid from it follow it; a kind's plans follow the kind.
                const renames = pendingAccountRenames.current;
                pendingAccountRenames.current = [];
                const kinds = pendingItemRenames.current;
                pendingItemRenames.current = [];
                /*
                 * Everything else that changed, said in Activity: accounts,
                 * goals, categories, debts, the AI, the alerts (owner, 27
                 * October 2026: "//fix the activity it doesnt recognized
                 * edits happening in settings"). Plans and the owner's details
                 * have their own events.
                 */
                const changes = settingsChanges(settings, next, kinds);
                if (changes.length > 0) record({ ...settingsChanged(settingsChangesSummary(changes)), after: changes.map((c) => `${c.area}: ${c.line}`).join("\n") });
                // The renamed account keeps its old name, in this same save: a rename cut short is then finished from the bell.
                const withAccounts = renames.reduce<AppSettings>(
                  (s, [from, to]) => ({ ...s, accounts: rememberRename(s.accounts, from, to), credits: renameDebtAccount(s.credits, from, to), plans: renamePlans(s.plans ?? [], "wallet", from, to), allocations: renameAllocations(s.allocations, "wallet", from, to) }),
                  next,
                );
                /*
                 * A goal closed or removed: the plans saving in it no longer
                 * point at it, and are counted in safe to spend again, as a plan
                 * with no goal is.
                 */
                const gone = new Set(next.accounts.filter((a) => a.kind === "goal" && a.archived && settings.accounts.some((b) => b.id === a.id && !b.archived)).map((a) => a.id));
                const freed = (s: AppSettings): AppSettings =>
                  gone.size === 0 ? s : { ...s, plans: (s.plans ?? []).map((p) => (p.goalId && gone.has(p.goalId) ? { ...p, goalId: undefined, wallet: s.accounts.find((a) => a.id === p.goalId)?.name === p.wallet ? "" : p.wallet, setAside: true } : p)) };
                // A kind renamed: its plans and its allocations follow (docs/17-ALLOCATIONS.md, A7).
                setSettings(freed(kinds.reduce<AppSettings>((s, [from, to]) => ({ ...s, plans: renamePlans(s.plans ?? [], "item", from, to), allocations: renameAllocations(s.allocations, "kind", from, to) }), withAccounts)));
              }}
              onRenameAccount={(from, to) => handleRename("account", from, to)}
              onRenameItem={(from, to) => handleRename("item", from, to)}
              onRenameDebt={handleRenameDebt}
              onRecordDebt={(debt, effect, amount) => recordDebt(debt, effect, amount, "settings")}
              onSettleDebt={(debt) => settlementFor(debt) && settleAsked(debt)}
              onMoveKind={handleMoveKind}
              onMoveEntries={handleMoveEntries}
              onUndoKind={handleUndoKind}
              onExport={handleExport}
            />
          )}
          </ScreenBoundary>
          )}
          {/*
            A phone's AI tab, kept once opened (the owner, 2 December 2026:
            "the ai like if I close it or switch to another tab or something
            it is failing even in phone"). It was drawn only while the tab
            was open, so leaving it threw away the answer on its way. Now it
            is hidden instead, like the computer's floating chat, and the
            answer is there on return. Outside the screen boundary above,
            which starts every screen afresh.
          */}
          {ready && aiKept && (
            <ScreenBoundary key="kept-ai" where="AI assistant" onHome={() => go("dashboard")}>
              <div className="fms-aiscreen" hidden={screen !== "ai"}>
                <AskPanel
                  barSlot={barSlot}
                  sink={sink}
                  deleted={deleted}
                  debts={settings.credits}
                  lastSaved={lastSaved}
                  formDraft={formAway}
                  uid={cloud.uid ?? null}
                  settings={settings}
                  transactions={transactions}
                  budgets={budgets}
                  reference={reference}
                  asOf={asOf}
                  seed={askSeed}
                  ownerName={theOwner}
                />
              </div>
            </ScreenBoundary>
          )}
        </main>
      </div>

      {/*
        Phone navigation: Dashboard, Database, Add, Budget, and the assistant.

        Add sits raised and round, per style guide §3.8: it is the action this
        app exists for. The AI tab is there only while AI is on.
      */}
      <nav className="fms-bottomnav safe-b" aria-label="Screens">
        {(chatOn ? BAR_WITH_AI : BAR).map((id) => {
          const n = NAV.find((x) => x.id === id);
          const label = id === "ai" ? "AI" : (n?.label ?? "");
          const icon: IconName = id === "ai" ? "ai" : (n?.icon ?? "dashboard");
          const active = screen === id;

          if (id === "add") {
            return (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                aria-current={active ? "page" : undefined}
                aria-label="Add a transaction"
                className={`t-micro fms-bnitem fms-bnitem--add${active ? " fms-bnitem--on" : ""}`}
              >
                <span aria-hidden className="fms-bnadd">
                  <Icon name="add" size={26} />
                </span>
              </button>
            );
          }

          return (
            <button
              key={id}
              type="button"
              onClick={() => go(id)}
              aria-current={active ? "page" : undefined}
              className={`t-micro fms-bnitem${active ? " fms-bnitem--on" : ""}`}
            >
              <Icon name={icon} size={24} />
              <span className="fms-bnlabel">{label}</span>
            </button>
          );
        })}
      </nav>

      {compact && moreOpen && (
        <>
          <div className="fms-scrim" aria-hidden onClick={() => setMoreOpen(false)} />
          <div className="fms-sheet" role="dialog" aria-label="More screens">
            <div className="fms-sheethandle" aria-hidden />
            {NAV.filter((n) => !(chatOn ? BAR_WITH_AI : BAR).includes(n.id)).map((n) => (
              <button
                key={n.id}
                type="button"
                className="fms-sheetitem"
                aria-current={screen === n.id ? "page" : undefined}
                onClick={() => go(n.id)}
              >
                <Icon name={n.icon} size={20} />
                <span className="t-body">{n.label}</span>
                {n.id === "bin" && inBin.length > 0 && <span className="t-micro fms-navcount">{inBin.length}</span>}
              </button>
            ))}
          </div>
        </>
      )}

      {/*
        The assistant on a computer, on every screen but Add.

        A round button at the bottom right opens it. The Add screen keeps its
        chat beside the form instead, so the two are never on screen together
        writing to one conversation. Once opened it stays mounted while you move
        between screens, so an answer on its way is not lost by closing it.
      */}
      {!compact && chatOn && screen !== "add" && (
        <>
          {chatMounted && (
            <div className="fms-chatpop" role="dialog" aria-label="AI assistant" hidden={!chatOpen}>
              <button
                type="button"
                className="fms-chatpop-close"
                aria-label="Close the AI assistant"
                onClick={() => setChatOpen(false)}
              >
                <Icon name="close" size={20} />
              </button>
              {/* The assistant failing closes the assistant, not the app. */}
              <AppBoundary what="The AI assistant" onClose={() => setChatOpen(false)}>
                <AskPanel
                  sink={sink}
                  deleted={deleted}
                  debts={settings.credits}
                  lastSaved={lastSaved}
                  formDraft={formAway}
                  uid={cloud.uid ?? null}
                  settings={settings}
                  transactions={transactions}
                  budgets={budgets}
                  reference={reference}
                  asOf={asOf}
                  seed={askSeed}
                  ownerName={theOwner}
                />
              </AppBoundary>
            </div>
          )}
          <button
            type="button"
            className="fms-chatfab"
            aria-label={chatOpen ? "Close the AI assistant" : "Open the AI assistant"}
            aria-expanded={chatOpen}
            onClick={() => {
              setChatMounted(true);
              setChatOpen((open) => !open);
            }}
          >
            <Icon name={chatOpen ? "close" : "ai"} size={26} />
          </button>
        </>
      )}

      {/*
        Every notice that floats, in one stack under the top bar (§3.7,
        layout.css `.fms-notices`). None of them sits in the page, so the page
        never moves when one arrives or goes: the owner's "pop up" was the
        screen jumping down under them, 26 September 2026.
      */}
      <div className="fms-notices" aria-live="polite" hidden={bellOpen}>
        {cleaning && (
          <Notice
            status="info"
            title={`Saving: ${cleaning.done.toLocaleString()} of ${cleaning.total.toLocaleString()} rows written`}
          >
            Keep this page open until this note goes; the browser asks first if you try to close it. If it
            closes anyway, do the same again (the rename, or the restore with the same file): it carries on
            where it stopped.
          </Notice>
        )}
        {updateReady && !updateClosed && (
          <Notice
            status="info"
            title="A newer version of the app is ready"
            onDismiss={() => setUpdateClosed(true)}
            action={
              <Button size="sm" variant="primary" onClick={() => window.location.reload()}>
                Reload
              </Button>
            }
          >
            Reload to use it. A half-typed entry on the Add screen is kept.
          </Notice>
        )}
        {unsaved.length > 0 && (
          <Notice
            status="over"
            title={`${unsaved.length} ${unsaved.length === 1 ? "entry was" : "entries were"} not saved`}
            action={
              <>
                <Button size="sm" variant="primary" onClick={retryUnsaved}>
                  Try again
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    void confirmSettle({
                      title: unsaved.length === 1 ? "Discard the entry that was not saved?" : `Discard ${unsaved.length} entries that were not saved?`,
                      body: "They are only on this device, so they cannot be brought back. Try again saves them.".replace(/^They are/, unsaved.length === 1 ? "It is" : "They are").replace("they cannot", unsaved.length === 1 ? "it cannot" : "they cannot").replace("saves them", unsaved.length === 1 ? "saves it" : "saves them"),
                      confirmLabel: unsaved.length === 1 ? "Discard it" : "Discard them",
                      cancelLabel: unsaved.length === 1 ? "Keep it" : "Keep them",
                      tone: "danger",
                    }).then((ok) => {
                      if (ok) keepUnsaved([]);
                    })
                  }
                >
                  Discard {unsaved.length === 1 ? "it" : "them"}
                </Button>
              </>
            }
          >
            {refusalWords(writeError?.message ?? null, unsaved.length, unsaved)}
            <ul>
              {unsaved.slice(0, 3).map((t) => (
                <li key={t.id}>{unsavedLine(t)}</li>
              ))}
              {unsaved.length > 3 && <li>and {unsaved.length - 3} more</li>}
            </ul>
          </Notice>
        )}
        {unsaved.length === 0 && sync && syncKey !== problemClosed && (
          <Notice status={sync.level} title={sync.title} onDismiss={() => setProblemClosed(syncKey)}>
            {sync.detail}
          </Notice>
        )}
        {usageDialog}
        {settleDialog}
        {restoreDialog}
        {waitingFile && (
          <Notice
            status="info"
            title="Your file is ready"
            onDismiss={dropWaitingFile}
            action={
              <Button size="sm" variant="primary" onClick={saveWaitingFile}>
                Save the file
              </Button>
            }
          >
            <span className="t-caption">
              {waitingFile.name}. It took a moment to make, so the browser needs one more tap to save it.
            </span>
          </Notice>
        )}
        <div className="fms-toasts">
          {toasts.map((t) => (
            <Notice
              key={t.id}
              // A note is information, never an alarm: the calm colour, and long enough to read.
              status={t.note ? "info" : "ok"}
              title={t.text}
              timeout={t.note ? 14_000 : 6000}
              onDismiss={() => closeToast(t.id)}
              {...(t.detail ? { children: <span className="t-caption">{t.detail}</span> } : {})}
              action={
                t.action ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      t.action?.run();
                      closeToast(t.id);
                    }}
                  >
                    {t.action.label}
                  </Button>
                ) : undefined
              }
            />
          ))}
        </div>
      </div>
    </div>
    </EntryPeekProvider>
  );
}
