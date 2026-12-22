/**
 * Every peso figure an answer states, checked back against the figures it
 * was given.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The rule this app runs on is that the model never does arithmetic. Every
 * total, balance and difference is worked out by the domain code and handed
 * over as a fact, and the model's job is to choose which of them matters and
 * say so in a sentence. Nothing enforced that.
 *
 * On 20 September 2026 the owner asked what was still owed after a payment
 * with interest inside it. The answer: "You still owe PHP 4,111.21 ... only
 * PHP 811.21 went toward the principal ... the remaining balance on that
 * specific loan is PHP 1,708.79." Three figures, none of them in the data,
 * all of them produced by the model adding and subtracting in prose. The
 * ledger's own answer was PHP 5,000.00 and it was sitting in the context the
 * whole time.
 *
 * A figure that cannot be traced is the one failure the owner cannot catch
 * by reading, because an invented peso amount looks exactly like a real one.
 *
 * ── What counts as traced ──────────────────────────────────────────────────
 *
 * Either the figure is in the data word for word, or it is one step from two
 * figures that are: a + b, or a − b. One step, because that is what an honest
 * sentence does ("net worth of PHP 1,024,251.32 plus the PHP 5,000.00 debt")
 * and a chain of steps is how the PHP 1,708.79 above was reached, each step
 * built on the last invented one.
 *
 * ── What is done about it ──────────────────────────────────────────────────
 *
 * Nothing is rewritten and nothing is hidden. The app's rule for every other
 * check is that it reports and never corrects, because a silent fix is a
 * second guess on top of the first. The untraced figures are named under the
 * answer, so "how do you know that?" has an answer every time: either the
 * app worked it out, or it says plainly that it did not.
 */

/**
 * A peso figure, in any of the shapes the model writes them.
 *
 * A bare number followed by what it counts ("3,941 entries", "1,200 rows")
 * or a record number ("#3,948") is a count, not money: "3,941 entries" was
 * flagged as PHP 3,941.00 that the app had not worked out (19 October 2026),
 * and so was "**3,941** ledger entries", bold and with a word between.
 *
 * "PHP 1,234.56", "₱1,234.56", "-PHP 33,478.39", "PHP -33,478.39", and the
 * bare "1,234.56" that turns up inside a sentence already talking about
 * pesos. A minus sign is part of the figure: an answer about an overdraft
 * says PHP -33,478.39 and the data says the same.
 */
const FIGURE =
  /(?:[-\u2212]\s*)?(?:php|₱)\s*(?:[-\u2212]\s*)?\d[\d,]*(?:\.\d{1,2})?|(?<![\d.,#])\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?(?![\d.,])(?!\**\s*(?:[a-z]+\s+)?(?:entries|entry|records?|rows?|items?|transactions?|movements?|times|days?|weeks?|months?|years?|people|persons?|pcs|pieces)\b)/gi;

/**
 * The owner's own figures, written the way the figure reader reads them.
 *
 * "can I allocate 2k", "I have 5000": a figure the owner said is given,
 * however they wrote it, so an answer that repeats it is not flagged.
 */
export function saidAsFigures(said: string): string {
  /*
   * "2 million each" and "4million pesos worth of land" are figures the owner
   * set, as "8k" is (21 December 2026): an answer repeating PHP 2,000,000.00
   * was told it was not in the records.
   */
  return [...said.matchAll(/(?<![\d.,])(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k|m(?:il(?:lion)?)?|million)?(?![\d.,a-z])/gi)]
    .map((m) => {
      const n = Number((m[1] ?? "").replace(/,/g, ""));
      if (!Number.isFinite(n) || n <= 0) return "";
      const times = !m[2] ? 1 : /^k$/i.test(m[2]) ? 1_000 : 1_000_000;
      const c = Math.round(n * 100) * times;
      return `PHP ${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
    })
    .filter(Boolean)
    .join(" ");
}

/** The centavos in one matched token, or null when it is not a figure. */
function centavosOf(token: string): number | null {
  const negative = /[-\u2212]/.test(token);
  const digits = token.replace(/[^\d.]/g, "");
  if (digits === "") return null;

  const [whole = "", part = ""] = digits.split(".");
  if (whole === "" && part === "") return null;

  const pesos = Number(whole || "0");
  const centavos = Number((part + "00").slice(0, 2) || "0");
  if (!Number.isFinite(pesos) || !Number.isFinite(centavos)) return null;

  const total = pesos * 100 + centavos;
  return negative ? -total : total;
}

/**
 * Every peso figure in a block of text, as integer centavos.
 *
 * Used on both sides: on what the model wrote, and on everything it was
 * given. Both go through the same reader so a figure written "₱5,000.00" in
 * one and "PHP 5,000.00" in the other is the same figure.
 */
export function figuresIn(text: string): number[] {
  const found: number[] = [];
  for (const match of text.matchAll(FIGURE)) {
    const value = centavosOf(match[0]);
    if (value !== null) found.push(value);
  }
  return found;
}

/**
 * Figures the answer states that the data does not support.
 *
 * Returns them in the order they were written, without repeats, as integer
 * centavos. An empty list means every figure in the answer can be pointed
 * at, which is the normal case and the one that prints nothing.
 */
export function untracedFigures(
  answer: string,
  given: string,
  /** What the app worked out for this question, which a step may reach into as well as the answer (`near` below). */
  worked = "",
): readonly number[] {
  const known = new Set([...figuresIn(given), ...figuresIn(worked)].map(Math.abs));
  if (known.size === 0) return [];
  const near = new Set(figuresIn(worked).map(Math.abs));

  /**
   * One step from two known figures.
   *
   * For each known figure a, the answer is reached if the data also holds
   * what is left over: f − a for a sum, or a − f for a difference. A set
   * lookup each way, so this stays a handful of lookups per figure rather
   * than every pair of a long context.
   */
  /*
   * With many figures given, one of the two must be in the answer itself,
   * so the step can be seen. Any pair from the chat's whole context let
   * "PHP 4,500.00 for the urgent invitation", a figure nobody said, through
   * on 3 October 2026: with hundreds of figures, nearly any figure is one
   * step from two of them. A short context keeps the step it always had.
   */
  /*
   * And the other part must be written too, or be in what the app worked out
   * for this question. "Food PHP 8,470.00, against PHP 1,417.00 last month,
   * an increase of PHP 7,053.00" (21 October 2026): September's food was
   * PHP 3,374.00, and both made-up figures got through, 1,417 as 2,475 less
   * a PHP 1,058.00 somewhere among the rows and 7,053 as 8,470 less the
   * invented 1,417. Two parts in the answer, or one in the answer and one
   * the app worked out for the question, is a step that can be seen.
   */
  const written = new Set(figuresIn(answer).map(Math.abs));
  const crowded = known.size > 40;
  const seenPart = (b: number): boolean => known.has(b) && (written.has(b) || near.has(b));
  const oneStepAway = (f: number): boolean => {
    for (const a of known) {
      if (crowded && (!written.has(a) || a === f)) continue;
      if (crowded ? seenPart(f - a) || seenPart(a - f) : known.has(f - a) || known.has(a - f)) return true;
    }
    return false;
  };

  const out: number[] = [];
  const seen = new Set<number>();

  for (const raw of figuresIn(answer)) {
    const f = Math.abs(raw);
    /*
     * Nothing hangs on a small round number. "the last 3 days", "2 entries",
     * "PHP 50.00" as a figure of speech: a guard that fires on those is a
     * guard nobody reads. Under a hundred pesos, and whole, is left alone.
     */
    if (f < 10_000 && f % 100 === 0) continue;
    if (seen.has(f)) continue;
    seen.add(f);

    if (known.has(f)) continue;
    if (oneStepAway(f)) {
      // Reached in a step the answer shows, so the next step may build on it.
      known.add(f);
      continue;
    }
    out.push(raw);
  }

  /*
   * A chain of steps, each one written. "PHP 3,000.00 allowance and PHP
   * 9,000.00 salary" makes PHP 12,000.00, and PHP 12,000.00 less the usual
   * PHP 11,500.00 leaves PHP 500.00: two steps, both in the answer, and the
   * second was named as "not in your records" (21 December 2026) because
   * only one step from a given figure was allowed. A figure left over is
   * tried again once the others it may build on are reached, so every step
   * still has to be visible; nothing is reached from a figure nobody wrote.
   */
  for (let pass = 0; pass < 3 && out.length > 0; pass += 1) {
    const before = out.length;
    for (let i = out.length - 1; i >= 0; i -= 1) {
      const f = Math.abs(out[i] ?? 0);
      if (oneStepAway(f)) {
        known.add(f);
        out.splice(i, 1);
      }
    }
    if (out.length === before) break;
  }

  return out;
}

/**
 * The line that goes under an answer carrying figures the app did not work
 * out, or "" when every figure checks out.
 *
 * Deliberately not an accusation and not a correction. It says which figures
 * the data does not hold and leaves the reading to the owner, the same way
 * the integrity checks report rather than change anything.
 */
export function untracedNote(answer: string, given: string, money: (c: number) => string, worked = ""): string {
  const loose = untracedFigures(answer, given, worked);
  if (loose.length === 0) return "";

  const list = loose.map(money).join(", ");
  return loose.length === 1
    ? `${list} is not a figure this app worked out. Check it before you rely on it.`
    : `${list} are not figures this app worked out. Check them before you rely on them.`;
}
