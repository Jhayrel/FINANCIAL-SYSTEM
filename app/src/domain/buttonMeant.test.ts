import { describe, expect, it } from "vitest";

import { buttonMeant, goesAhead } from "./buttonMeant";

const move = { label: "Make this transfer", words: "transfer 1000 from Wallet B to Savings Bank" };
const three = [{ label: "Add ₱500.00, ₱1,300.00 in all", words: "add 500 more" }, { label: "Make it ₱500.00", words: "make it 500" }, { label: "Leave it as it is", words: "" }];

describe("a button said in words", () => {
  it("is pressed by a yes, or by its own label", () => {
    for (const said of ["do it", "ok do it", "Yes please", "go ahead", "sige", "sure, go ahead", "make this transfer", "Make this transfer!"]) expect(buttonMeant(said, [move], ""), said).toEqual(move);
  });
  it("is not pressed by a word that only shows it was heard, or by anything else", () => {
    for (const said of ["ok", "thanks", "yes but from cash", "do it tomorrow", "how much is in cash", ""]) expect(buttonMeant(said, [move], ""), said).toBeNull();
  });
  it("is left to them when there is more than one to choose from", () => {
    expect(buttonMeant("do it", three, "")).toBe("which");
    const accounts = [{ label: "To Savings Bank", words: "transfer 500 from Cash to Savings Bank" }, { label: "To Reserve", words: "transfer 500 from Cash to Reserve" }];
    expect(buttonMeant("savings bank", accounts, "")).toEqual(accounts[0]);
    expect(buttonMeant("to reserve", accounts, "")).toEqual(accounts[1]);
    expect(buttonMeant("add ₱500.00, ₱1,300.00 in all", three, "")).toEqual(three[0]);
    expect(buttonMeant("no", three, "")).toEqual(three[2]);
  });
  it("leaves things as they are on a no", () => {
    for (const said of ["no", "no thanks", "not now", "never mind", "wag na", "leave it"]) expect(buttonMeant(said, [move], ""), said).toMatchObject({ words: "" });
  });
  it("does not answer a question the model asked with a button beside it", () => {
    expect(buttonMeant("yes", [move], "Do you want to see July too?")).toBeNull();
    expect(buttonMeant("make this transfer", [move], "Do you want to see July too?")).toEqual(move);
  });
});

describe("a go-ahead with nothing named", () => {
  it("is about what was proposed, never the entry or the chart above it", () => {
    for (const said of ["do it", "Ok do it", "go ahead", "yes, go ahead please", "sige gawin mo na", "proceed", "do that for me"]) expect(goesAhead(said), said).toBe(true);
  });
  it("is not a message that says what to do, or a bare yes", () => {
    for (const said of ["do it for food", "yes", "how do i do it", "add it", "did it", "do it tomorrow", "don't do it", "go ahead and add 500 lunch"]) expect(goesAhead(said), said).toBe(false);
  });
});
