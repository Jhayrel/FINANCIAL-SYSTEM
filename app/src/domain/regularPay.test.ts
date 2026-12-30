import { describe, expect, it } from "vitest";
import { regularPay } from "./regularPay";
import type { Transaction } from "./types";

const income = (date: string, total: number, item = "Side Work", over: Partial<Transaction> = {}): Transaction =>
  ({ id: `${item}${date}${total}`, recordNumber: 1, date, type: "Revenue", category: "", item, description: "", fromWallet: "", toWallet: "Wallet A", amount: total, fee: 0, total, remarks: "", ...over }) as Transaction;

const PAY = [income("2026-06-03", 900_000), income("2026-07-02", 900_000), income("2026-08-02", 900_000)];

describe("money that comes round every month", () => {
  it("is the same source, about the same amount, about the same day, three months running", () => {
    expect(regularPay(PAY, "2026-08-23")).toEqual({ item: "Side Work", amount: 900_000, dates: ["2026-06-03", "2026-07-02", "2026-08-02"], next: "2026-09-02", late: false });
  });

  it("is nothing with two months of it, or when one month is missing", () => {
    expect(regularPay(PAY.slice(1), "2026-08-23")).toBeNull();
    expect(regularPay([income("2026-05-02", 900_000), PAY[1]!, PAY[2]!], "2026-08-23")).toBeNull();
  });

  it("is nothing when the amounts are not about the same", () => {
    expect(regularPay([income("2026-06-03", 400_000), PAY[1]!, PAY[2]!], "2026-08-23")).toBeNull();
    expect(regularPay([income("2026-06-03", 850_000), PAY[1]!, PAY[2]!], "2026-08-23")?.amount).toBe(900_000);
  });

  it("goes by the largest that comes round, and never by interest or an opening balance", () => {
    const interest = ["2026-06-01", "2026-07-01", "2026-08-01"].map((d) => income(d, 990_000, "Bank interest"));
    const opening = ["2026-06-05", "2026-07-05", "2026-08-05"].map((d) => income(d, 990_000, "Salary", { category: "Opening" }));
    const small = ["2026-06-10", "2026-07-10", "2026-08-10"].map((d) => income(d, 60_000, "Gifts"));
    expect(regularPay([...interest, ...opening, ...small, ...PAY], "2026-08-23")?.item).toBe("Side Work");
  });

  it("is late once its usual day has passed, and is let go after five days", () => {
    expect(regularPay(PAY, "2026-09-05")).toMatchObject({ next: "2026-09-05", late: true });
    expect(regularPay(PAY, "2026-09-08")).toBeNull();
  });

  it("goes over the end of a year, and lands on a short month's last day", () => {
    const monthEnd = [income("2026-10-31", 900_000), income("2026-11-30", 900_000), income("2026-12-31", 900_000)];
    expect(regularPay(monthEnd, "2027-01-10")?.next).toBe("2027-01-31");
    const januaryEnd = [income("2026-11-30", 900_000), income("2026-12-31", 900_000), income("2027-01-31", 900_000)];
    expect(regularPay(januaryEnd, "2027-02-10")?.next).toBe("2027-02-28");
  });

  it("is not waited for in the month they said it will not come", () => {
    const gone = { what: "salary", month: { year: 2026, month: 9 } };
    expect(regularPay(PAY, "2026-08-23", gone)).toBeNull();
    expect(regularPay(PAY, "2026-08-23", { ...gone, month: { year: 2026, month: 10 } })?.item).toBe("Side Work");
    const allowance = ["2026-06-10", "2026-07-10", "2026-08-10"].map((d) => income(d, 300_000, "Allowance"));
    expect(regularPay([...PAY, ...allowance], "2026-08-23", gone)?.item).toBe("Allowance");
    expect(regularPay([...PAY, ...allowance], "2026-08-23", { ...gone, what: "baon" })?.item).toBe("Side Work");
  });
});
