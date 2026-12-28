import http from "node:http";
import https from "node:https";
import { text as readText } from "node:stream/consumers";

/** There is no model to ask: Ollama is not running, or the model was not downloaded. */
export class ModelUnavailableError extends Error {}

export class ModelTimeoutError extends Error {}

interface ChatRequest {
  model: string;
  messages: { role: "system" | "user" | "assistant"; content: string; images?: string[] }[];
  /** Room for the prompt and the answer together. Ollama's own default, 4,096 tokens, cuts prompts off silently. */
  contextSize: number;
  maxAnswerTokens: number;
  /** A JSON schema that the answer has to follow. */
  format?: object;
  timeoutMs?: number;
}

export interface ChatAnswer {
  text: string;
  /** The answer hit its length limit and is cut off. */
  cutOff: boolean;
}

const UNREACHABLE = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH"]);

/** Not fetch: it gives up after 5 minutes without a reply, and a slow computer can need longer. */
function postJson(url: URL, body: object, timeoutMs: number) {
  return new Promise<{ status?: number; text: string }>((resolve, reject) => {
    const send = url.protocol === "https:" ? https.request : http.request;
    const request = send(
      url,
      { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(timeoutMs) },
      async (res) => {
        try {
          resolve({ status: res.statusCode, text: await readText(res) });
        } catch (error) {
          reject(error);
        }
      },
    );
    request.on("error", (error: NodeJS.ErrnoException) => {
      if (error.name === "AbortError") reject(new ModelTimeoutError());
      else reject(UNREACHABLE.has(error.code ?? "") ? new ModelUnavailableError() : error);
    });
    request.end(JSON.stringify(body));
  });
}

/** Talks to the models that run on the user's own computer. */
export function createOllama(url: string) {
  async function post<T>(path: string, body: object, timeoutMs: number): Promise<T> {
    const { status, text } = await postJson(new URL(path, url), body, timeoutMs);
    // 404 means that the model has not been downloaded.
    if (status === 404) throw new ModelUnavailableError();
    if (status !== 200) throw new Error(`Ollama answered ${status}`);
    return JSON.parse(text) as T;
  }

  return {
    async chat(request: ChatRequest): Promise<ChatAnswer> {
      const answer = await post<{ message: { content: string }; done_reason?: string }>(
        "/api/chat",
        {
          model: request.model,
          messages: request.messages,
          format: request.format,
          stream: false,
          think: false,
          options: { temperature: 0, num_ctx: request.contextSize, num_predict: request.maxAnswerTokens },
        },
        request.timeoutMs ?? 15 * 60_000,
      );
      return { text: answer.message.content, cutOff: answer.done_reason === "length" };
    },

    /** Turns texts into vectors, so that texts with a similar meaning end up close together. */
    async embed(model: string, texts: string[]): Promise<number[][]> {
      const { embeddings } = await post<{ embeddings: number[][] }>(
        "/api/embed",
        { model, input: texts, truncate: true, options: { num_ctx: 8192 } },
        5 * 60_000,
      );
      return embeddings;
    },
  };
}

export type Ollama = ReturnType<typeof createOllama>;
