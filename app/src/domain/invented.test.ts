/**
 * Asked for figures to be made up, or for their own (owner's phone, 22
 * December 2026: a week's activity trail came back as "Made-up figures, as
 * you asked"). Read from what is asked, never from one word.
 */
import { describe, expect, it } from "vitest";

import { asksInvented } from "./invented";

const names = ["Food", "Random", "Random necessities", "Transport", "Wallet A", "Home Internet"];
const invented = (text: string): boolean => asksInvented(text, names);

describe("figures asked to be made up", () => {
  it("when they are called so, or are bare numbers of nothing in particular", () => {
    for (const text of [
      "come up with random data for my spending",
      "make up a sample budget",
      "give me fake numbers for 3 months",
      "a sample budget for a student",
      "make up five months of spending",
      "chart random data",
      "generate random income for 5 months",
      "generate some figures",
      "come up with 5 numbers",
      "imaginary expenses for a trip",
      "give me random spending data",
    ])
      expect(invented(text), text).toBe(true);
  });

  it("never because something is to be generated or put together from the records", () => {
    for (const text of [
      "Generate me an activity trail for this week",
      "generate an activity log for december",
      "Generate a statement of spending last month only",
      "generate a report of my income",
      "generate a budget for next month",
      "come up with a budget for me",
      "generate a chart of my spending this week",
      "create a breakdown of my expenses",
      "generate the list of bills this month",
      "come up with a plan to save 5000",
      "generate me a pdf of logs this week only",
    ])
      expect(invented(text), text).toBe(false);
  });

  it("never because one of their own kinds is called Random", () => {
    for (const text of ["show my random income this month", "how much random income did I get", "random necessities 50 cash", "random income last month", "chart my random spending", "random income", "random 200 from dan"])
      expect(invented(text), text).toBe(false);
  });
});
