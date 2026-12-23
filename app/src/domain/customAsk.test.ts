/**
 * A statement asked for in words, and the short replies under its card.
 *
 * The owner, 23 December 2026: "Food in cash only in may", "Interest in maya
 * only", "Interest in savings", "Transaction fees only", "Chrages in debt",
 * by chat as on the screen. Read over the invented month of
 * `customLedger.testkit.ts`, whose sums are by hand in its header.
 */
import { describe, expect, it } from "vitest";
import { customExamples } from "./customAsk";
import {
  amendFile,
  asksWhatGoesIn,
  cannotCut,
  changesAFile,
  emptyHint,
  fileFigures,
  fileTitle,
  printNamed,
  readExportAsk,
  sheetRequestOf,
  statementPlace,
  statementReply,
  withCut,
  withSheet,
  type ExportAsk,
} from "./exportAsk";
import { DEBTS, LISTS, ROWS } from "./customLedger.testkit";
import { buildSheet } from "./statementSheet";

const TODAY = "2026-08-29";
const lists = { transactions: ROWS, reference: LISTS, debts: DEBTS };
const sheet = (ask: ExportAsk) => buildSheet(ROWS, sheetRequestOf(ask, TODAY), LISTS, DEBTS);
/** The card as the chat offers it. */
const offered = (ask: ExportAsk): ExportAsk => withSheet(ask, sheet(ask));
const card = (said: string): ExportAsk => {
  const read = readExportAsk(said, TODAY) ?? printNamed(said, TODAY, lists);
  if (!read) throw new Error(`not read as a file: ${said}`);
  return offered(withCut(read, ROWS, LISTS, DEBTS));
};
const reply = (to: ExportAsk, said: string): ExportAsk | null => {
  const ask = amendFile(to, said, TODAY, lists);
  return ask && offered(ask);
};
/** What a card says: what it is of, and its figures. */
const says = (ask: ExportAsk | null): string => (ask ? `${ask.subject ?? ask.type}: ${fileFigures(ask)}` : "nothing");

describe("the owner's five, by chat", () => {
  it.each([
    ["food in cash only in may statement", "Food from Cash: expense ₱420.00"],
    ["make me a custom statement: food in cash only in may", "Food from Cash: expense ₱420.00"],
    ["Interest in wallet a only in may, pdf", "Interest earned in Wallet A: interest ₱3.50"],
    ["interest in savings in may as pdf", "Interest earned in savings: interest ₱12.25"],
    ["transaction fees only in may as a spreadsheet", "Transaction fees: fees ₱61.00"],
    ["Chrages in debt in may pdf", "Charges added to debt: charges ₱135.00"],
  ])("%s", (said, words) => expect(says(card(said))).toBe(words));

  it("says its name, its months and how many entries, once saved", () => {
    expect(fileTitle(card("food in cash only in may statement"))).toBe("Custom statement: Food from Cash, May 2026, 2 entries");
  });
});

describe("what goes in, however it is said", () => {
  it.each([
    // One debt, and the two sides of interest.
    ["statement of charges on my bank loan in may", "Charges added to debt, Bank Loan: charges ₱90.00"],
    ["statement of the interest i paid on my debt in may", "Interest paid on debt: interest ₱40.00"],
    // Several at once, and one left out. "Without food" had made the food and nothing else.
    ["statement for food and transport in may", "Food and Transport: expense ₱835.00"],
    ["statement of water and internet for may", "Water and Home Internet: expense ₱1,149.00"],
    ["expense statement without food for may", "All spending except Food: expense ₱2,079.00"],
    ["pdf of all my expenses except bills and subscriptions in may", "All spending except all bills and all subscriptions: expense ₱1,566.00"],
    // Money in beside money out ends on what was left.
    ["salary and food statement for may", "Salary and Food: income ₱10,000.00, expense ₱785.00, net ₱9,215.00"],
    ["withdrawals from wallet a in may pdf", "Cash withdrawals from Wallet A: withdrawn ₱1,000.00, fees ₱18.00"],
    // A slip of the keys, and Tagalog around the owner's own names.
    ["statement for everything i spent on trasport in may", "Transport: expense ₱50.00"],
    ["gastos sa food gamit ang cash noong mayo pdf", "Food from Cash: expense ₱420.00"],
  ])("%s", (said, words) => expect(says(card(said))).toBe(words));

  it.each([
    // One of the other statements says exactly this, with a balance on every row.
    ["export my food as csv", { type: "expense", only: "kind:Food", format: "csv" }],
    ["wallet a statement for may", { type: "wallet", wallet: "Wallet A" }],
    ["account statement for may", { type: "account" }],
    ["export disney as excel", { type: "bills", only: "kind:Disney", format: "csv" }],
    ["money sent to others statement", { type: "transfers" }],
    ["everyday spending statement for may", { type: "expense" }],
  ])("%s is the statement there already was", (said, ask) => {
    expect(card(said)).toMatchObject(ask);
    expect(card(said).custom).toBeUndefined();
  });

  it("is not taken from a sentence about something else", () => {
    expect(card("export my may statement because I spent too much on food from cash")).toMatchObject({ type: "account" });
    expect(card("I paid water from cash yesterday. Export my may statement")).toMatchObject({ type: "account" });
  });

  it("says when a name is not one here, and does not cut by the words in an entry", () => {
    const paypal = withCut(readExportAsk("statement for food from paypal in may", TODAY)!, ROWS, LISTS, DEBTS);
    expect(paypal.aside).toContain('"paypal"');
    const market = withCut(readExportAsk("statement of my market expenses", TODAY)!, ROWS, LISTS, DEBTS);
    expect(market).toMatchObject({ type: "expense", fromMonth: 1 });
    expect(market.aside).toContain("market");
  });

  it("print, with one of the owner's own names and no word for a file", () => {
    expect(says(card("print my food for may"))).toBe("Food: expense ₱785.00");
    expect(printNamed("print that", TODAY, lists)).toBeNull();
    expect(printNamed("print money", TODAY, lists)).toBeNull();
  });
});

describe("a custom statement with nothing chosen", () => {
  it("asks what goes in, with what this ledger has", () => {
    const ask = withCut(readExportAsk("make a custom statement", TODAY)!, ROWS, LISTS, DEBTS);
    expect(asksWhatGoesIn(ask)).toBe(true);
    expect(customExamples(lists, "2026-05-01", "2026-05-31").map((e) => e.name)).toEqual(["Food from Cash", "Transaction fees", "Interest earned in savings", "Charges added to debt"]);
    // Nothing is offered that would come out empty: April has one Food, and what the accounts opened with.
    expect(customExamples(lists, "2026-04-01", "2026-04-30").map((e) => e.name)).toEqual(["Food from Cash"]);
  });

  it("takes the reply as what goes in", () => {
    const ask = withCut(readExportAsk("make a custom statement for may", TODAY)!, ROWS, LISTS, DEBTS);
    expect(says(reply(ask, "food from cash"))).toBe("Food from Cash: expense ₱420.00");
    expect(asksWhatGoesIn(reply(ask, "food from cash")!)).toBe(false);
  });
});

describe("a short reply under a statement", () => {
  const may = card("my may statement as pdf");

  it("changes one part and keeps the rest", () => {
    const food = reply(may, "only food")!;
    expect(says(food)).toBe("Food: expense ₱785.00");
    const cash = reply(food, "from cash")!;
    expect(says(cash)).toBe("Food from Cash: expense ₱420.00");
    expect(says(reply(cash, "and transport"))).toBe("Food and Transport from Cash: expense ₱470.00");
    expect(says(reply(reply(cash, "and transport")!, "without food"))).toBe("Transport from Cash: expense ₱50.00");
    expect(reply(cash, "what about june?")).toMatchObject({ fromMonth: 6, toMonth: 6 });
    expect(says(reply(cash, "what about june?"))).toBe("Food from Cash: expense ₱280.00");
    expect(reply(cash, "as a spreadsheet")).toMatchObject({ format: "csv", custom: cash.custom });
    expect(reply(cash, "all accounts")).toMatchObject({ type: "expense", only: "kind:Food" });
  });

  it.each([
    // Another entry, an answer to something else, or a word that only looks like a name of theirs ("later" was Water).
    "yes", "no", "thanks", "later", "make it 500", "paid water", "lunch 120 cash", "ana paid me back", "transfer to savings", "open budget", "go to settings", "is that right?", "how much did i spend on food", "what is my balance", "compare june and july", "undo that", "500",
  ])("leaves the file alone for: %s", (said) => expect(reply(may, said)).toBeNull());

  it("a debt stands for its own side, and all of them for what is owed", () => {
    expect(reply(may, "only my debts")).toMatchObject({ type: "borrowed" });
    expect(reply(may, "for ana")).toMatchObject({ type: "lent", only: "debt:ana" });
  });

  it("the days a card was fitted to do not become the days asked for", () => {
    const year = card("food from cash this year statement");
    expect(year.summary).toContain("(today)");
    const sheetOf = reply(year, "as a spreadsheet")!;
    expect(sheetOf.summary).toBe(year.summary);
    expect(sheetOf.byDays).toBeUndefined();
    expect(statementPlace(sheetOf)).not.toBeNull();
  });

  it("June too beside May is both, and beside a year that has June it is June", () => {
    expect(reply(may, "june too")).toMatchObject({ fromMonth: 5, toMonth: 6 });
    expect(reply(card("food from cash this year statement"), "for june too")).toMatchObject({ fromMonth: 6, toMonth: 6 });
  });

  it("a statement asked for whole is another one, not this one cut to its months", () => {
    const food = card("food statement for may");
    for (const said of ["print my june statement", "june statement", "make a statement for june", "account statement for june"]) expect(reply(food, said)).toBeNull();
    for (const said of ["for june", "june only", "the june statement too", "make it the june statement", "that statement for june"]) expect(reply(food, said)).toMatchObject({ only: "kind:Food", toMonth: 6 });
  });

  it("after it is saved, only words that change a file are about it", () => {
    for (const said of ["only food", "for june too", "as a spreadsheet", "without food", "the same for june", "what about june?"]) expect(changesAFile(said)).toBe(true);
    for (const said of ["food", "lunch 120", "how much did i spend", "june", "thanks"]) expect(changesAFile(said)).toBe(false);
  });
});

describe("the plans' statement", () => {
  const plans = readExportAsk("statement of my plans", TODAY)!;
  it("is not cut by kind, and says so", () => {
    expect(amendFile(plans, "only food", TODAY, lists)).toBeNull();
    expect(cannotCut(plans, "only food", lists)).toContain("not cut by kind");
    expect(cannotCut(plans, "thanks", lists)).toBeNull();
    expect(cannotCut(card("my may statement"), "only food", lists)).toBeNull();
  });
  it("reads its months ahead", () => {
    expect(amendFile(plans, "for september", TODAY, lists)).toMatchObject({ year: 2026, fromMonth: 9, toMonth: 9 });
    expect(amendFile(plans, "what about next month?", TODAY, lists)).toMatchObject({ year: 2026, fromMonth: 9 });
    expect(readExportAsk("pdf of my plans for january", "2026-12-23")).toMatchObject({ type: "plans", year: 2027, fromMonth: 1, toMonth: 1 });
    expect(readExportAsk("pdf of my plans for this week", "2026-12-23")).toMatchObject({ fromDate: "2026-12-21", toDate: "2026-12-27" });
  });
});

describe("a statement with nothing in it", () => {
  const hint = (said: string): string => {
    const ask = card(said);
    return emptyHint(ask, TODAY, (a) => sheet(a).lines.length);
  };
  it("says where there is some", () => {
    expect(hint("water from wallet a in may statement")).toContain('say "all accounts"');
    expect(hint("transport in june statement")).toContain('say "all time"');
    expect(statementReply(sheet(card("transport in june statement")))).toContain("No entries in this period.");
  });
});

describe("opened on Statements", () => {
  it("at the same type, choice and months", () => {
    expect(statementPlace(card("food in cash only in may statement"))).toMatchObject({ type: "custom", custom: { what: ["kind:Food"], accounts: ["Cash"] }, span: { year: 2026, from: 5, toYear: 2026, to: 5 } });
    expect(statementPlace(card("food statement for may"))).toMatchObject({ type: "expense", only: "kind:Food" });
  });
  it("not for a run of days, which the screen has no way to pick", () => {
    expect(statementPlace(card("food statement may 1 to 15"))).toBeNull();
  });
});
