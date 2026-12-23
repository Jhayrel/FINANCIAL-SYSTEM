/**
 * The Bin's own pieces, for the Bin screen, the chat and every place that
 * restores: the word for each kind, one removed thing opened, one as a row to
 * press, and the question asked before anything comes back.
 *
 * One question everywhere (owner, 11 November 2026: "add validation in
 * restoring data ... to avoid accidental clicking"): what comes back, each
 * balance before and after, safe to spend, what to look at first, and what
 * stays in the Bin and why. It was one long sentence for entries, another for
 * plans and a third for allocations, and none of them gave a figure to check.
 */

import { useMemo } from "react";

import { Icon } from "../components/Icon";
import { Alert, Button, FlowBadge, Money, StatusPill, type Flow as FlowTone } from "../components/primitives";
import { Sheet } from "../components/Sheet";
import { binFacts, BIN_KIND, restoreItems, whileInBin, type BinContext, type BinItem, type BinRowFacts, type BinState, type RestoreQuestion } from "../domain/binItems";
import type { Debt } from "../domain/debt";
import { ON_BEHALF } from "../domain/debtWords";
import type { Centavos } from "../domain/money";
import type { TransactionType } from "../domain/types";

const TONE: Record<TransactionType, FlowTone> = { Revenue: "revenue", Spending: "spending", Transfer: "transfer", Debt: "debt" };

/** What kind of thing it is. A plan has none: its own section holds nothing else. */
export function BinPill({ item, debts }: { item: BinItem; debts: readonly Debt[] }) {
  if (item.kind === "plan") return null;
  if (item.kind !== "entry") return <StatusPill status="none">{BIN_KIND[item.kind]}</StatusPill>;
  const behalf = item.entry.type === "Debt" && debts.some((d) => d.id === item.entry.debtId && d.form === "pass-through");
  return <FlowBadge flow={TONE[item.entry.type]} label={behalf ? ON_BEHALF : undefined} />;
}

/** One figure before and after. */
function Move({ label, before, after }: { label: string; before: Centavos; after: Centavos }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="fms-restore-move">
        <Money value={before} size="s" tone="var(--ink-3)" />
        <span aria-hidden className="fms-changes-arrow">
          →
        </span>
        <span className="sr-only">to</span>
        <Money value={after} size="s" tone={after < 0 ? "var(--over)" : undefined} />
      </dd>
    </div>
  );
}

/** Balances written out in the question before the rest are counted: it has to fit a phone. */
const MOVES = 4;

export function RestoreBody({ question: q }: { question: RestoreQuestion }) {
  const { wallets, safe } = q.effect;
  const only = q.things.length === 1 && q.more === 0 ? q.things[0] : undefined;
  return (
    <div className="fms-restore">
      {only ? (
        <p className="fms-restore-only">
          <span className="t-body">{only.detail}</span>
          <Money value={only.amount} />
        </p>
      ) : (
        <ul className="fms-restore-things">
          {q.things.map((t, i) => (
            <li key={i}>
              <span className="fms-restore-what">
                <span className="t-body fms-truncate">{t.name}</span>
                {t.detail && <span className="t-caption fms-truncate">{t.detail}</span>}
              </span>
              <Money value={t.amount} size="s" />
            </li>
          ))}
          {q.more > 0 && <li className="t-caption">and {q.more.toLocaleString("en-US")} more</li>}
        </ul>
      )}

      {wallets.length > 0 || safe ? (
        <dl className="fms-rowfacts fms-restore-moves">
          {wallets.slice(0, MOVES).map((m) => (
            <Move key={m.wallet} label={m.wallet} before={m.before} after={m.after} />
          ))}
          {wallets.length > MOVES && (
            <div>
              <dt>and {wallets.length - MOVES} more accounts</dt>
            </div>
          )}
          {safe && <Move label="Safe to spend" before={safe.before} after={safe.after} />}
        </dl>
      ) : (
        <p className="t-caption">Balances and safe to spend stay as they are.</p>
      )}

      {q.also.map((words) => (
        <p key={words} className="t-caption">
          {words}
        </p>
      ))}

      {q.checks.length > 0 && (
        <Alert status="warn" title="Before you restore">
          <Said lines={q.checks} />
        </Alert>
      )}
      {q.stays.length > 0 && (
        <Alert status="info" title={q.stays.length === 1 ? "One stays in the bin" : `${q.stays.length} stay in the bin`}>
          <Said lines={q.stays} />
        </Alert>
      )}
    </div>
  );
}

/** One line, or a short list of them. */
function Said({ lines }: { lines: readonly string[] }) {
  if (lines.length === 1) return <>{lines[0]}</>;
  return (
    <ul className="fms-restore-said">
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

/** Where to go to make room for something that cannot come back as it is. */
export type BinPlace = "budget" | "categories";

/** An allocation whose kind left the list is put right in Settings; anything else that cannot come back, on Budget. */
export function placeFor(item: BinItem, ctx: Pick<BinContext, "reference">): BinPlace {
  if (item.kind !== "allocation") return "budget";
  const kind = item.line.kind.trim().toLowerCase();
  const { spendingTypes, bills, subscriptions } = ctx.reference;
  const known = spendingTypes.some((t) => t.name.trim().toLowerCase() === kind) || [...bills, ...subscriptions].some((n) => n.trim().toLowerCase() === kind);
  return known ? "budget" : "categories";
}

/** A plan, an allocation, a limit or a budget in the Bin, opened. An entry opens in its own sheet (`EntrySheet`). */
export function BinSheet({
  item,
  state,
  ctx,
  dialog,
  over = false,
  onClose,
  onRestore,
  onGo,
}: {
  item: BinItem;
  state: BinState;
  ctx: BinContext;
  /** In the middle of a computer's screen, not along its bottom edge. */
  dialog: boolean;
  /** Above the floating chat, when it was opened from there. */
  over?: boolean;
  onClose: () => void;
  onRestore: (keys: readonly string[]) => void;
  onGo: (place: BinPlace) => void;
}) {
  const refused = useMemo(() => restoreItems([item.key], state, ctx, "").refused[0]?.why, [item, state, ctx]);
  const place = placeFor(item, ctx);
  return (
    <Sheet
      dialog={dialog}
      over={over}
      title={item.title}
      subtitle={`${item.kind === "entry" ? "Entry" : BIN_KIND[item.kind]}, ${item.removedWords}`}
      onClose={onClose}
      actions={
        refused ? (
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              onGo(place);
            }}
          >
            {place === "budget" ? "Open Budget" : "Open Settings"}
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              onRestore([item.key]);
            }}
          >
            Restore
          </Button>
        )
      }
    >
      {refused && (
        <Alert status="warn" title="It cannot come back as things are">
          {refused}
        </Alert>
      )}
      <dl className="fms-rowfacts">
        {binFacts(item, ctx, state.transactions).map((f) => (
          <div key={f.label} className={f.long ? "fms-rowfacts-long" : undefined}>
            <dt>{f.label}</dt>
            <dd>{f.amount !== undefined ? <Money value={f.amount} /> : f.value}</dd>
          </div>
        ))}
      </dl>
      <p className="t-caption fms-entrystory">{whileInBin(item)}</p>
    </Sheet>
  );
}

/**
 * Where removed things went, said quietly under the list they were taken off.
 *
 * The Planner had a Removed tab and Budget a Removed fold, each a second bin
 * beside the real one (owner, 22 December 2026: "put all things removed or
 * deleted here ... so all bin is here"). One line now, and one press to them.
 */
export function InTheBin({ children, onOpen }: { children: string; onOpen: () => void }) {
  return (
    <p className="t-caption fms-inbin">
      <span>{children}</span>
      <button type="button" className="t-caption fms-linkbtn" onClick={onOpen}>
        Open the Bin
      </button>
    </p>
  );
}

/** A plan, an allocation or a limit as a row to press, in the chat: drawn as an entry's row is (`EntryRow`). */
export function BinRow({ item, note, onOpen }: { item: BinRowFacts; note?: string | undefined; onOpen: () => void }) {
  return (
    <button type="button" className="fms-entryrow" onClick={onOpen}>
      <span className="fms-entryrow-what">
        <span className="t-body-strong">{item.title}</span>
        <span className="t-micro fms-entryrow-more">{[item.kind === "entry" ? "" : BIN_KIND[item.kind], item.detail].filter(Boolean).join(" · ")}</span>
        {note && <span className="t-micro fms-entryrow-note">{note}</span>}
      </span>
      <Money value={item.amount} size="s" />
      <Icon name="chevronRight" size={16} />
    </button>
  );
}
