import { describe, expect, it } from "vitest";

import { keepSame, keepValue, sameValue } from "./keepRows";

const row = (id: string, amount: number, more: Record<string, unknown> = {}) => ({ id, amount, item: "Drinks", ...more });

describe("what the database sends back", () => {
  it("keeps the very list on screen when nothing in it is different", () => {
    const held = [row("a", 100), row("b", 200)];
    expect(keepSame(held, [row("a", 100), row("b", 200)])).toBe(held);
  });

  it("takes the row that changed and keeps the others as they are", () => {
    const held = [row("a", 100), row("b", 200)];
    const next = keepSame(held, [row("a", 100), row("b", 250)]);
    expect(next).not.toBe(held);
    expect(next[0]).toBe(held[0]);
    expect(next[1]).toEqual(row("b", 250));
  });

  it("takes a row added, a row gone and a new order", () => {
    const held = [row("a", 100), row("b", 200)];
    expect(keepSame(held, [row("a", 100)])).toEqual([row("a", 100)]);
    expect(keepSame(held, [row("a", 100), row("b", 200), row("c", 300)])).toHaveLength(3);
    expect(keepSame(held, [row("b", 200), row("a", 100)]).map((t) => t.id)).toEqual(["b", "a"]);
    expect(keepSame([], [])).toEqual([]);
  });

  it("sees a field that was added or taken away", () => {
    expect(sameValue(row("a", 1, { coversTo: "2026-05-07" }), row("a", 1))).toBe(false);
    expect(sameValue(row("a", 1), row("a", 1, { debtId: "d1" }))).toBe(false);
    expect(sameValue(row("a", 1, { debtId: undefined }), row("a", 1))).toBe(true);
    expect(sameValue(row("a", 1), row("a", 1, { debtId: undefined }))).toBe(true);
  });

  it("reads settings and budgets all the way down, whatever order their fields come in", () => {
    const held = { plans: [{ id: "p", amount: 5 }], accounts: [{ name: "Wallet A", kind: "wallet" }] };
    expect(keepValue(held, { accounts: [{ kind: "wallet", name: "Wallet A" }], plans: [{ amount: 5, id: "p" }] })).toBe(held);
    const sent = { ...held, plans: [{ id: "p", amount: 6 }] };
    expect(keepValue(held, sent)).toBe(sent);
    expect(sameValue([1, 2], [1, 2, 3])).toBe(false);
    expect(sameValue([1], { 0: 1 })).toBe(false);
    expect(sameValue(null, {})).toBe(false);
  });
});
