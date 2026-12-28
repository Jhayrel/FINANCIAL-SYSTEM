/** What is due in the days asked about, the next one, and what was missed (28 December 2026). Invented figures. */
import { describe, expect, it } from "vitest";

import { dueAnswer, missedAnswer, readDueAsk, type DueFacts, type DueLine } from "./dueAsk";

const DAY = "2026-12-28";
const NAMES = ["Netflix", "Water", "Pay Later"];
const read = (said: string) => readDueAsk(said, DAY, NAMES);

describe("asking what is due", () => {
  it.each([
    ["what's due tomorrow", "2026-12-29", "2026-12-29", null],
    ["what's due this week", DAY, "2027-01-03", null],
    ["what do i need to pay before new year", DAY, "2026-12-31", null],
    ["how much are my bills in january", "2027-01-01", "2027-01-31", "bills"],
    ["what bills are coming up in january", "2027-01-01", "2027-01-31", "bills"],
    ["what are my plans next month", "2027-01-01", "2027-01-31", "plans"],
    ["may bayad ba ako bukas", "2026-12-29", "2026-12-29", null],
    ["what do i have to pay by the end of the month", DAY, "2026-12-31", null],
  ])("%s", (said, from, to, only) => expect(read(said)).toMatchObject({ kind: "between", from, to, only }));
  it("the next one, of any kind or of one", () => {
    expect(read("when is my next bill due")).toEqual({ kind: "next", only: "bills" });
    expect(read("when is my next debt payment")).toEqual({ kind: "next", only: "debts" });
    expect(read("what is my next payment")).toEqual({ kind: "next", only: null });
  });
  it("subscriptions apart from bills, what to pay first, whether it can be paid, the biggest", () => {
    expect(read("what subscriptions are due next month")).toMatchObject({ kind: "between", only: "subscriptions" });
    expect(read("what should i pay first")).toEqual({ kind: "first" });
    expect(read("can i pay all my bills in january")).toMatchObject({ kind: "between", only: "bills", can: true });
    expect(read("what's my biggest bill")).toEqual({ kind: "biggest", only: "bills" });
  });
  it("what was missed", () => {
    expect(read("which bills did i miss")).toEqual({ kind: "missed" });
    expect(read("do i have any overdue bills")).toEqual({ kind: "missed" });
  });
  it.each(["when is my netflix due", "how much were my bills in october", "what bills did i pay this month", "how much are my bills this month", "add a bill due next week", "how much will my bills be next year", "what if i pay it tomorrow", "i paid 500 due tomorrow"])("not this: %s", (said) => expect(read(said)).toBeNull());
});

const lines: DueLine[] = [
  { name: "Water", amount: 50_000, on: "2027-01-03", kind: "bill" },
  { name: "Pay Later", amount: 300_000, on: "2027-01-06", kind: "debt" },
  { name: "Camping", amount: 200_000, on: "2027-01-31", kind: "plan", someDay: true },
  { name: "Netflix", amount: 40_000, on: "2027-02-04", kind: "subscription" },
];
const facts = (over: Partial<DueFacts> = {}): DueFacts => ({ asOf: DAY, lines, undated: [{ name: "New desk", amount: 900_000 }], wallets: 100_000, pay: null, ...over });
const ask = (said: string, over: Partial<DueFacts> = {}): string => {
  const q = read(said);
  if (!q || q.kind === "missed") throw new Error(said);
  return dueAnswer(q, facts(over));
};

describe("what is due, said", () => {
  it("nothing in those days: said first, with the next one and never a list of everything", () => {
    const said = ask("what's due tomorrow");
    expect(said).toMatch(/^\*\*Nothing is due tomorrow\.\*\* The next is Water, ₱500\.00, on Sunday, January 3\./);
    expect(said).toContain("New desk (₱9,000.00) has no date yet");
    expect(said).not.toContain("Netflix");
  });
  it("only what falls in those days, against the wallets", () => {
    const said = ask("what's due this week");
    expect(said).toContain("**₱500.00 is due this week**, one payment.");
    expect(said).toContain("so ₱500.00 is left after it");
    expect(said).not.toContain("Pay Later");
  });
  it("one kind asked for: that one's sum, the rest named apart, and what is short with the pay that usually comes", () => {
    const said = ask("how much are my bills in january", { pay: { item: "Acme", amount: 500_000, dates: ["2026-10-02", "2026-11-02", "2026-12-02"], next: "2027-01-02", late: false } });
    expect(said).toContain("**₱500.00 is due in January 2027**, one bill.");
    expect(said).toContain("Also due then: Pay Later ₱3,000.00, January 6, 2027; Camping ₱2,000.00, some day in January.");
    expect(said).toContain("₱4,500.00 short of all of that");
    expect(said).toContain("₱5,000.00 from Acme usually comes about January 2, 2027; it is not counted until it is in.");
  });
  it("subscriptions only, when only they were asked about", () => {
    const said = ask("what subscriptions are due in february");
    expect(said).toContain("**₱400.00 is due in February 2027**, one subscription.");
    // A plan is not a subscription: it was summed with them.
    expect(ask("what subscriptions are due next month")).not.toMatch(/₱2,000\.00 is due/);
  });
  it("whether it can be paid leads with yes or no, the pay only as an if", () => {
    expect(ask("can i pay all my bills in january")).toMatch(/^\*\*Not on what you hold now: ₱4,500\.00 short\.\*\*/);
    expect(ask("can i pay all my bills in january", { wallets: 900_000 })).toMatch(/^\*\*Yes, on what you hold now\.\*\*/);
  });
  it("what to pay first: by the day it is due, with what is left after each", () => {
    const said = ask("what should i pay first");
    expect(said).toMatch(/^\*\*Water first, ₱500\.00\*\*, due Sunday, January 3\./);
    expect(said).toContain("| Pay Later | January 6, 2027 | ₱3,000.00 | −₱2,500.00 |");
    expect(ask("what should i pay first", { lines: [...lines, { name: "Water", amount: 50_000, on: "2027-02-03", kind: "bill" }] }).match(/\| Water \|/g)).toHaveLength(1);
    expect(said).toContain("which runs out at Pay Later. Nothing regular is expected before it");
  });
  it("the biggest bill is one still running", () => {
    expect(ask("what's my biggest bill", { running: [{ name: "Netflix", amount: 40_000, subscription: true }, { name: "Water", amount: 50_000, subscription: false }] })).toMatch(/^\*\*Water, ₱500\.00\*\*/);
  });
  it("one already late is due now, and leads the next one", () => {
    const late = [{ name: "Internet", amount: 90_000, on: "2026-12-20", kind: "bill" as const }, ...lines];
    expect(ask("what's due tomorrow", { lines: late })).toContain("| Internet | late since December 20, 2026 | ₱900.00 |");
    expect(ask("when is my next bill due", { lines: late })).toMatch(/^\*\*Internet is late: ₱900\.00, since December 20, 2026\.\*\*/);
  });
  it("the next debt payment, with whether the wallets hold it", () => {
    const said = ask("when is my next debt payment");
    expect(said).toContain("**Next is Pay Later, ₱3,000.00, on Wednesday, January 6**, in 9 days.");
    expect(said).toContain("₱2,000.00 less than it");
  });
});

describe("what was missed", () => {
  const none = { asOf: DAY, late: [], paid: [{ name: "Water", amount: 50_000 }], toCome: [], lapsed: [] };
  it("none, said plainly, with what was paid", () => expect(missedAnswer(none)).toMatch(/^\*\*You have not missed any\.\*\*[\s\S]*Paid in December: Water ₱500\.00\./));
  it("names the late ones, and the ones no longer expected apart", () => {
    const said = missedAnswer({ ...none, late: [{ name: "Internet", amount: 90_000, on: "2026-12-20", kind: "bill" }], lapsed: [{ name: "Cable", last: "2026-07-01", amount: 30_000 }] });
    expect(said).toMatch(/^\*\*One is past due, ₱900\.00 in all:\*\*/);
    expect(said).toContain("no longer expected: Cable, last ₱300.00 on July 1, 2026");
  });
});
