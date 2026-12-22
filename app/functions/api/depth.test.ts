/** The line that says how much a chat answer should say (owner, 21 December 2026). */
import { describe, expect, it } from "vitest";

import { depthFor } from "./ai";

describe("depthFor", () => {
  it("asks for a full worked answer when the app says full", () => {
    expect(depthFor("chat", "full")).toMatch(/^How much to write: a full, worked answer/);
  });
  it("falls back to normal for anything it does not know", () => {
    expect(depthFor("chat", "enormous")).toBe(depthFor("chat", "normal"));
    expect(depthFor("chat", undefined)).toBe(depthFor("chat", "normal"));
  });
  it("is only for the chat", () => {
    expect(depthFor("receipt", "full")).toBe("");
  });
});
