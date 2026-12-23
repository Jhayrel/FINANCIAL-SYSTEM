/**
 * A short message typed while a card waits to be pressed: about the card,
 * when nothing else could be meant, and left alone when it could. Every
 * phrase here came out of a conversation that went wrong once.
 */
import { describe, expect, it } from "vitest";

import { emptyDraft, type Draft } from "./entry";
import { DEBTS, LISTS, TODAY } from "./smallLedger.testkit";
import { amendDebt, fixesOne, onlyPutsRight, pickCards, readCardAsk, readCardReply, saidAgain, type CardNamed } from "./waitingCard";

const names = [...LISTS.spendingTypes.map((k) => k.name), ...LISTS.bills];
const reply = (said: string, act = "Apply") => readCardReply(said, act, names);

describe("a reply to a card", () => {
  it("lets it go", () => {
    for (const s of ["not now", "never mind", "nvm", "forget it", "skip it", "cancel it", "remove it", "don't apply it", "leave it as it is", "wag na", "no thanks", "maybe later", "I changed my mind"]) expect(reply(s), s).toEqual({ kind: "leave" });
  });

  it("a plain no says the card is wrong, and asks what should change", () => {
    for (const s of ["no", "No.", "nah", "that's wrong", "mali", "actually no", "wait no"]) expect(reply(s), s).toEqual({ kind: "wrong" });
  });

  it("the words on the button itself never let it go", () => {
    expect(reply("skip it", "Skip it")).toEqual({ kind: "press" });
    expect(reply("yes skip it", "Skip it")).toEqual({ kind: "press" });
    expect(reply("delete it", "Move to bin")).toEqual({ kind: "press" });
    // There, no is no.
    expect(reply("no", "Skip it")).toEqual({ kind: "leave" });
    expect(reply("don't skip it", "Skip it")).toEqual({ kind: "leave" });
    expect(reply("not that one", "Move to bin")).toEqual({ kind: "wrong" });
  });

  it("a figure, or so much more or less", () => {
    for (const s of ["make it 2500", "no make it 2500", "no, 2500", "2500", "2.5k", "2500 instead"]) expect(reply(s), s).toEqual({ kind: "figure", value: 250_000 });
    expect(reply("raise it by 500")).toEqual({ kind: "figure", value: 50_000, by: 1 });
    expect(reply("200 less")).toEqual({ kind: "figure", value: 20_000, by: -1 });
    expect(reply("lower it to 1000")).toEqual({ kind: "figure", value: 100_000 });
  });

  it("the same for another thing, and other months", () => {
    expect(reply("and transport 1500")).toEqual({ kind: "also", name: "Transport", value: 150_000 });
    expect(reply("transport too")).toEqual({ kind: "also", name: "Transport", value: null });
    expect(reply("only for september")).toEqual({ kind: "months", text: "september" });
    expect(reply("until october")).toEqual({ kind: "months", text: "until october" });
  });

  it("is not a new entry, a question, or a word about something else", () => {
    for (const s of ["lunch 120 cash", "food 150", "transport 50", "how much is left?", "what if 3000?", "delete entry 46", "remove the food one", "cancel my gym", "keep it", "ok", "yes", "make it 2500 from wallet b"]) expect(reply(s), s).toBeNull();
  });
});

const three: readonly CardNamed[] = [
  { words: "Food lunch Cash", amount: 12_000 },
  { words: "Food coffee Wallet B", amount: 8_000 },
  { words: "Transport bus Cash", amount: 3_000 },
];

describe("some of the cards one message made", () => {
  it("put away by their place, their words or their amount", () => {
    expect(pickCards("remove the second one", three)).toEqual({ drop: [1] });
    expect(pickCards("not the coffee", three)).toEqual({ drop: [1] });
    expect(pickCards("remove the 80 and the bus", three)).toEqual({ drop: [1, 2] });
  });

  it("kept by the same, and the rest put away", () => {
    expect(pickCards("only the lunch", three)).toEqual({ drop: [1, 2] });
    expect(pickCards("keep the first two", three)).toEqual({ drop: [2] });
    expect(pickCards("only the 120", three)).toEqual({ drop: [1, 2] });
  });

  it("one that is not there is said, never guessed", () => {
    const got = pickCards("remove the fifth", three);
    expect(got && "say" in got ? got.say : got).toContain("only 3 cards");
  });

  it("anything else is not a pick", () => {
    for (const s of ["lunch 120 cash", "remove the last entry", "how much was lunch", "only 125", "delete entry 46"]) expect(pickCards(s, three), s).toBeNull();
  });
});

describe("one card put right by naming it", () => {
  it("by its words or its place, with 'it' where the name was", () => {
    expect(fixesOne("make the lunch 130", three)).toEqual({ at: 0, rest: "make it 130" });
    expect(fixesOne("the coffee was from cash", three)).toEqual({ at: 1, rest: "it was from cash" });
    expect(fixesOne("the first one was yesterday", three)).toEqual({ at: 0, rest: "it was yesterday" });
    expect(fixesOne("change the coffee to transport", three)).toEqual({ at: 1, rest: "change it to transport" });
    expect(fixesOne("no, the second is 95", three)).toEqual({ at: 1, rest: "it is 95" });
  });

  it("never when the words fit two of them, or none", () => {
    // Two are Food.
    expect(fixesOne("make the food 130", three)).toBeNull();
    expect(fixesOne("the dinner was from cash", three)).toBeNull();
    expect(fixesOne("the fifth one was yesterday", three)).toBeNull();
  });

  it("a question, a saved entry, a limit or a plan is not a card's", () => {
    for (const s of ["was the lunch 130?", "change entry 46 to 150", "the lunch budget is 500", "make it 130", "that was yesterday", "lunch 120 cash"]) expect(fixesOne(s, three), s).toBeNull();
  });
});

describe("a question about the card", () => {
  it("is told apart by what it asks for", () => {
    const asked = {
      saved: ["is that saved", "is it done", "did you add it", "is it saved already", "saved?"],
      when: ["when was that", "for which month", "until when", "what day", "for how long"],
      amount: ["how much", "how much is it", "magkano yan"],
      wallet: ["from which wallet", "which account was it from"],
      kind: ["what category is that", "which category"],
      what: ["what is that", "what was it for"],
    } as const;
    for (const [fact, list] of Object.entries(asked)) for (const s of list) expect(readCardAsk(s), s).toBe(fact);
  });

  it("a question with something of its own in it is not", () => {
    for (const s of ["how much did I spend", "when was my last salary", "which wallet has the most", "what is my balance", "how much is water", "is water saved"]) expect(readCardAsk(s), s).toBeNull();
  });
});

describe("a reply that only puts a card right", () => {
  const lists = { wallets: [...LISTS.wallets, ...LISTS.savings], names, asOf: TODAY };
  it("an amount, a day, a wallet or a kind", () => {
    for (const s of ["actually 160 and from Wallet B", "yesterday", "from cash", "it was transport", "make it 160", "under transport", "160 yesterday", "its food", "no it was cash", "it's for transport"]) expect(onlyPutsRight(s, lists), s).toBe(true);
  });
  it("never a new entry", () => {
    for (const s of ["food 120 cash", "lunch 120 cash", "paid 500 water", "how much is it", "from ana"]) expect(onlyPutsRight(s, lists), s).toBe(false);
  });
});

describe("a debt's card", () => {
  const lent: Draft = { ...emptyDraft(TODAY), flow: "Debt", debtId: "ana", debtEffect: "lend", amount: 50_000, fromWallet: "Cash" };
  const lists = { debts: DEBTS, wallets: [...LISTS.wallets, ...LISTS.savings], asOf: TODAY };
  const fix = (said: string) => amendDebt(lent, said, null, lists);

  it("takes another amount, wallet, day or person", () => {
    expect(amendDebt(lent, "make it 600", { value: 60_000 }, lists)?.draft.amount).toBe(60_000);
    expect(amendDebt(lent, "raise it by 100", { value: 10_000, by: 1 }, lists)?.draft.amount).toBe(60_000);
    expect(fix("from Wallet B")?.draft).toMatchObject({ fromWallet: "Wallet B", toWallet: "" });
    expect(fix("it was yesterday")?.draft.date).toBe("2026-08-28");
    expect(fix("not Ana, Ben")?.draft.debtId).toBe("ben");
  });

  it("changes nothing for a word it cannot place", () => {
    for (const s of ["for the groceries", "lunch 120 cash", "and transport", "is that right?"]) expect(fix(s), s).toBeNull();
  });

  it("an amount taken below zero is refused", () => {
    expect(amendDebt(lent, "500 less", { value: 50_000, by: -1 }, lists)).toBeNull();
    // Several at once, and a day said by its month.
    expect(fix("make it 700 yesterday")?.draft).toMatchObject({ amount: 70_000, date: "2026-08-28", debtId: "ana" });
    expect(fix("700 from wallet b on august 12")?.draft).toMatchObject({ amount: 70_000, fromWallet: "Wallet B", date: "2026-08-12" });
    expect(fix("15 fee and from wallet b")?.draft).toMatchObject({ amount: 50_000, fee: 1500, fromWallet: "Wallet B" });
  });
});

describe("putting an On behalf card right by typing (23 December 2026)", () => {
  const card = { ...emptyDraft("2026-10-20"), flow: "Debt" as const, amount: 100_000, behalf: "owed" as const, debtEffect: "lend" as const };
  const lists = { debts: [], wallets: ["Cash", "Wallet A"], asOf: "2026-10-20" };
  it.each([
    ["his name is dan", "Dan"],
    ["it was for Dan", "Dan"],
    ["Dan", "Dan"],
  ])("%s names the person", (said, who) => expect(amendDebt(card, said, null, lists)?.newPerson).toBe(who));
  it("tells what it was for from who it was for", () => {
    expect(amendDebt(card, "it was for data", null, lists)).toMatchObject({ draft: { description: "data" } });
    expect(amendDebt(card, "cash", null, lists)?.draft.fromWallet).toBe("Cash");
    for (const said of ["Yes", "Thanks", "Cancel", "Friday"]) expect(amendDebt(card, said, null, lists)?.newPerson).toBeUndefined();
  });
});

/* From the owner's log, 23 December 2026: "replace it with 90 snacks gcash" made a second card called "replace snacks". */
describe("a card said again whole", () => {
  it("gives the words of what the entry is to be", () => {
    for (const [s, rest] of [
      ["replace it with 90 snacks gcash", "90 snacks gcash"],
      ["change it to 90 snacks", "90 snacks"],
      ["make it 90 transport cash", "90 transport cash"],
      ["no, snacks 90 gcash", "snacks 90 gcash"],
      ["it was snacks 90", "snacks 90"],
      ["i meant 90 for snacks", "90 for snacks"],
      ["oops it should be lunch ₱1,250.50 cash", "lunch ₱1,250.50 cash"],
    ] as const) expect([s, saidAgain(s)]).toEqual([s, rest]);
  });

  it("is not a figure alone, an order for something else, a question or two things", () => {
    for (const s of ["make it 90", "make it ₱90.00 only", "change it to cash", "no", "no thanks", "make it 90 instead of 120", "make it 90 and transport 30", "is it 90 for snacks?", "make the budget 9000", "change #0045 to 90", "snacks 90 gcash", "make it 10 more", "it was half of 90 snacks"]) expect([s, saidAgain(s)]).toEqual([s, null]);
  });
});
