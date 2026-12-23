/**
 * On behalf of someone: its own type, apart from Debt.
 *
 * The owner, 2026-09-17: paying for a friend's meal who repays later is not a
 * loan, nor is sending money a mother pays back, nor holding money for
 * someone. And a friend who never pays is spending from then on. Stored as
 * movements on a person whose form is `pass-through`, so balances follow the
 * tested debt rules; a write-off counts as spending and a retained amount as
 * income. Names and figures are invented.
 */

import { describe, expect, it } from "vitest";

import { loadFixture } from "../fixtures/load";
import { walletBalance } from "./balances";
import { applyReply, blanksIn, nextQuestion } from "./capture";
import { readBehalf } from "./debtSentence";
import { outstandingOf, type Debt } from "./debt";
import { personDebt } from "./debtFill";
import { effectLabel } from "./debtWords";
import { checkDraft, draftToTransactions, emptyDraft, type Draft } from "./entry";
import { REFERENCE, TODAY } from "./eval/corpus";
import { readProposals } from "./proposal";
import { readEntry } from "./readEntry";
import { kindOf } from "./kinds";
import { costOf, incomeOf, totalsFor } from "./totals";
import type { Transaction } from "./types";

const read = (said: string) => readEntry(said, [], REFERENCE, TODAY).draft;

const friend: Debt = {
  id: "stephen",
  name: "Stephen",
  kind: "receivable",
  form: "pass-through",
  counterparty: "Stephen",
  counterpartyType: "person",
  openedDate: "2026-09-01",
  wallet: "Cash",
  interestType: "none",
  interestRate: 0,
  notes: "",
  archived: false,
};
const boss: Debt = { ...friend, id: "boss", name: "Boss", kind: "payable" };

const opening: Transaction = {
  id: "in",
  recordNumber: 1,
  date: "2026-09-01",
  type: "Revenue",
  fromWallet: "",
  toWallet: "Cash",
  category: "Revenue",
  item: "Allowance",
  description: "",
  amount: 100000,
  fee: 0,
  total: 100000,
  notes: "",
  status: "Received",
};

const entry = (over: Partial<Draft>): Draft => ({ ...emptyDraft("2026-09-10"), flow: "Debt", ...over });

let n = 1;
function save(ledger: Transaction[], d: Draft): Transaction[] {
  const check = checkDraft(d, ledger, REFERENCE, [friend, boss], TODAY);
  expect(check.errors).toEqual([]);
  n += 1;
  return [...ledger, ...draftToTransactions(d, n, `t${n}`)];
}

describe("reading On behalf out of a sentence", () => {
  it("reads paying for a friend who repays later as an advance, from the wallet it left", () => {
    expect(read("i paid my freind food 180 cash and he will pay me back")).toMatchObject({ behalf: "owed", debtEffect: "lend", amount: 18000, fromWallet: "Cash" });
    expect(read("I used my 700 in maya to send to my tita, my mother will pay for it")).toMatchObject({ behalf: "owed", debtEffect: "lend", fromWallet: "Maya" });
  });

  it("reads holding, releasing and keeping someone's money", () => {
    expect(read("I hold 900 for my brother in cash")).toMatchObject({ behalf: "held", debtEffect: "draw", toWallet: "Cash" });
    expect(read("I gave my boss his 4000 from maya")).toMatchObject({ behalf: "held", debtEffect: "repay", fromWallet: "Maya" });
    expect(read("mama let me keep the 900")).toMatchObject({ behalf: "held", debtEffect: "writeoff" });
  });

  it("reads a friend who will never pay as a write off", () => {
    expect(read("Stephen will not pay the 45 anymore, write it off")).toMatchObject({ behalf: "owed", debtEffect: "writeoff", amount: 4500 });
  });

  it("leaves a gift and the owner's own promises alone", () => {
    expect(read("gave her 200 in cash").flow).toBe("Transfer");
    expect(read("I will pay my credit tomorrow").behalf).toBeUndefined();
  });
});

describe("what it does to the money", () => {
  it("moves the wallet and not spending, then counts a write off as spending under its item", () => {
    let ledger = [opening];
    ledger = save(ledger, entry({ behalf: "owed", debtId: "stephen", debtEffect: "lend", fromWallet: "Cash", amount: 6000 }));
    expect(walletBalance(ledger, "Cash")).toBe(94000);
    expect(outstandingOf(ledger, "stephen")).toBe(6000);
    expect(totalsFor(ledger).total).toBe(0);

    ledger = save(ledger, entry({ behalf: "owed", debtId: "stephen", debtEffect: "writeoff", item: "Treat", amount: 6000 }));
    const written = ledger[ledger.length - 1] as Transaction;
    expect(written).toMatchObject({ category: "Spending", item: "Treat", fromWallet: "", toWallet: "" });
    expect(outstandingOf(ledger, "stephen")).toBe(0);
    expect(walletBalance(ledger, "Cash")).toBe(94000);
    expect(costOf(written)).toBe(6000);
    expect(totalsFor(ledger)).toMatchObject({ spending: 6000, total: 6000 });
  });

  it("counts money held and retained as income, and money released as neither", () => {
    let ledger = [opening];
    ledger = save(ledger, entry({ behalf: "held", debtId: "boss", debtEffect: "draw", toWallet: "Cash", amount: 50000 }));
    expect(totalsFor(ledger).revenue).toBe(100000);
    ledger = save(ledger, entry({ behalf: "held", debtId: "boss", debtEffect: "writeoff", item: "Random", amount: 50000 }));
    const kept = ledger[ledger.length - 1] as Transaction;
    expect(kept.category).toBe("Revenue");
    expect(incomeOf(kept)).toBe(50000);
    // Filed under the kind picked, as every other income is; it was filed under Transaction Fee.
    expect(kindOf(kept, [boss])).toBe("Random");
    expect(kindOf({ ...kept, item: " " }, [boss])).toBe("Kept as yours");
    expect(totalsFor(ledger).revenue).toBe(150000);
    expect(walletBalance(ledger, "Cash")).toBe(150000);
  });

  it("asks what retained money counts as, and keeps an ordinary debt's write off out of every total", () => {
    // Retained is income, so it still needs the kind it counts under.
    const kept = checkDraft(entry({ behalf: "held", debtId: "stephen", debtEffect: "writeoff", amount: 6000 }), [opening], REFERENCE, [friend], TODAY);
    expect(kept.errors.map((e) => e.field)).toContain("item");
    const plain = draftToTransactions(entry({ debtId: "maya-credit", debtEffect: "writeoff", item: "Maya Credit", amount: 1000 }), 5, "w");
    expect(plain[0]?.category).toBe("");
    expect(costOf(plain[0] as Transaction)).toBe(0);
  });
});

describe("the words, the model and the people", () => {
  it("names each movement in accounting terms", () => {
    expect(["lend", "collect", "writeoff"].map((e) => effectLabel(e as "lend", friend))).toEqual(["Paid for them", "Paid you back", "Let it go"]);
    expect(["draw", "repay", "writeoff"].map((e) => effectLabel(e as "draw", boss))).toEqual(["Received for them", "Given to them", "Kept as yours"]);
  });

  it("reads the model's OnBehalf rows onto the right side and wallet", () => {
    const { proposals } = readProposals(
      {
        proposals: [
          { flow: "OnBehalf", debtEffect: "advance", debt: "Pedro", fromWallet: "Gcash", amountPesos: 250 },
          { flow: "OnBehalf", debtEffect: "held", toWallet: "Maya", amountPesos: 5000 },
        ],
      },
      REFERENCE,
      TODAY,
    );
    expect(proposals[0]?.draft).toMatchObject({ flow: "Debt", behalf: "owed", debtEffect: "lend", fromWallet: "Gcash", amount: 25000 });
    expect(proposals[1]?.draft).toMatchObject({ behalf: "held", debtEffect: "draw", toWallet: "Maya" });
  });

  it("adds a new person on the side they are on", () => {
    expect(personDebt("Pedro", entry({ behalf: "owed", debtEffect: "writeoff" }), [], "Cash")).toMatchObject({ kind: "receivable", form: "pass-through" });
    expect(personDebt("Ana", entry({ behalf: "held", debtEffect: "draw" }), [], "Cash")).toMatchObject({ kind: "payable", form: "pass-through" });
    expect(personDebt("Juan", entry({ debtEffect: "lend" }), [], "Cash").form).toBe("informal");
  });
});

/**
 * A debt movement is asked about the side its effect implies.
 *
 * Live, 20 September 2026: "I received 2000 from maya credit" produced a
 * borrowing, and the card asked "Which one did it come out of?". An answer
 * would have gone on the source side, where rule 3.1 takes money out of a
 * wallet, so a borrowing would have left the wallet 2,000 lower instead of
 * 2,000 higher. A charge and a write off move no wallet at all and are asked
 * for neither.
 */
describe("which side of a debt movement the question is about", () => {
  const fx = loadFixture();
  const accounts = [...fx.reference.wallets, ...fx.reference.savings];
  const d = (over: Partial<Draft>): Draft => ({ ...emptyDraft("2026-09-20"), flow: "Debt", debtId: "maya-credit", amount: 200000, ...over });

  it("asks where borrowed money landed, not where it came from", () => {
    const draft = d({ debtEffect: "draw" });
    expect(blanksIn(draft, accounts)).toEqual(["toWallet"]);
    expect(nextQuestion(draft, fx.reference)?.question).toMatch(/land/i);
    expect(nextQuestion(draft, fx.reference)?.question).not.toMatch(/someone else/i);
  });

  it("asks the same of money collected back", () => {
    expect(blanksIn(d({ debtEffect: "collect" }), accounts)).toEqual(["toWallet"]);
  });

  it("asks where a payment came from", () => {
    const draft = d({ debtEffect: "repay" });
    expect(blanksIn(draft, accounts)).toEqual(["fromWallet"]);
    expect(nextQuestion(draft, fx.reference)?.question).toMatch(/come out of/i);
  });

  it("asks the same of money lent out", () => {
    expect(blanksIn(d({ debtEffect: "lend" }), accounts)).toEqual(["fromWallet"]);
  });

  it("asks for no wallet at all on a charge or a write off", () => {
    expect(blanksIn(d({ debtEffect: "charge" }), accounts)).toEqual([]);
    expect(blanksIn(d({ debtEffect: "writeoff" }), accounts)).toEqual([]);
  });

  it("puts the answer on the side it asked about", () => {
    const draft = d({ debtEffect: "draw" });
    const q = nextQuestion(draft, fx.reference);
    const filled = applyReply(draft, q!.blank, "Maya", fx.reference, fx.transactions);
    expect(filled?.toWallet).toBe("Maya");
    expect(filled?.fromWallet).toBe("");
  });
});

/**
 * Money that arrives with an instruction attached.
 *
 * The owner, 20 September 2026: "My mom send 1000 in my gcash and ask me to
 * send it to someone to my aunt for medical help". It came back as a plain
 * transfer with no destination, which books the whole thousand as money they
 * spent, and their note under it reads "wrong that should be recived and on
 * behalf".
 */
describe("someone sends you money to pass on", () => {
  const fx2 = loadFixture();

  const HELD_SHAPES = [
    "My mom send 1000 in my gcash and ask me to send it to someone to my aunt for medical help",
    "my mother sent 2000 to my maya and asked me to give it to my tita",
    "my boss told me to send it to the supplier",
    "nagpadala si mama ng 500 sa gcash ko, sabi niya ipadala ko sa tita ko",
    "she wants me to transfer it to her brother",
  ];

  it("reads as money held for someone, not as a transfer of your own", () => {
    for (const said of HELD_SHAPES) {
      expect(readBehalf(said), said).toEqual({ side: "held", effect: "draw" });
    }
  });

  it("reads the whole sentence into a card that owes it back", () => {
    const read = readEntry(HELD_SHAPES[0]!, fx2.transactions, fx2.reference, "2026-09-20");
    expect(read.draft.flow).toBe("Debt");
    expect(read.draft.behalf).toBe("held");
    expect(read.draft.debtEffect).toBe("draw");
    expect(read.draft.amount).toBe(100_000);
    expect(read.draft.toWallet).toBe("Gcash");
  });

  it("leaves an ordinary transfer alone", () => {
    for (const said of ["I transferred 1000 from maya to gcash", "I sent 500 to my friend from gcash"]) {
      expect(readBehalf(said), said).not.toEqual({ side: "held", effect: "draw" });
    }
  });
});

/**
 * A write-off needs no kind. 3 October 2026, the owner: "In write off why do
 * I need to add a spending? ... mostly use is the logic of giving money to
 * someone." Left empty it is money given away, Money Send; still spending.
 */
describe("a write-off with no kind", () => {
  const advanced = draftToTransactions(entry({ behalf: "owed", debtId: "stephen", debtEffect: "lend", fromWallet: "Cash", amount: 6000 }), 2, "a");

  it("saves, counts as spending, and is filed as Money Send", () => {
    const ledger = [opening, ...advanced];
    const check = checkDraft(entry({ behalf: "owed", debtId: "stephen", debtEffect: "writeoff", amount: 6000 }), ledger, REFERENCE, [friend], TODAY);
    expect(check.errors).toEqual([]);
    const [row] = draftToTransactions(entry({ behalf: "owed", debtId: "stephen", debtEffect: "writeoff", amount: 6000 }), 3, "w");
    expect(costOf(row as Transaction)).toBe(6000);
    expect(kindOf(row as Transaction)).toBe("Money Send");
    // No wallet moves on the write-off: the money left when it was advanced.
    expect(walletBalance([...ledger, row as Transaction], "Cash")).toBe(walletBalance(ledger, "Cash"));
  });

  it("is still filed under what it bought, when one is picked", () => {
    const [row] = draftToTransactions(entry({ behalf: "owed", debtId: "stephen", debtEffect: "writeoff", item: "Food", amount: 6000 }), 3, "w");
    expect(kindOf(row as Transaction)).toBe("Food");
  });

  it("says so when nothing is owed, and points at giving money by transfer", () => {
    const check = checkDraft(entry({ behalf: "owed", debtId: "stephen", debtEffect: "writeoff", amount: 50000 }), [opening], REFERENCE, [friend], TODAY);
    expect(check.warnings.map((w) => w.message).join(" ")).toContain("Stephen owes you nothing yet, so there is nothing to write off");
    expect(check.warnings.map((w) => w.message).join(" ")).toContain("Use Transfer with no destination");
  });
});
