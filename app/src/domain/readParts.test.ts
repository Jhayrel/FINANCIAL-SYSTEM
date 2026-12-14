/**
 * The parts of one message, read together (`readParts`). "50 load and 100
 * food cash" made one Food card for the first figure, because "50 load" read
 * as nothing on its own and the whole sentence was read instead
 * (14 December 2026).
 */
import { describe, expect, it } from "vitest";

import { REFERENCE, TODAY } from "./eval/corpus";
import { readParts, splitEntries } from "./readEntry";

const parts = (s: string) => readParts(splitEntries(s), [], REFERENCE, TODAY);

describe("the parts of one message", () => {
  it("offers a part with its own figure beside a spend, its word kept and the kind left to pick", () => {
    for (const said of ["50 load and 100 lunch cash", "load 50, lunch 100 cash"]) {
      const [first, second] = parts(said);
      expect(first?.worthOffering, said).toBe(true);
      expect(first?.draft, said).toMatchObject({ flow: "Spending", item: "", amount: 5_000, description: "load" });
      expect(first?.because.at(-1), said).toContain('"load" is not one of your kinds');
      expect(second?.draft, said).toMatchObject({ flow: "Spending", item: "Food", amount: 10_000, fromWallet: "Cash" });
    }
  });

  it("keeps the wallet a part names out of its description", () => {
    const [, second] = parts("lunch 100 cash and widget 30 gcash");
    expect(second?.draft).toMatchObject({ flow: "Spending", amount: 3_000, fromWallet: "Gcash", description: "widget" });
  });

  it("never turns a question or a plan beside a spend into a row", () => {
    for (const said of ["100 lunch and what is 50", "lunch 100 and budget 500"]) {
      const [, second] = parts(said);
      expect(second?.worthOffering, said).toBe(false);
    }
  });

  it("leaves a figure alone when nothing else in the message is spending", () => {
    expect(parts("widget 50")[0]?.worthOffering).toBe(false);
  });
});
