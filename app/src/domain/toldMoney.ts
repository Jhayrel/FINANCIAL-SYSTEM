/**
 * Money told as moved, whatever other words stand in the sentence.
 *
 * "My friend send me 300 in Wallet A for my birthday gift" was answered with
 * a statement of the account, because "send me" is how a file is asked for,
 * and "paid 50 to print my thesis", "bought a file case 45" and "bought a
 * chart for my room 120" with a statement or a drawing, for one word each
 * (29 December 2026). What a sentence does decides it: money that moved, with
 * its figure, is something to record, and a file or a picture is only made
 * when one is asked for.
 */
import { isPlan, isQuestion, saysItHappened } from "./intent";
import { asHappened } from "./saidNow";

/** Asked for, at the start of the message or of a part of it. */
const LEADS = String.raw`(?:(?:hi|hello|hey|ok|okay|please|pls|plz|kindly|now|then|so|and|also|just|but)[\s,]+)*`;
const REQUEST = String.raw`(?:(?:can|could|would|will|pwede(?:\s+ba)?)\s+(?:you|i|we)\b|(?:i|we)\s+(?:want|need|would\s+like|wanna)\b|(?:give|show|tell|get|draw|make|send)\s+(?:me|us)\b(?!\s*(?:₱|php\s*|p)?\d)|(?:make|create|generate|produce|draw|show|list|find|search|compare|explain|summari[sz]e|export|download|print|plot|graph|chart|open|delete|remove|restore|undo|edit|change|rename|move)\b(?!\s*(?:₱|php\s*|p)?\d)|(?:statements?|pdf|csv|spreadsheet|chart|graph|breakdown|summary|list)\s+(?:of|for|with|about)\b|(?:what|how|why|which|who|where|when|is|are|am|was|were|do|does|did|should|magkano|bakit|paano|saan|kailan)\b)`;
const ASKS_FOR = new RegExp(String.raw`(?:^|[.!?;,\n]\s*|\b(?:and|then)\s+)${LEADS}${REQUEST}`, "i");
/** The file said as what to make of it: "my spending over 500 as pdf". */
const AS_A_FILE = /\b(?:as|in|into|to)\s+(?:an?\s+)?(?:pdf|csv|excel|spread\s?sheet)\b(?!\s+(?:class|course|lesson|exam|training|seminar))/i;
/** Figures that are not money: a year, a day, an entry's number, a count of days or of rows. */
const NOT_MONEY =
  /#\s*\d+|\b20[1-4]\d\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b|\b\d{1,2}(?:st|nd|rd|th)\b|\b\d+\s*(?:-\s*\d+\s*)?(?:days?|weeks?|months?|years?|entries|entry|rows?|times|%|percent|am|pm)\b/gi;
/** The owner's own money put to something, with no other verb for it: "i used my own money like 350 cash for the project". */
const USED_MY_MONEY = /\b(?:i|we)\s+(?:just\s+|already\s+|only\s+)?used\s+(?:my|our|up|the)?\b[^.?!\n]{0,40}\b(?:money|cash|pera|savings?|wallet)\b|\b(?:i|we)\s+(?:just\s+|already\s+|only\s+)?used\s+(?:₱|php\s*)?\d/i;

export function tellsMoneyMoved(said: string): boolean {
  const text = asHappened(said).trim();
  if (/\?\s*$/.test(text) || ASKS_FOR.test(text) || AS_A_FILE.test(text)) return false;
  return /\d/.test(text.replace(NOT_MONEY, " ")) && (saysItHappened(text) || USED_MY_MONEY.test(text));
}

/** About a row already saved or a card already made: fixing it, or doing away with it. */
const ABOUT_A_ROW =
  /#\s*\d|\b(?:should(?:n'?t)?(?:\s+be)?|instead|wrong|mistake|mistyped|edit|change|delete|remove|erase|restore|undo|duplicate|twice|doubled?|entry|entries|record(?:ed)?|bring\s+(?:it\s+)?back|put\s+(?:it\s+)?back|dapat|mali|budget|allocat\w+|limit)\b|\bnot\s+(?:₱|php\s*)?\d/i;

/**
 * An entry, though the model sorted the message as something else.
 *
 * Its guess at "what do they want" decided alone: "i used my own money like
 * 350 cash for the school project" sorted as a delete listed saved entries to
 * delete, and sorted as an export was offered a statement. A telling is
 * recorded, and only what says it is about a row already there is not.
 */
export const plainlyAnEntry = (said: string): boolean => tellsMoneyMoved(said) && !ABOUT_A_ROW.test(said) && !isQuestion(said) && !isPlan(said);

/** "Send me ..." asked of the app, never told of someone who did: no one before it, and no sum after it. */
export function asksToBeSent(said: string): boolean {
  for (const m of said.matchAll(/\b(?:send|email)\s+(?:me|us)\b(?!\s*(?:₱|php\s*|p)?\d)/gi)) {
    const before = /([a-z'\u2019]+)\s*$/i.exec(said.slice(0, m.index))?.[1]?.toLowerCase() ?? "";
    const sameSentence = !/[.!?;,\n]\s*$/.test(said.slice(0, m.index));
    if (!before || !sameSentence || /^(?:please|pls|plz|kindly|you|to|just|and|then|now|also|so|ok|okay|can|could)$/.test(before)) return true;
  }
  return false;
}

