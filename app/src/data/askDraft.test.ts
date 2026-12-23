import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A page's own storage, and a page loaded afresh over it. */
const page = async (store: Map<string, string> | null): Promise<typeof import("./askDraft")> => {
  vi.resetModules();
  const sessionStorage = {
    getItem: (k: string) => {
      if (!store) throw new Error("blocked");
      return store.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (!store) throw new Error("blocked");
      store.set(k, v);
    },
    removeItem: (k: string) => {
      if (!store) throw new Error("blocked");
      store.delete(k);
    },
  };
  vi.stubGlobal("window", { sessionStorage });
  return import("./askDraft");
};

describe("what is typed and not sent yet", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("is still there in the next place the chat is drawn, and after a refresh", async () => {
    const store = new Map<string, string>();
    const first = await page(store);
    expect(first.keptDraft()).toBe("");
    first.keepDraft("food 120 ca");
    expect(first.keptDraft()).toBe("food 120 ca");
    const again = await page(store);
    expect(again.keptDraft()).toBe("food 120 ca");
  });

  it("is gone once it is sent", async () => {
    const store = new Map<string, string>();
    const first = await page(store);
    first.keepDraft("food 120 cash");
    first.keepDraft("");
    expect(store.size).toBe(0);
    expect((await page(store)).keptDraft()).toBe("");
  });

  it("is kept for the page even where the browser keeps nothing", async () => {
    const first = await page(null);
    first.keepDraft("gas 200");
    expect(first.keptDraft()).toBe("gas 200");
  });
});
