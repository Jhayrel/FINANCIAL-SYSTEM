/**
 * Coderview: the whole database as plain text, for debugging.
 *
 * ╔═══════════════════════════════════════════════════════════════════════╗
 * ║  TEMPORARY. DELETE THIS FILE WHEN THE SYSTEM IS DONE.                 ║
 * ║                                                                       ║
 * ║  Added 2026-08-31 to read the assistant's own record while fixing     ║
 * ║  the assistant. It is a debugging tool, not a feature, and it should  ║
 * ║  not outlive the debugging.                                           ║
 * ║                                                                       ║
 * ║  The removal is six steps and cannot break a screen:                  ║
 * ║  docs/11-CODERVIEW-IS-TEMPORARY.md                                    ║
 * ╚═══════════════════════════════════════════════════════════════════════╝
 *
 * ── What this is for ──────────────────────────────────────────────────────
 *
 * The assistant keeps a record of everything it proposed and everything you
 * did about it, in `users/{uid}/ai`. That record is the only honest answer to
 * "why does it keep getting this wrong": it holds the sentences you typed,
 * what it guessed, and what you changed the guess to. None of it is reachable
 * without your signed-in session, so there was no way to read it while fixing
 * the thing it describes.
 *
 * This screen reads every collection the app has and prints them, unpaged and
 * unsummarised, so the whole database can be handed to whoever is debugging.
 *
 * ── Reached by URL, not by a nav item ─────────────────────────────────────
 *
 *     http://localhost:5173/?coderview
 *
 * It is a debugging tool, not a feature. It is not in the sidebar, it has no
 * design, and nothing here writes: every read is a read.
 *
 * ── Why it is safe to have, and how to keep it that way ───────────────────
 *
 * The dump contains your entire financial history. It is therefore:
 *
 *   - never written to disk by the app. You save it yourself, deliberately,
 *     with the button, into a folder that git ignores.
 *   - scrubbed of anything key-shaped on the way out, as a backstop. No key
 *     should ever be in Firestore (CLAUDE.md §2 puts them in server-side
 *     environment secrets), so a hit here is a bug worth knowing about, and
 *     the scrub means finding out does not publish it.
 *   - readable only by you. The Firestore rules allow exactly one account,
 *     so a signed-out browser at this URL sees the sign-in screen like every
 *     other one.
 *
 * The suggested place to save it is `MY THINGS/CODERVIEW/`, because that
 * whole folder is in `.gitignore`, which makes an accidental commit
 * impossible rather than merely unlikely.
 */

import { useEffect, useState } from "react";

import { collection, doc, getDoc, getDocs, getDocsFromCache } from "firebase/firestore";

import { firestore } from "../data/firebase";
import { activityStore } from "../data/activityStore";
import { chatStore } from "../data/chatStore";
import { aiLogStore } from "../data/aiLogStore";
import { correctionsFrom, lessonSource, type AiEvent } from "../domain/aiLog";
import { Alert, Button } from "../components/primitives";

/**
 * Every path the app writes to.
 *
 * Named explicitly because the web SDK cannot list subcollections: only the
 * admin SDK can, and this runs in your browser with your own credentials
 * rather than a service account. The list is checked against
 * `firestore.rules` by `coderview.test.ts`, so a seventh collection added
 * later fails a test instead of quietly going missing from the dump.
 */
export const COLLECTIONS = [
  "transactions",
  "meta",
  "activity",
  "chat",
  "ai",
  "budgets",
] as const;

/**
 * Anything shaped like a credential, on the way out.
 *
 * A backstop, not a policy. CLAUDE.md §2 is the policy: keys live in
 * server-side environment secrets and never in the database. If one of these
 * ever matches, the dump says so in the header and the value does not leave
 * the browser.
 */
const KEY_SHAPED =
  /\b(sk-or-v1-[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9]{8,}|sk-[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{20,}|Bearer\s+[A-Za-z0-9._-]{20,})/g;

let scrubbed = 0;

const scrub = (text: string): string =>
  text.replace(KEY_SHAPED, () => {
    scrubbed += 1;
    return "[REDACTED CREDENTIAL]";
  });

interface Dumped {
  readonly name: string;
  readonly docs: readonly { readonly id: string; readonly data: Record<string, unknown> }[];
  /** Why this one is missing, when it is. */
  readonly failed?: string;
  /** Said above the documents, when they came from somewhere other than a fresh read. */
  readonly note?: string;
}

/**
 * Read one collection whole. No limit, no ordering: this is a dump.
 *
 * Each collection carries its own failure rather than throwing, because the
 * commonest failure by far is one collection being denied while the rest are
 * fine: `activity`, `chat` and `ai` need rules that may not be deployed yet.
 * One throw would lose the five that worked, and the file would say nothing
 * about why. A named denial is a diagnosis; an empty file is a mystery.
 */
/**
 * How long a collection's read may take before the copy on this device is used.
 *
 * 27 September 2026: the owner's saved dump was the single word "Reading…".
 * A read from the server has no time limit of its own, and on a phone with
 * patchy signal it can simply never answer, so the screen waited forever
 * and Copy all copied the placeholder. Now each read gives up after this
 * long, falls back to what this device has saved, and says so.
 */
const SERVER_WAIT_MS = 20_000;

/** A promise that gives up, as `null`, after `ms`. */
const within = <T,>(ms: number, work: Promise<T>): Promise<T | null> =>
  Promise.race([work, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

async function readAll(uid: string, name: string): Promise<Dumped> {
  const db = firestore();
  if (!db) return { name, docs: [], failed: "Firebase is not configured in this build." };
  const docsOf = (snapshot: { docs: readonly { id: string; data: () => unknown }[] }) =>
    snapshot.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
  try {
    const ref = collection(db, `users/${uid}/${name}`);
    const snapshot = await within(SERVER_WAIT_MS, getDocs(ref));
    if (snapshot) return { name, docs: docsOf(snapshot) };
    try {
      const saved = await getDocsFromCache(ref);
      return {
        name,
        docs: docsOf(saved),
        note: `The server did not answer within ${SERVER_WAIT_MS / 1000} seconds, so this is the copy saved on this device. It can be behind the database.`,
      };
    } catch {
      return {
        name,
        docs: [],
        failed: `No answer from the server within ${SERVER_WAIT_MS / 1000} seconds, and nothing of it is saved on this device. Check the connection and open this page again.`,
      };
    }
  } catch (e) {
    /*
     * The error as Firestore gave it, code and all. Every refusal used to
     * read "the rules for this collection are not deployed", and on 27
     * September 2026 it said so of transactions and budgets while the app,
     * under the same rule, was reading both. A guessed cause sends the fix
     * the wrong way; the real one says where to look.
     */
    const code = (e as { code?: unknown }).code;
    const why = e instanceof Error ? e.message : String(e);
    return {
      name,
      docs: [],
      failed: `Refused${typeof code === "string" ? ` (${code})` : ""}: ${why}${
        code === "permission-denied" ? " If the app itself cannot read it either, the rules need deploying: npx firebase deploy --only firestore:rules" : ""
      }`,
    };
  }
}

/**
 * A collection the app already holds, in place of a read that failed.
 *
 * The ledger and the budgets are loaded by the app's own listeners before
 * this screen opens, so a refused read here need not leave the file without
 * them: the copy the app is working from is exactly what a diagnosis needs,
 * and the header says where it came from and why.
 */
function orLocal(dump: Dumped, local: LocalData): Dumped {
  if (!dump.failed) return dump;
  const note = `The fresh read failed, so this is the copy the app loaded and is showing. ${dump.failed}`;
  if (dump.name === "transactions" && local.transactions.length > 0) {
    return { name: dump.name, note, docs: local.transactions.map((v) => ({ id: idOf(v), data: v as Record<string, unknown> })) };
  }
  if (dump.name === "budgets" && Object.keys(local.budgets).length > 0) {
    return {
      name: dump.name,
      note,
      docs: Object.entries(local.budgets).map(([year, budget]) => ({ id: year, data: budget as Record<string, unknown> })),
    };
  }
  return dump;
}

const idOf = (v: unknown): string => {
  const record = v as { id?: unknown };
  return typeof record.id === "string" ? record.id : "(no id)";
};

/**
 * The training view: what it has learned, and what it is still getting wrong.
 *
 * ── Why this is the point of the whole screen ─────────────────────────────
 *
 * Counting how often it was right says whether to worry. It does not say what
 * to change. This section is the material you would actually train on:
 *
 *   LEARNED     the lookups it has built from your corrections, which is the
 *               entire memory it carries between sessions
 *   CORRECTED   every pair, so a wrong lesson can be spotted
 *   REJECTED    cards it produced that you threw away, with the sentence that
 *               produced them. These are the failures nobody corrected, so
 *               they teach it nothing and repeat forever
 *   OVERRIDDEN  cards it warned were duplicates and you added anyway. A
 *               warning overridden every time is a warning that is wrong
 *   SILENT      messages that produced no card and no answer at all. The
 *               worst kind, because they look like nothing happened
 *
 * Rejections and silences are the ones that matter most. A correction is a
 * fault already being fixed; a rejection and a silence are faults still
 * running.
 */
function scoreAi(docs: readonly { readonly data: Record<string, unknown> }[], known: readonly string[] = []): string[] {
  const str = (v: unknown): string => (typeof v === "string" ? v : "");
  const events = [...docs.map((d) => d.data)].sort((a, b) =>
    str(a["at"]) < str(b["at"]) ? -1 : 1,
  );

  const count = (action: string): number =>
    events.filter((e) => str(e["action"]) === action).length;

  const proposed = count("proposed");
  const accepted = count("accepted");
  const edited = count("edited");
  const rejected = count("rejected");
  const decided = accepted + edited + rejected;
  const rate = decided > 0 ? `${Math.round((accepted / decided) * 100)}%` : "n/a";

  /**
   * What it carries between sessions, by the reader the assistant uses
   * (`correctionsFrom`). A copy of it here kept listing row summaries and
   * "//fix this" notes as lessons after the reader had learned to skip them
   * (28 September 2026), so the file showed lessons the app no longer used.
   */
  // With the names the app holds already, as the chat reads it: without them two lessons it never uses were listed (23 December 2026).
  const learned = correctionsFrom(events as unknown as AiEvent[], "item", known);
  const pairs: string[] = [];
  const byField = new Map<string, number>();

  for (const e of events) {
    if (str(e["action"]) !== "edited") continue;
    const field = str(e["field"]) || "(unnamed)";
    byField.set(field, (byField.get(field) ?? 0) + 1);
    const from = str(e["proposed"]).trim();
    const to = str(e["corrected"]).trim();
    pairs.push(
      `    ${str(e["at"]).slice(0, 16).replace("T", " ")}  ${field}: ${from || "(blank)"} -> ${
        to || "(blank)"
      }`,
    );
  }

  /**
   * Cards you threw away, and the sentence behind each one.
   *
   * A rejection is the assistant being wrong and nobody telling it what the
   * right answer was, so it will make the same guess again tomorrow. Paired
   * with what was said just before it, they are the clearest list of what to
   * fix next.
   */
  const thrownAway: string[] = [];
  for (let i = 0; i < events.length; i += 1) {
    const e = events[i];
    if (!e || str(e["action"]) !== "rejected") continue;
    let said = "";
    for (let j = i - 1; j >= 0 && j > i - 12; j -= 1) {
      const earlier = events[j];
      if (earlier && str(earlier["action"]) === "asked" && str(earlier["text"])) {
        said = str(earlier["text"]);
        break;
      }
    }
    thrownAway.push(
      `    ${str(e["entry"]) || "(no entry)"}${said ? `   [said: ${said.slice(0, 90)}]` : ""}`,
    );
  }

  /**
   * Duplicate warnings, and what was done about them.
   *
   * A card can now say "this is already in the ledger as #0493" with the
   * fields that agree. That warning is only worth having if it is right, and
   * the only way to know is to count how often it was overridden: one the
   * owner adds anyway every single time is a warning that is wrong about
   * something, and it should be tightened rather than left to be ignored.
   *
   * Recorded on the accepted event, so this reads what actually happened
   * rather than what was shown.
   */
  const overridden: string[] = [];
  for (const e of events) {
    if (!e || str(e["action"]) !== "accepted") continue;
    const note = str(e["text"]);
    if (!note.startsWith("Added over a duplicate warning")) continue;
    overridden.push(
      `    ${str(e["at"]).slice(0, 16).replace("T", " ")}  ${str(e["entry"])}`,
    );
    overridden.push(`      ${note.replace("Added over a duplicate warning: ", "")}`);
  }

  /**
   * Messages that produced nothing at all.
   *
   * No card, no answer, no chart. From the outside it looks like the app
   * ignored you, and it is the failure least likely to be reported, because
   * there is nothing on screen to point at.
   */
  const silent: string[] = [];
  for (let i = 0; i < events.length; i += 1) {
    const e = events[i];
    if (!e || str(e["action"]) !== "asked" || !str(e["text"])) continue;
    let answered = false;
    for (let j = i + 1; j < events.length && j < i + 4; j += 1) {
      const later = events[j];
      const a = later ? str(later["action"]) : "";
      if (a === "answered" || a === "proposed") answered = true;
      if (a === "asked") break;
    }
    if (!answered) silent.push(`    ${str(e["at"]).slice(5, 16).replace("T", " ")}  ${str(e["text"]).slice(0, 92)}`);
  }

  const last = (list: string[], n: number): string[] =>
    list.length <= n ? list : [`    ... ${list.length - n} earlier, newest ${n} shown`, ...list.slice(-n)];

  return [
    "── How the assistant is doing ──────────────────────────────────────────",
    "",
    `  asked      ${count("asked")}`,
    `  answered   ${count("answered")}`,
    `  uploaded   ${count("uploaded")}`,
    `  proposed   ${proposed}`,
    `  accepted   ${accepted}`,
    `  edited     ${edited}      <- corrections`,
    `  rejected   ${rejected}`,
    `  cleared    ${count("cleared")}`,
    "",
    `  Accepted as proposed: ${rate} of ${decided} decided cards.`,
    "",
    "── What it has learned ─────────────────────────────────────────────────",
    "",
    "  The lookups it carries between sessions. Empty means it has learned",
    "  nothing, whatever the correction count says: only item corrections",
    "  build this, and only when they map one phrase onto a different item.",
    "",
    ...(learned.size === 0
      ? ["    nothing yet"]
      : [...learned.entries()].map(([from, to]) => {
          const source = lessonSource(events as unknown as AiEvent[], "item", from);
          return `    "${from}" means ${to}${source ? ` (${source})` : ""}`;
        })),
    "",
    "  Corrections by field, worst first:",
    ...(byField.size === 0
      ? ["    none recorded"]
      : [...byField.entries()].sort((a, b) => b[1] - a[1]).map(([f, n]) => `    ${f.padEnd(14)} ${n}`)),
    "",
    "  Every correction, in full:",
    ...(pairs.length === 0 ? ["    none recorded"] : last(pairs, 40)),
    "",
    "── Thrown away, and never corrected ────────────────────────────────────",
    "",
    "  It was wrong and nobody told it the right answer, so it will guess the",
    "  same thing again. This is the list to fix next.",
    "",
    ...(thrownAway.length === 0 ? ["    none"] : last(thrownAway, 30)),
    "",
    "── Added over a duplicate warning ──────────────────────────────────────",
    "",
    "  The card said this row was already in the ledger, and it was added",
    "  anyway. Sometimes that is right: people do buy the same lunch twice.",
    "  A warning overridden every time is a warning that is wrong, and the",
    "  rule behind it should be tightened rather than left to be ignored.",
    "",
    ...(overridden.length === 0 ? ["    none"] : last(overridden, 30)),
    "",
    "── Said, and nothing happened ──────────────────────────────────────────",
    "",
    "  No card, no answer, no chart. The failure least likely to get reported,",
    "  because there is nothing on screen to point at.",
    "",
    ...(silent.length === 0 ? ["    none"] : last(silent, 40)),
    "",
  ];
}

/**
 * Did a photo leave anything behind.
 *
 * ── Why this deserves its own line ────────────────────────────────────────
 *
 * A picture is never stored, deliberately, so the description written beside
 * the message is the only thing that can come back after a refresh. The owner
 * reported three times that it did not, and there was no way to tell from the
 * outside whether the code was wrong, the database rule was refusing the
 * field, or the browser was running an older bundle.
 *
 * Counting the messages that actually carry one answers it in a line. Zero
 * carrying it while photos were uploaded means the write is being lost, and
 * the build stamp above says which code was doing the losing.
 */
function photoLines(dumps: readonly Dumped[]): string[] {
  const chat = dumps.find((d) => d.name === "chat");
  const ai = dumps.find((d) => d.name === "ai");
  if (!chat || chat.failed) return [];

  const withFiles = chat.docs.filter((d) => Array.isArray(d.data["files"])).length;
  const blank = chat.docs.filter(
    (d) => d.data["role"] === "you" && d.data["text"] === "" && !Array.isArray(d.data["files"]),
  ).length;
  const uploads =
    ai && !ai.failed ? ai.docs.filter((d) => d.data["action"] === "uploaded").length : 0;

  return [
    "  Photos, which are described and never stored:",
    `    ${uploads} upload${uploads === 1 ? "" : "s"}, ${withFiles} message${
      withFiles === 1 ? "" : "s"
    } carrying a description, ${blank} that came back blank`,
    ...(uploads > 0 && withFiles === 0
      ? [
          "    Nothing carries one. Either the build above predates the fix,",
          "    or the database rule is refusing the `files` field.",
        ]
      : []),
    "",
  ];
}

/**
 * What this bundle is, without assuming the build defined it.
 *
 * Vite replaces these at build time. A test importing this module has no such
 * replacement, so both are read defensively rather than referenced directly.
 */
const buildCommit = (): string =>
  typeof __BUILD_COMMIT__ === "string" ? __BUILD_COMMIT__ : "unknown";

const buildAt = (): string => (typeof __BUILD_AT__ === "string" ? __BUILD_AT__ : "unknown");

/** The whole thing as one text file. */
function render(uid: string, dumps: readonly Dumped[], known: readonly string[]): string {
  const nl = String.fromCharCode(10);
  const ai = dumps.find((d) => d.name === "ai");

  const lines: string[] = [
    "CODERVIEW",
    `Taken ${new Date().toISOString()}`,
    `Account ${uid}`,
    /**
     * Which bundle produced this.
     *
     * A fix was pushed, the tests passed, and the same sentence failed again
     * on the phone. There was no way to tell from the outside whether the fix
     * was wrong or whether the browser was running an older bundle, and those
     * are two completely different problems. This makes it one line.
     */
    `Build ${buildCommit()}, built ${buildAt()}`,
    "",
    "Every collection this app writes to, whole and unpaged. Nothing is",
    "summarised away. This file holds a complete financial history: keep it",
    "out of git and off any service.",
    "",
    "── Contents ────────────────────────────────────────────────────────────",
    "",
    ...dumps.map(
      (d) => `  ${d.name.padEnd(14)} ${d.failed ? "COULD NOT READ" : `${d.docs.length} documents`}`,
    ),
    "",
    ...(dumps.some((d) => d.failed)
      ? [
          "  Some collections could not be read, so this dump is incomplete.",
          "  Each one says why in its own section below.",
          "",
        ]
      : []),
    ...photoLines(dumps),
    ...(ai?.failed
      ? [
          "── How the assistant is doing ──────────────────────────────────────────",
          "",
          `  Cannot say: ${ai.failed}`,
          "",
        ]
      : ai
        ? scoreAi(ai.docs, known)
        : []),
  ];

  for (const dump of dumps) {
    lines.push(
      `── ${dump.name} (${dump.failed ? "unreadable" : dump.docs.length}) ${"─".repeat(
        Math.max(0, 60 - dump.name.length),
      )}`,
      "",
    );
    if (dump.failed) {
      lines.push(`  ${dump.failed}`, "");
      continue;
    }
    if (dump.note) lines.push(`  ${dump.note}`, "");
    if (dump.docs.length === 0) {
      lines.push("  (empty)", "");
      continue;
    }
    for (const d of dump.docs) {
      lines.push(`  ${d.id}`, `    ${JSON.stringify(d.data)}`);
    }
    lines.push("");
  }

  return scrub(lines.join(nl));
}

/**
 * Whatever this build is actually holding, when there is no database.
 *
 * The app runs two ways. Signed into Firebase it reads Firestore; with no
 * Firebase configured it runs the same screens against the Excel fixture in
 * React state, and that build has real data in it too. Saying "not signed
 * in" there was wrong twice over: there is nothing to sign into, and there
 * was plenty to dump.
 *
 * The three logs come from the same stores the app uses, called with a null
 * uid, which is how they return their in-memory copies.
 */
async function dumpLocal(local: LocalData): Promise<Dumped[]> {
  const [activity, chat, ai] = await Promise.all([
    activityStore(null).recent(),
    chatStore(null).recent(),
    aiLogStore(null).recent(),
  ]);

  const rows = (name: string, list: readonly unknown[], key: (v: unknown) => string): Dumped => ({
    name,
    docs: list.map((v) => ({ id: key(v), data: v as Record<string, unknown> })),
  });

  const id = (v: unknown): string => {
    const record = v as { id?: unknown };
    return typeof record.id === "string" ? record.id : "(no id)";
  };

  return [
    rows("transactions", local.transactions, id),
    rows("deleted (the bin)", local.deleted, id),
    { name: "meta", docs: [{ id: "settings", data: local.settings as Record<string, unknown> }] },
    rows("activity", activity, id),
    rows("chat", chat, id),
    rows("ai", ai, id),
    {
      name: "budgets",
      docs: Object.entries(local.budgets).map(([year, budget]) => ({
        id: year,
        data: budget as unknown as Record<string, unknown>,
      })),
    },
  ];
}

/** What the app is holding, handed in so this screen reads nothing twice. */
export interface LocalData {
  readonly transactions: readonly unknown[];
  readonly deleted: readonly unknown[];
  readonly budgets: Readonly<Record<string, unknown>>;
  readonly settings: unknown;
}

export function CoderView({ uid, local, known }: { uid: string | null; local: LocalData; known: readonly string[] }) {
  const [text, setText] = useState("");
  /** Each collection as it arrives, so a slow read shows where it is instead of one word. */
  const [progress, setProgress] = useState<Readonly<Record<string, string>>>({});
  const [done, setDone] = useState(false);
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [saved, setSaved] = useState("");
  /** Shown as a banner, because a line of text in the dump was missed. */
  const [wrongBuild, setWrongBuild] = useState(false);

  useEffect(() => {
    let alive = true;

    void (async () => {
      scrubbed = 0;

      if (!uid) {
        const dumps = await dumpLocal(local);
        if (!alive) return;
        /**
         * The warning goes first.
         *
         * It used to be appended after the dump, which on a 441 row ledger
         * put it several thousand lines below the fold. So the screen read as
         * "activity 0, chat 0, ai 0" with the explanation nowhere in sight,
         * and the obvious conclusion was that the database was broken.
         */
        setText(
          [
            "WRONG BUILD. This one has no database.",
            "",
            "There is no Firebase configured here, so what follows is only what this",
            "browser is holding: the Excel fixture in memory, and any logs made in this",
            "session. Your real data is in Firestore, and it is not readable from here.",
            "",
            "Open the app that is signed in, and put ?coderview on the end of its address.",
            "",
            "Signing in is not a formality. The rules allow exactly one account, and",
            "without a session Firestore returns nothing to anybody. That is the only",
            "reason your financial history is not public.",
            "",
            render("this browser, no database", dumps, known),
          ].join(String.fromCharCode(10)),
        );
        setWrongBuild(true);
        setDone(true);
        return;
      }
      const dumps = (
        await Promise.all(
          COLLECTIONS.map(async (name) => {
            const dump = await readAll(uid, name);
            if (alive) {
              setProgress((p) => ({
                ...p,
                [name]: dump.failed ? "could not read" : `${dump.docs.length} documents${dump.note ? ", from this device" : ""}`,
              }));
            }
            return dump;
          }),
        )
      ).map((d) => orLocal(d, local));

      /**
       * `users/{uid}` itself, in its own try, and this is load-bearing.
       *
       * Nothing writes that document, and until the rules are redeployed no
       * rule matches it, so reading it is denied. It used to sit in the same
       * try as everything else, so one denial on a document that does not
       * exist threw away five collections that had already been read
       * successfully, and the whole screen said "Missing or insufficient
       * permissions" as though the database were unreadable.
       *
       * The optional extra must never be able to lose the main answer.
       */
      let root = "";
      try {
        const db = firestore();
        if (db) {
          const snapshot = await within(5_000, getDoc(doc(db, `users/${uid}`)));
          root = snapshot?.exists() ? JSON.stringify(snapshot.data()) : "";
        }
      } catch {
        // Denied, or not there. Either way it holds nothing worth reporting.
      }

      try {
        if (!alive) return;
        const body = render(uid, dumps, known);
        setText(
          [
            body,
            root ? `── users/${uid} (the parent document) ──${String.fromCharCode(10)}  ${root}` : "",
            scrubbed > 0
              ? `WARNING: ${scrubbed} credential-shaped values were redacted. Nothing key-shaped should ever be in this database. Rotate at the provider and find out what wrote it.`
              : "No credential-shaped values found, which is what should happen.",
          ]
            .filter(Boolean)
            .join(String.fromCharCode(10, 10)),
        );
        setDone(true);
      } catch (e) {
        setText(
          `Could not read the database: ${
            e instanceof Error ? e.message : String(e)
          }${String.fromCharCode(10)}${String.fromCharCode(
            10,
          )}If this says permission denied, the rules are not deployed yet: npx firebase deploy --only firestore:rules`,
        );
        setDone(true);
      }
    })();

    return () => {
      alive = false;
    };
  }, [uid]);

  // A clock while it reads, so a slow read is visibly still going rather than stuck.
  useEffect(() => {
    if (done) return;
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(tick);
  }, [done]);

  const reading = [
    `Reading the database, ${Math.round((now - started) / 1000)} seconds so far.`,
    `Each part waits up to ${SERVER_WAIT_MS / 1000} seconds for the server, then uses the copy saved on this device.`,
    "",
    ...(uid ? COLLECTIONS : []).map((name) => `  ${name.padEnd(14)} ${progress[name] ?? "reading"}`),
    "",
    "Copy all and Save wait until it is finished, so a half-read dump is never saved.",
  ].join(String.fromCharCode(10));

  /**
   * Saved where you put it, not into Downloads.
   *
   * `showSaveFilePicker` lets you choose the folder once, which is the point:
   * the right folder is one git ignores. Browsers without it fall back to an
   * ordinary download, and then the file has to be moved by hand.
   */
  const save = async (): Promise<void> => {
    const suggested = `coderview-${new Date().toISOString().slice(0, 10)}.txt`;
    const picker = (
      window as unknown as {
        showSaveFilePicker?: (o: unknown) => Promise<{
          createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }>;
        }>;
      }
    ).showSaveFilePicker;

    if (picker) {
      try {
        const handle = await picker({
          suggestedName: suggested,
          types: [{ description: "Text", accept: { "text/plain": [".txt"] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(text);
        await writable.close();
        setSaved("Saved.");
        return;
      } catch {
        // Cancelled, or the browser refused. Fall through to a download.
      }
    }

    /**
     * On localhost, straight into the repo, with no dialog.
     *
     * The dev server writes it to a gitignored folder, so the file is on
     * disk and readable by whoever is debugging without anyone choosing a
     * folder or repeating a path. `apply: "serve"` means this route does not
     * exist in production, so the fallback below is what ships.
     */
    if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
      try {
        const response = await fetch("/__coderview", { method: "POST", body: text });
        if (response.ok) {
          const { file } = (await response.json()) as { file?: string };
          setSaved(`Written to ${file ?? "CODERVIEW/"}`);
          return;
        }
      } catch {
        // The dev server is not listening for it. Fall through to a download.
      }
    }

    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = suggested;
    a.click();
    URL.revokeObjectURL(url);
    setSaved("Downloaded. Move it somewhere git ignores.");
  };

  return (
    <div style={{ padding: "var(--space-4)", display: "grid", gap: "var(--space-3)" }}>
      <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
        <span className="t-h3">Coderview</span>
        <span className="t-caption" style={{ color: "var(--ink-2)" }}>
          the whole database, as text
        </span>
        <span style={{ marginLeft: "auto", display: "flex", gap: "var(--space-2)" }}>
          <Button
            disabled={!done}
            onClick={() => {
              navigator.clipboard.writeText(text).then(
                () => setSaved("Copied."),
                () => setSaved("This browser would not copy that much. Use Save to a file instead."),
              );
            }}
          >
            Copy all
          </Button>
          <Button variant="primary" disabled={!done} onClick={() => void save()}>
            Save to a file
          </Button>
        </span>
      </div>

      {wrongBuild && (
        <Alert status="over" title="This build has no database">
          You are looking at the fixture build, so activity, chat and ai are empty because
          nothing here writes them. Open the app you are signed into and add{" "}
          <code>?coderview</code> to the end of its address.
        </Alert>
      )}

      <p className="t-caption" style={{ color: "var(--ink-2)", margin: 0 }}>
        This is your whole financial history in one file. Save it under{" "}
        <code>MY THINGS/CODERVIEW/</code>: that folder is in <code>.gitignore</code>, so it cannot
        be committed by accident. {saved}
      </p>

      <pre
        className="t-num-s"
        style={{
          margin: 0,
          padding: "var(--space-3)",
          background: "var(--surface-sunk)",
          border: "1px solid var(--hairline)",
          maxHeight: "70vh",
          overflow: "auto",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          color: "var(--ink)",
        }}
      >
        {done ? text : reading}
      </pre>
    </div>
  );
}
