/**
 * Figures reached in visible steps, and figures said in thousands or
 * millions, are not flagged as made up (22 December 2026 review). Invented.
 */
import { describe, expect, it } from "vitest";

import { saidAsFigures, untracedFigures } from "./aiFigures";

describe("chained steps", () => {
  it("accepts a figure built from one the answer already reached", () => {
    const given = "Income PHP 20,000.00. Usual month PHP 12,000.00. Rent PHP 3,000.00.";
    // 20,000 − 12,000 = 8,000 (traced), then 8,000 − 3,000 = 5,000 (traced from the step before).
    const answer = "You would keep PHP 8,000.00 a month, and after rent PHP 5,000.00.";
    expect(untracedFigures(answer, given)).toEqual([]);
  });

  it("still flags a figure no step reaches", () => {
    const given = "Income PHP 20,000.00. Usual month PHP 12,000.00.";
    expect(untracedFigures("You would keep PHP 6,543.21.", given)).toContain(654321);
  });
});

describe("thousands and millions", () => {
  it("reads k, m and million as figures, with whole-number arithmetic", () => {
    expect(saidAsFigures("a 2.5m house")).toContain("PHP 2500000.00");
    expect(saidAsFigures("about 30k a month")).toContain("PHP 30000.00");
    expect(saidAsFigures("3 million pesos")).toContain("PHP 3000000.00");
  });
});
