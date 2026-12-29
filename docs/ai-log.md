# Where the AI was wrong

A running log, written as it happens.

## 2026-12-28: a sign-in limit that would have locked everyone out

**What the AI wrote.** Claude limited sign-in to 10 attempts per network address
in 15 minutes, using the auth library's built-in setting. The test passed.

**What was wrong.** The test set an `X-Forwarded-For` header itself. In the
running app, Next.js does not add that header when it forwards a request, so the
library could not tell visitors apart and counted them all together. Ten wrong
passwords from one person would have blocked sign-in for everybody.

**How it was caught.** By running the real app in Docker, signing in through a
browser, and reading the counters in the database. They were all stored under
`no-trusted-ip`.

**The fix.** Attempts are now counted per account in `sign-in-limit.ts`, and the
limits per address are loose. The new test guesses from many addresses at once
and checks that other people can still sign in.

## 2026-12-28: uploads over 10 MB hung without an error

**What the AI wrote.** Claude set the upload limit to 25 MB in the API and wrote
a test for it. The test passed.

**What was wrong.** The test sent files straight to the API. In the running app
they go through Next.js first, which cuts a request off at 10 MB. The API then
waited for the rest of the file, so the page said "Uploading" and never stopped.

**How it was caught.** By uploading a 20 MB file in a browser against the app
running in Docker.

**The fix.** `next.config.ts` raises the limit to 26 MB, and says why.

## 2026-12-28: a table where the year became a value

**What the AI wrote.** Claude's code decided that a table's first row was data,
not a header, if it had enough numbers in it.

**What was wrong.** "Region | 2025" is a header. The code took it for data, so
"North, 1,377" was stored without saying what 1,377 was or for which year. A
model reading that later would have had to guess.

**How it was caught.** By a test written before looking at the output, which
expected "Region: North; 2025: 1,377".

**The fix.** Years no longer count as numbers when looking for the header.

## 2026-12-28: a test score that was too kind

**What the AI wrote.** Claude's evaluation checked whether search had found the
right passage by looking for the expected number in it. It reported 21 of 21.

**What was wrong.** It looked for the digits anywhere, so an expected "73" was
found inside "737". One question counted as a success with the wrong passage.

**How it was caught.** By reading the passages behind a score that looked too
good. With whole numbers only, the honest result was 20 of 21.

**The fix.** The evaluation compares whole numbers. The writer now gets 8
passages instead of 6, which finds the missing one: 21 of 21, counted properly.

## 2026-12-29: an instruction blamed for what the output format did

**What the AI wrote.** The writer model refused questions although search had put
the right row in front of it. Claude took this for too much caution and softened
the instructions, three times.

**What was wrong.** The instructions were not the cause. The output format asked
for a list of statements and allowed it to be empty. The model wrote in its notes
"San Ramon with 430 employees affected", and then an empty list.

**How it was caught.** By reading the model's raw replies next to each other
instead of only the score. After "found" was moved ahead of the list, the model
answered "found: true" and still gave an empty list, which made the cause clear.

**The fix.** The format allows two shapes: "found: true" with at least one
statement, or "found: false" with none.

## 2026-12-29: "a larger reviewer" was the wrong advice

**What the AI wrote.** In both wrong answers of the evaluation, the reviewer had
approved a real sentence about something else. Claude's advice in the README was
to try a larger reviewer model.

**What was wrong.** Two other models approved the same kind of mistake. One
even claimed that the source gave the cost "for the operational readiness
flight", when the row said "AOA sensor system test". The form was the problem: it
asked for a reason and a yes or no, so a model could agree without ever naming
what the source was about.

**How it was caught.** By testing the reviewer alone, on 26 answers of which about
half were wrong on purpose. That takes half a minute per answer instead of three, and
shows what gets through.

**The fix.** The reviewer now writes down what the statement is about, what the
source is about and what the question asks for, before it decides. It also sees
the text around each cited line. With the old model a wrong contact still got
through, so the model changed as well, to Gemma 4. A third fault was not in the models at
all: the PDF reader lost half of the column name "Cost on U.S. operators".

## 2026-12-29: a deleted document would have lived on in a reply

**What the AI wrote.** A question can now reply to a part of an answer, and stores that
part. Claude's trigger for deleted documents emptied the stored parts first and the
answers second.

**What was wrong.** A new question could copy a part from an answer between those two
steps. The answer was then emptied, but the copy stayed, and "deleted means gone" was
no longer true.

**How it was caught.** By a test that asks a question while the deletion is running. It
fails with the first order.

**The fix.** The trigger empties the answers first, and then every part that was taken
from them.

## 2026-12-29: two looks that had to go

**What the AI made.** For the new screens, Claude first drew white pages with thin lines
and one yellow, then a set of bright paper colours, and began building the second one.

**What was wrong.** The first was flat. The second looked like a kindergarten, not like a
tool for documents.

**How it was caught.** Pramod looked at them. No test can say this.

**The fix.** Neutral greys, one blue and thin borders, in light and dark, shown as a
clickable draft and approved before any more screens were built.
