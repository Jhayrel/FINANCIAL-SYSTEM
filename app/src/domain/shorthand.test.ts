/** Sums written short, "10k" and "1.5m", read whole. Every figure is invented. */
import { describe, expect, it } from "vitest";

import { amountsWritten, chargedOnTheMove } from "./shorthand";
import { readEntry } from "./readEntry";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";

describe("an amount written short", () => {
  it("is the whole figure, with no fraction multiplied", () => {
    expect(amountsWritten("my expected is 10k")).toBe("my expected is 10000");
    expect(amountsWritten("can I afford an 80m house")).toBe("can I afford an 80000000 house");
    expect(amountsWritten("1.25k for food")).toBe("1250 for food");
    expect(amountsWritten("2.5 million in savings")).toBe("2500000 in savings");
    expect(amountsWritten("20 thousand pesos")).toBe("20000 pesos");
    expect(amountsWritten("₱3k and 4.5k")).toBe("₱3000 and 4500");
  });
  it("leaves a thing measured, and every plain figure, as written", () => {
    for (const t of ["a 4k monitor", "ran 5k this morning", "ran a 100m dash", "5 m of cable", "lunch 120", "#4157 was 26", "10,000.50 in Cash", "on dec 10"]) expect(amountsWritten(t), t).toBe(t);
  });
});

describe("money written out in words", () => {
  it("is the figure, before pesos or after what was paid", () => {
    expect(amountsWritten("I withdrew a thousand pesos and the bank charged me fifteen pesos")).toBe("I withdrew 1000 pesos and the bank charged me 15 pesos");
    expect(amountsWritten("bought breakfast for a hundred and twenty pesos, and I spent two hundred and fifty more")).toBe("bought breakfast for 120 pesos, and I spent 250 more");
    expect(amountsWritten("one hundred and eighty pesos and seventy-five centavos was interest")).toBe("180.75 pesos was interest");
    expect(amountsWritten("sent my sister two thousand five hundred")).toBe("sent my sister 2500");
    expect(amountsWritten("one million two hundred thousand pesos")).toBe("1200000 pesos");
    expect(amountsWritten("thirty-five pesos and five centavos")).toBe("35.05 pesos");
  });
  it("leaves counts, halves and ordinary words alone", () => {
    for (const t of ["walked ten thousand steps", "two hundred people came", "two and a half thousand pesos", "spent two hundred hours on it", "one of them was food", "a hundred times better", "the last one", "for a few pesos", "thousand island dressing 120"])
      expect(amountsWritten(t), t).toBe(t);
  });
});

describe("what the bank charged for moving money", () => {
  it("is that movement's fee, and only beside money moved", () => {
    expect(chargedOnTheMove("withdrew 1000 from Wallet A into cash, and the bank charged me 15 pesos for the withdrawal.")).toEqual({ figure: "15", clause: ", and the bank charged me 15 pesos for the withdrawal" });
    expect(chargedOnTheMove("transferred 500 to Wallet B, they charged 10 for it")?.figure).toBe("10");
    expect(chargedOnTheMove("the barber charged me 150")).toBeNull();
    expect(chargedOnTheMove("bought tires 2000 and the shop charged me 300 for labor")).toBeNull();
  });
  it("is on the card with the amount, and never in its description", () => {
    const got = readEntry("This morning I withdrew a thousand pesos from my Wallet A account into cash, and the bank charged me fifteen pesos for the withdrawal.", ROWS, LISTS, TODAY).draft;
    expect(got).toMatchObject({ fromWallet: "Wallet A", toWallet: "Cash", amount: 100_000, fee: 1_500 });
    expect(got.description).not.toMatch(/charged|fifteen|15|withdrawal/i);
  });
});
