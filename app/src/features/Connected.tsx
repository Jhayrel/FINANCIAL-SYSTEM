/**
 * What is connected to a name in Settings, and the field that renames it.
 *
 * 29 December 2026, the owner: "WHAT ARE NEED TO CONSIDER LIKE IF I RENAME
 * WHAT WILL BE CONNECTED AND AFFEECTED". The question before a rename or an
 * archive lists it: entries, plans, allocations, debts, goals. Worked out by
 * `domain/connected.ts`; nothing here saves.
 */

import { useEffect, useId, useState } from "react";

import { Field, TextInput } from "../components/forms";
import { Button } from "../components/primitives";
import type { Connection } from "../domain/connected";

/** One line each: what it is on the left, how many or which on the right. */
export function ConnectedList({ rows }: { rows: readonly Connection[] }) {
  if (rows.length === 0) return null;
  return (
    <dl className="fms-connected">
      {rows.map((r) => (
        <div key={r.what}>
          <dt className="t-caption">{r.what}</dt>
          <dd className="t-body">{r.says}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The words of a rename or an archive, then what it reaches. */
export function ConnectedBody({ words, rows }: { words: string; rows: readonly Connection[] }) {
  return (
    <>
      <p style={{ margin: 0 }}>{words}</p>
      <ConnectedList rows={rows} />
    </>
  );
}

/** A name that can be changed where it is read: the button appears once it is different. */
export function NameField({
  name,
  label = "Name",
  start,
  problem,
  onRename,
}: {
  name: string;
  label?: string;
  /** A new name already said in the chat, waiting in the box. */
  start?: string | undefined;
  /** Why it cannot take this name, or null when it can. */
  problem: (next: string) => string | null;
  /** Asks first; true once it is done. */
  onRename: (next: string) => Promise<boolean>;
}) {
  const id = useId();
  const [typed, setTyped] = useState(name);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setTyped(start || name);
    setError(null);
  }, [name, start]);
  const changed = typed.trim() !== name.trim();
  const save = async (): Promise<void> => {
    if (!changed) return;
    const why = problem(typed);
    setError(why);
    if (!why) await onRename(typed.trim().replace(/\s+/g, " "));
  };
  return (
    <Field label={label} htmlFor={id} error={error ?? undefined}>
      <div className="fms-namefield">
        <TextInput
          id={id}
          value={typed}
          maxLength={80}
          invalid={error !== null}
          onChange={(v) => {
            setTyped(v);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
        />
        {changed && (
          <>
            <Button size="sm" variant="primary" onClick={() => void save()}>
              Rename
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setTyped(name);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </>
        )}
      </div>
    </Field>
  );
}
