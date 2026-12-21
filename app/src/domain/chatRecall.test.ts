import { describe, expect, it } from "vitest";
import { asksRecall, recallFrom, recallWords } from "./chatRecall";

const today = "2026-12-21";
const dayOf = (at: string): string => at.slice(0, 10);
const timeOf = (at: string): string => at.slice(11, 16);

describe("asksRecall", () => {
  it("reads the owner's question and close ones", () => {
    expect(asksRecall("Do you remember what we talked yesterday?", today)).toBe("2026-12-20");
    expect(asksRecall("what did I ask you today", today)).toBe(today);
    expect(asksRecall("can you recall what we discussed 3 days ago?", today)).toBe("2026-12-18");
  });
  it("leaves entries and plain talk alone", () => {
    expect(asksRecall("I forgot to tell you I spent 50 yesterday on food", today)).toBeNull();
    expect(asksRecall("remember to pay the water bill", today)).toBeNull();
    expect(asksRecall("what can I spend today?", today)).toBeNull();
  });
});

describe("recallFrom and recallWords", () => {
  const messages = [
    { at: "2026-12-20T02:10:00Z", role: "you" as const, text: "how much is left for food?" },
    { at: "2026-12-20T02:10:05Z", role: "assistant" as const, text: "₱300.00 is left." },
    { at: "2026-12-20T09:00:00Z", role: "you" as const, text: "I spent 40 on snacks\n(They say this was cash.)" },
    { at: "2026-12-21T01:00:00Z", role: "you" as const, text: "good morning" },
  ];
  it("says the owner's own words for that day, oldest first, and nothing the app added", () => {
    const r = recallFrom(messages, "2026-12-20", dayOf, timeOf);
    expect(r.asked.map((a) => a.text)).toEqual(["how much is left for food?", "I spent 40 on snacks"]);
    const words = recallWords(r, today, (d) => d);
    expect(words).toContain("Yesterday, 2026-12-20 you asked 2 things");
    expect(words).toContain('- 02:10: "how much is left for food?"');
  });
  it("says plainly when nothing was said", () => {
    expect(recallWords(recallFrom(messages, "2026-12-19", dayOf, timeOf), today, (d) => d)).toContain("Nothing was said in this chat on 2026-12-19");
  });
});
