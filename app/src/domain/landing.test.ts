/** Where a press lands on the screen it opens ("i dont know what to look at", 28 December 2026). Invented names. */
import { describe, expect, it } from "vitest";

import type { GoScreen } from "./goAsk";
import { isBehalf, landingMonth, landingOf, type LandNames } from "./landing";

const NAMES: LandNames = {
  accounts: ["Cash", "Wallet A", "Wallet A Savings"],
  debts: [
    { id: "d1", name: "Pay Later" },
    { id: "d2", name: "Bank Loan" },
  ],
  behalf: ["Dan"],
  kinds: ["Drinks", "Pets", "Camping"],
  bills: ["Water", "Netflix"],
  allocations: ["Camping"],
  plans: ["New tent"],
};
const first = (screen: GoScreen, title: string, detail = "", id?: string) => landingOf(screen, { title, detail, ...(id ? { id } : {}) }, NAMES).spots[0];

describe("the part of a screen a press meant", () => {
  it.each<[GoScreen, string, string, object]>([
    ["budget", "December spending", "₱100.00 over, most of it Drinks.", { part: "month" }],
    ["budget", "Drinks is past its limit", "", { part: "limits", name: "Drinks" }],
    ["budget", "Water bill", "", { part: "bills", name: "Water" }],
    ["budget", "Bills and subscriptions", "Netflix is still to pay.", { part: "bills" }],
    ["budget", "What is left", "Pets took the most.", { part: "limits", name: "Pets" }],
    ["dashboard", "Safe to spend", "₱0.00, as Pay Later is due.", { part: "safe" }],
    ["dashboard", "How much is my short fall?", "", { part: "safe" }],
    ["dashboard", "Wallet A Savings is running low", "", { part: "accounts", name: "Wallet A Savings" }],
    ["dashboard", "Net worth", "", { part: "accounts" }],
    ["dashboard", "Netflix is due", "", { part: "bills", name: "Netflix" }],
    ["dashboard", "Dan owes you", "", { part: "behalf", name: "Dan" }],
    ["planner", "New tent plan", "", { part: "plans", name: "New tent" }],
    ["settings", "Drinks", "", { name: "Drinks" }],
  ])("%s, %s", (screen, title, detail, spot) => expect(first(screen, title, detail)).toEqual(spot));

  it("opens the debt that was named, from the title before the words beside it", () => {
    expect(landingOf("debt", { title: "Bank Loan", detail: "Due after Pay Later." }, NAMES)).toMatchObject({ debt: "d2", spots: [{ part: "debt" }, { part: "debts" }] });
    expect(landingOf("debt", { title: "Due next", detail: "Pay Later, in 9 days." }, NAMES).debt).toBe("d1");
    expect(landingOf("debt", { title: "Total debts", detail: "" }, NAMES)).toEqual({ spots: [{ part: "debts" }, { part: "debt" }] });
    expect(landingOf("debt", { title: "Total debts", detail: "" }, { ...NAMES, debts: [NAMES.debts[0]!] }).debt).toBe("d1");
  });

  it("always ends on a part that is on the screen, whatever was pressed", () => {
    for (const title of ["", "Hello", "Drinks", "Something else entirely"]) {
      expect(landingOf("budget", { title, detail: "" }, NAMES).spots.at(-1)).toEqual({ part: "month" });
      expect(landingOf("dashboard", { title, detail: "" }, NAMES).spots.at(-1)).toEqual({ part: "attention" });
      expect(landingOf("planner", { title, detail: "" }, NAMES).spots.at(-1)).toEqual({ part: "plans" });
    }
  });

  it("follows a finding from the bell by what it is, then by its own words", () => {
    expect(first("budget", "Spending faster than the budget allows", "", "budget-pace")).toEqual({ part: "month" });
    expect(first("budget", "The spending budget counts on income still to come", "", "budget-beyond-money")).toEqual({ part: "room" });
    expect(first("budget", "January's bills need more than is left", "", "next-month-short-2027-01")).toEqual({ part: "safe" });
    expect(landingOf("insights", { id: "x", title: "Wants grew", detail: "Drinks and Pets." }, NAMES).spots).toEqual([{ name: "Wants grew" }, { name: "Drinks" }, { name: "Pets" }]);
  });

  it("never takes a name inside a longer word for the name", () => {
    expect(first("budget", "Petsmart spending")).toEqual({ part: "month" });
    expect(isBehalf("Dan owes you", ["Dan"])).toBe(true);
    expect(isBehalf("Danger", ["Dan"])).toBe(false);
  });
});

describe("the month a point is about", () => {
  it.each([
    ["November spending", "2026-11"],
    ["January 2027 budget", "2027-01"],
    ["December spending", null],
    ["Spending may go over", null],
    ["May spending", "2026-05"],
    ["October and November spending", null],
    ["Safe to spend", null],
  ])("%s", (title, month) => expect(landingMonth(title, "2026-12-28")).toBe(month));
});
