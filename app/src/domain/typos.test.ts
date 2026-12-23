/**
 * The owner's own misspellings, 26 September 2026: "chnage the budget last
 * month" and "add it to sseptember to december". Each lost the word a rule
 * needed and fell through to the wrong reader.
 */

import { describe, expect, it } from "vitest";

import { meant, withCommandWordsFixed } from "./typos";

describe("command words spelled the way they were meant", () => {
  it("fixes the two from the record", () => {
    expect(withCommandWordsFixed("chnage the budget last month")).toBe("change the budget last month");
    expect(withCommandWordsFixed("how about add it to sseptember to december")).toBe("how about add it to september to december");
  });

  it("fixes the ordinary ones", () => {
    for (const [typed, want] of [
      ["buget", "budget"],
      ["budjet", "budget"],
      ["delte", "delete"],
      ["resotre", "restore"],
      ["udpate", "update"],
      ["octber", "october"],
      ["decmber", "december"],
      ["untill", "until"],
    ]) {
      expect(meant(typed as string), typed).toBe(want);
    }
  });

  it("leaves real words that sit one keystroke away alone", () => {
    for (const word of ["charge", "chance", "expert", "remote", "apple", "reset", "event", "mouth"]) {
      expect(meant(word), word).toBe(word);
    }
  });

  it("never touches a figure", () => {
    expect(withCommandWordsFixed("set budjet to 8,814.58 for octber")).toBe("set budget to 8,814.58 for october");
  });

  it("leaves short words alone, where one keystroke is usually another word", () => {
    expect(meant("edt")).toBe("edt");
    expect(meant("bin")).toBe("bin");
  });
});

describe("a short month word the word before explains (27 October 2026)", () => {
  it("reads next moth as next month", () => {
    expect(withCommandWordsFixed("does my plan next moth and my budget align")).toBe("does my plan next month and my budget align");
    expect(withCommandWordsFixed("this mnth")).toBe("this month");
    // A moth on its own is a moth.
    expect(withCommandWordsFixed("a moth in my wallet")).toBe("a moth in my wallet");
  });
});

describe("an everyday word one keystroke from a command word (23 December 2026)", () => {
  it("is left as it was typed: pending is not spending", () => {
    for (const s of ["mark my last food entry as pending", "does it match", "even though it is late", "speeding ticket 1500", "bought merch 500", "how many backups do I have", "delete my chats", "a thorough recovery"]) expect(withCommandWordsFixed(s)).toBe(s);
  });

  it("and what is mistyped still is not", () => {
    expect(withCommandWordsFixed("my spendng this mnth")).toBe("my spending this month");
  });
});
