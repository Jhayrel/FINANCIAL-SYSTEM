/**
 * The chat does what is meant, not what a word says (21 December 2026,
 * owner: "it cannot trigger by a keyword ... make sure it knows"). Each case
 * here was read wrongly by the sweep before its fix. Invented rows and names
 * only.
 */
import { describe, expect, it } from "vitest";

import { readAllocationChange, type ChangeContext } from "./allocationChange";
import { correctsSaved } from "./cardAgain";
import { asksAboutSignIn, asksSettingsChange, howItWorksAnswer, settingsReplyFor } from "./assistantScope";
import { changeWords, readEditAsk } from "./chatChanges";
import { asksToRenameName } from "./goAsk";
import { spentBySomeoneElse } from "./intent";
import { makeAllocation } from "./monthAllocation";
import { makePlan, type PlanInput } from "./planner";
import { readPlannerAsk } from "./plannerAsk";
import { unknownAccount } from "./readEntry";
import { findRows, spanIn } from "./recall";
import { asksSetAside } from "./setAside";
import type { ReferenceLists, Transaction } from "./types";

const asOf = "2026-08-29";
const reference = {
  wallets: ["Cash", "Wallet A", "Wallet B"],
  savings: ["Savings Bank"],
  bills: [],
  subscriptions: [],
  revenueCategories: ["Allowance"],
  spendingTypes: ["Food", "Transport", "Self Care", "Fun"].map((name) => ({ name, remark: "" })),
  stopped: [],
} as unknown as ReferenceLists;

let n = 0;
const row = (date: string, item: string, amount: number, description = ""): Transaction =>
  ({ id: `t${(n += 1)}`, recordNumber: 100 + n, date, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item, description, amount, fee: 0, total: amount, notes: "", status: "Paid" }) as Transaction;

describe("a correction to the entry just saved", () => {
  const read = (said: string) => readEditAsk(said, reference, asOf);

  it("a wallet said after actually", () => {
    expect(read("actually that was from wallet b")).toMatchObject({ target: "that", all: false, change: { wallet: { to: "Wallet B" } } });
  });

  it("a kind said with what it is not", () => {
    expect(read("that should be transportation not food")).toMatchObject({ target: "that", change: { item: "Transport" } });
  });

  it("a remark is not a correction", () => {
    expect(read("that was fun")).toBeNull();
  });

  it("a day said after make that", () => {
    expect(read("make that yesterday")).toMatchObject({ target: "that", change: { date: "2026-08-28" } });
  });

  it("the record number the chat puts in for that", () => {
    expect(read("make #0049 yesterday")).toMatchObject({ target: "#49", change: { date: "2026-08-28" } });
  });

  it("a change naming no entry is about the one just shown", () => {
    expect(read("change the description to chips and soda")).toMatchObject({ target: "that", change: { description: "chips and soda" } });
  });

  it("the card says the day in words, not as a stored date", () => {
    const before = row("2026-08-29", "Food", 7_000);
    const words = changeWords({ before, after: { ...before, date: "2026-08-28" } });
    expect(words).toContain("August 28, 2026");
    expect(words).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

describe("a span in a request to find entries", () => {
  it.each([
    ["this month", "2026-08-01", "2026-08-31"],
    ["last month", "2026-07-01", "2026-07-31"],
    ["last week", "2026-08-17", "2026-08-23"],
    ["in july", "2026-07-01", "2026-07-31"],
    ["in december", "2025-12-01", "2025-12-31"],
  ])("%s", (said, from, to) => {
    expect(spanIn(`delete all food entries ${said}`, asOf)).toMatchObject({ from, to });
  });

  it("only rows inside it are offered", () => {
    const rows = [row("2026-07-20", "Food", 5_000), row("2026-08-10", "Food", 6_000), row("2026-08-11", "Transport", 2_000)];
    const found = findRows("food this month", rows, asOf, 10).map((c) => c.row.date);
    expect(found).toEqual(["2026-08-10"]);
  });
});

describe("an account that is not theirs", () => {
  const known = [...reference.wallets, ...reference.savings];
  it.each([["lunch 120 from paypal", "paypal"], ["load 50 using my bdo", "bdo"], ["coffee 90 via gotyme wallet", "gotyme"]])("%s", (said, word) => {
    expect(unknownAccount(said, known).toLowerCase()).toBe(word);
  });
  it.each(["lunch 120 from wallet b", "dinner 300 with my friends", "snacks 40 from the store", "gas 500 using cash"])("%s is not one", (said) => {
    expect(unknownAccount(said, known)).toBe("");
  });
});

describe("money someone else spent is a story, not an entry", () => {
  it.each(["my brother spent 5000 on a phone yesterday, crazy", "my friend paid 300 for the tickets", "she bought shoes for 2000"])("%s", (said) => {
    expect(spentBySomeoneElse(said)).toBe(true);
  });
  it.each(["I paid my brother 300", "spent 300 on my brother's gift", "lunch with my sister 250", "my lunch 120"])("%s is mine", (said) => {
    expect(spentBySomeoneElse(said)).toBe(false);
  });
});

describe("set aside: a question about it is not a request", () => {
  it.each(["how much have I set aside so far", "did I set aside anything", "save it", "move it to savings bank", "edit that entry"])("%s", (said) => {
    expect(asksSetAside(said)).toBe(false);
  });
  it.each(["how much can I set aside this month", "how much should I save this month"])("%s", (said) => {
    expect(asksSetAside(said)).toBe(true);
  });
});

describe("settings stay the owner's", () => {
  it.each(["delete my wallet b account", "add a new account called travel fund", "turn off the alerts", "hide the savings bank account", "disable the ai"])("%s is a settings change", (said) => {
    expect(asksSettingsChange(said)).toBe(true);
  });
  it.each(["delete the entry from wallet b yesterday", "add 50 lunch from wallet a", "move my last entry to cash"])("%s is not", (said) => {
    expect(asksSettingsChange(said)).toBe(false);
  });
  it("the reply names where to go", () => {
    expect(settingsReplyFor("delete my wallet b account")).toMatch(/Settings/);
    expect(settingsReplyFor("turn off the alerts")).toMatch(/Settings/);
  });
  it("sign in is asked about, and answered", () => {
    expect(asksAboutSignIn("how do I sign out")).toBe(true);
    expect(asksAboutSignIn("sign out 300 lunch")).toBe(false);
  });
});

describe("how the app works, answered without touching anything", () => {
  it.each(["can I edit an entry after saving it?", "what happens if I delete an entry?"])("%s", (said) => {
    expect(howItWorksAnswer(said)).not.toBeNull();
  });
  it.each(["what if I delete my cash wallet?", "can I edit #0049?", "delete yesterday's lunch", "can I afford the groceries plan?"])("%s is not", (said) => {
    expect(howItWorksAnswer(said)).toBeNull();
  });
});

describe("plans said the way people say them", () => {
  const input: PlanInput = { title: "Groceries", amount: 150_000, due: "2026-08-31", dueKind: "day", item: "Food", wallet: "Cash", need: true, setAside: true, notes: "" };
  const plan = makePlan(input, asOf, "owner", "p1");
  const ask = (said: string) => readPlannerAsk(said, { plans: [plan], reference, transactions: [], asOf });

  it("plan to pay, with the wallet kept out of the title", () => {
    const r = ask("plan to pay rent 3000 tomorrow from wallet b");
    expect(r?.kind).toBe("add");
    if (r?.kind === "add") expect(r.input.title.toLowerCase()).toBe("rent");
  });

  it("mark it done is a payment", () => {
    expect(ask("mark the groceries plan done")?.kind).toBe("pay");
  });

  it("asking whether it is done is a question", () => {
    expect(ask("is the groceries plan done?")?.kind).toBe("status");
    expect(ask("did I pay the groceries plan")?.kind).toBe("status");
  });
});

describe("set aside for a kind of spending is an allocation", () => {
  const gym = makeAllocation({ name: "Gym", kind: "Self Care", amount: 25_000 }, "2026-08", "2026-08-01", "a-gym");
  const ctx: ChangeContext = { lines: [gym], reference, transactions: [], asOf };
  it("set aside 300 for transport this month", () => {
    expect(readAllocationChange("set aside 300 for transport this month", ctx)?.kind).toBe("change");
  });
  it("a question with set aside is not", () => {
    expect(readAllocationChange("should I set aside 300 for transport?", ctx)?.kind).not.toBe("change");
  });
});

describe("a rename names the thing, not the word for it", () => {
  it("the category word after the name is dropped", () => {
    expect(asksToRenameName("rename the Food category to Meals", ["Food"], ["Cash"])).toMatchObject({ from: "Food", to: "Meals", what: "kind" });
  });
});

describe("a remark about an entry already saved changes nothing", () => {
  it.each(["that was fun", "that was expensive", "it was a long day", "this is so good"])("%s", (said) => {
    expect(correctsSaved(said)).toBe(false);
  });
  it.each(["actually that's for my sister's birthday", "that's for school supplies", "it should be transport", "that was transport not food", "oops that was fun"])("%s puts it right", (said) => {
    expect(correctsSaved(said)).toBe(true);
  });
});
