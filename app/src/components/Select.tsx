/**
 * Select.
 *
 * A listbox, not a native `<select>`.
 *
 * The native control's popup is drawn by the operating system, so it cannot be
 * styled: `text-align` on an `<option>` is ignored, the menu inherits the
 * closed control's alignment, and the colours are the platform's rather than
 * the app's. None of that is fixable from CSS, so this replaces it.
 *
 * The trigger and the menu are both left-aligned, which is what the field
 * beside them does and what a dropdown is expected to do.
 *
 * What that buys, beyond the alignment:
 *   - the menu is painted with the app's own tokens, so it matches in dark mode
 *   - it is rendered in a portal, so it is not clipped by the settings panel's
 *     own scroll container
 *   - long lists scroll instead of running off the screen
 *
 * What it costs: the keyboard and screen-reader behaviour that came free with
 * the native element has to be written out. It is written out below, following
 * the ARIA listbox pattern.
 *
 * ── A figure beside each option, and a search box ────────────────────────
 *
 * The Add form showed every wallet as a box of its own with its balance. With
 * five that was a wall; with ten or more, which the owner will have, it was the
 * whole form. A wallet is one field again, and the list it opens carries what
 * the boxes did: each balance on the right (below zero in red), the usual one
 * tagged, spending and savings under their own headings, and a search box at
 * the top once the list is longer than eight. Every other select is unchanged.
 */

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";

/**
 * Roughly nine rows before it scrolls, room for a wallet list with its
 * headings. At seven the Add form's wallets scrolled with two still hidden,
 * and the menu is never taller than the room it has anyway.
 */
const MAX_MENU_HEIGHT = 360;
/** Room for the search box above the rows. */
const SEARCH_HEIGHT = 52;
/** Wide enough for the longest account name, narrow enough to stay a menu. */
const MAX_MENU_WIDTH = 420;
/** Breathing room kept between the menu and the edge of the screen. */
const EDGE = 8;
/** Past this many options the list opens with a search box. */
const SEARCH_FROM = 8;

/** The arrow at the end of a closed dropdown, the one that takes several answers (`PickChip`) included. */
export const SelectChevron = () => (
  <span aria-hidden className="fms-select-chevron">
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
);

/** Whether any of it still shows inside whatever scrolls around it. */
function inSight(el: HTMLElement): boolean {
  let top = 0;
  let bottom = window.innerHeight;
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (!/auto|scroll|hidden/.test(getComputedStyle(p).overflowY)) continue;
    const around = p.getBoundingClientRect();
    top = Math.max(top, around.top);
    bottom = Math.min(bottom, around.bottom);
  }
  const own = el.getBoundingClientRect();
  return own.bottom > top && own.top < bottom;
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  invalid,
  disabled,
  id,
  ariaLabel,
  details,
  detailTones,
  tags,
  groups,
  searchable,
}: {
  value: string;
  onChange: (v: string) => void;
  options: readonly string[];
  placeholder?: string | undefined;
  invalid?: boolean | undefined;
  disabled?: boolean | undefined;
  id?: string | undefined;
  ariaLabel?: string | undefined;
  /** A figure beside an option, such as a wallet's balance: in the list and in the closed box. */
  details?: Readonly<Record<string, string>> | undefined;
  /** The colour of an option's figure, such as `--over` for a balance below zero. */
  detailTones?: Readonly<Record<string, string>> | undefined;
  /** A short word beside an option, such as "Usual". */
  tags?: Readonly<Record<string, string>> | undefined;
  /** The heading an option sits under. Options sharing one should be next to each other. */
  groups?: Readonly<Record<string, string>> | undefined;
  /** A search box at the top of the list. On by itself past eight options. */
  searchable?: boolean | undefined;
}) {
  const listId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<CSSProperties | null>(null);
  const [query, setQuery] = useState("");

  const withSearch = searchable ?? options.length > SEARCH_FROM;
  const all = placeholder ? ["", ...options] : [...options];
  const needle = query.trim().toLowerCase();
  const items = needle ? all.filter((o) => o !== "" && o.toLowerCase().includes(needle)) : all;
  const selectedIndex = Math.max(0, items.indexOf(value));
  const headings = groups ? new Set(items.map((o) => groups[o]).filter(Boolean)).size : 0;

  const place = useCallback(() => {
    const el = button.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const extra = (withSearch ? SEARCH_HEIGHT : 0) + headings * 28;
    const cap = MAX_MENU_HEIGHT + (withSearch ? SEARCH_HEIGHT : 0);
    const height = Math.min(cap, items.length * 40 + 8 + extra);
    // Flip upward when there is not room underneath, so the menu is never
    // half off the bottom of a phone screen.
    const flip = below < height + 8 && r.top > below;

    setBox({
      position: "fixed",
      left: r.left,
      // The trigger is a floor, not a ceiling. A narrow Type column should not
      // wrap "Maya Bank (Personal savings)" onto two lines; the menu grows to
      // fit its longest option instead. `width: max-content` in the CSS does
      // the growing, capped so it cannot run off a phone screen.
      minWidth: r.width,
      maxWidth: Math.min(MAX_MENU_WIDTH, window.innerWidth - EDGE * 2),
      ...(flip ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      maxHeight: Math.min(cap, flip ? r.top - 12 : below - 12),
    });
  }, [items.length, withSearch, headings]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
  }, [open, place]);

  // Second pass. The menu's real width is only known once it has rendered at
  // its content size, so nudge it back on screen if growing pushed it off the
  // right edge. Anchored left normally; right-aligned when that is what fits.
  useLayoutEffect(() => {
    if (!open || !box) return;
    const el = menu.current;
    const anchor = button.current;
    if (!el || !anchor) return;

    const m = el.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const overflow = m.right - (window.innerWidth - EDGE);
    if (overflow <= 0) return;

    const shifted = Math.max(EDGE, Math.min(a.left, a.right - m.width));
    if (Math.abs(shifted - (box.left as number)) < 1) return;
    setBox((b) => (b ? { ...b, left: shifted } : b));
  }, [open, box]);

  const close = useCallback((): void => {
    setOpen(false);
    setQuery("");
  }, []);

  useEffect(() => {
    if (!open) return;

    const onPointer = (e: MouseEvent): void => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !menu.current?.contains(t)) close();
    };
    /*
     * The list follows its field while the page moves under it, and closes
     * once the field is out of sight. It used to close on any scroll at all,
     * so a list opened while the form was still moving (the end of a flick, or
     * a field half under the edge being brought into view) shut within a frame
     * and the press seemed to do nothing (22 December 2026). Scrolling INSIDE
     * the list is neither.
     */
    let frame = 0;
    const onScroll = (e: Event): void => {
      if (menu.current?.contains(e.target as Node) || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (button.current && inSight(button.current)) place();
        else close();
      });
    };

    document.addEventListener("mousedown", onPointer);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place, close]);

  // The search box takes the typing the moment a long list opens.
  useEffect(() => {
    if (open && withSearch) search.current?.focus();
  }, [open, withSearch]);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({
      block: "nearest",
    });
  }, [open, active]);

  const commit = (i: number): void => {
    const picked = items[i];
    if (picked !== undefined) onChange(picked);
    close();
    button.current?.focus();
  };

  const openAt = (i: number): void => {
    if (disabled) return;
    setQuery("");
    setActive(i);
    setOpen(true);
  };

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (disabled) return;
    const inSearch = e.target === search.current;

    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openAt(selectedIndex);
      }
      return;
    }

    switch (e.key) {
      case "Escape":
        e.preventDefault();
        // The list only: it reached the pop-up behind as well, and closed the form with everything typed in it (22 December 2026).
        e.stopPropagation();
        close();
        button.current?.focus();
        break;
      case " ":
        // A space typed into the search box is part of the search.
        if (inSearch) return;
        e.preventDefault();
        commit(active);
        break;
      case "Enter":
        e.preventDefault();
        commit(active);
        break;
      case "ArrowDown":
        e.preventDefault();
        setActive((i) => Math.min(items.length - 1, i + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        break;
      case "Home":
        if (inSearch) return;
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        if (inSearch) return;
        e.preventDefault();
        setActive(items.length - 1);
        break;
      case "Tab":
        close();
        break;
      default: {
        // Typeahead, the one native behaviour people miss most. A list with a
        // search box leaves typing to the box.
        if (inSearch || withSearch || e.key.length !== 1) return;
        const from = active + 1;
        const order = [...items.slice(from), ...items.slice(0, from)];
        const hit = order.findIndex((o) => o.toLowerCase().startsWith(e.key.toLowerCase()));
        if (hit >= 0) setActive((from + hit) % items.length);
      }
    }
  };

  const label = value || placeholder || "";
  const closedDetail = value ? details?.[value] : undefined;

  return (
    <>
      <button
        id={id}
        ref={button}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? close() : openAt(selectedIndex))}
        onKeyDown={onKeyDown}
        className={`t-body fms-select${invalid ? " fms-select--invalid" : ""}`}
      >
        <span className={`fms-select-value${value ? "" : " fms-select-placeholder"}`}>{label}</span>
        {closedDetail && (
          <span
            className="t-num-s fms-select-detail"
            style={value && detailTones?.[value] ? { color: detailTones[value] } : undefined}
          >
            {closedDetail}
          </span>
        )}
        <SelectChevron />
      </button>

      {open &&
        box &&
        createPortal(
          <div
            ref={menu}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            className={withSearch ? "fms-menu fms-menu--search" : "fms-menu"}
            style={box}
            onKeyDown={onKeyDown}
            tabIndex={-1}
          >
            {withSearch && (
              <div className="fms-menu-search">
                <input
                  ref={search}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(0);
                  }}
                  placeholder="Search"
                  aria-label={`Search ${ariaLabel ?? "the list"}`}
                  autoComplete="off"
                  enterKeyHint="search"
                  className="t-body fms-input"
                />
              </div>
            )}
            {items.length === 0 && (
              <div className="t-caption fms-menu-empty">Nothing matches "{query.trim()}".</div>
            )}
            {items.map((o, i) => {
              const group = o ? groups?.[o] : undefined;
              const before = i > 0 ? items[i - 1] : undefined;
              const heading = group && group !== (before ? groups?.[before] : undefined) ? group : undefined;
              const tag = o ? tags?.[o] : undefined;
              const detail = o ? details?.[o] : undefined;
              const tone = o ? detailTones?.[o] : undefined;
              return (
                <Fragment key={o || "__placeholder"}>
                  {heading && (
                    <div role="presentation" className="t-micro fms-menu-group">
                      {heading}
                    </div>
                  )}
                  <div
                    role="option"
                    aria-selected={o === value}
                    data-active={i === active}
                    className="fms-menu-item"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => commit(i)}
                  >
                    <span className={o ? "fms-menu-label" : "fms-menu-label fms-select-placeholder"}>
                      {o || placeholder}
                    </span>
                    {tag && <span className="t-micro fms-menu-tag">{tag}</span>}
                    {detail && (
                      <span className="t-num-s fms-menu-detail" style={tone ? { color: tone } : undefined}>
                        {detail}
                      </span>
                    )}
                    {o === value && (
                      <span aria-hidden className="fms-menu-tick">
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                          <path
                            d="M2.5 6.2 4.8 8.5 9.5 3.8"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
