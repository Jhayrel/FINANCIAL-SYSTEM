import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./_owner", () => ({ verifyOwner: async () => ({ ok: true }) }));

import { onRequestPost, shapeFor, thinksAloud } from "./ai";

/** The chat works a question out before it answers, and only the answer leaves the server (28 December 2026). */
describe("the chat's working comes before its answer", () => {
  it("is asked for, except for one figure and other jobs", () => {
    const shape = '{"summary": "x"}';
    for (const depth of ["full", "normal", undefined]) {
      const asked = shapeFor("chat", shape, depth);
      expect(asked.indexOf("reasoning")).toBeGreaterThan(-1);
      expect(asked.indexOf("reasoning")).toBeLessThan(asked.indexOf("summary"));
    }
    expect(shapeFor("chat", shape, "short")).toBe(shape);
    expect(shapeFor("summary", shape, "full")).toBe(shape);
  });

  it("is never shown when it arrives as plain words", () => {
    expect(thinksAloud("**Reasoning:** they ask about January")).toBe(true);
    expect(thinksAloud("Reasoning: they ask about January")).toBe(true);
    expect(thinksAloud("Your reasoning holds: PHP 800.00 is free.")).toBe(false);
  });
});

/** The whole request, with only the sign-in check and the provider stood in for. */
describe("what a provider is sent, and what the app gets back", () => {
  afterEach(() => vi.unstubAllGlobals());

  const ask = async (body: Record<string, unknown>, reply: string): Promise<{ sent: Record<string, unknown>; got: Record<string, unknown> }> => {
    let sent: Record<string, unknown> = {};
    vi.stubGlobal("fetch", async (url: unknown, init?: { body?: string }) => {
      if (!init?.body) return new Response(JSON.stringify({ data: [{ id: "gemini-3.5-flash" }], models: [] }));
      void url;
      sent = JSON.parse(init.body) as Record<string, unknown>;
      return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }));
    });
    const request = new Request("https://example.com/api/ai", {
      method: "POST",
      headers: { authorization: "Bearer x", "content-type": "application/json" },
      body: JSON.stringify({ task: "chat", context: "Wallets: PHP 2,000.00", question: "Can I afford a camping trip in January?", provider: "gemini", model: "gemini-3.5-flash", ...body }),
    });
    const response = await onRequestPost({ request, env: { GEMINI_API_KEY: "test" } } as unknown as Parameters<typeof onRequestPost>[0]);
    return { sent, got: (await response.json()) as Record<string, unknown> };
  };
  const words = (sent: Record<string, unknown>): string => JSON.stringify(sent["messages"]);

  it("a question to work through is thought about for longer, and its working is dropped", async () => {
    const { sent, got } = await ask({ depth: "normal", think: true }, '{"reasoning": "they ask about January", "summary": "Not in January: PHP 2,000.00 is spoken for."}');
    expect(sent["reasoning_effort"]).toBe("medium");
    expect(words(sent)).toContain("Work it out in reasoning");
    expect(got["text"]).toBe("Not in January: PHP 2,000.00 is spoken for.");
    expect(JSON.stringify(got)).not.toContain("they ask about January");
  });

  it("one figure is answered quickly, with no working asked for", async () => {
    const { sent, got } = await ask({ depth: "short" }, '{"summary": "Your wallets hold PHP 2,000.00."}');
    expect(sent["reasoning_effort"]).toBe("low");
    expect(words(sent)).not.toContain("Work it out in reasoning");
    expect(got["text"]).toBe("Your wallets hold PHP 2,000.00.");
  });

  it("the working written as plain lines is dropped too", async () => {
    const { got } = await ask({ depth: "full" }, "Reasoning: they ask about January\nSummary: Not in January: PHP 2,000.00 is spoken for.");
    expect(got["text"]).toBe("Not in January: PHP 2,000.00 is spoken for.");
  });
});
