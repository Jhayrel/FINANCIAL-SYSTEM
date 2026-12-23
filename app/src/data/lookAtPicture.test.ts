import { describe, expect, it } from "vitest";

import { lookAtPicture, NOT_MADE_OUT } from "./aiClient";

/** A picture sent with a question is looked at, and nothing is read into entries (owner, 23 December 2026). */

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const PICTURE = "data:image/png;base64,AAAA";
const look = (fetcher: typeof fetch, more: Partial<Parameters<typeof lookAtPicture>[0]> = {}) =>
  lookAtPicture({ images: [PICTURE], question: "why is this day red?", context: "Today is Aug 29, 2026.", fetcher, token: () => Promise.resolve("t"), ...more });

describe("a picture looked at", () => {
  it("sends the picture and the question as a look, and gives back what is in it", async () => {
    const sent: { task?: string; images?: string[]; question?: string }[] = [];
    const got = await look(((_: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)) as (typeof sent)[number]);
      return Promise.resolve(json({ data: { kind: "app", shows: "A calendar with one day in red.", item: "", price: "" }, model: "one" }));
    }) as typeof fetch);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ task: "look", images: [PICTURE], question: "why is this day red?" });
    expect(got.seen).toMatchObject({ kind: "app", shows: "A calendar with one day in red." });
  });

  it("says a picture nothing could be read in is not made out, apart from a model that is down", async () => {
    expect(await look((() => Promise.resolve(json({ data: { shows: "" } }))) as typeof fetch)).toMatchObject({ seen: null, reason: NOT_MADE_OUT });
    const down = await look((() => Promise.resolve(json({ error: "No model answered." }, 400))) as typeof fetch);
    expect(down.seen).toBeNull();
    expect(down.reason).not.toBe(NOT_MADE_OUT);
  });

  it("sends nothing when nobody is signed in", async () => {
    let asked = 0;
    const got = await look((() => { asked += 1; return Promise.resolve(json({})); }) as typeof fetch, { token: () => Promise.resolve(null) });
    expect(asked).toBe(0);
    expect(got.seen).toBeNull();
  });
});
