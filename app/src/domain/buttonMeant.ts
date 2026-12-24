/**
 * A button under the newest answer, meant by words: "do it", "yes please",
 * "no", or the button's own label typed.
 *
 * 23 December 2026 sweep: "can I transfer 1000 to savings?" was answered with
 * "Make this transfer" under it, and "ok do it" and "make this transfer" both
 * went to the model, which can press nothing.
 */
export interface MeantButton {
  readonly label: string;
  /** What pressing it says; empty for the one that leaves things as they are. */
  readonly words: string;
}

const flat = (t: string): string => t.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
const POLITE = String.raw`(?:\s+(?:please|pls|na|po|then|now|thanks?|thank\s+you|nga|lang|salamat))*`;
/** "Ok" alone is only heard; "ok do it" is a yes. */
const YES = new RegExp(String.raw`^(?:(?:ok(?:ay)?|alright|sige|please|pls)\s+)*(?:(?:yes|yeah|yep|yup|sure|oo|opo|sige|tama)(?:\s+(?:do\s+(?:it|that|so)|go\s+(?:ahead|for\s+it)|please\s+do))?|do\s+(?:it|that|so)|go\s+(?:ahead|for\s+it)|please\s+do|proceed|gawin\s+mo|make\s+it\s+so)${POLITE}$`);
const NO = new RegExp(String.raw`^(?:(?:ok(?:ay)?|oh|ay)\s+)*(?:no|nope|nah|not\s+now|not\s+yet|never\s*mind|nvm|leave\s+it(?:\s+as\s+it\s+is)?|don'?t(?:\s+do\s+(?:it|that))?|hindi|wag|huwag)${POLITE}$`);

/**
 * Which button the words press. A yes is taken only when one button does
 * something (with more, which one is asked), and never when a model's own
 * question (`asked`) is what it may be answering. A no with no button of its
 * own gives one that changes nothing. "To Savings Bank" may be said by its
 * account alone.
 */
export function buttonMeant(said: string, buttons: readonly MeantButton[], asked: string): MeantButton | "which" | null {
  const t = flat(said);
  if (!t || buttons.length === 0) return null;
  const bare = (s: string): string => s.replace(/^(?:from|to)\s+/, "");
  const named = buttons.find((b) => flat(b.label) === t) ?? (buttons.every((b) => /^(?:From|To) /.test(b.label)) ? buttons.find((b) => bare(flat(b.label)) === bare(t)) : undefined);
  if (named) return named;
  if (/\?["*\s]*$/.test(asked)) return null;
  const real = buttons.filter((b) => b.words !== "");
  if (YES.test(t)) return real.length === 1 ? real[0]! : real.length > 1 ? "which" : null;
  if (NO.test(t)) return buttons.find((b) => b.words === "") ?? (real.length > 0 ? { label: said.trim(), words: "" } : null);
  return null;
}

/**
 * "Do it", "go ahead", "sige, gawin mo": a go-ahead with nothing named. Its
 * "it" is what was proposed, never the entry or the chart above it: "do it"
 * after what Food came to explained one Food entry (24 December 2026).
 */
export const goesAhead = (said: string): boolean =>
  /^(?:(?:ok(?:ay)?|yes|yeah|yep|sure|sige|oo|please|pls|then|now|so|alright|fine|can\s+you|just)[\s,]+)*(?:do\s+(?:it|that|this)|go\s+ahead|go\s+for\s+it|proceed|make\s+it\s+happen|gawin\s+mo|ituloy\s+mo)(?:[\s,]+(?:please|pls|now|then|na|for\s+me|and\s+do\s+it))*[.!\s]*$/i.test(said.trim());

/** Said to a go-ahead when no model answers and nothing in the chat is waiting for one. */
export const NOTHING_WAITS =
  'Nothing here is waiting for a yes, so nothing was done. Say what to do in full, like "limit food to 3000" or "50 lunch cash", and I make the card for it.';
