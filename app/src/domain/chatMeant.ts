/**
 * A message said as a what-if: an example or a scenario, with money imagined.
 *
 * "Example i want a 2 million car, then gas is like 4k a week ... what will
 * you say? Based on the scenario we're running" became two spending cards
 * (owner, 20 December 2026: "the ai lost in historical fix it"; figures
 * here invented). Neither was an entry.
 */

/**
 * A what-if: an example, a scenario, money imagined. Never an entry, never
 * a plan card, whatever figures it names.
 */
export function isWhatIf(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(?:for\s+example|example|e\.g\.|scenario|hypothetical(?:ly)?|what\s+if|suppose|supposing|imagine|kunwari|let'?s\s+say|lets\s+say|what\s+(?:will|would)\s+you\s+(?:say|recommend)|how\s+(?:will|would)\s+the\s+(?:system|app)|if\s+i\s+(?:had|have|were|was|win|won)\b|if\s+my\s+(?:wallets?|accounts?|balances?|savings?|money)\s+(?:had|have|has|were|was|is|are))\b/.test(
    t,
  );
}
