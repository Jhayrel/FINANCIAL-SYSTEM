import { describe, expect, it } from "vitest";
import { withWhoBefore, asHappened } from "./saidNow";

describe("a loan asked to be added", () => {
  it("is the borrowing or the lending itself, and nothing else is touched", () => {
    expect(asHappened("add a new loan from Ana 2000 to Wallet A")).toBe("I borrowed 2000 from Ana to Wallet A");
    expect(asHappened("record a 1,500 loan")).toBe("record a 1,500 loan");
    expect(asHappened("add a loan of 500 to Dan from cash")).toBe("I lent Dan 500 from cash");
    expect(asHappened("add loan from Ben Cruz 300")).toBe("I borrowed 300 from Ben Cruz");
    expect(asHappened("add a loan payment 300")).toBe("add a loan payment 300");
  });

  it("reads a withdrawal named by its noun, and a Tagalog verb typed apart", () => {
    expect(asHappened("atm withdrawal 2000 from Wallet A fee 18, then gave mom 500 cash")).toBe("withdrew 2000 from Wallet A fee 18, then gave mom 500 cash");
    expect(asHappened("nag withdraw ako ng 1000 sa wallet a tapos nag bayad ako ng 85")).toBe("withdraw ako ng 1000 sa wallet a tapos nagbayad ako ng 85");
    expect(asHappened("the withdrawal 2000 was wrong")).toBe("the withdrawal 2000 was wrong");
  });

  it("knows who gave, in Tagalog", () => {
    expect(asHappened("nagpadala si mama ng 2000 sa wallet a kahapon")).toBe("mama gave me 2000 sa wallet a kahapon");
    expect(asHappened("binigyan ako ni dan ng 500 cash")).toBe("dan gave me 500 cash");
    expect(asHappened("nagbigay sa akin si ana ng 300")).toBe("ana gave me 300");
    expect(asHappened("nagpadala ako ng 300 kay mama")).toBe("nagpadala ako ng 300 kay mama");
    expect(asHappened("nagpadala ako kay dan ng 300")).toBe("nagpadala ako kay dan ng 300");
  });

  it("knows who was paid back from the part before", () => {
    expect(withWhoBefore(["i borrowed 500 from carl wallet a", "paid 300 back cash"])).toEqual(["i borrowed 500 from carl wallet a", "paid my debt to carl 300 cash"]);
    expect(withWhoBefore(["lent dan 500 cash", "he paid back 200 wallet a"])).toEqual(["lent dan 500 cash", "dan paid me back 200 wallet a"]);
    expect(withWhoBefore(["lunch 95", "paid 300 back cash"])).toEqual(["lunch 95", "paid 300 back cash"]);
  });

  it("leaves out what is still in hand after it", () => {
    expect(asHappened("i spent 1650 cash on paper and still have 350")).toBe("i spent 1650 cash on paper");
    expect(asHappened("lunch 95, i have 200 left")).toBe("lunch 95");
    for (const said of ["i still have 350", "do i still have 350", "i have 200 left", "lunch 95 and i have 2 kids"]) expect([said, asHappened(said)]).toEqual([said, said]);
  });
});
