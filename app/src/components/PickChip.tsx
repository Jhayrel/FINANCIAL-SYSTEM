/**
 * One filter that takes several answers, as a dropdown chip.
 *
 * The other filters pick one thing (`FilterChip`), which cannot say "Food and
 * Transport" or "from Cash and from Maya". This is the same chip with a list
 * of boxes in it: it stays open while they are ticked, and what is behind it
 * changes as they are, so the figure is seen before the list is closed (the
 * custom statement, 23 December 2026).
 *
 * On a computer the list hangs from the chip, in two columns once it is long,
 * with the search in hand: type, Enter ticks the first match, type the next.
 * On a phone it is a sheet with the same list and 44px rows, and the keyboard
 * stays away until the search is touched.
 *
 * Styled in layout.css (`.fms-pick…`), beside the chips it sits with.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useMediaQuery } from "../features/useMediaQuery";
import { Icon } from "./Icon";
import { Button } from "./primitives";
import { SelectChevron } from "./Select";
import { Sheet } from "./Sheet";

export interface PickOption {
  readonly id: string;
  readonly label: string;
  /** The heading it sits under; options sharing one are next to each other. */
  readonly group?: string | undefined;
  /** How many rows it would bring in. */
  readonly count?: number | undefined;
  /** Ticked, partly (something in it is left out), or not. */
  readonly tick: "on" | "part" | "off";
}

/** Past this many boxes the list has a search and two columns. */
const LONG = 10;
const EDGE = 8;
const MOST_TALL = 520;

function Box({ checked, part, onChange }: { checked: boolean; part: boolean; onChange: () => void }) {
  const box = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.indeterminate = part;
  }, [part]);
  return <input ref={box} type="checkbox" checked={checked} onChange={onChange} />;
}

export function PickChip({
  label,
  words,
  none,
  on,
  options,
  onToggle,
  onNone,
  said,
  wide = false,
  startOpen = false,
}: {
  /** What is being picked: "What goes in". */
  label: string;
  /** What the closed chip says: "Food and Transport". */
  words: string;
  /** What nothing ticked means, first in the list: "Everything". */
  none: string;
  on: boolean;
  options: readonly PickOption[];
  onToggle: (id: string) => void;
  onNone: () => void;
  /** What the choice comes to, in view while it is made. */
  said?: ReactNode;
  /** On a phone, a line to itself: what it says is a list. */
  wide?: boolean;
  /** Opens by itself the first time, when nothing is picked yet. */
  startOpen?: boolean;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
  const touch = useMediaQuery("(pointer: coarse)");
  const listId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(startOpen);
  const [query, setQuery] = useState("");
  const [box, setBox] = useState<CSSProperties | null>(null);

  const long = options.length > LONG;
  const needle = query.trim().toLowerCase();
  const found = needle ? options.filter((o) => o.label.toLowerCase().includes(needle) || (o.group ?? "").toLowerCase().includes(needle)) : options;
  const nothing = options.every((o) => o.tick === "off");

  const close = useCallback((): void => {
    setOpen(false);
    setQuery("");
  }, []);

  const place = useCallback((): void => {
    const el = button.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const wide = Math.min(long ? 640 : 340, window.innerWidth - EDGE * 2);
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 320 && above > below;
    setBox({
      position: "fixed",
      width: wide,
      left: Math.max(EDGE, Math.min(r.left, window.innerWidth - EDGE - wide)),
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      maxHeight: Math.min(MOST_TALL, up ? above : below),
    });
  }, [long]);

  const hangs = open && !phone;
  useLayoutEffect(() => {
    if (hangs) place();
  }, [hangs, place]);

  // Once it is on the screen: the first time, that is one turn after it is asked for, when its place is known.
  // A tablet's own keyboard would cover the list, so there the search waits to be touched.
  const shown = hangs && box !== null;
  useEffect(() => {
    if (shown) ((touch ? null : search.current) ?? panel.current)?.focus({ preventScroll: true });
  }, [shown, touch]);

  useEffect(() => {
    if (!hangs) return;
    const outside = (e: MouseEvent): void => {
      const at = e.target as Node;
      if (!button.current?.contains(at) && !panel.current?.contains(at)) close();
    };
    let frame = 0;
    const moved = (e: Event): void => {
      if (panel.current?.contains(e.target as Node) || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    document.addEventListener("mousedown", outside);
    window.addEventListener("scroll", moved, true);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", outside);
      window.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", place);
    };
  }, [hangs, place, close]);

  const onKeyDown = (e: KeyboardEvent): void => {
    const boxes = [...(panel.current?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [])];
    const at = boxes.indexOf(e.target as HTMLInputElement);
    if (e.key === "Escape") {
      // This list only, not the pop-up or the chat behind it.
      e.preventDefault();
      e.stopPropagation();
      close();
      button.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = boxes[at + (e.key === "ArrowDown" ? 1 : -1)];
      if (next) next.focus();
      else if (e.key === "ArrowUp") search.current?.focus();
    } else if (e.key === "Enter" && (at >= 0 || e.target === search.current)) {
      e.preventDefault();
      if (at >= 0) boxes[at]?.click();
      else if (needle && found[0]) {
        onToggle(found[0].id);
        search.current?.select();
      }
    }
  };

  const groups: { readonly name: string; readonly items: PickOption[] }[] = [];
  for (const o of found) {
    const last = groups[groups.length - 1];
    if (last && last.name === (o.group ?? "")) last.items.push(o);
    else groups.push({ name: o.group ?? "", items: [o] });
  }

  const list = (
    <>
      {long && (
        <div className="fms-picksearch">
          <input
            ref={search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label={`Search ${label.toLowerCase()}`}
            autoComplete="off"
            enterKeyHint="search"
            className="t-body fms-input"
          />
        </div>
      )}
      <div className="fms-picklist">
        {!needle && (
          <label className="t-body fms-pickrow">
            <Box checked={nothing} part={false} onChange={onNone} />
            <span className="fms-pickrow-label">{none}</span>
          </label>
        )}
        {found.length === 0 && <p className="t-caption fms-menu-empty">Nothing matches "{query.trim()}".</p>}
        {groups.map((g, i) => (
          <div key={`${g.name}-${i}`} role="group" aria-label={g.name || label} className="fms-pickgroup">
            {g.name && (
              <div className="t-micro fms-menu-group" aria-hidden>
                {g.name}
              </div>
            )}
            <div className="fms-pickgrid">
              {g.items.map((o, k) => (
                <label key={o.id} className={`t-body fms-pickrow${needle && i === 0 && k === 0 ? " is-first" : ""}${o.count === 0 && o.tick === "off" ? " is-none" : ""}`}>
                  <Box checked={o.tick === "on"} part={o.tick === "part"} onChange={() => onToggle(o.id)} />
                  <span className="fms-pickrow-label">{o.label}</span>
                  {o.count !== undefined && (
                    <span className="t-num-s fms-pickrow-count">
                      {o.count.toLocaleString("en-US")}
                      <span className="sr-only"> {o.count === 1 ? "row" : "rows"}</span>
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );

  if (phone) {
    return (
      <span className={`fms-filterchip${wide ? " fms-filterchip--line" : ""}${on ? " is-on" : ""}`}>
        <button ref={button} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${words}`} onClick={() => setOpen(true)}>
          <span>{words}</span>
        </button>
        <Icon name="chevronDown" size={16} />
        {open && (
          <Sheet
            title={label}
            onClose={close}
            note={said ? <div className="fms-picksaid" role="status">{said}</div> : undefined}
            actions={
              <Button variant="primary" onClick={close}>
                Done
              </Button>
            }
          >
            <div className="fms-picksheet">{list}</div>
          </Sheet>
        )}
      </span>
    );
  }

  return (
    <span className={on ? "fms-filterselect is-on" : "fms-filterselect"}>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${words}`}
        title={words}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="t-body fms-select"
      >
        <span className="fms-select-value">{words}</span>
        <SelectChevron />
      </button>
      {open &&
        box &&
        createPortal(
          <div ref={panel} id={listId} role="dialog" aria-label={label} className="fms-pickmenu" style={box} tabIndex={-1} onKeyDown={onKeyDown}>
            {list}
            <div className="fms-pickfoot">
              <div className="fms-picksaid" role="status">
                {said}
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  close();
                  button.current?.focus();
                }}
              >
                Done
              </Button>
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}
