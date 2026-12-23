/**
 * A picture sent with a question is a question about the picture.
 *
 * The owner, 23 December 2026: "look at the image why the december 18 is
 * red", with a screenshot of Insights. The screenshot was read as a receipt
 * and came back as a new entry card, which they discarded.
 *
 * A picture alone, or with words that file it ("add this", "lunch, cash", "did
 * I record this?"), is still read into entries. Only words that ask something
 * of it are answered.
 */
import { figuresIn, formatMoney, parseAmount, type Centavos } from "./money";

/** Words that put it in the ledger, or ask whether it is there: read into cards, which say when an entry is there already. */
const FILES_IT =
  /\b(?:add|log|record(?:ed)?|enter|encode|save|put|post|input|import|scan|extract|transcribe|itemi[sz]e|split|train|learn|i-?log|i-?add|idagdag|ilagay|itala|nalagay|nailagay|naitala)\b|\b(?:already\s+(?:in|there)|in\s+(?:my|the)\s+(?:ledger|records?|database))\b|\bread\s+(?:it|this|these|them|all|again)\b/i;

/** Words that ask, point or want an opinion. */
const ASKS =
  /\?|\b(?:why|what|whats|what's|how|which|who|whose|when|where|explain|meaning|tell\s+me|describe|compare|analy[sz]e|review|thoughts?|opinion|advi[cs]e|recommend|should|would|could|can\s+(?:i|we|you)|is\s+(?:this|it|that|there)|are\s+(?:these|those|they|there)|does\s+(?:this|it)|do\s+(?:you|these|i)|look\s+at|see\s+(?:this|the|my)|check\s+(?:this|if|the|my)|bakit|ano|anong|paano|magkano|kanino|saan|kailan|sino|tama\s+ba|pwede\s+ba|kaya\s+(?:ko\s+)?ba|tignan|tingnan)\b/i;

/** Money said to have moved: "paid this 300 with cash" is an entry, whatever is asked after it. */
const MOVED = /\b(?:paid|bought|spent|sent|received|got|borrowed|lent|deposited|withdrew|transferred|ordered|binayaran|bumili|binili|nagbayad|natanggap)\b/i;

/** Whether the words sent with a picture ask something of it. */
export function asksOfPicture(text: string): boolean {
  const said = text.trim();
  if (said === "" || said.startsWith("//")) return false;
  if (FILES_IT.test(said)) return false;
  if (MOVED.test(said) && figuresIn(said).length > 0) return false;
  return ASKS.test(said);
}

/** What a model that can see said is in the picture. */
export interface Seen {
  readonly kind: string;
  readonly shows: string;
  /** What is for sale or to be paid in it, when it is one thing with one price. */
  readonly item: string;
  readonly price: Centavos | null;
}

const KINDS = ["app", "receipt", "bill", "letter", "bank", "product", "chat", "chart", "other"] as const;

/** The seeing model's reply, held to its shape; null when it says nothing. */
export function readSeen(data: unknown): Seen | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as Record<string, unknown>;
  const text = (v: unknown, most: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
  const shows = text(d["shows"], 1_600);
  if (!shows) return null;
  const kind = text(d["kind"], 20).toLowerCase();
  const price = parseAmount(text(d["price"], 24).replace(/[^\d.,]/g, ""));
  return { kind: (KINDS as readonly string[]).includes(kind) ? kind : "other", shows, item: text(d["item"], 60), price: price !== null && price > 0 ? price : null };
}

const CALLED: Readonly<Record<string, string>> = {
  app: "a screenshot of this app",
  receipt: "a receipt",
  bill: "a bill",
  letter: "a letter",
  bank: "a bank or wallet screen",
  product: "something for sale",
  chat: "a conversation",
  chart: "a chart",
};

/** One line for the record: what the picture was, since the picture itself is never kept. */
export const seenLine = (s: Seen): string => `${(CALLED[s.kind] ?? "a picture").replace(/^./, (c) => c.toUpperCase())}. ${s.shows}`;

/** The picture, put before the model that answers. Their own ledger is always right over what a picture seems to show. */
export function seenWorked(s: Seen, extra = ""): string {
  return [
    `They sent a picture with this question. A model that can see it says it is ${CALLED[s.kind] ?? "a picture"}, and shows: ${s.shows}`,
    s.kind === "app"
      ? "It is this app's own screen, so answer from the figures in this data, which that screen is drawn from. Where a figure read off the picture differs, the data is right."
      : "The figures in the picture are the picture's, not their ledger's: say which are which when you use both. Nothing in it is recorded, and nothing is to be added.",
    "Answer what they ask about it, first and plainly. Never say you cannot see the picture.",
    extra,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * "Can I afford this?" over one thing with one price: the same question with
 * the thing and its price in it, so it is weighed by the app as if typed.
 */
export function pictureInWords(text: string, s: Seen): string | null {
  if (s.price === null || !s.item) return null;
  if (!/\b(?:afford|buy|get|worth\s+it|kaya|bilhin|bili)\b/i.test(text)) return null;
  const thing = `${s.item} worth ${formatMoney(s.price)}`;
  const swapped = text.replace(/\b(?:this|these|that|it|ito|to|'to)\b(?!\s+(?:month|week|year|weekend|day|payday)\b)/i, thing);
  return swapped === text ? `${text.replace(/[?.!\s]+$/, "")}: ${thing}?` : swapped;
}
