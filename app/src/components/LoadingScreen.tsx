/**
 * What a screen looks like while its figures are arriving.
 *
 * The owner, 28 September 2026: "add loading screen align to the brand when
 * you cannot show something or the data is fetching. I dont like simple
 * loading screen ... maybe boxes or data loading like social media". The
 * screen was one line of text in an empty card.
 *
 * So the screen is drawn as its own outline: the Dashboard's card with its
 * figure and its rows, the Database's search, filters and rows, the Add
 * form's kinds and fields. The boxes come in once, top to bottom, and then
 * breathe slowly while they wait; they never sweep (no shimmer, style guide
 * 2.5), and with reduced motion they hold still. A line above them says what
 * has arrived, because the wait is for three things and each one lands on
 * its own: the accounts, the entries and the budget.
 *
 * Neutral surfaces only. A flow colour means a direction of money (rule
 * D3), and nothing here is money yet.
 */

import type { CSSProperties, ReactNode } from "react";

import { Icon } from "./Icon";

export type LoadingShape = "dashboard" | "list" | "form" | "cards" | "calendar" | "chat";

export interface Arrived {
  readonly accounts: boolean;
  readonly entries: boolean;
  readonly budget: boolean;
}

/**
 * One line of text still to come, or an empty box (`box`) where a field, a
 * search or a day will be. Thin lines and outlines, never slabs: the owner,
 * 21 December 2026, on the phone: "make the empty loading screen cleaner".
 * `order` staggers its first appearance, top to bottom.
 */
function Bone({ w = "100%", h = 10, order = 0, box = false, style }: { w?: string | number; h?: number; order?: number; box?: boolean; style?: CSSProperties }) {
  return (
    <span
      aria-hidden
      className={box ? "fms-bone fms-bone--box" : "fms-bone"}
      style={{ width: w, height: h, animationDelay: `${Math.min(order, 14) * 40}ms, ${Math.min(order, 14) * 40 + 400}ms`, ...style }}
    />
  );
}

/** A row of a list: what it was and the line under it, the figure on the right. */
function Row({ order, wide = 46 }: { order: number; wide?: number }) {
  return (
    <div className="fms-bone-row">
      <div className="fms-bone-stack">
        <Bone w={`${wide}%`} h={11} order={order} />
        <Bone w={`${Math.max(22, wide - 18)}%`} h={8} order={order + 1} />
      </div>
      <Bone w={64} h={11} order={order} />
    </div>
  );
}

function Card({ children, title = true, order = 0 }: { children: ReactNode; title?: boolean; order?: number }) {
  return (
    <div className="fms-bone-card">
      {title && <Bone w="32%" h={12} order={order} />}
      {children}
    </div>
  );
}

function Shape({ shape }: { shape: LoadingShape }) {
  switch (shape) {
    case "dashboard":
      return (
        <>
          <Card title={false}>
            <Bone w="26%" h={9} order={1} />
            <div className="fms-bone-hero">
              <span aria-hidden className="fms-bone-peso">₱</span>
              <Bone w="40%" h={22} order={2} />
            </div>
            <div className="fms-bone-rows">
              {[4, 5, 6].map((o) => (
                <div key={o} className="fms-bone-pair">
                  <Bone w={`${28 + (o % 3) * 8}%`} h={10} order={o} />
                  <Bone w={72} h={10} order={o} />
                </div>
              ))}
            </div>
          </Card>
          <Card order={8}>
            {[9, 10, 11].map((o) => (
              <Row key={o} order={o} wide={40 + (o % 3) * 8} />
            ))}
          </Card>
        </>
      );
    case "list":
      return (
        <div className="fms-bone-card fms-bone-card--flush">
          <div className="fms-bone-tools">
            <Bone w="100%" h={44} order={0} box />
          </div>
          {Array.from({ length: 7 }, (_, i) => (
            <Row key={i} order={1 + i} wide={34 + ((i * 7) % 24)} />
          ))}
        </div>
      );
    case "form":
      return (
        <div className="fms-bone-card">
          {[0, 2, 4, 6].map((o, i) => (
            <div key={o} className="fms-bone-field">
              <Bone w={`${16 + (i % 3) * 6}%`} h={9} order={o} />
              <Bone w="100%" h={44} order={o + 1} box />
            </div>
          ))}
        </div>
      );
    case "calendar":
      return (
        <Card>
          <div className="fms-bone-grid">
            {Array.from({ length: 35 }, (_, i) => (
              <Bone key={i} w="100%" h={32} order={1 + Math.floor(i / 7)} box style={{ borderRadius: "var(--radius-sm)" }} />
            ))}
          </div>
        </Card>
      );
    case "chat":
      return (
        <div className="fms-bone-chat">
          <Bone w="56%" h={36} order={0} box style={{ alignSelf: "flex-end" }} />
          <div className="fms-bone-stack">
            <Bone w="78%" h={10} order={1} />
            <Bone w="64%" h={10} order={2} />
            <Bone w="40%" h={10} order={3} />
          </div>
        </div>
      );
    default:
      return (
        <>
          <Card>
            {[1, 2, 3].map((o) => (
              <Row key={o} order={o} wide={42 + (o % 2) * 10} />
            ))}
          </Card>
          <Card order={4}>
            {[5, 6].map((o) => (
              <Row key={o} order={o} wide={38 + (o % 2) * 12} />
            ))}
          </Card>
        </>
      );
  }
}

/**
 * The outline of a screen, and a thin bar of the three things it waits for.
 *
 * The bar says nothing in words the header does not: "Loading your figures"
 * was said twice, once above the other, and the steps wrapped to a line of
 * their own on a phone (21 December 2026). Three equal parts, each filled as
 * it lands, with its name under it, fit any width.
 *
 * `arrived` is left out where there is only one thing to wait for.
 */
export function LoadingScreen({ shape, arrived, label = "Loading your figures" }: { shape: LoadingShape; arrived?: Arrived; label?: string }) {
  const steps: readonly [string, boolean][] = arrived
    ? [
        ["Accounts", arrived.accounts],
        ["Entries", arrived.entries],
        ["Budget", arrived.budget],
      ]
    : [];
  const done = steps.filter(([, d]) => d).map(([n]) => n.toLowerCase());
  const waiting = steps.filter(([, d]) => !d).map(([n]) => n.toLowerCase());
  const said =
    steps.length === 0
      ? label
      : `${label}: ${done.length > 0 ? `${done.join(" and ")} ready, ` : ""}${waiting.join(" and ")} still coming`;
  return (
    <div className="fms-loading" role="status" aria-live="polite" aria-label={said}>
      {steps.length > 0 && (
        <div className="fms-loading-steps" aria-hidden>
          {steps.map(([name, d]) => (
            <span key={name} className={d ? "fms-loading-step is-done" : "fms-loading-step"}>
              <span className="fms-loading-bar" />
              <span className="fms-loading-name">
                {d && <Icon name="check" size={12} />}
                {name}
              </span>
            </span>
          ))}
        </div>
      )}
      <Shape shape={shape} />
    </div>
  );
}

/**
 * Rows of a list still arriving, inside a screen that is already drawn: the
 * activity trail, the assistant's history, what it has learned.
 */
export function LoadingRows({ count = 4, label }: { count?: number; label: string }) {
  return (
    <div className="fms-bone-list" role="status" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <Row key={i} order={i} wide={34 + ((i * 11) % 26)} />
      ))}
    </div>
  );
}

/** Which outline a screen waits behind. */
export function loadingShapeFor(screen: string): LoadingShape {
  if (screen === "dashboard") return "dashboard";
  if (screen === "add") return "form";
  if (screen === "insights") return "calendar";
  if (screen === "ai") return "chat";
  if (screen === "database" || screen === "activity" || screen === "bin" || screen === "statements") return "list";
  return "cards";
}
