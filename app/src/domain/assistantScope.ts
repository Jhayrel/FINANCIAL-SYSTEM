/**
 * What the assistant can do, and the one place it does not reach.
 *
 * The owner, 2026-09-17: "add, move, delete, edit, change, etc. ... it can do
 * everything, not in Settings, it's restricted." And, in the same message:
 * "What can my AI do?" This answers the question in the chat the same way
 * it is answered here, and draws the line at Settings in one place.
 */

import { isQuestion } from "./intent";
import { asksSafeToSpend } from "./safeAsk";

/** "what can you do", "what can my ai do", "help". */
export function wantsCapabilities(text: string): boolean {
  return /\b(what (can|could) (you|my ai|the ai|the assistant|this ai) do|what are you able to do|what can i ask( you)?|how (do|can|should) i use (you|the ai|the assistant|this chat|this system|the system|this app|the app)|how to use (this|the) (system|app|ai|chat)|how does (this|the) (app|system) work|paano gamitin|what do you do|your (features|capabilities)|help me use (you|the ai))\b/i.test(
    text,
  ) || /^\s*(help|\?)\s*$/i.test(text) || MISSPELT.test(text);
}

/** "Whan can you do?": a slip in the first word, which no other question starts with (24 December 2026). */
const MISSPELT = /^\s*(?:(?:so|ok(?:ay)?|hey|hi|and)[\s,]+)*(?:w[a-z]{1,4}|hwat|ano\s+(?:ang\s+)?(?:kaya|pwede)(?:ng)?)\s+(?:can|cna|could|kaya|pwede)\s*(?:you|u|yuo|yo|mo(?:ng)?)\s+(?:do|gawin)(?:\s+(?:for\s+me|here|po))?\s*[?.!]*\s*$/i;

/**
 * "WHAT KIND OF TABLE CAN MY SYSTEM PROVIDE LIKE CHARTS, TRENDS ETC??", 6
 * October 2026: it named a chart and a trend, so it was drawn, as October's
 * spending by day. It asks what can be drawn, not for one drawing.
 */
const WHAT_KINDS =
  /\bwhat\s+(?:kinds?|types?|sorts?)\s+of\s+(?:tables?|charts?|graphs?|trends?|reports?|visuals?|statements?|files?|pies?)\b|\bwhat\s+(?:tables?|charts?|graphs?|reports?|visuals?|statements?)\s+(?:can|could|do|does|will)\s+(?:you|it|my|the|this|i)\b|\b(?:which|anong|ano\s+(?:ang\s+)?mga)\s+(?:tables?|charts?|graphs?|reports?)\s+(?:can|could|ang|pwede|kaya)\b/i;

export function asksWhatChartsExist(text: string): boolean {
  const t = text.trim();
  return t.split(/\s+/).length <= 24 && WHAT_KINDS.test(t);
}

/** What the app draws and makes, with a way to ask for each in plain words. */
export function chartsAnswer(): string {
  return [
    "Here is what I can draw or make for you. Ask in your own words, for any day, week, month, range or year.",
    "- **Where the money went**: by item, category or wallet, as bars or a pie. \"where did my money go this month\", \"pie of september by wallet\".",
    "- **Trends over time**: by day, week, month or year, as a line. \"trend of my food since march\", \"daily spending this week\", \"income by month this year\".",
    "- **Two periods side by side**: \"this month compared to last month\", \"august vs july\".",
    "- **Budget against what was spent**: month by month, or one month day by day against a steady pace. \"budget vs actual this year\".",
    "- **Balances**: each account now, or one over time. \"how much is in each account\", \"chart my maya balance\".",
    "- **What is owed**: a credit line or loan over time. \"chart my maya credit\".",
    "- **A trip or a place**, found in your descriptions: \"spending on my abra trip\".",
    "- **Tables as files**: a statement as a PDF or a spreadsheet (account, wallet, income, expenses, debt, the budget) over any span, or a custom one of exactly what you name, and a full backup. \"account statement for september\", \"food from cash in may as a pdf\", \"transaction fees only as a spreadsheet\".",
    "Each chart comes with a sentence saying what it shows: the biggest part, the high and low, and how two periods differ.",
  ].join("\n");
}

/**
 * A request to change Settings: accounts, categories, credit lines, alerts,
 * the theme, the AI's own switches and model. Changing entries, budgets and
 * the category of one entry is not a setting.
 */
/**
 * The sentence with "account" said after an account named by its own name:
 * "deactivate wallet b" said "wallet", "deactivate savings bank" said
 * nothing a rule could know, and went to the model (21 December 2026
 * sweep). Only after a verb that changes an account, and never with a figure.
 */
export function withAccountWord(text: string, accounts: readonly string[]): string {
  if (/\d/.test(text)) return text;
  for (const name of [...accounts].sort((a, b) => b.length - a.length)) {
    const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    if (!escaped) continue;
    const said = new RegExp(String.raw`\b((?:rename|archive|unarchive|deactivate|reactivate|activate|disable|hide)\s+(?:the\s+|my\s+)?${escaped})\b(?!\s+(?:account|wallet)s?\b)`, "i");
    if (said.test(text)) return text.replace(said, "$1 account");
  }
  return text;
}

export function asksSettingsChange(text: string): boolean {
  /*
   * A sum with the bills taken out, or a question, is never a change to
   * Settings. 5 and 6 October 2026: "What is my safe spending? ... remove the
   * subscription and bills" and "You need to remove the subscription and bill
   * to the equation" were both told "Settings are yours to change", three
   * times. "How do I add a bill?" goes to the model, which knows where
   * Settings is and says so.
   */
  if (asksSafeToSpend(text) || isQuestion(text)) return false;
  if (/\b(settings?|dark mode|light mode|theme)\b/i.test(text) && /\b(change|set|switch|turn|make|update|enable|disable|open)\b/i.test(text)) {
    return true;
  }
  /*
   * The name may sit between: "delete the cash wallet" offered to bin an
   * entry that mentioned cash, and "rename the Food category" asked "How
   * much was it?" (21 December 2026 sweep). Never an entry or a payment:
   * "delete my gym subscription payment" is a row to bin.
   * No figure and no "from" or "entry" between, either: "add 50 lunch from
   * wallet a" is an entry, and "delete the entry from wallet b" is a row to bin.
   */
  return /\b(add|create|open|rename|archive|unarchive|remove|delete|hide|deactivate|reactivate|activate|disable)\s+(a\s+|an\s+|the\s+|my\s+|new\s+)*(?:(?!(?:entry|entries|payment|payments|row|rows|record|records|transaction|transactions|from|on|in|to|of|for|with|using|via)\b)[a-z'()-]+\s+){0,3}?(account|wallet|savings account|category|spending type|bill|subscription|credit line|loan account|goal)s?\b(?!\s+(?:entry|entries|payment|payments|row|rows|record|records|transaction|transactions|from|on|yesterday|today|last)\b)/i.test(text)
    || /\b(change|switch|set)\s+(the\s+|my\s+)?(ai\s+)?(provider|model|api key|low balance (alert|warning)|alert threshold)\b/i.test(text)
    // "Turn off the AI", "disable alerts": the AI's own switches and the alerts are Settings.
    || /\b(?:turn|switch)\s+(?:off|on)\s+(?:the\s+|my\s+)?(?:ai|assistant|alerts?|notifications?|reminders?)\b|\b(?:turn|switch)\s+(?:the\s+|my\s+)?(?:ai|assistant|alerts?|notifications?)\s+(?:off|on)\b|\b(?:disable|enable|stop|mute)\s+(?:the\s+|my\s+|all\s+)?(?:ai|assistant|alerts?|notifications?)\b/i.test(text);
}

/**
 * Signing in is not a setting the app holds: the account is the owner's
 * Google sign-in, so a password is changed with Google, never here.
 */
export function asksAboutSignIn(text: string): boolean {
  // A figure makes it an entry or a sum, never a question about signing in.
  if (/\d/.test(text)) return false;
  return /\b(?:change|reset|update|forgot|recover)\s+(?:my\s+|the\s+)?(?:password|passcode|login|log-?in|sign-?in)\b|\b(?:sign|log)\s*out\b/i.test(text);
}

/**
 * What was asked of Settings, said back in one line before the general
 * one, so "delete the cash wallet" hears why it is not done here rather than
 * a list of everything Settings holds.
 */
export function settingsReplyFor(text: string): string {
  const t = text.toLowerCase();
  const general = "I do not change Settings myself: the button below opens the right tab, and nothing changes until you do it there.";
  if (/\brename\b/.test(t) && /\b(?:account|wallet)s?\b/.test(t)) {
    return `An account is renamed in Settings, Accounts, and every entry that carries the old name takes the new one in the same save, so no balance splits in two. ${general}`;
  }
  if (/\b(?:deactivate|reactivate|activate|disable|unarchive)\b/.test(t) && /\b(?:account|wallet)s?\b/.test(t)) {
    return `An account is made inactive or active again in Settings, Accounts. Inactive, it leaves the lists you pick from and stays in every balance and month, and it has to be at zero first. ${general}`;
  }
  if (/\b(?:delete|remove|archive|hide)\b/.test(t) && /\b(?:account|wallet)s?\b/.test(t)) {
    return `An account is archived in Settings, Accounts rather than deleted: its entries stay, so every balance and month still adds up. ${general}`;
  }
  if (/\b(?:delete|remove|archive|hide)\b/.test(t) && /\b(?:categor(?:y|ies)|spending type|bill|subscription)s?\b/.test(t)) {
    return `A category is removed in Settings, Categories, which says first how many entries carry it, so none is left without one. ${general}`;
  }
  if (/\b(?:add|create|new)\b/.test(t) && /\b(?:account|wallet)s?\b/.test(t)) return `A new account is added in Settings, Accounts, with its kind (spending, savings or a goal), so it counts in the right totals. ${general}`;
  if (/\b(?:add|create|new)\b/.test(t)) return `A new category, bill or subscription is added in Settings, Categories. Once it is there I can file entries under it. ${general}`;
  if (/\b(?:ai|assistant)\b/.test(t)) return `The AI's own switches are in Settings, AI. ${general}`;
  if (/\b(?:alerts?|notifications?|reminders?)\b/.test(t)) return `Alerts are turned on and off in Settings, Alerts. ${general}`;
  return SETTINGS_ARE_YOURS;
}

/** Sign-in is Google's, and signing out is on Settings, Data. */
export const SIGN_IN_IS_GOOGLE =
  "You sign in with your Google account, so there is no password in this app: a password is changed at Google, on your Google account's security page. Signing out of this device is in Settings, Data. The button below opens it.";

export const SETTINGS_ARE_YOURS =
  "Settings are yours to change: accounts, which list a category is on, a credit line's rate, alerts, the theme and the AI itself. The button below opens the right tab. Everything else I can do from here: add, edit, move, bin and restore entries, add or rename a category once you approve its card, set budgets and limits, a credit line's limit and due day, find where a difference went, and hand you a backup or a spreadsheet.";

/**
 * How editing and the bin work, asked in general: "can I edit an entry after
 * saving it", "what happens if I delete an entry by mistake". The first was
 * answered with how much could be set aside, the second with "the bin is
 * empty" (21 December 2026 sweep). A question about the app, naming no
 * entry: one that names a record number or a day is about that entry.
 */
export function howItWorksAnswer(text: string): string | null {
  const t = text.trim();
  if (t.split(/\s+/).length > 24 || /#\s*\d|\b(?:yesterday|today|last\s+\w+|this\s+\w+)\b|\d/i.test(t)) return null;
  const asking = /\?\s*$|^\s*(?:can|could|how|what|is|do|does|will|if)\b/i.test(t);
  // A plan, an allocation or a limit goes where an entry goes. One named ("the gym allocation") is about that one, with its figures.
  if (asking && /\b(?:what\s+(?:happens|if)|can\s+i\s+(?:undo|restore|recover|get\s+back)|how\s+(?:do|can)\s+i\s+(?:undo|restore|recover|get\s+back))\b[^?]{0,40}\b(?:a|an|any|the|my)?\s*(?:(?:deleted|removed|binned)\s+)?(?:plans?|allocations?|limits?)\b/i.test(t) && !/\b(?:the|my)\s+(?!(?:deleted|removed|binned)\b)[\w'-]+(?:\s+[\w'-]+){0,3}\s+(?:plan|allocation|limit)\b/i.test(t) && /\b(?:delet\w*|bin|binned|remov\w*|restor\w*|undo|recover|get\s+back)\b/i.test(t)) {
    return 'Nothing is lost. A plan, an allocation or a limit you remove goes to the bin, with your deleted entries, and holds no money there. Restore it from the Bin screen, or here: "what plans did I remove?" or "restore my food limit". It says what changes before anything comes back, and the notice after has Undo.';
  }
  // An account or a category is Settings' to remove, and its answer is different.
  if (!asking || /\b(?:wallets?|accounts?|categor(?:y|ies)|bills?|subscriptions?|allocations?|plans?|budgets?|limits?)\b/i.test(t)) return null;
  if (/\b(?:can|could|how\s+(?:do|can|to))\s+(?:i\s+)?(?:edit|change|fix|update)\s+(?:an?|my|the|any|old|saved)?\s*(?:saved\s+)?(?:entry|entries|transaction|transactions|record|records)\b/i.test(t)) {
    return 'Yes. Every saved entry can be edited and keeps its record number. Say it here, as in "edit #0049 to 150", "make that yesterday" or "move my last entry to Cash", and a card shows it before and after; nothing changes until you press Apply. Or find it in the Database and press Edit. Every edit is kept in Activity, with Undo on the notice that follows.';
  }
  if (/\b(?:what\s+(?:happens|if)|if\s+i|can\s+i\s+(?:undo|restore|recover|get\s+back)|how\s+(?:do|can)\s+i\s+(?:undo|restore|recover|get\s+back))\b[^?]{0,40}\b(?:delete|deleted|deleting|bin|binned|remove|removed|mistake)\b/i.test(t)) {
    return 'Nothing is lost. A deleted entry goes to the bin with its record number, and restoring it puts it back exactly as it was, balances and month totals with it. Restore it from the Bin screen, or here: "restore it" or "restore my last deleted entry". Undo is also on the notice right after you delete.';
  }
  return null;
}

/** The answer to "what can you do", with the one restriction said plainly. */
export function capabilitiesAnswer(): string {
  return [
    "Here is what I can do. Nothing is added, changed or deleted until you press the button on its card.",
    "- **Add entries** from a sentence, a receipt, a screenshot or a pasted list: spending, income, transfers, money sent to someone, and debt (borrowing with its fees, charges the lender added, payments with interest inside).",
    "- **Edit and move entries**: \"change the treat yesterday to 1200\", \"move my spotify from gcash to maya\", \"move all grab rides this month to cash\", \"change the last 3 entries to Food\", \"make #0045 a transfer to my savings\", \"merge Fun into Food\".",
    "- **List entries**: \"show my last 5 entries\", \"all transfers this month\", \"show everything over 1000\", \"entries with no description\", \"how many entries in July?\", \"what was #0045?\".",
    "- **Press any entry or its number**: an entry in an answer, a list or a card opens in full, with Edit, Add again, Move to bin and Ask about it.",
    "- **Fix several things at once**: \"entry 45 was 130, from Cash, yesterday\", \"the food on Aug 4 was 130 not 120\", \"swap #0045 and #0046\", \"turn #0044 around\", \"take 10% off #0045\".",
    "- **Several requests in one message**: \"food 100 cash and delete #0045\", \"paid 150 water, how much have I spent on water this year?\", \"dinner 300 cash, is that too much?\". Each gets its own card or answer.",
    "- **Look the ledger over**: \"any duplicates?\", \"what did I forget to log?\", \"double check the last entry\", \"audit my August\". It reports, and changes nothing.",
    "- **Make an entry again**: \"same as #0045 but today\", \"duplicate the last entry\", \"same as yesterday\".",
    "- **Bin and restore**: \"delete the food I paid yesterday\", \"delete the last 3 entries\", \"delete all food entries in July\", \"restore my deleted entry\", \"restore everything\", \"delete everything entered by ai\". Plans, allocations and limits you remove are in the bin too: \"what plans did I remove?\", \"restore my fun limit\", \"what happens if I restore the trip plan?\".",
    "- **Budgets and limits**, for one month or many: \"set my budget to 8000\", \"set october to december to 9000\", \"for the next 3 months\", \"limit food to 3000 from now on\", \"same budget as last month\", \"use the forecast\". After a budget card, \"make it september to december\" moves it.",
    "- **Find a difference**: \"my maya balance is 30000, where's the rest?\", with screenshots of the balance and the history, or the history pasted underneath.",
    "- **Answer questions and advise** from your own figures, including what if: \"what if I buy a 25k phone\", \"how much did I spend from sep 1 to 15\".",
    "- **Draw charts** over any window, as bars, a pie or a line: \"chart today\", \"this week's trend\", \"last 10 days\", \"since august\", \"sep 1 to sep 15\", \"this quarter\", \"daily spending in august\", \"income vs spending this year\". Also spending against the budget (\"budget vs actual this year\"), balances (\"chart my maya balance\", \"how much is in each account\") and what is owed (\"chart my maya credit\"). A question that a chart answers better (\"where did my money go this month?\", \"is my food going up?\") gets one beside the answer.",
    "- **On behalf of someone**, apart from debt: an advance for a friend who pays you back, money sent that your mother repays, money you hold for someone. Paid for them, paid you back, let it go (it becomes spending); received for them, given to them, kept as yours (it becomes income): \"I paid Carlo's food 180 cash, he will pay me back\", \"Carlo will not pay, write it off\". A line paid past zero or with a little left is cleared in one step: \"clear Carlo\", \"keep the 1 peso from Carlo\".",
    "- **Debt** is banks, credit lines and loans, yours or with a person: \"I borrowed 1000 from kuya\", \"I lent 500 to Juan\", \"I paid my credit\".",
    "- **Give you a file**: \"export everything\", \"make me a backup\", \"export september as a spreadsheet\", \"download my debt statement\", \"statement of interest in savings\", \"make a custom statement\". It goes to this device and nowhere else.",
    "- **Budget from your money**: \"set November to 14000\" (the whole month, bills inside it), \"set November spending to 12000 and bills to 2000\", \"base my budget on my 10k income, save 20%\", \"lower my budget to my money\".",
    "- **Find and total**: \"search Framelink\", \"how much have I earned since 2022\", \"bills only statement for October\", \"518 is what's left of my cash, all on travel\".",
    "- **Summaries your way**: ask for a summary or the details and it is written; say pie, bars or trend and it is drawn.",
    "- **Bills due**: \"what bills are due?\", \"anything to pay this week?\", \"did I pay Globe this month?\", each with its date and amount.",
    "- **Savings goals**: \"I want to save 5000 by December\", \"how long to save 10k?\": what it takes a day, a week and a month, against what your last three months kept.",
    "- **Your week**: \"how was my week?\", \"review last week\": what went out, against the week before, where it went and the busiest day.",
    "- **The last time**: \"how much did I pay for gas last time?\", \"when did I last buy Jollibee?\", \"how much do I usually pay for load?\"",
    "- **Days and dates**: \"what did I buy last friday?\", \"gas 200 2 days ago\", \"food 150 noong lunes\": the day is read from your words.",
    "- **Open any screen**: \"open the budget\", \"go to needs review\", \"open insights for september\", \"open settings categories\".",
    "- **Needs review, one entry at a time**: \"what's wrong with #3831?\" says what the check found and both ways out; \"keep #3831 as it is\" marks it checked and moves no money.",
    "- **Credit lines**: \"set my Maya Credit limit to 15000\", \"Maya Credit is due on the 5th\", \"the billing day is the 6th\", \"how much is left on my limit?\"",
    "- **What changed, and undo**: \"what did I change today?\", \"what did the AI add this week?\", and \"undo that\" for the last thing done here. A list from the bin has **Restore all**.",
    "- **The Planner**, for spending ahead: \"plan tuition 9000 by nov 15\", \"I'm planning a trip to Baguio on Dec 20, around 5000\", \"we're planning a party for mama on nov 20, 2500\", \"add it as a plan\" after a question, \"what is planned?\", \"move the tuition plan to nov 30\", \"the tuition plan is now 9500\", \"I paid the tuition plan from maya\", \"skip the tuition plan\", \"remove the tuition plan\", \"restore the tuition plan\". Said with no amount, I ask for it and show what it cost before. A plan counts in safe to spend in its month until it is paid.",
    "- **Pay in parts**: \"laptop 24000 in 12 months\", \"2000 a month for 6 months for a laptop, 3000 down\": one plan for each payment, on one card.",
    "- **What to cancel**: \"which subscription should I drop?\", \"how much would I save if I cancel Netflix?\".",
    "- **A plan for today is today's money**: \"I plan to buy food at the mall today\" or \"my plan tonight is dinner out\" gets today's breakdown (what it usually costs you, today's figure, what it leaves), never a plan or an entry.",
    "**The screens**: Dashboard (today and the month), Add (a new entry), Database (every entry, search and edit), Debt, Insights (charts over any window), Budget, Statements (PDF and spreadsheet), Planner (spending ahead), Bin, Activity (what changed) and Settings.",
    "- **A new category, with your approval**: \"add a category called Pets\", \"add Disney to my subscriptions\", \"add an income category called Freelance\". A card says which list it goes on, and nothing is added until you press it.",
    "- **A category's new name, with your approval**: \"rename Food to Meals\". A card says how many entries, limits and plans take the new name, no amount changes, and \"change it back\" undoes it.",
    "**Settings stay yours**: accounts, moving, joining or removing a category, a credit line's rate, alerts, the theme and the AI's own switches are changed on the Settings screen, not by me. Ask for one and I open the right tab.",
  ].join("\n");
}
