import { describe, expect, it } from "vitest";

import { walletBalance } from "./balances";
import { outstandingOf, type Debt } from "./debt";
import { checkDraft, draftToTransactions, emptyDraft, type Draft } from "./entry";
import { readGivenOn, readPassedOn, type HeldFor } from "./passedOn";
import { movesOf, readStory, storyDrafts, storyWords } from "./passedStory";
import { totalsFor } from "./totals";
import type { ReferenceLists } from "./types";

/** Money sent to be given to someone else, and the owner's own used in its place (owner, 29 December 2026). Names and figures invented. */

const ACCOUNTS = ["Wallet A", "Wallet B", "Cash", "Savings Bank"];
const TODAY = "2026-08-22";
const read = (text: string) => readPassedOn(text, ACCOUNTS, TODAY);

describe("the story, however it is told", () => {
  const whole = { from: "Mother", to: "Grandmother", into: "Wallet A", out: "Wallet B", amount: 80_000, given: 80_000, fee: 1_500, feeTheirs: 0 };
  it.each([
    "My mother send me 800 in wallet a as to give to my grandmother Chrismass gift. But since i cannot withdraw or send it because it required a fee like 15 pesos to be send to someone's other wallet i used my own money like wallet b 800 + 15 fee",
    "Can the system do this?\n\nMy mother send me 800 in wallet a as to give to my grandmother Chrismass gift. But since i cannot send it because it required a fee like 15 pesos i used my own money like wallet b 800 + 15 fee\n\nLike ca the system do this scenario?",
    "my mother sent me 800 in wallet a to give to my grandmother, I sent it to her from my wallet b with 15 fee",
    "my mother sent 800 to my wallet a for my grandmother but i sent it from wallet b, 800 + 15",
    "I received 800 in wallet a from my mother for my grandmother. I gave my grandmother 800 from wallet b plus 15 pesos fee",
    "I gave my grandmother 800 from wallet b with 15 fee because my mother sent me 800 in wallet a for her birthday, it is for my grandmother",
    "My mother asked me to give 800 to my grandmother. She sent it to my wallet a but I used wallet b with a 15 fee",
    "pinadalhan ako ni mother ng 800 sa wallet a para kay grandmother, ginamit ko wallet b 800 + 15 fee",
  ])("%s", (said) => {
    expect(read(said)).toMatchObject(whole);
  });

  it("keeps the names, the day and what it was for", () => {
    expect(read("yesterday tita Ana sent me 500 in wallet a for Ben's birthday, i gave it to Ben in cash today")).toMatchObject({ from: "Tita Ana", to: "Ben", into: "Wallet A", out: "Cash", fee: 0, occasion: "birthday gift", cameOn: "2026-08-21", gaveOn: "2026-08-22" });
  });

  it("goes out of the same account when no other is said, and asks when only 'my own money' is", () => {
    expect(read("my mom sent me 500 in wallet a for my lola, i sent it to her with 10 fee")).toMatchObject({ into: "Wallet A", out: "Wallet A", fee: 1_000 });
    expect(read("my mom sent me 500 in wallet a for my lola, i used my own money 500")).toMatchObject({ into: "Wallet A", out: "" });
    // Never the account it was sent to.
    expect(read("my mom sent me 500 in cash for my lola, i sent it from wallet b to her wallet a, 10 fee")).toMatchObject({ into: "Cash", out: "Wallet B" });
  });

  it("knows a part given, and a fee the sender covered", () => {
    expect(read("mom sent me 500 in wallet a to give to my lola, i gave her 300 in cash")).toMatchObject({ amount: 50_000, given: 30_000, fee: 0 });
    expect(read("mom sent me 515 in wallet a to give to my lola, i sent 500 from wallet a with 15 fee")).toMatchObject({ amount: 51_500, given: 51_500, fee: 0, feeTheirs: 1_500 });
    expect(read("mom sent me 500 in wallet a to give to my lola, i sent 510 from wallet b, 10 fee included")).toMatchObject({ amount: 50_000, given: 50_000, fee: 1_000 });
  });
});

describe("what is another story", () => {
  it.each([
    "my mother sent me 500 in wallet a to give to my grandmother",
    "my mother sent me 500 in wallet a for my birthday, i sent 200 to Ben from wallet b",
    "my mother sent me 500 in wallet a",
    "my mother gave me 500 allowance and i gave my grandmother 100",
    "i sent my grandmother 500 from wallet b with 10 fee",
    "my mother sent me 500 in wallet a for my grandmother. i will send it tomorrow from wallet b",
    "my mother sent me 500 in wallet a for my grandmother and i used 120 for food from cash",
    "my mother sent me 500 in wallet a for my grandmother. i sent 200 to Carl from cash",
    "i received 2000 from Acme in wallet b, i sent 500 to my mom",
    "spent 150 on food and 90 on drinks from cash",
    "my friend sent me 500 in wallet a for the movie, i paid 500 from wallet b",
  ])("%s", (said) => {
    expect(read(said)).toBeNull();
  });
});

describe("the second half told on its own", () => {
  const mother: HeldFor = { key: "#0012", name: "Mother", amount: 80_000, about: "To give to my grandmother", into: "Wallet A", cameOn: "2026-08-20" };
  const carl: HeldFor = { key: "#0009", name: "Carl", amount: 30_000, about: "Club fund", into: "Cash", cameOn: "2026-08-10" };
  const given = (text: string) => readGivenOn(text, ACCOUNTS, TODAY, [mother, carl]);
  it.each([
    "i gave it to my grandmother from wallet b, 800 + 15 fee",
    "I gave my grandmother 800 from wallet b with 15 fee, the money of my mom",
    "sorry i already sent it to lola using wallet b with 15 fee",
  ])("%s", (said) => {
    expect(given(said)).toMatchObject({ key: "#0012", story: { from: "Mother", to: expect.stringMatching(/Grandmother|Lola/), into: "Wallet A", out: "Wallet B", amount: 80_000, given: 80_000, fee: 1_500 } });
  });
  it("a part of it, and the day", () => {
    expect(given("yesterday i gave half of it to my grandmother, 400 from wallet a")).toMatchObject({ story: { given: 40_000, out: "Wallet A", gaveOn: "2026-08-21" } });
  });
  it("leaves a gift of their own, and money nobody left with them", () => {
    for (const said of ["i gave my grandmother 200 from cash", "i gave Ben 800 from wallet b", "i spent 800 on food", "i gave my grandmother 900 from wallet b", "did i give it to my grandmother?"]) expect(given(said), said).toBeNull();
    expect(readGivenOn("i gave it to my grandmother from wallet b", ACCOUNTS, TODAY, [])).toBeNull();
    // Whose money it was, said, with none of it on record.
    expect(readGivenOn("i gave my grandmother 500 from wallet b with 10 fee, the money of my mom", ACCOUNTS, TODAY, [])).toMatchObject({ key: "", story: { from: "Mom", to: "Grandmother", given: 50_000, fee: 1_000, out: "Wallet B" } });
    expect(readGivenOn("i gave my grandmother 500 from wallet b, my own money", ACCOUNTS, TODAY, [])).toBeNull();
  });
});

describe("what it does to the ledger", () => {
  const p = read("my mother sent me 800 in wallet a to give to my grandmother for christmas, I used my own money, wallet b 800 + 15 fee")!;
  const [held, passed] = storyDrafts(movesOf(p), emptyDraft(TODAY)).map((c) => c.draft) as [Draft, Draft];
  const rows = [...draftToTransactions({ ...held, debtId: "mother" }, 1, "h"), ...draftToTransactions({ ...passed, debtId: "mother" }, 2, "p")];

  it("moves both accounts, leaves nothing held, and costs only the fee", () => {
    expect(walletBalance(rows, "Wallet A")).toBe(80_000);
    expect(walletBalance(rows, "Wallet B")).toBe(-81_500);
    expect(outstandingOf(rows, "mother")).toBe(0);
    expect(totalsFor(rows)).toMatchObject({ fees: 1_500, spending: 0 });
  });

  it("is said in one table, with what is left where", () => {
    const words = storyWords({ moves: movesOf(p), errand: "", feeTheirs: 0, asked: false });
    expect(words).toContain("Only the ₱15.00 fee is yours.");
    expect(words).toContain("| You gave it to Grandmother | Wallet B | \u2212₱800.00 |");
    expect(words).toContain("The ₱800.00 that stays in Wallet A is yours now, because your own ₱800.00 from Wallet B went in its place. In all you are ₱15.00 down, the fee.");
    expect(words).toContain("After both you hold nothing for Mother, so there is nothing more to record.");
    expect(held.description).toBe("Christmas gift for Grandmother, from Mother");
  });

  /*
   * Passing on more than was held booked the rest as interest, which is
   * spending, while the card said they would owe it back.
   */
  it("never books someone's own money as interest, whatever is held", () => {
    const mother: Debt = { id: "mother", name: "Mother", kind: "payable", form: "pass-through", counterparty: "Mother", counterpartyType: "person", openedDate: TODAY, wallet: "Wallet A", interestType: "none", interestRate: 0, notes: "", archived: false };
    const reference = { wallets: ACCOUNTS.slice(0, 3), savings: ["Savings Bank"], spending: [], revenue: [], bills: [], subscriptions: [], credits: ["Mother"] } as unknown as ReferenceLists;
    const giving = { ...passed, debtId: "mother" };
    const alone = checkDraft(giving, [], reference, [mother], TODAY);
    expect(alone.repaymentSplit).toBeUndefined();
    expect(alone.warnings.map((w) => w.message).join(" ")).toContain("You hold nothing for Mother, so this is your own money and Mother will owe it to you. If they sent it, add what you received first.");
    const saved = draftToTransactions(giving, 1, "p", alone.repaymentSplit);
    expect(saved).toHaveLength(1);
    expect(totalsFor(saved)).toMatchObject({ interest: 0, fees: 1_500, spending: 0 });
    expect(outstandingOf(saved, "mother")).toBe(-80_000);
    // With what came in on the card above it, there is nothing to warn about.
    const after = checkDraft(giving, [], reference, [mother], TODAY, rows.slice(0, 1));
    expect(after.warnings.map((w) => w.message).join(" ")).not.toMatch(/You hold|interest/);
  });
});
