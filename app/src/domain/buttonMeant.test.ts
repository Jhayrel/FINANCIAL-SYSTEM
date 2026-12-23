import { describe, expect, it } from "vitest";

import { buttonMeant } from "./buttonMeant";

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
