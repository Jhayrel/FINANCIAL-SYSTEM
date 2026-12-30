/** One bill shared with others, in the ways it is typed. Every name and figure is invented. */
import { describe, expect, it } from "vitest";
import { billShared } from "./splitBill";

const read = (said: string) => {
  const b = billShared(said);
  return b ? [b.kept / 100, b.shares.map((s) => [s.who, s.back / 100]), b.mine] : null;
};

describe("a bill the owner paid that is partly other people's", () => {
  it.each([
    ["split 600 dinner with ana and ben, i paid cash", [200, [["ana", 200], ["ben", 200]], "paid 200 dinner cash"]],
    ["i paid 600 for dinner, split with ana and ben", [200, [["ana", 200], ["ben", 200]], "paid 200 for dinner"]],
    ["paid 500 for pizza wallet a, split with dan", [250, [["dan", 250]], "paid 250 for pizza wallet a"]],
    ["dinner 600 hati kami ni ana, ako nagbayad wallet a", [300, [["ana", 300]], "paid dinner 300 wallet a"]],
    ["i paid 1000 for the resort split 4 ways with ana, ben and carl", [250, [["ana", 250], ["ben", 250], ["carl", 250]], "paid 250 for the resort"]],
    ["i paid 120 for lunch but 60 of it is dan's he will pay me later", [60, [["dan", 60]], "i paid 60 for lunch"]],
    ["paid 900 for tickets with wallet a, 300 of it is ana's and 200 is ben's", [400, [["ana", 300], ["ben", 200]], "paid 400 for tickets with wallet a"]],
    ["i paid 600 for dinner, ana and ben owe me 200 each", [200, [["ana", 200], ["ben", 200]], "i paid 200 for dinner"]],
  ])("%s", (said, want) => expect(read(said)).toEqual(want));

  it("keeps the centavos an equal split leaves over with the owner", () => {
    expect(read("i paid 100 for lunch, split with ana and ben")?.slice(0, 2)).toEqual([33.34, [["ana", 33.33], ["ben", 33.33]]]);
  });

  it("is nothing else", () => {
    for (const said of ["split lunch 300 with ana", "split 600 dinner with ana, each paid their own", "split 600 dinner with ana, ana paid", "i paid 600 for dinner with ana", "paid 120 for lunch", "i paid 300 for food and 60 is for gas", "50 of it is for food", "split 600 dinner with 3 friends, i paid"]) expect([said, read(said)]).toEqual([said, null]);
  });
});
