/** Sums said in words, read before the entry (22 December 2026 sweep). Invented figures. */
import { describe, expect, it } from "vitest";

import { brokenDown, didNotHappen, partComesBack, withoutForeign, workedEntry } from "./entrySums";
import { splitEntries } from "./readEntry";

const comes = (s: string): string => workedEntry(s).text;

describe("workedEntry", () => {
  it("multiplies a count by its price", () => {
    expect(comes("3 x 45 rice meals cash")).toBe("135 rice meals cash");
    expect(comes("rice meals 45 x 3 cash")).toBe("rice meals 135 cash");
    expect(comes("bought 2 coffees at 85 each from cash")).toBe("bought coffees 170 from cash");
    expect(comes("3 shirts 199.50 each wallet b")).toBe("shirts 598.50 wallet b");
    expect(workedEntry("2 coffees at 85 each plus 10 tip from cash")).toEqual({
      text: "coffees 180 from cash",
      notes: ["₱180.00: 2 at ₱85.00, plus ₱10.00 tip."],
    });
  });

  it("takes a discount off, in per cent or pesos", () => {
    expect(comes("bought shoes 1500 with 20% discount from Wallet B")).toBe("bought shoes 1200 from Wallet B");
    expect(comes("bought shoes 1.5k 20% off")).toBe("bought shoes 1200");
    expect(comes("bought bag 800 less 50 voucher cash")).toBe("bought bag 750 cash");
    expect(workedEntry("bought shoes 1500 with 20% discount").notes[0]).toContain("already the lower price");
  });

  it("takes the change off what was handed over", () => {
    expect(comes("paid 500 for food and got 120 change, cash")).toBe("paid 380 for food, cash");
    expect(comes("bought rice 1000, sukli 240")).toBe("bought rice 760");
  });

  it("keeps their own share of a split", () => {
    const r = workedEntry("split a 900 dinner with two friends, my share is 300, paid from Wallet B");
    expect(r.text).toBe("paid 300 dinner with two friends, paid from Wallet B");
    expect(r.notes[0]).toContain("₱600.00");
  });

  it("leaves everything else exactly as written", () => {
    for (const s of [
      "food 150 cash", "gym 70 per session 2x a week", "revenue 14 pesos change of the electric bill payment",
      "transfer 1000 to cash plus 15 fee", "lunch 120 and dinner 180", "paid 50% of 900 for the trip",
      "microsoft 365 299", "bought food 100 on 3/4", "change my food budget to 500", "sent 500 to mom and 100 fee",
      "my share of the rent is 2000",
    ]) expect(comes(s)).toBe(s);
  });
});

describe("other currencies", () => {
  it("never reads dollars as pesos", () => {
    expect(withoutForeign("bought $20 game")).toEqual({ text: "bought game", said: "$20" });
    expect(withoutForeign("game 20 usd, 1160 pesos from wallet b").text).toContain("1160 pesos");
    expect(withoutForeign("food 150 cash").said).toBe("");
  });
});

describe("part of it comes back", () => {
  it("halves the payment into theirs and mine", () => {
    expect(partComesBack("I paid 1200 for dinner, Ana will pay me back half")).toEqual({
      mine: "I paid 600 for dinner", theirs: "I paid 600 for dinner, Ana will pay me back", back: 60_000, kept: 60_000,
    });
    expect(partComesBack("paid 900 for tickets and Ben will pay me 300 back")).toMatchObject({ back: 30_000, kept: 60_000 });
  });
  it("is nothing when all of it comes back, or none", () => {
    expect(partComesBack("I paid 1200 for dinner, Ana will pay me back")).toBeNull();
    expect(partComesBack("I paid 1200 for dinner")).toBeNull();
  });
});

describe("said not to have happened", () => {
  it("is not an entry", () => {
    expect(didNotHappen("I did not buy food 100")).toBe(true);
    expect(didNotHappen("I almost bought a bag for 800")).toBe(true);
    expect(didNotHappen("I didn't pay 500")).toBe(true);
  });
  it("is one when something else did, or it was only not written down", () => {
    expect(didNotHappen("I didn't buy food, I bought drinks 50")).toBe(false);
    expect(didNotHappen("I did not record lunch 100")).toBe(false);
    expect(didNotHappen("bought food 100")).toBe(false);
  });
});

describe("half, twice and a letter for a zero", () => {
  it("works them out and says so", () => {
    expect(comes("Ana paid me back half of the 200")).toBe("Ana paid me back 100");
    expect(comes("jeep 13 pesos twice cash")).toBe("jeep 26 cash");
    expect(comes("snack 20 three times cash")).toBe("snack 60 cash");
    expect(workedEntry("food 12o cash")).toEqual({ text: "food 120 cash", notes: ['Read "12o" with a zero for the letter o. Check the amount.'] });
  });
  it("leaves a rate alone", () => {
    expect(comes("gym 70 twice a week")).toBe("gym 70 twice a week");
    expect(comes("vitamins 500 three times a month")).toBe("vitamins 500 three times a month");
  });
});

describe("lists and totals", () => {
  it("adds up, multiplies after, and puts a rate on top", () => {
    expect(comes("fare 13 + 13 + 25 cash")).toBe("fare 51 cash");
    expect(comes("send 1000 + 15 fee to wallet b")).toBe("send 1000 + 15 fee to wallet b");
    expect(comes("food 100 cash x3 days")).toBe("food 300 cash days");
    expect(comes("bill 450 plus 10% service charge cash")).toBe("bill 495 cash");
    expect(comes("electricity bill was 950 but I paid 1000 cash")).toBe("paid 1000 electricity bill cash");
  });
  it("reads a total with its list as the list, the rest worked out", () => {
    expect(brokenDown("spent 1000 today: 300 food, 200 transport, rest gas")).toEqual(["spent 300 food today", "spent 200 transport today", "spent 500 gas today"]);
    expect(brokenDown("spent 500 cash: 300 food and 200 gas")).toEqual(["spent 300 food cash", "spent 200 gas cash"]);
    expect(brokenDown("spent 1000 today: 300 food, 200 gas")).toBeNull();
    expect(brokenDown("spent 1000: food")).toBeNull();
  });
  it("never drops a small figure from a list", () => {
    expect(splitEntries("food 100, 50 and 25 cash")).toEqual(["food 100", "food 50", "food 25 cash"]);
  });
});
