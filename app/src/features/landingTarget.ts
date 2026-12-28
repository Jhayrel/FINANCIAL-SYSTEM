/** The element a landing means on the screen that is open (`domain/landing.ts`). */

import type { LandSpot } from "../domain/landing";

/** How long the part stays marked: long enough to be found after the scroll. */
export const LANDED_MS = 6000;

/** What a list is made of, before anything only named like a row. */
const ROWS = ["li, tr, article, details", "button, [class*='row'], [class*='item'], [class*='line'], [class*='card'], section"];

/** The smallest thing on screen inside `root` that says the name, and the row it is in. */
function rowSaying(root: HTMLElement, name: string): HTMLElement | null {
  const needle = name.toLowerCase();
  const apart = new RegExp(`(?<![\\p{L}\\p{N}])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u");
  let best: HTMLElement | null = null;
  let length = 701;
  for (const el of root.querySelectorAll<HTMLElement>("h2, h3, h4, li, tr, td, dt, summary, button, p, span, div")) {
    const text = (el.textContent ?? "").toLowerCase();
    if (text.length >= length || !apart.test(text) || el.offsetParent === null) continue;
    best = el;
    length = text.length;
  }
  if (!best) return null;
  for (const kind of ROWS) {
    const row = best.closest<HTMLElement>(kind);
    if (row && row !== root && root.contains(row)) return row;
  }
  return best;
}

/**
 * The first of the spots that is on the screen. Until `settle`, only the most
 * exact one counts: its row may still be on its way, and the part around it
 * would be marked for being drawn first.
 */
export function landingTarget(main: HTMLElement, spots: readonly LandSpot[], settle: boolean): HTMLElement | null {
  for (const spot of settle ? spots : spots.slice(0, 1)) {
    const roots = spot.part ? [...main.querySelectorAll<HTMLElement>(`[data-land="${spot.part}"]`)].filter((el) => el.offsetParent !== null) : [main];
    for (const root of roots) {
      const found = spot.name ? rowSaying(root, spot.name) : root;
      if (found) return found;
    }
  }
  return null;
}
