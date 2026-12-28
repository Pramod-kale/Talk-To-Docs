# Chat with your documents

Upload your own documents, ask questions in plain language, and see where every
answer came from.

**Status:** stage 2 of 6. You can create an account, upload documents, and see
what the app read on each page. Asking questions comes next. The full plan is
in [docs/first-draft.md](docs/first-draft.md).

## Run it

You need Docker. To read scanned pages you also need [Ollama](https://ollama.com)
running on the same computer, with the model named by `READER_MODEL` in `.env`
(`ollama pull qwen3.5:9b`). Without it, everything else works and scanned pages
get a warning. You can start Ollama later and press "Try again".

```sh
./start.sh
```

Then open http://localhost:3000. The first run creates `.env` with new random
secrets and builds the app.

To stop it, run `docker compose down`. Your data is kept. To erase the data as
well, run `docker compose down --volumes` and delete `.env`. The passwords in
`.env` belong to that database, so remove both or neither.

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
- There is one exception. The worker has to find waiting files without knowing
  whose they are, so a database function hands it one file at a time and says who
  owns it. The worker then reads that file as that user.

## Known limits

- A table without borders can end up with a value in the wrong column if its
  layout is unusual. That is why the document page shows both versions.
- Headers that span several columns are attached to the first of them only.
- There is no email verification or password reset. Both need an email provider.
- Sign-in is limited to 10 failed attempts per account in 15 minutes. Someone
  could use this to lock a person out for that long.
- Limits per network address share one count, because the app does not know
  visitors' addresses when it runs on one computer. Hosting it publicly would
  need that set up first.
