import { describe, expect, it } from "vitest";
import { dayIn, expectedLines, expectedSaid, expectedState } from "./expected";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

// Invented data. 2026-05-16 is a Saturday.
const row = (id: string, date: string, total: number, type = "Revenue"): Transaction =>
  ({ id, recordNumber: 7, date, type, category: type === "Revenue" ? "Revenue" : "Spending", item: "Allowance", total, amount: total, toWallet: "Wallet A", fromWallet: "" }) as unknown as Transaction;

describe("money said to be coming", () => {
  it("reads the day from when it was said", () => {
    expect(dayIn("on sunday", "2026-05-16")).toBe("2026-05-17");
    expect(dayIn("tomorrow", "2026-05-16")).toBe("2026-05-17");
    expect(dayIn("on jan 5", "2026-12-20")).toBe("2027-01-05");
  });

  it("remembers each sum once, newest saying first", () => {
    const said = [
      { text: "i expect a 5000 allowance on sunday", day: "2026-05-16" },
      { text: "how much is safe today?", day: "2026-05-16" },
      { text: "expecting 5000 allowance on monday", day: "2026-05-17" },
    ];
    const e = expectedSaid(said, "2026-05-18");
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ amount: 500000, on: "2026-05-18", saidOn: "2026-05-17" });
  });

  it("finds the entry that brought it, and says when it has not come", () => {
    const e = expectedSaid([{ text: "i expect a 5000 allowance on sunday", day: "2026-05-16" }], "2026-05-20");
    const none = expectedState(e, [row("a", "2026-05-17", 500000, "Spending")], "2026-05-20");
    expect(none[0]!.arrived).toBeUndefined();
    expect(none[0]!.late).toBe(3);
    expect(expectedLines(none, formatMoney)[0]).toContain("has not come in");
    const came = expectedState(e, [row("b", "2026-05-18", 495000)], "2026-05-20");
    expect(came[0]!.arrived?.id).toBe("b");
    expect(expectedLines(came, formatMoney)[0]).toContain("It has arrived");
  });
});
