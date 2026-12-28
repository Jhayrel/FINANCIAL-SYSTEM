/**
 * What the conversation is about, for a message that only makes sense with
 * the one before it.
 *
 * 23 December 2026, four messages in a row: "If I set aside next years
 * allocation and spend the money today would it be great?", "But whats your
 * say about this?", "Thats not the question", "Forget the 500k thats just
 * scenario i just comeup ok, stay focus on topic sometimes". The second was
 * answered about a salary from another question, the third by saying the same
 * figures again, and the fourth as a purchase of PHP 500,000.00 called "The
 * forget". The owner: "ai is forgetting about the topic ... it need to align
 * with the actual discussion", and "the answer just keep repeating in
 * pattern ... its just circles".
 *
 * So the question on the table is found here, on the device, and sent back
 * with the message: what "this" is, what was taken back, and what has been
 * said already.
 */
import { namesWindow } from "./charts";
import { isWhatIf } from "./chatMeant";
import { figuresIn, withoutYears, type Centavos } from "./money";

const figures = (text: string): Centavos[] =>
  figuresIn(withoutYears(text).replace(/(\d+(?:\.\d+)?)\s*(k|m)\b/gi, (_, n: string, by: string) => String(Math.round(Number(n) * (by.toLowerCase() === "k" ? 1000 : 1_000_000)))));

// ── Money imagined, taken back ─────────────────────────────────────────────

const TAKES_BACK = /\b(?:forget(?:\s+about)?|never\s*mind|ignore|disregard|drop|scrap|remove|leave\s+out|set\s+aside|kalimutan(?:\s+mo)?(?:\s+na)?|wag\s+(?:mo\s+)?(?:na\s+)?isama)\s+((?:the|that|this|my|about|those|ang|yung|lang)\s+)*([^.,;!?\n]{1,40})/i;
const IMAGINED = /\b(?:scenarios?|examples?|what[\s-]?ifs?|hypothetical\w*|imagin\w+|made\s+up|pretend\w*|kunwari|halimbawa|sample)\b/i;
const ONLY_IMAGINED = /\b(?:that|it|this|those|the\s+[\w,.]+)\s*(?:'s|s|\s+is|\s+was|\s+were)?\s+(?:just|only|lang)\s+(?:(?:an?|my|some)\s+)?(?:random\s+)?(?:scenarios?|examples?|what[\s-]?ifs?|hypothetical\w*|imagin\w+|made\s+up|sample)\b/i;
const BACK_TO_REAL = /\b(?:back\s+to|go(?:ing)?\s+by|use|stick\s+(?:to|with)|just)\s+(?:the\s+|my\s+)?(?:real(?:ity)?|actual|current)\b(?:\s+(?:money|figures?|numbers?|balances?|situation|wallets?))?/i;
/** Something kept in the app: forgetting it is a change to make, not money imagined. */
const KEPT = /\b(?:entr(?:y|ies)|transactions?|records?|allocat\w*|plans?|limits?|budgets?|reminders?|debts?|loans?|bills?|subscriptions?|categor(?:y|ies)|receipts?|goals?|#\s*\d+)\b/i;

export interface Dropped {
  /** The sums it names, or none when it only says the scenario. */
  readonly figures: readonly Centavos[];
  /** The rest of the message, when it asks something of its own. */
  readonly rest: string;
}

/**
 * "Forget the 500k", "that was just a scenario", "back to my real money":
 * the scenario before is taken back. `before` is what they said so far, so a
 * figure alone counts only when it was imagined there.
 */
export function readDropped(text: string, before: readonly string[] = []): Dropped | null {
  const t = text.trim();
  if (!t || t.split(/\s+/).length > 40 || KEPT.test(t.split(/[.,;!?\n]/)[0] ?? "")) return null;
  const said = TAKES_BACK.exec(t);
  const what = said?.[2] ?? "";
  const named = figures(what);
  const imaginedBefore = before.filter((b) => isWhatIf(b) || /\bif\b|\bwhat\s+about\b|\bkung\b/i.test(b));
  const wasImagined = named.length > 0 && imaginedBefore.some((b) => figures(b).some((f) => named.includes(f)));
  const plain = ONLY_IMAGINED.test(t) || (said !== null && IMAGINED.test(what)) || (BACK_TO_REAL.test(t) && imaginedBefore.length > 0 && t.split(/\s+/).length <= 14);
  if (!plain && !wasImagined) return null;
  // "If that is just an example, can I afford it?" is still running it.
  if (/^\s*(?:if|what\s+if|kung)\b/i.test(t)) return null;
  const rest = t
    .split(/[.,;!?\n]+|\b(?:ok(?:ay)?|and|but|so|now|then)\b/i)
    .map((p) => p.trim())
    .filter((p) => p && !TAKES_BACK.test(p) && !ONLY_IMAGINED.test(p) && !BACK_TO_REAL.test(p) && !IMAGINED.test(p) && !STAY_ON.test(p) && asks(p))
    .join(", ");
  return { figures: named.length > 0 ? named : figures(t), rest };
}

const STAY_ON = /\b(?:stay|keep|stick|focus|focused)\b[^.?!]{0,24}\b(?:topic|question|point|subject)\b|\b(?:on|to)\s+(?:the\s+)?topic\b/i;
const asks = (t: string): boolean =>
  /\?\s*$/.test(t) || /^(?:\s*(?:so|and|but|then|ok(?:ay)?|please|now)\s+)*(?:what|how|why|when|where|which|who|can|could|should|shall|will|would|is|are|am|do|does|did|give|show|tell|explain|compare|analy[sz]e|ano|paano|bakit|magkano|pwede|kaya)\b/i.test(t);

/** The messages with money imagined and since taken back left out, so nothing after goes by it. */
export function withoutDropped(said: readonly string[]): string[] {
  let kept: string[] = [];
  for (const s of said) {
    const gone = readDropped(s, kept);
    if (gone) {
      const at = gone.figures;
      const supposed = (k: string): boolean => isWhatIf(k) || /\bif\b/i.test(k);
      // The sum it names; every sum supposed for "back to my real money"; else only the last thing supposed ("that was just a scenario").
      const last = kept.reduce((v, k, i) => (supposed(k) ? i : v), -1);
      kept = kept.filter((k, i) => !supposed(k) || (at.length > 0 ? !figures(k).some((f) => at.includes(f)) : BACK_TO_REAL.test(s) ? figures(k).length === 0 : i !== last));
      if (gone.rest) kept.push(gone.rest);
      continue;
    }
    kept.push(s);
  }
  return kept;
}

// ── A message that leans on the question before it ─────────────────────────

export type Lean = "opinion" | "missed" | "more" | "why" | "check";

const FILL = /\b(?:but|and|so|then|ok(?:ay)?|well|hmm+|no|yes|wait|please|pls|just|really|honest(?:ly)?|now|again|about|on|of|for|the|a|an|this|that|it|these|those|thing|matter|topic|discussion|decision|situation|idea|here|there|me|i|you|your|ur|po|ba|naman|lang|sana|kasi|bro|hey|claude|ai|app|full|whole|more|detailed|complete|one|version|longer|better|deeper|further|again|with|can|could|will|would|should|be|is|are|was|to|in|my|own|words?|want|need|give|show|tell|make|have|let|know|do|did|dont|don't|not|understand|said|saying|told|try|putting|put|answer(?:ed|ing)?|question|asked|asking|what|whats|what's)\b/gi;
const OPINION = /\b(?:your|ur|you)\b[^.?!]{0,14}\b(?:say|verdict|opinion|thoughts?|take|view|call|judg\w+|advice)\b|\bwhat\s+(?:do|would|did)\s+(?:you|u)\s+(?:think|say|suggest|recommend|advise|do)\b|\bwhat\s+say\s+you\b|\b(?:is|was)\s+(?:that|it|this)\s+(?:a\s+)?(?:good|bad|wise|right|ok(?:ay)?|smart)(?:\s+idea)?\b|\byes\s+or\s+no\b|\b(?:tama|ok|okay|sige)\s+(?:lang\s+)?ba\b|^\s*(?:verdict|thoughts|opinion)\s*\??\s*$/i;
const MISSED = /\b(?:that|this|it|yan|yun)\s*(?:'?s|\s+is|\s+was)?\s+not\s+(?:the|my|what|an?|it|even|really)\b(?:[^.?!]{0,30}\b(?:question|answer|point|asked|asking|mean(?:t)?|want(?:ed)?)\b)?|\bnot\s+what\s+i\s+(?:asked|meant?|want(?:ed)?|said)\b|\b(?:you|u)\s+(?:did\s*n'?t|did\s+not|are\s*n'?t|are\s+not|never)\s+answer\w*\b|\banswer\s+(?:the|my)\s+question\b|\bwrong\s+(?:question|answer|topic)\b|\boff[\s-]?topic\b|\bhindi\s+(?:yan|yun|iyan|iyon)\b[^.?!]{0,16}\btanong\b/i;
/** Asked for more of it, in any form of the word: "I want detailed" after a budget was answered "What specific details would you like" (24 December 2026). */
const MORE = /\b(?:break\s*-?\s*down|detail(?:s|ed|ing)?|elaborat\w+|expand|explain|specific|longer|in\s+depth|in\s+full|thorough|comprehensive|complete|step\s+by\s+step|everything|whole\s+thing|full(?:er|est)?\s+(?:version|answer|picture|one)|(?:tell|give|show)\s+me\s+more|more\s+(?:info(?:rmation)?|words|explanation|about\s+(?:it|this|that)))\b|^\s*(?:(?:give\s+me\s+)?more|dagdagan\s+mo)(?:\s+(?:please|pls|pa))?\s*[.!?]*$/i;
const WHY = /^\s*(?:(?:but|and|so)\s+)*(?:why|how\s+come|bakit|how\s+did\s+you\s+(?:get|know|work)|paano\s+nangyari)\b/i;

/** "It's not 0": the figure they were given, doubted. "It's not 500, it's 300" is an edit, so a second figure is none of this. */
const NOT_THAT_FIGURE = /^\s*(?:(?:no+|nope|but|hey|wait|hindi|eh)[\s,]+)*(?:it|that|this)\s*(?:'?s|\s+is)\s+not\s+(?:₱\s*|php\s*)?\d[\d,]*(?:\.\d+)?\s*k?(?:\s+pesos?)?\b/i;
/** The answer doubted: "are you sure", "check again", "see the numbers", "thats wrong". It was read as an entry with no amount, "How much was it?" (13 December 2026). */
const CHECK =
  /\b(?:are|r)\s+(?:you|u)\s+(?:really\s+|very\s+)?sure\b|\bsigurado\s+ka\b|\b(?:check|look|count|compute|calculate|verify|read)\s+(?:(?:it|that|this|them|(?:the|my)\s+(?:numbers?|figures?|entries|records?|math|computation))\s+)?(?:again|properly|carefully|twice)\b|\b(?:re-?\s?check|double\s*-?\s*check|recount|recompute|recalculate|verify)\b|\b(?:see|look\s+at|check)\s+(?:the|my)\s+(?:numbers?|figures?|entries|records?|math)\b|\b(?:that|this|it|yan)\s*(?:'?s|\s+is|\s+looks?)?\s+(?:wrong|incorrect|inaccurate|not\s+(?:right|correct|true|accurate|possible))\b|\bmali\s+(?:yan|yun|ata)\b|\b(?:should|must|has\s+to|supposed\s+to)\s+be\s+(?:(?:way|much|a\s+lot|a\s+bit)\s+)?(?:higher|lower|more|less|bigger|smaller|different)\b|\b(?:is|'?s|looks?|seems?)\s+(?:too|so)\s+(?:low|high|small|big)\b/i;

/**
 * "Thats a question read it", "try again, that's a question", "answer it
 * properly": the question before, asked once more. The first was told
 * "Nothing was set up or saved" and the second was answered as a remark
 * (24 December 2026).
 */
const DO_AGAIN =
  /\b(?:(?:try|ask|answer|read)\s+(?:(?:it|that|this|mine|me|(?:the|my)\s+(?:last\s+)?(?:question|message|one))\s+)?(?:again|properly|carefully|correctly|once\s+more|one\s+more\s+time)|re-?read|re-?answer|re-?try|(?:read|answer)\s+(?:it|that|this|me|(?:the|my)\s+(?:last\s+)?(?:question|message))|(?:ulitin|basahin|sagutin)\s+mo(?:\s+ulit)?)\b/i;
const IT_WAS_ASKED = /\b(?:that'?w?s|thats|that\s+is|that\s+was|it'?s|its|it\s+is|it\s+was|this\s+is|i\s+said)\s+(?:an?\s+|my\s+)?(?:question|tanong)\b|^\W*(?:an?\s+)?question\W*$/i;

/** The question before is asked for again, and nothing else is said. Never "just asking" or "not an entry", which only turn a card down. */
export function asksAgain(text: string): boolean {
  const t = text.trim();
  if (!t || t.startsWith("//") || /[\d\n?]/.test(t) || words(t).length > 14) return false;
  if (!DO_AGAIN.test(t) && !(IT_WAS_ASKED.test(t) && !/\b(?:not|don'?t|dont|just|only|lang|huwag|wag)\b/i.test(t))) return false;
  const own = t.replace(new RegExp(DO_AGAIN.source, "gi"), " ").replace(new RegExp(IT_WAS_ASKED.source, "gi"), " ").replace(/\b(?:nga|muna|ulit|correctly|properly|carefully|didn'?t|didnt)\b/gi, " ").replace(FILL, " ");
  return words(own).filter((w) => w.length > 2).length === 0;
}

const words = (t: string): string[] => t.toLowerCase().replace(/[^a-z0-9ñ'\s]+/gi, " ").split(/\s+/).filter(Boolean);

/** How a message leans on the question before it, or null when it has something of its own to be about. */
export function leansOn(text: string): Lean | null {
  const t = text.trim();
  if (!t || t.startsWith("//") || /\n/.test(t) || words(t).length > 18) return null;
  if (asksAgain(t)) return "missed";
  const doubts = NOT_THAT_FIGURE.test(t);
  if (/\d/.test(t.replace(NOT_THAT_FIGURE, " "))) return null;
  const how: Lean | null = doubts || CHECK.test(t) ? "check" : MISSED.test(t) || (STAY_ON.test(t) && words(t).length <= 12) ? "missed" : OPINION.test(t) ? "opinion" : WHY.test(t) ? "why" : MORE.test(t) ? "more" : null;
  if (!how) return null;
  const own = words(
    t
      .replace(NOT_THAT_FIGURE, " ")
      .replace(new RegExp(CHECK.source, "gi"), " ")
      .replace(new RegExp(MISSED.source, "gi"), " ")
      .replace(new RegExp(OPINION.source, "gi"), " ")
      .replace(new RegExp(STAY_ON.source, "gi"), " ")
      .replace(new RegExp(MORE.source, "gi"), " ")
      .replace(WHY, " ")
      .replace(FILL, " "),
  ).filter((w) => w.length > 2);
  return own.length === 0 ? how : null;
}

const NOTHING_ASKED = /^\s*(?:(?:ok(?:ay)?|yes|no|yep|yeah|nope|thanks?|thank\s+you|salamat|sige|great|good|nice|cool|noted|got\s+it|done|wow|hmm+|lol|haha\w*|sorry|please|hi|hello|hey)[\s,.!]*)+$/i;
/** "So run the calculations", "do the analysis", "compute it": work it out in full, about what was just asked. */
export const asksToWorkItOut = (text: string): boolean =>
  text.trim().split(/\s+/).length <= 12 && !/\d/.test(text) && /\b(?:run|do|make|show|give|see|start)\b[^.?!]{0,16}\b(?:calculations?|computations?|analysis|analy[sz]e|numbers|math)\b|^\s*(?:(?:so|ok(?:ay)?|then|now|just|please)[\s,]+)*(?:calculate|compute|analy[sz]e)(?:\s+(?:it|that|this))?\s*[.!?]*$/i.test(text);

const JUST_ASKING = /^\s*(?:that|it|this)?\s*'?i?s?\s*(?:a\s+)?question\s*[.!?]*$|^\s*(?:i'?\s?a?m\s+)?just\s+asking\b/i;

/**
 * The question on the table: the last thing they asked that stands on its
 * own, with money taken back left out. `said` is oldest first.
 */
export function onTheTable(said: readonly string[]): string | null {
  const kept = withoutDropped(said.filter((s) => s.trim() && !s.trim().startsWith("//")));
  for (let i = kept.length - 1; i >= Math.max(0, kept.length - 10); i -= 1) {
    const s = kept[i]!.trim();
    if (NOTHING_ASKED.test(s) || JUST_ASKING.test(s) || leansOn(s) || asksToWorkItOut(s)) continue;
    return s;
  }
  return null;
}

/** A question about what a named period cost: "what did I spend on last month", never one entry of it. */
export const asksPeriodSpent = (q: string | null): boolean =>
  q !== null &&
  namesWindow(q) &&
  /\b(?:spen[dt]|spending|gast\w*|expenses?)\b/i.test(q) &&
  !/\b(?:entry|entries|transactions?|purchases?|receipts?|biggest|largest|highest|smallest|latest|last\s+(?:one|thing|time))\b/i.test(q);

/** The conversation as a model is sent it, without a scenario since taken back and what was answered to it. */
export function historyWithoutDropped<T extends { readonly role: "you" | "assistant"; readonly text: string }>(turns: readonly T[], now = ""): T[] {
  const said = turns.filter((t) => t.role === "you").map((t) => t.text);
  const kept = [...withoutDropped([...said, now])];
  if (kept.length >= said.length + (now ? 1 : 0)) return [...turns];
  const out: T[] = [];
  let skipping = false;
  for (const t of turns) {
    if (t.role === "you") {
      const at = kept.indexOf(t.text);
      skipping = at < 0 && !t.text.trim().startsWith("//");
      if (at >= 0) kept.splice(at, 1);
    }
    if (!skipping) out.push(t);
  }
  return out;
}

// ── What has been said already ─────────────────────────────────────────────

const bare = (l: string): string => l.replace(/\*\*/g, "").replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").replace(/^#+\s*/, "").trim();

/** The labels a model put over the parts of its last answers: "The Verdict", "The Arithmetic". */
export function headingsUsed(answers: readonly string[]): string[] {
  const out: string[] = [];
  for (const a of answers)
    for (const l of a.split("\n")) {
      const t = l.trim();
      const head = /^#{1,4}\s+(.+)$/.exec(t)?.[1] ?? /^(?:\d+[.)]\s+)?\*\*([^*]{3,48})\*\*:?$/.exec(t)?.[1];
      const name = head ? bare(head).replace(/:$/, "") : "";
      if (name && !/\d/.test(name) && !out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name);
    }
  return out;
}

/**
 * What was already given a figure, by its label only, newest answer first.
 * Never the figure: a wrong one in an old answer must not come back as the
 * app's own.
 */
export function alreadyTold(answers: readonly string[], most = 8): string[] {
  const out: string[] = [];
  for (const a of answers)
    for (const l of a.split("\n")) {
      const m = /^([A-Za-z][^:\n]{2,48}):\s*(-?\s*(?:PHP|₱)\s?[\d,]+(?:\.\d\d)?)/.exec(bare(l));
      if (!m) continue;
      const line = m[1]!.trim();
      if (!out.some((o) => o.toLowerCase() === line.toLowerCase())) out.push(line);
      if (out.length >= most) return out;
    }
  return out;
}

export interface TopicInput {
  /** Their messages before this one, oldest first. */
  readonly said: readonly string[];
  /** The assistant's answers before this one, newest first. */
  readonly answers: readonly string[];
  readonly now: string;
  readonly money: (c: Centavos) => string;
}

const HOW: Record<Lean, string> = {
  opinion: "They want your own view of that question: say the call in one plain sentence, then the reason that decides it, as a careful friend would.",
  missed: "They say the last answer missed it. Say in one short sentence what they are asking, then answer exactly that. Do not defend or repeat the last answer.",
  more: "They want that same question answered in full: every part of it, with its figure, as a table when several things each have the same figures.",
  why: "They want the reason behind the last answer to that question, the biggest reason first.",
  check: "They doubt the last answer. Work it out again from the figures below and open by saying plainly whether it stands or what was wrong in it, then show the sum it comes from. Never agree with them against the figures, and never ask them for the number.",
};

/**
 * What the model is told about where the conversation stands: the question
 * this message is about, what was taken back, and what not to say again.
 * Empty for a message with nothing before it.
 */
export function topicNote(input: TopicInput): string {
  const { said, answers, now, money } = input;
  const before = said.filter((s) => s.trim() && !s.trim().startsWith("//"));
  if (before.length === 0) return "";
  const lines: string[] = [];
  const lean = leansOn(now);
  const taken: Centavos[] = [];
  [...before, now].forEach((s, i, all) => {
    const gone = readDropped(s, all.slice(0, i));
    if (gone) taken.push(...gone.figures);
  });
  const dropsNow = readDropped(now, before);
  const table = lean || dropsNow ? onTheTable(before) : null;
  if (table) lines.push(`The question on the table, which this message is about: "${table.replace(/\s+/g, " ").slice(0, 320)}". "This", "that", "it" and "the question" mean it. Answer that and nothing else.`);
  if (lean) lines.push(HOW[lean]);
  if (dropsNow) lines.push("They have just taken the scenario back: say so in a few words, then answer the question on the table by their real figures.");
  if (taken.length > 0) lines.push(`Taken back by them, and not to be mentioned again: ${[...new Set(taken)].map(money).join(", ")}, which was only a scenario.`);
  const heads = headingsUsed(answers.slice(0, 3));
  const told = alreadyTold(answers.slice(0, 2));
  if (told.length > 0) lines.push(`Already told to them in the last answers: ${told.join(", ")}. Leave these out unless this answer turns on one: say what is new.`);
  if (heads.length > 0) lines.push(`Headings your last answers used: ${heads.slice(0, 6).join(", ")}. Do not use them again: give this answer the shape its own question needs.`);
  if (lines.length === 0) return "";
  return `Where the conversation stands, worked out by the app:\n${lines.map((l) => `- ${l}`).join("\n")}`;
}
