/**
 * A question about their own money asked in Filipino, in the English the
 * readers after it already know.
 *
 * 1 January 2027 sweep, asked on the first of the year: "magkano nagastos ko
 * sa pagkain nung december" (how much went on food last December) came back
 * as a forecast for the December to come, because no reader knew "nagastos"
 * was past. "Ano binili ko kahapon" and "kailan ako huling bumili ng gas"
 * went to the model alone.
 *
 * Only a question with its own question word, a verb of money done, and
 * nothing left over that was not understood. Anything else is as it was.
 */
import { itemHintIn, kindForHint } from "./filipino";

const MONTH = String.raw`(?:jan(?:uary)?|enero|feb(?:ruary)?|pebrero|mar(?:ch|so)?|apr(?:il)?|abril|may(?:o)?|june?|hunyo|july?|hulyo|aug(?:ust)?|agosto|sept?(?:ember)?|setyembre|oct(?:ober)?|oktubre|nov(?:ember)?|nobyembre|dec(?:ember)?|disyembre)`;
const MONTHS: readonly (readonly [RegExp, string])[] = [
  [/^(?:jan|enero)/i, "january"],
  [/^(?:feb|peb)/i, "february"],
  [/^mar/i, "march"],
  [/^(?:apr|abr)/i, "april"],
  [/^may/i, "may"],
  [/^(?:jun|hun)/i, "june"],
  [/^(?:jul|hul)/i, "july"],
  [/^(?:aug|ago)/i, "august"],
  [/^set|^sep/i, "september"],
  [/^(?:oct|okt)/i, "october"],
  [/^(?:nov|nob)/i, "november"],
  [/^(?:dec|dis)/i, "december"],
];
const IN = String.raw`(?:n[ou]+ng|nitong|sa|ng|para\s+sa|in|for)`;
/** Each time said, and how the readers know it. Longest first. */
const WHEN: readonly (readonly [RegExp, (m: RegExpExecArray) => string])[] = [
  [new RegExp(String.raw`\b(?:${IN}\s+)?(?:buwan\s+ng\s+)?(${MONTH})\b(?:\s+(20\d{2}))?`, "i"), (m) => `in ${MONTHS.find(([re]) => re.test(m[1]!))?.[1] ?? m[1]!}${m[2] ? ` ${m[2]}` : ""}`],
  [/\b(?:(?:n[ou]+ng|sa)\s+)?(?:nakaraang|nagdaang|isang|huling|last)\s+(?:buwan|month)\b/i, () => "last month"],
  [/\b(?:(?:n[ou]+ng|sa)\s+)?(?:nakaraang|nagdaang|isang|last)\s+(?:linggo|week)\b/i, () => "last week"],
  [/\b(?:(?:n[ou]+ng|sa)\s+)?(?:nakaraang|nagdaang|isang|last)\s+(?:taon|year)\b/i, () => "last year"],
  [/\b(?:ngayong|nitong|this)\s+(?:buwan|month)\b/i, () => "this month"],
  [/\b(?:ngayong|nitong|this)\s+(?:linggo|week)\b/i, () => "this week"],
  [/\b(?:ngayong|nitong|this)\s+(?:taon|year)\b/i, () => "this year"],
  [/\b(?:kagabi|kahapon|yesterday)\b/i, () => "yesterday"],
  [/\b(?:ngayong\s+araw|ngayon|kanina|today)\b/i, () => "today"],
];
const FILLER = /\b(?:ko|ako|akong|kong|ang|yung|'?yong|iyong|ba|na|po|nga|lang|lahat|total|ng|nang|kabuuan(?:g)?|all|pala|naman|mga|doon|dun)\b/gi;

/** The thing asked about, as one of their kinds when it is one, or as it was said. */
function kindOf(words: string, kinds: readonly string[]): string {
  const said = words.trim();
  const own = kinds.find((k) => k.trim().toLowerCase() === said.toLowerCase());
  if (own) return own.toLowerCase();
  const hint = itemHintIn(said);
  const kind = hint ? kindForHint(hint, kinds.map((name) => ({ name, remark: "" })), said) : "";
  return (kind || hint || said).toLowerCase();
}

/** The same question in English, or null when it is not one of these. */
export function askedInFilipino(text: string, kinds: readonly string[]): string | null {
  const t = text.trim().toLowerCase().replace(/[?.!\s]+$/, "").replace(/\s+/g, " ");
  const word = /^(?:eh\s+|e\s+|tapos\s+|at\s+|so\s+)?(magkano|gaano\s+kalaki|gaano\s+karami|ilang\s+beses|ilan\s+beses|gaano\s+kadalas|kailan|ano(?:ng|\s+ano)?|saan|san)\b/.exec(t);
  if (!word || t.length > 110 || /[\d?\n#]/.test(t.replace(/20\d{2}/, "")) || /\b(?:dapat|kaya|pwede|puwede|kung|plano|budget|limit)\b/.test(t)) return null;
  let rest = t.slice(word[0].length).trim();

  let when = "";
  for (const [re, said] of WHEN) {
    const m = re.exec(rest);
    if (!m) continue;
    when = said(m);
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`.trim();
    break;
  }
  const clean = (s: string): string => s.replace(FILLER, " ").replace(/\s+/g, " ").trim();
  const time = when ? ` ${when}` : "";
  const asks = word[1]!;

  if (/^(?:magkano|gaano\s+kala|gaano\s+kara)/.test(asks)) {
    const spent = /^(.*?)\b(?:nagastos|nagasta|ginastos|gumastos|gastos|nagamit|nabayad|binayad|binayaran|nabayaran)\b(.*)$/.exec(rest);
    if (spent && clean(spent[1]!) === "") {
      const on = /^(?:(?:sa|para\s+sa|on|for)\s+)?(.*)$/.exec(clean(spent[2]!))?.[1]?.trim() ?? "";
      if (on.split(" ").length > 3) return null;
      return `how much did i spend${on ? ` on ${kindOf(on, kinds)}` : ""}${time}`;
    }
    const earned = /^(.*?)\b(?:kinita|kita|sinahod|sinweldo|natanggap|pumasok|nakuha)\b(.*)$/.exec(rest);
    if (earned && clean(earned[1]!) === "" && /^(?:(?:na\s+)?(?:pera|sahod|sweldo))?$/.test(clean(earned[2]!).replace(/^sa$/, ""))) return `how much did i earn${time || " in all"}`;
    return null;
  }

  // "Ilang beses akong kumain sa labas", "gaano kadalas ako bumili ng load".
  const times = /^(?:ilang?\s+beses|gaano\s+kadalas)/.test(asks);
  const last = asks === "kailan" && /\bhuli(?:ng)?\b/.test(rest);
  if (times || last) {
    const did = clean(rest.replace(/\bhuli(?:ng)?\b/, " "));
    const act =
      /^(?:bumili|nakabili|nagbayad|bumayad|umorder|nag-?order|gumastos|nagpa-?load|nagpa-?gas|nag-?grab|sumakay|kumain|nag-?merienda)\b/.exec(did)?.[0] ?? "";
    if (!act) return null;
    const after = did.slice(act.length).replace(/^\s*(?:sa|para\s+sa|for|on)\s+(?!labas)/, " ").replace(/\bsa\s+labas\b/, " ").trim();
    const thing = /^kumain|merienda/.test(act) ? "pagkain" : /load/.test(act) ? "load" : /gas$/.test(act) ? "gas" : /grab/.test(act) ? "grab" : after;
    if (!thing || thing.split(" ").length > 3) return null;
    const kind = kindOf(thing, kinds);
    return last ? `when was my last ${kind}` : /kadalas/.test(asks) ? `how often do i buy ${kind}${time}` : `how many times did i buy ${kind}${time}`;
  }

  // "Ano binili ko kahapon", "ano mga ginastos ko nung december".
  if (/^ano/.test(asks) && when && /^(?:binili|nabili|ginastos|nagastos|pinagkagastusan|binayaran|pinambili)$/.test(clean(rest))) return `what did i buy${time}`;
  // "Saan ako pinakamalaking gumastos", "saan napunta pera ko".
  if (/^sa?an/.test(asks) && /^(?:pinakamalaki(?:ng)?|pinakamarami(?:ng)?)\s*(?:gumastos|nagastos|gastos|ginastos)?$/.test(clean(rest))) return `what did i spend the most on${time}`;
  return null;
}
