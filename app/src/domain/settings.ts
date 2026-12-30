/**
 * Settings: everything the user can configure.
 *
 * All of it is persisted. See docs/05-ACCOUNTS-AND-GOALS.md §3.
 *
 * ── The one thing that is NOT here ────────────────────────────────────────
 * There is no API key field, and there must never be one. A browser app that
 * reads its key from the database has to send that key to the browser, where
 * it lands in devtools, the network tab, and every database export, strictly
 * worse than the spreadsheet cell that already leaked three keys. The key
 * lives in a Cloudflare environment secret; everything else about the AI is
 * configured here. Rule AI4.
 */

import { NO_OWNER, normaliseOwner, type OwnerDetails } from "./owner";
import type { Plan } from "./planner";
import { normaliseAllocations, type AllocationLine } from "./monthAllocation";
import { makeAccountId, type Account } from "./accounts";
import { mendLinks } from "./connected";
import type { Debt } from "./debt";
import type { Centavos } from "./money";
import type { SpendingType, StoppedItem } from "./types";

export type AiProvider = "groq" | "openrouter" | "gemini" | "workers" | "openai" | "anthropic";

export const AI_PROVIDER_LABEL: Record<AiProvider, string> = {
  groq: "Groq",
  openrouter: "OpenRouter",
  gemini: "Google Gemini",
  workers: "Cloudflare Workers AI",
  openai: "OpenAI",
  anthropic: "Anthropic",
};

/**
 * Which providers Cloudflare has set up, and how a picture will be read, in
 * one line for Settings, so "did it work" after adding a key is answered on
 * the screen rather than by asking a question and reading the model's name.
 */
export function providersSetUp(configured: { readonly groq: boolean; readonly openrouter: boolean; readonly gemini: boolean; readonly workers: boolean }): string {
  const order = ["gemini", "workers", "groq", "openrouter"] as const;
  const words = (list: readonly string[]): string =>
    list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  const ready = order.filter((p) => configured[p]).map((p) => AI_PROVIDER_LABEL[p]);
  const missing = order.filter((p) => !configured[p]).map((p) => AI_PROVIDER_LABEL[p]);
  const set = ready.length === 0 ? "Nothing is set up in Cloudflare yet." : `Set up in Cloudflare: ${words(ready)}.`;
  const not = ready.length > 0 && missing.length > 0 ? ` Not set up: ${words(missing)}.` : "";
  const pictures = configured.gemini
    ? " Pictures are looked at by Gemini, with this device's reading as a check."
    : " Pictures are read on this device first, since Gemini is not set up.";
  return `${set}${not}${pictures}`;
}

/**
 * The model each provider starts on: none named, so the endpoint picks.
 *
 * These used to be fixed names ("llama-3.3-70b-versatile", "openai/gpt-4o-
 * mini"). The first was retired by Groq and the second is not free, and
 * neither was ever sent, so the box showed a model that was not answering.
 * Empty now means Automatic: the endpoint asks the provider what it has and
 * uses the best of it. A name chosen in Settings is sent and tried first.
 */
export const AI_DEFAULT_MODEL: Record<AiProvider, string> = {
  groq: "",
  openrouter: "",
  gemini: "",
  workers: "",
  openai: "",
  anthropic: "",
};

/**
 * The providers the endpoint can call (`functions/api/ai.ts`): Gemini and
 * Workers AI were added on 30 September 2026. OpenAI and Anthropic stay in
 * the type so a document that names one still loads, and read as "not
 * connected" in Settings.
 */
export const AI_CONNECTED_PROVIDERS: readonly AiProvider[] = ["gemini", "workers", "groq", "openrouter"];

export type AiTone = "brief" | "plain" | "detailed";

export const AI_TONE_HINT: Record<AiTone, string> = {
  brief: "One line, numbers first",
  plain: "A short paragraph in plain language",
  detailed: "Fuller explanation with the reasoning",
};

export interface AiSettings {
  readonly enabled: boolean;
  readonly provider: AiProvider;
  readonly model: string;
  readonly tone: AiTone;
  /** Which surfaces are allowed to call the model. */
  readonly features: {
    readonly alerts: boolean;
    readonly insightSummary: boolean;
    readonly descriptions: boolean;
    /** The conversation beside the Add form. */
    readonly chat?: boolean;
    /** Reading photos and files into proposed rows. */
    readonly capture?: boolean;
    /** Wording the note after spending is saved (`domain/spendNote.ts`). The note itself does not need the model. */
    readonly notes?: boolean;
    /** Explaining the Budget screen's forecast in words, when asked (`features/Outlook.tsx`). The forecast itself does not need the model. */
    readonly forecast?: boolean;
  };
  /**
   * What a message may carry.
   *
   * Absent means the defaults below, which is every document written before
   * these existed. The client enforces them with the helpful message; the
   * endpoint enforces its own ceiling regardless, because a client-side limit
   * is a courtesy and never a control.
   */
  readonly image?: {
    readonly maxCount?: number;
    readonly maxSizeMB?: number;
  };
}

/** What a message may carry, when settings say nothing. */
export const DEFAULT_IMAGE = { maxCount: 10, maxSizeMB: 4 } as const;

/** Bounds, so a typo cannot ask for a hundred images of a hundred megabytes. */
export const IMAGE_BOUNDS = {
  maxCount: { min: 1, max: 10 },
  maxSizeMB: { min: 1, max: 8 },
} as const;

/** Read the limits, clamped, whatever the document happens to hold. */
export function imageLimits(ai: AiSettings): { maxCount: number; maxSizeMB: number } {
  const clamp = (v: number | undefined, fallback: number, bounds: { min: number; max: number }): number =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.min(Math.max(Math.round(v), bounds.min), bounds.max)
      : fallback;

  return {
    maxCount: clamp(ai.image?.maxCount, DEFAULT_IMAGE.maxCount, IMAGE_BOUNDS.maxCount),
    maxSizeMB: clamp(ai.image?.maxSizeMB, DEFAULT_IMAGE.maxSizeMB, IMAGE_BOUNDS.maxSizeMB),
  };
}

export const DEFAULT_AI: AiSettings = {
  enabled: false,
  provider: "groq",
  model: AI_DEFAULT_MODEL.groq,
  tone: "brief",
  /**
   * Chat on, capture on. Both are read-only until you press Add, and both
   * were the point of building this, so defaulting them off would mean the
   * feature ships switched off. `enabled` above is the master switch and is
   * still false until the owner turns it on.
   */
  features: {
    alerts: true,
    insightSummary: true,
    descriptions: false,
    chat: true,
    capture: true,
  },
};

export type ThemePreference = "light" | "dark" | "system";

export interface AppSettings {
  readonly accounts: readonly Account[];
  readonly bills: readonly string[];
  readonly subscriptions: readonly string[];
  readonly revenueCategories: readonly string[];
  readonly spendingTypes: readonly SpendingType[];
  /**
   * Credit lines and loans out. Each names the bank or wallet the money moves
   * through, so a Debt transaction can be attributed without guessing.
   */
  readonly credits: readonly Debt[];
  /** Bills and subscriptions no longer paid, and since when (`bills.ts`). */
  readonly stopped: readonly StoppedItem[];
  readonly ai: AiSettings;
  readonly theme: ThemePreference;
  /** Warn when a spending wallet drops below this. */
  readonly lowBalanceThreshold: Centavos;
  /**
   * A short note after spending is saved, when it takes the month past its
   * budget or a limit (`domain/spendNote.ts`). Absent means on.
   */
  readonly budgetNotes?: boolean;
  /**
   * The Planner: money the owner means to spend later (`domain/planner.ts`,
   * docs/16-PLANNER.md). Its own section, so it syncs like the rest.
   */
  readonly plans?: readonly Plan[];
  /**
   * Allocations: money set aside each month for a kind of spending
   * (`domain/monthAllocation.ts`, docs/17-ALLOCATIONS.md). Its own section,
   * so it syncs like the plans.
   */
  readonly allocations?: readonly AllocationLine[];
  /**
   * Who the ledger belongs to: name, what to call them, contact details and a
   * few words about them (`domain/owner.ts`). Its own section, so it syncs.
   */
  readonly owner?: OwnerDetails;
  /**
   * Notifications cleared from the bell, and what each said then
   * (`domain/bellTarget.ts`), so one cleared on the phone is cleared on the
   * computer too.
   */
  readonly bell?: { readonly cleared: Readonly<Record<string, string>> };
  /** Bumped whenever the shape changes, so a stored blob can be upgraded. */
  readonly version: number;
}

export const SETTINGS_VERSION = 2;

export function defaultSettings(): AppSettings {
  return {
    accounts: [],
    bills: [],
    subscriptions: [],
    revenueCategories: [],
    spendingTypes: [],
    credits: [],
    stopped: [],
    ai: DEFAULT_AI,
    theme: "system",
    lowBalanceThreshold: 50000,
    plans: [],
    allocations: [],
    owner: NO_OWNER,
    version: SETTINGS_VERSION,
  };
}

/**
 * Coerce whatever came back from storage into a valid settings object.
 *
 * Anything persisted can be older than the code reading it, or hand-edited in
 * the Firestore console. Merging against the defaults means a missing field is
 * a default rather than a crash on the next render.
 */
export function normaliseSettings(raw: unknown): AppSettings {
  const base = defaultSettings();
  if (!raw || typeof raw !== "object") return base;

  const input = raw as Partial<AppSettings> & { ai?: Partial<AiSettings> };

  const provider: AiProvider =
    input.ai?.provider && input.ai.provider in AI_DEFAULT_MODEL ? input.ai.provider : base.ai.provider;

  // A goal cut off from its account, or a person under a bank's name, by a change made before 29 December 2026.
  const linked = mendLinks(Array.isArray(input.accounts) ? input.accounts : base.accounts, Array.isArray(input.credits) ? input.credits : base.credits, makeAccountId);

  return {
    accounts: linked.accounts,
    bills: Array.isArray(input.bills) ? input.bills : base.bills,
    subscriptions: Array.isArray(input.subscriptions) ? input.subscriptions : base.subscriptions,
    revenueCategories: Array.isArray(input.revenueCategories)
      ? input.revenueCategories
      : base.revenueCategories,
    spendingTypes: Array.isArray(input.spendingTypes) ? input.spendingTypes : base.spendingTypes,
    credits: linked.credits,
    stopped: Array.isArray(input.stopped)
      ? input.stopped.filter(
          (x): x is StoppedItem =>
            Boolean(x) && typeof x.name === "string" && x.name.trim() !== "" && typeof x.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.since),
        )
      : base.stopped,
    ai: {
      enabled: input.ai?.enabled ?? base.ai.enabled,
      provider,
      // Empty is a choice (Automatic), so it is kept rather than replaced by a name.
      model: typeof input.ai?.model === "string" ? input.ai.model.trim() : AI_DEFAULT_MODEL[provider],
      tone: input.ai?.tone ?? base.ai.tone,
      features: {
        alerts: input.ai?.features?.alerts ?? base.ai.features.alerts,
        insightSummary: input.ai?.features?.insightSummary ?? base.ai.features.insightSummary,
        descriptions: input.ai?.features?.descriptions ?? base.ai.features.descriptions,
        /*
         * The chat and photo reading, which this list left out. Switching
         * either off in Settings lasted until the next load, when the field
         * was dropped here and its absence read as on (`aiSurfaceOn`), so
         * the chat came back by itself.
         */
        chat: input.ai?.features?.chat ?? base.ai.features.chat ?? true,
        capture: input.ai?.features?.capture ?? base.ai.features.capture ?? true,
        notes: input.ai?.features?.notes ?? base.ai.features.notes ?? true,
        forecast: input.ai?.features?.forecast ?? base.ai.features.forecast ?? true,
      },
    },
    theme: input.theme ?? base.theme,
    budgetNotes: typeof input.budgetNotes === "boolean" ? input.budgetNotes : true,
    lowBalanceThreshold:
      typeof input.lowBalanceThreshold === "number" && Number.isInteger(input.lowBalanceThreshold)
        ? input.lowBalanceThreshold
        : base.lowBalanceThreshold,
    // What was cleared from the bell; absent until something is, so a browser that cleared some before hands them over.
    ...(input.bell && typeof input.bell === "object" && input.bell.cleared && typeof input.bell.cleared === "object"
      ? { bell: { cleared: Object.fromEntries(Object.entries(input.bell.cleared).filter((e): e is [string, string] => typeof e[1] === "string").slice(0, 200)) } }
      : {}),
    // An allocation missing what makes it one is left out rather than shown broken (A3).
    allocations: normaliseAllocations(input.allocations),
    // A plan missing what makes it one is left out rather than shown broken.
    plans: Array.isArray(input.plans)
      ? input.plans
          .filter(
            (p): p is Plan =>
              Boolean(p) &&
              typeof p.id === "string" &&
              typeof p.title === "string" &&
              Number.isInteger(p.amount) &&
              typeof p.due === "string" &&
              /^\d{4}-\d{2}-\d{2}$/.test(p.due) &&
              ["open", "done", "skipped", "removed"].includes(p.status),
          )
          .map((p) => ({
            ...p,
            entryIds: Array.isArray(p.entryIds) ? p.entryIds : [],
            moves: Array.isArray(p.moves) ? p.moves : [],
            item: p.item ?? "",
            wallet: p.wallet ?? "",
            notes: p.notes ?? "",
            need: p.need !== false,
            setAside: p.setAside !== false,
            // An older copy without these still matches payments and reads its history.
            createdOn: typeof p.createdOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.createdOn) ? p.createdOn : p.due,
            createdBy: p.createdBy === "ai" ? "ai" : "owner",
          }))
      : [],
    owner: normaliseOwner(input.owner),
    version: SETTINGS_VERSION,
  };
}

/**
 * Guard against a key ever reaching storage.
 *
 * Belt and braces: even if a future change adds a field that happens to hold
 * one, this catches it before it is written. Provider key formats are
 * recognisable, which is exactly why leaked ones get scraped so fast.
 */
const KEY_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}/, // OpenAI, OpenRouter
  /\bgsk_[A-Za-z0-9]{16,}/, // Groq
  /\bsk-ant-[A-Za-z0-9_-]{16,}/, // Anthropic
];

/**
 * True when a loaded document carries no user content at all.
 *
 * Used to tell "first run, nothing saved yet" from "saved, and one list
 * happens to be empty". The distinction matters because the caller keeps its
 * own defaults for the first case and must not for the second: judging it on
 * `accounts` alone threw away saved bills, subscriptions, categories and
 * credit lines whenever the account list was empty, which is precisely the
 * state a damaged document is in.
 */
export function isBlankSettings(s: AppSettings): boolean {
  return (
    s.accounts.length === 0 &&
    s.bills.length === 0 &&
    s.subscriptions.length === 0 &&
    s.revenueCategories.length === 0 &&
    s.spendingTypes.length === 0 &&
    s.credits.length === 0
  );
}

export function containsSecret(value: unknown): boolean {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return KEY_PATTERNS.some((p) => p.test(text));
}

/** Throws rather than persisting anything that looks like a credential. */
export function assertNoSecrets(settings: AppSettings): void {
  if (containsSecret(settings)) {
    throw new Error(
      "Refusing to save: this looks like an API key. Keys belong in a Cloudflare environment secret, never in the database.",
    );
  }
}
