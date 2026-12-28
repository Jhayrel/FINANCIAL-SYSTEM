/** The ten hard questions of 28 December 2026, on invented data: each worked out on the device and pinned here. */
import { describe, expect, it } from "vitest";
import { withoutFalseDenial } from "./aiText";
import { suggestedCommands, withoutOrderLines } from "./answerCommands";
import { budgetFitWords, readBudgetFits, workBudgetFit } from "./budgetFits";
import { dayWalkWords, firstShort, moveToMake, nthDay, readDayWalk, shortWithDays, usualIncomeOf, type WalkStep } from "./dayWalk";
import { personIn } from "./debtFill";
import { mainOfPair } from "./entryRefs";
import { readSharedPayment, withFinalFigure, workedEntry } from "./entrySums";
import { forgotWhere, withoutForgot } from "./forgotWhere";
import { cutsFor, goalUnderWords, readGoalUnder } from "./goalUnder";
import { rankedIn, readKindStep, whyMonthWords, withoutBiggestWords } from "./kindTalk";
import { lineAsks } from "./lineAsks";
import { oddDates, readRecordLook, recordLookWords, strayFees } from "./recordLook";
import type { IsoDate, Transaction } from "./types";
import { ownWordsOf } from "./verify";
import { readWithoutKind, withoutKindWords } from "./withoutKind";

const asOf = "2026-12-28" as IsoDate;
const row = (n: number, date: string, type: Transaction["type"], item: string, amount: number, more: Partial<Transaction> = {}): Transaction =>
  ({ id: `r${n}`, recordNumber: n, date: date as IsoDate, type, fromWallet: type === "Revenue" ? "" : "Wallet A", toWallet: type === "Revenue" ? "Wallet A" : "", category: type === "Transfer" ? "Transfer" : type, item, description: "", amount, fee: 0, total: amount + (more.fee ?? 0), notes: "", status: "", ...more }) as Transaction;
const step = (on: string, name: string, amount: number, kind: WalkStep["kind"]): WalkStep => ({ on: on as IsoDate, name, amount, kind });

describe("a month in date order", () => {
  const steps = [step("2027-01-03", "Netflix", -10_000, "subscription"), step("2027-01-06", "Pay Later", -300_000, "debt"), step("2027-01-06", "Bank interest", 900, "income"), step("2027-01-10", "Studio job", 900_000, "income"), step("2027-01-31", "Camping", -200_000, "plan")];
  it("is asked for by the order or by the first short day, with a month", () => {
    expect(readDayWalk("My allowance in January is 8,000, Studio might be late until the 10th. Go through January in date order, tell me the first day I run short", asOf, ["Allowance", "Studio job"])).toEqual({
      year: 2027,
      month: 1,
      incomes: [
        { name: "Allowance", amount: 800_000, notBefore: null },
        { name: "Studio job", amount: null, notBefore: 10 },
      ],
    });
    expect(readDayWalk("What did I buy in January?", asOf, [])).toBeNull();
    expect(readDayWalk("Show January day by day in a chart", asOf, [])).toBeNull();
  });
  it("finds the first day and how short", () => {
    expect(firstShort(170_000, steps)).toEqual({ at: steps[1], by: 139_100 });
    expect(firstShort(400_000, steps)).toBeNull();
  });
  it("moves the one thing that settles it, never a plan that falls after it", () => {
    expect(moveToMake(170_000, steps)).toMatchObject({ step: { name: "Pay Later" }, to: "2027-01-10", still: 0 });
    // A plan before the day goes first: it is theirs to place.
    const early = [...steps.slice(0, 4), step("2027-01-05", "Camping", -200_000, "plan")];
    expect(moveToMake(350_000, early)).toMatchObject({ step: { name: "Camping" }, still: 0 });
  });
  it("says both the day and what does not help, and that everyday spending ends it sooner", () => {
    const words = dayWalkWords({ open: 170_000, year: 2027, month: 1, steps, usualDay: 40_000, asOf });
    expect(words).toContain("**You first run short on January 6, 2027, by ₱1,391.00**");
    expect(words).toContain("Skipping Camping (₱2,000.00, Jan\u00a031) does not help");
    expect(words).toContain("With everyday spending it ends sooner: January 2, 2027");
    expect(shortWithDays(170_000, steps, 40_000, asOf, "2027-01-31" as IsoDate)).toEqual({ on: "2027-01-02", by: 30_000 });
  });
  it("says what it rests on when only one income keeps it from running short", () => {
    const words = dayWalkWords({ open: 170_000, year: 2027, month: 1, steps: [...steps, step("2027-01-02", "Allowance", 800_000, "income")], usualDay: 0, asOf });
    expect(words).toContain("you do not run short in January 2027");
    expect(words).toContain("It rests on the Allowance coming before January 6, 2027.");
  });
  it("reads an income's usual month and day from six whole months", () => {
    const pays = ["07", "08", "09", "10", "11"].map((m, i) => row(i + 1, `2026-${m}-05`, "Revenue", "Allowance", 500_000));
    expect(usualIncomeOf("Allowance", pays, asOf)).toEqual({ amount: 500_000, day: 5, steady: true });
    expect(usualIncomeOf("Allowance", pays.slice(0, 2), asOf)).toBeNull();
    const uneven = ["06", "07", "08", "09", "10", "11"].map((m, i) => row(i + 1, `2026-${m}-05`, "Revenue", "Odd jobs", [10_000, 90_000, 20_000, 200_000, 5_000, 80_000][i]!));
    expect(usualIncomeOf("Odd jobs", uneven, asOf)?.steady).toBe(false);
  });
  it("writes a day as people do", () => expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 30].map(nthDay)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "30th"]));
});

describe("a month imagined without a kind", () => {
  const rows = [row(1, "2026-11-03", "Spending", "Drinks", 40_000), row(2, "2026-11-09", "Spending", "Food", 100_000), row(3, "2026-11-01", "Revenue", "Allowance", 120_000)];
  it("is the month they named, already over, and nothing is deleted", () => {
    const ask = readWithoutKind("Delete everything I spent on Drinks in November, then tell me what November looks like. Actually don't delete it, just imagine it.", asOf, ["Food", "Drinks"]);
    expect(ask).toEqual({ item: "Drinks", year: 2026, month: 11 });
    const words = withoutKindWords(ask!, rows);
    expect(words).toContain("**Without Drinks, November 2026 would be ₱1,000.00 spent, not ₱1,400.00**");
    expect(words).toContain("Nothing is deleted");
  });
  it("is not an order to delete, nor a question about the kind", () => {
    expect(readWithoutKind("Delete everything I spent on Drinks in November", asOf, ["Drinks"])).toBeNull();
    expect(readWithoutKind("How much did I spend on Drinks in November?", asOf, ["Drinks"])).toBeNull();
  });
});

describe("whether a budget adds up", () => {
  const said = "Make my January budget 12,000. I expect 18,000 to come in and I want at least 8,000 left at the end. Food 4,000, gas 1,500, drinks 1,000. Does that add up? If not, fix it.";
  const ask = readBudgetFits(said, ["Food", "Gas", "Drinks"])!;
  it("reads the budget, what comes in and what must be left apart", () => {
    expect(ask).toMatchObject({ budget: 1_200_000, income: 1_800_000, keep: 800_000, fix: true });
    expect(ask.kinds.map((k) => k.amount)).toEqual([400_000, 150_000, 100_000]);
    expect(readBudgetFits("Make my January budget 12,000", ["Food"])).toBeNull();
  });
  it("counts the debt due, and cuts what is wanted before what is needed", () => {
    const fit = workBudgetFit(ask, { bills: 150_000, debts: 300_000, wants: ["Drinks"] });
    expect(fit).toMatchObject({ most: 700_000, bills: 150_000, spending: 550_000, addsUp: false });
    expect(fit.kinds.map((k) => k.fits)).toEqual([400_000, 150_000, 0]);
    const words = budgetFitWords(ask, fit, { name: "January 2027", debts: [{ name: "Pay Later", amount: 300_000 }], plans: [], wallets: 0 });
    expect(words).toContain("**No, it does not add up.** ₱18,000.00 in less a ₱12,000.00 budget leaves ₱6,000.00, ₱2,000.00 short of the ₱8,000.00 you want");
    expect(words).toContain("The most the budget can be: ₱7,000.00");
  });
  it("says yes when it does", () => {
    const small = { ...ask, budget: 700_000, kinds: [] };
    expect(budgetFitWords(small, workBudgetFit(small, { bills: 150_000, debts: 0, wants: [] }), { name: "January 2027", debts: [], plans: [], wallets: 0 })).toContain("**Yes, it adds up.**");
  });
});

describe("a goal under conditions", () => {
  const lists = { accounts: ["Bank B (Personal savings)", "Bank"], kinds: ["Food", "Drinks", "Gas"], incomes: ["Studio job"] };
  const ask = readGoalUnder("I want a 45,000 laptop by the end of June without borrowing, without touching Bank B and without cutting food. What happens if Studio skips one month?", asOf, lists)!;
  it("keeps every condition, and the account they named, not the one its name starts with", () => {
    expect(ask).toMatchObject({ what: "laptop", amount: 4_500_000, by: "2027-06-30", noBorrow: true, keep: ["Bank B (Personal savings)"], whole: ["Food"], skips: "Studio job" });
    expect(readGoalUnder("I want a 45,000 laptop by June", asOf, lists)).toBeNull();
  });
  const kinds = [
    { name: "Food", amount: 400_000, want: false },
    { name: "Drinks", amount: 200_000, want: true },
    { name: "Gas", amount: 100_000, want: false },
  ];
  it("never cuts what they said to leave, and halves a need at most", () => {
    expect(cutsFor(300_000, kinds, ["Food"])).toEqual({ cuts: [{ name: "Drinks", from: 200_000, to: 0 }, { name: "Gas", from: 100_000, to: 50_000 }], still: 50_000 });
  });
  it("says no when cuts do not reach it, and what a missed income does", () => {
    const words = goalUnderWords(ask, { income: 1_500_000, costs: 1_200_000, calm: 400_000, kinds, skipped: 1_000_000 }, asOf, { wallets: 0, owed: 0 });
    expect(words).toContain("**Not by June 30, 2027 on what comes in now.**");
    expect(words).toContain("₱7,500.00 a month for 6 months");
    expect(words).toContain("would each have to put away ₱9,500.00 instead of ₱7,500.00");
    expect(words).not.toContain("| Food |");
  });
});

describe("the records looked over", () => {
  it("takes two of the three checks, never one word of them", () => {
    expect(readRecordLook("Find entries that look doubled, dates that don't make sense, and fees with no transfer")).toEqual({ doubled: true, dates: true, fees: true });
    expect(readRecordLook("Did I double my budget?")).toBeNull();
  });
  const rows = [
    row(1, "2026-12-01", "Spending", "Transaction Fee", 1_500),
    row(2, "2026-12-01", "Transfer", "", 50_000, { fee: 1_500 }),
    row(3, "2026-12-05", "Spending", "Transaction Fee", 1_000),
    row(4, "2027-02-01", "Spending", "Food", 9_000),
    row(5, "2026-12-09", "Spending", "Food", 20_000),
    row(6, "2026-12-09", "Spending", "Food", 20_000),
  ];
  it("tells a fee a transfer already holds from a fee with none", () => {
    expect(strayFees(rows).map((f) => [f.fee.recordNumber, f.heldBy?.recordNumber ?? null])).toEqual([[1, 2], [3, null]]);
    expect(oddDates(rows, asOf).map((o) => o.row.recordNumber)).toEqual([4]);
    const words = recordLookWords({ doubled: true, dates: true, fees: true }, rows, asOf);
    expect(words).toContain("#0005 and #0006");
    expect(words).toContain("Nothing was changed");
  });
});

describe("talk that goes on about one kind", () => {
  const rows = [row(1, "2026-05-01", "Spending", "Pets", 300_000, { description: "vet" }), row(2, "2026-05-09", "Spending", "Pets", 20_000), row(3, "2026-07-02", "Spending", "Pets", 30_000), row(4, "2025-03-02", "Spending", "Pets", 10_000)];
  it("reads each step, and leaves a delete alone", () => {
    expect(readKindStep("The second one, show it by month", 2026)).toEqual({ step: "nth", nth: 1, how: "month" });
    expect(readKindStep("Why was the highest month like that?", 2026)).toEqual({ step: "why", end: "highest" });
    expect(readKindStep("and the lowest one, why?", 2026)).toEqual({ step: "why", end: "lowest" });
    expect(readKindStep("Take out the biggest entry, what is left?", 2026)).toEqual({ step: "without" });
    expect(readKindStep("Now the same for last year", 2026)).toEqual({ step: "same", year: 2025 });
    expect(readKindStep("Delete the biggest entry for good", 2026)).toBeNull();
  });
  it("explains the month by its entries, and takes only the biggest out", () => {
    expect(whyMonthWords("Pets", 2026, "highest", rows)).toContain("**May 2026 was highest because of one entry**: #0001 vet, ₱3,000.00 on May 1, 94% of that month's ₱3,200.00.");
    expect(withoutBiggestWords("Pets", 2026, rows)).toContain("**₱500.00 of Pets is left in 2026**");
    expect(withoutBiggestWords("Pets", 2024, rows)).toContain("There is no Pets in 2024");
    expect(rankedIn("School is the biggest. Then Pets, Food", ["Food", "Pets", "School"])).toEqual(["School", "Pets", "Food"]);
  });
  it("is sent line by line when pasted as one list", () => {
    const list = ["What are my three biggest kinds of spending this year?", "The second one, show it by month", "Why was the highest month like that?", "Take out the biggest entry, what is left?", "Now the same for last year"];
    expect(lineAsks(list.join("\n"))).toEqual(list);
  });
});

describe("a payment partly for someone else", () => {
  it("is their own part and the fee, and the rest for the other person", () => {
    expect(readSharedPayment("I paid 1,250 for dinner with Wallet A plus a 45 delivery fee, but 500 of it was for Ben who will pay me back on Friday. Record it properly")).toEqual({
      mine: "I paid 795 for dinner with Wallet A",
      theirs: "I paid 500 for dinner with Wallet A, Ben will pay me back",
      back: 50_000,
      kept: 79_500,
      who: "Ben",
      fee: 4_500,
    });
    expect(personIn("I paid 500 for dinner with Wallet A, Ben will pay me back", ["Wallet A"])).toBe("Ben");
    // Bought for someone, with nothing coming back: all of it is spending.
    expect(readSharedPayment("I paid 1,250 for dinner, but 500 of it was for Ben")).toBeNull();
  });
});

describe("a messy list, each line its own", () => {
  it("takes the amount they changed it to", () => {
    expect(withFinalFigure("coffee 150 wait no 115 cash").text).toBe("coffee 115 cash");
    expect(withFinalFigure("gas 200, sorry I mean 220").text).toBe("gas 220");
    expect(workedEntry("coffee 150 wait no 115 cash").notes).toEqual(["Read as ₱115.00, the amount you changed it to."]);
    for (const plain of ["food 100, 50 cash", "paid 300 and 200 for food", "lunch 95 no drinks"]) expect(withFinalFigure(plain).text).toBe(plain);
  });
  it("asks for the wallet they forgot", () => {
    for (const s of ["load 99, forgot from where", "load 99 don't remember which wallet", "load 99 not sure which account"]) {
      expect(forgotWhere(s)).toBe(true);
      expect(withoutForgot(s)).toBe("load 99");
    }
    expect(forgotWhere("load 99 from Wallet A")).toBe(false);
  });
  it("gives a card its own words, never the whole message", () => {
    const note = "jeep 26 cash\nload 99, forgot from where";
    expect(ownWordsOf(note, { sourceRef: "load 99, forgot from where", amount: 9_900 })).toBe("load 99, forgot from where");
    expect(ownWordsOf("jeep 26 cash", { sourceRef: "the words", amount: 2_600 })).toBe("");
  });
});

describe("what an answer shows", () => {
  it("never cuts a sentence inside an amount", () => {
    expect(withoutFalseDenial("You spent ₱1,234.50 on Drinks. I cannot delete the ₱1,234.50 for you. Nothing changed.")).toBe("You spent ₱1,234.50 on Drinks. Nothing changed.");
  });
  it("hides the lines written for the app", () => {
    expect(withoutOrderLines("You paid ₱795.00.\n\nEntry: Spending ₱795.00, Food, Wallet A")).toBe("You paid ₱795.00.");
    expect(withoutOrderLines("It fits.\nPlan: Ben, PHP 500.00, by 2027-01-01, into Wallet A")).toBe("It fits.");
    expect(withoutOrderLines("Budget: what it is for")).toBe("Budget: what it is for");
    expect(suggestedCommands("Here it is.\nset January spending to 6000 and bills to 1500")).toEqual(["set January spending to 6000 and bills to 1500"]);
  });
  it("opens the purchase when it shares its number with its fee", () => {
    const bought = row(7, "2026-12-01", "Spending", "Food", 90_000, { debtId: "d1" });
    const fee = row(7, "2026-12-01", "Spending", "Fee", 1_000, { debtId: "d1" });
    expect(mainOfPair(fee, bought)).toBe(bought);
    expect(mainOfPair(bought, row(7, "2026-12-02", "Spending", "Food", 5_000))).toBeNull();
  });
});
