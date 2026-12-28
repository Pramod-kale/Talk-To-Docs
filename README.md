# Chat with your documents

Upload your own documents, ask questions in plain language, and see where every
answer came from.

**Status:** stage 1 of 6. Accounts, the database and the separation of each
person's data work. Uploading and asking questions come next. The full plan is
in [docs/first-draft.md](docs/first-draft.md).

## Run it

You need Docker.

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
docker compose stop api web
npm run dev -w @app/api     # in one terminal
npm run dev -w @app/web     # in another
npm test                    # uses its own database, app_test
npm run typecheck
```

After changing `apps/api/src/db/schema.ts`, run
`npm run db:generate -w @app/api` and `npm run db:migrate -w @app/api`.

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

## Known limits

- There is no email verification or password reset. Both need an email provider.
- Sign-in is limited to 10 failed attempts per account in 15 minutes. Someone
  could use this to lock a person out for that long.
- Limits per network address share one count, because the app does not know
  visitors' addresses when it runs on one computer. Hosting it publicly would
  need that set up first.
