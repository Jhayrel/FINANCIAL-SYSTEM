/**
 * "What if" questions that are a sum: two figures given and what is left,
 * how long a goal takes at a share of income, two bills paid or stopped
 * together, when a debt ends at so much a month, what waiting costs, and one
 * withdrawal against many.
 *
 * 1 January 2027: "if my salary is 12000 and my bills are 1522 how much is
 * left" drew a year of months to come; "if I stop A and B" answered for A
 * alone; "when will I be debt free if I pay 500 a month" said whether 500 was
 * safe to spend.
 */
import { addDays, MONTH_NAMES } from "./dates";
import { figuresIn, type Centavos } from "./money";
import { dues, type Due } from "./payOrder";
import { rangeTotals } from "./totals";
import type { Transaction } from "./types";
import type { WeighedFacts } from "./weighedAsk";
import { day, debtNamed, list, live, many, monthsBefore, monthsSaid, payables, php, severalNamed, signed, sum } from "./weighedWords";
import { cashWallet, isWithdrawal } from "./withdrawal";

const INCOME = String.raw`(?:salary|income|pay|allowance|baon|sahod|sweldo|wages?|earnings?|budget|money)`;
const LEFT = /\b(?:how\s+much|what|magkano)\b.*\b(?:left|remain\w*|save|keep|have|matitira|natitira|over)\b/i;

/** "If my salary is 12000 and my bills are 1500 how much is left": their own figures, and nothing else in it. */
export function givenLeftWords(t: string): string | null {
  const m = new RegExp(String.raw`^(?:(?:if|kung|say|suppose)\s+)?(?:(?:my|the|i\s+(?:earn|get|receive|have)(?:\s+(?:a|an))?)\s+)(?:monthly\s+|weekly\s+)?${INCOME}?\b[^\d]{0,14}(?:\u20b1|php\s*)?\d`, "i").exec(t);
  if (!m || !LEFT.test(t) || /%|\bpercent\b|\b(?:a|per|each|every)\s+(?:day|week|month|year)\b|\b(?:for|in|until|after)\s+\d|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(t)) return null;
  // What goes out has to be named as going out: "my bills are", "I spend", "rent is".
  const after = t.slice(m[0].length);
  if (!/\b(?:bills?|expenses?|costs?|rent|food|spend|pay|gastos|fees?|debts?|loans?|tuition|dues)\b/i.test(after)) return null;
  const figures = figuresIn(t);
  if (figures.length < 2 || figures.length > 6) return null;
  const [all, ...out] = figures as [Centavos, ...Centavos[]];
  const gone = out.reduce((s, v) => s + v, 0);
  const left = all - gone;
  return [
    left >= 0 ? `**${php(left)} is left.**` : `**Nothing is left: it is ${php(-left)} short.**`,
    `${php(all)}${out.map((v) => ` \u2212 ${php(v)}`).join("")} = ${signed(left)}.${left > 0 ? ` Over 30 days that is ${php(Math.floor(left / 30))} a day.` : ""}`,
    "These are the figures you gave. Nothing from your own entries is in it, and nothing is saved.",
  ].join("\n\n");
}

/** "How many months to save 20000 if I save 10% of my income". */
export function monthsToSaveWords(t: string, f: WeighedFacts): string | null {
  const share = /(\d{1,3}(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(?:all\s+)?(?:my\s+|the\s+)?(?:monthly\s+)?(?:income|salary|pay|earnings|allowance|sahod|sweldo)\b/i.exec(t);
  if (!share || !/\b(?:how\s+(?:many\s+months|long|soon)|when|ilang\s+buwan|kailan)\b/i.test(t) || !/\b(?:save|have|reach|get|makaipon|maipon)\b/i.test(t)) return null;
  const goals = figuresIn(t.replace(share[0], " "));
  const goal = goals[0];
  const rate = Number(share[1]);
  if (goals.length !== 1 || !goal || rate <= 0 || rate > 100) return null;
  const months = monthsBefore(f, f.asOf, 6);
  if (months.length === 0) return null;
  const came = months.reduce((s, m) => s + rangeTotals(f.reportRows, m.from, m.to).revenue, 0);
  const went = months.reduce((s, m) => s + rangeTotals(f.reportRows, m.from, m.to).total, 0);
  const each = Math.round(came / months.length);
  const kept = Math.round((each * rate) / 100);
  if (kept <= 0) return `**It cannot be worked out.** Nothing came in from ${monthsSaid(months)}.`;
  const n = Math.ceil(goal / kept);
  const [y, m] = [Number(f.asOf.slice(0, 4)), Number(f.asOf.slice(5, 7))];
  const end = new Date(Date.UTC(y, m - 1 + n - 1, 1));
  const spare = Math.round((came - went) / months.length);
  return [
    `**${many(n, "month")}, by ${MONTH_NAMES[end.getUTCMonth()]} ${end.getUTCFullYear()}.** ${share[1]}% of the ${php(each)} that comes in each month on average is ${php(kept)}, and ${php(goal)} is ${n === 1 ? "no more than one of those" : `${n} of those`}.`,
    spare < kept ? `That money is not spare yet: a month ${spare < 0 ? `spends ${php(-spare)} more than comes in` : `leaves only ${php(spare)}`} on average, so spending has to come down by ${php(kept - spare)} a month for it to work.` : `A month leaves ${php(spare)} on average, so it fits.`,
    `Averages are from ${monthsSaid(months)}, counting this month as the first.`,
  ].join("\n\n");
}

/** Bills, subscriptions and lenders by the names they go by, with what each comes to. */
const payableNames = (f: WeighedFacts): string[] => [...f.reference.bills, ...f.reference.subscriptions, ...payables(f).filter((p) => p.outstanding > 0).map((p) => p.debt.name)];
const dueOf = (f: WeighedFacts): Due[] => {
  const needs = f.needs();
  return needs ? dues(needs) : [];
};

/** "What's left if I pay Netflix and the wifi today": both, not the first alone. */
export function severalPaidWords(t: string, f: WeighedFacts): string | null {
  const m = /\bif\s+i\s+(?:pay|paid|settle|clear)\s+(?:for\s+)?(.+?)(?:\s*,?\s+(?:how\s+much|what|will|would|can|do)\b.*)?$/i.exec(t);
  if (!m || !/\b(?:left|remain\w*|have|enough|afford|short)\b/i.test(t) || figuresIn(t).length > 0) return null;
  const named = severalNamed(m[1]!, payableNames(f));
  if (!named) return null;
  const due = dueOf(f);
  const usual = f.usual();
  const owed = payables(f);
  const rows = named.map((name) => {
    const at = due.find((d) => d.name === name);
    return { name, amount: at?.amount ?? [...usual.bills, ...usual.subscriptions].find((l) => l.name === name)?.amount ?? owed.find((p) => p.debt.name === name)?.outstanding ?? 0, due: at?.due ?? null };
  });
  if (rows.some((r) => r.amount <= 0)) return null;
  const wallets = f.reference.wallets.reduce((s, a) => s + f.holds(a), 0);
  const all = sum(rows);
  const left = wallets - all;
  const rest = sum(due.filter((d) => !named.includes(d.name)));
  const until = f.needs()?.lastsUntil;
  return [
    left >= 0 ? `**${php(left)} would be left in your wallets.** ${list(named)} come to ${php(all)}, out of ${php(wallets)}.` : `**They do not all fit: you are ${php(-left)} short.** ${list(named)} come to ${php(all)}, and your wallets hold ${signed(wallets)}.`,
    ["| | Amount |", "|---|---:|", ...rows.map((r) => `| ${r.name}${r.due ? `, due ${day(r.due)}` : ""} | ${php(r.amount)} |`), `| **Together** | **${php(all)}** |`].join("\n"),
    rest > 0 && until ? `After that ${php(rest)} is still due by ${day(until)}${left >= rest ? ", and what is left covers it." : `, ${php(rest - Math.max(0, left))} more than you would have.`}` : "",
  ].filter(Boolean).join("\n\n");
}

/** "How much would I save in a year if I stop Netflix and Disney". */
export function severalStoppedWords(t: string, f: WeighedFacts): string | null {
  const m = /\bif\s+i\s+(?:stop(?:ped)?|cancel(?:l?ed)?|quit|drop(?:ped)?|cut|give\s+up|gave\s+up|remove[d]?)\s+(?:buying\s+|paying\s+(?:for\s+)?|using\s+|spending\s+on\s+)?(.+?)(?:\s*,?\s+(?:how\s+much|what|will|would|can|do)\b.*)?$/i.exec(t);
  if (!m || !/\b(?:save|left|keep|have|free|less|matitipid)\b/i.test(t) || figuresIn(t).length > 0) return null;
  const named = severalNamed(m[1]!.replace(/\s+(?:for\s+)?(?:a|one|the\s+whole)\s+(?:year|month)$/i, ""), [...f.reference.bills, ...f.reference.subscriptions, ...f.reference.spendingTypes.map((k) => k.name)]);
  const months = named ? monthsBefore(f, f.asOf, 6) : [];
  if (!named || months.length === 0) return null;
  const keys = new Set(months.map((k) => k.key));
  const rows = named.map((name) => ({ name, amount: Math.round(live(f.reportRows).filter((x) => keys.has(x.date.slice(0, 7)) && x.type === "Spending" && x.item.trim().toLowerCase() === name.trim().toLowerCase()).reduce((s, x) => s + x.total, 0) / months.length) })).sort((a, b) => b.amount - a.amount);
  const all = sum(rows);
  if (all <= 0) return `**Nothing.** None of them took any money from ${monthsSaid(months)}.`;
  return [
    `**${php(all)} a month, ${php(all * 12)} a year.** That is what ${list(named)} took on average from ${monthsSaid(months)}.`,
    ["| | A month | A year |", "|---|---:|---:|", ...rows.map((r) => `| ${r.name} | ${php(r.amount)} | ${php(r.amount * 12)} |`), `| **Together** | **${php(all)}** | **${php(all * 12)}** |`].join("\n"),
    "It counts as saved only when it is left unspent or moved to savings. Nothing is stopped here: that is done in Settings, Categories.",
  ].join("\n\n");
}

/** "When will I be debt free if I pay 500 a month". */
export function debtFreeWords(t: string, f: WeighedFacts): string | null {
  const ends = /\b(?:debt[\s-]?free|free\s+(?:of|from)\s+(?:my\s+)?debts?|(?:pay|paid)\s+(?:it\s+|them\s+|everything\s+|all\s+)?(?:all\s+)?off|(?:done|finish(?:ed)?)\s+paying|(?:clear|settle)(?:ed|d)?\s+(?:it|my|all|the))\b/i.test(t);
  const rate = /(?:\u20b1|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*k?\s*(?:pesos?\s+)?(?:a|per|each|every|kada|\/)\s*(day|week|month|linggo|buwan|araw)\b/i.exec(t);
  const said = figuresIn(t);
  if (!ends || !rate || said.length !== 1 || !/^(?:when|how\s+(?:long|many|soon)|kailan|if|gaano)\b/i.test(t)) return null;
  const each = said[0]!;
  const unit = /^(?:week|linggo)$/i.test(rate[2]!) ? "week" : /^(?:day|araw)$/i.test(rate[2]!) ? "day" : "month";
  const owed = payables(f).filter((p) => p.outstanding > 0);
  const of = debtNamed(t, owed);
  const all = of ? of.outstanding : owed.reduce((s, p) => s + p.outstanding, 0);
  if (all <= 0) return "**You already are.** Nothing is owed to any lender.";
  if (each <= 0) return null;
  const n = Math.ceil(all / each);
  const last = all - each * (n - 1);
  const [y, m] = [Number(f.asOf.slice(0, 4)), Number(f.asOf.slice(5, 7))];
  const end = new Date(Date.UTC(y, m - 1 + n - 1, 1));
  const on = addDays(f.asOf, (n - 1) * (unit === "week" ? 7 : 1));
  const by = unit === "month" ? `in ${MONTH_NAMES[end.getUTCMonth()]} ${end.getUTCFullYear()}` : `on ${day(on)}${on.slice(0, 4) === f.asOf.slice(0, 4) ? "" : `, ${on.slice(0, 4)}`}`;
  const due = dueOf(f).filter((d) => d.part === "debt" && (!of || d.name === of.debt.name));
  const soon = due.find((d) => d.due !== null && d.amount > each);
  return [
    `**${many(n, unit)}, ${by}.** You owe ${of ? `${of.debt.name} ` : ""}${php(all)}, and ${php(each)} a ${unit} clears it${n > 1 && last < each ? `, the last payment being ${php(last)}` : ""}. This ${unit === "day" ? "starts today" : `counts this ${unit} as the first`}.`,
    soon ? `That holds only if nothing is added. ${php(soon.amount)} of it falls due to ${soon.name} on ${day(soon.due!)}, more than ${php(each)}, and the lender can add a fee or interest to what is left unpaid then. Ask for its smallest payment first.` : "That holds only if nothing new is borrowed and no charge is added.",
  ].join("\n\n");
}

/** "How much interest will I pay if I don't pay until february": no rate is kept, so what it added before is said. */
export function costOfWaitingWords(t: string, f: WeighedFacts): string | null {
  if (!/\b(?:interest|charges?|fees?|penalt(?:y|ies)|tubo)\b/i.test(t) || !/\b(?:how\s+much|magkano|what)\b/i.test(t) || !/\bif\s+i\s+(?:do\s?n'?t|do\s+not|never|ca\s?n'?t|cannot|skip|miss|delay)\b.*\b(?:pay|payment|paying)\b|\bif\s+i\s+(?:pay|paid)\b.*\b(?:late|later)\b/i.test(t) || figuresIn(t).length > 0) return null;
  const owed = payables(f).filter((p) => p.outstanding > 0);
  // By a part of its name too ("later" for "Pay Later"), when only one fits.
  const low = ` ${t.toLowerCase()} `;
  const near = owed.filter((p) => p.debt.name.toLowerCase().split(/\s+/).some((w) => w.length > 2 && !/^(?:credit|loan|bank|card)$/.test(w) && low.includes(` ${w} `)));
  const of = debtNamed(t, owed) ?? (near.length === 1 ? near[0]! : owed.length === 1 ? owed[0]! : null);
  if (!of) return null;
  const rows = live(f.transactions).filter((x: Transaction) => x.debtId === of.debt.id && x.date <= f.asOf);
  const cost = rows.filter((x) => x.debtEffect === "charge" || x.debtEffect === "interest" || x.debtEffect === "fee").reduce((s, x) => s + x.total, 0);
  const drawn = rows.filter((x) => x.debtEffect === "draw").reduce((s, x) => s + x.amount, 0);
  const next = dueOf(f).find((d) => d.part === "debt" && d.name === of.debt.name);
  return [
    `**No exact sum can be given: the rate ${of.debt.name} charges for late payment is not on record.** Its app or its bill says it.`,
    cost > 0 && drawn > 0 ? `What is on record: it has cost ${php(cost)} in fees and interest on the ${php(drawn)} you borrowed from it so far, ${php(Math.round((cost * 10_000) / drawn))} for every ${php(10_000)}. A late fee comes on top of that.` : "",
    `${next?.due ? `${php(next.amount)} is due on ${day(next.due)}. ` : ""}Paying a part by then usually costs less than paying nothing. If a fee is added, say "${of.debt.name} charged me 50 late fee" and it is counted in what you owe.`,
  ].filter(Boolean).join("\n\n");
}

/** "Is it cheaper to withdraw once or many times": what the fees on record show. */
export function onceOrManyWords(t: string, f: WeighedFacts): string | null {
  if (!/\b(?:cheaper|better|less|mas\s+mura|save)\b/i.test(t) || !/\b(?:withdraw\w*|cash\s?out|transfer\w*|send(?:ing)?|move|moving)\b/i.test(t) || !/\b(?:once|one\s+time|at\s+once|in\s+one\s+go|isang\s+beses)\b/i.test(t) || !/\b(?:many|several|more|twice|few|two|multiple|small|times|split|paunti)\b/i.test(t) || figuresIn(t).length > 0) return null;
  const cash = cashWallet(f.reference.wallets);
  const out = /\b(?:withdraw\w*|cash\s?out)\b/i.test(t);
  const rows = live(f.transactions).filter((x) => x.date <= f.asOf && x.fee > 0 && (out ? isWithdrawal(x, cash) : x.type === "Transfer")).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const what = out ? "withdrawal" : "transfer";
  if (rows.length < 3) return `**Once.** A fee is charged for each ${what}, so one larger one pays it once. There are too few with a fee on record to show by how much.`;
  const by = new Map<Centavos, Transaction[]>();
  for (const x of rows) by.set(x.fee, [...(by.get(x.fee) ?? []), x]);
  const [fee, same] = [...by].sort((a, b) => b[1].length - a[1].length || b[0] - a[0])[0]!;
  const amounts = same.map((x) => x.amount);
  const [least, most] = [Math.min(...amounts), Math.max(...amounts)];
  return [
    `**Once.** The fee is charged for each ${what}, not by how much it is: ${php(fee)} was the fee ${same.length === 1 ? "once" : `${same.length} times`}${most > least ? `, whether ${php(least)} or ${php(most)} was ${out ? "taken out" : "sent"}` : ""}.`,
    `So ${php(most)} in one go costs ${php(fee)}, and the same sum in four parts ${php(fee * 4)}, ${php(fee * 3)} more.`,
  ].join("\n\n");
}
