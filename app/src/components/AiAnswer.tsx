/**
 * How an AI answer is shown, everywhere it is shown.
 *
 * The one rule: the reader must always be able to tell where the sentence came
 * from. An answer written on this device and an answer from a remote model
 * read identically, and treating them as interchangeable is how someone ends
 * up believing a model said something it never saw. So the provenance line is
 * part of the component, not an optional extra a call site can forget.
 */

import { plainReason } from "../domain/aiReason";
import type { AiAnswer } from "../data/aiClient";
import { modelLabel } from "../domain/modelName";
import { describeAge } from "../domain/aiCache";
import { Rich } from "./Rich";

export function AiAnswerView({ answer }: { answer: AiAnswer }) {
  const fromModel = answer.source === "model";

  return (
    <div>
      {/*
        Through `Rich`, so the structure the model wrote survives.

        This printed the text raw, and every screen that shows a model
        answer goes through here, so the owner read "**Check for any large
        Gcash outflows**" with the asterisks in it on 26 September 2026. The
        chat had parsed the same markers since it was built; nothing else
        did.
      */}
      <div style={{ color: "var(--ink)" }}>
        <Rich text={answer.text} size="t-body" />
      </div>

      <p
        className="t-caption"
        style={{
          margin: "var(--space-2) 0 0",
          color: "var(--ink-3)",
          display: "flex",
          gap: "var(--space-2)",
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            border: "1px solid var(--hairline-strong)",
            padding: "0 var(--space-1)",
            color: fromModel ? "var(--ink-2)" : "var(--ink-3)",
          }}
        >
          {fromModel ? "Model" : "Not answered"}
        </span>
        {answer.at !== undefined && (
          <span title="Kept until the figures change">Answered {describeAge(answer.at)}</span>
        )}
        <span>
          {/* When the model could not answer, the text says so and this says why. */}
          {fromModel
            ? `Written by ${modelLabel(answer.model ?? "") || "the provider"} from figures this app calculated.`
            : answer.reason
              ? plainReason(answer.reason)
              : ""}
        </span>
      </p>
    </div>
  );
}
