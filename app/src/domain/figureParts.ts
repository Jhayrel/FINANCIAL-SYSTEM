/**
 * Words cut at the figures a browser would break in two.
 *
 * Text wraps and figures never do (style guide F2). A line may end between a
 * minus and the peso sign, so a narrow panel read "This puts Wallet A at −"
 * and, a line down, "₱500.00": a debt read as money. Every other part of a
 * figure holds together by itself, so only the signed ones are picked out.
 */
export interface FigurePart {
  readonly text: string;
  /** A figure, to be kept on one line. */
  readonly whole: boolean;
}

const SIGNED = /([\u2212-]₱\d[\d,]*(?:\.\d+)?)/;

export function figureParts(text: string): readonly FigurePart[] {
  if (!SIGNED.test(text)) return [{ text, whole: false }];
  return text
    .split(new RegExp(SIGNED, "g"))
    .map((part, i) => ({ text: part, whole: i % 2 === 1 }))
    .filter((part) => part.text !== "");
}
