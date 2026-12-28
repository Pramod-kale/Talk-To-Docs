# Chat with your documents

A take-home project. Users upload documents and ask questions about them with
retrieval-augmented generation (RAG). The plan is in `docs/first-draft.md`.

## Rules from the brief

- TypeScript throughout. Next.js and Tailwind CSS in front, Express behind.
- Build the product itself: no ready-made "chat with your docs" product or template.
- No secrets in the repo.
- A wrong answer is worse than no answer. Every answer shows where it came from.
- Nobody else ever sees a user's documents or anything taken from them.
- Answers never come from a replaced version. Deleted means gone.

## Layout

- `apps/api`: Express API, database schema and migrations.
- `apps/web`: Next.js screens. It forwards `/api/*` to the API, so the browser
  uses one address.
- `docs/ai-log.md`: where the AI was wrong and how it was caught. Add real
  entries as they happen.

## Rules for the code

- User data is reached only through `db.asUser(userId, ...)`. Never add another
  way in.
- Every new table in the `public` schema has `userId: ownerId()` and
  `ownerOnly()`. A foreign key to another user table includes `user_id`.
- Someone else's record gives the same 404 as a missing one.
- Never log document text, questions, answers or passwords.
- Models are a setting. Do not tie the code to one provider, and do not download
  a local model until the user has chosen between Qwen and Llama.
- Interface text is plain and short. Status is always in words, never colour alone.

## Before saying something works

Run `npm run typecheck` and `npm test`. For screens, use them in a browser.
For anything about isolation or deletion, check that the test fails when the
protection is removed.
