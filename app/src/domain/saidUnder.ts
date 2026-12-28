import type { ReferenceLists } from "./types";

/**
 * "250 pet food cash under Pets": the category they said to file it under,
 * whatever else the words name. It was read as part of the description and
 * filed as Food, the first kind named (22 December 2026).
 */
export function saidUnder(message: string, reference: ReferenceLists): { readonly text: string; readonly name: string } | null {
  const said = /[\s,]+(?:and\s+)?(?:(?:this|that|it)(?:\s+is|'s|\s+goes)\s+)?(?:(?:file|put|book|log|filed|booked)\s+(?:it\s+|that\s+)?)?(?:under|(?:in|as|with)\s+(?:the\s+)?category)\s+(?:the\s+|my\s+)?["']?([^\d,.!?"'\n]{2,40}?)["']?(?:\s+(?:category|please|pls))*\s*[.!]*$/i.exec(message);
  if (!said?.[1] || !said.index) return null;
  const names = [...reference.spendingTypes.map((k) => k.name), ...reference.bills, ...reference.subscriptions, ...reference.revenueCategories];
  const name = names.find((n) => n.trim() !== "" && n.trim().toLowerCase() === said[1]!.trim().toLowerCase());
  return name ? { text: message.slice(0, said.index), name } : null;
}

const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A kind by its name, or by the one word only it has: "other needs" is "Random needs". */
function kindFrom(words: string, names: readonly string[]): string {
  const said = ` ${plain(words)} `;
  const whole = names.filter((n) => plain(n) !== "" && said.startsWith(` ${plain(n)} `)).sort((a, b) => b.length - a.length)[0];
  if (whole) return whole;
  for (const w of said.trim().split(" ").slice(0, 3)) {
    if (w.length < 5) continue;
    const owners = names.filter((n) => plain(n).split(" ").includes(w));
    if (owners.length === 1) return owners[0]!;
  }
  return "";
}

/**
 * "I used it as gas but don't use the category Gas, use Repairs": the kind
 * they refused, and the one they want instead when they said it. The refusal
 * was read as the kind named, and the card came back "Booked as Gas, which
 * you named" (26 December 2026). Only when what is refused is one of their
 * kinds: "don't use my card" is about something else.
 */
export function kindInstead(message: string, reference: ReferenceLists): { readonly text: string; readonly refused: string; readonly name: string } | null {
  const names = [...new Set([...reference.spendingTypes.map((k) => k.name), ...reference.bills, ...reference.subscriptions, ...reference.revenueCategories])];
  const no = /[\s,.;]*(?:\b(?:but|and)\s+)?\b(?:(?:do\s*n[o'’]?t|dont|never|huwag|wag)\s+(?:use|put|file|book|mark|tag|count|make)\s+(?:it\s+|that\s+|this\s+)?(?:(?:in|as|under|to|on)\s+)?|not\s+(?:as\s+|under\s+|in\s+)?)(?:the\s+|my\s+)?(?:(?:category|type|kind)\s+(?:of\s+)?)?/i.exec(message);
  if (!no) return null;
  const rest = message.slice(no.index + no[0].length);
  const refused = kindFrom(rest.split(/[,.;\n]/)[0] ?? "", names);
  if (!refused || !plain(rest).startsWith(plain(refused))) return null;
  const after = rest.slice(refused.length).replace(/^\s*(?:category|type|kind)\b/i, "");
  const yes = /^[\s,.;]*(?:(?:but|and|instead)\s+)*(?:(?:rather|just)\s+)?(?:(?:use|put|file|book|mark|make|its|it's|it is)\s+(?:it\s+|that\s+)?(?:(?:in|as|under|to)\s+)?)?(?:the\s+|my\s+)?(?:(?:category|type|kind)\s+(?:of\s+)?)?([^\d,.;\n]{3,40})/i.exec(after);
  const name = yes?.[1] ? kindFrom(yes[1], names) : "";
  const cut = name && yes ? after.slice(yes[0].length) : after;
  return { text: `${message.slice(0, no.index)}${cut}`.trim(), refused, name: name === refused ? "" : name };
}
