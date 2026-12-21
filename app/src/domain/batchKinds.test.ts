import { describe, expect, it } from "vitest";
import { kindsByLine } from "./batchKinds";
import { partsTheModelMissed } from "./entryTotals";

const card = (flow: string, item: string) => ({ draft: { flow, item, category: flow === "Spending" ? "Spending" : flow }, adjustments: [] as string[] });

describe("kindsByLine", () => {
  const own = ["Food", "Load", "Travel", "Food"];
  const read = (_c: unknown, i: number) => ({ flow: "Spending", item: own[i] ?? "", category: "Spending" });

  it("puts each line's own kind back when the model filed the whole list under one", () => {
    const cards = [card("Spending", "Online Buy"), card("Spending", "Online Buy"), card("Spending", "Online Buy"), card("Spending", "Online Buy")];
    const out = kindsByLine(cards, read);
    expect(out.map((c) => c.draft.item)).toEqual(["Food", "Load", "Travel", "Food"]);
    expect(out[0]!.adjustments.join(" ")).toContain("filed every line of your list as Online Buy");
  });

  it("leaves a list alone when the model gave the lines different kinds", () => {
    const cards = [card("Spending", "Food"), card("Spending", "Snacks"), card("Spending", "Travel")];
    expect(kindsByLine(cards, read).map((c) => c.draft.item)).toEqual(["Food", "Snacks", "Travel"]);
  });

  it("leaves two cards alone: too short to call it a pattern", () => {
    const cards = [card("Spending", "Food"), card("Spending", "Food")];
    expect(kindsByLine(cards, () => ({ flow: "Spending", item: "Travel", category: "Spending" })).map((c) => c.draft.item)).toEqual(["Food", "Food"]);
  });

  it("never touches a transfer or income card, and keeps a card the device could not read", () => {
    const cards = [card("Spending", "Food"), card("Transfer", ""), card("Spending", "Food"), card("Spending", "Food")];
    const out = kindsByLine(cards, (_c, i) => (i === 3 ? null : { flow: "Spending", item: "Travel", category: "Spending" }));
    expect(out.map((c) => c.draft.item)).toEqual(["Travel", "", "Travel", "Food"]);
  });

  it("files a bill line under Bills", () => {
    const cards = [card("Spending", "Food"), card("Spending", "Food"), card("Spending", "Food")];
    const out = kindsByLine(cards, (_c, i) => (i === 1 ? { flow: "Spending", item: "Water bill", category: "Bills" } : null));
    expect(out[1]!.draft).toMatchObject({ item: "Water bill", category: "Bills" });
  });
});

describe("partsTheModelMissed and fees", () => {
  it("does not offer a fee already on a card as an entry of its own", () => {
    const parts = [{ amount: 50_000, fee: 0 }, { amount: 1_500, fee: 0 }];
    const cards = [{ amount: 50_000, fee: 1_500 }];
    expect(partsTheModelMissed(parts, cards)).toEqual([]);
  });

  it("still offers a part the model really left out", () => {
    const parts = [{ amount: 50_000, fee: 0 }, { amount: 1_500, fee: 0 }, { amount: 9_000, fee: 0 }];
    const cards = [{ amount: 50_000, fee: 1_500 }];
    expect(partsTheModelMissed(parts, cards)).toEqual([2]);
  });
});
