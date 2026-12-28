/**
 * Where a press lands on the screen it opens.
 *
 * The owner, 28 December 2026, after pressing "December spending" in an
 * answer: "I clicked this and redirected and then nothing. Like i dont know
 * what to look at". The press opened Budget at its top and said no more. The
 * bell had the same complaint in November and marks the part it means; this
 * is that, for every press that opens a screen, worked out in one place.
 *
 * It is a list, most exact first: the row that carries the name, then the
 * part of the screen that name belongs to, then the part the screen is
 * mostly about. The last is always on the screen, so a press never lands on
 * nothing. A part is marked in the screen itself, `data-land="..."`.
 */

import type { GoScreen } from "./goAsk";
import { getMonth, getYear } from "./dates";
import type { IsoDate } from "./types";

export type LandPart =
  // Budget
  | "month"
  | "room"
  | "limits"
  // Budget and Dashboard
  | "safe"
  | "bills"
  | "where"
  // Dashboard
  | "spent"
  | "accounts"
  | "attention"
  | "behalf"
  // Debt
  | "debt"
  | "debts"
  // Planner
  | "plans";

export interface LandSpot {
  readonly part?: LandPart;
  /** The words of the row, looked for inside the part when there is one. */
  readonly name?: string;
}

/** Everything that has a name of its own on a screen. */
export interface LandNames {
  readonly accounts: readonly string[];
  readonly debts: readonly { readonly id: string; readonly name: string }[];
  /** The people money is held for or paid on behalf of: on the Dashboard, not on Debt. */
  readonly behalf: readonly string[];
  readonly kinds: readonly string[];
  readonly bills: readonly string[];
  readonly allocations: readonly string[];
  readonly plans: readonly string[];
}

export interface Landing {
  readonly spots: readonly LandSpot[];
  /** Debt only: the debt to open. */
  readonly debt?: string;
}

/** A person followed under On behalf, named in what was pressed: they are on the Dashboard, though "owes" sounds like Debt. */
export const isBehalf = (title: string, behalf: readonly string[]): boolean => behalf.some((n) => says(title, n));

/** What was pressed: its own words, then what was said with it. */
export interface Pressed {
  readonly title: string;
  readonly detail: string;
  /** The bell's finding, when it was one. */
  readonly id?: string;
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const says = (text: string, name: string): boolean => name.trim().length > 1 && new RegExp(`(?<![\\p{L}\\p{N}])${esc(name.trim())}(?![\\p{L}\\p{N}])`, "iu").test(text);

/** The names said in the title, then those said only in the detail, the longest first in each. */
function saidIn(pressed: Pressed, names: readonly string[]): { readonly title: readonly string[]; readonly detail: readonly string[] } {
  const all = [...new Set(names.map((n) => n.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  const title = all.filter((n) => says(pressed.title, n));
  return { title, detail: all.filter((n) => !title.includes(n) && says(pressed.detail, n)) };
}

const PARTS: Partial<Record<GoScreen, readonly (readonly [RegExp, LandPart])[]>> = {
  budget: [
    [/\bsafe\s+to\s+spend\b|\bshort\s*fall\b/i, "safe"],
    [/\bbills?\b|\bsubscriptions?\b/i, "bills"],
    [/\b(?:allocat\w*|limits?|set\s+aside)\b/i, "limits"],
    [/\b(?:can\s+cover|more\s+than\s+your\s+money|income\s+still\s+to\s+come|came\s+in\s+since)\b/i, "room"],
    [/\b(?:budget\w*|spending|spent|overspen\w*)\b/i, "month"],
    [/\bwhere\b.*\b(?:go|went|goes)\b|\bcategor(?:y|ies)\b/i, "where"],
  ],
  dashboard: [
    [/\bsafe\s+to\s+spend\b|\bcan\s+i\s+(?:still\s+)?(?:spend|afford)\b|\bshort\s*fall\b|\bshort\b|\bkulang\b|\bnot\s+covered\b/i, "safe"],
    [/\b(?:on\s+behalf|owes?\s+(?:me|you)|held\s+for)\b/i, "behalf"],
    [/\b(?:net\s+worth|wallets?|accounts?|balances?|running\s+low|zero|minimum|empty|savings?)\b/i, "accounts"],
    [/\b(?:bills?|subscriptions?|due|overdue|to\s+pay|unpaid)\b/i, "bills"],
    [/\b(?:spending|spent|budget)\b/i, "spent"],
  ],
};

/** The part a screen is mostly about, always there. */
const MAIN: Partial<Record<GoScreen, LandPart>> = { budget: "month", dashboard: "attention", debt: "debts", planner: "plans" };

/** What the bell's own findings are about, when the title names nothing on the screen. */
const BY_FINDING: readonly (readonly [RegExp, LandPart])[] = [
  [/^(?:spending-over|budget-over|budget-pace|bills-over)/, "month"],
  [/^(?:budget-beyond-money|income-since-budget)/, "room"],
  // Next month's dues against what is left: this month's bills would be the wrong list.
  [/^next-month-short/, "safe"],
  [/^debt-below-zero/, "behalf"],
];

export function landingOf(screen: GoScreen, pressed: Pressed, names: LandNames): Landing {
  const found = BY_FINDING.find(([re]) => pressed.id !== undefined && re.test(pressed.id))?.[1];
  const part = found ?? PARTS[screen]?.find(([re]) => re.test(pressed.title))?.[1];
  const main = MAIN[screen];
  const end = (spots: readonly LandSpot[]): readonly LandSpot[] => {
    const all = [
      ...spots,
      ...(part ? [{ part }] : []),
      // The same warning, in the Dashboard's own list of them.
      ...(screen === "dashboard" && pressed.title ? [{ part: "attention" as const, name: pressed.title }] : []),
      ...(main ? [{ part: main }] : []),
      // With one debt there is no list of them, only its card.
      ...(screen === "debt" ? [{ part: "debt" as const }] : []),
    ];
    return all.filter((s, i) => all.findIndex((x) => x.part === s.part && x.name === s.name) === i);
  };

  if (screen === "debt") {
    const said = saidIn(pressed, names.debts.map((d) => d.name));
    const name = said.title[0] ?? said.detail[0];
    const debt = names.debts.find((d) => d.name.trim() === name)?.id ?? (names.debts.length === 1 ? names.debts[0]!.id : undefined);
    return { spots: end(debt ? [{ part: "debt" }] : []), ...(debt ? { debt } : {}) };
  }

  /** The parts of this screen where a name of each sort has a row. */
  const homes: readonly (readonly [readonly string[], readonly LandPart[]])[] | null =
    screen === "budget"
      ? [
          [names.bills, ["bills"]],
          [names.allocations, ["limits"]],
          [names.kinds, ["limits", "where"]],
          [names.plans, ["month"]],
        ]
      : screen === "dashboard"
        ? [
            [names.behalf, ["behalf"]],
            [names.accounts, ["accounts"]],
            [names.bills, ["bills"]],
            [names.debts.map((d) => d.name), ["bills", "accounts"]],
            [names.plans, ["bills"]],
            [names.kinds, ["where"]],
          ]
        : screen === "planner"
          ? [[names.plans, ["plans"]]]
          : null;
  // Settings, Insights and the rest are not in parts: the row that carries the name, wherever it is.
  if (!homes) {
    const all = [...names.accounts, ...names.debts.map((d) => d.name), ...names.bills, ...names.allocations, ...names.plans, ...names.kinds];
    const said = saidIn(pressed, all);
    return { spots: [...(pressed.id ? [pressed.title] : []), ...said.title, ...(pressed.id ? said.detail : [])].map((name) => ({ name })) };
  }
  const spotsFor = (pick: "title" | "detail"): LandSpot[] => {
    const rows = homes.flatMap(([list, parts]) => saidIn(pressed, list)[pick].map((name) => ({ name, parts })));
    rows.sort((a, b) => b.name.length - a.name.length);
    return [...rows.flatMap((r) => r.parts.map((p) => ({ part: p, name: r.name }))), ...(rows[0] && !part ? [{ part: rows[0].parts[0]! }] : [])];
  };
  const title = spotsFor("title");
  // A part named in what was pressed comes before a name only said beside it: "December spending", with Food in its words, is the month.
  if (title.length > 0 || part) return { spots: end(title) };
  return { spots: end(spotsFor("detail")) };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** The month a title names ("November spending"), as "2026-11", or null when it names none, several, or this one. */
export function landingMonth(title: string, asOf: IsoDate): string | null {
  const said = [...title.matchAll(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\b(?:\s+(\d{4})\b)?/gi)]
    // "may" is a verb far more often than a month: only with its capital, a year, or "in" before it.
    .filter((m) => m[1]!.toLowerCase() !== "may" || m[2] !== undefined || (m[1] === "May" && !/^\s+(?:be|have|not|need)\b/.test(title.slice((m.index ?? 0) + 3))))
    .map((m) => {
      const month = MONTHS.indexOf(m[1]!.toLowerCase()) + 1;
      const now = getMonth(asOf);
      return { month, year: m[2] ? Number(m[2]) : month <= now ? getYear(asOf) : getYear(asOf) - 1 };
    });
  const one = said[0];
  if (!one || said.some((s) => s.month !== one.month || s.year !== one.year)) return null;
  if (one.month === getMonth(asOf) && one.year === getYear(asOf)) return null;
  return `${one.year}-${String(one.month).padStart(2, "0")}`;
}
