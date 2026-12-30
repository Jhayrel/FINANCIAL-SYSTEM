/**
 * Money passing through the owner, whatever shape the story takes.
 *
 * `passedOn.ts` reads the plain one: somebody sent it for somebody else, and
 * the owner gave it. The owner asked for the ones like it (29 December 2026),
 * and they are all the same few movements in another order:
 *
 * - an errand: "sent me 1000 to buy groceries for her, I bought 850"
 * - the change kept, given back, or still held
 * - several people chipping in, or several to give it to
 * - given in two parts, from two accounts
 * - part of it for the owner, a tip for the trouble, or their own added to it
 * - sent by mistake and sent back
 * - their pay received through the owner's account and handed over
 * - given first and paid back after, or still to be paid back
 *
 * Each becomes one movement a card, on that person's line, so the balances
 * follow the tested debt rules. Nothing is worked out that was not said: a
 * story missing a part is left to the other readers.
 */
import { namesPerson } from "./behalfFor";
import { accountPattern, accountsIn } from "./betweenAccounts";
import { isWhatIf } from "./chatMeant";
import { formatMedium } from "./dates";
import { withoutDate } from "./dayWords";
import { withDebtEffect, type Draft } from "./entry";
import { figuresIn, formatMoney, type Centavos } from "./money";
import {
  amountIn,
  asksIfItCan,
  BEFORE_VERB,
  COUNT,
  dayOf,
  feeIn,
  FIG,
  gaveFrom,
  GAVE_ME,
  GROUP,
  I_DID,
  isKin,
  meantFor,
  NAME,
  occasionIn,
  person,
  readPassedOn,
  sentToMe,
  storyText,
  withoutAccounts,
  type PassedOn,
} from "./passedOn";
import type { IsoDate } from "./types";

export type Step =
  /** Theirs, into the owner's account. */
  | "came"
  /** Passed on, or paid for them. */
  | "gave"
  /** What was over, given back to them. */
  | "returned"
  /** What was over, theirs to keep now. */
  | "kept"
  /** The owner's own money first, for them. */
  | "advanced"
  | "paidBack"
  /** The owner's own gift on top. */
  | "own"
  /** Theirs to the owner: a share of it, or a tip. */
  | "forMe";

export interface Move {
  readonly step: Step;
  /** Whose money it is, which is the line it goes on. */
  readonly who: string;
  readonly to: string;
  readonly account: string;
  readonly amount: Centavos;
  /** The owner's own cost to send it. */
  readonly fee: Centavos;
  readonly on: IsoDate;
  readonly about: string;
}

export interface Story {
  readonly moves: readonly Move[];
  /** What was bought or paid, for an errand: "groceries". */
  readonly errand: string;
  /** Part of what was given is a fee their money covered. */
  readonly feeTheirs: Centavos;
  readonly asked: boolean;
}

const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);
const NUMBERS: Record<string, number> = { both: 2, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const countOf = (word: string | undefined): number => (word ? (NUMBERS[word.toLowerCase()] ?? (/^\d{1,2}$/.test(word) ? figuresIn(word)[0]! / 100 : 1)) : 1);
const re = (source: string, flags = "i"): RegExp => new RegExp(source, flags);

/** Who sent it when they are not known: a wrong send. */
const STRANGER = "Unknown sender";
const EACH = /\b(?:each|apiece|per\s+(?:person|head)|kada|tig|isa(?:'t|t)?\s+isa)\b/i;
const MISTAKE = /\b(?:by\s+(?:mistake|accident)|accident(?:al)?ly|mistaken(?:ly)?|wrong(?:ly)?\s+(?:send|sent|number|person|transfer|account)|maling?\s+(?:send|padala)|nagkamali|na-?wrong\s*send|not\s+(?:mine|for\s+me))\b/i;
const SENT_BACK = /\b(?:back|return(?:ed)?|refunded|binalik|ibinalik|isinauli|sinauli)\b/i;

// ── What became of what was over ───────────────────────────────────────────

interface Over {
  readonly step: "kept" | "returned" | "held";
  readonly amount: Centavos | null;
  readonly account: string;
}

const CLAUSES = /(\s*(?:[;.!?]|,(?!\d)|\b(?:and|but|then|so|while|tapos|pero|kaya)\b)\s*)/i;

/**
 * The part of the story about the change or the rest, and the words without
 * it. "She said keep the change", "returned the 150 change", "60 is left".
 */
function overIn(text: string, accounts: readonly string[]): { readonly over: Over | null; readonly rest: string } {
  const bits = text.split(CLAUSES);
  let over: Over | null = null;
  const kept = bits.map((bit, i) => {
    if (i % 2 === 1 || over) return bit;
    const figure = figuresIn(bit).filter((n) => n >= 100)[0] ?? null;
    const names = /\b(?:change|rest|remaining|remainder|left\s*over|extra|excess|sukli|sobra|natira|tira)\b/i.test(bit);
    const account = accountsIn(bit, accounts)[0] ?? "";
    if (/\b(?:keep|kept|mine\s+now|is\s+mine|akin\s+na|sa\s+akin\s+na)\b/i.test(bit) && (names || /\b(?:it|that|\d)/i.test(bit))) {
      over = { step: /\b(?:still|until|muna|for\s+(?:her|him|them|now|later))\b/i.test(bit) ? "held" : "kept", amount: names || figure === null ? figure : figure, account };
      return " ";
    }
    if (names && SENT_BACK.test(bit)) {
      over = { step: "returned", amount: figure, account };
      return " ";
    }
    if (names && /\b(?:gave|give|sent|send|handed)\s+(?:(?:her|him|them|my\s+\w+)\s+)?(?:the|her|his|their)\b/i.test(bit)) {
      over = { step: "returned", amount: figure, account };
      return " ";
    }
    if (names || /\b(?:left|still\s+(?:have|with\s+me|hold))\b/i.test(bit)) {
      // "850 and 150 left": the figure is what is over, and never what was paid.
      if (!I_DID_ONCE.test(bit) || /\bstill\b/i.test(bit)) {
        over = { step: "held", amount: figure, account };
        return " ";
      }
    }
    return bit;
  });
  return { over, rest: over ? kept.join("") : text };
}
const I_DID_ONCE = new RegExp(I_DID.source, "i");

// ── The parts that are the owner's ─────────────────────────────────────────

const TIP = re(
  String.raw`(?:[,.;]|\band\b|\bthen\b)?\s*(?:(?:she|he|they|(?:my\s+)?${NAME})\s+)?(?:even\s+|also\s+)?(?:gave|give|paid|tipped|sent)\s+me\s+(?:an?\s+)?(?:extra\s+|another\s+)?${FIG}\s*(?:pesos?\s+|php\s+)?(?:(?:as|for)\s+(?:an?\s+|the\s+|my\s+)?(?:tip|thanks|thank\s+you|trouble|effort|help(?:ing)?|time|reward|merienda|snack|favou?r|service|pamasahe|doing\s+it|letting)|tip\b)[^,.;]*`,
);
const MINE = re(
  String.raw`(?:[,.;]|\band\b|\bbut\b|\bthen\b)?\s*(?:(?:the\s+)?(?:other|remaining)\s+)?${FIG}\s*(?:pesos?\s+|php\s+)?(?:of\s+(?:it|that)\s+)?(?:is\s+|are\s+|was\s+|ay\s+)?(?:for\s+me|for\s+my(?:self|\s+own|\s+allowance)|mine|sa\s+akin|akin|para\s+sa\s+akin|my\s+(?:own\s+)?(?:share|allowance|money))\b`,
);
const REST_MINE = /(?:[,.;]|\band\b|\bbut\b)?\s*(?:the\s+)?(?:rest|other)\s+(?:is\s+|are\s+)?(?:for\s+me|mine|akin|sa\s+akin)\b/i;

interface Own {
  readonly text: string;
  readonly mine: Centavos;
  readonly tip: Centavos;
  readonly tipInto: string;
}

/** "1500 is for my sister and 500 is mine", "he gave me 50 for the trouble", taken out of the story. */
function ownPart(text: string, accounts: readonly string[]): Own {
  const tip = TIP.exec(text);
  const tipAmount = figuresIn(tip?.[1] ?? "")[0] ?? 0;
  // Only after the money it is a thank-you for: the first thing sent is never the tip.
  let left = tip && tip.index > 0 && tipAmount > 0 && sentToMe(text.slice(0, tip.index), accountPattern(accounts)) ? `${text.slice(0, tip.index)} ${text.slice(tip.index + tip[0].length)}` : text;
  const tipped = left !== text;
  const found = MINE.exec(left);
  const rest = found ? null : REST_MINE.exec(left);
  const cut = found ?? rest;
  if (!cut || cut.index === 0) return { text: left, mine: 0, tip: tipped ? tipAmount : 0, tipInto: tipped ? (accountsIn(tip?.[0] ?? "", accounts)[0] ?? "") : "" };
  const without = `${left.slice(0, cut.index)} ${left.slice(cut.index + cut[0].length)}`;
  const figures = figuresIn(without).filter((n) => n >= 100);
  const whole = figures[0] ?? 0;
  const said = figuresIn(found?.[1] ?? "")[0] ?? 0;
  const mine = found ? said : whole - (figures[1] ?? whole);
  const theirs = whole - mine;
  if (mine <= 0 || whole <= 0) return { text: left, mine: 0, tip: tipped ? tipAmount : 0, tipInto: "" };
  // "2000, 1500 for my sister and 500 mine" says the whole first; "500 for my sister and 500 for me" does not.
  if (rest || figures.slice(1).includes(theirs)) left = without.replace(re(FIG), " ");
  else left = without;
  return { text: left, mine, tip: tipped ? tipAmount : 0, tipInto: tipped ? (accountsIn(tip?.[0] ?? "", accounts)[0] ?? "") : "" };
}

// ── The shapes ─────────────────────────────────────────────────────────────

interface Ctx {
  readonly text: string;
  readonly accounts: readonly string[];
  readonly asOf: IsoDate;
}

/** The owner's first act in the story, after what is only spoken of. */
const firstAct = (text: string): RegExpMatchArray | undefined => [...text.matchAll(I_DID)].filter((m) => !/\bspent\b/i.test(m[0]))[0];

/** The story cut in two: what came in, and what the owner did. */
function halves(text: string, cameAt: number): { readonly came: string; readonly did: string } {
  const act = firstAct(text);
  if (!act) return { came: text.slice(cameAt), did: "" };
  return cameAt < act.index! ? { came: text.slice(cameAt, act.index), did: text.slice(act.index) } : { came: text.slice(cameAt), did: text.slice(act.index, cameAt) };
}

const intoOf = (came: string, accounts: readonly string[]): string => accountsIn(came.replace(/\b(?:cannot|can'?t|could\s*n[o']t|because|since)\b.*$/i, " "), accounts)[0] ?? "";

/** Withdrawn to hand over: it left the account it was in, and Cash is where it was before. */
const WITHDREW = /\b(?:withdrew|withdrawn|withdraw|cashed\s+(?:it\s+)?out|na-?withdraw|winithdraw)\b/i;
const outOf = (did: string, into: string, accounts: readonly string[]): string => {
  if (WITHDREW.test(did)) return accountsIn(did, accounts).find((a) => a.toLowerCase() !== "cash") ?? (into.toLowerCase() === "cash" ? "" : into);
  return gaveFrom(did, accounts) || (/\b(?:own|instead|sarili(?:ng)?)\b/i.test(did) ? "" : into);
};

/** Everyone who sent some of it, with how much each. */
function senders(came: string, first: string, ctx: Ctx, before: string): { readonly who: string; readonly amount: Centavos; readonly into: string }[] {
  const more = [...came.matchAll(re(String.raw`\b(?:and|tapos|plus|then|also|at|si)\s+(?:my\s+|our\s+)?(${NAME})\s+${BEFORE_VERB}(?:${GAVE_ME}\s+(?:me\s+)?)?${FIG}`, "gi"))].flatMap((m) => {
    const who = person(m[1], false) ? person(m[1], false, true) : null;
    return who && !namesPerson(who, first) ? [{ at: m.index, who, amount: figuresIn(m[2] ?? "")[0] ?? 0 }] : [];
  });
  const common = intoOf(came, ctx.accounts);
  const own = came.slice(0, more[0]?.at ?? came.length);
  let amount = amountIn(feeIn(own).rest) ?? 0;
  const count = countOf(re(String.raw`\b(${COUNT})\s+(?:of\s+)?(?:my\s+|our\s+)?(?:\w+\s+)?(?:${GROUP})\b`).exec(`${before} ${came}`)?.[1]);
  if (re(`^(?:${GROUP})$`).test(first) && EACH.test(own)) amount = count > 1 ? amount * count : 0;
  return [
    { who: first, amount, into: intoOf(own, ctx.accounts) || common },
    ...more.map((m, i) => ({ who: m.who, amount: m.amount, into: intoOf(came.slice(m.at, more[i + 1]?.at ?? came.length), ctx.accounts) || common })),
  ];
}

interface Give {
  readonly to: string;
  readonly amount: Centavos;
  readonly fee: Centavos;
  readonly account: string;
}

/** Several to give it to, or several accounts it was given from. Null when it is one giving. */
function gives(came: string, did: string, total: Centavos, into: string, ctx: Ctx): readonly Give[] | null {
  const { fee, rest } = feeIn(did);
  const feeEach = fee !== null && re(String.raw`${FIG}\s*(?:pesos?\s+)?(?:fee|charge)\w*\s+(?:each|apiece|per)|\b(?:each|both)\b[^.]*\bfee`).test(did);
  const pattern = accountPattern(ctx.accounts);
  const clean = withoutAccounts(did, ctx.accounts);
  // "500 to Ana and 300 to Ben".
  const named = [...clean.matchAll(re(String.raw`${FIG}\s*(?:pesos?\s+|php\s+)?(?:to|for|kay|sa)\s+(?:my\s+|our\s+)?(${NAME})`, "gi"))].flatMap((m) => {
    const to = person(m[2], false);
    return to ? [{ to, amount: figuresIn(m[1] ?? "")[0] ?? 0 }] : [];
  });
  if (named.length > 1) {
    const account = outOf(did, into, ctx.accounts);
    return named.map((n, i) => ({ ...n, fee: feeEach || i === 0 ? (fee ?? 0) : 0, account }));
  }
  const to = meantFor(withoutAccounts(came, ctx.accounts)) ?? meantFor(clean);
  // "300 from Wallet B and 200 from cash".
  if (pattern && to) {
    const parts = [...did.matchAll(re(String.raw`${FIG}\s*(?:pesos?\s+|php\s+)?(?:from|using|in|via|with|sa|galing(?:\s+sa)?)\s+(?:my\s+)?(${pattern})(?![a-z0-9])`, "gi"))];
    const found = parts.map((m, i) => ({
      to,
      amount: figuresIn(m[1] ?? "")[0] ?? 0,
      account: accountsIn(m[2] ?? "", ctx.accounts)[0] ?? "",
      fee: feeIn(did.slice(m.index + m[0].length, parts[i + 1]?.index ?? did.length)).fee ?? 0,
    }));
    if (new Set(found.map((f) => f.account)).size > 1) return found;
  }
  // "For my two siblings, 500 each", "for Ana and Ben".
  const both = re(String.raw`\b(?:for|to|kay|para\s+(?:kay|sa))\s+(?:my\s+)?(${NAME}?)\s+(?:and|at|&)\s+(?:my\s+)?(${NAME})`).exec(withoutAccounts(came, ctx.accounts));
  const pair = both ? [person(both[1], false), person(both[2]?.split(/\s+/)[0], false)].filter((w): w is string => w !== null) : [];
  const n = pair.length === 2 ? 2 : countOf(re(String.raw`\b(${COUNT})\s+(?:younger\s+|older\s+|little\s+|other\s+)?(?:${GROUP})\b`).exec(came.replace(/^.*?\b(?:for|to|para)\b/i, " "))?.[1]);
  if (n < 2 || !to) return null;
  const eachIn = EACH.test(came) ? figuresIn(re(String.raw`${FIG}\s*(?:pesos?\s+)?(?:each|apiece|per)`).exec(came)?.[1] ?? "")[0] : undefined;
  const eachOut = EACH.test(rest) ? figuresIn(re(String.raw`${FIG}\s*(?:pesos?\s+)?(?:each|apiece|per)`).exec(rest)?.[1] ?? "")[0] : undefined;
  const each = eachOut ?? eachIn ?? (total % n === 0 ? total / n : 0);
  if (!each) return null;
  const account = outOf(did, into, ctx.accounts);
  return Array.from({ length: n }, (_, i) => ({ to: pair[i] ?? `${to} (${i + 1} of ${n})`, amount: each, fee: feeEach || i === 0 ? (fee ?? 0) : 0, account }));
}

/** Money in from each sender, then each giving taken from whose money is left. */
function severalStory(ctx: Ctx): Move[] | null {
  const came = sentToMe(ctx.text, accountPattern(ctx.accounts));
  if (!came) return null;
  const { came: inText, did } = halves(ctx.text, came.at);
  if (!did) return null;
  const from = senders(inText, came.who, ctx, ctx.text.slice(Math.max(0, came.at - 30), came.at));
  const cleanIn = withoutAccounts(inText, ctx.accounts);
  const to = meantFor(cleanIn) ?? meantFor(withoutAccounts(did, ctx.accounts));
  let total = from.reduce((s, f) => s + f.amount, 0);
  const into = from[0]!.into;
  const n = countOf(re(String.raw`\b(?:for|to)\s+(?:my\s+)?(${COUNT})\s+(?:younger\s+|older\s+|little\s+|other\s+)?(?:${GROUP})\b`).exec(cleanIn)?.[1]);
  // "500 each for my two siblings" is 1,000 sent, unless the whole was said as well.
  if (from.length === 1 && n > 1 && EACH.test(inText) && figuresIn(inText).filter((f) => f >= 100).length === 1 && !re(`^(?:${GROUP})$`).test(came.who)) {
    total *= n;
    from[0] = { ...from[0]!, amount: total };
  }
  if (from.some((f) => f.amount <= 0)) return null;
  const many = gives(inText, did, total, into, ctx);
  if (from.length === 1 && !many) return null;
  if (!to || from.some((f) => namesPerson(to, f.who))) return null;
  const { fee, rest } = feeIn(did);
  const list = many ?? [{ to, amount: amountIn(rest) ?? total, fee: fee ?? 0, account: outOf(did, into, ctx.accounts) }];
  if (list.reduce((s, g) => s + g.amount, 0) > total) return null;
  const on = dayOf(ctx.text.slice(0, came.at + inText.length), ctx.asOf) ?? dayOf(ctx.text, ctx.asOf) ?? ctx.asOf;
  const gaveOn = dayOf(did, ctx.asOf) ?? on;
  const occasion = occasionIn(ctx.text);
  const forWhom = `${occasion ? `${cap(occasion)} for` : "For"} ${many && new Set(many.map((g) => g.to)).size > 1 ? to : list[0]!.to}`;
  const moves: Move[] = from.map((f) => ({ step: "came", who: f.who, to, account: f.into, amount: f.amount, fee: 0, on, about: `${forWhom}, from ${f.who}` }));
  const left = from.map((f) => f.amount);
  for (const g of list) {
    let need = g.amount;
    let feeDue = g.fee;
    from.forEach((f, i) => {
      const part = Math.min(need, left[i]!);
      if (part <= 0) return;
      moves.push({ step: "gave", who: f.who, to: g.to, account: g.account, amount: part, fee: feeDue, on: gaveOn, about: `${occasion ? `${cap(occasion)} for` : "For"} ${g.to}, from ${f.who}` });
      left[i]! -= part;
      need -= part;
      feeDue = 0;
    });
  }
  return moves;
}

/** What they sent it for, in their words: "her electric bill", "groceries for her", "our project". */
const ERRAND = re(
  String.raw`\b(?:(?:to|so\s+i\s+can|asked\s+me\s+to)\s+(?:go\s+|help\s+)?(?:buy|pay(?:\s+for)?|get|order|purchase|settle|enroll?|book|load)|pambili(?:\s+ng)?|pambayad(?:\s+(?:ng|sa))?|for)\s+([^.,;!?]{2,60}?)(?=\s*(?:[.,;!?]|\b(?:but|and|then|so|i|ako|using|from|in\s+my|in\s+cash|with)\b|$))`,
  "gi",
);
const THEIRS = /\b(?:her|his|their|them|him|niya|nila|nya)\b|\bthe\s+(?:office|company|church|team|class|group|org|organi[sz]ation|shop|store|event|club)\b/i;
/** Their part of something the owner paid is money back, never an errand. */
const A_SHARE = /\b(?:share|part|half|ambag|contribution|debt|utang|loan|payment|balance|order|fare)\b/i;
const FOR_PLACE = re(String.raw`\s*\bfor\s+(?:her|him|them|(?:my\s+|the\s+)?(?:${NAME}))\s*$`);

/** What a boss or a client hands money over for: theirs with no "their" in it. "To buy lunch" may be their gift, so that is not one. */
const EMPLOYER = /^(?:boss|manager|supervisor|client|teacher|employer|amo|adviser|captain)\b/i;
const WORK_THING = /\b(?:office|supplies|materials|papers?|ink|toner|equipment|tools|parts|stocks?|uniforms?|permits?)\b/i;

function errandIn(came: string, who: string, accounts: readonly string[]): string | null {
  for (const m of came.matchAll(ERRAND)) {
    const said = withoutAccounts(m[1] ?? "", accounts).trim();
    if (!said || A_SHARE.test(said) || figuresIn(said).length > 0) continue;
    const group = re(`^(?:${GROUP})$`).test(who);
    if (!THEIRS.test(said) && !(group && /\bour\b/i.test(said)) && !(EMPLOYER.test(who) && WORK_THING.test(said) && !/\bmy\b/i.test(said))) continue;
    const what = said.replace(FOR_PLACE, "").replace(/^(?:her|his|their|our|the|some|a|an)\s+/i, "").replace(/\s+/g, " ").trim();
    if (what && !/^(?:her|him|them|me)$/i.test(what)) return what;
  }
  return null;
}

const STOP = /^(?:i|it|that|this|them|her|him|his|their|our|for|to|the|a|an|and|of|with|using|use|used|from|in|on|my|own|money|cash|only|just|already|worth|php|pesos?|fee|fees|charge|online|today|yesterday|later|earlier|because|so|there|by|via|through|ko|sa|ng|na|yung|ito|bought|buy|paid|pay|ordered|order|settled|gave|give|sent|send|covered|did|then|total|all|everything|exactly|exact|also|now|instead|plus|bill|bills)$/i;
const BUYS = /\b(?:bought|buy|ordered|order|got|spent)\b/i;
const SHOPPING = /\b(?:grocer\w*|market|palengke|ulam|food|needs|things|stuff|supplies|medicines?|gamot|materials|project|event|party|outing|pasalubong|gifts?|snacks|ingredients)\b/i;

/** "To buy groceries for her, I bought 850 from cash": held, then paid for them. */
function errandStory(given: Ctx, over: Over | null): { readonly moves: Move[]; readonly errand: string } | null {
  // "It cost 850", "I only spent 850": what the errand came to, however it is said.
  const ctx: Ctx = { ...given, text: given.text.replace(/\b(?:(?:it|that|this|they|everything|all\s+of\s+it)\s+(?:only\s+|all\s+)?(?:cost|costs|came\s+to|came\s+out\s+(?:to|at)?|was|were)|i\s+(?:only\s+|just\s+)?spent)\s+(?:only\s+|just\s+)?(?=(?:₱|php\s*)?\d)/i, "i paid ").replace(/[\s,;.]+(?:(?:and|so|but|then)\s+)?(?:i\s+)?(?:still|now)\s+have\s+(?:only\s+)?(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*pesos?)?(?:\s+(?:left|remaining|over|more|pa))?/i, "") };
  const came = sentToMe(ctx.text, accountPattern(ctx.accounts));
  if (!came) return null;
  const { came: inText, did } = halves(ctx.text, came.at);
  const errand = errandIn(inText, came.who, ctx.accounts);
  if (!errand) return null;
  const from = senders(inText, came.who, ctx, ctx.text.slice(Math.max(0, came.at - 30), came.at))[0]!;
  if (from.amount <= 0) return null;
  const on = dayOf(ctx.text.slice(0, came.at + inText.length), ctx.asOf) ?? dayOf(ctx.text, ctx.asOf) ?? ctx.asOf;
  const about = `${cap(errand)} for ${came.who}`;
  const moves: Move[] = [{ step: "came", who: came.who, to: "", account: from.into, amount: from.amount, fee: 0, on, about }];
  if (!did) return { moves, errand };
  // What was bought or paid is this, and not something of the owner's own.
  const { fee, rest } = feeIn(did);
  const accounts = accountPattern(ctx.accounts);
  const words = (accounts ? rest.replace(re(`(?<![a-z0-9])${accounts}(?![a-z0-9])`, "gi"), " ") : rest).toLowerCase().match(/[a-z\u00f1']+/g) ?? [];
  const other = words.filter((w) => !STOP.test(w));
  const same = other.some((w) => errand.toLowerCase().includes(w.replace(/s$/, "")));
  if (other.length > 0 && !same && !(BUYS.test(did) && SHOPPING.test(errand))) return null;
  const amount = amountIn(rest) ?? from.amount - (over?.amount ?? 0);
  if (amount <= 0) return null;
  moves.push({ step: "gave", who: came.who, to: "", account: outOf(did, from.into, ctx.accounts), amount, fee: fee ?? 0, on: dayOf(did, ctx.asOf) ?? on, about });
  return { moves, errand };
}

/** Sent to the owner by mistake, or received for them and handed over: it goes back to the same person. */
function backStory(ctx: Ctx): Move[] | null {
  const stranger = re(String.raw`\b(?:someone|somebody|a\s+stranger|some\s+(?:guy|person)|unknown\s+(?:number|person|sender))\s+${BEFORE_VERB}${GAVE_ME}\b`).exec(ctx.text);
  const known = sentToMe(ctx.text, accountPattern(ctx.accounts));
  const wrong = MISTAKE.test(ctx.text);
  const came = known ?? (stranger && wrong ? { at: stranger.index, who: STRANGER } : null);
  if (!came) return null;
  const { came: inText, did } = halves(ctx.text, came.at);
  const through = re(String.raw`^\S+(?:\s+\S+)?\s+(?:(?:received|got)\s+(?:his|her|their)\b|used\s+my\b)`).test(inText);
  if (!wrong && !through) return null;
  const amount = amountIn(feeIn(inText).rest) ?? amountIn(feeIn(did).rest);
  if (!amount) return null;
  const into = intoOf(inText, ctx.accounts);
  const on = dayOf(ctx.text.slice(0, came.at + inText.length), ctx.asOf) ?? dayOf(ctx.text, ctx.asOf) ?? ctx.asOf;
  const about = wrong ? `Sent to me by mistake, ${came.who === STRANGER ? "sender not known" : `from ${came.who}`}` : `Received for ${came.who}`;
  const moves: Move[] = [{ step: "came", who: came.who, to: came.who, account: into, amount, fee: 0, on, about }];
  if (!did) return wrong ? moves : null;
  if (wrong && !SENT_BACK.test(did)) return null;
  const { fee, rest } = feeIn(did);
  const gave = amountIn(rest) ?? amount;
  if (gave > amount) return null;
  moves.push({ step: "gave", who: came.who, to: came.who, account: outOf(did, into, ctx.accounts), amount: gave, fee: fee ?? 0, on: dayOf(did, ctx.asOf) ?? on, about });
  return moves;
}

/** Given first, for them: paid back after, or still to be. */
function advancedStory(ctx: Ctx): { readonly moves: Move[]; readonly feeTheirs: Centavos } | null {
  const act = firstAct(ctx.text);
  if (!act) return null;
  const after = ctx.text.slice(act.index);
  const back = re(String.raw`\b(?:she|he|they|(?:my\s+)?(${NAME}))\s+(?:then\s+|also\s+|just\s+|already\s+)*(?:(?:paid|reimbursed)\s+me|${GAVE_ME}\s+(?:it\s+)?(?:me|back))\b`).exec(after);
  const later = re(String.raw`\b(?:she|he|they|(?:my\s+)?(${NAME}))(?:\s+(?:said\s+(?:(?:she|he|they)\s+)?)?(?:will|would|is\s+going\s+to|is\s+gonna|promised\s+to)|'ll)\s+(?:just\s+)?(?:pay|send|give|transfer|return|reimburse)\s+(?:me|it)\b|\b(?:babayaran|ibabalik)\s+(?:daw\s+)?(?:niya|nya|nila)`).exec(ctx.text);
  if (!back && !later) return null;
  const asked = re(String.raw`\b(${NAME})\s+${BEFORE_VERB}(?:asked|told|wants?|wanted|requested)\s+me\s+to\b`).exec(ctx.text);
  const did = after.slice(0, Math.min(back?.index ?? after.length, later && later.index > act.index! ? later.index - act.index! : after.length));
  const named = person(back?.[1], false) ?? (later ? person(later[1]?.replace(/\s+(?:will|would|is)$/i, ""), false) : null);
  const clean = withoutAccounts(did, ctx.accounts);
  // "I bought load for Ana 100, she already paid me": the only one named is who "she" is.
  const forWhom = [...new Set([...clean.matchAll(re(String.raw`\b(?:for|para\s+(?:kay|sa))\s+(?:my\s+)?(${NAME})|\b(${NAME})['\u2019]s\s+\w+`, "gi"))].map((m) => person(m[1] ?? m[2])).filter((p): p is string => p !== null))];
  const who = (asked ? person(asked[1]) : null) ?? named ?? (back && forWhom.length === 1 ? forWhom[0]! : null);
  if (!who) return null;
  // For them, said: asked by them, "for my mom", "my mom's bill", or they were to send it first.
  const theirs = [...clean.matchAll(re(String.raw`\b(?:for|para\s+(?:kay|sa)|on\s+behalf\s+of)\s+(?:my\s+)?(${NAME})|\b(${NAME})['\u2019]s\s+\w+`, "gi"))].some((m) => {
    const p = person(m[1] ?? m[2], false);
    return p !== null && namesPerson(p, who);
  });
  if (!asked && !theirs && !(back && forWhom[0] === who) && !(later && later.index < act.index!)) return null;
  const others = `${asked ? ctx.text.slice(asked.index + asked[0].length - 3, act.index) : ""} ${clean} ${later && later.index < act.index! ? withoutAccounts(ctx.text.slice(later.index, act.index), ctx.accounts) : ""}`;
  const to = [...others.matchAll(re(String.raw`\b(?:to|for|kay|gave|give|send|sent)\s+(?=(?:my\s+)?(${NAME}))`, "gi"))].map((m) => person(m[1], false)).find((p): p is string => p !== null && !namesPerson(p, who));
  const what = to ? "" : (/\bpa(?:y|id)\s+(?:for\s+)?(?:my\s+)?(?:\w+['\u2019]s|her|his|their)\s+([a-z][a-z\s]{2,30}?)(?=\s*(?:[,.;]|\b(?:from|using|with|and|for|in)\b|$))/i.exec(others)?.[1]?.trim() ?? /\b(?:bought|ordered|got|loaded)\s+(?:some\s+|an?\s+)?([a-z][a-z\s]{2,30}?)\s+for\b/i.exec(others)?.[1]?.trim() ?? "");
  if (!to && !what) return null;
  const { fee, rest } = feeIn(did);
  const amount = amountIn(rest) ?? amountIn(ctx.text.slice(0, act.index));
  if (!amount) return null;
  const got = back ? (amountIn(after.slice(back.index).replace(/\b(?:fee|charge)s?\b/gi, " ")) ?? amount) : 0;
  const feeTheirs = fee && got === amount + fee ? fee : 0;
  const on = dayOf(did, ctx.asOf) ?? dayOf(ctx.text, ctx.asOf) ?? ctx.asOf;
  const occasion = occasionIn(ctx.text);
  const about = to ? `${occasion ? `${cap(occasion)} for` : "For"} ${to}, paid for ${who}` : `${cap(what)} for ${who}`;
  const moves: Move[] = [{ step: "advanced", who, to: to ?? "", account: gaveFrom(did, ctx.accounts), amount: amount + feeTheirs, fee: feeTheirs ? 0 : (fee ?? 0), on, about }];
  if (back) moves.push({ step: "paidBack", who, to: "", account: accountsIn(after.slice(back.index), ctx.accounts)[0] ?? "", amount: got, fee: 0, on: dayOf(after.slice(back.index), ctx.asOf) ?? on, about });
  return { moves, feeTheirs };
}

/** Sent for somebody, and not given yet. */
function heldStory(ctx: Ctx): Move[] | null {
  const came = sentToMe(ctx.text, accountPattern(ctx.accounts));
  if (!came || firstAct(ctx.text)) return null;
  const inText = ctx.text.slice(came.at);
  const to = meantFor(withoutAccounts(inText, ctx.accounts));
  if (!to || !isKin(to) || namesPerson(to, came.who)) return null;
  const from = senders(inText, came.who, ctx, ctx.text.slice(Math.max(0, came.at - 30), came.at));
  if (from.some((f) => f.amount <= 0)) return null;
  const on = dayOf(ctx.text, ctx.asOf) ?? ctx.asOf;
  const occasion = occasionIn(ctx.text);
  return from.map((f) => ({ step: "came", who: f.who, to, account: f.into, amount: f.amount, fee: 0, on, about: `${occasion ? `${cap(occasion)} for` : "For"} ${to}, from ${f.who}` }));
}

/** They only got 490 of the 500: the fee came out of the gift. */
const GOT_LESS = re(String.raw`\b(?:she|he|they|(?:my\s+)?${NAME})\s+(?:only\s+)?(?:got|received)\s+(?:only\s+)?${FIG}(?:\s+only)?\b`);

/** The movements of a plain story (`readPassedOn`, `readGivenOn`). */
export function movesOf(p: PassedOn, onlyGave = false): Move[] {
  const about = `${p.occasion ? `${cap(p.occasion)} for` : "For"} ${p.to}, from ${p.from}`;
  return [
    ...(onlyGave ? [] : [{ step: "came" as const, who: p.from, to: p.to, account: p.into, amount: p.amount, fee: 0, on: p.cameOn, about }]),
    { step: "gave", who: p.from, to: p.to, account: p.out, amount: p.given, fee: p.fee, on: p.gaveOn, about },
    ...(p.ownGift > 0 ? [{ step: "own" as const, who: "", to: p.to, account: p.out, amount: p.ownGift, fee: 0, on: p.gaveOn, about: `${cap(p.occasion || "gift")} for ${p.to}, from me` }] : []),
  ];
}

/** "My friend Dan sent it for me and I paid Dan 510": the owner's giving, by another hand. Null when nobody did. */
function sentForMe(text: string): string | null {
  const by = re(String.raw`(?:\bso\s+)?(?:\bmy\s+)?\b(${NAME})\s+${BEFORE_VERB}(?:sent|gave|delivered|handed|brought|transferred)\s+(?:it|that|the\s+money)\s+(?:to\s+(?:her|him|them)\s+)?for\s+me\b`).exec(text);
  const who = by ? person(by[1], true, true) : null;
  if (!by || !who) return null;
  const without = `${text.slice(0, by.index)} ${text.slice(by.index + by[0].length)}`;
  const paid = without.replace(re(String.raw`\b(?:paid|gave|reimbursed|sent)\s+(?:back\s+)?(?:my\s+)?(?:\w+\s+)?${who.split(" ").pop()}\b`), "sent");
  return paid === without ? null : paid;
}

const QUESTION = /^\s*(?:(?:did|do|does|has|have|was|were|is|are|when|who|which|why|what|where|how|show|list|find|search|edit|change|delete|remove|undo|magkano|kailan|sino|ilan)\b)/i;

/** "Also spent 150 on food": something else was paid for, in the same message. */
const SPENT_ELSE = re(String.raw`\b(?:spent|paid|bought|ordered)\s+(?:also\s+)?${FIG}\s*(?:pesos?\s+|php\s+)?(?:worth\s+of|on|for|of)\s+(?!(?:her|him|them|it|that)\b|the\s+(?:gift|fee|transfer)\b|(?:my\s+)?${NAME}(?:['\u2019]s)?\s+(?:gift|cake)\b)[a-z]`);
/** Every figure said belongs to the story. One that does not is another entry, which must never be lost inside this one. */
function allTold(text: string, moves: readonly Move[], over: Over | null, feeTheirs: Centavos): boolean {
  const known = new Set<number>(over?.amount ? [over.amount] : []);
  const add = (...values: number[]): void => values.forEach((v) => known.add(v));
  const sum = (...steps: Step[]): number => moves.reduce((s, m) => s + (steps.includes(m.step) ? m.amount : 0), 0);
  moves.forEach((m) => add(m.amount, m.fee, m.amount + m.fee));
  const [came, gave, own, forMe] = [sum("came"), sum("gave"), sum("own"), sum("forMe")];
  const fees = moves.reduce((s, m) => s + m.fee, 0);
  add(came, gave, came + forMe, gave + own, came - gave, gave + fees, gave + own + fees, forMe);
  const people = moves.filter((m) => m.step === "came" || m.step === "gave").length;
  // The fee their money covered, and what arrived without it.
  if (feeTheirs > 0) add(feeTheirs, came - feeTheirs, gave - feeTheirs, sum("advanced") - feeTheirs);
  const plain = withoutDate(text).replace(re(String.raw`\b\d{1,2}\s+(?:of\s+)?(?:my\s+)?(?:\w+\s+)?(?:${GROUP})\b`, "gi"), " ");
  return figuresIn(plain).every((n) => known.has(n) || (people > 1 && EACH.test(text) && (came % n === 0 || fees % n === 0)));
}

/** The whole story as movements. Null when any part of it was not said, or when there is more in the message than it. */
export function readStory(message: string, accounts: readonly string[], asOf: IsoDate): Story | null {
  const story = storyIn(message, accounts, asOf);
  if (!story) return null;
  if (!allTold(storyText(message), story.moves, story.over, story.feeTheirs)) return null;
  if (!story.errand && SPENT_ELSE.test(storyText(message))) return null;
  // Money only held, for themselves: `readBehalf` knows their line and what they owe on it.
  const [only] = story.moves;
  return story.moves.length === 1 && only!.step === "came" && (only!.to === "" || only!.to === only!.who) ? null : story;
}

/**
 * The story and the other entries told in the same message: "My mom sent me
 * 500 for my lola, I sent it from Wallet B with 10 fee. Also spent 150 on
 * food." The rest is sent by itself, so neither is lost in the other.
 */
export function storyAmong(message: string, accounts: readonly string[], asOf: IsoDate): { readonly story: Story; readonly told: string; readonly rest: string } | null {
  const whole = readStory(message, accounts, asOf);
  if (whole) return { story: whole, told: message, rest: "" };
  const parts = message.split(/(?<=[.!?;])\s+|\n+|\s*,?\s+(?:and|then|also)\s+(?=(?:i\s+)?(?:also\s+)?(?:spent|paid|bought|ate|ordered)\s+(?:₱|php\s*)?\d)/i).map((p) => p.trim()).filter(Boolean);
  for (let keep = parts.length - 1; keep >= 1; keep -= 1) {
    for (const [told, rest] of [
      [parts.slice(0, keep), parts.slice(keep)],
      [parts.slice(parts.length - keep), parts.slice(0, parts.length - keep)],
    ] as const) {
      const other = rest.join("\n");
      const story = figuresIn(withoutDate(other)).length > 0 ? readStory(told.join(" "), accounts, asOf) : null;
      if (story && story.moves.length > 1) return { story, told: told.join(" "), rest: other };
    }
  }
  return null;
}

function storyIn(message: string, accounts: readonly string[], asOf: IsoDate): (Story & { readonly over: Over | null }) | null {
  const supposing = isWhatIf(storyText(message));
  // "What if my mother sends me 500 for my lola": the same story, supposed.
  const text = supposing ? storyText(message).replace(/\b(?:what\s+if|suppose|supposing|imagine|kunwari|let'?s\s+say|for\s+example)\b[\s,:]*/gi, "").replace(/\b(send|give|transfer)s\s+me\b/gi, "$1 me") : storyText(message);
  if (text.length > 700 || /#\d/.test(text) || QUESTION.test(text) || figuresIn(text).length === 0) return null;
  const asked = asksIfItCan(message);
  const through = sentForMe(text);
  const own = ownPart(through ?? text, accounts);

  // The fee taken out of the gift: they covered it, and it was given whole.
  const less = GOT_LESS.exec(own.text);
  if (less && !firstAct(own.text)) {
    const p = readPassedOn(`${own.text.slice(0, less.index)} i sent ${less[1]} ${own.text.slice(less.index + less[0].length)}`, accounts, asOf);
    if (p && p.feeTheirs > 0) return { moves: movesOf(p), errand: "", feeTheirs: p.feeTheirs, asked, over: null };
  }

  const act = firstAct(own.text);
  const tail = act ? own.text.slice(act.index) : "";
  // With nothing done by the owner, only "keep it" after the money came changes anything.
  const said = act ? null : sentToMe(own.text, accountPattern(accounts));
  const from = act?.index ?? (said ? said.at + (own.text.slice(said.at).search(/[,.;]|\bbut\b/i) + 1 || own.text.length) : own.text.length);
  const looked = overIn(act ? tail : own.text.slice(from), accounts);
  const over = act || looked.over?.step === "kept" ? looked.over : null;
  const ctx: Ctx = { text: over ? `${own.text.slice(0, from)}${looked.rest}` : own.text, accounts, asOf };

  let feeTheirs = 0;
  let errand = "";
  let moves: Move[] | null = null;
  const ahead = advancedStory({ ...ctx, text: own.text });
  if (ahead) ({ moves, feeTheirs } = ahead);
  moves ??= backStory(ctx) ?? severalStory(ctx);
  if (!moves) {
    const p = readPassedOn(ctx.text, accounts, asOf);
    if (p) {
      const { did } = halves(ctx.text, sentToMe(ctx.text, accountPattern(accounts))?.at ?? 0);
      // "300 left" and no figure for what was given: the rest of it was.
      const given = amountIn(feeIn(did).rest) === null && over?.amount ? p.amount - over.amount : p.given;
      // Somebody sent it for the owner and was paid back more: the difference is what it cost to send.
      const cost = through ? { fee: p.fee + p.ownGift, ownGift: 0 } : {};
      moves = movesOf({ ...p, ...cost, given, out: outOf(did, p.into, accounts) || p.out });
      feeTheirs = p.feeTheirs;
    }
  }
  if (!moves) {
    const job = errandStory(ctx, over);
    if (job) ({ moves, errand } = job);
  }
  moves ??= heldStory(ctx);
  if (!moves) return null;

  // What was over: kept, given back, or still held, which is no movement.
  const first = moves[0]!;
  if (first.step === "came" && over && over.step !== "held") {
    const came = moves.reduce((s, m) => s + (m.step === "came" ? m.amount : 0), 0);
    const gave = moves.reduce((s, m) => s + (m.step === "gave" ? m.amount : 0), 0);
    const left = came - gave;
    const amount = over.amount !== null && over.amount <= left ? over.amount : left;
    if (amount > 0) moves.push({ step: over.step, who: first.who, to: "", account: over.step === "returned" ? over.account : "", amount, fee: 0, on: moves[moves.length - 1]!.on, about: `${over.step === "kept" ? "Kept" : "Returned"}: ${gave === 0 ? "all" : "what was left"} of ${errand || `the money for ${first.to || first.who}`}` });
  }
  if (own.mine > 0) moves.push({ step: "forMe", who: first.who, to: "", account: first.account, amount: own.mine, fee: 0, on: first.on, about: `From ${first.who}` });
  if (own.tip > 0) moves.push({ step: "forMe", who: first.who, to: "", account: own.tipInto, amount: own.tip, fee: 0, on: moves[moves.length - 1]!.on, about: `From ${first.who}, for the help` });
  return { moves, errand, feeTheirs, asked, over };
}

// ── Said again, while its cards are open ───────────────────────────────────

const AMEND_WORDS =
  /^(?:i|it|its|it's|the|a|an|is|was|were|are|should|be|been|not|no|and|but|actually|sorry|wait|oops|just|only|really|also|that|this|them|her|him|she|he|they|me|my|to|from|in|into|on|at|of|with|using|use|used|via|gave|give|sent|send|paid|pay|passed|received|recieved|got|came|landed|instead|fee|fees|charge|charged|php|pesos?|amount|account|day|date|both|all|happened|ago|last|week|yesterday|today|kahapon|kanina|money|walang|wala|hindi|ko|ay|na|sa|pala|yung|ang|have|had|has|there|without|wrong|change|make|set|please|now|already)$/i;

/** What a short correction changes: the fee, the amount, an account or the day. Null when it says anything else. */
export function amendStory(moves: readonly Move[], message: string, accounts: readonly string[], asOf: IsoDate): { readonly moves: readonly Move[]; readonly said: readonly string[] } | null {
  const text = message.replace(/\s+/g, " ").trim();
  if (QUESTION.test(text) && !/^\s*(?:change)\b/i.test(text)) return null;
  if (/\?\s*$/.test(text) || text.split(" ").length > 16) return null;
  const pattern = accountPattern(accounts);
  // What it is not is said only to be told from what it is.
  const wrong = String.raw`(?:${FIG}|(?:from\s+|in\s+)?(?:my\s+)?${pattern || "wallet"})`;
  const plain = text.replace(re(String.raw`[\s,]*\b(?:(?:and\s+)?not|instead\s+of|hindi|rather\s+than)\s+${wrong}(?![a-z0-9])`, "gi"), " ").replace(re(String.raw`\b(?:change|make|set)\s+(?:it|that)\s+(?:from\s+${FIG}\s+)?to\b`), "is");
  const day = dayOf(plain, asOf);
  const left = (pattern ? plain.replace(re(`(?<![a-z0-9])${pattern}(?![a-z0-9])`, "gi"), " ") : plain).toLowerCase().match(/[a-z\u00f1']+/g) ?? [];
  if (left.some((w) => !AMEND_WORDS.test(w) && !/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$|^(?:mon|tues|wednes|thurs|fri|satur|sun)day$|^(?:st|nd|rd|th)$/.test(w))) return null;

  const isOut = (m: Move): boolean => m.step === "gave" || m.step === "advanced";
  const isIn = (m: Move): boolean => m.step === "came" || m.step === "paidBack";
  const mineToSay = /\b(?:i\s+(?:\w+\s+)?(?:gave|give|sent|send|used|use|paid|pay|passed)|from|using|used|via)\b/i.test(plain);
  const theirs = !mineToSay && /\b(?:received|recieved|got|came|landed|sent\s+(?:it\s+)?(?:to\s+)?(?:me|my)|(?:she|he|they)\s+(?:sent|gave))\b/i.test(plain);
  const outs = moves.filter(isOut);
  let next = [...moves];
  const said: string[] = [];
  const put = (which: (m: Move) => boolean, patch: Partial<Move>): void => {
    next = next.map((m) => (which(m) ? { ...m, ...patch } : m));
  };

  const none = /\b(?:no|without|walang|wala(?:ng)?)\s+(?:an?\s+)?(?:fee|charge)/i.test(plain);
  const { fee: feeSaid, rest } = feeIn(plain);
  const fee = none ? 0 : feeSaid;
  if (fee !== null) {
    if (outs.length === 0) return null;
    const paying = outs.some((m) => m.fee > 0) ? (m: Move): boolean => isOut(m) && m.fee > 0 : (m: Move): boolean => m === outs[0];
    put(paying, { fee });
    said.push(fee > 0 ? `the fee is ${formatMoney(fee)}` : "there is no fee");
  }
  const named = accountsIn(plain, accounts);
  if (named.length > 1) return null;
  if (named[0]) {
    if (!mineToSay && !theirs) return null;
    const which = theirs ? isIn : isOut;
    if (!next.some(which)) return null;
    put(which, { account: named[0] });
    said.push(theirs ? `it came into ${named[0]}` : `you gave it from ${named[0]}`);
  }
  const amount = fee !== null && feeSaid === null ? null : amountIn(rest);
  if (amount !== null) {
    const which = theirs ? isIn : mineToSay ? isOut : (m: Move): boolean => isIn(m) || isOut(m);
    const ones = next.filter(which);
    if (ones.length === 0 || ones.filter(isIn).length > 1 || ones.filter(isOut).length > 1 || new Set(ones.map((m) => m.amount)).size > 1) return null;
    put(which, { amount });
    said.push(`${theirs ? "what came in" : mineToSay ? "what you gave" : "the amount"} is ${formatMoney(amount)}`);
  }
  if (day) {
    put(theirs ? isIn : mineToSay && next.some(isOut) ? isOut : () => true, { on: day });
    said.push(`${theirs ? "it came" : mineToSay ? "you gave it" : "it was"} on ${formatMedium(day)}`);
  }
  return said.length > 0 ? { moves: next, said } : null;
}

// ── Cards and words ────────────────────────────────────────────────────────

/** Each movement as the draft its card opens with. `who` is blank on the ones that are the owner's own. */
export function storyDrafts(moves: readonly Move[], blank: Draft): { readonly who: string; readonly draft: Draft }[] {
  return moves.map((m) => {
    const base: Draft = { ...blank, category: "", item: "", status: "", date: m.on, amount: m.amount, fee: m.fee, description: m.about };
    if (m.step === "own") return { who: "", draft: { ...base, flow: "Transfer", category: "Transfer", status: "Transferred", fromWallet: m.account, toWallet: "", sentOut: true } };
    if (m.step === "forMe") return { who: "", draft: { ...base, flow: "Revenue", category: "Revenue", status: "Received", fromWallet: "", toWallet: m.account } };
    const owed = m.step === "advanced" || m.step === "paidBack";
    const effect = { came: "draw", gave: "repay", returned: "repay", kept: "writeoff", advanced: "lend", paidBack: "collect" } as const;
    const draft = withDebtEffect({ ...base, flow: "Debt", behalf: owed ? "owed" : "held", fromWallet: m.account, toWallet: "" }, effect[m.step]);
    return { who: m.who, draft };
  });
}

const COUNTED = ["No", "One entry", "Two entries", "Three entries", "Four entries", "Five entries", "Six entries", "Seven entries", "Eight entries"];
const list = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** What it comes to, movement by movement, before the cards. `saved` is the entry that already holds the first part. */
export function storyWords(story: Story, saved?: { readonly key: string; readonly amount: Centavos }): string {
  const { moves, errand, feeTheirs } = story;
  const of = (...steps: Step[]): Move[] => moves.filter((m) => steps.includes(m.step));
  const sum = (ms: readonly Move[]): Centavos => ms.reduce((s, m) => s + m.amount, 0);
  const people = [...new Set(of("came", "gave", "advanced").map((m) => m.who))];
  const who = list(people);
  const wrong = /by mistake/.test(moves[0]?.about ?? "");
  const minus = (c: Centavos): string => `\u2212${formatMoney(c)}`;
  const row = (what: string, m: Move | null, amount: string): string => `| ${what} | ${m === null ? "No money moves" : m.account || "Pick it on the card"} | ${amount} |`;
  const fees = moves.reduce((s, m) => s + m.fee, 0);

  const gave = of("gave");
  const saves = saved ? "One entry is left to add" : (COUNTED[moves.length] ?? `${moves.length} entries`);
  const allKept = gave.length === 0 && of("kept").length > 0;
  const lead = allKept
    ? `it came as ${who}'s money and is yours now, so it is income on the day you were told to keep it.`
    : of("advanced").length > 0
    ? `it was for ${who}, so it is not your spending${of("paidBack").length > 0 ? ", and being paid back is not income" : ""}.`
    : wrong
      ? `it was never yours, so it is not income${gave.length > 0 ? " and sending it back is not spending" : ""}.`
      : `it is ${who}'s money, so it is not income${gave.length > 0 ? ` and ${errand ? "paying for it" : "giving it"} is not spending` : ""}.`;
  const costs = fees > 0 ? `Only the ${formatMoney(fees)} ${fees === moves.find((m) => m.fee > 0)?.fee ? "fee is" : "of fees is"} yours.` : feeTheirs > 0 ? `${who} covered the ${formatMoney(feeTheirs)} fee too, so none of it is yours.` : gave.length > 0 && of("own", "kept").length === 0 ? "None of it is yours." : "";

  const rows = moves.flatMap((m, i): string[] => {
    const fee = m.fee > 0 ? [row("Your fee to send it", m, minus(m.fee))] : [];
    // The fee inside what was given is shown apart, on the first giving.
    const inside = feeTheirs > 0 && i === moves.findIndex((x) => x.step === "gave" || x.step === "advanced") ? feeTheirs : 0;
    const theirsFee = inside > 0 ? [row(`The fee, from ${m.who}'s money`, m, minus(inside))] : [];
    if (m.step === "came") return [row(`${m.who === STRANGER ? "Someone" : m.who} sent it to you`, m, `+${formatMoney(m.amount)}`)];
    if (m.step === "gave") return [row(errand ? `You paid for it: ${errand}` : m.to === m.who ? (wrong ? "You sent it back" : `You gave it to ${m.who}`) : `You gave it to ${m.to}${people.length > 1 ? `, ${m.who}'s part` : ""}`, m, minus(m.amount - inside)), ...theirsFee, ...fee];
    if (m.step === "returned") return [row(`You gave ${m.who} what was left`, m, minus(m.amount)), ...fee];
    if (m.step === "kept") return [row(allKept ? "You keep it" : "You keep what was left", null, formatMoney(m.amount))];
    if (m.step === "advanced") return [row(m.to ? `You gave it to ${m.to}` : "You paid for it", m, minus(m.amount - inside)), ...theirsFee, ...fee];
    if (m.step === "paidBack") return [row(`${m.who} paid you back`, m, `+${formatMoney(m.amount)}`)];
    if (m.step === "own") return [row(`Your own gift to ${m.to}`, m, minus(m.amount)), ...fee];
    return [row(`From ${m.who}, for you`, m, `+${formatMoney(m.amount)}`)];
  });
  if (saved) rows.unshift(`| ${moves[0]!.who} sent it to you | ${saved.key} | +${formatMoney(saved.amount)} |`);

  const lines = [
    `${story.asked ? "Yes, it can. " : ""}**${saves}: ${lead}**${costs ? ` ${costs}` : ""}`,
    ["| What happened | Account | Amount |", "| --- | --- | ---: |", ...rows].join("\n"),
  ];

  // The point of the first story told: the money that came in stays, because the owner's own went in its place.
  const into = [...new Set(of("came").map((m) => m.account))];
  const out = [...new Set(gave.map((m) => m.account))];
  if (into.length === 1 && out.length === 1 && into[0] && out[0] && into[0] !== out[0]) {
    const stays = formatMoney(Math.min(sum(gave), sum(of("came"))));
    lines.push(`The ${stays} that stays in ${into[0]} is yours now, because your own ${stays} from ${out[0]} went in its place.${fees > 0 && moves.length === 2 ? ` In all you are ${formatMoney(fees)} down, the fee.` : ""}`);
  }
  if (gave.length > of("came").length && people.length > 1 && new Set(gave.map((m) => m.to)).size < gave.length) lines.push("What you gave is written once for each person whose money it was, so each of them ends at zero.");

  const notes: string[] = [];
  if (of("kept").length > 0) notes.push(`The ${formatMoney(sum(of("kept")))} you keep is income: pick its kind on the card.`);
  if (of("own").length > 0) notes.push(`The ${formatMoney(sum(of("own")))} on top is your own gift, so it is spending.`);
  if (of("forMe").length > 0) notes.push(`The ${formatMoney(sum(of("forMe")))} for you is income.`);
  if (notes.length > 0) lines.push(notes.join(" "));

  const stands = people.map((p) => {
    const mine = moves.filter((m) => m.who === p);
    const held = (saved?.amount ?? 0) + mine.reduce((s, m) => s + (m.step === "came" || m.step === "paidBack" ? m.amount : m.step === "forMe" || m.step === "own" ? 0 : -m.amount), 0);
    return { p: p === STRANGER ? "anyone" : p, held };
  });
  const after = moves.length === 1 ? "After it" : moves.length === 2 ? "After both" : "After these";
  if (stands.every((s) => s.held === 0)) lines.push(of("advanced").length > 0 ? `${after} nothing is left between you and ${who}.` : `${after} you hold nothing for ${people.length > 1 ? "any of them" : stands[0]?.p}${allKept ? "" : ", so there is nothing more to record"}.`);
  else if (moves.length === 1 && gave.length === 1 && !saved) lines.push(`What ${who} sent you is not on record, so after it ${who} owes you ${formatMoney(-stands[0]!.held)}. If it reached you already, say it, such as "received ${formatMoney(moves[0]!.amount)} from ${who}", and it comes to zero.`);
  else lines.push(`${after} ${list(stands.filter((s) => s.held !== 0).map((s) => (s.held > 0 ? `you ${saved || gave.length > 0 ? "still " : ""}hold ${formatMoney(s.held)} for ${s.p}` : `${s.p} owes you ${formatMoney(-s.held)}`)))}.`);
  return lines.join("\n\n");
}
