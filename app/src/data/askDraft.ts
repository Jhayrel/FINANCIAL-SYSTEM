/**
 * What is typed in the assistant's box and not sent yet.
 *
 * There is one conversation, and its box is drawn in three places: the AI
 * tab, the chat that floats at a computer, and the one beside the Add form.
 * Only one is ever on screen, and going from one to the other (another
 * screen, a tablet turned on its side) emptied what was being typed. So did
 * a refresh, such as the one that brings a new version while you are in the
 * bank's app looking up the amount.
 *
 * For this tab only: half a message from last week is not worth finding.
 */
const KEY = "fms.chat.draft";
let kept: string | null = null;

export function keptDraft(): string {
  if (kept === null) {
    try {
      kept = window.sessionStorage.getItem(KEY) ?? "";
    } catch {
      kept = "";
    }
  }
  return kept;
}

export function keepDraft(text: string): void {
  if (text === kept) return;
  kept = text;
  try {
    if (text) window.sessionStorage.setItem(KEY, text);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Kept for this page, which is most of what it is for.
  }
}
