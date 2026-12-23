import { describe, expect, it } from "vitest";

import { asksOfPicture, pictureInWords, readSeen, seenLine, seenWorked } from "./pictureAsk";

/** A screenshot sent with "why is december 18 red" became an entry card (owner, 23 December 2026). */

describe("whether a picture was sent to be answered or to be filed", () => {
  it("answers a question about it", () => {
    for (const t of [
      "look at the image why the december 18 is red",
      "what is this?",
      "is this right?",
      "can i afford this?",
      "explain this chart",
      "how much is this in total",
      "why is my balance lower than this",
      "should I pay this now or next month",
      "ano ito?",
      "what does this letter say",
    ]) {
      expect(asksOfPicture(t), t).toBe(true);
    }
  });

  it("files it when told to, when it is an entry, or when nothing is asked", () => {
    for (const t of ["", "add this", "log these please", "lunch, cash", "can you add this?", "did I record this already?", "is this in my ledger already?", "paid 300 for this with cash, what category?", "read it", "from gcash", "my receipts today", "//why is this red"]) {
      expect(asksOfPicture(t), t).toBe(false);
    }
  });
});

describe("what a picture shows", () => {
  it("keeps the reply to its shape", () => {
    expect(readSeen({ kind: "Product", shows: " A bike  helmet. ", item: "Bike helmet", price: "₱1,499.00" })).toEqual({ kind: "product", shows: "A bike helmet.", item: "Bike helmet", price: 149_900 });
    expect(readSeen({ kind: "poster", shows: "A notice.", item: "", price: "" })).toMatchObject({ kind: "other", price: null });
    expect(readSeen({ kind: "app", shows: "" })).toBeNull();
    expect(readSeen("nothing")).toBeNull();
  });

  it("puts the ledger over a figure read off the app's own screen", () => {
    const seen = readSeen({ kind: "app", shows: "The Insights calendar for August 2026." })!;
    expect(seenWorked(seen)).toContain("the data is right");
    expect(seenLine(seen)).toBe("A screenshot of this app. The Insights calendar for August 2026.");
  });

  it("turns can I afford this into the thing and its price", () => {
    const seen = readSeen({ kind: "product", shows: "A helmet for sale.", item: "Bike helmet", price: "1,499" })!;
    expect(pictureInWords("can i afford this next month?", seen)).toBe("can i afford Bike helmet worth ₱1,499.00 next month?");
    expect(pictureInWords("should I buy it", seen)).toBe("should I buy Bike helmet worth ₱1,499.00");
    expect(pictureInWords("what is this?", seen)).toBeNull();
    expect(pictureInWords("can i afford this", { ...seen, price: null })).toBeNull();
  });
});
