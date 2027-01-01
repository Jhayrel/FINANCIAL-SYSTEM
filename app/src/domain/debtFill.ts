/**
 * What a debt sentence leaves out, filled from the owner's own debts.
 *
 * ── The sentences this is for ─────────────────────────────────────────────
 *
 * "I paid my credit" and "I paid my loan this month" came back as a debt card
 * with no line and no amount, when there is one credit line and its bill is
 * already worked out on the Debt screen. "I lent 500 to Juan from gcash" came
 * back with a list of credit lines to pick from, none of them Juan.
 *
 *   "I paid my credit"             the one credit line, and what is due on it
 *   "I paid my loan this month"    the one loan, and this month's payment
 *   "Juan paid me back 200"        Juan, when Juan is on the list
 *   "I lent 500 to Juan"           Juan, or an offer to add Juan
 *
 * ── What it will not do ───────────────────────────────────────────────────
 *
 * Pick one of two. A line is chosen only when exactly one fits, and an amount
 * only when the Debt screen itself has a figure due. Anything filled is said
 * in the reply, and the card shows it before anything is saved.
 */

import { asHappened } from "./saidNow";
import { PAID_FOR_ME, PAID_TO_ME, payBackClauseAt, whoPaid } from "./debtSentence";
import { namesPerson } from "./behalfFor";
import { debtDue, makeDebtId, positionOf, type Debt, type DebtEffect } from "./debt";
import { withDebtEffect, type Draft } from "./entry";
import { formatMoney } from "./money";
import type { IsoDate, Transaction } from "./types";

export interface DebtFill {
  readonly draft: Draft;
  /** A person the sentence names who is not on the list yet, offered as a button. */
  readonly newPerson?: string | undefined;
  /** What was filled and from where, for the reply. */
  readonly notes: readonly string[];
}

/** Words that sit where a name would and are not one. */
const NOT_A_NAME = new Set([
  "i", "me", "my", "we", "us", "our", "you", "your", "he", "him", "his", "she", "her", "they", "them", "their",
  "it", "this", "that", "the", "a", "an", "and", "or", "for", "from", "to", "in", "on", "at", "with", "of", "by",
  "cash", "wallet", "account", "bank", "savings", "saving", "credit", "card", "loan", "debt", "utang", "money",
  "pesos", "peso", "php", "today", "yesterday", "tomorrow", "back", "someone", "somebody", "friend", "last",
  "this", "next", "week", "month", "already", "just", "also", "all", "half", "full", "rest", "interest", "fee",
  "fees", "lent", "lend", "paid", "pay", "borrowed", "borrow", "gave", "sent", "returned", "collected", "owe",
  "owes", "owed", "will", "going", "later", "sa", "ng", "ang", "ko", "kay", "ni", "mga", "po",
  // How it was paid, never who: "to Tita using cash" was read as "Tita Using" (20 October 2026).
  "using", "via", "thru", "through", "gamit", "gcash", "maya",
  // What it was for or what to do with it, never who: "gave me 5000 to buy supplies" was read as "Buy" (23 December 2026).
  "buy", "get", "send", "give", "cover", "help", "use", "order", "eat", "settle", "return", "keep", "hold", "print", "group", "project", "class", "school", "work", "office",
  "food", "lunch", "dinner", "breakfast", "snack", "snacks", "merienda", "load", "grab", "gas", "fare", "pamasahe", "tuition", "rent", "ticket", "tickets", "movie", "groceries", "medicine", "everyone", "everybody", "all",
  "let", "what", "there", "here", "who", "where", "how", "mistake", "accident", "now", "later", "first",
]);

/** Who someone is to them, which names nobody on its own (`roleIn`). */
const ROLES = new Set(
  "friend friends frend freind bestfriend cousin cousins classmate classmates schoolmate officemate coworker colleague workmate roommate housemate boardmate brother sister sibling uncle aunt auntie nephew niece grandmother grandfather boss client customer neighbor neighbour teacher girlfriend boyfriend gf bf wife husband partner son daughter kaibigan tropa barkada pinsan kaklase katrabaho kapatid kapitbahay jowa parents family".split(" "),
);

const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);

/**
 * A person's name in the sentence, as typed.
 *
 * Read from the places a name goes: after "to", "from", "kay" or "ni", as the
 * one doing the paying back ("Juan paid me back"), or after "owe". Wallet and
 * credit line names are not people, so the caller's accounts are excluded.
 */
export function personIn(text: string, accounts: readonly string[]): string | null {
  const taken = new Set(
    accounts.flatMap((a) => a.toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length > 1),
  );
  const fits = (raw: string | undefined): string | null => {
    // "For my cousin's load": the cousin, never "Cousin's".
    const bare = (raw ?? "").replace(/['\u2019]s?$/, "");
    const w = bare.toLowerCase();
    if (w.length < 2 || NOT_A_NAME.has(w) || ROLES.has(w) || taken.has(w) || /\d/.test(w)) return null;
    return cap(bare);
  };

  // "my friend Carlo", "kuya Ben": the name after the word for who they are.
  const called = /\b(?:friend|freind|frend|friends|bestfriend|classmate|officemate|cousin|brother|sister|boss|client|neighbor|neighbour)\s+([A-Z][a-z'-]+)/.exec(text);
  const byCalled = fits(called?.[1]);
  if (byCalled) return byCalled;

  const willPay = /^\s*([A-Z][a-z]+)(?:['\u2019]?s|['\u2019]ll|\s+(?:is|will))?\s+(?:gonna\s+|going\s+to\s+)?pay\b/.exec(text);
  // "I paid 500 for dinner, Ben will pay me back": who it was for, said after the comma.
  const payBack = /(?:[,;]\s*|\b(?:and|but)\s+)([A-Z][a-z]+)\s+(?:will|is\s+going\s+to|promised\s+to)\s+(?:pay|give|return)\b[^.?!]{0,12}\bback\b/.exec(text);
  const byWillPay = fits(willPay?.[1] ?? payBack?.[1]);
  if (byWillPay) return byWillPay;

  const subject = /^\s*([a-z][a-z'-]*)\s+(?:has\s+|already\s+|just\s+)?(?:paid|gave|returned|sent|owes|borrowed|lent|nagbayad|ibinalik)\b/i.exec(text);
  const bySubject = fits(subject?.[1]);
  if (bySubject) return bySubject;

  const owe = /\bowe\s+([a-z][a-z'-]*)/i.exec(text);
  const byOwe = fits(owe?.[1]);
  if (byOwe) return byOwe;

  // "Lent Carl 250": straight after the word, with the figure behind it.
  const lentTo = /\b(?:lent|lend|loaned|pinautang|pinahiram|pahiram)\s+(?:kay\s+|si\s+)?([a-z][a-z'-]*)\s+(?:(?:₱|php)\s*)?\d/i.exec(text);
  const byLent = fits(lentTo?.[1]);
  if (byLent) return byLent;

  // "Paid Ana 200 I owed her", "gave Ben 300 for the money I borrowed": who was paid, straight after the word. It went to the only credit line (1 January 2027 sweep).
  if (/\b(?:owed?|borrow(?:ed)?|utang|hiniram)\b/i.test(text)) {
    const paid = /\b(?:paid|payed|pay|gave|give|sent|send|returned|binayaran\s+ko|nagbayad\s+ako)\s+(?:back\s+)?(?:si\s+|kay\s+)?(?:(ate|kuya|tita|tito)\s+)?([a-z][a-z'-]*)\s+(?:back\s+)?(?:(?:\u20b1|php)\s*)?\d/i.exec(text);
    const byPaid = fits(paid?.[2]);
    if (byPaid) return paid![1] ? `${cap(paid![1])} ${byPaid}` : byPaid;
  }

  for (const m of text.matchAll(/\b(?:to|from|kay|ni|for)\s+(?:my\s+)?(?:(ate|kuya|tita|tito)\s+)?([a-z][a-z'-]*)/gi)) {
    const found = fits(m[2]);
    // "kuya", "ate", "tita" are how a person is named here, and are kept as the name.
    if (found) return m[1] ? `${cap(m[1])} ${found}` : found;
    // "to Tita using cash": the title alone is the person.
    if (m[1]) return cap(m[1]);
  }
  // "Ben's movie ticket", "dan's lunch": whose it was.
  const owned = /\b([a-z]{3,})['\u2019]s\s+(?!(?:gonna|going|not|a|an|the|been|paying|paid)\b)[a-z]/i.exec(text);
  const byOwned = fits(owned?.[1]);
  if (byOwned) return byOwned;
  const titled = /\b(kuya|ate|tita|tito|lola|lolo|mama|papa|nanay|tatay|mom|dad|mother|father)\b/i.exec(text);
  return titled?.[1] ? cap(titled[1]) : null;
}

/** What someone is to them, when no name is said: "my friend", "sa pinsan ko". */
const WHO_THEY_ARE =
  /\b(?:my|our|a|an|one\s+of\s+my|sa|ng|ni|kay|yung|ang)\s+(?:best\s*)?(friend|frend|freind|cousin|classmate|schoolmate|officemate|co-?worker|colleague|workmate|roommate|housemate|boardmate|brother|sister|sibling|uncle|aunt|auntie|nephew|niece|grandmother|grandfather|boss|client|customer|neighbou?r|teacher|girlfriend|boyfriend|gf|bf|wife|husband|partner|son|daughter|kaibigan|tropa|barkada|pinsan|kaklase|katrabaho|kapatid|kapitbahay|jowa)s?\b/i;

/**
 * "I paid my friend food 1000 and he's gonna pay me later": nobody is named,
 * and the card asked who it was with nothing filled (owner, 23 December
 * 2026). "Friend" is what they called them, so it is offered as the name, to
 * be typed over when there is more than one.
 */
export function roleIn(text: string): string | null {
  const said = WHO_THEY_ARE.exec(text)?.[1]?.toLowerCase();
  if (!said) return null;
  const role = /^fr(?:e|ei|ie)nd$/.test(said) ? "friend" : said === "gf" ? "girlfriend" : said === "bf" ? "boyfriend" : said;
  return cap(role);
}

/** Lent to the owner: "my sister lent me 200", "ana let me borrow 300", "pinautang ako ni kuya". */
const LENT_ME =
  /((?:[a-z][a-z'\u2019-]*\s+)?[a-z][a-z'\u2019-]*)\s+(?:(?:just|already|also|only|even|kindly)\s+)*(?:(?:lent|lend|lends|loaned)\s+(?:it\s+)?(?:to\s+)?me\b|(?:let|lets)\s+me\s+borrow\b)|\b(?:pinautang|pinahiram)\s+(?:ako|sa\s+akin)(?:\s+(?:ni|ng)\s+((?:(?:aking|kong)\s+)?[a-z][a-z'\u2019-]*(?:\s+[a-z][a-z'\u2019-]*)?))?/i;
/** Borrowed from someone, or paid back to them. */
const BORROWED_FROM = /\b(?:borrow(?:ed)?|utang|nangutang|umutang|hiniram|humiram|loaned)\b[^.?!\n]*?\b(?:from|kay|sa)\s+((?:(?:my|our|a|an|the|aking)\s+)?[a-z][a-z'\u2019-]*(?:\s+[a-z][a-z'\u2019-]*)?)/i;
const PAID_BACK_TO = /\b(?:to|back|kay|si|sa|owe)\s+((?:my|our|aking)\s+[a-z][a-z'\u2019-]*(?:\s+[a-z][a-z'\u2019-]*)?|(?:si\s+)?[a-z][a-z'\u2019-]*(?=\s+(?:ng\s+)?(?:(?:₱|php\s*)?\d|the\b)))/i;

/**
 * Who lent it, or was paid back, when a person did.
 *
 * Nearly every way of saying it was filed on the owner's one credit line:
 * "my sister lent me 200", "ana lent me 200", "borrowed 200 from my sister"
 * (29 December 2026). Money from a person is owed to that person. `said` is
 * whether someone other than a named line is said to have lent it at all, so
 * "someone lent me 100" is asked about and never put on a credit line.
 */
export function lenderIn(text: string, effect: DebtEffect | undefined, accounts: readonly string[]): { readonly who: string | null; readonly said: boolean } {
  const lent = LENT_ME.exec(text);
  const from = lent ? null : BORROWED_FROM.exec(text);
  const back = lent || from || effect === "draw" ? null : PAID_BACK_TO.exec(text);
  const raw = lent?.[1] ?? lent?.[2] ?? from?.[1] ?? back?.[1];
  if (!raw) return { who: null, said: false };
  const taken = new Set(accounts.flatMap((a) => a.toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length > 1));
  const words = raw.trim().split(/\s+/).filter((w) => !/^(?:my|our|a|an|the|aking|kong|si|because|and|then|today|yesterday|so|since|also|kanina|kahapon)$/i.test(w));
  // "Friend Dan" is two words for one person; "again ana" is Ana.
  const named = words.length > 1 && !ROLES.has(words[0]!.toLowerCase()) && !/^(?:kuya|ate|tita|tito|lola|lolo|mama|papa|mommy|daddy|nanay|tatay|mom|mother|dad|father)$/i.test(words[0]!) ? (lent?.[1] ? words.slice(-1) : words.slice(0, 1)) : words;
  const plain = named.map((w) => w.replace(/['\u2019]s?$/, "").toLowerCase());
  // A credit line or an account by its name, or a word for a lender that is nobody.
  if (plain.some((w) => taken.has(w)) || /\b(?:credit|card|line|loans?|app|wallet)\b/i.test(raw)) return { who: null, said: false };
  if (!plain[0] || /\d/.test(plain.join("")) || (NOT_A_NAME.has(plain[0]) && !ROLES.has(plain[0])) || /^(?:bank|company|lender|coop|cooperative|store|someone|somebody|school|office|him|her|them|me|it)$/.test(plain[0])) return { who: null, said: true };
  if (named.length > 1 && !NOT_A_NAME.has(plain[1]!) && !/^(?:cash|the|for|in|to|using|with|by|on|na|ng|yesterday|today)$/.test(plain[1]!)) return { who: ROLES.has(plain[0]) ? cap(named[1]!.replace(/['\u2019]s?$/, "")) : `${cap(plain[0])} ${cap(named[1]!.replace(/['\u2019]s?$/, ""))}`, said: true };
  return { who: ROLES.has(plain[0]) ? (roleIn(`my ${plain[0]}`) ?? cap(plain[0])) : cap(plain[0]), said: true };
}

/** Words of a sentence about someone else's money that are not what it was for. */
const NOT_WHAT_FOR = new Set(
  ("i i'm im we you he she they it them him her his their its my our your me us the a an and or but so then also just already still again ok okay please pls po na nga naman lang pa ba ako ko akin siya niya nila sila kami namin "
    + "back later bought said say keep kept left leave mistake mistakenly accident accidentally wrong return returned give given gave asked ask asks told tell wants want needs need who which not he'll she'll they'll hes shes theyre tomorrow monday tuesday wednesday thursday friday saturday sunday week month year january february march april june july august september october november december paid pay pays paying payed payment spent spend sent send gave give given bought buy ordered order got get treated covered cover shouldered advanced advance fronted lent lend transferred transfer deposited nagbayad binayaran bayad bumili binili ibinili binilhan pinadala nagpadala bigay binigay inabonohan abono abonado "
    + "for to from with by via using thru through in on at of kay ni ng sa para mula galing gamit ang yung mga is are was were will would gonna going "
    + "pesos peso php today yesterday kanina kahapon ngayon earlier now tonight morning afternoon evening behalf someone somebody first muna worth amount total money cash pera that mine received recieved receive got get hold holding held keeping am").split(/\s+/),
);

/**
 * What the money was for, in their own words: "food" from "i paid my friend
 * food 1000 and hes gonna pay me later". The card had no trace of it.
 */
export function whatForIn(text: string, who: string | null, accounts: readonly string[]): string {
  const at = payBackClauseAt(text);
  // "He's gonna pay me the 200 for the snacks": the paying said first, and what for after it.
  const upTo = (at < 6 ? text.slice(at).replace(/^.*?\bpay\s+me\b/i, "") : text.slice(0, at)).split(/[.;!?\n]/)[0] ?? "";
  const names = new Set([who ?? "", ...accounts].flatMap((n) => n.toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length > 1));
  const role = WHO_THEY_ARE.exec(upTo)?.[1]?.toLowerCase() ?? "";
  const words = upTo
    .replace(/(?:₱|php|p(?=\d))?\s*\d[\d,]*(?:\.\d+)?\s*k?\b/gi, " ")
    .replace(/\b(?:on\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, " ")
    .split(/[^A-Za-z0-9'\u2019&-]+/)
    .filter((w) => {
      const plain = w.toLowerCase().replace(/['\u2019]s$/, "");
      return plain.length > 1 && !NOT_WHAT_FOR.has(w.toLowerCase()) && !NOT_WHAT_FOR.has(plain) && !names.has(plain) && plain !== role;
    });
  return words.length > 0 && words.length <= 6 ? words.join(" ") : "";
}

const RECEIVABLE_EFFECTS: readonly DebtEffect[] = ["lend", "collect"];

/**
 * The same movement on the line a person already has, the money still going
 * the way it went. Father owes for a bill, and what he sends is held on that
 * line: it comes in as a payment back, and passing it on is paid for him.
 *
 * It was turned round instead: "papa gave me 300 for his bill" became money
 * lent to him, out of an account it had just come into (29 December 2026).
 */
export function onTheirLine(draft: Draft, kind: "receivable" | "payable"): Draft {
  const same: Partial<Record<DebtEffect, DebtEffect>> = kind === "receivable" ? { draw: "collect", repay: "lend" } : { lend: "repay", collect: "draw" };
  const effect = draft.debtEffect ? same[draft.debtEffect] : undefined;
  return effect ? { ...withDebtEffect(draft, effect), behalf: kind === "receivable" ? "owed" : "held" } : draft;
}

/**
 * Fill the line and the amount a debt sentence leaves out, where only one
 * answer fits.
 */
export function fillDebt(
  draft: Draft,
  told: string,
  debts: readonly Debt[],
  transactions: readonly Transaction[],
  accounts: readonly string[],
  asOf: IsoDate,
): DebtFill {
  // "Add a new loan from Ana 2000" names Ana: filed on the only loan there was (30 December 2026).
  const text = asHappened(told);
  const notes: string[] = [];
  const live = debts.filter((d) => !d.archived);
  let next = draft;
  let newPerson: string | undefined;

  /*
   * A line the reader named by its name, as an id made from that name. A
   * line renamed in Settings keeps the id it was made with, so that id named
   * no line and the card showed none picked. Matched to the line it means.
   */
  if (next.debtId && !debts.some((d) => d.id === next.debtId)) {
    const byName = debts.find((d) => makeDebtId(d.name) === next.debtId);
    next = byName ? { ...next, debtId: byName.id } : { ...next, debtId: undefined };
  }

  /*
   * "Ana paid 100", when Ana owes them: Ana is the one paying, so it comes
   * in. By the one acting and the line there is, never by "paid" alone.
   */
  const into = accounts.filter((a) => a.trim()).map((a) => a.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const bare = into ? text.replace(new RegExp(String.raw`\s+(?:to|in|into|via|on)\s+(?:my\s+)?(?:${into})(?![\w])`, "gi"), "") : text;
  const payer = (next.debtEffect === "repay" || next.debtEffect === undefined) && !next.behalf ? whoPaid(bare) : null;
  const theirLine = payer ? live.find((d) => d.kind === "receivable" && d.form !== "pass-through" && d.counterpartyType === "person" && namesPerson(payer, d.name)) : undefined;
  if (theirLine) next = { ...withDebtEffect(next, "collect"), debtId: theirLine.id };
  /*
   * "Dan paid 300 for the pizza", with Dan owing them: Dan acted, so it is
   * no payment of theirs to Dan. It opened a second line of what they owe
   * him, already paid (30 December 2026). What it was is asked.
   */
  const actor = !theirLine && next.debtEffect === "repay" && !next.behalf && !PAID_FOR_ME.test(text) && !PAID_TO_ME.test(text) ? /^\s*(?:my\s+)?(?!(?:i|we|ako|kami)\b)([a-z][\w'-]*)\s+(?:just\s+|already\s+|also\s+|has\s+)?(?:paid|payed)\b/i.exec(text)?.[1] : undefined;
  const owing = actor ? live.find((d) => d.kind === "receivable" && d.form !== "pass-through" && d.counterpartyType === "person" && namesPerson(actor, d.name)) : undefined;
  if (owing && !live.some((d) => d.kind === "payable" && d.counterpartyType === "person" && namesPerson(actor!, d.name))) next = { ...next, debtEffect: undefined, debtId: owing.id };

  /*
   * "Bank Loan paid me 5000", "Ben paid me 100" with Ben owing them nothing:
   * money in, read as a payment on the line, money out. Whether it is
   * borrowed is theirs to say, as with "Ben gave me 100", so it is asked.
   */
  if (!next.behalf && (next.debtEffect === "repay" || next.debtEffect === "collect") && PAID_TO_ME.test(text)) {
    const word = (name: string): boolean => name.trim().length > 2 && ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `.includes(` ${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ")} `);
    const givers = live.filter((d) => d.form !== "pass-through" && word(d.name)).sort((a, b) => b.name.length - a.name.length);
    const owing = givers.find((d) => d.kind === "receivable");
    if (owing) next = { ...withDebtEffect(next, "collect"), debtId: owing.id };
    else if (givers[0]) next = { ...next, debtEffect: undefined, debtId: givers[0].id, toWallet: next.toWallet || next.fromWallet, fromWallet: "" };
  }

  /*
   * A person is on one side at a time. Lending Ben 700 while owing him was
   * turned into borrowing from him, money out read as money in, because the
   * one Ben on the list was someone owed (22 December 2026 sweep). A
   * movement that belongs on the other side is matched to their line there,
   * or starts one; it is never turned round to fit. A credit line still
   * reads the effect its own way below.
   */
  const effectSide = next.debtEffect === "lend" || next.debtEffect === "collect" ? "receivable" : next.debtEffect === "draw" || next.debtEffect === "repay" ? "payable" : null;
  const wrongSide = (d: Debt): boolean => effectSide !== null && !next.behalf && d.form !== "pass-through" && d.counterpartyType === "person" && d.kind !== effectSide;
  const apart = debts.find((d) => d.id === next.debtId && wrongSide(d));
  if (apart) next = { ...next, debtId: undefined };
  const keptApart = (d: Debt): void => {
    notes.push(
      d.kind === "payable"
        ? `You already owe **${d.name}**. This is money ${d.name} owes you, so it is kept on its own line and neither changes the other.`
        : `**${d.name}** already owes you. This is money you owe ${d.name}, so it is kept on its own line and neither changes the other.`,
    );
  };

  if (!next.debtId) {
    const notThem = [...accounts, ...live.filter((d) => d.counterpartyType !== "person").map((d) => d.name)];
    // Nobody named: what they called them, for money that is someone else's or lent to someone.
    const lender = !next.behalf && (next.debtEffect === "draw" || next.debtEffect === "repay" || next.debtEffect === undefined) ? lenderIn(text, next.debtEffect, notThem) : { who: null, said: false };
    const person = apart?.name ?? lender.who ?? personIn(text, notThem) ?? (next.behalf || RECEIVABLE_EFFECTS.includes(next.debtEffect ?? "draw") ? roleIn(text) : null);
    const named = (d: Debt): boolean => {
      const name = d.name.trim().toLowerCase();
      const who = (d.counterparty ?? "").trim().toLowerCase();
      const said = person!.toLowerCase();
      return (
        name === said ||
        who === said ||
        name.split(/[^a-z0-9]+/).includes(said) ||
        said.split(" ").includes(name) ||
        // "papa" is Father: what the family calls them names them too.
        (d.counterpartyType === "person" && namesPerson(person!, d.name))
      );
    };
    /*
     * An archived line named outright is that line: saving reopens it, with
     * its history (App's `reopened`). "I paid 1000 to PNB loan" asked which
     * debt, and "lent 300 to Tita" offered a second Tita (20 October 2026).
     */
    // What they paid for the owner is the owner's to pay back, never money held or paid for them.
    const fitting = (d: Debt): boolean => named(d) && !wrongSide(d) && !(d.form === "pass-through" && (PAID_FOR_ME.test(text) || LENT_ME.test(text) || BORROWED_FROM.test(text)));
    const byName = person ? (live.find(fitting) ?? debts.find((d) => d.archived && fitting(d))) : undefined;
    const other = byName ? undefined : (apart ?? (person ? live.find((d) => named(d) && wrongSide(d)) : undefined));
    if (other) keptApart(other);

    if (byName && next.behalf === "held" && next.debtEffect === "writeoff" && byName.form === "pass-through" && byName.kind === "receivable") {
      // Theirs, kept by the owner, is income. On the line of what they owe, the same row would be a debt let go: spending.
      newPerson = byName.name;
    } else if (byName && (!next.behalf || byName.form === "pass-through")) {
      // Someone on the list for money on their behalf makes the card On behalf, on their side.
      next = {
        ...next,
        debtId: byName.id,
        ...(byName.form === "pass-through" ? { behalf: byName.kind === "receivable" ? ("owed" as const) : ("held" as const) } : {}),
      };
    } else if (
      person &&
      (other || next.behalf || lender.who !== null || next.debtEffect === undefined || RECEIVABLE_EFFECTS.includes(next.debtEffect) || /\b(borrow|borrowed|utang|owed?)\b/i.test(text) || PAID_FOR_ME.test(text))
    ) {
      newPerson = person;
    } else if (!next.behalf && !lender.said && !/\bowed?\s+(?:to\s+)?(?:her|him|them)\b|\bfrom\s+(?:her|him|them)\b/i.test(text)) {
      const receivable = next.debtEffect !== undefined && RECEIVABLE_EFFECTS.includes(next.debtEffect);
      const pool = live.filter((d) => (receivable ? d.kind === "receivable" : d.kind === "payable") && d.form !== "pass-through");
      const saysCredit = /\b(credit|card)\b/i.test(text);
      const saysLoan = /\b(loan|loans|installment|instalment|hulog)\b/i.test(text);
      const narrowed = saysCredit
        ? pool.filter((d) => (d.form ?? "credit-line") === "credit-line")
        : saysLoan
          ? pool.filter((d) => d.form === "term-loan" || d.form === "informal")
          : pool.filter((d) => d.counterpartyType !== "person");
      const only = narrowed.length === 1 ? narrowed[0] : undefined;
      if (only) {
        next = { ...next, debtId: only.id };
        notes.push(`Filed against **${only.name}**, your only ${saysLoan ? "loan" : receivable ? "receivable" : "credit line"}.`);
      }
    }
  }

  // The amount, when a payment was said without one and the Debt screen has a figure due.
  const debt = live.find((d) => d.id === next.debtId);
  if (debt && next.amount === null && next.debtEffect === "writeoff" && next.behalf) {
    const left = Math.abs(positionOf(debt, transactions, asOf).outstanding);
    if (left > 0) {
      next = { ...next, amount: left };
      notes.push(`The amount is everything left on it, **${formatMoney(left)}**. Change it if only part of it is meant.`);
    }
  }
  if (debt && next.amount === null && (next.debtEffect === "repay" || next.debtEffect === "collect")) {
    const position = positionOf(debt, transactions, asOf);
    const due = debtDue(position, transactions, asOf);
    /*
     * "I already paid my balance" is the whole of it, like "paid off". It was
     * read as the instalment due, which on a credit line happened to be the
     * same figure, and on a loan would not have been.
     */
    const whole = /\b(full|fully|all of it|the rest|remaining|natira|paid off|pay off|whole|everything|settled?|(?:my|the) (?:whole |remaining |outstanding )?balance|cleared?|zero)\b/i.test(text);
    const figure = whole ? position.outstanding : due.amountDue;
    if (figure > 0) {
      next = { ...next, amount: figure };
      notes.push(
        whole
          ? `The amount is everything still owed on it, **${formatMoney(figure)}**. Change it if you paid a different figure.`
          : `The amount is what is due on it, **${formatMoney(figure)}**. Change it if you paid a different figure.`,
      );
    }
  }

  // The chosen line decides which way round the effect reads.
  // An archived line named outright is that line too: saving reopens it.
  const line = debt ?? debts.find((d) => d.id === next.debtId);
  if (line?.form === "pass-through") next = onTheirLine(next, line.kind);
  else if (debt && next.debtEffect) {
    const flipped =
      debt.kind === "receivable" && (next.debtEffect === "draw" || next.debtEffect === "repay")
        ? next.debtEffect === "draw" ? "lend" : "collect"
        : debt.kind === "payable" && (next.debtEffect === "lend" || next.debtEffect === "collect")
          ? next.debtEffect === "lend" ? "draw" : "repay"
          : null;
    if (flipped) next = withDebtEffect(next, flipped);
  }

  if (next.behalf && !next.description.trim()) {
    const whatFor = whatForIn(text, newPerson ?? debts.find((d) => d.id === next.debtId)?.name ?? null, accounts);
    if (whatFor) next = { ...next, description: whatFor };
  }

  return { draft: next, newPerson, notes };
}

/**
 * Someone archived under this name, on this side and of this form.
 *
 * Lending to Tita again after her loan was settled and archived made a
 * second "Tita", with an empty history beside the first (3 October 2026).
 * The same person named again is the one already kept: reopened, not
 * doubled. Only on the same side (owed to you, or owed by you) and the same
 * form (on someone's behalf, or not), so a different relationship stays
 * apart.
 */
export function archivedNamed(name: string, kind: Debt["kind"], behalf: boolean, debts: readonly Debt[]): Debt | undefined {
  const said = name.trim().toLowerCase();
  if (!said) return undefined;
  return debts.find(
    (d) => d.archived && d.name.trim().toLowerCase() === said && d.kind === kind && (d.form === "pass-through") === behalf,
  );
}

/**
 * A new person, as the Add form makes one, for the button on the card.
 *
 * Lent to or paid back by: they owe you. Borrowed from: you owe them.
 */
export function personDebt(name: string, draft: Draft, debts: readonly Debt[], fallbackWallet: string): Debt {
  const kind: Debt["kind"] = draft.behalf
    ? draft.behalf === "owed"
      ? "receivable"
      : "payable"
    : draft.debtEffect === "lend" || draft.debtEffect === "collect"
      ? "receivable"
      : "payable";
  // Named before and archived since: the same person again, brought back with their history.
  const before = archivedNamed(name, kind, Boolean(draft.behalf), debts);
  if (before) return { ...before, archived: false };
  const base = makeDebtId(name);
  let id = base;
  for (let n = 2; debts.some((d) => d.id === id); n += 1) id = `${base}-${n}`;
  return {
    id,
    name: name.trim(),
    kind,
    form: draft.behalf ? "pass-through" : "informal",
    counterparty: name.trim(),
    counterpartyType: "person",
    openedDate: draft.date,
    wallet: draft.fromWallet || draft.toWallet || fallbackWallet,
    interestType: "none",
    interestRate: 0,
    notes: "",
    archived: false,
  };
}
