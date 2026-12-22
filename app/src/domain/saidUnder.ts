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
