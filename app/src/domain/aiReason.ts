/**
 * Why no model answered, said so it can be acted on.
 *
 * Under an answer worked out on the device stood "Answered on this device:
 * rate limit exceeded: free-models-per-min." and "the endpoint returned
 * 500." (23 December 2026): the provider's own words, true and no help. What
 * is worth saying is whether to wait, sign in, or go online. The provider's
 * words are kept in the log, for the Coder view.
 *
 * What the app or its server wrote for the owner already ("No provider is
 * configured. Set ...", "Not signed in, so ...") is left as it is.
 */

const PLAIN: readonly (readonly [RegExp, string])[] = [
  // Some models are back in a minute, so the minute is said even when one of them is done for the day.
  [/per[-\s]?min(?:ute)?\b|\b[TR]PM\b/i, "The AI service is busy. Try again in a minute."],
  [/per[-\s]?day\b|\bdaily\b|\b[TR]PD\b/i, "The AI's free limit for today is used up. It comes back tomorrow."],
  [/rate.?limit|too many requests|\b429\b|\bquota\b|overloaded|\bbusy\b/i, "The AI service is busy. Try again in a minute."],
  [/more than the models take/i, ""],
  [/\b413\b|\bbytes\b|too (?:large|big)|over the (?:limit|\d)/i, "That is more than the AI takes at once. Ask about less at a time."],
  [/\b401\b|^sign in\b|session (?:has )?expired|could not check who you are/i, "The AI needs you signed in. Sign in again, then try once more."],
  [/no ai endpoint/i, "There is no AI at this address. It works on the live site."],
  [/returned nothing|empty answer|not json|could not be read as/i, "The AI sent back nothing that could be used. Try again."],
  [/took too long|timed?\s?-?out|\babort/i, "The AI took too long to answer. Try again."],
  [/could not reach|failed to fetch|\bnetwork\b|\boffline\b/i, "The AI could not be reached. Check that you are online."],
  [/\b5\d\d\b|every model in the chain failed|unavailable|internal (?:server )?error/i, "The AI service had a problem on its side. Try again in a minute."],
];

/** A sentence written for a person: it ends as one and holds no codes. */
const readable = (said: string): boolean => /^[A-Z][^{}<>_]{8,220}[.!]$/.test(said) && !/https?:|\b[a-z]+-[a-z]+-[a-z]+\b/.test(said);

export function plainReason(reason: string | undefined): string {
  const said = (reason ?? "").trim();
  if (!said) return "No AI model answered.";
  if (/^(?:Not signed in|Stopped before|No provider is configured|No provider is offering|The providers offered)/i.test(said)) return said;
  for (const [is, plain] of PLAIN) if (is.test(said)) return plain || (said.split(" Tried:")[0] ?? said);
  return readable(said) ? said : "The AI did not answer. Try again.";
}
