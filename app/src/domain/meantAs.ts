/**
 * The same question in other words: ones the app answers in full, asked in
 * a way no reader knew.
 *
 * Asked on 28 December 2026: "how much is in my savings" got what could be
 * set aside, "did my spending go down" drew "Spending on Down", "3 tips to
 * save money" was read as a goal of ₱3.00, and "what happens if I spend 500
 * today" said "The happens, once". Each is a question answered well in its
 * plain form, so the plain form is what is asked; their own words stay in
 * the chat. Only whole questions are read: one word never decides it.
 */

const esc = (w: string): string => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function meantAs(note: string, kinds: readonly string[], asOf = ""): string | null {
  const text = note.trim().replace(/\u2019/g, "'").replace(/\s+/g, " ").replace(/[?.!\s]+$/, "").replace(/^(?:so|and|ok(?:ay)?|hey|please|pls)\s*,?\s+/i, "");
  if (!text || text.length > 110) return null;

  /*
   * "How much did I spend this weekend", asked on a weekday: the one that
   * was, never the one to come. It said "between January 2 and December 28".
   */
  const weekday = asOf ? new Date(`${asOf}T00:00:00Z`).getUTCDay() : 0;
  if (weekday >= 1 && weekday <= 5 && /\bthis\s+weekend\b/i.test(text) && /\b(?:did|spent|bought|was|were|earned|came|went)\b/i.test(text)) return text.replace(/\bthis\s+weekend\b/i, "last weekend");
  // "What did I spend on Christmas": the day, unless a kind of theirs has that name.
  if (/\bon\s+christmas(?:\s+day)?$/i.test(text) && /\b(?:did|spent)\b/i.test(text) && !kinds.some((k) => /christmas/i.test(k))) return text.replace(/\bon\s+christmas(?:\s+day)?$/i, "on december 25").replace(/^what\s+did/i, "how much did");
  if (/^(?:how\s+much|what)\b.*\bleft\b.*\b(?:after|once|when)\b.*\bpa(?:y|ys|id|ying)\s+(?:for\s+)?(?:everything|it\s+all|all\s+of\s+(?:it|them)|all(?:\s+(?:my|the)\s+(?:bills|dues))?|what'?s?\s+(?:is\s+)?due)$/i.test(text)) return "how much is my shortfall";
  if (/^(?:am\s+i\s+sav(?:ing|ed)|did\s+i\s+save|have\s+i\s+saved)\s+enough(?:\s+this\s+month)?$/i.test(text)) return "is what i saved this month good";
  if (/^(?:what|which)\s+day\s+(?:do|does)\s+(?:i|my)\b.*\bspend(?:ing)?\b.*\bmost\b/i.test(text)) return "which day of the week do i spend the most";

  // What is in the savings now.
  if (/^(?:how\s+much|magkano)\s+(?:money\s+)?(?:(?:is|are|do\s+i\s+have|have\s+i\s+got|do\s+i\s+hold)\s+)?(?:left\s+)?(?:(?:in|on|sa)\s+)?(?:my\s+|the\s+)?savings?(?:\s+accounts?)?(?:\s+(?:do\s+i\s+have|have\s+i\s+got|right\s+now|now|today))*$/i.test(text) || /^(?:what(?:'s| is)?\s+)?(?:in\s+)?my\s+savings?\s+(?:balance|total|amount)(?:\s+(?:now|today))?$/i.test(text)) return "what are my savings";

  // Up or down, against the month before.
  if (/^(?:did|is|has|was|are)\s+(?:my\s+|the\s+)?(?:spending|expenses?|gastos)\s+(?:(?:go(?:ne|ing)?|went|been)\s+)?(?:up|down|higher|lower|increas\w*|decreas\w*|ris\w+|drop\w*|fall\w*|better|worse)(?:\s+or\s+(?:down|up|lower|higher|worse|better|decreas\w*))?(?:\s+(?:this|last)\s+month)?(?:\s+(?:than|vs\.?|versus|compared\s+(?:to|with)|from)\s+(?:the\s+)?(?:last|previous)\s+month)?$/i.test(text) && !/^\w+\s+\w+\s+\w+\s+(?:up|down)?\s*last\s+month$/i.test(text))
    return "compare my spending this month and last month";

  // One kind, this month against last.
  const against = /^(?:how\s+much\s+(?:more\s+|less\s+)?(?:did|do|have)\s+i\s+(?:spen[dt]|spending)|(?:did|do|have)\s+i\s+spen[dt]\s+(?:more|less)|(?:what|how)\s+(?:is|about)\s+my\s+spending)\s+on\s+(.+?)\s+(?:this\s+month\s+)?(?:vs\.?|versus|compared\s+(?:to|with)|than|against)\s+(?:the\s+)?(?:last|previous)\s+month$/i.exec(text)?.[1];
  const kind = against ? [...kinds].sort((a, b) => b.length - a.length).find((k) => new RegExp(`^(?:my\\s+|the\\s+)?${esc(k.trim())}s?$`, "i").test(against.trim())) : undefined;
  if (kind) return `compare ${kind} this month and last month`;

  const most = /^(?:which|what)\s+(?:kinds?|types?|categor(?:y|ies)|things?)\s+(?:did|do|have)\s+i\s+(?:spen[dt]|spending)\s+(?:the\s+)?most(?:\s+(?:money\s+)?(?:on|in|for))?\b(.*)$/i.exec(text);
  if (most) return `what did i spend the most on${most[1]!.trim() ? ` ${most[1]!.trim()}` : " this month"}`;

  if (/^(?:explain|describe|tell\s+me\s+about|walk\s+me\s+through)\s+(?:to\s+me\s+)?my\s+budget(?:\s+(?:this\s+month|to\s+me|now|please))*$/i.test(text)) return "what is my budget this month";

  // "3 tips to save money": where a cut could start, never a goal of 3.
  if (/\b(?:tips?|ways?|ideas?|advice|suggestions?|steps?|paraan)\b.*\b(?:sav(?:e|ing)|spend\s+less|cut|tipid|makatipid)\b/i.test(text) && !/\b(?:for\s+(?:a|an|my|the)\s+\w+|by\s+\w+\s+\d|₱|php)\b/i.test(text) && !/\d{3,}/.test(text)) return "where can i cut back";

  const spend = /^what\s+(?:happens?|will\s+happen|would\s+happen|if)\s*(?:if\s+)?i\s+(?:just\s+)?(?:spen[dt]|use[d]?)\s+((?:₱|php\s*|p)?\d[\d,]*(?:\.\d{1,2})?\s*k?)(?:\s+pesos)?(?:\s+(today|now|tonight|right\s+now))?$/i.exec(text);
  if (spend) return `can i afford ${spend[1]!.trim()} today`;
  return null;
}
