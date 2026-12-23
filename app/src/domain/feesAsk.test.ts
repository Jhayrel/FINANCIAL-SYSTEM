import { describe, expect, it } from "vitest";

import { DEBTS, LISTS, ROWS } from "./customLedger.testkit";
import { customContext, customReader } from "./customStatement";
import { feesAnswer, feesSpan, readFeesAsk } from "./feesAsk";

/** "How much did I pay in transaction fees this year" gave everything spent in it (23 December 2026 sweep). */

const TODAY = "2026-08-29";
const lists = { transactions: ROWS, reference: LISTS, debts: DEBTS };
const ask = (q: string) => readFeesAsk(q, lists, TODAY);

describe("fees, interest, charges and withdrawals asked for", () => {
  it("are read as what they are, with their days", () => {
    expect(ask("how much did I pay in transaction fees this year")).toMatchObject({ pick: { what: ["fees"] }, from: "2026-01-01", to: TODAY });
    expect(ask("interest earned this year")).toMatchObject({ pick: { what: ["interest-in"] } });
    expect(ask("charges on my debts")).toMatchObject({ pick: { what: ["charges"] }, name: "" });
    expect(ask("how many times did I withdraw this year")).toMatchObject({ pick: { what: ["withdrawals"] }, times: true });
    expect(ask("fees in the last 30 days")).not.toBeNull();
  });

  it("are not a thing to do, to add, to suppose, or a rate", () => {
    for (const q of ["add a 15 fee", "transfer fee 15", "pay the interest", "withdraw 500", "interest if I put 1 million", "how much interest will I earn next year", "what is interest", "paid 45 interest on maya credit", "why are my fees so high", "fees statement as pdf", "how much did I spend on food"])
      expect(ask(q), q).toBeNull();
  });

  it("come to exactly what the statement of them comes to", () => {
    for (const [q, key] of [["total fees this year", "fees"], ["interest earned this year", "interest-in"], ["charges on my debts", "charges"]] as const) {
      const a = ask(q)!;
      const read = customReader({ what: [key], accounts: [], debts: [] }, customContext(LISTS, DEBTS));
      const total = ROWS.filter((t) => t.date >= a.from && t.date <= a.to).reduce((v, t) => v + Math.max(read(t)?.in ?? 0, read(t)?.out ?? 0), 0);
      expect(feesAnswer(a, lists).total, q).toBe(total);
    }
  });

  it("say when there is none, and open the statement on their months", () => {
    const a = ask("how much did I pay in fees in january 2020");
    expect(a && feesAnswer(a, lists).words).toBe("**Nothing in transaction fees in January 2020.**");
    expect(feesSpan(ask("total fees last month")!)).toEqual({ year: 2026, from: 7, toYear: 2026, to: 7 });
  });
});
