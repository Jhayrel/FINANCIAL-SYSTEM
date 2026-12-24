/**
 * A list name as it is said: "Groceries" is "grocery" too, "Snacks" is
 * "snack" and "Charity" is "charities". Every reader matched the name with
 * an "s" at most, so "how much did I spend on grocery" was looked for as a
 * word in the descriptions (24 December 2026: "No entry that says grocery is
 * on record", with Groceries on the list).
 */
const escaped = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** Names whose singular is an ordinary word of its own. */
const OWN_WORD = /^(?:news|goods|means|savings|earnings|others|thanks)$/i;

/** The other number of a name, when there is one: "Groceries" gives "Grocery". */
function others(n: string): string[] {
  const one = /[^aeiou]ies$/i.test(n) && n.length > 5 ? `${n.slice(0, -3)}y` : /(?:x|ch|sh|ss|zz)es$/i.test(n) ? n.slice(0, -2) : /[^s]s$/i.test(n) && n.length > 3 && !OWN_WORD.test(n) ? n.slice(0, -1) : null;
  const many = /[^aeiou]y$/i.test(n) ? `${n.slice(0, -1)}ies` : null;
  return [many, one].filter((w): w is string => w !== null);
}

/** The pattern that finds a name in the singular or the plural. Without word edges: the caller sets its own. */
export const saidAs = (name: string): string => `(?:${[name.trim(), ...others(name.trim())].map(escaped).join("|")})(?:s|es)?`;

/**
 * A question with each list name put as the list has it: "what's left of my
 * grocery budget" is about Groceries for every reader. Only after a word a
 * name follows, so "can I drink it" never turns into a kind called Drinks.
 */
export function inListWords(text: string, names: readonly string[]): string {
  const listed = new Set(names.map((n) => n.trim().toLowerCase()));
  return names.reduce((out, name) => {
    const n = name.trim();
    return others(n).reduce((said, w) => (listed.has(w.toLowerCase()) ? said : said.replace(new RegExp(`\\b(my|the|on|for|in|of|last|any|some|no|buy|bought|much|is|are|and)(\\s+)${escaped(w)}(?![a-z0-9'-])`, "gi"), (_, before: string, gap: string) => `${before}${gap}${n.toLowerCase()}`)), out);
  }, text);
}
