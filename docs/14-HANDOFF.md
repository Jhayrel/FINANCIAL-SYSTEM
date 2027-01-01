# Handoff: everything a new session needs

**Written 2026-09-28, at commit `e595864` plus this file; brought up to date on 2026-10-06.** For a fresh Claude
session, or anyone, picking this project up cold. It says what the project
is, how to work in it without breaking anything, what has happened, and what
is left. The detail behind each change is in its commit message; this is
the map.

---

## 1. Read these first, in this order

1. [`CLAUDE.md`](../CLAUDE.md): the guardrails. Binding. `MY THINGS/` is
   read only, forever. No secrets anywhere. Money is integer centavos.
2. [`04-STYLE-GUIDE.md`](04-STYLE-GUIDE.md): the design contract. Binding.
3. [`01-SYSTEM-REVIEW-AND-SPEC.md`](01-SYSTEM-REVIEW-AND-SPEC.md) (Part 6 is
   obsolete) and [`SYSTEM-ANALYSIS.md`](SYSTEM-ANALYSIS.md): the rules.
4. [`07-WRITING-RULES.md`](07-WRITING-RULES.md): no em dash, anywhere,
   including replies to the owner.
5. [`08-YEARS-AND-BACKUP.md`](08-YEARS-AND-BACKUP.md) and
   [`09-AUTO-PUSH.md`](09-AUTO-PUSH.md): the ledger is continuous; push
   without being asked, after the checks.
6. [`10-AI-ASSISTANT-STATUS.md`](10-AI-ASSISTANT-STATUS.md): how the
   assistant is built and the mistakes already made.
7. This file.

Before the first write in a session, `CLAUDE.md` §7 asks for a one line
acknowledgement to the owner.

---

## 2. The project in one paragraph

A single owner's personal finance system, moved from an Excel workbook with
VBA to a web app for phone and computer. React 19, Vite, TypeScript strict,
Firestore for data, Firebase Auth locked to one uid, Cloudflare Pages for
hosting (`financial-system-96l.pages.dev`, built from `main`), and a Pages
Function (`app/functions/api/ai.ts`) that calls free AI models with keys held
as Cloudflare environment secrets (`GEMINI_API_KEY`, `GROQ_API_KEY`,
`OPENROUTER_API_KEY`; names only, never values) and Cloudflare's own Workers
AI through a binding named `AI`, which takes no key. The phone is the primary target. The owner
writes in English and Tagalog, is direct, tests on a real phone, and sends
screenshots and `?coderview` dumps as evidence.

---

## 3. How to work here safely

### Checks before any push

```bash
cd app
npx tsc -b            # never --noEmit: it skips functions/ (CLAUDE.md §6)
npx vitest run
npx vite build
```

**Known baseline on a machine without the private fixture:** 43 test files
fail to load with "Fixture missing" (they need `app/src/fixtures/
excel-fixture.json`, the real ledger, which is gitignored and must never be
committed), and one test, `pickableYears.test.ts` "brings imported history in
with nothing to switch on", fails on untouched code. Anything beyond that is
new and yours. Compare against a baseline run of the untouched commit rather
than trusting a count: a `git worktree` of `HEAD` with `node_modules`
symlinked in works.

### Pushing

`main` deploys to production on every push. The working branch for a Claude
session is named by the harness (this one was `claude/cool-cori-ttbz0w`);
commit there, push it, and push the same commit to `main`:

```bash
git push -u origin <branch> && git push origin <branch>:main
```

Then run the check in `CLAUDE.md` §6 and report its output with the hash.
Never force push, never `git add -f`, and look at `git status --porcelain`
for `*.xlsm`, `MY THINGS/`, `.env`, `fixtures/*.json` and coderview dumps
before every commit. Commit messages: Conventional Commits, the reasoning in
the body, the attribution lines the harness gives at the end.

### Seeing the phone screens without the owner's data

The app runs locally against `app/src/fixtures/excel-fixture.json`. Without
it, it shows "No ledger loaded". For screenshots, write an **invented**
ledger to that path (same shape: `transactions`, `deleted`, `budgets`,
`reference`), start `npx vite --port 5173`, drive Chromium with Playwright
(`/opt/node22/lib/node_modules/playwright`, browser at
`/opt/pw-browsers/chromium`) at 390 by 844 with `isMobile` and `hasTouch`,
and **delete the invented file before running the tests**, because the tests
would read it as the owner's ledger. The app scrolls inside its own frame, so
a tall viewport (390 by 2200) shows a whole screen in one picture. AI is off
in a local copy: Settings, the AI tab, "Turn on AI".

### Walking the app against a real database, locally

Everything that writes (add, correct, bin, restore, transfer, a chat card,
a delete asked in words, restoring a backup, budgets) was checked on
28 September against the Firebase emulator, not by reading code. How:

1. `firebase-tools` emulators for `firestore` and `auth`, project
   `demo-fms`, with the repository's `firestore.rules` copied in.
2. Create the owner in the auth emulator with the uid the rules name
   (`POST 127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-fms/accounts`
   with `Authorization: Bearer owner` and a `localId`).
3. A temporary, never committed, five-line patch to `src/data/firebase.ts`:
   `connectFirestoreEmulator` and `connectAuthEmulator` when
   `VITE_USE_EMULATOR` is set, and a `window.__testSignIn` that signs in
   with email and password. Revert it with `git checkout` before any commit.
4. Run Vite with `VITE_USE_EMULATOR=1`, `VITE_OWNER_UID` and six dummy
   `VITE_FIREBASE_*` values, seed with an **invented** backup made by
   `createBackup` and restored through Settings, Data, and read what landed
   with the emulator's REST API (`Authorization: Bearer owner` bypasses
   the rules).

Phones are `isMobile` and `hasTouch` in Playwright; tap, do not click, or a
scroll closes the app's menus. The page scrolls inside `.fms-main`.

### Reading a picture the way the phone does

With the dev server running, `page.evaluate` can `import("/src/data/ocr.ts")`
and call `readPicture(dataUrl)`: the same engine, the same clean-up and the
same two readings as the phone. That is how the receipt fix below was found
and checked. Keep pictures in the scratchpad, never in the repo.

### Checking the database rules for real

`tools/rules-check.mjs` runs `firestore.rules` in Google's emulator: 33
checks. Instructions are in its header and in
[`06-FIREBASE.md`](06-FIREBASE.md) §3. Needs Java, which this environment
has.

### Traps already fallen into

- **Backslashes through a Bash heredoc** vanish from regexes. Use the Write
  and Edit tools for anything with a regex. The audit command is in
  `10-AI-ASSISTANT-STATUS.md` §4.
- **Em dashes** in test data count: `writing.test.ts` scans every source
  file, including OCR text pasted into a test. Even its escape sequence in a test string is
  caught.
- **Hooks after an early return** in `App.tsx` blacked out the app once.
  Hooks go above every return.
- **A fixture that has never had the shape real data has** passes while the
  feature is broken. Several faults in `12-DEBUGGING-FROM-THE-RECORD.md`
  hid that way.

---

## 4. Where things live

| Path | What |
|---|---|
| `app/src/App.tsx` | Screens, navigation, the save paths, the `?coderview` route |
| `app/src/features/*.tsx` | One file per screen. `AskPanel.tsx` (8,000 lines) is the assistant |
| `app/src/domain/` | Pure logic, no React or Firebase: money, totals, debt, budgets, reading entries |
| `app/src/domain/receipt.ts` | A shop receipt checked by its own arithmetic (2026-09-28) |
| `app/src/domain/proposal.ts` | What a model read, turned into cards, and the checks after it |
| `app/src/domain/ocrText.ts`, `app/src/data/ocr.ts` | Reading a picture on the device (tesseract.js, served from this site) |
| `app/src/data/aiClient.ts` | Every call to the AI endpoint |
| `app/src/data/firestoreLedger.ts` | Every Firestore read and write of the ledger, settings and budgets |
| `app/functions/api/ai.ts` | The Pages Function: every AI task and its instruction |
| `app/src/styles/tokens.css` | Colours and spacing, light and dark (one dark block, rule D6) |
| `app/src/styles/layout.css` | Every screen's layout. Phone rules are `@media (max-width: 639px)` |
| `firestore.rules` | The database's rules. Deployed by hand (see §6) |
| `tools/` | Fixture extraction, history migration, the rules check |

---

## 5. What has happened

### Before this repository's history (to 2026-09-15)

The Excel was reverse engineered (`SYSTEM-ANALYSIS.md`), the web app built
with parity tests against the 440 row ledger, Firestore and sign-in wired,
the design rebuilt after the first look was rejected, and the assistant
added. 2026-08-30 to 09-01 were mostly money bugs found through
`?coderview`: see `13-ACCOMPLISHMENTS.md` and
`12-DEBUGGING-FROM-THE-RECORD.md`. On 09-15 the assistant moved into one
panel shown beside Add, as a floating chat, or as its own phone tab.

### 2026-09-26 (31 commits)

The phone made a phone rather than a shrunk desktop; Back goes back; filters
as one row; charts over any window; the chat able to do everything the app
does except Settings; statements as PDFs in the owner's layout over any
span; the 2023 to 2025 workbooks brought in as a mergeable backup; "start
clean from a file"; pictures read on the device first, then by fast text
models, with vision models as the fallback; a long wallet history read in
parts; each unclear card asked about one at a time; the black window after
sign-in fixed.

### 2026-09-27 (18 commits)

A wallet history that could double the ledger; one borrowing seen on two
screens booked once; the chat live across devices; On behalf (money held or
paid for someone) as its own kind; credit limits that grow; stopping a bill;
billing days for credit lines; debt payments as principal plus interest and
fees in one; reading only what changed (the owner hit 48,000 of the free
50,000 reads a day); "can I afford it"; Insights over any month, year or
range.

### 2026-09-28, the previous session

The batch bar folded to one line on a phone, and typed dates like "Aug 25"
read as that day (`3893fcd`). That session ran out of usage while writing
this handoff.

### 2026-09-28, this session

The owner asked for five things. Each is pushed.

| Asked | Done | Commit |
|---|---|---|
| "it struggles reading a receipt ... every different layout" | `domain/receipt.ts` finds a receipt's total by its arithmetic (cash less change, VATable plus VAT, VAT at 12/112, items, subtotal less discounts plus charges), tells the model with its working, and moves a card that landed on the cash handed over, the change or a tax line to the total. Photos read at 1,600px and whole, not cut like a screenshot. The extract instruction names receipt layouts. 33 tests | `434f6e4` |
| "look at the code view" | The uploaded dump was the one word "Reading…": the screen had never finished. Each read now gives up after 20 seconds and uses the device's copy, progress shows, and Copy and Save wait until it is done | `ddae2e7` |
| "give me new database rule that works" | Every write the app makes was checked against the rules. One real fault: binning, restoring and starting clean re-checked the whole row, so a row written under older rules could never be binned or set aside. A change to only a row's state is now allowed on any row, its money still guarded. Proved in the emulator: 33 of 33, where the old rules failed 2 | `b2f2746` |
| "in phone all parts the ui is too large ... the spacing in add" | A phone spacing scale in `tokens.css`, labels that sit on their fields, a 22px amount, Today and Yesterday and the date on one line, three filters on one row, Settings accounts on two lines, Budget's rows tighter. The Add form fits on one screen above Save | `e595864` |
| "Make a file in github that tell all things happened" | This file | |

The owner's receipt of that day, the one that prompted the work, reads as
109.00 with four checks agreeing, paid in cash. Its readings are in
`receipt.test.ts`.

### 2026-09-28, later: the coderview dump, read through

The owner sent a full coderview dump and asked for "the reasoning, the
logic ... all" to be fixed, then for charts, statements and the chat to
work "to all kind of scenario", then for the Activity screen and a loading
screen. Every fault below was found in that dump or on screen, reproduced,
fixed and tested. All pushed.

| What went wrong | What happens now | Commit |
|---|---|---|
| A habit guess ("the wallet you usually use") overruled what was said, and a card could say Revenue with a spending category | What the message says wins; the category always fits the kind; a guessed wallet only fills a blank and says so | `f9ad3a1` |
| "Hard to read" on cards typed by hand | "unsure, check it", and only for a picture | `f9ad3a1` |
| A receipt's card asked "What was it for?" about a reed diffuser | The item is chosen from what was bought; the `classify` instruction the server was missing is written | `9f20be5` |
| Free models printed their own reasoning as the answer ("We need to answer the question...") | Thinking is removed before an answer is shown | `27552ae` |
| Activity showed its filters twice on a computer | One row | `bf3eb98` |
| "trend march 2026 to today" drew today; a statement for "january 2026 to june 2026" came out January only | `domain/periodIn.ts` reads a range said any way, and charts and statements both use it | `170a8ff` |
| Replies to a card's question ("Cash, i purchase it for my room", "Reed defuser wood and santal", "cash") went to the router and became new entries or balance answers; "Read it" became an item; the chat said it "cannot read a receipt" | A reply goes to the card that asked; "read it" and "look at the receipt" read the last picture again; the chat knows the app reads pictures; "can you check if this is added" answers from the ledger by record number | `2ddb5de` |
| The composer kept the typed text after an export | Cleared | `2ddb5de` |
| The Dashboard waited behind one line of text | Each screen waits behind its own outline (`components/LoadingScreen.tsx`), ticking off Accounts, Entries and Budget. Style guide 2.5 and 3.10 changed at the owner's instruction | `7f11c6f` |
| "Change the title" found three saved rows to correct | It asks what the title should say and puts the reply on the card: the one asking, the one open, or the one just discarded | `eaedb8b` |
| "Its 109" while a card asked what it was for became a new entry, then a leaked chain of thought | The amount on that card changes and the question stays | `eaedb8b` |
| Card answers logged the whole row as a correction, and "2026-09-15 Revenue" was learned as a phrase meaning the item "//fix this"; "fee" and "moved into" were learned as wallets | Values only; lessons skip row summaries, figures and "//" notes, and never key on how money moved | `eaedb8b` |
| "summary per year" was answered "I only have monthly figures"; "since starting I didn't have good budgeting?" was answered from September and drawn as a chart | The chat gets every year's totals and every month against its own budget; a judging question is never a chart follow-up | `a9ebebc` |
| With no model, "6 pesos unknown spending cash" got "The AI model is not working" and no card | The device reads it | `2620184` |
| "revenue 14 pesos change of the electric bill payment cash" with a card open changed that card's wallet and made no card | A whole new entry is its own row | `2620184` |
| A single entry's question had only a text box | Its answers are buttons, as the batch questions have | `2620184` |

### 2026-09-28, evening: a real database, the second dump, the phone

The owner asked whether everything works "from add or ai to the database
to deleting, editing, adding, moving", and for the phone to be clean at
any size. All pushed.

| Found | Now | Commit |
|---|---|---|
| Tapping Save right after typing did nothing on a phone: the bottom bar came back under the finger and moved Save 52px mid-tap | The bar returns a moment after typing stops | `68d9466` |
| Restoring a backup with Replace or Merge never saved its budget | Saved, as Start clean did | `68d9466` |
| With no model, "delete the breakfast I just added" became the answer to "What was it for?"; a blank item warned that "" is not one of your spending types | Instructions are never answers; no warning for no item | `68d9466` |
| "breakfast", "fuel", "air freshener" were not known on the device | English words find the owner's own items | `68d9466` |
| Bank histories re-sent: 7 of 11 rows already logged came back as new | Matched on totals with fees, across kinds, within two days, and as parts (30,010 is 5,010 plus 25,000); one transfer answers both its ends | `4f9bc03` |
| A history list's rows dated by the heading below them | Dated on the device by the heading above; Today is the picture's day | `4f9bc03` |
| A receipt sent twice showed every field twice, and read as the description doubled | Only what differs; one line when nothing does | `4f9bc03` |
| "whats my balance actual usable" counted savings | Usable, reserve and savings are told apart | `4f9bc03` |
| The assistant forgot everything after Clear this view | Earlier sessions go with each question (`domain/memory.ts`) | `4f9bc03` |
| "by year" after an income chart drew spending; "trend of income" after a spending chart drew both | A follow-up keeps its direction; a new one replaces it | `4f9bc03` |
| A pie in the chat column read "Onlin...", "Mone..." | The legend goes under the ring unless there is room, and wraps | `4f9bc03` |
| "statement september 1 to 19" was made for September so far | Statements take days | `4f9bc03` |
| Maya Credit with Bill closes and Payment due both the 6th | Settings says what that means: due the 6th of the month after the bill (since 17 November: due the day the bill closes, see that entry) | `4f9bc03` |
| Phone at 320 to 430px: filters cut to "All ...", Settings sections hidden past the edge, account names cut, Insights picks and tabs past the edge, months hidden, a stray dot in Activity | Every screen re-checked at 320, 360, 390 and 430, light and dark: nothing past an edge | `c722623` |
| "Gas 300" typed today was "already in your ledger" because of yesterday's | Typed entries match the same day only | `c722623` |

Verified in the running app against the emulator: add, correct, bin and
restore (a soft delete, `deletedAt` set and cleared), a transfer with a
fee (stored as Spending / Transaction Fee, net worth down by the fee
alone), a chat card (`entrySource: ai`), a delete asked in words,
Replace and Merge restores, statement CSV and PDF (closing balance equal
to net worth), full backup and CSV, Insights, Investigate.

Checked against the dump but already fixed on 09-27: "can I afford it"
questions (`affordAsk.ts`), charts per year and as a pie.

The owner corrected record #3846 (the PHP 14.00 change from the electric
bill) to Revenue themselves; nothing in the app changed it.

### 2026-09-28, night: the third dump, a realistic budget, a memory that holds

The owner's test run of hard questions, then: "fix the ai and the logic
of clear this view", "I ask it for budget recommendation for next month
based on my current spending and the separation, it didnt answer it
right", and "make an algorithm that works everything from free ai so
that it wont get lost or forget".

The rule this round settled on, in the owner's words, "ai first
allways": **the model answers every question. The device works out the
figures a question may need and puts them above everything else as
"Worked out by the app for this question"; its own words are said only
when no model answers, marked "this device, because ...". Actions (cards,
charts, files, deletes) stay the device's.** A first version answered
budgets, sums and affordability on the device; the owner rejected it the
same night ("this is not what I want I want ai first not system always
ai"), and it was changed before the next deploy.

**What the model is never allowed to forget** (`domain/memory.ts`,
`keepInMind`), sent whole with every question above the conversation,
where no trimming reaches (`fitConversation` keeps it):

- what the owner told it, read from every saved message, newest first:
  the income they expect, what they want saved, "based on balance not
  budget", plans, "remember ...", and corrections they made;
- this conversation in outline: every question and the first sentence of
  its answer, numbered, so "the first you said" and "why 14K" point at
  something.

A budget recommended a few messages ago also goes back with the next
questions as the app worked it out, so "why that number?" is answered
from how it was made.

| Found | Now |
|---|---|
| "what budget do you recommend for October if I only expect 8000 allowance?" asked five times, never answered | It read as a what if ("if i"), the what-if section subtracted centavos from pesos, the formatter threw, and the dropped promise said nothing. Units fixed; income wording is not a purchase; any fault now says so and is logged |
| "realistic budget next month" answered from July alone; "the separation of that" answered about September | `domain/budgetAdvice.ts` works out the budget the model is given: each item's median month over the six before, bills still running at their last amount, stopped ones and one-offs named and left out, held to an income and a savings goal when said, wants cut by the same share before any need. The month is the one beside the word budget. "set it" makes one card with both parts |
| "how about december what budget you proporse?" moved an October card to December | A question for a proposal goes to the model; a card is made only when the message says to do something (set, add, apply) |
| "but based on my current budget and give me realistic costing", about eating out, got October's whole budget | It is the eating-out decision again: the model gets the wallets, what a meal usually costs them and the budget |
| "remember that my allowance is 8000 a month" became an income card | Said to the assistant, kept in memory |
| "Bills and subscriptions: 1641 / Spending: 6359 / Save to: Oct only" became a PHP 1,641.00 spending entry; "Set October's bills ... to ₱1,641 and spending ... to ₱6,359" made a card with PHP 0.00 for spending | Each budget line is read with its own figure, either way round, and the two lines typed as a form are a budget without the word (`tracksIn`, `isBudgetForm`). "raise spending by 1000" changes what is set |
| "thats budget" asked what September's budget should be | The message before is read again as a budget and the entry card it made is put aside |
| "where do the funds even come from?": three income rows that did not add up to the total quoted, and "no credit entries this month" beside two Maya Credit draws | `domain/moneyFlow.ts`: every movement into and out of the spending wallets, grouped (income by item and wallet, borrowed, held for someone, paid back, brought out of savings; spending, bills, sent away, fees, interest, repaid, passed on, put aside), start plus in less out equal to the balance. With `whyOver` (each item against its usual month), the bills paid month by month and the credit history, it is in every chat request; a section the question asks about is kept first when a request must shrink |
| The sidebar on a computer was empty under the menu | The balances: usable now, each account under its Settings heading, a "low" tag under the low-balance threshold, empty reserves and savings folded into one line, and what is owed; it scrolls on its own and gives way first on a short window |
| The sidebar balances would grow into a wall with more banks | Names on one line with the rest on hover; each group folds from its heading, which carries its total; four accounts a group (six for Spending, and a low one always shows), the rest behind "Show N more" (`components/SideBalances.tsx`) |
| Two Maya cashback notifications asked "What was it?", though every cashback before was Random | "cashback" and "cash back" are one word to the history (`infer.ts`), and a card read off a picture is matched by its own description when nothing was typed |
| A Maya "Net boosted interest" screen: three figures, one of them what arrived | `domain/interestCredit.ts` checks earned less tax is the net, tells the model, and holds its cards to one Revenue of the net, Bank interest, into Maya Bank (Personal savings); a credit line's interest is left alone. Checked on the device's own reading of the screen |
| Saving a purchase said only "Saved", even when it took the month past its budget | A calm note after spending (`domain/spendNote.ts`): past the budget, past a limit, past nine tenths, each once a month; a want while already over once a day and only when not small; a need is counted, never judged, and says nothing once the month is over. Worded by the model (task "note") from the note's facts only, kept only if it uses their figures and does not preach; the device's words otherwise. Settings, Alerts, "Notes after spending" turns it off; the AI list's "Budget notes" stops the wording |
| The budget card was a sentence ending "was ₱0.00 and ₱0.00" | A table: Now and New for each part, the total, and the change; months changed alike are one block |
| "should I set my budget to 9000?" was an edit to a saved entry | Asking what to do goes to the model; a card is made only when told ("can you set", "set", "change") (`asksRatherThanTells`), for budgets, edits and deletes alike |
| The conversation was appended below the entries, and a model refusing the size had it cut first | Sent as its own `conversation` field; the server keeps it beside the figures and shortens it from the oldest end (`fitConversation`). The newest four turns go whole, not cut to 500 characters |
| At 18,000 characters the figures were cut from the end, losing the window asked about and the years | `compactContext` drops whole sections, least needed first (flags, the debt log, day by day), and says which |
| Stop said "Stopped" and the answer arrived anyway; Clear this view left a pending question and an in-flight answer behind | Both abort the request and drop a late answer; Clear forgets the waiting entry, the card question, the rename, the last recommendation |
| "how much would I save?" offered a spreadsheet | "save", "copy", "print" ask for a file only with something to put in it |
| "pie" and "spending only" after "by year" went back to the first chart's window, one point | The router's period is used only when the message names one; year by year inside one year is month by month |
| "compare income vs spending this year" drew two lists of items | Month against month |
| "so is it an option or not?" after the device's yes went to the model and came back no | The device answers the same decision again (`followsUpDecision`) |
| "how much did I spend on food in August" was a model's sum | `domain/spendAsk.ts` works out the sum the model is given: the charts' window and `costOf`, in English, Tagalog and phone typos |
| The Budget screen's forecast said October ₱10,030.39 "3,601.51 to 16,459.27" and November and December ₱16,127.76 "15% up on the trend", and still counted stopped subscriptions | The forecast is the owner's usual month (`domain/outlook.ts`): each item at its median over the months before, one-offs left out, bills still running at their last amount, what usually comes in, the debt due and the budget already set. Every month ahead reads the same months, across the year end. Last year's same month is named beside a month when it held something big (tuition, Christmas) and is never added. The same figures go to the chat ("The months ahead, as the app plans them") and to "use the forecast" |
| The forecast table was five columns with a paragraph on every row | Three figures (you usually spend, you usually earn, left over), the next three months with the rest of the year behind "Show the next 12 months", one line saying how it was worked out, and "Use as budget" on each month, confirmed first (`features/Outlook.tsx`) |
| The forecast had no words, from the model or the device | "What this means" is the device's own explanation, always. "Explain with AI" asks the model (task "outlook") from the same facts only, and its words are kept only if every figure in them is one of those; otherwise the device's words stay and say why. The AI list's "Forecast" switch turns the button off |
| On the 3rd of a month the month still running, three days of entries, was read as a whole month and pulled every item's usual month down | It is read only once three quarters of it has passed (`budgetAdvice.ts`, rule 1) |

Verified against the emulator with a fake model that reports what it was
sent: every question reached the model with the right worked figures
(affordability, a December budget, a sum, the standing budget for "why
that number?"), the memory block and the outline; "set it" made the
December card in its two parts; "remember ..." made no card; with every
model failing, the device's figures were said and marked why. Stop and
Clear drop answers that land after them.

### 2026-09-29: a total and its parts, an ATM slip, a tilted receipt

The owner: "make sure it knows logic too, i keep explaining this", then
two photos and "train it dont hard code". No model is trained from here:
the free models are used as they are. What is taught is general rules on
the device, worked examples in the instructions the model gets, and the
owner's own corrections, which already outrank the next guess.

| Found | Now |
|---|---|
| "I paid 450, 300 for honorarium for capstone and 150 for my donation for capstone. All school category basically 300 and 150 total of 450" made three cards, ₱450.00, ₱150.00 and ₱150.00 | `domain/entryTotals.ts`: a figure said as the total of the others (given first and broken down to the centavo, or named total, in total, in all, lahat) is not an entry, and a later sentence that only says it all again is not either; what it says about all of them ("all school") files each card. The splitter, the per-card amount check, the chat and the model's instructions all use it, and a card the model makes of the total beside cards that add up to it is dropped. The chat says "₱450.00 is what they come to, so it is not an entry of its own", and when the parts do not add up to the total said, says so |
| The same cards were labelled "hard to make out in the picture", and a ₱300.00 honorarium was "Already in your ledger" as a ₱300.00 of gas two days before | Cards from typed words are marked typed (`Proposal.typed`), never taken for a picture's: typed labels, and the same-day window for repeats |
| An ATM slip (China Bank Savings, "CASH WITHDRAWAL 1,000.00", "AN ATM FEE OF 16.00 IS ALREADY INCLUDED", balance after 2,934.79, "Visa Credit") had no rules | `domain/withdrawal.ts`: one Transfer into Cash, the cash as the amount and the ATM fee as the fee. A machine gives whole hundreds, so the cash is whichever of the printed figure, or it less the fee, is whole hundreds. The account is the one whose balance less what left it is the slip's balance, else the one the owner's withdrawals (at that machine first) came from, else asked; a balance far from the slip's says to check the account. "Visa Credit" is the chip's label, never a Debt. Nothing about China Bank is in it |
| A history's "Withdrawal from TANQUI SFLU -1,018.00" was saved as ₱1,018.00 into Cash with no fee | The same rule: ₱1,000.00 of cash and an ₱18.00 fee, when the rest is ₱30.00 or less (`cashAndFee`) |
| Two purchases out of Maya the same day, ₱700.00 and ₱300.00, were called a ₱1,000.00 withdrawal "together" | Between two of the owner's own accounts, parts must go the same way at both ends |
| A 7-Eleven receipt photographed about ten degrees tilted lost its item, total, cash and date to the reader | Every camera photo is straightened before it is read (`ocrText.ts`, `skewAngle`: the tilt at which lines of print on paper line up sharpest, only paper with ink counting, so a rock or a zebra crossing does not). It is read both ways and the reading the reader is surer of is kept, so a level photo reads as before. The receipt then read whole, and the receipt check found ₱25.00 in cash on 29 September |
| "NatureSprigPur iDHIL U": the shop's VAT mark read as part of the item | A lone tax mark after the price is dropped, and the model is told how a shop shortens names |

Then, the same day, a message the owner means to send in their own words
each time: "I paid for gas using cash 250. I paid 150 for my school and
honorarium 300 both in 450 total in school for our final capstonedefense.
Then i ate lunch 95 and buy water 25 and also i withdraw from maya 1000 16
fee". Six entries; it made three. Every fix is a rule about English, tested
on five wordings of the same day (`wholeDay.test.ts`), not on that sentence.

| Found | Now |
|---|---|
| Two sentences were one entry | A full stop, a question mark or an exclamation ends an entry (`splitEntries`) |
| "150 for my school and honorarium 300", "lunch 95 and buy water 25", "lunch 95, water 25" were one entry each | "and", "at", "tsaka", "saka" or a comma splits when both sides carry their own amount and the second opens with a verb, a few words and a figure, or a figure. Never before a fee ("and 16 fee", ", fee 16"), and a date or a count ("sept 29", "2 shirts") is not an amount. "tapos" and "pagkatapos" are "then" |
| "honorarium 300" had no verb and read as nothing | A clause with no verb borrows the nearest one before it ("I paid"), only the verb, never the words around it |
| "from maya 1000 16 fee" was lent to the lunch as its wallet and fee | A wallet is shared from the last clause only when that clause has no figure of its own |
| "i withdraw from maya 1000 16 fee" had no destination | Cash taken out with no destination named goes into the cash wallet |
| "i ate lunch 95" was not spending | Eating and drinking words are spending (ate, kumain, drank, uminom) |
| "gas 250 cash, school 150" with no verbs read as nothing without history | A kind from the owner's own list and a price is spending |
| "450 total" was measured against every figure in the message | A total's parts are the figures beside it in its sentence that come to it exactly; one said on its own line or sentence looks at the ones before it. The chat names them: "₱450.00 is ₱150.00 and ₱300.00 together" |
| When the model returned fewer cards than the message held, all of its cards were thrown away for the device's | Its cards stay; only what it left out is added, marked "The model's reading left this one out" (`partsTheModelMissed`) |
| The lunch card warned "You wrote PHP 1,000.00" | Each card is checked against the clause the splitter gave it (`clauseFor`) |

Then a card payment, sent as two photos: a Maya Business terminal's slip
("PAYMENT CHANNEL Credit Card", "APP. LABEL Visa Credit", ₱2,082.00,
approval code on it) and Mang Inasal's own receipt for the same meal.

| Found | Now |
|---|---|
| Neither photo was checked: the receipt's "VAT" was read as "UAT", so it was not known as a receipt | VAT labels take a U for a V, as this printer's typeface is read: the receipt is checked, ₱2,082.00, three ways |
| "PAYMAYA CREDIT CARD" on the receipt was read as paid with Maya | A card on the payment line is a card: PAYMAYA is the terminal's company, and any bank's card on it prints the same |
| A terminal's slip had no rules | `domain/cardSlip.ts`: one card payment at the merchant printed at the top, with its date, time, approval code and the card's last four. "Credit Card", "Visa Credit", "I promise to pay" and the terminal company's name are never a Debt or a credit line. The model is told so, and its cards are held to it (`checkCardSlips`) |
| The slip and the receipt, sent together, were two cards (or three, with a "bought on credit" borrowing) | A slip and a receipt with the same approval code, or the same amount within a quarter hour, are one payment: one Spending, described from the receipt, made one again across the separate requests each picture goes in. An approval code read as "ppprCode", or a year read as 2020 in one of two readings, still matches |
| Which account a card paid from | Where the owner's own card payments come from (`cardAccount`: rows like "Purchase at MCDO 878", "JOLLIBEE JB3829"; Maya in their ledger). A line is used instead only when their card purchases are filed as bought on one. Picking the account once teaches the next slip |

Then: "I scan the picture, it got it wrong in the details but I click edit
then I add it in manual but in ai it didnt register it as add". The card
was sent to the form, corrected and saved as #3859, and still read "In the
form" with Add to ledger on it; Put back in the form then filled the form
with the first reading, a copy of #3859.

| Found | Now |
|---|---|
| A save from the form marked the card added on that screen only, and never wrote it down, so the chat on any other screen, or after a reload, brought it back waiting | The change is recorded like a button press, with the number the row was given, and the card shows the row as saved, not as first read |
| The phone's AI tab and the chat on other screens are not open while the form saves, so they never heard of it | The save is looked for again whenever a conversation loads, for a card sent to the form before it; and a card still in the form is settled from the ledger itself: the one row saved after the card with its date, amount and kind (`formSaved.ts`), which is what fixes a card left waiting before this |

**For the owner, not changed:** the September withdrawals already saved
from Maya's history hold their fee inside the amount: ₱1,018.00 on the
18th and the 20th, ₱516.00 on the 24th and ₱218.00 on the 26th, each with
no fee. Cash was credited ₱70.00 it never received and ₱70.00 of fees were
never counted as spending. Correcting each to its cash and fee is the
owner's call; nothing was changed.

### 2026-09-30: Gemini, and Workers AI behind it

The owner: "Can we add another powerful ai that is free and cannot forget
and actually smart?", and, asked which, "Both".

| Asked | Now |
|---|---|
| Smarter | Google Gemini, text and pictures, from Google's own list (`geminiRank`). Nothing is pinned, as with the others: a model Google adds is used the day it appears. Its thinking is kept short, since the figures are worked out on the device and every call has twenty seconds |
| Free, and a backup | Cloudflare Workers AI, through a binding on the Pages project, so no key and no network hop out of Cloudflare. Text only: a model there that cannot see a picture would answer anyway. `AI_WORKERS_MODELS` replaces its list without a deploy |
| Cannot forget | The memory is the app's, not the model's: every model is sent what to keep in mind and the conversations before, from the database. What changed is how much of it goes: 30,000 characters of conversation, from 14,000, since Gemini reads a million tokens and cutting was the forgetting |
| Chain as before | With neither set up the chain is exactly the old one. A bad Gemini key, or a Cloudflare location Google does not serve, is refused with 400; it is read as 403 (`geminiRefusal`), so the next model is asked at once rather than the same request sent twice |

Settings lists both, with their models, and says when one is not set up in
Cloudflare yet. `firestore.rules` accepts the two new provider names; until
the rules are published, picking either in Settings is refused.

**Privacy, told to the owner:** Gemini's free tier may be used by Google to
improve its products, and people there may read what is sent. Workers AI
says it does not train on what it is sent. The owner chose both knowing it.

Then, the same day: "I want the most powerful ai. Like if the other
powerful is not available means use the other most powerful. All low end ai
and not smart ai make them last option."

| Found | Now |
|---|---|
| The chain went by provider: Gemini's two, Workers AI's first, then Groq and OpenRouter taking turns, so Groq's 8B model could be asked before OpenRouter's MiniMax M3 | One list of every model from every provider, strongest first (`functions/api/_strength.ts`): a rough standing from public benchmarks, by family and version, so Gemini 3.8 Flash ranks above 3.5 and a newer GLM or MiniMax above the last without a change. An id never seen is placed by its size and marks ("70b", "lite", "instant"). The same model on two hosts sits side by side, so one host's outage leaves the other |
| Two models were asked at once and the quicker answer won, so a weak model beat a strong one working beside it | The strongest answer is taken (`bestInOrder`): a weaker one that answers first is held while a stronger one is still working, until the job's hold (18 seconds for the chat and panels, 35 for a picture, 3 for sorting a message), inside what the app waits |
| A model refused in a second still made the one beside it wait for the next round | A failed model is replaced at once by the next one down |
| A model with nothing left for the day was asked first on every request | A refusal keeps it at the back for a while (`coolFor`): a minute for a busy minute, three hours for a day's allowance used, twelve for a model the free tier gives nothing (Gemini Pro since April 2026), an hour for a bad key, an unserved region or a retired model. Still tried last should all the others fail |
| The newest Gemini Flash models give about twenty free answers a day each, Flash-Lite hundreds, Pro none | Every Flash version is kept, so four of them are about eighty strong answers a day, each used up in turn; three Lite; only the newest Pro, for the day the key has billing |
| Sorting each message would have spent those | The quick jobs (sorting a message, naming an item, a one line note) leave Gemini's Flash and Pro and Workers AI to the questions, and count Groq's speed for ten points: the app waits only seconds for them |
| Workers AI's list was Llama 3.3 70B and Mistral Small | GPT-OSS 120B first, then Qwen 3.8 27B, Llama 3.3 70B, Mistral Small. Its answer is read in each shape its models give (`workersText`). DeepSeek V4 on Workers AI needs the paid plan, so it is not on the list; a model that says so is left alone twelve hours |

### 2026-10-02: the fourth dump, read from the 30 September build

The owner sent a `?coderview` dump taken on build `9ad7d26` and asked for
everything in it to be fixed. It covers 30 September to 2 October: a shop
receipt, a Maya history, two screenshots of Maya Bank's daily interest, and
typed entries. The dump itself stays out of git.

| Found | Now |
|---|---|
| "Add N ready" on the batch bar saved the rows and never wrote the cards down as added, logged nothing as accepted, and saved each card as first read, ignoring an edit made on it. After a reload the cards came back open: two interest cards added this way at 05:08 were back ten minutes later, were discarded, and stayed in the ledger as #3869 and #3870, and the two added by hand in between were warned as copies of them | Each card goes the way its own Add to ledger button does: what is on the card, logged, learned from, recorded as added (`addReady` in `AskPanel.tsx`). The same fault "Discard all" had on 21 September |
| A card saved from the form was recorded as added twice, once as the form held it and once as the ledger row, so the record had two "Added" lines for #3860, #3865 and #3876 | Written once (`addedCards`) |
| "Received money" ₱2,018.00 and ₱3,000.00 off a Maya history came back as transfers from Maya to Maya: the blank source was filled with the account the statement is for, which was already the destination | Money into the statement's account from outside is income into it, as every received row in the ledger is filed (hundreds, all Revenue); from one of the owner's accounts it stays a transfer; a row read as the same account at both ends asks where it went (`domain/statement.ts`, `readAgainst`) |
| Two screenshots of the same daily interest list came back as four cards all dated the day of the picture, and five more rows were dropped as "shown twice". A date with no year ("Oct 1", "Oct 1, 11:59 PM") was not known as a date, so every row sat under no day and one day's "Interest earned ₱0.15" looked like the next day's | A date alone on its line is a date with or without a year, a weekday or a time, day first or month first, or as 10/01/2026; with no year it is the picture's year, or last year's when that would be more than a month ahead. When nearly every row has its own date under its figure, each date belongs to the row above it, and the stitched-screenshot check tells rows apart by that date. A date inside a row's own line dates that row (`ocrText.ts`: `DATE_LINE`, `isoDayIn`, `rowDatesIn`, `dropRepeats`). The photo is not kept, so the exact layout was not seen: the common layouts are tested (`rowDates.test.ts`) |
| "I spent 25 water and 175 tokens" made a card for a new kind "Water", though the owner had filed water three times that week under Food | A new kind the model names is filed where the ledger has filed that word, when at least two past rows and two in three of them agree, and the card says so (`domain/fileAsBefore.ts`). "Tokens", never seen, is left as read |
| The same typed ₱25.00 of water was "already in the ledger" as the day before's | A card's `typed` mark is now kept when it is stored and read back, so a typed card is matched against its own day only, after a reload too; cards from before that mark, sourced "user text", count as typed |
| "How is this month going?" was answered "a daily shortfall of PHP -10,218.71 for the remaining day" | The app told the model "What is left of the budget works out to PHP -10,218.71 a day". Over budget it now says nothing is left to spend a day, and the overspend once (`aiContext.ts`) |

**For the owner, not changed:** Maya Bank interest on 2 October is five
rows, #3869 to #3873 (₱0.15, ₱0.10, ₱0.10, ₱0.15 and ₱0.35, ₱0.85 in all),
all dated 2 October. #3869 and #3870 are the two the chat later showed as
discarded; the four from the screenshots were most likely different days.
Which of them to keep, and their dates, is the owner's call.

Then "lets fix the ai", read against every question asked since the 28
September "AI first" change. Most were already fixed that night; two were
still open:

| Found | Now |
|---|---|
| "I think i deleted a wrong entry" was shown the newest saved rows to edit or bin (the rule for "my last entry is wrong" caught "wrong entry"); "last month?" after it was answered with August's spending; "//fix this it should know all the deleted by date" | A sentence about having deleted something lists the bin, newest deletion first, each with Restore and the day it was deleted and the day it was for; a day or period narrows it, by either date; a period said alone right after ("last month?", "september") narrows the same list. The model is told the bin too: count and the newest 25 by deletion day (`domain/deletedAsk.ts`, `binForModel` in `aiChatContext.ts`) |
| "You didn't read the other one", after two photos came back as cards off one, was answered with where the month's money came from | Heard as "read it again", and only the pictures no card came off are read (`saysOneWasMissed` in `capture.ts`) |

**Read but not fixed:** the shop receipt of 30 September came back as four
items (₱495.00, ₱80.00, ₱3.00, ₱1.00) and was treated as a stitched list;
the owner kept one. Without the photo the reading cannot be replayed.

### 2026-10-02, night: Gemini and Workers AI set up, pictures looked at

The owner added `GEMINI_API_KEY` and the Workers AI binding `AI` in
Cloudflare and asked for the picture reader, "always failing in
identifying", to be fixed. Every upload in the fourth dump says "read on this
device": the model was only ever given the device's text, so its misreadings
became item names and a quantity became an amount.

| Found | Now |
|---|---|
| Pictures went to a model only as the device's text, and to a model that could see only when that text found nothing, which it never did | With Gemini set up each picture goes to Gemini itself, one to a request, two at a time, with the device's reading beside it marked for checking only; the device's checks (amounts, dates under headings, receipt arithmetic) still run on the answer (`lookFirst`, `seesPictures` in `data/aiClient.ts`; the prompt's line on "the picture itself" in `functions/api/ai.ts`) |
| A picture Gemini cannot read (its free allowance spent, say) would have fallen to the free vision models that were slow and blind on 26 September | The request asks Gemini only (`seeWell`) and is not retried; that picture then goes the device's way, and one neither could read goes to every model that can see, as before |
| A list the device counts over twelve rows | Still read in parts as text: one answer for all of it would outrun the twenty seconds a model is given |
| No way to see on the screen whether the keys and binding took | Settings, AI, under Model: "Set up in Cloudflare: ..." and how pictures will be read (`providersSetUp` in `domain/settings.ts`) |

Not seen against the live models: there is no key here. The owner's first
picture after the deploy is the test; its card says which model answered.

### 2026-10-03: two dumps, one Maya history, and the difference it left

The owner sent dumps at 22:08 on 2 October and 01:59 on 3 October (build
`a8aeea4`), a Maya screenshot and two Dashboard screenshots, and said the
asking struggles, Find a difference could not find what was wrong after
adding, and the app cannot tell what is already added. They then put Maya
right by hand: binned #3877 to #3879 and added one ₱200.00 row (#3882).
Nothing in their data was changed here.

| Found | Now |
|---|---|
| A Maya history's ₱204.00, ₱102.00 and ₱102.00 of load were already one ₱408.00 row (#3867, "Buy load"). Each was compared alone, all three were called new, and "Add ready" added them again: Maya ₱206.00 out | Two to four cards out of (or into) one account within a day that add up to one row here are that row: "This and the ₱102.00 and ₱102.00 cards are #3867, already in the ledger as one row." The batch bar holds them back as already in, they are not asked questions, and "is this added?" lists them together (`togetherAsOne` in `duplicates.ts`, `checkPicture.ts`) |
| "wait my original balance is 176.56" made the open ₱102.00 card ₱176.56 | A sentence with a balance and a figure is never a card correction (`statesBalance` in `capture.ts`); with no account named it is the account of the picture just read, and goes to finding the difference, with that picture's rows as the history (`readInvestigateAsk`'s `inContext`, `lastRead` in `AskPanel.tsx`) |
| Find a difference, given that history, would have called #3867 "not on the statement" and the two copies matched; a row dated 30 September did not match the same movement listed on 1 October; today's ₱100.00 took yesterday's row and yesterday's was called missing; a cashback the picture does not reach was counted as a cause | Closest pairs are matched first across the whole list; rows three days either side are matched; a row the day's lines add up to takes them, and the rows entered after it for those lines are named as copies ("already part of #3867"); rows the picture does not show are set apart, uncounted, when the rest account for the difference to the centavo (`investigate.ts`: kind `inside`, `aside`). On the owner's data: "Found all ₱206.00": #3878 and #3879 inside #3867, and ₱100.00 on 3 October missing |
| "all that entry is load" gave five cards of Unknown | A kind said for every row goes on every spending card, filed where the ledger filed that word this past year: load under Online Buy (`saidForAll.ts`) |
| The newest row, under Maya's "Today", was dated the day before. Replaying the screenshot through the phone's reader: "Today" (white on black) is not read at all, and the second reading prints "October 02,2026" with no space and a stray letter before it, so it had no dates | "36 mins ago" (minutes, or up to three hours) dates a row as the picture's day; a date with no space after the comma is a date; two readings disagree about a repeated figure only when the other has no undated row of it left (`ocrText.ts`, `datesFromHeadings`) |
| "if I recieved my salary woth 10k today how can I budget it? maya" became ₱10,000.00 of income, twice, then a budget card | "how can I", "if I ... how", and a question mark with up to three words after it are questions; a question never sets a budget (`intent.ts`, `asksRatherThanTells`). Asked how to budget an amount, the model is told to divide it into parts that add up to it: bills still due, the rest of the month's spending, what is left to keep (`ADVICE_RULES`) |
| Dashboard: "Spending faster than the budget allows ... ₱4,964.95 left over 29 days is ₱171.21 a day" beside "₱3,264.95 left of the spending budget, ₱112.58 a day" | The warning counts the spending budget when the month has one, as the Dashboard does (`alerts.ts`) |
| A picture after the deploy was still "read on this device"; the record cannot say whether the page was the old build or Gemini could not read it | The reason Gemini could not is now in the record and under the answer: "read on this device (Gemini could not: ...)" (`sightMissed`) |

**Open:** the owner wrote "ui error" with the 3 October Dashboard
screenshot. Nothing in the dump names one. The two figures that disagreed
are fixed above; the outline round the Dashboard item in the menu is the
keyboard focus ring and was left. Ask the owner which part they meant.

### 2026-10-03, later: how the chat reads a message, measured

The owner sent a phone screenshot: "Does my treat earlier
unconstitutional?" answered "Yes, ... it is not a violation", and "Like I
was invited urgently earlier, what can you advice?" answered "Yes, you can
allocate PHP 4,500.00", a sum nobody said, beside "gym sessions" nobody
planned. They asked for "an algorithm that works", and for every add, edit,
delete and move to be checked.

**Measured, not guessed.** Every sentence in the 3 October dump was labelled
by what happened next: a card from it was added (an entry), or it was
answered with no card or followed by "I am asking" (a question), 281 in all.
The local reader (`readEntry`, `isQuestion`) read 15 questions as entries.
After the changes below, 6, and each of those is an answer to a card's own
question, a report ("blue screen"), or a label that was wrong ("umutang ako
2000 sa maya credit" is borrowing). The labelling script is
`scratchpad/oct3b/label.ts` in that session; rebuild it from the
description here, never commit the dump.

| Found | Now |
|---|---|
| Plans read as money that moved: "I will spend 1000 today for my school", "I'm planning to go to the beach today ang spen 500 for food" | A plan with no past verb beside it is a question (`isPlan` in `intent.ts`); "I want to add 500 food" and "I borrowed 2000, will pay next week" stay entries |
| Questions asked mid-sentence, misspelt or in Tagalog: "so if the night comes what happens", "rate your self how advanced are you", "hw much i spnt on gas last wek", "magkano nagastos ko" | Read as questions (`ASKED_ELSEWHERE`); the scoreboard (`eval/corpus.ts`) carries invented sentences of each shape, and its judge now follows the app's real order, question before entry |
| "My Maya Credit does not balance" | Opens Find a difference |
| Every question answered with yes or no first; "what can you advise" answered "Yes, you can allocate PHP 4,500.00" | Only a yes or no question opens with yes or no, and the word must agree with the rest; no figure on a cost nobody gave; "earlier", "that", "the treat" read against the conversation; a word that does not fit is answered by its likely meaning, said (`ADVICE_RULES`) |
| An invented figure passed the check under the answer: in a context of hundreds of figures nearly any number is one step from two of them | With more than 40 figures given, the step must show one of its parts in the answer; the owner's own "2k" or "5000" count as given (`aiFigures.ts`) |

**Every action, end to end.** On the demo build, by Playwright, each checked
against the wallet balances rather than a screenshot, at desktop and phone
widths: add a spending; edit its amount in the Database; bin it; restore it
from the Bin; move money Cash to Gcash; change a month's budget and see it on
the Dashboard; borrow on a credit line into a wallet and pay part back; add
an entry from the chat and bin it from the chat; add a wallet, move money
into it, rename it (its entries follow the name). All passed, no page
errors. `firestore.rules` in Google's emulator: 33 of 33 (`tools/rules-check.mjs`).
The rules have not changed since 30 September, so nothing needs publishing.

One thing found and changed: the last field above the pinned Save bar (the
debt payment's "Paid from") could sit under the bar at one scroll position,
so a press landed on the bar. A field scrolled to the end of the view now
leaves the bar's height clear (`layout.css`).

**Open:** with no model reachable at all, "lunch 99 cash" (no verb, and
"lunch" not a kind's name) reads as nothing and the chat says the model is
not working; "food 150 gcash" and "I spent 99 on lunch cash" are read on
the device. Signed in, the model reads it.

### 2026-10-03, later still: the same two questions, answered the same way

After the rules above went live the owner asked again and got "I recommend
allocating PHP 4,500.00 for the urgent invitation ... after the planned
school spend (PHP 2,000) and gym sessions (PHP 140)", from GPT-OSS, with
Gemini chosen as the provider. Traced:

| Where it came from | Now |
|---|---|
| "Gym sessions (PHP 140)": "I'm planning to go to the gym this week and 70 per session 2x a week", said on 28 September, pinned in "What to keep in mind" as a plan, sent with every question since | A plan stays in it for three days (`keepInMind`'s `asOf`) |
| PHP 4,500.00, invented once, then repeated: the earlier answer was in the conversation, and the figure check counted the conversation, model answers included, as a source | Only the owner's words and the device's own answers count (`trusted` in `useAi.ts`); an answer that was flagged is marked in the outline, "never repeat them" |
| "Earlier" and "the treat" not connected to the ₱375.00 treat added that day | The device says what the question most likely points at, the newest entry it names or the newest today, and that no amount was given (`pointsAt.ts`, a section of the chat's figures) |
| GPT-OSS answering with Gemini chosen: the Dashboard and Insights panels asked Gemini first, two at a time, whenever they opened, and its free answers (a few dozen a day) were gone when the owner asked | The panels leave the scarce models for the chat and pictures (`BACKGROUND_TASKS`); a question asks the strongest alone for eight seconds before a second joins (`bestInOrder`'s `staggerMs`), so an answer costs one Gemini request, not two |

### 2026-10-03, last: every provider at once, the strongest that answers

The eight seconds alone above made it worse: with Gemini busy the chat
waited on one Gemini model after another, twenty seconds each, and said
"The model took too long to answer". The owner asked for every provider to
be used, the strongest that is available, and the fastest. Now:

| Before | Now |
|---|---|
| The chain in strength order, so the first two or three asked were often all Gemini | The strongest of each provider is asked together, Gemini, Groq and OpenRouter (`spreadProviders`), then the rest in order |
| The strongest asked alone for eight seconds (`staggerMs`) | No wait, unless every model left is one provider's (a picture for Gemini alone), which keeps six seconds |
| The chat held for the strongest up to eighteen seconds, each model allowed twenty | Twelve seconds held, fifteen each (`HOLD_MS`, `CHAT_TIMEOUT_MS`, Workers AI as well) |
| A model that ran out of time was asked first again on the next question | Set aside for five minutes (`coolFor("timeout")`), only when it ran out on its own clock, never when it was stopped because a stronger one answered |
| Settings: "Automatic (the best free one available)", and Provider said "the service tried first" | "Automatic (the strongest available, any provider)"; under it, the three asked at once by name; Provider says it changes nothing while the model is Automatic, which was already true (the provider is sent only with a model) |


### 2026-10-03, last: a card's kind is always one of the owner's

"I said I travel ... the entry says vacation instead of travel. Make it always
align in the database." A model named a kind the owner does not have, the card
kept it and said "Saving this adds it as a new one", which nothing did: the row
was saved with an item on no list, so no total, filter or ranking that goes by
the owner's kinds found it again. The Add form only ever offered the lists.

| Where | Now |
|---|---|
| A model's reading (`readProposals`) | `fitItem` (`domain/onList.ts`): the list's own spelling; the one kind the owner named in their words (when the message made one card); a near spelling; the item's words read against the notes and the everyday words (Vacation is Travel, Groceries is Home Needs); the description; else left empty, the word kept as the description, and the card says why |
| The card on its way to the chat (`offer` in `AskPanel.tsx`) | The same, before the ledger and a model fill an empty item, and again after |
| The ledger's history (`inferFromHistory`) | Only rows whose item is on a list now count: a kind from years back is never today's |
| An answer to "What was it for?", and "change the item to X" | One of theirs, a bill or subscription by name moving the card to that list, or refused with what to do |
| The card | A kind on no list shows the picker, and Add refuses it (`offListProblem` in the sink's check) |
| Everyday words (`filipino.ts`) | vacation, trip, transportation, entertainment, medicines, dining, grooming and a few more, resolved against the owner's own list like the rest |

A genuinely new kind is made in Settings and is then on the list like the rest.

### 2026-10-03, last: every kind on every list can be renamed

"In categories make them editable too then it will sync to the whole system and
fix every data." Only kinds of spending had Rename; a bill, a subscription or a
kind of income could only be removed and added again, which left its rows on
no list.

| What | How |
|---|---|
| Rename on every list (Settings, Categories) | Typed in place; under the box, what saving will do; Enter saves, Escape puts it back; a confirm names the rows before anything changes (`useRename` in `Settings.tsx`) |
| What follows a rename | Every row with that name, any case, live and in the bin (`renameItem`); the budget limits (`renameLimitKind`); a stop on a bill or subscription; what the assistant learned under the old name (a rename is kept as a correction, and `correctionsFrom` follows the chain); the trail ("Renamed the kind ...") |
| Onto a name already on the same list | A merge: one kind afterwards, the target's note and mark kept, the old one's taken where the target has none |
| Refused, with the reason under the box | A name on another list, an account's or credit line's name, Money Send or Transaction Fee, a kind of entry (Spending, Revenue ...) |
| Kinds on no list (new group, shown only when there are some) | Kinds the rows carry that no list has, newest first: Move into one of yours (every row renamed), or Put on the list. This is where rows saved from a card before today with a made-up kind are put right |

Checked in a browser on the sample ledger: rename, refusals, merge, Move into,
the month's spending unchanged throughout, and the phone layout at 390px with
no sideways scroll. `kindRename.test.ts` holds the rules. The sample ledger is
not kept across a reload in the local preview (only Firestore keeps rows), so
a rename there comes back as a kind on no list after a reload, which the new
group then fixes.

### 2026-10-03, last: the budget card, from the right figure and editable

The owner's screenshot: "if I received my salary worth 10k today, how can I
budget it?", then "add it", gave a card for November 2026 of PHP 13,600.00
spending and PHP 1,522.00 bills, PHP 15,122.00 against the PHP 10,000.00
salary. The app's own advice was held to the salary; the model's answer
recommended the usual month instead ("leaves room for the salary and your
wallets"), and "add it" put the model's figure on the card.

| Before | Now |
|---|---|
| "add it" after the app's advice took a different total the answer named | The app's own parts, always; the card says the answer named another figure, and what the salary covers: bills, spending, what is left to save |
| The model told only "never recompute" | Held to an income, it is told the total is the first sentence's, never the usual month's, and wallets are not part of it |
| Money "today" was planned for the next month | Money that arrives today, now or this month is budgeted in the month running |
| The card could only be applied or discarded | Change the figures: Spending and Bills and subscriptions (or the limit), every month on the card, planned again with the Budget screen's rules before Apply (`editedAsk`); the edited ask is what is kept, so a reload plans the owner's figures |

Checked in a browser: a card made from the chat, changed to PHP 6,000.00
and PHP 1,522.00, the total following the typing, applied, and the Budget
screen showing both.

### 2026-10-03, last: "fix more, find more"

| Found | Fixed |
|---|---|
| With no model, "lunch 99 cash", "coffee 120 gcash", "grab 250 gcash", "spotify 149 maya" made nothing: a sentence with no verb was read only when the word was a past item or a kind's exact name | The everyday word for one of the owner's kinds counts (`kindByWord` in `readEntry.ts`), and so does a bill or subscription by name; a question, plan or budget never does (`NOT_A_ROW`, which also stops "food budget 3000" becoming a Food row). The 281 labelled sentences read the same as before |
| "paid spotify 149 maya" was filed under plain Spending, on no list | A bill or subscription named in a sentence goes on its own list; an AI card naming one under the wrong list moves to it (`fitItem`) |
| The Budget screen said PHP 1,837.00 a day, the Dashboard PHP 1,719.66, the assistant the first: the whole plan's remainder counted the bills budget's unspent PHP 352.00 with every bill paid | One figure: a day's share of the spending track's remainder, on the Budget screen ("a day for spending"), in the assistant's context, its what-if and the offline answer (`dailyAgree.test.ts`) |
| "whats that selected?" (open item 2) | Above |

On the owner's data (the 2 October dump), the new "Kinds on no list" group
holds 15 kinds, most from 2024; two came from the AI bug: Water (1 row,
30 September) and Load (7 rows, September). Theirs to move; nothing was
changed.

### 2026-10-03, last: two periods side by side

"Show me my spending this month compared to last month" drew September
alone, by item. A comparison was read only when two months were named
("september vs august"), so "last month" became the whole window.

| Found | Fixed |
|---|---|
| "this month compared to last month" drew last month | Both periods, row by row: each item's figure now beside its figure then, on one scale, the earlier bar thin and grey with "was" beside it, and a key naming both totals (`comparedPeriods`, `buildComparison` in `charts.ts`, `chartCompare.test.ts`). A month still running is compared with the same days of the one before, as Insights does. Week and year work the same way |
| The owner: "sometimes the grammar will change so identify first" | The router now names the two periods itself (`compare`, "this month\|last month") however the sentence puts it, and the device works out their dates (`periodsSaid`). With no model, the device's own words for a comparison still draw it. "chart my spending from last month" stays one month |
| A follow-up ("by wallet", "pie") lost the comparison | The chart keeps both windows, and a follow-up naming no period of its own compares the same two |
| Every bar chart in the chat: each row sized its own figure column, so a row with a longer figure had a shorter track and its bar was not on the same scale as the rest | One set of columns for the chart (`subgrid`), so every track is the same length |
| "did I spend more this month than last month?", asked in words, gave the model a month still running and a whole month | Both periods, the same days of each, money out and in, by item, worked out on the device and put in front of the model (`comparisonWorked`); said as the answer when no model replies |
| "by wallet" after the comparison drew one bar of one month: its title names two months and "against", which read as "compare two months" | A known pair decides its own grouping, and the title is carried as dates |
| "by category" after "Spending by wallet" stayed by wallet, on any chart: the old title's "by wallet" was read first | A grouping named in the follow-up replaces the one in the title |
| "by month", "by wallets", "per category" straight after a chart, with no model, went nowhere | Read as follow-ups (`isChartFollowUp`) |

### 2026-10-03, last: Insights entries and the bottom bar

| Found | Fixed |
|---|---|
| Insights listed each entry by its kind only; reading the description meant Correct, which leaves for the Add form | The description sits under the kind, three lines at most; a longer one opens whole with a tap (`EntryWords` in `Insights.tsx`) |
| On a phone the bottom bar vanished and stayed gone: it hid while a field had focus, and Android's back gesture closes the keyboard and leaves the field focused | It follows the keyboard, read from the visible height: hidden while the keyboard is up, back the moment it closes. A tap on Save still gets its moment before the bar returns (`App.tsx`, `typing`) |

### 2026-10-03, last: Find a difference on Cash

The owner: Cash recorded PHP 760.00, really PHP 1,100.00. Replayed on the
2 October copy, the same faults came up.

| Found | Fixed |
|---|---|
| "#3854 Food on September 29 looks like #3842 Food on September 28 entered a second time": breakfast one day, lunch the next, PHP 95.00 each; and water bought on each day. The kind was read with the words, so "Food breakfast" and "Food ate lunch" shared "Food", and a day apart counted like the same day | Only the owner's own words make two rows alike, never the kind. Same day: the same kind with words alike, or the very same words. A day apart: the very same words, and never a habit (three days or more of the same thing at the same price) (`twins`, `investigateCash.test.ts`) |
| More cash than recorded was offered bank interest, with an "Add as interest" button | Cash gets a person's reasons (given, paid back, change, a spending that did not happen) and no interest |
| The owner's own earlier estimate ("Cash spending not written down at the time", PHP 3,523.00) was never looked at | With more in hand than recorded, an estimate big enough to hold the difference is the first thing offered, with the figure to lower it to (`estimate`) |
| "Difference −PHP 340.00" and "Found −PHP 120.00" in red read as money lost | Said in words: "More than recorded" or "Less than recorded", the figure plain |
| The chat added a "Random PHP 220.00" income card beside two entries that add up to the same, said "mostly clear in the picture" with no picture, and its cards read "Matched on entered twice" | No income card when the ledger itself could be the answer; a card from the difference is never "in the picture"; each reason is a sentence ("Looks like #3842 entered a second time.") |
| On a phone, "Read Saturday, October 3, 2026" on the Spending through chart did nothing that could be seen: it changed the day panel, a screen above | The panel is brought into view after a chart's button changes it (`showPanel` in `Insights.tsx`), for the spending, trend and budget charts |

### 2026-10-03, last: Edit, and a write-off without a kind

| Asked | Done |
|---|---|
| "Correct? Just say edit for universal terming" | Every button, link and sentence that changes a saved entry says Edit: the Database sheet, Insights, Find a difference, the Debt history, the Add form ("Editing #3888", "Stop editing"), a closed budget month ("Edit it, with a reason"), the chat. Rule W4 in `07-WRITING-RULES.md` and `CLAUDE.md` |
| "In write off why do I need to add a spending? ... mostly use is the logic of giving money to someone" | The kind on a write-off is optional ("What it bought"). Left empty it is filed as Money Send, money given away; it is spending either way, so no figure moves. Retained still needs its kind of income. Spec 5.6.1 updated (`entry.ts`, `kinds.ts`, `charts.ts`, `onBehalf.test.ts`) |
| (same screenshot) A write-off against a name with nothing owed only said "takes it below zero" | It says nothing is owed, that no wallet moves, and that money given now is a Transfer with no destination |
| (same screenshot) The budget note said "PHP 500.00 of this is interest" for a write-off | "PHP 500.00 written off counts as October spending" |

### 2026-10-03, last: Credit and loans, by how often each thing is done

The owner, over a settled, archived "Loan to Tita" that filled a phone screen
with two dropdowns, a green Reopen and a Remove: "fix this more suitable and
faster to use ... study how this will be used. How often will I remove an
entry or update".

| Found | Done |
|---|---|
| Every debt was a table row of four pickers and two buttons; stacked on a phone, a screen each | One line each: name, form, bill days, and what is owed on the right. Its settings open under it on a tap, one at a time (`CreditLines` in `Settings.tsx`) |
| Settled ones had to be opened to be put away | A settled one (nothing outstanding, history behind it) has Archive on its row |
| Archived ones sat among the open ones, Reopen the loudest button | Folded under "Archived (N)"; Reopen is an ordinary button inside |
| Remove was offered on everything, then refused with a message at the bottom of the page when anything was filed | Remove shows only when nothing is filed; otherwise the row says why it is archived instead |
| Archive, Reopen and a change of account each asked first | Only a change of form asks (it changes what recorded money means); the rest is undone the way it was done |
| Lending to Tita again made a second "Tita" beside the archived one | The same name on the same side is reopened with its history, in the form and the chat (`archivedNamed`, `withDebt`, `reopenPerson.test.ts`), and the form says so |
| (owner's phone, after) Maya Credit at PHP 0.00 was called "settled" and offered Archive, and the button wrapped to "Archi / ve" | A credit line is never settled: it is drawn on again. Only a loan, money on someone's behalf or a repaid bank loan is offered Archive, and the button keeps its word on one line |
| (same) An empty list read "Nothing open. Add one below if you have what is owed to me" in a large empty block | One quiet line per list: "You owe nothing right now. Add a credit line or loan below." and "Nobody owes you anything right now. Lending money in Add puts them here." |

### 2026-10-04: AI first, and fast

The owner: "make the system powerful and instant ... make sure questions and
entry it should know", "make sure ai first", with five screenshots.

| Found | Done |
|---|---|
| "I will be spending 1000 cash" was answered with an Entry line and a PHP 1,000.00 card ("spending spending") | A plan is never an entry: "im going to", "planning to", "about to", "will be spending", the Filipino future (gagastos, bibili, magbabayad) and later, tomorrow, bukas, mamaya all read as plans (`isPlan`). No card is taken from the answer to a plan, and the chat and entry models are told so (`ai.ts`) |
| Every message waited on a model to sort it, then the chat held a quicker answer up to 12 seconds for the strongest model: "looking for the best model", and "this device, because the model took too long" | Plans and plain entries ("I spent 1000 cash", `plainlyDone`) skip the sorting call (the entry is still read by the model). The chat holds 4.5 seconds, sorting 1.2; each model gets 10 seconds and the whole answer comes within 18, before the app's 25 (`CHAT_DEADLINE_MS`, `bestInOrder` deadline) |
| "How much should I use? The fare is 300" got "Yes, going by what you hold" | A "how much" question gets the figure first ("PHP 300.00 fits what you hold"); yes and no only when asked as one (`affordAsk.ts`) |
| "How much I spent in my trip in abra? show me a chart" drew all of October | A place or trip is found in the descriptions ("in abra", "to baguio"), over the whole ledger unless a window is named, titled "Spending on Abra by item". With nothing mentioning it, the chat says so rather than charting another word (`aboutOf`, `chartTopic`, `aiFirst.test.ts`) |
| A Maya receipt for load, note "Load", booked as Emergency, "what you called it the last few times" | The kind from past words goes by how often each word went with each kind: "load" is Online Buy 19 times and Emergency once, so Online Buy, and the card says "19 of your entries with these words are Online Buy" (`infer.ts`) |
| On a phone, a card sent to the form stayed "In the form" after the edit was cancelled there | The phone's chat reads what the form holds; an emptied form with no save opens the card again, as read. A save still marks it added (`formDraftNow`, the release effect in `AskPanel.tsx`) |
| "allow copy paste ... I screenshot then I can attach it directly" | A Paste picture button in the phone's chat box reads a copied screenshot from the clipboard; a pasted picture is taken from the clipboard's items as well as its files |

The 275 labelled sentences of the owner's read exactly as before.

### 2026-10-04: the AI and the charts, one answer

The owner: "Fix the ai and charting like make sure they are align like if
the result need to show charts or pie or tend etc show them but be careful
ai should know properly and show the right things. Make sure everything ai
can do and charts can do all." Then, beside a screenshot of the Claude app:
"Fix the chat area ui ... it shows the photo in clipboard and in my system
it didn't ... I dont want that paste icon thats just clutter".

| Found | Done |
|---|---|
| The model said only whether a message was a chart; what kind, split by what and of which money came from the words alone | Routing returns `draw` (shape, by, money). The device's own reading of plain words wins (a "pie" typed is a pie) and the model fills what the words leave open; a model's budget, balance or debt stands only when the words are about one (`chartAsk.ts`: `hintFrom`, `localHint`, `mergeHint`, `inWords`) |
| "where did my money go this month?", "what did I spend most on", "is my food going up?" were answered in words with nothing drawn | A question a chart answers better gets one beside the words: a pie for where it went, bars for what cost most, a line for going up or down, both periods for a comparison. Never for one figure, a yes or no, a list of questions, or a question about the chart on screen (`chartHelps`, `besideFor`) |
| The model's words and the chart could disagree ("your description and the chart doesnt match", 5 September) | The model is handed the drawn chart's own figures as worked text (`chartsWorked`); a chart request that also asks something ("how much ... show me a chart") gets the chart and then the answer from it |
| "show me my budget vs actual" drew spending by item; balances and what is owed could not be drawn at all | Three more charts: spending against the budget by month (the Dashboard's figures), one month day by day against a steady pace (the Insights burn), a balance per account or over time (the balances every screen shows), and what is owed over time (rule 5.6.2, interest paid left out). "chart my maya credit" is a chart now; "check my maya credit draw by draw" is still a question |
| Every chart was a picture with a total and nothing said | Each chart says itself in a sentence under its title, worked out from its rows: the largest part and its share, the high, the low and the average of a trend, how two periods differ, which months broke the budget. A period still running is called that and kept out of the high, low and average (`chartReading`, `running`) |
| "Treat by month" ran straight from May to July; "how did august compare with july" drew a line between two points | A month, week or year with nothing in it is a zero on the line, and said ("Nothing in June 2026"); two named months are two bars |
| "I want chart and trend at the same time" charted entries mentioning "same"; "all of my transaction" charted "Transaction" | Words about the asking are never the topic (`ASKING_WORDS`) |
| The keyboard offered a copied screenshot over the Claude app's box and nothing over ours | Chrome tells a phone keyboard a box takes pictures only when the box is rich text; a textarea is text only. The chat box is now a rich box kept plain (`PlainBox.tsx`): the keyboard's Paste chip and long-press Paste both hand the picture in as a paste, which attaches it. Formatting never gets in; Enter sends, Shift+Enter is a new line |
| The box was crowded: the words wrapped to two lines beside +, Paste and the camera | One rounded box: the words across the whole width, + and the camera under them, Send inside at the right. The Paste picture button is gone |

`chartAsk.test.ts` pins every rule with invented figures, including that a
balance chart ends at `walletBalance` and an owed chart at `outstandingOf`.
Of the owner's 618 messages, five would now get a chart beside the answer,
each a split or a ranking.

### 2026-10-04: withdrawals on the statements, and short notes

The owner, under a September account statement whose withdrawals showed
blank columns: "in withdrawal add how muc i spent like transactions fee,
how much i withdraw. Be careful like you know how the logic of transferring
is. Make sure everything works fine update all statement". Then, of the
notes under the totals: "I dont like to have so very long text explanation.
Mkae it ver short and clean".

| Found | Done |
|---|---|
| A transfer between two of the owner's own accounts showed nothing on the account statement, so a withdrawal said neither what was taken out nor its fee | Every transfer row says it under its description, on screen and in the PDF: "Withdrew ₱2,000.00, fee ₱15.00", "Moved ₱1,000.00, no fee", "Sent ₱5,000.00, fee ₱10.00"; the expense sheet says "Fee on ₱2,000.00 withdrawn" (`SheetLine.detail`). The columns are unchanged and correct: on a sheet of everything held, money between your own accounts is still yours, so only the fee is money out; on one wallet's sheet the whole figure leaves it |
| Four September withdrawals (₱1,018.00 twice, ₱516.00, ₱218.00) were saved before withdrawal cards split the machine's fee, with the fee inside the figure: no fee was spending and Cash was recorded ₱70.00 higher than it was | Never changed by the app. The statement says "fee not saved" on each, and one note names the days; Find a difference on Cash names them as the likely cause, with Edit on each (`feeInside`, clue `fee-inside`); the Add form offers "Split: ₱1,000.00 cash + ₱18.00 fee" on such a withdrawal, one tap |
| Statement notes ran to paragraphs | One short line each: "Cash withdrawn: ₱9,200.00 (8), fees ₱67.00. A transfer counts only its fee.", "No fee saved on 4 withdrawals (Sep 18, Sep 20, Sep 24, Sep 26). Edit each: cash in Amount, the rest in Fee.", "Money Send: ₱5,571.00 (2), spending in full, not only the fee.", "Interest and fees paid: ₱1,071.36, not part of what is owed." The notes are on the Statements screen now as well as in the PDF |

Every statement type was checked on the owner's September: the account and
wallet sheets close at what the wallets hold, the revenue and expense sheets
total `incomeOf` and `costOf`, the debt sheets close at `outstandingOf`.

### 2026-10-04: a budget plan, AI first

The owner, with a screenshot: "I plan to adjusted my budget this month, can
you set a plan? Like based on my income and spending" was answered by the
device, "What should the budget be for October 2026?". Then: "Ai first. Fix
this".

| Found | Done |
|---|---|
| A plan, an adjustment with no figure, or a budget "based on my income" was not read as asking for advice, so it fell to the budget command with no figure, which asks | Read as advice (`asksBudgetAdvice`): the model answers with the app's recommendation for the month named ("this month" is October) |
| "based on my income" had nothing to hold the budget to | Held to the income they usually receive, the median month over the months the spending is read from (`BY_INCOME`, `typicalIncome`) |
| A recommendation needed "add it" before there was anything to apply | Asked to set or adjust one, the card comes with the answer, the app's own two parts, editable before Apply; asked only what it should be, it is still "add it" (`SETS_BUDGET`, `ASKS_ONLY`, `offerAdvisedBudget`) |
| Any budget request with no figure got the device's question | With a model available it gets the recommendation and the card instead; the question is only for when no model can answer |

### 2026-10-04: "I said 250 not 450"

The owner asked whether PHP 250.00 a week would work ("2 classes means 250
per week then I'll use 200 for gas and other too"). The model took PHP
450.00 and worked out PHP 64.29 a day and PHP 1,030.95 itself, which the app
flagged as not its figures. "I said 250 not 450" then became a Spending card
of PHP 250.00, described "said not".

| Found | Done |
|---|---|
| A correction of what the answer understood, with no card on screen, was read as an entry | "I said 250 not 450", "I meant 250", "250 not 450" go back to the model as the same question with the figure put right; never a row (`correctsWhatWasSaid`). It needs a figure and no command word, so "I said delete it" and "I mean subscription" are read as before (none of the owner's 733 messages changes) |
| A plan said by the week or the day was the model's arithmetic | The app sets each figure the plan names, and their sum, beside what is left of the spending budget: a day, a week, over the days left, and whether it fits or by how much it does not (`planRate.ts`). A correction takes its period from the question before it, and a figure after "not" is left out |

### 2026-10-04: scenario tests

The owner: "Run more test and fix more, implement more", then "Use
scenario base testing". `app/src/domain/monthScenarios.test.ts` tells
fourteen stories (an allowance month, a credit line, money held for an
aunt, a withdrawal with its fee inside, a week run from the chat, an entry
dated ahead, and others). After every step `screensAgree` checks that the
sidebar, each statement, the balance chart, Find a difference, the month
total, the budget, the budget chart, the AI's figures and the debt screens
all say the same thing. The same story was then run in the app at phone
width (390px): an entry, a withdrawal with its fee, a plan, a delete and a
restore by describing them, a balance chart, a balance told, a statement.

| Found | Done |
|---|---|
| "paid my wifi bill 999 from maya" was Online Buy | Two word boundaries in the bill matcher had been saved as backspace characters. Now Bills, Globe at Home Wifi (`recurringIn`) |
| A chart of "Maya Bank (Personal savings)" drew Maya | A name ending in a bracket never matched. It now matches in full, without its brackets ("maya bank"), or by the words inside them ("personal savings") |
| The Send button said Log for "I will be spending 1000 cash tomorrow" | `detectIntent` now knows the same plans `isQuestion` does. No card was ever made; the label was wrong |
| A saved card still said "This puts Maya at −₱5,954.00. Save anyway?" | Problems and warnings show only while a card is open. A saved card was being checked against a ledger that already held it |
| A balance chart, and Find a difference, left out entries dated after today while the sidebar counts them | Read to today, the last point counts them and the reading says "Counts 5 entries dated after today." Told "my cash balance is X" today, the answer starts from the sidebar's figure, and an early entry is named as a cause only when it fits inside the difference |
| The budget chart for this month left out spending entered for later in the month | Counted on the last day, as the month total counts it |
| "One entry add up to exactly" | "One entry adds up to exactly" |

### 2026-10-04: e-wallet receipts

The owner sent a GCash "Sent via GCash" receipt: "Make sure it knows this
type of receipt etc. More powerful". Read on the device, it has one figure
that is money and four that look like it: the reference number, the phone
number (its "+" read as a peso sign, "₱63"), the carbon banner ("279g"
read as "2799") and the date. The masked name is not read at all.

`domain/walletReceipt.ts` reads an e-wallet's own confirmation screen
(GCash, Maya, GoTyme, ShopeePay, GrabPay, Coins.ph): money sent, a bank
transfer, a bill, load, a QR or shop payment, money received, and the text
message form. It reads the amount, the fee, the total, the day, the time,
the reference and who it went to, only from figures printed with two
decimals, and names the rest as not money.

| Part | What it does |
|---|---|
| Note to the model | Goes with the picture's text: what kind of screen it is, the one proposal it makes, and what is not an amount (`walletReceiptNote`) |
| Check on the answer | `checkWalletReceipts`: the amount, fee, day and wallet are the screen's; a card made of the phone, reference or carbon figure is put back or dropped. Money sent to a person is a Transfer with no destination (Money Send), unless the owner's words name what it paid for, or it went to one of their own accounts. A bill is filed as their bill of that biller, load as their load item, money received is never spending |
| One picture, one request | Each request is checked only against the screen in its own picture, so a ₱10.00 shop receipt beside it is never taken for this screen's "10" (October) |
| No model | `onDeviceWhenUnread`: when no model answers, or one leaves the screen out, the device's own reading makes the card and says "read on this device" |
| Model instruction | One line in the extract instructions on these screens, for when the model sees the picture itself |

Tested with invented receipts of every kind (`walletReceipt.test.ts`,
`walletReceiptRead.test.ts`), and in the app at phone width with the
owner's picture and no model: one card, Transfer from Gcash to someone
else, ₱99.00, 4 October 2026, its time and reference in the notes, and
Gcash down ₱99.00 once added. Not tested with a live model.

### 2026-10-04: statements say their exact days

"Give me account statement all 2022 to today" made a PDF headed "January
2022 to October 2026" with a balance brought forward on Jan 1, 2022, four
months before the first entry, and October four days old. The owner: "Can
you be specific? Like look it say January like make sure its align." Then
"What do you think about that statement?" was offered a new statement for
2026: "Fix the reasoning".

| Found | Done |
|---|---|
| A statement started before the first entry and ran past today | `fitPeriod` (statementSheet.ts): it starts at the month of the first entry it covers and ends today, and the period is said to the day: "May 1, 2022 to October 4, 2026". The chat, the PDF, the CSV and the Statements screen all use it. Whole past months are still said as months ("January to December 2023") |
| The chat said only "a statement for January 2022 to October 2026, so far" | `statementWords`: which statement, the days, "(today)", the number of entries, brought forward, money in, money out, the balance at the end, and where it starts and why. The card shows the days and the count, and keeps them, so a file saved later is the one described |
| "Date issued 4 October 2026" beside "May 1, 2022" | Month first everywhere: "October 4, 2026, 5:18 PM" |
| A question about a statement made a new one | `asksAboutAFile`: pointing back ("that statement", "my statement", "the PDF") and asking (what, is it right, explain, check) is a question. It goes to the model with that statement's figures (`statementBrief`): the days, totals, each year, the three largest each way and its notes. Asking for it again (give, send, export, again) still makes the file. None of the owner's 13 earlier file requests changes |
### 2026-10-05: asking, adding or looking, and the receipts to train on

Daily use, five reports. "MY BALANCE NOW IN MAYA IS 6000" came back with a
card saving the difference as unknown spending; "fix this it should know if
I am asking or adding entry or investigation etc". The savings warning
called Extra Cash, a reserve, "a saving". "Transfer extra cash to cash" was
asked how much; "Check my balance and transfer it" went to the chat, which
said it could not transfer and wrote a second card; "That's yesterday" was
told "I could not find a figure in that". "Thats apply today or this week?
A gas can last a week or 4 days" became a Parking card and a Gas card with
no amount. "Just usual not too deep, safe to spend" opened a budget change
for May 2027. And fourteen receipts: "Training receipts. Dont add this just
train". Nothing of the owner's was written or added; the receipt texts in
the tests are invented in the same layouts.

| Found | Done |
|---|---|
| A told balance made a card for the difference | The difference is explained and nothing is offered. The guess is held, and becomes a card only when the next message asks: "add it", or what it was, "it was food" (`differenceFollowUp.ts`). The answer ends "Nothing is added. Say what the ₱2,040.56 was ..." |
| "Extra Cash is savings" | Settings' own word: "a reserve, set aside", "a goal", or savings (`accountKinds` on the reference lists) |
| "How much?" of a transfer had no answer for all of it | "all of it", "everything", "lahat", "check my balance and transfer it" is what the account holds less the fee, and an "All of it (₱1,000.00)" button sits under the question (`saysAllOfIt`, `allOf`) |
| "That's yesterday" while it asked how much | The entry takes the change and the same question is asked again |
| The chat's card for the same transfer left the question open | A card for the entry a question waits on answers it; "I cannot transfer it" is taken out of answers like "I cannot add it" |
| "Transfer maya to cash" with no figure was not an entry without a model | The account before "to" is the source; a transfer between two named accounts asks how much |
| A question mark mid-message, then context, was cut into empty cards | `askedThenSaid`: a question followed by more words with no money in them (a count of days or litres is not money) is a question. The splitter offers no piece that asks or has no figure and no "paid" word |
| The router's "budget" alone opened a budget change | Only with words that name the budget or say to set something; "may" the verb is never the month May |
| "advice me", "help me budget", "I need help" were not questions | They are |
| A bill, a fee assessment and two checkout screens read as purchases | `notPaid.ts`: "not a receipt", "please pay on or before", "statement of account", an assessment's amount due, "Place Order". The owner is told what it is, what it asks for and by when, and nothing is added; "paid it from cash" or "placed it, paid with gcash" next makes its card (bill on the bills list, checkout as an online purchase, fees as school). A card a model made on one anyway is held back |
| A school's official receipt read 2,600.00 in one reading; the LTO total was in no reading | `amountInWords`: "Four Hundred Thirty One And 06/100 Pesos Only" is checked against the figures, and "...thousand only" says whole thousands. A receipt that is only a breakdown is the sum of its lines. "MODE OF PAYMENT: CASH" is cash |
| DEFERRED INCOME-TUITION on a receipt | The model is told a receipt is money paid out whatever its lines say; a fee breakdown is one row; a renewal or due date is not the day paid; RECEIVED FROM another person they pay for is On behalf; 0.00 lines are free items; two tickets of one purchase are one row |
| A GCash bank transfer's recipient was read from "Receipt sent to" (an e-mail) | The account name, and an address is never a recipient |

What the phone's reader could not read at all: the dessert receipt under
pink light and the faded supermarket tape. Those go to the vision model,
which has the new rules. The cinema tickets were unreadable on the device too.

### 2026-10-05: the paper reader is trained, not written

"Dont hard code those please train them." The kind of paper a picture is
(receipt, card slip, e-wallet or bank confirmation, ATM slip, account
history, bill, assessment of fees, checkout, quotation) now comes from a
naive Bayes reader trained on examples (`paperKind.ts`), not from rules
written for particular papers.

| Part | What it does |
|---|---|
| `paperSeed.ts` | Starter examples, invented in many layouts, none the owner's. Adding one teaches every reading after it |
| `paperMemory.ts` | The owner's own examples, kept in their `ai` record as `accepted` events with field `paper` (reading masked in `text`, filing in `entry`). The existing rules allow this shape, so nothing was deployed. Read whole with one equality query (`aiLogStore.papers`). Counted three times over the starter set |
| Teach mode | Pictures sent with "train", "don't add", "for training": each card has a kind picker and **Teach this** in place of Add to ledger, asks no questions, stays out of the batch bar, and comes back a training card after a refresh. A bill or checkout gets a card too |
| Learning from use | Every picture card added teaches: this paper, filed this way, paid |
| At read time | The model is told the trained kind and how sure, and the nearest taught paper with how it was filed (`taughtNote`). A paper that reads like a taught one is that kind; a new one is held back as unpaid only at 85% or more (`SURE_UNPAID`), because holding back a paid receipt loses an entry. The amount is read off the line the owner's example carried it on. A single picture like a taught one gets that filing where the model left a field open (`fileAsTaught`) |
| No model | A shop receipt the device is sure of makes its own card |

Measured on the owner's 14 readings (kept out of the repo): 13 right on
the starter set alone; the miss is the dessert receipt the phone cannot
read, at 0.35, below anything acted on. Leave-one-out on the starter set
is 61 of 68, and no paid paper is ever read as unpaid (asserted in
`paperTraining.test.ts`).

### 2026-10-06: safe to spend from the money, a chat box for a thumb, bills moved

The owner's earlier session, on another account, ran out before it pushed
anything: its branch, `claude/gallant-turing-ir537u`, sits at `6526489`
with no commits of its own. What it was asked is in the 6 October dump
(build `6526489`, taken 07:07), and this session picked it up from there,
with the owner's new asks: the send button "accidentally touched", the box
that "randomly sends", safe to spend "based on real things", moving Dito
from subscriptions to bills with every entry following, and the Find a
difference buttons ("add button then make it clean"). The dump stays out of
git.

| Found | Now |
|---|---|
| "What is my safe spending? ... remove the subscription and bills" (twice) and "You need to remove the subscription and bill to the equation" were told "Settings are yours to change": `asksSettingsChange` read "remove the subscription" as an order | A question, or a sum with the bills taken out, is never a change to Settings (`assistantScope.ts`, `safeAsk.ts`) |
| "Make me a breakdown of how much i can spend today" was drawn as an empty chart, three times; "Summary that i need a clearer picture" drew October by item | What is safe or left to spend is answered with the Dashboard's figures (`asksSafeToSpend`, `safeWords`, `answerSafe` in `AskPanel.tsx`), before the router is asked; a summary asked in words is said, with a chart beside it only when one helps. The router has the three sentences as worked examples |
| "How much i can spend today" was answered from the budget, PHP 297.95 a day, while the Dashboard said PHP 201.13 from the wallets ("Thats wrong check my balance again") | The model is given the Dashboard's safe to spend as its own section ("Safe to spend, the Dashboard's figure", `aiContext.ts`), told to answer from it first and to say the budget's pace only as the plan (`ai.ts`). The offline summary says it too |
| "Thats a question" after a misread message got "Sure, what would you like to know?" | It answers the message before it, and puts aside a card that message wrongly made (`saysItWasAQuestion` in `intent.ts`) |
| Safe to spend was capped by the spending budget, and a day's figure was the month's remainder over the days left, so spending PHP 3,201.00 in a morning lowered every day to come and never said today was spent | The owner's sum: wallets less the bills, subscriptions and debt payments still to pay is safe until the month ends; **today** is an even share of what is safe plus what today already spent, over the days left, less what today already spent (only spending is put back; income or money moved today changes every day alike); **from tomorrow** is the rest over the days after. The budget is worked out (`budgetLeft`, `budgetPerDay`) and said beside it when it is tighter, never in its place (`monthPlan.ts`). The Dashboard lays it out as a sum under a 2px ink rule and shows only the notes that need doing something about (`warnings`); Insights says the same |
| On a phone the keyboard's Enter key was a Send key, beside the full stop and delete | Enter is a new line on a touch screen (`enterSends`, `enterKeyHint="enter"`); only the Send button sends. A computer keeps Enter to send |
| Send turned into Stop in the same place: the second tap of the thumb that pressed Send stopped it ("Stopped. Nothing was saved.", 5 October 23:45) and the message was sent twice more | Stop sits beside Send and ignores a tap in the first 1.2 seconds; Send stays where it was, greyed "Working". The same words sent again within four seconds are a double tap, not a message. On a phone, a tap within 350 ms of the keyboard opening or closing, or of the box being touched, is not taken for Send |
| The box was locked while an answer came, so the keyboard dropped and the page jumped under the thumb | The box empties the moment a message goes and stays open; what is typed meanwhile is kept for the next message (`sending`, `setDraft` in `AskPanel.tsx`) |
| A bill or subscription could not change lists without its history being left on the old one | **Move to Bills** and **Move to Subscriptions** on every row in Settings, Categories: the name changes list and every row of it, live and in the bin, takes the new category; nothing else on a row changes and no total moves, since the two share one budget line (`checkMove`, `moveInLists`, `moveRows` in `kindRename.ts`; `handleMoveKind` in `App.tsx`). On the owner's data: Dito Prepaid, 13 entries |
| Find a difference: "Open #3893" was a borderless button beside outlined ones, and "Move to the bin" was the same | Every action is outlined; one entry that makes up the difference has Edit and Move to the bin, and the sentence says which to press |
| "Rescan the other one" after "Part 1 of 2 of the list could not be read" did nothing; "Read the images ..." was answered by the model | "rescan", "retry", "the other one", "the rest" and plural picture words read the picture again (`capture.ts`); with the picture no longer held (it is never stored), the chat says so and to attach it again |
| "Maya banks not maya" after "my real balance in my maya is 3536.16" asked for the figure again | A short message that names only an account takes the balance said just before it |
| Two receipts sent together (7-Eleven PHP 426.00, a restaurant PHP 2,475.00): the 7-Eleven card was kept with the restaurant's reading, as PHP 426.00 out of Maya, and would have taught the next receipt from that restaurant the wrong amount and wallet | A card keeps the reading that shows its amount, and with several pictures and none showing it, none (`printedIn`, `paperOf`); a lesson whose amount its own reading does not show is never used to file a paper like it (`filedOnItsOwn`), which also sets aside the one already in the owner's record |
| "is the new budget reasonable?" was answered about a November card, while October's budget had been changed the night before | The newest budget change of the last month goes to the model: "The new budget" means this one |

**Checked:** typecheck (`tsc -b`), the suite (the same 42 files that need
the private fixture, and the one `pickableYears` test that already failed,
and nothing else; 2,700-odd passing, 40 new), and the 42 files run with a
stand-in fixture built locally from the dump, compared test by test against
the untouched commit: the only differences are the tests changed or added on
purpose. In the running app at 390 by 844, dark: the Dashboard's sum, Move
to Bills on Dito (13 entries, then under Bills with its last payment), the
phone box keeping Enter as a new line, emptying on Send and answering the
safe to spend question; the four buttons fit at 320 and 390 with no
sideways scroll.

**Database rules:** no change. Moving a bill writes the same row with a
different category, which `validTransaction` already allows, as a rename
does.

**For the owner, not changed:** the father's Globe Postpaid of 6 October is
in once (#3900, PHP 599.00 out of Maya, and #3901, PHP 600.00 back in cash),
whatever the chat's repeated "Added" lines suggest. "Subscriptions" is also
on the list of kinds of spending; it is the owner's to remove or rename.

### 2026-10-06 and 7: one figure per question, limits that work, borrowed money followed

Asked: "fix all calculations and data ... all sync no redundancy", the
sign-in and loading screens clean with Sign out under Data only, the AI to
know today, yesterday and tomorrow, a PHP 95.00 meal the chat called
"within" PHP 80.64 a day, "in budget make sure the individual limits
works", and, on 7 October, "knows how much money I have that is not from
loan or credit then it warns me". Two audits ran as workflows (figures,
then limits), each finding proved with a throwaway test; every one fixed
below except the owner decisions in §7.

| Found | Now |
|---|---|
| "You owe" worked out four ways: money held for someone counted as owed on the Dashboard and not on the Debt screen; the Settings rail dropped archived debts and showed -PHP 1.00 | `owedTotals` in `debt.ts`: you owe, owed to you, held for others, paid for others, each at zero or above. Every screen, the offline answer and the AI read it; net worth's total does not move |
| The AI's net worth and the balance rule were written out in several places | Net worth from the screens' own functions; `walletDelta` in `balances.ts` is the one copy of the three-term rule (checked identical on every wallet of the owner's data) |
| A chat "loan statement" counted money lent out as owed; a statement for this month dropped entries dated later | "loan" and "debt" statements are what was borrowed; a statement runs to an entry dated later in the period |
| A PHP 95.00 meal "within" PHP 80.64, then defended when asked why | The owner's everyday prices go to the model set against today's figure (`dayFit.ts`); an answer that calls an amount within a day's figure it is above gets a "Check this" line; "why did you say that" checks the earlier answer first and the reply starts by owning it |
| Four different "a day" figures; the pace judged from five days with a repair in them; "is the new budget reasonable?" answered for November | One day rule (`dayFigures`, `safeAfter`, `weekAhead` in `monthPlan.ts`) for the Dashboard, what if, afford and plan answers; the pace alert waits a week and the model is told the first days are not a pace; a question about the set budget is answered against the usual month and what is left (`judgesSetBudget`, `judgeWords`) |
| Per-category limits: write-offs and debt fees not counted, a limit on Subscriptions counting nothing, junk input removing a limit, limits hidden past the top 8, Undo reverting one month of three, chat "set food budget to 3000" replacing the whole spending budget, no alert anywhere when a kind went over | `spendingTrackByKind` and `limitable` in `kinds.ts`; the Budget screen's editor checks input, opens on the months a limit covers, asks before replacing another month's limit, edits a closed month with a reason; Undo covers every month of one save; the chat reads kinds, plurals, "by", remove, years and "until december", answers questions about limits (`limitAsk.ts`) and re-plans a card on Apply; alerts for past and near a limit; the AI is told every limit; limits are in the CSV |
| Nothing knew which money was borrowed | `borrowed.ts` follows money drawn on a loan or credit line through every transfer and withdrawal: own money is spent first, a repayment lowers what is borrowed in hand, income and a loan on the same day both arrive before that day's spending, money held for someone is kept apart and used last. Said in the note after saving, in alerts, on the Add form before saving, in afford answers, on the Dashboard ("Your own money") and to the AI. On the owner's data: the food of 21 to 26 September was paid with the Maya Credit drawn on 18 and 20 September |
| Sign-in showed a button while it checked | One centred screen, the button only once it is known to be needed; Sign out is under Settings, Data |

**Checked:** typecheck (`tsc -b`, in a clean copy), the suite (the same 42
files that need the private fixture and the one `pickableYears` test, and
nothing else), the build. The fixture tests whose pinned figures this
touched were updated by reasoning, not run: `alerts.test.ts` (burn rate
rounds down), `budgetView.test.ts` (kinds add up to the spending track).

**Database rules:** no change.

### 2026-10-11 and 12: the backup's faults, spending over several days, carry-over

Asked: "fix all, specially in AI" with the full backup of 7 October; edit
not working; "the UI is out of the edge"; then safe to spend "if I didn't
spend today or yesterday"; "make the AI know everything, even the
settings" and every budget change; an InstaPay QR Ph card asking "Where did
it go?"; and spending that covers several days ("dont call it span").
Two analysis workflows ran over the backup; four of their lenses (capture,
edit, UI, and the verifiers) stopped at the usage limit, so the device,
reasoning and ledger findings were fixed after replaying each one on the
backup at the moment it happened. Pushed as 789b8db, 061c51c, d286538 and
a0f15a5.

| Found | Now |
|---|---|
| A pasted receipt became three cards, one for hundreds of billions read from its reference number | Reference, masked and 10+ digit numbers are never amounts; a confirmation is one entry (`identifiers.ts`) |
| Chat card fields broke mid-word against the panel edge | The narrow-panel rule sat above the rule it overrides; moved after it. Phone spacing on Budget and Activity had the same fault |
| "Yes" to an amount above today's safe figure; plans and 2000 to 2099 without worked figures; set budgets judged without the money; a week's budget answered with a month's; challenges checked only the last answer; three "usual" figures per item; on track against the pace alert | Fixed one by one, each with a test (`affordAsk`, `withoutYears`, `judgeWords`, `asksShortBudget`, `challengedAnswer`, one usual month in `aiChatContext`, the pace line decided by the alert's own test) |
| Opening balances counted as true income once their item was renamed | Found by the Opening category as well as the old item name; no historical figure moves |
| Year-end rows filed under Opening opened as a starting balance and saved as money credited twice | `notEditable`: not opened for editing, with the reason; income never carries a hidden second account |
| Borrowed money lost its mark through archived and goal accounts; screens counted different accounts and days | Followed through every named account; one account list and one cut everywhere; needs include bills and fees |
| Not reported: a fee saved inside a withdrawal, a day closing below zero | Integrity warnings, the last 90 days only, reported never corrected |
| Unspent money's effect on tomorrow and on a run of days was never said | `ifNothingMoreToday` and `safeOverDays` in `monthPlan.ts`, in the chat and to the model |
| The model knew neither the settings nor the budget history | `settingsContext.ts`: every setting in words, every change counted by month |
| Spending over several days | `covers.ts`: one row with `coversTo`, spread evenly over its days by every report (`reportRows` in `App.tsx`, `useAi`, `AskPanel`); the form's One day / Date range choice (the "Work it out from the money left" box was removed at the owner's word: "my goal is just to record a spending in a range"); an entry inside one can be taken out of it |

**Checked:** typecheck (`tsc -b`), the suite (only the 42 files that need the
private fixture fail), the build, all in a clean copy; the new form controls
in a phone browser on the backup. Not seen: the edit and UI lenses' sweep
of every screen, and any of this against a live model.

**Database rules:** changed. `coversTo` is validated (spending only, after the
first day). Publish `firestore.rules` (§6 step 1). Writes work before
publishing, since the rules check required fields, not the field list.

Then, the same days:

| Asked | Where it lives |
|---|---|
| Ranges said in chat, entry or question | `daysIn` (`readEntry.ts`) reads "oct 9 to 11", "span of", "between ... and", "hanggang", weekdays, "last 3 days". An entry fills `coversTo` (`AskPanel` step `ranged`); "how much did I spend from X to Y" is a question (`readSpendAsk`). The model's route and extract rules say the same. |
| Ranges shown everywhere | Database date on two lines; Statements date column, phone line and PDF ("to Oct 11"), plus "Covers ..." in the detail; Insights says "spread over ..., about X a day" instead of a one-centavo day-on-day change. |
| Statements cut to part | `statementFilter.ts`: a Show picker on bills and subscriptions (bills only, subscriptions only, one by name), transfers (between your accounts, cash withdrawals, sent out, one wallet), revenue, expense, savings (one account keeps its own balance) and the debt sheets (one lender). Totals, running column, CSV and PDF follow it. Chat reads the same cut (`withCut` in `exportAsk.ts`): "subscriptions only statement", "Spotify statement", "cash withdrawals statement", "Maya statement". |

No further database rule change: the cut is a view, nothing is stored.

### 2026-10-13: the back-read, and the budget moved by income

Every message of the chat was read back into a list (scratchpad requirements,
64 messages, sections A to F) and audited against the code with tests on the
owner's 10-12 backup. Fixed from it:

| Fault | Fix |
|---|---|
| Bell called the three days of #3933 a duplicate and offered to bin one (B6) | `wholeRows` (`covers.ts`) puts spread parts back together; record checks, far-ahead, extra zeros and the same bill twice read whole entries |
| "Safe to spend today PHP 0.00" every day a range was still running (B1) | today's money out reads whole entries: a range leaves the wallet on its first day |
| A range crossing the month end counted whole in its first month (B8) | the Add preview, save note and chat budget judgement count it by the days in each month; the form says what falls after |
| Take it out of the trip moved money between wallets, or applied after the date changed (C5) | offered only for the same wallet, dropped when the entry stops matching, re-checked on save |
| Edit refused 393 real rows (no source wallet, fee only) and a chat edit looked like a new entry (C2) | an edit keeps a side the row never had, with a note; a chat-loaded row shows Editing # and Stop editing |
| Spending over its own budget said "left" in the bell (B3) | a `spending-over` alert |
| Held money spent on wants had no alert (B5) | `held-wants` alert, named by the person |
| The chat box: message vanished while routed, re-touch skipped the guard, Send 4px under the text (A1, A2) | the sent message shows at once; touching the box arms the guard; 12px between the text and Send |
| "remove the subscription and bills", "after the bills", "minus the bills" sent to Settings or the model (A3) | read as safe to spend |
| "I'm asking you", "That's a statement" (A4) | re-asked, or answered as a remark, never a PDF card |
| "//" notes about the budget acted on (A5) | notes are read before every other reader |
| Budget history in UTC and oldest first within a day; "did I change my budget" made a budget card (A8) | local day and time, newest first by the instant, reason shown; history wordings widened |
| "oct 20" read as PHP 20.00; "next 5 days" read as one item (A9) | a date's day is never money; runs of days answered |
| A run starting today gave a saving figure above keeping, and a run past the month end was cut silently (B4) | saving equals keeping; the cut is said |
| "Maya" read as May in statement requests (A16) | May is only the month as a whole word, never before "Bank" or "I" |
| Day shares counted as entries in chat and Insights (A14, D7) | counted once by `coveredBy`; the largest is the entry with its days |
| Activity said "coversTo" and raw dates; statement CSV dropped the last day; Today and Yesterday missed a range (C7) | words, dates, a Covers to column, overlap filter |
| The detail sheet, delete confirm and Bin showed one day for a range (owner, screenshot 13 October) | `shortDays`, and a Days line in the sheet |
| The AI button covered Show 25 more and Save on PC (D1) | the card keeps the button's reserve under it |
| "Where did it go?" matched complete transfers; no Income answer (A12) | only money that arrived from nowhere; Income offered |
| Notes said in chat were dropped (A13) | "note: ..." goes into the entry's Notes |
| The AI had no balance for yesterday, no closed credit lines, and an old budget recommendation for unrelated questions (A6, A7) | wallets at the end of yesterday and now; closed lines and kind notes; the recommendation only for questions about it |

**Income-based budgeting** (owner, 12 October 2026). `incomeBudget.ts`: income
since the budget was last set (never borrowing, opening balances or moves
between own accounts), moves into savings since then, and the most the
spending budget can be with the money held now (spent plus safe to spend). A
split into spending, bills and savings is refused when it hands out more than
came in, or when a spending raise and money kept for savings would be the same
peso. The Budget screen shows it as "Money that came in" under the planner,
with "Lower it to" when the budget already promises more than the money; the
chat answers "I got 10k, adjust my budget" from the same figures, and the
model is given them. Every change is one revision, with the reason. No
database rule change: the budget rule checks only the two monthly lists.

Then, the same day (owner: "you haven't implemented ... I can adjust it based
on income", and the card was "kind of confusing"):

| Asked | Where it lives |
|---|---|
| Plan a month from income | The budget editor's "Work it out from income": the income (filled with what came in, or the usual), savings by amount or 10/20/30%, bills; spending = income less savings less bills, held to what the money keeps for the running month (`budgetFromIncome`). Saved with the reason in the history |
| Chat | "base my budget on my 10k income, save 20%" makes the usual budget card from the same sum (`readIncomePlan`); "I got 10k, adjust my budget" is answered with the figures |
| The card, clearer | "Budget and your money": four figures, one sentence, one button; the split only when money came in, pre-filled, quiet until typed |
| Every part knows | A budget that promises more than the money is a Dashboard warning, a bell alert (`budget-beyond-money`), a line in the chat's safe answer and in the AI summary; income after the budget was set is a bell alert (`income-since-budget`) |
| Same-day income | Income saved before the budget change on the same day is not "since" (the save time is in the row id) |
| The rest of the list | Spending statements split a range by period (D6); weekends read as Saturday and Sunday; "Maya Bank" and short bill names in statement requests; one pace figure named for the model; cut sections named when the context is trimmed; chips guarded against stray taps; "Other days" for the pie's last slice; "not in a usual month" for "usually PHP 0.00"; no "fits the budget too" after a No |
| Size | The AI summary was 4,630 bytes on the 13 October data: five alerts at 110 characters, settled debts and empty accounts counted not listed; 3,759 now |

Tested: 2,000 seeded random ledgers each for the split, the from-income sum and
the range round trip; the owner's October replayed day by day; every screen
and the bell at 1280 and 390 on the 13 October data; the budget editor, card,
bell, Dashboard and chat driven in a browser, phone and PC.

### 2026-10-13: On behalf in plain words, and a remainder cleared in one press

The owner paid PHP 599.00 on a relative's phone bill, was given PHP 600.00
back, and the line read "owes you -PHP 1.00" with no way to clear it. They
also could not find the person under "You hold theirs", because he was on
the other side, and found Held, Released and Retained confusing.

| Fault | Fix |
|---|---|
| Accounting words | The six On behalf choices are "Paid for them", "Paid you back", "Let it go", "Received for them", "Given to them", "Kept as yours" (`debtWords.ts`), on the form, Home, statements and in what the AI reads. Meanings and figures unchanged |
| Person not found | Every On behalf person is a button on the form, from either side, with what is left; a tap moves the form to their side and picks them |
| A minus left on a line | `domain/settleLine.ts` works out the one step that makes a line zero, says it in a sentence before the press, and saves it as one change. Past zero, either side: one "Cleared" row on the line (no wallet, notes `Cleared: no money moved.`, `isClearing`), counting as neither income nor spending, because the extra is already in or out of a wallet. A remainder still owed: let it go (spending on behalf, neither for a loan). Still held: kept as yours (income) |
| Where | Home's On behalf rows, the Add form (beside the picked person and in the side list), and the Debt screen for small remainders on a loan (PHP 100.00 or less, so a debt is never one press from forgiven). The chat: "clear Father", "keep the 1 peso from Father" offers a "Clear a line" card |
| Every part knows | The AI's context says when a line is past zero and that "clear NAME" makes it zero; the assistant's scope names the plain words. A minus is shown as the extra, never as a minus owed |

Tested: `settleLine.test.ts` (each case, wallets unchanged, the line at zero,
income up by the extra); in a browser on the 13 October data, Home's press
took the line to zero with every wallet the same, the phone form showed the
person from the other side and the step, the chat card cleared it, no page
errors, no overflow at 390.

### 2026-10-13, later: the 13 October backup's reasoning faults, and the clear redone

The first clear (edit the reimbursement down, add the extra as Revenue into
the wallet) moved no wallet, but the owner read the "+PHP 1.00 Revenue into
Cash" row as a peso that was not there and binned it, which did take a peso
out; restored, the figures are right again. Their record #3938 stays as it
is. From now on a clear past zero is one "Cleared" row with no wallet, no
income and no spending (above). On the form, tapping a person keeps the side
chosen ("Kept as yours" stayed "Kept as yours"); with no line on that side,
one is started under their name.

| Fault in the 13 October chat | Fix |
|---|---|
| "make it equal to 14000", "14000 all total", "set November to 14000" made PHP 14,000.00 of spending and PHP 0.00 for bills, or went to the entry editor | A total (`total` on the ask): bills as set, or as the usual month plans them, and spending the rest; "make it N" after a budget card or proposal remakes that card (`readBudgetTotal`); "add that" after an answer naming both lines takes both |
| "add that as budget" went to May | The proposal's month is the one after "for", never the months the figure was worked from (`proposedMonthIn`) |
| The model said it "cannot apply" a budget, or that the card is "on the Budget screen" | Told the card is made in the chat and which words make it |
| "Check this" under a wallet balance, a transfer and "below the PHP 500 warning" | Under, below and within are fits only before a figure or a limit; balance and transfer figures are not fits (`dayFit.ts`) |
| "You forgot the 16 fee" | A change card adding the fee to the entry just added, or "already has the fee" |
| "Not a chart, I want it in text" read as a search for "Chat" | The chart just drawn, written out with every row |
| "How much have I earned since the beginning", "no Framelink, all incoming" | App-worked true income over the whole ledger or from a year, by source, one source only or left out (`earnAsk.ts`) |
| "Can you search Framelink Media": "I'm not able to perform searches" | The ledger searched in the chat, falling back to fewer words (`ledgerSearch.ts`) |
| "the final limit matches the safe figure" of a month since changed | The budget history says what is in force now for each month |
| "because aI is switched off" | Capitals kept; the line shortened |

### 2026-10-13, last: On behalf end to end, one person dropdown, archived people reopen

A scenario test ran one On behalf cycle (paid for, paid back past zero,
held, given, kept, let go, cleared) through every part; the money core held
(wallets, lines, income, spending) and these were fixed:

| Fault | Fix |
|---|---|
| Statements counted write-offs and "Cleared" rows as money out: "kept as yours" read as out on the revenue statement, the account net was off by every write-off | In and out are money through a wallet; revenue and expense statements total income and spending; a one-wallet statement follows the balance rule (`walletDelta`) |
| A "Cleared" row raised "1 row needs review" | It moves no wallet by design (`integrity.ts`) |
| "Dad is PHP 1.00 below nothing" | For On behalf: "Dad gave you PHP 1.00 extra", with the clear step |
| "Settled: Dad, Dad" for the AI | Two lines under one name are told apart |
| A "Cleared" row opened in the form failed with "Pick the wallet" | It is not editable; the reason says to bin it to undo the clear |
| "clear dad" with two Dad lines found nobody | The words pick the side, else the one line with something left |
| Buttons for each person did not scale, and a picked person beside an empty name box read as two questions | One searchable dropdown: money still open, settled, on the other side, archived, and "Someone new" last (the only way to a name box); the side picked stays |
| Archived people were refused ("reopen it in Settings") | Saving an entry for them reopens them, from the form or the chat (`handleSave`); the chat's person list shows them as "(archived, reopens)" |

### 2026-10-14: how to answer is part of the question; wallet alerts by use; no gaps

| Asked | Done |
|---|---|
| "Know when to draw, communicate, not show it instantly" | `presentationFor`: asked for by name (chart, pie, bars, trend, graph, over time) is drawn; asked written (summary, detailed, list, explain, not a chart) is written from the app's own table, every row with its share; not said ("show my spending", "breakdown", "where did my money go") is written and the picture offered in one line; "pie", "bars", "trend" or "yes draw it" next draws that same question (`drawReply`). A chart beside a written answer only for change over time. The model is told the same |
| "Gcash is empty every single time" | Wallet alerts by use: below zero always; just ran low, once for three days; low and still spent from in the last 7 days, a warning; left low on purpose, nothing |
| Statement text cut off | PDF rows grow to fit (description up to 14 lines, notes 40); on screen descriptions wrap |
| Budget phrases the app suggests | "set October to December to 9000", "set bills and subscriptions to 2000", "set November spending to 12000 and bills to 2000" are budget cards, never an entry edit; 2000 to 2099 are money unless beside a month; a budget with no line named is the whole month |
| PC Budget gaps | Cards no longer stretch; where it went sits beside the planner and the bills run across the full width under both; kind names are not a row of links; "Budget and your money" is a panel |
| Income answers | Money held for someone is not borrowing; kept as yours is income |

Later the same day, from the 13 October audit: the model now sees every card
and chart in the conversation as a line of history; debt movements reach it
in the owner's words (Paid for them, Cleared), and On behalf lines say what
counts; charts reach it with every row, its share and the sum of the rest;
"how to use this system" lists the screens and the commands; "can I go to
gym?" gets the app's afford reading; its instructions use Edit, the plain On
behalf names and every new command, with one rule about cards instead of two
that disagreed; alert lines are cut at a sentence; Settings row actions are a
compact row on a desk. Then: entries spread over days count once in the AI's
tallies; "received" says how much of it is Cash on hand, which true income
leaves out; the plan and pace figures are labelled as the plan; a
"realistic" budget is held to usual income; "for the next 3 months" across
a year end says on the card which months are next year's; the AI is pointed
to "Budget and your money" and the chat commands, never a section that is
gone. Last: "compare" means two periods ("compare to Elon Musk" drew a
budget chart), side-by-side charts are offered unless asked for, every
tally names an item one way and counts a spread entry once, and the picture
reader knows "lent" and "collected" for a loan to a person. Every finding of
the 13 October audit is now done; its phone, PC and sync lenses never ran
(session limit) and were covered by hand: the On behalf scenario test, the
Budget and Settings layouts, the wallet alerts and the statements.

---

### 2026-10-19: safe to spend carries over, read from the 19 October backup

- **Carry-over said, not hidden.** "I didn't spend yesterday, should it be
  72?" was told "today's allowance is unchanged". `monthPlan.ts` now has
  `yesterdayOf` (yesterday's share and spending, worked out from the entries
  up to yesterday), `carryOver` and `carryWords`: what carried over, today's
  figure beside what it would have been, the most that can go today if the
  owner uses all of it (and the rate after), and tomorrow's figure if nothing
  more is spent. The rule is unchanged (an even share of what is safe, over
  the days left); both views of the one pool are now said. Dashboard caption
  and line, the chat's safe answer and the model's context read the same
  function. `carryOver.test.ts`.
- **Carry-over questions route to the safe answer** (`asksCarryOver`), and are
  never a card's answer (`looksLikeAnswer`). A card's question older than two
  hours no longer takes the next message (`ASKING_GOES_STALE_MS`): one from the
  night before took "but look I havent spend yesterday" as its answer.
- **Two pictures, one message:** each picture was read with the typed words,
  so the words' entries came back once per picture (five cards for three).
  `typedOnce.ts` keeps them once when the message says the amount; two
  pictures' own amounts are left alone.
- **Reconcile:** a statement line read twice word for word is said once, "listed
  twice: if the picture shows the same line again, add it once".

### 2026-10-19, second pass: the 13 October chat back-read, replayed on today's code

Each conversation since the 13 October backup was replayed in the browser
(`chat3.cjs`, the 19 October data). What still failed, and the fix:

- **Interest from a balance screenshot** was the month's interest total read
  off the screen (₱5.27); the balance less the ledger was ₱0.77.
  `interestFromPicture.ts` replaces the interest readings for that account
  with one card for the difference. The picture's balance is remembered for
  an hour, so "compared to the screenshot" uses it instead of asking again.
- **Budget:** "validate that budget if it fits" after a recommendation is
  answered by the app, yes or no first, then the one held to the usual
  income; "one that would fit my needs" is held to income when the usual
  month is more. "Add that" then applies the held one. The model had offered
  the same over-income budget twice and invented a ₱14,000 limit.
- **Follow-ups:** a period alone ("All years", "how about 2025") asks the
  question before over it (`periodOnly`); "Data", "the numbers", "table"
  after a chart write it out row by row; "Total summary of school spending"
  is a sum (`readSpendAsk`), not a by-day list of zeros; "That's a question to
  the AI" asks the question before again.
- **The bell** no longer shows "Money left quickly after it arrived" for
  money that arrived over 14 days ago; it led "What needs attention?" with a
  September event. Insights keeps the history.

### 2026-10-19, third: "add that new budget" applies the answer just given

"With my recent income what can you propose in budget change?" was read as a
plan to make (the word "with"), so it got next month's recommendation; the
model answered with October's income figures from its context, and "Ok add
that new budget" put November's ₱15,172.00 on October, ₱12,528.00 down.
Now: a question with no figure is not a plan (`readIncomePlan`), so it gets
the budget against the money that came in; "add that" after that answer is
its move (raise by what the money keeps, or lower to fit when the answer
said it is over); a recommendation is applied only to the month it was for.

### 2026-10-19, fourth: the owner's own past questions replayed

Every distinct question in the chat log was sent again on the 19 October data
(`chat5.cjs`). App-made answers that were wrong, and the fix:

- A pie has to be parts (`buildChart`): "pie of food" drew 31 days with empty
  slices; it is now the weeks of the same month. A one-slice pie (Framelink
  income by item, 100%) is split by year or month. Zero slices are dropped.
- "Show my income vs spending this year" wrote only the income: both sides
  are written now, with what was kept.
- "I gas last night 200" was dated today: "last night" and "kagabi" are
  yesterday (`readEntry`, `filipino.ts`).
- "Edit #3948 amount 0.27", "#3948 should be 0.27", "edit the last entry
  with 1000 not 1050" found the row but made no change card
  (`readEditAsk`): they make one now.

Checked and fine: safe to spend, can I afford, school today, gym, spending
by week and by year, a debt payment card (the harness cannot read form
fields; a screenshot showed it filled), delete the last entry, compare months.

### 2026-10-19, last: the final audit, and money until the next income

Six auditors were run on the 19 October data; budget, debt and
notifications reported (24 faults, all fixed: c57a7e8, 9ff9050, 0fdec32,
79751bf); safe to spend, Insights and the AI were stopped to save the
owner's credits (Insights was checked by hand at month level and agrees).
New: debt questions answered by the app (`debtAsk.ts`), and "salary on the
7th, will I have money the first week, should I loan?" worked out by the app
(`bridgeAsk.ts`, `dueIfBorrowedOn`): days until the money, what falls due
before it, a day's figure, and when a borrowing would be due on each credit
line. Not re-audited: the AI chat's routing as a whole, and safe to spend's
edge days (month's first and last day, a bill paid today).

### 2026-10-19, after: the Maya savings screenshot, read and answered

From the second 19 October backup and its screenshots.

- A picture holding only a balance (a savings home screen) was answered
  "No transaction was readable", though the model had read the balance:
  the empty check counted rows only. It now compares the balance with the
  ledger, and a few centavos more on a savings account is offered as
  interest (`balanceFromPicture`). The interest question with such a
  picture had the same fault.
- The reading rules (`ai.ts`) name every kind of balance screen (Total
  savings, Personal savings, a goal, an app's home figure), say which of
  the owner's accounts a savings screen is, read figures digit by digit with
  their centavos, and never return nothing when a peso amount is plainly on
  the screen. An unpaid bill or checkout still returns nothing.
- A typed balance with no account named ("its 3543.08 thats my new
  balance") finds the account (`interestAsk.ts`).
- Find the difference blamed a doubled PHP 0.23 income for a ledger PHP 1.23
  short. A duplicate that pulls the other way is now said apart and never
  counted (`against` in `investigate.ts`), so the PHP 1.23 is offered as
  interest.
- "Add it" with a card open names the card and where to press; saving is
  still the owner's press.
- "Should I eat outside tomorrow?" is answered by the app from tomorrow's
  figure and the owner's usual meal price (`eatOutAsk.ts`); the model had
  quoted PHP 51.97 from an old answer.
- "3,941 entries" and "#3,948" are no longer read as peso figures by the
  figure check (`aiFigures.ts`).
- Needs review (6) in that backup is data for the owner, not an app fault:
  three withdrawals with the machine fee inside the amount (#3812, #3817,
  #3824; the Edit form splits it in one press), #3818 whose total leaves out
  its PHP 18.00 fee (opening it in Edit and saving sets the total), and Maya
  below zero at the close of 26 September (#3823, #3824, #3831).

### 2026-10-20: the chat history back-read, and Needs review that says what to do

All 400 chat turns of the 19 October backup were read, and every owner
message that could still go wrong was replayed on today's code.

- Needs review: the chat ran the checks without the accounts and found 1
  where the Database found 6. Both now use one definition (`flaggedRows`
  with the accounts). "Should I delete it?" is answered first ("No, do not
  delete them"), each row says **What to do** (`todoFor`), Edit is the button,
  and Move to bin is offered only where a check can mean a copy. The
  Database's flagged rows and their sheet say the same.
- "Edit, never Correct" (W4): the found-rows card footer, the learning lines,
  Settings' list of what the owner changed, and two closed-month refusals.
- A question about what was just done ("so why did you add that?", "are you
  sure? look 28k all total") never makes a budget card; the second made a
  November card in an October conversation.
- The salary-gap follow-up held for eight turns and took any "how much":
  "How much did I spend this month?" was given the salary answer again. It now
  follows only straight after, and only about that money.
- "You forgot the 16 fee": the change card now says "fee PHP 0.00 to PHP
  16.00".
- "Can I go to gym?": things named only in descriptions (Self Care, "Gym")
  have a usual cost; the wallet list names a wallet below zero.
- "No framelink media like all incoming" is all income, not all but
  Framelink; "Like since 2022" re-asks the question before with the period;
  "not a chart, in text" with no chart on screen answers the question before
  in words.
- "within the PHP 27,700.00 budget" is no longer flagged as something that
  does not fit the day.

### 2026-10-20, later: Needs review fixed in one press

"I want something to fix it" (the owner, after the list said what to do).
`reviewFixes.ts` works out, for each finding with a fix that follows from
the ledger, the same entry edited, shown as the chat's change card: record
number kept, what it does to each wallet said, nothing changed until Apply,
Undo after. Every fix is tried on a copy and the checks run again; one that
would be flagged another way is not offered. The checks themselves still
only report.

- Fee inside a withdrawal: split out and filed as Spending / Transaction Fee,
  as the form files it (Cash goes down by the fees).
- Total without its fee: two cards for the same entry, "fee counted" and
  "no fee", each saying its wallet effect; applying one sets the other aside.
- A wallet below zero at a day's close: the next money in, dated that day,
  when that clears it and breaks nothing; else that day's payments dated the
  day the money came. Each says "apply this only if" what must be true.
- "Like what to do?", "can you fix it so I can click it" after the list
  point to the open cards, or show them again.

On the 19 October data all six rows have a fix, and with them applied the
checks find nothing.

### 2026-10-20, last: what an edit does, the said wallet, sideways photos

- `editImpact.ts`: what an edit does to each balance and each month's
  spending, from `walletDelta` and `costOf`. The Edit form says it under the
  changes ("When saved: Cash goes down PHP 18.00; September 2026 spending
  goes up PHP 18.00"), including a save with nothing typed that only puts a
  stored total right (#3818's case). The fix cards and "would that break my
  budget or balances?" use the same words.
- "Can you implement a fix?" goes to the Needs review fixes whenever rows
  are flagged, after a reload too; restored review cards keep What to do.
- "I use gcash" with a receipt: the wallet the message names fills the card
  before the usual wallet does (`infer.ts`, `saidAccount`).
- Sideways or upside-down photos: when the device's reading is poor it reads
  the picture turned a quarter each way and half round, and keeps the most
  readable (`readableScore`). On the owner's sideways 7-Eleven slip the
  upright turn scored 99 against 49 to 55 for the others. The picture prompt
  says the same, and that a wallet the message names wins over the slip's.

### 2026-10-20, fault: the review fixes moved balances that were right

The owner applied the fee fixes and their Cash and Maya, which matched what
they held, went down PHP 52.00 and PHP 18.00. The checks were right that
the rows looked odd and wrong that the balances were: the money had already
been squared elsewhere. Lesson: a fix that moves a balance is never offered
on trust.

- "My balance is off now", "undo the fixes": a "Put the review fixes back"
  card restores every entry from the fix cards' own before and after,
  including cards made before fixes carried a heading (any change applied
  after the review answer). Rows edited again since are left alone.
- Every finding is offered first as "keep it as it is": it adds
  `KEPT_NOTE` to the entry's notes, moves nothing, and the checks stop
  listing it. It shares a group with the finding's fixes, so one press sets
  the others aside.
- A fix that moves a balance says where it ends up ("Cash really holds X
  once it is applied (it shows Y now)"), and the chat says to check real
  balances first.
- The explanation sits inside each card, not in a message above it; one
  notice per Apply names every entry ("Edited #3817 and 2 more"); a total
  changed alone is named, and the Edit form no longer skips saving it.

### 2026-10-20, later: put-back refused by the database; loans like On behalf

- The put-back of #3818 was refused: `firestore.rules` takes a row only when
  total equals amount plus fee, and the imported original (PHP 1,000.00 with
  an PHP 18.00 fee, total PHP 1,000.00) breaks it. `consistentRow` writes
  such a row with the fee its total implies, which moves every wallet as
  before (#3818: no fee, Maya and Cash as the owner had them). The put-back
  skips rows already back and never puts back a put-back card. On the 20
  October backup this gives Cash 594.00, Gcash 751.00, Maya 302.46.
- A total that leaves out its fee is offered "keep the balances as they
  are" first (the same `consistentRow`); a notes-only keep would be refused.
- "fix my balance" puts the fixes back (before Find the difference); every
  applied change card has "Put it back as it was"; a question asked with a
  card open ("what do you recommend?") is answered about the card.
- Debt in the form is one grouped dropdown like On behalf: You owe, Owed to
  you, Paid off, Archived (reopens on save), New personal loan. The chat
  matches an archived line named outright ("paid 1000 to PNB loan") and a
  person named by title alone ("lent 300 to Tita using cash").

### 2026-10-20, last: Insights opens a month; marked money only

- Insights: a month picked on the year chart offers "Open <Month YYYY>", as
  a Dashboard click does. A message that marks its money (PHP239.00) counts
  only those figures, so "MICROSOFT 365" is a name, not PHP 365.00. A
  paid-off debt line is no longer picked for you in Add.

### 2026-10-25: the 25 October backup, the phone bar, next month

Read from the 76 chat turns since 20 October in the owner's backup.

- **Phone bar.** Always five, Add raised in the middle in ink, not green
  (owner: "dont use green anymore in add"). With AI off, Insights takes the
  AI tab's slot. The level green pill and its CSS are gone. Style guide 3.8
  says so.
- **Next month.** `nextMonthStart` (monthPlan.ts): nothing resets on the
  1st; what is not spent carries over, less the new month's bills,
  subscriptions and debt payments, over all its days. The Dashboard shows it
  in a month's last seven days, and the AI context carries it every day.
  Asked in the chat ("what happens to the available to spend if the next
  month sets in"), the app's own answer leads with it (`asksNextMonth`,
  `nextMonthWords` in safeAsk.ts).
  On the 25 October backup November starts at PHP 0.00 a day: PHP 700.85
  left against PHP 1,522.00 of November bills, until money comes in.
- **"I bought food 711, 100 pesos"** made a PHP 0.00 card and a PHP 100.00
  one: the comma split read 7-Eleven's number as a figure. One entry now.
- **Charts after words.** "In pie" after "Summary my spending" drew the
  kinds (Spending, Bills, Subscriptions), not the items just listed; "Chart"
  after a food comparison drew all spending. The last money question
  answered in words is kept a quarter of an hour (`drawnNext`), so "pie",
  "chart" and "in figures" are about it. "I want to see that in figures"
  is the app's own table. Comparisons are drawn beside the words unless a
  picture is refused ("not a chart", "in words"); summaries offer one.
- **Made-up figures.** "Food PHP 8,470.00 against PHP 1,417.00 last month,
  up PHP 7,053.00": September's food was PHP 3,374.00. The two invented
  figures traced each other. In a crowded context a step now needs both
  parts in the answer, or one in what the app worked out for the question.
  The comparison also gives the whole of last month, and "foodo" is Food.
- **"Its cash"** to "What was it for?" made a card with no item; it is now
  taken as the wallet and the question asked again.
- **Carwash** went to Repairs because "motorcycle" sat under two Repairs
  rows; the owner's own "Carwash for motorcycle" (Random necessities, the
  owner's edit) says both words and now wins.
- **Recipes.** "Can I cook spaghetti, my budget 500, recipes and prices"
  got "the ledger has no recipes" and a chart offer. The prompt now answers
  the recipe from general knowledge, says it cannot see shop prices, and
  judges the 500 against today's figure. No chart is offered for it.
- The chat's Needs review list is the Database's (same wallets), and the
  boxes clear after "pie" and "in figures" (they used to stay filled).
- Data: five rows still flagged (three ATM withdrawals with the fee inside,
  two Maya rows on 26 September). Both have keep-as-is cards; nothing moves
  money unless pressed.

### 2026-10-26: the month card made clean again

- The owner: "this ui is now too messy". Under Safe to spend today: one
  caption and one short carry-over line; the sum is wallets, bills, safe
  until the month ends, from tomorrow. "Spend nothing more today" left the
  card (the chat still says it). Next month is one line under both halves,
  so the right half no longer has a gap. The budget-beyond-the-money
  warning (and its bell alert) shows only past a day's share
  (`budgetBeyondMoney`), so PHP 14.61 is no longer a warning.

### 2026-10-26, later: days and time; charts of what was just answered; an AI of our own

- Typed entries read weekdays ("last friday", "noong lunes"), "2 days ago",
  "a week ago" and "on the 23rd" (`dayWords.ts`); all were dated today. A
  card's "no, it was last friday" moves its date.
- The AI gets `calendarLines` (dates.ts): the phone's clock and part of the
  day, the last seven days by weekday and date, and this, last and next week,
  in the chat and when it reads an entry.
- "let see it in trend" after the gym question drew all spending: the
  subject of the last money question answered is what "it" draws, until a
  chart is drawn after it (`drawnNext`, `lastDrawnAt`, `drawsBack`).
- The owner asked to train our own AI on the data. `15-OWN-AI.md` is the
  proposal: no cloud fine-tuning (the providers do not train, and the data
  would leave), a word model trained on the phone, examples from the owner's
  corrections, an answer bank, "AI first" order, and who decides what when
  the AI and the app disagree. **Waiting on the owner's five answers.**
- One week everywhere: "this week" is Monday to today and "last week" the
  Monday to Sunday before, in charts and spending answers too (they were the
  last seven days, while the AI and the week comparison used Monday). "the
  past week" and "the last 7 days" are still seven days.
- The app's own spending answer reads one day: "what did i buy last
  friday?" lists that day's entries; "2 days ago" is that day, not the two
  days up to today.

### 2026-10-26, last: Needs review explained, and kept without moving money

- The owner: "just keep the ai for now" (the own-AI plan waits), and Needs
  review was confusing: "what am I reviewing, what's the problem", and fixing
  rows moved balances that were already right.
- Each flagged row has an "i" before the pencil on a computer (hover: one
  line; press: the whole of it) and, on a phone, the same in the row's sheet:
  what was noticed, why it matters, what fixing it moves (`reviewFixes`
  words, "Fix it only if ..."), and that keeping it moves nothing
  (`reviewExplain.ts`).
- **Keep as it is** adds `KEPT_NOTE` to the row and to every row flagged
  with it (a below-zero day flags its rows together), nothing else: no
  balance, spending or budget changes. Undo is on the notice. A row whose
  total is not its amount plus fee cannot be kept (the database refuses it);
  it says so and offers Edit.
- On a computer the "i" opens the style guide's modal (§3.11, `Sheet
  dialog`): 560px, each finding as the guide's inline `Alert` (only the
  icon coloured), then "Keep it as it is" and "Fix it" in plain words, the
  buttons at the bottom right with Keep rightmost. A first try with a tinted
  box, a coloured stripe and two cards inside was rejected by the owner as
  "vibe coded": the guide bans all three (§3.7, §6).
- Connected: Activity says "Checked #3831 in Needs review and kept it as it
  is: nothing moved" (and its Undo); the bell's Needs review opens the
  filter and says what Keep does; the chat's context says the Database has
  the i and Keep.

### 2026-10-26, after: the 25 October backup read again, reasoning measured

- Measured on the owner's own 2026 entries, not guessed: the wallet a
  receipt is paid from now follows the shop before the item (`shopWallet`
  in infer.ts: 269 of 353 right, against 263 by the item alone). The
  Jollibee receipt the owner moved from Cash to Maya is the case: all three
  Jollibee entries before it were Maya. The carwash item rule holds too
  (278 of 350 items right, 276 without it).
- "**3,941** ledger entries" was flagged as PHP 3,941.00 not worked out:
  bold and a word between now count as a count (`aiFigures.ts`).
- The bell warns in a month's last week when next month's bills need more
  than is left ("November's bills need PHP 821.15 more than is left").
- Read and found already fixed: September food invented as 1,022 and 1,417
  (the stricter figure check flags both now), the "other smaller items"
  sum, the 51.97 day figure, "an edit recalculates the budget".

### 2026-10-26, last: what syncs, checked

- Live on every device, offline-first (`persistentLocalCache`): entries and
  the bin, settings, budgets and the chat (all `onSnapshot`).
- Fixed: the corrections the assistant learns from were the last 400 AI
  events, read once a session. In the 25 October backup that window held
  13 to 24 October only, so older lessons were forgotten, and a correction
  on the phone reached the computer only after a reload. Now every
  correction ever made, live (`subscribeCorrections`, a one-field query, no
  index or rule to deploy).
- Fixed: Activity read once when opened; it now follows the trail live
  (`activityStore.subscribe`).
- Per device on purpose: the bell's "seen" (style guide §3.7), Clear this
  view in the chat, the theme, folded account groups, a statement's names.
  The first two could follow the owner across devices if they want.

### 2026-10-26, later: four more things the assistant does itself

The owner: "fix more the ai capabilities like I want it to do more". Each is
worked out by the app from the entries and answered at once, before the
model is asked (`AskPanel`, after safe to spend; `moreAsks.test.ts`):

- **Bills due** (`billsAsk.ts`): "what bills are due?", "anything to pay
  this week?", "did I pay Globe this month?", from `monthBills` and
  `billStatuses`, with dates and amounts.
- **Savings goal** (`goalAsk.ts`): "save 5000 by December", "how long to
  save 10k?": a day, a week, a month, against what the last three months
  kept (came in less went out, the Dashboard's "Kept so far").
- **The week** (`weekAsk.ts`): "how was my week?", "review last week",
  Monday to Sunday, against the same days of the week before.
- **The last time** (`lastTimeAsk.ts`): "how much did I pay for gas last
  time?", "when did I last buy Jollibee?", with the usual price (the middle
  of the last ten) and the wallet it usually comes from.
- And "I paid globe 999 using maya" books Globe at Home Wifi: one word that
  fits two bills goes to the one still paid (`recurringIn`).

### 2026-10-26, last: every screen's moves, from the chat

The owner: "look at all the features of my system and make sure ai can do it
all like everything". Every screen's buttons were listed against the chat
and each request was put through the real chat with the model off
(`chatParity.test.ts`; the scripts are in the session scratchpad). Three
did the wrong thing, not just nothing:

- "set my maya credit limit to 15000" offered October's budget at
  PHP 15,000.00;
- "change my maya credit billing day to 6" offered to change a PHP 0.10
  interest entry to PHP 6.00;
- "undo the last change" offered to bin the newest entry.

And "income vs spending this year", "look for a pattern in my spending"
and "stop my electric bill" each became an entry asking "How much was it?":
the entry reader offered an item guessed from habit with no figure and
nothing said to have happened. It no longer does (`readEntry.ts`,
`worthOffering`); an item said in the words, or "paid", "bought" and the
rest, still makes a card.

New, all read before the model and before the entry, edit and budget
readers, each changing nothing until a button is pressed:

| Screen | Its move | From the chat |
|---|---|---|
| Every screen | open it | "open the budget", "go to needs review", "open insights for september", "open settings categories", "go home" (`goAsk.ts`; done at once, opening changes nothing) |
| Database, Needs review | the "i" and Keep | "what's wrong with #3831?", "keep #3831 as it is" (`reviewAsk.ts`, the "i"'s own `explainFlag`, Keep as a change card that adds the note only) |
| Debt, Details | limit, due day, billing day | "set my Maya Credit limit to 15000", "Maya Credit is due on the 5th" (`debtDetailAsk.ts`, the Details form's own `withLimit` rule; a card with Now and New) |
| Debt | the room left | "how much is left on my Maya Credit limit?" |
| Bin | Restore several | **Restore all** on any list from the bin |
| Activity | the trail | "what did I change today?", "what did the AI add this week?" (`activityAsk.ts`, the same store the screen reads) |
| Every card | Undo | "undo that": the last thing done in this chat as a card that puts it back (an added entry to the bin, an edit to how it was, a line's detail to what it was, a bin to a restore). A budget says the figure to set back; the review fixes keep their own put-back. |
| Budget, Outlook | Use as budget | "use the forecast for November" |
| Settings | (the owner's) | "add a bill", "stop my electric bill", "switch to dark mode", "sign out": said plainly, with a button that opens the right tab |

Settings stays the owner's, as they set on 17 September 2026 ("it can do
everything, not in Settings, it's restricted"). A line's interest rate is
set with the line in Settings, so it is said so. If the owner wants the
assistant to change Settings too, that is a rule change for them to make.

The bin's list said "Deleted 0, 0," for a row kept without its deletion
time (a local copy loads none); it says the day is not recorded now.

### 2026-10-26, later: a month ahead, with what is coming

The 26 October backup's last question: "If I have 9k in tuition pending how
much do i need including my budget to survive next month? Do some
calculations". "If I have 9k" was read as income (`expectedIncomeIn`), the
budget was held to PHP 9,000.00 and cut, and the model then added the 9,000
to that cut budget (PHP 17,772.00). Fixed:

- `plannedSpend.ts` reads a sum beside a thing that costs money, or beside
  pending, due, to pay or plan to spend, as spending that is coming. It is
  taken out before income is read, so it is never income.
- `budgetAdvice` takes `planned`: added on top of the usual month in full,
  never cut; held to an income, the wants give way first.
- "How much do I need", "is it enough", "can I afford X next month" answer
  with `needWords`: each part, the total, the income said (else the usual
  month's), short or to spare, what carries over if nothing more is spent,
  and the savings named and not counted. Tuition beside the usual School line
  is said with both totals, not guessed.
- "Can I still keep my budget?" with a plan answers from the budget set for
  that month (`keepWords`): over or under, what keeping it takes, or the
  figure to raise it to. It made a PHP 2,000.00 budget card before.
- `aheadMonthIn`: "November 5" is a month ahead, not only "next month".
- Two thousand pesos was read as the year 2000 in the planned reader and in
  the savings goal ("save 2000 by december"); both use `withoutYears` now.
- "9k" was PHP 9.00 in the afford reader.
- "How much i spent last time?" naming nothing, "I mean on gym" after it,
  and "let see it in trend" after the gym answer all take the subject from
  the last questions (`subjectSaid`), the gym found in the descriptions.

### 2026-10-26, later: Activity in full, and as a PDF

The owner, on the Activity screen: "Add more details also i can export it as
pdf with all details also make the ui cleaner in pdf".

- A tap on a change opens everything it holds (`activityExport.ts`,
  `eventDetails`): when to the second, who, how it came in (typed, the chat, a
  picture, a backup), the kind, the model, and the entry field by field. The
  row reads as before when closed.
- **Save as PDF** (the card's corner on a computer, under the filters on a
  phone) saves every change the filters show, not only the page on screen
  (`pdf/activityPdf.ts`). Drawn as the statement is, the style the owner
  shaped: the green band with the period and who it is issued to, the counts
  in boxes, a green heading row, a tinted line per day, rules only between
  rows, each change's how, entry and field-by-field edit small under it, and
  "Nothing Follows". The palette and helpers are the statement's own, now
  exported from `statementPdf.ts`.
- `data/download.ts` holds the one `saveFile`; Statements uses it too.

### 2026-10-26, later: the Planner

The owner: "add a feature for plan spending like spending planner ... I am
planning to pay my tuition next month ... make sure all sync like ai,
notifications, database settings", with paying from a plan, a goal link,
moving the date, and every what-if thought through. The design, its states
and 23 what-ifs are `16-PLANNER.md`, binding; read it before changing any of
this.

- **Where**: its own screen, Planner, after Budget in the sidebar and under
  More on a phone (`features/Planner.tsx`). Not the Budget screen's month
  planner, which is a different thing with an older name.
- **Stored** as `settings.plans` in the one settings document, so it syncs,
  backs up and restores with everything else. A plan is never an entry: no
  money moves until **Record payment** saves a real entry (`payPlan` in
  `App.tsx`, through the same save as the Add screen) and links it.
- **Rules**: plans save under the rules already published. The guard line in
  `firestore.rules` (a list of at most 500) is optional; the whole file to
  paste is `docs/firestore-rules-planner.txt`, identical to `firestore.rules`.
- **Safe to spend**: an open plan counted ("Count it in safe to spend", on by
  default except bills, subscriptions and goal plans) is set aside in its
  month, what is left of it only (`SafeToSpend.reservedPlans`). The
  Dashboard, the chat's safe answer, next month's start, the bell and the
  model's figures all read the same field.
- **States** are worked out, never stored (`viewOf`): later, soon, due today,
  overdue, part paid, paid early, on time or late, skipped, removed. A plan
  whose payment went to the bin reads open again and says why. Nothing ever
  skips, moves or closes a plan by itself.
- **The bell** (`planAlerts`): overdue, due within three days with the money
  short, and an entry that looks like a plan's payment, to link in one tap.
- **Goals**: a plan can point at a goal account and shows what the goal holds
  and what it takes a month; its money is in the goal, so it never counts in
  safe to spend.
- **The chat** (`plannerAsk.ts`): add, list, move, change the amount, pay,
  skip, remove and put back, each as a card, and undo. A question with a
  sum ("I plan to spend 3000 on a trip, what budget?") is left to the money
  readers, as before. Budget advice for a month ahead counts that month's
  open plans as coming (`plannedIn`).
- **Activity** records every plan change as `plan.*`, filtered as Planner.
- Tests: `planner.test.ts`, what-if by what-if.

### 2026-10-27: the Planner, cleaner, and plans read from the chat

The owner: "consider more cleaner ui like the rest of the system ...
overthink some scenarios ... make sure it knows if I want to plan something
... be careful what if I said I plan to buy good today at mall but what I
meant is just a budget breakdown for today", then, mid-way, "Fix the kind,
why its a mixed" and "Overthink errors too and make a fix" with a screenshot
of "add it as a plan" making a Budget change card. `16-PLANNER.md` P7 and P8
say how each now works.

- **A fault the first Planner shipped**: it used `fms-planner`, the Budget
  screen's class, and its 4-column summary squeezed Budget's "Budget for the
  month" into a narrow column. Renamed to `fms-plans` / `fms-plan*`.
- **Screen**: Plans card plus, from 1280px, a side panel (Due by, Further
  ahead), as the Bin. Rows: a pill only when the state needs one, Due soon in
  amber (the style guide's warn, it was blue), no red text lines (the icon
  is the only colour). One primary button when nothing is planned. The sheet
  uses `fms-rowfacts`, as a Database row's. The form folds the rarer fields
  under More details.
- **Kind** (`planKinds`): grouped Spending, Bills, Subscriptions, no Unknown,
  nothing stopped; the form, the pay sheet and the chat use the same list.
  Pay from is grouped too (`planWallets`).
- **"Already paid it?"** (`likelyPayments`): a ₱300.00 club fee filed as
  School was offered as the ₱9,000.00 tuition. Sharing the kind now needs an
  amount within a fifth of what is left and a date after the plan was made.
- **The chat** (`planIntent.ts`): today's plan is the afford breakdown, a
  later one a Planner card, no amount asks for it with what it cost before.
  "Add it as a plan" takes what was just said. Chat edits cover every field.
  The model has a "Plan:" line, as it has "Entry:". "I plan to pay my motor
  registration" was read by `plannerAsk` as a plan by name; its `PLANNER`
  word now needs the noun ("the tuition plan"), not "I plan to".
- Tests: `planIntent.test.ts` (37), `planner.test.ts` (22).

### 2026-10-27, later: the Bin, plans on every screen, and plans with no date

The owner: "Fix the bin ui more cleaner / Make everything sync properly all
parts / Add also the planned in budget and insight and other aparts", then
the sidebar ("overcrowded"), the Planner's group rule ("I dont like the
line"), the sheet's buttons in dark mode ("i CANNOT SEE THE BUTTONS") and
"WHAT IF I DONT HAVE A DAY SPECIFICS YET". `16-PLANNER.md` P6 and P9 and the
style guide's Bin, Planner and sidebar lines say how each now works.

- **Bin**: a row is the entry with its amount in one column; quiet Restore
  and small Delete forever on a computer, a sheet on a phone; Delete forever
  wants the record number typed. Its container query is 520px: at 600px the
  card on a computer sat at the threshold and hid the actions.
- **Sidebar**: Spending open, the other groups folded with their totals;
  all-zero groups hidden; 36px items under 820px. A gap before Statements
  was tried and taken out the same day ("why the spacing is off?").
- **The sync fault**: the Dashboard said a paid ₱9,000.00 plan still needed
  ₱11,200.00 and the Planner ₱2,200.00. `paidSoFar` and `likelyPayments`
  read the Database's spread rows, so a paid entry spread over months looked
  partly unpaid. Both now fold spread rows back (`wholeRows`); a test pins it.
- **Plans everywhere**: Budget ("Planned this month", "Usual + plans"),
  Insights (a ring on the day, Still ahead), the Dashboard's coming up, the
  Bin's sheet, the month note ("plans set aside", its old words kept with no
  plans). `plannedForBudget` and `plannedByDay` are the one source.
- **No date, a month, a year** (`dueKind`, `NO_DATE`): the form's When, Move,
  the chat and the model's Plan line. Old plans read as day plans.
- **Renames**: a kind or wallet renamed in Settings is renamed on plans too.
- Seen in the browser on a local copy of the owner's data, PC and phone,
  light and dark: the Bin, the sidebar at 1000px and 760px tall, the Planner
  form and sheet, Budget, Insights, the Dashboard, and the chat flows (today
  and later, add it as a plan, edits, undo, no date, month, move). Not seen
  against a live model.
- Tests: `planIntent.test.ts` (38), `planner.test.ts` (27).

### 2026-10-27, last: the AI never leaves a question hanging; plans in the past

- **Try again** (owner: "what happen if a promnt is not answered like is
  there an option to try again??"). A question waits at most a minute
  (`CHAT_DEADLINE_MS`; three tries of 25 seconds could take well over one).
  A model that fails or runs out of time leaves the device's own answer, or
  says it was not answered, with Try again under it; Try again takes the
  failed pair out and asks once more. A question left with no answer at all
  (the app closed or reloaded on the way, or Stop) says "Not answered" with
  Try again. A failed answer read back from the database gets its button back.
- **"all should ai can do not redirect me"**: the panel beside the Add form
  had its own short list of abilities, without the Planner, exports, many
  restores, debt details or opening a screen, so "I paid my tuition check my
  plan" there said the Planner could not be changed from that view. Both now
  share one list (`assist` in `App.tsx`).
- **"does my plan next moth and my spanding and budget align properly?"**
  and "can I afford my plan next month?" got the running month's headline,
  or went to the model with nothing worked out (two figures came back
  untraced). They are now the "does the budget hold" answer for that month:
  the Planner's plans, the usual month, the budget set and what usually
  comes in. "next moth" is read as next month (`typos.ts`).
- **Plans in the past**: `16-PLANNER.md` P10.

### 2026-10-27, last: filters, plans in Statements, cleaner sheets and Budget

- **Activity** (owner: "the pdf in activity add filter"): a When filter (any
  time, today, the last 7 days, this month, last month, this year) and a
  search (words, #0442, an amount). The list and its PDF follow both, and the
  PDF says which (`domain/activityFilter.ts`).
- **Statements, Plans** (owner: "in statement add plans too"): a statement of
  the plans due in a period, Planned, Paid and Still to pay, removed ones left
  out, no-date ones last; its months are the ones plans are due in, ahead
  included. The PDF and spreadsheet come from the same lines, and the chat
  makes it too ("plans statement as pdf"). Figures stay in ink: nothing in a
  plan moved money (D3). `domain/planSheet.ts`.
- **Plan sheet buttons**: one button at the foot, the rest as a list of rows
  (style guide, Planner line).
- **Budget checks** (owner: "Add validation to some buttons"): Save is greyed
  out with nothing changed; a budget above the money coming in, or of
  nothing, is asked about first; a closed month's edit needs its reason;
  Undo the last change says which change it undoes before it does.
- **Budget on a phone** (owner: "Fix ui"): the year's Total is one figure to
  a line (an empty desktop cell was taken for an action and took half the
  line), and a Forecast month is a card, one figure to a line, its note under
  its figure.

### 2026-10-27, last: You in Settings, and a question before one-tap changes

- **You** (Settings, Data, first; owner: "add a section to add owners
  information address gmail ... make sure it sync to the whole system and
  even ai knows me"). Name, what to call you, contact e-mail, phone,
  address, about you, and a switch for the assistant seeing contact details
  (off by default). Kept as `settings.owner` (`domain/owner.ts`), so it syncs,
  backs up, survives a merge restore and a file without it. The Google
  account is shown with Sign out and cannot be changed here: the database is
  locked to it. The name is "Issued to" on statements (until another is
  typed there) and the activity PDF; the chat knows it as the owner's own
  name; the AI gets name, what to call them and about, ahead of the figures
  where no trimming drops it, and contact details only with the switch on.
  The chat answers "who am I", "what's my email", and makes "my email is
  ...", "call me Jay", "change my address to ..." a card to press. The trail
  says which parts changed, never their values. `firestore.rules` bounds the
  map (publish the rules; nothing breaks before then).
- **Asked first** (owner: "Add validation to button like I accidentally
  click this", after a stray tap lowered October's budget): Lower it to,
  the income split's Save, the screens' one-tap Clear of a line, and the
  Planner's This is it. Budget's own Save already asks (above).
- **The plan dialog on a computer**: actions on its footer line, the rarer
  ones under More.

### 2026-10-27, last: Insights buttons, big numbers, figures in step

- **Insights on a phone** (owner: "Fix ui the buttons etc"): the four tabs
  under a period are one segmented box, the chosen one raised; the three
  figures are one to a line, name and note left, figure right, so millions
  fit; Find a difference shows Clear only when there is something to clear.
- **Big numbers** (owner: "make sure my system ui can handle big numbers
  even in phone or pc"): a copy of the data with PHP 12,345,678.90 in and
  PHP 9,876,543.21 out was opened on every screen at 320, 360, 1024 and
  1280 wide, checking for a page that scrolls sideways, a figure outside its
  card, or a figure over another word in its row. None found after the
  Insights change; the Dashboard wraps a long figure under its label.
- **In step** (owner: "every part of the system sync properly and
  accurately"): net worth (sidebar, header), usable now and wallets
  (sidebar, Dashboard, chat), safe to spend today and to the month's end
  (Dashboard, chat), plans set aside (Dashboard, Planner) and came in
  (Dashboard, Insights) read the same on both data sets.

### 2026-10-27, last: the Planner list holds its size; limits followed through

- **Planner list** (owner: "The table container in planner make it like in
  the other table when empty its not gonna change size"): on a screen 1024
  wide or more the Planner is one screen tall like Database and Activity.
  The list card fills the height and only its rows scroll; with no plans the
  empty state sits in the middle of the same card. Checked at 1024, 1280 and
  1920 with none, one and many plans: the card is the same height each time.
- **Limits** (owner: "I haven't seen also the logic of limits in the system
  can you make sure it works also overthink some scenarios too"). Limits
  were set and read on Budget and in the bell. What was missing, now done:
  - "how much is left of my food limit?" was answered about Maya Credit's
    credit line. A kind of spending named with no debt named is a spending
    limit (`creditRoomAnswer`, kinds passed in).
  - "limit spotify to 100" now says Spotify is a subscription and is checked
    by name inside the bills and subscriptions budget.
  - An entry card in the chat says the kind's limit, as the Add form does
    (`limitLine`, one wording for both).
  - "Can I buy food for 500?" says the Food limit after the budget.
  - The Dashboard's Where it went says each kind's limit under its bar, red
    when over, and names a kind over its limit that is not in the top list.
  - Budget counts plans still to pay against a kind's limit: "PHP 1,800.00
    planned: with it, PHP 165.00 over".
  - The plan form says when a plan takes its kind past its limit, counting
    what is spent and the other plans for that month.
  - "Am I near any of my limits?" names kinds at 90% or more, the bell's
    rule; a kind with nothing left reads "has reached its limit" in the bell.
  - A question about a kind with no limit, when no limit is set at all,
    names that kind.
  Tests: `limitAsk.test.ts`, `affordAsk.test.ts`, `chatParity.test.ts`.

### 2026-10-27, last: simple, professional wording

- Owner: "fix the wording in the system use professional but simple words".
  Every screen was opened on a computer and a phone, the text read line by
  line, and the odd phrasing rewritten: Dashboard, Insights, Budget,
  Planner, Debt, Bin, Activity, Statements, Settings, the bell, the chat's
  own answers and the AI's system prompt. New rule W5 in
  `docs/07-WRITING-RULES.md` with examples.
- Labels that changed meaning nothing, only words: "Safe until October
  ends" is "Safe to spend until October ends", "From tomorrow, a day" is
  "Per day from tomorrow", "Planned, set aside" is "Set aside for plans",
  "How the money is doing" is "Financial health", "This is it" is "Link
  this entry", "Keep a fifth" is "Keep 20% of income". True income and
  Income quality keep their names, which the spec uses.
- The budget warning that said the budget "promises" more than the money
  now says it is "more than your money can cover", everywhere it is said
  (Dashboard, bell, Budget, chat); `safeAsk.ts` matches the new words.
- Under a chat answer, "this device" reads "Answered on this device".
- Two real faults found on the way: "1 kinds not marked yet" (plural), and
  "once the PHP 0.00 still to pay is set aside" in the offline summary.

### 2026-10-27, last: chat cards edited by hand and by words, PDFs, cleaner screens

- **Planner on a computer**: the list stacks from the top; a few groups no
  longer spread down the card. **Budget month card**: one status pill (the
  card's), the day's figure on its own line, the last change in one short
  line; the reason is in Changes to the budget.
- **Plans said in the chat** ("I plan for a trip on dec no date yet like i
  want to spend 10k"): titled "Trip", kind Travel. A reply to the waiting
  Planner card is about that card (`planCard.ts`): "what do you think?" is
  an opinion from the figures (its month against usual income, how much a
  month to have it ready, savings, need or want, and a suggestion);
  "its not safe spend", "make it 8k on dec 20", "call it Baguio trip",
  "it's a need", "pay it from gcash" change the card. A model's answer no
  longer adds a second card for the same plan.
- **Edit on chat cards**: a Planner card has Edit, the Planner's own form;
  saving there adds the plan and the card says so. Edit first on an entry
  card and "Edit in the form instead" on a change card are now matched to
  their card by its id: a card whose amount was changed in the form on a
  phone reopened with Add to ledger after the row was saved (found while
  checking this). A card's notes follow what it says now ("Booked as" the
  old kind drops).
- **Words to an open card**: "Thats online buy load" makes the card Online
  Buy and adds "load" to the description (`kindLeading`); it made a second
  entry and asked "How much was it?".
- **Screenshot dates**: a receipt read as October 7 from
  `Screenshot_20261027_093437`, at the screenshot's own time, is dated the
  27th, and no reading is dated after its screenshot (`pictureDay.ts`).
- **Phone chat buttons**: + takes PDF documents (an Android picker that
  also takes pictures always offers the camera); the camera button takes a
  photo or chooses one from the gallery.
- **PDFs**: an invoice, a bill or an e-statement as a PDF is read on the
  device, no library (`pdfRead.ts`, `pdfText.ts`), and goes on as text. A
  bill or invoice not paid yet makes no entry; it is offered as a plan to
  pay by its due day. A locked PDF or a scan says to send a screenshot or a
  photo instead.

### 2026-10-27, last: plan dates, plans and the budget in step, better chat answers

- **Plans and their days** (owner: "what if I create a plan but in the
  past? what if I edit a plan that is already past its deadline"):
  - Adding a plan for a day gone asks first: still to pay (it shows as
    overdue) or paid already (link or record the payment). Go back keeps
    the form.
  - Editing an overdue plan says how late it is. Moving it to another day
    gone says it stays overdue; to today or later, it is no longer overdue
    and the move is kept in its history.
  - An amount below what is paid on a plan is refused; at exactly what is
    paid, the plan is marked paid. A paid plan made to cost more stays
    closed and says how to open it again.
  - Move the date takes only today or later. Putting back a plan whose day
    has passed opens Move for a new day; Cancel keeps it overdue.
  - The chat follows the same rules ("move the haircut plan to oct 20" is
    refused, "the org membership plan is 200 now" below what is paid is
    refused, "put the concert plan back" says it comes back overdue).
- **Count it in safe to spend, on or off** (owner: "make sure it syncs
  with plans ... what if I click safe to spend or not"):
  - The switch moves safe to spend only. The Budget counts a plan as
    planned spending either way.
  - **Fixed**: a plan counted in safe to spend lowered "the most your
    budget can be". The Budget then said "Raise it" for the plans and
    "Lower it" for the money in the same view. The budget is now measured
    against the wallets less bills and debt payments, the plans set aside
    included (`spendable` in `monthPlan.ts`): Dashboard, bell, Budget,
    Insights and the chat say the same figure.
  - When even the money cannot raise the budget enough for the plans, it
    says to move a plan to a later month or skip one.
  - Plans not counted are marked "not in safe to spend" on the Budget and
    the Dashboard. The form's switch and the chat card say what changes.
- **Chat**:
  - "How much is planned this month / in November?" lists the month's
    plans against its budget.
  - "What do you think of my tuition plan?" and "can I afford the gifts
    plan?" give an opinion on a saved plan. An overdue plan is read as
    this month's.
  - Also understood now: "make the tuition plan 9500", "the tuition is
    9500 now", "put the concert plan back", and "skip" on a plan that is
    skipped already.
  - Earlier in the day: "what's due", "biggest expense", "am I over
    budget", "how much is my savings", Taglish budget questions, "plna"
    typos, plan titles kept whole ("Birthday gift for mama").
- **Settings, Data, You**: saved details are shown locked, with Edit.
  Stop editing asks first when something was changed.

### 2026-10-27, last: what-if sweep, plans connected to every screen, phone attach

- **Sweep**: about 120 what-if messages to the chat with the model off
  (entries, odd inputs, questions, debt, budget, bin, edits, goals, settings).
  Every miss below was fixed and is covered by a test.
- **Money faults fixed**:
  - "move 500 to savings" was booked as money that left your accounts (all
    of it spending). "Savings" is now the account whose name says savings,
    when there is one; with two, it is asked.
  - "raise my budget by 1000" warned that "a spending budget of ₱1,000.00
    leaves nothing to spend". "set my budget to 20000" (a total) was not
    checked at all. Both now check the spending budget the card makes.
  - "if i pay the tuition plan today will i be short" made a Pay card. It is
    now answered: what the wallet holds, how short, what to do.
- **Entries say what was read differently**: a dropped minus sign, a third
  decimal place (₱50.555 is ₱50.56), and a day that cannot be ("feb 30").
  "tomorrow" is dated tomorrow, with a note to plan it if it is not paid
  yet. "PayPal is not one of your accounts" and "From Cash to Cash moves
  nothing" are said in the question. "last" and "tomorrow" no longer stay
  in the description.
- **Answered on the device now** (they got the month's summary): a wallet's
  balance, "magkano pera ko", net worth, "show my budget", "why is my budget
  over", money received this month, the subscriptions or bills list, the
  biggest expense this week or today, a debt's balance by name, "restore
  everything in the bin", "show entries needing review", "rename food to
  meals" (Settings, which asks first), and hello, thanks, a bare figure and
  a simple sum.
- **Planner connected**:
  - Add form: an entry that looks like an open plan's payment shows "Pays
    the X plan", with a switch. It is on by itself only when the entry names
    the plan or is exactly what is left. "Fill in from the plan" adds the
    plan's kind and wallet. Saved, the plan is paid and Activity says so.
  - Budget: the working under the month's plans. What the spending budget
    has left, less plans set aside, less plans not set aside ("may not go
    ahead"), less plans paid from a goal, and what is left after them. Also
    what is left if only the set-aside ones go ahead. Plans with no date are
    named as in no month yet.
  - AI context: the same split, and a plan with no date is in no month.
- **Phone chat +**: two choices, Photos and screenshots, or Files (PDF, CSV,
  text). The camera button opens the camera straight away.

### 2026-10-27, last: many plans, every screen holds its shape

- Stress-tested with 40 plans (6 overdue, 15 this month, 10 later, 6 with no
  date, names of 80 characters) on a computer and a phone, light and dark.
  Nothing ran off the side; two lists grew without end.
- **Dashboard, Still to pay**: the soonest 6, then "Show all 21: 15 more,
  ₱6,150.00", which opens the rest in place.
- **Budget, Planned in the month**: the soonest 5, then "Show all 21 plans".
  The working under it stays in view. Dates are short ("Oct 27", "Any day in
  Oct") so long names keep their room on a phone.
- **Bell**: more than 3 plans overdue, or due within 3 days, are one finding
  each kind ("6 plans are overdue, ₱3,000.00: ..., and 3 more"), not one per
  plan; they had pushed every other finding off the Dashboard's three.
- Insights and the Planner held up already: plans are dots on the calendar,
  and the Planner was built for long lists.

### 2026-10-27, last: model numbers, plans asked about, income by where it lands

- **Model numbers are names, not prices** (`modelNumbers.ts`): "I plan to
  buy iphone 18 pro max next January let me know" made a ₱18.00 plan titled
  "Iphone pro max let me know". iPhone 18, Galaxy S24, PS5, RTX 4060, 128GB
  and "18 pro max" now stay in the title, cased as written ("iPhone 18 Pro
  Max"), and are never read as the amount by the plan readers or the entry
  reader. Real prices next to them are kept ("vivo 2000", "50 in cash",
  "500 max", "500 plus 50" are still money). With no price, the chat asks
  for one. Phones, consoles and gadgets are wants unless said otherwise.
- **"let me know", "what do you think"** are read as asking: the price is
  asked first, then the card comes with how the month looks with it, to add
  or not. "I plan next month to get ..." (words between "plan" and "to") is
  read as a plan; it was answered with next month's plans.
- **Small talk** (hello, thanks, a bare figure, a sum) is answered last,
  after every card and question has had the message: placed first, "85000"
  given as a plan's price was answered "₱85,000.00 for what?".
- **Income by where it lands**: only money into a spending wallet is money
  a budget can grow by. Interest or anything else into savings or a goal is
  "savings growing, not money to spend", said apart on Budget and your
  money, in the chat and to the AI, and never offered with "Add this money
  to the budget". Under ₱100 into the wallets is said without the button.
  The bell's "came in since you set the budget" follows the same rule.

### 2026-10-27, last: plans AI first, asking told from adding

- **AI first for plans** (`aiFirst` in `AskPanel.tsx`): with the AI on,
  every question about a plan (an opinion, "should I buy", what is planned,
  what a month holds, how much to save for one, a bill or income said ahead)
  goes to whichever model is set, handed the app's own answer as its figures
  and told to do no arithmetic, move no month and guess no price. The app's
  words are the answer when no model is on, none answers, or the answer is
  empty. Cards are always the app's, under the answer. Tested with stand-in
  models that answer well, answer nothing, and write only a Plan line.
- **Any model**: a Plan line becomes a card only when it names something the
  owner spoke of, has a price, and does not repeat an open or queued card;
  the month they said wins over the model's ("next month" was written
  "January 2027"). A Plan line that makes no card is taken out before the
  figures are checked, so no stray "not a figure this app worked out" note
  is left. Card figures count as the app's own (₱100,045.74 was flagged).
- **Asking, not adding**: "I plan next month to get iphone 18 pro max what
  do you think?" is answered with what November can take, the savings, and a
  view; the price is asked only as the way to add it. "Thats a question"
  after a plan said gives the same. "Probably 100k i think" with the card
  open says the card has it already: it was two replies and a second card.
- **More ways of saying it**, each misread before: "I'm getting a haircut
  tomorrow", "thinking of getting a laptop in march, 45k", "plan: dinner 1500
  saturday", "I want a ps5", "remind me to buy load tomorrow", "next week
  groceries 2000", "what do you think about buying a ps5?", "is it a good
  idea to buy ...", "I might buy ... good idea?". A bill the owner has ("I
  need to pay the electric bill on nov 5") is said back as a bill, never
  booked as paid on a future day; money coming in ("I will get my salary on
  the 30th") is booked when it arrives. "may plano ba ako" is not May. A
  phone plan or data plan is an entry, not the Planner.
- **Questions answered on the device too**: what-ifs and Taglish afford
  questions, "is 45k too much for me", "how much did I spend on shoes" (the
  entries that say it, `spendAsk.ts`), "am I spending too much on food"
  (this month against the same days of the three before, `paceAsk.ts`), and
  "save for a trip in april 15000" (by April). "I bought shoes 2500 and I
  plan to buy a bag next month 1500" is an entry card and a plan card
  (`planClause.ts`); the model reading entries is sent only the first part.

### 2026-10-27, last: the chat does every Planner action; goals made only on save

- **"It" is understood.** The open plan card is "it": "can you add it as
  plan maybe next year february?" changes the card to February 2027 and
  adds it, as pressing the button would (it was answered "What should go on
  the Planner?"). After a plan is added or talked about, "move it", "skip
  it", "make it 90k", "I paid it", "what do you think of it" mean that plan
  (`plannerAsk.ts`, `focus`). After "Not now", "add it as a plan" still
  knows the thing and its price (`lastWish`).
- **A price said as a guess is the price**: "but i thinks thats around
  100k?" (`priceSaid`) answers the earlier question with the price in it,
  AI first, and shows the card to add if wanted. It went to the model with
  no figures and came back flagged.
- **What-ifs**: "what about december?" with a card open gives December's
  view and the card for December. Every plan view opens with "How I read
  it" (a question or a plan, the month and where it came from, the price
  and whether it was a guess, need or want) and has What-ifs: paid from
  savings, saved up first, and the main risk.
- **New chat actions, as on the Planner screen**: link a payment already
  in the ledger ("link #3933 to the tuition plan", "I already paid the
  haircut plan" links the entry that looks like it instead of entering it
  twice; one already linked to another plan is refused), unlink one, plan a
  paid one again, list overdue, paid, skipped or removed plans, and make a
  goal for a plan.
- **Goals for plans** (`planGoal.ts`): "Make a goal for it" was making a
  goal the moment it was picked, so a cancelled form left one and a second
  pick made "... fund"; a plan with no date gave December 31, 9999 and
  "PHP 0.31/month". Now the goal is made only when the plan is saved (form
  or chat card), inside a savings or reserve account picked on the form
  and named as Settings names one, checked as Settings checks one, and one
  already there by that name is used. No date or a day gone means no
  deadline. Before saving, the form says what the goal will be, what it
  takes a month, if its target differs from the plan's, and if another plan
  saves in it. A goal made for a plan follows the plan's amount and day
  when they change. Settings, Goals says which plan a goal saves for, shows
  the year 9999 as "no deadline yet", and has Remove for a goal nothing was
  ever put in; closing or removing a goal frees its plans, which count in
  safe to spend again.
- **The model reasons in steps** (functions/api/ai.ts, from the reasoning
  references the owner sent): what the message is, each part in turn, what
  is assumed and said, a pre-mortem for spending decisions, and a read-back
  of every figure.

### 2026-11-01: letters, any receipt, interest counted once, find a difference

From the owner's 1 November backup, a school's consent letter, receipts and
eight wallet and savings screenshots.

- **A letter is a letter** (`paperKind.ts` "letter", `notPaid.ts`): a
  consent or waiver form, memorandum, notice, invitation, announcement or
  acknowledgement of documents records no payment, even with an amount, a
  fee and a deadline. It is read for what it asks (PHP 14,950.00 by February
  28, 2026), who sent it (a photographed "Gollege" is still a college) and
  the smaller fee it also names (the notary fee). A letter that says money
  was received or paid in full ("acknowledge receipt of your payment",
  "fully paid") is a receipt, never held back. Trained on 94 examples, 90%
  right on each one held out.
- **Paid already?** (`paidAlready`, `pastDueWords`): a letter, bill or
  assessment whose day has passed is looked for in the ledger. The owner's
  letter matched the PHP 15,000.00 school payment eleven days before its
  day, so the chat says "It looks paid already: #xxxx" and adds nothing; a
  move between their own pockets on its way is not the payment. A bill's
  search starts 25 days back, so last month's bill is never taken for this
  one. None found: the day passed is said, with what to do. "paid it from
  cash on feb 20" now dates the card February 20 and keeps the amount (the
  20 was read as PHP 20.00).
- **Every kind of receipt** (functions/api/ai.ts): two receipts with
  different numbers or times are two purchases; the same one photographed
  twice is one; two ATM slips with different trace numbers are two
  withdrawals; a bank not on their list leaves the account to ask.
- **Interest counted once** (`interestFold.ts`): a daily interest list
  beside the balance in the same pictures adds what the balance is short
  of, not the list's sum, and says both (list PHP 2.50 after the last
  recorded day, balance PHP 2.73 short: the card adds 2.73). A balance that
  matches offers nothing. Two credits of one day are no longer added again
  when the ledger has that day. The card says the daily and monthly rate.
- **Find a difference sees more** (`checkPicture.ts`, `investigate.ts`):
  rows found on another day, in another account or as another kind are
  marked with what differs; a row nearly matching (same day and account, an
  amount a little off) is named and not offered as a card; entries of the
  listed account inside the list's days that it does not show are named.
  Interest kept as lump sums takes the daily credits it covers, and a lump
  that does not add up is said; credits not in the ledger are one finding.
  All of it reports; nothing is changed.
- **The 1st of the month** (`incomeBudget.ts`): with nothing come in yet,
  the chat said to lower the budget to PHP 0.00. The documented rule (the
  money held now) is kept, and the usual month's income still to come is
  said beside it: no need to lower it yet if the rest comes as usual. The
  bell's note is information, not a warning, in that case.

### 2026-11-02: the chat replayed, plans in Insights, the 1st of the month everywhere

- **The 1 November chat, replayed with the AI off** and fixed: "tommorrow"
  and other slips of a day (`typos.ts`, `withDayWordsFixed`, also used by
  the entry reader); "+ 10 transaction fee" kept as the fee; a plan question
  titled by the thing ("Eat outside"); on the 1st, "highest spending" and
  "a breakdown of my spending" show last month and say why; "spend badly
  since started the entries" is every entry, wants only, beside all
  spending; "I have loan in maya credit" shows what is owed and when;
  "fix my balance" asks which account and what it holds; "foodo" is Food;
  "this month and last month" is named forward.
- **Plans in Insights** (owner, 2 November: "Add the planner too in insight
  and Budgeting like make sure it fit and accurate also make sure it
  sync"): a "Plans in <month>" card under the month in brief, the same
  component and the same `plannedForBudget` figure as the Budget screen
  (`PlannedInMonth.tsx`), so the two cannot disagree: the plans, set aside
  or not, what the spending budget has left after them, and the plans with
  no date. Checked on the 1 November data on a phone and a PC: both screens
  say PHP 4,500.00 planned and PHP 11,978.00 left after them, matching the
  Planner and the Dashboard's short of PHP 2,481.45.
- **The 1st of the month on every screen**: the Budget card, the month in
  brief on Insights and the Dashboard said to lower the budget to PHP 0.00
  before the month's income had come. Each now says the money held now
  (the rule, unchanged) and the usual month's income still to come beside
  it; the Lower button stays, as a second choice, while that income covers
  the budget.

### 2026-11-02, later: every button pressed, the // notes, research applied

- **Every button pressed** (scratchpad robot, on the 1 November data, PC
  and phone): each screen and each Settings tab, every visible button,
  once with dialogs left and once with every dialog confirmed, then the
  wallets and net worth compared across the sidebar, Dashboard and
  Insights. About 470 presses on a PC and 300 on a phone: no crash, no page
  error, figures in step even after rows were restored from the Bin.
  Found and fixed: a third decimal ("12.345") was saved as PHP 12.35
  without a word (now refused, like a minus sign, `AmountInput`); Restore
  in the Bin counted a payment twice and took Maya below zero without a
  word (now said first, "Restore anyway", `restoreCheck.ts`).
- **The owner's // notes**: "it show wrong chart" and "should know if to
  see a chart or text or combine" (21 Oct): "Summary my spending last
  month" was taken for a file request and then given November; it is the
  last month in words now, and "In pie" draws it. Two months named
  ("october and september ... show me") compare with a chart and words; a
  this-and-last-month comparison on the 1st says last month's figure.
  "fix the activity it doesnt recognized edits happening in settings"
  (27 Oct): every Settings change is in Activity with before and after
  (`settingsChanges.ts`; `settingsDiff.ts` is the per-section save, left
  as it was). The goal what-ifs (27 Oct): Settings, Goals has Move its
  money (to any account or goal, all or part, one transfer row; the plans
  saving in it keep their goal, move with the money, or go back to safe to
  spend, `goalMove.ts`), an Inside picker that says the money does not
  move by itself, and closing says which plans it frees. The Planner says
  what happens to the old goal's money when a plan's goal is changed or
  removed.
- **The database read through**: no duplicate ids, no total that is not
  amount plus fee, no wallet outside the accounts, no debt row without its
  line, nothing dated ahead, no archived account holding money, nothing
  actionable from the integrity check. Three record numbers on two rows
  each (#3821, #3822, #3969) are a borrowing and its fees, one movement in
  two parts, by design.
- **Research applied** (owner: "search online ... how to make your system
  ai and api ai reasoning better"): every card amount is held to the
  paper (printed there, a sum of what is printed, or typed by the owner),
  else marked and low confidence, never changed (`checkAgainstReadings`,
  after fieldproof and belegradar); the extract prompt copies amounts digit
  for digit; the chat prompt reads the message twice, asks one question
  naming both readings when a message has two, and checks each figure
  before sending (re-reading, clarifying questions, chain of
  verification); the intent router has the owner's own borderline messages
  as worked examples (few-shot on ambiguous cases).

### 2026-11-02, last: a plan said again, or asked about by name

The last item open from the 1 November replay, with what replaying it on
that day's data found (`plannedAgain.test.ts`; docs/16-PLANNER.md, "Already
on the Planner, said again"):

- "plan the blazer 1500 for december, what do you think?" was answered
  about "Gift for the baby christening": "for" and "the" counted as two
  hits of its name. Small words and verbs no longer name a plan
  (`titleWords`, in `planNamed` and `namesIt`).
- "Can I afford my tuition next month?" was answered from today's wallets,
  with the tuition priced at PHP 5,000.00 from past entries; the plan says
  PHP 9,000.00. A question naming an open plan is that plan's view, worked
  for the month asked about (`planAskedAbout`). The same for "can I afford
  the keychains 2500 in december?" (it was November's money).
- A plan said again for another month or day ("I plan to pay my tuition
  next month", "plan the blazer 1500 for december", "add keychains 2500 as a
  plan for january") gets a Move card; before, only a day said got a hint,
  and "plan the blazer 1500 for december" made a second blazer.
- "How much do I need next month with my 9k tuition? Add it as a plan"
  dropped the question; it is answered, then the plan and its Move card.

All 37 of the 1 November conversations replayed before and after: only the
planner answers changed, each to the intended one, no page errors.

### 2026-11-02, night: the year changing, buttons again, the // notes replayed

Owner: "have you tried all buttons and features ... Read also the // and fix
all. Make sure too the system works if the year changes".

- **The year changing.** The 1 November data with invented November,
  December and January rows (a trip from 30 December to 2 January, December
  bills, a plan due in January, a goal; scratchpad only), run on 31 December,
  1 January and 15 January with the browser's clock set to each. Every
  screen opened with no error; safe to spend, bills, Debt, Budget, Insights,
  Statements and the Planner read the new year correctly; "last month",
  "last year", "yesterday" and a range across New Year were right. Fixed:
  - "how much did I spend in december?" on 1 January was December 2027
    ("Nothing in December 2027 yet"); a month named with no year is now the
    latest one begun, and "from december to january" runs across New Year
    (`windowOf`, `periodIn.spanIn`; docs/08 Y3).
  - "set my budget for this month to 12000" in January put it all in
    spending and PHP 0.00 in bills: the bills part looked only at months of
    the new year. It looks back across New Year, then to the month's bills.
  - A plan for "sometime in 2027" was listed under "December 2027"; it is
    its own group, "Sometime in 2027" (`groupOpen`).
  - The Debt card said "goes on the bill of January 6" beside "Next
    payment February 6"; it now says the bill's due day too.
- **Asked with the AI off, answered on the device now**: "what is my budget
  this month?", "how much interest did I earn this year?" (and income over
  any named period, by a source's word), "summary of 2026" or "of october",
  and "lunch 150 cash tomorrow" (a Planner card for tomorrow, from Cash).
- **Every button again** on today's code, on 1 January with every dialog
  confirmed, PC and phone, and on the 1 November data: see the report.
- **The // notes**: eight in the 1 November backup; each conversation was
  replayed on today's code and answers right. The goal Move its money was
  pressed through on a test goal: the transfer, the plan let go, the
  sidebar, Planner, Activity and Database all agree.

### 2026-11-02, late: plans to save or move money; the Planner on Insights and Budget

Owner: "what if I plan to save like ... deposit 3000 to maya bank next week
... or goal", "what if I edited a plan to buy to plan to save", "I cannot see
the planner in insight and budgeting", "interact with all the buttons".
The rules are docs/16-PLANNER.md P11; `planSave.test.ts` holds each.

- A plan has `into` when it is to save or move money. The Planner's form
  has "To spend / To save or move" with Into and From; Record the move saves
  a transfer; the badge says Part moved and Done. Dashboard rows say "To
  save into" with Move it; the bell, Statements and the AI's context say it.
- Insights: "Planner: <month>" moved from below the month in brief to under
  the calendar, with Open the Planner; Budget: "From the Planner" with its
  button in the month card. Both show even with nothing planned.
- Found while testing: a PHP 1.50 "Bank interest" offered as the payment of
  "Deposit to Maya Bank" (fixed: the account's words are not the plan's);
  "I want to save 3000 next week" answered as a six-month target (fixed);
  and a crash on the phone Planner from the new badge calling itself, fixed
  before pushing.
- No database rule change: plans already save with any fields.

### 2026-11-03: every process to the centavo, AI first, and the chat's reasoning

Owner: "fix the logic and use every button in the system and make sure the
process is good also fix the reasoning of ai and system", "Fix the reasoning
and make it ai first", with two phone screenshots. Each case below is in
`askedNov3.test.ts` or `behalfFor.test.ts`.

- **Paying a plan from the chat said "Not paid".** Pay it and Move it saved
  the entry, then said "Not paid: The Planner cannot be reached from here"
  and left the card open, so a second press would pay twice. The sink read
  the handler's null (paid, no problem) as no handler. In since 26 October;
  the owner's backups have no plan paid from the chat, so nothing was paid
  twice. Fixed in `useProposalSink.ts`.
- **"Break down of expenses ... Make sure its accurate"** gave PHP 3,526.00
  "under Down" for the whole ledger: the extra words took it past the quick
  reader's 18 words, and the chart reader took "down" from "break down" as
  a topic. Both fixed; it is the month's table by kind, AI on or off.
- **"Use ai"** after an answer from this device was sent as a question and
  got "Sure, I'm here to help." It now hands that answer and its question to
  the AI; with the AI off it says how to turn it on.
- **"I am planning to save 1500 from my salary"** was a three-month target.
  It is a plan to save, noted "From your salary when it comes in."
- **"Can I afford a 2000 jacket next month?"** was answered from November's
  wallets ("No ... PHP 0.00 free"). A later month is that month's question:
  its usual costs, plans and income, savings, and a card to add. A bill
  asked about for a later month ("my wifi bill next month") is said to be
  counted every month already, with what it last cost; "bill" is no longer
  read as a thing bought.
- **On behalf.** "Paid 599 for my father's globe" asked what it was for
  (the owner's own Globe at Home row); "father gave me 1000 for his bill"
  was PHP 1,000.00 of income. Both are on Father's line now. A gift for
  them stays the owner's spending. The card no longer says "They paid you
  back" when they owed nothing: it says it is their money, held.
- **"I deposited the money for the deposit to maya bank plan from maya"**
  was read as changing the plan's wallet, and, with an entry's question
  still open, as a new plan. It is the Move it card now, from Maya.
- AI first: bills due, a goal, the week, last time, quick answers and plan
  cards go to the model with the app's figures; the device's words are the
  answer when no model is on or none answers. Checked with a mocked model,
  including one that sends nothing.
- Tested: the process robot, 18 steps from a lunch to a deposit, each
  checked to the centavo on the sidebar and Dashboard; the 37 owner
  conversations replayed (0 of 109 answers moved); every button on every
  screen on PC and phone with dialogs confirmed (no crash, no page error,
  every screen's figures in step).
- Left as it is, for the owner (section 6, item 8): money someone gives you
  to hold on an On behalf line is counted in net worth.

### 2026-11-03, later: plans to pay a debt; Planner, Database and Activity in step

Owner: "Fix the reasoning and everything every part etc sync all", "every
part of the system even setting will be recorded in activity log", "the
statements update it with the planner", "Reveiw the dataabse backup", "what
if I missed or ignore or edit", "What happens if I added it and edit it in
database", "Pay? Make sure the logic aligns", "what about if I want to pay a
loan". Rules: docs/16-PLANNER.md P12. Tests: `planDebt.test.ts`,
`planToLedger.test.ts`, `activityEverywhere.test.ts`.

- **Plans to pay a debt** (P12): a third kind on the Planner form, in the
  chat, on every screen; paid by a repayment on its line; never in a
  budget's spending; not held back twice when the line's payment is.
- **A plan to save turned into one to spend**: changing a waiting card by
  words ("... this month") or a plan's amount from the chat dropped where
  the money goes, so "Save into Maya Bank" showed Pay. Fixed (`inputOf`);
  the owner's own plan made that way is flagged under the bell (section 6,
  item 9).
- **A plain entry for a planned thing** left the plan open and held back
  twice. The chat now offers "Count it as paid" or "Count it as moved", as
  the Add form did. "Bought blazer" takes Online Buy from the Buy blazer plan.
- **The Database and the Planner**: a linked entry edited down reopens a
  plan done by it; moved to another account it stops counting; each said.
- **Chat reasoning**: "change #3964 to extra cash" made a PHP 3,964.00
  December budget (the record number read as money); now that entry's
  destination. "How is the ... plan?" answers where the plan stands.
- **Activity**: Settings changes made on the Debt screen, the Add form, the
  chat, and lines reopened by a new entry are recorded; so are backups,
  exports, uploads and deletes for good. A save that changed many settings
  is cut to fit instead of refused by the database. The chat's "what
  changed" counts the Planner too.
- **Backups** now hold every Activity, chat and AI record; they held the
  newest 300 to 400 (the 1 November backup's trail started 26 September).
  The backup itself is clean: no orphaned links, totals all equal amount
  plus fee; #3821, #3822 and #3969 share numbers as borrowings with fees.
- **Statements, Plans**: a plan to save reads Moved and Part moved, the CSV
  has From and Into, and a moved date, a late plan or a changed payment is
  in its line.
- Missed plans checked on 16 November and 2 December: the Planner,
  Dashboard, Budget and Insights show the same overdue plans and totals.
- Tested: the process robot (18 steps, plus a save plan, a plain transfer,
  a debt plan and its repayment, the blazer), every figure to the centavo;
  the 37 conversations replayed, 0 of 109 answers moved.

### 2026-11-03, evening: the ₱1,500 plan, put right and kept from happening again

- **The fault, from the owner's backup**: "Save into Maya Bank" lost its
  account when its chat card was changed (the old code built the plan by
  hand without `into`; `inputOf` fixed that this morning). As a plan to
  spend it was held back from safe to spend, counted as planned spending,
  never saw transfer #3974, and Pay booked #3976 as "Random necessities".
- **Fixed** (docs/16-PLANNER.md P13): one check for a plan named as a
  saving but saved as spending, used by the bell, the sheet, Pay, Link, the
  Add form and the chat; one button to make it a saving and count the
  transfer; Pay counts an entry already there before adding one; Pay
  records only the plan's own kind; Link lists the plan's own kind; a plan
  open again after its payment was binned is open everywhere.
- **The bell named the wrong account**: "Maya Bank" matched Maya Bank
  (Drone) first. The chat's "make it a saving into maya bank" did the same;
  it now takes the account the notes name, or asks which.
- **The chat's edit of a plan to pay a debt lost its line** (`editIn` built
  it by hand); it uses `inputOf` now.
- **A Maya "Paid to merchant" screen for the Maya Credit payment** came out
  as Spending with the line still on it (`checkWalletReceipts`): a debt
  reading stays a debt.
- **"Added: Debt ₱1,000.00"** for ₱1,075.52 paid: the card says the whole
  payment. **"Debt, no item"** in the Database: a debt row names its line
  ("Maya Credit, paid").
- **Bin**: the last one binned on top.
- **The owner deleted #3976, the plan and some Activity in Firestore by
  hand.** The Activity line for linking #3975 to "Pay Maya Credit" went
  with them; the plan itself is still done and linked.
- Tested on the owner's 3 November data: the sheet, Pay, Link, Skip, Remove,
  Put back, Edit, Move the date and the warning button, PC and phone, each
  on a fresh copy: all pass, no new entry, set aside down by ₱1,500.00.
- **The chat that day, replayed** (pushed after b4f5418):
  - receipts plus "deposited 1500 to my mayabank" made the deposit twice:
    the model's card from the words had no wallet, and `typedOnce` matched
    only identical cards, and only with two pictures; now a blank field
    matches and the fuller card stays, with any picture;
  - "mayabank" as one word was no account; "None of your accounts shows
    ₱1,500.00 arriving" was said with #3974 right there (`destination.ts`
    now finds the recorded transfer and says it);
  - "my maya bank 3549.81 let me know how much it gain" went to the model,
    which answered the year's interest: "gain" now reads as interest from a
    balance;
  - "this november" to an open plan card gave the month's summary;
  - "plan to pay maya credit 1000 on dec 6" said "paid already";
  - a model "Plan:" line named as a saving made a plan to spend;
  - skipping a card already in the ledger now offers it to a plan.
  The earlier set of conversations replayed after these changes: 0 of 121
  answers moved.
- **Debt, on the owner's newest data (Maya Credit paid off)**:
  - the plan form said "Maya Credit has no due day" (it is the 6th) and
    left the plan on "sometime in December": it now takes the 6th of the
    month shown and says "Nothing is due on Maya Credit yet";
  - "I borrowed 1000 from maya credit, with 75.52 fees" made a second
    borrowing of ₱75.52 with ₱75.52 of fees: "fees", "charges",
    "interest" and "tax" now stay with the entry they were charged on;
  - "pay off my maya credit" got the month's summary: it says what is owed.
- **Budget, "Add this money to the budget"** was offered under "Your budget
  is ₱10,003.97 more than the money you hold now can cover", and read as if
  the savings could be added (owner: "I want the bank to be savings, do not
  touch only if needed"). Savings were never counted; now the card says
  the money is counted already when there is no room, and how much at most
  can go to spending when there is.
- **The same money said twice in the chat**: "spent 1075.52 from maya",
  then "The 1075.52 is the pay of my credit", left "What was it for?" open
  beside the Maya Credit card. The earlier question or card for that
  amount is now set aside, and said.
- **Delete record** named #3975 "This entry, no description" and #3974
  "This entry, Deposit to My Savings": it names rows as the list does.
- **The four left over, and the charts (owner: "Fix those", "fix all the
  reasoning etc and also the charting")**:
  - "I deposited 1500 to my maya bank already" left "already" as the
    description: words that say how, not what, are left out (`learning.ts`);
  - "and 50 fees for the transfer" was a second entry, and "fees" was not
    read as a fee at all: both fixed (`readEntry.ts`);
  - "what did i save this month" got the month's summary with the AI off:
    it is answered from the ledger, by account, less what came back out,
    interest apart (`savedAsk.ts`);
  - name matching read a plan's stored "done": `plansAsNow` everywhere the
    chat finds or offers a plan;
  - "I want pie" after a breakdown the model answered drew the year by
    month: "I want pie" is read as a request to draw, the last question a
    chart can draw is its subject, and "categories" are the kinds (Travel,
    Food), the three groups only by name;
  - a pie of months kept January to June and folded the recent months: it
    keeps the largest, and its words no longer call "Other months" a month
    or name a lowest month it cannot see.
- **"I never also tried the pdf feature improved it" (4 November)**: every
  statement type and the Activity record made from the owner's newest data,
  every page rendered and the figures checked against the screen (all 13
  statements, a 27 page year, the whole ledger since May 2022). The PDFs
  themselves were right; getting to them was not. Fixed:
  - Asked in the chat: "export my expenses last month as pdf" was the whole
    system as a spreadsheet, "a pdf of my spending this month" was the year,
    "statement for maya" was everything borrowed, "print my bills this year"
    and "gawa ka ng pdf ng gastos ko last month" were not files, "send me my
    transactions as pdf" was cut to Transaction Fee. Periods in words,
    plurals, Tagalog, "print", and a wallet named before a debt that shares
    its first word are read now (`exportAsk.ts`).
  - "pdf", "make it a pdf" or "export that" after an answer is the PDF of
    that answer (`fileOfAnswer`); it was the spreadsheet of everything.
  - "pdf of my plans" was measured against the ledger and said "0 entries";
    the chat and the file now read the Planner the same way
    (`planSheetForAsk`).
  - "export the activity log as pdf" makes the Activity PDF from the chat.
  - "I cannot make a file here ... print it to PDF from your browser" is gone:
    the statement is offered instead.
  - A file finished after the tap that asked for it was blocked silently by
    the browser (the backup fault, for every file): `data/download.ts` keeps
    it and "Your file is ready" with "Save the file" appears, one tap.
  - The Debt statement opened on a loan with nothing in it; it opens on the
    debt with the newest movement.
  - A statement or Activity PDF this app made, attached in the chat, is said
    for what it is and never read into entries (`ownFile.ts`); with the AI
    off, a PDF is said to need it, not "not working, try again".
- **"Find more problems ... the charting is always sometimes wrong" (4
  November, with the newest backup)**: the owner's own sequence and a sweep
  of 30 questions, each then "pie", "bars", "trend" or "chart", with the AI
  off and on (`chartSweep.test.ts`). Fixed:
  - "Show me revenue", then "pie", drew 2026's income by month ("wrong chart
    it shows the revenue per month"): Framelink Media was 99.7% of November,
    which counted as one slice, and the months it became were the year's. A
    pie now turns into weeks or months only when exactly one slice has money,
    and always over the same period.
  - Shares say "under 1%" and "over 99%", never "0%" beside money or "100%"
    beside other parts (`percentOf`): breakdowns, charts, legends, readings.
  - "bars" after a pie, or "chart" after a comparison, redraws that chart
    (`Chart.asked`, `redrawAsked`): the year's food became this month's by
    day, the comparison one month.
  - "earn" and "receive" read as income: "how much did i earn last month",
    then "pie", drew spending.
  - "what did i spend the most on in september" and "top spending this year"
    were answered, and handed to the AI, as November (`quickAsk` period).
  - "how much did i spend in maya this month" counts Maya only; "how much did
    i pay in bills last month" counts the bills.
  - "show me my balance" then "chart" drew nothing; "show me my budget" then
    "chart" drew spending by item. Each draws its own now.
  - Bills or Subscriptions named alone is a filter by item ("my subscriptions
    this year" drew Spending, Bills and Subscriptions as three slices).
  - With the AI off, "gym spending", "spending by wallet last month" and the
    like are answered from the ledger, not with the month's summary.
  - The Landbank ATM slip (#3977): the first pass over the picture had "AN
    ATM FEE OF" and "16.00" lines apart, so PHP 5,816.00 was booked with no
    fee; the owner edited it to PHP 5,800.00 plus PHP 16.00. The reading
    that finds the fee now wins, a fee a line or two below is read when it
    makes the cash whole hundreds, and "O3NOV2026" is 3 November.
  - Changed on purpose, for the owner to know: a pie of several sources where
    one is 98% or more is now drawn by source (it used to become months).
- **"For some reason I cannot download backup" (4 November)**: the backup
  reads every record of what happened first (8,500 and more), and only then
  started the download. Past a few seconds a browser no longer counts it as
  the owner's tap, blocks it as a download the site started by itself, and
  says nothing; the code caught no error and showed no progress either. Now:
  "Preparing the backup..." while it reads; saved at once when the tap still
  counts; else "The backup is ready" with "Save the backup file", one tap;
  a failure is said, with what to do. Tested both ways, PC and phone.
- **Charts after a breakdown, 4 November (owner's screenshots)**:
  - "Trend" drew "Spending on Down by month, the whole ledger": the subject
    picker took "down" from "break down". A breakdown question has no one
    subject; its words are left out;
  - "chart" after the pie drew the month against the budget: "so I can do
    Budgeting" is why it was asked, not a budget chart (`BUDGET_PURPOSE`);
  - a long line listed all 31 running totals under the chart: about eight,
    evenly through it, with the first and the last; any day by pointing.
  Now: Trend draws the year by month, Pie and chart draw October by kind,
  with the AI on and off. The 121 earlier questions: unchanged.
- **Every button, on the owner's 3 November data**, each pressed on a fresh
  copy: computer 400 (and 399 again with each dialog's confirm pressed, 89
  confirmed), phone 342 with confirm (89 confirmed) and again without. No
  crash, no page error, no failure; every move went to its screen. The
  process robots (steps13 to 15, every figure to the centavo) all pass.

### 2026-11-09: allocations, and a backup the app called corrupt

The owner's January to April and November notes, as a feature: money set
aside for a kind of spending this month (gas ₱1,200.00 at ₱300.00 a week).
`docs/17-ALLOCATIONS.md` is the binding description; read it before
touching `domain/monthAllocation.ts` (`allocation.ts` is the older daily
split, spec 5.7, and a different thing: it was overwritten once by a new file
of the same name and restored).

- **What it does.** Each allocation holds what is left of it out of safe to
  spend, for the month that is running. Spending inside one changes no daily
  figure; only what goes past it comes out. Removed ones stay under Removed
  on Budget with Put back, as a skipped plan does in the Planner.
- **Where it shows.** Budget (the card: Add, Edit, Remove, Copy from last
  month, Put back, need to withdraw), Dashboard ("Set aside in
  allocations"), the Add form (what is left, and the over warning before
  saving), the bell, Activity (under Budget), the chat without the model
  (`allocationAsk.ts`: "how much is left for gas", "my allocations"), the
  model's figures (`aiContext.ts`) and its prompt rule (`functions/api/ai.ts`:
  safe to spend is already after them).
- **Rules file.** `docs/firestore-rules-allocations.txt` is the whole rules
  file with a size check on the list. The app works without publishing it:
  the settings rule already lets new fields through.
- **Backup checksum, a real bug.** The reader hashed a rebuilt copy of the
  data (settings with defaults filled in, no logs) while the writer hashed
  the data as written, so every backup carrying a conversation or an
  activity trail was called "edited or partly corrupted". It now checks the
  file's `data` as written. `backupChecksum.test.ts` reproduces it without
  the workbook.
- **Charts.** An empty month's axis drew the gridlines 0, 0, 1, 1, 1 (a
  centavo split in four), React's duplicate key warning on Insights. Ticks
  are now unique.
- **Chat cards.** The details go one to a row below 640px of chat (was
  440px): the chat beside a page is wider than 440px and still too narrow
  for two pairs, so dates and account names broke over two lines.
- **Tested on the owner's 9 November backup** (scratchpad only): safe to
  spend for 153 days across five months is identical to `main` to the
  centavo with no allocations; with the November notes as allocations,
  safe to spend falls by exactly what they hold; a gas entry inside its
  allocation changes no figure, and one past it lowers safe to spend by
  the part past it. In the browser: the backup restored, every screen on
  computer (light) and phone (dark) with no error, the allocations added
  and removed and put back through the card, a gas entry through the Add
  form, the chat's answers, and a backup downloaded that restores with the
  new entry and its three allocations.
- **Not run here:** the 42 test files that need the workbook fixture
  (`MY THINGS` is not in a cloud clone), and the model itself (no AI server
  locally; the device's own answers were checked).

### 2026-11-09, later: what-if scenarios, the phone, and allocations everywhere

- **Scenario suite** (`allocationScenarios.test.ts`): about forty named
  what-ifs and 300 seeded random months. Two failed and are fixed: an entry
  counted against two lines of one kind (Self Care and Gym), which made
  spending raise safe to spend; and the same allocation made on two devices,
  which held the money twice. Now one entry counts against one line
  (`lineFor`), and a repeated line holds nothing and is reported
  (`twinOf`), never removed by itself.
- **Add form note** moved into `entryAllocationNote`: an edited entry is
  counted as its new amount against the rest, and an entry over several days
  counts this month's days only.
- **Seen when spent.** Gas inside its allocation leaves today's figure where
  it was; the Dashboard and the chat now say what came out of allocations
  today, so the purchase does not look missed.
- **Everywhere.** Dashboard: Still to pay lists what each allocation holds;
  Where it went (Dashboard and Insights) says each kind against its
  allocation. Insights: Safe to spend lists plans and allocations so its
  lines add up (plans were missing before allocations existed); How it ended
  says what was not used or over. Statements stay as they are: an allocation
  moves no money.
- **Words.** With only an allocation held, the safe to spend sentence said
  "bills and subscriptions and allocations still to pay"; it now says
  "allocations set aside". Unchanged when there are none.
- **Phone.** The Allocations card follows the phone's own pattern: left-
  aligned words and one wide button when empty, quiet links (Edit, Remove,
  Put back) like "Set a limit" when not. The computer keeps the centred
  empty state the owner asked for.
- **Chat cards.** The thread has room on every side, so a card's green
  frame no longer sits on the panel's edge or is cut at its bottom (owner:
  "the green box is edging").

### 2026-11-09, night: heavy testing against the published rules

The owner published the rules with the allocations check, then asked for
heavy testing "making sure everything is connected". All of it ran against
copies; the live database was never touched.

- **The rules, in Google's engine** (`tools/rules-check.mjs`, now with nine
  allocation cases): 41 of 41. Allocations save, as a whole document and as
  their own section; 1,000 lines are taken, 1,001 and a list that is not a
  list are refused; allocation Activity events are accepted.
- **The app against the Firestore and Auth emulators**, two devices signed in
  as the owner (the handoff's emulator steps, the `firebase.ts` hook
  reverted after): the 9 November backup restored through the rules (3,990
  rows); the phone saw it; allocations added on the computer appeared on the
  phone; one removed on the phone showed under Removed, with Put back, on the
  computer; a gas entry made offline on the phone reached the computer when
  it came back, both then showing the same safe to spend, with "came out of
  Gas allocation" under today; Activity held every step from both; no
  permission refused. A merge of an older backup brought a second Gas in: it
  was shown as "twice", held nothing, and the bell said so.
- **Every button**, on the emulator copy: computer 237 and phone 230 presses
  with whatever opened cancelled; computer 228 (35 confirmed) and phone 214
  (54 confirmed) with it confirmed. No crash screen, no page error, no NaN or
  undefined on screen. The backup taken after it validates, its checksum
  holds, every row is whole centavos with total = amount + fee, and safe to
  spend worked out apart from the app matches the Dashboard.
- The emulator writes `firestore-debug.log` at the root; it is ignored now.

### 2026-11-09, last: the heaviest run, every part, on the emulator copy

The owner asked for every button, every text field, every scenario, the AI,
the bell and Settings, connected. All of it ran against a restored copy of
the 9 November backup in the Firestore and Auth emulators (the
`firebase.ts` hook reverted after). What it found, all fixed:

- **A rename could split an account (money).** `saveMany` committed its
  chunks of 450 one after another, each waiting for the server. Renaming
  Gcash (859 rows) was half done between them: 450 rows under the new name,
  409 under the old, which was no longer an account. Renamed back in that
  gap, the split stayed and Gcash read −₱441.08 instead of ₱575.00; an app
  closed in it would have left the same. Every chunk is now handed to
  Firestore at once, so the whole change is in the device's queue together.
  Rerun: renamed and straight back counts 857 rows both ways, balance and
  net worth exact. A rename closed within a second can still be lost whole
  (settings and rows are separate saves): nothing splits, the old name
  stays. Open item below.
- **Activity said "Debt" for a borrowing and its repayment alike**, and
  "Transaction Fee, PHP 210.00" for a ₱200.00 move. Now "Maya Credit,
  borrowed", "Maya Credit, paid", "Ana, paid for them", and "Gcash to
  Maya, PHP 200.00 and a PHP 10.00 fee" (`activityWords.test.ts`).
- **12.345 as an amount** said "Amount must be more than ₱0.00" beside the
  field's own "Pesos have two decimals". The form now says the field's
  reason (`AmountInput` `onProblem`).
- **"pie chart of food and gas this month"** drew Food alone, and on the
  owner's data nothing; "gas" was also read as a word in the descriptions.
  Two or more kinds named are drawn side by side (`chartKinds.test.ts`).
- **"how much is left for gas"** with no allocation, and "magkano natira sa
  gas", and **"what happens next month"** went to the model and, with none,
  said only that it was not working. The device answers them now.

What passed without a change: the 19-step money process (every figure to
the centavo, including edit, bin, restore, transfers with fees, savings,
borrowing and repaying, a plan set aside and paid, files, a chat entry);
31 text-field checks (letters, negatives, three decimals, ₱100 billion,
emoji, code-like text shown and never run, 4,000-character pastes); Settings
(accounts added, renamed, deactivated; a kind added and renamed with its
allocation following; the low-balance level; theme; AI off and on; the
budget); 40 chat questions with no crash or empty answer; the bell and each
of its links.

### 2026-11-09, final: what the AI is told, and what-if answers checked against reality

Read line by line: what the model receives for the owner's 9 November
backup with their November notes as allocations (`aiContext.ts`,
`aiChatContext.ts`), and the device's what-if answers. Fixed:

- **The model was given arithmetic that did not add up.** "Wallets, less
  bills: this much is safe" left out what the allocations hold: they were in
  the snapshot object and never written into its text. Now said, with each
  allocation listed (month, spent, left, this week).
- **"If I spend 500 on gas" was worked out as 500 off safe to spend** with
  more than that left for gas, and gas "did not fit today's figure" in the
  prices. A what-if and a price of an allocated kind are now covered by the
  allocation first.
- **Two budget day figures with no reason, and two "more than the money"
  figures that disagreed**: the allocations are named, and both sections
  now agree.
- **Paid plans read "may not go ahead".** Only open plans do now.
- **Device what-ifs** (`whatIfAsk.ts`, `affordAsk.ts`): "what if I get 5000
  allowance" was answered "No" as if it were spending; "for 3 days" was one
  day; paying a bill already set aside, and skipping the gym, went to a
  model. Afford answers check the allocation first.

Every what-if was then applied to the ledger for real and the outcome read
back (income in, a bill paid, gas inside and past its allocation, the gym,
food, an allocation removed): each matched what the chat said beforehand,
to the centavo.

### 2026-11-09, closing: errors found in the owner's own chat record

The owner's backup of 9 November was read for what went wrong in real use
since 28 October: every `//` note, every model failure, and every card
discarded soon after it was offered. Each was replayed on this device's own
reader, or on the emulator copy, before it was fixed. Fixed:

- **A typed entry was lost when the model failed** (5 November: "I spent
  280 on food too" with two receipts). With pictures attached and the model
  unreachable, nothing was read, the sentence included. The words are now
  read on this device (`offerWordsAlone`), the failure carries a Try again,
  and "try again" reads the pictures with the words first sent with them,
  never with the words "try again"; what the device already offered from
  those words is not offered twice (`sameMoney` in `typedOnce.ts`). That
  ₱280.00 is not in the ledger: the owner should check it.
- **A card saved from the form with another amount came back** (5 to 6
  November: "I spent 200 in food empanada", saved as #3992 for ₱100.00).
  The ledger match needed the amount to agree, so after a reload the card
  reopened as a new ₱200.00 entry, twice. `rowSavedFor` now also takes the
  one row saved within half an hour with the card's day, kind and words.
  Shown failing on the old rule and passing on the new, in the browser.
- **A plan took an entry by the word "for"** (4 November: "Gift for the
  baby christening" offered "7-Eleven treat for friend" as its payment, and
  the Add form would have switched that link on). Plan titles now match by
  their own words, whole or as the start of a word, never the small ones.

Already fixed before this pass, and checked again: the 3 November duplicate
₱1,500.00 transfer card (`typedOnce`), the Maya Credit payment read as
spending (`statementSense`), "Added: Debt ₱1,000.00" for ₱1,075.52, and the
income-by-month chart. Not a fault: the 30 October Maya Credit screenshot's
old payment carried its "already in the ledger" warning, and was discarded.

Every figure on the new backup (2,907 across 153 days) is unchanged.

### 2026-11-09, end: allocations on set days and for how long, changed from the chat; the Bin, statements, opening

The owner asked, in turn: an allocation on Tuesdays and Thursdays only; what
deleting does and where it goes; what happens when a month ends unspent or
the money goes elsewhere; one valid this month, next month or until done;
overspending; the chat and AI able to do all of it, careful with keywords;
a modern loading screen; budgets in the statements; and charts that agree
with every screen. Done:

- **Allocations** (docs/17 A6, A7, A12): a set-days pace (₱50.00 each
  Tuesday and Thursday, the month's amount from its own days, counting from
  the day it is made); How long (this month only, every month, until a
  month; a repeating line changed or removed in a later month is split or
  stopped there, so a month that ended keeps its figures); Done (frees what
  is left from that day, Hold it again undoes it); the bell says what last
  month left unused in the first week, a set day gone past its share, and a
  repeating line in its last month. One function works out every change
  (`allocationApply.ts`) for Budget and the chat alike.
- **The chat changes allocations** (`allocationChange.ts`): add, change,
  extend, done, hold again, stop, remove, put back, copy, each as a card to
  press. Read only when "allocation" is said or a live line is named by its
  own name with a changing verb; never from a question or a what-if; unclear
  amounts, kinds or days are asked back. The model is told the same. Checked
  in the browser end to end (12 of 12) and by 38 tests, near misses included.
- **Deleting** (the owner's question): entries go to the Bin as before; plans
  to the Planner's Removed tab; allocations to Removed on Budget; and the Bin
  now lists removed plans and allocations too, under Removed elsewhere, with
  Put back. Accounts, goals and debts are archived and reopened in Settings;
  a category still used by entries is under On no list in Settings.
- **Opening screen**: in `index.html`, so it shows from the first frame in
  the owner's theme, and the same screen while sign-in is checked (style
  guide 3.10). The Sheet's title now stays at the top when a form scrolls.
- **Statements** (`statementBudget.ts`): the account statement, the expense
  sheet and bills and subscriptions carry each month's two budget tracks,
  limits and allocations, on screen, in the PDF and the spreadsheet; the two
  tracks add up to the expense sheet's total. Checked on the owner's data
  against their own Budget screen, to the centavo.
- **Charts against the screens**: 69 checks on the owner's data plus every
  day of November agreed with the month totals, Budget's tracks and
  Insights' calendar; the one apparent gap was a debt let go, which counts as
  money given away by rule. Pinned on invented data in `chartScreens.test.ts`.

### 2026-11-09, final test before the project is declared done

The owner asked for the hardest test yet: every button, every field, every
part, scrolling, sync, what-ifs, stress. On the emulator copy of their 9
November backup (never the live database) and on invented data. Found and
fixed:

- **Statements and the Bin could not be scrolled on a computer** (owner's
  screenshots). Both are one screen tall there and only their rows scroll;
  the budget part added to Statements, and a wrapper added round the Bin's
  list, took that height, so the rows went to nothing. Statements now has
  an Entries / Budget switch, each in the same scrolling space; the Bin's
  Removed elsewhere is in its side panel, which scrolls on its own (and
  under the rows from 1024 to 1279px). Lesson: on a fixed-height screen,
  never add a block beside the one scrolling region.
- **Extra zeros were saved**: "99999999999" became ₱99,999,999,999.00. Every
  money field and every entry save now refuse more than ₱1,000,000,000.00,
  said under the field (`MAX_MONEY`), as allocations already did.
- **Replace everything could leave part of a backup unwritten.** It wrote
  4,000 rows in twenty batches, each sent only after the one before was
  acknowledged, said "Replaced everything" at once, and a tab closed or
  reloaded in that time never sent the rest: on the emulator copy, 16 rows
  the file has live stayed in the Bin and 8 it has binned stayed live, so the
  screen read 3,982 records for a 3,990-row file. Now every batch is handed
  over at once (shown on this device at once, kept in the offline queue),
  with Start clean's progress notice and the browser's "leave this page?",
  and done is said when it is written. Checked row by row against the file,
  including a tab closed three seconds in.
- **A rename, a move between lists, a merge or a bulk fix said nothing while
  it wrote**, and the screen showed the account half renamed (Gcash Main
  −₱441.08) for about two seconds: Firestore shows a write of several
  batches one batch at a time. The database was always right in the end;
  the screen was not, and a tab closed then could lose part of it. Any
  write of more than 150 rows now shows "Saving: X of Y rows written", the
  browser asks before the tab closes, and the screen keeps the finished
  result until a snapshot holds every row as written (`landing` in App.tsx,
  60 seconds at most). Probed second by second: ₱285.00 throughout.
- **Statements on a short laptop window** (1093 by 615, a 1366 by 768 screen
  at 125% scaling): its controls left the rows 0px to scroll in. Under 820px
  tall, Statements scrolls as a page, as on a phone.
- **Stress found three allocation faults**: a what-if said with "please"
  made a card; Done was taken for a month a line does not cover or that has
  not started; a split line could save an empty done list that read back
  different. All fixed, and pinned by `allocationStress.test.ts` (8,000
  random changes, 3,000 random sentences).

Checked and passing, the last round on a fresh restore of the backup after
every fix: a cut-off detector on every screen at seven sizes and real wheel
and touch scrolling to the last item at five, short laptop windows included
(137/137); the money-process robot to the centavo (19/19); every button on a
computer and a phone, Cancel and confirm (1,468 presses over the day, 105
dialogs carried out, no page error, crash screen, NaN or undefined); the
text fields (31/31); Settings (theme, AI, budget to Dashboard and Activity,
accounts added, renamed, deactivated); the new allocation features with a
second device watching for sync (20/20); what-ifs; merge (3/3); the race
test (6/7: a rename killed without the leave question is lost whole, item
15); and `ledgerStress.test.ts`: random ledgers of every kind of row, where
the charts, the calendar, Budget's tracks, the statement budget, the expense
sheet and the account statement's closing balance all agree to the centavo.
Robots flagged a few things that were the robots (an old Cash figure, a
theme read from an attribute the app does not use, a list read before it
opened); each was checked by hand before being called that.

### 2026-11-09, after the final test: charts, reasoning, and finding a difference

The owner sent their 9 November backup, then a screenshot: a question about
gym sessions answered "6 sessions left, but ... 6 sessions remaining", a
prediction of next month answered in words, and "can you show that in
chart?" drawn as the gym's spending over the whole ledger. Then: "the
reasoning is bad, fix all charting", "overthink more scenario", "find the
difference sometimes its bad at helping fix it", and "they know the right
time to show charts ... they dont wait".

**A rule changed at the owner's instruction.** From 13 October 2026 a chart
nobody named was offered after the words and drawn only on a yes. Now a
chart is drawn beside the words whenever the question has a shape a picture
shows: a split, a ranking, a change over time, a comparison with the
owner's own figures, a forecast, the budget, allocations, safe to spend.
One figure, a yes or no, words asked for ("text only", "in words"), and a
question about a chart already on screen are still words alone
(`chartHelps`, `chartAsk.ts`).

Found and fixed:

- **"That" meant a question two back.** "Show that in chart" looked over the
  last three questions for a subject and took the first it found. Now it is
  the question just asked, past only a shape said alone or a thanks
  (`drawBack.ts`); if that has nothing to draw, it says so and lists what
  can be drawn, never an older subject.
- **New charts**, each with the figures the screens use: a **forecast** of
  the months ahead (the Budget screen's usual month, by item for one month,
  month by month beside usual income for several; "forecast for October"
  in November says October has ended), **allocations** (each one's spending
  beside what it holds), and **safe to spend** (what the wallets hold, by
  what is still due, to the centavo). The model can ask for each.
- **"How many sessions are left"** is worked out on the device for a
  per-time or set-days allocation: what the money left pays for, what the
  allocation counts, and what the schedule said ("twice a week") needs to
  the month's end, each said once, with any session that cost more than its
  share named, and what the rest pays for at that dearer price
  (`timesWords`). The question had also been read as the budget's edit
  history ("budget" and "before" in one sentence); that reader now needs a
  word of changing.
- **Charts the chat answered in words**: where the money went, what came in,
  the budget, allocations, "chart my maya balance", "safe to spend as a
  pie". **Charts carrying the wrong subject**: "compare october and november
  spending" after a food trend drew food; "income vs spending this year"
  after a balance chart drew it by day.
- **Find the difference** now ends with something to press: the statement's
  figure on a row saved at another, a machine's fee taken out of a
  withdrawal, an estimate lowered, a row moved onto the account, each a card
  worked out to the centavo (`fixForClue`, `feeFixes`), and "add it" still
  works when the ledger offered rows that might be it. It reads "my cash is
  300 only why its different", "gcash 120 lang laman", "cash on hand 500
  but app says 800"; with two figures and no account it finds the account
  the ledger holds one of them for, else asks which, listing what each
  holds; "make it unknown spending" in the same sentence makes the card.
  "Fix it make it balance" about an account is no longer a budget card.
- **Entries put right in plain words**: "the travel on nov 8 was gcash not
  cash" and "travel nov 8 should be gcash" are edits (they started a new
  entry). While a card waited for its amount, "put back #4000" was taken as
  ₱4,000.00; a record number or a command is never that answer now.
  "Move the gas allocation to maya" changes where it is paid from.

Checked: the owner's screenshot conversation replayed on the emulator copy
of the backup; a sweep of chat edits, moves, deletes, restores and undo with
the buttons pressed and balances read before and after; every chart type;
`chartsAhead.test.ts` and `differenceFixes.test.ts` on invented figures.

### 2026-11-10: the owner's next screenshots, and sixty questions asked of the chat

Four screenshots from the live site and "make more scenarios and improve the
reasoning". Each one was a reasoning fault; then sixty everyday questions
were put to the chat on the emulator copy, every answer read, and each wrong
one fixed. Found and fixed:

- **"A list of future spending"** was read as this month's spending; the
  model added up the plans itself (and was flagged for it), and "Pie" drew
  November. Spending still to come is now its own answer (`upcoming.ts`):
  open plans (those with no date said, since nothing holds them), bills and
  subscriptions not paid this month, what allocations still hold, debt
  payments due, every total the app's, with a chart that "pie" redraws.
- **"Vs june"** set nine days of November against all of June. A month still
  running is now set against the same days of the other (`fairPair`), and
  "vs" after a chart compares with the chart's own window (`versusPair`),
  kind by kind; a pie of a comparison is the later period.
- **"A trend of my bad spending"** drew every peso. Bad, unnecessary or
  impulse spending is the kinds the owner marked Discretionary (`wantsAsk.ts`),
  said as Wants with the kinds named under the chart; "wants vs needs" is a
  split by the marks, bills apart, as the health check reads it. A two-word
  kind ("Self Care") had left "self" to be searched for in descriptions,
  which emptied any chart naming it.
- **"Can I afford now the plan for motorcycle upgrade?"** never found the
  plan, saved as "Motorcylce": plan names now match a long word one letter
  off (`oneOff`). It had gone to next month's budget advice and a budget card.
- **"This month" read as pointing back** ("pie of my unnecessary expenses
  this month" redrew the chart before it), fixed in `drawsBack`.
- **From the sixty questions**: "how long will my money last" (the wallets
  after what is due, at the last thirty days' pace, `runwayAsk.ts`); "did I
  pay my wifi" (a bill by any word of its own name); "which day do I spend
  the most" (by day of the week over twelve weeks, `weekdayAsk.ts`); "biggest
  spending day", "most expensive purchase", "more on food or treats"
  (`pickAsk.ts`); "income last month vs this month" (a comparison, not last
  month alone); "may pera pa ba ako" (safe to spend); "spent ... in Nov 5"
  is now "on Nov 5". Two stray backspace characters from an edit had broken
  the "vs" reading; the source is scanned for them now before a push.

Left to the model, which the live site has: "how am I doing", "summary of
this week", "how can I save more", "what should I cut", "am I saving
enough". Each is answered from the full context the model is given; the
container cannot reach a model, so none was seen answered here.

### 2026-11-10, later: research applied to the AI (a calculator, a second look, examples)

The owner: "use a ai training repository in github or etc find more sources
to improve the system ai", "ai first ... they are both so smart they can be
better". The models are free ones from several providers, called through
their APIs, so none can be retrained here; what can change is what they are
told, the tools they are given, and how their answers are checked. Three
findings from the research on numerical questions over financial data, and
what was built from each:

- **PAL and Program of Thoughts** (Gao et al., ICML 2023,
  github.com/reasoning-machines/pal; Chen et al., 2022,
  github.com/wenhuchen/Program-of-Thoughts, tested on FinQA, ConvFinQA and
  TAT-QA; FinQA, github.com/czyssrs/FinQA, writes each answer as a program
  over figures from the report): the model writes the calculation and an
  interpreter works it out. The chat's model now writes `{{calc: ...}}` for
  pesos and `{{count: ...}}` for how many whole ones fit, and the device works
  it out exactly in whole centavos (`aiCalc.ts`, exact fractions, half away
  from zero). A result built only on figures from the data is the app's own
  figure and is never flagged; one built on a figure nobody gave is shown and
  still flagged. A correct answer was flagged on 9 November because the model
  had nowhere to put a sum but its own words.
- **Chain-of-Verification** (Dhuliawala et al., 2023, arXiv 2309.11495): draft,
  check, revise. When an answer still holds figures the app cannot trace,
  the model is asked once more, told which figures, to use only the data or
  the calculator; the answer with fewer untraced figures is kept and any
  left are still named underneath (`useAi.ts`). Once only, and only then.
- **Few-shot examples** (dair-ai/Prompt-Engineering-Guide,
  promptingguide.ai): three short worked answers, invented figures, in the
  chat's instruction: an afford question, a why question, and a how-many.

The model cannot be reached from the container, so how each provider takes
to the calculator is for the next coderview dump to show: look for answers
with `{{` left in them (a calculation the device could not read is shown as
its expression) and for second tries in the AI log.

### 2026-11-10, evening: faster answers that still think

The owner: "is it normal that every question is taking a bit time", then
"can we make it faster but still advance and can think deep and better".
Measured from the chat record in their 9 November backup: a model's answer
took 7.3 seconds at the median since 1 October (13.3 at three in four, 48.7
at most), 11.9 in November; the device's own answers come back at once.
Each question sent about 94,000 characters, 60,000 of them ledger rows, on
top of 26,000 of instruction. Changed:

- **Rows sent by what the question needs** (`rowBudgetFor`,
  `aiChatContext.ts`). A question the worked-out sections answer (afford,
  safe to spend, the budget, plans, the months ahead, advice, how the month
  is going) is sent the rows nearest it, 16 KB, about this month and the two
  before; one that asks to see, find, count or list entries, or about a time
  gone, keeps all 60 KB, as does anything else. About 51,000 characters a
  question instead of 94,000 for the first kind. Research says this helps
  the answer as well as the wait: models are distracted by what has nothing
  to do with the question (Shi et al., ICML 2023) and use the middle of a
  long prompt worst (Liu et al., "Lost in the Middle", TACL 2024).
- **The second look runs in the background** (`useAi.ts`, `onRevised`). The
  first answer is shown at once with what it could not trace named under
  it; a second answer with fewer such figures is said under it, marked "a
  second look using only your figures", and only while nothing else has
  been asked. Waiting for it held such answers for a second round and could
  pass the chat's own deadline.
- **No sorting call for a plain question** ("how am I doing this month?"):
  one that ends in a question mark, starts with a question word, names no
  change, removal, setting or drawing, with nothing on screen it could be
  answering, goes straight to the answer. One round trip saved.

Left as it was: the models and their order. Three of the strongest free
models, one per provider, are already asked at once, a stronger one waited
for 4.5 seconds after a quicker one answers; changing that would trade
quality for little time.

### 2026-11-10, night: fast, deep, detailed and accurate

The owner: "I want it fast but still think deep and can share detailed and
accurate results". Each part is given to what does it best: the device
works out the figures in well under a second and exactly; the model
explains them; the working stays at hand.

- **The app's figures while the model writes** (`preview`, `AskPanel.tsx`).
  For a question the device worked out (safe to spend, can I afford, the
  allocations, the forecast and the rest that go through `aiFirst`), the
  waiting line shows those figures at once, under "The app's figures, while
  the AI writes its answer". Only the model's answer is said and kept, so
  the rule of AI first (28 September 2026) holds.
- **"Show the app's working" under the model's answer** (`working` on the
  assistant turn): the device's own answer, every figure the model's was
  built on, closed until opened. This session only: a new stored field
  would need a change to the published Firestore rules, which a push does
  not deploy.

Seen in the browser on the emulator copy, with a stand-in model that
answered after six seconds with a calculation: the figures showed at once,
the model's `{{calc: 2000 - 544.02}}` became the app's own PHP 1,455.98 with
nothing flagged, and the working opened under it.

### 2026-11-10, late: the owner's hard question, and one answer instead of two

The owner tried a hard question: "If I pay my Globe wifi and keep going to
the gym twice a week, can I still afford the [amount] keychains in December
without touching my Maya Bank savings? Show me how you worked it out, and
what I should cut if it's not enough." Two answers came, both wrong in the
same way: December's plan paid from today's wallets, December's own income
left out, bills and the gym counted though already set aside, a cut of Food
(a need), and a payday on 2 December that nobody named. Found and fixed:

- **"If I pay my wifi" read as a payday** (`bridgeAsk.ts`): "pay" was income
  wherever it stood, and the day was the first digit of the amount. Now
  "pay" is income only as a noun ("my pay", "next pay"), and an amount is
  never a day. The model had been handed money until that invented payday.
- **The plan's own answer was never reached** (`plannerAsk.ts`): "can I
  still afford" was not read as asking whether it can be afforded, and a
  question over thirty words was not read at all. Up to sixty now, for
  that question alone.
- **The plan's answer now works out what the question set** (`planCard.ts`,
  `planOpinionFacts`): a bill it names is already held back; an allocation
  it names is already set aside, with how many more times it pays for; the
  money free now carries into next month and closes or narrows its gap;
  "without touching my savings" leaves them out of every line; and a cut
  is one of the owner's wants, by the amount that matters, never a need.
- **Two answers became one**: the second look now replaces the first in
  place, marked "checked again against your figures", and only the final
  one is written to the record (`held`, `settleHeld`, `AskPanel.tsx`).
- **Two rules in the chat's instruction**: a month to come is paid from its
  own income and what carries over, never from today's wallets; anything
  already held back is never subtracted again; a cut names a want.

Replayed on the emulator copy with a stand-in model: the waiting line shows
the plan's answer with the bill and the gym as set aside, the month short on
its own, the money free now covering it, savings left out and a want named
to trim; the stand-in's first answer, with a figure nobody worked out, was
replaced in place by its second.

### 2026-11-10, night: the waiting line, like thinking

The owner, after trying seven new hard questions: "clean the ui I dont like
the grey text to show just make it normal like thinking like claude loading
... loading with words but more accurate and more align". The grey block of
the app's figures under the waiting line is gone; the figures stay under
the answer, in "Show the app's working".

- **One line**, where the answer will start: the dots sit where its first
  letter will (the answer's own padding and edge), the words read as text,
  the seconds beside them quieter, Stop at the far right in line with the
  owner's messages (`.fms-working`, `layout.css`).
- **Accurate words**: each is set where its work starts ("Reading what you
  asked" while the question is routed, "Thinking" while the model writes,
  "Still thinking" only once that same call has run eight seconds), and
  the seconds count the whole wait from the first second, one wait across
  reading and answering (`Waited`, `wait`, `AskPanel.tsx`). The tick
  redraws one line, and is hidden from screen readers.
- **A second look shows itself**: under an answer being checked again, the
  line that names who answered reads "Checking it again against your
  figures", with the same dots, until it settles.

### 2026-11-10, night: seven hard questions, and the working behind them

The owner asked seven hard questions and called the answers good. Graded
against what the ledger says, six of the seven were wrong, and each wrong
answer had been handed the wrong working, or none. Each now has the device's
own working, replayed on the emulator copy with a stand-in model, and tested
with invented figures in `sevenQuestions.test.ts`:

- **A premise that is not true** (`subscriptionStops.ts`): "since I stopped
  Netflix and Spotify, how much have I saved?" Each bill or subscription
  named is looked up: stopped or not and since when, its last payment, the
  monthly payments missed since (only when it was still being paid when it
  was stopped), and the payments still to come this year if stopped today.
  The model is told to say first where the question was wrong.
- **Money paid on someone's behalf** (`debtAsk.ts`): a named On behalf line
  now lists the year's movements both ways and its note, so "how much of
  my own money went to his plan" is answered from them.
- **When the money runs out** (`bridgeAsk.ts`): a later month's bill is
  counted on its own day (it collapsed into this month's unpaid one), this
  month's allocations are held, a shortfall is said as one ("PHP X more than
  your wallets hold", never "PHP 0.00 a day"), and the run-out day is worked
  out day by day at the usual pace with each bill on its day. A false "Check
  this" note, from "days" read as "day's", is gone (`dayFit.ts`).
- **A credit line, supposed** (`creditWhatIf.ts`): "if I put X on Maya Credit
  on the 20th" gives the charge at the rate of the line's last draw (said as
  an estimate), the due day from the line's billing and due days, which
  month's money pays it, the limit left, and what counts as spending. Read
  before safe to spend, which "can I still afford ... in December" also
  matched; a plan asked in a later sentence is worked beside it.
- **The bin, weighed** (`binReview.ts`): "which would be a mistake to put
  back ... don't put anything back" answers entry by entry: the wallets each
  would move, against today, whether the ledger already has it or one like
  it on the same day, and whether it would take a wallet below zero; then
  all together. No Restore button is shown with it.
- **"Take out Travel"** (`charts.ts`, `leftOut`): a kind named after "take
  out", "without", "except" or "huwag isama" is left out, and "anything that
  only happened once" leaves out the kinds seen in one month of the window.
  The chart says what it left out and, when fairness is asked, each month a
  day, the running one over its own days. A question past fourteen words
  takes no word as a description topic unless it is said as one ("on X",
  "for X"); when a topic empties the window, the answer says so instead of
  "Nothing was spent".
- **Saving a sum a month toward plans** (`plansSchedule.ts`): the plans named,
  in order (a day first, one their own words give included, "for
  Christmas"; then needs; then the smaller), paid month by month, each with
  the month it is done, in the language asked.

Flagged to the owner, not changed: by the app's billing rule for the owner's
Maya Credit settings (statement on the 6th, due on the next 6th after it), a
draw on 20 November is due 6 January, not 6 December. If Maya bills it
sooner, the due day is changed on the Debt screen.

### 2026-11-10, last: instant entries, and charts chosen with reason

The owner: "I buy food 100" took 25 seconds; then "make it smarter like when
to use trend, chart, graph, pie" and "improve more the reasoning", with a
long time-comparison question and "Yearly spending in graph", then
"Earning".

- **Instant entries** (`entryCertain.ts`): a typed entry this device reads
  whole makes its card at once, with no sorting call and no model read: one
  entry, one figure, money out or in, its kind named in the words (or a word
  the owner's entries of that kind use), its wallet, and every word
  accounted for. A leftover word, a future, two entries, a transfer, a debt
  or a question still goes to the model. The present tense ("I buy", "pay")
  now counts as done, never with a future word (`plainlyDone`). Replayed:
  the card in 0.4 seconds with the model held at 8.
- **"Last week with the week before"** is the two whole weeks, as are last
  month against the month before and yesterday against the day before
  (`comparedPeriods`); it was this week against last.
- **A long message is read sentence by sentence** (`chartParts.ts`,
  `sentenceCharts`, `partsWorked`): each sentence asking for a picture is
  drawn from itself, a month to come asked "will it be short" is drawn as
  its forecast, and every other sentence's question is worked out for the
  model too (a comparison, today against a usual day, everything still
  coming, the months' bills to a month named, the forecast).
- **No one-bar charts**: the same window by item instead, or nothing.
- **Chart types with reason** (`kindOf`, `buildChart`): a share, a breakdown
  or "where did my money go" is a pie; three periods or fewer are bars
  unless a line or trend is asked for.
- **Honest readings** (`chartReading`): a first period the records start
  partway through is left out of the high, the low and the average, and
  said; a running period already past every whole one says so; a forecast
  never calls "The other N items" its largest.
- **A forecast counts the plans due in its month** (`plansIn`, `outlookFor`):
  "will December be short" said not, with a December plan that made it so.
- **"Earning" after a chart** keeps that chart's periods and grouping
  (`bareMeasure`).

### 2026-11-10, later still: the same chart twice, and a sweep of follow-ups

The owner: "Yearly earnings vs spending", then "Chart that", drew the same two
charts a second time, one under the other: "Why this keeps happening find
more loop holes and fix errors". The redraw never looked at what was on
screen. Two charts for income against spending stay as they are: each in its
own direction's colour (rule D3), as decided on 28 September.

- **Never the same chart twice** (`drawnAlready`, `alreadyDrawnWords`,
  `AskPanel.tsx`): the redraw, the chart branch and the bare-measure route
  say where the chart already is, what it shows, and the other ways to see it.
- **A sweep of eighteen follow-up chains** on the emulator copy (robot
  `sweep.cjs` in the session scratchpad, not committed) found and fixed:
  - "by week" after "Food by day, October 2026" dropped Food and October:
    "by week" was read as naming a period (`namesPeriod`).
  - "vs last month" and "vs last year" after a chart drew one period: the
    chart branch never used `comparedPeriods`; and a comparison over time is
    now set side by side, month beside month for periods of several months,
    day beside day (Monday beside Monday) for short ones, item beside item
    otherwise (`buildChart`, `buildComparison`). Two named months by month
    stay one bar a month.
  - "only gas" after a food chart answered under it became an entry card,
    then drew Food and Gas: a chart answered in words is still the chart
    just above, and "only" puts the item in place of the one shown.
  - "chart it" after "last week vs the week before" drew nothing: "before"
    was read as a word from the descriptions. Words that set periods side by
    side are never a topic (`ASKING_WORDS`).
  - "pie" after "show my bills this year" said there was nothing to draw;
    bills and subscriptions are a subject to draw.
  - "by week" after "food vs treat this month" drew all spending: a week with
    nothing in it is a point of a trend, not a missing bar (`oneBar`), and
    the weeks of a window asked about are filled to its edges.
  - "Nothing in that period" now names the days and the wallet; a whole
    month is titled by its name, not "Oct 1 to Oct 31 2026".

### 2026-11-10, evening: charts of made-up figures, "it", and plan what-ifs

The owner: "I also ask it to come up with random data then said 'chart
that' ... any type of chart, vs, trend, pie ... make sure its accurate", and
"try the adding, editing, moving, deleting ... in database, planner,
budget, allocation ... what if analysis and very deep test".

- **Figures made up on request** (`answerChart.ts`, `asksInvented`): asked
  first, before anything that reads entries or budgets. "come up with random
  data for my monthly spending" was an entry asking how much; "make up a
  sample budget ... in a pie" offered to set December's real budget; "make up
  income vs spending for 5 months" became a PHP 5.00 entry. The model is told
  to write them as "Label: PHP amount" lines (`INVENTED_RULE`), and they are
  never flagged as untraced (`madeUp`, `useAi.ts`). The owner's own names
  of two words ("Random necessities") never count, and "Random" alone is an
  income item, so only a phrase counts ("random data", "make up a budget").
- **A chart of an answer's own figures**: a list, a "vs" list or a table, read
  exactly as written, largest first unless they are periods (then a trend),
  two series side by side, a pie when asked; the device adds them up and
  says when the answer's stated total is not the sum of its parts; shares
  alone (percentages) are not drawn, as they have no pesos. "chart that"
  after made-up figures draws them, never the ledger.
- **"it" is the entry the cards are about**: after "I buy food 85 gcash" and
  Add, then a change card for it, or a list of one from the finder or the
  bin, "change it to 95", "move it to maya", "delete it" and "put it back" are
  read as its record number. They were each "No saved entry matches that".
- **What-ifs on plans** (`planWhatIf.ts`): "what if I skip the keychains
  plan?" and "what if the keychains plan was 1500?" say what the month would
  cost with the change against as it is (or what safe to spend frees this
  month, or that a plan with no date changes no month); "what if I move
  tuition to january?" is worked for the new month with the Move card after.
  A what-if that names a plan without saying "plan" is said again the way
  the Planner reads it.
- **The change sweep on the emulator** (robot `changes.cjs`, scratchpad):
  planner add, move, change, skip, put back and pay; budget set, category
  limit and lowering; allocation add, change, remove and put back: each
  card's figures right and applied. One thing that looked like a bug was the
  test's own: a restore of about four thousand rows takes two and a half
  minutes on the emulator, and the robot closed the page while it was still
  saving, which the app warns against.

### 2026-11-10, night: two backups of the day, mined and fixed

The owner sent two backups ("find more problem and fix it and improve the
reasoning", "this too theres too much problem") and asked mid-way to "fix all
reasoning", for "Show the app's working" to be made clear, and for
statements to export "budget only and statement only and combine". Every
problem below was in their chat log; each fix is tested on invented figures
and replayed on the emulator copy (robots `o4replay.cjs`, `o5replay.cjs`,
`stmt.cjs`, scratchpad).

- **Questions read as entries.** "help me why i spent this like always in a
  bad way" became a Self Care card at its usual amount, twice: "why" counted
  only as the first word. Asking why, or for help seeing why, anywhere, is
  advice now (`intent.ts`), and the entry reader never offers a card for it.
  Neither for a rate or what something would do ("that would cover" a price
  "per session and 3x per week" was a Parking card; `talksRate`).
- **"Also ... Just make it random"** (`entryAside.ts`): a sentence that only
  names the kind is that kind for the entry beside it, not a second card;
  "also" with no figure takes the amount of the entry just before, said on
  the card. The answer to a card's "how much" is read on the device, never by
  the model, which changed the kind and lost the figure (`keepTheMoney` now
  keeps a figure the reply states). A chart request or a reply with no figure
  is never the answer to "how much" (`looksLikeAnswer`). "give me it again"
  right after discarding a message's cards reads that message again.
- **"compare my earnign this month vs may"** drew spending: measure words are
  mended one keystroke off (earnings, income, spending, expenses, compare,
  allocation), "this month" pairs with a month named, and a "vs" pairs
  periods only when a period follows it ("Yearly earnings vs spending" after
  a comparison redrew the comparison).
- **One answer, said once.** The first answer was shown and swapped for its
  second look seconds later ("i think its a glitch"). While the second look
  runs the turn says only "Checking every figure against your records", for
  at most fifteen seconds, then the final answer appears and never changes.
  Charts already drawn in the conversation count as the app's figures, so
  their totals are no longer flagged as untraced.
- **"Show the app's working" is now a check line** (`answerCheck.ts`): under
  every model answer with figures, in view, "Checked: all 6 figures in this
  answer match your records", or which ones are not in them. "See the
  figures behind this answer" opens the device's working, labelled as worked
  out on this device from the ledger, not by the AI. It had shown spending
  under an answer about earnings, because the chart under it was wrong.
- **Commands the model tells the owner to type are buttons**
  (`answerCommands.ts`): "Type change the gym allocation to" a figure, or a
  bare "allocate ..." line, becomes a button that sends it; the card it makes
  still has to be pressed. "why I cant edit or add here in allocation using
  ai?"
- **The allocation talk** (`allocationAsk.ts`): for a line counted in times,
  what it takes to last the month at its share and at what the uses have
  cost, what each sets aside from safe to spend, a total or a price and rate
  named, and week by week when weeks are asked about (`coverWords`,
  `weeksWords`). The model had worked these out itself, differently each
  time. Follow-ups that do not say "allocation" ("how much to add?", "what
  are you proposing?") carry the line being talked about; "gym budget", and
  a small figure for "the budget" in that talk, mean the allocation; "I mean
  allocation" after a budget card closes it and reads the message again. The
  allocation chart is drawn once, never under a yes or no or a follow-up
  ("it keep showing the chart"). The allocation card says where the change
  leaves safe to spend, and when below zero, that it is more than is free and
  still the owner's call.
- **A month's budget below its own bills** is never a card: it would leave
  nothing for spending, so the chat says so and names the allocation or limit
  it was likely meant for.
- **Smaller:** "bring another 1000" is a what-if of money coming in; the
  model answers in the language of the latest message (an English question
  came back in Tagalog); "read the room" and "I am not asking for that" are
  answered by saying it missed and answering what was asked.
- **Statements: what to export** (`Statements.tsx`, `statementPdf.ts`,
  `budgetToCsv`): Both, Statement only, or Budget only, for the PDF and the
  CSV, shown when the period has a budget. Budget only is headed Budget,
  with the statement it belongs to under the title, and its files start
  "budget-".

- **Cleaned for phone and PC** (owner: "Clean the ui of those make it
  suitable for phone and pc"). The check line had taken the checkbox's class
  name (`fms-check`, `components.css`) and sat squeezed beside "See the
  figures", opening into a narrow right column: it is `fms-figcheck` now, one
  column, with the figures in a light box in small print. A command button is
  as wide as its words, and the "Type ..." sentence it replaces is left out.
  The model's name is said alone. The allocation card shows Now and After as
  the amount in the money face with its pace, and where and when muted under
  it, then one line on safe to spend (in the over colour when below zero),
  without saying the change twice.

### 2026-11-15 and 16: the Planner, the bell, the Bin, receipts, and cards spoken about

- **Planner** (`planner.ts`, `monthPlan.ts`, `Planner.tsx`, `AddTransaction.tsx`;
  `docs/16-PLANNER.md` rule 16). A set-aside plan paid today is no longer
  taken out of today's safe to spend a second time (`plansCoveredToday`), and
  a bill plan is held once, not as a bill and a plan both. A plan can close
  for less ("It cost less: mark it paid"), unlinking a payment asks first, and
  linking one from the Add form offers "That is all it cost" when the payment
  is a little short.
- **Bell** (`bellTarget.ts`, `Notifications.tsx`, `App.tsx`). Opening a
  finding outlines the part of the screen it is about and says "From the
  bell" there; a finding can be hidden until it changes, so the list stops
  repeating itself.
- **Bin** (`Bin.tsx`). Restore asks first, saying what comes back and what it
  moves, then offers Undo for a moment after.
- **Receipts** (`proposal.ts`, `ocrText.ts`, `duplicates.ts`). A row a credit
  line prints with a minus ("- ₱0.40") is read by its size: every such debt
  row had been refused as having no amount, the same notice once per row.
  Notices with one reason are said once, with how many. A bold 7 the device
  reads as a slash after a currency mark is a 7. A card whose figure is
  another card's with the peso sign taken for a leading digit is left out,
  and said, when the picture's own reading shows the shorter figure and not
  the longer (`withoutSignEchoes`). A picture's figure one digit off a row
  already saved, same day, same accounts, same thing, says which row on the
  card (`oneFigureApart`), as a half-hidden figure is misread.
- **Cards spoken about** (`cardAgain.ts`, wired early in `sendNow`). "There's
  no 650 there" discards the open card with that figure (a bare "no" before a
  figure is no longer read as a record number, `reviewAsk.ts`). "Re add the
  food" and "The 650 earlier" bring back the discarded card as it was. Right
  after an entry is added, "that's ..." with no figure is an Edit card for
  that entry's description, or its kind when the words name one. Checked on
  the emulator with the 15 November backup.
- **The rest of the 15 November backup's notes.** A discarded card's own
  line pasted back ("This one" and "Discarded, not added: ...") brings that
  card back (`pastedDiscarded`). A card's notes follow what it says now
  (`cardNotes.ts`): "Still needs ... the wallet it went to" and "say what it
  was for" go once it is sent out of the accounts, and a spending kind's
  "Booked as" goes from a transfer. The Add form keeps the wallet the money
  left (Spending and Transfer) or landed in (Revenue and Transfer) when the
  type changes. "its an emergency" after an entry stays on that entry
  (`REMARK_ON_IT`, `readEntry.ts`). A command an answer suggests keeps its
  figure ("change the gym allocation to" a figure), and typed without it
  takes it (`completedCommand`). A request for help with where the money
  goes is never "What should change on Gas?". "Fix the description of the
  entry" with no card open asks what the entry just added should say and
  makes an Edit card. An answer's working ("See the figures behind this
  answer") is kept with it in the chat record, inside the `chart` field as
  `{"working": ...}`, so it needs no change to the database rules and comes
  back on a refresh (`chat.ts`).
- **Bell and Planner on a phone.** The bell's list runs from under the top
  bar to just above the bottom bar, on the app's own scrim, with Close; each
  finding's "Open ..." and Hide share one line under its words. A late plan
  with a small rest (`smallRest`, the Add form's threshold) says "If it cost
  less, mark it paid", and its sheet opens on that button.
- **Goals** (`goalClose.ts`, Settings, `docs/05` G8 to G10). "Close the
  goal", done or given up, asks where the money goes: its parent, a wallet,
  cash or other savings, and says what that does to safe to spend. "Add
  interest" records interest from the balance the bank shows while the goal
  runs. Goal money spent on something else says what the goal is left
  holding. `goalScenarios.test.ts` walks the owner's questions.
- **Budget PDF** (`statementPdf.ts`). A summary line (budgeted, spent, left or
  over, months over), each month's row carrying its totals, a Used column,
  a month never split across pages, and no second "Budget" heading on a
  page already titled Budget.
- **Credit line due dates, any lender** (`debt.ts` `dueAfterBill`,
  `debtWords.ts`, Settings, Debt screen Details, `debtDetailAsk.ts`). A
  bill can be due a number of days after it closes (`dueAfterDays`), as
  well as on a day of the month. Maya Credit's terms are "billing end date
  6th, due 15 days after"; set to the 6th for both, the next payment showed
  a month late. Every due date (`debtDue`, `dueIfBorrowedOn`) goes through
  one helper. The chat sets it: "Maya Credit is due 15 days after the bill
  closes". The owner still has to pick it in Settings, Credit.
- **Saved twice** (`integrity.ts`, `saved-twice`). Two entries the app saved
  itself, identical in day, kind, amount, fee and accounts, within two
  minutes of each other, are listed in Needs review, never binned. The
  owner's backups have three such pairs of bank interest.
- **Known: a rename interrupted within a second** (`race.cjs` step 2) is not
  applied at all: the old name stays and every balance is whole. All or
  nothing, never half renamed; it has failed the same way in every run.
- **Open: an AI memory.** The model reads the last 10 messages and
  everything saved (plans, allocations, budgets, goals, entries); what was
  only said in the chat further back is not read. The owner asked for a way
  for it to remember. Proposed, not built: "Remember this?" as a card when a
  lasting fact is said, kept as notes in Settings, AI, that can be edited or
  removed, and sent with every question. Waiting on the owner.

### 2026-11-17: a credit line's month, checked against the lender's statement

The owner: "Everything credit or loan in the span of example November it
will be paid in billing date ... i credit 1000 today then paid then credited
again then paid agin ... not just in maya", then sent Maya's statement
(coverage 7 October to 6 November, statement 7 November, payment due 21
November, the borrowing, its service fee and stamp tax on the day borrowed,
the repayment, total due PHP 0.00) and the Maya app (used, available,
outstanding with fees, latest bill PHP 0.00 due 21 November).

- **The bill math already matched.** Replayed day by day on the 16 November
  backup with Maya's own terms, the app gives Maya's figures to the centavo:
  the bill that closed 6 November holds PHP 0.00, what is owed now is due
  21 December, and the limit used and available are Maya's. The owner
  records each fee as a charge on the day borrowed, which is how Maya adds
  it.
- **What did not match was two settings, not the math.** Maya Credit is
  saved as due "the 6th" (Maya says 15 days after the bill closes), and its
  limit counts fees (Maya counts only what was borrowed). Both are in
  section 6 for the owner.
- **Due the day the bill closes** (`debt.ts` `dueAfterBill`). A due day on
  the closing day was read as a month after it: a borrowing on 16 November
  showed due 6 January, 50 days on, when Maya wants it on 21 December. It
  now reads as the owner says it, due on the billing date (6 December),
  which can only be early, never late. A line with a closing day and no due
  date set reads the same way; before, its bill was due on the closing day
  until it closed and a month later after.
- **An unpaid bill stays first.** With a long time to pay (45 days after the
  bill closes), a bill not yet due was folded into the next one when that
  closed, and its date moved a month on. The oldest unpaid bill, up to three
  back, is now the next payment whether or not its day has come.
- `billingCycle.test.ts` walks a statement month for any lender: borrow, fee,
  pay, borrow twice, pay, borrow again; a bill paid to zero; a part payment
  after it closes; a new borrowing on the next bill; late; due on the
  closing day, on a day of the month, and 45 days after. Invented figures.

- **Four chat readings found wrong by two robots.** The what-if battery
  (`hunt16.cjs`, 44 cases) flagged 10: two real, the rest the robot's own
  patterns, the AI blocked on purpose for speed, or a card the app rightly
  asks to confirm. The chat-changes robot found the other two:
  - "put it back" right after "delete it" said nothing in the Bin matched.
    Only "put back" with nothing between was read (`recall.ts`), and the
    model's whole sentence as its target was searched for. Now "put it
    back", "bring that back" and the like restore the entry the chat just
    binned; "put 500 back in maya" is still an entry. `recall.test.ts`.
  - "add a gym allocation of 50 each tuesday and thursday" added 50 to the
    Gym line's month and asked how ₱890.00 splits. "of 50" was read as "by
    50"; now only "by", "add 50" and "a raise of 50" move the amount, and the
    line becomes 50 a session on those days (`allocationChange.ts`).
  - "the food allocation" asked "School Lunch or Food?" when one line is
    called Food and School Lunch only counts Food entries that say so. The
    line called by its kind is picked; School Lunch is still found by name.
  - "My mom sent 14800 to my gcash to give to my aunt" asked which wallet it
    came out of. Someone else sending money to give to a third person is
    now money held for them, received into the wallet named
    (`debtSentence.ts` `ASKED_TO_PASS`); "I sent 500 to my mom to give to my
    aunt" is still the owner's own money going out. `heldToGive.test.ts`.

### 2026-11-17: the owner's "//" notes replayed, and a sum the check passed

All 212 notes were replayed on the device alone (the AI blocked, as on a day
it is down): what was typed just before each note, and what the app says
now. 142 answered on the device, 44 need the model, 25 had no message or a
picture. What still came back wrong, fixed:

- **Borrowing, said the owner's way** (`debtSentence.ts`, `readEntry.ts`).
  "i credit 1000 today", "credited 2000 on maya credit", "I acquire a debt
  at maya credit 5000 to be paid soon" (was a payment: "to be paid" read as
  paying), "I recieved 2000 from maya credit" and "the credit is from maya
  credit" (both left what it does to pick) are borrowing. Paying still to
  come is not paying. Cashback or a salary "credited" is still income.
  `creditSaid.test.ts`; `creditLine.test.ts` now expects the received one
  as borrowing.
- **A line renamed in Settings** keeps the id it was made with; a card for
  it by name pointed at no line. `fillDebt` matches it (`debtFill.ts`).
- **"how much did I spend today and on what?"** said no entry says "what".
  It lists the day (`spendAsk.ts`).
- **"which 2 items should I cut first and how much would I save?"** was
  "about 1 month to save ₱2.00". A cut is not a target and a count is not a
  figure (`goalAsk.ts`).
- **Three bill amounts typed as a list** ("999, 199, 239") became one
  nine-digit amount on a card. A comma with a space after it, or digits
  with a space between, is a list (`money.ts` `parseAmount`).
- **"so can we make my emergency fund higher?"** was an edit of a saved
  entry; **"let me know if we can higher up the budget"** (17 November) was
  a budget card. "can we ...?" and "let me know if" ask (`budgetAsk.ts`
  `asksRatherThanTells`, `incomeBudget.ts` `readIncomePlan`).
- **A borrowing supposed in a long message** took its figure and day from
  the gym question before it. They come from the sentence that names the
  line (`creditWhatIf.ts`).
- **A sum the model says it did is worked out** (`sumCheck.ts`, `useAi.ts`).
  The owner's screenshot: safe to spend "added to" what was already spent
  "makes" the most the budget can be, checked "all 8 figures match your
  records", and asked to recalculate it said the same. The two do not make
  that total; it also holds the money kept for allocations. A wrong sum is
  said under the answer, and the model is asked once to redo it, the second
  answer kept only if its sums add up.
- `notesReplay16.test.ts` holds the rest.

### 2026-11-17, later: the bell, the Budget screen, and a statement of last month

- **The bell acts like a phone's notifications** (`Notifications.tsx`,
  `bellTarget.ts` `mustStay`, `newFirst`). The owner: "make it act like
  notification like it can be clear or removed but if its important it
  canot". As phones do (an ongoing notification is taken away by the app
  that posted it, not swiped): **Clear** on each, **Clear all** with
  **Undo**, a cleared one back only if its figures change ("N cleared",
  Bring back). A wallet below zero, a bill past due or due today, a late
  debt payment and a plan past its date say "Stays until dealt with" and
  cannot be cleared. New ones are listed first with a dot; the detail is
  two lines; "Open Budget" and the like under each.
- **"The bell says 1 but there is nothing".** A saving notice counted on
  the badge, and "Offline, 1 change waiting" comes and goes with the
  connection. Only a failed save counts and is listed now; waiting and slow
  saves stay in the corner notice.
- **No note over the screen a notification opens** (`App.tsx`). "From the
  bell: ..." repeated the notification over the screen and covered what it
  pointed at ("it shows the notification as distraction"). The part it is
  about is outlined for four seconds, then left as it was; a month-wide
  budget finding outlines the month's own card (`data-bell`).
- **Budget screen, less to read** (`Budget.tsx`, `Allocations.tsx`,
  `PlannedInMonth.tsx`). "Budget and your money" is a sum that adds up:
  spent, held for allocations, plans, safe to spend, then the most the
  budget can be under a 2px rule; one status line; what came in as rows;
  where it came from behind one tap, every source listed. Suggested figures
  are an even grid of tiles. The paragraphs on what spending covers, a
  budget set below what is spent, plans with no month and limits are one
  line each or gone. An allocation's week is one line ("This week, Nov 15
  to Nov 21: ... left of ...").
- **A short list under a total says what the rest come to** (`someOf`):
  three names under a total of more read as the whole of it.
- **"Generate a statement of spending last month only"** came back as
  made-up figures: "generate" with "spending" read as a request to invent.
  A statement, report, export or "my" is the owner's own records. **"Pdf"**
  after it made January to today; it now takes the statement just asked for
  (October's spending).
- **"Can you check if that number is accurate"** after a budget card asked
  which account to check. It works the card's figure out: spent, held for
  allocations, plans, safe to spend.
- **Checked with every robot after it** (17 November): sync, what-ifs,
  debt, edge-case text, every button on PC and phone, the chat changes and
  the new bell, on the 16 November backup. Two fixes came out of it:
  - **A pattern in the bell opened Insights, which does not list patterns**
    ("A long gap ended", "Money left quickly"). It opens the entries it is
    about in the Database (`alerts.ts` `patternQuery`): that kind, that
    wallet, or the day the money arrived.
  - **"gas yesterday 247 cash" asked how much it was.** A bare 247 was read
    as the 24/7 store and 711 as 7-Eleven. Only "24/7", "7-11" or the
    number after "at" or "sa" is the shop now (`readEntry.ts`, `verify.ts`).
  - **The same warning twice on a card** ("You named Emergency but this
    was read as Repairs") drew two rows with one React key; each warning
    is said once now (`AskPanel.tsx`).
  - Known, unchanged: a rename interrupted within a second is not applied
    at all (`race.cjs` step 2), never half applied.
  - Results: process 19 of 19 to the centavo, sync 11 of 11, debt 4 of 4,
    edge cases 0 failed, every button on PC (257 presses) and phone (269)
    with no error, the bell 24 of 26 (the two were the Insights outline,
    fixed above), chat changes with every button found. The chat battery's
    other flags were the robot's own: a card it did not expect where the
    app rightly asks to confirm, and the AI blocked on purpose.

### 2026-11-18: a card's question that did nothing, a lost fee, and a credit screen with no card

From the owner's 18 November backup and four pictures: "the one question
about card that is so un responsive like it didn't do anything its un
clickable".

- **A tapped answer did nothing for ten seconds or more.** Every reply to a
  card's question, a tapped choice too, went to the model to be read again,
  with nothing changing on screen. A choice the panel offered is now applied
  on the device at once (`AskPanel.tsx` `answerAsked`, `answerCard`); only a
  typed reply the device cannot place goes to the model. Checked on the
  emulator on a phone: the tap changes the card straight away.
- **The answer lost the fee.** "Maya" to "Where did it come from?" came back
  with no fee, and the ATM withdrawal was saved without it. `keepTheMoney`
  keeps the card's fee unless the answer is about the fee.
- **A withdrawal's source is filled in from history** (`infer.ts`): money
  into Cash with a fee, no source named, takes the account at least 80% of
  the last withdrawals with a fee came from (3 or more), marked unsure with
  "Change it if this one was not". The question is then not needed.
- **"at an ATM" no longer splits one withdrawal into two cards**, nor does a
  lone "and 10 fee" (`readEntry.ts` `splitOnAnd`).
- **The kind you named is the kind it is booked as** (`verify.ts`
  `followNamedKind`). "106 in food" came back from the model as Online Buy
  with a warning under it; the warning was right and the card stayed wrong.
  When the clause is one entry and names exactly one of the owner's kinds,
  the card takes it and says "Booked as Food, which you named."
- **A picture that gives nothing is named** (`aiClient.ts` `emptyOf`,
  `emptyPictures`). The credit screen sent with two receipts left no trace.
  The chat now says "Nothing came off IMG.jpg. Say "read the other one" to
  try it again, or type what it shows."
- **A credit line's confirm screen is read on the device**
  (`domain/creditConfirm.ts`). The amount, each fee (service fee,
  documentary stamp tax) and the total credit amount are read, and only
  when amount plus fees equals the total to the centavo; labels beside,
  under, or in a separate column all work, and a rate like "(5.00%)" is never
  a fee. Then, first that applies: a borrowing card for that amount gets the
  fees; a borrowing saved in the last week without fees gets a fee card
  naming its record; money in read as income becomes the borrowing; or a new
  borrowing card is made. Read correctly off the owner's real screenshot on
  the emulator. The prompt has the same rule for the model
  (`functions/api/ai.ts`).
- **Debt cards say why** (`DebtChoice.notes`): the reading's notes ("#0090
  was saved without these fees") were dropped from debt cards. They show on
  the card and survive a refresh.
- **Corrected finding:** the 18 November Maya Credit borrowing was saved
  with its fees. Nothing to do there.
- **The "//" notes read again.** None is newer than 15 November, so the 16
  November pass covered them all; its answers were read again against the
  code. One had gone wrong since the owner marked it good: "I earned 12000
  from framelink on the 2nd, half went to maya and half to gcash, then I
  moved 2000 into reserved fund" was answered as Gcash really holding the
  whole figure. "Earned" alone set off the interest-from-a-balance reader;
  it now needs a balance told and no money moving, or interest, tubo or a
  gain said (`interestAsk.ts`). "Half to A and half to B" is two entries of
  half each, exact to the centavo (`readEntry.ts` `inHalves`). The 44 notes
  that need the model still cannot be replayed here, where the model is not
  reachable.

### 2026-11-18, later: edits that stuck, and the Add form's suggestions

The owner: "i have food 50 then it showed me wrong entry then i go edit and
change food to other expense etc like the ai wouldn't change like it stick",
and "the autofill in entry is always innacurate fix it make it ai powered".
Reproduced on the emulator on a phone; three causes, all fixed.

- **Edit first, on a phone, never reached the card** (`AskPanel.tsx`,
  `inFormCardId`). The AI screen is built afresh each time it opens and its
  cards load a moment later; the step that puts the form's edits on the card
  ran once, before the card was there. The card kept Food, said "Following
  the form beside this", and Add to ledger on it saved Food. It runs again
  when the card arrives: the robot changed Food to Random necessities in the
  form, the card showed it, and Add saved it.
- **A correction landed on a folded copy** (`twinsOf`, `carryTo`). Two cards
  for one entry (the same message twice, or the device's reading and the
  model's) fold the later one as "Same as card 1". Copies match on day,
  amount, type and kind **or description**, so after "make it random
  necessities" the edited card, moved to the bottom, became the copy of the
  unchanged Food card and was folded under it. The change now goes to every
  copy, and the edited card comes first.
- **The named-kind rule never undoes a taught correction**: when a lesson
  set the kind for these words, `followNamedKind` stands down.
- **The Add form's suggestions** (`domain/formSuggest.ts`). They were the
  commonest value over the last 200 rows, whatever was typed: Food and Cash
  for everything. Now the chat's reading (`inferFromHistory`: the words, the
  item names in them, plans, the note on each kind, the shop's wallet) plus
  the amount (a bill or subscription by its price, unless the words say
  otherwise), the kind's own recent wallet (entries of about this amount
  first), and never a wallet that cannot cover the amount. Each offer says
  why under the field. A description history does not recognise goes to the
  model (`classifyItem`, once per description, with AI suggestions on), as
  an offer, never filled in. Scored on the owner's last 486 entries with
  only earlier history (scratchpad, never committed): the kind offered from
  the description was right 87% of the time (was 33%), the wallet 77%
  (was 50%), and from the amount alone it offers only when clear (28% of
  entries, 80% right) instead of always (33% right).
- Found on the way: the emulator's `firebase-debug.log` had grown to 26 GB
  and filled the disk, which made 135 test files fail to load. Emptied; it is
  git-ignored. Check its size if a test run suddenly fails wholesale.

### 2026-11-18, evening: a budget conversation that never made its card

Two owner screenshots: "Work out my budget based on the new balance" got
December; "November" got a recommendation of the most the money covered,
split as spending plus a made-up "bills" line; "Update it add it" was told the
budget "already fits" although spending was past it; "Are you sure?" was
told it could only rise by a few pesos; a "Lower my budget to my money" button
sat under a raise; "So add that proposed budget" printed a raw "set November
spending to ..." line under "Pressing the card below" and no card. Replayed
on the emulator with a stand-in model giving the same answers; every step
now ends in the right card.

- **The budget already set was read as the proposal** (`budgetAsk.ts`,
  `STANDING`): "Your spending budget of (the figure set) already fits" made
  "add that proposed budget" point at the current budget.
- **"Update it add it", "update it", "ok update it" are a yes**
  (`confirmsProposal`).
- **An answer that names its figure is applied as proposed**
  (`answerProposes`), not read as "fit" from a quoted "lower my budget".
- **Held to the money** (`incomeBudget.ts` `holdToMoney`). A proposal for
  the running month at the most the money covers is spending at that figure
  with the bills budget as set; one above it is brought down; one below is
  left. The usual-month median is never put on a card for a month already
  past it.
- **The model's "set ... spending to ..." line becomes the card**
  (`answerCommands.ts` `budgetLineIn`), taken out of the answer. The prompt
  (`functions/api/ai.ts`) now asks for that line and says "my budget" with no
  month is the running month.
- **What the model is told** (`incomeBudgetWords`, `aiChatContext.ts`):
  spending already past the budget, the room from the money held (not only
  income since the budget was set, the source of "only a few pesos"), bills as
  their own budget, and `mostWords` naming every part with its figure. "Spent
  plus safe to spend" left out the money held for allocations, and the
  model called the gap bills.
- **No "lower" button under a raise** (`suggestedCommands`).
- **The device's own reply**: spent past the budget is said as such, with
  how far the money lets it rise, never "already fits".
- **A budget "based on the new balance"** is this month's, not next month's.

### 2026-11-24: the 24 November backup, replayed as scenarios and what-ifs

The owner's conversation of 18 to 24 November, replayed on the emulator.
The router was a stand-in that makes the real router's mistakes. The model
was a stand-in that only says it answered, so the robot shows where each
message went. Then twenty what-if variations of the same flows, and the
older regression robots. The scripts are `scen24.cjs` and `scen24b.cjs`, in
the session's robot folder (not in the repository). Tests use invented
figures (`backup24.test.ts`).

- **Questions stay questions.** "Can you help me change?" and "That's wrong
  can you see it" were taken as an edit or an investigation
  (`asksRatherThanTells`, `challengesAnswer`).
- **Debt taken out of a figure is a sum.** These were answered wrongly:
  - "Like remove debt in the equation only real revenue" opened an empty
    Debt card.
  - "That's not the real revenue, thats a revenue with debt" also opened an
    empty Debt card.
  - "If you removed debt how much it total?" listed the bin.

  Now guarded in three places: `talksArithmetic` (recall.ts), `DEBT_OUT`
  (deletedAsk.ts) and `aboutAFigure` on the typed debt gate.
- **Income apart from borrowing.**
  - The AI context has a "Money in" section: income never counting
    borrowing, what was borrowed, and both together.
  - "I mean my total income +debt" draws no income chart, since that chart
    leaves borrowing out (`incomeWithDebt`).
  - "Total income including borrowed" no longer narrows the chart on screen
    to entries that mention "borrowed".
- **One source in a month.**
  - "How much bank interest i earn this month?" is that source's figure,
    not the month's income chart.
  - "This month last month" gives both months.
- **A budget from income is the income plan's card, not advice.** Asks
  this covers:
  - "Work out my budget with my new revenue"
  - "adjust my budget based on income this month and not debt"
  - "Re work my budget based on the money that I recieved"
  - "redo my budget using what I earned"

  Each was answered with a usual-month median, or by the model alone.
- **Interest what-ifs** ("if I have a million in Maya Bank"). Worked out
  from what the account was credited against the balance it held each day
  (`interestIf.ts`). The model had made a rate from one credit.
- **Buying with a credit line.**
  - "I paid (a figure) for food using maya credit" is a borrowing card plus
    a spending card out of the wallet the borrowing lands in.
  - Two older tests said such a sentence reads as no debt at all. They now
    pin this rule, and still pin that it is never a payment off the line.
  - A picture read as a borrowing and a spend of the same amount is paired
    the same way (`creditPurchase.ts`).
- **Rule B7, money set aside for bills and subscriptions (borrowed.ts).**
  - Changed at the owner's instruction of 20 November.
  - A bill paid in a month the wallet held its own money for is no longer
    said to be paid with borrowed money.
  - Borrowed money in hand and own money are unchanged.
- **Cards on screen.**
  - "Yesterday" dates the open card.
  - "Retry the entry" reads the picture again.
  - A question never edits a card: "how much do I owe maya credit" had moved
    an open Food card to Maya, on the wallet name inside the credit line's
    name.
  - "Change it to transport" is Travel, by the owner's own notes.
  - A kind they do not have is said back, and the card keeps its own.
- **"Show me the flow where my money went"** is spending by kind, not each
  account's balance (quickAsk.ts).

Robot results:

| Robot | Result |
|---|---|
| Scenarios and what-ifs (`scen24`, `scen24b`) | Each message ends where it should |
| Card edits (`edits1` to `edits4`) | Pass |
| Budget conversation (`budget18`) | Unchanged |
| Money operations (`process`) | 19 of 19, to the centavo |
| Debt (`debt16`) | Pass |
| Two devices (`sync16`) | Pass |
| What-ifs (`whatif`) | Pass |
| Chat battery | 41 of 41 |

The process robot's plan step was dated 20 November, which is now in the
past, so it was run dated 28 November.

### 2026-11-29: catching up from screenshots, and the 29 November backup

The owner sent six Maya screenshots: the wallet's history, the credit line's
history, the savings history, and each one's balance. They asked for the app
to see what is already recorded and add only what is missing, savings
included.

The catch-up was replayed on the emulator with their own 29 November data.
A stand-in model gave back each picture's rows exactly as the reading rules
in `functions/api/ai.ts` say to read them. Before the fixes it got most rows
wrong.

**Catch-up** (`checkPicture.ts`, `proposal.ts`, `aiClient.ts`, `AskPanel.tsx`):

- **Ten pictures a message, five to a request.** The sixth screenshot was
  refused at five. Requests that send every picture together are cut to
  five, and to the weight one request takes (`extractOnce`).
- **Chosen by words or size.** Saying "catch up", "behind", "back track" or
  "only what is missing" (`asksCatchUp`), or sending six rows or more, gives
  the already, missing and differs answer. Only the missing rows are offered
  as cards.
- **Best match first, one ledger row per picture row.** In reading order,
  "Received money from Maya Credit" took the owner's own GCash transfer of
  the same amount, a minute apart. The transfer was then called new and the
  missing borrowing called recorded.
- **Each row keeps the time printed beside it** (`Proposal.time`). Two rows
  of one list at different minutes are never one movement.
- **One movement on two lists is booked once.**
  - A borrowing on both the credit line's list and the wallet's
    (`pairBorrowings`, now across answers, keeping the one with the fees).
  - A transfer on both of its accounts' lists (`sameTransferTwice`).
  - Fees in another part of the list than their borrowing are folded after
    the parts are joined.
- **Dates come from each picture's own headings.** Every picture's reading
  used to be pooled, so the wallet list's dates were put on the credit
  list's rows of the same amount. With as many cards as rows of an amount,
  they are dated in reading order. With fewer (a list read in parts), a card
  read on one of that amount's own days keeps it.
- **Rows the ledger has but the screenshots do not show**, for every account
  with a list. A borrowing's fees count with it, and daily savings interest
  is left out. A copy of a row the pictures do show is named as one.
- **Balances checked once the cards are added.** Maya, the savings account
  and what Maya Credit is owed ("Outstanding balance", read as `owed`). When
  one differs, up to three of the unshown rows that add up to exactly the
  difference are named. Reported, never changed.
- **Shorter answer.** A long list's rows that match as they are become one
  line of record numbers. A one-day posting difference is shown but not
  counted as an entry to edit.
- **A savings screen's daily interest** was already one entry by the balance
  (`foldInterestWith`); nothing changed there.

On the owner's data the answer is:

- 17 rows already recorded, 5 missing, offered as cards.
- #4064 is a copy of #4073, and #4074 is an extra charge. Each balance gap is
  exactly those rows.

With the 5 added and those 2 binned, Maya, Maya Savings and Maya Credit
match Maya's own screens to the centavo, end to end on the emulator.

**Other problems the catch-up surfaced, fixed:**

- **Record numbers were reused.** Two cards added in quick succession were
  both saved as one number when the database's answer to the first arrived
  late. `useProposalSink` now never hands out a number twice.
- **A borrowing binned from the chat left its fees live.** The rows were
  binned one at a time, each waiting for the server, so leaving in between
  left a half-binned record. `binMany` and `restoreMany` are one write that
  lands whole or not at all. "delete #N" lists a borrowing and its fees as
  one entry.
- **The duplicate debt card is now skipped first.** A debt card identical to
  a saved row leads with Skip it; Add anyway is secondary. The 26 November
  re-read of the 21 November purchase went in as a copy under an Add button
  with only a warning line. A debt card is compared within a day only.
- **Clear this view stays cleared.** A conversation that finished loading
  after it was cleared came back.
- **A transfer's fee read the right way round.** "1000 fee 10" read as
  ₱10.00 with a ₱1,000.00 fee on the device; the smaller figure is the fee.
- **Transfers said whole are read at once**, with no model call. Both of the
  owner's accounts are named, and the fee is either said or does not apply
  (out of savings). Twenty to thirty-five seconds became instant, including
  with another card still open.
- **The same message sent twice** while the first is being read is held
  back. It made two sets of cards.
- **Money moved is never a chart follow-up.** "I transfer ... 2000" under a
  chart drew that chart for the year 2000.
- **"All revenue and also debt"** draws income by month beside what is owed;
  it drew only the debt (the owner's "//" note).
- **The bar's Add above several cards, the owner's 30 November report
  ("clicked add above it wouldn't register").**
  - Debt cards were never in the bar, so a Maya Credit card beside entries
    was not added and the bar could vanish.
  - The button was disabled while an answer was being worked out, so a tap
    did nothing.
  - Cards already in the ledger were left without a word.
  - Now debt cards are counted and added as their own Add does, the button
    is never held, and one line says what was added, by record number, and
    which cards were left and why.

Screens checked against sums worked out from the raw backup, desktop and
phone: Dashboard (each wallet, savings, owed, net worth, November spent and
came in), Debt, Insights, Budget, Statements, Planner, Bin, Activity,
Settings and the bell. All agree.

Robots:

| Robot | Result |
|---|---|
| Catch-up (`catch29.cjs`), clearing race, chat bins, Add all (`addall.cjs`) | As above |
| Scenarios (`scen24`, `scen24b`), budget (`budget18`), card edits (`edits1` to `edits4`) | Pass |
| Money operations (`process`, plan dated today) | 19 of 19, to the centavo |
| Debt (`debt16`), two devices (`sync16`) | Pass |
| Chat battery | 40 of 40 |
| What-ifs (`whatif`) | 14 of 14 |

The long-running dev server once ran out of resources and the auth
emulator crashed. Both were restarted, and the runs that hit them were
done again.

### 2026-12-02: cash got through a friend, a cash difference spread, and the 2 December backup

The owner asked how to enter money sent from Maya to a friend's GCash, with
a fee, that the friend then handed back in cash. Their screenshot showed the
live app reading it, with a lunch on a third line, as a transfer to nobody,
an income, and a transfer of the lunch. Their AI provider was also failing
("The AI model is not working"), so every fix below works on the device
path, and the model's reading rules were brought into line too.

**Cash got through a friend** (`payback.ts`, `readEntry.ts`, `intent.ts`,
`proposal.ts`, `AskPanel.tsx`, `functions/api/ai.ts`):

- The first fix read it as On behalf (money fronted for the friend and paid
  back). The owner corrected it the same day: they had no cash, so they
  sent the money to the friend and the friend handed the same amount over
  in cash. It is a withdrawal with a friend in place of the machine.
- So money sent to someone who handed the same amount straight back, in
  the same message, is now one Transfer (`cashedOut`): from the account it
  left, into the account it came back to, or Cash when it was handed over,
  status Withdrawn when into Cash, the fee on it. Only the fee is spending.
  When Cash was not said, the card says Cash is a guess. Only when the
  words say it came back, or the model's reading already holds both
  halves, and only for the same amount. Money fronted for someone who pays
  later stays On behalf. It works on the typed, model and offline
  line-by-line paths; the payback's own line is dropped there, as its
  money is in the transfer.
- The owner then said it in their own words ("I give (an amount) to my
  friend +(a fee) fee maya to gcash / He gave me (the amount) cash. This
  transaction like withdrawal"). Three more fixes came from that:
  - "maya to gcash" after "to my friend" left Maya: when money goes to
    someone else, an account right after "to" is theirs, never the source.
    Only there; a borrowing "into gcash" still names the owner's wallet.
  - With the model up, its one correct withdrawal was turned into Revenue
    by the device's reading of the whole message ("he gave me"). That
    check is skipped when the message holds a sent and handed back pair.
  - The card says Withdrawal, not Transfer, for cash taken out (status
    Withdrawn); still grey, as a transfer. The model's transfer into Cash
    described as cash out or withdrawal gets Withdrawn as the device's
    does. The description and the card's note say "withdrawal through a
    friend".
- "cash out", "cashed out", "cash-out" and "cashout" now read as a
  withdrawal into Cash, and "cash out" no longer names the Cash account as
  where the money came from.
- A machine gives whole hundreds, so a withdrawal's odd figure is split
  into cash and a machine fee. A transfer described as through a person is
  never split that way: a friend can hand over any amount.
- The account money left is the owner's own: "to my friend's gcash from
  maya" left Maya, not GCash (`sourceOf`).
- A line that starts with its own subject ("I have lunch ...") is its own
  entry; it borrowed the words of the line before.
- The Paid for them card said to add the fee "on its own", which would have
  counted it twice. It now says to put it in Fee on the same entry.

**A told balance, and the difference spread** (`investigateAsk.ts`,
`spendAsk.ts`, `differenceFollowUp.ts`, `AskPanel.tsx`):

- "My cash is (a figure) how much I spent" was answered with December's
  spending from Cash. A balance told for an account now goes to the
  difference finder.
- "add that as span spending to the last cash entry to before December"
  was taken as a budget change ("Nothing to change"). It now makes one
  covering Spending card for the difference: from the account's last entry
  on or before the last day, to the day before the month named ("before
  December" is 30 November). Said days ("from nov 20 to nov 30") are used
  as said; money that came in, or a stretch over 92 days, is said, not
  made. Messages about an entry, an account, spreading or a difference no
  longer re-plan an open budget card.
- "my maya balance is" a figure, straight after a Maya Bank balance, stays
  with Maya Bank unless the figure is under half as far from Maya. The 7
  October rule (the account talked about wins) still holds for a figure far
  from both.

**Catch-up** (`checkPicture.ts`): a borrowing on a screenshot matches only a
borrowing on the same line with the same effect within a day. The live
catch-up had matched the 26 November borrowing to one ten days earlier and
offered that one instead.

**Budget** (`incomeBudget.ts`, `AskPanel.tsx`):

- On the month's second day, a budget was checked against the money in
  hand only, before any allowance had come in, and was "more than your
  money covers". The ceiling now adds the income a usual month still brings
  (`incomeStillToCome`: the middle of the last six months, less what came
  in already).
  (Since replaced: one usual income for every screen, `usualIncome.ts`, 30
  December 2026.)
- "set it" after a recommendation made a second card identical to the one
  open above. It now points at that card. The same for a budget line card.
- "redo my budget using what I earned" on the 2nd had only the first
  allowance to go on and left nothing to spend. The answer now says what
  came in so far beside what a usual month brings, and how to plan from
  that. A budget based on an income said for the running month counts the
  part not in yet; it was held to the money in hand.

Robots, on the owner's 2 December data (AI down, as on their phone):

| Robot | Result |
|---|---|
| Cash out through a friend, three-line message, cash difference and spread, Maya balance, budget asks | As above |
| Scenarios (`scen24`, `scen24b`), card edits (`edits1`, `edits2`) | Pass |
| Debt (`debt16`) | 0 failed |
| Chat battery | 40 of 40 |
| What-ifs (`whatif`) | 14 of 14, read against a safe to spend of PHP 0.00 |
| Money operations (`process`) | Every wallet and net worth move to the centavo. The safe to spend checks assume money free to spend; on this data it is below zero and shows PHP 0.00, so those 10 steps cannot move it |

Tests: `backup02.test.ts`, invented figures.

### 2026-12-02, later: the AI when the app is put away, and a debt paid with its fees in Fee

**The AI** (`data/onScreen.ts`, `aiClient.ts`, `App.tsx`, `AskPanel.tsx`).
The owner: "the ai like if I close it or switch to another tab or
something it is failing even in phone". Three causes, three fixes:

- Every time limit was a plain timer. A phone stops a page it is not
  showing, and on return every timer that ran out meanwhile fires at once,
  so an answer on its way was called off as "took too long" the moment the
  owner came back. The chat's minute and each request's limit now count
  only time on screen (`onScreenTimeout`).
- A phone can drop a request while the page is out of sight. A request that
  failed while the page was away is sent again once it is back, up to three
  tries (`throughAway`). One that failed on screen is not, and Stop is never
  sent again.
- The phone's AI tab was drawn only while open, so leaving it for another
  screen threw the answer away. It is now kept, hidden, once opened, like
  the computer's floating chat. A question the app was closed on (the page
  thrown away) comes back with Try again, at once on the device that asked
  it and after two minutes elsewhere, since another device may still be
  answering it.

**A payment with the lender's fees typed as Fee** (`debt.ts`:
`lenderFeeAsFee`, `feeWasOwed`, `withFeeCounted`, `feesLeftOwed`,
`feeReadTwice`). Maya Credit owed what was borrowed plus the fees Maya added,
each saved as a charge. The owner paid all of it and saved it as a round
amount with the rest in Fee. A fee on a payment is the charge for sending it
(rule 5.6.2), so the rest stayed owed, the Planner's "Pay Maya Credit"
stayed part paid, and the fee counted as December spending a second time:
"look why theres owe but I allready paid etc fix this fix the debt". The
same mistake as 27 September (`feesAsInterest`), in the other box.

Nothing is changed for the owner. When the amount and the fee make up
exactly what was owed, and the fee is no more than the fees the lender
added:

- the Add form and the chat card say so under Fee and in the checks, with
  **Count it in the payment**, which fills the payment as what was borrowed
  plus the interest and fees, saved as one payment of the whole;
- the Debt screen reports a payment already saved that way, with Edit;
- the Planner's sheet for a debt plan says why it is part paid, with Edit.

Also:

- A debt card for the whole of what is owed now fills in its two parts
  itself (the owner: "fix this like proper filling like fees"), as Fill in
  did. The added line says the one payment saved.
- "paid (the line) (an amount) with (a figure) fee" was read on the device
  with the figure in both Interest and Fee, so it left the wallet twice. It is kept
  once: the lender's fees when they make up the balance or all the fees,
  otherwise the fee for sending it ("from gcash with 15 fee").
- The form's spending preview called a payment's fee "interest". It says
  "your transfer fee".
- The Planner's More button broke over two lines in a narrow footer.

Robots, on the owner's 2 December data:

| Robot | Result |
|---|---|
| `away` A: ask, go to Dashboard for 9 s, come back | Answer there |
| `away` B: page hidden, request dropped while hidden, back | Sent again, answered |
| `away` C: page reloaded before the answer | Try again offered, answered |
| `debtfee`: plan, payment saved the owner's way, Debt screen, Planner, Edit, Count it in the payment, Save | All 16 checks pass: the form, the Debt screen and the Planner each name it; after Count it in the payment the line owes nothing, the wallet is where the wrong save left it, and the plan is paid |
| Chat card, three sentences | As above |
| Again: chat battery, scenarios `scen24` and `scen24b`, card edits, `debt16` | 40 of 40; no errors; 0 failed |

Tests: `onScreen.test.ts`, `feeAsFee.test.ts`, invented figures.

**For the owner**: press Edit on the payment the Dashboard names, check it,
and press Save. Maya Credit then owes nothing and the plan is paid.

### 2026-12-02, later still: the finding where the figure is

The owner, after the push, on a computer: "i dont wsee it", then a
Dashboard screenshot and "nothing is change". The payment was found, but only
far down the Debt screen, a screen below the fold on a phone. Everywhere the
owner looks, the fee still showed as due: "Still to pay" with Record
payment, "Needs attention" and the bell with "(the fee) to pay", the Debt
screen's own reminder with "Already paid? Record it". Each asked for the
money again.

Nothing is changed for the owner still; the finding is now where the figure is.

- `feeFixesFor`, `dueIsFeeAsFee`, `feeFixWords` (`debt.ts`): the finding for
  a debt the owner owes, whether a payment due is only that fee, and the
  words, the same in every place.
- `financeAlerts` says it under the bell and in Needs attention (weight 92),
  with **Edit #N** (`actionLabel`), and leaves out the debt reminder when
  the fee is all that is due. A real fee for sending, with the same balance
  left, keeps its reminder (`feeAsFee.test.ts`).
- The Dashboard's Still to pay row says "Paid in #N, typed as its fee" with
  Edit #N instead of Record payment.
- The Debt screen says it first, under the figures, instead of inside the
  line's card.
- Edit #N, from any of these and the Planner's sheet, opens the payment with
  the fee already counted in the payment (`countFeeOnOpen`), and says so
  above the form: nothing is saved until Save, and Stop editing leaves it as
  it was. Opened from the Database, a row is as saved, with the offer.
- The assistant is told, so "why do I still owe" gets the same answer.

| Robot | Result |
|---|---|
| `debtfix2`: saved the owner's way, then the Dashboard, Edit, Stop editing, the phone's Debt screen and bell, Edit, Save | All 24 checks pass: the finding on the phone's first screen; no reminder asking for the fee; one Save clears the line with the wallet unchanged |
| `debtfee`, again | All 16 checks pass |
| Again, with the Planner fix: chat battery, scenarios `scen24` and `scen24b`, card edits, `debt16` | 40 of 40; no errors; 0 failed |

### 2026-12-02, the same day: a plan paid by an edit stayed open

The owner put the payment right by hand (amount up to the whole, fee
blank) and then asked "does fee included in real scenario or I just added
it wrong?". They had typed it wrong: the lender's interest and fees were
already in the balance, so the whole of it was the payment. Fee is only a
charge for sending the money that the lender never receives.

Then, with Planner screenshots: "error pay 0 instead of done". The plan to
pay the line, linked to that payment while it was still short, said "₱0.00
left", "Part paid" and "Pay the remaining ₱0.00", and that button opened
the pay dialog with the whole amount again. Paying it would have paid the
line twice.

The cause: a plan is marked paid when it is linked (`linkPayments`) and
reopened when its payments are edited down (`statusNow`), but nothing
marked it paid when a payment already linked to it was edited up.

- `coveredByEdit` (`planner.ts`): after an edit, an open plan whose
  payments now cover it is marked paid, exactly as linking it would have
  done (same `closedOn`, no `settled`). Activity says which entry did it:
  "Marked "…" paid: #N, as edited, now covers it."
- `paidInFull`: a plan left in that state (the owner's, edited before this
  fix) says "Paid ₱X, all of it: mark it paid", its pill reads "All paid",
  and its sheet offers **Mark it paid** in place of Pay the remaining. A
  link that opens a plan to pay it opens this one's sheet instead of the pay
  dialog. Still to pay already left it out, having nothing left.
- Edited back down, the plan opens again by itself, as before.

| Robot | Result |
|---|---|
| `planfix`: plan, payment the owner's way, link, Edit from the plan's sheet, Save; then opened again by hand to make the owner's state, Mark it paid | All 12 checks pass: the edit marks it paid and Activity says so; the stuck plan offers Mark it paid and no "Pay the remaining ₱0.00"; one record added in all |

Tests: `planEditedUp.test.ts`, invented figures.

**For the owner**: the plan is still open on the phone, since it was edited
before this. Open it in the Planner and press **Mark it paid**. Do not pay
it again.

### 2026-12-02, evening: the computer's two chats

The owner, with a screenshot of the Add screen's chat on a computer: "I
switch tab or change from a to b then this happen. fix this". The question
had "Not answered. Nothing was saved from it." and Try again under it.

A computer has two chats on the one conversation: the floating one, on
every screen but Add, and the Add screen's, beside the form. A screen change
throws one away and draws the other. The question carried on after its
chat was gone and its answer was saved, so it was never lost. But the chat
drawn next knew nothing of it:

- it had nothing on its way itself, so it called the question unanswered,
  with Try again, which would have asked it a second time;
- it never showed the answer when it came, since a message this page writes
  is not read back as another device's (`chatStore.watch`).

The fix (`AskPanel.tsx`, `pageChats`): each chat tells the page what it is
answering and each message it keeps (`keep`, through which every chat
message is now written). The other chats hear it:

- while another chat on the page is answering, the chat says "Still
  answering your last question. The answer shows here when it comes." with
  the same dots, and no Try again;
- a message kept by another chat on the page is shown at once, read from
  this device's copy, the same way another device's is;
- a load that finds the last question unanswered leaves it alone while a
  chat on the page is still answering it (`lostQuestion`). Past five
  minutes an answer still counted as on its way is taken as lost.

A page reloaded or closed mid-answer is unchanged: the answer cannot come
back to a page that is gone, so the question has Try again, as on 2
December earlier. The phone has one chat, kept once opened, so it was not
affected.

| Robot (`awaypc`, a computer, a stand-in answer after 8 s) | Before | Now |
|---|---|---|
| D: asked in the floating chat, Add opened while it answers | Add's chat: "Not answered" with Try again, the answer never shown | The answer |
| F: asked on Add, the Dashboard's floating chat opened | Not run | The answer |
| A: asked on Add, Dashboard, back to Add | The answer | The answer |
| T: asked on Add, another browser tab for 10 s, back | The answer | The answer |
| R: asked on Add, the page reloaded | Try again | Try again, unchanged |
| `away` A, B, C on a phone, again | Answered, sent again, Try again | The same |
| D with the answer taking 20 s, looked at after 3 s | | "Still answering your last question" with the dots, no Try again; the answer when it came |
| Chat battery, card edits (`edits1`), again | | 40 of 40; no errors |

### 2026-12-02, night: safe to spend has to last 30 days

The owner: "what happens if i have big money or enough money then its 2
weeks or 1 week or 3 days or 1 day before next month ... it just tell all
that money is usable. How about the next month like what if you still dont
have income". Asked how far ahead to look: "Just fix the logic".

Safe to spend ran to the month's end and no further. Three days before it,
everything in the wallets less what was still due that month was split over
three days, and on the 1st the new month's bills appeared at once and the
figure fell to nothing. The owner's own late October did this: the last two
days split what the wallets held over two days, while November's first weeks
had a phone load, the internet, a subscription, a card payment and a planned
tuition payment due, more than the wallets held.

**The rule now** (`monthPlan.ts`, `LASTS_DAYS = 30`, `lastsUntilFor`): the
money has to last 30 days from today, today included, or to the month's end
when that is later (`lastsUntil`). Whatever falls due inside those days is
held back (`dueAhead`, `SafeToSpend.ahead`, `reservedAhead`):

- the bills of each month the 30 days reach, unless already paid;
- a debt's payment whose next due date falls inside them;
- an open plan counted in safe to spend, not saving in a goal, due inside
  them, for what is left of it; a plan for a bill holds only what the bill
  does not;
- allocations of those months: an every-day pace holds each of its days up
  to the last one, any other pace its share by days, never less than the
  plans inside it.

Safe to spend is the wallets less all of that, and **today** and **per day
from tomorrow** split it over the 30 days, not the days left in the month.
Money still to come is never counted before it is in a wallet; it raises
the figure the day it comes in. While nothing comes in the 30 days move on a
day at a time, so spending each day's figure leaves the next a little lower
(about 3% a day). The Dashboard, Insights and the chat all say so.

From the 1st to the 2nd of a 31-day month nothing changes: the month's end
is already 30 days or more away. The budget is still measured against the
month alone (`untilMonthEnd`, the month's share of safe to spend), so "the
budget is the tighter of the two" compares like with like.

| Where | What it says now |
|---|---|
| Dashboard | A line "Due 1 to 27 December" under the bills when the month has fewer than 30 days left; the total reads "Safe to spend until December 27"; today's caption "split over the 30 days to December 27, including today"; in the month's last seven days "From 1 December ... if you keep to today's figure until then" |
| Dashboard notes | What falls due after the month, named; when the wallets cover this month's dues but not those: "nothing is safe to spend until money comes in" |
| Insights | A row for each due after the month, by name and date |
| Chat, on device | Safe to spend, how long the money lasts, what if, can I afford, charts of safe to spend, plan rates and the planner's what-ifs all count the dues after the month and say the 30 days |
| The model (`aiContext.ts`) | `lastsUntil`, `aheadDue` and each due, and: "Income is counted once it is in the wallets, never before; if money is expected, say what it would change, never count it." |

The container that held the first build of this was replaced before it was
pushed; on 8 December it was rebuilt from the session record onto the
current code, and checked again on the owner's 8 December backup (see
below).

Tests: `safeLasts30.test.ts` (15, invented figures: the window, next
month's bills and card payment held, the words, no fall on the 1st, yesterday across
the month's end, a bill already entered for next month not held again, plans, an allocation by days, the budget against
the month's share, a shortfall, income counted once in). Eleven test files
were brought to the rule, each change checked by hand. Yesterday's
unspent share now carries across the month's end too (`yesterdayOf`), since
the 31st and the 1st are one pool of money. What falls due after the month
is said as "Internet ₱1,200.00 on December 3", never in brackets of its
own, since it is said inside them.

### 2026-12-02, night: three quiet problems found in the owner's backup

The owner found the planner's fee problem only by adding a fee on purpose,
and asked for more like it. Three were found and fixed, each with a test on
invented figures.

- **One question asked twice.** Two card purchases of the same amount on
  one day were reported as "saved twice", and so were their fees, as a
  second finding: one question took two of the Dashboard's three places. A
  borrowing's fees and a payment's interest are parts of it (`partOf`, or an
  id ending in `-charge` or `-interest`) and now follow it; a charge saved
  on its own is still checked (`alerts.ts`, `repeatParts.test.ts`).
- **"Past its limit" when the lender said otherwise.** A line set to count
  fees against its limit read as past it, in red, for days after the lender
  had let the owner borrow: what was borrowed stayed within the limit and
  only the fees took it over. A lender that counts fees would have refused
  that borrowing, so it most likely counts only what was borrowed.
  `limitCountsHint` (`creditLimit.ts`) finds the latest such borrowing; the
  bell, the line's card on the Debt screen ("Check the limit"), the Debt
  summary, the chat and the model now say so, with where to change the
  setting. Never changed by itself: what counts is the owner's setting
  (`limitCountsHint.test.ts`).
- **Next month's dues counted twice in a plan's answer.** With the 30-day
  rule, safe to spend already holds next month's first days. The plan card
  and "how much do I need" carried it into next month, where that month's
  own bills come off again. What carries is now this month's money only
  (`free + reservedAhead`), and the plan card says "Safe to spend until
  December 27" when the figure reaches past the month.

### 2026-12-08: a tap asks first, and four chat problems from the owner's log

The owner, looking at the Budget screen: "add validation, like I
accidentally click it". Every button that changed money on one tap now asks
first, saying what changes and how to undo it:

- Allocations: **Copy November** (lists each line and the total), **Put
  back**, **Hold it again**. Remove and Done already asked.
- Budget: **Use November's budget** (it saved on one tap), and **Remove** on a
  limit. Lower it to, Save and Undo already asked.
- Planner, the button at the foot of a plan: **Mark it paid**, **Put it
  back**, **Plan it again** (it made the new plan before its form opened).

Found in the chat log of the 8 December backup:

1. **"Yes" after "1 entry found to edit" made a budget card.** Two causes. A
   bare yes went to the budget path because only entry and debt cards
   counted as waiting; and the model's "you are within your PHP X budget"
   was read as a proposal. Now a yes straight after a found list acts on it
   (one entry to edit opens in the form; a bin or restore is never done on a
   yes, the card's buttons are named), cards shown in answer to the last
   message count as waiting, and `proposalIn` skips the budget already set
   ("your PHP X budget", "your December spending budget of"), a gap ("PHP X
   higher than") and a balance ("PHP X safe to spend").
2. **"The card above is January discard that and give me December" found two
   January entries to bin.** `swappedMonthIn` reads it as the open budget
   card thrown away and the same figures offered for the other month named.
   A sentence about an entry ("delete that entry in December") is left to the
   finder.
3. **"Rework my budget based on the one that I recieved" advised January.**
   Money received, and reworking, adjusting or updating the budget, are the
   running month's.
4. **Maya Credit, two draws of the same amount on 21 November, "saved twice".** The
   data cannot settle it: the 2 December payment that cleared the line to
   zero was the app's own figure (the owner said "I paid my debt" with no
   amount), so it includes both whether or not one is a repeat. Only the
   owner's Maya statement can. The warning now says how to end it: "keep #N
   as it is" in the chat makes a Keep card (a note, `KEPT_NOTE`, nothing
   else), and a kept entry is no longer part of a pair (`savedTwice`).

Also noticed, not changed: Maya Credit's settings say due day 6 and the limit
counts fees, while Maya's own terms put the due date 15 days after the
statement. Worth the owner checking against the Maya app.

Not run in this session: the browser robots. Checked with `tsc -b`, the full
`vitest` run (only the fixture-missing files and the known pickableYears test
fail, as before) and `vite build`.

Second pass, same day ("can you think of more?"):

- **"Can you show me here" after an answer about entries** now shows them,
  on a list to open, edit or bin (`shownHere.ts`). Read from the answer:
  its record numbers, or a day it names with an amount in the same sentence.
  The owner's notes "hard to find entries" (30 November) and "ai can show
  everything I want" (4 December) were the same complaint.
- **A plan due this month read short because of next month's first bills.**
  The Planner's cover line and the bell's plan check used safe to spend's
  `free`, which since the 30-day rule also holds back next month's first
  days. They now use this month's money before plans (`reservedAhead` added
  back). Safe to spend itself is unchanged.
- Checked, not a bug: the Budget screen's "Came in" and "Came in since Dec 1"
  differ by savings interest, which goes into savings and is listed apart;
  the two "usual income" figures differ the same way (all income against
  what reaches the spending wallets).
  (Since replaced: one usual income for every screen, `usualIncome.ts`, 30
  December 2026.)

Third pass, same day ("all buttons, all exports, all imports, in the long run"):

- **A backup could use up the day's free reads.** A backup reads every log
  message, one read each, and the logs grow every month. It now counts them
  first (`logRecordCount` in `readAll.ts`, a few reads), and when the backup
  would take today past 80% of the 50,000 free reads (`backupCost.ts`) it
  asks first, saying how many reads it costs and when they reset. "Not now"
  makes no backup and says why.
- **A CSV cell starting with `=`, `+`, `-` or `@` ran as a formula** when the
  file was opened in Excel or Sheets. A typed item or note like that is now
  written with a leading `'` (`csvCell.ts`, shared by the ledger, statement
  and plan exports). Plain numbers, negatives included, are left alone.
  Money in CSV is now written from centavos with integer maths
  (`csvPesos`); the statement export used `toFixed` before.
- **More one-tap changes now ask first:** Settings, a wallet or category's
  Stop, Start again and Keep it only here, and a debt's Archive and Reopen;
  the Bin's Put back on a plan and on money set aside.
- Checked, not a bug: every day from 1 November to 28 February for safe to
  spend, next month's start, the bell, notes and the AI briefing (no blank,
  `NaN`, negative or doubled figure, no dash); 1 January opens with
  31 December's balances; a backup restored over itself, merged into itself,
  and exported again matches to the checksum; a damaged, foreign or newer
  backup is refused; the CSV of a backup adds up to the ledger; five years
  of entries keep every check under a third of a second.
- **For the owner to decide, not changed:** on 1 January, December's unpaid
  bills drop out of safe to spend's holdback, because it only holds back
  this month's bills and the next 30 days. The bell still says they are past
  due. Paying one late then lowers safe to spend at once. Holding back
  every past-due unpaid bill would change the documented 30-day rule.
- Not checked here: the PDF exports and the screens in a real browser.

Fourth pass, same day: **what the wallets can do before plans.** The owner
plans ahead of money still to come, and a grocery plan took safe
to spend to zero with no way to see the money without it. Safe to spend now
carries `beforePlans` (no plan or allocation held back), shown beside it on
the Dashboard, Insights, the chat's safe to spend answer and the AI
briefing. Safe to spend itself is unchanged. docs/16-PLANNER.md, "Before
plans", has the rule; `beforePlans.test.ts` pins it.

Then, the same day, "make the ui cleaner also fix the logic": the two day
figures sit side by side on the Dashboard with one caption; "₱0.00 split
over the 30 days" and "Per day from tomorrow ₱0.00" are gone when nothing is
safe; the figure is left out when the bills alone take everything. The
warning no longer lumps bills and plans: when only the plans are short it
says the bills are covered, with the shortfall in date order, the same
figure the Planner shows (`shortOnlyBy`, `plansShortWords`). The what-if
table is in docs/16-PLANNER.md. Checked with screenshots of an invented
ledger at desktop and phone width.

### 2026-12-13 and 14: notifications, the month card, Copy, the Planner, and a what-if sweep

Asked: fix what the latest backup shows, a cleaner dashboard on phone,
clearer month figures, allocation Copy "what ifs", Skipped apart in the
Planner, and every field and button tried.

- **Notifications point at the place.** Each alert's search was checked for
  how many rows it lands on. Wallet alerts name the wallet and month (quoted
  when the name has spaces; search takes quoted phrases now), limit alerts
  the kind and month, repeats the amount as `pN.NN`, a broken streak its
  day. A bill alert opens Record payment for one bill, the Dashboard for
  several.
- **Activity.** Save as PDF follows all four filters and loads older changes
  first; months are a period; "Load older changes" past the newest 300.
- **Budget card.** Its lines come from `mostParts` and add up to "most".
- **Dashboard.** The month column adds up: "Not covered yet" shows what waits
  for money to come; the line due before money comes names the bills. On
  phone the breakdown and allocations fold (`Fold`); zero rows hide.
- **Chat.** A kind named word for word wins over the model's guess
  (`kindNamed`, `kindAsSaid`); several cards from one message are checked
  each against its own part.
- **Copy from last month** (`copyPlan`, one reading for Budget and chat):
  the same line typed again is left alone; a line removed from the month
  stays removed; a line under the same kind with other words is asked about
  on its own; a kind that became a bill, a closed wallet, an ended month and
  a copy into itself are refused or left off with the reason. Put back of a
  line stopped twice returns to the earlier stop (`laterStop`).
- **Planner.** Skipped has its own tab; closed plans group by month
  (`closedByMonth`).
- **What-if sweep** on an invented ledger, every screen at 1440 and 390
  wide: no console errors, no NaN or undefined, no dash, no sideways
  scroll. Fixed: a comma not grouping three digits was read as a figure; an
  unreadable amount emptied the box with the wrong reason; restore matched
  a repeat across different kinds; removing a kind and closing an account
  did not name the allocations still using them.
- **14 December, the four chat problems closed.** "My savings" names the
  one account called savings (`savingsIn`), and a figure far from the
  account in context goes to the account it sits just above. A follow-up
  naming a wallet and an item sets both (`itemTold` in `capture.ts`). An
  answer calling a figure safe to spend that is not the app's gets a note
  (`safeSlip.ts`). A discarded card says "Not applied" before what it
  offered. The Dashboard's "Not covered yet +" line became one sentence
  (`shortfallWords`); Removed allocations fold on phone; the Planner tabs
  fit at 390px.
- **14 December, a chat run in local mode, nine more fixed.** A message of
  several parts where one part had a figure and a word on no list ("50 load
  and 100 food cash") made one card for the wrong figure; the parts are now
  read together (`readParts`) and that part is its own card, word kept,
  kind to pick. The chat reader took "1,0000" as ₱1,000.00 while the field
  refused it; refused here too. "spent 0", a comma slip and a figure past
  the limit now say why the amount is asked (`amountTrouble`). "transport
  not food" changes the item and its one-word description; a wallet note
  for a wallet the card no longer has is hidden (`cardNotes.ts`). "Yes",
  "apply" or "ok" on an open card names the button to press. "Discard all"
  also clears a pending question. A budget total followed by a line
  ("9000 bills 1000") keeps both. A one-letter account name no longer
  reaches a learned lesson.
- **14 December, the owner's database replayed.** Every typed chat message
  was paired with what the owner then saved, and every hand-typed ledger
  row since mid-2025 was typed back as "description amount wallet", each
  read with only the history before it. Fixed from what that showed: a
  kind said in another form or with a slip (`kindAt`: treating, traveled,
  repair, foood, travle), and two kinds named, where the first wins and
  the card names the other (`kindsNamed`); a later part saying only how
  much and where takes the kind before it (`readParts`); a subscription's
  own figure said short ("microsoft 365") is never the price, and its
  name never reads as money held for an office; a store number never
  takes a figure with centavos; a fee that is the thing paid for (tuition
  fee, entrance fee) is the amount, not the fee. Over 767 rows: kinds 636
  to 644 right, amounts 734 to 745, money direction 729 to 734. The replay
  scripts stay in the scratchpad with the backup, never in the repo.
- **15 December, the bills-only day figure back, notices that lead
  somewhere, and Add without scrolling.** The second day figure on the
  month card (`SafeToSpend.beforePlans`, now named "Bills only") holds back
  this month's bills and debt payments and nothing else, spread over the
  month's days left. It had held next month's first days too, so it
  vanished whenever those took everything (owner: "where the daily safe to
  spend that doesn't include plans or etc like before?"). What it leaves
  out is said once (`notHeldWords`); the shortfall had been said three
  times on one card, and the Spent column no longer pins its lines to the
  foot. "Cash is running low" now opens a transfer into Cash, filled in and
  never saved (`Alert.topUp`), instead of a Database search the owner could
  not connect to it. A notice that opens the Database says itself above the
  rows, and "saved twice" offers Both are real there (`Alert.keepIds`, the
  same note as "keep #N as it is"). On Add with the AI off, Description
  shares a line with the wallet and the three "where it goes" answers share
  one, so a transfer with a fee fits a 1080px screen without scrolling.
- **17 December, what the month needs, money said to be coming, and repeats
  the app can tell apart.** `domain/monthNeeds.ts` lays safe to spend out as
  steps: the wallets, less bills, subscriptions, debt payments,
  allocations, plans and what falls due early next month, each with what is
  left and a day figure. Built from `SafeToSpend` alone, so the last step is
  safe to spend to the centavo and the debt step is Bills only; a sweep of
  every day from 1 November to 31 January on the owner's backup found no
  difference. Insights opens the month with it as "What December needs",
  each part with a tick to see the figure without it, and the Dashboard's
  "How it is worked out" is the same view, so the two never disagree. The
  month card says under each figure what it keeps back. The chat answers
  three money questions on the device, every part counted: "how much do I
  need this month (without allocations)", "with my 1,250.40 what can I
  cover" (`coverWith.ts`; it had been saved as a spending entry with the
  model out of reach) and "I expect 5000 on Sunday, where will it go"; the
  model had left out what falls due by January 15. The same steps go to the
  model with every safe-to-spend question and in its briefing. Money said
  to be coming is remembered with its day (`expected.ts`), matched to the
  revenue entry that brings it, pinned in the model's memory as arrived,
  late or not yet, and when it is saved the chat says "You mentioned on
  ... It came in" with the month worked out again. "wrong, you forgot some
  parts" answers the question before it again instead of starting an
  entry. Try again no longer leaves the question twice after a reload. "Edit
  that entry that was december 14" changes the date of the entry the chat
  just saved, or asks which one. Repeats: two alike entries on one day are
  not flagged when they are in different accounts, when their stated times
  are 10 minutes or more apart, or when one was saved before the other
  happened (`apartWhy`); over the owner's ledger that clears 24 of 28
  groups, and the card says why the rest are flagged.
  Settings, AI, shows "What it remembers", the same pinned memory the
  model is sent. Trend charts put their axis on round steps (`niceTop`),
  and Financial health says "none of it" rather than "0%".
- **17 December, categories say what they touch, move anywhere, and undo.**
  Settings, Categories asked nothing useful before a change (owner: "what
  if I remove it and what will happen to the connected entries? Or renamed
  it?"). Now Remove, Move and Rename open with what uses the kind
  (`kindImpact`): its entries live and in the bin, their money and dates,
  the months with a limit on Budget, the allocations and open plans holding
  money for it, and a stop.
  - **Move** (owner: "just say move then choose where to move") has two
    parts. The kind itself moves only between Bills and Subscriptions
    (owner, on Food and Spotify offered other lists: "thats wrong"); a
    kind of spending that is really a bill comes in through Add on Bills,
    which offers "Move it here" (`checkAdd`, `from`). Its entries move into
    any kind on any spending list, income into income only
    (`entryTargets`; owner: "I can link it properly and it will update
    all"). Into another list, each payment takes that list's category
    (`moveEntriesRows`), so Budget, the Dashboard, statements and safe to
    spend count it where it now belongs. Afterwards the old kind is kept
    or taken off. Taken off is a merge: plans and allocations follow the
    name, limits follow into a kind of spending and come off into a bill
    (`limitsAfterEntries`), and the assistant's learning points at the new
    kind. Remove offers the same targets.
  - **Strict and reversible** (owner: "if I click it like I cannot turn it
    back?"). Anything that mixes entries asks twice, and the second time
    the name has to be typed (`typeToConfirm` on `Confirm`). Every change
    is remembered exactly as made (`kindUndo.ts`): each row by id with what
    it was and became, the lists, the plans, allocations and limits it
    renamed. Undo at the top of Categories puts back only what is still as
    the change left it, skips and says anything edited since, and refuses
    as a whole if the lists changed since.
  - Add refuses with a reason instead of doing nothing. Counts read "17
    entries". Fixed underneath: merging a stopped bill into a running one
    stopped the running one, and a rename left a limit under other
    capitals on a name no entry used.
  - On the owner's backup: every kind, every list move, merge and entry
    move (89 of them, every list pair) changed no month total and no
    amount, date or wallet, and Undo restored every row exactly.
- **17 December, every file saved is on the trail.** Owner: "add more like
  every button press like export as pdf". Only backups, uploads and the
  whole-system CSV were recorded. Now every file the app hands out goes
  through `saveFile` with a line for the trail (`savedNote.ts`): statements
  and plan sheets as PDF or CSV from Statements or from the chat, the
  Activity PDF, backups. Recorded once the file is actually saved, so one
  left waiting is not. Signing in and out are recorded too. Activity's At a
  glance gained Planner and "Saved, backed up or restored" rows, and data
  events show a document icon instead of the settings one. Not recorded,
  on purpose: opening screens, filters and dialogs, which change nothing.
- **17 December, the chart and the words say one thing.** Owner, on a chart
  of the month beside an answer listing all its rows: "they have the same
  result but look its not the same and it didnt explain the chart". Bars
  now show every row up to twelve and fold the rest into one "Other" bar,
  so they add up to the total (was eight, "4 smaller left off"). Chart
  figures read ₱ like everything else. With a chart drawn, the model is
  told the rows are on screen and to explain them instead of listing them
  (`chartNote`): what is counted, what stands out and why, what it means
  now. Whether to draw is decided by the shape of the answer, not a word
  (owner: "base on situation not on a keyword"): the model's own reading
  that a picture helps now counts, and "revenu", "category" and
  "breakdown" are read through typos. One row is said, never drawn as a
  single bar; it was "nothing was received" after a spending chart. "and
  by month" after one month draws the year's months and says so.
- **17 December, Dashboard "How it is worked out".** The steps laid out by
  the page's width, not their own, so in half a card each name was a word
  wide. `.fms-needs` is now its own container.

- **18 December, a move says where it goes; a part is never compared with
  its whole.** Owner, on moving a subscription: "Moving entry to where?".
  With one list to go to, the dialog showed no choice and so never named
  it. Now a From and To box is always in view, for the kind itself or its
  entries ("Not picked yet" until a kind is picked), with a line saying why
  Bills or Subscriptions is the only list (`onlyTargetWords`), and the
  first line of What happens names both lists. A stopped bill moved
  sideways said "It stays expected each month" under "It is stopped";
  it now stays stopped, in the words and in fact. Owner, on "earnings this
  month this year" drawn as December against all of 2026: "Wrong". A
  period inside the other is never a comparison (`holdsTheOther`, in
  `periodsSaid` and `buildChart`), and "this month this year" reads as the
  year month by month (`wholeOverPart`). Found on the way: a comparison
  naming both its periods after a chart of months inherited "by month" and
  drew July alone; "by year" after a chart inside one year kept that
  window. Both fixed, and one year by year is said in words.

- **21 December, the owner's backup replayed: chat, a fee saved twice, and
  safe to spend in one list.** Every "//" note in the backup was a fix to
  make. Figures below are invented; the owner's stay in their backup.
  - *A question is a question.* "Thats a question" beside an open card
    puts the card aside and answers the message before it. A what-if
    (`chatMeant.ts`: example, scenario, suppose, "if my wallets had ...")
    is never an entry or a plan card. A price with running costs ("a 2
    million car, gas 4k a week, upkeep 40k or 80k every 3 or 6 months") is
    worked out on device with each figure's own period (`scenarioCost.ts`),
    and money imagined in the wallets is carried from the message before.
  - *Set aside without breaking safe to spend* (`setAside.ts`): a usual
    day from the usual month, less what allocations already hold, kept for
    every day ahead; the rest, in whole ₱10s, can be set aside. The chat,
    the Dashboard and Insights use the same figure.
  - *Entries.* A send to a friend who gives cash back ("in exchange she gave
    me 500 in cash") is one withdrawal with its fee. A fee said for a
    transfer already saved points at that transfer to edit. A whole that is
    the sum of the other cards the same day is dropped from a receipt
    (`withoutTheWhole`). "Redo the entry of repair" brings back the
    discarded card even with another card added since. "Change the plan
    tires this month today" moves the plan to today, which was an error.
    A status question ("what is paid and what needs to cover") is the
    month's needs, never a chart.
  - *Integrity, `fee-twice`.* A spending row said to be a fee, the same
    figure as a fee already inside an entry on the same or the next day, is
    reported (never binned). The owner's backup has exactly two.
  - *Safe to spend in one list* (`safeSummary.ts`, `SafeSummary.tsx`):
    from tomorrow, total until the day it lasts to, the month alone, the
    wallets, what can be set aside, and a tick when everything due is
    covered. The Dashboard shows label and figure only; Insights says what
    each one is. Owner, the same day: "more simple and cleaner ... good ui
    for phone and pc". The Bills only and carry-over sentences moved inside
    "How it is worked out", and the total is no longer said twice.
  - *Dashboard redesigned, the same day, at the owner's word* ("cleaner
    and organize like it doesn't look dashboard at all ... "from tommorow,
    a day" ... so confusing"). The first card is "Safe to spend": what can
    be spent today, with "Then ₱X a day until ..." under it, and beside it
    the list without hints. The separate "From tomorrow, a day" line is
    gone. A "Spending in (month)" card sits beside Your money with the
    budget bar. `docs/04-STYLE-GUIDE.md` records the new layout.
  - *The same list on Insights and Budget*, with each line's hint, and on
    Budget a line saying whether the spending budget or the wallets are
    the tighter of the two. The screen report the chat reads carries it
    (`safeSummaryWords`).
  - *Chat, from use.* "Added:" now says what was saved, after an edit in
    the form, and the edit is learned from. A fee with no transfer from
    today or yesterday to sit on says so and adds nothing. "What can I
    cover with my balances, per wallet" is answered on device
    (`walletCover.ts`): spending wallets only, each thing due paid from the
    wallet that paid it last, a wallet below zero said plainly. A payment
    over what a plan had left says the extra is the day's spending, in the
    chat card and the Add form. Repeated questions in the backup were
    resends minutes apart after a model answer; both are now on device.
  - *Cleanup and sync pass, the same day* ("Fix all and cleaner ui and
    clean and sync", then "try creating new problems based on data"):
    - Said once: the Bills only line lives inside "How it is worked out";
      "No budget is set" is the Spending card's (Dashboard) and the badges'
      (Insights), not a third bullet. Insights' lower card is "Safe to
      spend, line by line" without a second big figure, and its day row
      reads "Then a day, until ..." like everywhere else.
    - Budget: with no budget anywhere in the year, the year table says
      "No budget set for 2026 yet" instead of "₱X over" in red. "Usual +
      plans" is pointed at only when something is planned. "Came in
      during August", not "in in". The budget chart has one name, "Budget
      against spending", and with no budget its legend says only "Spent,
      no budget set".
    - Debt: a credit line never used says "Not used yet", not "Paid off".
    - Insights: a range ending today says "up to today", not "all past".
    - Chat, on device: "do you remember what we talked about yesterday"
      lists what was asked that day from the kept conversation
      (`chatRecall.ts`), on the chat's own clock; "why is my cash below
      zero" names the entry that first took it under and what left since
      (`belowZero.ts`, reports only); "summary of this week / today" is
      the period's spending; "I put 1000 in my savings bank from wallet b"
      is a transfer into it; "I load 50" is spending (only after I or we,
      so "50 load" keeps load as its word). A kind with no allocation says
      how long safe to spend lasts, not "until the month ends".
    - Checked on the owner's 21 December backup: the per-wallet answer's
      money left equals safe to spend's free total to the centavo.
  - *Open items closed, the same day* ("Continue all open and fix all"):
    - Load with a fee, without the model: on the owner's real history it
      already reads as Online Buy with the fee apart. It asks "What was it
      for?" only where there is no history of load, as in the invented
      fixture. Nothing to change.
    - `domain/infer.ts`: the item is never learned from rows filed as
      Unknown, Others or Misc. Those are the owner's bucket for cash not
      written down, so their words say nothing about the item ("washing"
      had been read as Unknown).
    - `domain/infer.ts`: "don't remember what", "not written down", "forgot
      what", "no idea", "hindi ko alam" and the like file a spending row as
      the owner's own Unknown, when that item is on the list.
    - `domain/learning.ts` `describedAs`: a card's description leaves out
      the words of the telling ("forgot to tell you", "put", "pls add",
      misspelt verbs such as "spnt"). The lesson key is unchanged, so
      nothing already learned stops matching.
  - *Still open.* Misspelt nouns stay as typed ("foood"); the reader does
    not guess spellings.
  - *Safe to spend card and budget raises, the same day* (the owner's phone
    screenshot: "Use proper characters or icons", "add like set for
    allocation or plan", then "the system ai etc should know if I am
    cheating budget ... But be careful because sometimes i really need to
    adjust"):
    - The covered line uses the drawn `statusOk` / `statusOver` icons
      (`SafeCheck` in `SafeSummary.tsx`), not text ticks and crosses.
    - The card has **Plan something** (the Planner's new-plan form) and
      **Allocate** (the Budget screen's new-allocation form, this month).
      Each opens the form it already has, once per press: `go()` clears
      `planFocus` and `allocationFocus`. When the wallets are short, one line
      above them says how to make room.
    - Said once: with nothing safe, today's hint reads "Nothing more until
      money comes in", "Free until" is left out (it was ₱0.00 again), and
      "You can save" is left out while short. The Dashboard's short list
      hides a ₱0.00 "You can save" since it shows no reasons.
    - `budgetLimitWords` (`monthPlan.ts`): one sentence about the budget for
      the Dashboard notes, the Budget screen and the chat. It said "has less
      left than this, ₱250.00: spend ₱0.00 a day" when the budget had more
      left and the allocations held all of it.
    - `domain/budgetRaise.ts`: a budget raised once it was 80% or more spent
      is noticed from the month's own `revisions`, nothing new stored. Not
      counted: lowering, a first budget, a month set ahead, an edit to a
      closed month (it has its reason), a raise put back later, and going
      back to a figure the month already had. Said gently: raised only up to
      a usual month, moved from the other track, or kept within what had
      come in that month. The Budget screen and the chat's budget card ask
      first ("Raise it" / "Keep ₱X"), never refuse; the month notes, the AI
      context and the activity trail say it, with the month against the
      budget it had. Only a raise that is none of the gentle three is a
      Dashboard warning. Tracks only: limits for kinds of spending are
      advice and are not checked.
    - The two buttons, checked end to end at phone and desktop width ("make
      sure they work they will go the the exact destination"): each opens
      its form; saving or cancelling comes back to the Dashboard, through
      `returnTo` as Add does (`Planner.onFocusDone`,
      `AllocationsCard.onStartedDone`); opening Planner or Budget from the
      menu later opens no form. A plan made from the card starts as due this
      month (`PlanForm.thisMonth`), so it is held from safe to spend at
      once: the Planner's own default, next month, fell after the 30 days
      and changed nothing on the card it was made from.
    - Tried on the owner's 21 December backup: October has 3 counted raises
      past a usual month and past what had come in (a warning), November 5,
      every one gentle (a note), December none, and the October lower and
      put back within a minute is not counted.

### 2026-12-21, later: the chat's lists and buttons, and Settings that holds

Asked, with a new backup: fix what it shows, make every part of Settings
work and stay in step with the rest, make the AI really learn, and stop the
backup download vanishing on a tab switch.

- **A list of entries keeps each line's own kind** (`domain/batchKinds.ts`).
  When the model filed every line of a list of 3 or more as one item, a
  line the device reads as a different spending item is booked as that item,
  and the card says so. A fee the model already put on a card is no longer
  offered again as its own card (`partsTheModelMissed`).
- **A message of several questions goes to the model**
  (`domain/questionList.ts`). It is sent with a numbered instruction to
  answer each line in order, and the device's one-line money answer is not
  used for it. Sentences in the answer that claim a change was made ("I have
  updated your plans") are taken out, with one line saying each change waits
  for its card's button.
- **Charts for an imagined income are not drawn** (`chartAsk.ts`,
  `IMAGINED`). "If I earned 40k, give me a breakdown" drew the real month.
  A list of questions gets at most 3 charts, one per line that wants one.
- **A note starting with "//" is kept, never acted on**, even on Insights,
  where it drew a chart.
- **Buttons press once.** A suggested command in an answer is pressed once
  and then shows a tick and "card below"; a repeat tap made 4 identical
  allocation cards. A choice button answers on the first tap (it waited for
  the keyboard to settle and dropped the tap).
- **Every "Plan:" line in an answer becomes its own card** (up to 3).
- **The allocation card's words agree with its buttons.**
- **Backup** (`data/backupJob.ts`, `domain/backupReady.ts`): making the file
  is kept outside the screen, so it survives a tab switch. A ready file stays
  ready for 15 minutes or until anything in the ledger or settings changes,
  then says "That backup is no longer available" with "Make it again". After
  saving, the screen says when and under what name.
- **Settings stop writing on every key.** Low balance and a goal's target
  show "Set" and "Keep ₱X" once changed, and ask once on Set (a confirm
  opened per keystroke). A spending type's remark and the AI model name save
  on leaving the box or Enter (`DraftTextInput`), not per letter (each letter
  was a database write and an Activity line).
- **What the AI learned is live and can be forgotten.** Settings reads the
  lessons from the same log the chat uses, so a lesson taught in the chat
  shows at once. "Forget" records a new `edited` event with the value
  `(forgotten)` (`forgetLesson`); the log stays append-only and the newest
  word wins, so teaching it again brings it back.
- Not fixed: "internet 1500 from maya bank" and "paid electricity 1800" read
  as no item on the device (the model reads them); a figure just under the
  money limit asks twice on its card.

### 2026-12-21, evening: the open items closed

Asked: fix everything still open.

- **Bills by their everyday word** (`readEntry.ts`, `BILL_FAMILIES`).
  "internet 1500 from maya bank" read as nothing and "paid electricity 1800"
  had no item, because the bills on the list are named after the provider.
  "internet", "wifi", "fiber", "broadband" find the one bill named with one
  of those words; "electricity", "kuryente", "meralco", "electric bill" the
  electric one; "water bill", "tubig", "maynilad" a water bill. Only when
  exactly one bill is of that kind. A thing bought is never the bill:
  "electric fan", "wifi router" and "internet cafe" are left for the owner
  to name, also when past bill rows share the word (`infer.ts`,
  `BOUGHT_NOT_BILL`).
- **One question per card** (`entry.ts`). An amount far past anything of its
  kind asked "This puts Cash at ... Save anyway?" and "Check the zeros" on
  one card; the overdraft is now said inside the zeros question. The count
  reads "100,100 times", with its comma, on the card and the form.
- **"Food" to a Food card** answered "Food instead." It now says "The card
  already says that, so nothing changed." (`capture.ts`, `amend`). A reply
  that says why nothing changed ("not one of your kinds") is kept.
- **Backup saved only when it was** (`backupJob.ts`). When the browser keeps
  the file for one more tap, Settings stays on "ready" and the toast waits;
  "Saved at" was said while the file still waited.
- **Open item 14, back-dated entries** (`entry.ts`, `firstDip`). The check
  looks at every day from the entry's date on, and asks when the entry takes
  a day below zero at its close that was not below zero already: "This puts
  Cash at −₱30.00 at the close of December 3, 2026. Save anyway?" The form
  says the day under its before and after figures. Days already below zero
  in old history are left to the integrity check. On the owner's backup a
  small back-dated amount can now ask, because their wallets run close to
  zero on some days; that is true, and it is a question, never a refusal.
- **Open item 15, a rename cut short** (`accounts.ts`, `rememberRename`;
  `alerts.ts`, `finishRename`). One write for both is not possible: a batch
  holds 500 writes and an account can have more rows. Instead the renamed
  account keeps its old name (`formerNames`, five at most) in the same
  settings save as the new name. Money left under that old name shows in the
  bell as "₱X is still under "old", the old name of New", with "Finish the
  rename", which moves those rows, live and in the bin, and the debts, plans
  and allocations that still name it. The owner presses it; nothing is moved
  on its own. No rules change: the settings rule allows the extra field.

### 2026-12-21, night: a cleaner loading screen

Owner, with phone screenshots: "make the empty loading screen cleaner ... to
all parts too pc and all devices". `components/LoadingScreen.tsx` serves
every screen, so one change covers them all.

- "Loading your figures" was said twice (the header and a line under it), and
  the Accounts, Entries, Budget steps wrapped onto a line of their own. Now
  the header says it once and the steps are a thin bar in three equal parts,
  each filled as it lands, with its name under it; it fits any width. A
  screen reader hears what is ready and what is still coming.
- Thick rounded slabs and pill badges became thin text lines; where a field,
  a search box, a calendar day or a chat message will be, an empty outline.
  The cards match the real ones, and the placeholder stops at 760px wide on a
  computer.

### 2026-12-21, late: the Set the budget card folds away

Owner, with a Budget screenshot: "Is this supposed to look like this always?
Make it cleaner and fix logic like what if this or that". The card had every
field, chip and choice open all the time, with a dead "No change to save"
button under them. `features/Budget.tsx`, `Planner`.

- A month that has a budget shows what was saved (bills, spending, the
  month's total, what it leaves of usual income) and one **Change the
  budget** button. The fields open only when asked, or when the month has no
  budget yet, or when it has ended (an ended month only takes an edit with a
  reason). **Close** or **Cancel** puts back what was saved and folds it.
  Buttons elsewhere on the screen that point at the card open it.
- With nothing changed, the save area says "Change a figure above to save it."
  instead of a disabled button.
- What if the figure is more than the money covers? A first chip, **What
  your money covers**, offers the most it can be. Any chip above that says
  "More than you have" under its figure, and typing more says how much more
  and that it still saves, with the month reading as over until more comes
  in. Nothing is refused: the owner sometimes knows money is coming.
- What if it is December? "Dec to Dec" and "All 2026" both meant only
  December, so the choice is gone and the card says "For December 2026
  only." **All {year}** appears only when a month before this one is still to
  come (planning a future month). Limits use the same rule.
  `scopeOptions` is pinned by `scopeOptions.test.ts`.

### 2026-12-21, later still: the chat does what is meant, not what a word says

Owner: "make sure ai can do everything ... add any kind of entry in any kind
of scenario, edit, move, delete, restore ... plan or allocation ... even
limits ... settings is off limits ... make sure it cannot trigger by a
keyword". A sweep of about seventy owner-style messages in the local chat
harness (`s30`, `s31`, `s33`, invented fixture) found these, each fixed and
pinned in `domain/chatKnows.test.ts` with invented data.

- **Putting right the entry just saved, in plain words.** "Actually that was
  from Wallet B", "that should be transportation not food", "make that
  yesterday", "it was 150 not 120", "change the description to chips and
  soda" (no entry named) went to the model or started a new entry. They now
  make an Edit card for the entry the chat just saved, or ask "Which entry?"
  when it has saved none (`pointedFix` in `chatChanges.ts`). A kind needs a
  sign it is a correction ("actually", "should be", "not ..."), so "that was
  fun" is a remark, never a move to Fun. "It was gcash not maya credit" is a
  debt and stays off this path. The card says the day in words, not as a
  stored date.
- **A span is kept.** "Delete all food entries this month" listed July's
  food too. `spanIn` and `findRows` in `recall.ts` keep rows inside this or
  last month or week, or a named month.
- **An account that is not theirs.** "Lunch 120 from paypal" filled in the
  usual wallet. Now the wallet is left to pick and the card says that "paypal"
  is not one of their accounts, and to add it in Settings, Accounts first if
  it is new (`unknownAccount`, `readEntry.ts`). `readEntry.test.ts` changed
  to expect this: the old case guessed Cash for "using bpi".
- **Someone else's spending is a story.** "My brother spent 5000 on a phone"
  became an entry; it now goes to the model (`spentBySomeoneElse`).
- **Plans and allocations said naturally.** "Plan to buy shoes 1500 ..." and
  "plan to pay rent 3000 from wallet b" make a plan card titled "Shoes" or
  "Rent" (the wallet is no longer in the title); a debt ("plan to pay maya
  credit") still goes to the debt reader. "Mark the groceries plan done" is a
  payment; "is it done?" and "did I pay it" are a status answer, never a pay
  card. "Set aside 300 for transport this month" is an allocation when it
  names one of their kinds; "set aside 5000 for christmas" is still a goal.
- **Questions stay questions.** "How much have I set aside so far" and
  "should I transfer money to savings" are answered by the model, not by the
  set-aside figure. "Can I edit an entry?" and "what happens if I delete an
  entry?" get a short answer on the device.
- **Settings stay the owner's, with a reason and the right tab.** Delete or
  add an account, a category, alerts, the AI's own switches: the chat says
  why (an account is archived, not deleted, so balances still add up; a
  category says first how many entries carry it) and opens that tab. "Delete
  the entry from wallet b yesterday" and "add 50 lunch from wallet a" are no
  longer read as Settings changes. Password and sign out: the account is a
  Google sign-in, sign out is in Settings, Data. Letting the chat add a
  category through an approval card would change the rule of 2026-09-17
  ("not in Settings, it's restricted"), so it was not done: the owner's call.
- **A remark after saving changes nothing.** "That was fun" or "that was
  expensive" right after a Food entry offered to move it to Fun or to write
  "Expensive" as its description. Words about a saved entry now change it
  only with a sign it is being put right: "actually", "should be", "not
  ...", or "that's for ..." (`correctsSaved` in `cardAgain.ts`). A card still
  open keeps the looser reading, since nothing is saved yet.
- **"Delete everything"** said no entry matches. It now says why: each entry
  goes to the Bin on its own card, so nothing leaves by one tap, and to name
  what to delete ("all food entries this month") to see every match first.
- Checked working, unchanged: limits set, raised, removed and asked about;
  bin and restore; budget changes and their undo explanation; the date edit
  applied from its card.
- Not testable here: the live model (the Pages Function). Every message above
  that "goes to the model" failed offline in the harness, as expected.

### 2026-12-21, last: the computer layout

Owner, with screenshots from a computer: "the ui is ugly i noticed it in
pc ... make it adaptive pc and phone etc". Checked at 1920, 1366, 1280,
3200 (zoomed out) and 390 wide, dark theme, invented fixture.

- **Dashboard, 1280px and wider:** two columns that stack on their own.
  Safe to spend, then Spending and Still to pay, on the left; Your money and
  Needs attention on the right, the last of them reaching the left column's
  bottom. As boxes in shared rows, Your money was stretched to the height of
  Safe to spend and stood mostly empty. The two wrappers
  (`fms-home-main`, `fms-home-side`) are `display: contents` below 1280px, so
  laptop and phone layouts are unchanged.
- **Safe to spend card:** two columns at most. A third column was made for
  the buttons' row and stood empty, so the figures stopped halfway across.
- **Wide cards:** the "Safe to spend, in short" rows sit two to a line once
  the card is 760px or wider (a container query), so a label stays near its
  figure.
- **Budget, 1280px and wider (second pass, owner: "I hate gaps"):** two
  stacks that end on the same line. Left: the month, Allocations, Bills and
  subscriptions. Right: Set the budget, Budget and your money, Where it went.
  Shared rows had left the right column stopping a screen above the left.
  The shorter column's last card takes the difference, and the bills totals
  stay at that card's foot. Below 1280px the wrappers (`fms-budgetmain`,
  `fms-budgetside`) are `display: contents` and CSS `order` keeps the phone
  order: month, set the budget, allocations, where it went, bills, year.
- **Insights:** "Safe to spend, in short" and "What {month} needs" sit side
  by side (`fms-pair`, 2fr and 3fr). The three figures in the needs heading
  share a line when a hint wraps.
- **Loading, computer:** the outline is the screen's own layout across the
  full width (Dashboard grid, Add form with the balances and latest entries
  beside it, a main card with a rail). It was a 760px column at the left of a
  1920px screen. Extra cards are drawn only from 1024px and 1280px, so the
  phone outline is unchanged.
- **Amount boxes take numbers only:** a computer keyboard typed letters into
  them ("ghgfhxfhfg"). Letters are not taken, wherever the caret is; a
  pasted "PHP 1,250.00" keeps its figure; a minus sign is still taken so it
  is named, never dropped (`components/forms.tsx`, `NOT_A_FIGURE`).
- **Very wide or zoomed out:** the page stops at 1600px of content and sits
  in the middle, the title bar lined up with it. The scroll bar stays at the
  window's edge.
- Left as they are: the Add screen's equal-height columns (the latest
  entries scroll inside them) and the full-height lists on Planner, Bin and
  Activity, which only look empty with no data.

### 2026-12-21, last of all: every entry option and button from the chat

Owner, with the Add form's options and nine screenshots of the Debt,
Budget, Planner, Statements, Activity and Settings buttons: "all kind of
interactions in the system ai can do it ... not just trigger by a keyword".
Swept in the browser with an invented fixture: 26 sentences, one for each
Add option (Debt: Borrowed, Charge added, Paid, Waived; On behalf: Paid for
them, Paid you back, Let it go, Received for them, Given to them, Kept as
yours; Transfer: own account, someone else, on someone's behalf; Revenue:
mine, on someone's behalf), and 22 for the buttons. All now get the right
card or answer. Pinned in `domain/chatOptions.test.ts`.

- **Waived, Given up, Let it go** were never read: "maya waived the 50 late
  fee" went to the model, and "ana will never pay the 200, let it go" was
  read as Ana paying back, the opposite. `WAIVE` in `debtSentence.ts` is
  read first. "Never pay late again" is not a waiver. Rule 5.6.2 is
  unchanged: an ordinary write-off counts as neither income nor spending.
- **On behalf, theirs:** "mom gave me 1000 to pay her bill", "gave mom back
  200 of her money", "received 500 for mom", "it's mom's" each land on the
  person's held line, not on a debt or on income.
- **A purchase on a credit line** ("bought groceries 1500 with maya
  credit") was spent from Cash while the borrowing landed in the line's
  wallet. The purchase now comes out of the same wallet the borrowing
  lands in.
- **The Debt screen's buttons, with no figure:** "record borrowing", "record
  a payment to maya credit", "add a charge on maya credit" open the debt
  card with the amount to fill in. They went to the model.
- **Credit limit:** "raise my maya credit limit to 8000 starting today" made
  a Budget card, because "8000 st..." read as an ordinal. The limit card
  now also takes the Changed on day ("since aug 1", "yesterday"), refuses a
  day to come and a day before the first limit, as the Details form does.
- **History:** "show maya credit history" lists the line's latest ten
  movements, newest first, named as the Add form names them.
- **Planner:** "plan to save 1000 in january" makes a To save or move card
  (it was a savings-pace answer). "a phone sometime in january" is titled
  Phone, not "Phone sometime".
- **Settings stay the owner's:** "deactivate savings bank", "archive my
  cash" (an account named by its own name) now get the Accounts tab and its
  rule, not the model.
- Left as it is: "don't forget to pay ben 200 tomorrow" reads as a payment
  dated tomorrow, checked on the card, not as a plan.

### 2026-12-22: deeper answers, scenario memory, more kinds of entry

The owner: answers were sometimes one small sentence, the chat struggled with
memory, and "try more types of ai entries that I haven't think off".

- **How long an answer is** follows the question (`answerDepth.ts`, and
  `depthFor` in `functions/api/ai.ts`, which is bundled apart and keeps its
  own copy): one figure stays short, an analysis gets steps and reasons.
- **Memory**: a what-if being talked about is pinned (`memory.ts`), so "and
  if it is 5k more?" is read against it.
- **Lookup, limits, charts, export and allocations** read more wordings; money
  in and out has a chart of its own (`flowChart`).
- **Sums in words** (`entrySums.ts`): each, times, twice, half of, discount,
  tip, service charge, change handed back, "my share", a list after its total.
  The working is always shown on the card. Dollars and ranges are asked about,
  never assumed.
- **Who acts decides the direction** (`debtSentence.ts`, `debtFill.ts`): "Ana
  borrowed" is lending. A person is never flipped to the other side to fit the
  line they already have. "Dan paid for my lunch, I will pay him later" is a
  borrowing and a spending, through one account that ends where it started.
- **An income partly put away** ("salary came in one account, 2k to savings")
  is an income and a transfer. It was two incomes.
- `hatdog 50 cash` staying unread by `readEntry` is deliberate: a price with
  no verb is read only when no model can be reached (`pricedFromWallet`).
- How it was checked: every distinct message the owner had typed was read by
  the released reader and by this one, and compared. Do that again after any
  change to `readEntry.ts`, and keep the output out of the repository.

- **A new category from the chat, with approval** (`kindAdd.ts`). The owner,
  asked whether the chat may add one, chose "Allow with approval". "Add a
  category called Pets" makes a card; only its button adds it, never a typed
  "yes". App runs Settings' own `checkAdd` again at the press. Renaming,
  moving and removing a category, and the rest of Settings, stay the owner's.

Still open: "same as yesterday", buying in instalments, and a price with a
percent service charge but no kind named go to the model, so they need it
reachable.

### 2026-12-22, later: adding, viewing, reviewing, deleting, moving, by chat

The owner: "try to think of new prompt like adding or viewing, reviewing,
deleting, requesting moving". About 190 were typed into the running app with
no model. What was wrong, and where it is now read:

- **Listing** (`ledgerList.ts`): the newest five, all transfers, over an
  amount, two kinds at once, the cheapest, a count. Strict: a message with a
  word it does not understand is left to the readers after it.
- **The last three meant one, and "all july" meant all year.** `newestRows`
  takes the count and the kind; a set named with "all" is `readLedgerSet`,
  for edits and deletes alike. "#0045, #0046" changes both.
- **"Restore everything"** listed 12 of 14 and offered to restore "all 12".
  Asked for all, it lists all (`binListed`); a shorter list says how many
  more there are.
- **Checks on request** (`ledgerChecks.ts`): twice, forgotten, the last
  entry, a month. Asked, duplicates are looked for from PHP 50.00; the bell
  keeps its PHP 500.00.
- **Made again** (`copyEntry.ts`): a card, never a saved row. A debt movement
  is refused: its interest is asked on its own card.
- **Changes** (`chatChanges.ts`): spending into a transfer, an entry's own
  words, and every entry of one kind into another (the kind's name stays on
  the list, Settings' to remove).
- **Pointed at, not done** (`chatPointers.ts`): the budget lock, emptying the
  bin, the low balance warning, email. Each says what is true and opens the
  screen.
- **The found card** puts the amount on the right, the same on every width.

Replayed against 1,634 past messages: none of the new readers took one.
Left to the model on purpose: swapping two entries, which subscription to
cancel. Not read: a service charge as a percent with no kind named, and
instalments as a plan over months.

### 2026-12-22, last: every entry can be pressed, and mixed messages

The owner asked for every entry shown or numbered to be clickable, for
messages that mix entries, questions and explanations, and for more ways of
editing, moving, removing and charting. Supersedes the last lines of the
section above: a swap, what to cancel, instalments and a percent service
charge are read now.

**Entries that open**

- `components/EntryRefs.tsx` and `features/EntrySheet.tsx`: a listed entry is
  a row to press, a number in a sentence (#0045) is a link, and both open one
  sheet: its details, how it compares, Edit, Move to bin or Restore, Add again
  today, Others like it, Ask about it. The chat, Database, Activity, Insights,
  Debt, Planner and the checks use it. An entry in the bin says so.
- Two links are left out on purpose: a debt row on the Dashboard and the
  Activity summary, because each already sits inside a button.

**What is read on the device, in the order it is tried**

- `domain/messageParts.ts` cuts a message that asks for more than one thing.
  Questions are answered last, under the cards.
- `domain/followUps.ts` reads a short message about what was just shown:
  "delete the first one", "how much in all?", "chart them", "as a pie", "now
  food", "actually 140", "no wait, #0046 instead".
- `domain/rowFix.ts` changes several fields of one entry on one card.
  `onRowNow` in `chatChanges.ts` puts only the changed fields on the entry as
  it is now, so two open cards on one entry never undo each other.
- `domain/swapAsk.ts`, `instalmentAsk.ts`, `subscriptionStops.ts`: a swap, a
  payment plan (planner cards, no money moves), and what to cancel.
- `domain/saidUnder.ts`: "250 pet food cash under Pets" goes under Pets,
  whatever else the words name.
- `domain/kindAdd.ts`: an entry or a move asked for with a new category waits
  until the category is approved, then gets its own card. A waiting category
  card can be renamed or moved to another list by saying so.

Merging and removing a category stay on Settings (renaming one came to the
chat on 24 December 2026, below). The chat still
only points there.

**Fixed while checking**

- A message with two parts stayed in the box after it was sent, so a second
  press sent it all again.
- "Swap", "move #0045 to bills" and "is #0045 a duplicate?" no longer go to
  the model or become transfers.

**How it was checked**

91 standard prompts were compared with the answers before this round, and the
new readers were replayed over the owner's past messages, on this machine
only. The AI model and the live site cannot be reached from the sandbox, so
answers the model writes are not checked here.

**Still open**: "grab 180 cash and undo that" is not read as two requests, and
a chart plus "is it improving?" is the model's to answer.

### 2026-12-22, night: every screen fits its window, and the activity trail as a file

The owner tested on a computer with the browser's tools open beside the app
and sent a picture of each thing that broke. Their words are beside each rule
in `docs/04-STYLE-GUIDE.md`.

**Screens**

- **Add** is one screen tall from 1024px, AI on or off, for every kind of
  entry. "After this entry" beside it lists every balance, budget and debt it
  changes. Many bills due at once are chips and a "Due now" dialog. (How the
  rows stand was put back the next day: see 2026-12-23.)
- **Dashboard and Insights** are columns that end on one line
  (`components/evenColumns.ts`, tested). Mark a column `data-column`, a list
  `data-fit`, a chart `data-grow`. Never mark a column where cards are stacked
  in one.
- **Statements** has one row of filters, one band of figures and an Export
  sheet. Colours follow the direction of the money (`sheetMode`): transfers
  grey, borrowing amber.
- **Pop-ups** are as tall as what is in them and scroll only when the window
  is too short, the fields alone. Escape and the phone's Back close the one on
  top (`data/backButton.ts`). A refused save goes to its first field.
- **Short windows** (800px or less) give list rows the room first.
- **No line down the side of anything**, held by `styles/look.test.ts`.

**The activity trail**

- `domain/trailFilter.ts` is the one filter the screen, the Export sheet and
  the chat hold: days, who, kinds, words. PDF or spreadsheet, every detail or
  one line each.
- **Who did it is Everyone, You, Assistant.** It was taken out and put back
  the same day ("I was wrong with everyone"): leave it in.
- In the chat, "generate my activity trail this week", then "only the ai",
  then "I want pdf" is one conversation about one trail (`activityAsk.ts`).

**The chat**

- An answer can hold small charts, bars and tables of its own
  (`answerPicture.ts`, `components/Rich.tsx`), drawn from the ledger's figures
  and never from the model's.
- What the model claims about a kind, a month or a change is held to the
  ledger before it is shown (`claimCheck.ts`, `answerCheck.ts`).
- An entry asked about by "Ask about it", its number, or "that" is answered
  from the ledger (`entryAbout.ts`), whatever chart is above it.
- Where something is done in Settings is answered with a link that opens the
  exact place (`settingsAsk.ts`). The chat still changes nothing there.

**How it was checked**

Every screen at 390, 768, 820, 1030, 1180, 1366, 1920 and 2560px wide, some at
600 to 650px tall, with a large invented ledger and with one three days into
January. The 42 test files that need the workbook give the same results as
the version before, so no figure moved. The live site and the AI model cannot
be reached from the sandbox.

**Still open**: the AI button at a computer covers a band at the foot of
the one-screen lists, and moving it beside the bell is the owner's call.

### 2026-12-23: one Bin, the Add form's buttons back, Statements' budget, Insights

Four pictures from the owner's computer (a maximised window, about 1912 x 995
inside, AI on: check that size first for anything on a computer).

**One Bin** ("can you put all things removed or deleted here like sections
like planner etc so all bin is here", "dont touch the settings")

- `domain/binItems.ts` is the one list of what is removed: entries, plans,
  allocations, limits and a month's budget. Nothing new is stored: each is
  worked out from where it already was, a budget from the history of its month.
  It also does the restoring (`restoreItems`), says what that would do
  (`restoreQuestion`) and undoes it (`undoRestore`).
- `features/BinParts.tsx` is the one question asked before anything comes
  back, on the screen and in the chat. App's `askRestore` opens it.
- Planner and Budget no longer keep a Removed list. Their foot says how many
  of theirs are in the bin and opens it there.
- **In the chat** (`domain/binAsk.ts`): what is in the bin, by kind and by
  day; "restore the gym allocation", "bring back the last thing I removed",
  "the last 3 things"; "did I delete the salary yesterday?" is looked up and
  told where it is ("Not yesterday: ..."); "I deleted the salary by accident"
  offers it back; "undo that" after a restore. A removal, a restore, a budget
  or a limit done by the chat is on the activity trail as the assistant's.
- Settings' own archives are as they were.

**Add** ("bring back the old design", "i really want the buttons etc"). The
release of the night before had spread the rows down the card and drawn the
buttons as small links. Rows, buttons and the More details bar are as before
that; the form is still one screen with no scrolling at thirteen window
sizes from 1024 x 640 to 2560 x 1300, fifteen kinds of entry each. Under
880px of height the button rows share a line with another field
(`formPairs.ts`, `formLines`). The panel beside it scrolls inside itself when
a paid debt has three warnings on a small laptop.

**Statements, Budget** ("this just bad ui in budget"): one table, a line a
month, both tracks side by side (`features/StatementBudget.tsx`). A month
opens on Budget. "100% used" means all of it: 99% while anything is left and
101% from the first peso over, on the screen and in the PDF (`usedPercent`).

**Insights** ("it will go janury when I switch also I cannot un sellect"):
`insightWindow.ts` keeps where each of Month, Year and Range was
(`switchPeriod`), and what is picked is let go by pressing it again, Unselect
or Escape (`pressDay`).

**How it was checked**: every screen above in both themes, on a phone, a
tablet and up to thirteen window sizes, with the bin empty, with 15 things and
with 99; every kind opened, asked about, restored and undone; about a hundred
bin messages in the chat. The live site and the AI model cannot be reached
from the sandbox.

### 2026-12-23, later: how a typed entry is read

"it should not be trigger in ai by certain keyword only by scenario": the same
verb means different things by what follows it, so that is what is read.

- **The verb by its object** (`domain/everydayVerbs.ts`): "took a jeep 15" is
  a fare, "took 500 from maya" a withdrawal, "had lunch 120" a meal, "got ana
  a gift 300" a purchase, "got 500 from ana" money in, "atm fee 18 maya" and
  "the bank charged me 10" a charge. Only the verb is rewritten, into a word
  the reader already knew, and nothing is rewritten when it is unsure.
- **Lists as people type them** (`entryRuns.ts`, `entryShared.ts`): no commas
  ("lunch 60 jeep 15 water 20 cash"), a day or a wallet said once for all of
  them, headings ("Aug 5:" or "gcash:" over lines), one price from two
  wallets ("paid 300 gcash and 200 cash for shoes" is an entry from each), a
  price and its shipping or tip as one. A wallet at the end of a line stays on
  that line.
- **Whose wallet**: "sent 500 to ana gcash" is money out to Ana from the
  owner's Gcash, never money into it. The card says how it was read.
- **Kinds by their meaning** (`filipino.ts`, `kindForHint`): a jeep is Travel,
  or Transport on a list that calls it that; dog food is Pets when there is
  such a kind; a bottle of water is food and not the water bill.
- **A bill at a fraction of what it costs** is not that bill
  (`notTheBill.ts`): "water 20" is filed as food and says why; "internet 50"
  asks. "Paid back dan 200" is money to Dan, with how to record a debt.

All of it is held by `everydayVerbs.test.ts`. For an entry the device's
reading wins over the model's (`reconcile.ts`), so these hold with AI on and
off alike.

### 2026-12-23, later: the chat holds a conversation

"Think of scenario like this like following up with the current like an actual
conversation", and "it should not be trigger in ai by certain keyword only by
scenario". A short message only means something beside what came before it, so
that is where it is read. All of it is worked out on the device, so the
figures are the same with AI on, off or unreachable.

- **A question, then a short one** (`domain/carryOn.ts`): "how much did I
  spend on food in july", then "and june?", "on transport?", "which was
  higher", "why", "show me the entries". The short one is put back into the
  question before it, asked whole, and read back: unless it comes out as the
  same kind of question, nothing is carried and it goes on as typed.
  "Pay him 100" and "how much does she still owe" take the person named last.
- **A card is waiting** (`waitingCard.ts`, `cardReply` in `AskPanel.tsx`):
  "make it 200", "the second one", "from gcash", "not food, transport",
  "save the first and drop the rest" change or press the card. With two cards
  open that both could take it, it asks which, by name. A question asked while
  a card waits is answered and the card stays.
- **Several things in one message** (`messageParts.ts`): entries, limits,
  allocations, plans and questions each get their own card or answer, in the
  order said. "Raise food by 500 and lower transport by 200" is two limits;
  "my food budget is 2000 but I spent 1500 already" is one, with what the
  entries themselves say was spent.
- **Limits as they are said** (`budgetAsk.ts`): several at once, with months
  of their own, "remove all my limits", "until november", "only for
  september". A limit there is none of is said, never made up.
- **Figures asked in plain words** (`figureAsk.ts`): how many times, on
  average, what share, which month was the most, how much a bill is, was it
  paid.
- **A day gone by** (`balanceThen.ts`): what an account, the savings or
  everything held, and what was owed, "at the end of July" or "when August
  began", with what came in and went out over those days and what it is today.
  It was today's figure said as if it were July's.
- **A period said as an owner** (`periodPhrase.ts`): "last month's food",
  "july's spending".

A reader is strict on purpose: every word has to be accounted for, or the
message goes to the next one and at the end to the model. Tests:
`carryOn`, `waitingCard`, `shortReplies`, `figureAsk`, `balanceThen`,
`periodPhrase`, and the "beside something else" parts of `mixedMessages`.
`smallLedger.testkit.ts` is the invented ledger they share.

### 2026-12-23, night: a statement of exactly what is chosen

The owner: "allow also to choose custom / example / Food in cash only in may / Interest in maya only / Interest in savings / Transaction fees only / Chrages in debt / etc overthink everyhting make it clean and sync it to the system to all even in ai ui system etc and makesure its adaptive and overthink the process make it smooth". Released in two parts: the screen, the PDF and the spreadsheet first; the chat next (below).

- **Custom statement** is second in the list of statements. Three pickers with boxes: What goes in (whole parts, fees and interest, each kind, bill, subscription and income, money moved, debt), Which accounts (with All savings accounts), and Which debts once something of a debt is chosen. A whole part can have something taken out of it: All spending except Food.
- **One definition**, `domain/customStatement.ts`: what a row answers to (`claimsOf`), how much of it counts (all of it, only its fee, or all but its fee), which columns it gives (`lensOf`) and what it is called (`customName`). The screen, the PDF, the spreadsheet and the counts beside each box read it, so they cannot disagree. The choice that names a row most exactly decides: All spending without bills can still have Water ticked.
- **"Transaction fees" is every fee there was**: on a transfer, a withdrawal, a delivery, money sent, a debt payment. The expense sheet files the fee of a delivery under Food, so its own Transaction Fee line is smaller; the note under the total says what each part came to.
- **Interest is three things**: earned (income), paid on a debt, and charged to a debt. Each is its own box.
- **It starts from what is on the screen** (`domain/customFrom.ts`): from the expense sheet cut to Food it opens with Food ticked, from a wallet's statement with that wallet. From everything it opens the last one made on that device.
- **Every month is one pick** in the Months list (`eachMonth`), under the year, on every statement.
- **Someone on both sides** (owes the owner and is owed by them) is two debts with one name: lists said "Dan" twice and either press opened the first. They are told apart by side and by kind (`debtNamesApart`), on the Debt statement, On behalf and Custom.
- Money held for someone that they let the owner keep is filed under the kind picked for it; it read "Transaction Fee" (`kindOf`).
- Checked against the owner's backup, counts only: 56 months, 5,610 comparisons with the existing sheets (balances after every row, spending, income, bills, each account, each debt, every cut the Show picker offers). The one difference is by design: Money Send typed as spending on the oldest rows is on "Money sent to others", and was never on the Transfers sheet.

### 2026-12-23, late: the same statement by chat

- **"Food in cash only in may statement", "interest in savings as pdf", "transaction fees only as a spreadsheet", "Chrages in debt pdf"** each make exactly that. The first had made everything in Cash, the fees the whole system as a spreadsheet, and "expense statement without food" the food and nothing else. The reader is `domain/customAsk.ts`; where one of the other statements says what was asked, that one is made (`asStatement`), for it has a balance on every row.
- **"Make a custom statement"** asks what goes in, with up to four this ledger can make as buttons (`customExamples`).
- **The card** says which statement, what it is of, its months, how many entries and its figures as rows, then Save as PDF, Spreadsheet, **Open it** (Statements at the same type, choice and months: `statementPlace`, `StatementPlace`) and Not now. The figures over the rows on Statements, on the card and in the reply are one list (`domain/sheetFigures.ts`), with one rule for their colour (`features/sheetTones.ts`).
- **Replies keep the rest**: "only food", then "from cash", "what about june?", "and transport", "as a spreadsheet". Also after it was saved or put away, in words that change a file (`changesAFile`). "Print my june statement" under the gifts is another statement, not the gifts for June. The budget alone can be asked for by chat ("export my budget for july").
- **An empty one says where there is some**: "Every account together has 32: say "all accounts"".
- **Periods, for every reader** (`periodIn.ts`, `windowOf`): "the last three months", "june, july and august", "until july", "the first half of 2026", "the first week of july", "15 july", "previous month". "How much did I spend on food in the last three months" had answered August alone. "Maya" was read as May and "market" as March (`PERIOD_WORDS`).
- **The plans' statement reads ahead** (`aheadIn`): "my plans for january" said in December was last January, with nothing in it, and "this week" stopped at today.
- **Two faults in what was live**: a custom statement of everything except charges kept the charges with no figure beside them, and a chart's own words wrote a balance below zero with the minus after the peso sign.
- Checked: the 30 requests and 20 periods asked of the version before, in a browser, and every month of the owner's backup by counts.

### 2026-12-23, night: decisions, on behalf, and what "that" means

From the owner's backup of 23 December, where their own notes (lines starting
with `//`) say what is wrong. Seven things, each fixed where it starts:

- **A decision is worked out, and stays with the talk** (`decision.ts`,
  `regularPay.ts`). "Should I treat them?", "maybe 1000 or 3000", "if we
  exclude January?", "what can you recommend?" each reached the model with
  nothing worked out, so it repeated that safe to spend is zero. Now it is
  handed what is kept back and until when, when money usually comes (never
  counted), what the days need, and what each amount leaves.
- **More pay against a change** (`habitCompare.ts`). "If nothing changes and I
  have 30k now, compare it with if I change" is worked out from their own full
  months: the same share going out on one side, spending held at today's pesos
  (or the split they set out in the talk) on the other. A follow-up ("show me a
  detailed analysis", "try putting numbers") adds their months and every
  calculation. "Can I afford a 45k laptop if I start earning 30k a month" is
  weighed on that pay (`readPayGoal`), not on today's wallets. The average here
  includes big one-off buys; the "usual month" elsewhere does not, so the two
  are never called by one name.
- **On behalf by chat fills the card** (`behalfFor.ts`, `debtFill.ts`,
  `debtSentence.ts`, `settleLine.ts`). Whose money it is decides the side, not
  the verb. "I paid my friend's food 1000 and he'll pay me later" picks the
  side, the person (new ones are added in the same tap), what it was for and
  the date, which is no longer read from "pay me back tomorrow". "He will not
  pay the rest" offers to let it go. "The lender added 45 interest" is a charge;
  "paid 1200 with 60 interest" is a payment, never a question about interest.
- **"Please remember that" is true** (`rememberThat.ts`). What was kept was the
  sentence itself. Now "that" is the message before it and its answer, read from
  the chat's own record, with "what do you remember about me" and "forget that".
- **A question never opens a plan card** (`wantsPlanCard`). The plan is a quiet
  button under the answer. "Just asking" closes a card and says nothing is set.
- **A long pasted text is read as a whole.** Its lines were chopped into prices
  ("The worked, once: 54.00") and given to the model as facts, and a month laid
  out from a pay to come became a change to this month's budget. Tables and
  lists in it are now the plan (`incomePlan.ts`), and the rest is prose.
- **Tables in an answer fit** (`Rich.tsx`). The last column was cut off, amounts
  went to the left as soon as one cell said "Never", and a word broke in half on
  a phone. The assistant may use headings and small tables in a long answer since
  2a31b17; it had been told two opposite things about them.

Private replays of the owner's messages stay out of the repository. Tests use
invented figures.

### 2026-12-23, late night: the chat sees what is on screen, and explains with pictures

From the owner's notes in the backup of 23 December.

- **The shade of a day.** "Why is 18 so red?" with Insights open was answered
  as if the screen were not there. `domain/dayColour.ts` knows what the
  calendar's colours mean and works out the day asked about: what went out on
  it, its place among the days of the month, and the entries behind it. The
  calendar and the chat use the same `calendarDays` and `heatOf`. The screen
  report names the five reddest days, and a question about a colour on any
  screen sends the screen and `COLOUR_GUIDE` with it.
- **A picture with a question.** A screenshot of Insights was read as a receipt
  and came back as a new entry. `domain/pictureAsk.ts` tells a question about a
  picture from a picture to be filed. The question goes to a new AI task,
  `look`, which only says what is in the picture; the answer is then worked out
  from the ledger. "Can I afford this?" on a product is weighed as if it had
  been typed. "Try again" looks again with the same question. **Never call
  `sendNow` while a picture is still in the box:** `files` in its closure is the
  old one, and the message is looked at without end. `afterPicture` waits.
- **A visualization with explanation.** `domain/visualReview.ts` writes the
  month (or a week, a year, a run of days) in parts, each with the picture it
  speaks of: where it went, how it moved, beside the month before, money in and
  out, and what it means. "I want a mix of charts and words" after a question
  about July is July's. One item, one kind of picture, a budget, a debt, a
  comparison or a file keep their own answers.
- **"Can I afford it next month?"** gets the answer first and one quiet button,
  on the device as with the model. A card is for words that ask for one.
- **A pasted plan** was still tried by every sentence reader, one after
  another: once a budget, once an edit, once a backup. `isPastedText` and
  `laidOut` now send it straight to one answer.

### 2026-12-23, after midnight: a budget that never promises money that is not there

From the same backup, and from a sweep of the open findings.

- **"Run a revised budget this December and explain why raise"** was answered
  with a usual month's budget and "the money is there", while nearly all the
  money held was for bills. `domain/runningBudget.ts` reads a request about the
  month running (the first five days are still a usual month's plan) and gives a
  verdict first: raise, keep, lower or set. The rule: what is spent, plus the
  usual pace of the days left, never past what the wallets can still pay after
  the bills and the debt. Income a usual month still brings is said and never
  counted. "Give me the breakdown" shares the days left kind by kind, and "set
  it" puts it on a card. The raise question on Budget and on every budget card
  now says what the wallets have for it; it no longer says "the money is there"
  because income came in earlier.
- **Fees, interest, debt charges and withdrawals asked as a figure**
  (`domain/feesAsk.ts`) are added up by the custom statement's own rules, with a
  button that opens that statement. A year of fees was answered with everything
  spent in the year.
- **One set of rows for every figure in the chat.** A comparison's words, the
  calendar's colours, the habit comparison and the forecast read the saved rows
  while the charts beside them read the rows spread over the days they cover
  (`reportRows`). June was two figures in one answer. Anything new that adds up
  a period must read `reportRows`.
- **The button that opens the screen stays when the AI words the answer.** It
  was shown only with the AI off (`worked.go` in `askQuestion`).
- **The change card says which entry it is**: day, account, note and amount
  above what changes. When "my last food entry" is the last one saved and not
  the last by day, both are named.
- **A category with no name, or on no list** (`domain/kindAdd.ts`): "to a new
  one" asks what it is called; "to Camping", with no Camping, says so and offers to
  add it, then does the change. The first was saved as an entry of one peso:
  "one" is a figure only with pesos after it.
- **"Ben owes me 200"** (`domain/oweSaid.ts`) is held to the record: nothing to
  add, the step that makes them agree, or the card for lending it.
- "When was that?", "which wallet?" and "how much?" give the one fact and the
  entry to press. Two months compared are a table, the biggest change first.
  "Why is it that low?" after a budget names the kinds past a usual month and
  the biggest entries.

### 2026-12-23, the morning: opinions with figures behind them, and a difference that is really looked for

**Opinions about spending** (`domain/habitsAsk.ts`). "What should I cut", "is my
spending getting worse", "where does my money go", "should I slow down", "what
can I save on food" and "is my food getting more expensive" each have their own
answer, worked out from the entries and handed to the model; the same words are
the answer when no model answers.

- A cut starts with what is past its usual by the most, then what comes back
  often. A need is never told to go: it is told against its usual.
- One kind named keeps the answer to it: what it goes on, the biggest ones by
  number, what one fewer a week gives back.
- A price that went up is told apart from a habit that grew: how often, and
  what one costs, now and before.
- "Should I slow down" starts with yes or no, from the budget, what came in
  against what went out, and the pace.
- One month named after "with", "than" or "against" is compared with this
  month, the same days of each. "Compare my spending with July" drew July alone.
- A chart drawn with no model to word it says two sentences, its biggest moves,
  and no longer the whole list again (`chartInBrief`).

**Find a difference** (`domain/investigate.ts`). It only ever found copies. It
now also looks for: two digits typed the wrong way round, a zero too many or too
few, money in saved as money out (and a transfer turned round), a fee left out,
and a usual bill or an often bought thing missing. These are "could be", never
counted as found.

- The fix opens the entry's form with the change filled in. Nothing is saved
  until Save is pressed.
- The bin is offered only for a copy. For a wrong wallet or a wrong amount it
  would leave the account exactly as far out.
- "Off by 15", "short by 20", "kulang ng 50" and "180 extra in Wallet B" are a
  difference and never the balance. When neither the words nor the ledger say
  which way, it asks, with two buttons.
- In the chat, the fixes for one difference exclude each other, and the same
  edit asked for twice moves the one card down instead of making a second.

**Two more alerts** (`domain/unusual.ts`), report only: spending far past
anything its own kind took before (three times the largest of eight or more, a
bill four times the largest of three or more), with the amount one zero less
when that is an ordinary one; and an entry dated most of a year before the ones
saved beside it. The question asked while saving keeps its PHP 10,000.00 floor.
"Keep #0915 as it is" quiets each of them.

### 2026-12-23, noon: the chat's view, one topic at a time, and nothing asked twice

From the owner's Coder view of that morning, and a screenshot of a chat they
like.

**The view** (`domain/chatView.ts`, `features/useChatView.ts`; rules in the
style guide 3.14e). A message goes to the top and its answer is read from its
first word. It used to jump to the end of every answer. Checked by playing
twenty scenarios in a browser at 320, 360, 390, 820, 1440 and 1912 wide, with
the chat floating and beside the Add form, and with reduced motion: long
answers, charts, cards, the keyboard, a turned tablet, Stop, a failed answer,
a long paste, a second message sent at once.

**A chart and its words are one answer.** The device drew the chart, and when
the model's words came the chart was moved into the answer and changed shape.
It is now drawn once, at the top of the answer, and the words come in under it.
Every question marks the panel busy, so none is left without "Thinking" and
Stop.

**The message box** is one line (`features/useSlimBox.ts`). What is typed is
kept (`data/askDraft.ts`) when the screen changes, a tablet is turned, or a new
version reloads the page. Turned to a wide window, the chat floats over the
screen it was opened from.

**Clear the chat** (`wantsChatCleared` in `domain/recall.ts`, `clearView`): the
button and the words do the same. With cards open it asks; after, Undo brings
the chat back.

**The topic** (`domain/topic.ts`).

- "Forget the 500k, that was just a scenario" takes the scenario out of what
  the model is sent. It had been read as a purchase of that amount.
- "Whats your say about this", "I want a full breakdown", "thats not the
  question" and "it should be higher, check again" are about the question
  before, asked again for what they want. After a month's spending they are
  about the month, never the one entry its answer named.
- The model is told what it has said already and which headings it used, so an
  answer does not go round in circles.
- An answer that repeats the question, or whose first word goes against the
  figures handed to it, is not shown (`domain/answerSense.ts`): the device's
  own answer is.

**It is there already.** An allocation or a plan asked for that is there gives
the choice: add to it, make it that amount, change that one, or leave it. A
plan said to change its price and its day changes both. "Add 3000 to the new
phone plan" was an entry for the phone bill. "New phone 15000 in january add to
planner" was an entry asked for its wallet.

**After a chart**, "add gas", "include pets too" and "compare it with gas" draw
them together for the same window (`domain/followUps.ts`).

**Find a difference** and the opinions are in the section before this one.

**Learned names.** Two lessons the app no longer uses were still listed in the
Coder view. The ones that say an old category name means a new one come from
renames made in Settings, and are right.

### 2026-12-23, afternoon: how the months ahead look

The owner's note in the chat: "it can also show future or etc like projection
etc like not trigger by by keyword or anything like it will be accurate". Of 15
ways of asking ("how will next year look", "if I have 500k salary per month,
how will that play", "in 6 months how much can I save", "will I run out of
money"), 8 had no answer without a model, and the pay was worked out as money
arriving today.

**What is read** (`domain/monthsAhead.ts`, `readMonthsAhead`): a time ahead, or
a way of living that carries on, and a question about the money as a whole. A
budget, a bill, a debt, a plan or one account named is another subject with its
own answer, and a thing only told is not a question. The changes it knows: pay
(a sum a day, week, month or year, more of it, or a share), saving, spending
in all or on one kind, a cut, a bill or a kind stopped, and something bought or
received once. "How about 40k", "what if I also save 2k", "until june only",
"month by month" and "why" carry on from the question before. "Forecast the
next 6 months" is still the forecast chart by item.

**How it is worked out** (`monthsAhead`). It starts from the spending wallets,
less what is still due, less the days left at a usual day, plus what a usual
month still brings in. Every month after it adds what comes in and goes out:
bills, debt payments and the Planner's plans from the Budget screen's own
forecast, and the rest **as the full months kept really averaged, one-off buys
included**. A usual month leaves one-offs out, which is right for one month's
budget and wrong for a year of them: added up, it promised money that never
builds up. What usual months alone would leave is said beside it. With under three full months kept there is no average, and a
usual month is used and named so.

**How it is said** (`monthsAheadSaid.ts`): the answer in the first line, a
table with the change beside things as they are, then what is counted, what is
not, and where it starts from. A saving the wallets cannot carry is said to be
one, with the month they run out. A model is handed the same figures and told
to do no sums. A message that asks this beside something else ("my budget next
month, also how will next year look") gets both (`splitAhead`).

**Line charts** keep their line and dots one size on every screen (they grew
with the chart on a tablet), and are 130 to 220px high. The chart's class name
was also that of a row of figures elsewhere, whose rules it took by accident:
it is `.fms-linechart` now.

**When no model answers**, the line under the answer says what to do ("The AI
service is busy. Try again in a minute."), never the provider's own words
(`domain/aiReason.ts`). Those are kept in the Coder view. A plan card under
the app's own answer no longer says every word of it again.

**An opinion never cuts more of a thing than it costs.** "Trim Online Buy
(usually 3,100 a month) by 18,561.39" was advised. It names what the wants come
to when cutting them all would not be enough.

### 2026-12-23, evening: a card put right by a reply, and a day that is never money

The Coder view's "Said, and nothing happened" list was played again, message
by message, and then the small findings kept from the sweeps before it, with
no model answering. What they showed, and what it is now:

**Wrong, and money.** Each of these was only ever offered on a card, never
saved by itself, but one tap from it.

- **A date read as an amount.** On an open card, "change the date to august
  12" made the entry PHP 12.00, and "august 12, 2025" changed only the year.
  `amend` in `capture.ts` read "yesterday", "last friday" and "the 12th", and
  not a month with its day. The reader an entry uses (`monthDayIn`, now in
  `dayWords.ts`) reads it here too, `withoutDate` takes a day's words out
  before any figure is looked for, and "200 on august 12" takes both.
- **A fee read as the amount.** "Change the fee of #0940 to 15" made a
  PHP 249.00 entry PHP 15.00, and "remove the fee of #0940" offered the whole
  entry to the bin. `EntryChange` has a `fee` of its own (`chatChanges.ts`).
  A transfer that gains one is filed as the Add form files it, or the fee is
  in no total: `INT-01` is exactly that mistake.
- **"Pending" read as "spending"** by the typo fixer, so "mark my last food
  entry as pending" drew a chart. The fixer was run over 10,000 everyday
  words and a full dictionary: the ones it changed are kept as typed
  (`typos.ts`).
- **"The date of my last food entry to august 12"** lost the words between
  "date" and "to", and with them which entry. They are kept.

- **Two accounts mixed up in one message.** "Lunch 120 cash and 500 wallet a
  to wallet b" was two lunches, and "transfer 500 from cash to wallet a and
  lunch 120 cash" moved the lunch too. A transfer among other entries is cut
  out first, with its own accounts, its fee and the day said for all of them
  (`movesApart` in `domain/betweenAccounts.ts`).
- **An account lent to a part that had one.** "I earned 2000 in cash and paid
  500 for lunch using wallet b" put the 2,000 into Wallet B. A part that names
  an account keeps it, and how something was paid says nothing about where
  other money came in.

- **One change of three.** "Make it 150 from wallet a yesterday" on an open
  card changed the day and dropped the rest, "to wallet b" on a transfer
  changed where it came from, "from wallet a to cash" left Wallet A on both
  sides, and "2 of them" made a card PHP 2.00. `domain/cardFix.ts` takes
  every part of the reply as it is read, each account with its side, and
  leaves the reply to the older readers when anything is left over. It also
  reads "add 20", "half of it", "the other way around", "it was a transfer to
  wallet b", "it was spent on gas" and "it was income from salary".
- **"Not wallet b, cash" put both open cards away**, and "no it was cash"
  became the card's description. Words that can only be a change to the card
  on screen (`onlyAChange`), or a value of the card's and nothing else, go to
  the card before any reader that puts cards away or describes one.
- **Notes under a card that were no longer so.** "To Wallet A instead." stayed
  under a transfer turned around since. `currentNotes` says the last change to
  each part of the card, and only while the card says it.

**A transfer needs no verb.** "500 cash to wallet b", "wallet a > savings 300
fee 15", "500 to savings bank": two of the owner's accounts, one figure and
nothing else said. It took the word "transfer", so with no model answering the
shortest way to type one got no card at all (`betweenAccounts`).

**Where is not what.** "Coffee beside the gas station" is food and "snacks near
school" is not School (`withoutPlaces` in `readEntry.ts`). "106 in food" is
still how a kind is named.

**A description reads as it was said.** "Snacks kids big park" is "snacks for
the kids at the big park" (`withSmallWords` in `learning.ts`). The key a lesson
is kept under is unchanged, so nothing learned stops matching.

**A reply to what the chat asked.** `domain/editReply.ts`: "change the date of
my last entry" puts that entry up and asks for the date, and "yesterday",
"cash", "transport", "lunch with ana" or "no fee" is read as the answer, with
the same reader a change card uses (`amendChanges`). A name on no list is said
back with the ones that are. "The last one" is the last saved, and when the
last by day is another, both are named, and its number alone switches to it.
Under any open card "change the date", "wrong amount" or "the fee is wrong"
asks the same way, and "remove the fee" or "remove the description" takes only
that off. "What is the fee of #0940" and "what was the date of my last food
entry" are answered from the entry. "Put it under transport", "file it as
transport" and "it belongs to transport" are the change "move it to transport"
is (`asMoved` in `chatChanges.ts`).

**A card put right or brought back.**

- "Replace it with 90 snacks gcash" changes the open card (`saidAgain` in
  `waitingCard.ts`); it made a second one.
- "Food 106 and transport 30 all in cash and 20 load gcash": the account is
  for the ones said before it (`oneAccount`), and a thing said first is not
  lent to a clause with its own ("food load").
- A card thrown away has "Bring it back" beside it, and "retry the entry"
  brings back the last one when nothing else was shown since.
- "Show it" under a delete or a change card shows that entry.
- "What if I skip it" and "set a plan for it" under a plan not saved yet are
  about that card (`planCard.ts`).

**Answers that missed the question.**

- "I expect 5000 on sunday, how much can I spend until then": safe to spend
  until that day, without counting the money before it is in, and what is safe
  after (`untilAsked`, `untilWords` in `safeAsk.ts`).
- "The balance is X, how much interest did it gain": the gain since the last
  interest entry is said first, with the most it ever gained at once, so money
  put in and not written down is looked for (`gainedWords`).
- "What do you think?" about one kind opens with how it stands ("High for
  you."), never with a yes or no to a question nobody asked.
- "When was the last one?" found "one" inside "Phone Plan". It is the last of
  what was just asked about.
- "Can I see my food entries" is the list "show my food entries" gives.
- "Edit the snacks category name" says Snacks is not one, and under which it
  is written.
- "Mark #0045 as pending" says an entry is money that already moved, with
  "Plan it instead" and "Move it to the bin" to press (`pendingAsk.ts`).

**How it was checked.** 2,443 sentences from every test list and the owner's
own 1,651 chat messages (kept out of the repository) were read by the code
before and after: the only ones that changed are the wrong readings above.

**Learned words, checked.** The lessons the Coder view listed as odd ("water"
is Food) came from the owner's own renames in Settings on 4 to 5 October, so
they are right and stay. Two lessons the app no longer uses are not listed.

### 2026-12-23, night again: Budget ends on one line, and small phones

Every screen was looked at from 320 to 2560 pixels wide, light and dark, with
few entries and with 955. What was put right:

- **Budget on a PC.** "Where it went" stood 200 to 540 pixels empty while five
  more kinds waited behind a button. The two stacks now use `evenColumns.ts`,
  as the Dashboard does: five kinds at least and more while there is room, and
  the rows take what is left. A kind with a limit, or one being edited, is
  always shown (`data-keep`). "Budget and your money" is a card like the
  others, "Where it came from" is a fold that looks like one, and the four
  figures of the month stand two and two or all on one line.
- "-24% of what came in" says what it means: "24% more went out than came in".
- **The Add buttons** are drawn with the app's own icons. The Debt one was a
  text symbol that each phone draws its own way.
- **Phones under 390 pixels.** The words beside the dot in the top bar are
  shown whole or not at all, never "O...", and when something did not save its
  words take the room of net worth. In Settings the group names line up with
  the rows, "Categories" fits its button, and an account's type is not "Spe...".
- Dates read "From September 1", as everywhere else.
- **Find a difference** also knows a decimal point in the wrong place: 24.70
  written for 247.00, or 1,250.50 typed with no point (`slipsOf`).

### 2026-12-24, small hours: a short message is about what was just said

The owner's note: "ai is forgetting about the topic ... it need to align with
the actual discussion". Whole conversations were typed, one short message after
another, about a chart, a list, two accounts, transfers and bills. Most short
messages had no answer without a model, or one about something else.

- **Talking about a chart** (`chartTalk.ts`). "What went up the most", "why",
  "whats the top one", "show its entries", "is that good", "by how much",
  "which month was the highest", "what about food" are answered from the chart
  on screen and the entries behind it, and never by a figure the chart does not
  hold. `withPeriodSpoken` turns "that month" and "that day" into the one the
  last answer named: "what did I buy that month" was answered with this month.
- **Money between their own accounts** (`movedAsk.ts`): how much, how many
  times, the last one, the list, month by month, and how much can still be
  moved. "How much did I move to savings this month" was answered with what is
  safe to spend. A move is grey in its chart (measure "moved"), because it is
  neither gained nor lost.
- **Several bills at once** (`billsTalk.ts`): "paid Netflix and Water" made one
  card, "paid Netflix and lunch 120" put the lunch's money on the bill, and
  "paid everything except Water" made a card for Water. Each bill gets its own
  card at its last amount, a figure for all of them is asked apart unless it is
  their usual sum, and "pay the first one", "the rest", "when is the second one
  due", "can I pay them all" go by the list on screen, in its order.
- **An order with a day to come** is a plan or a bill still ahead, never a
  payment on the Friday before: "pay rent 5000 on friday" (`planIntent.ts`).
  "Paid" and "bought" with a weekday stay in the past.
- **Two accounts in one question** are added up, with a line for each, today or
  on a day gone by, and "which has more" and "both together" go on from there.
- **What would be left**: "how much will I have after I pay 500", "how much is
  left after all my bills" (`affordAsk.ts`, `safeAsk.ts`).
- **"800 this friday"** was read as "800th" by the Planner, so a plan said with
  "this week" or "this month" after its price had none (`sumIn`).
- **A move only being thought about** (`ifMoved.ts`): "what if I move 5000 from
  Wallet B to savings", "how much will be left in it if I do", "can I transfer
  3000". The account it leaves decides, never all of them together: it said
  "it fits" while that account did not hold it. Then what each would hold, what
  it does to safe to spend, and a button for each way it can be made. "Better
  not" still has its button: advised against, never refused.
- **The button under an answer, said in words** (`buttonMeant.ts`): "do it",
  "yes please", "no thanks" or its own label. With more than one, which one is
  asked. A yes is never taken for a button when the model asked something else.
- **The best and the least** (`figureAsk.ts`): "my biggest food day", "which day
  did I spend the most", "what did I spend the least on" (fees and interest are
  left out and said beside it), and "why was my income low", which was answered
  with spending. "Why is it so high" about a month that is not high says so.
- "Delete the first" with nothing listed asks which, "delete it" under an entry
  just opened is that entry, "in all" counts every open card, and "how much did
  I save in July" is July.

The readers were compared on 4,094 messages, before and after: thirteen differ,
all of them put right. Whole conversations were run on both versions side by
side. Tests: `chartTalk`, `movedAsk`, `billsTalk`, `talkMore`, `ifMoved`,
`buttonMeant`.

### 2026-12-24: debts, limits, open cards and reasons, talked about

Conversations about debts, limits, statements and net worth, held the same
way as the ones before. Each reader is a file of its own in `src/domain/`,
with its tests beside it.

| Said | What it does now | Where |
|---|---|---|
| After what is owed: "when is it due", "is it late", "can I pay it off", "which one is the biggest" | Answered about that debt, with a "Pay it off" button that opens a card | `debtTalk.ts` |
| Paying a debt with only interest and fees left | The card opens and the payment covers them. It was refused before | `debt.ts`, `debtSentence.ts` |
| Under an open card: "how much will be left", "how much will I still owe" | What the wallets would hold once the card is added, worked out with the saving rules | `cardsAfter.ts` |
| Under a statement card: "as pdf", "as excel" | The same months and cut in the other format | `exportAsk.ts` (`inFormat`) |
| "how much did I spend in August without bills", "without food" | The sum, average, chart or share without them, and what was left out is named | `leaveOut.ts` |
| "why did my net worth change", "why did my savings go down" | From, to, and parts that add up to the change exactly | `worthWhy.ts` |
| "raise my food limit by 500" with no limit | Says there is none and offers the usual month as a button. It made a limit of 500.00 before | `limitMore.ts` |
| "how much would be left of a 2500 food limit", "am I over on anything", "which allocation is over" | The answer first, from the Budget screen's own figures | `limitMore.ts`, `allocationAsk.ts` |

Rules worth keeping:

- A limit is only ever offered as a button that opens the usual budget card.
  Nothing here sets one.
- The parts of a net worth change must add up to it. Whatever fits no other
  part has a line of its own, so nothing is hidden in rounding or left out.
- "Without bills" stays in a follow-up until another kind is asked about.

### 2026-12-24, later: the short questions left over, and a full press of every button

| Said | What it does now | Where |
|---|---|---|
| "by how much" after "am I over on anything" | By how much, and what the budget's two halves came to | `limitMore.ts`, `carryOn.ts` |
| "is that good" after what was saved | Its share of what came in, whether spending stayed under that, and a month's average. No outside rule is brought in | `savedAsk.ts` |
| "how far am I from my goal", "am I on track" | The goal's own card in Settings, said in a sentence, or that none is set | `goalTold.ts` |
| "and for august" after a July statement | August alone. "August too" and "and august" are both months | `exportAsk.ts` |
| "delete it" right after one entry was added | That entry, on a card to press. Two or more added together are still asked | `AskPanel.tsx` |
| "what was the last thing I deleted", "how much was it" | The bin's newest, never an entry that says "deleted" | `binAsk.ts`, `deletedAsk.ts`, `figureAsk.ts` |
| "pie of my spending without bills and subscriptions" | By item. The words left out no longer decide the grouping | `charts.ts` |

Checked by hand-worked sums, on an invented ledger: add, edit, delete,
restore, a transfer with a fee, income, paying a debt, a withdrawal and three
entries in one message. The chat, Dashboard, Insights and Statements agreed
to the centavo each time. The unsigned-in copy of the app renumbers by date
on every write, so a test ledger must be numbered by day first; the live
ledger keeps its numbers.

### 2026-12-24, night: renaming from the chat, and one evening of wrong answers

The owner allowed one more thing ("Allow renaming") and sent the Coder view of
the evening before with "fix all". Two notes of theirs were in it: "//fix this",
under "I want detailed", and "//the charting is so random like it show random
charts fix it".

**Renaming a category from the chat** (`domain/kindRenameCard.ts`). "Rename food to
meals" makes a card: the name now, the new one, its list, how many entries take
it, and the limits, plans and allocations that follow. Its button does what
Save on Settings does (`App.tsx`, `onRenameKind`): the same check
(`checkRename`), the same rows live and in the bin, and the same Undo, so
Settings offers it too. "Call it Dining instead" amends the card, "change it
back" or "undo that" makes the same card the other way round, and an entry card
still open takes the new name. Any other open card that names the old one is
set aside, since pressing it would bring that name back. Joining two into one,
moving one to another list, removing one and anything about an account still
open Settings.

- **The old name is still understood in a question** (`domain/oldNames.ts`),
  after a rename or a merge made anywhere. Never in a message with a figure in
  it: "120 cat food" is a description.
- **A message may hold a rename and something else**: "rename food to meals and
  transport to commute", "... and log 50 lunch cash" (`messageParts`).

**What was wrong that evening, each by its cause:**

- **"I want detailed" lost the question.** It was not on the list of ways to
  ask for more (`topic.ts`), and a question about a budget was turned into the
  current month's. The question before is asked again, with more in it.
- **Charts nobody asked about.** One kind asked about ("what are those?") got a
  chart by day and one by month over three purchases. A few entries are listed
  by number with no chart; many are drawn once, by what they went on; a month's
  spending is drawn as its split, and the months beside it only when the words
  look past that month.
- **"All bad financial decisions this year"** drew needs against wants.
  `domain/moneyMistakes.ts` goes through the months past their budget, the
  months more went out than came in, borrowing, interest, fees and the wants.
- **"Help me budget 50k a month"** had no answer of the app's, so the model
  made a split up. `usualSplit` starts from their own usual month, sets a fifth
  aside first, and never gives out more than the pay. Parts they listed before
  for the same pay are used instead.
- **"Show me my budget and where it all goes"** left out half of the budget
  (`domain/budgetBreakdown.ts`).
- **"Can I afford groceries, or do I just loan?"** led with borrowing. It leads
  with what can be done without it, by what theirs have cost. "That will break
  my budget, just what is missing" stays on the groceries and keeps inside the
  budget (`decision.ts`).
- **Two paces for one month.** The review counted the bills in its figure a day
  and the alerts do not. Both are everyday spending now.
- Smaller: "Whan can you do?" is understood; a "#word" in a model's answer is
  only its word; one question is written in the log once.

### 2026-12-24, later that night: the last open chat questions, and one person on both sides

"Finish all remaining like finish all untill all done." Every case left open
after the renaming release, and what turned up while closing them.

**Money read the wrong way round (fixed).**

- "Ana paid me 100", "Ana paid 100", "nagbayad si Ana ng 100": read as the
  owner paying Ana, money out, on a second line. Only "paid me back" was
  known. The one named is the one paying: `THEY_PAID_ME` and `whoPaid` in
  `debtSentence.ts`, held to the line there is in `debtFill.ts`.
- One person on both sides (Ana owes the owner, and the owner owes Ana), which
  the app itself sets up: "how much do I owe Ana" gave what Ana owes, the chart
  added both together, and both were listed as "Ana" to pick from, where
  picking the second took the first. Now read by the side asked about
  (`sideAsked`), said as two lines with what they come to against each other,
  drawn one side at a time, and told apart in every list (`lineLabel`: "Ana
  (owes you)", "Ana (you owe)"), on the chat's card and on the Add form.
  Pinned in `twoSides.test.ts`.
- A lender or someone who owes nothing "paid me 5000": it was a payment on the
  line, money out. It lands in the wallet now, and what it is (borrowed or
  not) is picked on the card, as with "Ben gave me 100".
- "My mom paid my tuition 5000", "Dan covered my ride 150": a Spending card out
  of Cash, though nothing left it. The chat says so and adds nothing
  (`coveredBy`). "I owe it back" makes the two cards: what is owed, and the
  spending. For someone with a debt line those two cards come at once.
- "Did Ana pay me this month", "have I paid Bank Loan yet": read as a payment
  to plan. Now what is on record, from the side asked about (`debtTalk.ts`).
- "How much do I owe Mom", with a settled On behalf line and an open debt:
  "settled" stood for both. Every open line with that name is counted, and
  money on someone's behalf is never set against a debt.

**Questions that were read as something else (fixed).**

- "Which wallets do I have", "do I have a wallet called Gcash", "what do I
  have" were weighed as a purchase, since "have" is also said of a coffee
  (`HOLDING` in `decision.ts`). What is on their lists, how many, whether a
  name is there and which account holds the most: `haveAsk.ts`. A list a screen
  already lays out is asked for in the words its own reader knows, so one list
  has one answer.
- "Food per month", "show my food by month", "transfers per month": a chart of
  it (`byMonthQuestion`). With a figure it stays a limit or an entry.
- "Transfer 500 from the first to the second", after an answer that listed the
  accounts: those accounts, in that order (`placesAsNames`).
- "What is in it", "break it down", after a usual month: each kind's part over
  the same full months, adding up to the centavo (`usualMonth.ts`).
- "Is saving 30000 this year good", "how much should I give my sister every
  month": held to what their last three full months leave over
  (`monthlyRoom.ts`). No outside rule is brought in, and what is right to give
  is left to them.
- "And in July?", "and my savings?", after why their net worth changed, stays
  the reason; "how much more do I need", after a goal, stays the goal
  (`carryOn.ts`).
- "Do it" with nothing to press was read of the entry or the chart above it.
  With a model it is the model's; without one it says that nothing is waiting
  and what can be said instead (`goesAhead`, `NOTHING_WAITS`).
- "Parking 50 cash" is asked "PHP 50.00 from Cash for parking. Which category
  is it?", never "What was it for?" (`saidWhatFor`).
- "How much is left of it", after allocating to a kind without a name of its
  own, is about that allocation. A tie for the most in a month names every
  month. A plan's change card says "Pay by, new" and "Amount, new".

**Looked at and right.** Every button on Settings, on a phone and a PC;
nothing on Add scrolls inside itself at four PC window sizes with the AI on;
the sync run (entries made in the chat, then checked on every screen).

### 2026-12-24, the last one: how they keep to their budgets, and a question asked again

From the owner's Coder view of the morning: "do I always exceed my budget, is
something wrong with my discipline, give me a breakdown and your verdict" drew
the month's spending by item, named only some of the months over, and gave
no verdict. "That's a question, read it" was told nothing was saved, and "I
want a longer answer" was turned into another question with three charts.

- **`domain/budgetRecord.ts`** (new). `readBudgetRecord` hears the question in
  any words: always, how often, which months, ever, discipline, "bad at
  budgeting". Never one month, one category's limit, or a budget to set.
  `budgetRecord` holds every full month that had a budget to it, and gives each
  month over one reason, in this order: the budget was under a usual month
  (`low`), one payment is as big as the overrun (`one`, its days added back
  together), or the everyday spending ran higher (`daily`). The verdict is a
  count of those reasons, so it can be checked. It also says which of the
  months took more than came in, and which had their budget raised when it was
  nearly used up (`budgetRaise.ts`).
- **What to do about it** is read from the same months. When more goes out than
  comes in, the budget suggested is what comes in, never what is spent.
- **Its follow-ups** (`recordFollow`): "why", "which was the worst", "which
  came closest", "am I getting better", "what should I do", "and in 2025?".
  "Why" alone used to open one entry the answer had named.
- **One chart**: the months against their budgets (`buildBudgetChart`), and the
  words beside it do not list those figures again.
- **`domain/answerWhole.ts`** (new). `withWholeTable` puts the app's table back
  when a model's answer left rows out of it: in place of its short copy, or
  above its closing advice. Asked for with `whole: true` in `aiFirst`.
- **A question asked again** (`asksAgain` in `topic.ts`): "that's a question,
  read it", "try again, that's a question", "answer it properly". The question
  before is asked again as one that was missed. "Just asking" and "not an
  entry" still only turn a card down, and "try again" after a picture is still
  the picture.
- **"I want a longer answer"** stays on the question it was said about. For one
  category it adds every entry and the months, where it gave the same answer
  again (`kindInFull` in `habitsAsk.ts`).
- **A habit is not a purchase** (`looksBack` in the new `domain/habitFact.ts`).
  "When do I usually get paid", "do I eat out too much", "which wallet do I use
  the most" and "do I use Wallet B at all" were all weighed as something to buy
  ("It depends on the price"), because paying, eating and using are words of a
  decision too. A decision is about something to do; these look back. The pay
  day, weekends against weekdays and whether an account is used are answered
  there, the account used the most in `haveAsk.ts` (kind `used`), and the rest
  in the words a reader already knows (`habitQuestion`). "Do I have enough for
  my bills" was looked up as a bill called "Enough for my".
- **The basics, worked out here** (`habitFact.ts`, `savedAsk.ts`), after a sweep
  of 48 everyday questions: savings month by month with a tie said as a tie
  (`readSavedMonths`), what came in on a day or in a week, who paid back, the
  total of the last few entries, a bill against its own past, more money than
  before (sent to `worthWhy.ts`), and money wasted (`moneyMistakes.ts`).
  "How many days since my last salary" used to be how long the money will
  last. "And my electricity" and "and last week" carry on from these
  (`carryOn.ts`, shapes `billMoved` and `came`).
- **A list name in the singular or the plural** (`nameSaid.ts`): "grocery" is
  Groceries for every reader, put in once in `plainAsk`. Only after a word a
  name follows, so "can I drink it" never becomes a kind called Drinks.
- **"Delete it" straight after an entry was added** is that entry, whatever
  card was left open further up. It put the older card away and left the entry
  (found by random runs, 125 pressed actions on a PC and a phone; every figure
  in the chat, Dashboard, Insights and Statements matched sums kept apart from
  the app).

### 2026-12-24, after that: every `//` note, replayed

The owner asked whether everything had really been seen, their `//` notes
included. It had not. The notes in their Coder views and backups since 31
August were gathered (259 of them) and the message behind each one was sent
again to the live version, on their own rows, outside the repository (226
scenarios). Most were right. About thirty were not, and are fixed here. The
tests are in `notesReplay.test.ts`, `plainQuestion.test.ts` and
`shorthand.test.ts`, with invented figures.

- **`domain/shorthand.ts`** (new). `amountsWritten` reads "10k", "1.5m" and "20
  thousand" as the figure, once, before any reader. Each reader had its own
  idea of it and "10k" could be ten pesos. Things measured (a 4k monitor, ran
  5k) are left alone.
- **`domain/plainQuestion.ts`** (new). Everyday questions no reader knew: a
  credit line draw by draw, what the month will end at, betting and coins, an
  emergency fund, spending everything, sharing out the money held now, "based
  on balance not budget", and income beside debt. "Usual month" and "usual
  day" come from `budgetAdvice` and `setAsideFor`, the figures the rest of the
  app shows.
- **Entries**: the way back of a transfer in one message (`followed`), a rail
  with nobody named (InstaPay, QR Ph) as money sent to someone else, a sum
  that is partly theirs and partly held for someone (`sharesApart`), "just
  make it random" at the end of a longer message for the last entry only
  (`withoutAside`), and "I also paid" with the account of the one before.
- **Edits**: "its not food its transport", "the 1400 is a withdrawal not food"
  and "replace X to Y" are edits (`asPlainEdit`). A word that is not a
  category offers the near one, a new one, or the description. "Add the last
  repair entry again" copies it (`copyEntry.ts`).
- **Charts**: this month against the same month last year; three months named
  one by one, and never the ones between (`monthsListed`); two accounts named
  together (`accountsNamed`, which also knows an account without the brackets
  in its name): "compare A and B spending" drew one of them. A month with no
  budget is left out of a chart against the budget, and the chart says so.
  "Show me that in trend" is the question before it, never the one entry its
  answer named. "Is it a trend?" is a question.
- **Income by its name**: "how much is my allowance this year" was looked for
  in the spending. A kind only income uses is what came in (`incomeOnly`).
- **"Paid all my bills", then the figures**: each is matched to what the month
  has recorded.

- **Amounts in words** ("a hundred and twenty pesos", "two hundred and fifty
  more") are figures for every reader (`moneyInFigures` in `numberWords.ts`):
  in a long message one of four entries was missing. What the bank charged for
  a withdrawal or a transfer is that entry's fee (`chargedOnTheMove`).
- **"And spent it all on groceries"** (`spentIt.ts`): "it" has no figure, so the
  second entry was lost without a word. It is said again with the figure and
  the account the first one landed in. The same for "gave it to", "moved it to"
  and half of it. Never when somebody else spent it.
- **A card's balance counts the cards above it.** "This puts Cash at −₱600.00"
  left out the withdrawal waiting right above; and two cards of ₱200.00 and
  ₱300.00 on ₱400.00 each looked fine alone. `checkDraft` takes `above`,
  counted in the balance and nothing else, and the warning says "With the cards
  above it".
- **The buttons under an answer are kept with it** (`NextSteps` in `chat.ts`).
  After a refresh "press it here" had nothing to press. They are written in the
  `chart` field beside the working, inside the bound the rules already set, so
  `firestore.rules` is unchanged. Photos are still never stored: what was read
  off one comes back, the picture does not.

What a replay cannot show: the real model's own words, photos, and the live
site. Those need the owner's phone.

### 2026-12-28: the small model and the app as one, and a month told whole

From the backup of 27 December. Every failed conversation in it was replayed
on the owner's own ledger before and after.

**The model understands, the app works it out, the model writes, the app
checks.** The small model used only to sort a message. It now also says a
short, misspelled or leaning message again as one complete request (`ask` in
the `route` task), in the same call, so it costs no more round trips.
`domain/understood.ts` holds that against what was really said and refuses it
when it carries a figure, a name, a month or a year nobody said, drops one
that was said, loses a "not", or turns a question into something to do. Only
then do the app's own readers run on it, once, and only for questions, charts
and files: nothing that changes the ledger is ever done on the model's
wording. Refused or empty, the message is read as it was typed. The rest was
there already: worked figures go to the model, and what it writes is checked
against them, with one second try that is told the exact error.

**New answers**

- `domain/monthMoney.ts`: a month planned on the money said to be coming in
  it. Each income by name, everything already due in the order it is due with
  what is left after each, then needs before wants. "No, I mean ..." puts the
  incomes right; "break it down" gives the whole of it. A button opens the
  usual budget card.
- `domain/incomingEffect.ts`: what money not in yet would change: what it pays
  first, the figures now and with it, and the month they named. A question
  about money to come never makes a card.
- `domain/monthStory.ts`: a summary of everything is the month told as one
  story whose sums meet: what the wallets held, what moved, what they hold.
  "I mean this month" narrows the question before it.
- "Show it as a pie" under a picture drawn from an answer is the same figures
  in that shape, and "what about November" under a summary is that month's.
- The same month asked for again straight after is the calculation behind it
  and what would close the gap (`monthMoneyWorking`), never the same answer
  twice. Money said to come in a later month is that month's income.
- "How can I budget my money next year" is the months ahead with a monthly
  budget first, never last year's spending against its budget.

**Put right**

- Money added to a safe figure that had stopped at zero called it free while
  the wallets were short. Four answers did it: money coming in, an allocation
  skipped, savings moved to a wallet, "if I had not spent yesterday". They
  now start from the wallets less what is due, below zero or not.
- A figure said loosely beside a picture belongs to the picture's row, with
  the kind asked for; a typed purchase is never put on the picture's account;
  a credit line's own balance over what was drawn becomes the card's fee
  (`domain/besidePicture.ts`).
- "Set January's budget", said in December, is the January coming.
- A kind called Unknown can be exported, listed and charted like any other,
  "all my <kind>" is the whole ledger, and "I want the entries" after a
  figure lists what is behind it.
- A list that holds old records kept as not counted says how many its total
  leaves out, and why (`sumsOf`).

### 2026-12-28: the Database's filters, with any two dates

The owner: "i cannot filter a custom date etc. Fix the logic". Date and Year
were two filters that knew nothing of each other (This month beside 2024 was
always empty), a kind of spending could not be picked at all, and a list
emptied by a wallet or a year offered no way out.

- One rule set, `ledgerFilter.ts`: Type, Date, Category and Wallet. Date holds
  the near days, **Custom dates** (From and To, either one open), whole years
  and months, and only those with an entry in them.
- Category reads a row the way the custom statement does (`claimsOf`), so a
  fee inside a transfer is under Transaction fees. Old records no total counts
  are listed apart, as "Food, old".
- Counts on Category and Wallet are over what the other filters leave. A type
  with none of the chosen category drops the category.
- An empty list says what is on, how many there are on other dates, and offers
  both ways out.
- Edit and back finds the list as it was left; going anywhere else starts
  fresh, Needs review included (it used to stay on).
- "And 12 more" under a list in the chat opens the Database on that same set,
  and the assistant is told what the filters are.
- `DayRange.tsx` is the two boxes, here and in Activity. A year being typed
  ("0002") no longer swaps the boxes under the hand.

### 2026-12-28: every note in the chat replayed, and what still failed

The owner asked for every "//" note ever left in the chat to be really fixed. All 310 of
them (268 different texts, about 236 messages) were sent again to the current code, in
order, on the ledger of their own day. What still failed is fixed here.

- **A pasted list gets one answer a line** (`domain/lineAsks.ts`, `sendLines` in
  `AskPanel.tsx`). Two to 25 lines that each ask, order or tell something are sent one after
  another, each with its own answer or card. A list of entries, a pasted card, and a question
  with its context under it stay one message. A long paragraph of several questions is split
  the same way. `questionList.ts`, which sent a list whole to the model, now only gets what
  this refuses.
- **The budget talked about** (`domain/budgetTalk.ts`): the budget a month started with, when
  it was raised and by how much, the most it can be, undoing the last change, "the same as
  this month", "exactly what I have spent", and moving an amount between the two tracks. Each
  change is the usual card; nothing is set by the chat.
- **Costs on their own periods** (`planRate.ts`, `scenarioCosts`): a price paid once, a cost a
  week and one every 3 to 6 months are each worked out on their own, ranges kept, and held
  against a usual month.
- **Questions with one worked answer** (`domain/askedFigures.ts`): how much is really theirs,
  what a debt is made of, which plans safe to spend counts and why the others are not, income
  and spending over two periods, why one kind moved (how often, and how much each time: the
  two add up to the change), whether a figure is a lot by their own months, what a month ahead
  will take, the months an estimate stands on, today against a usual day, whether a month is
  worse or only not over, and whether a plan can be paid by a day.
- **A card pasted back in is a card** (`domain/pastedCard.ts`), never seven transfers.
- **Names.** An account's short name is the open one's when closed ones share it
  (`customAsk.ts`). An allocation asked for by a name nothing goes by is said to be none
  (`unknownAllocation`), instead of showing another one.
- **"I just added"** looks only among the newest eight entries. A day that has not come is
  refused with the reason. "That plan" with none named asks which, with a button each.
- "Today's safe to spend" was turned into "safe today to spend" by `periodPhrase.ts`, so
  nothing knew it. It is one name now.

Not possible here, and said so to the owner: the real AI model, real photos and the live site.

### 2026-12-28: ten hard questions, answered whole on the device

The owner put ten hard questions to the live chat and sent back what came. Eight were wrong. In each the model was handed nothing worked out, or the wrong thing, and wrote around it.

| Asked | What was wrong | Now | Where |
|---|---|---|---|
| A month in date order, the first day short | A day beside figures that said another | Walked by the device: money in, bills, debts, plans, what is left after each, the one thing to move, what it rests on | `dayWalk.ts` |
| A payment partly for someone who will pay it back | Their part became a plan, so the wallet would read too much | Two cards, one spending and one On behalf, from the same wallet | `entrySums.ts` `readSharedPayment` |
| "Don't delete it, just imagine it" | A cut sentence, how to delete, next year's month | The month with and without the kind | `withoutKind.ts` |
| Does this budget add up, fix it | Two different budgets in the words and the card | One worked budget, the card made from it | `budgetFits.ts` |
| Seven messy lines | Lessons about one line put on all, a wallet guessed that was "forgot from where" | Each card reads its own words, a forgotten wallet is asked for, "150 wait no 115" is 115 | `verify.ts` `ownWordsOf`, `forgotWhere.ts` |
| Five follow-ups in one paste | Answered as one | Each sent in turn, with the kind and the year kept in mind | `kindTalk.ts`, `lineAsks.ts` |
| Doubles, odd dates, fees with no transfer | Two amounts called a double, numbers that did not open | Found by rule, listed by number, nothing changed | `recordLook.ts` |
| A goal with conditions | The account they said not to touch was counted | Kept out, judged on what the last six months really left | `goalUnder.ts` |

All of them go through `workedNow` in `AskPanel.tsx`, which is asked before a message is cut into parts or read as an entry. To add one: a pure reader and a pure answer in `domain/`, a line in `workedNow`, and a test in `workedAsks.test.ts`.

- **Two rows under one number** (a purchase on credit and its fee) opened nothing when pressed. The number opens the purchase now (`entryRefs.ts` `mainOfPair`).
- **An answer never shows "Entry:" or "Plan:" lines**: they are for the app, and are read into a card or a button (`answerCommands.ts` `withoutOrderLines`).
- **Tables in the chat stack when they do not fit.** Measured in the box they are in, not by the window, because the floating chat on a PC is as narrow as a phone. Chart rows follow the chat's own width for the same reason. Checked from 320 to 2560 wide.
- The real model, real photos and the live site cannot be tried from the build machine. The questions were replayed on the owner's backup with the model off, and the list of seven with a stand-in.

## 2026-12-28: the chat reasons before it answers

"Try to fix reasoning." What the owner's own record of the chat showed, and what was done:

| Fault | Now |
|---|---|
| Every other AI job wrote a line of `reasoning` before its answer; the chat, with the hardest questions, went straight to the answer. | The chat's reply is `{"reasoning", "summary"}` (`shapeFor`, `functions/api/ai.ts`). The working names what is asked, every condition set, and which figures settle it. It is dropped on the server and never reaches the app. A question for one figure skips it. |
| Gemini was always told to think at `low`, and the strong model was cut off at ten seconds, so the small one answered most decisions. | `needsThought` (`domain/answerDepth.ts`) marks a decision, a what-if, a why, a budget or a pushback, sent as `think`. Those get `medium`, 15 seconds a model, 13 seconds of waiting for the stronger one, and 21 in all, inside the app's 25. |
| A second look replaced a full answer with "Sure, I've read it": it held no figure, so it held fewer untraced ones. | `thinner` and `onlyListened` (`domain/answerSense.ts`): a second look that lost the figures or most of the words is not used, and a first answer that only listened is asked again, then the app's own working is said. |
| "That's a question, help me", "I repeat", "think again", "so what?" went to the model bare. | `aboutTheTalk` (`domain/topic.ts`): a message is about the conversation only when **every** word of it is, so one kind, account, person or figure makes it a message of its own. The question before is worked out again for it. |
| "You forgot my bills" lost the question it was about. | `putsRight` and `amends`: the question before stands, with that in it. |
| "Why is it so high" and "is that a lot" after a month's food explained the one largest entry. | `asksOfTheSize`: about the month's figure, its cause or a view of it. |
| "What do you think of my spending in" a past month was answered with a forecast for a year later. | It is their view of a month, never what one will take (`asksWhatAMonthTakes`). |
| "No, I mean the other one" after a list drafted a spending card for a bill with "other" in its name. | `pointsAgain` (`domain/followUps.ts`): a place in the list opens that row, and "the other one" is asked which. |
| "Too long", "in simple words" with no model said the model was not working. | `inShort`: the lead of the last answer. |

`functions/api/reasoning.test.ts` runs the whole request with only the sign-in check and the provider stood in for. The real model was not reachable from where this was written.

## 2026-12-28: one very hard question, and what it broke

The owner asked for one very hard question made from their own backup. It was:
which kinds went up from October to November and came down in December, with
three kinds, bills and fees left out; what the largest of them would have
saved at October's cost; and whether that pays off a debt. It was worked out
apart from the app first, in a separate script, and then asked in the chat.

| What went wrong | What it was | Now |
|---|---|---|
| It answered "What does the wallet really hold?" | "Dont count bills" was read as money counted, and a lender's name as the wallet it starts with | `investigateAsk.ts` hears neither. "I counted my cash and it is 300" still opens it |
| Nothing could answer it | No reader for kinds that move a certain way over months | `kindPath.ts`: the months, the kinds left out, the one meant, the saving, the debt. Each part is read by itself, so a question may have only the first |
| "Think again" printed the app's own instructions to the model | `partsWorked` was used as the answer when no model replied | It has a plain form for that, and a question asked again goes through `workedNow` first |
| Three short questions in one message: two never answered | The reader for the last one took them all | `plainAsks` in `lineAsks.ts`: two to four questions that each stand alone are answered one by one. One that leans on another stays whole |
| "How does today compare to a usual day?" gave "compare comes to 0.00 a day" | "compare" was taken for a thing bought | Read as today against a usual day |

An answer whose every part was worked out by the app (`whole`) is now held to
that working when a model says it: the verdict, every amount, and at least one
of the figures it opens with (`offWhole` in `answerWhole.ts`). A made-up reply,
"5,000.00 saved and that is enough", had stood over the app's own right table.
When it does not hold, the app's words are the answer. The second look is held
the same way.

The owner then asked it on the live site. The model's figures were all right,
but it had spelled the table out as a list, two lines a row on a phone.
`withWholeTable` now puts the app's table back in place of such a list, only
when every row is there with its own figures, and `withSigns` writes "A minus
B equals C" with its signs.

A kind that cost more but did not move that way is named under the table, since
it is the easy wrong answer. Tests: `kindPath.test.ts`. The 263 kept answers
are unchanged. The real AI model was not tried: this sandbox cannot reach it.

## 2026-12-28: a button that is pressed asks first, and answers are laid out

Owner: "Add validation to all buttons to avoid accidentally clicking like
everything in ai etc", then, on two live answers that were plain sentences,
"Add ui to this. Overthink some ui scenarios also fix reasoning etc".

**Buttons.** `useAskFirst` (`components/Confirm.tsx`) gives a press handler
that asks, names the thing, and runs the action once after a yes. The window's
own confirm button ignores a press in its first 350 ms, so the second half of
a double tap does not answer for the owner. The words are in
`domain/pressQuestions.ts`. In the chat it is on Add, Add all, Discard, Skip,
Teach, Apply, Put back, Move to bin, a debt's and a settlement's own buttons.
Outside it: a plan opened again, an entry kept in the Database, a name put on
the list or forgotten in Settings, and Discard on entries that could not be
saved. Restore asked already. Buttons that only open, show or save a file do
not ask, and the Add form's own Save stays one press: it is filled in by hand
and the owner wants it quick.

**Entries over the budget** (`domain/overEntries.ts`). "Show me some over
spending entry" was answered with one meal that happened to be in the month.
It has an exact answer: the budget runs out on one entry, and it and what came
after are past it. Bills are left out, a trip spread over its days is listed
once, and a borrowing is listed for its charge only. When the model names only
some of them, `withWholeEntries` puts the list back, and the app's opening too
when the model's has none of its figures.

**What needs attention** (`domain/attention.ts`) is one ranked list: the
bell's findings, plus nothing being safe to spend and a payment due within two
weeks. "Just show 3 crucial" is the first three of it, with the AI on or off.
A bare "just 2" is read that way only right after the list.

**Entries are always laid out** (`domain/entryLayout.ts`, "Overthink all
scenarios that entries need to be in layout"). Every answer passes through one
step that finds its entries and draws them as rows to press, with what was said
of each under it: a line with a number, a line with only an amount and a day,
several on one line (the line's name becomes a label), lines with no list mark,
a table of entries, a name with "Date:" and "Wallet:" under it, and a sentence.
A sentence gets rows when it names several, or is the whole answer; one number
in a long answer stays a button in the words, and nothing is added while an
answer is being written or where a card with the entry stands beside it. An
entry is never guessed: its number names it, or its exact amount and day belong
to one entry only. A table that compares, with more than two things said of
each row, stays a table.

**Questions about entries asked in passing** (`domain/plainEntryAsk.ts`) are
answered with the entries, with the AI on or off: "did I buy gas this month",
"the last 3 things I added", "which bills did I pay", "transfers with a fee",
"the biggest fee", "what did I borrow", "why is my food so high", "compare my
two biggest purchases", "open the database for food this month". A search that
says when ("entries from Burger Palace this month") keeps to it: it listed
every year.

**Points** (`components/Rich.tsx`). A list of named points is drawn with each figure beside
its name, and pressed to open its screen (`domain/answerPoints.ts`). A figure
that is half of a comparison is not shown alone. A date written as 2027-01-06
is shown as January 6, 2027.

## 2026-12-28: a press lands on what it is about

The owner pressed "December spending" in an answer: "I clicked this and
redirected and then nothing. Like i dont know what to look at". The press
opened Budget at its top and said no more.

- `domain/landing.ts` works out where a press lands, most exact first: the row
  that carries the name, then its part of the screen, then the part the screen
  is mostly about, which is always there. Parts are marked `data-land` (`land`
  on `Card`). `features/landingTarget.ts` finds the element; `App.tsx` scrolls
  to it and outlines it for six seconds (`.fms-landed`).
- One path for all: points in an answer, "Open Budget" under one, "open the
  budget" typed, and the bell, whose own search it replaces. A place that opens
  one thing of its own (a plan, a statement, a list of rows) keeps doing that.
- Debt opens the debt that was named. A point that names a month opens Budget
  on that month. "Needs review" opens that list. A person under On behalf is on
  the Dashboard.
- A screen opened from the chat says what it is showing in the top bar, and has
  "Chat" at its left, which goes back to the same place in the conversation.
  On a phone it is the step Back takes. Going elsewhere ends both.
- "How much is my short fall?" (`domain/shortfallAsk.ts`) is answered from the
  wallets against everything due. The budget being past is said last, apart,
  and the two are never added.

A new card worth landing on gets a `land` name in `LandPart`, and a line in
`PARTS` for the words that mean it.

### 28 December 2026: the bell, and forty questions it could not answer

The bell (`domain/bellTarget.ts`, `components/Notifications.tsx`):

- What was cleared came back the next day, because "4 days left" was part of
  what was compared. Each finding now leaves a note (level, money, words
  without their dates) and is news only when it is worse, a quarter larger, or
  the same thing in a new month.
- Cleared is kept in settings (`bell.cleared`), so it holds on every device and
  after a refresh. **`normaliseSettings` lists every part it keeps: a new
  settings field has to be added there or it is dropped on the next load.**
- The first sentence is shown whole, with More for the rest. Clear has Undo.
- Money borrowed for wants was reported twice. It is one finding.

The chat, new readers, each asked in `askedNow` (AskPanel):

| Module | Answers |
|---|---|
| `dueAsk.ts` | What is due in the days asked about, the next one, what to pay first, whether the bills can be paid, the biggest bill still running, what was missed |
| `debtNowAsk.ts` | Pay now or later, whether there will be enough on the day, what is left after, the smallest payment (never made up), when it is cleared |
| `moneyNowAsk.ts` | The next pay, the last one, who pays most, spent since pay (one kind too), a day until pay, earned against spent, bought most, best and worst month, whether savings grow, what stopping a kind frees |
| `budgetSays.ts` | The budget against safe to spend, and when it starts over |
| `meantAs.ts` | The same question in other words, handed to the answer that exists |

- Pay still to come is only ever an "if": it is named, never counted as held.
- "This weekend" with "did", on a weekday, is the weekend that was.
- "Find 723" searches amounts as well as words.

### 28 December 2026: replies about open cards, asking when unsure, and the lag

What the owner reported: a kind said plainly was ignored, "that is all Wallet B"
made a new card, no question was asked when an account was only guessed, adding
a card froze the phone, "Skip it" asked about discarding, the trail said a name
was changed without saying from what, and a budget "from my income" was the
month raised to what it had already spent, twice.

| Module | What it does |
|---|---|
| `domain/aboutCards.ts` | Statements about cards: "this is all yesterday", "this is Pets, not Water", "all Wallet B but the 90 is cash". `tellsCards` reads a reply about open cards, `liftTold` takes the statements out of a message of entries |
| `domain/whichPaid.ts` | One question for every card whose guessed account cannot hold them, with what each account has. Worked out from the open cards on every draw, never stored |
| `domain/budgetRedo.ts` | A budget from income: a month with nothing free stays as it is, and the month ahead is planned from a usual month's income |
| `domain/keepRows.ts` | The database's echo of a save keeps the same list, so nothing is worked out twice |

- **A statement is not an entry.** It changes the cards it means and says so in
  one line. An account name said exactly wins over a kind that starts with the
  same word. A card already saved gets the usual change card, never a silent
  edit.
- **Asked only when it matters.** A guess the account can cover stays on the
  card. One that cannot is asked once, with buttons; "Skip" keeps the guess and
  is not asked again. Typing the account answers it too.
- **A press answers first, and the work follows.** `ConfirmDialog` starts to
  fade, then the save runs after the next paint (`afterPaint`). Findings read a
  deferred copy of the ledger. `covers.ts`, `dates.ts` and `useAi.ts` no longer
  work the same thing out on every draw. On a phone slowed five times, the
  longest freeze after "Add to ledger" went from about 2 seconds to about 0.6.
- The words of a question are the words of its button: "Skip this card?" and
  "Skip it". Both kinds of card left out read "Not added:". `cardAgain.ts` still
  reads the older "Discarded, not added:".
- An edit now records the old and new category, description and notes when they
  changed (`describeEdit`, read back by `activityRead.ts`). Lines saved before
  this cannot say it.
- A raise is never offered to exactly what is spent, and one answer never holds
  two budget cards for the same month.

### 29 December 2026: money that only passes through

The owner asked whether the system can hold this: somebody sends money into
one account for somebody else's gift, sending it on from there costs a fee, so
the owner gives their own from another account and pays the fee. The ledger
could (two On behalf movements, spec 5.6.1). The chat could not read it, and
answered with a statement, a withdrawal or a hunt for a difference.

- **`domain/passedOn.ts`** reads the plain story: who sent it, for whom, and
  that the owner passed it on. All three have to be said.
- **`domain/passedStory.ts`** reads the ones like it, asked for the same day:
  an errand with the change kept, returned or still held; several people
  sending, several receiving, two accounts; the owner's own gift on top; a
  share or a tip for the owner; a wrong send returned; pay received through
  the owner's account; given first and paid back after, or still to be. Each
  movement is one card on that person's line. A "what if" gets the table and
  no cards.
- **`tellPassedOn`** in `AskPanel` runs before the readers of single entries.
  It also takes the second half told later ("I gave it to my lola, 300 + 10
  fee") against money held or a card still open, and a correction while the
  cards are open ("the fee is 15 not 10", "I gave it in cash"): `amendStory`.
- **A person new on several cards is one person.** The first card saved gives
  the others its line, and Add ready adds the person once.
- **A bug under it, older than the request:** passing on more than was held
  was split by rule D2 into principal and interest, so the rest was booked as
  the owner's interest spending while the card said they were owed it. Money on
  someone's behalf has no interest in it: it is one row now, and `checkDraft`
  says what is held and what will be owed. The historical ledger has no such
  row, so no documented figure moved.
- **Another, found on the way:** money in from somebody whose line is on the
  other side was turned round. A father who owes for a bill and sends money for
  it was carded as money lent to him. `onTheirLine` (`debtFill.ts`) keeps the
  money going the way it went, on an open line and on an archived one.
- "I gave my grandmother 500" asked which of the owner's accounts it went to:
  a grandparent, niece, nephew or godchild is a person now, as an aunt was.
- "Passed on" in a person's answer added the fee to the amount: it says the
  fee apart now. An On behalf card in a list of cards says Received, Given or
  Kept, since the two halves of one story read as a repeat.
- **Nothing in the message is lost.** A figure that is not part of the story
  means another entry was told with it: the story is carded and the rest is
  read by itself (`storyAmong`). Checked against about 24,500 messages from
  the tests and earlier sweeps: it answers only the ones about money for
  someone.
- Left as they were, on purpose: a parent's money for "our" rent (whose bill
  it is was not said), a friend's share of a meal (money back, not an errand),
  and cash swapped with a friend for the same amount in a wallet (a withdrawal
  through them).

### 29 December 2026, later: a word is not a request, and only what is held is kept

The owner's own sentence ("my mother send me ... in one account") was answered
with a statement of that account before the release above reached the site. The
release read it, and the cause underneath was still there for other sentences.

- **"Send me" and the words for a file.** `wantsStatement` answered with a
  statement for one word: a friend who "send me 300", printing a thesis, a
  file case, an excel class. `domain/toldMoney.ts` decides by what the
  sentence does: money told as moved, with its figure, is an entry, and a file
  or a chart is made only when one is asked for. `domain/saidNow.ts` reads
  "my mother give me 500" as gave, unless it is a habit or an if.
- **The model's sorting is held to the same rule.** A telling sorted as an
  export, a chart, a delete or an edit is still an entry. Corrections and
  answers to a card keep their place.
- **Borrowed from a person** was filed on the only credit line, in nearly
  every wording ("my sister lent me 200", "borrowed 200 from ana", "pinautang
  ako ni kuya", which was also read backwards). `lenderIn` (`debtFill.ts`)
  finds who lent it. An unnamed lender is asked about.
- **Kept as yours only for what is held.** With the owner's own money given in
  place of the money sent, saving it as kept counts it as income twice. It is
  refused now, in the form and on a card, and the form lists only people whose
  money is held. The answer says "nothing more to record", and the model is
  told the line is finished.
- The Item column on a PC names the person on a row saved with no item. Two
  cards added together no longer both say the same record number.

### 30 December 2026: what a credit line has left, and what a name is tied to

**A credit line.** The owner put their lender's app beside the Debt card: the
card took the fees out of what could still be borrowed, the lender does not.
`domain/creditLimit.ts` now counts only what was borrowed (spec 5.6.6 D3), and
because every screen, the bell and the chat read `creditRoom`, all of them
moved together. A line may say its lender counts interest and fees too. The
old stored value `"owed"` was the form's own preselection, never a choice, so
it is read as the default. The card shows the parts of what is owed and of the
limit, and the due date is set right where the notice about it stands. Nothing
is written for one bank: every line has its own limit, rule and dates.

**Names and archiving** (`domain/connected.ts`, `features/Connected.tsx`).
Rows name accounts by name and debts by id, so a rename has to reach every
place a name is kept. Before anything is changed the dialog lists what is
connected: entries (the bin counted), plans, allocations, goals inside, lines
paid from it. What was wrong and is fixed:

- A debt could be archived with money still on it, and then nothing reminded
  anyone. It now says what is left and opens the entry that settles it. One
  archived that way before is a finding in the bell, with "Open it again".
- A debt line, a person and a goal could not be renamed at all.
- Renaming an account gave it a new id, and goals inside it lost it.
  `mendLinks` puts back the ones already lost, on load.
- Changing the account of a debt wrote the bank's name over the person's.
- An open card, a draft, an Undo and a saved statement kept the old name.
- Deactivating an account did not say what still used it, and Remove did not
  look in the bin or at open plans.
- Changing a line to or from On behalf changes how money written off counts
  (5.6.1). The dialog now says how much and which way (`formChangeSays`).

**In the chat**, "archive my Pay Later" and "rename Dan to Ben" are read by
`readLineAsk` (`domain/settingsAsk.ts`). Nothing is changed from the chat: it
says what stands in the way or what the name reaches, and opens that row. The
longer name wins, or renaming a credit line would have offered the account
whose name it starts with.

**Every use of a line, run through** (owner: "run every scenario of those and
how can they be used"). `creditLife.test.ts` lives 400 invented lines, 24 steps
each (borrow, fee, pay, part pay, pay past what is owed, waive, limit up or
down, rename), and holds every reader to one set of figures. What a second
lender turned up:

- `domain/lineTalk.ts` answers what is about to be done with a line: which one
  to use, whether a sum fits, what a part paid leaves, what not paying means,
  one line paid with another (two entries, one button), two lines made one, a
  new line opened. The device works it out, the model words it. A penalty, a
  rate or a smallest payment is the lender's to give and is never guessed.
- A new card's limit was read as the month's budget, and "undo the archive of"
  a loan offered to bin its entries. Both now go to the line on Settings.
- "Is my Pay Later limit reached?" is about the line, and "how much more can I
  borrow?" adds every line up.
- "Add a new loan from Ana 2000" is borrowed from Ana (`asHappened`), never
  filed on the only loan there is. "Dan paid 2000", when Dan owes it, is money
  coming back. What Dan paid for something is asked, not guessed.
- A term loan is due on the due day set for it, and its last payment is
  whatever is left, so no centavo stays owed for good.
- More paid than was owed covers the next fee, then the next borrowing.
- The model was told a bill was "due by the next billing day" even when the
  line is due some days after it closes. It now reads the line's own setting.

**The chat box on a phone**: the + and the camera stand as a pair. Each still
has a 44px tap area; only the empty room between the glyphs went.

### 30 December 2026, later: old backups, settled lines that open again, and shared bills

**Merging an old backup** (`domain/mergeBackup.ts`). Entries were matched by
their content only, so one edited or renamed since the file was made came back
as a second entry, one in the Bin came back to life, and every record was
numbered again. Now the id decides first, then the content. Settings, Data shows
what a merge adds, what is already here, what was changed here since and what
stays in the Bin, above the buttons. A restore or a merge is on the activity
trail (`backup.restore`).

**A settled line that is no longer settled.** Archive a debt, then bin or edit
the payment that settled it: money was owed on a line no screen showed.
`reopenedBy` (`domain/connected.ts`) finds it after any write, and the app opens
the line again and says so. Undo of that change archives it again.

**In the chat**, all worked out here and handed to the model like the rest:

- `domain/splitBill.ts`: "split 600 dinner with Ana and Carl, I paid", "60 of it
  is Dan's", "Ana and Ben owe me 200 each". One card for each person and one for
  the owner's own share. Only their own share is spending. The batch list names
  the person on each row.
- `domain/meantAs.ts`: a message that says the same thing another way is read
  in the plain way: pay still to come, a balance the app has wrong, "sorry wrong
  amount, it was 120", "food 120 no wait make it 150", "the 95 should be 85",
  change handed back.
- `domain/saveRate.ts` and `domain/goalAsk.ts`: "if I save 100 a day when will I
  have 10,000", "how much a day to save 5,000 by June".
- `domain/sizeAsk.ts`: "delete my biggest expense this month" opens that entry's
  own card. Nothing is removed until it is pressed.
- `domain/saidNow.ts`: "and still have 100" is not an entry, "paid 300 back"
  goes to whoever lent it in the part before, "nagpadala si mama ng 2000" is
  money in.
- A transfer that names only where it went takes the account of the part before
  it, and "both Wallet B yesterday" gives every card the account and the day.

What a second reader should know: these files turn words into other words or
into figures. None of them saves anything, and each leaves a message alone when
it is not sure.

### 30 December 2026, night: money that is not coming, a whole year's budget, and messages that were tests

From the owner's newest backup and the chat in it. Each of these was a real
exchange that went wrong, replayed until it did not.

- **Money said not to be coming** (`notComing.ts`). "I don't expect a salary in
  January" was kept as money that is coming, because the reader looked for
  "expect" beside a sum. It is now kept as the opposite, for as long as its
  month is ahead, and the next budget asked for goes by it.
- **A month without it** (`leanMonth.ts`): what is left over, what the source
  they rely on brings in its middle month, less debt due, bills and plans, kind
  by kind with the wants cut first, and how far the budget already set is from
  that. "What if my allowance is 8000" right under it works it out again.
  When the month is short even before day to day spending, it says so and
  offers no card.
- **A whole year's budget** (`yearBudget.ts`). It answered January alone and
  said the school fees had been left out. A usual month is a middle month, so a cost
  that comes a few times a year is in none of them. Each kind's last twelve
  months are read, needs are put in the months they came, wants are named and
  left out, and "without the school fees" or "include the trip" changes it.
- **"The last 10 questions were tests, forget those"** (`forgetSaid.ts`). They
  and their answers are left out of everything the assistant goes by: what is
  expected, what is remembered, the conversation it is sent. The messages stay
  in the record, and entries, budgets and plans are not touched.
- **"What do you think?"** repeated the same chart and answer. It now asks for
  a view of what was said, with what needs attention first beside it.
- **One entry**: "check entry 1000", "look at it", "so I only spent 15 pesos?"
  and "how much of it is my spending?" are about that entry, and one paid on
  someone's behalf says whose money it was and that the fee is the only
  spending in it (`entryAbout.ts`).
- **Money only said to be coming is not an entry.** "I expect 5,000 on January
  5" made a card of money received, dated last January. It is noted, listed
  under "what money is coming in?", and matched when it arrives
  (`expected.ts`). A sale to be paid next week is the same.
- **A bill said not to be paid** offered its payment. It is answered with where
  the bill stands (`billNotPaid.ts`; `notPaid.ts` is about pictures of bills).
- **"I don't have money left, what should I do?"** (`hardUp.ts`) was read as a
  purchase, next month's budget or a yearly forecast, by its wording. It is one
  answer now: what is left, how long it lasts on the needs, what falls due, and
  what makes room, in order.
- **Pay said not to be coming is not waited for** (`regularPay.ts`, `gone`).
  The pattern of past pay went on saying it "usually comes about the 2nd".
  "The salary is coming after all" undoes it (`comesAfterAll`).
- **A day said without its year** that is under two months ahead is that day,
  not last year's: a bill due in January was drawn as last January's entry
  (`entryLayout.ts`, `onDaySaid`).
- **A fee said after its amount** ("load 50 and the fee is .75 so the total is
  50.75") is that purchase's fee, and ".75" is seventy five centavos (`shorthand.ts`).
- **A limit an answer suggests** under what is already spent this month becomes
  next month's (`answerCommands.ts`, `limitThatHolds`).
- **Private words on a picture** (`paperMemory.ts`, `maskPrivate`): a one-time
  PIN, an e-mail address and the name on an account are masked before the
  reading of a receipt is kept. Rows written before this cannot be changed,
  because the assistant's record is append only.
- **Wide tables in the chat**, once stacked for a narrow box, put the peso sign
  in the middle of the line, away from its figure. The figure is one piece now.

### 30 December 2026, last: the first days of a year, one usual income, and questions about a whole year

The app was run on the owner's data with the day set to 1 and 2 January 2027
(`ASOF`), before those days came. What it found, and what was done:

- **"Usual income" was four figures.** The Budget screen took the middle of
  three months, "your usual month brings about" three months into the wallets,
  the chat's budgets six, and a budget card's ceiling six with an empty month
  counted as nothing. It is one rule now, the chat's: the six months before
  that have entries, the running one only once three quarters of it has passed
  (`usualIncome.ts`). "Usual" spending on the Budget screen is the usual month
  the chat recommends (`budgetAdvice.ts`), with one-offs left out, and a
  kind's own "usual" reads six months too. `incomeStillToCome` is gone:
  `incomeToCome` does its work, into the spending wallets only. **Every one of
  these figures on the Budget screen moved.** Nothing stored changed.
- **A budget of zero is never offered.** With nothing free to spend yet, the
  card says so and waits for money; the "Lower it to" button is not drawn.
- **"About now" means about now.** On day one every habit said it, some not
  bought for weeks. A kind past twice its usual gap is left out, and its price
  is the middle of its recent entries, not an average one large buy can set.
- **Questions about a stretch of the ledger** (`ledgerReview.ts`): a year told,
  two years side by side to the same day, spending now against a month named,
  which kind grew or fell the most, one kind month by month, days with nothing
  spent, months that kept money, what can be cut, what was borrowed and what
  it cost, what was given and to whom, bills or subscriptions over a year, net
  worth then and now, and net worth taken to a figure by a month.
- **Net worth on a past day** (`worthThen.ts`) counts accounts put away since
  and empty now, for they held money then, and opens a year after its Opening
  rows. Without it a year that kept money read as one that lost it.
  `worthWhy.ts` counts the same accounts and names the Opening rows as such.
- **"Will I have enough for the school fees"** is the plan in the Planner
  weighed against what is held, what is due before it and what a usual month
  brings and spends, less pay said not to be coming (`planReach.ts`).
- **"The 200 gas on Monday was for Dan"** finds the entry already saved
  (`savedFor.ts`), never makes a second one, and says what to press: whether
  the money comes back is the owner's to know. Nothing is changed by it. The
  route it names was walked in the browser (Edit, On behalf, Paid for them,
  Someone new, Save): the wallet stays, net worth rises by the amount owed.
  Switching to On behalf dropped the description; it is kept now.
- Said the wrong way round: "returned the shoes and got 800 back" was
  spending, "load 100 got 10 cashback" was one entry of income, "my cash is
  actually 150 not 190" offered entries of 190 to edit, "add for Dan to #0045"
  was PHP 45.00 of spending, "change the description of #0045 to ..." kept the
  word "of", and a plan for "water on the 5th" kept the day in its name.
- A trend asked for with no period is the last six months, not one month by
  day.

Tests: `deepAsks.test.ts`, with the older ones for budgets and income updated
to the one rule.

### 1 January 2027: the difference finder weighs its evidence, and what is due first

The owner asked for more problems, the logic and the reasoning, the finder of
differences, and every figure checked twice. Three passes.

**1. Every figure recounted another way.** A separate script, sharing no code
with the app, added up balances, every month and year by part and by kind,
debts, net worth and the statement on two days. All of them match the
screens. The one gap it showed was its own: it had left out that Revenue
naming its wallet in From is money in (rule 3.1).

**2. Mistakes planted on purpose, to see whether Find a difference names
them.** About 1,500 single mistakes (an entry copied, a fee left out or typed
twice, digits swapped, a zero too many, the wrong wallet, an entry turned
round, a transfer with no To). What was wrong:

- One pair that looks alike was called "found" whatever the difference was,
  so the real cause was never shown. A pair is the answer only when it comes
  to the difference; otherwise it is said last, as "Separately".
- Causes had no order. `differenceLeads.ts` weighs each by what the ledger
  says: how often that wallet pays that kind, a price seen before with one
  digit different, a fee the account usually has, a day the account was
  already settled by hand. Each says why in one sentence.
- A row the owner looked at and kept (`KEPT_NOTE`) is not named again.
- An entry saved on another account was called missing, with a button that
  would have added it twice (`lineElsewhere`).
- Still hard, and said as a hint and not a claim: one digit typed wrong, and
  centavos left off. Nothing in the ledger tells those apart from a guess.

**3. A balance told in any words** (`balanceSaid.ts`): "I only have 90 cash
left", "correct my cash to 90", "Wallet A shows 812.40, why". Each pattern is
a whole message, so a sentence that says more is never one. A limit, a goal,
a loan and an entry are left alone.

**4. What is paid first** (`monthNeeds.ts`, `payOrder.ts`). The words said
"nearest due first" and the working went kind by kind, every bill before any
debt. Every item now has its day, and they are paid in that order. Money
expected on a day (`comingDay.ts` reads "on January 15", "the 10th", "in 5
days") says what falls due **before** it comes and cannot be covered. New
answers: what to pay first, two dues against each other, a sum needed by a
day and what could make it up, and so much a day against what is due.

**5. Answers that were beside the question on the first of a month or year**:
how often a kind is bought (the last 90 days, not "not once" in a month one
day old), the share of income, the month that kept the most, a year ago as
that very day, weekends within a month, halves and quarters and one month in
two, a kind stopped or halved, two kinds over two years, the cheapest, the
worst week, days everyone names ("on Christmas") read as their date, days the
money lasts with nothing coming in (it drew up a budget), and paying a debt
or saving (weighed by what each costs and earns in 90 days). Cash withdrawn
now counts the fees saved inside a withdrawal, so it is the statement's
figure.

Tests: `differenceLeads.test.ts`, `newYearAsks.test.ts`. Not tried: the live
site and the real model, which the sandbox cannot reach.

### 1 January 2027: several things in one breath, and the message after

A long round of made-up conversations, on the owner's newest copy with no
model answering. What was wrong, and where it is put right:

| Said | It did | Now |
|---|---|---|
| "withdrew 500 cash" | Asked where it went | Into Cash; the account it left is asked (`feeBeside`) |
| "salary 15000, 5000 to savings, rest in Wallet B" | One entry | One card for each movement (`saidApart.ts`) |
| "sent 1000 to Wallet B by mistake, sent it back" | One transfer | Two, there and back, when both accounts are said |
| "split it half Cash half Wallet B", on a card | All of it moved to Wallet B | Two cards adding up to the centavo (`cardSplit.ts`) |
| "one was for Ana, she'll pay me back", on a card | Talked about money coming in | Their own part is spending, Ana's is On behalf (`cardShare.ts`) |
| "2 shirts at 350 each but returned one" | Asked which account only, for both | PHP 350.00 |
| "my electric bill went from 800 to 1200" | Booked 800 | Books 1,200, what it is now |
| "shoes 2000 on Feb 14 and a bag 1500 in March" | One plan, the bag lost | Two plans, each with its day (`twoPlans.ts`) |
| "pay my Pay Later", no sum | No answer without the model | The payment card, with what is due (`payLine.ts`) |
| "pay the first one", after what is due | No answer | That bill (`tablePick.ts`) |
| "how much is 15% of my July spending" | The whole month | The part, and the rest (`percentAsk.ts`) |
| "if I stop Netflix and Disney" | Netflix only | Both, and each |
| "change the gas one", after a list | An entry of another day | One of those listed, or asks which |
| "what changed", after two balances | The activity trail | What moved it between the two days |
| Questions in Filipino | Went to the model | Asked as in English (`filipinoAsk.ts`) |

**A minimum payment is never worked out.** The lender sets it and no line here
holds one, so it is asked for.

**A bill unpaid for more than three months** was late since three months ago.
It now counts from the first one unpaid, up to two years back (`debtDue`).

`sendFollowUp` with a `text` goes to `sendNow`, which skips `workedNow`. A
rewording that only `workedNow` can answer has to be given to `workedNow`
itself.

Tests: `saidTogether.test.ts`, `askedAgain.test.ts`.

### 1 January 2027: questions that weigh two things, and entries that never wait

The owner's newest copy, every past message of theirs asked again on the
device alone, and about a hundred and fifty new questions and entries.

**A typed entry waited as long as a photo may.** One line of text shared the
rule written for pictures: hold for the strongest reader, up to 35 seconds. A
short typed line with no picture is now sent with `quick`, and the server
holds 6 seconds for the strongest and 14 at most. Most never go at all:
`entryCertain.ts` reads a fee said as one, a shop's number, a day, a wallet's
own message, a move between two named accounts, and words that only describe
it. What may be a person, a share, a plan or a second figure still goes to
the model.

**Questions that weigh two things have their own readers** (`weighedAsk.ts`
tries them in order; `weighedSums.ts`, `whatIfSums.ts` and `lookBackAsk.ts`
hold them; `weighedWords.ts` is what they share). Each was answered about half
of itself, or by the nearest word:

| Asked | It did | Now |
|---|---|---|
| "what if my allowance is late on the 15th" | Read PHP 1.00 | What falls due before it, and what is short |
| "was December a good month" | No answer without the model | Money kept, the budget, a usual month: a verdict of each |
| "what's unusual in my December" | No answer | What is far from the three months before |
| "if my salary is 12000 and my bills are 1500 how much is left" | A chart of twelve months | The sum, from their own figures only |
| "when will I be debt free if I pay 500 a month" | Whether 500 is safe to spend | The month it ends, and what could make it longer |
| "how much cash did I withdraw and how much of it did I spend" | The spending alone | Both, side by side |
| "how much did I spend on the day I earned the most" | The day alone | What was spent on it |
| "if I stop A and B", "if I pay A and B" | A alone | Both, added up |
| "how much interest if I don't pay until February" | No answer | No rate is on record, so none is made up; what it cost so far |
| "give me 3 reasons I'm broke" | No answer | Three, with figures, in order of size |

**The message after one of them** ("what about November", "and for 2000", "when
was the last", "how do I fix the second one") asks the same question again
with that one thing changed (`weighedAgain.ts`).

**Amounts an entry holds in words**: "12 eggs 108" was PHP 12.00, "3pcs at 10
each" PHP 10.00, "less 5%" took five pesos off, "300 on gas and food, 200 was
gas" counted the 200 twice, "split a 600 bill with 2 friends, paid my share"
booked the whole bill, and "120, paid 200, change 80" made three entries.
"Paid Ana 200 I owed her" was filed against the only credit line: a person
named is never that line (`personIn`).

A lender's own name can hold a word a reader looks for: "how many times did I
pay Bank Loan" counted borrowings, because of "loan". Take the name out first
(`withoutName`).

**To try a question quickly**, call `weighedAnswer` on a ledger in a test, not
in the browser: it answers in milliseconds. Then ask it every past message, to
see what it takes that it should not.

Tests: `weighedAnswers.test.ts`, `quickReading.test.ts`, `namedDays.test.ts`,
`extract.test.ts`. Not tried: the live site and the real model.

## 6. What the owner has to do

1. **Publish the rules whenever `firestore.rules` changes.** The owner
   published the 28 September rules that day. Firestore does not read the
   file from GitHub.
   Firebase console, Firestore Database, Rules, paste the whole of
   `firestore.rules`, Publish. Or
   `npx firebase-tools deploy --only firestore:rules --project financial-system-c2997`.
   Until then the previous rules are the ones running.
2. **Reload the app on the phone** after a deploy: tap Reload on the "newer
   version" notice, or leave the app for a minute and come back.
3. **Rotate the AI keys** if that has not been done since they were exposed
   (CLAUDE.md §2).
4. **Gemini (30 September).** Make a free key at Google AI Studio
   (aistudio.google.com, Get API key), then in Cloudflare: Workers & Pages,
   the project, Settings, Variables and Secrets, Add, type Secret, name
   `GEMINI_API_KEY`, the key as its value, for Production. Never paste the
   key anywhere else.
5. **Workers AI (30 September).** Same project, Settings, Bindings, Add,
   Workers AI, variable name `AI`, for Production. It takes no key.
6. **Redeploy after 4 and 5:** Deployments, the latest, Retry deployment.
   Secrets and bindings reach the function only on a new deployment. Then
   publish the rules (1), so Settings can save Gemini or Workers AI as the
   provider.
   Done on 2 October, night: the owner set up 4 and 5 and redeployed.
   Settings, AI, under Model, says which providers are set up.
7. **#3818's PHP 18.00 fee, still open (found 2 November, back-reading the
   chat).** On 20 October the owner was asked to Edit #3818 (18 September,
   Transfer, Maya to Cash, PHP 1,000.00) and set its Fee to PHP 0.00: an
   earlier fix had added the fee to its total, which left Maya PHP 18.00
   below the owner's own balance. The 1 November backup still has the fee,
   and nothing else in it makes up the PHP 18.00. The app shows Maya at PHP
   100.55 on that backup; PHP 118.55 without the fee. Only the Maya app can
   say which is right, so nothing is changed from here (integrity is
   reported, never corrected): if Maya's own balance is PHP 18.00 above the
   app's, Edit #3818 and set Fee to PHP 0.00 ("When saved: Maya goes up PHP
   18.00"); if they match, leave it. Asked again on 3 November: no
   preference, so it stays. Still in the 3 November backup (fee PHP 18.00).
8. **Money held for someone, in net worth (found 3 November, not changed).**
   When Father, who owes nothing, gives you PHP 1,000.00 for his bill, his
   line goes below zero and net worth rises PHP 1,000.00 until you pay the
   bill, because each On behalf line counts from zero up (the rule pinned
   in `owedOnce.test.ts`: "owed by nobody, never -PHP 1.00", your 19 October
   decision on Father's PHP 1.00). Today every On behalf line is at zero, so
   nothing shows now. If money held for someone should not count as yours,
   say so: the line would then count as money you hold for them, and the
   PHP 1.00 case would change with it. Asked again on 3 November: no
   preference, so the 19 October rule stays.
9. **"Save into Maya Bank" (3 November): done by the owner.** They deleted
   the plan and #3976 in Firestore. #3974 stays as a plain transfer. To keep
   a plan for it, make one To save or move, into Maya Bank (Personal
   savings), and link #3974 from its sheet.

10. **Maya Credit, two settings (17 November, from Maya's own statement).**
    Debt, Maya Credit, Details: Payment due, pick "15 days after the bill
    closes" (Maya: coverage ends on the 6th, payment due on the 21st), and
    What counts against it, pick "Only what was borrowed" (Maya counts the
    borrowing, not its fees, against the limit). Until then the app says each bill is due
    on the 6th it closes (early, never late) and shows less credit left than
    Maya does. The chat sets the first: "Maya Credit is due 15 days after
    the bill closes".

11. **#4049, the BDO ATM withdrawal of 18 November: done by the owner.**
    Saved with a fee of ₱0.00 when the slip showed an ₱18.00 fee. The 24
    November backup has the fee.

12. **Maya, from the 29 November screenshots.** Send the six screenshots
    again with "catch up". Or do it by hand:
    - Add what is missing: the 26 November and 28 November Maya Credit
      borrowings with their fees, the 27 November and 28 November Maya
      withdrawals with their ₱18.00 fees, and the savings interest since 26
      November.
    - Bin #4064 (a second copy of #4073, the same 21 November purchase) and
      #4074 (a charge the screenshots do not show).

    With these, Maya, Maya Savings and Maya Credit match Maya's own screens
    to the centavo. Then count Cash and GCash: no screenshot showed them.

---

## 7. Open, in order of what matters

1. **Nothing above was seen working against a live model.** This includes
   the 28 September night round: whether the free models use the separate
   `conversation` field as well as they used the appended one is for the
   next dump to show. The container
   cannot reach the providers or the deployed site, so every fix is proved
   by tests and by the device path on a local copy. The next coderview dump
   is the check: read "Thrown away, and never corrected" and "Said, and
   nothing happened" first (`12-DEBUGGING-FROM-THE-RECORD.md` §1 says how).
2. ~~"whats that selected?"~~ Done 3 October 2026: a tapped part of any
   chart (the chat's own, and the Dashboard's and Insights' line and bar
   charts) is kept for fifteen minutes (`src/chartPick.ts`) and sent with a
   question that points at it (`domain/chartPick.ts`).
3. **The real due date for Maya Credit.** The app now says what "both the
   6th" means; whether Maya's own due date is another day only its app can
   say. If it is, the owner sets Payment due to it.
4. **A receipt's printed date** is often lost: the date line sits at the
   curled bottom of the photo and the device does not read it. The card is
   then dated today, which is right for a receipt photographed the same day
   and wrong otherwise. The card says where its date came from only when it
   was read.
5. **A receipt with several purchases for different people or budgets** is
   read as one purchase unless the owner asks for the items separately.
6. **Remove `?coderview`** once the assistant's faults it shows are fixed:
   six steps in `11-CODERVIEW-IS-TEMPORARY.md`, including the rules block and
   a redeploy.
7. **Archiving a transaction** needs the owner's decision first
   (`10-AI-ASSISTANT-STATUS.md` §3.2).
8. **Learning from corrections is narrow on purpose** (same file, §3.1).
9. **Personal details in a public repository.** Test data and comments name
   places from the owner's own bank history (an ATM's location, a college,
   the province) and the spec names the owner. Swapping them for invented
   ones is safe for the tests; the old commits keep them either way. Ask the
   owner before doing it.
10. **The next dump** should show "Add N ready" cards staying added after a
    reload, and a daily interest screenshot read one row a day. Read the
    interest cards' dates first.
11. **Owner decisions from the 6 and 7 October audits, behaviour kept:**
    money in an archived account is left out of net worth while the account
    statement counts it (rule A6 says archived is still counted); money
    held for someone counts in safe to spend (it is now named on the
    Dashboard and to the AI); limits end on 31 December and "Use last
    December's budget" does not copy them; a restore that replaces
    everything leaves a budget year the file does not have. Unused helpers
    were kept: `allocation.planDay` is the port of spec rule 5.7, and the
    `accounts.ts` totals are tested.
12. **Electric Bill** was last paid in May 2024, so nothing is reserved for
    it in safe to spend; if it is still paid, the owner records it, or
    marks it stopped. **Father's line**: the owner confirmed on 19 October 2026 that the PHP
    1.00 is right as it stands. Nothing to do.

13. **"Cash on hand" counts as income** on every screen but is left out of
    true income. One rule should hold for both; the owner decides which.
14. ~~The Add form's "This puts X at" check~~ Done 21 December 2026 (`firstDip`); the original note: **The Add form's "This puts X at" check** compares with today's balance,
    not the balance on a back-dated entry's own day; a day closing below zero
    is now reported after saving instead.
15. ~~A rename closed within a second~~ Done 21 December 2026: the bell finishes it (`finishRename`); the original note: **A rename closed within a second of pressing it** can be lost whole:
    the account list and the rows are saved separately. Since 9 November the
    browser asks "leave this page?" while the rows are written, the screen
    never shows the rename half done, and the race test still finds it lost
    whole, never split, when the tab is killed without that question. Should
    one save ever land without the other, the bell already says so: "₱X sits
    under 'Gcash Main', which is not one of your accounts", with the rows to
    open. A single write for both would close it entirely.
---

## 8. How the owner likes to be answered

Plainly, without jargon, and short. Say what changed in their terms (what
they will see on the phone), what was not checked, and whether it is pushed,
with the hash from the `CLAUDE.md` §6 check. When a change needs them to do
something (publish rules, reload), say exactly where to tap. No em dash.
