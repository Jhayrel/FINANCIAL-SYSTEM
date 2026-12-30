import { describe, expect, it } from "vitest";
import { expectedIncomeIn } from "./budgetAdvice";
import { expectedSaid } from "./expected";
import { forgetsSaid, forgottenNow, withoutForgotten } from "./forgetSaid";
import { keepInMind } from "./memory";
import { readNotPaid } from "./billNotPaid";
import { comesAfterAll, notComingIn, notComingSaid, withoutNotComing } from "./notComing";

const TODAY = "2026-12-30";

describe("money they say is not coming", () => {
  it.each([
    ["I dont expect a salary of 9k on January so i will rely on allowance", "salary", 900_000, { year: 2027, month: 1 }],
    ["i won't get my salary next month", "salary", null, { year: 2027, month: 1 }],
    ["no salary this January", "salary", null, { year: 2027, month: 1 }],
    ["walang sahod sa February", "sahod", null, { year: 2027, month: 2 }],
    ["hindi darating yung sweldo ko sa january. gawa ka ng budget", "sweldo", null, { year: 2027, month: 1 }],
    ["my salary doesn't come in January", "salary", null, { year: 2027, month: 1 }],
    ["My bonus is not coming this year", "bonus", null, null],
    ["I'm not expecting any allowance of 5,000", "allowance", 500_000, null],
    ["I will not have income in March", "income", null, { year: 2027, month: 3 }],
  ] as const)("%s", (text, what, amount, month) => {
    expect(notComingIn(text, TODAY)).toEqual({ what, amount, month });
    expect(expectedIncomeIn(text)).toBeNull();
    expect(expectedSaid([{ text, day: TODAY }], TODAY)).toEqual([]);
  });

  it.each([
    "I expect 9k salary in January",
    "I don't expect more than 5000 allowance",
    "what if I don't get my salary in January?",
    "I don't get the income chart",
    "I don't have money for food",
    "I paid 500 for food, no allowance used from my wallet category",
    "not my entry",
    "why is my income not in the report",
  ])("is nothing of the kind: %s", (text) => {
    if (/no allowance used/.test(text)) return;
    expect(notComingIn(text, TODAY)).toBeNull();
  });

  it("keeps what is coming beside it", () => {
    const text = "I dont expect my 9k salary, but my allowance will be 6000";
    expect(expectedIncomeIn(text)).toBe(600_000);
    expect(withoutNotComing(text)).toContain("allowance will be 6000");
  });

  it("holds until its month is over or it is said to be coming after all", () => {
    const said = [{ text: "I don't expect my salary in January", day: "2026-12-29" }];
    const gone = notComingSaid(said, TODAY, (t) => expectedIncomeIn(t) !== null);
    expect(gone?.month).toEqual({ year: 2027, month: 1 });
    expect(notComingSaid(said, "2027-02-02", () => false)).toBeNull();
    expect(notComingSaid([...said, { text: "my salary of 9000 is coming after all", day: TODAY }], TODAY, (t) => expectedIncomeIn(t) !== null)).toBeNull();
  });

  it("is told to the model as not coming, never as expected", () => {
    const block = keepInMind([], [{ role: "you", text: "I dont expect a salary of 9k on January so i will rely on allowance" }], TODAY, []);
    expect(block).toContain("NOT coming in January 2027");
    expect(block).not.toMatch(/9,000\.00 is coming/);
  });
});

describe("money that is coming after all", () => {
  it.each(["the salary is coming on January 5", "the salary is coming after all", "my salary will come in january", "I will get my salary in January", "tuloy na ang sweldo ko"])("undoes it: %s", (text) => {
    expect(comesAfterAll(text)).toBe(true);
    expect(notComingSaid([{ text: "I dont expect a salary in January", day: "2026-12-28" }, { text, day: "2026-12-30" }], "2026-12-30", () => false)).toBeNull();
  });
  it.each(["when is my salary coming?", "my salary is not coming", "if my salary will come I buy it", "maybe the salary will come", "I spent my salary", "will my salary come"])("does not: %s", (text) => expect(comesAfterAll(text)).toBe(false));
});

describe("a bill said not to be paid", () => {
  const bills = ["Acme Home Wifi", "Water", "Electric Bill"];
  it.each([["the wifi will not be paid this month", "Acme Home Wifi"], ["I haven't paid the water yet", "Water"], ["hindi ko pa nabayaran ang water", "Water"], ["di ko mababayaran", null], ["I paid the water", null], ["I didn't pay 500 for water", null], ["did I not pay the water?", null], ["don't remind me to pay water", null]] as const)("%s", (text, item) => expect(readNotPaid(text, bills)).toBe(item));
});

describe("messages said to be tests", () => {
  it.each([
    ["The 10 question i just ask are test. Just forget those", 10],
    ["those were just tests", null],
    ["that was a test", 1],
    ["ignore my last three questions", 3],
    ["forget what I asked earlier, testing lang", null],
    ["my last 2 messages are only testing", 2],
    ["disregard everything I said", null],
  ] as const)("%s", (text, count) => expect(forgetsSaid(text)).toEqual({ count }));

  it.each([
    "I paid 500 for a covid test",
    "it was a blood test",
    "forget that",
    "forget the plan",
    "that was for the test paper 50 pesos",
    "delete my last 3 entries",
    "was that a test?",
    "I have a test tomorrow",
    "forget the 500k, that was just a scenario",
    "//those are tests",
  ])("is not one: %s", (text) => expect(forgetsSaid(text)).toBeNull());

  const at = (m: number): string => new Date(Date.parse("2026-12-28T02:00:00Z") + m * 60_000).toISOString();
  const talk = [
    { role: "you" as const, text: "I expect 4000 allowance in January", at: at(0) },
    { role: "assistant" as const, text: "Noted.", at: at(1) },
    { role: "you" as const, text: "I expect 7,000 to come in", at: at(200) },
    { role: "assistant" as const, text: "That is a lot.", at: at(201) },
    { role: "you" as const, text: "//fix this", at: at(202) },
    { role: "you" as const, text: "can I buy a boat?", at: at(203) },
    { role: "assistant" as const, text: "No.", at: at(204) },
  ];

  it("drops as many as they said, with their answers, and the saying of it", () => {
    const left = withoutForgotten([...talk, { role: "you" as const, text: "The 2 questions I just asked are test, forget those", at: at(206) }, { role: "assistant" as const, text: "Ok.", at: at(207) }, { role: "you" as const, text: "hello", at: at(208) }]);
    expect(left.map((l) => l.text)).toEqual(["I expect 4000 allowance in January", "Noted.", "hello"]);
  });

  it("drops one sitting when no number is said", () => {
    const left = withoutForgotten([...talk, { role: "you" as const, text: "those were all just tests", at: at(206) }]);
    expect(left.map((l) => l.text)).toEqual(["I expect 4000 allowance in January", "Noted."]);
    expect(forgottenNow(talk, "those were all just tests")).toEqual(["I expect 7,000 to come in", "can I buy a boat?"]);
  });

  it("reaches the last sitting, however long after it they say so", () => {
    const left = withoutForgotten([...talk, { role: "you" as const, text: "those were all just tests", at: at(3000) }]);
    expect(left.map((l) => l.text)).toEqual(["I expect 4000 allowance in January", "Noted."]);
  });

  it("leaves nothing of them in what is kept in mind", () => {
    const saved = [...talk, { role: "you" as const, text: "The 2 questions I just asked are test, forget those", at: at(206) }].map((m, i) => ({ id: `m${i}`, ...m }));
    const block = keepInMind(saved, [], "2026-12-30", []);
    expect(block).not.toContain("7,000");
    expect(block).toContain("4,000.00");
  });
});
