/** "load 99, forgot from where", "not sure which wallet": they do not know, so nothing may fill it in for them. */
export function forgotWhere(text: string): boolean {
  return /\b(?:forgot|forget|can'?t\s+(?:remember|recall)|(?:do\s*n[o']?t|don'?t|dont)\s+(?:know|remember|recall)|not\s+sure|no\s+idea|unsure|nakalimutan|di\s+ko\s+(?:alam|maalala))\b[^.?!\n]{0,24}\b(?:where|which|wallet|account|saan|san)\b/i.test(text);
}

const PHRASE =
  /[\s,.;(]*\b(?:but\s+|and\s+)?(?:i\s+)?(?:forgot|forget|can'?t\s+(?:remember|recall)|(?:do\s*n[o']?t|don'?t|dont)\s+(?:know|remember|recall)|not\s+sure|no\s+idea|unsure|nakalimutan|di\s+ko\s+(?:alam|maalala))\b[^.?!\n]{0,24}\b(?:where|which(?:\s+(?:one|wallet|account))?|wallet|account|saan|san)\b\)?/i;

/** The words without that part, for what the entry is called. */
export function withoutForgot(text: string): string {
  return forgotWhere(text) ? text.replace(PHRASE, " ").replace(/\s+/g, " ").trim() : text;
}
