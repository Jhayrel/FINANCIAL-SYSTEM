/**
 * Misreadings found by replaying the owner's own chat and ledger against what
 * they saved (14 December 2026). The sentences here are invented in the same
 * shapes; none of the owner's figures or names are used.
 */
import { describe, expect, it } from "vitest";

import { REFERENCE, TODAY } from "./eval/corpus";
import { kindAt, kindsNamed, readEntry, readParts, splitEntries } from "./readEntry";
import type { Transaction } from "./types";

const read = (s: string) => readEntry(s, [], REFERENCE, TODAY);
const kinds = REFERENCE.spendingTypes.map((t) => t.name);

describe("a kind named in another form, or with a slip", () => {
  it("finds the kind in another form of the word", () => {
    expect(kindAt("spent 300 treating my cousins", "Treat")?.exact).toBe(false);
    expect(kindAt("traveled to the city 400", "Travel")).not.toBeNull();
    expect(kindAt("bike repair 900 cash", "Repairs")).not.toBeNull();
  });

  it("finds a letter typed twice or two letters swapped", () => {
    expect(kindAt("paid 120 for foood", "Food")).not.toBeNull();
    expect(kindAt("paid 80 for travle", "Travel")).not.toBeNull();
    expect(kindAt("paid 80 for shcool", "School")).not.toBeNull();
  });

  it("never takes a different word for a kind", () => {
    expect(kindAt("had a great lunch 120", "Treat")).toBeNull();
    expect(kindAt("good morning 50", "Food")).toBeNull();
    expect(kindAt("foods and games at the mall", "Food")).toBeNull();
  });

  it("puts the first one named first", () => {
    expect(kindsNamed("300 treat snacks in the travel", kinds).map((k) => k.name)).toEqual(["Treat", "Travel"]);
    expect(kindsNamed("home needs 200", kinds).map((k) => k.name)).toEqual(["Home Needs"]);
  });

  it("files the entry under the first kind named and says the other was named too", () => {
    const r = read("spent 400 in traveling to the coast, fare and food cash");
    expect(r.draft).toMatchObject({ flow: "Spending", item: "Travel", amount: 40_000 });
    expect(r.because).toContain("Booked as Travel, which you named first; you also named Food. Check the item.");
    expect(read("I paid 120 for foood using cash").draft).toMatchObject({ item: "Food", amount: 12_000, fromWallet: "Cash" });
    expect(read("spent 900 on treating my friends at a restaurant cash").draft.item).toBe("Treat");
  });
});

describe("everyday words", () => {
  it("knows merienda, a night out and an entrance fee", () => {
    expect(read("bought turon 30 cash").draft.item).toBe("Food");
    expect(read("paid 250 for our night out cash").draft.item).toBe("Fun");
    expect(read("entrance fee 80 cash").draft).toMatchObject({ item: "Fun", amount: 8_000, fee: 0 });
  });
});

describe("a later part that says only how much and where", () => {
  it("takes the kind of the part before it", () => {
    const lines = splitEntries("I received 2000 allowance in maya, then 400 in gcash");
    const [first, second] = readParts(lines, [], REFERENCE, TODAY);
    expect(first?.draft).toMatchObject({ flow: "Revenue", item: "Allowance", amount: 200_000 });
    expect(second?.draft).toMatchObject({ flow: "Revenue", item: "Allowance", amount: 40_000, toWallet: "Gcash" });
  });

  it("never when the part names something of its own", () => {
    const [, second] = readParts(splitEntries("spent 100 on lunch then 50 widget cash"), [], REFERENCE, TODAY);
    expect(second?.draft.item).toBe("");
  });
});

describe("a subscription with a figure in its name", () => {
  // Paid last month, so a short name singles it out.
  const paid: Transaction[] = [
    { id: "s1", recordNumber: 1, date: "2026-08-20", type: "Spending", fromWallet: "Maya", toWallet: "", category: "Subscriptions", item: "Microsoft Office 365", description: "Office 365 subscription", amount: 29_900, fee: 0, total: 29_900, notes: "", status: "Paid" } as Transaction,
  ];
  const withPaid = (s: string) => readEntry(s, paid, REFERENCE, TODAY);

  it("never reads the figure in the name as the price, said in full or short", () => {
    for (const said of ["microsoft 365 299 maya", "Paid Office 365 subscription 299 Maya", "paid 299 for microsoft office 365 maya"]) {
      expect(withPaid(said).draft, said).toMatchObject({ flow: "Spending", item: "Microsoft Office 365", amount: 29_900 });
    }
  });

  it("is never money held for an office", () => {
    const r = withPaid("paid 299 for office maya");
    expect(r.readsAsDebt).toBe(false);
    expect(r.draft).toMatchObject({ flow: "Spending", item: "Microsoft Office 365", amount: 29_900 });
    expect(read("received 5000 for the company, not mine").readsAsDebt).toBe(true);
  });
});

describe("store numbers and fees", () => {
  it("never takes a price with centavos or thousands for a store number", () => {
    expect(read("bought from an online shop 247.10 gcash").draft.amount).toBe(24_710);
    expect(read("lunch 1,247 cash").draft.amount).toBe(124_700);
    expect(read("snacks at 711 cash 85").draft.amount).toBe(8_500);
  });

  it("reads a fee that is the thing paid for as the amount", () => {
    expect(read("paid tuition fee 3,200 cash").draft).toMatchObject({ item: "School", amount: 320_000, fee: 0 });
    expect(read("paid 500 for lunch, fee 15").draft).toMatchObject({ amount: 50_000, fee: 1_500 });
    expect(read("sent 1000 to gcash fee 15").draft).toMatchObject({ flow: "Transfer", amount: 100_000, fee: 1_500 });
  });
});
