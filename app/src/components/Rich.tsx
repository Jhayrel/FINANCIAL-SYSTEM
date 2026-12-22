/**
 * An answer, with the structure it was written with.
 *
 * ── Why this is a shared component and not a helper inside one screen ──────
 *
 * It lived inside `AskPanel`, so the chat was the only place a model answer
 * was parsed. Everywhere else printed the text raw, and the owner saw the
 * markers: "**Check for any large Gcash outflows or fees that were not
 * entered**" on the investigation panel, 26 September 2026, asterisks and
 * all. The model writes the same way wherever it is asked; only one screen
 * was reading it.
 *
 * Parsed rather than stripped, then rendered as real elements: no asterisk
 * reaches the screen, which is what the no-Markdown rule was protecting, and
 * a four month comparison gets a line per month instead of one long
 * sentence. Nothing here builds HTML from the model's text: `readRich`
 * returns data and this turns it into React elements.
 */

import { useContext } from "react";

import { readRich, type Segment } from "../domain/richText";
import { EntryPeekContext, EntryRow, RefText, useEntryLine } from "./EntryRefs";

/**
 * "PHP 1,250.40" as the app writes money everywhere else, "₱1,250.40". The
 * model is given figures as PHP and writes them back that way (owner's
 * screenshots, 17 December 2026). Shown only: the words checked against the
 * ledger are left as they came.
 */
export function withPeso(text: string): string {
  return text.replace(/\bPHP\s?(?=[\u2212-]?\d)/g, "₱");
}

/** A run of words, bold where it was written bold, with each entry it names a button. */
function Spans({ spans }: { spans: readonly Segment[] }) {
  return (
    <>
      {spans.map((span, k) =>
        span.bold ? (
          <strong key={k}>
            <RefText text={span.text} />
          </strong>
        ) : (
          <RefText key={k} text={span.text} />
        ),
      )}
    </>
  );
}

/** One line of a list: the entry's own row when the line is an entry and nothing else, its words otherwise. */
function Item({ spans, size }: { spans: readonly Segment[]; size: string }) {
  const peek = useContext(EntryPeekContext);
  const entry = useEntryLine(spans.map((s) => s.text).join(""));
  if (peek && entry) {
    return (
      <li className="fms-richentry">
        <EntryRow row={entry.found.row} debts={peek.debts} note={entry.note || undefined} onOpen={() => peek.open(entry.found.row.id)} />
      </li>
    );
  }
  return (
    <li className={size}>
      <Spans spans={spans} />
    </li>
  );
}

export function Rich({ text: given, size = "t-caption" }: { text: string; size?: "t-caption" | "t-body" }) {
  const text = withPeso(given);
  const blocks = readRich(text);

  // Nothing parsed: show it exactly as it came, rather than nothing at all.
  if (blocks.length === 0) {
    return (
      <p className={size} style={{ margin: 0, whiteSpace: "pre-wrap" }}>
        <RefText text={text} />
      </p>
    );
  }

  return (
    <div className="fms-rich">
      {blocks.map((block, i) =>
        block.kind === "list" ? (
          block.ordered ? (
            // Numbered as the model numbered it: a ranking keeps its order and its numbers.
            <ol
              key={i}
              className="fms-richlist fms-richlist--ordered"
              // The counter starts where the model's numbering did ("3." after a paragraph).
              {...(block.start ? { start: block.start, style: { counterReset: `fms-rich ${block.start - 1}` } } : {})}
            >
              {block.items.map((item, j) => (
                <Item key={j} spans={item} size={size} />
              ))}
            </ol>
          ) : (
            <ul key={i} className="fms-richlist">
              {block.items.map((item, j) => (
                <Item key={j} spans={item} size={size} />
              ))}
            </ul>
          )
        ) : (
          <p key={i} className={size} style={{ margin: 0 }}>
            <Spans spans={block.spans} />
          </p>
        ),
      )}
    </div>
  );
}
