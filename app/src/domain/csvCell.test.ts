/** Every CSV cell safe to open in a spreadsheet (8 December 2026 review). */
import { describe, expect, it } from "vitest";

import { csvCell, csvPesos } from "./csvCell";

describe("a CSV cell", () => {
  it("keeps a formula from running", () => {
    expect(csvCell('=HYPERLINK("http://example.com","Tap")')).toBe(`"'=HYPERLINK(""http://example.com"",""Tap"")"`);
    expect(csvCell("+63 917 000 0000")).toBe("'+63 917 000 0000");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("- groceries")).toBe("'- groceries");
  });
  it("leaves numbers and plain text alone", () => {
    expect(csvCell("-12.50")).toBe("-12.50");
    expect(csvCell(42)).toBe("42");
    expect(csvCell("Food, snacks")).toBe('"Food, snacks"');
  });
  it("writes money from centavos exactly", () => {
    expect(csvPesos(123450)).toBe("1234.50");
    expect(csvPesos(-5)).toBe("-0.05");
    expect(csvPesos(0)).toBe("0.00");
    expect(csvPesos(100_000_000_000)).toBe("1000000000.00");
  });
});
