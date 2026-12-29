import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, test } from "vitest";
import { answerQuestion, type Models } from "../src/answering/answer.js";
import { checkStatements, numbersIn } from "../src/answering/checks.js";
import { evidenceText, numberEvidence } from "../src/answering/evidence.js";
import type { FoundPassage } from "../src/answering/search.js";
import { createOllama, ModelTimeoutError, ModelUnavailableError } from "../src/models/ollama.js";

const passage = (over: Partial<FoundPassage> = {}): FoundPassage => ({
  id: crypto.randomUUID(),
  documentId: "d1",
  versionId: "v1",
  documentName: "Sales report",
  section: "Regions",
  firstPage: 4,
  lastPage: 4,
  similarity: 0.7,
  pieces: [
    { page: 4, text: "Sales grew in every region." },
    { page: 4, header: ["Region", "2025"], rows: [["North", "1,377"], ["South", "988"]] },
  ],
  ...over,
});

test("every paragraph and table row can be cited on its own", () => {
  const evidence = numberEvidence([passage()]);
  expect(evidence.map((e) => [e.number, e.page, e.text])).toEqual([
    [1, 4, "Sales grew in every region."],
    [2, 4, "Region: North; 2025: 1,377"],
    [3, 4, "Region: South; 2025: 988"],
  ]);
  expect(evidenceText(evidence)).toContain("Document: Sales report. Section: Regions\n[1] Sales grew");
});

test("a table row always comes with the title of its table, which can say the unit", () => {
  const title = "Health outlay (Rs. in 000)";
  const evidence = numberEvidence([
    passage({ pieces: [{ page: 1, title, header: ["State", "Total"], rows: [["Goa", "5"], ["Assam", "7"]] }] }),
  ]);
  expect(evidenceText(evidence)).toContain(`[1] ${title}\n[2] State: Goa; Total: 5\n[3]`);
  expect(evidenceText(evidence.slice(2))).toContain(`(Table: ${title})\n[3] State: Assam`);
});

describe("checks in code", () => {
  const evidence = numberEvidence([passage()]);
  const reasons = (text: string, sources: number[]) => checkStatements([{ text, sources }], evidence).map((p) => p.reason);

  test("numbers are compared by value", () => {
    expect(numbersIn("1,377 and 1377.0, 12,34,567 on 3.5%")).toEqual(["1377", "1377", "1234567", "3.5"]);
    expect(reasons("North sold 1377 in 2025.", [2])).toEqual([]);
  });

  test("a number from another row is caught", () => {
    expect(reasons("North sold 988.", [2])[0]).toContain("988");
  });

  test("a year from the question is fine only if the document has it", () => {
    const pieces = [{ page: 1, text: "The report covers 2025." }, { page: 1, header: ["", "Sold"], rows: [["Total", "40"]] }];
    const evidence = numberEvidence([passage({ section: null, pieces })]);
    const check = (text: string, question: string) => checkStatements([{ text, sources: [2] }], evidence, question);
    expect(check("In 2025, 40 were sold.", "How many were sold in 2025?")).toEqual([]);
    expect(check("In 2019, 40 were sold.", "How many were sold in 2019?")[0]!.reason).toContain("2019");
    expect(check("In 2025, 40 were sold.", "How many were sold?")).toHaveLength(1);
  });

  test("a statement without a real source is caught", () => {
    expect(reasons("Sales grew.", [])[0]).toContain("no source");
    expect(reasons("Sales grew.", [1, 9])[0]).toContain("does not exist");
  });
});

/** Plays back prepared answers and records who was asked what. */
function scripted(...replies: [who: "writer" | "reviewer", reply: unknown][]) {
  const asked: { model: string; prompt: string }[] = [];
  const models: Models = {
    writer: "writer",
    reviewer: "reviewer",
    ollama: {
      async chat({ model, messages }) {
        asked.push({ model, prompt: messages.map((m) => m.content).join("\n") });
        const [who, reply] = replies.shift() ?? [];
        expect(model).toBe(who);
        return { text: typeof reply === "string" ? reply : JSON.stringify(reply), cutOff: false };
      },
    },
  };
  return { models, asked, left: replies };
}

const draft = (text: string, ...sources: number[]) => ({ notes: "", found: true, statements: [{ text, sources }] });
const review = (supported: boolean, yes = true) => ({
  statements: [{ statement: 1, statementSays: "sales in South", sourceSays: "sales in North", supported }],
  questionAsks: "sales in North",
  answerGives: "sales in South",
  answersQuestion: yes,
});
const right = draft("North sold 1,377 in 2025.", 2);
const wrong = draft("South sold 1,377 in 2025.", 2);

describe("two models", () => {
  const ask = (models: Models, passages = [passage()]) => answerQuestion(models, "What did North sell?", passages);

  test("an answer both agree on is shown with its quotes", async () => {
    const { models } = scripted(["writer", right], ["reviewer", review(true)]);
    expect(await ask(models)).toMatchObject({
      kind: "answer",
      rechecked: false,
      statements: [{ text: "North sold 1,377 in 2025.", sources: [{ page: 4, text: "Region: North; 2025: 1,377" }] }],
    });
  });

  test("the reviewer's objection goes back to the writer, who can put it right", async () => {
    const { models, asked } = scripted(["writer", wrong], ["reviewer", review(false)], ["writer", right], ["reviewer", review(true)]);
    expect(await ask(models)).toMatchObject({ kind: "answer", rechecked: true });
    expect(asked[2]!.prompt).toContain('It is about "sales in South", but the source says "sales in North".');
  });

  test("the reviewer sees what stands around a cited line, but not the other passages", async () => {
    const { models, asked } = scripted(["writer", right], ["reviewer", review(true)]);
    await ask(models, [passage(), passage({ pieces: [{ page: 9, text: "Costs fell." }] })]);
    expect(asked[1]!.prompt).toContain("[1] Sales grew in every region.");
    expect(asked[1]!.prompt).not.toContain("Costs fell.");
  });

  test("if they still disagree after one recheck there is no answer, only the closest sections", async () => {
    // The second is on the same page as the first, so it is left out.
    const passages = [1, 1, 2, 3, 4].map((firstPage, i) => passage({ id: `p${i + 1}`, firstPage }));
    const { models, left } = scripted(["writer", wrong], ["reviewer", review(false)], ["writer", wrong], ["reviewer", review(false)]);
    const outcome = await ask(models, passages);
    expect(outcome).toMatchObject({ kind: "no-answer", reason: "disagreed" });
    expect(outcome.kind === "no-answer" && outcome.closest.map((p) => p.id)).toEqual(["p1", "p3", "p4"]);
    expect(JSON.stringify(outcome)).not.toContain("South sold");
    expect(left).toEqual([]);
  });

  test("a made-up number goes back without asking the reviewer", async () => {
    const { models, asked } = scripted(["writer", draft("North sold 2,000.", 2)], ["writer", right], ["reviewer", review(true)]);
    expect(await ask(models)).toMatchObject({ kind: "answer", rechecked: true });
    expect(asked[1]!.prompt).toContain("2000");
  });

  test("a true statement that does not answer the question is not accepted", async () => {
    const { models } = scripted(["writer", right], ["reviewer", review(true, false)], ["writer", { notes: "", found: false, statements: [] }]);
    expect(await ask(models)).toMatchObject({ kind: "no-answer" });
  });

  test("statements the reviewer skips are not approved, and broken replies never pass", async () => {
    const skipped = { ...review(true), statements: [] };
    const first = scripted(["writer", right], ["reviewer", skipped], ["writer", right], ["reviewer", "not JSON"]);
    expect(await ask(first.models)).toMatchObject({ kind: "no-answer", reason: "disagreed" });
    const second = scripted(["writer", '{"found": tr'], ["writer", "still broken"]);
    expect(await ask(second.models)).toMatchObject({ kind: "no-answer", reason: "disagreed" });
  });

  test("the models are not asked when nothing in the documents is close", async () => {
    const { models, asked } = scripted();
    expect(await ask(models, [passage({ similarity: 0.1 })])).toMatchObject({ kind: "no-answer", reason: "not-found" });
    expect(await ask(models, [])).toMatchObject({ kind: "no-answer", closest: [] });
    expect(asked).toEqual([]);
  });
});

describe("Ollama", () => {
  const chat = (url: string, timeoutMs?: number) =>
    createOllama(url).chat({ model: "m", messages: [], contextSize: 1, maxAnswerTokens: 1, timeoutMs });

  async function serve(handler: http.RequestListener, use: (url: string) => Promise<void>) {
    const server = http.createServer(handler).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    try {
      await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }

  test("not running, or without the model, is told apart from being slow", async () => {
    await expect(chat("http://127.0.0.1:1")).rejects.toBeInstanceOf(ModelUnavailableError);
    await serve((_, res) => res.writeHead(404).end(), (url) => expect(chat(url)).rejects.toBeInstanceOf(ModelUnavailableError));
    await serve(() => {}, (url) => expect(chat(url, 50)).rejects.toBeInstanceOf(ModelTimeoutError));
  });
});
