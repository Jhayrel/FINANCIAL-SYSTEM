/**
 * Icons: style guide §2.6.
 *
 * One set, outline, 1.5px stroke, drawn on a 24px grid and scaled to the size
 * asked for. Drawn here rather than pulled from a package, so there is no
 * dependency to vet, and every stroke is `currentColor`, so an icon takes the
 * colour of the label beside it in both themes.
 *
 * ── Why these replaced the text glyphs ────────────────────────────────────
 *
 * The navigation used characters: ◧ ☰ ◈ ▤ ⌫ ⚙. They are not one set. Each is
 * drawn by whichever installed font has it, so they came out at different
 * sizes and weights side by side, and on some phones ⚙ is drawn as a colour
 * emoji, which the style guide bans outright. An SVG is the same shape on
 * every screen.
 *
 * Every icon is decorative (`aria-hidden`). A control that shows one with no
 * words beside it carries its own `aria-label`.
 */

import type { ReactNode } from "react";

export type IconName =
  | "dashboard"
  | "add"
  | "ledger"
  | "debt"
  | "insights"
  | "budget"
  | "statements"
  | "bin"
  | "activity"
  | "settings"
  | "more"
  | "edit"
  | "close"
  | "eraser"
  | "check"
  | "camera"
  | "image"
  | "send"
  | "arrowDown"
  | "transfer"
  | "behalf"
  | "search"
  | "ai"
  | "chevronLeft"
  | "chevronRight"
  | "chevronDown"
  | "planner"
  | "bell"
  | "statusOk"
  | "statusWarn"
  | "statusOver"
  | "statusInfo";

const SHAPES: Record<IconName, ReactNode> = {
  dashboard: (
    <>
      <rect x="3.75" y="3.75" width="6.5" height="8.5" rx="1.5" />
      <rect x="13.75" y="3.75" width="6.5" height="5" rx="1.5" />
      <rect x="3.75" y="15.75" width="6.5" height="4.5" rx="1.5" />
      <rect x="13.75" y="12.25" width="6.5" height="8" rx="1.5" />
    </>
  ),
  add: <path d="M12 5v14M5 12h14" />,
  ledger: (
    <>
      <path d="M9 6.5h11M9 12h11M9 17.5h11" />
      <path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" strokeWidth={2.5} />
    </>
  ),
  // The half filled circle is the Debt flow's own glyph, so the screen and the
  // flow tile read as the same thing.
  debt: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 3.75a8.25 8.25 0 0 1 0 16.5z" fill="currentColor" stroke="none" />
    </>
  ),
  insights: (
    <>
      <path d="M3.75 16.5l5.25-5.25 3.75 3.75 7.5-7.5" />
      <path d="M15 7.5h5.25v5.25" />
    </>
  ),
  budget: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 3.75V12h8.25" />
    </>
  ),
  statements: (
    <>
      <path d="M14.25 3.75H7.5A1.5 1.5 0 0 0 6 5.25v13.5a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5V7.5z" />
      <path d="M14.25 3.75V7.5H18M9 12h6M9 15.75h6" />
    </>
  ),
  bin: (
    <path d="M4.5 6.75h15M9.75 6.75V4.5h4.5v2.25M6.75 6.75l.75 12.75a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5l.75-12.75M10.25 10.5v6M13.75 10.5v6" />
  ),
  activity: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 7.5V12l3 1.75" />
    </>
  ),
  settings: (
    <>
      <path d="M4.5 7.5h8.25M16.5 7.5h3M4.5 16.5h3M11.25 16.5h8.25" />
      <circle cx="14.625" cy="7.5" r="1.875" />
      <circle cx="9.375" cy="16.5" r="1.875" />
    </>
  ),
  more: (
    <>
      <circle cx="6" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.25" fill="currentColor" stroke="none" />
    </>
  ),
  edit: (
    <>
      <path d="M4.5 19.5l.9-3.6L15.6 5.7a1.91 1.91 0 0 1 2.7 2.7L8.1 18.6z" />
      <path d="M13.8 7.5l2.7 2.7" />
    </>
  ),
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  // An eraser on its line: clears the chat from the screen. Not a bin, since nothing is deleted.
  eraser: (
    <>
      <path d="M8.9 19.5l-4.4-4.4a1.6 1.6 0 0 1 0-2.3l8.3-8.3a1.6 1.6 0 0 1 2.3 0l4.4 4.4a1.6 1.6 0 0 1 0 2.3l-8.3 8.3z" />
      <path d="M8.6 8.7l6.7 6.7M8.9 19.5h11.1" />
    </>
  ),
  // An arrow up, as a phone's messaging apps draw Send.
  send: <path d="M12 19V5.5M6 11.5l6-6 6 6" />,
  arrowDown: <path d="M12 5v13.5M6 12.5l6 6 6-6" />,
  transfer: <path d="M4 8.25h16M16 4.25l4 4-4 4M20 15.75H4M8 11.75l-4 4 4 4" />,
  behalf: <path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  camera: (
    <>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.4-2h5.6l1.4 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  // A picture: a frame, a hill and the sun. Photos and screenshots on the chat's + menu.
  image: (
    <>
      <rect x="4" y="4.75" width="16" height="14.5" rx="1.5" />
      <path d="M4.5 17l5-5.25 3.5 3.5 2.25-2.25L19.5 17.5" />
      <circle cx="15.25" cy="9.25" r="1.5" />
    </>
  ),
  search: (
    <>
      <circle cx="10.75" cy="10.75" r="6" />
      <path d="M15.25 15.25l4.5 4.5" />
    </>
  ),
  // The assistant: a spark, the mark most apps now use for AI, drawn as one
  // outline like the rest of the set.
  ai: (
    <>
      <path d="M11 4.5c.6 3.6 1.6 5.5 3.2 6.5 1 .6 2.4 1 4.3 1.25-1.9.25-3.3.65-4.3 1.25-1.6 1-2.6 2.9-3.2 6.5-.6-3.6-1.6-5.5-3.2-6.5-1-.6-2.4-1-4.3-1.25 1.9-.25 3.3-.65 4.3-1.25C9.4 10 10.4 8.1 11 4.5z" />
      <path d="M18.5 3.5v3M17 5h3" />
    </>
  ),
  // Steps between years. Drawn, not typed: ‹ and › come out a different size in every font.
  chevronLeft: <path d="M14.5 6l-6 6 6 6" />,
  chevronRight: <path d="M9.5 6l6 6-6 6" />,
  chevronDown: <path d="M6 9.5l6 6 6-6" />,
  // The Planner: a calendar page with a tick, drawn as one outline like the rest.
  planner: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M8 3.5v4M16 3.5v4M4 10.5h16M9 15.25l2 2 4-4" />
    </>
  ),
  // What needs attention, in the top bar.
  bell: (
    <>
      <path d="M6.75 16.5v-5.25a5.25 5.25 0 0 1 10.5 0v5.25l1.5 1.5H5.25z" />
      <path d="M10.25 20.25a1.9 1.9 0 0 0 3.5 0" />
    </>
  ),
  /*
   * What a notice is about, by shape as well as colour, so the status reads
   * without colour too (§5): a tick, a triangle, a circle with a bar, and a
   * circle with an i.
   */
  statusOk: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M8.5 12.25l2.4 2.4 4.6-4.9" />
    </>
  ),
  statusWarn: (
    <>
      <path d="M10.4 4.6a1.85 1.85 0 0 1 3.2 0l6.6 11.7a1.85 1.85 0 0 1-1.6 2.75H5.4a1.85 1.85 0 0 1-1.6-2.75z" />
      <path d="M12 9.5v3.75M12 16h.01" />
    </>
  ),
  statusOver: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 7.75v5M12 16h.01" />
    </>
  ),
  statusInfo: (
    <>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="fms-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  );
}
