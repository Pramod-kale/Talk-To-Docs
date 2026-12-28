import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { FileKind } from "../db/schema.js";
import type { ReadPage } from "./blocks.js";
import { UnreadableError } from "./errors.js";
import type { ReaderReply, ReaderRequest } from "./reader.js";

// The extension is .ts when running from source (npm run dev, npm test).
const extension = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
const readerPath = fileURLToPath(new URL(`./reader${extension}`, import.meta.url));

export interface OpenFile {
  pageCount: number;
  read(number: number): Promise<{ page: ReadPage; picture?: Uint8Array }>;
  close(): void;
}

/** Opens an uploaded file in a separate process that holds nothing else. */
export async function openFile(kind: FileKind, data: Buffer, { timeout = 60_000 } = {}): Promise<OpenFile> {
  const child = fork(readerPath, {
    env: {},
    execArgv: ["--max-old-space-size=768", ...(extension === ".ts" ? ["--import", import.meta.resolve("tsx")] : [])],
    serialization: "advanced",
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });

  const ask = (request: ReaderRequest) =>
    new Promise<ReaderReply>((resolve, reject) => {
      const finish = (act: () => void) => {
        clearTimeout(timer);
        child.off("message", onMessage).off("exit", onExit).off("error", onExit);
        act();
      };
      const onMessage = (reply: unknown) => finish(() => resolve(reply as ReaderReply));
      const onExit = () => finish(() => reject(new Error("The file reader stopped")));
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        finish(() => reject(new Error("The file reader took too long")));
      }, timeout);
      child.on("message", onMessage).on("exit", onExit).on("error", onExit);
      if (child.connected) child.send(request);
      else onExit();
    }).then((reply) => {
      if ("unreadable" in reply) throw new UnreadableError(reply.unreadable);
      if ("crashed" in reply) throw new Error(`The file reader failed: ${reply.crashed}`);
      return reply;
    });

  const close = () => void child.kill("SIGKILL");
  try {
    const opened = (await ask({ kind, data })) as { pageCount: number };
    return {
      pageCount: opened.pageCount,
      read: async (number) => (await ask({ page: number })) as { page: ReadPage; picture?: Uint8Array },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}
