import { describe, expect, it } from "vitest";
import { wantsChatCleared } from "./recall";

describe("clearing the chat, said in words", () => {
  it.each(["clear the chat", "Clear this conversation", "please clear the chat", "can you clear my chat?", "delete this conversation", "reset the chat", "new chat", "start a new conversation", "clear chat."])("%s", (said) => {
    expect(wantsChatCleared(said)).toBe(true);
  });

  // Each of these names something else, or only mentions the chat.
  it.each([
    "clear Ana's 50 in the chat",
    "delete the message about food",
    "delete my last entry",
    "clear my budget",
    "how do I clear the chat?",
    "clear all the cards",
    "new chat about my budget",
    "delete the chat pdf 250 cash",
    "clear",
    "reset my budget",
  ])("not: %s", (said) => {
    expect(wantsChatCleared(said)).toBe(false);
  });
});
