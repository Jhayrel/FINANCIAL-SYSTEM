import { describe, expect, it } from "vitest";
import { plainReason } from "./aiReason";

describe("why no model answered", () => {
  it("says what to do, never the provider's own words", () => {
    expect(plainReason("Rate limit exceeded: free-models-per-min")).toBe("The AI service is busy. Try again in a minute.");
    expect(plainReason("Rate limit exceeded: free-models-per-day")).toBe("The AI's free limit for today is used up. It comes back tomorrow.");
    expect(plainReason("The endpoint returned 500.")).toBe("The AI service had a problem on its side. Try again in a minute.");
    expect(plainReason("Every model in the chain failed. Tried: a rejected (429), b no answer.")).toBe("The AI service is busy. Try again in a minute.");
    expect(plainReason("Every model in the chain failed. Tried: a no answer.")).toBe("The AI service had a problem on its side. Try again in a minute.");
    expect(plainReason("The model returned nothing.")).toContain("nothing that could be used");
    expect(plainReason("Could not reach the AI endpoint. You may be offline.")).toBe("The AI could not be reached. Check that you are online.");
    expect(plainReason("The model took too long to answer.")).toContain("too long");
    expect(plainReason("Sign in first.")).toContain("Sign in again");
    expect(plainReason("Context is 912345 bytes, over the 900000 limit.")).toContain("more than the AI takes");
    expect(plainReason('{"code":"model_not_found"}')).toBe("The AI did not answer. Try again.");
    expect(plainReason(undefined)).toBe("No AI model answered.");
  });

  it("leaves what was written for the owner as it is", () => {
    for (const said of [
      "Not signed in, so the figures were not sent anywhere.",
      "Stopped before the answer came.",
      "No provider is configured. Set GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY in Cloudflare, Pages, Settings, Environment variables.",
      "That message and your figures together are more than the models take in one request. Send it in two or three shorter messages, or ask about one month at a time.",
    ])
      expect(plainReason(said)).toBe(said);
  });
});
