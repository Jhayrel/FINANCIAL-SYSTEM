import { describe, expect, it } from "vitest";
import { readParts, splitEntries } from "./readEntry";
import { checkDraft, draftToTransactions } from "./entry";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const read = (said: string): string[] =>
  readParts(splitEntries(said, LISTS), ROWS, LISTS, TODAY).map(({ draft: d }) => `${d.flow} ${(d.amount ?? 0) / 100}${d.fee ? ` fee ${d.fee / 100}` : ""} ${d.fromWallet || "?"} > ${d.toWallet || (d.flow === "Spending" ? d.item || "?" : "someone else")}`);

/* "It" has no figure of its own, so the second thing done was lost (24 December 2026). */
describe("money that came in and went straight out again", () => {
  it("is two entries, the second for what the first brought in, out of where it landed", () => {
    expect(read("withdrew 1000 from Wallet A and spent it all on food")).toEqual(["Transfer 1000 Wallet A > Cash", "Spending 1000 Cash > Food"]);
    expect(read("withdrew 1000 from Wallet A with 15 fee, then I spent it on food")).toEqual(["Transfer 1000 fee 15 Wallet A > Cash", "Spending 1000 Cash > Food"]);
    expect(read("sent 500 from Wallet A to Wallet B and spent it on transport")).toEqual(["Transfer 500 Wallet A > Wallet B", "Spending 500 Wallet B > Transport"]);
    expect(read("withdrew 1000 from Wallet A. I spent half of it on food")).toEqual(["Transfer 1000 Wallet A > Cash", "Spending 500 Cash > Food"]);
    expect(read("received 2000 salary in Wallet B then moved it to Wallet A").slice(1)).toEqual(["Transfer 2000 Wallet B > Wallet A"]);
    expect(read("withdrew 300 from Wallet A and gave it to my mom").slice(1)).toEqual(["Transfer 300 Cash > someone else"]);
  });

  it("keeps what comes after it", () => {
    expect(read("withdrew 1000 from Wallet A and spent it on food and then paid 50 for transport cash").slice(1)).toEqual(["Spending 1000 Cash > Food", "Spending 50 Cash > Transport"]);
  });

  it("leaves a sentence alone when somebody else spent it, it left, or the figures are said", () => {
    for (const t of ["sent 500 to Ana and she used it for food", "sent 500 from Wallet A to Ana and used it for food", "withdrew 1000 from Wallet A and spent it on food 300 and transport 200", "bought food 120 and used it for lunch", "received 500 from Ana and gave it back to her"])
      expect(splitEntries(t, LISTS).join(" | "), t).not.toMatch(/and then|spent 500|spent 1000/);
  });
});

/* The second card said Cash would go below zero, without what the first puts there. */
describe("a card's balance, with the cards waiting above it", () => {
  const cards = readParts(splitEntries("withdrew 90000 from Wallet A and spent it all on food", LISTS), ROWS, LISTS, TODAY).map((r) => r.draft);
  /** A ledger with nothing in Cash yet. */
  const noCash = ROWS.filter((t) => t.fromWallet !== "Cash" && t.toWallet !== "Cash");
  const short = (above: ReturnType<typeof draftToTransactions>): string[] =>
    checkDraft(cards[1]!, noCash, LISTS, DEBTS, TODAY, above).warnings.map((w) => w.message).filter((m) => /puts Cash at|would put Cash at/.test(m));

  it("counts them, and never in anything else", () => {
    expect(cards).toHaveLength(2);
    expect(short([])).toHaveLength(1);
    expect(short(draftToTransactions(cards[0]!, 0, "above-0"))).toEqual([]);
  });

  it("says so when it is still short", () => {
    const small = draftToTransactions({ ...cards[0]!, amount: 100 }, 0, "above-0");
    const said = checkDraft({ ...cards[1]!, amount: 200_000 }, noCash, LISTS, DEBTS, TODAY, small).warnings.map((w) => w.message);
    expect(said.join(" ")).toMatch(/With the cards above it, this puts Cash at .?.1,999\.00|would put Cash at .?.1,999\.00/);
  });
});
