import { describe, expect, it } from "vitest";

import { inferFromHistory, itemFromHistory } from "./infer";
import { emptyDraft, type Draft } from "./entry";
import { blanksIn, nextQuestion } from "./capture";
import type { ReferenceLists, Transaction } from "./types";

const base: ReferenceLists = {
  wallets: ["Cash", "Gcash", "Maya"],
  savings: ["Maya Bank (Personal savings)"],
  bills: ["Electricity"],
  subscriptions: ["Spotify"],
  revenueCategories: ["Allowance"],
  spendingTypes: [{ name: "Load", remark: "" }, { name: "Food", remark: "" }],
};
const reference = base;

let n = 0;
const row = (over: Partial<Transaction> = {}): Transaction => {
  n += 1;
  return {
    id: `t-${n}`,
    recordNumber: n,
    date: "2026-07-01",
    type: "Spending",
    fromWallet: "Gcash",
    toWallet: "",
    category: "Spending",
    item: "Load",
    description: "",
    amount: 5000,
    fee: 0,
    total: 5000,
    notes: "",
    status: "Paid",
    ...over,
  };
};

const spend = (over: Partial<Draft> = {}): Draft => ({
  ...emptyDraft("2026-08-31"),
  flow: "Spending",
  category: "Spending",
  ...over,
});

describe("itemFromHistory: the sentence names it", () => {
  const ledger = [row(), row(), row({ item: "Food", description: "lunch" })];

  it('finds "Load" in "buying load using maya"', () => {
    const match = itemFromHistory("I spent 100 today buying load using maya", ledger);
    expect(match?.item).toBe("Load");
    expect(match?.how).toBe("named");
    expect(match?.seen).toBe(2);
  });

  it("does not match a name buried in a longer word", () => {
    expect(itemFromHistory("I downloaded a game", ledger)).toBeNull();
  });

  it("prefers the longer item name when one contains the other", () => {
    const both = [...ledger, row({ item: "Cellphone Load" }), row({ item: "Cellphone Load" })];
    expect(itemFromHistory("bought cellphone load", both)?.item).toBe("Cellphone Load");
  });

  it("finds nothing in a ledger with no items", () => {
    expect(itemFromHistory("buying load", [])).toBeNull();
  });
});

describe("itemFromHistory: the words have gone with it before", () => {
  /**
   * The owner's own example: the ledger has no item called "Load", it has
   * "Online buy", and the description is where the word lives.
   */
  const ledger = [
    row({ item: "Online buy", description: "load for maya" }),
    row({ item: "Online buy", description: "gcash load" }),
    row({ item: "Food", description: "lunch" }),
  ];

  it('reads "buying load" as the item those rows actually use', () => {
    const match = itemFromHistory("I spent 100 today buying load using maya", ledger);
    expect(match?.item).toBe("Online buy");
    expect(match?.how).toBe("pattern");
  });

  it("takes a distinctive word from a single row, because it is distinctive", () => {
    // "load" describes one item and nothing else, so one row saying it is
    // evidence. What matters is how widely a word is used, not how often.
    const once = [row({ item: "Online buy", description: "load" }), row({ item: "Food" })];
    expect(itemFromHistory("buying load", once)?.item).toBe("Online buy");
  });

  /**
   * The sentence that came back as Gas: "I paid my friend yesterday 600 cash
   * because I buy clubshirt". "cash" appears in the descriptions of several
   * different items, so it describes none of them.
   */
  it("ignores a word that turns up under several different items", () => {
    const spread = [
      row({ item: "Gas", description: "paid cash" }),
      row({ item: "Gas", description: "cash at the station" }),
      row({ item: "Food", description: "cash lunch" }),
      row({ item: "Treat", description: "cash for a treat" }),
    ];
    expect(itemFromHistory("I paid 600 cash because I buy clubshirt", spread)).toBeNull();
  });

  it("still ignores it when the wallet name is passed in explicitly", () => {
    const spread = [
      row({ item: "Gas", description: "paid cash" }),
      row({ item: "Gas", description: "cash again" }),
    ];
    expect(itemFromHistory("600 cash clubshirt", spread, ["Cash", "Gcash"])).toBeNull();
  });

  it("ignores the words that carry no meaning", () => {
    // "today" and "spent" appear in half the descriptions and mean nothing.
    const noisy = [
      row({ item: "Food", description: "spent today" }),
      row({ item: "Food", description: "spent today" }),
    ];
    expect(itemFromHistory("I spent today", noisy)).toBeNull();
  });
});

describe("inferFromHistory fills the blanks and says why", () => {
  const ledger = [
    row({ item: "Load", fromWallet: "Gcash", category: "Spending", status: "Paid" }),
    row({ item: "Load", fromWallet: "Gcash", category: "Spending", status: "Paid" }),
    row({ item: "Load", fromWallet: "Cash", category: "Spending", status: "Paid" }),
  ];

  it("takes the wallet the message names over the usual one", () => {
    // "I use gcash" under a receipt: the habit said Cash (20 October 2026).
    const habit = [row({ item: "Load", fromWallet: "Cash", category: "Spending", status: "Paid" }), row({ item: "Load", fromWallet: "Cash", category: "Spending", status: "Paid" })];
    const { draft: filled, because } = inferFromHistory(spend({ amount: 24900, item: "Load", fromWallet: "" }), habit, reference, "I use gcash");
    expect(filled.fromWallet).toBe("Gcash");
    expect(because.join(" ")).toContain("as you said");
    expect(inferFromHistory(spend({ amount: 24900, item: "Load", fromWallet: "" }), habit, reference, "").draft.fromWallet).toBe("Cash");
  });

  it("answers the question it used to ask", () => {
    // What the model reads off the sentence: spending, 100, Maya, no item.
    const draft = spend({ amount: 10000, fromWallet: "Maya" });
    expect(blanksIn(draft, [...reference.wallets, ...reference.savings])).toContain("item");

    const { draft: filled, because } = inferFromHistory(
      draft,
      ledger,
      reference,
      "I spent 100 today buying load using maya",
    );

    expect(filled.item).toBe("Load");
    expect(because.join(" ")).toContain("3 times");
    expect(nextQuestion(filled, reference)).toBeNull();
  });

  it("does not overrule a wallet the sentence named", () => {
    const { draft: filled } = inferFromHistory(
      spend({ amount: 10000, fromWallet: "Maya" }),
      ledger,
      reference,
      "buying load using maya",
    );
    // Gcash is the commonest, and Maya is what was said.
    expect(filled.fromWallet).toBe("Maya");
  });

  it("fills the wallet when the sentence named none", () => {
    const { draft: filled, because } = inferFromHistory(
      spend({ amount: 10000 }),
      ledger,
      reference,
      "bought load",
    );
    expect(filled.fromWallet).toBe("Gcash");
    expect(because.join(" ")).toContain("Gcash");
  });

  it("takes the category and status these rows usually carry", () => {
    const bills = [
      row({ item: "Electricity", category: "Bills", status: "Paid", fromWallet: "Maya" }),
      row({ item: "Electricity", category: "Bills", status: "Paid", fromWallet: "Maya" }),
    ];
    const { draft: filled } = inferFromHistory(
      spend({ amount: 100000 }),
      bills,
      reference,
      "paid electricity",
    );
    expect(filled.category).toBe("Bills");
    expect(filled.status).toBe("Paid");
  });

  it("never invents an amount", () => {
    const { draft: filled } = inferFromHistory(spend(), ledger, reference, "bought load");
    expect(filled.amount).toBeNull();
    expect(nextQuestion(filled, reference)?.blank).toBe("amount");
  });

  it("never puts a wallet that is not the owner's into the draft", () => {
    const foreign = [row({ item: "Load", fromWallet: "BPI" }), row({ item: "Load", fromWallet: "BPI" })];
    const { draft: filled } = inferFromHistory(
      spend({ amount: 10000 }),
      foreign,
      reference,
      "bought load",
    );
    expect(filled.fromWallet).toBe("");
  });

  it("leaves a draft alone when the ledger has nothing to say", () => {
    const { draft: filled, because } = inferFromHistory(
      spend({ amount: 10000 }),
      [],
      reference,
      "bought something unheard of",
    );
    expect(filled.item).toBe("");
    expect(because).toEqual([]);
  });

  it("does nothing to a debt draft, where guessing is not acceptable", () => {
    const debt: Draft = { ...emptyDraft("2026-08-31"), flow: "Debt", amount: 10000 };
    const { draft: filled, because } = inferFromHistory(debt, ledger, reference, "load");
    expect(filled).toEqual(debt);
    expect(because).toEqual([]);
  });

  it("only looks at rows of the same flow", () => {
    const income = [
      row({ type: "Revenue", category: "Revenue", item: "Allowance", fromWallet: "", toWallet: "Maya", status: "Received" }),
      row({ type: "Revenue", category: "Revenue", item: "Allowance", fromWallet: "", toWallet: "Maya", status: "Received" }),
    ];
    const draft: Draft = { ...emptyDraft("2026-08-31"), flow: "Revenue", category: "Revenue", amount: 50000 };
    const { draft: filled } = inferFromHistory(draft, [...ledger, ...income], reference, "got my allowance");
    expect(filled.item).toBe("Allowance");
    expect(filled.toWallet).toBe("Maya");
    expect(filled.status).toBe("Received");
  });
});

describe("the usual amount, from your own rows", () => {
  const reference: ReferenceLists = { ...base, spendingTypes: [...base.spendingTypes, { name: "Gas", remark: "" }] };
  const twoHundred = [
    row({ item: "Gas", amount: 20000, total: 20000, fromWallet: "Cash" }),
    row({ item: "Gas", amount: 20000, total: 20000, fromWallet: "Cash" }),
    row({ item: "Gas", amount: 35000, total: 35000, fromWallet: "Cash" }),
  ];

  /** "I gas today usual ammount cash" is complete if you know the usual one. */
  it("fills the amount when the message says it was the usual", () => {
    const { draft, because } = inferFromHistory(
      spend(),
      twoHundred,
      reference,
      "I gas today usual ammount cash",
    );
    expect(draft.item).toBe("Gas");
    expect(draft.amount).toBe(20000);
    expect(because.join(" ")).toContain("usual Gas");
  });

  it("never overrules an amount you stated", () => {
    const { draft } = inferFromHistory(
      spend({ amount: 50000 }),
      twoHundred,
      reference,
      "gas usual cash",
    );
    expect(draft.amount).toBe(50000);
  });

  it("says nothing about a usual amount when there is no pattern", () => {
    const once = [row({ item: "Gas", amount: 20000, total: 20000 })];
    expect(inferFromHistory(spend(), once, reference, "gas usual").draft.amount).toBeNull();
  });

  it("leaves the amount alone when the message did not say usual", () => {
    expect(inferFromHistory(spend(), twoHundred, reference, "gas today").draft.amount).toBeNull();
  });
});

describe("the note beside a spending type", () => {
  const withRemarks: ReferenceLists = {
    ...reference,
    spendingTypes: [
      { name: "Fun", remark: "Outings, parties, leisure" },
      { name: "Gas", remark: "Fuel for vehicle" },
    ],
  };

  /** "I paid 300 in outing maya" created an item called "outing fun". */
  it('reads "outing" as Fun, because that is what the note says', () => {
    const { draft, because } = inferFromHistory(
      spend({ amount: 30000 }),
      [],
      withRemarks,
      "I paid 300 in outing maya",
    );
    expect(draft.item).toBe("Fun");
    expect(because.join(" ")).toContain("your note on it describes");
  });

  it("prefers what the ledger actually did over the note", () => {
    const ledger = [row({ item: "Gas" }), row({ item: "Gas" })];
    expect(inferFromHistory(spend(), ledger, withRemarks, "gas today").draft.item).toBe("Gas");
  });

  it("invents nothing when no note covers it", () => {
    expect(inferFromHistory(spend(), [], withRemarks, "scuba lessons").draft.item).toBe("");
  });
});

/*
 * 28 September 2026: two Maya cashback notifications were read as
 * "cashback" and both asked "What was it?", when the seven cashbacks before
 * them, written "cash back", had all been Random.
 */
describe("the same word written apart or together", () => {
  const earlier = [
    row({ type: "Revenue", category: "Revenue", item: "Random", description: "maya cash back", fromWallet: "", toWallet: "Maya" }),
    row({ type: "Revenue", category: "Revenue", item: "Random", description: "cash back", fromWallet: "", toWallet: "Maya" }),
    row({ type: "Revenue", category: "Revenue", item: "Allowance", description: "allowance from mama", fromWallet: "", toWallet: "Gcash" }),
  ];

  it("finds cash back from cashback, and the other way round", () => {
    expect(itemFromHistory("cashback", earlier)?.item).toBe("Random");
    expect(itemFromHistory("Your ₱3.99 cash-back from Maya", earlier)?.item).toBe("Random");
  });
});

describe("the entry that says the most of the same words", () => {
  it("files a carwash for the motorcycle where the owner filed it, not under Repairs (22 October 2026)", () => {
    const history = [
      row({ item: "Repairs", description: "emergency motorcycle repair" }),
      row({ item: "Repairs", description: "motorcycle brake pads" }),
      row({ item: "Random necessities", description: "Carwash for motorcycle" }),
    ];
    expect(itemFromHistory("i used 25 pesos in carwash earlier in my motorcycle", history)?.item).toBe("Random necessities");
    expect(itemFromHistory("motorcycle brake fixed", history)?.item).toBe("Repairs");
  });
});

describe("the shop's wallet before the item's (25 October 2026 backup)", () => {
  it("pays a Jollibee receipt from Maya when every Jollibee entry was Maya, though most food is cash", () => {
    const history = [
      ...Array.from({ length: 10 }, (_, i) => row({ item: "Food", fromWallet: "Cash", description: `lunch ${i}` })),
      row({ item: "Food", fromWallet: "Maya", description: "Lunch at Jollibee" }),
      row({ item: "Food", fromWallet: "Maya", description: "JOLLIBEE JB3829" }),
      row({ item: "Food", fromWallet: "Maya", description: "Jollibee JB0892" }),
    ];
    const read = inferFromHistory(spend({ item: "Food", amount: 49500, description: "Jollibee 2pc cknjoy, rice, coke zero" }), history, reference, "");
    expect(read.draft.fromWallet).toBe("Maya");
    expect(read.because.join(" ")).toContain('Paid from Maya, which is where your 3 entries mentioning "jollibee" came from.');
  });

  it("keeps the item's habit when the shop has none", () => {
    const history = [
      ...Array.from({ length: 5 }, () => row({ item: "Food", fromWallet: "Cash", description: "lunch" })),
      row({ item: "Food", fromWallet: "Maya", description: "7-Eleven purchase" }),
      row({ item: "Food", fromWallet: "Gcash", description: "7-Eleven drinks" }),
    ];
    expect(inferFromHistory(spend({ item: "Food", amount: 10000, description: "7-Eleven ice cream" }), history, reference, "").draft.fromWallet).toBe("Cash");
  });
});

describe("Unknown, the owner's bucket for cash not written down", () => {
  const withUnknown: ReferenceLists = { ...base, spendingTypes: [...base.spendingTypes, { name: "Unknown", remark: "" }, { name: "Car care", remark: "" }] };
  const rows = [
    row({ item: "Unknown", description: "small cash expense for washing" }),
    row({ item: "Car care", description: "washing the car" }),
    row({ item: "Food", description: "spent on lunch" }),
  ];

  it("is never learned from its rows' words", () => {
    const out = inferFromHistory(spend({ item: "" }), rows, withUnknown, "spent 30 washing my car cash");
    expect(out.draft.item).toBe("Car care");
  });

  it("is where money goes when the owner says they do not know what it was on", () => {
    for (const said of ["spent 50 cash, I dont remember on what", "cash spent not written down 80", "nagastos 20 hindi ko alam saan"]) {
      const out = inferFromHistory(spend({ item: "" }), rows, withUnknown, said);
      expect(out.draft.item, said).toBe("Unknown");
      expect(out.because.join(" "), said).toContain("you said you do not know what it was on");
    }
  });

  it("is not chosen when there is no Unknown on the list", () => {
    expect(inferFromHistory(spend({ item: "" }), rows, base, "spent 50 cash, I dont remember on what").draft.item).not.toBe("Unknown");
  });
});
