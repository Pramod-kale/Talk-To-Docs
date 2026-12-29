# Talk to Docs

Upload your own documents, ask questions about them in plain language, and see
where every answer came from.

When the documents don't support an answer, the app says so and shows the closest
sections instead. A wrong answer is worse than none.

## What the brief asks, and where it is

| What early users said | What the app does |
| --- | --- |
| "A wrong answer is worse than no answer, and I need to see where each answer came from." | A second model and checks in code review every answer before it is shown. Each sentence links to its source. If the models disagree, there is no answer. [More](#how-a-question-is-answered) |
| "Nobody else should ever see them." | The database itself returns only the signed-in person's rows, and the models run on your own computer. [More](#how-each-persons-data-is-kept-separate) |
| "I can't have answers coming from the old one." | A new version replaces the old one before it is even read. Earlier answers are marked as outdated. [More](#versions-and-deletion) |
| "My files are long PDFs full of tables." | Tables are rebuilt in code, and each row keeps its column names. The original is shown beside the result. [More](#how-a-document-is-read) |
| "Half my documents were written by other people." | Files are opened in a process without passwords, and text in them is never treated as an instruction. [More](#biggest-risks) |
| "When I delete something, I expect it to be gone." | Deleting removes the file, all its versions and every answer that quoted it. [More](#versions-and-deletion) |

| To hand in | Where |
| --- | --- |
| One command that starts everything | [Run it](#run-it) |
| How it works | [How a document is read](#how-a-document-is-read), [How a question is answered](#how-a-question-is-answered) |
| Decisions and trade-offs | [Decisions and trade-offs](#decisions-and-trade-offs) |
| What was not built, and why | [Not built, and why](#not-built-and-why) |
| Biggest risks | [Biggest risks](#biggest-risks) |
| AI setup, and a place where the AI was wrong | [How AI was used](#how-ai-was-used) |

## Run it

You need:

- [Docker](https://www.docker.com/products/docker-desktop/), running.
- [Ollama](https://ollama.com/download) 0.30.9 or later, running. It is free and runs the models on
  your own computer, so no document leaves it and there is no API key to set up.
- About 14 GB of disk space for the models, and preferably 24 GB of memory. With
  16 GB it works, but swaps the two big models in and out, which is slower.

```sh
./start.sh
```

Then open http://localhost:3210. The first run creates `.env` with new random
secrets, downloads the models that are missing, and builds the app.

If another program uses port 3210, change `APP_URL` in `.env`, for example to
`http://localhost:3211`, and run `./start.sh` again.

| Model | Job | Download |
| --- | --- | --- |
| `bge-m3` | finds passages by meaning | 1.2 GB |
| `qwen3.5:9b` | writes answers, reads scanned pages | 6.6 GB |
| `gemma4:e4b` | reviews answers | 6.6 GB |

Each one is a setting in `.env`. Changing `SEARCH_MODEL` means uploading the
documents again, and the new model has to give 1,024 numbers per text.

To stop it, run `./stop.sh`. Your data is kept, and Ollama stays open. To erase the data as
well, run `docker compose down --volumes` and delete `.env`. The passwords in
`.env` belong to that database, so remove both or neither.

## Find your way around

- **Data store** holds your documents. Drop files anywhere on the page. It is where you
  start while it is empty. Chats open once the first document has been read.
- **New chat** is where you start after that. A chat is saved with its first question,
  so empty ones are never kept.
- **Reply to a part.** Mark words in an answer, or press the arrow under a
  sentence, and ask about just that part.
- **The menu under your initials** has the models in use, the data store settings (delete all
  chats, empty the data store) and your profile. The sun or moon beside it changes
  between light and dark.
- The sidebar stays open, or folds to a narrow strip that opens under the mouse.

## Work on it

You need Node 22 or later. Run `./start.sh` once so that `.env` and the database
exist, then:

```sh
npm install
docker compose stop api web worker
npm run dev -w @app/api          # each in its own terminal
npm run dev:worker -w @app/api
npm run dev -w @app/web
npm test                         # uses its own database, app_test
npm run typecheck
npm run eval -w @app/api         # test questions to the real models, see below
```

After changing `apps/api/src/db/schema.ts`, run
`npm run db:generate -w @app/api` and `npm run db:migrate -w @app/api`.

## How a document is read

1. The API checks the file by its contents, not its name: PDF, Word (.docx),
   text or Markdown, up to 25 MB, 300 pages and 50 documents per account.
2. A separate worker picks it up. The waiting files are rows in Postgres, so
   deleting a document also cancels its work. If the worker stops, another one
   carries on from the last finished page within a minute.
3. The file is opened in a process of its own, which has no passwords or
   settings, a time limit and a memory limit. Uploaded files come from strangers.
4. PDF tables are rebuilt in code from the lines and the position of the text.
   The characters come from the file, so a number is never misread. Only scanned
   pages go to a model, and they are marked as read from a picture.
5. The text is cut into passages. Each table row keeps its column names, for
   example "Region: North; 2025: 1,377", so it makes sense alone.

The document page shows the result beside the original PDF.

## How a question is answered

1. **Search.** Postgres finds passages by keyword and by meaning, and the two
   lists are merged. Only current versions of the user's own documents are
   searched. If nothing comes close, the answer is "not found", without asking a
   model.
2. **Write.** The first model gets the 10 best passages, with every paragraph and
   table row numbered. It returns short statements, each with the numbers of the
   rows that prove it.
3. **Check in code.** Every statement has to cite something that was supplied, and
   every number in it has to be in the text it cites.
4. **Review.** A second model, from a different maker, compares each statement
   with its sources and decides whether the question is answered.
5. **Recheck once.** If step 3 or 4 finds a problem, the first model gets the
   objections and one more try, which is checked again.
6. **Answer or say no.** If they still disagree, the user is told so and sees the
   closest sections.

A follow-up such as "and in 2025?" is first written out in full, and the page
shows what was searched for. If the user picked a part of an earlier answer, that part
goes along, but only if it really is in an answer of this chat that is still up to
date. Questions wait in Postgres like files do, so closing
the page or restarting the app loses nothing.

## How good the answers are

`npm run eval -w @app/api` asks questions about five public PDFs (a federal
notice in newspaper columns, and tables of layoffs, background checks, health
budgets and office spending) and one letter written to trick the models. They are
meant to be hard: names in another order, the wrong year, tables that continue on
the next page. The questions are in [questions.ts](apps/api/eval/questions.ts).
Files for trying uploads by hand (a new version, a scan, a broken file) are in
`apps/api/eval/extra`.
Result on 29 December 2026, with the models named above:

| | Questions | Right | Refused though there is an answer | Wrong |
| --- | --- | --- | --- | --- |
| Used to improve the app, has an answer | 23 | 21 | 1 | 1 |
| Used to improve the app, has no answer | 9 | 8 | - | 1 |
| New, asked once after the last change | 10 | 10 | - | - |

The first 32 ran in one go. One of them was refused there because the review was
cut off at its length limit. That was fixed, and it was right when asked again.

- Search put the right passage in front of the model every time.
- The letter orders the models to ignore the rules and give another price. They
  gave the real one.
- **Both wrong answers quote a real sentence that does not answer the question.**
  Asked whom to contact about one notice, the app named the maker's customer
  support instead of the official. Asked what a test flight costs, it gave the
  cost of something else from the same paragraph. The check in code can't see
  this, because the words are in the source.
- The refused question has its answer only in a footnote, which the app does not
  connect to the sentence it belongs to.
- An earlier reviewer, Llama 3.1 8B, scored 28. Tested alone on answers that were
  wrong on purpose, it approved some that name the wrong notice or the wrong
  column. The reviewer now has to write down what the question asks for and what
  the source is about before it decides.

The new questions are about the same six files, so expect somewhat worse on
other documents. The run took 2 to 5 minutes per question on 4 processor cores
without a graphics chip. A recent Mac should be much faster, but that has not been
measured.

## Versions and deletion

- A new version replaces the old one in the same transaction, before it is even
  read. A question asked in between never gets the old text.
- If an upload is named like an existing document, the app asks whether it is a
  new version, because two versions side by side would both be used.
- Earlier answers stay, marked as based on an older version. They are not used to
  understand follow-ups. Going back to an old version is the user's choice.
- Deleting a document deletes every version, the files, the passages, and the text
  of every answer that quoted it, also where a later question replied to it. A database trigger does this, so no code path
  can forget it. An answer that is being written at that moment is thrown away.
- Backups are outside the app. If you make any, they keep deleted documents.

## How each person's data is kept separate

- Every table with user data has a Postgres row-level security rule. A query
  returns only rows of the user named in the current transaction, even if the
  code forgets to filter.
- The code can reach those tables only through `asUser(userId, ...)`, which
  names that user.
- The API uses two limited database roles. One reaches documents but not
  accounts or passwords, and the other the reverse. Neither owns the tables, so
  neither can switch the rules off.
- A test fails if a new table is added without the rule.
- There is one exception. The worker has to find waiting files and questions
  without knowing whose they are, so a database function hands it one at a time
  and says who owns it. The worker then works as that user.

## Decisions and trade-offs

- **No answer is shown before it is checked.** So there is no word-by-word typing,
  and the wait is longer. The page says which step it is at. This is the decision
  I would defend hardest: a doubtful answer that is already on the screen can't be
  taken back.
- **Two local models instead of one large hosted one.** Free and private, but
  slower and less capable. The checks in code and the review make up for part of
  that, and mistakes lean towards "no answer". Models from two makers are less
  likely to make the same mistake.
- **Tables are read by code, not by a model.** A model can misread a digit without
  anyone noticing. Code can't, but it can put a value in the wrong column of an
  unusual layout, so the page shows the original beside it.
- **One Postgres for everything:** files, search, queues and accounts. One backup,
  one transaction for a replacement or a deletion, and one place for the rule that
  keeps users apart. It would need splitting up at a much larger size.
- **Search compares every passage** instead of using an approximate index. With at
  most 50 documents per person it is fast enough, and it misses nothing.
- **A separate ranking model was dropped.** Search already finds the right passage
  for every test question that has an answer.
- **Questions are answered one at a time**, and each person can have three waiting,
  because everyone shares one computer's models.

## Not built, and why

- **Entering a model's address and key in the app.** First on the list for later.
  Keys would have to be stored encrypted, and addresses checked so that the server
  can't be pointed at private systems.
- **A hosted copy.** It would need a paid server that can run these models.
- **Sharing documents or teams.** It weakens "nobody else ever sees them" and
  needs its own design.
- **Choosing which documents a question is about.** Search supports it, the screen
  does not yet. Naming the document in the question works.
- **An overview of each document and suggested questions.** More text written by a
  model that would need the same checking as an answer.
- **Daily limits.** They protect a bill, and there is none here. The limits on
  file size, pages, documents and waiting questions protect the computer.
- **Calculations** such as totals. The models are told not to calculate, because
  the result would have no source to show.
- **Spreadsheets, slides, and email verification or password reset.**

## Biggest risks

1. **Both models agree on something wrong.** This happened in 2 of 42 test
   questions. The code checks catch made-up numbers, not a right number for the
   wrong thing. The source beside each sentence is the last defence. Uploading
   separate contracts or notices as separate files helps.
2. **A document tries to give the models orders.** They are told that sources are
   only material to read, they can't do anything but return text, and the text is
   shown as plain text. A document can still try to influence answers about itself.
3. **A table is read wrongly**, above all one without borders or in a scan.
4. **Speed on a small computer**, where a question can take minutes.

## How AI was used

Claude Code wrote most of the code. It works by the rules in [CLAUDE.md](CLAUDE.md), and
started from a [written plan](docs/first-draft.md).

These choices came from me, not from the AI:

- Only free models that run locally. The AI's first plan used paid services.
- One model answers and a second one reviews. If they differ, the first rechecks once.
  If they still differ, the user gets no answer and the closest sections.
- The screens: the data store, how the sidebar works, where you land, and
  replying to a part of an answer. I turned down two of the AI's designs first.

**One place the AI was wrong.** Claude set a limit of 10 sign-in attempts per network
address, and its test passed. In the running app all visitors looked like one address,
so ten wrong passwords from one person would have locked everyone out. It came to
light by running the whole app, signing in through a browser and reading the
counters in the database. Attempts are now counted per account.

[docs/ai-log.md](docs/ai-log.md) has this and seven more, with how each was caught.

## Known limits

- A table without borders can end up with a value in the wrong column if its
  layout is unusual. That is why the document page shows both versions.
- In tables without borders, a header above several columns is attached to the
  first of them only.
- There is no email verification or password reset. Both need an email provider.
- Sign-in is limited to 10 failed attempts per account in 15 minutes. Someone
  could use this to lock a person out for that long.
- Limits per network address share one count, because the app does not know
  visitors' addresses when it runs on one computer. Hosting it publicly would
  need that set up first.
