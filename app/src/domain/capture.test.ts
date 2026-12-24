import { describe, expect, it } from "vitest";

import { amend, applyReply, blanksIn, matchItem, nextQuestion, saidWhatFor } from "./capture";
import { checkDraft, emptyDraft, type Draft } from "./entry";
import type { ReferenceLists } from "./types";

const reference: ReferenceLists = {
  wallets: ["Cash", "Gcash", "Maya"],
  savings: ["Maya Bank (Personal savings)"],
  bills: ["Electricity"],
  subscriptions: ["Spotify"],
  revenueCategories: ["Allowance"],
  spendingTypes: [{ name: "Food", remark: "" }],
};

const accounts = [...reference.wallets, ...reference.savings];

const spend = (over: Partial<Draft> = {}): Draft => ({
  ...emptyDraft("2026-08-31"),
  flow: "Spending",
  category: "Spending",
  status: "Paid",
  ...over,
});

describe("blanksIn", () => {
  it("asks about the amount first, because it is the one that blocks saving", () => {
    expect(blanksIn(spend({ fromWallet: "Cash", item: "Food" }), accounts)).toEqual(["amount"]);
  });

  it("lists them in the order they are worth asking about", () => {
    expect(blanksIn(spend(), accounts)).toEqual(["amount", "fromWallet", "item"]);
  });

  it("does not ask a Spending row where the money went", () => {
    expect(blanksIn(spend({ amount: 100, fromWallet: "Cash", item: "Food" }), accounts)).toEqual([]);
  });

  it("asks a Transfer for both ends", () => {
    const draft = { ...emptyDraft("2026-08-31"), flow: "Transfer" as const, amount: 100 };
    expect(blanksIn(draft, accounts)).toEqual(["fromWallet", "toWallet"]);
  });

  it("treats a wallet that is not the owner's as missing", () => {
    expect(blanksIn(spend({ amount: 100, fromWallet: "BPI", item: "Food" }), accounts)).toEqual([
      "fromWallet",
    ]);
  });

  it("never asks about a fee, a description, or a note", () => {
    const blanks = blanksIn(spend(), accounts);
    expect(blanks).not.toContain("fee");
    expect(blanks).not.toContain("description");
  });

  it("has nothing to ask when there is no flow yet", () => {
    expect(blanksIn(emptyDraft("2026-08-31"), accounts)).toEqual([]);
  });
});

describe("nextQuestion", () => {
  it("asks how much, in words a person would use", () => {
    expect(nextQuestion(spend({ fromWallet: "Cash", item: "Food" }), reference)?.question).toBe(
      "How much was it?",
    );
  });

  it("names the wallets in the question, so the answer can be one word", () => {
    const asked = nextQuestion(spend({ amount: 100, item: "Food" }), reference);
    expect(asked?.blank).toBe("fromWallet");
    expect(asked?.question).toContain("Cash, Gcash, Maya");
  });

  it("stops asking once the row is complete", () => {
    expect(nextQuestion(spend({ amount: 100, fromWallet: "Cash", item: "Food" }), reference)).toBeNull();
  });
});

describe("applyReply", () => {
  it('reads "500" as five hundred pesos in centavos', () => {
    expect(applyReply(spend(), "amount", "500", reference)?.amount).toBe(50000);
  });

  it("finds the figure inside a sentence, because that is how people answer", () => {
    expect(applyReply(spend(), "amount", "about 500 I think", reference)?.amount).toBe(50000);
    expect(applyReply(spend(), "amount", "it was 1,234.56", reference)?.amount).toBe(123456);
    expect(applyReply(spend(), "amount", "PHP 250", reference)?.amount).toBe(25000);
  });

  it("refuses a reply with no figure in it, rather than writing a wrong one", () => {
    expect(applyReply(spend(), "amount", "not sure", reference)).toBeNull();
    expect(applyReply(spend(), "amount", "", reference)).toBeNull();
  });

  it("refuses zero and negative, which checkDraft would refuse anyway", () => {
    expect(applyReply(spend(), "amount", "0", reference)).toBeNull();
  });

  it("matches a wallet named on its own or inside a sentence", () => {
    expect(applyReply(spend(), "fromWallet", "cash", reference)?.fromWallet).toBe("Cash");
    expect(applyReply(spend(), "fromWallet", "it came out of Gcash", reference)?.fromWallet).toBe(
      "Gcash",
    );
  });

  it("prefers the longer account name when one contains the other", () => {
    expect(
      applyReply(spend(), "fromWallet", "Maya Bank (Personal savings)", reference)?.fromWallet,
    ).toBe("Maya Bank (Personal savings)");
  });

  it("does not match a wallet name inside a longer word", () => {
    expect(applyReply(spend(), "fromWallet", "the cashier gave it to me", reference)).toBeNull();
  });

  it("refuses a wallet that is not the owner's", () => {
    expect(applyReply(spend(), "fromWallet", "BPI", reference)).toBeNull();
  });

  it("takes an item as written, capped so it fits the column", () => {
    expect(applyReply(spend(), "item", "Load", reference)?.item).toBe("Load");
    expect(applyReply(spend(), "item", "x".repeat(200), reference)?.item.length).toBe(80);
  });
});

describe("the whole loop", () => {
  it('turns "I paid my load today" into a saveable row in two answers', () => {
    // What the model reads off that sentence: a flow, a date, an item, no amount.
    let draft = spend({ item: "Load" });

    expect(checkDraft(draft, [], reference, []).ok).toBe(false);

    const first = nextQuestion(draft, reference);
    expect(first?.question).toBe("How much was it?");
    draft = applyReply(draft, first!.blank, "500", reference)!;

    const second = nextQuestion(draft, reference);
    expect(second?.blank).toBe("fromWallet");
    draft = applyReply(draft, second!.blank, "gcash", reference)!;

    expect(nextQuestion(draft, reference)).toBeNull();
    expect(checkDraft(draft, [], reference, []).ok).toBe(true);
    expect(draft).toMatchObject({
      flow: "Spending",
      item: "Load",
      amount: 50000,
      fromWallet: "Gcash",
    });
  });
});

describe("amend: correcting a card already on screen", () => {
  it("reads 28k as a thousand times, and never takes a question as an edit", () => {
    const c = { ...emptyDraft(ASOF), flow: "Spending" as const, item: "Food", amount: 12_300, fromWallet: "Cash" };
    expect(amend(c, "make it 28k", reference, ASOF)?.draft.amount).toBe(2_800_000);
    expect(amend(c, "it should be 1.5k", reference, ASOF)?.draft.amount).toBe(150_000);
    expect(amend(c, "Now are you sure with that? Look 28k all total", reference, ASOF)).toBeNull();
    expect(amend(c, "why 123?", reference, ASOF)).toBeNull();
  });

  const card = spend({ amount: 34000, fromWallet: "Cash", item: "Food", date: "2022-10-07" });
  const ASOF = "2026-08-31";

  it("changes the amount", () => {
    const change = amend(card, "make it 300", reference, ASOF);
    expect(change?.draft.amount).toBe(30000);
  });

  it("changes the wallet", () => {
    expect(amend(card, "gcash", reference, ASOF)?.draft.fromWallet).toBe("Gcash");
  });

  it("changes the item, using the list's own spelling", () => {
    // The reference calls it "Food"; the reply says "food".
    const withItem = { ...card, item: "" };
    expect(amend(withItem, "food", reference, ASOF)?.draft.item).toBe("Food");
  });

  /**
   * A receipt read as 2022 when it was 2026. The model answered "I cannot
   * change entries here", and a four digit year would otherwise have been
   * read as an amount of PHP 2,026.00.
   */
  it("changes the year without reading it as an amount", () => {
    const change = amend(card, "2026 change the date", reference, ASOF);
    expect(change?.draft.date).toBe("2026-10-07");
    expect(change?.draft.amount).toBe(34000);
  });

  it("takes a whole date, written either way", () => {
    expect(amend(card, "2026-08-12", reference, ASOF)?.draft.date).toBe("2026-08-12");
    expect(amend(card, "8/12/2026", reference, ASOF)?.draft.date).toBe("2026-08-12");
  });

  it("takes a relative day", () => {
    expect(amend(card, "yesterday", reference, ASOF)?.draft.date).toBe("2026-08-30");
    expect(amend(card, "today", reference, ASOF)?.draft.date).toBe(ASOF);
  });

  /**
   * A bare year, and where the line now sits.
   *
   * This used to read as PHP 2,026.00, on the grounds that a four digit
   * number is ambiguous. It is, but the ambiguity does not fall evenly: the
   * owner typed "edit them 2026" and "make this all 2026" in one session,
   * both times meaning the year on a receipt read as 2022, and both times
   * got an amount.
   *
   * So a bare year wins when it is the only figure in the message, nothing
   * marks it as money, and it differs from the year already on the card.
   * Anything that looks like money is still money.
   */
  it("reads a bare year as the year when nothing marks it as money", () => {
    expect(amend(card, "2026", reference, ASOF)?.draft.date).toBe("2026-10-07");
    expect(amend(card, "edit them 2026", reference, ASOF)?.draft.date).toBe("2026-10-07");
  });

  it("still reads a figure that looks like money as money", () => {
    expect(amend(card, "2,026", reference, ASOF)?.draft.amount).toBe(202600);
    expect(amend(card, "php 2026", reference, ASOF)?.draft.amount).toBe(202600);
    expect(amend(card, "2026 pesos", reference, ASOF)?.draft.amount).toBe(202600);
    // Two figures: the year is not the only thing being said.
    expect(amend(card, "1000 in 2026", reference, ASOF)?.draft.amount).toBe(100000);
  });

  /** Correcting a date to the one it already has is not what anybody meant. */
  it("reads the card's own year as an amount, not a no-op date", () => {
    const already = { ...card, date: "2026-10-07" };
    expect(amend(already, "2026", reference, ASOF)?.draft.amount).toBe(202600);
  });

  it("returns nothing for a message that corrects nothing", () => {
    expect(amend(card, "thanks", reference, ASOF)).toBeNull();
    expect(amend(card, "", reference, ASOF)).toBeNull();
  });

  it("ignores a message too long to be a correction", () => {
    expect(amend(card, "x".repeat(80) + " gcash", reference, ASOF)).toBeNull();
  });
});

describe("matchItem: sticking to the lists you already keep", () => {
  const withRemarks: ReferenceLists = {
    ...reference,
    spendingTypes: [
      { name: "Fun", remark: "Outings, parties, leisure" },
      { name: "Food", remark: "Meals, snacks, drinks" },
      { name: "Gas", remark: "Fuel for vehicle" },
    ],
  };

  /**
   * The reply that created a new spending type by typo. The ledger has Fun,
   * whose note reads "Outings, parties, leisure".
   */
  it('reads "outing fun" as Fun rather than inventing an item', () => {
    const found = matchItem("outing fun", "Spending", "Spending", withRemarks);
    expect(found).toEqual({ item: "Fun", matched: true });
  });

  it("matches on the note beside the type, which says what counts as it", () => {
    expect(matchItem("parties", "Spending", "Spending", withRemarks).item).toBe("Fun");
    expect(matchItem("snacks", "Spending", "Spending", withRemarks).item).toBe("Food");
    expect(matchItem("fuel", "Spending", "Spending", withRemarks).item).toBe("Gas");
  });

  it("matches the name however it was capitalised", () => {
    expect(matchItem("food", "Spending", "Spending", withRemarks).item).toBe("Food");
    expect(matchItem("  GAS  ", "Spending", "Spending", withRemarks).item).toBe("Gas");
  });

  it("does not match a name buried in a longer word", () => {
    // "funeral" contains "fun" but is not it. Kept as a new item, tidied.
    const found = matchItem("funeral", "Spending", "Spending", withRemarks);
    expect(found.matched).toBe(false);
    expect(found.item).toBe("Funeral");
  });

  it("keeps a genuinely new item, and says it is new", () => {
    const found = matchItem("Scuba lessons", "Spending", "Spending", withRemarks);
    expect(found).toEqual({ item: "Scuba lessons", matched: false });
  });

  it("uses the bills list when the category is Bills", () => {
    expect(matchItem("electricity", "Spending", "Bills", withRemarks).item).toBe("Electricity");
  });

  it("caps a long reply so it fits the column", () => {
    expect(matchItem("z".repeat(200), "Spending", "Spending", withRemarks).item.length).toBe(80);
  });
});

describe("matchItem tidies a genuinely new item", () => {
  const withRemarks: ReferenceLists = {
    ...reference,
    spendingTypes: [{ name: "Fun", remark: "Outings, parties, leisure" }],
  };

  /**
   * Answering "dog" stored an item called "dog" beside Food, Gas and Online
   * Buy. Case is the only thing separating it from a second "Dog" typed later.
   */
  it("capitalises it, the way the existing ones are written", () => {
    expect(matchItem("dog", "Spending", "Spending", withRemarks).item).toBe("Dog");
    expect(matchItem("  scuba lessons ", "Spending", "Spending", withRemarks).item).toBe(
      "Scuba lessons",
    );
  });

  it("collapses runs of spaces", () => {
    expect(matchItem("dog    food", "Spending", "Spending", withRemarks).item).toBe("Dog food");
  });

  it("still says it is new", () => {
    expect(matchItem("dog", "Spending", "Spending", withRemarks).matched).toBe(false);
  });

  it("leaves a matched name exactly as the list spells it", () => {
    expect(matchItem("outing", "Spending", "Spending", withRemarks).item).toBe("Fun");
  });
});

describe("matchItem learns from what you corrected", () => {
  const withRemarks: ReferenceLists = {
    ...reference,
    spendingTypes: [
      { name: "Fun", remark: "Outings, parties, leisure" },
      { name: "Food", remark: "Meals, snacks, drinks" },
    ],
  };

  /** Told once that Jollibee is Food, it does not ask again. */
  it("uses a correction you already made", () => {
    const learned = new Map([["jolibee", "Food"]]);
    expect(matchItem("Jolibee", "Spending", "Spending", withRemarks, learned)).toEqual({
      item: "Food",
      matched: true,
    });
  });

  /**
   * A shop nothing knows about becomes a new item.
   *
   * This used "Jolibee", the owner's own spelling, as its unknown shop. That
   * stopped being true on 2026-09-14, when `merchants.ts` learned what
   * Jollibee sells, so the fixture moved to a name no list contains.
   */
  it("without the correction it is a new item, as before", () => {
    expect(matchItem("Aling Nenas", "Spending", "Spending", withRemarks).matched).toBe(false);
  });

  /** A known shop needs no correction at all, misspelled as the owner types it. */
  it("knows what a well-known shop sells without being told", () => {
    expect(matchItem("Jolibee", "Spending", "Spending", withRemarks)).toEqual({
      item: "Food",
      matched: true,
    });
  });

  /**
   * What the owner taught outranks what the app knows.
   *
   * The whole point of a correction is that it is the owner's word. If they
   * file Jollibee under Fun, Fun it is, whatever a list of shops says.
   */
  it("lets a correction beat shop knowledge", () => {
    const learned = new Map([["jolibee", "Fun"]]);
    expect(matchItem("Jolibee", "Spending", "Spending", withRemarks, learned).item).toBe("Fun");
  });

  it("a correction outranks the note, because it is what you actually said", () => {
    // "outing" would otherwise find Fun through its note.
    const learned = new Map([["outing", "Food"]]);
    expect(matchItem("outing", "Spending", "Spending", withRemarks, learned).item).toBe("Food");
  });

  it("ignores a correction naming a type that no longer exists", () => {
    // An unknown shop, so only the stale correction is under test.
    const learned = new Map([["aling nenas", "Deleted Type"]]);
    expect(matchItem("Aling Nenas", "Spending", "Spending", withRemarks, learned).matched).toBe(
      false,
    );
  });
});

describe('answering "the usual"', () => {
  const gas = (amount: number) =>
    ({
      id: `t-${amount}`,
      recordNumber: 1,
      date: "2026-07-01",
      type: "Spending" as const,
      fromWallet: "Cash",
      toWallet: "",
      category: "Spending" as const,
      item: "Gas",
      description: "",
      amount,
      fee: 0,
      total: amount,
      notes: "",
      status: "Paid" as const,
    });

  const ledger = [gas(20000), { ...gas(20000), id: "b" }, { ...gas(50000), id: "c" }];
  const asked = spend({ item: "Gas" });

  /** "I could not find a figure in that" was the answer to a real one. */
  it("finds the figure in the rows", () => {
    expect(applyReply(asked, "amount", "the usual", reference, ledger)?.amount).toBe(20000);
    expect(applyReply(asked, "amount", "same as always", reference, ledger)?.amount).toBe(20000);
    expect(applyReply(asked, "amount", "normal", reference, ledger)?.amount).toBe(20000);
  });

  /**
   * The commonest, not the average. An average of 200, 200 and 500 is 300,
   * which is a figure that never happened.
   */
  it("takes the commonest amount, not the mean", () => {
    expect(applyReply(asked, "amount", "the usual", reference, ledger)?.amount).toBe(20000);
  });

  it("refuses when there is no pattern to read", () => {
    expect(applyReply(asked, "amount", "the usual", reference, [gas(20000)])).toBeNull();
    expect(applyReply(asked, "amount", "the usual", reference, [])).toBeNull();
  });

  it("refuses when the item is not known yet", () => {
    expect(applyReply(spend(), "amount", "the usual", reference, ledger)).toBeNull();
  });

  it("still prefers a figure that was actually stated", () => {
    expect(applyReply(asked, "amount", "the usual 350", reference, ledger)?.amount).toBe(35000);
  });

  it("only looks at rows of the same flow", () => {
    const income = ledger.map((r) => ({ ...r, type: "Revenue" as const }));
    expect(applyReply(asked, "amount", "the usual", reference, income)).toBeNull();
  });
});

describe("an item corrected the way anyone says it (7 October 2026)", () => {
  const reference = { wallets: ["Cash", "Maya"], savings: [], bills: ["Electric Bill"], subscriptions: ["Spotify"], revenueCategories: ["Allowance"], spendingTypes: [{ name: "Food", remark: "" }, { name: "Treat", remark: "" }, { name: "Gas", remark: "" }] };
  const food = { ...emptyDraft("2026-10-07"), flow: "Spending" as const, category: "Spending" as const, item: "Food", fromWallet: "Maya", amount: 70000 };
  it.each(["That's treat", "thats treat", "it's a treat", "make it treat", "treat not food", "no, treat"])("%s makes the card Treat", (said) => {
    expect(amend(food, said, reference, "2026-10-07")?.draft.item).toBe("Treat");
  });
  it("leaves a 'not' that does not match the card alone, and an ordinary reply", () => {
    expect(amend(food, "that's gas not treat", reference, "2026-10-07")).toBeNull();
    expect(amend(food, "thats good", reference, "2026-10-07")).toBeNull();
  });
});

describe("a wallet said again when asked what it was for", () => {
  it("is not taken as the answer: 'Its cash' (21 October 2026)", () => {
    const withExtra: ReferenceLists = { ...reference, wallets: ["Cash", "Gcash", "Maya", "Extra Cash"] };
    expect(applyReply(spend({ amount: 10000, fromWallet: "Extra Cash" }), "item", "Its cash", withExtra)).toBeNull();
    expect(applyReply(spend({ amount: 10000, fromWallet: "Extra Cash" }), "item", "it was gcash", withExtra)).toBeNull();
  });

  it("still takes the wallet and the thing together", () => {
    expect(applyReply(spend({ amount: 10000 }), "item", "cash, food", reference)).toMatchObject({ fromWallet: "Cash", item: "Food" });
  });
});

describe("amend: the item said with the wallet (9 December 2026)", () => {
  const ref: ReferenceLists = { ...reference, spendingTypes: [{ name: "Food", remark: "" }, { name: "Treat", remark: "" }, { name: "Unknown", remark: "" }] };
  const open = spend({ date: "2026-08-30", amount: 31_000, fromWallet: "Cash", item: "Unknown", description: "unspecified spending" });

  it("takes the item and keeps the wallet when both are said", () => {
    const got = amend(open, "treat food cash", ref, "2026-08-31");
    expect(got?.draft).toMatchObject({ item: "Treat", fromWallet: "Cash", description: "treat food", amount: 31_000 });
    expect(got?.what).toBe("Item set to Treat. From Cash instead.");
  });

  it("reads the same through \"replace it with\"", () => {
    expect(amend(open, "replace it with treat food cash", ref, "2026-08-31")?.draft).toMatchObject({ item: "Treat", fromWallet: "Cash" });
  });

  it("takes the item alone", () => {
    expect(amend(open, "it's treat", ref, "2026-08-31")?.draft.item).toBe("Treat");
  });

  it("keeps a description the owner already wrote", () => {
    const written = { ...open, description: "cake for mum" };
    expect(amend(written, "treat", ref, "2026-08-31")?.draft).toMatchObject({ item: "Treat", description: "cake for mum" });
  });

  it("leaves words that are no item, and \"x not y\", to the other readings", () => {
    expect(amend(open, "thanks", ref, "2026-08-31")).toBeNull();
    expect(amend(open, "gcash", ref, "2026-08-31")?.draft).toMatchObject({ item: "Unknown", fromWallet: "Gcash" });
  });
});

describe("amend: \"x not y\" on the item (14 December 2026 chat run)", () => {
  const ref: ReferenceLists = { ...reference, spendingTypes: [{ name: "Food", remark: "" }, { name: "Transport", remark: "" }] };
  const card = spend({ amount: 25_000, fromWallet: "Cash", item: "Food", description: "food" });
  it("changes the item when the wrong half is the card's item", () => {
    expect(amend(card, "transport not food", ref, "2026-08-31")?.draft).toMatchObject({ item: "Transport", description: "transport" });
    expect(amend(card, "it's transport not food", ref, "2026-08-31")?.draft).toMatchObject({ item: "Transport", description: "transport" });
  });
  it("keeps a description the owner wrote about the thing", () => {
    const told = { ...card, description: "lunch with friends" };
    expect(amend(told, "transport not food", ref, "2026-08-31")?.draft).toMatchObject({ item: "Transport", description: "lunch with friends" });
    expect(amend(told, "Transport", ref, "2026-08-31")?.draft).toMatchObject({ item: "Transport", description: "lunch with friends" });
    expect(amend(card, "Transport", ref, "2026-08-31")?.draft).toMatchObject({ item: "Transport", description: "Transport" });
  });
  it("still fixes a description typo the old way", () => {
    const typo = { ...card, description: "new lkaptop" };
    expect(amend(typo, "new laptop not lkaptop", ref, "2026-08-31")?.draft.description).toBe("new laptop");
  });
});

describe("applyReply: the wallet and the item in one answer (14 December 2026 chat run)", () => {
  it("takes both from \"food cash\" when asked for the wallet", () => {
    const d = spend({ amount: 31_000 });
    expect(applyReply(d, "fromWallet", "food cash", reference)).toMatchObject({ fromWallet: "Cash", item: "Food" });
    expect(applyReply(d, "fromWallet", "cash", reference)).toMatchObject({ fromWallet: "Cash", item: "" });
    expect(applyReply({ ...d, item: "Food" }, "fromWallet", "gcash", reference)).toMatchObject({ fromWallet: "Gcash", item: "Food" });
  });
});

describe("what an entry was for, said already", () => {
  it("is named, with its article, so only the category is asked", () => {
    expect(saidWhatFor("parking", "parking 50 cash")).toBe("parking");
    expect(saidWhatFor("chair", "bought a chair 1200 cash")).toBe("a chair");
    expect(saidWhatFor("birthday cake", "paid 300 for my birthday cake")).toBe("my birthday cake");
  });
  it("is nothing where the words name nothing", () => {
    for (const words of ["", "something", "the stuff", "cash", "it", "3 of them", "one two three four five six seven"]) expect(saidWhatFor(words, words), words).toBeNull();
  });
});
