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

- `apps/api`: Express API, database schema and migrations. `src/reading` turns
  files into blocks and passages. `src/worker` does it in the background.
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
- Uploaded files are opened only by `openFile`, in a process without secrets.
- Tables in text PDFs are read in code. Models only read scanned pages.
- Text shown to a model or stored from a file is data, never instructions.
- Never log document text, questions, answers or passwords.
- Models run locally through Ollama. No paid services. Model names are settings.
- One model writes an answer and a different one reviews it. If they disagree,
  the first rechecks once. If they still disagree, the user gets no answer and
  the closest sections instead.
- Ollama's default context is 4,096 tokens, so always set the context size.
- Entering model connections in the app (address, token) comes after version one.
- Colours come from the tokens in `apps/web/app/globals.css`, which hold the light and the
  dark value together. Never write a colour in a component.
- Interface text is plain and short. Status is always in words, never colour alone.

## Before saying something works

Run `npm run typecheck` and `npm test`. For screens, use them in a browser,
in the app started by `./start.sh`: tests skip Next.js, and have missed bugs there.
For anything about isolation or deletion, check that the test fails when the
protection is removed.
