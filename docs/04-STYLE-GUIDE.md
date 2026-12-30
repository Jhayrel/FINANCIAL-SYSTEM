# FMS Style Guide

**Owner:** Jhayrel Garcia · **Version:** 1.1 (implemented) · **Date:** 29 Aug 2026

> **Status:** This supersedes Part 6 of `01-SYSTEM-REVIEW-AND-SPEC.md`.
> That part specified a heavy-ruled "ledger" look, 2px black rules, square
> corners, monospace money. It was built, reviewed and **rejected**.
> This document is the binding design contract. Nothing ships that contradicts it.

---

## 1. Principles

| # | Principle | What it means in practice |
|---|---|---|
| **P1** | **Calm by default** | White cards on a soft canvas. Hairline borders. One shallow shadow. The screen should feel quiet until something needs attention. |
| **P2** | **Colour means something** | Green/red/grey/amber encode *direction of money*. Never used to decorate. If you want visual interest, use space and hierarchy, not hue. |
| **P3** | **Numbers are the content** | Money is always right-aligned, tabular, 2 decimals. Columns line up. A figure is never truncated or abbreviated in a table. |
| **P4** | **Phone first** | Every screen designed at 360px before 1440px. 44px minimum touch target. Primary action within thumb reach. |
| **P5** | **Say what happened** | No "Something went wrong". No "No data". Every error names the cause and the fix. Every empty state names the next action. |

---

## 2. Foundations

### 2.1 Colour

All values are tokens in `src/styles/tokens.css`. **A hex literal may not appear anywhere else.**

#### Surfaces

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#F4F6F4` | `#0F120F` | App canvas behind everything |
| `--surface` | `#FFFFFF` | `#171B17` | Cards, tables, sheets, inputs |
| `--surface-sunk` | `#F2F4F2` | `#1F241F` | Progress tracks, inset panels, table head |
| `--surface-hover` | `#F8FAF8` | `#212721` | Row and item hover |
| `--hairline` | `#E5E8E4` | `#2A312A` | Card borders, cell borders |
| `--hairline-strong` | `#D0D6CE` | `#3A433A` | Dividers that must read as separation |

#### Ink

| Token | Light | Dark | Use | Min contrast |
|---|---|---|---|---|
| `--ink` | `#141A15` | `#E8EDE8` | Primary text, figures | 7:1 |
| `--ink-2` | `#4C554C` | `#A9B3A9` | Secondary text, labels | 7:1 |
| `--ink-3` | `#697269` | `#949E94` | Captions, placeholders, ₱ symbol | 4.5:1 |

> `--ink-2` and `--ink-3` were darkened from the values first drafted here.
> Measured, they came in at 6.84:1 and 4.46:1, both under their floor. The
> contrast test caught it; the guide records the corrected values.

#### Brand

| Token | Light | Dark | Use |
|---|---|---|---|
| `--brand-700` | `#2F6B21` | `#56A83A` | Primary button, active nav, links |
| `--brand-600` | `#3A7C27` | `#63B845` | Primary hover |
| `--brand-500` | `#55982F` | `#7DC95C` | Focus ring |
| `--brand-100` | `#DFF0D0` | `#223019` | Selected row, soft fill |
| `--brand-50` | `#F0F8EA` | `#1A2116` | Subtle wash |
| `--on-brand` | `#FFFFFF` | `#0F120F` | Text on a brand fill |

> The green is sampled from the Excel header. It stays the accent, not the background, a green header bar across every screen is what made the last build feel heavy.

#### Flow, the semantic core

Encodes **direction of money**. Nothing else may use these.

| Flow | Accent | Text | Wash | Glyph | Meaning |
|---|---|---|---|:--:|---|
| Revenue | `#1E7A3C` | `#14532D` | `#E7F5EC` | `↓` | Money in from outside. A gain. |
| Spending | `#B3261E` | `#8C1D18` | `#FCEAE9` | `↑` | Money out to outside. A loss. |
| Transfer | `#66705F` | `#434C3E` | `#EEF1EC` | `⇄` | Between your own wallets. **Grey, neither gain nor loss.** |
| Debt | `#9A5B12` | `#7A4409` | `#FBF0E2` | `◑` | Borrowed or lent. **Amber, a liability is not an expense.** |

#### Status

| Token | Light | Wash | Use |
|---|---|---|---|
| `--ok` | `#1E7A3C` | `#E7F5EC` | Within budget · Paid · Done · Settled |
| `--over` | `#B3261E` | `#FCEAE9` | Over budget · Overdue · Negative balance |
| `--warn` | `#8A5A00` | `#FDF3D8` | Due soon · Needs review · Approaching limit |
| `--info` | `#1F5F8B` | `#E8F1F8` | Neutral notice |
| `--none` | `#5E675E` | `#EFF1EE` | No budget set · Archived · Empty |

#### Contrast rules, enforced by test

`src/styles/contrast.test.ts` fails the build if any of these break:

- Every flow text on its own wash ≥ **4.5:1**, both themes
- Every status colour on its own wash ≥ **4.5:1**, both themes
- `--ink`, `--ink-2` ≥ **7:1** on surface, paper and sunk
- `--ink-3` ≥ **4.5:1** on surface, paper and sunk
- Focus ring ≥ **3:1** on surface
- `--on-brand` on `--brand-700` ≥ **4.5:1**

### 2.2 Typography

One face. Self-hosted via `@fontsource` so the PWA keeps its type offline.

| Role | Face | Why |
|---|---|---|
| Everything | **Inter** 400/500/600/700 | One face, weight and size carry the hierarchy. Clean, dense-data legible, and what the reference dashboards use. |

> **Money is set in Inter with `tabular-nums`, not monospace.** The monospace ledger look was rejected. Tabular figures give perfect column alignment without the typewriter feel.

#### Scale

| Token | Size/line | Weight | Face | Use |
|---|---|---:|---|---|
| `display-xl` | 36/40 | 700 | Inter | Hero figure, one per screen |
| `display-l` | 24/30 | 700 | Inter | Screen title |
| `display-m` | 18/24 | 600 | Inter | Card title |
| `body` | 14/20 | 400 | Inter | Default |
| `body-strong` | 14/20 | 600 | Inter | Emphasis, active nav |
| `caption` | 13/18 | 400 | Inter | Meta, help text |
| `label` | 12/16 | 500 | Inter | Field labels, table headers. **Sentence case, not uppercase.** |
| `micro` | 11/14 | 500 | Inter | Badges, chips |
| `num-xl` | 32/38 | 700 | Inter, tnum | KPI figure |
| `num-l` | 20/26 | 600 | Inter, tnum | Card figure |
| `num` | 14/20 | 500 | Inter, tnum | Table cell |

> Uppercase micro-labels are used **only** for table column headers. Everywhere else, sentence case. Uniform uppercase eyebrows were part of what made the last build feel generic.

#### Money rules

| Rule | Example |
|---|---|
| Always 2 decimals, always separators | `₱5,795.74` |
| ₱ muted (`--ink-3`), `0.15em` gap | ₱ then figure |
| Right-aligned in tables and stat blocks |, |
| `font-variant-numeric: tabular-nums` always |, |
| Negative uses a real minus `−` (U+2212) in `--over` | `−₱2,762.06` |
| Zero is `₱0.00`, never blank or `,` | `₱0.00` |
| `+` shown only where direction matters (ledger rows) | `+₱6,578.28` |
| Never abbreviate in a table (`₱52.4k` is banned) | `₱52,432.00` |
| Abbreviation allowed **only** on chart axes | `52k` |

### 2.3 Spacing & layout

4px base. Use tokens, never raw px.

| Token | px | Use |
|---|---:|---|
| `space-1` | 4 | Icon-to-text |
| `space-2` | 8 | Inside chips, tight stacks |
| `space-3` | 12 | Table cell padding, input padding |
| `space-4` | 16 | Card padding (phone), standard gap |
| `space-5` | 20 | Card padding (desktop) |
| `space-6` | 24 | Between cards |
| `space-8` | 32 | Screen padding (desktop) |
| `space-12` | 48 | Major section break |

| Breakpoint | Width | Layout |
|---|---|---|
| phone | < 640 | 1 column · bottom nav (5) · 16px padding |
| tablet | 640–1023 | 2 columns · bottom nav · 20px padding |
| desktop | ≥ 1024 | 240px sidebar + fluid · 32px padding · max 1600px |

**Spare width goes to a side panel, not to longer rows** (owner, 2026-09-15: "use all spaces"). From 1280px a list screen puts a summary beside the list: the Bin shows what it holds by kind and what restoring would change in each balance, Activity shows its counts, Budget keeps the planner beside the month. A row stretched to 1600px puts its action a hand's width from its label, so rows keep their reading width. Settings keeps its settings in one column: a two column Settings was rejected on sight (see `layout.css`, "One column, always"). From 1280px the space beside them holds a panel that reads out the open tab and changes nothing (owner, 2026-09-16: "use the side too, the right side"): what each account group holds, goals saved against their targets, what each debt owes, how many categories there are, the low balance line and who is under it, and that section's findings.

**List screens move their rows, not their heading** (owner, 2026-09-15). From 1024px the Database, Statements, the Bin and Activity are exactly one screen tall: the title, search, filters and column headings stay put and only the rows scroll. On a window 800px tall or less the rows come first: the page's top padding is 16px, the card's heading keeps its name and its button and drops the line under it, and the AI button is 48px instead of 56px (22 December 2026: a laptop window beside the browser's tools showed one entry). Tables inside cards on a scrolling page (Budget, Debt, Insights) keep their column headings pinned to the top of the page while they are in view.

**Every screen works on a phone** (owner, 2026-09-15, replacing the same day's "a phone is for adding and for the summary"). Below 1024px the bar holds Dashboard, Database, Add, Budget and the assistant, and the top bar's ⋯ opens Debt, Insights, Statements, the Bin, Activity and Settings. Nothing says "on a bigger screen": the owner found that anything crucial waiting for a desk, or a link from one screen landing on a note, broke the app on the phone. On the Database a row is tapped for what can be done with it and held to pick several (owner, 2026-09-26: there is no desk-only action left), and Budget sets the month's budget and limits and shows the year's tables, one card under another.

**A phone has its own sizes.** Below 640px the headings and spacing come down a step: hero figure 24px, card titles 16px, 12px of page and card padding, a 52px bar with a 48px Add. The small print does not: body text is 14px, captions 13px, and nothing is under 12px (owner, 2026-09-26, "make the font sized good", after record numbers had reached 10px). Fields stay 16px so iOS does not zoom.

**A phone is tighter again** (owner, 2026-09-28: "in phone all parts the ui is too large, make them suitable for phone, also the spacing in add"). Below 640px the spacing scale steps down in `tokens.css`: `space-4` is 12px, `space-5` and `space-6` are 16px, `space-8` 24px, `space-12` 32px; 4, 8 and 12 stay. A label sits on its field: a "Use Food" link beside a label keeps its 44px to hit with padding the margin gives back, so the label's line is no taller than its words, and the same holds for a small link in a line of text ("Set a limit", "Set limit"). The amount is 22px in a 48px field. Today, Yesterday and the date share one line. The Database's three filters share one row equally. An account in Settings puts its type and its actions on one line under its name. Touch targets stay 44px and fields 16px. The Add form fits from Amount to More details above Save on a 390 × 844 phone.

**The phone, as a phone** (owner, 2026-09-26: "make sure it's not a scaled down version of the pc version"). Below 640px:

| Part | Spec |
|---|---|
| A screen's own card | Is the page. `Card page` has no border, radius or shadow, runs edge to edge, and leaves out its title, which the top bar already says. Cards that are one group among several (the Dashboard's, Budget's) stay cards. |
| List rows | Tapped, not decorated. A Database row opens a sheet with its details and its actions; no Edit or Move to bin links under every row. Holding a row for half a second picks it and starts picking, a tap then adds or removes a row, and a bar pinned above the navigation says how many and what they total, with Cancel and Move to bin. |
| Sheets and bars | Actions side by side along the bottom at 48px, the main one on the right under the thumb (Edit, Restore, Record payment, Save). A confirmation that removes something keeps the dialog's stacked layout. |
| Stacked tables | Two fields to a line, label and figure in each half. The row's name heads it; its one action (Edit) sits opposite the name on the right. A long field (a note) takes a line of its own. |
| Settings lists | Laid out by how often each action is used, not by how many fields there are. Credit and loans: one line per debt (name, its form, what the figure alone does not say, the bill days) and what is owed on the right; tapping it opens its settings under it, one at a time. The common act, archiving one that is settled, is one tap on the row. Archived ones fold under "Archived (N)". Remove shows only when nothing is filed against it. Only a change to what recorded money means (the form) asks first; archive, reopen and a new account are undone the way they were done. |
| Card actions | Stay beside the title on the right ("Open Budget"), never on a line of their own at the left. |
| Filters | One row of dropdown chips (`FilterChip`), not rows of pills running off the edge (owner, 2026-09-26: "make it cleaner"). Each opens the phone's own picker; a chip set away from its default is marked in `--brand-100` with a `--brand-600` border. Under them one quiet line gives the count, and Clear filters when any is set. The Database and Activity. |
| Sideways strips | A strip wider than the screen (Settings' sections, the months, quick picks) fades at an edge while there is more to scroll that way and is sharp at its ends, driven by its own scroll position. A word cut at the edge otherwise read as a broken layout. |
| AI cards | The buttons are reversed on a phone, each an equal share of the width, so the main one (Add to ledger) is on the right and Discard on the left. |
| The bell's list | Dims the page behind it, like a sheet. |
| Touch | Every button, pill, tab and period step is 44px tall at phone width as well as on a coarse pointer; a name that opens something reaches 44px with padding the margin gives back. |
| Add | The five flows are one row, a symbol over each name, so Amount is on screen from the first frame. Save is the larger button, on the right. |
| AI tab | The whole screen is the conversation: no card, no "Ask" heading. It opens at the newest exchange (3.14e). The message box sits above the navigation: one rounded line with + and the camera at its left, the words in the middle and Send at its right, which opens to two lines or more when the words need them. Three separate round buttons left the text so narrow that its placeholder wrapped and the composer read as zoomed in (owner, 2026-09-26). The camera opens straight to a picture (`capture="environment"`) and is drawn on phones and touch tablets only. Clear the chat is a quiet eraser beside the bell. |
| Pictures | Any size can be attached. A photo is shrunk on the device until it fits its share of what one message may carry (the endpoint takes about 4.5 MB of pictures a request), first by quality and then by size, and nothing is stored. Settings' "Largest picture sent" caps what is sent, not what is picked. A text file is read only as far as it is used. |
| Bin | **Everything removed is in one place** (owner, 22 December 2026: "can you put all things removed or deleted here like sections like planner etc so all bin is here"): tabs All, Entries, Planner and Budget, each with its count, and an empty section says what comes to it and opens that screen. A row is the thing itself: its name and kind, what it was, when it was removed, the amount in one right-aligned column. All shows the newest five of each section with "Show all N" under them. A row opens its sheet; on a computer it also has a quiet Restore, lined up down the list. Picking a row or Select all puts Restore N and Unselect in one bar. **One question before anything comes back**, the same for one thing or a hundred: what comes back, each balance before and after, safe to spend, what to look at first, and what has to stay and why; Undo afterwards. Planner and Budget say at the foot of their list how many of theirs are in the bin, and open it at their section. The word on every screen is Restore. Settings' own archives stay in Settings ("dont touch the settings"). Delete forever exists only for a ledger kept on the device alone, as a dialog wanting the record number typed (27 October 2026: "Fix the bin ui more cleaner"). |
| Planner | Rows as the Bin's. Month groups are a quiet uppercase label with the count and the total, no rule under them (owner, 27 October 2026: "I dont like the line"). A pill only when the state needs one. A sheet has one button at its foot, the thing most often done next (Record payment, Put it back, Plan it again); on a phone every other action is a row in a list above it, an icon and a word, 48px, on hairlines, Remove last and red (owner, 27 October 2026: "The buttons are so ugly ang messy even in pc"). On a computer the dialog keeps them on its footer line instead: the two most used as buttons, the rest under More (a short menu opening upward; one alone is its own button), the main action on the right ("good in phone but messy in pc"). Two rows of outlined buttons of every width, labels wrapping, were tried and replaced. On a computer (1024 and up) the list is one screen tall, as Database and Activity are: its card keeps its height with no plans, one or many, and only the rows scroll (owner, 27 October 2026). |

### 2.4 Radius, borders, elevation

| Token | px | Use |
|---|---:|---|
| `radius-sm` | 6 | Chips, badges, small buttons |
| `radius-md` | 10 | Buttons, inputs, table container |
| `radius-lg` | 14 | Cards, modals, sheets |
| `radius-full` | 999 | Avatars, toggles, dot indicators |

Borders are `1px solid var(--hairline)`. Every card has one.

**Elevation: three levels, no more:**

| Token | Value | Use |
|---|---|---|
| `--shadow-card` | `0 1px 2px rgba(16,24,16,.05)` | Cards. Barely there. |
| `--shadow-raised` | `0 2px 8px rgba(16,24,16,.08)` | Dropdowns, popovers, hovered cards |
| `--shadow-overlay` | `0 12px 32px rgba(16,24,16,.16)` | Modals, bottom sheets |

> Banned: glows, coloured shadows, multiple stacked shadows, `shadow-2xl`.

### 2.5 Motion

| Interaction | Duration | Easing |
|---|---:|---|
| Hover / focus | 120ms | `ease-out` |
| Sheet / modal | 220ms | `cubic-bezier(.32,.72,0,1)` |
| Tab / accordion | 160ms | `ease-out` |
| Chart draw | 400ms | `ease-out`, once on mount |
| An answer in the chat | 200ms a part, 40ms apart, ten at most | `ease-out`, opacity only: its place is final from the first moment |
| The chat moving to a new message | 220ms | the sheet's own |

`prefers-reduced-motion: reduce` → everything 0.01ms, charts render final state immediately.

**Banned:** page transitions, parallax, animated gradients, skeleton shimmer, bouncing, auto-carousels.

**Loading outlines** (owner, 28 September 2026: "maybe boxes or data loading like social media"): the boxes a screen waits behind come in once, top to bottom, 45ms apart and 280ms each, then breathe on opacity alone (1 to 0.55 and back over 1.8s). That is the only looping motion in the app. A band of light sweeping across them is still shimmer and still banned. Under `prefers-reduced-motion: reduce` they hold still at full opacity.

### 2.6 Icons

Single set, outline, 1.5px stroke, 20px default (16px in dense tables, 24px in nav). Icons never appear alone on a control unless the control also has an `aria-label`. **No emoji in the UI.**

Implemented in `src/components/Icon.tsx` as drawn SVG. Text glyphs (◧ ☰ ⚙) are not a set: each device draws them from whichever font it has, and some phones draw ⚙ as a colour emoji.

### 2.7 Fitting any screen

Every screen holds up at 360, 768, 1024, 1280 and 1920px, with a long account name, a seven figure amount and an error message showing. Three rules do that. A screen relies on them rather than fixing its own overflow.

| # | Rule | How |
|---|---|---|
| **F1** | **A card measures itself.** Anything inside a card that changes shape (a table stacking into rows, a toolbar wrapping, a form moving its labels above its fields) asks the card how wide it is, not the window. | `.fms-section`, `.fms-card` and `.fms-dt` are size containers, and the Add form is the `entry` container. Inside them, use `@container`, not `@media`. |
| **F2** | **Text wraps, figures never do.** A figure with no room moves to a line of its own or shrinks to fit. It is never cut, never abbreviated and never split across two lines. | `.fms-qrow`, `.fms-balrow` and `.fms-dbrow-main` put the figure under its label when they must. `Money` at `xl` and `l` shrinks to fit its box. Table money columns hold ₱999,999.99 with their padding. |
| **F3** | **Every child that holds text can shrink.** A long word never forces its row wider than the screen. | `min-width: 0` on flex and grid children, `minmax(0, 1fr)` tracks, and `min(100%, 240px)` style minimums in every `auto-fit` grid. |

A data table leaves out the columns it cannot fit (`hideBelow` on the column) and shows what they said inside the cell beside them. It never scrolls sideways.

On a touch screen every field is 16px, so iOS does not zoom the page, and the phone navigation steps aside while a field has focus.

---

## 3. Components

### 3.1 Buttons

| Variant | Fill | Border | Text | Use |
|---|---|---|---|---|
| **Primary** | `--brand-700` | none | `--on-brand` | The one main action per view |
| **Secondary** | `--surface` | `--hairline` | `--ink` | Everything else |
| **Ghost** | transparent | none | `--ink-2` | Tertiary, toolbar, row actions |
| **Danger** | `--surface` | `--over` | `--over` | Delete, permanent actions |

| Size | Height | Padding | Text | Use |
|---|---:|---|---|---|
| `sm` | 32 | 0 12px | 13/500 | Table row actions, toolbars |
| `md` | 40 | 0 16px | 14/600 | Default |
| `lg` | 48 | 0 20px | 15/600 | Primary form submit, phone |

**States:** hover → `--brand-600` (primary) or `--surface-hover` (others) · active → 1px translate down, no scale · focus-visible → 2px `--focus-ring`, 2px offset · disabled → 40% opacity, no pointer events · loading → spinner replaces label, width held.

**Rules**
- One primary per screen region. Two primaries side by side is a bug.
- Destructive actions are never primary-filled. Danger variant + confirmation.
- Order: primary rightmost on desktop. On a phone, a sheet or a bar puts its buttons side by side with the main one on the right under the thumb; a dialog confirming something destructive stacks them full width with the confirmation on top.
- Label is a verb: `Save transaction`, not `Submit`, `OK`, or `Yes`.
- Minimum 44px touch target on phone even at `sm` (pad the hit area, not the visual).

### 3.2 Inputs & forms

**Field anatomy** (top to bottom): label → optional help text → control → error or hint.

| Part | Spec |
|---|---|
| Label | `label` token, `--ink-2`, sentence case, always visible (no placeholder-only labels) |
| Control | 44px tall, `--surface`, 1px `--hairline`, `radius-md`, 12px padding |
| Placeholder | `--ink-3`, shows format not a repeat of the label, `0.00` not `Amount` |
| Help text | `caption`, `--ink-3`, below the control |
| Error | `caption`, `--over`, replaces help text, plus 1px `--over` border |
| Required | `*` after the label in `--over`; optional fields say `(optional)` instead |

**States:** default · hover (`--hairline-strong`) · focus (2px `--focus-ring`, offset 0, border transparent) · filled · error · disabled (`--surface-sunk`, `--ink-3`) · read-only (no border, `--ink`).

**Amount input: special**
- `inputmode="decimal"`, `autocomplete="off"`
- ₱ prefix inside the field, `--ink-3`, non-selectable
- Right-aligned, `num` token, tabular
- Accepts `1,234.56` / `1234.56` / `₱1234`; rejects letters silently (no keystroke rejection flash)
- Parsed to integer centavos on blur, reformatted to 2dp
- Never a spinner / stepper

**Select**: native on phone, custom listbox on desktop. Max 8 visible options then scroll. Type-ahead. Selected row uses `--brand-100`.

**Date**: native `date` input. Default today. Never a hand-rolled calendar on phone.

**Checkbox / radio**: 20px, `radius-sm` (checkbox) / `radius-full` (radio), `--brand-700` when checked. Label is clickable.

**Switch**: 44×24, `radius-full`. Only for settings that apply immediately. Anything needing Save uses a checkbox.

**Search**: leading search icon, clear button when non-empty, 200ms debounce, `Esc` clears.

**Form layout**
- One column. Two columns only on desktop for genuinely paired fields (from/to wallet).
- Group related fields with a 24px gap and a `display-m` subheading.
- Submit bar sticks to the bottom on phone, sits bottom-right on desktop.
- Validate on blur, not on keystroke. Re-validate on change once a field has errored.
- Never disable the submit button to indicate invalid, submit, then show errors and focus the first one.

**What every field refuses, and says so** (2026-09-16 field check):

- **A money field takes no minus sign**, except an account's actual balance when reconciling it, which can be below zero. A minus typed anywhere else stays in the box with "This takes an amount above zero. Leave out the minus sign." under it and is never saved: a budget, a limit, a credit limit and a goal target all took "-500" before.
- **Free text has a length**: a description 160 characters, notes 500. A pasted page is not a description, and it broke every list the row appears in.
- **A goal's deadline is after today**, when a goal is added and when its deadline moves. A deadline in the past made a goal that was over as it was made.
- **One account, one row.** Adding, renaming and reactivating all refuse a name another account has, whatever its capitals. An account already listed twice says so on the row, and the later row offers "Remove copy", which takes only the list entry away: a balance belongs to the name, so the ledger does not change. Before this, the two rows each showed the whole balance, a rename changed both, and neither could be deactivated.

### 3.3 Entry page (Add / Edit)

The most-used screen. Pattern:

1. **Flow picker**, four equal tiles (Revenue / Spending / Transfer / Debt), each in its flow colour, glyph above label. Selected tile gets a 2px flow-coloured border and its wash. This choice drives which fields render.
2. **Only the fields that flow needs.** Never a single form with disabled fields.
3. **Live running balance** under the wallet field: `Maya ₱5,795.74 → ₱4,695.74`, updating as the amount is typed. Turns `--over` if it goes negative.
4. **Autofill ghost text**, `--ink-3` inline suggestion; tap or `Tab` accepts. A value the form filled itself reads in `--ink-2` until it is edited. **A description is never filled in for you**: the idea from history or the model is the empty field's placeholder, and Tab or a "Use …" link beside the label takes it. It saved Item "Food" with the description "food" when it was typed in, and an idea for one item never follows the form to another. A suggested category or item is a "Use Food" link beside the label, never a placeholder that looks chosen. **What the Status box shows is what is saved**: an empty status showed "Paid" in grey and saved nothing. No bar or border beside it: a green bar beside Description was taken for an error. No hint lines repeating where a guess came from ("Filed this way 12 times", "Last time: …", "Usually ₱15.00"); a hint appears only when it offers something not already in the field.
5. **Inline warnings**, never blocking: negative balance, savings withdrawal, borrowing-looks-like-revenue, repay exceeds outstanding.
6. **Save** → toast `Saved. Record #0442.` with **Undo** for 6s.
7. **On a phone the form is the page** (below 640px): no card around it, labels above the fields whenever the form is under 520px wide, and the Save bar runs edge to edge above the navigation. Values nothing types into (record number, total) keep their label on the same line.
8. **Latest entries where the chat would be.** With AI off, a desktop shows the eight newest rows beside the form (under the balances below 1600px, a third column above it), so a new entry is checked against the last ones before it is saved.
9. **The form says what an entry does before it is saved.** Beside it on a desktop, under it on a phone:
   - **What it does to the month's budget**: the track it counts toward, what is left before and after, the kind of spending so far, and its limit if it has one. When the month has no budget, a link to Budget. When the month is closed, a note saying the entry still counts against the budget as it was planned (docs/08, rule Y4).
   - **Everything due within a week or late**, above the flow tiles: bills from the same list as the Budget screen, and debt payments from the same dates as the Debt screen. Late first, as many as fit on one line (each at least 180px), with "Show all N" only when more are hidden, so ten due bills never push the form off the screen and a wide form never shows three beside empty room. A tap fills the form, and asks first when that would replace something typed. Hidden while a saved row is being corrected.
   - **What it does to a debt**: the debt's balance before and after the entry.
   - **A likely duplicate**, with a link to that row in the Database. A bill already paid that month is named with its date.
   - **Latest entries** open for editing on a tap.
   - **After a save, the toast links to the row.** When the form was opened from a bill on Budget, Insights or the Dashboard, or from a debt, saving goes back there.
10. **Checks that stop a quiet mistake.** Warnings wait until an amount is typed. None blocks a save except where noted:
    - A debt offers only the effects its direction takes: draw, repay, interest or write-off for money you owe; lend, collect or write-off for money owed to you. The wrong one is refused.
    - An archived debt takes no new rows.
    - A spending row named after a debt offers "Book it as a repayment".
    - An amount five times the largest of its kind asks once before saving.
    - A date days ahead or over a year back is questioned.
    - A fee larger than its amount is questioned.
    - One press saves once.
    - **Every check is said once, in one "Before you save" list** under the fields, each with its action beside it as a link ("Book it as a repayment", "Open #0412"). Not a stack of boxes: three boxes for one repayment pushed the fields apart. Only errors after a save attempt keep their own red box.
11. **One path down the form, in the order a person answers it** (owner, 2026-09-16: "use human psychology, it is hard to navigate"): the amount first and largest (26px, 22px on a phone), then what it was for (category and item, sharing a line on a form 760px wide or more), the description, the wallet, the date, and "More details" folded shut with a summary of what is in it (status, a spending fee, notes). A transfer's fee sits beside its amount, because transfers carry fees. **Labels sit on top of their fields** at every width: a label column beside the controls sent the eye left and right on every line. Total shows only when there is a fee in it.
12. **A wallet is one field that shows its balance** (owner, 2026-09-16, replacing a box per wallet: "what if I have 10+ banks, this area will be congested"). The closed field reads "Cash ₱19,497.00". Its list shows every wallet once with its balance on the right (below zero in `--over`), the usual one tagged "Usual", Wallets (spending and reserve) and Savings under their own headings, and a search box once there are more than eight. While nothing is chosen, "Use Cash" beside the label picks the usual one in one tap. A transfer's destination leaves out the wallet the money leaves. A debt is the same kind of field, showing what each owes, and is picked by itself when there is only one. Its effect is a slim row of choices ("Borrow more", "Pay it down", "Interest or fee", "Forgiven"), and only the one wallet that effect moves money through appears, after it is picked. **The date is Today, Yesterday, or the date field.** The form header says where a save goes: "Connected to the database", "Saving 2 changes", "Offline: 1 change kept here", or "Saving on this device only" when not signed in.
13. **The form says which entry it is**, at the top: "New entry" with the number it saves as, or "Correcting #0412" with the row as it was saved and "Stop correcting". A correction lists every change above Save ("Amount ₱500.00 → ₱550.00"), the button counts them ("Save 2 changes"), and saving goes back to the screen the correction was opened from, with a message naming what changed and Undo. A new entry's button names its amount ("Save ₱999.00").
13a. **On a computer the form is one screen** (owner, 22 December 2026: "the add section that should not be scrollable like its only in 1 screen so all transactions will be done fast no scrolling"). From 1024px the row is as tall as the window, fields stand in pairs, a choice stands beside the field it goes with, and Save is always at the foot. Nothing the form has to say may push a field out of sight: what a field needs explained is a few words on its label's line, and the checks and what an edit changes are in the panel beside it. That panel lists **After this entry** (each wallet, debt, budget and limit it changes, now and after) above the balances, which step aside for it on a window 960px tall or less. Bills due are one row of chips with "Show all N" opening them in a dialog, so thirty of them take the room of three. A phone is unchanged: the page scrolls and Save stays above the navigation.

13b. **The one screen keeps the form's own look** (owner, 22 December 2026, of a release that had spread the rows down the card and made small links of the buttons: "bring back the old design I want that more. just make it more adaptive and clean", "i really want the buttons etc and the other just make it adaptable and fit"). Rows stand their usual distance apart and what is left of the height stays under the last one. Today, Yesterday, One day and Date range are buttons, and More details is a bar across the form, not something that looks like a menu. Only a window under 880px tall lets those share a line with another field (`formLines`, `.fms-field--close`), and there the day keeps the wider part: a date is never cut, so a form under 470px wide says "Range" for "Date range".
14. **A correction left half done is not restored as a new entry**, and leaving Add for another screen ends a correction.
15. **Money sent for a debt or for someone carries its fee** (owner, 2026-09-27: "what if thats transaction fee and I paid it my self"). A debt payment, money lent or advanced, and someone's money passed on (Released) have a Fee beside the amount: paid from the owner's own money, it leaves the wallet with the payment and counts as their transfer fee, never as interest and never against what is owed or held. If the fee came out of the other person's money, it goes in the amount instead, and the field says so. "Interest included" shows on a debt payment only, never on On behalf, whether or not the person is picked yet. One transfer that is part someone else's money and part the owner's (₱30,000 of which ₱25,000 was an aunt's) is two entries, with the fee on one of them; the assistant is taught to split it that way and a typed sentence saying so goes to the model rather than to a single card.

### 3.4 Tables

Desktop is a real table. Phone is a stacked list of rows, never a horizontally scrolling table.

**Anatomy**

| Part | Spec |
|---|---|
| Container | `--surface`, 1px `--hairline`, `radius-lg`, `overflow: hidden` |
| Header | `--surface-sunk`, `micro` uppercase, `--ink-2`, 40px tall, sticky on scroll |
| Cell | 12px vertical padding, 16px horizontal, `body`. The first and last column stand on the card's own padding, so a column starts under the card's heading |
| Divider | 1px `--hairline` between rows. **No zebra striping.** |
| Hover | `--surface-hover` (desktop only) |
| Selected | `--brand-100` fill, checkbox checked |
| Flagged | `--warn-bg` fill and its reason in words. Nothing at its side (3.7) |

**Alignment:** text left · numbers right · dates left · badges left · actions right. Header alignment always matches its column.

**Sort**: click header, chevron in `--ink-3`, active column header in `--ink`. One sort at a time.

**Row actions**: ghost icon buttons, revealed on hover on desktop. On a phone the row itself is the button: a tap opens its sheet, a hold picks it. Overflow into a `⋯` menu past two actions.

**Pagination**: `Showing 1–50 of 440` on the left, page controls right. Or `Show 100 more` for append-style lists. Virtualise past 200 rows.

**Density**: default 44px rows. A compact 36px mode is allowed on desktop only, remembered per table.

### 3.5 Cards & KPI tiles

**Card:** `--surface`, 1px `--hairline`, `radius-lg`, `--shadow-card`, 20px padding (16px phone). Header row = `display-m` title, optional right-side action or filter.

**KPI tile:**
```
Net worth                          ← label,  --ink-2
₱4,877.97                          ← num-xl, --ink
Wallets ₱6,112.45 · Debt −₱2,762.06 ← caption, components in flow colours
```
- Optional delta chip: `▲ 3.5%` in `--ok` / `▼ 2.1%` in `--over`, `micro` on the matching wash.
- Optional 40px sparkline bottom-right.
- **Net worth always shows its components.** Never a bare total.

**Boxes sit in rows and share their edges.** Wherever cards stand side by side, each fills its grid cell, so neighbours share a top and a bottom edge; a row is as tall as its tallest card. Screens use the whole width, with no maximum. A list inside a card goes in whole rows (six figures in threes or twos, never five and one). A table that would stack into a list at half width gets the full width instead. Zoomed out, a page reads as a set of aligned rectangles, never a tall column beside a short one.

**The Dashboard answers "how much can I spend today" first.** Its main column is:

1. **The month.** What is safe to spend today, how the budget stands, and only the sentences that need doing something about.
2. **Still to pay.** Each item has a button to record it.
3. **Where it went.** Spending by kind, against last month.

Beside it stand your money (net worth, then each account, with Low and Below zero said), the worst three findings, and the debts, then the charts.

**Columns end on one line** (owner, 22 December 2026, of the empty foot under Needs attention: "the needs attention fix the gap. i dont like gaps make eveyhting adaptive"). One column on a phone, two from 744px of page, three from a 1600px window. Cards in a column follow one another, so none is stretched to match its neighbour, and `components/evenColumns.ts` settles what is left at the foot: a list shows more of its rows, a chart is drawn taller, and rows stand up to 18px further apart. A row that must be seen whatever the room is marked `data-keep`. Insights uses the same under its frame, and Budget from 1280px: "Where it went" shows five kinds at least, and more while the month's cards beside it are taller. A chart covers at least six months, so January is never one dot. "Safe to spend" is laid out as a sum: in your wallets, less the bills and subscriptions still to pay (and debt payments due), less what falls due in next month's first days when the month has fewer than 30 days left ("Due 1 to 27 December"), under a 2px ink rule "Safe to spend until November ends" (or "until December 27"), then "Per day from tomorrow". The money has to last 30 days from today, today included, or to the month's end when that is later. Whatever falls due inside those days is held back: bills, debt payments, plans counted in safe to spend, and allocations. Money still to come counts only once it is in the wallets (owner, 2 December 2026: "what if you still dont have income ... Fix the logic"). Above it, large, "Safe to spend today": an even share of what is safe plus what today already spent, over those days, less what today already spent, rounded down. Under the figure, one caption for today's share and at most one short line for what carried over from yesterday; nothing else stands between the figure and the sum, so the two halves of the card stay level (owner, 26 October 2026: "this ui is now too messy"). In the month's last seven days one short line under both halves says what next month starts at ("From 1 November: PHP 0.00 a day until money comes in", or "after its bills"), and nothing more: the chat explains it (owner, 26 October 2026: "too long"). The warning that the budget promises more than the money shows only when the gap is more than a day's share. The spending budget no longer lowers it: the owner, 6 October 2026, "5000 money then 1700 alloted for subscription and bills then I have 3,300 safe to spend ... make it accurate based on real things". When the budget is the tighter of the two it is said beside it, as the plan (`domain/monthPlan.ts`). Insights reads the same brief for any month, so the two screens cannot disagree.

**Redesigned 21 December 2026, at the owner's word** ("re design the dashboard ... cleaner and organize ... from tommorow, a day ... it so confusing"). This replaces how the card above is laid out; the sums and rules in it stand. The first card is **Safe to spend** and answers one thing: "You can spend today", large, with "Then ₱X a day until (day)" under it, the ✓ line when everything due by that day is covered, and Bills only as one short line, never a second large figure. Beside it on a wide card, under it on a phone, four rows of label and figure only, named plainly: **Free until (day)**, **Free in (month) only** (only when early next month holds something), **In your wallets**, **You can save** (`safeSummary.ts`). "From tomorrow, a day" is no figure of its own. The longer sentences (what Bills only leaves out, what carried over from yesterday) live in "How it is worked out". Spending has its own card, **Spending in (month)**, beside Your money. Insights and Budget show the same rows with one line under each saying what it is, and Budget adds what the spending budget allows a day beside them. The assistant is given the same names (`safeSummaryWords`).

**The Debt screen judges its dates.** Each debt card shows:

- the next payment and whether it has passed
- how much is due
- the last payment
- the last 30 days of borrowing against payments

A due day, limit or term is set under Details. "Record payment" opens the Add form filled in. The history covers every year.

**A credit line's limit** (owner, 2026-09-27: "only in certain bank", and "it grows over time"). Only a credit line owed to a lender takes one; a personal loan, a business loan and On behalf never do. Details holds the limit, the day it changed and **What counts as used** ("Only what you borrowed", the default since 2026-12-30, or "Interest and fees too"), and lists each step with Remove. **Edit limit** on the card opens the same two choices in place, each with what it leaves to borrow, so the owner picks the one that matches the lender's app. The two figures are never one lump: under Owed now stand "Borrowed, not paid back" and "Interest and fees", and under Left to borrow stand "Used" and "Limit", each a row of name left and money right with a hairline between. Raising it adds a step, so earlier borrowing is judged by the limit it had. The card shows **Left to borrow** beside what is owed, with a bar in the debt colour (a limit used is not a gain, so never green), a "Limit reached" or "Past the limit" pill beside the due pill, and one warning line that names the limit and the next payment together. The summary strip adds Left to borrow and Next payment, and shows Owed to you and Net only when something is owed to you. The history gains a Left to borrow column and a shaded Limit row wherever the lender changed it.

**The history on a phone** is a list, not a stacked table: what it was and the amount on the first line; the date and wallet with what was owed after on the second; the fees or interest inside it with what was left to borrow on the third; the note on its own line, two lines at most. The row is tapped to correct it. It swaps in when the card is under 720px wide (`@container`).

### 3.6 Badges, chips, tags

| Type | Shape | Use |
|---|---|---|
| Flow badge | `radius-full`, wash bg, flow text, 6px dot in flow accent + label | Transaction type |
| Status pill | `radius-full`, status wash, status text | Paid, Over budget, Settled |
| Count chip | `radius-full`, `--surface-sunk`, `--ink-2` | `440 records`, filter counts |
| Filter pill | `radius-full`, unselected `--surface`+hairline, selected `--brand-700`+`--on-brand` | Segmented filters |

All badges: `micro`, 22px tall, 8px horizontal padding, never interactive unless clearly a filter.

### 3.7 Warnings, alerts, toasts, dialogs

**Inline alert** (inside a form or card): `--surface-sunk` panel, 1px `--hairline`, `radius-md`, 12px padding, an 18px status icon in the status colour, the title in `body-strong` ink, one or two lines of `caption` in `--ink-2`, actions at the end of the line. **The icon is the only coloured thing**, and its shape says the status too (tick, triangle, bar, i), so it reads without colour. No wash, no coloured border, no coloured rule, no status word in front of the title: each of those was built and rejected (20 and 26 September 2026: "looked generated", "a shape cut out and fitted in"). **No line down the side of anything**: not a notice, a note, a row, a banner or what is picked (owner, 22 December 2026: "This is not align to the branding and this is look ai generated. The dark lin in the side"). What is picked is filled, and what needs a look has its icon and its words. `styles/look.test.ts` holds it. The status word is kept for screen readers only.

**Page banner**: none. Nothing that announces itself sits in the page flow, because a notice arriving there moves everything under it (26 September 2026, the owner's "pop up"). What used to be a banner is a notice.

**Notifications**: every finding lives behind a bell at the top right of every screen, not as a stack of boxes on the Dashboard.

- **Count on the bell:** findings not yet looked at, in the colour of the worst of them. It clears once the list is opened.
- **The list:** drops down under the bell, worst first, under "New" and "Earlier" once it has both. Each finding is a title, its first sentence whole (never cut with dots), and where tapping it goes: its rows in the Database, or the screen that deals with it. **More** opens the rest of its words in place.
- **Clear:** takes one away, or all of them, with Undo. A cleared finding stays away on every device, and comes back only if it gets worse, its money grows by a quarter, or a new month starts it again. One that has to be acted on (late, due within days, a wallet below zero) has no Clear.
- **On a phone:** the list spans the screen under the bar, over a dimmed page. A press beside it only closes it.
- **Where "seen" is kept:** in the browser only. What was cleared is in Settings (`bell.cleared`), so it is synced.
- **The assistant's paragraph:** sits under the list while AI is on.

**Notices** (toasts, a newer version, a change that did not save, the connection): one stack, fixed **under the top bar at the right** on a desktop and across the width under the bar on a phone. The bottom is where the work is: the Save bar, the chat's composer, the AI button and the phone's tab bar, and a notice at the bottom covered one of them whichever corner it took. The top right is beside the bell, where the owner asked notifications to live. A notice is the inline alert's parts on a card: `--surface`, 1px `--hairline`, `radius-md`, `--shadow-overlay`, a close button (44px to hit) in the corner. A one-line toast keeps its button on the same line. Toasts go after 6s, and the clock stops while the notice is pointed at or focused. Carries at most two actions. Never more than three toasts at once, newest at the bottom; a phone shows the newest alone, and none over an open pop-up, where two of them covered the pop-up's title. Every notice can be closed, a saving problem included; closing takes it out of the corner and it stays listed at the top of the bell's list until it is put right. While the bell's list is open the stack is hidden, so the two never overlap (the notice sat over the list's first line, owner, 2026-09-26). A saving problem names what was refused (an entry, a setting, a budget, a read, the activity trail) and says whether the entries are affected; "A change did not save" with no subject is not allowed.

**Confirm dialog**: for anything irreversible. Title states the action (`Delete record #0442?`), body states the consequence and where it goes (`It moves to the bin and can be restored.`), buttons `Cancel` (secondary) and the verb (`Delete`, danger). **Permanent deletion requires typing the record number to confirm.**

**A dialog answers the press at once.** It comes in over 120ms and goes out over
140ms, fade only, and starts to go before the work it asked for runs, so a press
is never met with a frozen screen. With reduced motion it simply goes. The
question uses the word on the button that opened it: "Skip it" asks "Skip this
card?", never "Discard".

**Asked when unsure** (`.fms-askq`): one bordered box above the message box, for
an account nobody said and the guess cannot cover. One question for all the
cards it is about, the accounts as buttons with what each holds at the right,
the guess last, and Skip at the top right. Never shown while another question
waits.

**Severity rules**

| Severity | Colour | When |
|---|---|---|
| Error | `--over` | Blocks the action, or money is wrong |
| Warning | `--warn` | Proceed-able but you should look |
| Info | `--info` | Neutral context |
| Success | `--ok` | Confirmation only, always transient |

**Copy rules**

| Bad | Good |
|---|---|
| Something went wrong | Couldn't save, you're offline. This will sync when you reconnect. |
| Invalid input | Amount must be more than ₱0.00. |
| Error 403 | Sign in again to continue. |
| Are you sure? | Delete record #0442? It moves to the bin and can be restored. |

### 3.8 Navigation

**Desktop sidebar**: 240px, `--surface`, 1px right hairline. Items 40px, `radius-md`, icon + label. Active: `--brand-100` fill, `--brand-700` text, `body-strong`. Hover: `--surface-hover`. Every item is evenly spaced: a gap set the record screens apart and read as a mistake (owner, 27 October 2026: "why the spacing is off?"). Under the menu the balances show Spending open and the other groups folded, each with its total, and a group that is all zero is not shown; a fold the owner opens stays open on that device. On a window under 820px tall the items are 36px (owner, 27 October 2026: "the side panel is now overcrowded").

**Phone bottom nav**: 5 items max, 56px + safe area, `--surface`, 1px top hairline. Icon 24px + `micro` label. Active in `--brand-700`. The centre slot is a raised circular **＋** in `--ink` with the plus in `--surface` (`--ink-2` on hover and while Add is open), 56px, `--shadow-raised`, the most-used action gets the best position. It is not green: the owner found the green Add ugly on 25 October 2026, and green stays the mark of the screen you are on. The bar always holds five, so Add always has a centre: with AI switched off, Insights takes the AI tab's slot (Dashboard, Database, Add, Budget, Insights).

**Phone "More" sheet**: the top bar's ⋯ button opens a sheet listing every screen the bar has no room for, 48px rows, icon + label, the Bin with its count. **Every screen works on a phone**, and nothing says "on a bigger screen": Budget's planner, limits and year tables, the Dashboard's year charts, Statements and Activity included. A link from one screen to another (Open Insights, a statement from Debt, a notification into Activity) always lands somewhere usable. Picking several Database rows at once is done by holding a row (2026-09-26).

**Moving to the bin says Undo, and so does restoring**: the toast after removing anything (an entry, a plan, an allocation, a limit, a month's budget) carries Undo, which brings it back, for the tap meant for the row beside it. The toast after a restore carries Undo too, which puts the same things back in the bin.

**Tabs**: underline style, 2px `--brand-700` on the active tab, `--ink-2` inactive. For switching views of the same data.

**Segmented control**: pill group, used for filters (`All · Revenue · Spending · Transfer · Debt · Flagged`), not for navigation.

**Breadcrumb**: desktop only, `caption`, `--ink-3`, `/` separators.

### 3.9 Charts

Charts explain, they don't decorate. Every chart answers one question stated in its title.

**Shared rules**

| Rule | Spec |
|---|---|
| Container | Inside a card. Title `display-m`, optional period filter top-right. |
| Height | 200px phone, 260px desktop. Sparklines 40px. |
| Grid | Horizontal lines only, 1px `--hairline`. **No vertical gridlines.** |
| Axes | Labels in `caption` `--ink-3`. Y-axis abbreviated (`52k`). X-axis skips labels rather than rotating. |
| Axis lines | None, the gridline at zero is the baseline. |
| Tooltip | `--surface`, `--shadow-raised`, `radius-md`, 12px padding. Series name, exact **unabbreviated** money, date. Beside the point being read on desktop, tap-to-pin on phone. See "Pointing at a chart" below. |
| Legend | Below the chart, left-aligned, `caption`, 8px dot. Omitted for single-series. |
| Animation | 400ms on mount only. Never on data update, never looping. |
| Empty | `No data for this period.` centred in `--ink-3`, axes still drawn. |
| Accessibility | Every chart has a visually-hidden data table and an `aria-label` summary. Never colour alone, bars carry labels, lines carry direct end-labels. |

**A chart inside a message** (the assistant's cards) reads its figures in a
fixed line under the drawing rather than in a floating tooltip. This departs
from the Tooltip row above deliberately, for two reasons a full screen chart
does not have. A message card is as narrow as 280px, so a tooltip following
the cursor covers the thing it is describing. And a readout that appears only
while pointing changes the height of a message that has more messages under
it, which on a phone moves what you just tapped out from under your thumb. The
line is always present, and says how to use it while nothing is picked.

Pointing itself behaves as that row says: hover reads, tap pins, and tapping
the pinned part again lets it go. Every part is a real control (a bar, a
slice, a legend row, the band above a month), so the figures are reachable by
keyboard and named to a screen reader instead of being hover only. A series of
one month is drawn in the middle with no line through it: a single point has
no slope to show, and one drawn against the left edge reads as a fault.

**Pointing at a chart on a screen** (owner, 2026-09-27: "make the dashboard
interactable the charts"). Every line, area and bar chart reads out the point
under the pointer: a 1px `--ink-3` crosshair and a ringed dot on each line, or
a `--surface-sunk` band behind a month's bars, and a small card beside it with
the full name of the point ("March 2026", not "Mar"), each series' exact
figure and a line of what follows from them ("Kept ₱7,751.00", "₱1,652.00 over
the pace"). The card sits on the side of the crosshair with more room, inside
the chart's own box, so it never covers the point and never moves the page.

| Input | Reads | Opens |
|---|---|---|
| Mouse | Hover | Click, at once, where the chart opens anything (a month opens in Insights; a point on the Insights chart narrows the screen to it) |
| Touch | Tap pins the card, a second tap on the same point lets it go | The card's own button ("Open May in Insights"), so a first tap is always a reading and never a jump |
| Keyboard | The chart is one tab stop; arrows move, Home and End jump | Enter; Escape lets go |

A legend with two or more series switches each one off and on, so income can
be hidden to read a month of daily spending at its own scale; one always stays
on. A series that has not happened yet stops at today rather than dropping to
zero. A reference line (a budget pace) is dashed, 1.5px, with no fill under it.
Ranking bars that open something are whole-row buttons with a hover wash and
the picked row filled (3.7: no line at its side); each shows its share of the
whole.

**Types and when to use them**

| Chart | Use for | Colour |
|---|---|---|
| **Line** | Balance or net worth over time | `--brand-700`, 2px, no point markers except the last |
| **Area** | Cash in vs cash out over time | Two lines, 12% opacity fill, revenue + spending flow colours |
| **Bar (vertical)** | Monthly comparison, budget vs actual | Budget `--hairline`, actual `--brand-700`, `--over` when over budget |
| **Bar (horizontal)** | Category ranking, top spending | `--cat-1…17` in rank order, labels inside if they fit, otherwise outside |
| **Donut** | Composition of one total, max 6 slices + Other | `--cat-*`, 60% inner radius, total in the centre |
| **Treemap** | Full spending breakdown | `--cat-*` by rank |
| **Sparkline** | Trend inside a KPI tile | `--brand-700` 1.5px, no axes, no grid, last point dotted |
| **Progress bar** | Budget usage | 8px, `radius-full`, track `--surface-sunk`, fill `--ok` → `--over` past 100%, 1px `--ink-3` tick at today's pro-rata pace. On a surface that is sunk itself the track would vanish, so that surface sets `--bar-track` (the total line of the Budget table). A percentage beside a bar says 100% only when all of it is used: 99% while a peso is left, 101% from the first peso over (`usedPercent`). |

**Category colours** are assigned by **annual rank**, fixed, so a category keeps its colour across every chart and render. Greens for ordinary life, ambers for discretionary, greys for leakage, `Unknown` is deliberately dull because it represents a gap.

**Banned:** 3D, pie charts with more than 6 slices, dual Y-axes, rainbow palettes, gradient fills beyond the single flat opacity above, chart junk (drop shadows on bars, textures).

**Insights calendar**, first on the screen, beside what was picked:

| Part | Spec |
|---|---|
| Period | One bar above everything, on one line where there is room and two where there is not (owner, 2026-09-27: "I can't even use range properly if I want to see data of the year"). **Month**: the year steps and the month strip, any month of any year the ledger or a budget reaches. **Year**: a strip of those years. **Range**: From and To dates, and Last 7 days, Last 30 days, Last 3, 6 and 12 months, This year so far, All of last year, Next 30 days. Switching between them keeps what is being looked at, and going back goes back to it: December, then Year, then Month is December again, never January (owner, 23 December 2026: "it will go janury when I switch"; `switchPeriod`). On a phone the year stands beside Month, Year and Range on one line. Every part of the screen reads the period, or the pick inside it when there is one (`domain/insightWindow.ts`). |
| Year and range | The calendar's place is taken by a chart of what went out and came in, by day up to two months, by week up to half a year, by month beyond, with the busiest, quietest and average point under it. Selecting a point narrows everything to it and leaves a pale band on it, with Open and Unselect beside its name, and a whole month picked this way can be opened on the calendar. Under the frame: budget against spending month by month (a month opens on the calendar) and the bills paid, by name. |
| Picking | "One day" or "A range". In a range the first tap sets one end and the second the other, in either order; Shift-click extends on a desktop. Quick picks, in this order: Month so far (Whole month for a past one), which is where the screen starts and is always there to go back to, then Today, This week, Last 7 days, Next 7 days. **What is picked can be let go** (owner, 23 December 2026: "I cannot un sellect when i started touching the calendar"): press it again, press Unselect, or Escape, and the whole period is back. |
| Frame | **One height that never changes** (owner, 2026-09-16: "set a maximum container so no adjusting"): 560 to 680px by the window's height for the calendar and its panel side by side, the panel 480px stacked under the calendar where the page is too narrow for two. A month has the weeks it has, four to six, and they fill the frame. The panel's tabs and figures fold by its own width, so a window beside another one reads as well as a whole screen. What a pick holds scrolls inside the panel; nothing on the page moves when a day is tapped. |
| Days | Five heat steps of spending red (14%, 26%, 38%, 50% over the sunk surface), a 6px green dot when money came in, today's number in a filled brand circle. Only a real pick is tinted, with its two ends outlined; the month shown by default is not marked. Days ahead are plain with a hairline and can be picked. The amount in each day hides when the card is under 460px wide. Arrow keys move a day, or a week up and down. |
| What was picked | Its own panel. Three figures: went out, came in, and either expected ahead, the month to that day, what was kept over several days (with the heaviest day under it), or the heaviest day. Then four tabs, each disabled when it has nothing: **Where it went** (every kind with its share and its change against the period before: the month before, the same days of the month before for a month so far, the same part of last year for a year so far, otherwise the same number of days before; the total equals "went out"), **Came from** (income by source, starting balances left out), **Entries** (grouped by day with each day's spending, every row with Edit), **Still ahead** (bills monthly, debt payments from the Debt screen's dates, usual spending marked "about", Pay now on a bill, and what those days allow at today's safe amount, or that nothing is safe when the budget is spent). Selecting a kind or a source opens Entries on its rows alone, with the way back to all of them above. A range can cross months and years. |
| Month cards | Under the frame for a month: the month in brief, **Spending through the month** (what went out added up day by day, against a dashed straight line to the month's budget; a day opens on the calendar), what is safe to spend or how the month ended, the bills, and how the money is doing. |

**The assistant knows the screen it was opened from.** Every screen reports a few plain lines of what it shows (the month and its figures on Dashboard, the picked range on Insights, the half-typed entry on Add, the search on Database). "What do you think" is answered about that, not about the whole ledger. The report is text, rebuilt from the same figures the screen draws, and never includes settings the assistant has no reason to see.

### 3.10 Empty, loading, error states

**Empty**: centred, `body` `--ink-2` message naming the action, plus a primary button where an action exists.

| Screen | Copy |
|---|---|
| Ledger | `No transactions yet.` + `Add your first one` |
| Debt | `No debts tracked. Good place to be.` + `Add a debt` |
| Bin | `The bin is empty. An entry, a plan, an allocation or a limit you remove waits here, and Restore puts it back.` |
| Review queue | `Nothing to review. All 440 rows check out.` |
| Budget | `No budget set for September.` + `Set it` |
| Search | `No results for "framelnk". Check the spelling or clear filters.` |

**Loading**: the screen's own outline, drawn in `components/LoadingScreen.tsx`: `--hairline` boxes on the card surface at the final layout's dimensions (the Dashboard's figure with its muted ₱ and its rows, the Database's search, filters and rows, the Add form's kinds and fields, the calendar's grid). Motion as in 2.5: in once, then a slow breath, no shimmer. A line above says what it is waiting for and ticks off each part as it lands (Accounts, Entries, Budget), because the three arrive separately. Neutral colours only: nothing there is money yet, so no flow colour (D3). No spinner for content. Spinners only inside buttons.

Replaced the static `--surface-sunk` blocks on 28 September 2026 at the owner's instruction, after the plain "Loading your figures" card.

**Opening** (owner, 9 November 2026: "fix the loading screen too make it modern"): before anything is known, the mark, the name, a slim bar and one line ("Opening your ledger"), centred on `--paper`. It is in `index.html` itself, so it shows from the first frame (a built page links the stylesheet before any script), in the owner's theme (a small script sets `theme-dark` before the first paint), and the sign-in gate shows the same screen while it checks, so the hand-over does not jump. The bar fills once and then breathes on opacity, the motion of 2.5; under reduced motion it holds still. A sign-in button that has to appear waits at the foot of the screen, never in its centre.

**Error**: inline alert in place of the content, stating cause and offering `Try again`.

### 3.11 Modals & sheets

Desktop = centred modal, `radius-lg`, `--shadow-overlay`, scrim `rgba(16,24,16,.4)`: 440px for a question, 560px for something to read or a short form, 760px for a form (`Sheet` with `form`).
Phone = bottom sheet, full width, `radius-lg` top corners only, drag handle.

Both: focus trapped, focus returns to the trigger, body scroll locked, title in `display-m`, actions bottom-right (desktop) / side by side and full width (phone).

Owner, 22 December 2026, of a grey system bar with arrows down the Planner's form on a tall screen: "make sure very pop up entry like that if it can fit perfectly like no need to scroll but if not add it but cleaner. also fix the logic etc not just remove the scroll". So:

| Rule | Spec |
|---|---|
| Room first | A pop-up is as tall as what is in it, up to the window less 24px above and below (12px on a window under 760px tall, 16px on a phone). It scrolls only past that. |
| What scrolls | The fields only. The title, what the form would do, and the buttons stay in place. A 1px `--hairline` shows under the title or over the buttons only while something is out of sight on that side (`useScrollEdges`). |
| The bar | One for the whole app, in `base.css`: 10px with a 4px thumb in `--hairline-strong`, no track, no arrows. Never `scrollbar-width` or `scrollbar-color` anywhere else: Chrome and Edge then draw the system's bar instead (`styles/look.test.ts`). |
| Fields | `.fms-sheetform`: one under another on a phone, in pairs from 620px. A choice and what it asks for share a line ("A month", then which month); with nothing to ask, the other half says what the choice means. What is seldom needed is under **More details**, whose line says what is set in it. |
| Before saving | A form that changes a figure says so above its buttons as it is typed, in the words the chat's card uses. |
| A save refused | Each reason is said on its own field, and the first of them comes into view and takes the cursor (`showFirstProblem`). A reason with no field is said above the buttons. Never nothing. |
| Escape and Back | The one on top only: a list open in a form, then the question over a sheet, then the sheet. Back on a phone does the same, one press each (`data/backButton.ts`). |

---

### 3.12 When something goes wrong

The owner asked, on 2026-09-16, what happens when the connection cuts off, when the phone and the laptop are used at once, when a budget is set after the spending is already high, and when a screen has a bug. Each has a rule, and `domain/hardScenarios.test.ts` runs every one.

| Case | What the app does |
|---|---|
| The connection cuts off | Every change is kept on the device by the offline cache and sent by itself when the connection returns, in every open tab. A banner says "Offline, 3 changes waiting"; a save still waiting after three seconds online says "Saving 1 change". Closing the tab offline with changes waiting, the browser asks first. |
| A save is refused | "A change did not save", why in plain words ("sign in again as the owner"), that it is not in the database and should be added again, and that everything before it is safe. It stays until dismissed. |
| Two devices take one record number | Reported as "2 entries share record #0519" with both entries and a link to them. Never renumbered: which one keeps it is the owner's call. A split repayment's interest row shares its payment's number by design and is not reported. |
| The same entry saved on both devices | From ₱500.00 up, "saved twice on" the day, with both numbers. Under that, two meals on one day are ordinary and left alone. |
| Settings changed on both devices | Only the sections that changed are saved, so a change to accounts on one and to alerts on the other both survive. Two changes to the same list at the same moment keep the later one. |
| A row binned on one device while corrected on the other | The correction closes and says so, with the way to restore it. |
| A budget below what is already spent | It saves, and the planner says before Save: "August has already spent ₱7,150.37 on spending, so this budget starts ₱7,050.37 over." The month then reads as over with nothing safe to spend. A closed month still needs a reason; a budget never goes below zero. |
| A screen has a bug | That screen alone shows "Add stopped working", that nothing saved is affected and a half-typed entry is kept, with Try this screen again, Go to the Dashboard and Reload the app. Every other screen keeps working. |

### 3.13 Figures that say how it is going

From the review of 2026-09-16. Every one of these is worked out from figures the app already had; none needs new data collection, and each says what it is measured against rather than giving a bare number.

| Where | What it says |
|---|---|
| Insights, "How the money is doing" | Five sentences over the last three months, and what is owed against a year: what was kept of what was **earned** (borrowed money is never income), what went into reserve and savings, how long the spendable wallets would last at the recent rate, what is owed against a year of income, the share of marked spending that was discretionary with the number of kinds still unmarked, and how much of each payment left again within two days. A figure with nothing behind it says so instead of reading as zero. Nothing here says whether a figure is good: the app does not know what the money is for. |
| Settings, Categories | Each kind of spending carries "Not marked", "Essential", "Discretionary" or "Emergency". Unmarked is the honest default, and the discretionary share is worked out over marked kinds only. |
| Budget, Forecast | Each estimate carries a likely range (one standard deviation either side) and how steady the months behind it are: "Steady month to month", "Varies a little", "Varies a lot, so treat this loosely". The basis names the trend it carries, such as "The last 3 months, weighted to the newest, 4% down on the trend". |
| Debt | What one more cycle costs when a balance is left, told apart properly: a flat charge is charged once however long it sits, a monthly rate compounds every cycle. Interest paid also reads as a share of everything ever borrowed. |

**The forecast's own rules** (replacing the Excel's flat 3%, see `domain/forecast.ts`): growth is the average month-on-month change over the last six months, held within 15% either way and flat when there are fewer than three changes to read; the recent average weights the newest month heaviest (3, 2, 1); the same month last year is blended at 40% rather than overriding; a debt is charged to the month its payment is actually due, not to the month after today.

**Bills** are expected a month after the last payment when they keep to a day of the month, and on their own rhythm when they do not (four-weekly stays four-weekly). Either way the date comes from the most recent payment alone, so a skipped cycle leaves no backlog.

**A bill or subscription can be stopped** (owner, 2026-09-27: a cancelled Google Drive "is there an option to close this or say I stop paying"). Settings, Categories: each row says when it was last paid and has Stop beside Remove. A stopped one moves under its list's "Stopped" heading with Start again; its name and history stay, and it leaves every place that expects it (the bell, the Add form's due chips, the month's bills, the assistant). A payment after the day it stopped starts it again by itself, and the form says so before saving. A row also says when it is in both lists (with "Keep it only here"), when it has not been paid in three months ("press Stop"), and when its payments are now made for someone else, On behalf. The bell tells a bill three months unpaid ("looks stopped") apart from one past due.

### 3.14 What the assistant is doing

One word for whatever is actually running, beside the three dots.

| Rule | Spec |
|---|---|
| Source | Set where the work starts, never on a timer. "Reading what you asked" is the routing call, "Reading your ledger" is a question going out, "Reading what you sent" is a receipt, "Checking it against your ledger" is a card being grounded in your corrections and your history, "Checking your answer" is a reply to a blank. |
| Still going | After eight seconds the same call changes to "Still ..." wording. True by construction: that call has not returned. |
| Never | A word that names no real work, a sequence that plays out regardless of what is happening, or a percentage. |
| Motion | The three dots only, stopped entirely under `prefers-reduced-motion` (rule D9), where the words alone still say what is happening. |

Why it matters: one unchanging "Thinking" for fifteen seconds says nothing,
and the honest question a reader asks of it is whether anything is happening
at all.

### 3.14a Suggested entries, several at once

A statement or a pasted list becomes several cards. Every button names the
cards it acts on, and every card says which group it is in, in the same words.

| Rule | Spec |
|---|---|
| Card number | Each open card in a batch opens with "Card 3 of 7" and its standing: Ready to add, Needs your answer, Needs a fix on the card, Already in your ledger, or Same as card 2. |
| Batch bar | One line per group: its name, the cards in it ("cards 3, 5, 6 and 7"), and the one button that acts on them (Add these 2, Skip these 4, Go to card 4). A tap on the name shows the first of those cards and outlines it. "Discard all 7" sits on the bar's first line and says it takes every open card, ready ones included. |
| Already in your ledger | Folded to one line naming the saved row ("Saved as #0412, September 26, 2026: Food, corner store, out of Maya."), with Skip it, Add anyway, and Show the card. Never a full new entry. A row filed there as another kind says so and says where to fix it. |
| Questions | The question bar says which card it is about ("Question 1 of 2, about card 4"). A card already in the ledger is never asked about. |
| Phone and computer | The phone shows each card as three lines (kind, what and amount; description; wallet and day). A computer (1024px and wider) shows every field labelled in a two-column grid, sets a copy beside the row it repeats field by field with the differences marked in words, and lists each group's cards as rows in the batch bar, within the assistant's own column: the manual Add form keeps its width whatever the assistant holds (owner, 27 September 2026, after a wider assistant squeezed the form: "I want the mannual add to be like before"). |
| Batch bar on a phone | Folded to one line: "7 cards to check", a few words under it ("4 ready · 1 to answer · 2 already in"), a chevron, and beside it the one button most wanted, "Add 4 ready". A tap opens the groups as above, capped at a third of the screen; going to a card folds it again. The question under the thread loses its "Or type the answer below" line, which the box already says. Opened, the bar and a question left the cards a strip about a hundred pixels tall (owner, 28 September 2026: "this is too much in phone, fix it"). |
| Never | A count with nothing to point at: "4 copies" of what, "2 ready" which ones. |

Why it matters: the owner, 27 September 2026, of "Add the 2 ready", "Discard
the 4 copies" and "Discard all 7": "they are so misleading fix it make it
connect". Four of the seven were already saved and each still looked like a
new entry.

### 3.14b Debts, however many

The Debt screen has to read as well with five lenders as with one. The owner,
27 September 2026, of a card whose credit limit form took half its width:
"this would be so clutter and messy if theres another banks".

| Rule | Spec |
|---|---|
| One row each | With more than one debt, every debt is one row in "Your debts": name and form, owed now, left to borrow (blank for a loan with no limit), next payment, to pay, and its state as a pill. Only the row picked opens below as the full card, with its history. With one debt, the card alone. |
| Said once | The pill says how late or how soon. The date beside it does not say it again. |
| Asked for in a line | A missing credit limit is one line with a Set limit link. The form opens only when asked for. |
| Top aligned | The figure owed and the limit beside it start level at the top of the card. |
| Phone | A row is two lines: name and what is owed, then the next payment and the pill. |
| The two days | Named as a bill reads: Bill closes (the billing or statement date) and Payment due, as 6th and 20th, with one sentence under the pickers saying which is which. |

### 3.14c Filters and account pickers

| Rule | Spec |
|---|---|
| One row of filters | A list's filters are one row of dropdown pills (Type, Date, Category, Wallet), on a phone and on a computer, with Clear filters at the end once any is set. A computer opens the app's own list; a phone opens its own picker. Never a row of pills per filter. Dates are one filter: the near days, Custom dates (two boxes on the same line, From and To), whole years, months, and only those with an entry in them. |
| Set is marked | A filter away from its default is filled in the brand colour, so a filtered list never passes for the whole ledger. |
| Account headings | Every list of accounts sits under the headings Settings uses, in its order: Spending, Reserve, Savings, Goal, then Not active (`accountGroups`). The owner, 27 September 2026, with reserves under "Savings" in the Add form and under "Reserve" in Settings: "fix all the filters and dropdown in the system". |
| Statements | The same pills: which statement, which wallet or debt, the months, which rows. Choosing the months opens From and To under them. What the period comes to is one band over the rows, and pressing a row opens its entry. **Its Budget view is one table** (owner, 22 December 2026, of thirteen blocks that each said "Spending" and "Bills and subscriptions" again: "this just bad ui in budget"): a line a month, the two tracks side by side, each with how much is used, the budget, what was spent and what is left, so a column reads down the year. A month's name opens it on Budget; its limits and allocations open under it; Whole period stays at the foot. The bars leave first as the card narrows, then the budget goes under what was spent, and a phone has a list. |
| Several answers | A pill that takes more than one answer (`PickChip`) is the same pill with a list of boxes in it, which stays open while they are ticked and changes what is behind it as they are. On a computer the list hangs from the pill, two columns and a search once it is long: type, Enter ticks the first match. On a phone it is a sheet with 44px rows, and the pill that says what was chosen has a line to itself. What the choice comes to (rows and total) stays in view beside Done. Each box says how many rows it would bring; one with none in the account chosen is greyed at 0, not taken away, so the answers can be changed in any order. |
| Custom statement | What goes in, which accounts, which debts, which months (owner, 23 December 2026: "allow also to choose custom / example / Food in cash only in may / Interest in maya only / Interest in savings / Transaction fees only / Chrages in debt"). It opens with its list when nothing is chosen, starts from whatever statement was on the screen, and remembers the last one made on that device. Its columns follow what was chosen: Expense with a running total for spending, Moved and Fees for money between accounts, Borrowed and Paid for a debt, in and out with what was left (Net) for both sides. The PDF and the spreadsheet are the same rows and the same columns. |
| A file in the chat | The card's label is which statement it is, then what it is of in strong words, its months and how many entries, and its figures as label and value rows, coloured as on Statements. Buttons: Save as PDF, Spreadsheet, Open it (the same statement on Statements), Not now; four are two and two in the floating chat and on a phone. With nothing chosen yet the card has what this ledger can make, as buttons, in place of figures. |
| A debt or On behalf card | Heading at the left, what is left to do at the right ("Pick the wallet", "Check, then add"). Every field has its label above it, two columns where they fit (9rem each), one where they do not. A field still to pick has the brand border. Only the side that was read is shown (they owe you, or you hold theirs), with one link to the other. What the movement means is one sentence with the figure after it, never a paragraph. |
| A plan under an answer | A question that could become a plan gets one quiet button under the answer ("Put it on the Planner"), never a card. A card is for words that ask for one. |
| A review with pictures | Asked for a visualization or a visual report, the answer is in parts: a heading, one or two sentences, the picture they speak of, then what is behind it. It opens with the money in and out in strong words and ends with "What it means". Three or four pictures, never two of the same thing, and every one adds up to the words. |
| A picture with a question | It is answered, and nothing is read into entries. Under a receipt, a bill or a bank message one button offers it: "Read it". A picture alone, or with "add this", is read as before. |
| A question about a later buy | The answer comes first in strong words ("Yes, with care: ..."), then the figures, then one quiet button. |
| A budget looked at again | The verdict first in strong words ("Do not raise it. Keep ..."), then what is spent, held and left as a short list, then why. A card only when it was asked for. |
| A change to an entry | The entry first: number and name with its amount at the right, then day, account and note in small type, then what changes. |
| A name on no list | One sentence that nothing is changed, and one quiet button that adds it. |
| An opinion ("what should I cut") | The verdict in bold first, one chart, then short facts with the entries by number, and one quiet "Open Insights". |
| A finding and its fix | The words first, the buttons under them from the left. The button says what it changes ("Change it to ₱247.00") and opens the form filled in. The bin is offered only for a copy. |
| The same change asked for twice | The one open card moves down to the newest place. Never two cards for one change. |
| Something that is there already | Said on the card before it can be added: what is there and what it comes to. The choices are buttons, the likely one first: "Add ₱500.00, ₱1,300.00 in all", "Make it ₱500.00", "Not now"; for a plan at another price, "Change that one". |
| A table in an answer | Names at the left, amounts at the right with the peso muted. Words wrap at a space, amounts never do, and a column stays at the right when one cell says "Never". Four columns fit a 390px phone. One that does not fit the box it is in stacks: each row becomes a block, its name first, then each heading at the left with its value at the right. It never scrolls sideways and never cuts an amount. The box is measured, not the window: the floating chat on a PC is as narrow as a phone, and grows with the screen, 420 to 560px wide. Bars in the chat are the same bar as everywhere: 8 to 10px, `radius-full`. |
| A file | Export is one button in the card's heading. It opens a sheet that says what the file will hold, counted as it is set, with Spreadsheet and Save as PDF. Statements and Activity work the same way; Activity's has When, Who did it, What kind of change, words, and how much of each, and starts from the filters on the screen or from what was asked for in the chat (`domain/trailFilter.ts`). |
| Room before scrolling | A dropdown shows about nine rows before it scrolls, never more than the room it has. |
| Several bills paid at once | One line that says how many, at what it cost last time, and what they come to; then a card for each. One figure for several that is not their usual sum is asked apart, never split by guessing. |
| Two accounts in one answer | Their sum in strong words, then a line for each. Asked which has more, the difference leads. |
| A chart of transfers | Grey, like every transfer: "What you moved" is neither gained nor lost. |
| Signs | In a list, money into a wallet is +, out of one is −, and a move between two of your own, or a row that moves no money, has no sign. |

### 3.14d Find a difference

The three things always asked sit in one row on a wide card (account, what it
really holds, the day) with Find it beside them, two to a row on a phone. The
line under them says what the ledger holds that day and how far apart the two
are before anything is pressed. The account list shows each balance on that
same day, so the two figures always agree. The last day the account matched
and a pasted history only narrow the search, so they are folded under one
link until wanted, and open by themselves when either holds something. The
answer goes under the question, full width, not beside it in a third of the
card (owner, 2026-09-27: "clean the UI of the Find a difference").

### 3.14e The chat: its view, its answers, its box

The owner, 23 December 2026, with a chat app they like: "do i need to see the
last part of every response or something etc fix the logic like human behavior
in ai chat box". The rules are arithmetic in `domain/chatView.ts` and are the
same on a phone, a tablet and a computer.

| Moment | What the view does |
|---|---|
| A message sent | It goes to the top of the view and its answer starts under it. The answer is read from its first word; what does not fit runs on below, and nothing pulls the view to its end. |
| The answer comes | Nothing on screen moves. |
| A card under the message | Its buttons are in view. A card taller than the view starts at its first line. |
| Scrolled up while an answer comes | The view stays. A round arrow says there is something new under it. |
| A card pressed | It stays where it is on the screen, folded to its one line, with the next card under it, even when the list of cards above gets shorter. |
| Opened again, or turned on its side | The newest exchange: its end when it fits, its question when it does not. What was typed is still in the box. |
| The arrow | Round, over the thread, only when more than a line or two is under the view. |

- **A card thrown away** keeps one line, with what it was, that nothing reached
  the ledger, and a small "Bring it back" at the right. It opens again in the
  same place, so a Discard pressed by mistake is one tap to put right.
- **An entry put up to be edited asks one thing**, with what it is now: "It is
  dated August 29, 2026. What should the date be?" The next words are read as
  that, and shown on a card to check before anything changes.
- **An answer is words on the page**, the whole width, with no frame or fill.
  Yours keep the tinted bubble at the right. A card, with its frame, is
  something to act on. Sections have a thin line above their heading.
- **A chart with an answer is drawn once**, at the top of the answer, at once.
  "Thinking" and Stop show under it, then the words come in there. It never
  changes size or place. Past seven rows it shows six and one line, "Show 4
  more, ₱1,240.00 together"; a run of months keeps the newest.
- **A line chart** is as wide as its place and 130 to 220px high. Its line,
  its dots and its dashes keep one size on every screen. Money held is grey;
  what is under zero is filled, dotted and written in `--over`. A dashed line
  is the other way it could go ("As things are"), and the key shows it dashed.
  Its months are listed under it, or, when a table in the answer has them,
  kept behind "Show each month".
- **The months ahead are a line**, never a pie (what is left at each month's
  end adds up to nothing) and bars only when none of them ends below zero.
  Asked for a shape it cannot take, the chat says why and offers one that
  works.
- **An answer comes whole**, after its figures are checked, never letter by
  letter: a figure half written would be read before it is checked. It fades in
  from the top down in about half a second.
- **The message box** is one line high until the words wrap. The keyboard is
  never dropped by the app.
- **Clear the chat** asks first only when a card is still open, and offers Undo
  for a moment after.
- **The list of cards to check** takes a third of the floating chat at most.

### 3.14f Entries and points in an answer; asking before acting

- An entry named in an answer is a row to press: its kind in bold, its number,
  day, words and account under it, what the answer says of it under that, its
  amount on the right, a chevron. Hairlines between, never a card each.
- A name that several entries stand under is a label (`--ink-2`), not a point.
- A list of named points has each figure beside its name, and the row opens
  the screen it is about. A figure that is half of a comparison is not shown
  alone.
- A button that adds, changes, discards or bins asks first in the confirm
  window: the title names the thing, the body says what happens and how to get
  it back, the first button is the no. A button that opens, shows or saves a
  file does not ask. The Add form's Save does not ask.

### 3.14g Opening a screen from somewhere else

- A press that opens a screen lands on what was pressed: scrolled to, and
  outlined in `--brand-600` for six seconds. Never a note over the screen.
- From the chat, the top bar has "‹ Chat" at its left (44px) and says
  "Showing" with the name of what was pressed, in place of net worth. A phone
  shows the name alone.

### 3.15 A printed statement

The PDF a statement exports (`pdf/statementPdf.ts`). From the owner's Excel
it keeps the green band with the statement's name in capitals, the period,
the date issued and who it is issued to and by, a green heading row over the
table, and **Nothing Follows** at the end.

The first build also copied the Excel's grid: a peso sign and a dash in
every empty cell, a rule between every column, every cell centred, five text
columns squeezed until descriptions ran to three lines. The owner, the same
day: "this is so ugly ... make it work cleaner looks". So the table is a
statement's, not a sheet's:

| Rule | Why |
|---|---|
| Columns are Date, Details, then the money | Details holds the description, with the entry's type and its wallets small and grey beneath, so a row reads in one glance and rarely wraps |
| Text left, money right, rules only between rows | Column rules and centred text were most of the noise |
| An empty money cell is empty | The currency is said once, under the table, not in every cell |
| A summary strip under the band | Brought forward, in, out, and the closing figure in green: the four numbers a reader wants first |
| Dates as "Jan 4" | A statement covers one year, and the year is in the band |
| Negative figures in red, with the minus sign | The one place colour carries meaning on the page |
| Nothing above the title, no logo on any page | The owner, later the same day: "remove the logo ... keep it clean". The system's name stays in the small print at the foot |
| Each row named for what it is | Revenue, Spending, Bill, Subscription, Transfer, Transaction Fee (where only the fee moved), Money Send (money that left your accounts), Credit drawn, Credit payment, Credit fees added, Credit interest, Loan received, Loan payment, and on-behalf movements as Held, Released, Retained, Advance, Reimbursed or Write off "(on behalf)". The owner, 27 September 2026: "it say barrowed to my on behalf like thats wrong ... use proper naming like transaction fee, credit etc.. revenue" |
| Transfers: fees apart from money sent | The Transfers statement's columns are Moved, Fees and Fees so far. Money sent to someone else is said under the table, never added to the fees as one "Cost" |

Type is Inter, embedded: Regular and Bold with tabular digits and the peso
sign (`tools/build_pdf_fonts.py`). The colours are fixed RGB values in that
one file, the one place outside `tokens.css` that holds colour, because paper
has no dark theme: a statement printed at night must look like one printed at
noon (an exception to D1, recorded here rather than made quietly).

## 4. Content & voice

| Rule | Example |
|---|---|
| Sentence case everywhere except table headers | `Add transaction`, not `Add Transaction` |
| Buttons are verbs | `Save transaction`, `Delete`, `Add a debt` |
| Dates: `28 Aug 2026` in prose, `08/28/2026` in tables |, |
| Relative dates only within 7 days | `Yesterday`, `In 3 days` |
| Never "user" or "data" in user-facing copy | `your transactions`, not `user data` |
| Counts always exact | `440 records`, not `Many records` |
| No exclamation marks. No emoji. No apologies. |, |

---

## 5. Accessibility, non-negotiable

- Contrast floors in §2.1, enforced by test in both themes
- Every interactive element reachable and operable by keyboard; visible 2px focus ring
- The focus ring is for moving with the keyboard (Tab, Shift+Tab, the arrow keys). After a press of the mouse, a finger or a pen it is not drawn, even where the browser would draw it because a key was pressed earlier (a long press's menu closed with Esc left Dashboard ringed, 3 October 2026). Text fields keep their own focus style either way. `inputModality.ts` sets `data-input` on the root; `base.css` reads it.
- 44px minimum touch target on phone
- Colour is never the only signal, pair with glyph, label or position
- Every icon-only control has an `aria-label`
- Form errors linked with `aria-describedby`, first error focused on submit
- Charts have a visually-hidden data table
- `prefers-reduced-motion` respected
- Live regions for toasts (`role="status"`) and errors (`role="alert"`)

---

## 6. Do / Don't

| Don't | Do |
|---|---|
| Green header bar on every screen | Green as an accent on actions and active states |
| Uppercase eyebrow labels everywhere | Sentence case; uppercase only for table headers |
| Monospace money | Public Sans with tabular figures |
| Heavy 2px black rules | 1px hairlines and whitespace |
| A line down the side of a box or a row | A fill for what is picked, an icon and words for what needs a look |
| A card stretched to match its neighbour | Columns that end on one line (`evenColumns.ts`) |
| `shadow-lg` / stacked shadows | One of the three elevation tokens |
| Abbreviated money in tables | Full `₱52,432.00`; abbreviate only on chart axes |
| Colour for decoration | Colour only for flow and status |
| Disabled submit buttons | Always submit, then show and focus errors |
| Horizontally scrolling table on phone | Stacked list rows |
| "No data" | A sentence naming the next action |

---

## 7. Definition of done, every component

- [ ] Renders correctly at 360, 768, 1024, 1280 and 1920px, with a long name, a ₱1,234,567.89 figure and its error state showing (§2.7)
- [ ] Both themes verified; contrast test passing
- [ ] Keyboard reachable, visible focus ring, logical tab order
- [ ] `prefers-reduced-motion` respected
- [ ] Loading, empty and error states designed, not just the happy path
- [ ] Money right-aligned, tabular, 2dp, ₱ muted
- [ ] No hex literal outside `tokens.css`
- [ ] Touch targets ≥ 44px on phone
- [ ] `npm run typecheck` and `npm test` clean

---

*Implemented in `src/styles/tokens.css`, `src/components/*` and `src/features/StyleGuide.tsx`.
111 contrast and lint assertions enforce this document in `src/styles/contrast.test.ts`.*
