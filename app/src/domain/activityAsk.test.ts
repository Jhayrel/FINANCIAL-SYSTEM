/**
 * The activity trail asked for in the chat, with its filters and its file
 * (owner, 22 December 2026: "adding filter to export etc. But make sure ai
 * too"). Invented names and rows.
 */
import { describe, expect, it } from "vitest";

import type { ActivityEvent } from "./activity";
import { activityAnswer, changesAsked, readActivityAsk, readTrailFollowUp, trailBrief, trailFileWords, trailFilterOf, trailInTalk } from "./activityAsk";

const names = ["Cash", "Wallet A", "Wallet B", "Food", "Transport", "Gas", "Random", "Home Internet", "Water", "Dan", "Ana"];
/** A Tuesday. */
const asOf = "2026-12-22";
const read = (text: string) => readActivityAsk(text, asOf, names);

describe("a trail asked for", () => {
  it("the owner's own message: this week, every change, made for them", () => {
    expect(read("Generate me an activity trail for this week")).toMatchObject({ from: "2026-12-21", to: asOf, span: "this week", by: null, kinds: [], words: "", file: null, made: true });
  });

  it("names what kind, which days, what words and which file", () => {
    expect(read("activity trail this week as excel")).toMatchObject({ span: "this week", file: "csv" });
    expect(read("export the activity log as pdf")).toMatchObject({ from: "", to: "", file: "pdf" });
    expect(read("can you generate an activity trail of what the ai did this month")).toMatchObject({ by: "ai", span: "this month" });
    expect(read("show the activity trail of deleted entries only")).toMatchObject({ kinds: ["binned"] });
    expect(read("activity trail except budget and planner")?.kinds).not.toContain("budget");
    expect(read("activity trail except budget and planner")?.kinds).toContain("settings");
    expect(read("activity trail for food this week")).toMatchObject({ words: "Food", span: "this week" });
    expect(read('activity trail about "bike chain"')).toMatchObject({ words: "bike chain" });
    expect(read("history of changes from december 1 to 15")).toMatchObject({ from: "2026-12-01", to: "2026-12-15" });
    expect(read("may I see my activity trail for may 2026")).toMatchObject({ from: "2026-05-01", to: "2026-05-31" });
    expect(read("give me the audit log since friday")).toMatchObject({ from: "2026-12-18", to: asOf });
    expect(read("everything I added in november")).toMatchObject({ by: null, kinds: ["added"], from: "2026-11-01", to: "2026-11-30" });
    expect(read("activity trail this week without the ai")).toMatchObject({ by: "owner", span: "this week" });
    expect(read("what did the ai and I change this week")).toMatchObject({ by: null });
    expect(read("which budget changes did I make this month")).toMatchObject({ by: null, kinds: ["budget"], made: false });
    expect(read("who added the gas entry")).toMatchObject({ kinds: ["added"], words: "Gas", from: "" });
  });

  it("is not a word alone: entries, money and other questions go their own way", () => {
    for (const text of [
      "trail mix 150 cash",
      "school activity 300 cash",
      "log 150 food cash",
      "plan for an activity this week",
      "activity in my Wallet A this week",
      "what changed in my spending this month",
      "what changed in food this month",
      "what changed compared to last month",
      "what happened to my money this week",
      "what did I spend yesterday",
      "chart my activity",
      "open the activity trail",
      "can you add 150 food cash",
      "delete the last one",
    ])
      expect(read(text), text).toBeNull();
  });

  it("asking the app to show it is not asking about what the app did", () => {
    expect(read("can you show my activity this week")).toMatchObject({ by: null });
    expect(read("give me my activity trail")).toMatchObject({ by: null });
  });
});

describe("a short message after it", () => {
  const was = read("Generate me an activity trail for this week")!;
  const then = (text: string) => readTrailFollowUp(text, was, asOf, names);

  it("'I want pdf' is that trail as a PDF, never the year's statement", () => {
    for (const text of ["I want pdf", "pdf", "pdf please", "can i have it as pdf", "export it", "export that", "save it", "download"]) expect(then(text), text).toMatchObject({ file: "pdf", from: "2026-12-21", to: asOf, span: "this week" });
    for (const text of ["as excel", "in a spreadsheet instead", "i want it in csv"]) expect(then(text), text).toMatchObject({ file: "csv", span: "this week" });
  });

  it("changes one filter and keeps the rest", () => {
    expect(then("only what the ai added")).toMatchObject({ by: "ai", kinds: ["added"], span: "this week" });
    expect(then("just mine")).toMatchObject({ by: "owner" });
    expect(then("deleted only")).toMatchObject({ kinds: ["binned"] });
    expect(then("without the settings")?.kinds).not.toContain("settings");
    expect(then("last month instead")).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(then("what about last week?")).toMatchObject({ from: "2026-12-14", to: "2026-12-20" });
    expect(then("for december 1 to 10")).toMatchObject({ from: "2026-12-01", to: "2026-12-10" });
    expect(then("just food")).toMatchObject({ words: "Food" });
    expect(then("only added and edited last week as pdf")).toMatchObject({ kinds: ["added", "changed"], span: "last week", file: "pdf" });
    expect(then("the whole trail")).toMatchObject({ from: "", to: "" });
    expect(then("show me the rest")).toMatchObject({ all: true });
    const ai = then("only the ai")!;
    expect(readTrailFollowUp("include mine too", ai, asOf, names)).toMatchObject({ by: null });
    const gone = then("deleted only")!;
    expect(readTrailFollowUp("also the restored ones", gone, asOf, names)?.kinds).toEqual(["binned", "restored"]);
  });

  it("an order, an entry or another question is never a filter", () => {
    for (const text of ["delete that", "delete the last one", "edit that", "undo that", "add 150 food cash", "how much did I spend on food this week?", "show my budget", "I want pdf of my spending", "why", "thanks", "food", "what about food?"]) expect(then(text), text).toBeNull();
  });
});

describe("the trail a conversation is on", () => {
  it("each message on top of the last, small talk aside", () => {
    expect(trailInTalk(["how much on food", "Generate me an activity trail for this week", "thanks", "only the ai", "I want pdf"], asOf, names)).toMatchObject({ by: "ai", file: "pdf", span: "this week" });
  });
  it("ends when they ask about something else", () => {
    expect(trailInTalk(["Generate me an activity trail for this week", "how much did I spend on food"], asOf, names)).toBeNull();
    expect(trailInTalk([], asOf, names)).toBeNull();
  });
});

const at = (day: string, h: number): string => new Date(`${day}T${String(h).padStart(2, "0")}:05:00`).toISOString();
const events: ActivityEvent[] = [
  { id: "5", at: at("2026-12-22", 9), actor: "ai", via: "ai_chat", action: "transaction.create", summary: "Added #0051, Food, PHP 150.00, read by the assistant.", recordNumber: 51, amount: 15_000, after: "2026-12-22 | Spending | Cash | - | Food | PHP 150.00 | Paid" },
  { id: "4", at: at("2026-12-21", 18), actor: "owner", via: "manual", action: "settings.update", summary: "Changed in Settings, Display: Theme system to dark" },
  { id: "3", at: at("2026-12-21", 8), actor: "owner", via: "manual", action: "transaction.update", summary: "Changed #0050: amount.", recordNumber: 50, before: "2026-12-20 | Spending | Cash | - | Gas | PHP 200.00 | Paid", after: "2026-12-20 | Spending | Cash | - | Gas | PHP 250.00 | Paid" },
  { id: "2", at: at("2026-12-19", 8), actor: "owner", via: "manual", action: "transaction.bin", summary: "Moved #0044, Water, to the bin.", recordNumber: 44 },
  { id: "1", at: at("2026-12-19", 7), actor: "ai", via: "ai_chat", action: "ai.proposal.discarded", summary: "Discarded a suggested entry: Food." },
];

describe("the answer", () => {
  it("lists what fits, says how many and points at the file when there is one", () => {
    const week = activityAnswer(read("Generate me an activity trail for this week")!, events, true, true).split("\n");
    expect(week[0]).toBe("**3 changes this week**: 1 added, 1 edited, 1 Settings change.");
    expect(week[1]).toBe("- December 22, 9:05 AM: Added #0051, Food, PHP 150.00, read by the assistant.");
    expect(week).toHaveLength(4);
  });

  it("holds the filters", () => {
    expect(changesAsked(read("what did the ai add this week?")!, events).map((e) => e.id)).toEqual(["5"]);
    expect(changesAsked(read("who added the gas entry")!, events)).toHaveLength(0);
    expect(changesAsked(readTrailFollowUp("just food", read("full activity trail")!, asOf, names)!, events).map((e) => e.id)).toEqual(["5"]);
  });

  it("when nothing fits, says what was last instead of stopping there", () => {
    expect(activityAnswer(read("what was deleted this week?")!, events, true)).toBe("Nothing was moved to the bin this week. The latest before that was on December 19: Moved #0044, Water, to the bin.");
    expect(activityAnswer(read("what did the ai edit this week?")!, events, true)).toBe("Nothing was edited by the assistant this week. Activity shows everything further back.");
  });

  it("is the same filter as the file and the export sheet", () => {
    const ask = readTrailFollowUp("only what the ai added", read("Generate me an activity trail for this week")!, asOf, names)!;
    expect(trailFilterOf(ask)).toEqual({ period: "d:2026-12-21..2026-12-22", who: "ai", kinds: ["added"], words: "" });
    expect(trailFileWords(ask, events, "pdf")).toMatch(/^The activity trail this week, as a PDF: 1 change by the assistant\./);
  });

  it("the model gets the changes themselves, with whose they were", () => {
    const brief = trailBrief(events, read("what did I change this week")!);
    expect(brief).toContain("2026-12-21 8:05 AM, done by them: Changed #0050: amount.");
    // One person uses this system: what they approved in the chat is theirs as much as what they typed.
    expect(brief).toContain("read by the assistant and approved by them: Added #0051");
  });
});

it("leaves a screenshot they say they added", () => {
  expect(readActivityAsk("this is the dashboard, what do you think, I added a screenshot", "2026-08-29")).toBeNull();
});
