/**
 * What a short message is read as, by the small readers the chat asks first
 * (23 December 2026 sweep). Each reader answers for one situation, so what it
 * leaves alone matters as much as what it takes.
 */
import { describe, expect, it } from "vitest";
import { asksAboutThat } from "./entryAbout";
import { openingOf } from "./entryRefs";
import { amendFile, readExportAsk } from "./exportAsk";
import { amendKindAdd } from "./kindAdd";
import { asksAboutLimit } from "./limitAsk";
import { eitherAsked } from "./pickAsk";
import { sameMonthDay } from "./plannerAsk";
import { LISTS, TODAY } from "./smallLedger.testkit";
import { figureOnAccount } from "./smallTalk";

const kinds = LISTS.spendingTypes.map((k) => k.name);

describe("two kinds set against each other", () => {
  it.each(["compare food and transport in july", "compare food with transport", "difference between food and transport", "which is more, food or transport"])("%s", (said) => expect(eitherAsked(said, kinds)).toEqual(["Food", "Transport"]));
  it("is not two kinds only named together", () => expect(eitherAsked("food and transport in july", kinds)).toBeNull());
});

describe("a kind's limit, asked for by its budget", () => {
  it.each(["what is my budget for food", "how much is the budget on food", "food budget left?", "food budget 2026", "my food limit"])("%s", (said) => expect(asksAboutLimit(said, ["Food"])).toBe(true));
  it.each(["set the budget for food to 500", "what is my budget for september", "food budget 2000"])("is not: %s", (said) => expect(asksAboutLimit(said, ["Food"])).toBe(false));
});

describe("a word about the statement on a card", () => {
  const july = readExportAsk("export my july statement as pdf", TODAY)!;
  it("changes the kind of file, the months or the sheet", () => {
    expect(amendFile(july, "as a spreadsheet", TODAY)).toMatchObject({ format: "csv", fromMonth: 7, toMonth: 7 });
    expect(amendFile(july, "only june", TODAY)).toMatchObject({ fromMonth: 6, toMonth: 6, format: "pdf" });
    expect(amendFile(july, "june to august", TODAY)).toMatchObject({ fromMonth: 6, toMonth: 8 });
    expect(amendFile(july, "expenses only", TODAY)).toMatchObject({ type: "expense", fromMonth: 7 });
  });
  it.each(["as pdf", "make it 500", "lunch 120 cash"])("changes nothing for: %s", (said) => expect(amendFile(july, said, TODAY)).toBeNull());
});

describe("a word about a new category waiting on its card", () => {
  const pets = { list: "spendingTypes", name: "Pets" } as const;
  it.each([
    ["as a bill", "bills"],
    ["no, a subscription", "subscriptions"],
    ["under income", "revenueCategories"],
  ])("%s", (said, list) => expect(amendKindAdd(said, pets)).toMatchObject({ name: "Pets", list }));
  it.each(["a bill of 500", "thanks"])("is not about it: %s", (said) => expect(amendKindAdd(said, pets)).toBeNull());
});

describe("a figure and an account alone", () => {
  const accounts = [...LISTS.wallets, ...LISTS.savings];
  it("is a figure on that account", () => {
    expect(figureOnAccount("160 from Wallet B", accounts)).toEqual({ amount: 16000, account: "Wallet B" });
    expect(figureOnAccount("500 cash", accounts)).toEqual({ amount: 50000, account: "Cash" });
    expect(figureOnAccount("spent 250 from cash", accounts)).toEqual({ amount: 25000, account: "Cash" });
  });
  it.each(["160 to Wallet B", "500 cash for lunch", "is 500 cash", "500 cash left", "500 + 20 cash"])("is something more: %s", (said) => expect(figureOnAccount(said, accounts)).toBeNull());
});

describe("a day said for a plan, with no month", () => {
  it("is in the plan's own month", () => {
    expect(sameMonthDay("on the 15th", "2026-12-20", TODAY)).toBe("2026-12-15");
    expect(sameMonthDay("the 22nd", "2026-12-20", TODAY)).toBe("2026-12-22");
  });
  it.each([
    ["on september 3", "2026-12-20"],
    ["to the 31st", "2026-09-20"],
    ["next month", "2026-12-20"],
    ["on the 5th", "2026-08-31"],
  ])("is nothing when it is not one: %s", (said, due) => expect(sameMonthDay(said, due, TODAY)).toBeNull());
});

describe("what the last answer was about", () => {
  it.each(["why so high?"])("a question about it: %s", (said) => expect(asksAboutThat(said)).toBe(true));
  it.each(["what about the one before that?", "and after that?", "what was before it"])("a neighbour, not it: %s", (said) => expect(asksAboutThat(said)).toBe(false));
  it("is its opening sentence, without the marks", () => {
    expect(openingOf("**You spent ₱1,392.00 on Food in July 2026.** The largest was #0039, ₱500.00.")).toBe("You spent ₱1,392.00 on Food in July 2026.");
    expect(openingOf("**#0045 is a Food entry** of ₱120.00.")).toBe("#0045 is a Food entry of ₱120.00.");
  });
});
