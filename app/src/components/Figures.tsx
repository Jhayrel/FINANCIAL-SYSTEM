/** Words with their figures kept whole: a minus never ends a line with its amount on the next (domain/figureParts.ts). */

import { Fragment } from "react";

import { figureParts } from "../domain/figureParts";

export function Figures({ text }: { text: string }) {
  return (
    <>
      {figureParts(text).map((part, i) =>
        part.whole ? (
          <span key={i} className="fms-figure">
            {part.text}
          </span>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}
