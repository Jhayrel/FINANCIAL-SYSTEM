/**
 * A finding from the bell: where it is on the screen it opens, and hiding
 * one until it changes (owner, 14 November 2026). Invented findings.
 */
import { describe, expect, it } from "vitest";

import { gistOf, isNews, mustStay, newFirst, noteOf, pruned, splitHidden, type Noted } from "./bellTarget";
import { defaultSettings, normaliseSettings } from "./settings";

const DAY = "2026-10-05";
const low: Noted = { id: "low-b", level: "warn", area: "wallet", title: "Wallet B is running low", detail: "₱120.00 left, below your ₱500.00 minimum." };
const over: Noted = { id: "budget-over", level: "over", area: "budget", title: "Over budget this month", detail: "₱1,000.00 over, with 4 days left.", size: 100_000 };
const loan: Noted = { id: "debt-loan", level: "warn", area: "debt", title: "Bank Loan is due in 5 days", detail: "Due October 10, 2026." };
const cleared = (...list: Noted[]) => Object.fromEntries(list.map((f) => [f.id, noteOf(f, DAY)]));

describe("a finding put away", () => {
  it("stays away the next day, when only its figures and days left moved", () => {
    const nextDay = { ...over, detail: "₱1,050.00 over, with 3 days left.", size: 105_000 };
    const lower = { ...low, detail: "₱80.00 left, below your ₱500.00 minimum." };
    expect(splitHidden([nextDay, lower], cleared(over, low), "2026-10-06")).toEqual({ shown: [], away: [nextDay, lower] });
    expect(isNews({ ...loan, title: "Bank Loan is due in 4 days" }, noteOf(loan, DAY), "2026-10-06")).toBe(false);
  });
  it("comes back when it is worse: more serious, another thing, or a quarter more money", () => {
    expect(isNews({ ...over, size: 126_000 }, noteOf(over, DAY), DAY)).toBe(true);
    expect(isNews({ ...low, title: "Wallet B is empty" }, noteOf(low, DAY), DAY)).toBe(true);
    expect(isNews({ ...loan, level: "over", title: "Bank Loan payment is 1 day late" }, noteOf(loan, DAY), DAY)).toBe(true);
    // Less of it, or less serious, is not worse.
    expect(isNews({ ...over, size: 20_000 }, noteOf(over, DAY), DAY)).toBe(false);
  });
  it("is this month's again when a month turns, for a budget only", () => {
    expect(isNews(over, noteOf(over, DAY), "2026-11-02")).toBe(true);
    expect(isNews(low, noteOf(low, DAY), "2026-11-02")).toBe(false);
  });
  it("is forgotten once it is gone, so the same thing again is news", () => {
    expect(pruned([over], cleared(low, over), DAY)).toEqual(cleared(over));
    // The pace of a budget comes and goes in a month: kept to its end.
    expect(pruned([], cleared(over), DAY)).toEqual(cleared(over));
    expect(pruned([], cleared(over), "2026-11-01")).toEqual({});
  });
  it("reads what was kept before: ids alone as seen, and a title with its detail as cleared", () => {
    expect(isNews(low, "", DAY)).toBe(false);
    expect(isNews(low, "Wallet B is running low|₱300.00 left.", DAY)).toBe(false);
    expect(isNews(low, undefined, DAY)).toBe(true);
  });
  it("one that got as far as having to stay is shown, whatever was cleared before", () => {
    const below: Noted = { ...low, level: "over", title: "Wallet B is below zero" };
    expect(splitHidden([below], cleared(below), DAY).shown).toEqual([below]);
  });
});

describe("what was cleared, kept with the settings", () => {
  it("is read back as it was saved, and is absent until something is cleared", () => {
    const bell = { cleared: cleared(low) };
    expect(normaliseSettings({ ...defaultSettings(), bell }).bell).toEqual(bell);
    expect(normaliseSettings({ ...defaultSettings(), bell: { cleared: { a: 1, b: "2||warn||x" } } }).bell).toEqual({ cleared: { b: "2||warn||x" } });
    expect("bell" in normaliseSettings(defaultSettings())).toBe(false);
  });
});

describe("what a finding says first", () => {
  it("is its first sentence, whole, with the rest apart", () => {
    expect(gistOf("₱120.00 left, last used on October 4, 2026. Top it up before the next payment.")).toEqual({ first: "₱120.00 left, last used on October 4, 2026.", rest: "Top it up before the next payment." });
    expect(gistOf("₱1,000.50 over, with 4 days left.")).toEqual({ first: "₱1,000.50 over, with 4 days left.", rest: "" });
  });
});

describe("cleared or kept (owner, 17 November 2026)", () => {
  it("money gone wrong or due today stays until it is dealt with", () => {
    expect(mustStay({ id: "negative-gcash", level: "over" })).toBe(true);
    expect(mustStay({ id: "bills-overdue", level: "over" })).toBe(true);
    expect(mustStay({ id: "bills-today", level: "warn" })).toBe(true);
    expect(mustStay({ id: "plan-overdue-p1", level: "over" })).toBe(true);
    expect(mustStay({ id: "debt-card", level: "over" })).toBe(true);
  });
  it("everything else can be cleared", () => {
    expect(mustStay({ id: "debt-card", level: "warn" })).toBe(false);
    expect(mustStay({ id: "debt-below-zero-father", level: "over" })).toBe(false);
    expect(mustStay({ id: "spending-over", level: "over" })).toBe(false);
    expect(mustStay({ id: "low-gcash", level: "warn" })).toBe(false);
    expect(mustStay({ id: "low-gcash", level: "over" })).toBe(true);
    expect(mustStay({ id: "unusual-1", level: "info" })).toBe(false);
  });
  it("puts the new ones first, each part in its own order", () => {
    const list = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    expect(newFirst(list, (f) => !["a", "c"].includes(f.id)).map((f) => f.id)).toEqual(["b", "d", "a", "c"]);
  });
});
