/**
 * Form controls: implements docs/04-STYLE-GUIDE.md §3.2.
 *
 * Field anatomy: label → help → control → error.
 * Labels are always visible; a placeholder shows format, never the label.
 *
 * ── Styled by class ───────────────────────────────────────────────────────
 *
 * These were styled inline, and the inline style set `outline: none` on every
 * field. That removed the only sign of which field had focus, and an inline
 * style cannot express hover, disabled, or the 16px a touch screen needs to
 * stop the page zooming in. `.fms-input` in layout.css carries all of it.
 */

import { useEffect, useId, useState, type ReactNode } from "react";

import { formatAmount, formatMoney, MAX_MONEY, parseAmount, type Centavos } from "../domain/money";
import { Icon } from "./Icon";

// ── Field wrapper ──────────────────────────────────────────────────────────

export function Field({
  label,
  help,
  error,
  required,
  optional,
  whole,
  children,
  htmlFor,
}: {
  label: string;
  help?: string | undefined;
  error?: string | undefined;
  required?: boolean | undefined;
  optional?: boolean | undefined;
  /** The whole line of a pop-up's form, where fields go in pairs (`.fms-sheetform`). */
  whole?: boolean | undefined;
  children: ReactNode;
  htmlFor?: string | undefined;
}) {
  return (
    <div className={["fms-field", whole && "is-whole", error && "is-wrong"].filter(Boolean).join(" ")}>
      <label htmlFor={htmlFor} className="t-label fms-field-label">
        {label}
        {required && <span style={{ color: "var(--over)" }}> *</span>}
        {optional && <span style={{ color: "var(--ink-3)" }}> (optional)</span>}
      </label>
      {children}
      {(error || help) && (
        <p
          className="t-caption fms-field-note"
          style={{ color: error ? "var(--over)" : "var(--ink-3)" }}
        >
          {error || help}
        </p>
      )}
    </div>
  );
}

/**
 * A save that was refused, shown: the first field with something wrong comes
 * into view and takes the cursor. With the form scrolled, the words under a
 * field above it were out of sight, and pressing the button seemed to do
 * nothing (22 December 2026).
 */
export function showFirstProblem(form: HTMLElement | null): void {
  requestAnimationFrame(() => {
    const wrong = form?.querySelector<HTMLElement>(".fms-field.is-wrong");
    if (!wrong) return;
    wrong.scrollIntoView({ block: "center" });
    wrong.querySelector<HTMLElement>("input, textarea, select, button")?.focus({ preventScroll: true });
  });
}

// ── Text input ─────────────────────────────────────────────────────────────

export function TextInput({
  value,
  onChange,
  placeholder,
  invalid,
  disabled,
  id,
  describedBy,
  ariaLabel,
  onKeyDown,
  maxLength,
  type = "text",
  inputMode,
  autoComplete,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string | undefined;
  invalid?: boolean | undefined;
  disabled?: boolean | undefined;
  id?: string | undefined;
  describedBy?: string | undefined;
  ariaLabel?: string | undefined;
  /** For a suggestion in the placeholder that a key accepts. */
  onKeyDown?: ((e: React.KeyboardEvent<HTMLInputElement>) => void) | undefined;
  /** The longest text that means something here; a pasted page is not a description. */
  maxLength?: number | undefined;
  /** An e-mail or a phone number: the phone shows the keyboard for it (rule D10). */
  type?: "text" | "email" | "tel" | undefined;
  inputMode?: "text" | "email" | "tel" | undefined;
  autoComplete?: string | undefined;
}) {
  return (
    <input
      id={id}
      type={type}
      inputMode={inputMode}
      autoComplete={autoComplete}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      maxLength={maxLength}
      placeholder={placeholder}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      aria-label={ariaLabel}
      className="t-body fms-input"
    />
  );
}

/**
 * A text box that saves when you are done with it, not on every key.
 *
 * Settings saved a spending type's note on every keystroke: a database
 * write and an Activity line per letter, "Food: note changed" twenty times
 * for one word (21 December 2026 Settings review). This keeps what is typed
 * here and hands it on when the box is left or Enter is pressed; Escape puts
 * back what was saved.
 */
export function DraftTextInput({
  value,
  onCommit,
  placeholder,
  disabled,
  ariaLabel,
  maxLength,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  ariaLabel?: string | undefined;
  maxLength?: number | undefined;
}) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  if (!focused && text !== value) setText(value);
  const commit = (): void => {
    if (text !== value) onCommit(text);
  };
  return (
    <input
      type="text"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape" && text !== value) {
          // Puts it back, and goes no further: the pop-up it is in stays open.
          e.stopPropagation();
          setText(value);
        }
      }}
      maxLength={maxLength}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      className="t-body fms-input"
    />
  );
}

// ── Amount input, §3.2 "Amount input: special" ───────────────────────────

/** What an amount box will not take: anything but digits, separators, a ₱ and a minus sign. */
const NOT_A_FIGURE = /[^\d.,\s₱\-\u2010-\u2015\u2212]/g;

/**
 * Money field. Accepts "1,234.56" / "1234.56" / "₱1234", parses to integer
 * centavos on blur and reformats to 2dp. Numeric keypad on phone.
 * No spinner: a stepper makes no sense for arbitrary amounts.
 *
 * The figure is right-aligned and the ₱ sits on the left, so a long amount
 * grows towards the sign. The field reserves the sign's width on that side,
 * otherwise ₱1,234,567.89 was typed straight over the top of it.
 */
export function AmountInput({
  value,
  onChange,
  invalid,
  disabled,
  id,
  placeholder = "0.00",
  ariaLabel,
  allowNegative = false,
  onProblem,
}: {
  value: Centavos | null;
  onChange: (v: Centavos | null) => void;
  /**
   * Why what is typed is not an amount, said once, or null: the form says the
   * same thing instead of "Amount must be more than ₱0.00", which was wrong
   * for 12.345 (heavy test, 9 November 2026).
   */
  onProblem?: ((message: string | null) => void) | undefined;
  invalid?: boolean | undefined;
  disabled?: boolean | undefined;
  id?: string | undefined;
  placeholder?: string | undefined;
  ariaLabel?: string | undefined;
  /**
   * Whether a figure below zero means anything here.
   *
   * Only a balance can be below zero. Every other money field (an amount, a
   * fee, a budget, a limit, a target, a credit limit) took "-500" as typed,
   * and nothing behind the budget planner refused it, so a slip of the minus
   * key saved a budget of minus five hundred pesos.
   */
  allowNegative?: boolean | undefined;
}) {
  const [text, setText] = useState(() => (value === null ? "" : formatAmount(value)));
  const [focused, setFocused] = useState(false);
  /** A minus sign where none belongs: kept in the box and said under it, never saved and never silently dropped. */
  const [refused, setRefused] = useState(false);
  /**
   * A third decimal: pesos have two. "12.345" was saved as PHP 12.35 without
   * a word, found by pressing every button with odd figures (2 November
   * 2026). Kept in the box and said, like a minus sign, never rounded.
   */
  const [tooFine, setTooFine] = useState(false);
  /** Past ₱1,000,000,000.00 either way: extra zeros, kept in the box and said, never saved (`MAX_MONEY`). */
  const [tooBig, setTooBig] = useState(false);
  /**
   * Something typed that is not a figure ("abc", "1,00"): kept in the box and
   * said what is wrong. It was emptied with "Amount must be more than
   * ₱0.00", which named neither what was typed nor why (what-if review,
   * 13 December 2026).
   */
  const [unreadable, setUnreadable] = useState(false);
  const notAFigure = (typed: string): boolean => typed.trim() !== "" && parseAmount(typed) === null;
  const wrongSign = (parsed: Centavos | null): boolean => parsed !== null && parsed < 0 && !allowNegative;
  const overMax = (parsed: Centavos | null): boolean => parsed !== null && Math.abs(parsed) > MAX_MONEY;
  const threeDecimals = (typed: string): boolean => /\.\d{3,}\s*$/.test(typed.replace(/,/g, "").trim());

  /**
   * While you are not typing in it, the field shows what is actually saved.
   *
   * The text is local so you can type freely, but the moment focus leaves it
   * has no authority any more. Without this, a change the caller declines (a
   * cancelled confirmation, a failed validation) leaves the box displaying a
   * number the app never accepted, and typing that same number again reads as
   * no change at all, so it can never be retried.
   */
  const committed = value === null ? "" : formatAmount(value);
  // A value set from outside (a suggestion tapped, a form cleared) replaces a refused figure.
  if (!focused && (refused || tooFine || tooBig || unreadable) && value !== null) {
    setRefused(false);
    setTooFine(false);
    setTooBig(false);
    setUnreadable(false);
  }
  if (!focused && (!(refused || tooFine || tooBig || unreadable) || value !== null) && text !== committed) setText(committed);

  const problem = refused
    ? "This takes an amount above zero. Leave out the minus sign."
    : tooFine
      ? `Pesos have two decimals: ${text.trim()} has more. Type it as it is on the receipt, like 12.35.`
      : tooBig
        ? `That is more than ${formatMoney(MAX_MONEY)}, too large to be right. Check for extra zeros.`
        : unreadable && !focused
          ? /\d,/.test(text)
            ? `${text.trim()} is not a figure: a comma comes before three digits, like 1,000.00. For one peso, type 1.00.`
            : `${text.trim()} is not an amount. Type it in numbers, like 150 or 1,250.50.`
          : null;
  useEffect(() => {
    onProblem?.(problem);
  }, [problem, onProblem]);

  return (
    <div className="fms-amount">
      <div className="fms-amount-box">
        <span aria-hidden className="t-num fms-amount-peso">
          ₱
        </span>
        <input
          id={id}
          value={text}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          disabled={disabled}
          aria-invalid={invalid || refused || tooFine || tooBig || (unreadable && !focused) || undefined}
          aria-label={ariaLabel}
          placeholder={placeholder}
          /**
           * Tapping a money field selects what is in it.
           *
           * A fee box holding 0.00 is not empty, it holds zero. Tapping it
           * put the caret after the last digit, so typing 1.50 made
           * "0.001.50", which parses to nothing, so the field snapped back
           * to 0.00 and the figure was gone without a word. Found by typing
           * a transfer fee on 26 September 2026: it took three attempts to
           * notice the app was discarding it rather than refusing it.
           *
           * Selecting on focus is what every till and banking app does, and
           * it matters more here than on a desktop: rule D10 makes the phone
           * the primary target, and placing a caret exactly after "0.00"
           * with a thumb is not a thing anyone should have to do.
           */
          onFocus={(e) => {
            setFocused(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            /*
             * Numbers only. A phone shows its number pad here, but a
             * computer keyboard typed "ghgfhxfhfg" straight into the box
             * (owner, 21 December 2026, on a PC: "its should be numbers").
             * A letter is simply not taken, wherever the caret is, and a
             * pasted "PHP 1,250.00" keeps its figure. A minus sign is
             * still taken, so it is named under the box, never dropped.
             */
            const box = e.target;
            const raw = box.value;
            const typed = raw.replace(NOT_A_FIGURE, "");
            if (typed !== raw) {
              const caret = box.selectionStart ?? raw.length;
              const at = raw.slice(0, caret).replace(NOT_A_FIGURE, "").length;
              box.value = typed;
              box.setSelectionRange(at, at);
            }
            setText(typed);
            const parsed = parseAmount(typed);
            const fine = threeDecimals(typed);
            const wrong = wrongSign(parsed) || fine || overMax(parsed);
            setRefused(wrongSign(parsed));
            setTooFine(fine);
            setTooBig(overMax(parsed));
            // Said once typing stops: "1," on the way to "1,000" is not a mistake yet.
            setUnreadable(notAFigure(typed));
            if (focused) onChange(wrong ? null : parsed);
          }}
          onBlur={() => {
            setFocused(false);
            const parsed = parseAmount(text);
            const fine = threeDecimals(text);
            const unread = notAFigure(text);
            const wrong = wrongSign(parsed) || fine || overMax(parsed) || unread;
            setRefused(wrongSign(parsed));
            setTooFine(fine);
            setTooBig(overMax(parsed));
            setUnreadable(unread);
            onChange(wrong ? null : parsed);
            // Show what was typed for now. If the caller declines it, the
            // re-sync above puts the committed value back on the next render.
            // A refused figure stays as typed, so it is corrected rather than retyped.
            if (!wrong) setText(parsed === null ? "" : formatAmount(parsed));
          }}
          className="t-num fms-input fms-input--amount"
        />
      </div>
      {problem && (
        <span className="t-micro fms-amount-refused" role="alert">
          {problem}
        </span>
      )}
    </div>
  );
}

// The Select lives in its own file: a native select cannot left-align its
// menu while centring its closed value, so it is a listbox now.
export { Select } from "./Select";

// ── Search ─────────────────────────────────────────────────────────────────

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string | undefined;
}) {
  return (
    <div className="fms-search">
      <span aria-hidden className="fms-search-icon">
        <Icon name="search" size={16} />
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || value === "") return;
          // Clears the words first; pressed again, it closes what the box is in.
          e.stopPropagation();
          onChange("");
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="search"
        autoComplete="off"
        className="t-body fms-input fms-search-input"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="fms-search-clear"
        >
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}

// ── Checkbox, switch ───────────────────────────────────────────────────────

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
  disabled?: boolean | undefined;
}) {
  const id = useId();
  return (
    <span className="fms-check">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label && (
        <label htmlFor={id} className="t-body" style={{ color: "var(--ink)" }}>
          {label}
        </label>
      )}
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="fms-switch"
    >
      <span aria-hidden className="fms-switch-knob" />
    </button>
  );
}
