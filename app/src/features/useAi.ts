/**
 * One way for the app to ask the AI anything.
 *
 * Every surface that wants a sentence goes through this, so there is a single
 * place where the context is assembled and a single place to look when asking
 * what leaves the device. Building the context at each call site would mean
 * auditing each call site.
 *
 * Two rules it enforces for its callers:
 *
 *   - Nothing is sent while AI is switched off, or while the specific feature
 *     is switched off. The offline answer is used instead, so the panel still
 *     says something useful rather than going blank.
 *   - The context is memoised on the ledger, not rebuilt per keystroke. It
 *     walks 441 rows.
 */

import { echoes, headingsApart, onlyListened, thinner, withoutTags } from "../domain/answerSense";
import { sumNote } from "../domain/sumCheck";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { AnswerDepth } from "../domain/answerDepth";
import { askAi, type AiAnswer, type AiTask } from "../data/aiClient";
import { buildContext, contextToText } from "../domain/aiContext";
import { buildChatContext, SUMMARY_ROW_BYTES } from "../domain/aiChatContext";
import type { BinItem } from "../domain/binItems";
import { figuresIn, saidAsFigures, untracedFigures, untracedNote } from "../domain/aiFigures";
import { resolveCalcs } from "../domain/aiCalc";
import { fitNote } from "../domain/dayFit";
import { safeFiguresGiven, safeNote } from "../domain/safeSlip";
import { lastsWords } from "../domain/monthPlan";
import { formatMoney, toCentavos } from "../domain/money";
import { cacheKey, readCache, writeCache } from "../domain/aiCache";
import { offlineAnswer } from "../domain/aiOffline";
import { today } from "../domain/dates";
import { spreadCovered } from "../domain/covers";
import type { AppSettings } from "../domain/settings";
import type { Budgets, DeletedTransaction, ReferenceLists, Transaction } from "../domain/types";

export interface UseAiInput {
  readonly settings: AppSettings;
  readonly transactions: readonly Transaction[];
  readonly budgets: Budgets;
  /**
   * The app's own reference lists, passed in rather than rebuilt here.
   *
   * Deriving them a second time drifted immediately: this module's first
   * version forgot the archived filter, so the AI would have described
   * accounts every other screen hides.
   */
  readonly reference: ReferenceLists;
  /**
   * Which toggle in Settings governs this surface.
   *
   * `tryout` is the Settings screen's own "Try it", which no surface switch
   * governs: it was borrowing the Insights switch, so turning that summary off
   * made "Try it" answer "This surface is switched off" on the one screen
   * that exists to show whether the AI works.
   */
  readonly feature: keyof AppSettings["ai"]["features"] | "tryout";
  /**
   * Which date the summary is about. Defaults to today.
   *
   * Insights can be looking at March while today is August, and a summary of
   * the wrong month is worse than none: every figure in it is real, so there
   * is nothing to notice.
   */
  readonly asOf?: string;
  /** The bin, for the chat: the entries in it and when each was deleted, and everything in it, the plans, allocations and limits too. */
  readonly deleted?: readonly DeletedTransaction[] | undefined;
  readonly bin?: readonly BinItem[] | undefined;
}

export interface UseAi {
  readonly answer: AiAnswer | null;
  readonly loading: boolean;
  /** True when the model is switched off for this surface, so the UI can say so. */
  readonly disabled: boolean;
  readonly run: (task: AiTask) => Promise<void>;
  /**
   * Ask and get the answer back, rather than storing it in the hook.
   *
   * `run` owns a single current answer, which is right for a panel that
   * shows one summary. A conversation keeps its own thread, so it needs the
   * answer returned to it instead.
   */
  readonly ask: (
    task: AiTask,
    options?: {
      question?: string;
      history?: readonly { role: "you" | "assistant"; text: string }[];
      /** What is on screen while asking (`domain/screenContext.ts`). */
      screen?: string;
      /** What was said before this conversation (`domain/memory.ts`). */
      earlier?: string;
      /** Stop and Clear this view call it off. */
      signal?: AbortSignal;
      /** What the app worked out for this question, sent above the figures. */
      worked?: string;
      /** That is enough to answer from, so only the entries nearest the question go with it. */
      fewRows?: boolean;
      /** What the model must not forget (`domain/memory.ts`). */
      pinned?: string;
      /** The conversation's figures that count as sources: the owner's and the device's, never a model's. */
      trusted?: string;
      /** Lines taken out of a model's answer before it is checked and shown: a Plan line that makes no card (`AskPanel`). */
      tidy?: (text: string) => string;
      /**
       * Called once, later, with a second answer that holds fewer figures the
       * app cannot trace, when the first held some. The first answer is not
       * held back for it (`ask`, below).
       */
      onRevised?: (revised: AiAnswer | null) => void;
      /** Figures asked to be made up ("random data", "a sample budget"): nothing to trace them to, so none is flagged. */
      madeUp?: boolean;
      /** The figure check returned apart (`checked`), not written under the answer. */
      checkApart?: boolean;
      /** How much room the answer deserves (`domain/answerDepth.ts`). */
      depth?: AnswerDepth;
      /** The question has to be worked through (`needsThought`). */
      think?: boolean;
      /** A what-if (`domain/chatMeant.ts`): not held to today's real figures. */
      whatIf?: boolean;
      /** What the answer says of an entry or a kind that the ledger does not, in words, or "" (`domain/claimCheck.ts`). */
      claims?: ((text: string) => string) | undefined;
    },
  ) => Promise<AiAnswer>;
  readonly clear: () => void;
}

/** Not told the bin: one empty list, so nothing is made again for it on each render. */
const NO_BIN: readonly BinItem[] = [];

export function useAi({
  settings,
  transactions: ledger,
  budgets,
  reference,
  feature,
  asOf,
  deleted,
  bin = NO_BIN,
}: UseAiInput): UseAi {
  // Spending over several days spread over them, so every figure the model is given counts each day's share (`covers.ts`).
  const transactions = useMemo(() => spreadCovered(ledger), [ledger]);
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [loading, setLoading] = useState(false);

  const ai = settings.ai;
  /**
   * Off means off, but a feature nobody has an opinion about is on.
   *
   * `chat` and `capture` were added after these settings shipped, so a
   * document written before them has neither key. Reading `undefined` as
   * "off" switched the conversation off for anyone who had ever saved
   * settings, which is everyone.
   */
  const disabled = !ai.enabled || (feature !== "tryout" && ai.features[feature] === false);

  /**
   * What the model is told, made when something is asked and kept until the
   * ledger changes. It was made on every change instead: adding a card from
   * the chat worked all of it out before the screen could move, half of the
   * wait on a phone (29 December 2026).
   */
  const contextOf = useMemo(() => {
    let made: ReturnType<typeof buildContext> | null = null;
    return () =>
      (made ??= buildContext({
        transactions,
        accounts: settings.accounts,
        budgets,
        credits: settings.credits,
        reference,
        lowBalanceThreshold: settings.lowBalanceThreshold,
        asOf: asOf ?? today(),
        owner: settings.owner,
      }));
  }, [transactions, budgets, settings, reference, asOf]);

  /**
   * The key for this exact question.
   *
   * A hash of the text that would be sent, plus the task and tone, so a new
   * transaction invalidates it and opening the screen again does not.
   */
  const keyFor = useCallback(
    // The model is in the key too: an answer from one model is not shown as the answer of the next one picked.
    (task: AiTask): string => cacheKey(task, `${ai.tone}|${ai.provider}:${ai.model}`, contextToText(contextOf())),
    [contextOf, ai.tone, ai.provider, ai.model],
  );

  /**
   * Show the last answer for these exact figures, if there is one.
   *
   * Without this a reload showed an empty panel and the only way back was to
   * spend another call on a question already answered. Clearing it when the
   * figures change is automatic, since the figures are in the key.
   */
  useEffect(() => {
    // The chat keeps its answers in the conversation and never shows this one.
    if (feature === "chat") return;
    const cached = readCache(keyFor("summary"));
    setAnswer(
      // A stored failure from before failures stopped being stored is not shown.
      cached && cached.source === "model"
        ? {
            text: cached.text,
            source: cached.source,
            ...(cached.model ? { model: cached.model } : {}),
            ...(cached.reason ? { reason: cached.reason } : {}),
            at: cached.at,
          }
        : null,
    );
  }, [keyFor, feature]);

  const run = useCallback(
    async (task: AiTask): Promise<void> => {
      const context = contextOf();
      // Switched off means nothing is sent, not that nothing is shown.
      if (disabled) {
        setAnswer({
          text: offlineAnswer(context, task),
          source: "offline",
          reason: ai.enabled
            ? "This surface is switched off in Settings, so the figures were not sent."
            : "AI is off, so nothing was sent.",
        });
        return;
      }

      setLoading(true);
      try {
        const fresh = await askAi({ context, task, tone: ai.tone, provider: ai.provider, model: ai.model });
        setAnswer(fresh);

        /**
         * Only a real answer is worth keeping.
         *
         * A failure used to be cached with the rest, so a model that was
         * busy for one minute would go on saying it was not working every
         * time the screen opened, until the figures changed.
         */
        if (fresh.source === "model") {
          writeCache(keyFor(task), {
            text: fresh.text,
            source: fresh.source,
            model: fresh.model,
            reason: fresh.reason,
          });
        }
      } finally {
        setLoading(false);
      }
    },
    [contextOf, disabled, ai.enabled, ai.tone, keyFor],
  );

  const ask = useCallback(
    async (
      task: AiTask,
      options: {
        question?: string;
        history?: readonly { role: "you" | "assistant"; text: string }[];
        screen?: string;
        earlier?: string;
        /** Stop and Clear this view call it off. */
        signal?: AbortSignal;
        worked?: string;
        fewRows?: boolean;
        pinned?: string;
        /**
         * What in the conversation counts as a source for the answer's
         * figures: the owner's words and what the device worked out, never a
         * model's earlier answer. Repeated, a sum a model invented became
         * "known" (3 October 2026, PHP 4,500.00 twice). Defaults to all of it.
         */
        trusted?: string;
        tidy?: (text: string) => string;
        onRevised?: (revised: AiAnswer | null) => void;
        madeUp?: boolean;
        checkApart?: boolean;
        /** How much room the answer deserves (`domain/answerDepth.ts`). */
        depth?: AnswerDepth;
        /** The question has to be worked through (`needsThought`). */
        think?: boolean;
        /** A what-if (`domain/chatMeant.ts`): not held to today's real figures. */
        whatIf?: boolean;
        claims?: ((text: string) => string) | undefined;
      } = {},
    ): Promise<AiAnswer> => {
      const context = contextOf();
      // Switched off means nothing is sent, not that nothing comes back.
      if (disabled) {
        return {
          text: offlineAnswer(context, task),
          source: "offline",
          reason: ai.enabled
            ? "This surface is switched off in Settings, so the figures were not sent."
            : "AI is off, so nothing was sent.",
        };
      }

      /**
       * The chat gets the ledger, everything else gets the snapshot.
       *
       * A conversation runs aground on figures-only context almost at once:
       * "how many times did I spend" and "what happened in May" are both
       * unanswerable from totals, and the model correctly says so, which
       * reads as the model being useless. `buildChatContext` sends the rows
       * and pre-computes every total, so it can answer without doing sums.
       */
      const chatText =
        task === "chat"
          ? buildChatContext({
              snapshot: context,
              transactions,
              asOf: asOf ?? today(),
              question: options.question ?? "",
              // Without these the assistant knows what is owed and nothing
              // about how it got there, which is every question anyone asks
              // about a credit line.
              credits: settings.credits,
              // Each month against its own budget, for "have I kept to my budget".
              budgets,
              // The months ahead leave out what was stopped, as the Budget screen does.
              stopped: settings.stopped,
              // Every setting and every budget change, in words (`settingsContext.ts`).
              settings,
              now: new Date(),
              // The bin, with the plans, allocations and limits in it (`domain/binItems.ts`).
              ...(deleted ? { deleted, bin } : {}),
              ...(options.screen ? { screen: options.screen } : {}),
              ...(options.fewRows ? { maxRowBytes: SUMMARY_ROW_BYTES } : {}),
            }).text
          : undefined;
      /*
       * What the app worked out for this question goes first, above every
       * other figure, where no trimming reaches: the model builds its answer
       * on it rather than doing the sum (AskPanel.tsx, `askQuestion`).
       */
      const withWorked =
        chatText && options.worked ? `## Worked out by the app for this question\n${options.worked.trim()}\n\n${chatText}` : chatText;

      let answered = await askAi({
        context,
        task,
        tone: ai.tone,
        provider: ai.provider,
        model: ai.model,
        ...(withWorked ? { contextText: withWorked } : {}),
        ...(options.question ? { question: options.question } : {}),
        ...(options.history ? { history: options.history } : {}),
        ...(options.earlier ? { earlier: options.earlier } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
        ...(options.pinned ? { pinned: options.pinned } : {}),
        ...(options.depth ? { depth: options.depth } : {}),
        ...(options.think ? { think: true } : {}),
      });

      /**
       * Every peso figure in the reply, checked back against the figures it
       * was sent.
       *
       * The rule the whole app runs on is that the model never does
       * arithmetic: the domain code works out every total and hands it over,
       * and the model chooses which one matters. Nothing enforced that, and
       * on 20 September 2026 an answer about a debt stated PHP 4,111.21,
       * PHP 811.21 and PHP 1,708.79, none of which existed anywhere. The
       * real answer, PHP 5,000.00, was in the context it had been given.
       *
       * Only a model answer is checked. An answer from this device was
       * computed from the ledger, so tracing it back to the ledger proves
       * nothing.
       *
       * Nothing is rewritten. The untraced figures are named underneath, in
       * the same way every integrity check in this app reports and leaves
       * the deciding to the owner. See `domain/aiFigures.ts`.
       */
      if (answered.source !== "model") return answered;
      /*
       * Taken out before the figures are checked, so a line that is not shown
       * leaves no note behind: "Plan: iPhone, PHP 100,000.00" removed left
       * only "PHP 100,000.00 is not a figure this app worked out" (27 October
       * 2026, a model that wrote nothing else).
       */
      if (options.tidy) answered = { ...answered, text: options.tidy(answered.text) };
      /*
       * The question said back is no answer: asked once more, told so, and
       * left empty when it comes back again, so the app's own working is said
       * in its place (`answerSense.ts`, 23 December 2026).
       */
      if (task === "chat" && options.question && (echoes(options.question, answered.text) || onlyListened(answered.text))) {
        const again = await askAi({
          context,
          task,
          tone: ai.tone,
          provider: ai.provider,
          model: ai.model,
          contextText: `## Read this first\nYour last reply only said their message back to them, or that you had read it. Answer it, or the question before it when it only pushes back: what they want is in the message, the conversation and the figures below.\n\n${withWorked ?? contextToText(context)}`,
          question: options.question,
          ...(options.history ? { history: options.history } : {}),
          ...(options.signal ? { signal: options.signal } : {}),
          ...(options.pinned ? { pinned: options.pinned } : {}),
          ...(options.depth ? { depth: options.depth } : {}),
          ...(options.think ? { think: true } : {}),
        });
        const better = again.source === "model" ? (options.tidy ? options.tidy(again.text) : again.text) : "";
        answered = better && !echoes(options.question, better) && !onlyListened(better) ? { ...again, text: better } : { ...answered, text: "" };
        if (!answered.text) return answered;
      }
      if (task === "chat") answered = { ...answered, text: withoutTags(headingsApart(answered.text)) };

      /*
       * The conversation counts as a source: a figure the device worked out a
       * message ago ("I recommend a budget of PHP 14,322.00") is traceable
       * when the model repeats it.
       */
      const said = options.trusted ?? [options.earlier ?? "", ...(options.history ?? []).map((h) => h.text)].join("\n");
      const given = [withWorked ?? contextToText(context), said, saidAsFigures(said), options.pinned ?? ""].join("\n");
      const workedHere = [options.worked ?? "", options.pinned ?? "", saidAsFigures(options.question ?? "")].join("\n");
      /*
       * The calculations the model asked for, worked out here, exactly
       * (`aiCalc.ts`): PAL and Program of Thoughts, the model writing the sum
       * and an interpreter doing it. A result built only on the app's own
       * figures is the app's figure too.
       */
      const known = new Set([...figuresIn(given), ...figuresIn(workedHere)].map(Math.abs));
      const settle = (text: string): { text: string; worked: string; loose: readonly number[] } => {
        const calc = resolveCalcs(text, known);
        const worked = [workedHere, ...calc.trusted.map((c) => formatMoney(c))].join("\n");
        return { text: calc.text, worked, loose: untracedFigures(calc.text, given, worked) };
      };
      const settled = settle(answered.text);
      // Every figure an answer states that anyone would rely on: the same rule `untracedFigures` reads by.
      const statedFigures = (text: string): number => new Set(figuresIn(text).map(Math.abs).filter((f) => !(f < 10_000 && f % 100 === 0))).size;
      const day = context.safe ? { today: toCentavos(context.safe.today), after: toCentavos(context.safe.perDayAfter) } : null;
      /*
       * A sum said in words that does not add up is said too: each figure can
       * be real and the sum between them wrong (owner, 17 November 2026,
       * `sumCheck.ts`).
       */
      // A figure called safe to spend that is not one the app gave as safe (8 December 2026, `safeSlip.ts`).
      const safeGiven = context.safe ? safeFiguresGiven(`${given}\n${workedHere}`) : [];
      /*
       * A what-if is about money imagined, so it is not held to today's real
       * figures: "if I had 2 million each ... PHP 180,000.00 a day" was told
       * it does not fit a real PHP 150.00 (21 December 2026). Its sums are
       * still checked.
       */
      const real = !options.whatIf;
      const daySlip = (text: string): string =>
        [
          task === "chat" && day && real ? fitNote(text, day, formatMoney) : "",
          task === "chat" ? sumNote(text) : "",
          task === "chat" && real ? (options.claims?.(text) ?? "") : "",
          task === "chat" && context.safe && real ? safeNote(text, safeGiven, toCentavos(context.safe.safe), lastsWords({ lastsUntil: context.safe.lastsUntil ?? null }), formatMoney) : "",
        ].filter(Boolean).join("\n\n");
      /*
       * One second look, when figures the app did not work out remain
       * (Chain-of-Verification, Dhuliawala et al., 2023: draft, check, then
       * revise). The model is told which figures, and asked again to use
       * only the app's or to write the sum for the app to work out.
       *
       * In the background: the first answer is shown at once, with what it
       * could not trace named under it, and the second is said under it only
       * if it holds fewer (owner, 10 November 2026: "make it faster but still
       * think deep"). Waiting for it held every such answer for a second
       * full round, and could pass the chat's own deadline. Once only.
       */
      /*
       * Made-up figures, asked for as made up, have nothing to be traced to:
       * flagged, a sample budget the owner asked for read as a list of
       * mistakes (10 November 2026). Their sums are still worked out here.
       */
      const wrongSum = !options.madeUp && task === "chat" ? sumNote(settled.text) : "";
      // And a claim the ledger does not bear out is told to the model in full, so the second answer can put it right.
      const wrongClaim = !options.madeUp && real && task === "chat" ? (options.claims?.(settled.text) ?? "") : "";
      const revising = !options.madeUp && task === "chat" && (settled.loose.length > 0 || wrongSum !== "" || wrongClaim !== "") && Boolean(options.question) && Boolean(options.onRevised) && !options.signal?.aborted;
      if (revising && options.onRevised) {
        const first = settled.loose.length;
        const list = settled.loose.map((c) => formatMoney(c)).join(", ");
        const told = [
          first > 0 ? `a first answer to this used ${list}, which the app did not work out. Use only figures from the data` : "",
          wrongSum ? `${first > 0 ? "and " : "a first answer to this said a sum that does not add up: "}${wrongSum.replace(/^A sum in this answer does not add up: /, "")} Say what every figure in a total is made of` : "",
          wrongClaim ? `${first > 0 || wrongSum ? "and " : "a first answer to this "}said something your records do not. What the ledger has: ${wrongClaim}` : "",
        ].filter(Boolean).join(", ");
        const onRevised = options.onRevised;
        void (async () => {
          try {
            const again = await askAi({
              context,
              task,
              tone: ai.tone,
              provider: ai.provider,
              model: ai.model,
              ...(withWorked ? { contextText: withWorked } : {}),
              question: `${options.question}\n\n(Before you answer: ${told}, and write any sum the app did not work out as {{calc: ...}} so the app works it out.)`,
              ...(options.history ? { history: options.history } : {}),
              ...(options.earlier ? { earlier: options.earlier } : {}),
              ...(options.signal ? { signal: options.signal } : {}),
              ...(options.pinned ? { pinned: options.pinned } : {}),
              ...(options.depth ? { depth: options.depth } : {}),
              ...(options.think ? { think: true } : {}),
            });
            if (again.source !== "model" || options.signal?.aborted) return onRevised(null);
            const second = settle(options.tidy ? options.tidy(again.text) : again.text);
            // Better only: fewer figures the app cannot trace, and no sum left wrong when one was.
            const fixedSum = wrongSum !== "" && sumNote(second.text) === "";
            const fixedClaim = wrongClaim !== "" && (options.claims?.(second.text) ?? "") === "";
            const better = second.loose.length < first || fixedSum || fixedClaim;
            // "Sure, I've read it" holds no figure to doubt, and took a full answer's place for it (26 December 2026).
            if (thinner(settled.text, second.text)) return onRevised(null);
            if (!second.text.trim() || second.loose.length > first || !better || (wrongSum !== "" && !fixedSum) || (wrongClaim !== "" && !fixedClaim && second.loose.length === first)) return onRevised(null);
            if (options.checkApart) return onRevised({ ...again, text: second.text, checked: { figures: statedFigures(second.text), loose: second.loose, slip: daySlip(second.text) } });
            const left = untracedNote(second.text, given, formatMoney, second.worked);
            onRevised({ ...again, text: left ? `${second.text}\n\n${left}` : second.text });
          } catch {
            // The first answer stands, with its note.
            onRevised(null);
          }
        })();
      }
      answered = { ...answered, text: settled.text };
      const note = options.madeUp ? "" : untracedNote(answered.text, given, formatMoney, settled.worked);
      /*
       * Every figure can be real and the answer still wrong: "a PHP 95.00
       * meal is within that daily limit" of PHP 80.64 (7 October 2026). A
       * fit claimed against the day's figure is checked the same way, and
       * said underneath (`domain/dayFit.ts`).
       */
      const slip = daySlip(answered.text);
      if (options.checkApart) {
        const checked = { figures: statedFigures(answered.text), loose: options.madeUp ? [] : settled.loose, slip, ...(options.madeUp ? { madeUp: true } : {}) };
        return revising ? { ...answered, checked, revising: true } : { ...answered, checked };
      }
      const notes = [note, slip].filter(Boolean);
      const shown = notes.length === 0 ? answered : { ...answered, text: [answered.text, ...notes].join("\n\n") };
      return revising ? { ...shown, revising: true } : shown;
    },
    [contextOf, disabled, ai.enabled, ai.tone, ai.provider, ai.model, transactions, asOf, budgets, settings.credits, deleted, bin],
  );

  const clear = useCallback(() => setAnswer(null), []);

  return { answer, loading, disabled, run, ask, clear };
}
