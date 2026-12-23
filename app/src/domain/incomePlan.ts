/**
 * A month planned from an income: "if my salary is 40k per month and I have
 * 8k groceries, 4k home needs ... 15k to set aside", and what it would take
 * to reach the things named with a price.
 *
 * ── Why ───────────────────────────────────────────────────────────────────
 *
 * The owner, 21 December 2026, asked for "a calculation how will this work
 * for me" with a list like that and two things to buy. Every model was busy,
 * and the device's fallback was the rate reader for "250 a week" plans, which
 * set each figure beside today's safe to spend: "The plan's PHP 40,000.00 a
 * month ... PHP 37,000.00 more than is safe to spend", eleven times over.
 * None of it answered the question, which is about a month that has not
 * happened, from an income they do not have yet.
 *
 * Here the month is laid out as they said it, in integer centavos: each part
 * and its share, what is left unassigned or over, and how many months the
 * set-aside part takes to reach each thing, one at a time and all together.
 * The model is handed the same figures, so it explains rather than adds.
 */

import { formatMoney, type Centavos } from "./money";

export interface PlanPart {
  readonly label: string;
  readonly amount: Centavos;
}

export interface IncomePlan {
  readonly income: Centavos;
  readonly parts: readonly PlanPart[];
  readonly goals: readonly PlanPart[];
}

const AMOUNT = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|m(?:il(?:lion)?)?|million)?\b`;

function centavos(whole: string, frac: string | undefined, unit: string | undefined): Centavos {
  const n = Number(whole.replace(/,/g, ""));
  const times = !unit ? 1 : /^k$/i.test(unit) ? 1_000 : 1_000_000;
  return n * times * 100 + (unit ? 0 : Number((frac ?? "").padEnd(2, "0") || "0"));
}

const INCOME = new RegExp(
  String.raw`\b(?:salary|income|sahod|sweldo|pay|earn(?:ing)?s?|allowance)[\s:]+(?:(?:rises|rose|goes\s+up|went\s+up|increases?|increased|jumps?|grows?)\s+)?(?:is|of|to|will\s+be|would\s+be|becomes?|at)?[\s:=#*|_-]*(?:around|about)?\s*` + AMOUNT,
  "i",
);
const INCOME_AFTER = new RegExp(AMOUNT + String.raw`\s*(?:a|per|every|each)?\s*(?:monthly|month|mo)?\s*(?:take-?home\s+)?(?:salary|income|sahod|sweldo)\b`, "i");
const MONTHLY = /\b(?:per|a|every|each)\s+month\b|\bmonthly\b|\bkada\s+buwan\b/i;

const FILLER = new Set(["around", "about", "like", "or", "and", "possible", "possibly", "soon", "maybe", "worth", "of", "a", "an", "the", "for", "to", "buy", "get", "want", "i", "my", "some", "something", "pesos", "peso", "php", "is", "if", "also", "then", "start", "on", "in"]);

function cleanLabel(words: string): string {
  // "Home needs like electricity etc or repairs": the name is what comes before the example.
  const head = words.split(/\b(?:like|such\s+as|e\.g\.|etc|for\s+example)\b/i)[0] ?? "";
  const all = head.replace(/[^a-z0-9\s]/gi, " ").split(/\s+/).filter(Boolean);
  let a = 0;
  let b = all.length;
  while (a < b && FILLER.has((all[a] ?? "").toLowerCase())) a += 1;
  while (b > a && FILLER.has((all[b - 1] ?? "").toLowerCase())) b -= 1;
  const label = all.slice(a, Math.min(b, a + 5)).join(" ");
  // "iPhone fund" keeps its own spelling.
  return label ? (/^i[A-Z]/.test(label) ? label : label.charAt(0).toUpperCase() + label.slice(1)) : "";
}

/** "- Bike repair fund: 24,000 target", "* Camera: target 45,000": what a list says to reach. */
function goalLines(lines: readonly string[]): PlanPart[] {
  const goals: PlanPart[] = [];
  for (const line of lines) {
    const m = new RegExp(String.raw`^\s*[-*•]\s*([A-Za-z][^:\d]{1,50}?)\s*:\s*(.*)$`, "i").exec(line);
    if (!m?.[1] || !/\b(?:target|goal)\b/i.test(`${m[1]} ${m[2]}`)) continue;
    const figure = new RegExp(AMOUNT, "i").exec(m[2] ?? "");
    const label = cleanLabel(m[1]);
    if (figure?.[1] && label) goals.push({ label, amount: centavos(figure[1], figure[2], figure[3]) });
  }
  return goals;
}

/**
 * The plan in a message, or null when it is not one: an income said by the
 * month and at least two parts of it listed with their amounts.
 */
export function readIncomeSplit(text: string): IncomePlan | null {
  const said = INCOME.exec(text) ?? INCOME_AFTER.exec(text);
  if (!said?.[1]) return null;
  // A month is what a salary is unless they say otherwise; a week or a day is not this.
  if (!MONTHLY.test(text) && /\b(?:per|a|every|each)\s+(?:week|day)\b|\bweekly\b|\bdaily\b/i.test(text.slice(0, (said.index ?? 0) + said[0].length + 30))) return null;
  const income = centavos(said[1], said[2], said[3]);
  if (income < 100_000) return null;

  const parts: PlanPart[] = [];
  const partLines = new Set<number>();
  // One part a line: "5k Groceries", "- Groceries: 5k", "20k to set aside".
  const lines = text.split(/\n+/);
  const targets: PlanPart[] = [];
  /*
   * A table, as an answer pasted from elsewhere has it: "| Free spending |
   * 5,000 |". Three rows of it are the plan, and the prose under it only
   * explains them, so nothing else is read as a part (22 December 2026: a
   * whole plan pasted in was read as nothing at all).
   */
  const rows = lines.flatMap((line, i) => {
    const m = new RegExp(String.raw`^\s*\|?\s*\**([A-Za-z][^|\d]{1,50}?)\**\s*\|\s*\**` + AMOUNT + String.raw`\**\s*(?:\||$)`, "i").exec(line);
    const label = m?.[1] ? cleanLabel(m[1]) : "";
    return m?.[2] && label && !/^(?:grand\s+)?total\b/i.test(label) ? [{ i, part: { label, amount: centavos(m[2], m[3], m[4]) } }] : [];
  });
  if (rows.length >= 3) return { income, parts: rows.map((r) => r.part), goals: goalLines(lines) };
  for (const [i, line] of lines.entries()) {
    // The pay itself, on a line of its own, is what is split and never a part of it.
    if (/^[\s*#•-]*(?:monthly\s+|my\s+|new\s+|take-?home\s+)*(?:salary|income|sahod|sweldo|pay)\b/i.test(line)) continue;
    const lead = new RegExp(String.raw`^\s*[-*•]?\s*` + AMOUNT + String.raw`\s+(.{2,60}?)\s*$`, "i").exec(line);
    const listed = new RegExp(String.raw`^\s*[-*•]\s*([A-Za-z][^:\d]{1,50}?)\s*:\s*(?:ideally|around|about|up\s+to|at\s+most|maximum|max)?\s*` + AMOUNT + String.raw`(.*)$`, "i").exec(line);
    const tail = new RegExp(String.raw`^\s*[-*•]?\s*([A-Za-z][^:\d]{1,50}?)\s*[:=-]\s*` + AMOUNT + String.raw`\s*$`, "i").exec(line);
    if (lead?.[1] && lead[4]) {
      const label = cleanLabel(lead[4]);
      if (label) {
        parts.push({ label, amount: centavos(lead[1], lead[2], lead[3]) });
        partLines.add(i);
      }
    } else if (listed?.[1] && listed[2]) {
      // "- Household: 6,000/month for groceries", "- Bike repair fund: 24,000 target": the words after say which.
      const label = cleanLabel(listed[1]);
      const amount = centavos(listed[2], listed[3], listed[4]);
      const after = listed[5] ?? "";
      const byMonth = /^\s*(?:\/|per|a|each|every)\s*(?:mo(?:nth)?)\b|^\s*monthly\b/i.test(after);
      if (label && !/^(?:grand\s+)?total\b/i.test(label)) {
        if (!byMonth && (/\b(?:target|goal|in\s+all|total|needed)\b/i.test(after) || /\b(?:fund|target|goal)\b/i.test(listed[1]) || amount > income)) targets.push({ label, amount });
        else parts.push({ label, amount });
        partLines.add(i);
      }
    } else if (tail?.[1] && tail[2]) {
      const label = cleanLabel(tail[1]);
      if (label) {
        parts.push({ label, amount: centavos(tail[2], tail[3], tail[4]) });
        partLines.add(i);
      }
    }
  }
  /*
   * One part is too little to call a plan. None is still one when the pay is
   * said by the month ("if my income rises to 40k per month, what will
   * change?"): the month is set against the usual one (21 December 2026).
   */
  if (parts.length === 1 || (parts.length === 0 && !MONTHLY.test(text))) return null;

  if (targets.length > 0) return { income, parts, goals: targets };
  // A long message is prose with figures of every kind in it: only its lists are read.
  if (text.length > 900) return { income, parts, goals: goalLines(lines) };

  // The things named with a price, outside the list: "laptop around 60k and 25k camera".
  const rest = lines.filter((_, i) => !partLines.has(i)).join(" ");
  const goals: PlanPart[] = [];
  const priced = new RegExp(AMOUNT, "gi");
  for (const m of rest.matchAll(priced)) {
    if (!m[1]) continue;
    const amount = centavos(m[1], m[2], m[3]);
    // A price is a big round figure said with k or m, or a thousand and more; "laptop 14" is a model number.
    if (!m[3] && amount < 100_000) continue;
    if (amount === income) continue;
    const at = m.index ?? 0;
    const after = rest.slice(at + m[0].length, at + m[0].length + 30).split(/\s+(?:and|or|,)\s+|[,.;?!]/)[0] ?? "";
    const before = rest.slice(Math.max(0, at - 40), at).split(/\b(?:and|or)\b|[,.;?!]/).pop() ?? "";
    const label = cleanLabel(after) && !/^\s*(?:per|a|every|each)\b/i.test(after) ? cleanLabel(after) : cleanLabel(before);
    if (!label || /\b(?:salary|income|month|week|year)\b/i.test(label)) continue;
    if (!goals.some((g) => g.amount === amount && g.label === label)) goals.push({ label, amount });
  }
  return { income, parts, goals };
}

const SAVING = /\b(?:set\s*aside|save|savings?|ipon|invest\w*|emergency|fund|aside)\b/i;

function monthsFor(goal: Centavos, perMonth: Centavos): number {
  return perMonth > 0 ? Math.ceil(goal / perMonth) : 0;
}

/**
 * The plan in words: the month part by part with its share, what it leaves,
 * and how long the set-aside part takes to reach each thing named.
 * `usual`, when given, is the ledger's usual month, said beside it.
 */
export function incomePlanWords(plan: IncomePlan, usual?: { readonly spending: Centavos; readonly bills: Centavos } | null, money: (c: Centavos) => string = formatMoney): string {
  const total = plan.parts.reduce((s, p) => s + p.amount, 0);
  const share = (c: Centavos): string => `${Math.round((c * 1000) / Math.max(plan.income, 1)) / 10}%`;
  const out: string[] = [];
  // No parts said: the month against the usual one, and what it leaves.
  if (plan.parts.length === 0) {
    const now = usual ? usual.spending + usual.bills : 0;
    out.push(`**A month on ${money(plan.income)}**, against the month you usually have:`);
    if (now > 0 && usual) {
      out.push(`- Your usual month: ${money(now)} (spending ${money(usual.spending)}, bills and subscriptions ${money(usual.bills)}), ${share(now)} of it.`);
      const free = plan.income - now;
      out.push(
        free >= 0
          ? `- Left after it: **${money(free)}** a month (${share(free)}), ${money(free * 12)} over a year if the usual month stays the same.`
          : `- It is **${money(-free)} short** of the usual month: the usual spending would need to come down first.`,
      );
      if (free > 0 && plan.goals.length > 0) {
        for (const g of [...plan.goals].sort((a, b) => a.amount - b.amount)) out.push(`- ${g.label}, ${money(g.amount)}: ${monthsFor(g.amount, free)} ${monthsFor(g.amount, free) === 1 ? "month" : "months"} of what is left`);
      }
    } else {
      out.push("- There is no usual month in the records yet to set it against.");
    }
    return out.join("\n");
  }
  out.push(`**A month on ${money(plan.income)}**, as you set it out:`);
  for (const p of plan.parts) out.push(`- ${p.label}: ${money(p.amount)} (${share(p.amount)})`);
  const left = plan.income - total;
  out.push(
    left === 0
      ? `That assigns all ${money(plan.income)}, with nothing left over for anything unplanned.`
      : left > 0
        ? `That assigns ${money(total)}, leaving **${money(left)}** a month not given a job yet.`
        : `That assigns ${money(total)}, which is **${money(-left)} more** than the income: one part has to give.`,
  );

  const aside = plan.parts.filter((p) => SAVING.test(p.label)).reduce((s, p) => s + p.amount, 0) + Math.max(0, left);
  if (plan.goals.length > 0) {
    out.push("");
    out.push(aside > 0 ? `**The things you named**, at ${money(aside)} a month set aside:` : "**The things you named**: nothing in the plan is set aside, so none of them is reached from it.");
    if (aside > 0) {
      const byPrice = [...plan.goals].sort((a, b) => a.amount - b.amount);
      for (const g of byPrice) out.push(`- ${g.label}, ${money(g.amount)}: ${monthsFor(g.amount, aside)} ${monthsFor(g.amount, aside) === 1 ? "month" : "months"} on its own`);
      if (byPrice.length > 1) {
        const all = byPrice.reduce((s, g) => s + g.amount, 0);
        let running = 0;
        const steps = byPrice.map((g) => {
          running += g.amount;
          return `${g.label} by month ${monthsFor(running, aside)}`;
        });
        out.push(`- All of them, ${money(all)}: ${monthsFor(all, aside)} months; one after another, cheapest first: ${steps.join(", then ")}.`);
      }
    }
  }

  if (usual && usual.spending + usual.bills > 0) {
    const living = plan.parts.filter((p) => !SAVING.test(p.label)).reduce((s, p) => s + p.amount, 0);
    const now = usual.spending + usual.bills;
    out.push("");
    out.push(
      `**Against your own records**: your usual month now is ${money(now)} (spending ${money(usual.spending)}, bills and subscriptions ${money(usual.bills)}). The plan gives day-to-day living ${money(living)}, ${living >= now ? `${money(living - now)} more than you usually need` : `${money(now - living)} less than you usually spend`}.`,
    );
  }
  return out.join("\n");
}

/** What the model is handed: the same figures, said to be correct. */
export function incomePlanWorked(plan: IncomePlan, usual?: { readonly spending: Centavos; readonly bills: Centavos } | null): string {
  return [
    "A month planned from an income they describe, worked out by the app. The figures are correct: explain them, judge the plan and give your recommendations, and do no sums of your own. It is a plan for money they do not have yet: no Entry or Plan line.",
    incomePlanWords(plan, usual),
  ].join("\n");
}
