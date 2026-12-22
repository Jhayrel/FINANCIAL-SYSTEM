/**
 * A scenario stays in mind until the owner leaves it (owner, 21 December
 * 2026: "Also it struggles with memory"). Invented figures.
 */
import { describe, expect, it } from "vitest";

import { keepInMind } from "./memory";

describe("the scenario in play", () => {
  it("pins the what-if and its follow-ups", () => {
    const block = keepInMind([], [
      { role: "you", text: "What if I earn 30k a month starting January?" },
      { role: "assistant", text: "You would keep PHP 18,000.00 a month." },
      { role: "you", text: "then what if rent is 5k in that case" },
    ]);
    expect(block).toContain("The scenario they are running, still in play");
    expect(block).toContain("What if I earn 30k a month starting January?");
    expect(block).toContain("then what if rent is 5k in that case");
  });

  it("pins nothing when nothing was imagined", () => {
    const block = keepInMind([], [
      { role: "you", text: "how much did I spend on food this week" },
      { role: "assistant", text: "PHP 640.00." },
    ]);
    expect(block).not.toContain("The scenario they are running");
  });
});
