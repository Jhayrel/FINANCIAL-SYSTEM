/** Messages that ask for more than one thing, and entries put right or named in words. Invented data. */
import { describe, expect, it } from "vitest";

import { amend } from "./capture";
import { changeRow, onRowNow, planEdit, readEditAsk } from "./chatChanges";
import { readPointer } from "./chatPointers";
import { workedEntry } from "./entrySums";
import { ABOUT_LISTED, listedChart, readFollowUp, type JustShown } from "./followUps";
import { asksOneDay, dearestDay } from "./weekdayAsk";
import { emptyDraft, type Draft } from "./entry";
import { underNewKind } from "./kindAdd";
import { readEntry } from "./readEntry";
import { entryOnLine, refParts } from "./entryRefs";
import { comparedWords } from "./entryStory";
import { flowSign, rowTitle, walletPath } from "./entryWords";
import { readInstalments } from "./instalmentAsk";
import { readRecordsShown } from "./ledgerSearch";
import { listAnswer, readListAsk } from "./ledgerList";
import { asksIfMuch, messageParts } from "./messageParts";
import { readRowFix } from "./rowFix";
import { asksSetAside } from "./setAside";
import { asksWhichToStop, whichToStopWords } from "./subscriptionStops";
import { readRowsAsk, rowsPlan } from "./swapAsk";
import type { ReferenceLists, Transaction } from "./types";

const reference: ReferenceLists = {
  wallets: ["Cash", "Wallet A", "Wallet B"],
  savings: ["Savings Bank"],
  bills: ["Water"],
  subscriptions: ["Netflix", "Disney"],
  revenueCategories: ["Salary"],
  spendingTypes: [{ name: "Food", remark: "" }, { name: "Transport", remark: "" }, { name: "Pets", remark: "" }],
};
const ASOF = "2026-08-29";
const row = (recordNumber: number, over: Partial<Transaction>): Transaction => {
  const amount = over.amount ?? 10000;
  const fee = over.fee ?? 0;
  return {
    id: `r${recordNumber}`, recordNumber, date: "2026-08-04", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending",
    item: "Food", description: "", notes: "", status: "Paid", ...over, amount, fee, total: amount + fee,
  };
};
const ledger: Transaction[] = [
  row(1, { date: "2026-08-01", type: "Revenue", fromWallet: "", toWallet: "Wallet B", category: "Revenue", item: "Salary", amount: 900000 }),
  row(2, { date: "2026-08-01", type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Salary", amount: 900000 }),
  row(40, { date: "2026-08-02", item: "Transport", amount: 43200 }),
  row(44, { date: "2026-08-02", type: "Transfer", fromWallet: "Wallet B", toWallet: "Cash", category: "", item: "", amount: 40000 }),
  row(45, { date: "2026-08-02", item: "Water", category: "Bills", amount: 15000 }),
  row(46, { date: "2026-08-04", amount: 12000 }),
  row(47, { date: "2026-08-06", amount: 21000, fee: 1000, fromWallet: "Wallet B" }),
];
const kinds = (said: string): string | null => messageParts(said)?.map((p) => p.kind).join(" ") ?? null;

describe("a message of several parts", () => {
  it("is cut where each side stands on its own, questions last", () => {
    expect(kinds("food 100 cash and delete #0045")).toBe("entry bin");
    expect(kinds("paid 150 water cash. how much have I spent on water this year?")).toBe("entry question");
    expect(kinds("bought food 150 cash, is that too much?")).toBe("entry question");
    expect(kinds("change #0046 to 130 and #0045 to 160")).toBe("edit edit");
    // The entry waits for its category (`readAddKindAsk`), so it is not a part of its own.
    expect(messageParts("add a category called Pets and add 300 dog food cash")).toBeNull();
    expect(kinds("delete the last entry and add food 90 cash")).toBe("bin entry");
    expect(kinds("plan a trip 5000 on december 20 and add 90 food cash")).toBe("plan entry");
    expect(kinds("draw my spending by category in july and list the entries over 400")).toBe("question question");
    expect(asksIfMuch("is that too much?")).toBe(true);
  });

  it("carries a record number over to the part that says it", () => {
    expect(messageParts("rename #0046 description to lunch with Ana and change it to 140")?.[1]?.text).toContain("#0046");
    expect(messageParts("show me entry 40 and change it to 400")?.find((p) => p.kind === "edit")?.text).toContain("#0040");
  });

  it("knows a new entry that stands in for one going", () => {
    const parts = messageParts("delete #0045 and add 160 water cash instead");
    expect(parts?.[1]).toMatchObject({ kind: "entry", inPlaceOf: 45 });
    expect(parts?.[1]?.text).not.toMatch(/instead/i);
  });

  it("reads a described entry and what to do with it as one request", () => {
    expect(messageParts("show my biggest food entry and delete it")).toEqual([{ text: "delete my biggest food entry", kind: "bin" }]);
  });

  it("leaves whole what one reader answers, or what is only talk about money", () => {
    for (const said of [
      "food 100 and transport 50 cash",
      "I have 900 saved and the ticket is 700",
      "I only expect 400 and my bill is 300",
      "food 100 cash",
      "how much did I spend on food and transport?",
      "transfer 500 from wallet b to cash",
      "chart food and transport this month",
    ]) expect(messageParts(said), said).toBeNull();
  });
});

describe("a saved entry put right in one sentence", () => {
  const fix = (said: string) => readRowFix(said, ledger, reference, ASOF);

  it("takes every field it names", () => {
    expect(fix("edit entry 46: amount 130, wallet b, yesterday")?.change).toMatchObject({ amount: 13000, wallet: { to: "Wallet B" }, date: "2026-08-28" });
    expect(fix("#0046 is actually 130, from wallet b, and for lunch")?.change).toMatchObject({ amount: 13000, description: "lunch" });
    expect(fix("#0046 on aug 6, 1,250.50, cash")?.change).toMatchObject({ amount: 125050, date: "2026-08-06" });
    expect(fix("#0045 paid with wallet b and filed under food")?.change).toMatchObject({ item: "Food", wallet: { to: "Wallet B" } });
    expect(fix("#0046 was yesterday")?.change).toEqual({ date: "2026-08-28" });
  });

  it("finds the entry by what it says now, and says so when none does", () => {
    expect(fix("the food on aug 4 was 130 not 120")).toMatchObject({ change: { amount: 13000 } });
    expect(fix("the food on aug 4 was 130 not 120")?.rows.map((r) => r.recordNumber)).toEqual([46]);
    const none = fix("the food in august was 130 not 99");
    expect(none?.missing).toContain("₱99.00");
    expect(none?.rows.map((r) => r.recordNumber)).toEqual([47, 46]);
    expect(fix("the food on aug 9 was 100 not 90")?.missing).toBe("There is no Food entry on Aug 9 saved.");
  });

  it("reads nothing when a word of it is not understood, or it asks", () => {
    for (const said of ["#0046 cost too much", "#0046 was 120 and I feel bad about it", "is #0046 130?", "lunch 120 cash", "it was 130 not 120", "delete #0046", "#0999 was yesterday"]) expect(fix(said), said).toBeNull();
  });
});

describe("two cards on one entry", () => {
  it("keeps what the first one changed when the second is pressed", () => {
    const was = ledger.find((t) => t.recordNumber === 47)!;
    const renamed = changeRow(was, { description: "lunch with Ana" }, ledger, reference, []) as Transaction;
    const dearer = changeRow(was, { amount: 25000 }, ledger, reference, []) as Transaction;
    const after = onRowNow({ before: was, after: dearer }, renamed)?.after;
    expect(after).toMatchObject({ description: "lunch with Ana", amount: 25000, fee: 1000, total: 26000 });
    expect(onRowNow({ before: was, after: dearer }, undefined)).toBeNull();
  });
});

describe("two entries, or one turned around", () => {
  const plan = (said: string) => rowsPlan(readRowsAsk(said, null, ["Cash", "Wallet A", "Wallet B"])!, ledger, reference, []);

  it("swaps one field of both, or asks which", () => {
    const made = plan("swap the amounts of #0045 and #0046");
    if (!("plan" in made)) throw new Error("no plan");
    expect(made.plan.rows.map((r) => [r.before.recordNumber, r.after.total])).toEqual([[45, 12000], [46, 15000]]);
    expect(plan("swap #0045 and #0046")).toHaveProperty("say");
  });

  it("turns a transfer around, and takes a percent off", () => {
    const flip = plan("reverse #0044");
    if (!("plan" in flip)) throw new Error("no plan");
    expect(flip.plan.rows[0]?.after).toMatchObject({ fromWallet: "Cash", toWallet: "Wallet B", total: 40000 });
    const less = plan("take 10% off #0045");
    if (!("plan" in less)) throw new Error("no plan");
    expect(less.plan.rows[0]?.after.total).toBe(13500);
  });
});

describe("paid in parts", () => {
  it("adds up to the total, with the odd centavos last", () => {
    const made = readInstalments("laptop 10000 in 3 installments", ASOF, reference.wallets);
    if (made?.kind !== "plan") throw new Error("no plan");
    expect(made.payments).toHaveLength(3);
    expect(made.payments.reduce((s, p) => s + p.amount, 0)).toBe(1000000);
  });

  it("names it by the thing, not by the words around it", () => {
    const made = readInstalments("I'll pay 2000 a month for 6 months for a laptop", ASOF, reference.wallets);
    expect(made).toMatchObject({ kind: "plan", title: "Laptop", total: 1200000 });
  });

  it("never reads a question or a debt as one", () => {
    expect(readInstalments("can I afford 2000 a month for 6 months", ASOF)).toBeNull();
    expect(readInstalments("loan 10000 in 3 installments", ASOF)).toBeNull();
  });
});

describe("which subscription to stop", () => {
  it("is never answered with what can be put away", () => {
    expect(asksWhichToStop("what subscriptions can I drop to save money")).toBe(true);
    expect(asksWhichToStop("which subscription should I cancel")).toBe(true);
    expect(asksWhichToStop("how much did I pay for subscriptions")).toBe(false);
    expect(asksSetAside("what subscriptions can I drop to save money")).toBe(false);
    expect(asksSetAside("how much would I save if I cancel Netflix")).toBe(false);
    expect(asksSetAside("how much can I save this month")).toBe(true);
  });

  it("names the dearest first and leaves the choice", () => {
    const paid = [
      row(60, { date: "2026-07-10", item: "Netflix", category: "Subscriptions", amount: 40000 }),
      row(61, { date: "2026-08-10", item: "Netflix", category: "Subscriptions", amount: 55000 }),
      row(62, { date: "2026-08-12", item: "Disney", category: "Subscriptions", amount: 16000 }),
    ];
    const words = whichToStopWords(paid, reference, ASOF);
    expect(words).toContain("Look at Netflix first");
    expect(words.indexOf("Netflix**: ₱550.00")).toBeLessThan(words.indexOf("Disney**"));
    expect(words).toContain("up from ₱400.00");
  });
});

describe("an entry named is an entry to press", () => {
  it("finds the numbers in a sentence and leaves amounts alone", () => {
    expect(refParts("It is #0045, and entry 46 after it.").filter((p) => "record" in p)).toEqual([{ text: "#0045", record: 45 }, { text: "entry 46", record: 46 }]);
    expect(refParts("₱1,045.00 over 45 entries").some((p) => "record" in p)).toBe(false);
    expect(entryOnLine("#0045 · Aug 2, 2026 · Water · ₱150.00")).toEqual({ record: 45, saidTotal: 15000 });
    expect(entryOnLine("#0045 · Aug 2, 2026 is the one")).toBeNull();
  });

  it("asks for one by its number alone, or by what was paid", () => {
    expect(readRecordsShown("entry 40")).toEqual([40]);
    expect(readRecordsShown("#0046")).toEqual([46]);
    const ask = readListAsk("show the entry where I paid 432", reference, ASOF);
    expect(ask).not.toBeNull();
    expect(listAnswer(ask!, ledger).words).toContain("#0040");
  });

  it("says a row in words, with its direction", () => {
    expect(rowTitle(ledger[5]!)).toBe("Food");
    expect(flowSign(ledger[0]!)).toBe(1);
    expect(flowSign(ledger[3]!)).toBe(0);
    expect(walletPath(ledger[3]!)).toBe("Wallet B → Cash");
  });

  it("weighs an amount against the ones before it", () => {
    const foods = [1, 2, 3, 4].map((n) => row(100 + n, { date: `2026-07-0${n}`, amount: 10000 }));
    const words = comparedWords({ item: "Food", amount: 15000, date: ASOF }, foods);
    expect(words).toContain("above your usual Food");
    expect(words).toContain("₱50.00");
    expect(words).toContain("Once added, Food in August 2026 would come to ₱150.00 over 1 entry.");
  });
});

describe("a set, and a category's own name", () => {
  it("moves every entry of the month said and no other", () => {
    const more = [...ledger, row(30, { date: "2026-07-03", item: "Transport", amount: 5000 })];
    const ask = readEditAsk("move all july transport entries to wallet b", reference, ASOF);
    expect(planEdit(ask!, more, reference, [], ASOF).rows.map((r) => r.before.recordNumber)).toEqual([30]);
  });

  it("points to Settings to take a category off", () => {
    const lists = { kinds: ["Food", "Pets", "Netflix"], recurring: ["Netflix"], binned: 0 };
    expect(readPointer("remove the category Pets", lists)?.words).toContain("Taking Pets off");
    expect(readPointer("delete the Netflix category", lists)?.words).toContain("Press Stop beside Netflix");
    expect(readPointer("remove the category Gym", lists)?.words).toContain("not one of your categories");
  });
});

describe("a short message about what was just shown", () => {
  const listed = [ledger[6]!, ledger[5]!, ledger[4]!]; // #0047 210+10, #0046 120, #0045 150
  const shown: JustShown = { rows: listed, whole: listed, fresh: true, drawn: false, card: null, chart: null, listAsked: "show my food entries in august", asked: "show my entries this month", names: ["Food", "Transport", "Water"] };
  const text = (said: string, over: Partial<JustShown> = {}): string | null => {
    const f = readFollowUp(said, { ...shown, ...over });
    return f ? ("text" in f ? f.text : f.say) : null;
  };

  it("points at the entries on that list, never at the ledger's own", () => {
    expect(text("delete the first one")).toBe("delete #0047");
    expect(text("delete the cheapest one")).toBe("delete #0046");
    expect(text("change the second one to 100")).toBe("change #0046 to 100");
    expect(text("the second one was 100")).toBe("#0046 was 100");
    expect(text("move all of them to wallet b")).toBe("move #0047, #0046 and #0045 to wallet b");
    expect(text("delete the last one")).toBe("delete #0045 and #0047");
    expect(text("delete the fifth one")).toContain("only 3 entries");
    // Nothing listed: asked which, never the ledger's own first row, the opening balance.
    expect(text("delete the first one", { rows: [], whole: [] })).toContain("Nothing is listed here");
    expect(text("delete my first entry")).toBeNull();
    expect(text("delete the cheapest food")).toBeNull();
  });

  it("adds them up and draws only them", () => {
    expect(text("how much in all?")).toContain("spent **PHP 490.00**");
    expect(text("which one was the highest?")).toContain("#0047");
    const drawn = readFollowUp("chart them", shown);
    expect(drawn && "chart" in drawn ? drawn.chart?.total : null).toBe(49000);
    expect(listedChart([ledger[5]!, ledger[6]!], false)?.rows[0]?.value).toBe(22000);
    for (const q of ["show that in a chart", "show me that in a chart", "put it in a graph"]) {
      const it = readFollowUp(q, shown);
      expect(it && "chart" in it ? it.chart?.total : null, q).toBe(49000);
    }
    expect(text("chart that", { fresh: false })).toBeNull();
    expect(text("as a pie")).toBeNull();
    const pie = readFollowUp("as a pie", { ...shown, drawn: true });
    expect(pie && "chart" in pie ? pie.chart?.kind : null).toBe("pie");
    expect(text("now water")).toBe("show my Water entries in august");
  });

  it("words its answers so the list stays the one meant", () => {
    expect(ABOUT_LISTED.test(text("how much in all?") ?? "")).toBe(true);
    expect(ABOUT_LISTED.test(text("chart them") ?? "")).toBe(true);
  });

  it("puts right the card or the message before it", () => {
    const card = { kind: "change", records: [46] } as const;
    expect(text("actually 140", { card })).toBe("change #0046 to 140");
    expect(text("no wait, #0046 instead", { asked: "delete #0045" })).toBe("delete #0046");
    expect(text("200", { card: { kind: "edit", records: [48] } })).toBe("change #0048 to 200");
    expect(text("200", { card })).toBeNull();
  });

  it("draws another kind over the chart's own window", () => {
    expect(text("now transport", { rows: [], whole: [], chart: "Food by month, 2026" })).toBe("chart my Transport by month in 2026");
    expect(text("transport", { rows: [], whole: [], chart: "Food by month, 2026" })).toBeNull();
  });

  it("leaves a plain message alone", () => {
    for (const said of ["add it", "thanks", "lunch 120 cash", "how much can I spend today?", "what about tomorrow", "that was fun"]) expect(text(said), said).toBeNull();
  });
});

describe("more in one message", () => {
  it("keeps the entries of a list beside its question, and a copy beside a delete", () => {
    expect(messageParts("100 food cash, 50 transport cash and how much is left?", { accounts: ["Cash"] })?.map((p) => p.kind)).toEqual(["entry", "question"]);
    expect(kinds("same as #0046 but 90, and delete #0045")).toBe("entry bin");
    expect(kinds("list all entries over 400 and chart them")).toBe("question question");
    expect(messageParts("make it yesterday, why is it Food?")).toBeNull();
    expect(messageParts("make it yesterday, why is it Food?", { open: true })?.map((p) => p.kind)).toEqual(["edit", "question"]);
  });

  it("changes every field said of an open card", () => {
    const draft: Draft = { ...emptyDraft(ASOF), item: "Food", amount: 12000, fromWallet: "Cash" };
    expect(amend(draft, "no make it 150 and from wallet b", reference, ASOF)?.draft).toMatchObject({ amount: 15000, fromWallet: "Wallet B" });
    expect(amend(draft, "make it 90, from wallet b, yesterday", reference, ASOF)?.draft).toMatchObject({ amount: 9000, fromWallet: "Wallet B", date: "2026-08-28" });
  });

  it("counts only their half when someone paid the other", () => {
    expect(workedEntry("I paid 100 for food cash, but Ana paid half of it").text).toBe("I paid 50 for food cash");
    expect(workedEntry("I paid 100 for food cash, but Ana paid half of it").notes[0]).toContain("₱50.00 is your half");
  });

  it("names the one date spent on most", () => {
    expect(asksOneDay("which day did I spend the most and what was it")).toBe(true);
    expect(asksOneDay("which day do I spend the most")).toBe(false);
    expect(dearestDay(ledger, "2026-08-01", ASOF)).toMatchObject({ date: "2026-08-02", total: 58200 });
  });
});

describe("a category said outright", () => {
  it("files the entry under it, whatever else the words name", () => {
    const read = readEntry("add 250 pet food cash under Transport", ledger, reference, ASOF);
    expect(read.draft).toMatchObject({ item: "Transport", category: "Spending", amount: 25000, fromWallet: "Cash" });
    expect(read.draft.description).not.toMatch(/under/i);
    expect(read.because).toContain("Filed under Transport, as you said.");
    // Unsaid, pet food goes to a kind for pets when they have one (23 December 2026), and to Food when they do not.
    expect(readEntry("250 pet food cash", ledger, reference, ASOF).draft.item).toBe("Pets");
    expect(readEntry("250 pet food cash", ledger, { ...reference, spendingTypes: reference.spendingTypes.filter((k) => k.name !== "Pets") }, ASOF).draft.item).toBe("Food");
  });

  it("waits for a category that is asked for in the same message", () => {
    expect(messageParts("add a category called Pets and add 250 pet food cash")).toBeNull();
    expect(underNewKind("add 250 pet food cash", "Pets")).toBe("add 250 pet food cash under Pets");
    expect(underNewKind("change #0046 to Snacks", "Snacks")).toBe("change #0046 to Snacks");
  });
});

describe("the activity trail beside something else", () => {
  const kinds = (said: string): string[] | null => messageParts(said, { accounts: ["Cash", "Wallet A", "Wallet B"] })?.map((p) => p.kind) ?? null;
  it("is a part of its own, in the order it was said", () => {
    expect(kinds("delete #0045 and show my activity trail this week")).toEqual(["bin", "trail"]);
    expect(kinds("show my activity trail this week, and how much did I spend on food?")).toEqual(["trail", "question"]);
  });
  it("what is asked of the trail itself stays with it", () => {
    for (const said of ["show my activity trail and summarize it", "generate my activity trail this week and save it as pdf"]) expect(kinds(said), said).toBeNull();
  });
});

describe("a limit beside something else", () => {
  const parts = (said: string, together = false): string[] | null =>
    messageParts(said, { accounts: ["Cash", "Wallet A", "Wallet B"], kinds: ["Food", "Transport", "Pets"], together })?.map((p) => `${p.kind}: ${p.text}`) ?? null;

  it("is one part, and the entry another, whichever is said first", () => {
    expect(parts("food budget 2000 and lunch 120 cash")).toEqual(["limit: food budget 2000", "entry: lunch 120 cash"]);
    expect(parts("i spent 120 on food and limit food to 2000")).toEqual(["entry: i spent 120 on food", "limit: limit food to 2000"]);
    expect(parts("limit food to 2000 and transport to 1000 and lunch 120 cash")).toEqual(["limit: limit food to 2000 and transport to 1000", "entry: lunch 120 cash"]);
    expect(parts("set food limit 2000, add 150 water cash and show my july entries")).toEqual(["limit: set food limit 2000", "entry: add 150 water cash", "question: show my july entries"]);
  });

  it("the next one of the same order takes its verb", () => {
    expect(parts("allocate 500 for food and 300 for transport")).toEqual(["limit: allocate 500 for food", "limit: allocate 300 for transport"]);
    expect(parts("allocate 300 a week for food, 200 a week for transport")).toEqual(["limit: allocate 300 a week for food", "limit: allocate 200 a week for transport"]);
    expect(parts("raise food limit by 500 and lower transport by 200")).toEqual(["limit: raise food limit by 500", "limit: lower the transport limit by 200"]);
    expect(parts("set my budget for october to 9000 and november to 8000")).toEqual(["limit: set my budget for october to 9000", "limit: set my budget for november to 8000"]);
    expect(parts("limit food to 2000 for october and transport 1000 for november")).toEqual(["limit: limit food to 2000 for october", "limit: limit transport to 1000 for november"]);
  });

  it("two orders with a verb each are two", () => {
    expect(parts("limit transport to 500 and remove the food limit")).toEqual(["limit: limit transport to 500", "limit: remove the food limit"]);
    expect(parts("set my budget to 9000 and limit food to 2000")).toEqual(["limit: set my budget to 9000", "limit: limit food to 2000"]);
  });

  it("stays whole when one reader takes all of it, or when it is only entries", () => {
    expect(parts("limit food to 2000 and transport to 1000", true)).toBeNull();
    expect(parts("food 120 cash and transport 50 cash")).toBeNull();
    // What is said to be spent already is about the limit, not a payment made now.
    expect(parts("my food budget is 2000 but i spent 1500 already")).toBeNull();
  });
});

/* From the owner's log, 23 December 2026: what comes first is what "then" means, so the two are one question. */
describe("a question that leans on the words before it", () => {
  it("is never cut from them", () => {
    for (const s of ["im getting 5000 on friday, how much can i spend until then", "my salary comes on the 30th. how much can I spend before it comes?"]) expect([s, messageParts(s)]).toEqual([s, null]);
  });
});

/* 24 December 2026, once the chat could rename a category: the rest of the message became part of the name. */
describe("a rename beside something else", () => {
  const names = ["Food", "Transport", "Water", "Disney"];
  const cut = (said: string): string[] | null => messageParts(said, { names })?.map((p) => `${p.kind}: ${p.text}`) ?? null;
  it("is its own part, and the next rename needs no verb", () => {
    expect(cut("rename food to meals and transport to commute")).toEqual(["kind: rename food to meals", "kind: rename transport to commute"]);
    expect(cut("rename food to meals and log 50 lunch cash")?.[0]).toBe("kind: rename food to meals");
    expect(cut("rename food to meals and log 50 lunch cash")?.[1]).toMatch(/^entry: .*50 lunch cash/);
  });
  it("a name of two things stays one name", () => {
    expect(cut("rename food to meals and snacks")).toBeNull();
  });
});
