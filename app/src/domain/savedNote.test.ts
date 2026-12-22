/** What the trail says when a file is saved. Invented sheets. */
import { describe, expect, it } from "vitest";

import { savedFileNote } from "../data/download";
import { sheetSavedNote, trailSavedNote } from "./savedNote";

const sheet = (lines: number, subject = "") => ({
  title: "Account statement",
  subject,
  period: "January to March 2026",
  lines: Array.from({ length: lines }, () => ({}) as never),
});

describe("the trail line for a saved file", () => {
  it("names the statement, whose it is, the period, the format and how many entries", () => {
    expect(sheetSavedNote(sheet(12, "Cash"), "pdf")).toBe("Saved the Account statement for Cash, January to March 2026, as a PDF: 12 entries.");
    expect(sheetSavedNote(sheet(1), "csv")).toBe("Saved the Account statement, January to March 2026, as a CSV spreadsheet: 1 entry.");
    expect(sheetSavedNote(sheet(0), "pdf")).toBe("Saved the Account statement, January to March 2026, as a PDF: nothing in that period.");
  });

  it("says which part went out, plans as plans, and when the chat asked", () => {
    expect(sheetSavedNote(sheet(3), "pdf", { part: "budget" })).toBe("Saved the budget view of the Account statement, January to March 2026, as a PDF.");
    expect(sheetSavedNote(sheet(3), "pdf", { part: "both" })).toBe("Saved the Account statement, January to March 2026, as a PDF, with its budget view: 3 entries.");
    expect(sheetSavedNote(sheet(2), "csv", { plans: true, from: "chat" })).toBe("Saved the Account statement, January to March 2026, as a CSV spreadsheet: 2 plans. Asked in the chat.");
  });

  it("the trail's own PDF, and any other file by its format and name", () => {
    expect(trailSavedNote(42, "Everyone, all changes")).toBe("Saved the activity trail as a PDF: 42 changes (everyone, all changes).");
    expect(trailSavedNote(1, "", "chat")).toBe("Saved the activity trail as a PDF: 1 change. Asked in the chat.");
    expect(trailSavedNote(7, "Assistant, added", "screen", "csv")).toBe("Saved the activity trail as a spreadsheet: 7 changes (assistant, added).");
    expect(savedFileNote("x.pdf", "application/pdf")).toBe("Saved a PDF, x.pdf, on this device.");
    expect(savedFileNote("x.csv", "text/csv;charset=utf-8")).toBe("Saved a CSV spreadsheet, x.csv, on this device.");
  });
});
