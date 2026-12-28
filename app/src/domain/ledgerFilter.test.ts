/** The Database's filters, on invented rows. */
import { describe, expect, it } from "vitest";

import { readListAsk, rowsIn, setFilter } from "./ledgerList";
import { customContext } from "./customStatement";
import { asListed, dateOptions, datesPicked, daysLabel, daysOf, filterWords, inDays, kindOptions, kindsOf, ledgerDays, ledgerPasser, NO_FILTER, typedDays, withType, type LedgerFacts, type LedgerFilter } from "./ledgerFilter";
import { LISTS, DEBTS, ROWS } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const asOf = "2026-08-29";
let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  return { ...ROWS[1]!, id: `f${n}`, recordNumber: 900 + n, type: "Spending", category: "Spending", item: "Food", fromWallet: "Cash", toWallet: "", fee: 0, amount: 10_000, total: 10_000, date: "2026-08-10", ...over } as Transaction;
};
const rows = [
  row({ date: "2026-08-10" }),
  row({ date: "2026-08-12", item: "Pets", fromWallet: "Wallet B" }),
  row({ date: "2026-08-30", item: "Pets" }),
  row({ date: "2024-05-03" }),
  row({ date: "2024-05-04", category: "" as never, item: "Food" }),
  row({ date: "2026-07-28", coversTo: "2026-08-02", item: "Camping" }),
  row({ date: "2026-08-11", type: "Transfer", category: "" as never, item: "", toWallet: "Wallet B", fee: 1_500, total: 11_500 }),
];
const ctx = customContext(LISTS, DEBTS);
const facts: LedgerFacts = { asOf, flagged: new Set([rows[0]!.id]), onBehalf: () => false, kindsFor: (t) => kindsOf(t, ctx) };
const kept = (f: Partial<LedgerFilter>): string[] => rows.filter(ledgerPasser({ ...NO_FILTER, ...f }, facts)).map((t) => `${t.date} ${t.item}`);

describe("the Database's dates", () => {
  it("takes any two dates, either first, and one end left open", () => {
    expect(kept({ days: "d:2026-08-10..2026-08-11" })).toHaveLength(2);
    expect(kept({ days: "d:2026-08-11..2026-08-10" })).toHaveLength(2);
    expect(kept({ days: "d:2026-08-12.." })).toEqual(["2026-08-12 Pets", "2026-08-30 Pets"]);
    expect(kept({ days: "d:..2024-05-03" })).toEqual(["2024-05-03 Food"]);
  });

  it("finds an entry over several days on any of them", () => {
    expect(kept({ days: "d:2026-08-01..2026-08-01" })).toEqual(["2026-07-28 Camping"]);
    expect(inDays({ date: "2026-07-28" }, ledgerDays("month", asOf))).toBe(false);
  });

  it("has the whole month, week and year in them, and a year or a month of its own", () => {
    expect(ledgerDays("month", asOf)).toEqual({ from: "2026-08-01", to: "2026-08-31" });
    expect(ledgerDays("thisWeek", asOf)).toEqual({ from: "2026-08-24", to: "2026-08-30" });
    expect(ledgerDays("year", asOf)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(kept({ days: "y:2024" })).toHaveLength(2);
    expect(kept({ days: "m:2026-07" })).toHaveLength(1);
  });

  it("offers only dates with an entry in them, custom ones above the months", () => {
    const labels = dateOptions("all", rows, asOf).map((o) => o.label);
    expect(labels).toEqual(["Any date", "This week", "This month", "Last month", "This year", "Custom dates", "2024", "August 2026", "July 2026", "May 2024"]);
    // What is on is always listed, so the filter never reads as something else.
    expect(dateOptions("d:2026-08-03..2026-08-09", rows, asOf).filter((o) => o.label === "Custom dates")).toEqual([{ id: "d:2026-08-03..2026-08-09", label: "Custom dates" }]);
    expect(dateOptions("today", rows, asOf).map((o) => o.id)).toContain("today");
  });

  it("starts custom dates from the days showing, and never from an empty stretch", () => {
    expect(datesPicked("custom", "m:2024-05", rows, asOf)).toBe("d:2024-05-01..2024-05-31");
    expect(datesPicked("custom", "all", rows, asOf)).toBe("d:2026-08-01..2026-08-29");
    expect(datesPicked("custom", "all", rows, "2027-02-10")).toBe("d:2026-08-01..2026-08-30");
    expect(datesPicked("y:2024", "all", rows, asOf)).toBe("y:2024");
    expect(typedDays("d:2026-08-09..2026-08-03")).toEqual({ from: "2026-08-09", to: "2026-08-03" });
    expect(typedDays("y:2024")).toBeNull();
    expect(daysLabel("y:2024")).toBe("2024");
  });
});

describe("the Database's categories", () => {
  it("finds a fee inside a transfer, and keeps old rows no total counts apart", () => {
    expect(kept({ kind: "fees" })).toEqual(["2026-08-11 "]);
    expect(kept({ kind: "kind:Food" })).toEqual(["2026-08-10 Food", "2024-05-03 Food"]);
    expect(kept({ kind: "old:Food" })).toEqual(["2024-05-04 Food"]);
    const labels = kindOptions(rows, "all", facts.kindsFor).map((o) => o.label);
    expect(labels).toContain("Food (2)");
    expect(labels).toContain("Food, old (1)");
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("keeps a chosen category on the list at none, and drops it when the type has none of it", () => {
    expect(kindOptions([], "kind:Food", facts.kindsFor)[1]!.label).toBe("Food (0)");
    const food = { ...NO_FILTER, kind: "kind:Food" };
    expect(withType(food, "Spending", rows, facts).kind).toBe("kind:Food");
    expect(withType(food, "Transfer", rows, facts).kind).toBe("all");
  });

  it("narrows by all of them together, and says what is on", () => {
    const f: LedgerFilter = { type: "Spending", days: "d:2026-08-01..2026-08-12", kind: "kind:Pets", wallet: "Wallet B" };
    expect(kept(f)).toEqual(["2026-08-12 Pets"]);
    expect(filterWords(f)).toEqual(["Spending", "Pets", "Wallet B", "August 1 to 12, 2026"]);
    expect(kept({ type: "flagged" })).toHaveLength(1);
  });
});

describe("a list in the chat, opened in the Database", () => {
  it("is on the list's own category and month where they hold the same entries", () => {
    expect(daysOf("2026-08-01", "2026-08-31")).toBe("m:2026-08");
    expect(daysOf("2024-01-01", "2024-12-31")).toBe("y:2024");
    expect(daysOf("2026-08-01", "2026-08-15")).toBe("d:2026-08-01..2026-08-15");
    expect(daysOf("", "")).toBe("all");
    expect(asListed({ ...NO_FILTER, kind: "item:Food", days: "m:2026-08" }, rows, facts.kindsFor, asOf).kind).toBe("kind:Food");
    // With its old records in it, no category on the list is the same entries.
    const all = asListed({ ...NO_FILTER, kind: "item:Food" }, rows, facts.kindsFor, asOf);
    expect(all.kind).toBe("item:Food");
    expect(kindOptions(rows, all.kind, facts.kindsFor)[1]!.label).toBe("Food, all of it (3)");
    expect(kindOptions(rows, "item:Food|Pets", facts.kindsFor)[1]!.label).toBe("Food and Pets (5)");
  });

  it("shows the same entries", () => {
    for (const words of ["show all food entries in august 2026", "list my spending over 50 from cash", "show all pets and food entries", "list all transfers this month"]) {
      const ask = readListAsk(words, LISTS, asOf);
      if (!ask) continue;
      const show = setFilter(ask.set)!;
      const wide = rows.filter((t) => !t.coversTo);
      const there = wide.filter(ledgerPasser(show.filter, facts)).map((t) => t.id);
      expect(there, words).toEqual(expect.arrayContaining(rowsIn(ask.set, wide).map((t) => t.id)));
      if (!show.query) expect(there.length, words).toBe(rowsIn(ask.set, wide).length);
    }
  });
});
