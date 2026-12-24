/**
 * A sum a month held to what their own months leave over: "is saving 30000
 * this year good", "how much should I give my sister every month".
 *
 * The first was read as a target to reach and answered with a day's share of
 * it; the second had no answer of the app's, so the model made one up or
 * none came (24 December 2026). Both are the same comparison: what came in,
 * what went out and what was kept in the last three full months. No outside
 * rule is brought in, and what is right to give is left to them.
 */
import { formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { parseAmount, type Centavos } from "./money";
import { incomeOf, monthTotals } from "./totals";
import type { IsoDate, Transaction } from "./types";

type Money = (c: Centavos) => string;
type Per = "day" | "week" | "month" | "year";

const flat = (said: string): string => said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
const NUM = String.raw`(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?(?:\s*(?:pesos?|php))?`;
const PER = String.raw`(?:(?:a|per|each|every)\s+(day|week|month|year)|(dai|week|month|year)ly|(?:this|for\s+the|in\s+a|in\s+the|for\s+this|for\s+a)\s+(week|month|year))`;
const LEAD = String.raw`^(?:(?:ok(?:ay)?|so|and|but|hey|also|please|pls|do\s+you\s+think|sa\s+tingin\s+mo)\b[\s,]*)*`;
const GOOD = String.raw`(?:(?:a\s+)?(?:good|great|nice|bad|smart|wise|realistic|reasonable|healthy|big|decent)(?:\s+(?:idea|amount|goal|start|target|number|plan))?|enough|ok(?:ay)?|fine|too\s+(?:much|little|low|high|big|small)|possible|doable|realistic|worth\s+it|a\s+lot)`;

const perOf = (m: RegExpExecArray, at: number): Per | null => {
  const said = (m[at] ?? m[at + 1] ?? m[at + 2] ?? "").toLowerCase();
  return said === "dai" ? "day" : said === "" ? null : (said as Per);
};
const sumOf = (figure: string | undefined, k: string | undefined): Centavos | null => {
  const v = figure ? parseAmount(figure) : null;
  return v === null || v <= 0 ? null : k ? v * 1000 : v;
};

/* ── Whether a sum is good to save ──────────────────────────────────────── */

export interface SavingIf {
  readonly amount: Centavos;
  readonly per: Per;
  /** "This year": what is in it already counts. */
  readonly thisYear: boolean;
  /** No time was said, so it is taken as a month's, and said so. */
  readonly assumed: boolean;
}

const SAVING = String.raw`(?:saving(?:\s+up)?|putting\s+(?:away|aside)|setting\s+aside|keeping|to\s+save|if\s+i\s+save)`;
const SAVING_GOOD = new RegExp(String.raw`${LEAD}(?:is|would|will|are)\s+(?:it\s+(?:be\s+)?)?(?:${GOOD}\s+)?${SAVING}\s+${NUM}(?:\s+${PER})?(?:\s+(?:be\s+)?${GOOD}(?:\s+(?:for\s+me|na|already|or\s+not))?)?$`, "i");
const SUM_GOOD = new RegExp(String.raw`${LEAD}(?:is|would|will)\s+${NUM}(?:\s+${PER})?\s+(?:be\s+)?${GOOD}\s+(?:to\s+save|to\s+put\s+(?:away|aside)|for\s+(?:my\s+)?savings?|to\s+be\s+saving)(?:\s+${PER})?$`, "i");

/** "Is saving 30000 this year good", "is 2000 a month enough to save". Null without a verdict asked for. */
export function readSavingIf(said: string): SavingIf | null {
  const t = flat(said);
  if (t.length > 110 || !new RegExp(`\\b${GOOD}`, "i").test(t)) return null;
  const one = SAVING_GOOD.exec(t);
  const two = one ? null : SUM_GOOD.exec(t);
  const m = one ?? two;
  const amount = m ? sumOf(m[1], m[2]) : null;
  if (!m || amount === null) return null;
  const named = perOf(m, 3) ?? (two ? perOf(m, 6) : null);
  const per = named ?? "month";
  return { amount, per, assumed: named === null, thisYear: per === "year" && /\bthis\s+year\b/i.test(t) };
}

/* ── How much to give someone ───────────────────────────────────────────── */

export interface GiveAsk {
  /** "Your sister", "Ana". */
  readonly who: string;
  /** The words entries for them may carry. */
  readonly words: readonly string[];
  readonly monthly: boolean;
}

const FAMILY: readonly (readonly string[])[] = [
  ["father", "dad", "daddy", "papa", "tatay", "itay"],
  ["mother", "mom", "mommy", "mama", "nanay", "inay"],
  ["parents", "parent", "magulang"],
  ["brother", "kuya", "bro"],
  ["sister", "ate", "sis"],
  ["wife", "misis"],
  ["husband", "mister"],
  ["grandmother", "grandma", "lola"],
  ["grandfather", "grandpa", "lolo"],
  ["family", "pamilya"],
  ["girlfriend", "gf"],
  ["boyfriend", "bf"],
  ["friend", "kaibigan"],
  ["cousin", "pinsan"],
  ["son", "anak"],
  ["daughter"],
];
/** Given to, but no one by name: "church", never "Church". */
const PLACES_GIVEN = /^(?:church|simbahan|charity|tithes?|offering|donations?)$/;
const GIVE = String.raw`(?:give|send|hand|share\s+with|support|help|ibigay|bigyan|magbigay|ipadala|padalhan|iabot)`;
const HOW_MUCH_GIVE = new RegExp(String.raw`${LEAD}(?:how\s+much|magkano)(?:\s+(?:money|ba|po|ang))*\s+(?:(?:should|can|could|must|shall|may|do|dapat|pwede|pwedeng|kaya|kayang)\s+)(?:(?:i|ko|kong|we|have|need|to|be|afford|ba)\s+)*(?:to\s+)?${GIVE}(?:\s+(?:ko|ba))*\s+(?:to\s+|kay\s+|sa\s+|ang\s+|for\s+)?(?:my\s+)?([a-z][a-z'-]{1,20})\b(?:\s+ko)?((?:\s+(?:with|every|each|per|a|this|month|week|year|monthly|weekly|regularly|always|from|now|on|my|salary|sahod|money|buwan-?buwan|kada|buwan))*)$`, "i");

/** "How much should I give my sister every month". Null for a sum already named: that is a decision. */
export function readGiveAsk(said: string, accounts: readonly string[] = []): GiveAsk | null {
  const t = flat(said);
  if (t.length > 110 || /\d/.test(t)) return null;
  const m = HOW_MUCH_GIVE.exec(t);
  const name = m?.[1]?.toLowerCase() ?? "";
  if (!m || !name || /^(?:it|that|this|them|him|her|away|up|back|you|me|my|the|a|an|for|to|every|each|monthly|more|less|myself|ourselves|savings?|ipon|wallets?|banks?|accounts?|everyone|anyone|someone|people)$/.test(name)) return null;
  // "How much should I send to Wallet B" is a transfer.
  if (accounts.some((a) => a.trim().toLowerCase().split(/\s+/)[0] === name)) return null;
  const kin = FAMILY.find((f) => f.includes(name));
  return { who: kin ? `your ${name}` : PLACES_GIVEN.test(name) ? name : name.replace(/^./, (c) => c.toUpperCase()), words: kin ?? [name], monthly: !/\bthis\s+(?:month|week)\b/i.test(m[2] ?? "") };
}

/* ── What the months leave over ─────────────────────────────────────────── */

interface Months {
  readonly span: string;
  readonly count: number;
  readonly cameIn: Centavos;
  readonly wentOut: Centavos;
  readonly kept: Centavos;
  readonly from: IsoDate;
  readonly to: IsoDate;
}

/** The last three full months with anything in them, a month on average. Null with none. */
export function lastMonths(transactions: readonly Transaction[], asOf: IsoDate): Months | null {
  const first = transactions.reduce((a, t) => (t.date < a ? t.date : a), asOf);
  const y0 = Number(asOf.slice(0, 4));
  const m0 = Number(asOf.slice(5, 7));
  const months = [3, 2, 1].flatMap((back) => {
    const at = y0 * 12 + (m0 - 1) - back;
    const [y, m] = [Math.floor(at / 12), (at % 12) + 1];
    if (lastOfMonth(y, m) < first) return [];
    const { total, revenue } = monthTotals(transactions, y, m);
    return [{ y, m, total, revenue }];
  });
  const [a, b] = [months[0], months[months.length - 1]];
  if (!a || !b) return null;
  const mean = (of: (x: (typeof months)[number]) => Centavos): Centavos => Math.round(months.reduce((s, x) => s + of(x), 0) / months.length);
  const name = (x: typeof a, year: boolean): string => `${MONTH_NAMES[x.m - 1] ?? ""}${year ? ` ${x.y}` : ""}`;
  const [cameIn, wentOut] = [mean((x) => x.revenue), mean((x) => x.total)];
  return { span: months.length === 1 ? name(a, true) : `${name(a, a.y !== b.y)} to ${name(b, true)}`, count: months.length, cameIn, wentOut, kept: cameIn - wentOut, from: `${a.y}-${String(a.m).padStart(2, "0")}-01`, to: lastOfMonth(b.y, b.m) };
}

const monthsSaid = (m: Months): string => (m.count === 1 ? `Your last full month (${m.span})` : `Your last ${m.count === 2 ? "two" : "three"} full months (${m.span})`);
const paceSaid = (m: Months, money: Money): string =>
  m.kept >= 0
    ? `${monthsSaid(m)} kept ${money(m.kept)} a month: ${money(m.cameIn)} came in and ${money(m.wentOut)} went out.`
    : `${monthsSaid(m)} spent ${money(-m.kept)} a month more than came in: ${money(m.cameIn)} came in and ${money(m.wentOut)} went out.`;

const A_YEAR: Readonly<Record<Per, number>> = { day: 365, week: 52, month: 12, year: 1 };

export interface RoomInput {
  /** Rows as the reports count them. */
  readonly rows: readonly Transaction[];
  readonly savings: readonly string[];
  readonly wallets: readonly string[];
  readonly asOf: IsoDate;
}

/** What went into savings this year, less what was taken back out. */
function putAway({ rows, savings, wallets, asOf }: RoomInput): Centavos {
  const [save, spend] = [new Set(savings), new Set(wallets)];
  return rows
    .filter((t) => t.type === "Transfer" && t.date >= `${asOf.slice(0, 4)}-01-01` && t.date <= asOf)
    .reduce((s, t) => s + (!save.has(t.fromWallet) && save.has(t.toWallet) ? t.amount : save.has(t.fromWallet) && spend.has(t.toWallet) ? -t.amount : 0), 0);
}

export function savingIfWords(ask: SavingIf, input: RoomInput, money: Money): string {
  const { asOf } = input;
  const year = asOf.slice(0, 4);
  const months = lastMonths(input.rows, asOf);
  const done = ask.thisYear ? Math.max(0, putAway(input)) : 0;
  const left = ask.amount - done;
  const monthsLeft = 13 - Number(asOf.slice(5, 7));
  if (ask.thisYear && left <= 0) {
    const cameIn = input.rows.filter((t) => t.date >= `${year}-01-01` && t.date <= asOf).reduce((s, t) => s + incomeOf(t), 0);
    return [
      `**Yes, and it is there already.** ${money(done)} went into savings in ${year} so far${left < 0 ? `, ${money(-left)} more than that` : ""}.`,
      cameIn > 0 ? `That is ${Math.round((done * 1000) / cameIn) / 10}% of the ${money(cameIn)} that came in.` : "",
      months ? paceSaid(months, money) : "",
      months && months.kept < 0 ? "So part of what went into savings came out of money already there, not out of what those months left." : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  const each = ask.thisYear ? Math.ceil(left / monthsLeft) : Math.round((ask.amount * A_YEAR[ask.per]) / 12);
  const so = ask.thisYear
    ? `${done > 0 ? `${money(done)} is in savings from ${year} so far, so ${money(left)} is still to go` : `Nothing has gone into savings in ${year} yet`}: ${monthsLeft === 1 ? `all of it by ${formatMedium(`${year}-12-31`)}` : `${money(each)} a month until December`}.`
    : ask.per === "month"
      ? ask.assumed
        ? "Taken as saving it every month."
        : ""
      : `${money(ask.amount)} a ${ask.per} is ${money(each)} a month.`;
  if (!months || months.cameIn <= 0) return [`**There is no full month with income to hold it to yet.**`, so].filter(Boolean).join(" ");
  const share = Math.round((each * 1000) / months.cameIn) / 10;
  const fits = months.kept >= each;
  const lead = fits ? "**Yes, and your months can carry it.**" : months.kept > 0 ? "**It is more than your months leave now.**" : "**Good to aim for, but your months do not leave it yet.**";
  const gap = each - Math.max(0, months.kept);
  return [
    lead,
    so,
    `That is ${share}% of the ${money(months.cameIn)} that usually comes in a month.`,
    paceSaid(months, money),
    fits ? `${money(months.kept - each)} a month would still be left over.` : months.kept > 0 ? `It takes ${money(gap)} a month less spending, or that much more coming in.` : `It takes ${money(each - months.kept)} a month less spending, or that much more coming in.`,
  ]
    .filter(Boolean)
    .join(" ");
}

export function giveWords(ask: GiveAsk, input: RoomInput, money: Money): string {
  const months = lastMonths(input.rows, input.asOf);
  if (!months || months.cameIn <= 0) return `**There is no full month with income to go by yet**, so what is left over in a month is not known. Once one has ended, ask again.`;
  const word = new RegExp(`(?<![a-z])(?:${ask.words.join("|")})(?![a-z])`, "i");
  const gave = input.rows.filter((t) => t.type === "Spending" && t.date >= months.from && t.date <= months.to && (word.test(t.description) || word.test(t.item)));
  const given = gave.reduce((s, t) => s + t.amount, 0);
  const already = given > 0 ? `Entries that name ${ask.who} already come to about ${money(Math.round(given / months.count))} a month in them, and that is counted in what went out.` : "";
  const room = Math.floor(months.kept / 10_000) * 10_000;
  const lead =
    room > 0
      ? `**Up to about ${money(room)} a month fits** without taking from anything else.`
      : months.kept > 0
        ? `**Very little is left over: ${money(months.kept)} a month.**`
        : `**Your months leave nothing over for it yet.**`;
  const how =
    room > 0
      ? `Giving all of it leaves nothing to save, so a part of it is easier to keep up.`
      : "Whatever you give has to come out of other spending, or out of savings.";
  return [lead, paceSaid(months, money), already, how, `How much is right for ${ask.who} is yours to say; this is what the money allows.`].filter(Boolean).join(" ");
}
