/**
 * The one filter the Activity screen, its export sheet and the chat hold
 * (22 December 2026). Invented names, rows and amounts.
 */
import { describe, expect, it } from "vitest";

import type { Action, ActivityEvent, Actor } from "./activity";
import { dayOptions, periodPicked } from "./activityFilter";
import {
  doerOf,
  fixedDays,
  inTrail,
  kindIdOf,
  kindWords,
  narrowsTrail,
  pickTrail,
  reachesPast,
  TRAIL_KINDS,
  TRAIL_WHO,
  trailCounts,
  trailCsv,
  trailSpan,
  trailTally,
  trailWords,
  WHOLE_TRAIL,
  whoCounts,
  whoWords,
  type TrailFilter,
} from "./trailFilter";

/** A Tuesday afternoon, the device's own day. */
const now = new Date(2026, 11, 22, 15, 0);
const at = (day: string, h: number): string => new Date(`${day}T${String(h).padStart(2, "0")}:05:00`).toISOString();

let n = 0;
const ev = (action: Action, day: string, h: number, over: Partial<ActivityEvent> = {}): ActivityEvent => {
  n += 1;
  return { id: `e${n}`, at: at(day, h), actor: "owner", via: "manual", action, summary: "Something happened.", ...over };
};

const food = ev("transaction.create", "2026-12-22", 9, {
  actor: "ai",
  via: "ai_chat",
  summary: "Added #0051, Food, PHP 150.00, read by the assistant.",
  recordNumber: 51,
  amount: 15_000 as ActivityEvent["amount"] & number,
  after: "2026-12-22 | Spending | Cash | - | Food | PHP 150.00 | Paid",
  model: "this device",
});
const gas = ev("transaction.update", "2026-12-21", 8, {
  summary: "Changed #0050: amount.",
  recordNumber: 50,
  before: "2026-12-20 | Spending | Cash | - | Gas | PHP 200.00 | Paid",
  after: "2026-12-20 | Spending | Cash | - | Gas | PHP 250.00 | Paid",
});
const water = ev("transaction.bin", "2026-12-19", 8, { summary: "Moved #0044, Water, to the bin.", recordNumber: 44 });
const gone = ev("transaction.purge", "2026-12-18", 8, { summary: "Deleted #0043, Snacks, for good.", recordNumber: 43 });
const back = ev("transaction.restore", "2026-12-17", 8, { summary: "Restored #0042, Fun.", recordNumber: 42 });
const budget = ev("budget.update", "2026-12-10", 8, { summary: "December 2026 budget: Changed from ₱5,000.00 to ₱6,000.00.", before: "₱5,000.00", after: "₱6,000.00" });
const theme = ev("settings.update", "2026-11-30", 23, { summary: "Changed in Settings, Display: Theme system to dark" });
const events: readonly ActivityEvent[] = [water, food, theme, gas, back, budget, gone];
const f = (over: Partial<TrailFilter>): TrailFilter => ({ ...WHOLE_TRAIL, ...over });
const ids = (filter: TrailFilter): string[] => pickTrail(events, filter, now).map((e) => e.id);

/** Every action the trail can hold: the compiler asks for a new one here, so it is given a kind. */
const ACTIONS: Readonly<Record<Action, true>> = {
  "transaction.create": true,
  "transaction.update": true,
  "transaction.bin": true,
  "transaction.restore": true,
  "transaction.purge": true,
  "settings.update": true,
  "budget.update": true,
  "backup.restore": true,
  "ai.proposal.accepted": true,
  "ai.proposal.discarded": true,
  "plan.create": true,
  "plan.update": true,
  "plan.move": true,
  "plan.paid": true,
  "plan.skip": true,
  "plan.remove": true,
  "plan.restore": true,
  "allocation.create": true,
  "allocation.update": true,
  "allocation.remove": true,
  "allocation.restore": true,
  "allocation.copy": true,
  "data.backup": true,
  "data.export": true,
  "data.upload": true,
};

describe("the kinds of change", () => {
  it("every action is in exactly one, so the counts add up to the whole", () => {
    for (const action of Object.keys(ACTIONS)) {
      expect(TRAIL_KINDS.filter((k) => k.test(action)).map((k) => k.id), action).toHaveLength(1);
      expect(kindIdOf(action), action).not.toBeNull();
    }
    const counts = trailCounts(events, WHOLE_TRAIL, now);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(events.length);
  });

  it("deleted for good is deleted too", () => {
    expect(ids(f({ kinds: ["binned"] }))).toEqual([water.id, gone.id]);
  });

  it("a plan or an allocation removed or restored answers to Deleted and Restored as well, and is counted once in the whole", () => {
    const of = (id: string, action: ActivityEvent["action"]): ActivityEvent => ({ ...events[0]!, id, action });
    const removals = [of("p1", "plan.remove"), of("p2", "plan.restore"), of("a1", "allocation.remove"), of("a2", "allocation.restore"), of("p3", "plan.skip")];
    const pick = (kinds: TrailFilter["kinds"]): string[] => pickTrail(removals, f({ kinds }), now).map((e) => e.id).sort();
    expect(pick(["binned"])).toEqual(["a1", "p1"]);
    expect(pick(["restored"])).toEqual(["a2", "p2"]);
    expect(pick(["planner"])).toEqual(["p1", "p2", "p3"]);
    expect(pick(["budget"])).toEqual(["a1", "a2"]);
    expect(pick(["binned", "planner"])).toEqual(["a1", "p1", "p2", "p3"]);
    expect(trailCounts(removals, WHOLE_TRAIL, now)).toMatchObject({ binned: 2, restored: 2, planner: 3, budget: 2 });
    expect(removals.map((e) => kindIdOf(e.action))).toEqual(["planner", "planner", "budget", "budget", "planner"]);
  });

  it("counts what each choice would show, the picked ones aside", () => {
    const counts = trailCounts(events, f({ kinds: ["added"], period: "week" }), now);
    expect(counts).toMatchObject({ added: 1, changed: 1, binned: 2, restored: 1, budget: 0, settings: 0 });
  });

  it("said in words, the long list by what is left out", () => {
    expect(kindWords([])).toBe("all changes");
    expect(kindWords(["added"])).toBe("added");
    expect(kindWords(["budget"])).toBe("budget and allocation changes");
    expect(kindWords(["binned", "added", "changed"])).toBe("added, edited and deleted");
    expect(kindWords(["added", "changed", "binned", "restored", "settings", "data"])).toBe("everything but budget and planner");
  });
});

describe("who did it", () => {
  it("is Everyone, You or Assistant, in that order", () => {
    expect(TRAIL_WHO.map((w) => w.label)).toEqual(["Everyone", "You", "Assistant"]);
    expect(whoWords("all")).toBe("");
    expect(whoWords("ai")).toBe("by the assistant");
    expect((["owner", "ai"] as Actor[]).map((actor) => doerOf({ actor }))).toEqual(["You", "Assistant"]);
  });

  it("the two add up to everyone, inside the other filters", () => {
    for (const filter of [WHOLE_TRAIL, f({ kinds: ["added", "changed"] }), f({ period: "today" }), f({ words: "food" }), f({ who: "ai" })]) {
      const c = whoCounts(events, filter, now);
      expect(c.owner + c.ai).toBe(c.all);
      expect(c.ai).toBe(pickTrail(events, { ...filter, who: "ai" }, now).length);
      expect(c.owner).toBe(pickTrail(events, { ...filter, who: "owner" }, now).length);
    }
  });
});

describe("what is in it", () => {
  it("newest first, every filter at once", () => {
    expect(ids(WHOLE_TRAIL)).toEqual([food.id, gas.id, water.id, gone.id, back.id, budget.id, theme.id]);
    expect(ids(f({ who: "ai", kinds: ["added"], period: "today", words: "food" }))).toEqual([food.id]);
    expect(ids(f({ who: "owner", kinds: ["added"] }))).toEqual([]);
    expect(ids(f({ words: "#50" }))).toEqual([gas.id]);
    expect(ids(f({ words: "250" }))).toEqual([gas.id]);
  });

  it("days open at one end reach all the way that way", () => {
    expect(ids(f({ period: "d:..2026-12-10" }))).toEqual([budget.id, theme.id]);
    expect(ids(f({ period: "d:2026-12-21.." }))).toEqual([food.id, gas.id]);
    expect(inTrail(theme, f({ period: "d:2026-11-30..2026-11-30" }), now)).toBe(true);
  });

  it("two in the same moment keep one order, however they were handed over", () => {
    const a = ev("transaction.create", "2026-12-20", 10);
    const b = ev("transaction.create", "2026-12-20", 10);
    expect(pickTrail([a, b], WHOLE_TRAIL, now)).toEqual(pickTrail([b, a], WHOLE_TRAIL, now));
  });

  it("knows a filter from the whole trail", () => {
    expect(narrowsTrail(WHOLE_TRAIL)).toBe(false);
    expect(narrowsTrail(f({ words: "  " }))).toBe(false);
    for (const filter of [f({ who: "ai" }), f({ kinds: ["added"] }), f({ period: "today" }), f({ words: "gas" })]) expect(narrowsTrail(filter)).toBe(true);
  });
});

describe("whether older changes have to be read first", () => {
  it("only when the days asked for reach past the oldest one here", () => {
    expect(reachesPast(f({ period: "today" }), events, now)).toBe(false);
    expect(reachesPast(f({ period: "month" }), events, now)).toBe(false);
    expect(reachesPast(f({ period: "lastMonth" }), events, now)).toBe(true);
    expect(reachesPast(WHOLE_TRAIL, events, now)).toBe(true);
    expect(reachesPast(f({ period: "d:..2026-12-10" }), events, now)).toBe(true);
    expect(reachesPast(f({ period: "today" }), [], now)).toBe(true);
  });
});

describe("the filter in words", () => {
  it("in the order it stands on the screen, days written out", () => {
    expect(trailWords(WHOLE_TRAIL, now)).toBe("Everyone, all changes");
    expect(trailWords(f({ who: "ai", kinds: ["added"], period: "thisWeek", words: " food " }), now)).toBe('Assistant, added, December 21 to 22, 2026, matching "food"');
    expect(trailWords(f({ who: "owner", period: "today" }), now)).toBe("You, all changes, December 22, 2026");
  });

  it("a filter kept longer than today keeps its days", () => {
    expect(fixedDays(f({ period: "today" }), now).period).toBe("d:2026-12-22..2026-12-22");
    expect(fixedDays(f({ period: "d:2026-12-01.." }), now).period).toBe("d:2026-12-01..");
    expect(fixedDays(WHOLE_TRAIL, now)).toBe(WHOLE_TRAIL);
  });

  it("counts what a file would hold", () => {
    expect(trailTally([])).toBe("No changes");
    expect(trailTally([food])).toBe("1 added");
    expect(trailTally([food, { ...food, id: "x", at: at("2026-12-20", 9) }])).toBe("2 added on 2 days");
    expect(trailTally([budget])).toBe("1 budget or allocation change");
    expect(trailTally(events)).toBe("7 changes on 7 days: 1 added, 1 edited, 2 deleted, 1 restored, 1 budget or allocation change and 1 Settings change");
  });
});

describe("the days a file covers", () => {
  it("the days asked for, or the first and last change in it", () => {
    expect(trailSpan(events, WHOLE_TRAIL, now)).toMatchObject({ from: "2026-11-30", to: "2026-12-22" });
    expect(trailSpan([food], f({ period: "month" }), now)).toMatchObject({ from: "2026-12-01", to: "2026-12-22" });
  });

  it("never past today, and open days end at what is there", () => {
    expect(trailSpan([food], f({ period: "m:2026-12" }), now)).toMatchObject({ from: "2026-12-01", to: "2026-12-22" });
    expect(trailSpan([budget, theme], f({ period: "d:..2026-12-10" }), now)).toMatchObject({ from: "2026-11-30", to: "2026-12-10" });
    expect(trailSpan([food, gas], f({ period: "d:2026-12-21.." }), now)).toMatchObject({ from: "2026-12-21", to: "2026-12-22" });
  });
});

describe("the spreadsheet", () => {
  /** Cells as a spreadsheet reads them: a comma inside quotes is part of the cell. */
  const rows = (csv: string): string[][] =>
    csv
      .trimEnd()
      .split("\r\n")
      .map((line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2] ?? "").replace(/""/g, '"')));

  it("has a row for each change and a cell for every column", () => {
    const [head, ...body] = rows(trailCsv([food, gas, theme]));
    expect(body).toHaveLength(3);
    expect(head).toContain("Who");
    expect(body[0]![head!.indexOf("Who")]).toBe("Assistant");
    expect(body[1]![head!.indexOf("Who")]).toBe("You");
    expect(body[1]![head!.indexOf("Entry")]).toBe("0050");
    expect(body[1]![head!.indexOf("What changed")]).toBe("Amount: PHP 200.00 to PHP 250.00");
    expect(body[0]![head!.indexOf("Amount")]).toBe("150.00");
    for (const row of body) expect(row).toHaveLength(head!.length);
  });

  it("is five columns and the amount when one line each is asked for", () => {
    expect(rows(trailCsv([food], "short"))[0]).toEqual(["Date", "Time", "Who", "Kind", "What happened", "Amount"]);
    expect(trailCsv([], "short").trimEnd().split("\r\n")).toHaveLength(1);
  });

  it("a word that would run as a formula in the spreadsheet does not", () => {
    const csv = trailCsv([ev("settings.update", "2026-12-20", 9, { summary: "=HYPERLINK(1)" })], "short");
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
  });
});

describe("the days on offer", () => {
  it("any time first, every month with changes in it, and any days at all last", () => {
    const options = dayOptions("all", events);
    expect(options[0]).toEqual({ id: "all", label: "Any time" });
    expect(options.map((o) => o.label)).toContain("November 2026");
    expect(options[options.length - 1]!.label).toBe("Choose the days");
    expect(new Set(options.map((o) => o.id)).size).toBe(options.length);
  });

  it("days chosen by hand are listed while they are on, second", () => {
    expect(dayOptions("d:2026-12-01..2026-12-05", events)[1]).toMatchObject({ id: "d:2026-12-01..2026-12-05", label: "December 1 to 5, 2026" });
    expect(dayOptions("d:2026-12-01..", events)[1]!.label).toBe("Since December 1, 2026");
  });

  it("choosing the days starts from the ones showing", () => {
    expect(periodPicked("month", "all", now)).toBe("month");
    expect(periodPicked("choose", "lastMonth", now)).toBe("d:2026-11-01..2026-11-30");
    expect(periodPicked("choose", "all", now)).toBe("d:2026-12-22..2026-12-22");
  });
});
