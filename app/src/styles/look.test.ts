/**
 * Two things the owner has sent back, held to by reading the styles.
 *
 * 22 December 2026, on a coloured line down the side of a panel: "This is not
 * align to the branding and this is look ai generated. The dark lin in the
 * side". And the same day, on a pop-up with the system's own grey bar and
 * arrows down it: "whats with the scroll bar in the planner in pc".
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { stripComments } from "./contrast";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..");

function files(dir: string, ext: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, ext);
    return extname(path) === ext && !/\.test\.tsx?$/.test(path) ? [path] : [];
  });
}

/** Every declaration with the selector it is under. A chevron is a box with two of its borders drawn, turned. */
function rules(css: string): { selector: string; body: string }[] {
  return [...stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim().replace(/\s+/g, " "), body: m[2]! }));
}

describe("no line down the side of anything", () => {
  const WIDE = /(?:^|[;\s])border-(?:left|right|inline-start|inline-end|inline)\s*:\s*([0-9.]+)px/g;
  const SHADOW = /inset\s+-?[1-9][0-9.]*px\s+0(?:px)?\s+0/;

  for (const path of files(SRC, ".css")) {
    it(relative(SRC, path), () => {
      const found = rules(readFileSync(path, "utf-8")).flatMap(({ selector, body }) => {
        // A chevron: its other side is drawn too, and it is turned to point.
        const chevron = /rotate\(/.test(body) && /border-(?:top|bottom)\s*:/.test(body);
        const thick = [...body.matchAll(WIDE)].some((m) => Number(m[1]) >= 1.5);
        return (thick && !chevron) || SHADOW.test(body) ? [selector] : [];
      });
      expect(found, `a line down the side: ${found.join(" | ")}`).toEqual([]);
    });
  }

  it("nor in a style written on an element", () => {
    const found = files(SRC, ".tsx").filter((path) => /border(?:Left|Right|InlineStart)(?:Width)?\s*:\s*["'`]?(?:[2-9]|1\.5)/.test(readFileSync(path, "utf-8")) || /boxShadow\s*:\s*["'`]inset\s+-?[1-9]/.test(readFileSync(path, "utf-8")));
    expect(found.map((p) => relative(SRC, p))).toEqual([]);
  });
});

describe("one scroll bar for the whole app", () => {
  /*
   * Chrome and Edge ignore the app's own bar on anything that sets
   * `scrollbar-width` or `scrollbar-color`, and draw the system's grey one
   * with its arrows. Hiding a bar (`none`) is the only other thing allowed.
   */
  for (const path of files(SRC, ".css")) {
    it(relative(SRC, path), () => {
      const css = stripComments(readFileSync(path, "utf-8"));
      const outside = path.endsWith("base.css") ? css.replace(/@supports not selector\(::-webkit-scrollbar\)\s*\{[\s\S]*?\}\s*\}/, "") : css;
      expect([...outside.matchAll(/scrollbar-(?:width|color)\s*:\s*([^;}]+)/g)].map((m) => m[1]!.trim()).filter((v) => v !== "none")).toEqual([]);
    });
  }
});

describe("every style reads a value that exists", () => {
  /*
   * A `var(--name)` nothing sets is not an error anywhere: the browser drops
   * the line and the part is drawn with no colour at all. The earlier of two
   * bars in a chat answer was invisible for that reason (22 December 2026).
   */
  it("no var() without its value", () => {
    const paths = [...files(SRC, ".css"), ...files(SRC, ".tsx"), ...files(SRC, ".ts")].filter((path) => !path.includes("_legacy"));
    const text = new Map(paths.map((path) => [path, stripComments(readFileSync(path, "utf-8"))]));
    const set = new Set<string>();
    for (const css of text.values()) for (const m of css.matchAll(/["'`[{;\s(](--[a-z0-9-]+)["'`\]]*\s*[:,]/g)) set.add(m[1]!);
    const missing = [...text].flatMap(([path, body]) => [...body.matchAll(/var\((--[a-z0-9-]+)\s*\)/g)].filter((m) => !set.has(m[1]!)).map((m) => `${relative(SRC, path)}: ${m[1]!}`));
    expect(missing).toEqual([]);
  });
});
