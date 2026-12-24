/** A sum a month held to what their months leave over. June and July of the small ledger kept 7,345.50 a month. */
import { describe, expect, it } from "vitest";
import { giveWords, readGiveAsk, readSavingIf, savingIfWords } from "./monthlyRoom";
import { formatMoney } from "./money";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const input = (rows: readonly Transaction[] = ROWS) => ({ rows, savings: LISTS.savings, wallets: LISTS.wallets, asOf: TODAY });
const save = (text: string, rows?: readonly Transaction[]): string => savingIfWords(readSavingIf(text)!, input(rows), formatMoney);
const give = (text: string, rows?: readonly Transaction[]): string => giveWords(readGiveAsk(text)!, input(rows), formatMoney);
const saved = (amount: number, over: Partial<Transaction> = {}): Transaction => ({ ...ROWS[1]!, id: `t${amount}`, type: "Transfer", category: "Transfer", item: "", fromWallet: "Wallet B", toWallet: "Savings Bank", amount, total: amount, date: "2026-07-20", ...over });
const spent = (item: string, amount: number, description = ""): Transaction => ({ ...ROWS[1]!, id: `x${item}${amount}`, item, amount, total: amount, description, date: "2026-07-21" });

describe("whether a sum is good to save", () => {
  it("is read with the time it is for", () => {
    expect(readSavingIf("is saving 30000 this year good")).toEqual({ amount: 3_000_000, per: "year", thisYear: true, assumed: false });
    expect(readSavingIf("Is 2000 a month good to save?")).toEqual({ amount: 200_000, per: "month", thisYear: false, assumed: false });
    expect(readSavingIf("is saving 5k a month realistic")).toMatchObject({ amount: 500_000, per: "month" });
    expect(readSavingIf("is 500 enough to save")).toMatchObject({ amount: 50_000, per: "month", assumed: true });
  });
  it("is left alone when no verdict is asked", () => {
    for (const text of ["save 30000 this year", "i want to save 30000 this year", "how long to save 30000", "is 500 too much for lunch", "is saving money good", "saved 500 this month"]) expect(readSavingIf(text), text).toBeNull();
  });

  it("is held to what the months keep", () => {
    expect(save("is 2000 a month good to save")).toBe(
      "**Yes, and your months can carry it.** That is 22.2% of the ₱9,000.00 that usually comes in a month. Your last two full months (June to July 2026) kept ₱7,345.50 a month: ₱9,000.00 came in and ₱1,654.50 went out. ₱5,345.50 a month would still be left over.",
    );
    expect(save("is saving 8000 a month realistic")).toMatch(/^\*\*It is more than your months leave now\.\*\* .* It takes ₱654\.50 a month less spending, or that much more coming in\.$/);
  });
  it("counts what is in savings this year already", () => {
    expect(save("is saving 30000 this year good")).toContain("Nothing has gone into savings in 2026 yet: ₱6,000.00 a month until December.");
    expect(save("is saving 30000 this year good", [...ROWS, saved(400_000)])).toContain("₱4,000.00 is in savings from 2026 so far, so ₱26,000.00 is still to go: ₱5,200.00 a month until December.");
    expect(save("is saving 30000 this year good", [...ROWS, saved(3_100_000)])).toMatch(/^\*\*Yes, and it is there already\.\*\* ₱31,000\.00 went into savings in 2026 so far, ₱1,000\.00 more than that\./);
    // Taken back out again, it is not there.
    expect(save("is saving 30000 this year good", [...ROWS, saved(400_000), saved(400_000, { id: "back", fromWallet: "Savings Bank", toWallet: "Cash" })])).toContain("Nothing has gone into savings in 2026 yet");
  });
  it("says so when more goes out than comes in", () => {
    expect(save("is 2000 a month good to save", [...ROWS, spent("Repairs", 2_000_000)])).toMatch(/^\*\*Good to aim for, but your months do not leave it yet\.\*\* .* spent ₱2,654\.50 a month more than came in/);
  });
});

describe("how much to give someone", () => {
  it("is read of a person, never of an account, a sum or a thing", () => {
    expect(readGiveAsk("how much should i give my sister every month?")).toMatchObject({ who: "your sister", monthly: true });
    expect(readGiveAsk("How much can I send Ana")).toMatchObject({ who: "Ana", words: ["ana"] });
    expect(readGiveAsk("magkano dapat ibigay ko kay mama buwan-buwan")).toMatchObject({ who: "your mama" });
    expect(readGiveAsk("how much should i give to church")).toMatchObject({ who: "church" });
    for (const text of ["how much should i send to wallet b", "how much should i give up", "should i give my sister 500", "how much did i give my sister", "how much should i save every month", "how much can i send to savings"]) expect(readGiveAsk(text, LISTS.wallets), text).toBeNull();
  });
  it("is what the months leave, with what is given already", () => {
    const words = give("how much should i give my sister every month?");
    expect(words).toMatch(/^\*\*Up to about ₱7,300\.00 a month fits\*\* without taking from anything else\. Your last two full months \(June to July 2026\) kept ₱7,345\.50 a month/);
    expect(words).toMatch(/How much is right for your sister is yours to say; this is what the money allows\.$/);
    expect(words).not.toContain("already come to");
    expect(give("how much should i give my sister every month?", [...ROWS, spent("Food", 40_000, "groceries for ate")])).toContain("Entries that name your sister already come to about ₱200.00 a month in them");
  });
  it("offers nothing where nothing is left", () => {
    expect(give("how much can i give ana", [...ROWS, spent("Repairs", 2_000_000)])).toMatch(/^\*\*Your months leave nothing over for it yet\.\*\* .* Whatever you give has to come out of other spending, or out of savings\./);
    expect(give("how much can i give ana", [])).toMatch(/^\*\*There is no full month with income to go by yet\*\*/);
  });
});
