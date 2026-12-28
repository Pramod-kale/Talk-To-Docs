# Chat with your documents: first draft

Dec 28, 2026 · Pramod

The product is a private document library you can question. Every answer is checked against the current version of your documents before you see it, and links to the page it came from. When the documents do not support an answer, the app says so and shows the closest passages it found.

## What the brief asks for

The brief fixes the stack: TypeScript throughout, Next.js and Tailwind CSS in front, Express behind. The deadline is about 10:30 AM India time on Wednesday, December 30, 2026. The six user quotes in it are the real requirements, and each one drives a design choice.

| What users said | What the app does |
| --- | --- |
| A wrong answer is worse than no answer, and I need to see where it came from | Checks each answer before showing it, cites every statement, and says “not found” when the evidence is weak |
| Nobody else should ever see my documents, or anything taken from them | Enforces ownership inside the database as well as in the code |
| I can’t have answers coming from the old version | Searches only the current version, from the moment you confirm a replacement |
| My files are long PDFs full of tables | Reads pages with tables as images as well as text, and keeps tables as tables |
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
2. While the app works, it shows the step it is on: Searching, Reading 8 passages, Checking the answer.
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
| AI service unavailable | “Could not answer right now” and a retry button, never a partial answer |

## Screens and UI

The app has five screens, and checking a source never takes more than one click.

![The answer and its source sit side by side](images/chat-screen.png)

Library · New chat · Recent chats · Notice periods · Warranty terms · Account\
Asking: all documents\
How much notice must we · give to end the contract?\
Either party must give 90 days · written notice. · 1 · For non-payment it is 14 days. · 2\
Checked against 2 passages · Supplier contract, version 3 (current)\
Ask about your documents\
Supplier contract · Version 3, page 12 of 48 · Cited passage · Either party may terminate on · ninety (90) days written notice. · Original PDF page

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
| Not found | “I could not find this in your documents”, with up to three closest passages |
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
5. If a check fails, the app tries once more. If it fails again, the result is “not found” with the closest passages.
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
5. The app states plainly what it can’t remove at once: copies held by the AI providers and in database backups, and for how long.

### Limits

These are starting values, set in configuration. They keep search exact and protect the API bill on a public URL.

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

Next.js web app · Serves the screens and · forwards API requests\
Browser · Holds a session cookie\
Express API · Accounts, uploads, library, chat · and the answer checks\
Postgres with pgvector · Files, passages, search data, · chats and the job queue · Ownership enforced on each row\
Processing worker · Reads pages, builds passages · and writes the overview\
AI models · Local or hosted · Language model · Reads tables and scans · Writes the answers · Checks the answers · Search models · Makes search vectors · Ranks the passages

| Part | Choice | Why |
| --- | --- | --- |
| Accounts | [Better Auth](https://better-auth.com/docs/integrations/express), sessions in Postgres | Password and session handling is not something to write by hand |
| Database access | Drizzle, with row-level security on every user table | A forgotten filter in the code returns nothing instead of someone else’s data |
| Background jobs | pg-boss | A queue inside Postgres, so there is no extra service to run |
| PDF reading | The PDF’s own text and layout first; a vision model for pages with tables or scans | Most pages need no model, which matters most when the model runs on a laptop |
| DOCX reading | mammoth | Keeps headings and tables. Citations use headings, as DOCX has no fixed pages |
| Search | pgvector and Postgres full-text search | Meaning finds paraphrases; keywords find names, codes and clause numbers |
| AI models | One setting chooses local or hosted models | Building costs nothing, and the reviewers still get a working URL |

## Local and hosted models

The app can run entirely on local models, at no cost and with no document leaving the computer. The deployed URL still needs a hosted model, because reviewers can’t depend on a laptop being switched on. So the app supports both, and the build starts on local.

| Job | Local mode | Hosted mode |
| --- | --- | --- |
| Read tables and scans | Qwen 3.5 9B through Ollama | Claude Haiku 5.5 |
| Write and check answers | Qwen 3.5 9B through Ollama | Claude Opus 5.6 writes, Haiku 5.5 checks |
| Search vectors | bge-m3 through Ollama | Voyage voyage-4 |
| Rank passages | bge-reranker-v2-m3 inside the API process | Voyage rerank-3 |
| Used for | Building, testing, private use | The URL the reviewers open |

**Which local model.** Qwen 3.5 9B [reads both text and images](https://locul.ai/blog/best-local-llm) and is a 7.6 GB download aimed at 16 GB of memory. The Llama options fit less well: Llama 3.1 8B reads text only, [Llama 3.2 Vision](https://registry.ollama.ai/library/llama3.2-vision) supports only English for images, and Llama 4 Scout is 67 GB. The model name is a setting, so a Llama model can be tried on the same test questions.

**What local costs in quality.** A small model is expected to misread more tables and miss more answers than Claude. The same checks apply in both modes, so most failures should become “not found” rather than wrong answers. The checker is the same small model, though, so it is a weaker safety net. The test questions run in both modes, and the README reports both results.

**Speed.** Scans and tables will be slow on a laptop. Time per page and per answer will be measured before the limits are fixed for local mode.

**Running it with one command.** Docker on a Mac [can’t use the graphics chip](https://llmhardware.io/guides/docker-ollama-guide), so Ollama runs as a normal Mac app and Docker runs everything else. Without an API key, the start command checks for Ollama and downloads the models on first run.

**Switching modes.** Vectors from different models can’t be compared. Each passage records its model, and changing mode rebuilds the search data.

## Reading a document

1. Check type, size, page count and password, then store the file and queue the job.
2. Read the text and its position on each PDF page. Pages of plain paragraphs are finished at this point.
3. Send pages with tables, and scanned pages, to the vision model as images. It returns structured text, with tables as tables.
4. Compare every number in the result with the PDF’s own text. Retry a page that doesn’t match, then flag it if it still doesn’t. Scanned pages have no text to compare, so they are marked “read from image”.
5. Split by heading and paragraph. A table stays whole; one that is too long is split by rows, with its header repeated in each part.
6. Store each passage with its document title, section and page, then create its search vector.
7. Write the overview, and flag text that appears to be addressed to an AI tool.
8. Mark the version ready in one transaction, if it still exists and is still the current one.

## Answering a question

![An answer passes two gates before anyone sees it](images/answer-flow.png)

Question\
Search current versions only\
Rank and keep the best 8\
Evidence strong?\
Write answer with citations\
Checks pass?\
Show the answer\
Say not found, show closest passages\
yes\
no\
yes\
failed once, try again\
failed twice

1. **Search.** A follow-up is first rewritten as a full question. Keyword and meaning search each return 40 passages, which are merged and ranked, and the best 8 are kept.
2. **Gate one, evidence.** If the best ranking score is below a threshold, the app stops there. The threshold is set from the test questions, separately for each mode.
3. **Write.** Passages are split by paragraph and table row, and each piece has a number. The model returns a list of statements, each with the numbers of the pieces that support it, in a fixed format that Claude and [Ollama](https://docs.ollama.com/capabilities/structured-outputs) can both enforce. The app looks up the quoted text itself, so a quote always comes from the document.
4. **Gate two, checks.** Code confirms that each statement cites a piece that was really supplied, and that its numbers and dates appear in that text. A second model call then judges whether the cited text supports the statement.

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
| POST /api/conversations/:id/messages | Ask a question; streams progress steps, then the checked answer |
| DELETE /api/account | Delete the account and all its data |

## Cost

Local mode has no usage cost. In hosted mode, reading a 100-page PDF should cost at most about $0.12, and an answer about $0.06 to $0.10. If the reviewers upload 10 such documents and ask 100 questions, that is roughly $7 to $11. These are estimates from list prices and assumed lengths, to be replaced with measured numbers.

- Reading: up to 4,600 input tokens a page ([Claude’s stated maximum](https://platform.claude.com/docs/en/build-with-claude/pdf-support) for text plus image) and 1,500 output, at $0.10 and $0.50 per million tokens. Plain pages cost nothing.
- Answering: about 8,000 input and 1,500 output tokens, at $4 and $20 per million, plus the check.
- Search vectors and ranking: under a cent for each. Voyage gives [200 million free tokens](https://docs.voyageai.com/docs/pricing) per model.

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

1. **A wrong answer that looks right.** A misread table cell can pass every later check. Comparing numbers with the PDF text reduces this, but scans don’t have that protection, so they carry a warning.
2. **Refusing too often.** Strict checks will block some good answers. Showing the closest passages keeps those moments useful, and the threshold is tuned on the test questions.
3. **Documents leave the app.** In hosted mode, passages go to two AI providers; in local mode, to none. Anthropic deletes API data [within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), with exceptions such as policy enforcement. Voyage may store and train on data unless the account [opts out](https://docs.voyageai.com/docs/faq), which needs a payment method. That is accepted for this project, and the README will say so.
4. **“Gone” has limits.** Provider copies and database backups outlive a delete by some days. The app and the README say so.
5. **Cost abuse.** Anyone can sign up on a public URL, so daily limits per account and a spending cap at each provider are needed from the first deployment.

## Build order

Each stage ends with something that runs, so there is always a version that can be submitted.

1. **Foundation.** Repo, CLAUDE.md, Docker Compose, database, accounts and row-level security. Done when two users can’t see each other’s rows.
2. **Reading.** Upload, queue, PDF and DOCX reading, passages. Done when a table from a long PDF is stored correctly.
3. **Answers.** Search, both gates, citations. Done when the test questions run from the command line on local models.
4. **Screens.** Library, chat with source panel, document page. Done when a new user can go from sign-up to a cited answer.
5. **Versions and deletion.** Done when both tests above pass.
6. **Finish.** Limits, error states, hosted models, deployment, README and video.

If time runs short, cut in this order: the “is this a new version?” suggestion, choosing several documents as the scope, DOCX support, suggested questions. The gates, isolation, versions and deletion are never cut.

## Submission checklist

- [ ] Repo with a real commit history, in small steps, with no secrets in it
- [ ] Deployed URL on hosted models, plus one command that starts everything, with local models if there is no API key
- [ ] README: how to run it, how it works, decisions and trade-offs, what was left out and why, biggest risks
- [ ] AI setup: CLAUDE.md, main prompts, and one place the AI was wrong and how it was caught (kept as a log during the build, so the example is real)
- [ ] Demo video: a short demo, then the one decision to defend hardest

The suggested decision to defend is **checking every answer before showing it, and giving up live streaming to do so**. It answers the first thing users said, and it has a real cost to discuss: a longer wait.

## Needed before deployment

Nothing here blocks the build, which starts on local models.

- An Anthropic API key with a spending cap, and a Voyage API key.
- A hosting account. Railway and Render are the candidates; both need checking for pgvector, a background worker and price.
- A GitHub repository for the submission.
