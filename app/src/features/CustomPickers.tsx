/**
 * What goes in a custom statement: the kinds, the accounts, the debts.
 *
 * Three chips in the same row as the statement and its months. Each offers
 * what the period holds, with how many rows that is given the other two
 * (`domain/customStatement.ts`): a kind the chosen account has none of stays
 * on the list at 0, so changing one before the other is never a dead end. The
 * debts are asked for only once something of a debt is chosen.
 */

import { useMemo, type ReactNode } from "react";

import { PickChip } from "../components/PickChip";
import { accountGroups, type Account } from "../domain/accounts";
import {
  accountCounts,
  accountsWords,
  asksAccount,
  asksDebt,
  customContext,
  customReader,
  debtChoices,
  debtsWords,
  picksNothing,
  tickOf,
  togglePick,
  whatChoices,
  whatWords,
  type CustomPick,
} from "../domain/customStatement";
import type { Debt } from "../domain/debt";
import type { ReferenceLists, Transaction } from "../domain/types";

const SAVINGS = "all-savings";

const toggled = (list: readonly string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function CustomPickers({
  pick,
  onPick,
  rows,
  reference,
  accounts,
  debts,
  said,
}: {
  pick: CustomPick;
  onPick: (pick: CustomPick) => void;
  /** The rows of the period, before anything is chosen. */
  rows: readonly Transaction[];
  reference: ReferenceLists;
  accounts: readonly Account[];
  debts: readonly Debt[];
  /** What the choice comes to: its rows and its totals. */
  said: ReactNode;
}) {
  const ctx = useMemo(() => customContext(reference, debts), [reference, debts]);

  const what = useMemo(
    () => whatChoices(rows, pick, ctx).map((o) => ({ ...o, tick: tickWord(tickOf(pick, o.id)) })),
    [rows, pick, ctx],
  );

  const places = useMemo(() => {
    const count = accountCounts(rows, pick, ctx);
    const listed = [...reference.wallets, ...reference.savings];
    const names = [...listed.filter((n) => count.has(n)), ...[...count.keys()].filter((n) => !listed.includes(n))];
    const { options, groups } = accountGroups(names, accounts, reference);
    const each = options.map((n) => ({ id: n, label: n, group: groups[n], count: count.get(n) ?? 0, tick: pick.accounts.includes(n) ? ("on" as const) : ("off" as const) }));
    // "Interest in savings": all of them at once, when there is more than one.
    if (ctx.savings.length < 2) return each;
    const read = customReader({ ...pick, accounts: ctx.savings }, ctx);
    const some = ctx.savings.some((n) => pick.accounts.includes(n));
    const all = ctx.savings.every((n) => pick.accounts.includes(n));
    return [{ id: SAVINGS, label: "All savings accounts", group: undefined, count: rows.filter((t) => read(t) !== null).length, tick: all ? ("on" as const) : some ? ("part" as const) : ("off" as const) }, ...each];
  }, [rows, pick, ctx, reference, accounts]);

  const owed = useMemo(
    () => (asksDebt(pick) ? debtChoices(rows, pick, ctx).map((o) => ({ ...o, tick: pick.debts.includes(o.id) ? ("on" as const) : ("off" as const) })) : []),
    [rows, pick, ctx],
  );

  const toggleAccount = (id: string): void => {
    if (id !== SAVINGS) return onPick({ ...pick, accounts: toggled(pick.accounts, id) });
    const others = pick.accounts.filter((a) => !ctx.savings.includes(a));
    onPick({ ...pick, accounts: ctx.savings.every((n) => pick.accounts.includes(n)) ? others : [...others, ...ctx.savings] });
  };

  return (
    <>
      <PickChip
        label="What goes in"
        words={whatWords(pick)}
        none="Everything"
        on={pick.what.length > 0 || (pick.except ?? []).length > 0}
        options={what}
        onToggle={(id) => onPick(togglePick(pick, id))}
        onNone={() => onPick({ what: [], accounts: pick.accounts, debts: pick.debts })}
        said={said}
        wide
        startOpen={picksNothing(pick)}
      />
      {/* What a lender adds is in no account, so there is nothing to choose for it. */}
      {asksAccount(pick) && (
        <PickChip
          label="Which accounts"
          words={accountsWords(pick, ctx)}
          none="Every account"
          on={pick.accounts.length > 0}
          options={places}
          onToggle={toggleAccount}
          onNone={() => onPick({ ...pick, accounts: [] })}
          said={said}
        />
      )}
      {owed.length > 0 && (
        <PickChip
          label="Which debts"
          words={debtsWords(pick, ctx)}
          none="Every debt"
          on={pick.debts.length > 0}
          options={owed}
          onToggle={(id) => onPick({ ...pick, debts: toggled(pick.debts, id) })}
          onNone={() => onPick({ ...pick, debts: [] })}
          said={said}
        />
      )}
    </>
  );
}

/** Under a whole part that is ticked, what is in it shows ticked too. */
const tickWord = (t: ReturnType<typeof tickOf>): "on" | "part" | "off" => (t === "within" ? "on" : t);
