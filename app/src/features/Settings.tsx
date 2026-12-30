/**
 * Settings: docs/05-ACCOUNTS-AND-GOALS.md §3.
 *
 * Four fixed sections. The page itself never scrolls; only the panel under the
 * tabs does, so the tabs and the screen title stay put while you work.
 *
 * Everything here is editable and persisted. The one deliberate omission is a
 * field for an API key: see the AI section, and rule AI4.
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SettingsEdit } from "../domain/goAsk";

import {
  Alert,
  Button,
  CountChip,
  EmptyState,
  Money,
  ProgressBar,
  StatusPill,
} from "../components/primitives";
import { Icon } from "../components/Icon";
import { LoadingRows } from "../components/LoadingScreen";
import { AmountInput, DraftTextInput, Field, Select, Switch, TextInput } from "../components/forms";
import { useConfirm, type ConfirmRequest } from "../components/Confirm";
import {
  accountClosing,
  accountConnections,
  accountNameTaken,
  debtClosing,
  debtConnections,
  debtNameTaken,
  freeId,
  goalsOpenInside,
  renameDebt,
  type ConnectedTo,
  type Connection,
  formChangeSays,
} from "../domain/connected";
import { ConnectedBody, NameField } from "./Connected";
import { whenOf, type Plan } from "../domain/planner";
import { FREE_READS, FREE_WRITES, resetsAt, usageLevel } from "../data/usage";
import { useUsage } from "./useUsage";
import {
  goalProgress,
  KIND_HINT,
  KIND_LABEL,
  makeAccountId,
  validateAccount,
  type Account,
  type AccountKind,
} from "../domain/accounts";
import { walletBalance } from "../domain/balances";
import type { Alert as Finding } from "../domain/alerts";
import { describeClose, destinationWords, goalInterest, planGoalClose } from "../domain/goalClose";
import { closePlansNote, goalParentNote, moveTargets, planGoalMove, type PlansChoice } from "../domain/goalMove";
import { planStartClean, validateBackup, type Backup, type BackupFile, type BackupOutcome, type RestoreMode, type Validation } from "../domain/backup";
import { mergedWords, planMerge } from "../domain/mergeBackup";
import { formatBytes, measureStorage } from "../domain/storage";
import { ledgerMark, readyStanding, staleWords } from "../domain/backupReady";
import { expireReadyBackup, saveReadyBackup, startBackup, useBackupJob } from "../data/backupJob";
import { cleanSettings } from "../domain/settingsCleanup";
import { canSetOpening, ledgerStart, openingRows } from "../domain/opening";
import { recoverAccounts, recoverLists } from "../domain/recovery";
import { AiAnswerView } from "../components/AiAnswer";
import { modelsOnOffer, type ModelsOnOffer } from "../data/aiClient";
import { modelLabel } from "../domain/modelName";
import { Rich } from "../components/Rich";
import { useAi } from "./useAi";
import {
  clearConfig,
  parseConfig,
  readConfig,
  readOwnerUid,
  saveConfig,
  saveOwnerUid,
} from "../data/firebaseConfig";
import { makeDebtId, outstandingOf, owedTotals, positionsOf, type Debt, type DebtKind } from "../domain/debt";
import { BILL_CLOSES, BILL_DAY_CHOICES, BILL_DAYS_EXPLAINED, choiceOfDay, dayOfChoice, dueChoiceOf, dueChoices, dueOfChoice, dueWords, PAYMENT_DUE, sameDayNote } from "../domain/debtWords";
import { creditRoom } from "../domain/creditLimit";
import {
  DEBT_FORM_LABEL,
  debtExplanation,
  debtLabel,
  defaultsFor,
  headline,
  type DebtForm,
} from "../domain/debtForms";
import { daysBetween, formatMedium, today } from "../domain/dates";
import { checkOwner, NO_OWNER, normaliseOwner, OWNER_LIMITS, type OwnerDetails } from "../domain/owner";
import {
  AI_CONNECTED_PROVIDERS,
  AI_DEFAULT_MODEL,
  AI_PROVIDER_LABEL,
  AI_TONE_HINT,
  IMAGE_BOUNDS,
  imageLimits,
  providersSetUp,
  type AiProvider,
  type AiSettings,
  type AiTone,
  type AppSettings,
  type ThemePreference,
} from "../domain/settings";
import { formatAmount, formatMoney, withPesoSigns, type Centavos } from "../domain/money";
import { chatStore } from "../data/chatStore";
import { keepInMind } from "../domain/memory";
import { aiLogHealth, aiLogStore } from "../data/aiLogStore";
import { activityStore } from "../data/activityStore";
import { correctionsFrom, forgetLesson, FORGOTTEN, itemsKnown, type AiEvent } from "../domain/aiLog";
import type { ChatMessage } from "../domain/chat";
import { setPreference as setThemePreference } from "../theme";
import { canUndo, loadUndo, saveUndo, undoRecord, undoWords, type KindChange, type KindUndo, type UndoResult } from "../domain/kindUndo";
import { dropLimitKind, renameLimitKind } from "../domain/budgetView";
import { checkAdd, checkMoveTo, checkRename, entriesWord, impactLines, isRecurringList, kindImpact, KIND_LIST_WORD, moveEntriesWords, entryTargets as kindEntryTargets, entriesCategory, limitsAfterEntries, type EntryTarget, type EntriesMove, LIST_CATEGORY, LIST_TITLE, moveTargets as kindMoveTargets, moveToLists, moveWords, namesOn, onlyTargetWords, removeFromList, removeWords, renameInLists, rowsBetween, rowsNamed, unlistedKinds, type AddCheck, type KindImpact, type KindList, type MoveCategory, type MoveList, type MoveToCheck, type RenameCheck, type Unlisted } from "../domain/kindRename";
import type { Budgets, DebtEffect, ReferenceLists, SpendingType, Transaction } from "../domain/types";
import { billStatuses, STOPPED_AFTER_DAYS, type BillStatus } from "../domain/bills";
import { behalfFor } from "../domain/behalfFor";

type Tab =
  | "accounts"
  | "goals"
  | "credit"
  | "categories"
  | "alerts"
  | "ai"
  | "appearance"
  | "data";

/** `short` is the name on a phone, where all eight sit in a grid of four across. */
const TABS: { id: Tab; label: string; short: string }[] = [
  { id: "accounts", label: "Accounts", short: "Accounts" },
  { id: "goals", label: "Goals", short: "Goals" },
  { id: "credit", label: "Credit and loans", short: "Credit" },
  { id: "categories", label: "Categories", short: "Categories" },
  { id: "alerts", label: "Alerts", short: "Alerts" },
  { id: "ai", label: "AI", short: "AI" },
  { id: "appearance", label: "Appearance", short: "Theme" },
  { id: "data", label: "Data", short: "Data" },
];

const KINDS: AccountKind[] = ["spending", "reserve", "savings", "goal"];
const GROUPS: AccountKind[] = ["spending", "reserve", "savings"];

export function Settings({
  settings,
  transactions,
  reference,
  deleted,
  budgets,
  storeName,
  quota,
  onChange,
  onRenameAccount,
  onRenameItem,
  onRenameDebt,
  onRecordDebt,
  onSettleDebt,
  onMoveKind,
  onMoveEntries,
  onUndoKind,
  onExport,
  onBackup,
  onSaveBackup,
  onRestore,
  onAddTransactions,
  signedInUid,
  ledgerSource,
  uploading,
  onUpload,
  alerts,
  asOf,
  openTab,
  signedInAs,
  onSignOut,
}: {
  /** A tab to open on, from a link elsewhere: the database-use notice opens Data. */
  openTab?: { readonly tab: string; readonly at: number; readonly edit?: SettingsEdit | undefined } | undefined;
  settings: AppSettings;
  transactions: readonly Transaction[];
  /** Derived from settings in App, passed in so it is derived exactly once. */
  reference: ReferenceLists;
  deleted: readonly Transaction[];
  budgets: Readonly<Record<string, unknown>>;
  storeName: string;
  /** Bytes the store will hold before it starts refusing writes. */
  quota: number;
  onChange: (next: AppSettings) => void;
  onRenameAccount: (from: string, to: string) => void;
  onRenameItem: (from: string, to: string) => void;
  /** A debt line or a person renamed: the entries that carry the old name follow (App's `handleRenameDebt`). */
  onRenameDebt?: ((debt: Debt, to: string) => void) | undefined;
  /** A payment on a debt line, filled in on Add and never saved: what an archive waits for. */
  onRecordDebt?: ((debt: Debt, effect: DebtEffect, amount: Centavos | null) => void) | undefined;
  /** What is left on a line cleared in one step, asked first (App's `settleAsked`). */
  onSettleDebt?: ((debt: Debt) => void) | undefined;
  /** A kind moved between Bills, Subscriptions and Spending types: its rows follow (App's `handleMoveKind`). */
  onMoveKind?: ((name: string, from: MoveCategory, to: MoveCategory) => void) | undefined;
  /** A kind's entries moved into another kind, on any list (App's `handleMoveEntries`). */
  onMoveEntries?: ((move: EntriesMove) => void) | undefined;
  /** The last category change put back (App's `handleUndoKind`). */
  onUndoKind?: ((undo: KindUndo) => UndoResult) | undefined;
  onExport: () => void;
  onBackup: () => Promise<BackupOutcome>;
  onSaveBackup: (file: BackupFile) => "saved" | "waiting" | void;
  onRestore: (backup: Backup, mode: RestoreMode | "clean") => void;
  /** Closing a goal writes real rows, so Settings needs a way to add them. */
  onAddTransactions: (rows: Transaction[]) => void;
  /** Who is signed in right now, if anyone. Shown so setup can be finished. */
  signedInUid?: string | undefined;
  /** Whether the rows on screen came from Firestore or are still the seed. */
  ledgerSource?: "seed" | "live" | undefined;
  uploading?: boolean | undefined;
  onUpload?: (() => void) | undefined;
  /** What the app has found, for the panel beside the settings. */
  alerts?: readonly Finding[] | undefined;
  /** Today, as every other screen reads it. */
  asOf?: string | undefined;
  /** Who is signed in, by e-mail, for the Sign out line. */
  signedInAs?: string | undefined;
  /** Signing out of this device; none when there is no sign-in (a local copy). */
  onSignOut?: (() => Promise<void>) | undefined;
}) {
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => t.id === openTab?.tab) ? (openTab?.tab as Tab) : "accounts"));
  useEffect(() => {
    if (openTab && TABS.some((t) => t.id === openTab.tab)) setTab(openTab.tab as Tab);
  }, [openTab]);
  const tabStrip = useRef<HTMLDivElement>(null);

  /**
   * The chosen tab stays in view.
   *
   * On a phone the eight tabs are one line that scrolls, and on the AI tab
   * the strip still showed Accounts to Categories: no tab looked chosen, and
   * the card under the strip seemed to belong to none of them. The strip
   * scrolls, never the page.
   */
  useEffect(() => {
    const strip = tabStrip.current;
    const on = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!strip || !on || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({ left: Math.max(0, on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2) });
  }, [tab]);
  const patch = (part: Partial<AppSettings>): void => onChange({ ...settings, ...part });

  const goals = useMemo(
    () => settings.accounts.filter((a) => a.kind === "goal"),
    [settings.accounts],
  );

  /** What a rename or an archive reaches, for the question before it (`domain/connected.ts`). */
  const connected = useMemo<ConnectedTo>(
    () => ({
      live: transactions,
      binned: deleted,
      accounts: settings.accounts,
      credits: settings.credits,
      plans: settings.plans ?? [],
      allocations: settings.allocations ?? [],
      asOf: asOf ?? today(),
    }),
    [transactions, deleted, settings.accounts, settings.credits, settings.plans, settings.allocations, asOf],
  );

  const counts: Record<Tab, number> = {
    accounts: settings.accounts.filter((a) => a.kind !== "goal" && !a.archived).length,
    goals: goals.filter((g) => !g.archived).length,
    credit: settings.credits.filter((c) => !c.archived).length,
    categories:
      settings.bills.length +
      settings.subscriptions.length +
      settings.revenueCategories.length +
      settings.spendingTypes.length,
    alerts: 0,
    ai: 0,
    appearance: 0,
    data: 0,
  };

  return (
    <SettingsFocus.Provider value={openTab?.edit}>
    <div className="fms-settings">
      <div ref={tabStrip} className="fms-tabs" role="tablist" aria-label="Settings sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`fms-tab ${tab === t.id ? "t-body-strong" : "t-body"}`}
            aria-label={t.label}
          >
            <span className="fms-tab-long">{t.label}</span>
            <span className="fms-tab-short" aria-hidden>
              {t.short}
            </span>
            {counts[t.id] > 0 && (
              <span className="t-micro fms-tab-count" style={{ marginLeft: 6, opacity: 0.75 }}>
                {counts[t.id]}
              </span>
            )}
            {/* Whether AI is on, readable without opening the tab. */}
            {t.id === "ai" && !settings.ai.enabled && (
              <span className="t-micro" style={{ marginLeft: 6, opacity: 0.75 }}>
                off
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="fms-panel-scroll">
       <div className="fms-settings-inner">
        {tab === "accounts" && (
          <AccountsSection
            accounts={settings.accounts}
            settings={settings}
            connected={connected}
            transactions={transactions}
            onChange={(accounts) => patch({ accounts })}
            onRename={onRenameAccount}
            onAddTransactions={onAddTransactions}
          />
        )}

        {tab === "goals" && (
          <GoalsSection
            goals={goals}
            settings={settings}
            connected={connected}
            onRename={onRenameAccount}
            plans={settings.plans ?? []}
            accounts={settings.accounts}
            transactions={transactions}
            onChange={(accounts) => patch({ accounts })}
            onPlans={(plans) => patch({ plans })}
            onAddTransactions={onAddTransactions}
          />
        )}

        {tab === "credit" && (
          <CreditLines
            credits={settings.credits}
            accounts={settings.accounts}
            settings={settings}
            connected={connected}
            transactions={transactions}
            onChange={(credits) => patch({ credits })}
            onRename={onRenameDebt}
            onRecord={onRecordDebt}
            onSettle={onSettleDebt}
          />
        )}

        {tab === "categories" && (
          <CategoriesSection
            settings={settings}
            asOf={asOf}
            transactions={transactions}
            deleted={deleted}
            budgets={budgets as Budgets}
            patch={patch}
            onRenameItem={onRenameItem}
            onMoveKind={onMoveKind}
            onMoveEntries={onMoveEntries}
            onUndoKind={onUndoKind}
          />
        )}

        {tab === "alerts" && <AlertsSection settings={settings} patch={patch} />}

        {tab === "ai" && (
          <AiSection
            settings={settings}
            patch={patch}
            transactions={transactions}
            budgets={budgets as Budgets}
            reference={reference}
            signedInUid={signedInUid ?? null}
          />
        )}

        {tab === "appearance" && <AppearanceSection settings={settings} patch={patch} />}

        {/*
          You, first in Data: the Google account signed in with and Sign out
          (the owner, 6 October 2026: Sign out in Data only, first, where it
          is seen), then the owner's own details (27 October 2026).
        */}
        {tab === "data" && (
          <OwnerSection
            settings={settings}
            patch={patch}
            signedInAs={signedInAs ?? ""}
            signOut={onSignOut ? <SignOutRow who={signedInAs ?? ""} onSignOut={onSignOut} /> : null}
          />
        )}
        {tab === "data" && (
          <DataSection
            transactions={transactions}
            deleted={deleted}
            budgets={budgets}
            settings={settings}
            storeName={storeName}
            quota={quota}
            onExport={onExport}
            onBackup={onBackup}
            onSaveBackup={onSaveBackup}
            onRestore={onRestore}
            onChangeSettings={onChange}
            signedInUid={signedInUid}
            ledgerSource={ledgerSource}
            uploading={uploading}
            onUpload={onUpload}
          />
        )}
       </div>
      </div>

      <SettingsRail
        tab={tab}
        settings={settings}
        transactions={transactions}
        deleted={deleted}
        alerts={alerts ?? []}
        asOf={asOf}
      />
    </div>
    </SettingsFocus.Provider>
  );
}

/**
 * You: who the ledger belongs to.
 *
 * The owner, 27 October 2026: "IN DATA lets add a section to add owners
 * information address gmail use etc change gmail etc / also make sure it sync
 * to the whole system and even ai knows me". Saved with the settings, so it
 * is on every device and in a backup (`domain/owner.ts`). The name goes on
 * statements and the activity PDF; the assistant is told the name, what to
 * call them and what they wrote about themselves, and their e-mail, phone
 * and address only with the switch on.
 *
 * The Google account is shown, not edited: the database lets in only that
 * account, so "change gmail" is done at Google, and a different account
 * would open nothing here.
 */
function OwnerSection({
  settings,
  patch,
  signedInAs,
  signOut,
}: {
  settings: AppSettings;
  patch: (part: Partial<AppSettings>) => void;
  signedInAs: string;
  signOut: React.ReactNode;
}) {
  const saved = settings.owner ?? NO_OWNER;
  const [draft, setDraft] = useState<OwnerDetails>(saved);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState("");
  /*
   * Saved details are shown, not left open to typing: Edit opens them
   * (owner, 27 October 2026: "lock this when its allready added then add
   * edit"). Nothing saved yet, the form is open. Null follows that; a tap
   * on Edit or a save decides it.
   */
  const hasSaved = Boolean(saved.name || saved.callMe || saved.email || saved.phone || saved.address || saved.about);
  const [editingChoice, setEditingChoice] = useState<boolean | null>(null);
  const editing = editingChoice ?? !hasSaved;
  const { confirm, dialog: confirmDialog } = useConfirm();
  const clean = normaliseOwner(draft);
  const dirty = JSON.stringify(clean) !== JSON.stringify(saved);
  // A change saved on another device arrives here while nothing is being typed.
  const savedKey = JSON.stringify(saved);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setDraft(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const problems = checkOwner(clean);
  const set =
    <K extends keyof OwnerDetails>(key: K) =>
    (value: OwnerDetails[K]): void => {
      typing.current = true;
      setDraft((d) => ({ ...d, [key]: value }));
      setDone("");
    };
  const save = (): void => {
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    patch({ owner: clean });
    typing.current = false;
    setTried(false);
    setEditingChoice(false);
    setDone("Saved. Statements, the activity PDF and the assistant use it from now on, on every device you sign in on.");
  };
  const stopEditing = async (): Promise<void> => {
    if (dirty && !(await confirm({ title: "Stop editing without saving?", body: "What you changed is not saved. Your details stay as they were.", confirmLabel: "Stop editing", cancelLabel: "Keep editing" }))) return;
    typing.current = false;
    setDraft(saved);
    setTried(false);
    setEditingChoice(false);
  };
  const fact = (label: string, value: string, long = false): React.ReactNode => (
    <div className={long ? "fms-rowfacts-long" : undefined}>
      <dt>{label}</dt>
      <dd className={value ? undefined : "fms-ownerfacts-none"}>{value || "Not given"}</dd>
    </div>
  );
  const err = (k: keyof OwnerDetails): string | undefined => (tried || clean[k] !== saved[k] ? problems[k] : undefined);

  return (
    <Group title="You" hint="Your details. Saved with your settings on every device and in backups.">
      {signOut}
      {signedInAs && (
        <p className="t-caption fms-ownernote">
          Only this Google account opens your ledger: the database is locked to it. Its address is changed in your Google account, not here, and signing in with another Google account opens nothing. For an e-mail to be reached at, use Contact e-mail below.
        </p>
      )}
      {confirmDialog}
      {!editing ? (
        <div className="fms-ownerform">
          <dl className="t-body fms-rowfacts fms-ownerfacts">
            {fact("Your name", saved.name)}
            {fact("What to call you", saved.callMe)}
            {fact("Contact e-mail", saved.email)}
            {fact("Phone", saved.phone)}
            {fact("Address", saved.address)}
            {fact("About you", saved.about, true)}
            {fact("Contact details to the assistant", saved.shareContact ? "Shared" : "Not shared")}
          </dl>
          <div className="fms-ownerform-actions">
            {done && (
              <p className="t-caption" role="status" style={{ margin: 0, color: "var(--ink-2)" }}>
                {done}
              </p>
            )}
            <Button
              onClick={() => {
                setDraft(saved);
                setDone("");
                setEditingChoice(true);
              }}
            >
              Edit
            </Button>
          </div>
        </div>
      ) : (
        <div className="fms-ownerform">
          <div className="fms-ownerform-pair">
            <Field label="Your name" htmlFor="owner-name" help="Shown as Issued to on statements and the activity PDF." error={err("name")}>
              <TextInput id="owner-name" value={draft.name} onChange={set("name")} maxLength={OWNER_LIMITS.name} autoComplete="name" placeholder="As it should read on a statement" />
            </Field>
            <Field label="What to call you" optional htmlFor="owner-call" help="What the assistant calls you.">
              <TextInput id="owner-call" value={draft.callMe} onChange={set("callMe")} maxLength={OWNER_LIMITS.callMe} autoComplete="nickname" placeholder="A first name or a nickname" />
            </Field>
          </div>
          <div className="fms-ownerform-pair">
            <Field label="Contact e-mail" optional htmlFor="owner-email" error={err("email")}>
              <TextInput id="owner-email" type="email" inputMode="email" autoComplete="email" value={draft.email} onChange={set("email")} maxLength={OWNER_LIMITS.email} placeholder="name@gmail.com" invalid={Boolean(err("email"))} />
              {signedInAs && !draft.email && (
                <button type="button" className="t-caption fms-linkbtn" onClick={() => set("email")(signedInAs)}>
                  Use {signedInAs}
                </button>
              )}
            </Field>
            <Field label="Phone" optional htmlFor="owner-phone" error={err("phone")}>
              <TextInput id="owner-phone" type="tel" inputMode="tel" autoComplete="tel" value={draft.phone} onChange={set("phone")} maxLength={OWNER_LIMITS.phone} placeholder="0917 123 4567" invalid={Boolean(err("phone"))} />
            </Field>
          </div>
          <Field label="Address" optional htmlFor="owner-address">
            <TextInput id="owner-address" value={draft.address} onChange={set("address")} maxLength={OWNER_LIMITS.address} autoComplete="street-address" placeholder="Street, barangay, city" />
          </Field>
          <Field label="About you" optional htmlFor="owner-about" help="A few words the assistant keeps in mind with every question: what you do, when money comes in, what you are saving for.">
            <textarea
              id="owner-about"
              value={draft.about}
              onChange={(e) => set("about")(e.target.value)}
              maxLength={OWNER_LIMITS.about}
              rows={3}
              placeholder="A student, allowance every 15th and 30th, saving for a laptop"
              className="t-body fms-input fms-ownerabout"
            />
          </Field>
          <div className="fms-planform-switch">
            <span className="fms-planform-switchtext">
              <span className="t-body">Let the assistant see my e-mail, phone and address</span>
              <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                {draft.shareContact
                  ? "On: they go with each question to the AI provider you picked, so it can use them when you ask."
                  : "Off: the assistant gets your name and what you wrote about yourself, never how to reach you."}
              </span>
            </span>
            <Switch checked={draft.shareContact} onChange={set("shareContact")} label="Let the assistant see my e-mail, phone and address" />
          </div>
          <div className="fms-ownerform-actions">
            {done && (
              <p className="t-caption" role="status" style={{ margin: 0, color: "var(--ink-2)" }}>
                {done}
              </p>
            )}
            {hasSaved && <Button onClick={() => void stopEditing()}>Stop editing</Button>}
            <Button variant="primary" disabled={!dirty} onClick={save}>
              {hasSaved ? "Save changes" : "Save my details"}
            </Button>
          </div>
        </div>
      )}
    </Group>
  );
}

/**
 * Signing out of this device, at the top of Settings, Data.
 *
 * The owner, 6 October 2026: "in setting add log out". Asked first, since it
 * takes the ledger off the screen; nothing in the database changes, and
 * Continue with Google brings it back.
 */
function SignOutRow({ who, onSignOut }: { who: string; onSignOut: () => Promise<void> }) {
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const out = async (): Promise<void> => {
    const ok = await confirm({
      title: "Sign out of this device?",
      body: "Your ledger stays in the database, untouched. It is off this screen until you sign in again with Google.",
      confirmLabel: "Sign out",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await onSignOut();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fms-signout">
      {dialog}
      <span className="t-caption" style={{ color: "var(--ink-3)" }}>
        {who ? `Signed in as ${who}` : "Signed in"}
      </span>
      <Button variant="secondary" loading={busy} onClick={() => void out()}>
        Sign out
      </Button>
    </div>
  );
}

/**
 * The side of Settings, which stood empty.
 *
 * The owner asked for the space to the right of the settings to be used. The
 * settings stay one column: a two-column layout was tried and rejected (see
 * "One column, always" in layout.css). This panel only reads out what the open
 * tab is about, with the figures behind it and anything worth a look, so a
 * change is made knowing what it touches. A wide screen only.
 */
function SettingsRail({
  tab,
  settings,
  transactions,
  deleted,
  alerts,
  asOf,
}: {
  tab: Tab;
  settings: AppSettings;
  transactions: readonly Transaction[];
  deleted: readonly Transaction[];
  alerts: readonly Finding[];
  asOf?: string | undefined;
}) {
  const on = asOf ?? today();
  const active = settings.accounts.filter((a) => !a.archived && a.kind !== "goal");
  /** A name once, however many rows list it: a balance belongs to the name. */
  const namesOf = (list: readonly Account[]): string[] => [...new Set(list.map((a) => a.name.trim()))];
  const lines: { label: string; value?: Centavos | undefined; text?: string | undefined; tone?: string | undefined }[] = [];

  if (tab === "accounts") {
    let all = 0;
    for (const group of GROUPS) {
      const names = namesOf(active.filter((a) => a.kind === group));
      const sum = names.reduce((s, n) => s + walletBalance(transactions, n), 0);
      all += sum;
      lines.push({ label: `${KIND_LABEL[group]}, ${names.length} ${names.length === 1 ? "account" : "accounts"}`, value: sum });
    }
    lines.push({ label: "In these accounts", value: all });
    const holding = settings.accounts.filter(
      (a) => a.archived && a.kind !== "goal" && walletBalance(transactions, a.name) !== 0,
    );
    if (holding.length > 0) {
      lines.push({ label: "Inactive, still holding money", text: holding.map((a) => a.name).join(", "), tone: "var(--warn)" });
    }
  }

  if (tab === "goals") {
    const progress = settings.accounts
      .filter((a) => a.kind === "goal" && !a.archived)
      .map((g) => goalProgress(g, transactions, on));
    lines.push({ label: "Open goals", text: String(progress.length) });
    if (progress.length > 0) {
      lines.push({ label: "Put aside", value: progress.reduce((s, p) => s + p.saved, 0) });
      lines.push({ label: "Aiming for", value: progress.reduce((s, p) => s + p.target, 0) });
      const behind = progress.filter((p) => !p.onTrack && p.remaining > 0);
      if (behind.length > 0) {
        lines.push({ label: "Behind", text: behind.map((p) => p.account.name).join(", "), tone: "var(--warn)" });
      }
    }
  }

  if (tab === "credit") {
    // The totals by the one definition every screen reads (`owedTotals`): archived lines count, none below zero.
    const totals = owedTotals(positionsOf(settings.credits, transactions, today()));
    const owedToYou = totals.owedToYou + totals.advancedForOthers;
    for (const c of settings.credits.filter((x) => !x.archived)) {
      const amount = Math.max(0, outstandingOf(transactions, c.id));
      if (amount > 0) lines.push({ label: c.kind === "payable" ? c.name : `${c.name}, owed to you`, value: amount });
      // A line whose lender sets a limit: what is left under it (creditLimit.ts).
      const room = creditRoom(c, transactions, today());
      if (room) {
        lines.push({
          label: `${c.name}, left to borrow`,
          value: room.available,
          tone: room.state === "ok" ? undefined : room.state === "over" ? "var(--over)" : "var(--warn)",
        });
      }
    }
    lines.push({ label: "You owe in all", value: totals.youOwe, tone: totals.youOwe > 0 ? "var(--flow-debt-text)" : undefined });
    if (totals.heldForOthers > 0) lines.push({ label: "Held for others", value: totals.heldForOthers });
    if (owedToYou > 0) lines.push({ label: "Owed to you in all", value: owedToYou });
  }

  if (tab === "categories") {
    lines.push(
      { label: "Bills", text: String(settings.bills.length) },
      { label: "Subscriptions", text: String(settings.subscriptions.length) },
      { label: "Kinds of income", text: String(settings.revenueCategories.length) },
      { label: "Kinds of spending", text: String(settings.spendingTypes.length) },
    );
  }

  if (tab === "alerts") {
    const threshold = settings.lowBalanceThreshold;
    lines.push(threshold > 0 ? { label: "Low balance warning", value: threshold } : { label: "Low balance warning", text: "Off" });
    if (threshold > 0) {
      const low = namesOf(active.filter((a) => a.kind === "spending")).filter((n) => walletBalance(transactions, n) < threshold);
      lines.push({
        label: "Below it today",
        text: low.length === 0 ? "None" : low.join(", "),
        tone: low.length > 0 ? "var(--warn)" : undefined,
      });
    }
  }

  if (tab === "ai") {
    const features = Object.values(settings.ai.features);
    lines.push({ label: "AI", text: settings.ai.enabled ? "On" : "Off" });
    if (settings.ai.enabled) {
      lines.push({ label: "Used on", text: `${features.filter((f) => f !== false).length} of ${features.length} surfaces` });
    }
  }

  if (tab === "appearance") {
    lines.push({ label: "Applies to", text: "This device only" });
  }

  if (tab === "data") {
    const dates = transactions.map((t) => t.date).sort();
    lines.push(
      { label: "Entries", text: transactions.length.toLocaleString() },
      { label: "In the bin", text: deleted.length.toLocaleString() },
    );
    const first = dates[0];
    const last = dates[dates.length - 1];
    if (first && last) lines.push({ label: "From", text: formatMedium(first) }, { label: "To", text: formatMedium(last) });
  }

  /** The findings that belong to the open tab. */
  const AREAS: Partial<Record<Tab, readonly Finding["area"][]>> = {
    accounts: ["settings", "wallet"],
    goals: ["goals"],
    credit: ["debt"],
    categories: ["bills"],
    alerts: ["wallet", "budget"],
    data: ["review"],
  };
  const areas = AREAS[tab];
  const findings = areas ? alerts.filter((a) => areas.includes(a.area)).slice(0, 6) : [];

  return (
    <aside className="fms-setrail" aria-label="About this section">
      <section className="fms-card fms-setrail-card">
        <div className="t-label" style={{ color: "var(--ink-2)" }}>
          At a glance
        </div>
        <dl className="fms-setrail-lines">
          {lines.map((l, i) => (
            <div key={`${l.label}-${i}`} className="fms-setrail-line">
              <dt className="t-caption">{l.label}</dt>
              <dd className="t-caption" style={l.tone ? { color: l.tone } : undefined}>
                {l.value !== undefined ? <Money value={l.value} size="s" tone={l.tone} /> : l.text}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {areas && (
        <section className="fms-card fms-setrail-card">
          <div className="t-label" style={{ color: "var(--ink-2)" }}>
            Worth checking
          </div>
          {findings.length === 0 ? (
            <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
              Nothing needs attention.
            </p>
          ) : (
            <ul className="fms-setrail-findings">
              {findings.map((f) => (
                <li key={f.id}>
                  <span
                    className="t-body-strong"
                    style={{ color: f.level === "over" ? "var(--over)" : f.level === "warn" ? "var(--warn)" : "var(--ink)" }}
                  >
                    {f.title}
                  </span>
                  <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                    {f.detail}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </aside>
  );
}

// ── Shared bits ────────────────────────────────────────────────────────────

function Group({
  title,
  hint,
  action,
  wide,
  children,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
  /** Give the section the whole row: for tables wider than two columns. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`fms-card fms-setgroup${wide ? " fms-card--wide" : ""}`}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "var(--space-3)" }}>
        <div>
          <div className="t-display-m">{title}</div>
          {hint && (
            <p className="t-caption" style={{ margin: "2px 0 0", color: "var(--ink-3)" }}>{hint}</p>
          )}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

// ── Database use today ────────────────────────────────────────────────────

/**
 * How much of Firestore's free day this device has used.
 *
 * The owner, 28 September 2026, from the Firebase console, at 48,000 of the
 * 50,000 reads a free project gets a day: "in settings under data add a pop
 * up when firestore limit is reached also a notification too". The popup
 * and the notification are raised in App.tsx; this is where the figures
 * live. Counted on this device (`data/usage.ts`), so the phone and the
 * computer each say what they used; only a refusal from Firestore is the
 * whole project's.
 */
function DatabaseUse() {
  const usage = useUsage();
  const level = usageLevel(usage);
  const bar = (used: number, of: number, label: string) => (
    <div className="fms-usage-row">
      <div className="fms-usage-head">
        <span className="t-body">{label}</span>
        <span className="t-num-s" style={{ color: "var(--ink-2)" }}>
          {used.toLocaleString()} <span style={{ color: "var(--ink-3)" }}>of {of.toLocaleString()}</span>
        </span>
      </div>
      <ProgressBar value={Math.min(used, of)} max={of} tone={used >= of * 0.8 ? "var(--warn)" : "var(--brand-600)"} label={`${label} used today`} />
    </div>
  );
  return (
    <Group title="Database use today" hint={`Firestore's free allowance, which starts again at ${resetsAt()} your time`} wide>
      {level === "over" && (
        <Alert status="over" title={`Firestore refused ${usage.exhaustedWhat ?? "a request"} for being over today's free limit`}>
          Entries made now stay on this device and are saved when the allowance starts again at {resetsAt()}. Nothing is lost.
          To stop it happening, keep one tab of the app open instead of reopening it, or move the project to the Blaze plan in the
          Firebase console, which bills only past the free amounts.
        </Alert>
      )}
      <div className="fms-usage">
        {bar(usage.reads, FREE_READS, "Reads on this device")}
        {bar(usage.writes, FREE_WRITES, "Writes on this device")}
      </div>
      <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
        Counted the way Firestore bills it: documents read from the server, not from this device's copy. Each device counts
        its own, so the project's total is the sum of all of them; the Firebase console shows it under Firestore, Usage.
        Opening the app reads only what changed since this device last loaded the ledger, and the whole ledger once a week.
      </p>
    </Group>
  );
}

// ── Accounts ───────────────────────────────────────────────────────────────

function AccountsSection({
  accounts,
  settings,
  connected,
  transactions,
  onChange,
  onRename,
  onAddTransactions,
}: {
  accounts: readonly Account[];
  settings: AppSettings;
  /** What names an account: listed before it is renamed or closed. */
  connected: ConnectedTo;
  transactions: readonly Transaction[];
  onChange: (accounts: Account[]) => void;
  onRename: (from: string, to: string) => void;
  onAddTransactions: (rows: Transaction[]) => void;
}) {
  const [adding, setAdding] = useState("");
  const [kind, setKind] = useState<AccountKind>("spending");
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  /**
   * Archived goals live on the Goals tab, not here.
   *
   * A goal is a label over its parent account, so listing "Maya Bank (Drone)"
   * beside Maya Bank itself reads as two accounts when it is one.
   */
  const inactive = accounts.filter((a) => a.archived && a.kind !== "goal");

  const add = (): void => {
    const name = adding.trim();
    // An id of its own: an account renamed keeps the id it was made with.
    const account: Account = { id: freeId(makeAccountId(name), accounts), name, kind, archived: false };
    const problem = accountNameTaken(name, null, settings) ?? validateAccount(account, accounts, transactions)[0]?.message;
    if (problem) {
      setError(problem);
      return;
    }
    onChange([...accounts, account]);
    setAdding("");
    setError(null);
  };

  return (
    <>
      {dialog}

      <Group
        title="Accounts"
        hint="Every place your money sits, grouped by what it is for"
        action={<CountChip>{accounts.filter((a) => a.kind !== "goal" && !a.archived).length}</CountChip>}
      >
        <table className="fms-table fms-acctable">
          <thead>
            <tr>
              <th>Account</th>
              <th className="fms-th-right fms-shrink">Balance</th>
              <th style={{ width: 150 }}>Type</th>
              <th className="fms-shrink" />
            </tr>
          </thead>
          <tbody>
            {GROUPS.flatMap((group) => {
              const rows = accounts.filter((a) => a.kind === group && !a.archived);
              return [
                <tr key={`h-${group}`} className="fms-grouphead">
                  <th colSpan={4} className="t-label">
                    <span className="fms-groupname">
                      <span className="t-body-strong">{KIND_LABEL[group]}</span>
                      <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                        {KIND_HINT[group]}
                      </span>
                    </span>
                  </th>
                </tr>,
                ...(rows.length === 0
                  ? [
                      <tr key={`e-${group}`}>
                        <td colSpan={4} className="t-caption" style={{ color: "var(--ink-3)" }}>
                          Nothing here yet.
                        </td>
                      </tr>,
                    ]
                  : rows.map((a) => (
                      /*
                       * By the row, not by its id. Two accounts with one name share one
                       * id (`makeAccountId`), so a rename or a type change on one row
                       * changed both, and the list drew them under one key.
                       */
                      <AccountRow
                        key={`${a.id}-${accounts.indexOf(a)}`}
                        account={a}
                        accounts={accounts}
                        settings={settings}
                        connected={connected}
                        transactions={transactions}
                        confirm={confirm}
                        onUpdate={(part) => onChange(accounts.map((x) => (x === a ? { ...x, ...part } : x)))}
                        onRemoveCopy={() => onChange(accounts.filter((x) => x !== a))}
                        onRename={onRename}
                        onAddTransactions={onAddTransactions}
                      />
                    ))),
              ];
            })}
          </tbody>
        </table>

        <div className="fms-addrow">
          <span className="fms-grow">
            <TextInput
              value={adding}
              onChange={(v) => { setAdding(v); setError(null); }}
              placeholder="Name, exactly as you'll use it"
            />
          </span>
          <span style={{ width: 150 }}>
            <Select
              value={KIND_LABEL[kind]}
              onChange={(label) => {
                const found = KINDS.find((k) => KIND_LABEL[k] === label);
                if (found) setKind(found);
              }}
              options={GROUPS.map((k) => KIND_LABEL[k])}
            />
          </span>
          <Button variant="primary" onClick={add} disabled={!adding.trim()}>Add account</Button>
        </div>
        {error && (
          <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--over)" }}>{error}</p>
        )}
      </Group>

      {inactive.length > 0 && (
        <Group
          title="Inactive"
          hint="Hidden from lists when adding entries. Still counted in history and net worth."
          action={<CountChip>{inactive.length}</CountChip>}
        >
          <table className="fms-table">
            <thead>
              <tr>
                <th>Account</th>
                <th className="fms-th-right fms-shrink">Balance</th>
                <th className="fms-shrink" />
              </tr>
            </thead>
            <tbody>
              {inactive.map((a) => (
                <tr key={a.id}>
                  <td className="fms-cell-flex">
                    <span className="t-body fms-truncate" style={{ color: "var(--ink-3)" }} title={a.name}>
                      {a.name}
                    </span>
                    <span className="t-micro" style={{ color: "var(--ink-3)" }}>{KIND_LABEL[a.kind]}</span>
                  </td>
                  <td className="fms-td-right">
                    <Money value={walletBalance(transactions, a.name)} size="s" tone="var(--ink-3)" />
                  </td>
                  <td>
                    <span className="fms-rowactions">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          /**
                           * Not beside an active account of the same name.
                           *
                           * Reactivating was the one way in with no name check, and a
                           * second "Cash" in Spending is two rows over one balance: each
                           * shows all of it, and neither can be deactivated, because
                           * each "still holds money".
                           */
                          const twin = accounts.find(
                            (x) => x !== a && !x.archived && x.name.trim().toLowerCase() === a.name.trim().toLowerCase(),
                          );
                          if (twin) {
                            setError(`${twin.name} is already active, so reactivating this would list the same account twice.`);
                            return;
                          }
                          const ok = await confirm({
                            title: `Reactivate ${a.name}?`,
                            body: "It comes back in every wallet picker. Its history and balance are unchanged.",
                            confirmLabel: "Reactivate",
                          });
                          if (ok) onChange(accounts.map((x) => (x === a ? { ...x, archived: false } : x)));
                        }}
                      >
                        Reactivate
                      </Button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Group>
      )}
    </>
  );
}

/** The question before a rename: every figure stays, and what takes the new name. */
const renameWords = (rows: readonly Connection[]): React.ReactNode => (
  <ConnectedBody
    words={rows.length > 0 ? "Amounts, dates and balances stay as they are. These take the new name:" : "Nothing uses it yet, so only the name changes."}
    rows={rows}
  />
);

function AccountRow({
  account,
  accounts,
  settings,
  connected,
  transactions,
  confirm,
  onUpdate,
  onRemoveCopy,
  onRename,
  onAddTransactions,
}: {
  account: Account;
  accounts: readonly Account[];
  settings: AppSettings;
  connected: ConnectedTo;
  transactions: readonly Transaction[];
  confirm: (req: ConfirmRequest) => Promise<boolean>;
  onUpdate: (part: Partial<Account>) => void;
  /** Takes this row off the list when another row already has its exact name. */
  onRemoveCopy: () => void;
  onRename: (from: string, to: string) => void;
  onAddTransactions: (rows: Transaction[]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.name);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [startAmount, setStartAmount] = useState<Centavos | null>(null);
  // Opened from the chat on this account (`SettingsFocus`): the first row of the name.
  const focus = useContext(SettingsFocus);
  useEffect(() => {
    if (!focus || focus.what !== "account" || focus.name !== account.name || accounts.find((a) => a.name === account.name) !== account) return;
    if (focus.act === "rename") {
      setName(focus.to || account.name);
      setBlocked(null);
      setEditing(true);
    }
    showRow(account.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  /**
   * Dated before everything else, so it is the position you started from.
   *
   * Putting it on today would make the balance right and the history wrong:
   * every report before today would show the account empty, and the day you
   * set it up would look like the day the money appeared.
   */
  const commitOpening = async (): Promise<void> => {
    if (startAmount === null || startAmount === 0) return;

    const check = canSetOpening(account.name, transactions);
    if (!check.ok) {
      setBlocked(check.reason ?? "That cannot be set now.");
      setOpening(false);
      return;
    }

    const ok = await confirm({
      title: `Start ${account.name} at ₱${formatAmount(startAmount)}?`,
      body: `This records what the account already held before your first entry. It is not income, so it never appears in a revenue figure, and it can only be set once: from here on the balance moves only when you add a transaction.`,
      confirmLabel: "Set starting balance",
    });
    if (!ok) return;

    /**
     * Dated with the ledger's first entry, not the day before it.
     *
     * The day before sounds more correct and is worse in every way that
     * shows. On a ledger starting 1 January it lands on 31 December of the
     * previous year, which puts the money outside the year every report
     * filters by, so a PHP 5,000.00 starting balance counted towards
     * nothing, and left it the last of 442 rows sorted newest first, nine
     * pages down. It looked like it had not saved at all.
     *
     * Sharing the first day is also simply true: this is what the account
     * held when the record begins, and the record begins that day.
     */
    // The same definition the repair uses, so the two cannot disagree about
    // where the ledger begins and undo each other. See domain/opening.ts.
    const startsOn = ledgerStart(transactions) ?? today();

    const nextNumber = Math.max(0, ...transactions.map((t) => t.recordNumber)) + 1;
    onAddTransactions(
      openingRows([{ account: account.name, amount: startAmount }], startsOn, nextNumber),
    );

    setOpening(false);
    setStartAmount(null);
  };

  const balance = walletBalance(transactions, account.name);

  /**
   * The same name on another active row: one account listed twice.
   *
   * A balance belongs to a name, so both rows show all of it, and neither can
   * be deactivated while it "still holds money". The later row offers "Remove
   * copy" instead, which takes only the list entry away: every row in the
   * ledger names the account, not the entry, so nothing in it changes.
   */
  const twin = accounts.find((x) => x !== account && !x.archived && x.name.trim() === account.name.trim());
  const isCopy = twin !== undefined && accounts.indexOf(twin) < accounts.indexOf(account);
  const removeCopy = async (): Promise<void> => {
    const ok = await confirm({
      title: `Remove the second ${account.name}?`,
      body: `It is the same account listed twice. Its balance and history belong to the name, so they stay with the other ${account.name} row, and nothing in the ledger changes.`,
      confirmLabel: "Remove copy",
      tone: "danger",
    });
    if (ok) onRemoveCopy();
  };
  const goalCount = accounts.filter((a) => a.parentId === account.id && !a.archived).length;

  const commitRename = async (): Promise<void> => {
    const next = name.trim();
    if (!next || next === account.name) {
      setEditing(false);
      return;
    }

    // Not onto another account's name: the two would then share one balance.
    const problem = accountNameTaken(next, account, settings);
    if (problem) {
      setBlocked(problem);
      return;
    }

    const ok = await confirm({
      title: `Rename ${account.name} to ${next}?`,
      body: renameWords(accountConnections(account, connected)),
      confirmLabel: "Rename",
    });
    if (!ok) return;

    onRename(account.name, next);
    // Its id stays: the goals inside it and the plans saving in it point at that, not at the name.
    onUpdate({ name: next });
    setEditing(false);
  };

  const changeKind = async (label: string): Promise<void> => {
    const found = KINDS.find((k) => KIND_LABEL[k] === label);
    if (!found || found === "goal" || found === account.kind) return;

    // Only a savings or reserve account keeps goals inside it.
    const inside = goalsOpenInside(account, accounts);
    if (found === "spending" && inside.length > 0) {
      setBlocked(`${inside.map((g) => g.name).join(" and ")} ${inside.length === 1 ? "is kept" : "are kept"} inside ${account.name}, and a goal sits in savings or a reserve. Move ${inside.length === 1 ? "it" : "them"} on Goals first.`);
      return;
    }
    if (account.kind === "spending" && !accounts.some((a) => a !== account && a.kind === "spending" && !a.archived)) {
      setBlocked(`${account.name} is the only account you spend from. Add another one first, or nothing would be left to spend.`);
      return;
    }

    // A stray scroll over a dropdown used to silently move a wallet out of
    // Spending, which quietly changes what the dashboard counts.
    const counts = `₱${formatAmount(balance)}`;
    const usable =
      balance === 0 || (account.kind !== "spending" && found !== "spending")
        ? ""
        : found === "spending"
          ? ` Its ${counts} joins what you can spend now.`
          : ` Its ${counts} leaves what you can spend now.`;
    const ok = await confirm({
      title: `Move ${account.name} to ${KIND_LABEL[found]}?`,
      body: `${KIND_HINT[found]}.${usable} Its balance and its history stay as they are.`,
      confirmLabel: `Move to ${KIND_LABEL[found]}`,
    });
    if (ok) onUpdate({ kind: found });
  };

  const deactivate = async (): Promise<void> => {
    const check = accountClosing(account, accounts, transactions);
    if (!check.ok) {
      setBlocked(`${check.reason} ${check.fix}`);
      return;
    }

    // What still names it: each would point at an account closed, so each is said, and edited to another first or after.
    const uses = accountConnections(account, connected).filter((c) => c.what !== "Entries");
    const ok = await confirm({
      title: `Deactivate ${account.name}?`,
      body: (
        <ConnectedBody
          words={`It leaves every list you pick an account from. Its history stays, and you can reactivate it any time.${uses.length > 0 ? " These still use it, so pick another account for them:" : ""}`}
          rows={uses}
        />
      ),
      confirmLabel: "Deactivate",
      tone: "danger",
    });
    if (ok) onUpdate({ archived: true });
  };

  if (editing) {
    return (
      <tr data-name={account.name}>
        <td className="fms-cell-flex">
          <TextInput
            value={name}
            onChange={(v) => {
              setName(v);
              setBlocked(null);
            }}
            ariaLabel={`New name for ${account.name}`}
          />
          {blocked && (
            <span className="t-caption" role="alert" style={{ color: "var(--over)" }}>
              {blocked}
            </span>
          )}
        </td>
        <td className="fms-td-right">
          <Money value={balance} size="s" tone="var(--ink-3)" />
        </td>
        <td className="t-caption" style={{ color: "var(--ink-3)" }}>
          {KIND_LABEL[account.kind]}
        </td>
        <td>
          <span className="fms-rowactions">
            <Button size="sm" variant="primary" onClick={() => void commitRename()}>Save</Button>
            <Button size="sm" variant="secondary" onClick={() => { setName(account.name); setEditing(false); }}>
              Cancel
            </Button>
          </span>
        </td>
      </tr>
    );
  }

  return (
    <>
      <tr data-name={account.name}>
        <td className="fms-cell-flex">
          <span className="t-body fms-truncate" title={account.name}>{account.name}</span>
          {twin && (
            <span className="t-micro" style={{ color: "var(--warn)" }}>
              Listed twice. Both rows are the same money, counted once in net worth.
            </span>
          )}
          {goalCount > 0 && (
            <span className="t-micro" style={{ color: "var(--ink-3)" }}>
              {goalCount} goal{goalCount === 1 ? "" : "s"} inside
            </span>
          )}
        </td>
        <td className="fms-td-right">
          {/*
            The offer lives on the balance, not in the action column.

            As a third button it squeezed into the 96px every action gets,
            and left rows that had it out of line with rows that did not,
            since only accounts with no history are offered one. Here it
            replaces the zero it would be correcting, which is where you
            would look for it anyway, and the actions stay two wide on every
            row.

            `canSetOpening` refuses once the account has any history or
            already has a starting balance, so it cannot be set twice or set
            on top of real transactions. That is what makes remembering a
            missed entry later harmless: the missed entry is an ordinary
            transaction on its own date.
          */}
          {canSetOpening(account.name, transactions).ok ? (
            <Button size="sm" variant="secondary" onClick={() => setOpening(true)}>
              Set starting balance
            </Button>
          ) : (
            <Money value={balance} size="s" tone={balance === 0 ? "var(--ink-3)" : undefined} />
          )}
        </td>
        <td>
          <Select
            value={KIND_LABEL[account.kind]}
            onChange={(label) => void changeKind(label)}
            options={GROUPS.map((k) => KIND_LABEL[k])}
          />
        </td>
        <td>
          <span className="fms-rowactions">
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Rename</Button>
            {isCopy ? (
              <Button size="sm" variant="danger" onClick={() => void removeCopy()}>
                Remove copy
              </Button>
            ) : (
              <Button size="sm" variant="danger" onClick={() => void deactivate()}>Deactivate</Button>
            )}
          </span>
        </td>
      </tr>

      {opening && (
        <tr>
          <td colSpan={4}>
            <div className="fms-addrow">
              <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                What {account.name} held on the day you started recording
              </span>
              <AmountInput value={startAmount} onChange={setStartAmount} />
              <Button
                size="sm"
                variant="primary"
                disabled={startAmount === null || startAmount === 0}
                onClick={() => void commitOpening()}
              >
                Set it
              </Button>
              <Button size="sm" onClick={() => { setOpening(false); setStartAmount(null); }}>
                Cancel
              </Button>
              <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                Recorded once, dated with your first entry. It is not income and never counts as
                revenue.
              </span>
            </div>
          </td>
        </tr>
      )}

      {blocked && (
        <tr>
          <td colSpan={4}>
            <Alert
              status="warn"
              action={<Button size="sm" onClick={() => setBlocked(null)}>Got it</Button>}
            >
              {blocked}
            </Alert>
          </td>
        </tr>
      )}
    </>
  );
}

function GoalsSection({
  goals,
  settings,
  connected,
  onRename,
  plans,
  accounts,
  transactions,
  onChange,
  onPlans,
  onAddTransactions,
}: {
  goals: readonly Account[];
  settings: AppSettings;
  connected: ConnectedTo;
  /** A goal renamed: its entries follow, as an account's do. */
  onRename: (from: string, to: string) => void;
  plans: readonly Plan[];
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  onChange: (accounts: Account[]) => void;
  /** The Planner's plans changed: a goal's money moved and its plans with it (`goalMove.ts`). */
  onPlans: (plans: Plan[]) => void;
  onAddTransactions: (rows: Transaction[]) => void;
}) {
  const parents = accounts.filter(
    (a) => (a.kind === "savings" || a.kind === "reserve") && !a.archived,
  );

  const { confirm, dialog } = useConfirm();
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState(parents[0]?.id ?? "");
  const [target, setTarget] = useState<Centavos | null>(null);
  const [deadline, setDeadline] = useState("");
  const [error, setError] = useState<string | null>(null);

  const parent = parents.find((p) => p.id === parentId);
  const active = goals.filter((g) => !g.archived);
  const done = goals.filter((g) => g.archived);

  const add = (): void => {
    // Named inside its parent, so a goal reads as part of it in the ledger.
    const stem = parent ? parent.name.replace(/\s*\(.*\)$/, "") : "";
    const fullName = parent ? `${stem} (${name.trim()})` : name.trim();

    const taken = accountNameTaken(fullName, null, settings);
    if (name.trim() && taken) {
      setError(taken);
      return;
    }
    const goal: Account = {
      id: freeId(makeAccountId(fullName), accounts),
      name: fullName,
      kind: "goal",
      parentId,
      target: target ?? 0,
      deadline,
      openedDate: today(),
      archived: false,
    };

    const issues = validateAccount(goal, accounts, transactions);
    if (issues.length > 0) {
      setError(issues[0]!.message);
      return;
    }
    // A deadline already past makes a goal that is over the moment it is made.
    if (deadline <= today()) {
      setError("Pick a deadline after today.");
      return;
    }

    onChange([...accounts, goal]);
    setName("");
    setTarget(null);
    setDeadline("");
    setError(null);
  };

  const update = (id: string, part: Partial<Account>): void =>
    onChange(accounts.map((a) => (a.id === id ? { ...a, ...part } : a)));

  return (
    <>
      {dialog}

      <Group
        title="Active goals"
        hint="A savings target inside an account. Funded by an ordinary transfer."
        action={<CountChip>{active.length}</CountChip>}
      >
        {active.length === 0 ? (
          <EmptyState message="No goals yet. Add one below to start putting money aside for something." />
        ) : (
          <div style={{ display: "grid", gap: "var(--space-3)" }}>
            {active.map((g) => (
              <GoalRow
                key={g.id}
                goal={g}
                settings={settings}
                connected={connected}
                onRename={onRename}
                plans={plans.filter((p) => p.goalId === g.id && p.status !== "removed")}
                allPlans={plans}
                accounts={accounts}
                transactions={transactions}
                onUpdate={(part) => update(g.id, part)}
                onPlans={onPlans}
                onAddTransactions={onAddTransactions}
              />
            ))}
          </div>
        )}
      </Group>

      <Group title="Add a goal">
        {parents.length === 0 ? (
          <Alert status="info">Add a savings or reserve account first: a goal lives inside one.</Alert>
        ) : (
          <>
            <div style={{ display: "grid", gap: "var(--space-3)", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
              <label style={{ display: "grid", gap: 6 }}>
                <span className="t-label" style={{ color: "var(--ink-2)" }}>What for</span>
                <TextInput value={name} onChange={(v) => { setName(v); setError(null); }} placeholder="Buy iPhone" />
              </label>
              <label style={{ display: "grid", gap: 6 }}>
                <span className="t-label" style={{ color: "var(--ink-2)" }}>Inside</span>
                <Select
                  value={parent?.name ?? ""}
                  onChange={(n) => setParentId(parents.find((p) => p.name === n)?.id ?? "")}
                  options={parents.map((p) => p.name)}
                />
              </label>
              <label style={{ display: "grid", gap: 6 }}>
                <span className="t-label" style={{ color: "var(--ink-2)" }}>Target</span>
                <AmountInput value={target} onChange={setTarget} />
              </label>
              <label style={{ display: "grid", gap: 6 }}>
                <span className="t-label" style={{ color: "var(--ink-2)" }}>Deadline</span>
                <input
                  type="date"
                  value={deadline}
                  min={today()}
                  onChange={(e) => {
                    setDeadline(e.target.value);
                    setError(null);
                  }}
                  className="t-body fms-control"
                />
              </label>
            </div>

            {error && (
              <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--over)" }}>{error}</p>
            )}

            <div style={{ marginTop: "var(--space-3)", display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap" }}>
              <Button onClick={add} disabled={!name.trim() || !target || !deadline}>Add goal</Button>
              {parent && name.trim() && (
                <span className="t-micro" style={{ color: "var(--ink-3)" }}>
                  Creates “{parent.name.replace(/\s*\(.*\)$/, "")} ({name.trim()})”. Fund it with a transfer.
                  your balances do not change, the money is just spoken for.
                </span>
              )}
            </div>
          </>
        )}
      </Group>

      {done.length > 0 && (
        <Group title="Done" hint="Finished goals. Still in history." action={<CountChip>{done.length}</CountChip>}>
          <table className="fms-table">
            <thead>
              <tr>
                <th>Goal</th>
                <th className="fms-th-right fms-shrink">Balance</th>
                <th className="fms-shrink" />
              </tr>
            </thead>
            <tbody>
              {done.map((g) => (
                <tr key={g.id}>
                  <td><span className="t-body" style={{ color: "var(--ink-3)" }}>{g.name}</span></td>
                  <td className="fms-td-right">
                    <Money value={walletBalance(transactions, g.name)} size="s" tone="var(--ink-3)" />
                  </td>
                  <td>
                    <span className="fms-rowactions">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Reopen ${g.name}?`,
                            body: "It goes back to the active list and starts counting towards its target again.",
                            confirmLabel: "Reopen",
                          });
                          if (ok) update(g.id, { archived: false });
                        }}
                      >
                        Reopen
                      </Button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Group>
      )}
    </>
  );
}

const GOAL_STATUS_TONE = {
  active: "info",
  reached: "ok",
  matured: "warn",
  archived: "none",
} as const;

function GoalRow({
  goal,
  settings,
  connected,
  onRename,
  plans,
  allPlans,
  accounts,
  transactions,
  onUpdate,
  onPlans,
  onAddTransactions,
}: {
  goal: Account;
  settings: AppSettings;
  connected: ConnectedTo;
  onRename: (from: string, to: string) => void;
  /** The Planner's plans saving in it: which plan a goal is for, said on it (27 October 2026). */
  plans: readonly Plan[];
  /** Every plan, for moving the ones saving here with the money. */
  allPlans: readonly Plan[];
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  onUpdate: (part: Partial<Account>) => void;
  onPlans: (plans: Plan[]) => void;
  onAddTransactions: (rows: Transaction[]) => void;
}) {
  // Moving its money somewhere else, and its plans with it or not (`goalMove.ts`).
  const [moving, setMoving] = useState(false);
  const targets = moveTargets(goal, accounts);
  const [moveTo, setMoveTo] = useState<string>("");
  const [moveAmount, setMoveAmount] = useState<Centavos | null>(null);
  const [plansChoice, setPlansChoice] = useState<PlansChoice>("keep");
  const [blocked, setBlocked] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [actualBalance, setActualBalance] = useState<Centavos | null>(null);
  // Closing with money in it: where the money goes first (`goalClose.ts`, `destinationWords`).
  const [closing, setClosing] = useState(false);
  const [closeTo, setCloseTo] = useState<string>("");
  // The target as typed, asked about once on Set: it asked on every keystroke (21 December 2026 review).
  const [typedTarget, setTypedTarget] = useState<Centavos | null>(goal.target ?? 0);
  useEffect(() => setTypedTarget(goal.target ?? 0), [goal.target]);
  const targetChanged = (typedTarget ?? 0) !== (goal.target ?? 0);
  // Interest while it runs: the balance the bank shows now (`goalInterest`).
  const [interestOpen, setInterestOpen] = useState(false);
  const [bankShows, setBankShows] = useState<Centavos | null>(null);
  const { confirm, dialog } = useConfirm();

  /** Record numbers continue from the end of the ledger. */
  const nextRecord =
    transactions.reduce((a, t) => Math.max(a, t.recordNumber), 0) + 1;
  const p = goalProgress(goal, transactions);
  const parent = accounts.find((a) => a.id === goal.parentId);
  const neverUsed = p.saved === 0 && !transactions.some((t) => t.fromWallet === goal.name || t.toWallet === goal.name);

  /**
   * Closing a goal.
   *
   * The old version refused whenever the goal still held money and told you to
   * go and transfer it yourself. This writes the transfer instead, because the
   * moment you close the goal is the moment you know where the money should go.
   *
   * If the goal lives in a real bank, it asks what the bank actually says
   * first. Nothing here is connected to one, so interest the bank paid is
   * invisible until someone types it in, and this is the one moment you are
   * looking at that account.
   */
  const closeAccount = accounts.find((a) => a.id === closeTo) ?? parent;
  const finish = async (): Promise<void> => {
    const dry = planGoalClose(goal, accounts, transactions, {
      today: today(),
      nextRecordNumber: nextRecord,
      to: closeAccount,
    });

    if (dry.blocked) {
      setBlocked(dry.blocked);
      return;
    }

    let actual: Centavos | undefined;

    if (dry.couldEarnInterest && dry.recorded > 0) {
      const asked = await confirm({
        title: `Does ${parent?.name ?? "the bank"} agree?`,
        body: `This app has ${formatMoney(dry.recorded)} in ${goal.name}. If the bank shows more, the difference is interest it paid that was never recorded here. Check it now, because after closing there is nothing left to compare against.`,
        confirmLabel: "The bank shows something different",
        cancelLabel: "It matches",
      });
      if (asked) {
        setReconciling(true);
        return;
      }
    }

    await commitClose(actual);
  };

  const commitClose = async (actual: Centavos | undefined): Promise<void> => {
    const plan = planGoalClose(goal, accounts, transactions, {
      today: today(),
      nextRecordNumber: nextRecord,
      to: closeAccount,
      ...(actual === undefined ? {} : { reconcile: { actual } }),
    });

    if (plan.blocked) {
      setBlocked(plan.blocked);
      return;
    }

    const ok = await confirm({
      title: `Close ${goal.name}?`,
      body: `${describeClose(plan, formatMoney)}${plan.returning > 0 ? ` ${destinationWords(plan.parent)}` : ""}${closePlansNote(goal, allPlans)}`,
      confirmLabel: "Close it",
    });
    if (!ok) return;

    if (plan.rows.length > 0) onAddTransactions([...plan.rows]);
    onUpdate({ archived: true });
    setReconciling(false);
    setClosing(false);
  };

  // Opened from the chat on this goal, with a new name waiting when one was said.
  const focus = useContext(SettingsFocus);
  const called = focus?.what === "account" && focus.name === goal.name;
  useEffect(() => {
    if (called) showRow(goal.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  /** Renamed as an account is: its entries, and the plans saving in it, take the new name. */
  const rename = async (to: string): Promise<boolean> => {
    const ok = await confirm({ title: `Rename ${goal.name} to ${to}?`, body: renameWords(accountConnections(goal, connected)), confirmLabel: "Rename" });
    if (!ok) return false;
    onRename(goal.name, to);
    onUpdate({ name: to });
    return true;
  };

  /** Interest the bank paid into it while it runs: one row, the goal stays open. */
  const addInterest = async (): Promise<void> => {
    if (bankShows === null) return;
    const read = goalInterest(goal, transactions, { actual: bankShows, today: today(), nextRecordNumber: nextRecord });
    if (read.rows.length === 0) {
      setBlocked(`The bank balance matches the app (${formatMoney(read.recorded)}). There is no interest to add.`);
      setInterestOpen(false);
      return;
    }
    const ok = await confirm({
      title: read.adjustment > 0 ? `Add ${formatMoney(read.adjustment)} of interest to ${goal.name}?` : `Record a ${formatMoney(-read.adjustment)} bank charge on ${goal.name}?`,
      body: `The app shows ${formatMoney(read.recorded)} and the bank shows ${formatMoney(bankShows)}. ${read.adjustment > 0 ? "The difference is interest earned, and it is added to the goal." : "The difference is a bank charge, and it is recorded as spending."} The goal stays open, and nothing else changes.`,
      confirmLabel: read.adjustment > 0 ? "Add the interest" : "Record the charge",
    });
    if (!ok) return;
    onAddTransactions([...read.rows]);
    setInterestOpen(false);
    setBankShows(null);
  };

  return (
    <div style={{ padding: "var(--space-3)", background: "var(--surface-sunk)", borderRadius: "var(--radius-md)" }}>
      {dialog}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <span className="t-body-strong">{goal.name}</span>
        <StatusPill status={GOAL_STATUS_TONE[p.status]}>{p.status}</StatusPill>
      </div>

      <div style={{ margin: "var(--space-2) 0" }}>
        <ProgressBar value={p.saved} max={p.target || 1} />
      </div>

      <div className="t-caption" style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)", color: "var(--ink-2)" }}>
        <span><Money value={p.saved} size="s" /> of <Money value={p.target} size="s" tone="var(--ink-3)" /></span>
        {p.remaining > 0 && <span><Money value={p.remaining} size="s" tone="var(--ink-3)" /> to go</span>}
        {/* The year 9999 is "no date yet" from the Planner, never a deadline. */}
        {goal.deadline && goal.deadline < "9000" ? <span>by {formatMedium(goal.deadline)}</span> : <span style={{ color: "var(--ink-3)" }}>no deadline yet</span>}
        {parent && <span style={{ color: "var(--ink-3)" }}>in {parent.name}</span>}
      </div>

      {plans.length > 0 && (
        <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--ink-2)" }}>
          {plans
            .map((x) => (x.status === "open" ? `Saving for the plan "${x.title}" (${formatMoney(x.amount)}, ${whenOf(x).replace(/^Sometime/, "sometime")}).` : `Its plan "${x.title}" is ${x.status === "done" ? "paid" : x.status}: Mark done closes the goal when you have finished with it.`))
            .join(" ")}
        </p>
      )}
      {/* Money planned to go into it (P11): what it will hold once those are moved. */}
      {(() => {
        const into = allPlans.filter((x) => x.status === "open" && (x.into ?? "").trim().toLowerCase() === goal.name.trim().toLowerCase());
        if (into.length === 0) return null;
        const coming = into.reduce((sum, x) => sum + x.amount, 0);
        return (
          <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--ink-2)" }}>
            {`Planned to go in: ${into.map((x) => `${formatMoney(x.amount)} ${whenOf(x).replace(/^Sometime/, "sometime").replace(/^No date yet$/, "with no date yet")} ("${x.title}")`).join(", ")}. With ${into.length === 1 ? "it" : "them"}, ${goal.name} holds ${formatMoney(p.saved + coming)}${p.target > 0 ? ` of ${formatMoney(p.target)}${p.saved + coming >= p.target ? ", its target reached" : ""}` : ""}.`}
          </p>
        );
      })()}

      {p.requiredPerMonth !== undefined && (
        <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: p.onTrack ? "var(--ok)" : "var(--warn)" }}>
          <Money value={p.requiredPerMonth} size="s" tone={p.onTrack ? "var(--ok)" : "var(--warn)"} />/month to make it
          {!p.onTrack && ", currently behind"}
        </p>
      )}

      {p.status === "matured" && (
        <div style={{ marginTop: "var(--space-2)" }}>
          <Alert status="warn" title="Deadline passed">
            Saved <Money value={p.saved} size="s" /> of <Money value={p.target} size="s" />. Use it, close the goal
            and choose where the money goes, or extend the deadline. The app never moves money on its own.
          </Alert>
        </div>
      )}

      {p.status === "reached" && (
        <div style={{ marginTop: "var(--space-2)" }}>
          <Alert status="ok" title="Target reached">
            <Money value={p.saved} size="s" /> saved. Record the purchase from this goal, or close the goal
            and move the money to the wallet you will pay from.
          </Alert>
        </div>
      )}

      {closing && !reconciling && (
        <div className="fms-goalmove" style={{ marginTop: "var(--space-3)", display: "grid", gap: "var(--space-2)" }}>
          <Field label={`Move its ${formatMoney(p.saved)} to`} help={destinationWords(closeAccount)}>
            <Select
              value={closeAccount?.name ?? ""}
              options={[...(parent ? [parent.name] : []), ...targets.filter((a) => a.id !== parent?.id && a.kind !== "goal").map((a) => a.name)]}
              onChange={(name) => setCloseTo(accounts.find((a) => a.name === name)?.id ?? "")}
            />
          </Field>
          <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
            Whether the goal is complete or cancelled, closing it moves the balance there in one transfer and archives the goal. If you have already made the purchase, record it from this goal first, then close it.
          </p>
          <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
            <Button size="sm" variant="primary" disabled={!closeAccount} onClick={() => void finish()}>
              Continue
            </Button>
            <Button size="sm" onClick={() => setClosing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {interestOpen && (
        <div className="fms-goalmove" style={{ marginTop: "var(--space-3)", display: "grid", gap: "var(--space-2)" }}>
          <Field label="Current balance shown by the bank" help={`The app shows ${formatMoney(p.saved)}. Any amount above this is recorded as interest, and any amount below as a bank charge.`}>
            <AmountInput value={bankShows} onChange={setBankShows} />
          </Field>
          <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
            <Button size="sm" variant="primary" disabled={bankShows === null} onClick={() => void addInterest()}>
              Continue
            </Button>
            <Button size="sm" onClick={() => setInterestOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {reconciling && (
        <div style={{ marginTop: "var(--space-3)" }}>
          <Alert status="info" title={`What does ${parent?.name ?? "the bank"} actually show?`}>
            <p className="t-caption" style={{ margin: "0 0 var(--space-3)", color: "var(--ink-2)" }}>
              Type the balance on the bank's own screen. Anything above{" "}
              {formatMoney(walletBalance(transactions, goal.name))} is recorded as interest before
              the money moves back.
            </p>
            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ width: 160 }}>
                <AmountInput value={actualBalance} onChange={setActualBalance} allowNegative />
              </span>
              <Button
                size="sm"
                variant="primary"
                disabled={actualBalance === null}
                onClick={() => void commitClose(actualBalance ?? undefined)}
              >
                Continue
              </Button>
              <Button size="sm" onClick={() => setReconciling(false)}>Cancel</Button>
            </div>
          </Alert>
        </div>
      )}

      {blocked && (
        <div style={{ marginTop: "var(--space-2)" }}>
          <Alert status="warn">{blocked}</Alert>
        </div>
      )}

      <div style={{ marginTop: "var(--space-3)" }}>
        <NameField name={goal.name} start={called && focus?.act === "rename" ? focus.to : undefined} problem={(to) => accountNameTaken(to, goal, settings)} onRename={rename} />
      </div>
      <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-3)", flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ width: 150 }}>
          <input
            type="date"
            value={goal.deadline && goal.deadline < "9000" ? goal.deadline : ""}
            min={today()}
            onChange={(e) => {
              const next = e.target.value;
              // Cleared, or typed into the past past the picker's limit: not a deadline.
              if (!next || next <= today()) return;
              void (async () => {
                const ok = await confirm({
                  title: `Move the deadline to ${next}?`,
                  body: "The monthly amount needed to reach the target is recalculated from today to the new date.",
                  confirmLabel: "Move it",
                });
                if (ok) onUpdate({ deadline: next });
              })();
            }}
            aria-label={`Deadline for ${goal.name}`}
            className="t-body fms-control"
          />
        </span>
        <span style={{ width: 140 }}>
          <AmountInput value={typedTarget} onChange={setTypedTarget} ariaLabel={`Target for ${goal.name}`} />
        </span>
        {targetChanged && (
          <>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const next = typedTarget ?? 0;
                void (async () => {
                  const ok = await confirm({
                    title: "Change the target?",
                    body: `The goal will aim for ₱${formatAmount(next)} instead of ₱${formatAmount(goal.target ?? 0)}. What you have already put aside is unchanged.`,
                    confirmLabel: "Change it",
                  });
                  if (ok) onUpdate({ target: next });
                  else setTypedTarget(goal.target ?? 0);
                })();
              }}
            >
              Set target
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setTypedTarget(goal.target ?? 0)}>
              Keep it
            </Button>
          </>
        )}
        {/*
          Done or given up, it is the same close: the money goes where it is
          said to, as one transfer pressed here (owner, 13 November 2026:
          "what if I cancled the goal where to the money go?").
        */}
        <Button size="sm" aria-expanded={closing} onClick={() => (p.saved > 0 ? setClosing((v) => !v) : void finish())}>
          {closing ? "Stop closing" : "Close the goal"}
        </Button>
        {p.saved > 0 && (parent?.channel ?? "bank") === "bank" && (
          <Button size="sm" aria-expanded={interestOpen} onClick={() => setInterestOpen((v) => !v)}>
            {interestOpen ? "Stop" : "Add interest"}
          </Button>
        )}
        {p.saved > 0 && targets.length > 0 && (
          <Button size="sm" aria-expanded={moving} onClick={() => setMoving((v) => !v)}>
            {moving ? "Stop moving" : "Move its money"}
          </Button>
        )}
        {/*
         * A goal nothing was ever put in or taken from can simply go: "Make a
         * goal for it" made two for one plan, and Mark done was the only way
         * out (27 October 2026). It is archived, never deleted.
         */}
        {neverUsed && (
          <Button
            size="sm"
            onClick={() =>
              void (async () => {
                const ok = await confirm({
                  title: `Remove ${goal.name}?`,
                  body: "Nothing was ever put in it or taken out, so no money moves. It goes to the archived accounts, and a plan saving in it goes back to being counted in safe to spend.",
                  confirmLabel: "Remove it",
                });
                if (ok) onUpdate({ archived: true });
              })()
            }
          >
            Remove
          </Button>
        )}
      </div>

      {/* Which account it sits inside: where it is said to be kept, never a move of money by itself. */}
      {(() => {
        const parents = accounts.filter((a) => (a.kind === "savings" || a.kind === "reserve") && !a.archived);
        if (parents.length < 2) return null;
        return (
          <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap", marginTop: "var(--space-2)" }}>
            <span className="t-caption" style={{ color: "var(--ink-2)" }}>Inside</span>
            <span style={{ minWidth: 180 }}>
              <Select
                value={parent?.name ?? ""}
                options={parents.map((a) => a.name)}
                onChange={(name) => {
                  const to = parents.find((a) => a.name === name);
                  if (!to || to.id === goal.parentId) return;
                  void (async () => {
                    const ok = await confirm({ title: `Move ${goal.name} inside ${to.name}?`, body: goalParentNote(goal, to, transactions), confirmLabel: "Move it" });
                    if (ok) onUpdate({ parentId: to.id });
                  })();
                }}
              />
            </span>
          </div>
        );
      })()}

      {moving && (() => {
        const target = targets.find((a) => a.id === moveTo) ?? null;
        const preview = target
          ? planGoalMove(goal, target.id, moveAmount, { accounts, transactions, plans: allPlans, choice: plansChoice, today: today(), nextRecordNumber: nextRecord })
          : null;
        const saving = plans.filter((x) => x.status === "open");
        return (
          <div className="fms-goalmove" style={{ marginTop: "var(--space-3)", display: "grid", gap: "var(--space-2)" }}>
            <Field label="Move to">
              <Select
                value={target?.name ?? ""}
                options={["", ...targets.map((a) => a.name)]}
                onChange={(name) => setMoveTo(targets.find((a) => a.name === name)?.id ?? "")}
              />
            </Field>
            <Field label="How much" help={`All of it is ${formatMoney(p.saved)}; leave it blank for all.`}>
              <AmountInput value={moveAmount} onChange={setMoveAmount} />
            </Field>
            {saving.length > 0 && (
              <fieldset className="fms-radiogroup" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="t-caption" style={{ color: "var(--ink-2)" }}>
                  {saving.map((x) => `"${x.title}"`).join(" and ")} {saving.length === 1 ? "saves" : "save"} in this goal. After the move:
                </legend>
                {([
                  ["keep", "Keep saving in this goal"],
                  ["follow", "Move with the money (to a goal)"],
                  ["free", "Stop saving in a goal: counted in safe to spend"],
                ] as const).map(([v, label]) => (
                  <label key={v} className="t-caption" style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", minHeight: 44 }}>
                    <input type="radio" name={`plans-${goal.id}`} checked={plansChoice === v} onChange={() => setPlansChoice(v)} />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
            {preview?.blocked && <Alert status="warn">{preview.blocked}</Alert>}
            {preview && !preview.blocked && (
              <ul className="t-caption" style={{ margin: 0, paddingLeft: "var(--space-4)", color: "var(--ink-2)" }}>
                {preview.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <Button
                size="sm"
                variant="primary"
                disabled={!preview || Boolean(preview.blocked)}
                onClick={() =>
                  void (async () => {
                    if (!preview || preview.blocked || !target) return;
                    const ok = await confirm({ title: `Move ${formatMoney(preview.rows[0]?.amount ?? 0)} to ${target.name}?`, body: preview.notes.join(" "), confirmLabel: "Move it" });
                    if (!ok) return;
                    onAddTransactions([...preview.rows]);
                    if (preview.plans.length > 0) onPlans([...preview.plans]);
                    setMoving(false);
                    setMoveAmount(null);
                    setMoveTo("");
                  })()
                }
              >
                Move it
              </Button>
              <Button size="sm" onClick={() => setMoving(false)}>
                Cancel
              </Button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ── Categories ─────────────────────────────────────────────────────────────

function CategoriesSection({
  settings,
  asOf,
  transactions,
  deleted,
  budgets,
  patch,
  onRenameItem,
  onMoveKind,
  onMoveEntries,
  onUndoKind,
}: {
  settings: AppSettings;
  asOf?: string | undefined;
  transactions: readonly Transaction[];
  deleted: readonly Transaction[];
  budgets: Budgets;
  patch: (part: Partial<AppSettings>) => void;
  onRenameItem: (from: string, to: string) => void;
  onMoveKind?: ((name: string, from: MoveCategory, to: MoveCategory) => void) | undefined;
  onMoveEntries?: ((move: EntriesMove) => void) | undefined;
  onUndoKind?: ((undo: KindUndo) => UndoResult) | undefined;
}) {
  /*
   * Every list renames the same way, and a rename reaches every row that
   * carries the name, live and in the bin, its budget limits, a stop on it
   * and what the assistant learned under it (`domain/kindRename.ts`, App's
   * `handleRename`). 3 October 2026, the owner: "make them editable too then
   * it will sync to the whole system and fix every data".
   */
  const others = useMemo(
    () => ({ accounts: settings.accounts.map((a) => a.name), credits: settings.credits.map((c) => c.name) }),
    [settings.accounts, settings.credits],
  );
  const everyRow = useMemo(() => [...transactions, ...deleted], [transactions, deleted]);
  /*
   * Undo for the last change (`domain/kindUndo.ts`). The owner, 17 December
   * 2026: "if I click it like I cannot turn it back?". Every change below is
   * remembered exactly, before it is applied, and kept on this device until
   * the next one.
   */
  const [undo, setUndo] = useState<KindUndo | null>(() => loadUndo());
  const [undoNote, setUndoNote] = useState<string | null>(null);
  // One renamed in the chat beside this screen is the last change too, and its Undo is offered here.
  useEffect(() => setUndo(loadUndo()), [settings.bills, settings.subscriptions, settings.revenueCategories, settings.spendingTypes]);
  const remember = (what: string, change: KindChange, listsPatch: Partial<AppSettings>, budgetsAfter: Budgets = budgets): void => {
    const u = undoRecord({ what, at: new Date().toISOString(), change, rows: everyRow, settings, listsPatch, budgets, budgetsAfter });
    saveUndo(u);
    setUndo(u);
    setUndoNote(null);
  };
  /** Rows renamed and the lists changed, remembered first: a rename, a merge, or entries moved and the kind taken off. */
  const renameNow = (list: KindList, from: string, to: string, what: string): void => {
    const listsPatch = renameInLists(settings, list, from, to);
    remember(what, { kind: "name", from, to, plansFollow: true }, listsPatch, renameLimitKind(budgets, from, to).budgets);
    onRenameItem(from, to);
    patch(listsPatch);
  };
  const tools = (list: KindList): RenameTools => ({
    check: (from, to) => checkRename(settings, list, from, to, others),
    rows: (name) => rowsNamed(everyRow, name),
    apply: (from, to) => {
      const merge = checkRename(settings, list, from, to, others);
      renameNow(list, from, to, merge.ok && merge.merge ? `Merged "${from}" into "${to}"` : `Renamed "${from}" to "${to}"`);
    },
  });
  const unlisted = useMemo(() => unlistedKinds(transactions, settings), [transactions, settings]);
  /*
   * Where each bill and subscription stands: last paid, and stopped or not.
   * The owner, 27 September 2026, on a cancelled Google Drive: "is there an
   * option to close this or say I stop paying ... or if I want to start
   * paying again". Stopping keeps the name and its history and takes it off
   * everything that expects it; paying again, or Start again, brings it back.
   */
  const statuses = useMemo(() => {
    const reference = {
      wallets: [],
      savings: [],
      bills: settings.bills,
      subscriptions: settings.subscriptions,
      revenueCategories: [],
      spendingTypes: [],
      stopped: settings.stopped,
    };
    return new Map(billStatuses(transactions, reference, today()).map((b) => [b.item.trim().toLowerCase(), b]));
  }, [transactions, settings.bills, settings.subscriptions, settings.stopped]);

  /*
   * A bill whose latest payments were made for someone else, On behalf: the
   * owner's father's Globe Postpaid, 27 September 2026. It is not theirs to
   * expect, so the row says whose it is (`behalfFor.ts`).
   */
  const theirs = useMemo(() => {
    const people = settings.credits
      .filter((c) => !c.archived && c.form === "pass-through")
      .map((c) => ({ id: c.id, name: c.name, side: c.kind === "receivable" ? ("owed" as const) : ("held" as const) }));
    const out = new Map<string, string>();
    if (people.length === 0) return out;
    for (const name of [...settings.bills, ...settings.subscriptions]) {
      const found = behalfFor(name, transactions, people, today(), null);
      if (found) out.set(name.trim().toLowerCase(), found.person.name);
    }
    return out;
  }, [transactions, settings.bills, settings.subscriptions, settings.credits]);

  /*
   * What Add, Remove and Move do to one list, each checked and counted
   * before anything changes (`domain/kindRename.ts`). The owner, 17 December
   * 2026: "what if I remove it and what will happen to the connected
   * entries? Or renamed it? ... just say move then choose where to move".
   * Rows change first and the lists straight after, the order a rename uses.
   */
  const kinds = (list: KindList): KindTools => ({
    list,
    rename: tools(list),
    impact: (name) => kindImpact(name, { live: transactions, binned: deleted, budgets, settings }, asOf ?? today()),
    add: (name) => checkAdd(settings, list, name, others, everyRow),
    entryTargets: (name) => kindEntryTargets(settings, list, name),
    remove: (name, into) => {
      // Into another kind: a merge, so rows, limits, plans, allocations and learning follow.
      if (into) entriesNow(list, name, into, false, `Removed "${name}" and moved its entries into "${into.name}"`);
      else {
        const listsPatch = removeFromList(settings, list, name);
        remember(`Removed "${name}" from ${LIST_TITLE[list]}`, { kind: "lists" }, listsPatch);
        patch(listsPatch);
      }
    },
    // A Move on the bills and subscriptions only: a kind of spending comes in through Add on Bills (`checkAdd`).
    // Bills and subscriptions move to each other only: a bill no longer paid is stopped, never made everyday spending.
    moveTargets: onMoveKind && isRecurringList(list) ? kindMoveTargets(list).filter(isRecurringList) : [],
    moveHere: (name, from) => {
      if (!onMoveKind || list === "revenueCategories") return;
      moveNow(name, from, list);
    },
    moveHereCheck: (name, from) => (list === "revenueCategories" || !onMoveKind ? { ok: false, reason: "Income has one list." } : checkMoveTo(settings, from, list, name)),
    moveHereRows: (name, from) => rowsBetween(everyRow, name, LIST_CATEGORY[from]),
    // Any kind can move its entries: kept, only the rows; taken off, a merge.
    moveEntries: onMoveEntries ? (name, into, keep) => entriesNow(list, name, into, keep, keep ? `Moved the entries of "${name}" into "${into.name}"` : `Moved the entries of "${name}" into "${into.name}" and took "${name}" off`) : undefined,
    moveCheck: (name, to) => (list === "revenueCategories" ? { ok: false, reason: "Income has one list, so it stays here." } : checkMoveTo(settings, list, to, name)),
    moveRows: (name) => (list === "revenueCategories" ? 0 : rowsBetween(everyRow, name, LIST_CATEGORY[list])),
    move: (name, to) => {
      if (list === "revenueCategories") return;
      moveNow(name, list, to);
    },
  });

  /**
   * A kind's entries moved into another kind, remembered first. Taken off
   * on its own list: the proven rename path (a merge). Otherwise App moves
   * the rows, with the other list's category when it is on another list
   * (`handleMoveEntries`), and the kind comes off its list when not kept.
   */
  function entriesNow(list: KindList, name: string, into: EntryTarget, keep: boolean, what: string): void {
    if (!keep && into.list === list) {
      renameNow(list, name, into.name, what);
      return;
    }
    const toCategory = entriesCategory(list, into.list);
    const listsPatch = keep ? {} : removeFromList(settings, list, name);
    remember(what, { kind: "name", from: name, to: into.name, plansFollow: !keep, toCategory }, listsPatch, limitsAfterEntries(budgets, name, into.name, into.list, keep).budgets);
    onMoveEntries?.({ from: name, to: into.name, fromList: list, toList: into.list, keep });
    if (!keep) patch(listsPatch);
  }

  /** A kind moved between lists, its rows with it, remembered first. */
  function moveNow(name: string, from: MoveList, to: MoveList): void {
    const listsPatch = moveToLists(settings, from, to, name);
    const a = LIST_CATEGORY[from];
    const b = LIST_CATEGORY[to];
    remember(`Moved "${name}" from ${LIST_TITLE[from]} to ${LIST_TITLE[to]}`, { kind: "category", name, from: a, to: b }, listsPatch, a === "Spending" && b !== "Spending" ? dropLimitKind(budgets, name).budgets : budgets);
    onMoveKind?.(name, a, b);
    patch(listsPatch);
  }

  /** Undo, asked first with what it puts back, then applied by App (`handleUndoKind`). */
  const { confirm: confirmUndo, dialog: undoDialog } = useConfirm();
  const runUndo = async (): Promise<void> => {
    if (!undo || !onUndoKind) return;
    const can = canUndo(undo, settings);
    if (!can.ok) {
      setUndoNote(can.reason);
      return;
    }
    const ok = await confirmUndo({
      title: `Undo: ${undo.what}?`,
      body: (
        <ul className="fms-kindsheet-then t-body">
          {undoWords(undo).map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ),
      confirmLabel: "Undo it",
      tone: "normal",
    });
    if (!ok) return;
    const result = onUndoKind(undo);
    if (!result.ok) {
      setUndoNote(result.reason);
      return;
    }
    saveUndo(null);
    setUndo(null);
    setUndoNote(
      `Undone: ${undo.what}. ${result.restored === 1 ? "1 entry" : `${result.restored.toLocaleString()} entries`} put back${
        result.skipped > 0 ? `, ${result.skipped} left as they were because they were edited since` : ""
      }${result.kept.length > 0 ? `. Limits in ${result.kept.join(", ")} were changed since, so they stay` : ""}.`,
    );
  };

  const stop = (name: string): void =>
    patch({ stopped: [...settings.stopped.filter((x) => !sameName(x.name, name)), { name, since: today() }] });
  const start = (name: string): void => patch({ stopped: settings.stopped.filter((x) => !sameName(x.name, name)) });

  return (
    <>
      {undoDialog}
      {(undo || undoNote) && (
        <div className="fms-undo" role="status">
          <span className="fms-undo-text">
            {undo && <span className="t-body">Last change: {undo.what}</span>}
            {undo && (
              <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                {formatMedium(undo.at.slice(0, 10))}, {undo.rows.length === 1 ? "1 entry" : `${undo.rows.length.toLocaleString()} entries`} changed. Undo puts it back as it was.
              </span>
            )}
            {undoNote && (
              <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                {undoNote}
              </span>
            )}
          </span>
          <span className="fms-undo-actions">
            {undo && onUndoKind && (
              <Button size="sm" onClick={() => void runUndo()}>
                Undo
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              ariaLabel="Hide this"
              onClick={() => {
                saveUndo(null);
                setUndo(null);
                setUndoNote(null);
              }}
            >
              {undo ? "Keep it" : "OK"}
            </Button>
          </span>
        </div>
      )}
      <StringList
        title="Bills"
        singular="Bill"
        hint="Recurring. Expected one month after the last payment. Stop any you no longer pay; their history stays."
        values={settings.bills}
        onChange={(bills) => patch({ bills })}
        kind={kinds("bills")}
        recurring={{
          statuses,
          theirs,
          other: { title: "Subscriptions", values: settings.subscriptions },
          onStop: stop,
          onStart: start,
          onKeepHere: (name) => patch({ subscriptions: settings.subscriptions.filter((x) => !sameName(x, name)) }),
        }}
      />
      <StringList
        title="Subscriptions"
        singular="Subscription"
        hint="Expected the same way as bills, and part of the same budget. Stop any you cancelled; their history stays."
        values={settings.subscriptions}
        onChange={(subscriptions) => patch({ subscriptions })}
        kind={kinds("subscriptions")}
        recurring={{
          statuses,
          theirs,
          other: { title: "Bills", values: settings.bills },
          onStop: stop,
          onStart: start,
          onKeepHere: (name) => patch({ bills: settings.bills.filter((x) => !sameName(x, name)) }),
        }}
      />
      <StringList
        title="Revenue categories"
        singular="Revenue category"
        hint="Sources of money in"
        values={settings.revenueCategories}
        onChange={(revenueCategories) => patch({ revenueCategories })}
        kind={kinds("revenueCategories")}
      />
      <SpendingTypes
        types={settings.spendingTypes}
        onChange={(spendingTypes) => patch({ spendingTypes })}
        kind={kinds("spendingTypes")}
      />
      <UnlistedKinds
        kinds={unlisted}
        settings={settings}
        others={others}
        onMove={(from, to) => {
          remember(`Moved "${from}" into "${to}"`, { kind: "name", from, to, plansFollow: true }, {}, renameLimitKind(budgets, from, to).budgets);
          onRenameItem(from, to);
        }}
        onPutOnList={(u) =>
          patch(
            u.list === "spendingTypes"
              ? { spendingTypes: [...settings.spendingTypes, { name: u.name, remark: "" }] }
              : ({ [u.list]: [...settings[u.list], u.name] } as Partial<AppSettings>),
          )
        }
      />
    </>
  );
}

/** Everything one list can do to a kind, each checked and counted first (`domain/kindRename.ts`). */
interface KindTools {
  readonly list: KindList;
  readonly rename: RenameTools;
  /** What uses the kind: entries, limits, allocations, plans, a stop. */
  readonly impact: (name: string) => KindImpact;
  readonly add: (name: string) => AddCheck;
  /** The kinds its entries can move into: its own list first, then the other spending lists. */
  readonly entryTargets: (name: string) => EntryTarget[];
  /** Off the list; its entries into `into`, or left under the old name when null. */
  readonly remove: (name: string, into: EntryTarget | null) => void;
  /** The lists it can move to: none for income, or with no way to move rows. */
  readonly moveTargets: readonly MoveList[];
  readonly moveCheck: (name: string, to: MoveList) => MoveToCheck;
  /** Rows filed under this list's category that a move would change, live and in the bin. */
  readonly moveRows: (name: string) => number;
  readonly move: (name: string, to: MoveList) => void;
  /** A name on another spending list brought onto this one, its rows with it. */
  readonly moveHere: (name: string, from: MoveList) => void;
  readonly moveHereCheck: (name: string, from: MoveList) => MoveToCheck;
  readonly moveHereRows: (name: string, from: MoveList) => number;
  /** Its entries into another kind, on any list they can belong to, the kind kept or taken off. */
  readonly moveEntries?: ((name: string, into: EntryTarget, keep: boolean) => void) | undefined;
}

/** How a list's kinds are renamed: checked, counted and applied everywhere (`domain/kindRename.ts`). */
interface RenameTools {
  readonly check: (from: string, to: string) => RenameCheck;
  /** Rows carrying the name, live and in the bin. */
  readonly rows: (name: string) => number;
  readonly apply: (from: string, to: string) => void;
}

const rowsWord = entriesWord;

/**
 * Renaming one kind in place: the name typed over, checked as it is typed,
 * and confirmed with what it will change before anything does.
 */
function useRename(tools: RenameTools, confirm: ReturnType<typeof useConfirm>["confirm"]) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  const begin = (name: string): void => {
    setEditing(name);
    setDraft(name);
    setError("");
  };
  const cancel = (): void => {
    setEditing(null);
    setError("");
  };
  const type = (value: string): void => {
    setDraft(value);
    setError("");
  };

  /** What saving will do, under the box while typing. */
  const preview = (from: string): string => {
    const n = tools.rows(from);
    const typed = draft.trim();
    const c = typed && typed !== from.trim() ? tools.check(from, typed) : null;
    if (c && !c.ok) return c.reason;
    if (c && c.ok && c.merge) return `Merges into ${c.to}: ${n > 0 ? `its ${rowsWord(n)} move there` : "nothing to move"}, and ${from} comes off the list.`;
    return n > 0 ? `${rowsWord(n)} take the new name, the ones in the bin too. Amounts and dates stay.` : "No entry uses it yet, so only the list changes.";
  };

  const save = async (from: string): Promise<void> => {
    if (draft.trim() === from.trim()) {
      cancel();
      return;
    }
    const c = tools.check(from, draft);
    if (!c.ok) {
      setError(c.reason);
      return;
    }
    const n = tools.rows(from);
    const ok = await confirm({
      title: c.merge ? `Merge \u201c${from}\u201d into \u201c${c.to}\u201d?` : `Rename \u201c${from}\u201d to \u201c${c.to}\u201d?`,
      body: [
        n > 0
          ? `${rowsWord(n)} will carry the name ${c.to}, the ones in the bin too.`
          : "No entry uses it yet, so only the list changes.",
        c.merge
          ? `${from} comes off the list. Its budget limits, allocations and plans join ${c.to}, and ${c.to} keeps its own stop or lack of one.`
          : "Its budget limits, allocations, plans, a stop and what the assistant learned follow the new name.",
        "Amounts and dates do not change, so no balance or total moves.",
        UNDO_LINE,
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: c.merge ? "Merge" : "Rename",
      // A merge mixes two kinds' entries for good: the name is typed first.
      typeToConfirm: c.merge && n > 0 ? from : undefined,
    });
    if (!ok) return;
    tools.apply(from, c.to);
    setEditing(null);
  };

  /** Enter saves and Escape puts it back, as in every other box here. */
  const keys = (from: string) => (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === "Enter") {
      e.preventDefault();
      void save(from);
    } else if (e.key === "Escape") {
      cancel();
    }
  };

  return { editing, draft, error, begin, cancel, type, preview, save, keys };
}

/**
 * The row the chat opened Settings on ("rename Food to Meals"), once: its
 * Rename box open with the new name in it, or its Remove dialog up. Saving
 * and confirming are the owner's, exactly as if they had pressed Rename.
 */
const SettingsFocus = createContext<SettingsEdit | undefined>(undefined);

/** Brings a row into view and marks it, so the eye lands on it. */
function showRow(name: string): void {
  requestAnimationFrame(() => {
    const row = [...document.querySelectorAll<HTMLElement>("[data-name]")].find((el) => el.dataset.name === name);
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.classList.add("fms-row--found");
    row.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  });
}

function useOpenedOn(names: readonly string[], renaming: ReturnType<typeof useRename>, actions: ReturnType<typeof useKindActions>): void {
  const focus = useContext(SettingsFocus);
  const done = useRef<SettingsEdit | null>(null);
  useEffect(() => {
    if (!focus || focus.what !== "kind" || done.current === focus || !names.includes(focus.name)) return;
    done.current = focus;
    if (focus.act === "rename") {
      renaming.begin(focus.name);
      if (focus.to) renaming.type(focus.to);
    }
    showRow(focus.name);
    if (focus.act === "remove") void actions.remove(focus.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
}

/** Said in every dialog that changes a kind, so the way back is known before pressing. */
const UNDO_LINE = "Changed your mind after? Undo at the top of Categories puts it back.";

/** In a Remove dialog, the choice that keeps the entries under the old name. */
const LEAVE_THEM = "Leave them as they are";

/** A target's name in a picker, grouped under the list it is on. */
const targetGroups = (targets: readonly EntryTarget[], verb: string): Record<string, string> =>
  Object.fromEntries(targets.map((t) => [t.name, `${verb} ${LIST_TITLE[t.list]}`]));

/** The plain list of facts or outcomes a dialog shows. */
function Lines({ lines, tone }: { lines: readonly string[]; tone: "facts" | "then" }) {
  return (
    <ul className={tone === "facts" ? "fms-kindsheet-facts t-body" : "fms-kindsheet-then t-caption"}>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

/**
 * The body of the Remove dialog: what uses the kind, where its entries go
 * (any kind they can belong to, grouped by list), and what that choice
 * does, said again as it changes. The pick is kept in `pick` for the caller.
 */
function RemoveChoice({
  facts,
  targets,
  words,
  pick,
}: {
  facts: readonly string[];
  targets: readonly EntryTarget[];
  words: (into: EntryTarget | null) => string[];
  pick: { current: EntryTarget | null };
}) {
  const [into, setInto] = useState<EntryTarget | null>(pick.current);
  const choose = (v: string): void => {
    const next = targets.find((t) => t.name === v) ?? null;
    pick.current = next;
    setInto(next);
  };
  return (
    <div className="fms-kindsheet">
      <Lines lines={facts} tone="facts" />
      {targets.length > 0 && (
        <div className="fms-kindsheet-pick">
          <span className="t-label">Its entries</span>
          <Select
            value={into?.name ?? LEAVE_THEM}
            options={[LEAVE_THEM, ...targets.map((t) => t.name)]}
            groups={targetGroups(targets, "Move them into")}
            ariaLabel="Where its entries go"
            onChange={choose}
          />
        </div>
      )}
      <p className="t-label fms-kindsheet-head">What happens</p>
      <Lines lines={words(into)} tone="then" />
    </div>
  );
}

/** What a Move moves: the kind itself to the other list, or its entries into another kind. */
type MovePick = { mode: "list" | "entries"; to: MoveList | null; into: EntryTarget | null; keep: boolean };

/**
 * The body of the Move dialog. A bill or subscription can move itself to
 * the other list; any kind can move its entries into another kind, on any
 * list they can belong to, kept or taken off afterwards.
 */
/**
 * Where the move goes, always in view: from which list or kind, to which.
 * The dialog said "Its 5 entries will count under Bills" with no field
 * naming Bills, since one choice was not shown as a choice (owner, 18
 * December 2026: "Moving entry to where? Like add where it will be moved").
 */
function MoveRoute({ from, to }: { from: string; to: string | null }) {
  return (
    <dl className="fms-moveroute" aria-label="Where it moves">
      <div>
        <dt className="t-label">From</dt>
        <dd className="t-body">{from}</dd>
      </div>
      <div>
        <dt className="t-label">To</dt>
        <dd className={to ? "t-body" : "t-body fms-moveroute-none"}>{to ?? "Not picked yet"}</dd>
      </div>
    </dl>
  );
}

function MoveChoice({
  name,
  fromList,
  listTargets,
  entryTargets,
  listWords,
  entryWords,
  pick,
}: {
  name: string;
  fromList: KindList;
  listTargets: readonly MoveList[];
  entryTargets: readonly EntryTarget[];
  listWords: (to: MoveList) => string[];
  entryWords: (into: EntryTarget, keep: boolean) => string[];
  pick: MovePick;
}) {
  const [mode, setMode] = useState(pick.mode);
  const [to, setTo] = useState(pick.to);
  const [into, setInto] = useState(pick.into);
  const [keep, setKeep] = useState(pick.keep);
  const both = listTargets.length > 0 && entryTargets.length > 0;
  return (
    <div className="fms-kindsheet">
      {both && (
        <div className="fms-kindsheet-pick">
          <span className="t-label" id="fms-move-what">What to move</span>
          <div className="fms-segmented fms-kindsheet-seg" role="radiogroup" aria-labelledby="fms-move-what">
            {(["list", "entries"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={m === mode}
                className="fms-seg t-body"
                onClick={() => {
                  pick.mode = m;
                  setMode(m);
                }}
              >
                {m === "list" ? `${name} itself` : "Its entries"}
              </button>
            ))}
          </div>
        </div>
      )}
      <MoveRoute
        from={mode === "list" ? `${name}, on ${LIST_TITLE[fromList]}` : `${name}'s entries, on ${LIST_TITLE[fromList]}`}
        to={mode === "list" ? (to ? LIST_TITLE[to] : null) : into ? `${into.name}, on ${LIST_TITLE[into.list]}` : null}
      />
      {mode === "list" && listTargets.length === 1 && listTargets[0] && (
        <p className="t-small" style={{ margin: 0, color: "var(--ink-2)" }}>
          {onlyTargetWords(fromList, listTargets[0])}
        </p>
      )}
      {mode === "list" && listTargets.length > 1 && (
        <div className="fms-kindsheet-pick">
          <span className="t-label" id="fms-move-to">Move to</span>
          <div className="fms-segmented fms-kindsheet-seg" role="radiogroup" aria-labelledby="fms-move-to">
            {listTargets.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={t === to}
                className="fms-seg t-body"
                onClick={() => {
                  pick.to = t;
                  setTo(t);
                }}
              >
                {LIST_TITLE[t]}
              </button>
            ))}
          </div>
        </div>
      )}
      {mode === "entries" && (
        <>
          <div className="fms-kindsheet-pick">
            <span className="t-label">Move its entries into</span>
            <Select
              value={into?.name ?? ""}
              placeholder="Pick a kind"
              options={entryTargets.map((t) => t.name)}
              groups={targetGroups(entryTargets, "On")}
              ariaLabel={`The kind ${name}'s entries go to`}
              onChange={(v) => {
                const next = entryTargets.find((t) => t.name === v) ?? null;
                pick.into = next;
                setInto(next);
              }}
            />
          </div>
          <div className="fms-kindsheet-pick">
            <span className="t-label" id="fms-move-after">Afterwards</span>
            <div className="fms-segmented fms-kindsheet-seg" role="radiogroup" aria-labelledby="fms-move-after">
              {[true, false].map((k) => (
                <button
                  key={String(k)}
                  type="button"
                  role="radio"
                  aria-checked={k === keep}
                  className="fms-seg t-body"
                  onClick={() => {
                    pick.keep = k;
                    setKeep(k);
                  }}
                >
                  {k ? `Keep ${name}` : `Take ${name} off`}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {(mode === "list" ? to !== null : into !== null) && (
        <>
          <p className="t-label fms-kindsheet-head">What happens</p>
          <Lines lines={mode === "list" && to ? listWords(to) : into ? entryWords(into, keep) : []} tone="then" />
        </>
      )}
    </div>
  );
}

/**
 * Remove and Move for one list, each a dialog that says what uses the kind
 * and what the action does to it before anything changes. Anything that
 * mixes one kind's entries into another asks a second time, with the name
 * typed: once mixed, the two look the same (owner, 17 December 2026: "can
 * you make a really strict validation"). Undo covers it either way.
 */
function useKindActions(k: KindTools, confirm: ReturnType<typeof useConfirm>["confirm"]) {
  const facts = (impact: KindImpact): string[] => impactLines(impact, formatMoney, formatMedium);

  /** The second, typed confirm before entries are moved or left on no list. */
  const sure = (name: string, title: string, lines: readonly string[], label: string, danger: boolean): Promise<boolean> =>
    confirm({
      title,
      body: <Lines lines={[...lines, UNDO_LINE]} tone="then" />,
      confirmLabel: label,
      tone: danger ? "danger" : "normal",
      typeToConfirm: name,
    });

  const remove = async (name: string): Promise<void> => {
    const impact = k.impact(name);
    const any = impact.entries + impact.binned;
    const connected = any > 0 || impact.limitMonths > 0 || impact.usedBy.length > 0;
    const targets = connected ? k.entryTargets(name) : [];
    const pick = { current: null as EntryTarget | null };
    const ok = await confirm({
      title: `Remove \u201c${name}\u201d?`,
      body: <RemoveChoice facts={facts(impact)} targets={targets} words={(into) => removeWords(k.list, impact, into)} pick={pick} />,
      confirmLabel: any > 0 ? "Next" : "Remove",
      tone: any > 0 ? "normal" : "danger",
    });
    if (!ok) return;
    const into = pick.current;
    if (any > 0) {
      const again = await sure(
        name,
        into ? `Move ${entriesWord(any)} into \u201c${into.name}\u201d and remove \u201c${name}\u201d?` : `Remove \u201c${name}\u201d and leave its ${entriesWord(any)}?`,
        removeWords(k.list, impact, into),
        "Remove",
        true,
      );
      if (!again) return;
    }
    k.remove(name, into);
  };

  const move = async (name: string): Promise<void> => {
    const impact = k.impact(name);
    const any = impact.entries + impact.binned;
    const entryTargets = k.moveEntries && any > 0 ? k.entryTargets(name) : [];
    const listTargets = k.moveTargets;
    if (listTargets.length === 0 && entryTargets.length === 0) return;
    const rows = k.moveRows(name);
    const listWords = (to: MoveList): string[] => {
      const c = k.moveCheck(name, to);
      return c.ok ? [...moveWords(c, impact, rows), UNDO_LINE] : [c.reason];
    };
    const pick: MovePick = { mode: listTargets.length > 0 ? "list" : "entries", to: listTargets[0] ?? null, into: null, keep: true };
    const ok = await confirm({
      title: `Move \u201c${name}\u201d`,
      body: (
        <div className="fms-kindsheet">
          <Lines lines={facts(impact)} tone="facts" />
          <MoveChoice
            name={name}
            fromList={k.list}
            listTargets={listTargets}
            entryTargets={entryTargets}
            listWords={listWords}
            entryWords={(into, keep) => moveEntriesWords(impact, into, keep, k.list)}
            pick={pick}
          />
        </div>
      ),
      confirmLabel: "Move",
      tone: "normal",
    });
    if (!ok) return;
    if (pick.mode === "list") {
      if (!pick.to) return;
      const c = k.moveCheck(name, pick.to);
      if (!c.ok) {
        await confirm({ title: `${name} cannot move`, body: c.reason, confirmLabel: "OK" });
        return;
      }
      k.move(name, pick.to);
      return;
    }
    const into = pick.into;
    if (!into || !entryTargets.some((t) => t.name === into.name)) {
      await confirm({ title: "Nothing moved", body: "Pick the kind its entries go into, then press Move.", confirmLabel: "OK" });
      return;
    }
    const again = await sure(
      name,
      `Move ${entriesWord(any)} of \u201c${name}\u201d into \u201c${into.name}\u201d?`,
      moveEntriesWords(impact, into, pick.keep, k.list),
      "Move them",
      false,
    );
    if (again) k.moveEntries?.(name, into, pick.keep);
  };

  /** Bringing a name on another list onto this one, from Add: a fixed destination, so no choice. */
  const moveHere = async (name: string, from: MoveList): Promise<boolean> => {
    const c = k.moveHereCheck(name, from);
    if (!c.ok) {
      await confirm({ title: `${name} cannot move`, body: c.reason, confirmLabel: "OK" });
      return false;
    }
    const impact = k.impact(name);
    const ok = await confirm({
      title: `Move \u201c${c.name}\u201d to ${LIST_TITLE[c.to]}?`,
      body: (
        <div className="fms-kindsheet">
          <Lines lines={facts(impact)} tone="facts" />
          <p className="t-label fms-kindsheet-head">What happens</p>
          <Lines lines={[...moveWords(c, impact, k.moveHereRows(name, from)), UNDO_LINE]} tone="then" />
        </div>
      ),
      confirmLabel: `Move to ${LIST_TITLE[c.to]}`,
      tone: "normal",
    });
    if (ok) k.moveHere(c.name, from);
    return ok;
  };

  /** Whether a kind has anything Move can do. */
  const canMove = (name: string): boolean => k.moveTargets.length > 0 || (!!k.moveEntries && k.rename.rows(name) > 0 && k.entryTargets(name).length > 0);

  return { remove, move, moveHere, canMove };
}

/**
 * Adding a kind, checked as it is typed and refused with a reason, never in
 * silence: a name already on the list, on another list, an account's, or
 * one the app works out itself. Rows already carrying the name join it.
 */
function useAddKind(k: KindTools, onAdd: (name: string) => void, moveHere?: (name: string, from: MoveList) => Promise<boolean>) {
  const [adding, setAdding] = useState("");
  const [note, setNote] = useState<{ text: string; bad: boolean; from?: MoveList; name?: string } | null>(null);
  const type = (v: string): void => {
    setAdding(v);
    setNote(null);
  };
  const add = (): void => {
    const c = k.add(adding);
    if (!c.ok) {
      setNote({ text: c.reason, bad: true, ...(c.from && c.name && moveHere ? { from: c.from, name: c.name } : {}) });
      return;
    }
    onAdd(c.name);
    setAdding("");
    setNote(
      c.entries > 0
        ? { text: `Added ${c.name}. ${entriesWord(c.entries)} already ${c.entries === 1 ? "carries" : "carry"} the name and now count under it.`, bad: false }
        : null,
    );
  };
  const caption =
    note === null ? null : (
      <div className="fms-addnote">
        <p className="t-caption" role={note.bad ? "alert" : "status"} style={{ margin: "var(--space-2) 0 0", color: note.bad ? "var(--over)" : "var(--ink-3)" }}>
          {note.text}
        </p>
        {note.from && note.name && moveHere && (
          <Button
            size="sm"
            onClick={() => {
              const { from, name } = note;
              if (!from || !name) return;
              void moveHere(name, from).then((moved) => {
                if (moved) {
                  setAdding("");
                  setNote(null);
                }
              });
            }}
          >
            {`Move ${note.name} here`}
          </Button>
        )}
      </div>
    );
  return { adding, type, add, caption };
}

/**
 * The kinds the entries use that are on none of the lists.
 *
 * Renamed away, removed, or saved from a card before 3 October 2026. No
 * total, filter or ranking that goes by the owner's kinds finds those rows,
 * so each is moved into a kind of theirs (every row renamed, as a rename
 * does) or put on its list as it is.
 */
function UnlistedKinds({
  kinds,
  settings,
  others,
  onMove,
  onPutOnList,
}: {
  kinds: readonly Unlisted[];
  settings: AppSettings;
  others: { readonly accounts: readonly string[]; readonly credits: readonly string[] };
  onMove: (from: string, to: string) => void;
  onPutOnList: (kind: Unlisted) => void;
}) {
  const { confirm, dialog } = useConfirm();
  const [all, setAll] = useState(false);
  const [refused, setRefused] = useState<{ name: string; reason: string } | null>(null);
  if (kinds.length === 0) return null;
  const shown = all ? kinds : kinds.slice(0, 8);

  const move = async (u: Unlisted, to: string): Promise<void> => {
    const ok = await confirm({
      title: `Move \u201c${u.name}\u201d into \u201c${to}\u201d?`,
      body: `${rowsWord(u.rows)} will carry the name ${to}, in the ledger and the bin. Amounts and dates do not change, so no balance moves; the totals by kind now count them under ${to}.`,
      confirmLabel: "Move them",
    });
    if (ok) onMove(u.name, to);
  };

  const putOn = (u: Unlisted): void => {
    // Checked as a rename onto itself would be: never a name another list, an account or a worked-out kind has.
    const c = checkRename(settings, u.list, "", u.name, others);
    if (!c.ok) {
      setRefused({ name: u.name, reason: c.reason });
      return;
    }
    setRefused(null);
    onPutOnList(u);
  };

  return (
    <Group
      title="Kinds on no list"
      hint="Some entries use kinds that are not on any of your lists, so totals and filters by kind miss them. Move each to a kind on your lists, or add it to a list."
      action={<CountChip>{kinds.length}</CountChip>}
    >
      {dialog}
      <table className="fms-table">
        <thead>
          <tr>
            <th>Kind</th>
            <th className="fms-shrink" />
          </tr>
        </thead>
        <tbody>
          {shown.map((u) => (
            <tr key={`${u.flow}:${u.name}`}>
              <td>
                <span className="fms-recurring-name">
                  <span className="t-body">{u.name}</span>
                  <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                    {rowsWord(u.rows)} of {u.flow === "Revenue" ? "income" : "spending"}, the last on {formatMedium(u.last)}
                  </span>
                  {refused?.name === u.name && (
                    <span className="t-caption" style={{ color: "var(--over)" }}>
                      {refused.reason}
                    </span>
                  )}
                </span>
              </td>
              <td>
                <span className="fms-rowactions fms-rowactions--three">
                  <Select
                    value=""
                    placeholder="Move into"
                    options={namesOn(settings, u.list)}
                    ariaLabel={`Move ${u.name} into one of your ${KIND_LIST_WORD[u.list]}`}
                    onChange={(to) => void move(u, to)}
                  />
                  <Button size="sm" variant="secondary" onClick={() => void confirm({ title: `Put ${u.name} on the list?`, body: "It can be picked for new entries. Its entries are not changed.", confirmLabel: "Put on the list", tone: "normal" }).then((ok) => { if (ok) putOn(u); })}>
                    Put on the list
                  </Button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {kinds.length > 8 && (
        <button type="button" className="t-caption fms-linkbtn" onClick={() => setAll((v) => !v)}>
          {all ? "Show the latest 8" : `Show all ${kinds.length}`}
        </button>
      )}
    </Group>
  );
}

/** Two names for one thing, whatever their case or spacing. */
const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What a bill or subscription list can do beyond adding and removing. */
interface Recurring {
  readonly statuses: ReadonlyMap<string, BillStatus>;
  /** Items now paid for someone else, On behalf, by name: whose they are. */
  readonly theirs: ReadonlyMap<string, string>;
  /** The other list, so a name in both is caught. */
  readonly other: { readonly title: string; readonly values: readonly string[] };
  readonly onStop: (name: string) => void;
  readonly onStart: (name: string) => void;
  /** Take it out of the other list, keeping it in this one. */
  readonly onKeepHere: (name: string) => void;
}

function StringList({
  title,
  singular,
  hint,
  values,
  onChange,
  kind,
  recurring,
}: {
  title: string;
  singular: string;
  hint: string;
  values: readonly string[];
  onChange: (values: string[]) => void;
  kind: KindTools;
  recurring?: Recurring;
}) {
  const { confirm, dialog } = useConfirm();
  const renaming = useRename(kind.rename, confirm);
  const actions = useKindActions(kind, confirm);
  useOpenedOn(values, renaming, actions);
  const adder = useAddKind(kind, (name) => onChange([...values, name]), actions.moveHere);

  /*
   * Stop and Start again changed what safe to spend holds back on one tap,
   * and Keep it only here took a name off the other list (8 December 2026
   * review, after the owner's "add validation, like I accidentally click
   * it"). Each asks first.
   */
  const stopOrStart = async (v: string, stopping: boolean): Promise<void> => {
    if (!recurring) return;
    const ok = await confirm({
      title: stopping ? `Stop ${v}?` : `Start paying ${v} again?`,
      body: stopping
        ? `It is no longer expected, so safe to spend stops holding money back for it. Its history stays, and Start again brings it back.`
        : `It is expected again, one month after its last payment, so safe to spend holds money back for it.`,
      confirmLabel: stopping ? "Stop it" : "Start again",
      tone: "normal",
    });
    if (!ok) return;
    if (stopping) recurring.onStop(v);
    else recurring.onStart(v);
  };
  const keepHere = async (v: string): Promise<void> => {
    if (!recurring) return;
    const ok = await confirm({
      title: `Keep ${v} only under ${title}?`,
      body: `It comes off ${recurring.other.title}, so it is counted once. Its entries are not changed.`,
      confirmLabel: "Keep it here",
      tone: "normal",
    });
    if (ok) recurring.onKeepHere(v);
  };

  const statusOf = (v: string): BillStatus | undefined => recurring?.statuses.get(v.trim().toLowerCase());
  const running = recurring ? values.filter((v) => !statusOf(v)?.stopped) : values;
  const stopped = recurring ? values.filter((v) => statusOf(v)?.stopped) : [];

  /** When it was last paid, and anything worth knowing about it. */
  const aboutIt = (v: string): React.ReactNode => {
    const b = statusOf(v);
    const n = kind.rename.rows(v);
    const count = n === 0 ? "No entries yet" : entriesWord(n);
    if (!recurring || !b) {
      return (
        <span className="fms-recurring-about">
          <span className="t-caption" style={{ color: "var(--ink-3)" }}>{count}</span>
        </span>
      );
    }
    const inOther = recurring.other.values.some((x) => sameName(x, v));
    const last = b.lastPaid ? `Last paid ${formatMedium(b.lastPaid)}, ${formatMoney(b.lastAmount)}. ${count}` : `Never paid. ${count}`;
    return (
      <span className="fms-recurring-about">
        <span className="t-caption" style={{ color: "var(--ink-3)" }}>
          {b.stopped ? `Stopped ${formatMedium(b.stopped)}. ${last}` : b.resumed ? `${last}. Paid again after it was stopped, so it is running` : last}
        </span>
        {!b.stopped && recurring.theirs.has(v.trim().toLowerCase()) ? (
          <span className="t-caption" style={{ color: "var(--warn)" }}>
            Paid for {recurring.theirs.get(v.trim().toLowerCase())} now, On behalf, so it is not yours to expect. Remove it from this list.
          </span>
        ) : (
          !b.stopped &&
          b.lastPaid !== undefined &&
          daysBetween(b.lastPaid, today()) > STOPPED_AFTER_DAYS && (
            <span className="t-caption" style={{ color: "var(--warn)" }}>
              Not paid in over three months. If you no longer pay it, press Stop.
            </span>
          )
        )}
        {inOther && (
          <span className="t-caption" style={{ color: "var(--warn)" }}>
            Also under {recurring.other.title}, so it is counted in both.{" "}
            <button type="button" className="t-caption fms-linkbtn" onClick={() => void keepHere(v)}>
              Keep it only here
            </button>
          </span>
        )}
      </span>
    );
  };

  const rows = (list: readonly string[], halted: boolean) => (
    <table className="fms-table">
      <thead>
        <tr>
          <th>{halted ? `Stopped ${singular.toLowerCase()}s` : singular}</th>
          <th className="fms-shrink" />
        </tr>
      </thead>
      <tbody>
        {list.map((v) =>
          renaming.editing === v ? (
            <tr key={v} data-name={v}>
              <td>
                <span className="fms-recurring-name">
                  <TextInput
                    value={renaming.draft}
                    onChange={renaming.type}
                    onKeyDown={renaming.keys(v)}
                    invalid={renaming.error !== ""}
                    ariaLabel={`New name for ${v}`}
                    maxLength={80}
                  />
                  <span className="t-caption" style={{ color: renaming.error ? "var(--over)" : "var(--ink-3)" }}>
                    {renaming.error || renaming.preview(v)}
                  </span>
                </span>
              </td>
              <td>
                <span className="fms-rowactions fms-rowactions--three">
                  <Button size="sm" variant="primary" onClick={() => void renaming.save(v)}>Save</Button>
                  <Button size="sm" variant="secondary" onClick={renaming.cancel}>Cancel</Button>
                </span>
              </td>
            </tr>
          ) : (
          <tr key={v} data-name={v}>
            <td>
              <span className="fms-recurring-name">
                <span className="t-body" style={halted ? { color: "var(--ink-2)" } : undefined}>
                  {v}
                </span>
                {aboutIt(v)}
              </span>
            </td>
            <td>
              <span className={`fms-rowactions ${recurring && actions.canMove(v) ? "fms-rowactions--four" : "fms-rowactions--three"}`}>
                <Button size="sm" variant="secondary" ariaLabel={`Rename ${v}`} onClick={() => renaming.begin(v)}>
                  Rename
                </Button>
                {recurring &&
                  (halted ? (
                    <Button size="sm" ariaLabel={`Start paying ${v} again`} onClick={() => void stopOrStart(v, false)}>
                      Start again
                    </Button>
                  ) : (
                    <Button size="sm" ariaLabel={`Stop ${v}: no longer paid`} onClick={() => void stopOrStart(v, true)}>
                      Stop
                    </Button>
                  ))}
                {actions.canMove(v) && (
                  <Button size="sm" ariaLabel={`Move ${v} or its entries`} onClick={() => void actions.move(v)}>
                    Move
                  </Button>
                )}
                <Button size="sm" variant="danger" ariaLabel={`Remove ${v}`} onClick={() => void actions.remove(v)}>
                  Remove
                </Button>
              </span>
            </td>
          </tr>
          ),
        )}
      </tbody>
    </table>
  );

  return (
    <Group title={title} hint={hint} action={<CountChip>{values.length}</CountChip>}>
      {dialog}
      {values.length === 0 ? (
        <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
          No {title.toLowerCase()} yet.
        </p>
      ) : (
        <>
          {running.length > 0 && rows(running, false)}
          {stopped.length > 0 && (
            <>
              <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
                No longer expected. Their history stays. Paying one again, or pressing Start again, brings it back.
              </p>
              {rows(stopped, true)}
            </>
          )}
        </>
      )}

      <div className="fms-addrow">
        <span className="fms-grow">
          <TextInput
            value={adder.adding}
            onChange={adder.type}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                adder.add();
              }
            }}
            placeholder={`Add a ${singular.toLowerCase()}`}
            ariaLabel={`Add a ${singular.toLowerCase()}`}
            maxLength={80}
          />
        </span>
        <Button onClick={adder.add} disabled={!adder.adding.trim()}>Add</Button>
      </div>
      {adder.caption}
    </Group>
  );
}

/** A note is a label, not a paragraph. Long enough for a few words. */
const MAX_REMARK = 40;

/**
 * Types the app works out for itself, and therefore does not list here.
 *
 * Money Send and Transaction Fee are not things you choose. A transfer to a
 * blank destination is money sent out; a transfer to one of your own accounts
 * costs only its fee. The Add screen decides which it is from the destination
 * you pick, so listing them here would offer a choice that does not exist.
 *
 * They still appear in every ranking and total: the rows are real, the label is
 * just no longer typed. See `domain/transfers.ts`.
 */
const DERIVED_TYPES = new Set(["money send", "transaction fee"]);

const isDerived = (name: string): boolean => DERIVED_TYPES.has(name.trim().toLowerCase());

/**
 * Whether a kind of spending had to happen.
 *
 * Unmarked is a real answer and the one every kind starts on: the
 * discretionary share is worked out over the kinds that carry a mark and says
 * how many do not, rather than calling an unmarked ledger entirely essential.
 */
const NECESSITY_LABEL = {
  unmarked: "Not marked",
  essential: "Essential",
  discretionary: "Discretionary",
  emergency: "Emergency",
} as const;

const NECESSITY_KEYS = Object.keys(NECESSITY_LABEL) as (keyof typeof NECESSITY_LABEL)[];

function SpendingTypes({
  types,
  onChange,
  kind,
}: {
  types: readonly SpendingType[];
  onChange: (types: SpendingType[]) => void;
  kind: KindTools;
}) {
  const { confirm, dialog } = useConfirm();
  const renaming = useRename(kind.rename, confirm);
  const actions = useKindActions(kind, confirm);
  useOpenedOn(types.map((t) => t.name), renaming, actions);
  // The derived two are refused by the check (`checkAdd`), with the reason said.
  const adder = useAddKind(kind, (name) => onChange([...types, { name, remark: "" }]), actions.moveHere);

  const used = kind.rename.rows;

  /** The list you can edit. The derived two are not part of it. */
  const shown = types.filter((t) => !isDerived(t.name));

  return (
    <Group
      title="Spending types"
      hint={`The main list used for every ranking. Notes can be up to ${MAX_REMARK} characters.`}
      action={<CountChip>{shown.length}</CountChip>}
      wide
    >
      {dialog}

      <table className="fms-table fms-table--wide">
        <thead>
          <tr>
            <th style={{ width: 190 }}>Type</th>
            <th>What counts as this</th>
            {/* Marked kinds make the discretionary share on Insights mean something. */}
            <th style={{ width: 150 }}>Need</th>
            <th className="fms-th-right fms-shrink">Entries</th>
            <th className="fms-shrink" />
          </tr>
        </thead>
        <tbody>
          {shown.map((t) => {
            const rows = used(t.name);

            if (renaming.editing === t.name) {
              return (
                <tr key={t.name} data-name={t.name}>
                  <td>
                    <TextInput
                      value={renaming.draft}
                      onChange={renaming.type}
                      onKeyDown={renaming.keys(t.name)}
                      invalid={renaming.error !== ""}
                      ariaLabel={`New name for ${t.name}`}
                      maxLength={80}
                    />
                  </td>
                  <td className="t-caption" style={{ color: renaming.error ? "var(--over)" : "var(--ink-3)" }}>
                    {renaming.error || renaming.preview(t.name)}
                  </td>
                  <td className="t-caption" style={{ color: "var(--ink-3)" }}>
                    {NECESSITY_LABEL[t.necessity ?? "unmarked"]}
                  </td>
                  <td className="fms-td-right">
                    <span className="t-caption" style={{ color: "var(--ink-3)" }}>{entriesWord(rows)}</span>
                  </td>
                  <td>
                    <span className="fms-rowactions fms-rowactions--three">
                      <Button size="sm" variant="primary" onClick={() => void renaming.save(t.name)}>Save</Button>
                      <Button size="sm" variant="secondary" onClick={renaming.cancel}>Cancel</Button>
                    </span>
                  </td>
                </tr>
              );
            }

            return (
              <tr key={t.name} data-name={t.name}>
                <td>
                  <span className="t-body">{t.name}</span>
                </td>
                <td>
                  <DraftTextInput
                    value={t.remark}
                    onCommit={(remark) =>
                      onChange(types.map((x) => (x.name === t.name ? { ...x, remark: remark.slice(0, MAX_REMARK) } : x)))
                    }
                    maxLength={MAX_REMARK}
                    ariaLabel={`Note for ${t.name}`}
                    placeholder="A few words"
                  />
                </td>
                <td>
                  <Select
                    value={NECESSITY_LABEL[t.necessity ?? "unmarked"]}
                    ariaLabel={`Is ${t.name} essential`}
                    options={Object.values(NECESSITY_LABEL)}
                    onChange={(label) => {
                      const found = NECESSITY_KEYS.find((k) => NECESSITY_LABEL[k] === label) ?? "unmarked";
                      onChange(
                        types.map((x) =>
                          x.name === t.name
                            ? found === "unmarked"
                              ? { name: x.name, remark: x.remark }
                              : { ...x, necessity: found }
                            : x,
                        ),
                      );
                    }}
                  />
                </td>
                <td className="fms-td-right">
                  <span className="t-caption fms-kind-count" style={{ color: "var(--ink-3)" }}>{entriesWord(rows)}</span>
                </td>
                <td>
                  <span className="fms-rowactions fms-rowactions--three">
                    <Button size="sm" variant="secondary" ariaLabel={`Rename ${t.name}`} onClick={() => renaming.begin(t.name)}>
                      Rename
                    </Button>
                    {actions.canMove(t.name) && (
                      <Button size="sm" ariaLabel={`Move ${t.name} or its entries`} onClick={() => void actions.move(t.name)}>
                        Move
                      </Button>
                    )}
                    <Button size="sm" variant="danger" ariaLabel={`Remove ${t.name}`} onClick={() => void actions.remove(t.name)}>
                      Remove
                    </Button>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="fms-addrow">
        <span className="fms-grow">
          <TextInput
            value={adder.adding}
            onChange={adder.type}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                adder.add();
              }
            }}
            placeholder="Add a spending type"
            ariaLabel="Add a spending type"
            maxLength={80}
          />
        </span>
        <Button onClick={adder.add} disabled={!adder.adding.trim()}>Add</Button>
      </div>
      {adder.caption}
    </Group>
  );
}

// ── AI & data ──────────────────────────────────────────────────────────────

// ── Credit and loans ──────────────────────────────────────

const DIRECTIONS: DebtKind[] = ["payable", "receivable"];
/* "Passing through" (2026-09-17): money held for someone, or sent for someone who pays it back. */
const FORMS: DebtForm[] = ["credit-line", "term-loan", "informal", "pass-through"];

const DIRECTION_LABEL: Record<DebtKind, string> = {
  payable: "I owe it",
  receivable: "It is owed to me",
};

/**
 * Credit and loans.
 *
 * Direction and form are separate questions. Which way the money is owed does
 * not tell you whether it revolves, runs to a schedule, or is a handshake, and
 * those three need different numbers. See `domain/debtForms.ts`.
 */
function CreditLines({
  credits,
  accounts,
  settings,
  connected,
  transactions,
  onChange,
  onRename,
  onRecord,
  onSettle,
}: {
  settings: AppSettings;
  connected: ConnectedTo;
  /** The entries that carry the old name follow a rename (App's `handleRenameDebt`). */
  onRename?: ((debt: Debt, to: string) => void) | undefined;
  /** A payment on it, filled in on Add: what an archive waits for. */
  onRecord?: ((debt: Debt, effect: DebtEffect, amount: Centavos | null) => void) | undefined;
  /** What is left cleared in one step. */
  onSettle?: ((debt: Debt) => void) | undefined;
  credits: readonly Debt[];
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  onChange: (credits: Debt[]) => void;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<DebtKind>("payable");
  const [form, setForm] = useState<DebtForm>("credit-line");
  const [wallet, setWallet] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  const banks = accounts.filter((a) => !a.archived && a.kind !== "goal").map((a) => a.name);
  const positions = positionsOf(credits, transactions, today());

  const add = (): void => {
    const trimmed = name.trim();
    const bank = wallet || banks[0];
    if (!trimmed || !bank) {
      setError(banks.length === 0 ? "Add an account first: a credit line lives against one." : null);
      return;
    }
    const taken = debtNameTaken(trimmed, null, settings);
    if (taken) {
      setError(taken);
      return;
    }
    // An id of its own: a line renamed keeps the id it was made with.
    const id = freeId(makeDebtId(trimmed), credits);
    const d = defaultsFor(form);
    onChange([
      ...credits,
      {
        id,
        name: trimmed,
        kind,
        form,
        counterpartyType: d.counterpartyType,
        // A person is who it is with. A lender is its own name too, unless it is the account's bank: a card from another bank paid through one wallet is not that wallet's.
        counterparty: d.counterpartyType !== "person" && trimmed.toLowerCase().includes(bank.trim().toLowerCase()) ? bank : trimmed,
        openedDate: today(),
        wallet: bank,
        interestType: d.interestType,
        interestRate: 0,
        notes: "",
        archived: false,
      },
    ]);
    setName("");
    setError(null);
  };

  const update = (id: string, part: Partial<Debt>): void =>
    onChange(credits.map((c) => (c.id === id ? { ...c, ...part } : c)));
  // Archive and Reopen asked nothing (8 December 2026 review).
  const archive = async (c: Debt, archived: boolean): Promise<boolean> => {
    // Not with money still on it: it would leave the Debt screen and its due dates while still owed.
    if (archived && !debtClosing(c, transactions).ok) return false;
    const plans = archived ? debtConnections(c, connected).filter((x) => x.what === "Plans") : [];
    const ok = await confirm({
      title: archived ? `Archive ${c.name}?` : `Reopen ${c.name}?`,
      body: archived ? (
        <ConnectedBody
          words={`It leaves the Debt screen and the entry form. Its history stays, and Reopen brings it back.${plans.length > 0 ? " A plan still pays it:" : ""}`}
          rows={plans}
        />
      ) : (
        "It comes back on the Debt screen and in the entry form."
      ),
      confirmLabel: archived ? "Archive it" : "Reopen it",
      tone: "normal",
    });
    if (ok) update(c.id, { archived });
    return ok;
  };

  /** A line or a person renamed: the entries first, then every line that is theirs. */
  const rename = async (c: Debt, to: string): Promise<boolean> => {
    const ok = await confirm({ title: `Rename ${c.name} to ${to}?`, body: renameWords(debtConnections(c, connected)), confirmLabel: "Rename" });
    if (!ok) return false;
    onRename?.(c, to);
    onChange(renameDebt(credits, c, to));
    return true;
  };

  /** A day of the month set or cleared, with the cleared field left out (Firestore refuses `undefined`). */
  const setDay = (c: Debt, key: "billingDay" | "dueDay", value: string): void => {
    const { [key]: _old, ...rest } = c;
    const day = dayOfChoice(value);
    onChange(credits.map((x) => (x.id === c.id ? (day === undefined ? (rest as Debt) : { ...rest, [key]: day }) : x)));
  };
  /** When it is due: a day of the month or days after the bill closes, the other cleared (Firestore refuses `undefined`). */
  const setDue = (c: Debt, value: string): void => {
    const { dueDay: _d, dueAfterDays: _a, ...rest } = c;
    const rule = dueOfChoice(value);
    onChange(credits.map((x) => (x.id === c.id ? ({ ...rest, ...rule } as Debt) : x)));
  };
  /**
   * A line a lender bills and that is still in use: a credit line or a loan
   * from an institution, not a person or money held for one. An archived
   * line takes no new bills, so it has no days to set.
   */
  const billed = (c: Debt): boolean =>
    !c.archived && c.kind === "payable" && c.form !== "pass-through" && c.form !== "informal" && c.counterpartyType !== "person";

  /*
   * ── How often each of these is done ─────────────────────────────────────
   *
   * 3 October 2026, the owner, over a settled loan that filled a phone screen
   * with two dropdowns, a green Reopen and a Remove: "fix this more suitable
   * and faster to use ... study how this will be used. How often will I
   * remove an entry or update".
   *
   *   Read what is owed            every visit       the row itself
   *   Archive one that is settled  when it is paid   one tap on the row
   *   Set the bill days            once per line     open the row
   *   Change form or account       almost never      open the row
   *   Reopen an archived one       almost never      the archived fold
   *   Remove one                   only a mistake    open the row, and only
   *                                                  when nothing is filed
   *
   * So a row is one line to read, the rest opens on a tap, and only what
   * changes the meaning of money already recorded asks first: the form.
   * Archive, reopen and a new account are undone the way they were done.
   */
  const confirmUpdate = async (
    c: Debt,
    part: Partial<Debt>,
    title: string,
    body: string,
    label: string,
    tone: "normal" | "danger" = "normal",
  ): Promise<void> => {
    const ok = await confirm({ title, body, confirmLabel: label, tone });
    if (ok) update(c.id, part);
  };

  // The bin counted: an entry put back would be filed against a line no longer there.
  const filedOn = (c: Debt): number => transactions.filter((t) => t.debtId === c.id).length;
  const holdsOn = (c: Debt): number => filedOn(c) + connected.binned.filter((t) => t.debtId === c.id).length + connected.plans.filter((p) => p.status === "open" && p.debtId === c.id).length;

  const remove = async (c: Debt): Promise<void> => {
    // Only offered when nothing is filed against it (`CreditRow`); checked again here all the same.
    if (holdsOn(c) > 0) return;
    const ok = await confirm({
      title: `Remove \u201c${c.name}\u201d?`,
      body: "Nothing is filed against it, so nothing is lost. It disappears from the Debt screen and from the entry form.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (ok) {
      onChange(credits.filter((x) => x.id !== c.id));
      setOpenId(null);
    }
  };

  const [openId, setOpenId] = useState<string | null>(null);
  const [foldOpen, setFoldOpen] = useState<Record<string, boolean>>({});
  // Opened from the chat on one line (`SettingsFocus`): its row, open, with a new name waiting when one was said.
  const focus = useContext(SettingsFocus);
  const focused = focus?.what === "debt" ? credits.find((c) => c.name === focus.name) : undefined;
  useEffect(() => {
    if (focus?.act === "add" && focus.what === "debt") {
      // "Open a new card with Acme": its name in the box that adds one.
      setName(focus.name);
      setKind("payable");
      setForm("credit-line");
      requestAnimationFrame(() => {
        const box = document.getElementById("debt-add-name");
        box?.scrollIntoView({ block: "center" });
        box?.focus({ preventScroll: true });
      });
      return;
    }
    if (!focused) return;
    setOpenId(focused.id);
    if (focused.archived) setFoldOpen((f) => ({ ...f, [focused.kind === "payable" ? "owed" : "owing"]: true }));
    showRow(focused.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  const owed = credits.filter((c) => c.kind === "payable");
  const owing = credits.filter((c) => c.kind === "receivable");

  const row = (c: Debt): React.ReactNode => {
    const position = positions.find((x) => x.debt.id === c.id);
    const shape = c.form ?? "credit-line";
    const outstanding = position?.outstanding ?? 0;
    const used = filedOn(c);
    const held = holdsOn(c);
    const closing = debtClosing(c, transactions);
    /*
     * Paid back, so what is left to do with it is put it away: a loan to or
     * from a person, money on someone's behalf, a bank loan repaid. Never a
     * credit line: it is drawn on again and again, and at nothing owed it is
     * waiting for the next draw, not finished. Maya Credit at PHP 0.00 was
     * offered Archive as "settled" (3 October 2026).
     */
    const settled = !c.archived && shape !== "credit-line" && outstanding === 0 && used > 0;
    const days = billed(c)
      ? [c.billingDay ? `bill closes the ${choiceOfDay(c.billingDay)}` : "", dueWords(c)].filter(Boolean)
      : [];
    // The figure is on the right already; the line says only what it adds: a limit's room, a loan's months.
    const said = position ? headline(position, today(), formatMoney, creditRoom(c, transactions, today())?.used) : "";
    const status = [
      DEBT_FORM_LABEL[shape],
      c.archived ? (outstanding !== 0 ? "archived, not settled" : "archived") : settled ? "settled" : said.endsWith(" outstanding") ? "" : said,
      ...days,
    ]
      .filter(Boolean)
      .join(" \u00b7 ");
    const open = openId === c.id;
    const bodyId = `credit-${c.id}`;
    return (
      <li key={c.id} data-name={c.name} className={c.archived ? "fms-creditrow fms-creditrow--archived" : "fms-creditrow"}>
        <div className="fms-creditrow-line">
          <button
            type="button"
            className="fms-creditrow-head"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpenId(open ? null : c.id)}
          >
            <span className="fms-creditrow-text">
              <span className="t-body fms-truncate">{c.name}</span>
              <span className="t-micro fms-creditrow-status">{status}</span>
            </span>
            <Money
              value={outstanding}
              size="s"
              tone={outstanding > 0 ? (c.kind === "payable" ? "var(--flow-debt-text)" : "var(--ok)") : "var(--ink-3)"}
            />
            <span className="fms-creditrow-chev" aria-hidden>
              <Icon name="chevronDown" size={18} />
            </span>
          </button>
          {/* The one thing done often: putting away what is settled, without opening it. */}
          {settled && (
            <Button size="sm" variant="secondary" onClick={() => void archive(c, true)}>
              Archive
            </Button>
          )}
        </div>

        {open && (
          <div id={bodyId} className="fms-creditrow-body">
            <NameField name={c.name} start={focused?.id === c.id && focus?.act === "rename" ? focus.to : undefined} problem={(to) => debtNameTaken(to, c, settings)} onRename={(to) => rename(c, to)} />
            <div className="fms-creditrow-fields">
              <Field label="Form" help={debtExplanation(c.kind, shape)}>
                <Select
                  value={DEBT_FORM_LABEL[shape]}
                  ariaLabel={`Form of ${c.name}`}
                  onChange={(label) => {
                    const found = FORMS.find((f) => DEBT_FORM_LABEL[f] === label);
                    if (!found || found === shape) return;
                    void confirmUpdate(
                      c,
                      { form: found, ...defaultsFor(found) },
                      `Change ${c.name} to ${DEBT_FORM_LABEL[found]}?`,
                      [debtExplanation(c.kind, found), formChangeSays(c, found, transactions)].filter(Boolean).join(" "),
                      "Change it",
                    );
                  }}
                  options={FORMS.map((f) => DEBT_FORM_LABEL[f])}
                />
              </Field>
              <Field label="Account" help="New entries use this account. Existing entries keep theirs.">
                <Select
                  value={c.wallet}
                  ariaLabel={`Account for ${c.name}`}
                  onChange={(bank) => {
                    // The account the money moves through. Who the lender or the person is stays.
                    if (bank !== c.wallet) update(c.id, { wallet: bank });
                  }}
                  options={banks.includes(c.wallet) ? banks : [c.wallet, ...banks]}
                />
              </Field>
              {/*
                The day the bill closes and the day it is due, on a line a
                lender bills: each lender sets its own, so nothing is assumed
                (owner, 27 September 2026: "Maya credit my personal billing
                date is 6 of the months. every bank is different").
              */}
              {billed(c) && (
                // The two days side by side on every screen: short figures, read together.
                <div className="fms-creditrow-days">
                  <Field label={BILL_CLOSES}>
                    <Select
                      value={choiceOfDay(c.billingDay)}
                      ariaLabel={`Day the bill closes for ${c.name}`}
                      onChange={(v) => setDay(c, "billingDay", v)}
                      options={BILL_DAY_CHOICES}
                    />
                  </Field>
                  <Field label={PAYMENT_DUE}>
                    <Select
                      value={dueChoiceOf(c)}
                      ariaLabel={`When the payment is due for ${c.name}`}
                      onChange={(v) => setDue(c, v)}
                      options={dueChoices(Boolean(c.billingDay))}
                    />
                  </Field>
                </div>
              )}
            </div>
            {billed(c) && (
              <p className="t-caption fms-creditrow-note">
                {sameDayNote(c.name, c.billingDay, c.dueDay, c.dueAfterDays) || BILL_DAYS_EXPLAINED}
              </p>
            )}

            <div className="fms-creditrow-foot">
              <span className="t-caption fms-creditrow-note">
                {!c.archived && !closing.ok
                  ? `${closing.reason} It can be archived once that is done. ${closing.fix}`
                  : used > 0
                    ? `${used} ${used === 1 ? "entry is" : "entries are"} filed against it, so it is archived rather than removed.`
                    : held > 0
                      ? "An entry in the bin or a plan still names it, so it is archived rather than removed."
                      : "Nothing is filed against it yet."}
              </span>
              <span className="fms-creditrow-actions">
                {held === 0 && (
                  <Button size="sm" variant="ghost" tone="danger" onClick={() => void remove(c)}>
                    Remove
                  </Button>
                )}
                {!c.archived && !closing.ok ? (
                  closing.balance < 0 ? (
                    onSettle && (
                      <Button size="sm" variant="secondary" onClick={() => onSettle(c)}>
                        Clear it
                      </Button>
                    )
                  ) : (
                    onRecord && (
                      <Button size="sm" variant="secondary" onClick={() => onRecord(c, c.kind === "payable" ? "repay" : "collect", closing.balance)}>
                        {c.form === "pass-through" && c.kind === "payable" ? "Record it given" : c.kind === "payable" ? "Record a payment" : "Record it paid back"}
                      </Button>
                    )
                  )
                ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void archive(c, !c.archived).then((ok) => {
                      if (ok) setOpenId(null);
                    })
                  }
                >
                  {c.archived ? "Reopen" : "Archive"}
                </Button>
                )}
              </span>
            </div>
          </div>
        )}
      </li>
    );
  };

  const section = (key: string, title: string, hint: string, rows: readonly Debt[]): React.ReactNode => {
    const live = rows.filter((c) => !c.archived);
    const put = rows.filter((c) => c.archived);
    const fold = foldOpen[key] ?? false;
    return (
      <Group title={title} hint={hint} action={<CountChip>{live.length}</CountChip>} wide>
        {live.length === 0 ? (
          // One quiet line, not a block: nothing open is the usual state of a list like this.
          <p className="t-caption fms-creditempty">{key === "owed" ? "You owe nothing right now. Add a credit line or loan below." : "Nobody owes you anything right now. Lending money in Add puts them here."}</p>
        ) : (
          <ul className="fms-creditlist">{live.map(row)}</ul>
        )}
        {/* Settled and put away: kept for their history, out of the way until wanted. */}
        {put.length > 0 && (
          <>
            <button
              type="button"
              className="t-caption fms-creditfold"
              aria-expanded={fold}
              onClick={() => setFoldOpen((f) => ({ ...f, [key]: !fold }))}
            >
              <span>Archived ({put.length})</span>
              <span className="fms-creditrow-chev" aria-hidden>
                <Icon name="chevronDown" size={16} />
              </span>
            </button>
            {fold && <ul className="fms-creditlist">{put.map(row)}</ul>}
          </>
        )}
      </Group>
    );
  };

  return (
    <>
      {dialog}

      {section("owed", "What I owe", "Money you have to pay back. It comes off your net worth.", owed)}

      {section("owing", "What is owed to me", "Money you lent out. It is still yours, so it counts towards your net worth.", owing)}

      <Group title="Add one" hint="Two questions: who owes whom, and what kind of debt" wide>
        <div className="fms-addrow" style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
          <span className="fms-grow">
            <TextInput
              id="debt-add-name"
              value={name}
              onChange={(v) => { setName(v); setError(null); }}
              placeholder="A credit card, a bank loan, money lent to a friend"
            />
          </span>
          <span style={{ width: 175 }}>
            <Select
              value={DIRECTION_LABEL[kind]}
              ariaLabel="Which way is it owed"
              onChange={(label) => {
                const found = DIRECTIONS.find((k) => DIRECTION_LABEL[k] === label);
                if (found) setKind(found);
              }}
              options={DIRECTIONS.map((k) => DIRECTION_LABEL[k])}
            />
          </span>
          <span style={{ width: 165 }}>
            <Select
              value={DEBT_FORM_LABEL[form]}
              ariaLabel="What shape is it"
              onChange={(label) => {
                const found = FORMS.find((f) => DEBT_FORM_LABEL[f] === label);
                if (found) setForm(found);
              }}
              options={FORMS.map((f) => DEBT_FORM_LABEL[f])}
            />
          </span>
          <span style={{ width: 165 }}>
            <Select
              value={wallet || (banks[0] ?? "")}
              ariaLabel="Which account"
              onChange={setWallet}
              options={banks}
              placeholder={banks.length === 0 ? "No accounts yet" : undefined}
            />
          </span>
          <Button variant="primary" onClick={add} disabled={!name.trim() || banks.length === 0}>
            Add
          </Button>
        </div>

        <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-2)" }}>
          <strong>{debtLabel(kind, form)}.</strong> {debtExplanation(kind, form)}
        </p>

        {error && (
          <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--over)" }}>{error}</p>
        )}
      </Group>
    </>
  );
}

// ── Alerts ────────────────────────────────────────────────

/** ₱50,000: above this a "low balance" warning would fire on every wallet. */
const MAX_LOW_BALANCE = 5_000_000;

function AlertsSection({
  settings,
  patch,
}: {
  settings: AppSettings;
  patch: (part: Partial<AppSettings>) => void;
}) {
  const low = settings.lowBalanceThreshold;
  const { confirm, dialog } = useConfirm();

  /**
   * Commits on a question, not on a keystroke.
   *
   * This one number decides what the dashboard warns about, and setting it to
   * zero silently turns the warning off entirely.
   */
  /*
   * Typed here, asked about once on Set. The box called this on every
   * keystroke, so typing 500 asked about ₱5.00 first, then ₱50.00 (21
   * December 2026 Settings review).
   */
  const [typedLow, setTypedLow] = useState<Centavos | null>(low);
  useEffect(() => setTypedLow(low), [low]);
  const lowChanged = clampLow(typedLow) !== low;
  const setLow = (v: Centavos | null): void => {
    const next = clampLow(v);
    if (next === low) return;
    void (async () => {
      const ok = await confirm({
        title: next === 0 ? "Turn the low balance warning off?" : `Warn below \u20b1${formatAmount(next)}?`,
        body:
          next === 0
            ? "No wallet will be flagged on the dashboard, however low it gets."
            : `Spending wallets under \u20b1${formatAmount(next)} will show on the dashboard.`,
        confirmLabel: next === 0 ? "Turn it off" : "Set it",
        ...(next === 0 ? { tone: "danger" as const } : {}),
      });
      if (ok) patch({ lowBalanceThreshold: next });
      else setTypedLow(low);
    })();
  };

  return (
    <>
      {dialog}

      <Group title="Low balance" hint="Warns you when a spending wallet runs low">
        <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-end", flexWrap: "wrap" }}>
          <span style={{ width: 160 }}>
            <Field label="Warn below" htmlFor="low-balance">
              <AmountInput id="low-balance" value={typedLow} onChange={setTypedLow} />
            </Field>
          </span>
          {lowChanged && (
            <span style={{ display: "flex", gap: "var(--space-2)", marginBottom: "var(--space-3)" }}>
              <Button size="sm" variant="primary" onClick={() => setLow(typedLow)}>
                Set
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setTypedLow(low)}>
                Keep ₱{formatAmount(low)}
              </Button>
            </span>
          )}
          <p className="t-caption" style={{ margin: "0 0 var(--space-3)", color: "var(--ink-3)", flex: "1 1 200px" }}>
            Set ₱0 to turn it off. The highest you can set is ₱{formatAmount(MAX_LOW_BALANCE)}.
          </p>
        </div>

        <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
          {low === 0
            ? "Off. No wallet will be flagged."
            : `Spending wallets under ₱${formatAmount(low)} show on the dashboard.`}
        </p>
      </Group>

      {/*
        A short note after spending is saved, when it takes the month past its
        budget or a limit you set (domain/spendNote.ts). Calm by design: said
        once, never about a need once the month is already over.
      */}
      <Group title="Notes after spending" hint="A short note when a purchase takes the month over its budget or a limit">
        <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-start", justifyContent: "space-between" }}>
          <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)", flex: "1 1 auto" }}>
            {settings.budgetNotes === false
              ? "Off. Saving an entry shows only that it was saved."
              : "On. Each note shows once a month. Needs such as food, fuel and bills are counted but never flagged, and no note shows once the month is already over."}
          </p>
          <Switch checked={settings.budgetNotes !== false} label="Notes after spending" onChange={(v) => patch({ budgetNotes: v })} />
        </div>
      </Group>

      <Group title="Always on" hint="These checks always run">
        <dl className="fms-deflist">
          <dt className="t-body">Budget overrun</dt>
          <dd className="t-caption" style={{ color: "var(--ink-2)", margin: 0 }}>
            A month past its budget
          </dd>
          <dt className="t-body">Rows needing review</dt>
          <dd className="t-caption" style={{ color: "var(--ink-2)", margin: 0 }}>
            Money that left a wallet without counting as spending
          </dd>
          <dt className="t-body">Debt due</dt>
          <dd className="t-caption" style={{ color: "var(--ink-2)", margin: 0 }}>
            An open credit line with a balance
          </dd>
        </dl>
        <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
          These report only. Nothing here edits your ledger.
        </p>
      </Group>
    </>
  );
}

const clampLow = (v: Centavos | null): Centavos =>
  v === null ? 0 : Math.min(Math.max(v, 0), MAX_LOW_BALANCE);

// ── AI ───────────────────────────────────────────────────

const AI_FEATURES: { key: keyof AiSettings["features"]; label: string; what: string }[] = [
  { key: "alerts", label: "Finance alerts", what: "Sums up the flagged items on the Dashboard" },
  { key: "notes", label: "Budget notes", what: "Words the note after spending; off, the app words it itself" },
  { key: "forecast", label: "Forecast", what: "Explains the Budget screen's forecast when you ask; off, the app explains it itself" },
  { key: "insightSummary", label: "Insight summary", what: "Describes the month on the Insights screen" },
  {
    key: "descriptions",
    label: "Transaction descriptions",
    what: "Fills the Suggest button on the Add screen, for items with no history",
  },
  {
    key: "chat",
    label: "Ask",
    what: "The conversation beside the Add form. Reads your figures and your entries; it can only propose",
  },
  {
    key: "capture",
    label: "Reading photos and files",
    what: "Turns a receipt or a statement into rows you check and add. Sends the picture to the provider",
  },
];

/** Model ids are short; anything longer is a paste accident. */
const MAX_MODEL_LENGTH = 80;

const AUTOMATIC = "Automatic (the strongest available, any provider)";

/** The first of each provider in the endpoint's order, three at most: the models a question asks together (`spreadProviders`). */
function firstOfEach(chain: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of chain) {
    const provider = id.split(":")[0] ?? "";
    if (seen.has(provider)) continue;
    seen.add(provider);
    out.push(id);
    if (out.length === 3) break;
  }
  return out;
}

/**
 * Which model answers, picked from what the provider offers right now.
 *
 * ── Why this is not a text box any more ─────────────────────────────────
 *
 * It was a text box, filled by default with a model Groq had retired, and
 * what was typed in it was never sent: the endpoint built its own list and
 * used that. So the setting changed nothing, whatever was chosen, and the
 * owner said so on 26 September 2026 ("make sure it actually works"). The
 * choice is sent with every question now and tried first, and the list
 * comes from the providers, so it cannot name a model that is not there.
 *
 * Where the list cannot be fetched (no session, or the local dev server,
 * which has no endpoint) the box is typed into as before.
 */
function ModelPicker({
  provider,
  model,
  disabled,
  onPick,
}: {
  provider: AiProvider;
  model: string;
  disabled: boolean;
  onPick: (model: string) => void;
}) {
  const [offer, setOffer] = useState<ModelsOnOffer | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void modelsOnOffer().then((found) => {
      if (live) setOffer(found);
    });
    return () => {
      live = false;
    };
  }, []);

  const listed =
    provider === "groq"
      ? offer?.groq ?? []
      : provider === "openrouter"
        ? offer?.openrouter ?? []
        : provider === "gemini"
          ? offer?.gemini ?? []
          : provider === "workers"
            ? offer?.workers ?? []
            : [];
  const chosenIsOffered = model !== "" && listed.includes(model);
  const answering = chosenIsOffered ? `${provider}:${model}` : offer?.chain[0];
  const setUp = provider === "groq" || provider === "openrouter" || provider === "gemini" || provider === "workers" ? offer?.configured[provider] !== false : true;

  if (!offer) {
    return (
      <Field
        label="Model"
        help={
          offer === undefined
            ? "Asking the provider what it offers."
            : "The list of models could not be fetched here. Leave it empty for Automatic, or type a model exactly as the provider spells it."
        }
      >
        <DraftTextInput value={model} disabled={disabled} onCommit={onPick} ariaLabel="Model" placeholder="Automatic" />
      </Field>
    );
  }

  return (
    <Field
      label="Model"
      help={
        !setUp
          ? `${AI_PROVIDER_LABEL[provider]} is not set up in Cloudflare yet (${provider === "workers" ? "the Workers AI binding named AI" : "its key"}), so Automatic is answering${answering ? `: ${modelLabel(answering)}` : ""}.`
          : model !== "" && !chosenIsOffered
            ? `${model} is not offered by ${AI_PROVIDER_LABEL[provider]} now, so Automatic is answering${answering ? `: ${modelLabel(answering)}` : ""}.`
            : answering
              ? `${
                  chosenIsOffered
                    ? `Answering now: ${modelLabel(answering)}. If it is busy the next one on the list answers, and the answer says which.`
                    : `Asked at once now, the strongest of each provider: ${firstOfEach(offer.chain).map(modelLabel).join(", ")}. The strongest that answers in time is used, and the answer says which.`
                } ${providersSetUp(offer.configured)}`
              : `No model is reachable. Check the keys in Cloudflare. ${providersSetUp(offer.configured)}`
      }
    >
      <Select
        value={chosenIsOffered ? model : AUTOMATIC}
        disabled={disabled}
        onChange={(picked) => onPick(picked === AUTOMATIC ? "" : picked)}
        options={[AUTOMATIC, ...listed]}
        searchable={listed.length > 8}
      />
    </Field>
  );
}

function AiSection({
  settings,
  patch,
  transactions,
  budgets,
  reference,
  signedInUid,
}: {
  settings: AppSettings;
  patch: (part: Partial<AppSettings>) => void;
  /** Where the conversation is stored. Null in local mode. */
  signedInUid: string | null;
  transactions: readonly Transaction[];
  budgets: Budgets;
  reference: ReferenceLists;
}) {
  const tryOut = useAi({ settings, transactions, budgets, reference, feature: "tryout" });
  const ai = settings.ai;
  const setAi = (part: Partial<AiSettings>): void => patch({ ai: { ...ai, ...part } });
  const off = !ai.enabled;
  const limits = imageLimits(ai);
  const { confirm, dialog } = useConfirm();

  /** Every switch and picker here asks first. */
  const ask = async (
    title: string,
    body: string,
    confirmLabel: string,
    part: Partial<AiSettings>,
    tone: "normal" | "danger" = "normal",
  ): Promise<void> => {
    const ok = await confirm({ title, body, confirmLabel, tone });
    if (ok) setAi(part);
  };

  /** The same question whichever control asks it: the switch or the button. */
  const toggle = (enabled: boolean): void =>
    void ask(
      enabled ? "Turn AI on?" : "Turn AI off?",
      enabled
        ? "The app may send figures it has already calculated to the provider you pick. Nothing leaves this device until you turn this on."
        : "Every AI chat and AI card disappears, on the phone and on the computer, and nothing is sent anywhere. Your ledger and every figure stay exactly as they are.",
      enabled ? "Turn it on" : "Turn it off",
      { enabled },
      enabled ? "normal" : "danger",
    );

  return (
    <>
      {dialog}

      <Group
        title="AI assistant"
        hint="Reads receipts, answers questions and drafts entries you confirm"
        action={
          /*
           * The switch says what it is set to.
           *
           * A bare grey switch at the top of an otherwise empty screen was the
           * only sign of the state, and on a phone it read as a control that
           * had not loaded yet.
           *
           * Only while it is on. Off, the screen had an "Off" pill and a switch
           * in the corner and a "Turn on AI" button under the list: two
           * controls for one decision, a hand's width apart. The button stays,
           * because it sits under what turning it on would bring.
           */
          off ? undefined : (
            <div className="fms-aiswitch">
              <StatusPill status="ok">On</StatusPill>
              <Switch checked={ai.enabled} label="Enable AI" onChange={toggle} />
            </div>
          )
        }
      >
        {off ? (
          /*
           * What switched off looks like.
           *
           * It was a switch and two captions at the top of an empty screen,
           * which looked like a page that had failed to load rather than a
           * feature at rest. This says what is off, what turning it on would
           * bring back, and offers the one thing there is to do.
           */
          <div className="fms-aioff">
            <p className="t-body fms-aioff-lead">
              No chat and no AI cards, on the phone or on the computer, and nothing is sent
              anywhere. The ledger and every figure work exactly the same without it.
            </p>

            <div className="fms-notebox fms-aioff-box">
              <div className="t-label" style={{ color: "var(--ink-2)" }}>
                Turning it on adds
              </div>
              <ul className="fms-aioff-list t-body">
                <li>A chat beside the Add form, and a chat button on every other screen</li>
                <li>An AI tab on the phone</li>
                <li>A short read of what needs attention on the Dashboard and of the month on Insights</li>
                <li>Receipts and statements read into rows you check before adding</li>
              </ul>
            </div>

            <Button variant="primary" onClick={() => toggle(true)} iconLeft={<Icon name="ai" size={18} />}>
              Turn on AI
            </Button>

            <p className="t-caption fms-aioff-note">
              Even on, nothing is added, changed or deleted until you press the button on its card.
              Every number it repeats was calculated here first.
            </p>
          </div>
        ) : (
          <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
            Nothing is added, changed or deleted until you press the button on its card. Every
            number it repeats was calculated here first.
          </p>
        )}
      </Group>

      {/*
        Off means gone, here as everywhere else. The settings for a switched
        off feature used to sit greyed out under it, which read as a broken
        screen rather than a switched off one.
      */}
      {!off && (
      <>
      <Group title="Model" hint="Which service answers">
        <div style={{ display: "grid", gap: "var(--space-3)" }}>
          <Field
            label="Provider"
            help={
              ai.model
                ? "Its model below is asked first; every other provider is still used when it is busy or slow."
                : "With the model on Automatic this changes nothing: every provider is asked, the strongest of each at once, and the strongest that answers in time is used. Pick a model below to put one first."
            }
          >
            <Select
              value={`${AI_PROVIDER_LABEL[ai.provider]}${AI_CONNECTED_PROVIDERS.includes(ai.provider) ? "" : " (not connected)"}`}
              disabled={off}
              onChange={(label) => {
                const provider = AI_CONNECTED_PROVIDERS.find((x) => AI_PROVIDER_LABEL[x] === label);
                if (!provider || provider === ai.provider) return;
                void ask(
                  `Use ${AI_PROVIDER_LABEL[provider]} first?`,
                  `The model goes back to Automatic, the best free one ${AI_PROVIDER_LABEL[provider]} offers right now. Its key has to be set in Cloudflare.`,
                  "Switch",
                  { provider, model: AI_DEFAULT_MODEL[provider] },
                );
              }}
              options={AI_CONNECTED_PROVIDERS.map((x) => AI_PROVIDER_LABEL[x])}
            />
          </Field>

          <ModelPicker provider={ai.provider} model={ai.model} disabled={off} onPick={(model) => setAi({ model: model.slice(0, MAX_MODEL_LENGTH) })} />

          <Field label="Tone" help={AI_TONE_HINT[ai.tone]}>
            <Select
              value={ai.tone}
              disabled={off}
              onChange={(tone) => setAi({ tone: tone as AiTone })}
              options={["brief", "plain", "detailed"]}
            />
          </Field>
        </div>
      </Group>

      <Group title="Where it is used" hint="Turn each part on or off separately">
        <table className="fms-table">
          <tbody>
            {AI_FEATURES.map((f) => (
              <tr key={f.key}>
                <td>
                  <div className="t-body">{f.label}</div>
                  <div className="t-caption" style={{ color: "var(--ink-3)" }}>{f.what}</div>
                </td>
                <td className="fms-td-right" style={{ width: 60 }}>
                  <Switch
                    checked={ai.features[f.key] !== false}
                    label={f.label}
                    onChange={(v) =>
                      void ask(
                        v
                          ? `Use AI for ${f.label.toLowerCase()}?`
                          : `Stop using AI for ${f.label.toLowerCase()}?`,
                        v
                          ? `${f.what}. It runs only while you are on that screen.`
                          : "That screen goes back to plain wording.",
                        v ? "Use it" : "Stop",
                        { features: { ...ai.features, [f.key]: v } },
                        v ? "normal" : "danger",
                      )
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Group>

      {/*
        What a message may carry.

        The client refuses an oversized file by name with its size, which is
        the version worth reading. The endpoint keeps its own ceiling
        regardless: a limit set here is a preference, never a control.
      */}
      <Group title="Photos and files" hint="What one message can include">
        <div className="fms-addrow">
          <label className="t-caption" style={{ color: "var(--ink-2)" }}>
            Most files in one message
            <input
              className="t-body fms-input"
              type="number"
              inputMode="numeric"
              min={IMAGE_BOUNDS.maxCount.min}
              max={IMAGE_BOUNDS.maxCount.max}
              value={limits.maxCount}
              disabled={off}
              onChange={(e) =>
                setAi({ image: { ...ai.image, maxCount: Number(e.target.value) } })
              }
              style={{ display: "block", marginTop: 4, width: 90 }}
            />
          </label>
          <label className="t-caption" style={{ color: "var(--ink-2)" }}>
            Largest picture sent, in MB
            <input
              className="t-body fms-input"
              type="number"
              inputMode="numeric"
              min={IMAGE_BOUNDS.maxSizeMB.min}
              max={IMAGE_BOUNDS.maxSizeMB.max}
              value={limits.maxSizeMB}
              disabled={off}
              onChange={(e) =>
                setAi({ image: { ...ai.image, maxSizeMB: Number(e.target.value) } })
              }
              style={{ display: "block", marginTop: 4, width: 90 }}
            />
          </label>
        </div>
        <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--ink-3)" }}>
          A photo of any size can be attached. It is shrunk on this device until it fits before
          anything is sent, and nothing is stored: it is read and let go. Five is what the free vision
          models accept in one request.
        </p>
      </Group>

      <Group title="Try it" hint="Sends a real test request using your figures" wide>
        <p className="t-body" style={{ margin: "0 0 var(--space-3)", color: "var(--ink-2)" }}>
          This sends the same summary every other screen sends, so whatever comes back tells you
          exactly what the AI can and cannot see.
        </p>

        <div className="fms-addrow">
          <Button variant="primary" loading={tryOut.loading} onClick={() => void tryOut.run("summary")}>
            Summarise this month
          </Button>
          <Button onClick={() => void tryOut.run("patterns")}>Look for a pattern</Button>
          {tryOut.answer && <Button onClick={tryOut.clear}>Clear</Button>}
        </div>

        {tryOut.answer && (
          <div style={{ marginTop: "var(--space-3)" }}>
            <AiAnswerView answer={tryOut.answer} />
          </div>
        )}
      </Group>

      <AiMemoryGroup uid={signedInUid} transactions={transactions} />

      <AiLearningGroup uid={signedInUid} reference={reference} />

      <AiHistoryGroup uid={signedInUid} />

      <Group title="API key" hint="Not stored in the app, for security">
        <Alert status="info" title="The key goes in Cloudflare, not in this app">
          A browser app has to hand the key to the browser, which puts it in devtools and in every
          export. Set <code>GROQ_API_KEY</code> or <code>OPENROUTER_API_KEY</code> under Cloudflare
          → Pages → Settings → Environment variables, then redeploy. The app calls them through a
          server function and never sees the value.
        </Alert>

        <Alert status="info" title="When the model cannot answer">
          With no key, or when every free model is busy, the assistant says &quot;The AI model is not
          working. Please try again.&quot; and shows the reason underneath. It never guesses an
          answer.
        </Alert>
      </Group>
      </>
      )}
    </>
  );
}

// ── Appearance ─────────────────────────────────────────────

const THEMES: { id: ThemePreference; label: string; hint: string }[] = [
  { id: "light", label: "Light", hint: "Always light" },
  { id: "dark", label: "Dark", hint: "Always dark" },
  { id: "system", label: "System", hint: "Follows your device" },
];

function AppearanceSection({
  settings,
  patch,
}: {
  settings: AppSettings;
  patch: (part: Partial<AppSettings>) => void;
}) {
  const choose = (theme: ThemePreference): void => {
    setThemePreference(theme);
    patch({ theme });
  };

  return (
    <Group title="Theme" hint="Applies immediately and syncs with your settings">
      <div className="fms-segmented" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <button
            key={t.id}
            role="radio"
            aria-checked={settings.theme === t.id}
            onClick={() => choose(t.id)}
            className={`fms-seg ${settings.theme === t.id ? "t-body-strong" : "t-body"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
        {THEMES.find((t) => t.id === settings.theme)?.hint}
      </p>
    </Group>
  );
}

// ── Data ──────────────────────────────────────────────────

function DataSection({
  transactions,
  deleted,
  budgets,
  settings,
  storeName,
  quota,
  onExport,
  onBackup,
  onSaveBackup,
  onRestore,
  onChangeSettings,
  signedInUid,
  ledgerSource,
  uploading,
  onUpload,
}: {
  transactions: readonly Transaction[];
  deleted: readonly Transaction[];
  budgets: Readonly<Record<string, unknown>>;
  settings: AppSettings;
  storeName: string;
  quota: number;
  onExport: () => void;
  onBackup: () => Promise<BackupOutcome>;
  onSaveBackup: (file: BackupFile) => "saved" | "waiting" | void;
  onRestore: (backup: Backup, mode: RestoreMode | "clean") => void;
  onChangeSettings: (next: AppSettings) => void;
  signedInUid?: string | undefined;
  ledgerSource?: "seed" | "live" | undefined;
  uploading?: boolean | undefined;
  onUpload?: (() => void) | undefined;
}) {
  const { confirm, dialog } = useConfirm();
  /*
   * Download backup: preparing, ready for one more tap, saved, failed or let
   * go, kept outside this tab so leaving and coming back keeps it
   * (`data/backupJob.ts`), and let go once it stops being the system as it
   * stands (`domain/backupReady.ts`).
   */
  const job = useBackupJob();
  const backingUp = job.phase === "preparing";
  const markNow = useMemo(() => ledgerMark({ transactions, deleted, budgets, settings }), [transactions, deleted, budgets, settings]);
  const [clock, setClock] = useState(() => Date.now());
  const standing = job.phase === "ready" ? readyStanding(job.madeAt, job.mark, clock, markNow) : null;
  useEffect(() => {
    if (!standing) return;
    if (standing.kind !== "fresh") {
      expireReadyBackup(standing.kind);
      return;
    }
    // Woken when it runs out, and each minute so the time left stays true.
    const wait = Math.max(1_000, Math.min(60_000, standing.until - Date.now()));
    const t = window.setTimeout(() => setClock(Date.now()), wait);
    return () => window.clearTimeout(t);
  }, [standing]);
  const makeBackup = (): void => {
    setClock(Date.now());
    void startBackup(onBackup, markNow);
  };
  const timeOf = (at: number): string => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const [picked, setPicked] = useState<Validation | null>(null);
  const [reading, setReading] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  /**
   * The three records nothing was measuring.
   *
   * The panel says it measures what is actually stored, and left out the
   * activity trail, the conversation and the assistant's own record. On this
   * database that is 604 documents against 451 transactions: more rows than
   * the ledger it claimed to be measuring.
   *
   * Read here rather than passed in, so the figure cannot drift from the
   * collections it describes, and so it is right whether the caller
   * remembered to thread them through or not.
   */
  const [logs, setLogs] = useState<{
    activity: readonly unknown[];
    chat: readonly unknown[];
    ai: readonly unknown[];
  }>({ activity: [], chat: [], ai: [] });

  useEffect(() => {
    let live = true;
    const uid = signedInUid ?? null;
    void Promise.all([
      activityStore(uid).recent(),
      chatStore(uid).recent(),
      aiLogStore(uid).recent(),
    ])
      .then(([activity, chat, ai]) => {
        if (live) setLogs({ activity, chat, ai });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [signedInUid]);

  const report = useMemo(
    () =>
      measureStorage({
        transactions,
        deleted,
        accounts: settings.accounts,
        credits: settings.credits,
        budgets,
        activity: logs.activity,
        chat: logs.chat,
        ai: logs.ai,
        categories: [
          ...settings.bills,
          ...settings.subscriptions,
          ...settings.revenueCategories,
          ...settings.spendingTypes,
        ],
        quota,
      }),
    [transactions, deleted, budgets, settings, quota],
  );

  /**
   * Offered only in the state that actually needs it: rows exist, accounts do
   * not. Showing a "rebuild" button next to a healthy list would invite
   * someone to press it and find out what it does.
   */
  const recovery = useMemo(() => {
    if (settings.accounts.length > 0 || transactions.length === 0) return null;
    const report = recoverAccounts(transactions, settings.accounts);
    return report.recovered > 0 ? report : null;
  }, [transactions, settings.accounts]);

  /*
   * The same for the four lists: offered only when one of them is empty and
   * the ledger names items for it (domain/recovery.ts, recoverLists).
   */
  const listRecovery = useMemo(() => {
    const anyEmpty =
      settings.bills.length === 0 ||
      settings.subscriptions.length === 0 ||
      settings.revenueCategories.length === 0 ||
      settings.spendingTypes.length === 0;
    if (!anyEmpty || transactions.length === 0) return null;
    const report = recoverLists(transactions, settings, settings.credits.map((c) => c.name));
    return report.recovered > 0 ? report : null;
  }, [transactions, settings]);

  const runListRecovery = async (): Promise<void> => {
    if (!listRecovery) return;
    const ok = await confirm({
      title: `Rebuild ${listRecovery.recovered.toLocaleString()} categories?`,
      body: `Spending types: ${listRecovery.spendingTypes.map((t) => t.name).join(", ") || "kept"}. Bills: ${listRecovery.bills.join(", ") || "none"}. Subscriptions: ${listRecovery.subscriptions.join(", ") || "none"}. Income: ${listRecovery.revenueCategories.join(", ") || "none"}. Only lists that are empty now are filled, from the items your entries of the last year use. No entry is touched. The notes beside spending types come back blank; a backup file restores them.`,
      confirmLabel: "Rebuild categories",
    });
    if (!ok) return;
    onChangeSettings({
      ...settings,
      bills: [...listRecovery.bills],
      subscriptions: [...listRecovery.subscriptions],
      revenueCategories: [...listRecovery.revenueCategories],
      spendingTypes: listRecovery.spendingTypes.map((t) => ({ ...t })),
    });
  };

  const runRecovery = async (): Promise<void> => {
    if (!recovery) return;

    const preview = recovery.accounts
      .slice(0, 6)
      .map((a) => a.name)
      .join(", ");

    const ok = await confirm({
      title: `Rebuild ${recovery.recovered.toLocaleString()} accounts?`,
      body: `Names come straight from your ${transactions.length.toLocaleString()} transactions: ${preview}${recovery.recovered > 6 ? `, and ${(recovery.recovered - 6).toLocaleString()} more` : ""}. No transaction is touched and no amount changes. Goal targets and deadlines are not restored this way.`,
      confirmLabel: "Rebuild accounts",
    });
    if (!ok) return;

    onChangeSettings({ ...settings, accounts: [...recovery.accounts] });
  };

  const read = async (f: File): Promise<void> => {
    setReading(true);
    try {
      setPicked(validateBackup(JSON.parse(await f.text())));
    } catch {
      setPicked({
        ok: false,
        problems: [{ severity: "error", message: "That file is not readable JSON. Pick the .json backup this app wrote." }],
      });
    } finally {
      setReading(false);
      if (file.current) file.current.value = "";
    }
  };

  /** What starting clean would do, worked out before anything is written. */
  const cleanPlan = useMemo(
    () =>
      picked?.ok && picked.backup
        ? planStartClean(picked.backup, {
            transactions,
            deleted: deleted.map((t) => ({ ...t, deletedAt: (t as { deletedAt?: string }).deletedAt ?? "" })),
            budgets: budgets as Budgets,
            settings,
            preferences: { theme: "system" },
            migrations: { debt: true, opening: true },
          })
        : null,
    [picked, transactions, deleted, budgets, settings],
  );
  /** What merging would do, from the same plan the merge follows. */
  const mergePlan = useMemo(
    () =>
      picked?.ok && picked.backup
        ? planMerge(picked.backup.data, { transactions, deleted: deleted.map((t) => ({ ...t, deletedAt: (t as { deletedAt?: string }).deletedAt ?? "" })), budgets: budgets as Budgets, settings }, ledgerSource !== "live")
        : null,
    [picked, transactions, deleted, budgets, settings, ledgerSource],
  );
  const [showSetAside, setShowSetAside] = useState(false);

  const startClean = async (): Promise<void> => {
    if (!picked?.backup || !cleanPlan) return;
    const p = cleanPlan;
    const ok = await confirm({
      title: "Start clean from this file?",
      body: `Your ledger becomes the file's ${p.transactions.length.toLocaleString()} rows. ${p.setAside.length.toLocaleString()} ${p.setAside.length === 1 ? "row" : "rows"} here that the file does not have, and ${p.binCleared.length.toLocaleString()} in the Bin, are cleared from every screen and total.${p.budgetYears.length ? ` The file's budget replaces this one for ${p.budgetYears.join(", ")}.` : ""} Nothing is deleted from the database, and a backup of everything as it is now downloads first. Keep the page open until it says done.`,
      confirmLabel: "Start clean",
      tone: "danger",
    });
    if (!ok) return;
    onRestore(picked.backup, "clean");
    setPicked(null);
  };

  const apply = async (mode: RestoreMode): Promise<void> => {
    if (!picked?.backup) return;
    const b = picked.backup;

    const ok = await confirm({
      title: mode === "replace" ? "Replace everything?" : "Merge this backup in?",
      body:
        mode === "replace"
          ? `Your current ${transactions.length.toLocaleString()} transactions are swapped for the ${b.data.transactions.length.toLocaleString()} in the file. Export a backup first if you have not already.`
          : `${mergePlan ? mergedWords(mergePlan) : ""} Nothing here is changed or removed. Accounts, kinds, plans and budgets the file has and you do not are added too.`.trim(),
      confirmLabel: mode === "replace" ? "Replace everything" : "Merge",
      tone: mode === "replace" ? "danger" : "normal",
    });
    if (!ok) return;

    onRestore(b, mode);
    setPicked(null);
  };

  return (
    <>
      {dialog}

      <ConnectFirebase signedInUid={signedInUid} />

      {recovery && (
        <Group title="Rebuild accounts" hint="Your account list is empty" wide>
          <Alert status="warn" title="The ledger has accounts but the settings do not">
            {transactions.length.toLocaleString()} transactions name{" "}
            {recovery.recovered.toLocaleString()} accounts between them, but the account list is
            empty, so every balance reads zero. The transactions are intact. Rebuilding reads the
            names back out of them.
          </Alert>

          <dl className="fms-deflist" style={{ marginTop: "var(--space-3)" }}>
            <dt className="t-body">Recovered exactly</dt>
            <dd className="t-body" style={{ margin: 0 }}>
              Every account name, and so every balance
            </dd>
            <dt className="t-body">Worked out from the name</dt>
            <dd className="t-body" style={{ margin: 0 }}>
              Whether each one is spending, savings or a goal
            </dd>
            <dt className="t-body">Cannot be recovered</dt>
            <dd className="t-body" style={{ margin: 0 }}>
              Goal targets, deadlines, and which accounts were archived. Restore a backup for those.
            </dd>
          </dl>

          <div className="fms-addrow">
            <Button variant="primary" onClick={() => void runRecovery()}>
              Rebuild {recovery.recovered.toLocaleString()} accounts
            </Button>
            <span className="t-caption" style={{ color: "var(--ink-3)" }}>
              Adds nothing to the ledger and changes no amount. It only names the accounts the
              transactions already refer to.
            </span>
          </div>
        </Group>
      )}

      {listRecovery && (
        <Group title="Rebuild categories" hint="A category list is empty" wide>
          <Alert status="warn" title="Your entries use categories the settings do not list">
            {listRecovery.recovered.toLocaleString()} spending types, bills, subscriptions and income
            kinds are named by your entries but missing from Settings, so the assistant is told there are
            none, its questions offer no kinds, and bills due are worked out from nothing. The entries are
            intact. Rebuilding reads the names back out of them.
          </Alert>
          <div className="fms-addrow">
            <Button variant="primary" onClick={() => void runListRecovery()}>
              Rebuild {listRecovery.recovered.toLocaleString()} categories
            </Button>
            <span className="t-caption" style={{ color: "var(--ink-3)" }}>
              Fills only the lists that are empty, and changes no entry or amount.
            </span>
          </div>
        </Group>
      )}

      {onUpload && (
        <Group
          title="Sync"
          hint={ledgerSource === "live" ? "Reading from Firebase" : "Not uploaded yet"}
          wide
        >
          <dl className="fms-deflist">
            <dt className="t-body">Rows on screen</dt>
            <dd className="t-num-s" style={{ margin: 0 }}>
              {transactions.length.toLocaleString()}
            </dd>
            <dt className="t-body">Where they came from</dt>
            <dd className="t-body-strong" style={{ margin: 0 }}>
              {ledgerSource === "live" ? "Firebase" : "The Excel import, still on this device"}
            </dd>
          </dl>

          <div style={{ marginTop: "var(--space-3)" }}>
            {ledgerSource === "live" ? (
              <Alert status="ok" title="Synced">
                These rows arrived from Firestore, which is the only proof the upload landed. A row
                count on its own does not tell you: 441 looks the same either way.
              </Alert>
            ) : (
              <Alert status="warn" title="Still local">
                Firebase is connected but the ledger has not come back from it yet. Upload it, or
                reload if the automatic upload is still running.
              </Alert>
            )}
          </div>

          <div className="fms-addrow">
            <Button variant="primary" loading={uploading ?? false} onClick={onUpload}>
              Upload everything to Firebase
            </Button>
            <span className="t-caption" style={{ color: "var(--ink-3)" }}>
              Safe to run twice. Every row is written by id, so a second run overwrites rather than
              duplicates.
            </span>
          </div>
        </Group>
      )}

      <Tidy settings={settings} onChange={onChangeSettings} />

      <DatabaseUse />

      <Group
        title="Storage"
        hint={`Measured from what is actually stored in ${storeName.toLowerCase()}`}
        wide
      >
        <div className="fms-storage-head">
          <div>
            <div className="t-display-l" style={{ lineHeight: 1 }}>
              {Math.max(1, Math.round(report.fraction * 100))}
              <span className="t-body" style={{ color: "var(--ink-3)" }}> % used</span>
            </div>
            <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--ink-2)" }}>
              {formatBytes(report.used)} of {formatBytes(report.quota)}
            </p>
          </div>
          <div className="t-caption" style={{ color: "var(--ink-3)", textAlign: "right" }}>
            {formatBytes(report.free)} free
          </div>
        </div>

        <div className="fms-storage-bar" role="img" aria-label={`${formatBytes(report.used)} used of ${formatBytes(report.quota)}`}>
          {report.sections
            .filter((sec) => sec.bytes > 0)
            .map((sec) => (
              <span
                key={sec.id}
                style={{
                  width: `${(sec.bytes / report.quota) * 100}%`,
                  background: sec.colour,
                }}
              />
            ))}
        </div>

        <table className="fms-table">
          <tbody>
            {report.sections.map((sec) => (
              <tr key={sec.id}>
                <td className="fms-shrink">
                  <span className="fms-dot" style={{ background: sec.colour }} />
                </td>
                <td className="fms-cell-flex">
                  <span className="t-body">{sec.label}</span>
                </td>
                <td className="fms-td-right fms-shrink">
                  <span className="t-num-s" style={{ color: "var(--ink-3)" }}>
                    {sec.count.toLocaleString()}
                  </span>
                </td>
                <td className="fms-td-right fms-shrink">
                  <span className="t-num-s">{formatBytes(sec.bytes)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {report.nearlyFull && (
          <div style={{ marginTop: "var(--space-3)" }}>
            <Alert status="warn" title="Running out of room">
              Export a backup and move to Firebase. Browser storage stops accepting writes when it
              fills, and it does so without saying anything.
            </Alert>
          </div>
        )}
      </Group>

      <Group title="Back up" hint="The whole system in one file">
        <p className="t-caption" style={{ margin: "0 0 var(--space-3)", color: "var(--ink-2)" }}>
          Every transaction, the recycle bin, budgets, accounts, goals, credit lines and every
          category. It restores this app exactly as it stands.
        </p>
        {/*
          * One row, one primary button, following the backup's state. There
          * were two green buttons once a backup was ready: "Make a new
          * backup" above, and the one that saved the file in a box below it
          * (owner, 21 December 2026: the buttons looked broken).
          */}
        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
          {job.phase === "ready" && standing?.kind === "fresh" ? (
            <Button variant="primary" onClick={() => saveReadyBackup(onSaveBackup)}>
              Save the backup file
            </Button>
          ) : (
            <Button variant="primary" disabled={backingUp} loading={backingUp} onClick={makeBackup}>
              {backingUp ? "Preparing the backup..." : job.phase === "failed" ? "Try again" : job.phase === "saved" ? "Make a new backup" : "Download backup"}
            </Button>
          )}
          <Button onClick={onExport}>Export CSV</Button>
        </div>
        {backingUp && (
          <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-2)" }} role="status">
            Reading every entry and every record of what happened. This can take a few seconds, and it carries on if you open another tab.
          </p>
        )}
        {job.phase === "ready" && standing?.kind === "fresh" && (
          <p className="t-caption fms-backup-saved" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-2)" }} role="status">
            <Icon name="statusInfo" size={16} />
            <span>
              Ready since {timeOf(job.madeAt)}. Reading everything took a moment, so the browser needs this one more tap to save it. Kept until {timeOf(standing.until)}, or until something changes.
            </span>
          </p>
        )}
        {job.phase === "expired" && (
          <div style={{ marginTop: "var(--space-3)" }}>
            <Alert status="warn" title="That backup is no longer available">
              {staleWords({ kind: job.why }, timeOf(job.madeAt))}
            </Alert>
          </div>
        )}
        {job.phase === "saved" && (
          <p className="t-caption fms-backup-saved" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-2)" }} role="status">
            <Icon name="statusOk" size={16} />
            <span>
              Saved at {timeOf(job.at)}{job.name ? ` as ${job.name}` : ""}, in this device&apos;s downloads. Make a new backup to save the system as it stands later.
            </span>
          </p>
        )}
        {job.phase === "failed" && (
          <div style={{ marginTop: "var(--space-3)" }}>
            <Alert status="over" title="No backup was saved">
              {job.message}
            </Alert>
          </div>
        )}
        <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
          The CSV is for reading elsewhere and cannot be restored from. Money in it is a plain
          decimal so a spreadsheet reads it as a number.
        </p>
      </Group>

      <Group title="Restore" hint="From a backup file">
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void read(f);
          }}
        />

        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", alignItems: "center" }}>
          <Button loading={reading} onClick={() => file.current?.click()}>Choose a backup file</Button>
          {picked && <Button variant="secondary" onClick={() => setPicked(null)}>Clear</Button>}
        </div>

        {picked && (
          <div style={{ marginTop: "var(--space-4)", display: "grid", gap: "var(--space-3)" }}>
            {picked.problems.map((prob, i) => (
              <Alert
                key={i}
                status={prob.severity === "error" ? "over" : "warn"}
                title={prob.severity === "error" ? "Cannot restore this file" : "Worth knowing"}
              >
                {prob.message}
              </Alert>
            ))}

            {picked.ok && picked.backup && (
              <>
                <Alert status="ok" title="File checked">{picked.summary}</Alert>

                {/* Every part, counted, before anything is written. The Excel's
                    own backup silently left the category lists behind, so what
                    a file does and does not contain is worth showing. */}
                <table className="fms-table">
                  <thead>
                    <tr>
                      <th>What is in the file</th>
                      <th className="fms-th-right fms-shrink">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {picked.manifest?.map((m) => (
                      <tr key={m.part}>
                        <td className="fms-cell-flex">
                          <span className="t-body">{m.part}</span>
                        </td>
                        <td className="fms-td-right">
                          <span className="t-num-s" style={{ color: m.count === 0 ? "var(--ink-3)" : "var(--ink)" }}>
                            {m.count === 0 ? "none" : m.count.toLocaleString()}
                          </span>
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <td className="fms-cell-flex">
                        <span className="t-body">Theme</span>
                      </td>
                      <td className="fms-td-right">
                        <span className="t-body" style={{ textTransform: "capitalize" }}>
                          {picked.backup.data.preferences.theme}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
                {/* What a merge would do, counted, above the button that does it. */}
                {mergePlan && (
                  <table className="fms-table">
                    <thead>
                      <tr>
                        <th>What a merge does</th>
                        <th className="fms-th-right fms-shrink">Entries</th>
                      </tr>
                    </thead>
                    <tbody>
                      {([
                        ["Added from the file", mergePlan.rows.length, true],
                        ["Already here", mergePlan.same, true],
                        ["Of those, changed here since: yours kept", mergePlan.changed, false],
                        ["In your Bin: stay there", mergePlan.inBin, false],
                      ] as const)
                        .filter(([, count, always]) => always || count > 0)
                        .map(([label, count]) => (
                          <tr key={label}>
                            <td className="fms-cell-flex">
                              <span className="t-body">{label}</span>
                            </td>
                            <td className="fms-td-right">
                              <span className="t-num-s" style={{ color: count === 0 ? "var(--ink-3)" : "var(--ink)" }}>{count === 0 ? "none" : count.toLocaleString()}</span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
                <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                  <Button variant="primary" onClick={() => void apply("merge")}>
                    Merge into what I have
                  </Button>
                  <Button variant="danger" onClick={() => void apply("replace")}>
                    Replace everything
                  </Button>
                </div>
                <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
                  A merge changes and removes nothing you have. Replace swaps the lot, so download a
                  backup first.
                </p>

                {cleanPlan && (
                  <div className="fms-cleanplan">
                    <h3 className="t-body-strong" style={{ margin: 0 }}>Start clean from this file</h3>
                    <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
                      For clearing test data. Your ledger becomes exactly the file&apos;s rows, and
                      everything else leaves every screen and total.{" "}
                      {cleanPlan.budgetYears.length > 0
                        ? `The file's budget replaces this one for ${cleanPlan.budgetYears.join(", ")}. Settings, AI choices and the theme stay as they are.`
                        : "Settings, budgets, AI choices and the theme stay as they are."}
                      {" "}Keep the page open until it says done.
                    </p>
                    <dl className="fms-deflist">
                      <dt className="t-body">Rows in the file</dt>
                      <dd className="t-num-s" style={{ margin: 0 }}>{cleanPlan.transactions.length.toLocaleString()}</dd>
                      <dt className="t-body">Already here, kept as they are</dt>
                      <dd className="t-num-s" style={{ margin: 0 }}>{cleanPlan.kept.toLocaleString()}</dd>
                      <dt className="t-body">Added from the file</dt>
                      <dd className="t-num-s" style={{ margin: 0 }}>{cleanPlan.added.toLocaleString()}</dd>
                      <dt className="t-body">Here but not in the file: cleared</dt>
                      <dd className="t-num-s" style={{ margin: 0, color: cleanPlan.setAside.length ? "var(--over)" : undefined }}>
                        {cleanPlan.setAside.length.toLocaleString()}
                      </dd>
                      <dt className="t-body">In the Bin: cleared</dt>
                      <dd className="t-num-s" style={{ margin: 0, color: cleanPlan.binCleared.length ? "var(--over)" : undefined }}>
                        {cleanPlan.binCleared.length.toLocaleString()}
                      </dd>
                      {(cleanPlan.archivedAccounts.length > 0 || cleanPlan.archivedDebts.length > 0) && (
                        <>
                          <dt className="t-body">Archived, since nothing uses them</dt>
                          <dd className="t-body" style={{ margin: 0 }}>
                            {[...cleanPlan.archivedAccounts, ...cleanPlan.archivedDebts].join(", ")}
                          </dd>
                        </>
                      )}
                    </dl>

                    {cleanPlan.setAside.length > 0 && (
                      <>
                        <Button variant="ghost" size="sm" onClick={() => setShowSetAside((v) => !v)}>
                          {showSetAside ? "Hide the rows it clears" : `See the ${cleanPlan.setAside.length.toLocaleString()} rows it clears`}
                        </Button>
                        {showSetAside && (
                          <ul className="fms-cleanlist">
                            {cleanPlan.setAside.slice(0, 200).map((t) => (
                              <li key={t.id}>
                                <span className="t-num-s" style={{ color: "var(--ink-3)" }}>{t.date}</span>
                                <span className="t-caption fms-truncate">{t.description || t.item || t.type}</span>
                                <span className="t-num-s">{formatMoney(t.total)}</span>
                              </li>
                            ))}
                            {cleanPlan.setAside.length > 200 && (
                              <li className="t-caption" style={{ color: "var(--ink-3)" }}>
                                and {(cleanPlan.setAside.length - 200).toLocaleString()} more
                              </li>
                            )}
                          </ul>
                        )}
                      </>
                    )}

                    <div>
                      <Button variant="danger" onClick={() => void startClean()}>
                        Start clean from this file
                      </Button>
                    </div>
                    <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
                      Nothing is deleted: the database refuses deletes by design. Cleared rows are
                      marked and kept, and a backup of everything as it is now downloads first.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Group>

      <Group title="Deleting" hint="Nothing is deleted permanently">
        <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
          A deleted transaction moves to the Bin, where you can restore it. Balances leave it out as
          soon as it is deleted.
        </p>
      </Group>
    </>
  );
}


// ── Connecting to Firebase ───────────────────────────────────

/**
 * Connect the app to a Firebase project.
 *
 * Every value asked for here is public. The web `apiKey` is a project
 * identifier, not a credential: it says which project a request belongs to, and
 * the request is still checked against the security rules and the signed-in
 * uid. It ships in the JavaScript bundle of every Firebase web app. That is why
 * pasting it into a form is fine, and why the AI provider key, which is a real
 * secret, has no field anywhere in this app.
 */
function ConnectFirebase({ signedInUid }: { signedInUid?: string | undefined }) {
  const { config, source } = readConfig();
  const uid = readOwnerUid();

  const [pasted, setPasted] = useState("");
  const [owner, setOwner] = useState(uid ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const { confirm, dialog } = useConfirm();

  const connect = (): void => {
    const result = parseConfig(pasted);
    if (result.error || !result.config) {
      setError(result.error ?? "Could not read that config.");
      return;
    }
    saveConfig(result.config);
    if (owner.trim()) saveOwnerUid(owner);
    setError(null);
    setSaved(true);
  };

  const disconnect = async (): Promise<void> => {
    const ok = await confirm({
      title: "Disconnect from Firebase?",
      body: "The app goes back to storing everything in this browser. Nothing in Firebase is deleted, and reconnecting brings it back.",
      confirmLabel: "Disconnect",
      tone: "danger",
    });
    if (ok) {
      clearConfig();
      window.location.reload();
    }
  };

  if (config) {
    return (
      <Group title="Firebase" hint="Connected" wide>
        {dialog}
        <dl className="fms-deflist">
          <dt className="t-body">Project</dt>
          <dd className="t-body-strong" style={{ margin: 0 }}>{config.projectId}</dd>
          <dt className="t-body">Configuration from</dt>
          <dd className="t-body" style={{ margin: 0 }}>
            {source === "environment" ? "Build variables" : "This browser"}
          </dd>
          <dt className="t-body">Owner uid</dt>
          <dd className="t-num-s" style={{ margin: 0 }}>{uid ?? "not set"}</dd>
        </dl>

        {!uid && signedInUid && (
          <div style={{ marginTop: "var(--space-3)" }}>
            <Alert status="warn" title="This is your uid. It goes in two places.">
              <p className="t-num-s fms-uid">{signedInUid}</p>
              <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--ink-2)" }}>
                Put it in <code>VITE_OWNER_UID</code> in <code>app/.env.local</code>, and in{" "}
                <code>ownerUid()</code> in <code>firestore.rules</code>, then publish the rules.
                Until both match, every read is denied.
              </p>
            </Alert>
          </div>
        )}

        {!uid && !signedInUid && (
          <div style={{ marginTop: "var(--space-3)" }}>
            <Alert status="warn" title="No owner uid yet">
              Sign in once and your uid appears here, ready to copy into{" "}
              <code>firestore.rules</code> and <code>app/.env.local</code>.
            </Alert>
          </div>
        )}

        {source === "browser" && (
          <div style={{ marginTop: "var(--space-3)", display: "flex", gap: "var(--space-2)" }}>
            <Button variant="danger" onClick={() => void disconnect()}>Disconnect</Button>
          </div>
        )}
      </Group>
    );
  }

  return (
    <Group title="Connect to Firebase" hint="Your ledger is in this browser only" wide>
      {dialog}

      <p className="t-caption" style={{ margin: "0 0 var(--space-3)", color: "var(--ink-2)" }}>
        In the Firebase console, open <strong>Project settings, General, Your apps, SDK setup and
        configuration</strong> and copy the whole config block. Paste it below exactly as it comes.
      </p>

      <textarea
        value={pasted}
        onChange={(e) => { setPasted(e.target.value); setError(null); setSaved(false); }}
        rows={8}
        spellCheck={false}
        placeholder={"const firebaseConfig = {\n  apiKey: \"...\",\n  authDomain: \"...\",\n  projectId: \"...\",\n  ...\n};"}
        className="t-num-s fms-paste"
      />

      <div style={{ marginTop: "var(--space-3)", display: "grid", gap: "var(--space-2)" }}>
        <Field
          label="Owner uid"
          help="From Authentication, Users, after you sign in once. Optional now, required before anything loads."
        >
          <TextInput value={owner} onChange={setOwner} placeholder="Paste your User UID" />
        </Field>
      </div>

      <div style={{ marginTop: "var(--space-3)", display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
        <Button variant="primary" onClick={connect} disabled={!pasted.trim()}>Connect</Button>
      </div>

      {error && (
        <p className="t-caption" style={{ margin: "var(--space-2) 0 0", color: "var(--over)" }}>{error}</p>
      )}

      {saved && (
        <div style={{ marginTop: "var(--space-3)" }}>
          <Alert status="ok" title="Saved. Reload to connect.">
            Export a backup first if you want a copy of what is in this browser, then reload the
            page and sign in.
          </Alert>
        </div>
      )}

      <div style={{ marginTop: "var(--space-4)" }}>
        <Alert status="info" title="These values are public, the AI key is not">
          The web apiKey identifies the project; it does not grant access. Your security rules and
          the signed-in account do that. An AI provider key is a real secret and belongs in a
          Cloudflare environment variable, which is why there is no field for one anywhere here.
        </Alert>
      </div>
    </Group>
  );
}


// ── Tidying the lists ─────────────────────────────────────────

/**
 * What the cleanup would remove, and why.
 *
 * The same rules run automatically on every load, so this is usually empty.
 * It exists for the case where something slipped in, and because a cleanup
 * that silently deletes a category the owner spent a year typing into is
 * indistinguishable from a bug.
 */
function Tidy({
  settings,
  onChange,
}: {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
}) {
  const report = useMemo(() => cleanSettings(settings), [settings]);
  const { confirm, dialog } = useConfirm();

  if (!report.changed) {
    return (
      <Group title="Category lists" hint="Nothing to clean up" wide>
        <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
          No blanks, duplicates or misplaced items. These checks run every time the app opens.
        </p>
      </Group>
    );
  }

  const apply = async (): Promise<void> => {
    const ok = await confirm({
      title: `Remove ${report.removals.length} entr${report.removals.length === 1 ? "y" : "ies"}?`,
      body: "Only the lists change. Every transaction keeps the category it was filed under, and no balance moves.",
      confirmLabel: "Remove them",
      tone: "danger",
    });
    if (ok) onChange(report.settings);
  };

  return (
    <Group
      title="Category lists"
      hint="Entries that no longer belong"
      action={<CountChip>{report.removals.length}</CountChip>}
      wide
    >
      {dialog}

      <table className="fms-table">
        <thead>
          <tr>
            <th style={{ width: 170 }}>List</th>
            <th style={{ width: 190 }}>Entry</th>
            <th>Why</th>
          </tr>
        </thead>
        <tbody>
          {report.removals.map((r, i) => (
            <tr key={`${r.list}-${r.value}-${i}`}>
              <td className="t-caption" style={{ color: "var(--ink-3)" }}>{r.list}</td>
              <td><span className="t-body">{r.value || "(blank)"}</span></td>
              <td className="t-caption" style={{ color: "var(--ink-2)" }}>{r.why}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="fms-addrow">
        <Button variant="danger" onClick={() => void apply()}>Remove them</Button>
        <span className="t-caption" style={{ color: "var(--ink-3)" }}>
          Lists only. No transaction and no balance changes.
        </span>
      </div>
    </Group>
  );
}

/**
 * Everything asked and answered, from the database.
 *
 * ── Why the record lives here and not only in the panel ───────────────────
 *
 * The conversation is written to `users/{uid}/chat` as it happens, append
 * only at the database, so "clear this view" clears the screen and not the
 * record. This is where the whole of it can be read back.
 *
 * ── What "learning" actually means here ───────────────────────────────────
 *
 * Not this. The assistant gets better from the ledger, not from the
 * transcript: every row saved changes what `domain/infer.ts` knows about
 * which wallet pays for what, what the usual amount is, and what an item is
 * called. Correcting a card and saving it is the training signal, and it
 * takes effect on the next sentence with no model retrained and nothing
 * uploaded anywhere.
 *
 * This screen is the record of what was said, which is a different and also
 * useful thing: it is how you check what left the device.
 */
function AiHistoryGroup({ uid }: { uid: string | null }) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    chatStore(uid)
      .recent()
      .then((found) => {
        if (live) setMessages(found);
      })
      .catch((e: Error) => {
        if (live) {
          setMessages([]);
          setFailed(e.message);
        }
      });
    return () => {
      live = false;
    };
  }, [uid]);

  const [showAll, setShowAll] = useState(false);
  const yours = (messages ?? []).filter((m) => m.role === "you").length;

  return (
    <Group title="History" hint="Everything asked, and what came back" wide>
      {messages === null ? (
        <LoadingRows count={3} label="Loading the history" />
      ) : failed ? (
        <p className="t-caption" style={{ margin: 0, color: "var(--over)" }}>
          The history could not be read: {failed}. If this says permissions, your database has not
          been given its rules yet. Run: firebase deploy --only firestore:rules
        </p>
      ) : messages.length === 0 ? (
        <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
          Nothing yet. Everything you type into Ask, and every answer, is recorded here.
        </p>
      ) : (
        <>
          <p className="t-caption" style={{ margin: "0 0 var(--space-3)", color: "var(--ink-3)" }}>
            {messages.length} messages, {yours} of them yours. This record cannot be edited or
            deleted. Keys are removed before anything is written.
          </p>
          <ol className="fms-acts">
            {[...messages].reverse().slice(0, showAll ? 200 : 8).map((m) => (
              <li key={m.id} className="fms-act fms-act--plain">
                {/*
                  Same wrapper as every other use of this row. Without it the
                  message was laid out in the 32px column meant for an icon,
                  which is why the transcript read one word per line.
                */}
                <div className="fms-actmain">
                  <div className="fms-acthead">
                    {/*
                      An answer is read through `Rich`, as the chat reads it:
                      the record keeps the model's marks, and printed raw
                      they showed here as "**PHP 41,694.36**".
                    */}
                    {m.role === "assistant" ? (
                      <div className="fms-actsummary">
                        <Rich text={m.text} />
                      </div>
                    ) : (
                      <span className="t-caption fms-actsummary" style={{ whiteSpace: "pre-wrap" }}>
                        {m.text}
                      </span>
                    )}
                    <span className="t-micro fms-actwhen">
                      {new Date(m.at).toLocaleString("en-PH")}
                    </span>
                  </div>
                  <div className="fms-actmeta t-micro">
                    <span className={m.role === "you" ? "fms-actor" : "fms-actor fms-actor--ai"}>
                      {m.role === "you" ? "you" : "assistant"}
                    </span>
                    {m.from && <span>{m.from}</span>}
                  </div>
                </div>
              </li>
            ))}
          </ol>

          {messages.length > 8 && (
            <Button size="sm" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${messages.length}`}
            </Button>
          )}
        </>
      )}

      {!uid && messages !== null && (
        <p className="t-caption" style={{ marginTop: "var(--space-3)", color: "var(--ink-3)" }}>
          You are not signed in, so this is kept for this session only. When you are signed in, it is saved
          to your database, where entries can be added but never changed.
        </p>
      )}
    </Group>
  );
}

/**
 * What the assistant has been told, and what it did.
 *
 * ── The difference from the activity trail ────────────────────────────────
 *
 * The Activity screen records what happened to the money. This records what
 * happened to the assistant: what was asked, what it proposed, what you
 * accepted, corrected or threw away, and which photo produced which row.
 *
 * ── What it learns, and what it does not ──────────────────────────────────
 *
 * A correction is a pair, and those pairs are the whole of the learning. Told
 * once that a word means Food, it uses Food from then on: no model is
 * retrained and nothing is uploaded, it is a table of your own corrections
 * read back on the next sentence.
 *
 * ── Photos are here as descriptions ───────────────────────────────────────
 *
 * The name, what it turned out to be, its size and what was read out of it.
 * Never the picture: a photo is a megabyte and a document is capped at one,
 * so an image would be the least useful byte in the database.
 */
/**
 * What the assistant keeps in mind, as it is sent with every question
 * (`keepInMind`): money said to be coming and whether it came, what to
 * save, how to judge "can I afford it", plans and corrections. The owner,
 * 17 December 2026: "add a memory to ai like it will know our
 * conversations ... also fix the ai settings memory". Read from the saved
 * conversation, so Clear this view does not take it away.
 */
function AiMemoryGroup({ uid, transactions }: { uid: string | null; transactions: readonly Transaction[] }) {
  const [saved, setSaved] = useState<readonly ChatMessage[] | null>(null);
  useEffect(() => {
    let live = true;
    chatStore(uid)
      .recent()
      .then((found) => {
        if (live) setSaved(found);
      })
      .catch(() => {
        if (live) setSaved([]);
      });
    return () => {
      live = false;
    };
  }, [uid]);
  const asOf = today();
  const lines = useMemo(() => {
    if (!saved) return null;
    const block = keepInMind(saved, [], asOf, transactions);
    return block
      .split("\n")
      .filter((l) => l.startsWith("- "))
      .map((l) => withPesoSigns(l.slice(2)));
  }, [saved, asOf, transactions]);
  return (
    <Group title="What it remembers" hint="Worked out from what you typed in the chat, and sent with every question">
      {lines === null ? (
        <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
          Reading the conversation.
        </p>
      ) : lines.length === 0 ? (
        <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
          Nothing yet. Tell it in the chat, for example "I expect 5000 allowance on Sunday" or "remember that I get paid on the 15th".
        </p>
      ) : (
        <ul className="fms-month-notes fms-month-notes--plain">
          {lines.map((l) => (
            <li key={l} className="t-caption">
              {l}
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}

function AiLearningGroup({
  uid,
  reference,
}: {
  uid: string | null;
  /** The names each field already means, so a row correction is not shown as a lesson. */
  reference: ReferenceLists;
}) {
  const [events, setEvents] = useState<AiEvent[] | null>(null);

  useEffect(() => {
    let live = true;
    aiLogStore(uid)
      .recent()
      .then((found) => {
        if (live) setEvents(found);
      })
      .catch(() => {
        if (live) setEvents([]);
      });
    return () => {
      live = false;
    };
  }, [uid]);

  /*
   * The lessons themselves, every one and kept live, from the same place the
   * chat reads them (`subscribeCorrections`). The list was built from the
   * newest few hundred events only, so with thousands logged it showed fewer
   * lessons than the chat was using, and one taught on the phone did not
   * appear here until a reload (21 December 2026 review).
   */
  const [lessons, setLessons] = useState<readonly AiEvent[] | null>(null);
  useEffect(() => aiLogStore(uid).subscribeCorrections((found) => setLessons(found)), [uid]);
  const [forgot, setForgot] = useState<readonly AiEvent[]>([]);
  const { confirm, dialog: forgetDialog } = useConfirm();
  const forget = async (field: string, words: string): Promise<void> => {
    if (!(await confirm({ title: `Forget what "${words}" means?`, body: "The chat asks or guesses again next time. Your entries are not changed.", confirmLabel: "Forget it", tone: "normal" }))) return;
    const event = forgetLesson(field, words);
    // Gone from the list at once; the chat stops using it as soon as the database has it.
    setForgot((prev) => [...prev, event]);
    void aiLogStore(uid).record(event).catch(() => {});
  };

  const [showAll, setShowAll] = useState(false);
  const all = events ?? [];
  const taughtEvents = [...(lessons ?? all.filter((e) => e.action === "edited")), ...forgot];
  const everyItem = itemsKnown(reference);
  const everyWallet = [...reference.wallets, ...reference.savings];

  const learned = correctionsFrom(taughtEvents, "item", everyItem);
  /**
   * The other three fields corrections are recorded against.
   *
   * `manualCorrections` has always written all four, and only the item was
   * ever read back, so a panel headed "what it has learned" was showing at
   * most a quarter of it. Naming the field matters: "maya is Cash" is a
   * different statement about the wallet than about the category.
   */
  const learnedElsewhere = [
    ["fromWallet", "wallet it came from", correctionsFrom(taughtEvents, "fromWallet", everyWallet)],
    ["toWallet", "wallet it went to", correctionsFrom(taughtEvents, "toWallet", everyWallet)],
    [
      "category",
      "category",
      correctionsFrom(taughtEvents, "category", ["Spending", "Bills", "Subscriptions", "Revenue", "Opening"]),
    ],
  ] as const;
  const count = (action: string): number => all.filter((e) => e.action === action).length;

  /**
   * Whether any of this is actually reaching the database.
   *
   * Every caller writes this log as `record(event).catch(() => {})`, which is
   * right: an audit entry that failed must not make a saved transaction look
   * unsaved. But swallowed and never mentioned, "is the assistant saving
   * properly?" had no answer from inside the app. A denied write and a
   * successful one looked identical, and this very panel reads the same store,
   * so it showed the same numbers either way.
   *
   * Read on render rather than watched. It only changes when something is
   * written, and arriving on this screen is when anyone wants to know.
   */
  const health = aiLogHealth(uid);

  return (
    <Group title="What it has learned" hint="Corrections, and what happened to each suggestion" wide>
      {forgetDialog}
      {health.lastFailure ? (
        <Alert status="over" title="Not saving to the database">
          {health.failures} of {health.writes + health.failures} writes failed. {health.lastFailure}
        </Alert>
      ) : health.target === "this browser only" ? (
        <Alert status="ok" title="Kept in this browser only">
          No database is configured in this build, so what the assistant learns lasts until you
          close the tab. Sign in to the Firebase build to keep it.
        </Alert>
      ) : null}
      {events === null ? (
        <LoadingRows count={3} label="Loading what the assistant has learned" />
      ) : all.length === 0 ? (
        <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
          Nothing yet. Change the item or the wallet on a card, on the card or in the form, and save it: the next sentence with the same words is filled in your way.
        </p>
      ) : (
        <>
          <div className="fms-tallies">
            {[
              ["Suggested", count("proposed")],
              ["Added", count("accepted")],
              ["Edited", count("edited")],
              ["Thrown away", count("rejected")],
              ["Photos read", count("uploaded")],
            ].map(([label, n]) => (
              <div key={String(label)} className="fms-tally">
                <div className="t-num">{n}</div>
                <div className="t-micro" style={{ color: "var(--ink-3)" }}>
                  {label}
                </div>
              </div>
            ))}
          </div>

          {(learned.size > 0 || learnedElsewhere.some(([, , map]) => map.size > 0)) && (
            <>
              <div className="t-label" style={{ color: "var(--ink-2)", margin: "var(--space-4) 0 var(--space-2)" }}>
                It now knows
              </div>
              <p className="t-caption" style={{ margin: "0 0 var(--space-2)", color: "var(--ink-3)" }}>
                Learned from cards you edited and then saved, on any device. A sentence with these words is filled in the same way, in the chat and on the Add form, and the card says so. Forget one that is wrong, and the next sentence with those words is read afresh.
              </p>
              <ul className="fms-learned">
                {[...learned.entries()].map(([from, to]) => (
                  <li key={`item-${from}`} className="t-caption fms-learned-row">
                    <span>
                      <span style={{ color: "var(--ink-3)" }}>{from}</span> is <strong>{to}</strong>
                    </span>
                    <Button size="sm" variant="ghost" ariaLabel={`Forget that ${from} is ${to}`} onClick={() => void forget("item", from)}>
                      Forget
                    </Button>
                  </li>
                ))}
                {learnedElsewhere.flatMap(([field, what, map]) =>
                  [...map.entries()].map(([from, to]) => (
                    <li key={`${field}-${from}`} className="t-caption fms-learned-row">
                      <span>
                        <span style={{ color: "var(--ink-3)" }}>{from}</span> is <strong>{to}</strong>
                        <span style={{ color: "var(--ink-3)" }}> for the {what}</span>
                      </span>
                      <Button size="sm" variant="ghost" ariaLabel={`Forget that ${from} is ${to} for the ${what}`} onClick={() => void forget(field, from)}>
                        Forget
                      </Button>
                    </li>
                  )),
                )}
              </ul>
            </>
          )}

          <div className="t-label" style={{ color: "var(--ink-2)", margin: "var(--space-4) 0 var(--space-2)" }}>
            Recently
          </div>
          <ol className="fms-acts">
            {all.slice(0, showAll ? 200 : 8).map((e) => (
              <li key={e.id} className="fms-act fms-act--plain">
                {/*
                  The wrapper this list is built around.

                  `.fms-act` is a two column grid, an icon and then the body.
                  Written without the body wrapper, the summary landed in the
                  32px icon column and wrapped one word per line with the
                  badges pressed against it. Every row here is the assistant,
                  so there is no icon to show and the modifier drops the
                  column rather than filling it with a blank.
                */}
                <div className="fms-actmain">
                  <div className="fms-acthead">
                    {e.action === "answered" && e.text ? (
                      // What the model said, read as the chat reads it, never with its marks showing.
                      <div className="fms-actsummary">
                        <Rich text={e.text} />
                      </div>
                    ) : (
                      <span className="t-caption fms-actsummary">
                        {e.action === "edited" && e.field && e.corrected === FORGOTTEN
                          ? `Forgot what "${e.proposed}" meant for the ${e.field}`
                          : e.action === "edited" && e.field
                          ? `Changed the ${e.field}: ${e.proposed} became ${e.corrected}`
                          : e.action === "uploaded"
                            ? (e.files ?? [])
                                .map((f) => `${f.name} (${f.kind}): ${f.details}`)
                                .join(" · ")
                            : (e.text ?? e.entry ?? e.action)}
                      </span>
                    )}
                    <span className="t-micro fms-actwhen">{new Date(e.at).toLocaleString("en-PH")}</span>
                  </div>
                  <div className="fms-actmeta t-micro">
                    <span className="fms-actor">{e.action}</span>
                    <span>{e.where}</span>
                    {e.model && <span>{e.model}</span>}
                  </div>
                </div>
              </li>
            ))}
          </ol>

          {/*
            Eight, then the rest on request.

            This grows by several rows every time the assistant is used, and a
            page that becomes a wall after a fortnight is a page nobody opens.
            The counts above are the part worth seeing every time.
          */}
          {all.length > 8 && (
            <Button size="sm" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${all.length}`}
            </Button>
          )}
        </>
      )}

      <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
        Pictures are never stored, only described: the filename, what it turned out to be, its size,
        and what was read out of it. This record cannot be edited or deleted.
      </p>
    </Group>
  );
}
