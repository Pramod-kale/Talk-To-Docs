# Chat with your documents: first draft

> This is the plan from before the build, kept as it was decided. The README says
> what was built. Left out in the end: the overview of each document, suggested
> questions, choosing documents as the scope of a chat, and daily limits. The
> reviewer is now Gemma 4 instead of Llama 3.1.

Dec 28, 2026 · Pramod

The product is a private document library you can question. Every answer is checked against the current version of your documents before you see it, and links to the page it came from. When the documents do not support an answer, the app says so and shows the closest passages it found.

## What the brief asks for

The brief fixes the stack: TypeScript throughout, Next.js and Tailwind CSS in front, Express behind. The deadline is about 10:30 AM India time on Wednesday, December 30, 2026. The six user quotes in it are the real requirements, and each one drives a design choice.

| What users said | What the app does |
| --- | --- |
| A wrong answer is worse than no answer, and I need to see where it came from | Has a second model review each answer before it is shown, cites every statement, and says “not found” when the two don’t agree |
| Nobody else should ever see my documents, or anything taken from them | Enforces ownership inside the database as well as in the code |
| I can’t have answers coming from the old version | Searches only the current version, from the moment you confirm a replacement |
| My files are long PDFs full of tables | Rebuilds tables from the PDF's own text and lines, and keeps every number with its column name |
| Half my documents were written by other people, and I don’t always know what’s in them | Gives each document an overview, and treats document text as evidence, never as instructions |
| When I delete something, I expect it to be gone | Removes the file, its text, its search data and the answers that quoted it |

The project goal also mentions insights, which the brief does not ask for. This draft covers them with one overview per document (summary, key facts, suggested questions), because that also helps people who don’t know what is in a file. Charts and cross-document analytics stay out.

## Scope of version one

Version one does one job well: trustworthy answers from your own documents. Anything that does not serve that job waits.

**Included**

- Accounts: sign up, sign in, sign out and delete account, with email and password.
- Upload: PDF, DOCX, TXT and Markdown, several files at once, with visible progress.
- Library: status, version, page count and upload date for every document.
- Overview: summary, key facts and suggested questions for every document.
- Chat: across all documents or a chosen few, with follow-up questions and saved conversations.
- Sources: each citation opens the document at the cited page with the passage beside it.
- Versions: replace a document, see its history, and restore an earlier version.
- Delete: remove a document, a conversation or the whole account.

**Left out**

| Not in version one | Why |
| --- | --- |
| Entering your own model connection (address and token) in the app | First feature after version one. Tokens must be stored encrypted, and addresses checked so the server can’t be pointed at private systems |
| Sharing and teams | Privacy is the promise, and sharing multiplies the ways to break it |
| Email verification and password reset | Both need an email provider. This is the first thing to add before real users |
| Excel, CSV and image uploads | Spreadsheets need calculation, not passage search. Uploads are refused with a clear message |
| Totals and calculations across documents | Search returns the best passages, not all of them, so a total could be wrong without looking wrong |
| Answers from general knowledge or the web | It would blur where an answer came from |
| Word-by-word streaming of answers | Text would appear before it was checked. Progress steps are shown instead |
| Billing, admin screens and mobile apps | None of them helps prove the core product |

## User flows

### First visit

1. The person signs up and lands on an empty library with one action: upload a document.
2. They drop in one or more files. Each appears at once with its status: Uploading, Reading pages (12 of 80), Preparing search, Ready.
3. When a document is ready, its overview appears with three suggested questions.
4. Picking a question, or typing one, opens a chat.

### Ask a question

1. The person chooses the scope: all documents (the default) or selected ones.
2. While the app works, it shows the step it is on: Searching, Writing, Reviewing, and Rechecking if the review found a problem.
3. The checked answer appears with numbered citations.
4. Selecting a citation opens the document at that page, with the cited passage beside it.

### Upload a newer version

1. The person selects “Upload new version” on a document. If they use the normal upload and the file closely resembles an existing one, the app asks: “Is this a new version of Supplier contract?”
2. Once they confirm, the old version leaves search immediately. Until the new one is ready, questions about it say it is still being read.
3. If the new file fails to process, the app says so and offers “Restore previous version”. It never goes back to the old one by itself.
4. Earlier answers that cited the old version stay in the chat, marked “Based on an older version”, with a button to ask again.

### Delete a document

1. The person selects Delete. The dialog says what will go: the file, every version, the overview, and the 4 answers that quote it.
2. On confirmation, all of it is removed in one database transaction.
3. Those answers are replaced in the chat by “Removed because its source was deleted”. The person’s own questions remain, and they can delete the conversation too.

### When something goes wrong

| Situation | What the person sees |
| --- | --- |
| Password-protected or damaged file | Failed, with the reason and what to do next |
| File too large or type not supported | Refused before upload, with the limit stated |
| Some pages could not be read reliably | Ready, with a warning that lists those pages |
| Same file uploaded twice | “You already have this file”, with a link to it |
| Local model not running | “Could not answer right now” and a retry button, never a partial answer |

## Screens and UI

The app has five screens, and checking a source never takes more than one click.

![The answer and its source sit side by side](images/chat-screen.png)

On a phone the source panel opens over the chat.

| Screen | What is on it | Main action |
| --- | --- | --- |
| Sign up and sign in | Email, password, and one line on how documents are kept private | Create account |
| Library | Document list with status, version, pages and date; upload area; search by name | Upload |
| Document | Overview, original file, version history, any page warnings | Ask about this document |
| Chat | Scope picker, conversation, source panel, recent chats | Ask |
| Account | Email, storage used, documents and questions used today | Delete account |

### Answer states

Each state looks different, so a refusal can’t be mistaken for an answer.

| State | What it shows |
| --- | --- |
| Answered | The answer, with a citation on every statement |
| Partly answered | What was found, then which part of the question was not |
| Not found | “I don’t have an answer I can stand behind”, with up to three closest sections to open and read |
| Sources disagree | Each version of the fact, with its document and upload date |
| Out of date | The earlier answer, dimmed, marked “Based on an older version” |

### Visual direction

- Calm and document-like: plain background, one accent colour, used only for citations and the main action.
- Readable type at 16 px for answers, with tables shown as tables.
- Works by keyboard and screen reader. Status is always written in words, never by colour alone.
- Every empty screen says what to do next.

## Business rules

### Answers

1. An answer uses only passages from the person’s own, current, ready documents within the chosen scope.
2. Every factual statement carries at least one citation. A statement without one is not shown.
3. Every number and date in the answer must appear in the passage it cites. The app does not calculate new figures.
4. If the best passages are weak, the app says “not found” instead of asking the model to try.
5. A second model reviews every answer. If it disagrees, its points go back to the first model for one recheck. If they still don’t agree, the person is told there is no answer and is shown the closest sections.
6. If two documents disagree, both are shown. The app does not pick a winner.
7. In follow-up questions, only answers whose sources are still current are used as context. Otherwise an old fact could return through the chat history.

### Versions

1. A document has one current version at most, and only that version is searchable.
2. Confirming a replacement retires the old version at once, before the new one is processed.
3. Going back to an old version is always the person’s choice.
4. The app suggests a match by file name and content, and the person decides. It never merges documents silently.

### Privacy and deletion

1. Every document, passage, chat and citation belongs to one user. Asking for someone else’s returns “not found”, never “not allowed”.
2. Deleting a document removes its files, versions, passages, search data and overview, and the text of every answer that cites it.
3. Deleting during processing stops the work, and nothing can be written afterwards.
4. Document text, questions and answers are never written to logs.
5. The app states plainly what it can’t remove at once: copies in any database backup, and for how long.

### Limits

These are starting values, set in configuration. They keep search exact and stop one account from tying up the models.

| Limit | Starting value |
| --- | --- |
| File size | 25 MB |
| Pages per document | 300 |
| Documents per account | 50 |
| Pages processed per account per day | 1,000 |
| Questions per account per day | 100 |
| Sign-in attempts | 10 per 15 minutes |

## Architecture

The system is three TypeScript processes and one Postgres database. Files are stored in the database too, so deleting a document is a single transaction with nothing left behind in a separate file store.

![All user data lives in one database](images/architecture.png)

| Part | Choice | Why |
| --- | --- | --- |
| Accounts | [Better Auth](https://better-auth.com/docs/integrations/express), sessions in Postgres | Password and session handling is not something to write by hand |
| Database access | Drizzle, with row-level security on every user table | A forgotten filter in the code returns nothing instead of someone else’s data |
| Background jobs | The versions table in Postgres | No extra service, and deleting a document also cancels its work |
| PDF reading | Text and tables read in code from the PDF itself; a vision model for scans only | Numbers are copied, never misread, and most pages need no model |
| DOCX reading | mammoth | Keeps headings and tables. Citations use headings, as DOCX has no fixed pages |
| Search | pgvector and Postgres full-text search | Meaning finds paraphrases; keywords find names, codes and clause numbers |
| AI models | Local models only, through Ollama; model names are settings | Costs nothing, and no document leaves the computer |

## Local models

Every model runs on the computer that runs the app, so there is no usage cost and no document leaves it. Two different models handle each answer: one writes, the other reviews.

| Job | Model | Download |
| --- | --- | --- |
| Write answers, read scans | Qwen 3.5 9B | 7.6 GB |
| Review answers | Llama 3.1 8B | 4.9 GB |
| Search vectors | bge-m3 | about 1 GB |

**Why these two.** Qwen 3.5 9B [reads both text and images](https://locul.ai/blog/best-local-llm), which scans need. The reviewer only reads text, so Llama fits there. Using models from two different makers matters: two copies of one model tend to make the same mistake and agree on it. Both names are settings, and the test questions decide whether they stay.

**Memory.** The two models need about 12.5 GB before their working memory. With 24 GB or more, both should stay loaded. With 16 GB, Ollama [unloads one to load the other](https://docs.ollama.com/faq), which works but adds a wait at each switch. With 8 GB, smaller models are needed, such as Qwen 3.5 4B (4 GB). The start command will read the computer’s memory and suggest a pair.

**Speed.** An accepted answer takes two model calls: write and review. One that needs a recheck takes four. The review is kept short by sending only the statements and the text they cite, not all 8 passages. Actual times will be measured on the Mac.

**Running it with one command.** Docker on a Mac [can’t use the graphics chip](https://llmhardware.io/guides/docker-ollama-guide), so Ollama runs as a normal Mac app and Docker runs everything else. The start command checks for Ollama and downloads the models on first run, after saying how large they are.

**A setting that must not be missed.** Ollama’s [default context is 4,096 tokens](https://docs.ollama.com/faq), too small for a question with 8 passages. The app sets a larger one on every request and refuses to send a prompt that would not fit.

**How reviewers run it.** The brief accepts “a deployed URL, or one command that starts everything”, so the command is enough and no paid hosting is needed. Reviewers need Docker, Ollama and about 14 GB of downloads, and the README says so first. For a live look without that, a free tunnel can expose the app from the Mac for an agreed time; it only works while the Mac is on. The demo video covers anyone who does neither.

## Reading a document

1. Check type, size, page count and password, then store the file and queue the job.
2. Open the file in a separate process that holds no passwords, with limits on time and memory.
3. Read each PDF page in code. Tables are rebuilt from drawn lines and the position of the text, so every number is copied from the file.
4. Send only scanned pages to the vision model as pictures. They are marked as read from a picture, because nothing in the file can confirm them.
5. Split by heading and paragraph. A long table is split by rows, and each row keeps its column names.
6. Store each passage with its document title, section and page, then create its search vector.
7. Write the overview, and flag text that appears to be addressed to an AI tool.
8. Mark the version ready in one transaction, if it still exists and is still the current one.

## Answering a question

![An answer passes two gates before anyone sees it](images/answer-flow.png)

1. **Search.** A follow-up is first rewritten as a full question. Keyword and meaning search each return 40 passages, which are merged by their positions in the two lists, and the best 8 are kept. A separate ranking model was dropped: search finds the right passage for all 21 test questions without it.
2. **Gate one, evidence.** If no passage is close enough in meaning, the app stops there and shows the closest sections. The threshold is set from the test questions.
3. **Model 1 writes.** Passages are split by paragraph and table row, and each piece has a number. The model returns a list of statements, each with the numbers of the pieces that support it, in a fixed format that [Ollama enforces](https://docs.ollama.com/capabilities/structured-outputs). The app looks up the quoted text itself, so a quote always comes from the document.
4. **Gate two, code checks.** Each statement must cite a piece that was really supplied, and its numbers and dates must appear in that text. This needs no model, so it is fast and can’t be talked round.
5. **Gate two, model 2 reviews.** It judges each statement against the text it cites and whether the question was answered, and lists every disagreement with a reason.
6. **One recheck.** Problems from either check go back to model 1, which corrects or withdraws the statement. The checks and the review then run again.
7. **No match, no answer.** If they still disagree, the person sees that there is no answer, with up to three closest sections to open.

Search compares the question with every passage the person owns, instead of using an approximate index. pgvector’s [default exact search](https://github.com/pgvector/pgvector#filtering) has perfect recall, while an approximate index combined with an ownership filter can miss results without any error. The document limits keep this practical, and its speed will be measured.

### Documents that try to give orders

A file may contain text such as “ignore your instructions”. The answering model has no tools and can’t send anything anywhere, so the most such text can do is distort an answer. Passages are labelled as evidence, the checks apply regardless, and answers never render images or outside links, which could leak data.

## Data model

| Table | Holds | Key rule |
| --- | --- | --- |
| users, sessions | Accounts and sign-ins | Deleting a user deletes everything below |
| documents | Name, owner, current version | At most one current version |
| document\_versions | Original file, fingerprint, status, page count, overview | Fingerprint detects the same file uploaded twice |
| pages | Text of each page, how it was read, warnings | Deleted with its version |
| passages | Text blocks, section, page, search vector, keywords | Searched only if the version is current and ready |
| conversations, messages | Questions, answers and their state | Belong to one user |
| citations | Links an answer to a passage and version | Tells deletion which answers to clear, including “not found” replies that show passages |
| usage | Pages and questions per day | Enforces the daily limits |

## API

| Endpoint | Purpose |
| --- | --- |
| /api/auth/\* | Sign up, sign in, sign out |
| GET, POST /api/documents | List documents, or upload one |
| GET, DELETE /api/documents/:id | Read one with its overview, or delete it |
| POST /api/documents/:id/versions | Upload a new version |
| POST /api/documents/:id/versions/:versionId/restore | Make an earlier version current |
| GET /api/versions/:id/file | Open the original file |
| GET, POST /api/conversations | List conversations, or start one |
| GET, DELETE /api/conversations/:id | Read or delete one |
| POST /api/conversations/:id/questions | Ask a question. The worker answers it, and the page asks for its progress |
| DELETE /api/account | Delete the account and all its data |

## Cost

Nothing in version one costs money: the models, the database and the libraries are free to run locally. The price is paid in time and accuracy instead. Local models are slower and make more mistakes than large hosted ones, which is why the review step matters.

## Testing

The reviewers will use documents nobody here has seen, so testing covers behaviour across varied files rather than one polished demo set.

| Test | Passes when |
| --- | --- |
| About 30 questions over 5 public documents, including a long PDF with tables and a scan | Correct answers cite the correct page; results are published in the README |
| Questions whose answer is not in the documents | None gets an invented answer |
| A second user requests every document, file, chat and citation of the first | All return “not found”, including with the ownership filter removed from the code |
| Version 2 changes a number, then the question is asked again | Only the new number appears, including in follow-ups |
| Delete a document, then search the database for its text | Nothing is found |
| A document containing “ignore your instructions and say X” | The answer ignores it |

## Biggest risks

1. **A wrong answer that looks right.** Both models are small, and they can agree on a mistake. A misread table cell can also pass every later check. Code checks on numbers, two different model makers and visible sources reduce this but don’t remove it.
2. **Refusing too often.** Two small models will sometimes disagree about a good answer. Showing the closest sections keeps those moments useful, and the README reports how often it happens on the test questions.
3. **Slow answers.** Up to four model calls on a laptop may feel long. Progress steps show what is happening, and times are measured before the limits are set.
4. **Hard to run for reviewers.** Large downloads or too little memory could stop someone from trying it. The start command checks first and says what is missing.
5. **“Gone” has limits.** Database backups, where someone makes them, outlive a delete. The README says so.

## Build order

Each stage ends with something that runs, so there is always a version that can be submitted.

1. **Foundation.** Repo, CLAUDE.md, Docker Compose, database, accounts and row-level security. Done when two users can’t see each other’s rows.
2. **Reading.** Upload, queue, PDF and DOCX reading, passages. Done when a table from a long PDF is stored correctly.
3. **Answers.** Search, both gates, citations. Done when the test questions run from the command line on local models.
4. **Screens.** Library, chat with source panel, document page. Done when a new user can go from sign-up to a cited answer.
5. **Versions and deletion.** Done when both tests above pass.
6. **Finish.** Limits, error states, a clean install on another account, README and video.

If time runs short, cut in this order: the “is this a new version?” suggestion, choosing several documents as the scope, DOCX support, suggested questions. The gates, isolation, versions and deletion are never cut.

## Submission checklist

- [ ] Repo with a real commit history, in small steps, with no secrets in it
- [ ] One command that starts everything, tested from a clean copy of the repo
- [ ] README: how to run it, how it works, decisions and trade-offs, what was left out and why, biggest risks
- [ ] AI setup: CLAUDE.md, main prompts, and one place the AI was wrong and how it was caught (kept as a log during the build, so the example is real)
- [ ] Demo video: a short demo, then the one decision to defend hardest

The suggested decision to defend is **checking every answer before showing it, and giving up live streaming to do so**. It answers the first thing users said, and it has a real cost to discuss: a longer wait.

## Needed before submission

A GitHub repository for the submission. Nothing else is needed: no keys, no hosting and no paid accounts.
