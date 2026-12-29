/** Money told as moved is recorded, whatever word stands in the sentence (29 December 2026). */
import { describe, expect, it } from "vitest";
import { wantsChart, wantsStatement } from "./charts";
import type { Debt } from "./debt";
import { fillDebt } from "./debtFill";
import { itemShown } from "./entryWords";
import { isQuestion } from "./intent";
import { readEntry } from "./readEntry";
import { asHappened } from "./saidNow";
import { asksToBeSent, plainlyAnEntry, tellsMoneyMoved } from "./toldMoney";
import type { ReferenceLists, Transaction } from "./types";

const TODAY = "2026-08-20";
const REFERENCE = {
  wallets: ["Cash", "Wallet A", "Wallet B"], savings: [], bills: [], subscriptions: [], credits: ["Pay Later"], revenueCategories: ["Allowance"],
  spendingTypes: [{ name: "Food", remark: "" }, { name: "School", remark: "" }],
} as ReferenceLists;

describe("an entry with a word for a file or a picture in it", () => {
  const TOLD = [
    "my friend send me 300 in wallet a for my birthday gift",
    "he send me 100 in wallet b",
    "paid 50 to print my thesis from cash",
    "bought a file case 45 cash",
    "paid 75 cash for a copy of my birth certificate",
    "paid 500 from wallet a for my excel class",
    "bought a chart for my room 120 cash",
    "paid 40 cash for the statement of account in school",
    "i used my own money like 350 cash for the school project",
  ];
  it.each(TOLD)("%s", (said) => {
    expect(tellsMoneyMoved(said)).toBe(true);
    expect(plainlyAnEntry(said)).toBe(true);
    expect(wantsStatement(said)).toBe(false);
    expect(wantsChart(said)).toBe(false);
  });

  it("a file or a picture asked for is still made", () => {
    for (const said of ["send me a pdf of my spending", "can you send me my statement", "please send me a copy", "export what i spent in the last 30 days", "my spending over 500 that i paid as pdf", "give me a statement of wallet a"])
      expect(wantsStatement(said), said).toBe(true);
    for (const said of ["i spent 500 on food, show me a chart", "chart what i paid over 500"]) expect(wantsChart(said), said).toBe(true);
    expect(asksToBeSent("my friend send me money")).toBe(false);
  });

  it("what is about a row already there is not a new one", () => {
    for (const said of ["the 500 i paid for food should be 600", "delete the 500 i paid for food", "i paid 500 not 600", "have i paid netflix 149", "had i paid the internet 1500", "if i spent 2000 on shoes would i still be okay"]) expect(plainlyAnEntry(said), said).toBe(false);
  });
});

describe("what someone did, said as if it were now", () => {
  it.each([
    ["my mother give me 500 in cash", "my mother gave me 500 in cash"],
    ["ana pay me 200 cash", "ana paid me 200 cash"],
    ["yesterday my friend dan lend me 300 cash", "yesterday my friend dan lent me 300 cash"],
    ["my mother send 500 to my wallet a", "my mother sent 500 to my wallet a"],
  ])("%s", (said, was) => expect(asHappened(said)).toBe(was));

  it.each(["send me 500", "please give me 5 tips", "give me 10 biggest expenses", "my mother give me 500 every week", "if my mom send me 500", "i paid 100 for dan, he'll pay me back", "can my friend send me 500?"])("left as it is: %s", (said) =>
    expect(asHappened(said)).toBe(said),
  );
  it("and it is not a question", () => {
    expect(isQuestion("my mother give me 500 for my allowance in cash")).toBe(false);
    expect(isQuestion("give me 10 biggest expenses")).toBe(true);
  });
});

describe("money borrowed from a person is owed to that person", () => {
  const card = { id: "card", name: "Pay Later", kind: "payable", form: "credit-line", counterparty: "Pay Later", counterpartyType: "platform", openedDate: "2026-01-01", wallet: "Wallet A", interestType: "none", interestRate: 0, notes: "", archived: false } as unknown as Debt;
  const filled = (said: string) => fillDebt(readEntry(said, [], REFERENCE, TODAY).draft, said, [card], [], REFERENCE.wallets, TODAY);
  it.each([
    ["my sister lent me 200 in cash because i forgot my wallet", "Sister"],
    ["ana lent me 200 cash", "Ana"],
    ["my friend dan lent me 300 cash", "Dan"],
    ["i borrowed 200 from my cousin, cash", "Cousin"],
    ["my friend let me borrow 300 cash", "Friend"],
    ["nangutang ako kay ana ng 200 cash", "Ana"],
    ["pinautang ako ni kuya ng 500 cash", "Kuya"],
  ])("%s", (said, who) => {
    const got = filled(said);
    expect(got.newPerson).toBe(who);
    expect(got.draft).toMatchObject({ debtEffect: "draw", toWallet: "Cash" });
    expect(got.draft.debtId).toBeUndefined();
  });
  it("and paid back to them", () => {
    for (const [said, who] of [["returned the 200 i borrowed from my sister, cash", "Sister"], ["paid my debt to my friend 300 cash", "Friend"]] as const) {
      expect(filled(said).newPerson, said).toBe(who);
      expect(filled(said).draft, said).toMatchObject({ debtEffect: "repay", fromWallet: "Cash" });
    }
  });
  it("a lender nobody knows is asked about, and the credit line keeps its own", () => {
    expect(filled("someone lent me 100 cash").draft.debtId).toBeUndefined();
    expect(filled("borrowed 500 from credit line to wallet a").draft.debtId).toBe("card");
    expect(filled("paid 500 to pay later from wallet a").draft.debtId).toBe("card");
  });
});

it("the Item column names the person on a row saved with no item", () => {
  const line = { id: "ana", name: "Ana" } as Debt;
  expect(itemShown({ type: "Debt", item: "", debtId: "ana" } as Transaction, [line])).toBe("Ana");
  expect(itemShown({ type: "Spending", item: "Food" } as Transaction, [line])).toBe("Food");
});
