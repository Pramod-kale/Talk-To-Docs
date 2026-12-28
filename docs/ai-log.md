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
