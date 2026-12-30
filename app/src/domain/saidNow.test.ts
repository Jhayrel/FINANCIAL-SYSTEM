import { describe, expect, it } from "vitest";
import { asHappened } from "./saidNow";

describe("a loan asked to be added", () => {
  it("is the borrowing or the lending itself, and nothing else is touched", () => {
    expect(asHappened("add a new loan from Ana 2000 to Wallet A")).toBe("I borrowed 2000 from Ana to Wallet A");
    expect(asHappened("record a 1,500 loan")).toBe("record a 1,500 loan");
    expect(asHappened("add a loan of 500 to Dan from cash")).toBe("I lent Dan 500 from cash");
    expect(asHappened("add loan from Ben Cruz 300")).toBe("I borrowed 300 from Ben Cruz");
    expect(asHappened("add a loan payment 300")).toBe("add a loan payment 300");
  });
});
