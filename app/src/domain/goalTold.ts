/**
 * How a savings goal is doing, asked in the chat: "how far am I from my
 * goal", "how much more do I need", "am I on track". The figures are the
 * goal's own card in Settings (`goalProgress`). With no goal set it went to
 * the model, and to nothing when the model was away (24 December 2026).
 */
import { goalProgress, type Account, type GoalProgress } from "./accounts";
import { formatMedium } from "./dates";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

/** Whether a message asks how their goals are doing. A sum in it is a goal still being thought about: `goalAsk.ts`. */
export function asksGoalTold(said: string, goals: readonly string[] = []): boolean {
  const t = said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "").toLowerCase();
  if (!t || t.length > 90 || /\d/.test(t)) return false;
  const named = goals.some((g) => g.trim().length > 1 && t.includes(g.trim().toLowerCase()));
  if (!named && !/\bgoals?\b/.test(t)) return false;
  if (/\b(?:add|make|create|set|change|edit|delete|remove|rename|new|plan|should|move|put|transfer)\b/.test(t)) return false;
  return /^(?:(?:so|and|ok(?:ay)?|but)\s+)*(?:how\s+(?:am\s+i\s+(?:doing|going)|far|close|near|much\s+more|much\s+(?:is\s+)?left|(?:is|are)\s+my|'?s\s+my|long\s+(?:until|till|before))|am\s+i|are\s+we|did\s+i\s+(?:reach|hit|make)|have\s+i\s+(?:reached|hit|made)|when\s+will\s+i|will\s+i|what(?:'s|\s+is|\s+are)\s+my|show(?:\s+me)?\s+my|check\s+my|my\s+goals?)\b/.test(t) && !(named && !/\bgoals?\b/.test(t) && !/\b(?:far|close|near|more|reach|hit|track|until|till)\b/.test(t));
}

const at = (p: GoalProgress): string => `${formatMoney(p.saved)} of ${formatMoney(p.target)}, ${Math.floor(p.progress * 100)}%`;

const oneGoal = (p: GoalProgress): string => {
  if (p.target <= 0) return `**${p.account.name} has no target yet.** It holds ${formatMoney(p.saved)}. Give it one in Settings, Accounts.`;
  if (p.status === "reached") return `**${p.account.name} is reached**: ${at(p)}.`;
  const due = p.account.deadline && p.daysLeft !== undefined ? p.account.deadline : null;
  if (p.status === "matured") return `**${formatMoney(p.remaining)} short on ${p.account.name}**: ${at(p)}, and its day, ${formatMedium(due!)}, has passed. Give it a new one in Settings, Accounts.`;
  const pace = p.requiredPerMonth ? ` To make it by ${formatMedium(due!)}, that is ${formatMoney(p.requiredPerMonth)} a month. ${p.onTrack ? "You are on track." : "You are behind that pace now."}` : " It has no day set, so there is no monthly pace to hold it to.";
  return `**${formatMoney(p.remaining)} to go for ${p.account.name}**: ${at(p)}.${pace}`;
};

/** Each goal, or the one named, by its own card's figures; or that none is set, and what to do. */
export function goalToldWords(said: string, accounts: readonly Account[], transactions: readonly Transaction[], asOf: IsoDate, savings: Centavos): string {
  const live = accounts.filter((a) => a.kind === "goal" && !a.archived);
  if (live.length === 0) return `No savings goal is set, so there is nothing to be near or far from. Your savings hold ${formatMoney(savings)}. Add a goal in Settings, Accounts, or ask "how long to save 50000" and the months are worked out from what you usually keep.`;
  const t = said.toLowerCase();
  const named = live.filter((a) => t.includes(a.name.trim().toLowerCase()));
  const shown = (named.length > 0 ? named : live).map((a) => goalProgress(a, transactions, asOf));
  if (shown.length === 1) return oneGoal(shown[0]!);
  return shown.sort((a, b) => b.progress - a.progress).map((p) => `- ${oneGoal(p)}`).join("\n");
}
