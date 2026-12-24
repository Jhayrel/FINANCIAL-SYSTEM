/**
 * The bin asked about in words (22 December 2026): which kinds are meant,
 * which of them a name points at, and what is left to the readers that had
 * the same words before. Rows, plans and amounts are invented; 26 October
 * 2026 is the day.
 */
import { describe, expect, it } from "vitest";

import {
  asksForRemoved,
  binFollowUp,
  binHolds,
  binKindsIn,
  binListWords,
  goneByMistake,
  ifRestoredWords,
  lookedFor,
  lookedUp,
  lookWords,
  newestRemoved,
  newestWanted,
  newestWords,
  othersAsked,
  othersForModel,
  othersIn,
  othersNamed,
  readBinAsk,
  restoresShown,
  removedIn,
  reviewOthers,
  wantsBack,
} from "./binAsk";
import { binItems, binKindOf, restoreItems, rowFactsOf, standingOf, undoRestore, type BinContext, type BinItem, type BinState } from "./binItems";
import { budgetForYear } from "./budget";
import { saveLimit } from "./budgetLock";
import { deletedRows, deletedWindowIn } from "./deletedAsk";
import { readGoAsk } from "./goAsk";
import { lastCount, saysNewest } from "./ledgerList";
import type { AllocationLine } from "./monthAllocation";
import { makePlan, removePlan, skipPlan, type Plan, type PlanInput } from "./planner";
import type { DeletedTransaction, ReferenceLists, Transaction } from "./types";

const asOf = "2026-10-26";
const reference: ReferenceLists = {
  wallets: ["Cash", "Maya"],
  savings: ["Phone fund"],
  bills: ["Water"],
  subscriptions: ["Disney"],
  revenueCategories: ["Allowance"],
  spendingTypes: ["School", "Food", "Gas", "Fun"].map((name) => ({ name, remark: "" })),
};
const ctx: BinContext = { reference, accounts: [], debts: [], asOf };

let n = 0;
const tx = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 10_000;
  return { id: `t${n}`, recordNumber: n, date: "2026-10-01", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Food", description: "", fee: 0, notes: "", status: "Paid", ...over, amount, total: amount + (over.fee ?? 0) };
};
const planOf = (over: Partial<PlanInput>): Plan => makePlan({ title: "New phone", amount: 100_000, due: "2026-11-15", item: "Fun", wallet: "Cash", need: false, setAside: true, notes: "", ...over }, "2026-10-02", "owner");
const line = (over: Partial<AllocationLine>): AllocationLine => ({ id: `l${(n += 1)}`, month: "2026-10", name: "", kind: "Gas", words: "", amount: 60_000, wallet: "", createdOn: "2026-10-01", ...over });

const income = tx({ type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", amount: 500_000, status: "Received" });
const gasEntry: DeletedTransaction = { ...tx({ item: "Gas", description: "full tank", date: "2026-10-20" }), deletedAt: "2026-10-22T04:00:00.000Z" };
const foodEntry: DeletedTransaction = { ...tx({ item: "Food", description: "rice", date: "2026-10-24" }), deletedAt: "2026-10-25T04:00:00.000Z" };
const phone = removePlan(planOf({}), "2026-10-21", "Bought it second hand");
const trip = removePlan(planOf({ title: "Beach trip", amount: 300_000 }), "2026-10-25");
const gas = line({ removedOn: "2026-10-05" });
const budgets = {
  "2026": saveLimit(saveLimit(budgetForYear({}, 2026), 2026, 10, "Fun", 50_000, "month", "2026-10-01", "2026-10-01T01:00:00.000Z").plan, 2026, 10, "Fun", 0, "month", asOf, "2026-10-24T03:00:00.000Z").plan,
};
const state: BinState = { transactions: [income], deleted: [gasEntry, foodEntry], plans: [phone, trip, skipPlan(planOf({ title: "Concert" }), "2026-10-20")], allocations: [gas], budgets };
const items = binItems(state, ctx);
const names = (list: readonly BinItem[]): string[] => list.map((i) => `${i.kind} ${i.title}`);
const read = (text: string, of: readonly BinItem[] = items): unknown => {
  const ask = readBinAsk(text, of, lastCount(text) ?? (saysNewest(text) ? 1 : null));
  if (!ask) return null;
  return ask.kind === "list" ? ["list", ...ask.kinds] : ask.kind !== "restore" ? [ask.kind, ...names(ask.others)] : ["restore", ...names(ask.others), ...(ask.entries ? ["+ entries"] : [])];
};

describe("which kinds are meant", () => {
  it("the ones said, all of Budget for the budget, and none said means everything", () => {
    expect([...binKindsIn("what plans did I remove?")!]).toEqual(["plan"]);
    expect([...binKindsIn("my deleted limits and allocations")!].sort()).toEqual(["allocation", "limit"]);
    expect([...binKindsIn("what did I remove from the budget?")!].sort()).toEqual(["allocation", "budget", "limit"]);
    expect([...binKindsIn("my budget limit for food")!]).toEqual(["limit"]);
    expect([...binKindsIn("restore my last deleted entry")!]).toEqual(["entry"]);
    expect(binKindsIn("what is in the bin?")).toBeNull();
  });
});

describe("a list of what was removed", () => {
  it("is asked for however it is said", () => {
    for (const said of [
      "what plans did I remove?",
      "show my deleted limits",
      "which allocations are in the bin?",
      "what allocations have I stopped",
      "how many plans did I delete?",
      "list the plans I've removed this month",
      "my removed plans",
      "the deleted allocations?",
      "deleted plans last week",
      "which plans were removed?",
      "what was removed from the planner?",
      "anong plans in the bin",
    ]) {
      expect(asksForRemoved(said), said).toBe(true);
    }
  });

  it("and not when the words are about something else", () => {
    for (const said of [
      "I removed the gas allocation, what does that do to my budget?",
      "my deleted plan was the wrong price, the phone is 15000",
      "open my removed plans",
      "bring back my removed plans",
      "how much is my food limit?",
      "what plans do I have?",
      "remove the gym plan",
      "should I remove the gas allocation?",
      "delete the limit on food",
    ]) {
      expect(asksForRemoved(said), said).toBe(false);
    }
  });

  it("reaches the bin only for a plan, an allocation, a limit or a budget: entries keep their own reader", () => {
    expect(read("what plans did I remove?")).toEqual(["list", "plan"]);
    expect(read("show my deleted limits and allocations")).toEqual(["list", "allocation", "limit"]);
    expect(read("what entries did I delete?")).toBeNull();
    expect(read("what did I delete yesterday?")).toBeNull();
  });
});

describe("what a name points at", () => {
  it("a plan, an allocation or a limit by its name, its kind or both", () => {
    expect(names(othersNamed("restore the new phone plan", items))).toEqual(["plan New phone"]);
    expect(names(othersNamed("bring back my fun limit", items))).toEqual(["limit Fun"]);
    expect(names(othersNamed("restore the beach trip", items))).toEqual(["plan Beach trip"]);
    expect(names(othersNamed("restore my removed plans", items))).toEqual(["plan Beach trip", "plan New phone"]);
    // A word that is none of theirs is about something else, an entry most of the time.
    expect(othersNamed("restore the gas from Tuesday", items)).toEqual([]);
    expect(othersNamed("restore the full tank", items)).toEqual([]);
  });

  it("asked for as an order, whichever way it is put", () => {
    expect(read("restore my fun limit")).toEqual(["restore", "limit Fun"]);
    expect(read("give me back my fun limit")).toEqual(["restore", "limit Fun"]);
    expect(read("can you get my phone plan back please")).toEqual(["restore", "plan New phone"]);
    expect(read("put the trip plan back")).toEqual(["restore", "plan Beach trip"]);
    // Gas is an entry and an allocation: both are shown to choose from.
    expect(read("restore gas")).toEqual(["restore", "allocation Gas", "+ entries"]);
    expect(read("restore the gas allocation")).toEqual(["restore", "allocation Gas"]);
  });

  it("the last one, whatever kind it is, and two when nothing says which went later", () => {
    // Yesterday: an entry with its time and a plan with only its day.
    expect(names(newestRemoved(items, null, 1))).toEqual(["plan Beach trip", "entry Food"]);
    expect(read("restore the last one")).toEqual(["restore", "plan Beach trip"]);
    expect(names(newestRemoved(items, new Set(["plan"]), 1))).toEqual(["plan Beach trip"]);
    expect(read("restore the last plan I removed")).toEqual(["restore", "plan Beach trip"]);
    expect(names(newestRemoved(items, null, 3))).toEqual(["plan Beach trip", "entry Food", "limit Fun"]);
    expect(names(newestRemoved(items, null, 40))).toHaveLength(items.length);
  });

  it("supposed, asked or held off: weighed, never restored", () => {
    expect(read("what happens if I restore the phone plan?")).toEqual(["weigh", "plan New phone"]);
    expect(read("should I bring back the fun limit?")).toEqual(["weigh", "limit Fun"]);
    for (const said of ["what if I restore it", "how do I restore a plan", "never bring that back", "kung ibalik ko"]) expect(wantsBack(said), said).toBe(false);
  });

  it("leaves everything else to the readers that have it", () => {
    for (const said of [
      "put the concert plan back", // skipped, not removed: the Planner opens it again
      "give Ana back 500",
      "restore #0004",
      "restore everything",
      "bring back the milk",
      "restore my food from last week",
      "I got 200 back from Ben",
      "plan a new phone for 15000",
    ]) {
      expect(read(said), said).toBeNull();
    }
    expect(read("restore my fun limit", [])).toBeNull();
  });
});

describe("said of the list just shown", () => {
  it("the one on it, or all of them", () => {
    for (const said of ["restore it", "yes, restore it", "bring it back please", "put that back", "ok ibalik mo", "Restore"]) expect(restoresShown(said), said).toBe("one");
    for (const said of ["restore them all", "bring them back", "yes restore all", "put both back", "restore all 3", "restore both of them"]) expect(restoresShown(said), said).toBe("all");
    for (const said of ["restore the gas", "restore everything", "put it on the planner", "yes", "what if I restore it", "restore it to 500"]) expect(restoresShown(said), said).toBeNull();
  });
});

describe("the words above the list", () => {
  const all = deletedRows([gasEntry, foodEntry], null);

  it("counts every kind, with money only for entries", () => {
    expect(binListWords(all, othersIn(items), items, null, null)).toBe(
      "2 entries (₱200.00 in all), 2 plans, 1 allocation and 1 limit are in the bin, by kind and the last one removed first. **Restore** puts one back as it was, and shows first what it changes.",
    );
    const plans = new Set(["plan"] as const);
    expect(binListWords([], othersAsked(items, plans, null), items, null, plans)).toBe("2 plans are in the bin, the last one removed first. **Restore** puts one back as it was, and shows first what it changes.");
  });

  it("reads as it always has when only entries are there", () => {
    const only = binItems({ ...state, plans: [], allocations: [], budgets: {} }, ctx);
    expect(binListWords(all, [], only, null, null)).toMatch(/^These 2 are in the bin/);
  });

  it("nothing of that kind, or nothing then, says what the bin holds instead", () => {
    const limits = new Set(["limit"] as const);
    const noLimits = binItems({ ...state, budgets: {} }, ctx);
    expect(binListWords([], [], noLimits, null, limits)).toBe("No limit is in the bin. The bin holds 2 entries, 2 plans and 1 allocation.");
    const july = deletedWindowIn("in July", asOf)!;
    expect(othersAsked(items, null, july)).toEqual([]);
    expect(binListWords([], [], items, july, null)).toMatch(/^Nothing in the bin was removed .*July.*The bin holds 2 entries, 2 plans, 1 allocation and 1 limit\. Ask for another day, or open the Bin\.$/);
    expect(binHolds([])).toBe("The bin is empty.");
  });

  it("only what went on the days asked for", () => {
    const that = deletedWindowIn("yesterday", asOf)!;
    expect(names(othersAsked(items, null, that))).toEqual(["plan Beach trip"]);
  });
});

describe("what it would do, before it is done", () => {
  it("one of them, with safe to spend before and after", () => {
    const words = ifRestoredWords(othersNamed("the gas allocation", items), state, ctx);
    expect(words).toMatch(/^If the Gas allocation is restored, safe to spend goes from ₱[\d,.]+ to ₱[\d,.]+\. Nothing is restored until you say so\.$/);
  });

  it("several, each and together", () => {
    const words = ifRestoredWords([...othersNamed("the gas allocation", items), ...othersNamed("fun limit", items)], state, ctx);
    expect(words.split("\n")).toHaveLength(3);
    expect(words).toContain("- If the Fun limit is restored, no balance moves and safe to spend stays as it is.");
    expect(words).toMatch(/All 2 together: safe to spend goes from .* Nothing is restored until you say so\.$/);
  });

  it("one that cannot come back says why", () => {
    const taken: BinState = { ...state, allocations: [gas, line({})] };
    const words = ifRestoredWords(othersNamed("the gas allocation", binItems(taken, ctx)), taken, ctx);
    expect(words).toMatch(/^The Gas allocation cannot come back as things are\. .*has an allocation for Gas already/);
  });

  it("weighed one by one for a review, and a mistake is called one", () => {
    const again: BinState = { ...state, plans: [...state.plans, planOf({})] };
    const verdicts = reviewOthers(binItems(again, ctx), again, ctx);
    expect(verdicts.map((v) => [v.item.title, v.mistake])).toEqual([
      ["Beach trip", false],
      ["New phone", true],
      ["Fun", false],
      ["Gas", false],
    ]);
    expect(verdicts[1]!.line).toContain("Restoring this makes two.");
    expect(reviewOthers([], state, ctx)).toEqual([]);
  });

  it("the assistant is told of all of it, and why each went", () => {
    const told = othersForModel(items);
    expect(told[0]).toBe("Also in the bin, restorable, holding no money while there: 2 plans, 1 allocation and 1 limit.");
    expect(told.join("\n")).toContain('removed Oct 21, 2026: plan "New phone" ₱1,000.00, Due Nov 15, 2026 · Fun · from Cash, because: Bought it second hand');
    expect(othersForModel(items, 1)[0]).toMatch(/The first 1:$/);
    expect(othersForModel(items.filter((i) => i.kind === "entry"))).toEqual([]);
  });
});

describe("a list kept in the chat, read later", () => {
  it("knows what each of its keys is", () => {
    expect(items.map((i) => binKindOf(i.key))).toEqual(items.map((i) => i.kind));
    expect(binKindOf("t45")).toBe("entry");
    expect(rowFactsOf(items.find((i) => i.kind === "limit")!)).toEqual({ key: "limit:2026:fun:2026-10-24T03:00:00.000Z", kind: "limit", title: "Fun", detail: "October 2026", amount: 50_000 });
  });

  it("still here, back, or gone", () => {
    const at = "2026-10-26T09:00:00.000Z";
    for (const i of items) expect(standingOf(i.key, items, state), i.key).toBe("here");
    const done = restoreItems(items.map((i) => i.key), state, ctx, at);
    expect(done.refused).toEqual([]);
    const after = binItems(done.after, ctx);
    for (const i of items) expect(standingOf(i.key, after, done.after), i.key).toBe("back");
    // Undone: in the bin again, every one of them.
    const undone = undoRestore(done, done.after, asOf, "2026-10-26T09:01:00.000Z");
    expect(undone.items).toHaveLength(items.length);
    expect(standingOf("plan:nowhere", items, state)).toBe("gone");
    expect(standingOf("entry:nowhere", items, state)).toBe("gone");
    expect(standingOf("limit:2026:food:2026-10-01T01:00:00.000Z", items, state)).toBe("gone");
  });
});

describe("the Bin opened at the part asked for", () => {
  it("by the kind named, and at the top of it when none is", () => {
    expect(readGoAsk("open my removed plans", asOf)).toMatchObject({ screen: "bin", bin: "planner" });
    expect(readGoAsk("go to the deleted limits", asOf)).toMatchObject({ screen: "bin", bin: "budget" });
    expect(readGoAsk("open the deleted entries", asOf)).toMatchObject({ screen: "bin", bin: "entries" });
    expect(readGoAsk("open the bin", asOf)).toEqual({ screen: "bin", label: "the Bin" });
    expect(readGoAsk("open the planner", asOf)).toMatchObject({ screen: "planner" });
  });
});

describe("a few words after a list of the bin", () => {
  const plans = { kinds: new Set(["plan"] as const), window: null };
  const then = (text: string, was: Parameters<typeof binFollowUp>[1] = plans): unknown => {
    const next = binFollowUp(text, was, asOf);
    return next && [[...(next.kinds ?? ["all"])].join("+"), next.window?.name ?? "any time"];
  };

  it("changes the period and keeps the kind, or the other way round", () => {
    expect(then("last month?")).toEqual(["plan", "last month"]);
    expect(then("what about yesterday")).toEqual(["plan", "yesterday"]);
    expect(then("and in september?")).toEqual(["plan", "in September 2026"]);
    const lastMonth = binFollowUp("last month", plans, asOf)!;
    expect(then("only the limits", lastMonth)).toEqual(["limit", "last month"]);
    expect(then("and the allocations?", lastMonth)).toEqual(["allocation", "last month"]);
    expect(then("entries this week", lastMonth)).toEqual(["entry", "this week"]);
  });

  it("everything lets go of both", () => {
    expect(then("all of it", { kinds: new Set(["limit"] as const), window: { from: "2026-09-01", to: "2026-09-30", name: "last month" } })).toEqual(["all", "any time"]);
    expect(then("show me everything")).toEqual(["all", "any time"]);
  });

  it("leaves a message that is about something else, or asks for something back", () => {
    for (const text of ["restore them all", "put the plans back", "food 150 cash", "my plans for next month", "how much did I spend last month", "what's my budget for food?", "add a plan", "thanks", "why", "is that all right?", "plan a trip for 5,000 this month"]) expect(then(text), text).toBeNull();
  });
});

describe("told to leave it", () => {
  it("is not a question about what it would do", () => {
    expect(read("don't restore the phone plan")).toEqual(["leave", "plan New phone"]);
    expect(read("do not bring back the gas allocation")).toEqual(["leave", "allocation Gas"]);
    // Asked, with "don't" in it: still answered with what it would do.
    expect(read("what happens if I don't restore the phone plan?")).toEqual(["weigh", "plan New phone"]);
    expect(read("what would happen if I restore the phone plan, don't restore it yet")).toEqual(["weigh", "plan New phone"]);
  });
});

describe("one thing looked for in the bin", () => {
  const look = (text: string) => lookedFor(text, asOf);
  const answer = (text: string, entries: readonly string[] = []): string => {
    const asked = look(text)!;
    return lookWords(lookedUp(asked, items, new Set(entries)), asked, items);
  };

  it("reads the thing, its kind and the day it went", () => {
    expect(look("is the salary entry in the bin?")?.phrase).toBe("salary");
    expect(look("did I delete the water bill yesterday?")).toMatchObject({ phrase: "water bill", window: { name: "yesterday" } });
    expect(look("so did I already remove my phone plan?")?.phrase).toBe("already phone");
    expect(look("was #0044 deleted?")?.phrase).toBe("#0044");
  });

  it("says yes with which and when, or no", () => {
    expect(answer("is my phone plan still in the bin?")).toBe("Yes. The plan New phone is in the bin, removed Oct 21, 2026.");
    expect(answer("did I remove the gas allocation?")).toMatch(/^Yes\. The Gas allocation is in the bin, removed /);
    expect(answer("did I delete the food yesterday?", [foodEntry.id])).toMatch(/^Yes\. #\d{4}, Food is in the bin, removed /);
    expect(answer("did I delete the food today?", [foodEntry.id])).toMatch(/^No\. Nothing in the bin matches that and was removed today\. The bin holds /);
    expect(answer("is the salary in the bin?")).toMatch(/^No\. Nothing in the bin matches that\. The bin holds /);
  });

  it("is not a list, an order, or a question that asks more than that", () => {
    for (const text of ["what is in the bin?", "is anything in the bin?", "did I delete anything today?", "delete the water bill", "did I delete the wrong one?", "is it safe to delete the salary entry?", "is it ok if I removed the phone plan?", "why did I remove the phone plan?", "when was the phone plan removed?", "did I remove debt from the total?", "is my budget ok?", "did I pay the water bill?", "restore the phone plan"]) expect(look(text), text).toBeNull();
  });
});

describe("gone by mistake", () => {
  const slip = (text: string) => goneByMistake(text, asOf);
  const answer = (text: string, entries: readonly string[] = []): string => {
    const said = slip(text)!;
    return lookWords(lookedUp(said, items, new Set(entries)), said, items);
  };

  it("reads what went, however the slip is told", () => {
    expect(slip("I deleted the salary by accident")).toMatchObject({ said: "mistake", phrase: "salary", kinds: null });
    expect(slip("oops, I didn't mean to delete the phone plan")).toMatchObject({ phrase: "phone", kinds: new Set(["plan"]) });
    expect(slip("I accidentally removed the gas allocation yesterday")).toMatchObject({ phrase: "gas", window: { name: "yesterday" } });
    expect(slip("the water bill was deleted by mistake, can you bring it back?")).toMatchObject({ phrase: "water bill" });
    expect(slip("I shouldn\u2019t have deleted the home internet")).toMatchObject({ phrase: "home internet" });
    expect(slip("hala nabura ko yung sahod, di ko sinasadya")).toMatchObject({ phrase: "sahod" });
  });

  it("\"that\" and \"it\" name nothing, and mean the last one removed", () => {
    for (const text of ["I didn't mean to delete that", "I removed it by mistake", "wait, I accidentally deleted this"]) expect(slip(text)?.phrase, text).toBe("");
  });

  it("answers with the one that went, and where it is", () => {
    expect(answer("I didn't mean to remove the phone plan")).toBe("The plan New phone is in the bin, removed Oct 21, 2026. **Restore** puts it back as it was, and shows first what it changes.");
    expect(answer("I deleted the food by accident", [foodEntry.id])).toMatch(/^#\d{4}, Food is in the bin, removed /);
    expect(answer("I deleted the salary by accident")).toMatch(/^Nothing in the bin matches that\. The bin holds /);
    // A plan and an entry went on Oct 25, and a plan keeps no time of day.
    expect(answer("I removed that by mistake")).toMatch(/^1 entry and 1 plan were removed last, on the same day, so any of them may be the one\./);
    expect(answer("I removed that plan by mistake")).toMatch(/^The plan Beach trip is in the bin, removed Oct 25, 2026\./);
  });

  it("is not a list, an order, money out of a wallet, or a question about it", () => {
    for (const text of ["I think I deleted a wrong entry", "I accidentally deleted an entry", "delete the salary", "I removed 500 from savings by mistake", "what does it do if I removed the gas allocation by mistake?", "I paid the water bill twice by mistake", "I spent 500 by accident", "I deleted the salary"]) expect(slip(text), text).toBeNull();
  });
});

describe("only the last ones removed", () => {
  it("how many are asked for", () => {
    for (const text of ["what's the last thing I removed?", "what did I delete last?", "which entry did I delete most recently", "my latest deleted plan"]) expect(newestWanted(text), text).toBe(1);
    expect(newestWanted("show the last 3 things I deleted")).toBe(3);
    for (const text of ["what did I delete last week?", "my recent deleted entries", "what did I remove?", "what plans did I remove last month?", "what did I delete in the last 3 days"]) expect(newestWanted(text), text).toBeNull();
  });

  it("and what is said of them", () => {
    expect(newestWords(newestRemoved(items, new Set(["plan"] as const), 1), 1, null, items)).toBe("The last one removed is the plan Beach trip, on Oct 25, 2026. **Restore** puts it back as it was, and shows first what it changes.");
    expect(newestWords(newestRemoved(items, null, 3), 3, null, items)).toMatch(/^The last 3 removed: [^.]*\. \*\*Restore\*\*/);
    const day = deletedWindowIn("in July", asOf)!;
    expect(newestWords(newestRemoved(removedIn(items, day), null, 1), 1, day, items)).toMatch(/^Nothing in the bin was removed in July 2026\. The bin holds /);
  });

  it("a plan keeps the day and no time, so both of that day are shown", () => {
    const phone = items.find((i) => i.kind === "plan" && i.title === "New phone")!;
    const sameDay = [phone, { ...items.find((i) => i.kind === "entry")!, removedAt: "2026-10-21T04:00:00.000Z" } as BinItem];
    expect(newestWords(newestRemoved(sameDay, null, 1), 1, null, sameDay)).toMatch(/^1 entry and 1 plan were removed last, on the same day \(Oct 21, 2026\), so any of them may be the last one\./);
    // An entry from earlier that day than another is surely not the last one, and is left out.
    const earlier = { ...sameDay[1]!, key: "entry:earlier", removedAt: "2026-10-21T01:00:00.000Z" } as BinItem;
    expect(newestRemoved([...sameDay, earlier], null, 1).map((i) => i.key)).not.toContain("entry:earlier");
    expect(newestRemoved([...sameDay, earlier], null, 2)).toHaveLength(3);
    // Restoring "the last one" keeps the entry too: it was dropped, and only the plan was offered.
    const ask = readBinAsk("restore the last one", sameDay, 1);
    expect(ask).toMatchObject({ kind: "restore" });
    expect(ask?.kind === "restore" ? ask.newest?.map((i) => i.kind).sort() : null).toEqual(["entry", "plan"]);
  });
});

describe("said to have gone on another day", () => {
  it("a month or a day by its name is when, and not what", () => {
    expect(lookedFor("are there any deleted entries from june?", asOf)).toBeNull();
    expect(lookedFor("is there anything in the bin from september?", asOf)).toBeNull();
    expect(lookedFor("did I delete the water bill for september?", asOf)).toMatchObject({ phrase: "water bill", window: { name: "in September 2026" } });
    expect(lookedFor("did I delete the food in may?", asOf)).toMatchObject({ phrase: "food" });
  });

  it("says so, with the day it did go", () => {
    const asked = lookedFor("did I remove the phone plan yesterday?", asOf)!;
    expect(lookedUp(asked, items, new Set())).toEqual([]);
    const there = lookedUp({ ...asked, window: null }, items, new Set());
    expect(lookWords(there, asked, items, true)).toBe("Not yesterday: the plan New phone is in the bin, removed Oct 21, 2026.");
  });
});

describe("asked whether any went", () => {
  it("is a list of that kind", () => {
    for (const text of ["did I remove any plans last month?", "have I deleted any entries", "did I just remove an allocation?"]) expect(asksForRemoved(text), text).toBe(true);
    for (const text of ["did I remove the phone plan?", "did I delete lunch?", "did I pay any bills?"]) expect(asksForRemoved(text), text).toBe(false);
  });

  it("\"oops\" before it names nothing", () => {
    expect(read("oops bring the phone plan back")).toEqual(["restore", "plan New phone"]);
    expect(read("wait, I want my gas allocation back")).toEqual(["restore", "allocation Gas"]);
  });
});

describe("how much the last one removed was", () => {
  it("is asked of the bin, never of an entry that says \"deleted\"", () => {
    for (const said of ["how much was the last thing I deleted", "how much is the last entry I removed", "what was the last thing I deleted"]) expect(asksForRemoved(said), said).toBe(true);
    for (const said of ["how much was my last food entry", "how much did I spend", "delete the last one"]) expect(asksForRemoved(said), said).toBe(false);
  });
});
