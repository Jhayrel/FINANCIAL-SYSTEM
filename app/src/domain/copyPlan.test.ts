/**
 * Copy from last month, in every case the owner asked about (13 December
 * 2026): a line typed again in another case, one typed under another name,
 * one removed from the month, a kind that became a bill, a wallet gone, a
 * month that has ended. Invented lines only.
 */
import { describe, expect, it } from "vitest";
import { applyAllocationChange } from "./allocationApply";
import { readAllocationChange } from "./allocationChange";
import { copyPlan, linesIn, makeAllocation, type AllocationLine } from "./monthAllocation";
import type { ReferenceLists } from "./types";

const reference = {
  spendingTypes: ["Gas", "Self Care", "Food", "Fitness", "Fun"].map((name) => ({ name, remark: "" })),
  bills: ["Globe"],
  subscriptions: ["Spotify"],
  wallets: ["Cash", "Maya"],
  savings: ["Savings"],
} as unknown as ReferenceLists;

let n = 0;
const line = (month: string, kind: string, words: string, amount: number, extra: Partial<AllocationLine> = {}): AllocationLine => ({
  ...makeAllocation({ name: extra.name ?? "", kind, words, amount, wallet: extra.wallet ?? "Cash" }, month, `${month}-01`, `l${(n += 1)}`),
  ...extra,
});
const asOf = "2026-12-10";
const ctx = { reference, transactions: [], asOf, newId: () => `new${(n += 1)}` };
const names = (ls: readonly AllocationLine[]): string[] => ls.map((l) => `${l.kind}|${l.words || l.name}`);

describe("copy from last month", () => {
  const gym = line("2026-11", "Self Care", "Gym", 42_000, { name: "Gym" });
  const gas = line("2026-11", "Gas", "", 66_000);
  const lunch = line("2026-11", "Food", "School Lunch", 37_000, { name: "School Lunch" });

  it("copies what the month does not have", () => {
    const plan = copyPlan([gym, gas, lunch], "2026-11", "2026-12", reference);
    expect(names(plan.copy)).toEqual(["Self Care|Gym", "Gas|", "Food|School Lunch"]);
    expect(plan.alike).toEqual([]);
  });

  it("gym typed again in small letters is the same line: left alone", () => {
    const mine = line("2026-12", "Self Care", "gym", 30_000);
    const plan = copyPlan([gym, gas, mine], "2026-11", "2026-12", reference);
    expect(plan.leftOut.map((x) => [x.line.id, x.why])).toEqual([[gym.id, "here"]]);
    const done = applyAllocationChange([gym, gas, mine], { kind: "copy", from: "2026-11", to: "2026-12" }, ctx);
    expect(done.ok && names(linesIn(done.lines, "2026-12"))).toEqual(["Self Care|gym", "Gas|"]);
  });

  it("the same name with other words, same kind, is the same line", () => {
    const mine = line("2026-12", "Self Care", "", 30_000, { name: "gym" });
    expect(copyPlan([gym, mine], "2026-11", "2026-12", reference).leftOut.map((x) => x.why)).toEqual(["here"]);
  });

  it("workout under the same kind may be the same: asked, never copied on its own", () => {
    const mine = line("2026-12", "Self Care", "workout", 30_000, { name: "Workout" });
    const plan = copyPlan([gym, gas, mine], "2026-11", "2026-12", reference);
    expect(plan.alike.map((a) => [a.line.id, a.like.id])).toEqual([[gym.id, mine.id]]);
    expect(names(plan.copy)).toEqual(["Gas|"]);
    // Copy without saying: Gas only.
    const plain = applyAllocationChange([gym, gas, mine], { kind: "copy", from: "2026-11", to: "2026-12" }, ctx);
    expect(plain.ok && names(plain.copied ?? [])).toEqual(["Gas|"]);
    // Said yes to Gym too.
    const both = applyAllocationChange([gym, gas, mine], { kind: "copy", from: "2026-11", to: "2026-12", only: [gym.id, gas.id] }, ctx);
    expect(both.ok && names(both.copied ?? [])).toEqual(["Self Care|Gym", "Gas|"]);
  });

  it("the same name under another kind may be the same: asked", () => {
    const mine = line("2026-12", "Fitness", "", 30_000, { name: "Gym" });
    expect(copyPlan([gym, mine], "2026-11", "2026-12", reference).alike.map((a) => a.like.id)).toEqual([mine.id]);
  });

  it("a word in common, another kind: asked", () => {
    const mine = line("2026-12", "Fitness", "gyms", 30_000);
    expect(copyPlan([gym, mine], "2026-11", "2026-12", reference).alike).toHaveLength(1);
  });

  it("a line removed from the month stays removed: Copy never undoes a removal", () => {
    const removed = line("2026-12", "Food", "school lunch", 37_000, { name: "School Lunch", removedOn: "2026-12-04" });
    const plan = copyPlan([gym, gas, lunch, removed], "2026-11", "2026-12", reference);
    expect(plan.leftOut.map((x) => [x.line.id, x.why])).toEqual([[lunch.id, "removed"]]);
    const live = [line("2026-12", "Self Care", "Gym", 42_000, { name: "Gym" }), line("2026-12", "Gas", "", 66_000)];
    const nothing = applyAllocationChange([gym, gas, lunch, removed, ...live], { kind: "copy", from: "2026-11", to: "2026-12" }, ctx);
    expect(nothing.ok).toBe(false);
    expect(!nothing.ok && nothing.why).toMatch(/School Lunch stays removed \(you removed it on December 4\); restore it from the bin to have it back/);
    // Asked for by id all the same: still not copied.
    const forced = applyAllocationChange([gym, gas, lunch, removed, ...live], { kind: "copy", from: "2026-11", to: "2026-12", only: [lunch.id] }, ctx);
    expect(forced.ok).toBe(false);
  });

  it("a repeating line stopped from the month stays stopped", () => {
    const rep = line("2026-11", "Gas", "", 66_000, { repeat: true, stoppedFrom: "2026-12" });
    const oct = { ...rep, id: "oct", month: "2026-11", repeat: false, stoppedFrom: undefined } as AllocationLine;
    expect(copyPlan([rep, oct], "2026-11", "2026-12", reference).leftOut.map((x) => x.why)).toEqual(["removed"]);
  });

  it("a kind that became a bill is not copied, and says why", () => {
    const globe = line("2026-11", "Globe", "", 50_000);
    const plan = copyPlan([globe, gas], "2026-11", "2026-12", reference);
    expect(plan.leftOut.map((x) => x.why)).toEqual(["kind"]);
    expect(names(plan.copy)).toEqual(["Gas|"]);
  });

  it("a wallet that is no longer an account is left off the copy", () => {
    const old = line("2026-11", "Gas", "", 66_000, { wallet: "Old wallet" });
    const done = applyAllocationChange([old], { kind: "copy", from: "2026-11", to: "2026-12" }, ctx);
    expect(done.ok && done.copied?.[0]?.wallet).toBe("");
  });

  it("never into a month that has ended, never into itself", () => {
    const sep = line("2026-10", "Gas", "", 66_000);
    const past = applyAllocationChange([sep], { kind: "copy", from: "2026-10", to: "2026-11" }, ctx);
    expect(!past.ok && past.why).toMatch(/November 2026 has ended/);
    const self = applyAllocationChange([gas], { kind: "copy", from: "2026-12", to: "2026-12" }, ctx);
    expect(self.ok).toBe(false);
  });

  it("copying twice adds nothing the second time", () => {
    const once = applyAllocationChange([gym, gas], { kind: "copy", from: "2026-11", to: "2026-12" }, ctx);
    expect(once.ok).toBe(true);
    const twice = applyAllocationChange(once.ok ? once.lines : [], { kind: "copy", from: "2026-11", to: "2026-12" }, ctx);
    expect(twice.ok).toBe(false);
  });

  it("a month's twins are offered once", () => {
    const twin = { ...gas, id: "twin" };
    expect(copyPlan([gas, twin], "2026-11", "2026-12", reference).copy).toHaveLength(1);
  });

  it("the chat's card says what it leaves out", () => {
    const removed = line("2026-12", "Food", "School Lunch", 37_000, { name: "School Lunch", removedOn: "2026-12-04" });
    const mine = line("2026-12", "Self Care", "workout", 30_000, { name: "Workout" });
    const read = readAllocationChange("copy my allocations from last month", { lines: [gym, gas, lunch, removed, mine], reference, transactions: [], asOf } as never);
    expect(read?.kind).toBe("change");
    const words = read && "words" in read ? read.words : "";
    expect(words).toMatch(/^Copy 1 allocation from November 2026/);
    expect(words).toMatch(/Not copied: School Lunch stays removed/);
    expect(words).toMatch(/Gym: may be the same as Workout/);
  });
});
