/**
 * A month told whole: what came in, what it was used for, what it did to the
 * debts, what is left, what is coming, and what to do about it, each part
 * following from the one before.
 *
 * 27 December 2026: a summary of all the income, the spending, the debt and
 * what they do to each other was answered with every month since the first
 * one, then, narrowed to this month, with five lines that had nothing to do
 * with each other.
 *
 * Connected means the sums meet: what the wallets held when the month began,
 * what went in and out of them, and what they hold now, to the centavo.
 */
import type { Centavos } from "./money";
import { formatMoney } from "./money";
import type { Debt } from "./debt";
import { outstandingOf } from "./debt";
import type { Chart } from "./charts";
import type { IsoDate, ReferenceLists, Transaction } from "./types";
import type { MonthBrief } from "./monthPlan";
import { isOpenBill, onDayWords } from "./monthPlan";
import { firstOfMonth, formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { walletDelta } from "./balances";

export interface MonthStory {
  readonly name: string;
  readonly short: string;
  readonly running: boolean;
  /** The spending wallets as the month began, each way they moved, and as they are. */
  readonly began: Centavos;
  readonly cameIn: Centavos;
  readonly borrowed: Centavos;
  readonly spent: Centavos;
  readonly paidOnDebt: Centavos;
  /** To savings less from savings: below zero when more came out of savings. */
  readonly toSavings: Centavos;
  readonly now: Centavos;
  readonly sources: readonly { readonly name: string; readonly amount: Centavos; readonly before: Centavos }[];
  readonly kinds: readonly { readonly name: string; readonly amount: Centavos; readonly before: Centavos }[];
  readonly biggest: readonly Transaction[];
  readonly debts: readonly { readonly name: string; readonly began: Centavos; readonly borrowed: Centavos; readonly added: Centavos; readonly paid: Centavos; readonly now: Centavos; readonly dueOn?: IsoDate | undefined }[];
}

const monthOf = (year: number, month: number): string => `${year}-${String(month).padStart(2, "0")}`;

export function monthStory(input: { readonly transactions: readonly Transaction[]; readonly reference: ReferenceLists; readonly debts: readonly Debt[]; readonly brief: MonthBrief; readonly asOf: IsoDate }): MonthStory {
  const { transactions, reference, debts, brief, asOf } = input;
  const { year, month } = brief;
  const running = brief.phase !== "past";
  const key = monthOf(year, month);
  const last = month === 1 ? monthOf(year - 1, 12) : monthOf(year, month - 1);
  const first = firstOfMonth(year, month);
  const end = running ? asOf : lastOfMonth(year, month);
  const mine = new Set(reference.wallets);
  const move = (t: Transaction): Centavos => walletDelta(t, (w) => mine.has(w));
  let began = 0;
  let cameIn = 0;
  let borrowed = 0;
  let spent = 0;
  let paidOnDebt = 0;
  let toSavings = 0;
  const sources = new Map<string, { amount: Centavos; before: Centavos }>();
  for (const t of transactions) {
    if (t.type === "Revenue" && t.category === "Revenue" && (t.date.startsWith(key) || t.date.startsWith(last)) && t.date <= end) {
      const at = sources.get(t.item) ?? { amount: 0, before: 0 };
      if (t.date.startsWith(key)) at.amount += t.total;
      else at.before += t.total;
      sources.set(t.item, at);
    }
    const d = move(t);
    if (d === 0) continue;
    if (t.date < first) {
      began += d;
      continue;
    }
    if (t.date > end) continue;
    if (t.type === "Revenue") cameIn += d;
    else if (t.type === "Spending") spent -= d;
    else if (t.type === "Debt") {
      if (d > 0) borrowed += d;
      else paidOnDebt -= d;
    } else {
      // Between accounts: only its fee is spent. Out of them all: the whole of it is.
      const fee = mine.has(t.fromWallet) ? t.fee : 0;
      if (!t.toWallet) spent -= d;
      else {
        spent += fee;
        toSavings -= d + fee;
      }
    }
  }
  const now = began + cameIn + borrowed - spent - paidOnDebt - toSavings;
  const debtLines = debts
    .filter((d) => d.kind === "payable")
    .map((d) => {
      const rows = transactions.filter((t) => t.debtId === d.id && t.date <= end);
      const inIt = rows.filter((t) => t.date >= first);
      const sum = (effects: readonly string[]): Centavos => inIt.filter((t) => effects.includes(t.debtEffect ?? "")).reduce((s, t) => s + t.amount, 0);
      return {
        name: d.name,
        began: outstandingOf(rows.filter((t) => t.date < first), d.id),
        borrowed: sum(["draw"]),
        added: sum(["charge"]),
        paid: sum(["repay"]) + sum(["interest"]),
        now: outstandingOf(rows, d.id),
        dueOn: brief.debts.find((x) => x.debtId === d.id)?.dueOn ?? (brief.safe?.ahead ?? []).find((a) => a.kind === "debt" && a.name === d.name)?.dueOn,
      };
    })
    .filter((d) => d.began !== 0 || d.now !== 0 || d.borrowed > 0 || d.paid > 0);
  return {
    name: `${MONTH_NAMES[month - 1]} ${year}`,
    short: MONTH_NAMES[month - 1] ?? "",
    running,
    began,
    cameIn,
    borrowed,
    spent,
    paidOnDebt,
    toSavings,
    now,
    sources: [...sources].map(([name, v]) => ({ name, ...v })).filter((s) => s.amount > 0).sort((a, b) => b.amount - a.amount),
    kinds: brief.allKinds.map((k) => ({ name: k.name, amount: k.amount, before: k.lastMonth })).filter((k) => k.amount > 0).sort((a, b) => b.amount - a.amount),
    biggest: transactions
      .filter((t) => t.type === "Spending" && t.date.startsWith(key) && t.date <= end)
      .sort((a, b) => b.total - a.total)
      .slice(0, 3),
    debts: debtLines,
  };
}

const php = formatMoney;
const list = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`);
const against = (now: Centavos, before: Centavos, last: string): string => (before === 0 ? `, none in ${last}` : now === before ? `, the same as ${last}` : ` (${php(Math.abs(now - before))} ${now > before ? "more" : "less"} than ${last})`);

export function monthStoryWords(s: MonthStory, brief: MonthBrief, facts: { readonly netWorth: Centavos; readonly savings: Centavos }): string {
  const last = MONTH_NAMES[(brief.month + 10) % 12] ?? "last month";
  const out: string[] = [];
  const wentOut = s.spent + s.paidOnDebt;
  const gap = s.cameIn - wentOut;
  out.push(
    `**${s.name}${s.running ? " so far" : ""}: ${php(s.cameIn)} came in and ${php(wentOut)} went out**, ${s.paidOnDebt > 0 ? `${php(s.spent)} of it spent and ${php(s.paidOnDebt)} paid on debt` : "all of it spent"}. ${
      gap >= 0
        ? `That left ${php(gap)} of the month's own money.`
        : `That is ${php(-gap)} more than came in, covered by ${list([...(s.began - Math.max(0, s.now) > 0 ? ["what the wallets already had"] : []), ...(s.borrowed > 0 ? [`${php(s.borrowed)} borrowed`] : []), ...(s.toSavings < 0 ? [`${php(-s.toSavings)} from savings`] : [])]) || "what the wallets already had"}.`
    }`,
  );
  const step = (label: string, amount: Centavos, sign: "+" | "\u2212" | ""): string => `| ${label} | ${sign}${php(amount)} |`;
  out.push(
    [
      "**How the wallets got here**",
      "",
      "| | Amount |",
      "| :-- | --: |",
      step(`When ${s.short} began`, s.began, ""),
      step("Came in", s.cameIn, "+"),
      ...(s.borrowed > 0 ? [step("Borrowed or collected", s.borrowed, "+")] : []),
      ...(s.toSavings < 0 ? [step("From savings", -s.toSavings, "+")] : []),
      step("Spent, fees included", s.spent, "\u2212"),
      ...(s.paidOnDebt > 0 ? [step("Paid on debt", s.paidOnDebt, "\u2212")] : []),
      ...(s.toSavings > 0 ? [step("Into savings", s.toSavings, "\u2212")] : []),
      step(s.running ? "In your wallets now" : `When ${s.short} ended`, s.now, ""),
    ].join("\n"),
  );
  // Every part that is in one total and not in another is said, so no two figures of one answer disagree unexplained.
  const aside = s.sources.reduce((v, x) => v + x.amount, 0) - s.cameIn;
  const added = s.debts.reduce((v, d) => v + d.added, 0);
  const elsewhere = s.kinds.reduce((v, k) => v + k.amount, 0) - s.spent;
  if (s.sources.length > 0) {
    out.push([`**The money that came in**`, ...s.sources.slice(0, 5).map((x) => `- ${x.name}: ${php(x.amount)}${against(x.amount, x.before, last)}`), ...(aside > 0 ? ["", `${php(aside)} of this went straight to savings, so the wallets above leave it out.`] : [])].join("\n"));
  }
  if (s.kinds.length > 0) {
    const top = s.kinds.slice(0, 6);
    const rest = s.kinds.slice(6).reduce((v, k) => v + k.amount, 0);
    const moved = [...s.kinds].sort((a, b) => Math.abs(b.amount - b.before) - Math.abs(a.amount - a.before))[0];
    const big = s.biggest[0];
    out.push(
      [
        `**What it was used for**`,
        ...top.map((k) => `- ${k.name}: ${php(k.amount)}${against(k.amount, k.before, last)}`),
        ...(rest > 0 ? [`- ${s.kinds.length - 6} more: ${php(rest)}`] : []),
        ...(elsewhere > 0 ? ["", `${php(elsewhere)} of this did not leave your wallets: ${elsewhere === added ? "it is fees or interest added to what you owe" : added > 0 ? "fees or interest added to what you owe, and what was paid from savings" : "it was paid from savings"}.`] : []),
        "",
        `${big ? `The largest single one was ${big.item}${big.description && big.description.toLowerCase() !== big.item.toLowerCase() ? ` (${big.description})` : ""}, ${php(big.total)} on ${onDayWords(big.date)}. ` : ""}${moved && moved.before > 0 && moved.amount !== moved.before ? `${moved.name} moved the most against ${last}: ${php(moved.before)} then, ${php(moved.amount)} now.` : ""}`.trim(),
      ]
        .join("\n")
        .trim(),
    );
  }
  const plan = brief.tracks;
  if (plan.combined.budget > 0) {
    const over = plan.combined.spent - plan.combined.budget;
    out.push(
      `**Against the budget**: ${php(plan.combined.spent)} of ${php(plan.combined.budget)}, ${over > 0 ? `${php(over)} over. ${plan.spending.spent > plan.spending.budget ? `The spending part is what went over, by ${php(plan.spending.spent - plan.spending.budget)}` : "Bills and subscriptions are what went over"}${s.running ? ", so every peso more this month adds to it" : ""}.` : `${php(-over)} left${s.running && brief.daysLeft > 0 ? ` for ${brief.daysLeft} ${brief.daysLeft === 1 ? "day" : "days"}` : ""}.`}`,
    );
  }
  for (const d of s.debts) {
    const parts = [
      ...(d.borrowed > 0 ? [`${php(d.borrowed)} borrowed`] : []),
      ...(d.added > 0 ? [`${php(d.added)} added in fees or interest`] : []),
      ...(d.paid > 0 ? [`${php(d.paid)} paid`] : []),
    ];
    out.push(
      `**${d.name}**: ${php(d.began)} owed when ${s.short} began${parts.length > 0 ? `, then ${list(parts)}` : ", nothing borrowed or paid"}, so ${php(d.now)} is owed ${s.running ? "now" : "at its end"}.${d.dueOn && d.now > 0 ? ` It is due on ${formatMedium(d.dueOn)}.` : ""}${d.borrowed > 0 && d.paid > 0 && d.now > 0 ? ` You paid ${d.paid >= d.borrowed + d.added ? "more than you borrowed, so it went down" : "less than was added, so it went up"} this month.` : ""}`,
    );
  }
  const safe = brief.safe;
  if (safe && s.running) {
    const open = brief.bills.bills.filter(isOpenBill).length;
    const due = safe.reservedBills + safe.reservedDebt + safe.reservedPlans + (safe.reservedAllocations ?? 0) + safe.reservedAhead;
    const ahead = safe.ahead.slice(0, 4).map((a) => `${a.name} ${php(a.amount)} on ${onDayWords(a.dueOn)}`);
    out.push(
      [
        `**What that leaves you with**: ${php(safe.wallets)} in your wallets and ${php(facts.savings)} in savings, with ${php(due)} due by ${formatMedium(safe.lastsUntil)}${ahead.length > 0 && open === 0 ? `: ${list(ahead)}` : ""}.`,
        safe.free < 0
          ? `So nothing is safe to spend today, and ${php(-safe.free)} more has to come in before those days.`
          : `So ${php(safe.safe)} is safe to spend until then, ${php(safe.perDayAfter || safe.perDay)} a day.`,
        `Counting savings and what you owe, you are worth ${php(facts.netWorth)}.`,
      ].join(" "),
    );
    const steps: string[] = [];
    const nearest = [...brief.debts.filter((d) => d.kind === "payable").map((d) => ({ name: d.name, amount: d.amount, on: d.dueOn })), ...safe.ahead.map((a) => ({ name: a.name, amount: a.amount, on: a.dueOn }))].sort((a, b) => (a.on < b.on ? -1 : 1));
    if (safe.free < 0) {
      const pays: string[] = [];
      let have = safe.wallets - safe.reservedBills - safe.reservedDebt - safe.reservedPlans - (safe.reservedAllocations ?? 0);
      let stuck: (typeof nearest)[number] | null = null;
      for (const n of nearest) {
        if (n.amount <= have) {
          have -= n.amount;
          pays.push(n.name);
        } else {
          stuck = n;
          break;
        }
      }
      if (stuck) steps.push(`${pays.length > 0 ? `Your wallets pay ${list(pays)} first. ` : ""}${stuck.name} (${php(stuck.amount)}, ${onDayWords(stuck.on)}) is the one they cannot cover: put the next money that comes in there before anything else.`);
      steps.push("Until it does, buy only what cannot wait: anything more comes out of those payments.");
    } else if (safe.budgetLeft !== null && safe.budgetLeft < 0) steps.push(`You have the money, but the spending budget is used up. Keep the ${php(safe.safe)} for next month, or raise the budget on purpose.`);
    const cut = s.kinds.find((k) => k.before > 0 && k.amount > k.before);
    if (cut) steps.push(`${cut.name} is the largest kind that grew: back to ${last}'s ${php(cut.before)} is ${php(cut.amount - cut.before)} kept.`);
    if (steps.length > 0) out.push([`**What I would do next**`, ...steps.map((x) => `- ${x}`)].join("\n"));
  }
  return out.join("\n\n");
}

/** Everything that went out in the month as one picture: the largest kinds, then what was paid on debt. */
export function monthStoryChart(s: MonthStory): Chart | null {
  const top = s.kinds.slice(0, 6).map((k) => ({ label: k.name, value: k.amount }));
  const rest = s.kinds.slice(6).reduce((v, k) => v + k.amount, 0);
  const rows = [...top, ...(s.paidOnDebt > 0 ? [{ label: "Paid on debt", value: s.paidOnDebt }] : []), ...(rest > 0 ? [{ label: "Everything else", value: rest }] : [])].sort((a, b) => b.value - a.value);
  if (rows.length < 2) return null;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return {
    title: `Where the money went, ${s.name}${s.running ? " so far" : ""}`,
    by: "item",
    kind: "bars",
    rows: rows.map((r) => ({ label: r.label, value: r.value, share: r.value / max, count: 0 })),
    total: rows.reduce((v, r) => v + r.value, 0),
    othersCount: 0,
    direction: "spending",
    scope: "Spending by kind, and what was paid on debt.",
    fromAnswer: true,
  };
}

const TOPICS: readonly RegExp[] = [/\b(?:revenue|income|earn\w*|came\s+in|money\s+in|kita)\b/i, /\b(?:spend\w*|spent|expens\w*|gastos|money\s+out)\b/i, /\b(?:debts?|owe\w*|loans?|utang|credit)\b/i, /\b(?:savings?|ipon|net\s*worth|balances?|wallets?)\b/i, /\b(?:impact|effect|standing|situation|budget)\b/i];
const SUMS_UP = /\b(?:summar\w*|sumar\w*|overview|recap|rundown|full\s+picture|whole\s+picture|big\s+picture|overall|report)\b/i;
const EVERYTHING = /\b(?:everything|all\s+of\s+it|my\s+(?:finances?|money|financial\s+\w+|month)|lahat|the\s+month|this\s+month|financ\w+)\b/i;
const A_FILE = /\b(?:pdf|export|download|print|csv|excel|spreadsheet|statement|file)\b/i;
/** The words around a request, and the month it is of. */
const OF_IT =
  /\b(?:all|and|the|for|see|show|give|tell|make|want|need|like|with|can|could|you|please|pls|this|that|about|from|how|what|did|does|doing|went|was|were|are|into|also|then|just|only|now|today|current|currently|full|short|quick|detailed|detail|complete|proper|connected|whole|of|my|me|mine|out|month|monthly|recent|recently|last|so|far|answer|explain|analysis|analy[sz]e|breakdown|break|down|jan\w*|feb\w*|mar(?:ch)?|apr\w*|may|june?|july?|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\b/i;
const LONGER = /\b(?:all[\s-]?time|whole\s+ledger|since\s+\w+|ever\b|every\s+(?:year|month)|years?|20\d{2}\s*(?:to|-)|weeks?|today|yesterday|quarter)\b/i;

/** A summary of the money as a whole: true when nothing narrower or longer than a month is named. */
export function asksMonthStory(text: string): boolean {
  const t = text.trim();
  if (!t || t.startsWith("//") || t.length > 400 || A_FILE.test(t) || LONGER.test(t)) return false;
  const topics = TOPICS.filter((r) => r.test(t)).length;
  // "Summary of my food this month", "of my Savings Bank": something of its own is named, with its own answer.
  const left = [SUMS_UP, EVERYTHING, ...TOPICS, OF_IT].reduce((v, r) => v.replace(new RegExp(r.source, "gi"), " "), t).match(/[a-z]{3,}/gi) ?? [];
  if (SUMS_UP.test(t) && topics < 3 && left.length > 0) return false;
  if (SUMS_UP.test(t)) return topics >= 2 || (EVERYTHING.test(t) && topics !== 1);
  // "How did my December go?", "how was my November".
  return topics === 0 && !/\d/.test(t.replace(/\b20\d{2}\b/g, "")) && t.split(/\s+/).length <= 9 && /^\s*(?:so\s+)?how\s+(?:did|was|were)\s+(?:my\s+|the\s+)?(?:last\s+month|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+20\d{2})?)(?:\s+(?:go|look|end|turn\s+out))?\s*\??$/i.test(t);
}

/** "I'm talking about recently, this month maybe": the period of the last question, put right and nothing else said. */
export function meansThisMonth(text: string): boolean {
  const t = text.trim();
  if (t.split(/\s+/).length > 12 || /\d/.test(t)) return false;
  return /\b(?:this\s+month|recent(?:ly)?|lately|ngayong\s+buwan)\b/i.test(t) && /^\s*(?:(?:no|nope|i\s+mean|but|only|just|wait)[\s,]+)*(?:i'?\s?a?m\s+(?:talking|asking)\s+about|i\s+(?:mean|meant)|(?:just|only)\b|for\b|recent(?:ly)?|this\s+month|lately)/i.test(t) && !/\b(?:spend\w*|spent|income|food|debt|budget|save|earn\w*)\b/i.test(t);
}

/** "And what about November?", "how about last month": a month and nothing else, or null. */
export function monthInstead(text: string): string | null {
  const m = /^\s*(?:(?:and|so|ok(?:ay)?|now|then|but)[\s,]+)*(?:(?:what|how)\s+(?:about|abt|was|is)\s+)?(?:(?:in|for|of|my|the)\s+)*((?:last\s+month|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+20\d{2})?))(?:\s+(?:then|instead|naman|please))?\s*[?.!]*$/i.exec(text);
  return m?.[1] ?? null;
}
