import { describe, expect, it } from "vitest";

import { walletBalance } from "./balances";
import { outstandingOf, type Debt } from "./debt";
import { checkDraft, draftToTransactions, emptyDraft } from "./entry";
import { fillDebt, onTheirLine } from "./debtFill";
import { amendStory, readStory, storyAmong, storyDrafts, storyWords } from "./passedStory";
import { readEntry } from "./readEntry";
import { incomeOf, totalsFor } from "./totals";
import type { ReferenceLists } from "./types";

/** Money passing through the owner, in the shapes it takes (owner, 29 December 2026). Names and figures invented. */

const ACCOUNTS = ["Wallet A", "Wallet B", "Cash", "Savings Bank"];
const TODAY = "2026-08-22";
const read = (said: string) => readStory(said, ACCOUNTS, TODAY);
/** "came Mother +800 Wallet A" for each movement. */
const told = (said: string): string[] | null =>
  read(said)?.moves.map((m) => [m.step, m.who, m.to && m.to !== m.who ? `to ${m.to}` : "", m.amount / 100, m.fee ? `fee ${m.fee / 100}` : "", m.account ? `@${m.account}` : ""].filter((x) => x !== "").join(" ")) ?? null;

const STORIES: [string, string[]][] = [
  ["my mother sent 800 to my wallet a for my grandmother but i sent it from wallet b with 15 fee", ["came Mother to Grandmother 800 @Wallet A", "gave Mother to Grandmother 800 fee 15 @Wallet B"]],
  // An errand, and what became of the change.
  ["my mother sent me 1000 in wallet a to buy groceries for her, i bought 850 using my cash and she said keep the change", ["came Mother 1000 @Wallet A", "gave Mother 850 @Cash", "kept Mother 150"]],
  ["my mother sent me 1000 in wallet a to pay her electric bill, i paid 940 from wallet b and i still have the rest", ["came Mother 1000 @Wallet A", "gave Mother 940 @Wallet B"]],
  ["ate gave me 2000 cash to pay her tuition, i paid it using my wallet a with 20 fee", ["came Ate 2000 @Cash", "gave Ate 2000 fee 20 @Wallet A"]],
  ["my boss sent me 3000 in wallet a to buy supplies for the office, i bought 2750 using wallet a and returned the change in cash", ["came Boss 3000 @Wallet A", "gave Boss 2750 @Wallet A", "returned Boss 250 @Cash"]],
  ["my boss gave me 2000 cash to buy office supplies, i spent 1650 and still have 350", ["came Boss 2000 @Cash", "gave Boss 1650 @Cash"]],
  ["mom gave me 1000 cash to buy her medicine, it cost 850", ["came Mom 1000 @Cash", "gave Mom 850 @Cash"]],
  ["my 5 classmates gave me 100 each cash for our project, i paid 480 from wallet a", ["came Classmates 500 @Cash", "gave Classmates 480 @Wallet A"]],
  ["my mother gave me 500 cash to buy her medicine, i bought it and 60 was left", ["came Mother 500 @Cash", "gave Mother 440 @Cash"]],
  ["my mother sent me 500 in wallet a to buy her medicine, i paid 620 from wallet a", ["came Mother 500 @Wallet A", "gave Mother 620 @Wallet A"]],
  // Several who sent it, several it went to, several accounts it left.
  ["my mom sent me 300 and my tita ana sent me 200 in wallet a for my grandmothers gift, i sent 500 from wallet b with 10 fee", ["came Mom to Grandmother 300 @Wallet A", "came Tita Ana to Grandmother 200 @Wallet A", "gave Mom to Grandmother 300 fee 10 @Wallet B", "gave Tita Ana to Grandmother 200 @Wallet B"]],
  ["my mother sent me 1000 in wallet a for my two siblings 500 each, i sent both from wallet b with 10 fee each", ["came Mother to Siblings 1000 @Wallet A", "gave Mother to Siblings (1 of 2) 500 fee 10 @Wallet B", "gave Mother to Siblings (2 of 2) 500 fee 10 @Wallet B"]],
  ["my mother sent me 800 in wallet a for Ana and Ben, i gave 500 to Ana and 300 to Ben from cash", ["came Mother to Ana 800 @Wallet A", "gave Mother to Ana 500 @Cash", "gave Mother to Ben 300 @Cash"]],
  ["my mom sent me 500 in wallet a for my lola, i sent 300 from wallet b with 10 fee and 200 from cash", ["came Mom to Lola 500 @Wallet A", "gave Mom to Lola 300 fee 10 @Wallet B", "gave Mom to Lola 200 @Cash"]],
  // Part of it the owner's: a share, a gift on top, a tip.
  ["my dad sent me 2000 in wallet a, 1500 is for my sister and 500 is mine. i sent my sister 1500 from wallet a", ["came Dad to Sister 1500 @Wallet A", "gave Dad to Sister 1500 @Wallet A", "forMe Dad 500 @Wallet A"]],
  ["my mom sent me 500 in wallet a for my lola, i added 100 of my own and gave her 600 cash", ["came Mom to Lola 500 @Wallet A", "gave Mom to Lola 500 @Cash", "own to Lola 100 @Cash"]],
  ["Dan received his pay of 8000 through my wallet a, i withdrew it with 18 fee and gave him the cash. he gave me 50 for the trouble in cash", ["came Dan 8000 @Wallet A", "gave Dan 8000 fee 18 @Wallet A", "forMe Dan 50 @Cash"]],
  // Withdrawn to hand over: the account it was in is where it left from.
  ["my mother sent me 500 in wallet a for my lola, i withdrew it and gave her the cash, the machine charged 18", ["came Mother to Lola 500 @Wallet A", "gave Mother to Lola 500 fee 18 @Wallet A"]],
  // The fee came out of the gift.
  ["my mother sent me 500 in wallet a for my grandmother but she got only 490 because the 10 fee was deducted", ["came Mother to Grandmother 500 @Wallet A", "gave Mother to Grandmother 500 @Wallet A"]],
  // Not theirs to keep.
  ["someone sent me 500 in wallet a by mistake and i sent it back with 5 fee", ["came Unknown sender 500 @Wallet A", "gave Unknown sender 500 fee 5 @Wallet A"]],
  ["Dan sent me 700 in wallet a by accident, i returned it", ["came Dan 700 @Wallet A", "gave Dan 700 @Wallet A"]],
  // Given first.
  ["my mom asked me to send 500 to my grandmother, i sent it from wallet b with 10 fee and she will pay me back", ["advanced Mom to Grandmother 500 fee 10 @Wallet B"]],
  ["i sent 500 to my grandmother from wallet b for my mom with 10 fee, then my mom sent me 500 in wallet a", ["advanced Mom to Grandmother 500 fee 10 @Wallet B", "paidBack Mom 500 @Wallet A"]],
  ["i sent 500 to my grandmother from wallet b for my mom with 10 fee, then my mom paid me back 510 in wallet a", ["advanced Mom to Grandmother 510 @Wallet B", "paidBack Mom 510 @Wallet A"]],
  ["i bought load for ana 100 from wallet b, she already paid me cash", ["advanced Ana 100 @Wallet B", "paidBack Ana 100 @Cash"]],
  ["i paid my mom's electric bill 940 from wallet b, she will pay me back", []],
  ["my classmates gave me 1200 cash for our project, i ordered the materials online 1150 using wallet a", ["came Classmates 1200 @Cash", "gave Classmates 1150 @Wallet A"]],
  ["tita ana sent me 3000 in wallet a, 1000 each for my 3 cousins, i gave them cash", ["came Tita Ana to Cousins 3000 @Wallet A", "gave Tita Ana to Cousins (1 of 3) 1000 @Cash", "gave Tita Ana to Cousins (2 of 3) 1000 @Cash", "gave Tita Ana to Cousins (3 of 3) 1000 @Cash"]],
  ["my mother sent me 500 in wallet a for grandma, it was down so my friend dan sent it for me and i paid dan 510 cash", ["came Mother to Grandma 500 @Wallet A", "gave Mother to Grandma 500 fee 10 @Cash"]],
  ["what if my mother sends me 500 in wallet a for my grandmother and i use my wallet b 500 + 10 fee?", ["came Mother to Grandmother 500 @Wallet A", "gave Mother to Grandmother 500 fee 10 @Wallet B"]],
  // Not given yet, or told to keep it.
  ["my mother sent me 500 wallet a for my grandmother. my grandmother said i can keep it", ["came Mother to Grandmother 500 @Wallet A", "kept Mother 500"]],
  ["my mom sent me 500 wallet a for lola but i spent it already, i will give it next week", ["came Mom to Lola 500 @Wallet A"]],
];

describe("the shapes it takes", () => {
  it.each(STORIES.filter(([, moves]) => moves.length > 0))("%s", (said, moves) => expect(told(said)).toEqual(moves));

  it.each([
    "my dad sent me 5000 in wallet a for tuition, i paid 4800 from wallet b",
    "Ana sent me 500 in wallet a for her share in the food, i paid 1500 from wallet b",
    "my mother sent me 1000 in wallet a to pay her electric bill, i bought shoes 900 from cash",
    "my friend dan gave me 500 cash and i sent 500 to his wallet a from my wallet a with 15 fee",
    "did my mom send me 500 for my lola?",
    "how much did my mom send me for my grandmother in 2026",
    "my mom will send me 500 tomorrow",
    "i bought groceries 850 from cash and gave the change to my sister",
    "my mother gave me 500 for my birthday",
    "edit #0432 to 500 from my mom for my lola, i gave it",
    "i paid 940 for electric bill from wallet b",
    "got my allowance 2000 in wallet a and paid 500 for food",
    "jeep 26 cash\nlunch 135 wallet a\nmom gave me 1,000 cash, not mine, for the electricity\nload 99",
    "my father gave me 450 for his bill in wallet a",
    "my mother sent me 500 in wallet a for my grandmother, i sent it from wallet b with 10 fee and paid 150 for food from cash",
  ])("leaves alone: %s", (said) => expect(told(said)).toBeNull());
});

describe("told among other entries", () => {
  it("keeps the rest to be read by itself", () => {
    const story = "my mother sent me 500 in wallet a for my grandmother, i sent it from wallet b with 10 fee.";
    expect(storyAmong(`${story} also spent 150 on food from cash`, ACCOUNTS, TODAY)).toMatchObject({ rest: "also spent 150 on food from cash", story: { moves: [{ step: "came" }, { step: "gave" }] } });
    expect(storyAmong(`${story.slice(0, -1)} and paid 150 for food from cash`, ACCOUNTS, TODAY)).toMatchObject({ rest: "paid 150 for food from cash" });
    expect(storyAmong(`jeep 26 cash\n${story}`, ACCOUNTS, TODAY)).toMatchObject({ rest: "jeep 26 cash", story: { moves: [{ step: "came" }, { step: "gave" }] } });
    expect(storyAmong(story, ACCOUNTS, TODAY)?.rest).toBe("");
    expect(storyAmong("jeep 26 cash\nlunch 135 wallet a", ACCOUNTS, TODAY)).toBeNull();
  });
  it("goes on the line a person already has, with the money moving the same way", () => {
    const [held, passed] = storyDrafts(read("my father sent me 500 in wallet a for my sister, i gave it in cash")!.moves, emptyDraft(TODAY)).map((c) => onTheirLine(c.draft, "receivable"));
    expect(held).toMatchObject({ behalf: "owed", debtEffect: "collect", toWallet: "Wallet A", fromWallet: "" });
    expect(passed).toMatchObject({ behalf: "owed", debtEffect: "lend", fromWallet: "Cash", toWallet: "" });
  });
});

describe("a correction while its cards are open", () => {
  const moves = read("my mother sent me 500 in wallet a for my grandmother, i sent it from wallet b with 10 fee")!.moves;
  const change = (said: string) => amendStory(moves, said, ACCOUNTS, TODAY);
  it("changes only what it names", () => {
    expect(change("the fee is 15 not 10")).toMatchObject({ moves: [{ fee: 0 }, { fee: 1_500, amount: 50_000 }], said: ["the fee is ₱15.00"] });
    expect(change("no fee")?.moves[1]).toMatchObject({ fee: 0 });
    expect(change("i gave it in cash not wallet b")?.moves.map((m) => m.account)).toEqual(["Wallet A", "Cash"]);
    expect(change("she sent it to my savings bank")?.moves.map((m) => m.account)).toEqual(["Savings Bank", "Wallet B"]);
    expect(change("it was yesterday")?.moves.map((m) => m.on)).toEqual(["2026-08-21", "2026-08-21"]);
    expect(change("actually it was 600 not 500")?.moves.map((m) => m.amount)).toEqual([60_000, 60_000]);
    expect(change("i only gave 400")?.moves.map((m) => m.amount)).toEqual([50_000, 40_000]);
    expect(change("i used cash and there was no fee")).toMatchObject({ moves: [{ account: "Wallet A" }, { account: "Cash", fee: 0 }] });
  });
  it("leaves alone what is not about them", () => {
    for (const said of ["i paid 150 for food from cash", "cash", "why is the fee mine?", "how much is in wallet a", "add 50 for load", "yes"]) expect(change(said), said).toBeNull();
  });
});

describe("what the shapes do to the ledger", () => {
  /** Every account together, less what is still theirs, is what the owner is up or down. */
  it.each(STORIES.filter(([, moves]) => moves.length > 0))("adds up: %s", (said) => {
    const { moves } = read(said)!;
    const cards = storyDrafts(moves, emptyDraft(TODAY)).map(({ who, draft }) => ({ who, draft: { ...draft, ...(who ? { debtId: who } : {}), fromWallet: draft.fromWallet, toWallet: draft.toWallet } }));
    const rows = cards.flatMap(({ draft }, i) => draftToTransactions(draft, i + 1, `r${i}`));
    const money = ACCOUNTS.reduce((s, a) => s + walletBalance(rows, a), 0);
    const owed = cards.some((c) => c.draft.behalf === "owed");
    const lines = [...new Set(moves.filter((m) => m.who && m.step !== "forMe").map((m) => m.who))].reduce((s, w) => s + outstandingOf(rows, w), 0);
    const total = totalsFor(rows);
    const own = moves.reduce((s, m) => s + (m.step === "own" ? m.amount : 0), 0);
    const income = rows.reduce((s, r) => s + incomeOf(r), 0);
    expect(money - (owed ? -lines : lines)).toBe(income - own - moves.reduce((s, m) => s + m.fee, 0));
    expect(total.interest).toBe(0);
    expect(total.fees).toBe(moves.reduce((s, m) => s + m.fee, 0));
    expect(income).toBe(moves.reduce((s, m) => s + (m.step === "kept" || m.step === "forMe" ? m.amount : 0), 0));
  });
  it("says each in words, with a row for each movement", () => {
    for (const [said, moves] of STORIES) {
      if (moves.length === 0) continue;
      const words = storyWords(read(said)!);
      expect(words, said).not.toMatch(/undefined|NaN/);
      expect(words.split("\n").filter((l) => l.startsWith("| ")).length, said).toBeGreaterThanOrEqual(moves.length + 2);
    }
  });
});

describe("on a line the person already has", () => {
  const father = { id: "father", name: "Father", kind: "receivable", form: "pass-through", counterparty: "Father", counterpartyType: "person", openedDate: "2026-01-01", wallet: "Cash", interestType: "none", interestRate: 0, notes: "", archived: false } as Debt;
  const REFERENCE = { wallets: ACCOUNTS.slice(0, 3), savings: ["Savings Bank"], bills: [], subscriptions: [], revenueCategories: ["Allowance"], spendingTypes: [{ name: "Food", remark: "" }] } as ReferenceLists;
  const filled = (said: string) => fillDebt(readEntry(said, [], REFERENCE, TODAY).draft, said, [father], [], ACCOUNTS, TODAY).draft;
  it("money in stays money in: it was turned into money lent to him", () => {
    for (const said of ["papa gave me 300 for his bill in wallet a", "papa sent me 300 for his electric bill in wallet a"]) expect(filled(said), said).toMatchObject({ debtId: "father", behalf: "owed", debtEffect: "collect", toWallet: "Wallet A", fromWallet: "" });
  });
  it("and on one archived, which it reopens", () => {
    const said = "papa gave me 300 for his bill in wallet a";
    expect(fillDebt(readEntry(said, [], REFERENCE, TODAY).draft, said, [{ ...father, archived: true }], [], ACCOUNTS, TODAY).draft).toMatchObject({ debtId: "father", debtEffect: "collect", toWallet: "Wallet A" });
  });
  it("what is kept counts the card above it", () => {
    const mother: Debt = { ...father, id: "mother", name: "Mother", counterparty: "Mother", kind: "payable" };
    const [held, kept] = storyDrafts(read("my mother sent me 500 in wallet a for my grandmother. my grandmother said i can keep it")!.moves, emptyDraft(TODAY)).map((c) => ({ ...c.draft, debtId: "mother", ...(c.draft.debtEffect === "writeoff" ? { item: "Allowance" } : {}) }));
    const above = draftToTransactions(held!, 1, "h");
    expect(checkDraft(kept!, [], REFERENCE, [mother], TODAY, above).warnings).toEqual([]);
    expect(checkDraft(kept!, [], REFERENCE, [mother], TODAY).errors.map((w) => w.message).join(" ")).toContain("You hold nothing for Mother, so there is nothing to keep");
    // Held in part: no more than that. Kept on top of money given in its place was about to be saved (29 December 2026).
    const part = draftToTransactions({ ...held!, amount: 20_000 }, 1, "p");
    expect(checkDraft(kept!, part, REFERENCE, [mother], TODAY).errors.map((w) => w.message).join(" ")).toContain("You hold ₱200.00 for Mother, so that is the most you can keep");
    expect(checkDraft(kept!, draftToTransactions(held!, 1, "f"), REFERENCE, [mother], TODAY).errors).toEqual([]);
  });
  it("a gift to a grandmother left the accounts", () => {
    expect(readEntry("i gave my grandmother 500 from wallet a with 10 fee", [], REFERENCE, TODAY).draft).toMatchObject({ flow: "Transfer", sentOut: true, fromWallet: "Wallet A", toWallet: "", fee: 1_000 });
  });
});
