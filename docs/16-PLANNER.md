# 16. The Planner

The owner, 26 October 2026: "add a feature for plan spending like spending
planner ... I am planning to pay my tuition next month etc. This is just a
planner so I can see it ... make sure it connects to the categories etc make
sure all sync like ai, notifications, database settings etc. Also planner
also can direct pay like I can click already paid." And: "overthink all like
more what ifs".

This is the binding description of how the Planner behaves. The code
(`app/src/domain/planner.ts`) follows it, and a change to a rule here comes
first, as with every other rule in this project.

## P1. What a plan is

A plan is money the owner means to spend later: what it is for, how much,
the day it is to be paid by, the kind of spending it is (the same list as
entries: School, Food, a bill), the wallet it should come out of, whether it
is a need or a want, and optionally a goal it is being saved in.

A plan is not an entry. Nothing moves in any wallet, and no total, budget or
balance changes, until it is paid. Paying it makes an ordinary entry through
the same checks as the Add form, and links that entry to the plan.

## P2. Where it lives and how it syncs

Plans are a list inside the settings document (`settings.plans`), saved as
their own section like every other part of settings, so a change on the
phone shows on the computer at once and works offline. They are in every
backup and come back with every restore. The current database rules already
allow them; `docs/firestore-rules-planner.txt` adds a size check the owner
can paste in when convenient. The app does not depend on it.

## P3. States

Stored: open, done, skipped, removed. Worked out from the date, the linked
entries and the wallets, never stored:

| Shown | When |
|---|---|
| Later | Due more than 7 days from today |
| Soon | Due within 7 days |
| Due today | Due today |
| Overdue | Open and its day has passed |
| Part paid | Linked payments are less than the amount |
| Paid | Done. Early, on time or late is said from the last payment's date against the due date |
| Skipped | The owner decided not to go ahead |
| Removed | Taken off the list and in the Bin, under Planner; Restore brings it back |

## P4. The what-ifs

1. **Planned, then ignored when the day came.** It becomes Overdue and stays
   on the list, at the top. It is never skipped, moved or removed by the app
   (integrity rule: report, never correct). From the day after, the bell
   lists it as overdue until it is paid, moved or skipped, and opens the
   Planner, where the three answers are: Record payment, Move the date, Skip.
2. **Paid early.** Pay it any time. It shows "Paid early, Oct 20". If it
   counted in safe to spend, it stops counting the moment it is paid; the
   entry itself has already taken the money out of the wallet, so nothing is
   counted twice.
3. **Paid late.** Pay an overdue plan as usual. It shows "Paid 5 days late".
4. **The day has come and the money is not there.** The plan says how short
   the wallets are, after the bills, debt payments and the plans before it
   that month. The choices: pay part now (it stays open, Part paid), move the
   date, pay it from a goal or savings, or skip. Nothing is paid
   automatically, and an entry that would take a wallet below zero warns, as
   any entry does.
5. **Part paid.** Each payment is linked. The plan shows "Paid PHP 3,000.00
   of PHP 9,000.00" until the rest is paid, or the owner says the last
   payment settled it ("That settles it": done for less, the difference
   said).
6. **Paid more than planned.** Done, with "PHP 500.00 more than planned".
7. **Paid, and the entry was already added by hand.** "Link an entry I
   added" lists the likely ones (same kind or words, amount close, around
   the date), so the payment is never entered twice.
8. **A linked entry is moved to the bin or edited.** What is paid is worked
   out from the live entries every time, so a binned payment puts the plan
   back to open (and says which entry went), and an edited amount changes
   what is paid.
9. **An entry that looks like a plan's payment is added without linking.**
   The Planner and the bell ask "Is #3970 the Tuition payment?" with Link and
   Not this one. Never linked by itself.
10. **Something put in for no reason, no longer wanted.** Remove: off the
   list and into the Bin, restorable. Never deleted outright.
11. **Changed mind, but it might come back.** Skip: kept under its own
   Skipped tab, apart from what was paid, with an optional reason. "Plan it again" copies it with a new
   date.
12. **Extend the date.** Move the date, as many times as needed. Each move is
   kept ("Moved twice, first planned for Nov 15") and in the activity trail.
13. **The price changed.** Edit the amount. The change is in the activity
   trail with the old and new figure.
14. **A date already past when planning.** Allowed (a plan can be written
   after the fact), with a note: if it is already paid, record the payment
   instead.
15. **The same thing planned twice.** A plan with the same name and month as
   an open one is flagged on its form before saving.
16. **A plan for a bill or subscription.** Held like any other plan, once:
   when that bill is already among the bills still to pay in the month, safe
   to spend holds only the part of the plan past what the bill already
   holds. Changed on 15 November 2026: the form used to turn "Count it in
   safe to spend" off for every bill, so a plan for a bill that was not among
   the bills still to pay ("Electric Bill") was held nowhere, and skipping
   it changed nothing on the Dashboard.
17. **A plan saved in a goal** ("new phone for 2027", saved in a Phone fund
   goal). The goal is linked. The plan shows what the goal holds against what
   is left to pay and what it takes a month to get there. Its money is
   already apart from the spending wallets, so it never counts in safe to
   spend, and paying it comes out of the goal by default. A goal can be made
   from the plan's form in one tap; the goal then lives in Settings, Goals,
   like any other.
18. **The goal is renamed, archived or gone.** The plan keeps the goal's id;
   a goal no longer there is said on the plan ("its goal is no longer in
   Settings") and the plan carries on unlinked.
19. **Many plans in one month.** The month's heading says the total, and
   whether the money covers it: this month against what is safe until the
   month ends; a month ahead against the usual month's income less the usual
   spending.
20. **A plan far ahead** (next year). Shown under Later with what it takes a
   month until then.
21. **Two devices changing plans at once.** Plans are one section of
   settings: the later save wins, as for any other section.
22. **Restoring a backup.** Plans come back as they were in the backup.
23. **The AI.** It can add, edit, move, pay, link, skip, remove, restore and
   list plans from the chat, each as a card to press. Its answers about a
   month ahead count the plans due in it.

## P5. Counting in safe to spend

Each plan has **Count it in safe to spend**, on by default except for a bill,
a subscription or a plan saved in a goal. On, an open plan due this month,
or overdue, is set aside from safe to spend like a bill still to pay: what is
left of it, not what is already paid. Off, it is only shown. A month ahead
counts its plans in what that month needs (the Dashboard's next-month line,
the chat's "how much do I need next month").

This is a new part of the safe to spend figure, deliberately and only by the
owner's own choice on each plan. With no plans, every figure is unchanged.

## P6. Where it shows

- **Planner** (sidebar on a computer, More on a phone): the list by month,
  the summary, and every action.
- **Dashboard**: the month card says what is planned this month, set aside.
  Plans due in the next days are in its "coming up" list beside the bills,
  with Pay. P9 says how every screen reads the same figure.
- **Budget**: "Planned this month" under the tracks, and the planner's
  chips "Usual + plans" and "With plans" for a month ahead (P9).
- **Insights**: the calendar rings a day with a plan due and says the
  amount; Still ahead lists the plans with Pay now.
- **Bin**: a removed plan is here, under Planner, and the Planner says how
  many at the foot of its list. A binned entry that paid a plan says so in its sheet, and the
  plan goes back to unpaid only by what that entry paid.
- **Bell**: due soon, due today, overdue, short, a payment to link, a goal
  behind.
- **Chat and AI**: everything above, in words and cards.
- **Activity**: every plan added, edited, moved, paid, skipped, removed or
  restored.
- **Backup**: whole.

## P7. From the chat: today or later (owner, 27 October 2026)

"Make sure it knows if I want to plan something like 'I am planning a trip
or etc or tuition etc' ... But be careful what if I said I plan to buy good
today at mall but what I meant is just a budget breakdown for today."
`domain/planIntent.ts`, in this order:

1. **Money that moved is an entry.** "I paid", "I bought": the entry readers.
   Income, saving towards a goal, a debt or On behalf line, a bill or
   subscription already tracked, and setting a budget are their own readers'.
2. **A day said decides it.** Today is today's money. Any later day (a date,
   tomorrow, a weekday, next month, a month by name, next year, "in 2027",
   Christmas) is the Planner. A day already gone is neither.
3. **No day said.** "Tonight", "later", "for lunch", the mall, the market or
   eating out are today. So is a thing the ledger shows bought eight times
   or more in sixty days, counted by its kind when the words name the kind
   ("food" is Food) and by its own words otherwise (a laptop filed under
   Online Buy is not everyday because Online Buy is). Anything else is the
   Planner.

**Today** is answered as "can I afford it" is, as a breakdown: what it
usually costs going by the owner's entries, against today's safe to spend,
what the month's money can cover and what that leaves a day from tomorrow,
with the budget said apart. Never an entry card, never a plan card.

**Later** with an amount is a Planner card to press. Its words say the day
when none was said, what safe to spend has for it when it is due this month,
and for a later month within a year what that month needs with it against
the usual income (the same working as "how much do I need"). Without an
amount the chat asks for it, with what it cost before (the latest entries
that name it, small change and the app's own carry-forward rows left out),
and the next short reply with a figure ("5000 by dec 20") makes the card.
Said with a question ("can I afford it?", "what budget should I set?"), the
question is answered first and the card follows it. Already on the Planner,
it says so instead of offering it twice.

**Already on the Planner, said again** (2 November 2026, the owner's 1
November chat replayed). The same plan is the same name and amount, by the
words that name it: "for", "the", "buy" and "new" name nothing, so "plan
the blazer 1500 for december" is the blazer, not "Gift for the baby
christening" (`titleWords`, used by `planNamed` and `namesIt`).

- **Another time said**: a Move card under the words, the Planner's own
  Move, nothing changed until it is pressed (`moveSaid`,
  `alreadyPlannedWords`). A month said matches a plan on a day in it; a day
  said must be its day; a time already gone is never offered. "I plan to
  pay my tuition next month" with Tuition there with no date offers
  sometime in December, where it is then counted.
- **With a question**: the question is answered, then the plan is said
  with its Move card. "How much do I need next month with my 9k tuition?
  Add it as a plan" was "is on the Planner already" and nothing else.
- **Asked about by name, without the word plan**: "can I afford my tuition
  next month?", "can I afford the keychains 2500 in december?". Its whole
  name with no other price, or part of its name with its own price
  (`planAskedAbout`). The answer is the plan's view at its own amount for
  the time asked about; it was today's wallets with a price from past
  entries (PHP 5,000.00 for a PHP 9,000.00 plan). Worked for another time
  than its own, the view says so ("Moved there, it is counted ...") and the
  Move card follows.

**"Add it as a plan"**, "put it on my planner", "plan it": what this message
said is coming, else the last few messages, else the budget just worked out.
"Add the tuition as a plan" picks the one named, and with nothing said
before asks the amount. "Set a plan" alone is still a budget: on 27 October
2026 "add it as a plan" made a Budget change card, because the budget rule
read "plan" as "set a budget".

**Edits from the chat**: date, amount, payment, skip, remove, put back, and
every other field: "rename the trip plan to Baguio trip", "the trip plan is a
want", "don't count the trip plan in safe to spend", "the trip plan is
Travel", "change the tuition plan to gcash", "note on the trip plan: bring a
jacket", "save for the phone plan in Phone fund". Each is a card with the
field before and after, and "undo that" puts it back.

**The model** ends an answer with "Plan: Tuition, PHP 9,000.00, by
2026-11-15" when it worked out a plan, and the app makes the card, as it does
an "Entry:" line. Never under a plan for today, never twice for one already
planned, and never "type plan tuition 9000".

## P8. The screen (owner, 27 October 2026: "more cleaner ui like the rest of the system")

Laid out as the Bin and Activity are. One list card, titled Plans, with Plan
something beside the title; from 1280px a side panel: **Due by** the month's
end (the figure, this month's money before plans, set aside for plans, left or
short) and **Further ahead** (each month's total, what it takes a month to
save for the far ones, how much of it is wants). Narrower, the same figures
head the list. A row: the name and what is left; the day ("Oct 28, in 2
days"), kind and wallet; one line with an icon only when there is something
to act on (short of safe to spend, a payment gone, part paid, a goal or what
it takes a month). A pill only when the state needs one: Due soon and Due
today amber, Overdue red, Part paid blue, Paid green, Skipped
grey; a plan simply later has none. The sheet lays its facts out as a
Database row's. The form folds Need or want, the goal, Count it in safe to
spend and Notes under More details. Kind is grouped as the Add form files
spending (Spending, Bills, Subscriptions), without Unknown or stopped bills
and subscriptions; Pay from is grouped Spending wallets, Savings.

Classes are `fms-plans` and `fms-plan*`. `fms-planner` is the Budget
screen's panel: the first Planner shared it and squeezed Budget's "Budget for
the month" into a narrow column.

## P9. A day, a month, or no date yet; and one figure on every screen (owner, 27 October 2026)

"WHAT IF I DONT HAVE A DAY SPECIFICS YET LIKE NO DATE LIKE NO IDEA WHEN /
FIX ALSO THE AI", with a screenshot of a card that had picked November 30
"as no day was said". A plan's `dueKind` says how much of the date is known:

| Kind | `due` | Shown as | Counted |
|---|---|---|---|
| day | the day | "November 15, 2026" | in its month, as before |
| month | the month's last day | "Sometime in November 2026" | in that month: its safe to spend once it is the running month, its budget always |
| year | 31 December | "Sometime in 2027" | as a month plan in December |
| none | `9999-12-31` (`NO_DATE`) | "No date yet" | nowhere: not safe to spend, not a month's budget, never late, never in the bell |

- **Nothing is invented.** No day said is no date, never the month's end.
  "Next month" or "in December" is a month plan; "next year" or "in 2027" a
  year plan. Plans saved before this have no `dueKind` and read as day plans,
  so nothing that was counted stops counting.
- **The form**: When is three choices, A day, A month (a list of months, not
  the browser's month box, which desktop Safari and Firefox show as text) and
  No date yet. A new plan starts on A month, next month.
- **Moving**: Move the date takes any of the three; a no-date plan given a
  month or a day starts counting there. A move is kept on the plan only
  between real days.
- **The chat**: "I'm planning to buy a laptop, no idea when" is a no-date
  card; "move the laptop plan to December" and "the laptop plan has no date
  yet" are cards. Every card and list says the when as above, and the card's
  Safe to spend row says "Not counted until it has a date" or "Counted in
  November 2026".
- **The model** writes "Plan: Laptop, PHP 35,000.00, no date yet", "in
  November 2026" or "in 2027", and never invents a day.

**One figure on every screen** (owner: "Make everything sync properly all
parts / Add also the planned in budget and insight and other aparts"). Two
functions, used everywhere:

- `plannedForBudget(views, year, month, reference, asOf)`: open plans due in
  the month, and in the running month the overdue ones too, split into
  spending and bills/subscriptions. Budget, the month note, the next-month
  answer and the AI read it.
- `plannedByDay`: day plans only, for the Insights calendar and the
  Dashboard's coming up.

Safe to spend still sets aside only plans with Count it in safe to spend on
and no goal (P5). A spread payment (one entry split over months on the
Database) is folded back into its whole entry before a plan is matched to
it: on 27 October the Dashboard said a paid ₱9,000.00 plan still needed
₱11,200.00 while the Planner said ₱2,200.00, because one read the spread
rows and the other the entry. A renamed kind or wallet in Settings renames it
on every plan too (`renamePlans`).

## P10. A day already gone (owner, 27 October 2026)

"what happen if I plan in the past?? ... be carefull what if the entry is
allready added and the day is allready ended then I click edit then I cannot
edit it anymore ... creating, editing, restoring it from delete".

- **Creating** with a past day is allowed. The form says the day has passed,
  that the plan will show as overdue, and that a plan already paid is linked
  or paid with the day it was paid, so nothing is entered twice.
- **Its payment, already in the entries**: "Already paid it?" offers an entry
  of the same kind and close amount from up to a week before the plan's day,
  even though the plan was made after it. A plan made before its own day
  still only takes a kind-only match from after it was made (P4.9). The
  overdue sheet names the likely entry first and does not call the plan
  short while one looks like its payment.
- **Editing** is never locked: a paid or skipped plan has Edit too (its name,
  kind, note, amount or date), and stays paid or skipped. A past day is no
  news on a closed plan, so its form says nothing about it.
- **Restored from the Bin** after its day, or a skipped one put back: open
  again, overdue, with what to do. The question before restoring says so.
- **Entries**: a payment binned leaves the plan unpaid by that amount and
  says a payment is gone; restoring the entry pays it again. Nothing is
  stored twice: a plan holds the entry's id, and the ledger holds the money.
- **The chat**: "I'm planning a trip on October 10" on the 26th is neither a
  plan for later nor money moved. With an entry that looks like it (#3933,
  October 9, PHP 9,337.00) it says so and adds nothing; otherwise it says how
  to add it as an entry, and offers a plan card that shows as overdue.
  "Yesterday" and "last week" are read as days, and "plan tuition 9000 by oct
  20" or "move the tuition plan to oct 1" says the day has passed.


## P11. Plans to save or move money (owner, 2 November 2026)

"What if I plan to save like to add an amount or deposit to bank or wallet or
goal like on next week I want to deposit 3000 to maya bank", and "what if I
edited a plan to buy to plan to save or deposit". A plan can be to spend or to
save or move money. A plan to save has `into`, the account or goal the money
goes into, by name, as entries name wallets; `wallet` is where it comes from.

| Case | What happens |
|---|---|
| Into savings or a goal, from a spending wallet or none said | Held back from safe to spend in its month, so the money is there to move (`savesOutOfSpending`) |
| Into a spending wallet, or out of savings | Nothing is held back: the spending money does not go down |
| Any budget | Never counted: saving is not spending. Budget, Insights and the chat list it apart, "To save or move in November" (`plannedForBudget().saving`) |
| What a month ahead needs, the Insights calendar's marks | Left out: both are spending |
| Done | By a transfer into its account, from the Planner's Record the move, the chat ("I deposited the money for the deposit plan"), or a transfer on the Add form offered as its move. What was moved counts; a transfer fee is not saving |
| Likely payments | Transfers into its account, by amount or its own words (not the account's name, which every row into it carries); income straight into it only at about the amount |
| Changed to spending, or to saving | Allowed while nothing is linked; a payment of the other kind linked stops it, with which and how to unlink. Its kind of spending and its goal are taken off when it becomes a plan to save |
| Closed account | Cannot be picked; closing an account or a goal names the open plans that use it |
| Renamed account | Renamed where a plan saves into it |
| A goal | Shows the deposits planned into it, and what it holds with them |

From the chat: "next week I want to deposit 3000 to maya bank", "I will save
2000 into my phone fund in december", "transfer 1000 from gcash to maya
tomorrow", "magiipon ako 1000 sa maya bank bukas". With no account named it
goes into the one savings account there is, said on the card, or asks where.
A person is not an account ("send 500 to mama tomorrow" is not saving), and
money already moved ("I deposited 3000") is an entry. "Save 5000 by December"
and "how long to save 10k" stay targets, worked out by the day or the month.
The model writes such a plan as a Plan line ending ", into <account>".

The Planner's place on Insights and Budget: Insights has "Planner: <month>"
under the calendar with Open the Planner; the Budget's month card has "From
the Planner" with its button, both shown even with nothing planned (owner:
"I cannot see the planner in insight and budgeting").

## P12. Plans to pay a debt, and the plan kept in step with its entries (owner, 3 November 2026)

"What about if I want to pay a loan etc ... fix all logic and process all
sync properly"; "What happens if I added it and edit it in database";
"Pay? Make sure the logic aligns to all and more accurate wording".

A plan is one of three kinds, picked on the form ("This plan is"):

| Kind | Paid by | Budget | Safe to spend |
|---|---|---|---|
| To spend | Spending | Planned spending in its month | Held back when counted |
| To save or move (P11) | A transfer, or income, into its account | Not counted: saving | Held back when it leaves the spending wallets |
| To pay a debt | A repayment on its line (`debtId`) | Not counted: a repayment is not spending | Not counted when the line's own payment is held back already; else when counted |

A plan to pay a debt:

1. **Picks the line first** (loans and credit lines; On behalf lines have
   their own flow): it is the form's first field. Picking it fills, where
   nothing was set by hand, the name ("Pay Maya Credit"), the amount (the
   next payment due, else all that is owed), the day (the line's due day)
   and Pay from (the line's account). With no line in Settings the form says
   so and where to add one; before a pick, More details says to pick it.
2. **Is not held back twice.** Safe to spend already holds back a line's
   next payment when it falls due in the month (`debtDue`). For such a line
   the plan is a reminder of the day and amount meant, and "Count it in
   safe to spend" stays off; for a line with no due day or rhythm it is the
   owner's choice, on by default.
3. **Is paid by a repayment** on its line, saved as the Debt screen saves
   one (borrowed and fees broken out, `asAmountAndFees`). The whole payment
   counts, the interest row saved beside it included. Interest paid from a
   wallet is not spending (CLAUDE.md), and nothing here changes that.
4. **Is said apart** wherever a month's plans are listed: Budget, Insights,
   the Dashboard ("Planned debt payment", Pay), the chat ("to pay on
   debts"), Statements ("a debt payment, not spending") and the AI's
   context ("to pay Maya Credit").
5. **One row for one payment.** On the Dashboard a plan for a line whose
   own payment is listed this month is that payment: the line's row says
   "Debt payment, planned", and no second row is shown. Record payment there
   opens the Add form, which offers "Pays the ... plan", on by itself when it
   covers what is left, the fees already owed inside it counted as saved.
6. **From the chat:** "I plan to pay my maya credit 1075 on dec 5", "I'll
   pay off my loan next month" (all that is owed). A payment made ("paid
   maya credit 1000") or one today stays the debt readers'.

Kept in step with its entries, every kind:

7. **An entry added by hand that looks like a plan's payment** is offered
   as it, with a button, from the Add form and now the chat too ("Count it
   as paid", "Count it as moved"); never linked by itself (P4.9). Only the
   rows that pay it are linked (`paysPlan`): a repayment's fee rows are not.
8. **An entry named after an open plan takes the plan's kind**: "bought
   blazer 1500 gcash" is Online Buy when "Buy blazer" is planned as Online
   Buy.
9. **A linked entry edited in the Database** (P4.8, extended):
   - its amount down: a plan done because its payments covered it opens
     again with what is left, and says why; one closed for less on purpose
     ("That settles it", stored as `settled`) stays done;
   - its amount up: still done, the difference said;
   - moved to another account, or no longer a repayment on the plan's line:
     it no longer counts, and the plan says which entry and why;
   - binned: open again, as before.
10. **Where a plan stands**, asked in the chat ("how is the save into maya
   bank plan?"): its amount, what is paid or moved and by which entries,
   what is left, where it counts, and anything that changed under it.
11. **Wording follows the kind**: a plan to save is moved, never paid
    ("Moved PHP 1,000.00 of PHP 1,500.00", "1 plan moved"); a plan to pay a
    debt is paid on its line.
12. **A plan named as a saving but saved as spending** ("Save into Maya
    Bank" with no account) is said under the bell with how to put it right;
    never changed by itself. The chat rebuilt plans without their account
    in three places before 3 November 2026; `inputOf` copies every field.

## P13. Paying a plan never books the wrong entry, or a second one (owner, 3 November 2026)

"Save into Maya Bank" was saved as spending: a change to its chat card
rebuilt it without its account. The owner then told the chat about the
transfer (#3974), opened the plan to confirm it, and Pay booked a second
entry, ₱1,500.00 of "Random necessities" (#3976). Rules from that day:

1. **One check for "set as spending, named as a saving"** (`misfiledSaving`):
   a plan to spend with no kind whose title says save, deposit, move or
   transfer into an account. The account comes from its whole name in the
   title or notes, else from the money moved into one of the accounts that
   share the name ("Maya Bank" is three accounts), else it is asked. The
   bell, the plan's sheet, Pay, Link, the Add form and the chat all use it.
2. **Said, never changed by itself.** The sheet says it, with one button:
   "Make it a saving and count #3974" (asked first). It becomes a plan to
   save, the payment linked from the bin is let go, the transfer is counted.
3. **Pay counts what is already there.** The Pay sheet, and the chat's pay,
   look for an entry of the plan's own kind that fits it first. Exactly
   what is left: "Count #3974" is the main button and "Add a new move
   anyway" the other; close but not exact: offered beside the form.
4. **Pay records only the plan's own kind** (`payPlan`, under every way in):
   spending for a plan to spend, money moved into its account for a saving,
   a repayment on its line for a debt. A plan named as a saving is recorded
   as a transfer into that account, never spending; when the account cannot
   be told, nothing is recorded until it is picked.
5. **Link a payment I added** lists and finds only entries of the plan's own
   kind (it listed spending only, so a saving could not find its transfer),
   with what each counts for it.
6. **A plan shown open again because its payment was binned is open
   everywhere** (`statusNow`): the Add form, the chat and the Planner read
   it the same way. It was "paid already" to the chat.
7. **A kind guessed for a plan with none** is said under the field: "Picked
   from your past entries like it ... Check it."
8. **No way in makes a saving into a plan to spend.** The model's "Plan:"
   line named as a saving ("Plan: Save into Maya Bank, PHP 1,500.00") is a
   plan to save into that account even without ", into"; a date said alone
   to an open card ("this november") changes the card and keeps its account.
9. **"plan to pay maya credit 1000 on dec 6"** with November's plan by that
   name done is a new plan, not "paid already".
10. **Skipping a card because it is already in the ledger** offers that entry
   to an open plan it fits ("Count it as moved"), never linked by itself.

## Paying a plan that was set aside (14 and 15 November 2026)

- **Not out of today's share.** A plan counted in safe to spend holds its
  money back, so what its payment takes from the wallets today was held
  already: it is left out of "spent today", up to the plan's amount
  (`plansCoveredToday`), as an allocation's is. The Dashboard says so under
  the day figure.
- **Paid for less than planned.** The Add form asks "That is all it cost"
  when a payment counted for a plan is less than what is left (on by itself
  for a difference of a tenth of the plan or PHP 50.00, always shown). A
  part-paid plan's sheet has "It cost less: mark it paid", asked first. Both
  close it as paid and stop holding the rest; "Open it again" puts it back.
- **Asked first.** Unlinking a payment is confirmed, saying what it does.
  Skipping or removing a plan says what it does to safe to spend before it
  is pressed: how much is freed, or that nothing changes and why.


## Before plans: what the wallets can do now (owner, 8 December 2026)

"I plan to buy groceries this month but I haven't received the money ...
I already set and plan everything in advance but now I cannot see my actual
usable." A plan counted in safe to spend is held back from the money in the
wallets now, so plans made ahead of money still to come take safe to spend
to zero, and nothing said what the wallets could do without them.

`SafeToSpend.beforePlans` is safe to spend with no plan and no allocation
held back: this month's, and those among next month's first days. Bills,
subscriptions and debt payments stay held, and so do next month's first
bills. Its day figures come from the same split as safe to spend's; a plan
or allocation paid today is today's spending here, since nothing was held
for it. Absent when nothing is held back, so with no plans every screen is
as it was.

It is shown **beside** safe to spend, never instead of it. Safe to spend and
every rule of P5 are unchanged; spending past safe to spend uses money meant
for a plan, and the bell still says when the plans are short.

| Where | What it says |
|---|---|
| Dashboard | Beside Safe to spend today, a smaller day figure, "Before plans, today", and one caption: "The ₱X for plans takes everything after the bills. Up to ₱Y today still covers the bills, but uses plan money until more comes in." Not a line in the sum, which adds up to safe to spend only |
| Insights | One line under the sum: "Before plans, today" |
| Chat | The safe to spend answer has a "Before plans, today" line, the day's figure first; "my usable without the plans", "available before allocations" and the like are that answer, not the wallets' balance (`asksBeforePlans`) |
| AI | The briefing gives the figure, day's figure first, and says to give it beside safe to spend, never instead |

The first two versions showed a total and a sentence beside the day's
figure, then a second block under it; the owner found both confusing ("how
about daily safe spend", then "make the ui cleaner"). The two day figures now
sit side by side, the way the owner reads them.

**What if.**

| Case | What shows |
|---|---|
| No plan or allocation held | Nothing new: every screen as before |
| Plans held, money left | Both figures; the caption says spending past safe to spend, up to the second figure, uses plan money |
| Plans take everything after the bills | Safe to spend ₱0.00, the second figure, and the warning "Your wallets cover the bills still to pay this month. The ₱X held for plans is ₱Y more than is left after them, so part of it waits for money still to come" (`plansShortWords`) |
| The bills alone take everything | No second figure (it would be ₱0.00 too); the warning says the bills are more than the wallets hold, as before |
| A plan paid today | Safe to spend: held already, not out of today's share. Before plans: today's spending, since nothing was held for it |
| Money comes in | Both rise by it; the plan stops being short once it is covered |
| Plans covered, only next month's first days short | The existing warning: this month is covered, the days after it are not |

**The shortfall in date order** (`shortOnlyBy`). How short the plans are is
counted against what is left after this month's bills, before next month's
first days, as the Planner counts it: a plan due 31 December comes before a
bill due 2 January. The Dashboard's warning, the chat and the Planner's
"Short" are one figure. The Planner says it as "short after the bills, until
money comes in", not "more than safe to spend", since safe to spend is
already ₱0.00 by then.

`beforePlansLabel` names only what is held: "Before plans", "Before
allocations", or "Before plans and allocations". The Planner's own row is
"This month's money before plans": it adds back next month's first days as
well, to say whether this month's plans are covered, so it is a different
figure and has a different name.
