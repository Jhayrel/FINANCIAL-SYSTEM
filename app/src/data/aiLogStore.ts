/**
 * Writing and reading what the assistant did.
 *
 * The third store, and deliberately the same shape as the other two: append
 * only, a failure that cannot reach the caller, and an in-memory fallback
 * when there is no session. Three stores behaving identically are one thing
 * to understand.
 *
 * Nothing here holds a picture. `domain/aiLog.ts` writes a description of a
 * file and never its bytes, so this collection stays small enough to read
 * whole.
 */

import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, setDoc, where } from "firebase/firestore";

import { readAllNewestFirst } from "./readAll";

import { firestore } from "./firebase";
import { countReads, noteError } from "./usage";
import { byNewest, type AiEvent } from "../domain/aiLog";
import { PAPER_FIELD } from "../domain/paperMemory";

/** Enough to learn from and to scan. The rest stays in the database. */
const PAGE = 400;

const path = (uid: string): string => `users/${uid}/ai`;

const memory: AiEvent[] = [];

/**
 * Whether the last write actually landed, and why it did not.
 *
 * ── Why this exists ───────────────────────────────────────────────────────
 *
 * Every caller writes this log the same way: `record(event).catch(() => {})`.
 * That is deliberate and stays. A ledger write that succeeded must not report
 * an error because its audit entry did not, or the owner is told their money
 * did not save when it did.
 *
 * But swallowed silently, the whole thing became unanswerable. "Is the
 * assistant saving to the database?" had no way to be checked from inside the
 * app: a denied write and a successful one looked identical, and the panel
 * that shows the history reads from the same store, so it showed the same
 * numbers either way.
 *
 * So the failure is still swallowed, and now it is also recorded. Settings
 * asks `aiLogHealth()` and says so on screen. Nothing here throws.
 */
let lastFailure: string | null = null;
let writes = 0;
let failures = 0;

export interface AiLogHealth {
  /** Where the writes are going. */
  readonly target: "firestore" | "this browser only";
  readonly writes: number;
  readonly failures: number;
  /** The most recent failure, in words worth showing. */
  readonly lastFailure: string | null;
}

export function aiLogHealth(uid: string | null): AiLogHealth {
  return {
    target: uid ? "firestore" : "this browser only",
    writes,
    failures,
    lastFailure,
  };
}

/** Denied is the one worth naming: it has a fix, and the fix is one command. */
const explain = (e: unknown): string => {
  const why = e instanceof Error ? e.message : String(e);
  return /permission|insufficient/i.test(why)
    ? "Denied by the database rules. They are not deployed yet: npx firebase deploy --only firestore:rules"
    : why;
};

export interface AiLogStore {
  record(event: AiEvent): Promise<void>;
  recent(): Promise<AiEvent[]>;
  /** Every event there is, newest first, for a backup (`readAll.ts`). */
  everything(): Promise<AiEvent[]>;
  /**
   * The same, read from the server once a session. Each chat panel read
   * the last 400 events every time it opened, for the corrections it learns
   * from; they change only when the owner corrects a card, and those are
   * added to what the panel holds as they happen.
   */
  recentOnce(): Promise<AiEvent[]>;
  /**
   * The papers the owner taught (`domain/paperMemory.ts`), all of them,
   * however far back: they are what the paper reader is trained on, and
   * the last 400 events of everything else would push them out.
   */
  papers(): Promise<AiEvent[]>;
  /**
   * Every correction the owner ever made, kept up to date as they are made
   * on any device: what the assistant learns from. Read from the last 400
   * events of everything, a correction older than that was forgotten (in
   * the 25 October 2026 backup, everything before 13 October), and one made
   * on the phone was not known on the computer until it reloaded.
   */
  subscribeCorrections(onChange: (events: AiEvent[]) => void): () => void;
}

/** Who is listening for corrections without an account, and what they hear. */
const told = new Set<(events: AiEvent[]) => void>();
const edited = (): AiEvent[] => memory.filter((e) => e.action === "edited");

/** The session's one read, per account. */
const onceBy = new Map<string, Promise<AiEvent[]>>();

export function aiLogStore(uid: string | null): AiLogStore {
  if (!uid) {
    return {
      async record(event) {
        memory.unshift(event);
        memory.splice(PAGE);
        writes += 1;
        // A change made this minute is known at once, as the signed-in store's own listener has it.
        if (event.action === "edited") for (const tell of told) tell(edited());
      },
      async recent() {
        return [...memory].sort(byNewest);
      },
      async recentOnce() {
        return [...memory].sort(byNewest);
      },
      async everything() {
        return [...memory].sort(byNewest);
      },
      async papers() {
        return memory.filter((e) => e.field === PAPER_FIELD);
      },
      subscribeCorrections(onChange) {
        told.add(onChange);
        onChange(edited());
        return () => told.delete(onChange);
      },
    };
  }

  const db = firestore();

  return {
    async record(event) {
      if (!db) {
        failures += 1;
        lastFailure = "Firebase is not configured in this build.";
        return;
      }
      const { id, ...fields } = event;
      const document = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined),
      );
      try {
        await setDoc(doc(collection(db, path(uid)), id), document);
        writes += 1;
        lastFailure = null;
      } catch (e) {
        /**
         * Recorded, then rethrown.
         *
         * The caller still swallows it, which is right: an audit entry that
         * did not save must not make a saved transaction look unsaved. This
         * only makes sure the failure is knowable afterwards instead of
         * vanishing between the two.
         */
        failures += 1;
        lastFailure = explain(e);
        throw e;
      }
    },

    async recent() {
      if (!db) return [];
      try {
        const snapshot = await getDocs(
          query(collection(db, path(uid)), orderBy("at", "desc"), limit(PAGE)),
        );
        if (!snapshot.metadata.fromCache) countReads(snapshot.size);
        return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as AiEvent).sort(byNewest);
      } catch (e) {
        noteError(e, "reads");
        throw e;
      }
    },

    async everything() {
      if (!db) return [];
      try {
        const all = await readAllNewestFirst(db, path(uid));
        countReads(all.length);
        return all.map((d) => ({ id: d.id, ...d.data }) as AiEvent).sort(byNewest);
      } catch (e) {
        noteError(e, "reads");
        throw e;
      }
    },

    async papers() {
      if (!db) return [];
      try {
        // One field, one value: the index Firestore keeps for every field, so nothing has to be deployed.
        const snapshot = await getDocs(query(collection(db, path(uid)), where("field", "==", PAPER_FIELD), limit(500)));
        if (!snapshot.metadata.fromCache) countReads(snapshot.size);
        return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as AiEvent);
      } catch (e) {
        noteError(e, "reads");
        return [];
      }
    },

    subscribeCorrections(onChange) {
      if (!db) {
        onChange([]);
        return () => {};
      }
      // One field, one value: the index Firestore keeps for every field, so nothing has to be deployed.
      return onSnapshot(
        query(collection(db, path(uid)), where("action", "==", "edited"), limit(2000)),
        (snapshot) => {
          if (!snapshot.metadata.fromCache) countReads(snapshot.docChanges().length);
          onChange(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as AiEvent));
        },
        (e) => noteError(e, "reads"),
      );
    },

    recentOnce() {
      const held = onceBy.get(uid);
      if (held) return held;
      const read = this.recent().catch((e: unknown) => {
        // A failed read is tried again next time rather than remembered as empty.
        onceBy.delete(uid);
        throw e;
      });
      onceBy.set(uid, read);
      return read;
    },
  };
}
