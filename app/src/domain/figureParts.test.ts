import { describe, expect, it } from "vitest";
import { figureParts } from "./figureParts";

const whole = (text: string) => figureParts(text).filter((p) => p.whole).map((p) => p.text);

describe("a figure is never broken across two lines", () => {
  it("picks out a figure with its minus, and nothing else of the sentence", () => {
    expect(whole("This puts Wallet A at \u2212₱1,500.00. Save anyway?")).toEqual(["\u2212₱1,500.00"]);
    expect(whole("From -₱20 to \u2212₱3,000.50, then ₱10.00")).toEqual(["-₱20", "\u2212₱3,000.50"]);
  });

  it("leaves words and unsigned figures as one run", () => {
    expect(figureParts("Cash has ₱150.00 left")).toEqual([{ text: "Cash has ₱150.00 left", whole: false }]);
    expect(figureParts("")).toEqual([{ text: "", whole: false }]);
  });

  it("never changes the words: the parts read back as the sentence", () => {
    for (const text of ["\u2212₱1.00", "a \u2212₱1.00", "\u2212₱1.00\u2212₱2.00", "5\u2212₱3.00 and so on", "\u2212₱", "3-₱4,000.00,"]) {
      expect(figureParts(text).map((p) => p.text).join("")).toBe(text);
    }
  });
});
