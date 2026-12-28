import { z } from "zod";

const modelSettings = {
  /** Where Ollama runs. */
  OLLAMA_URL: z.url().default("http://localhost:11434"),
  /** Turns text into vectors for search. */
  SEARCH_MODEL: z.string().min(1).default("bge-m3"),
};

const schema = z.object({
  APP_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  DATABASE_URL: z.string().min(1),
  AUTH_DATABASE_URL: z.string().min(1),
  ...modelSettings,
  /** Writes answers. */
  WRITER_MODEL: z.string().min(1).default("qwen3.5:9b"),
  /** Reviews them. Use a model from a different maker than the writer. */
  REVIEWER_MODEL: z.string().min(1).default("llama3.1:8b"),
  PORT: z.coerce.number().int().default(4000),
});

const workerSchema = z.object({
  DATABASE_URL: z.string().min(1),
  ...modelSettings,
  /** Reads scanned pages. */
  READER_MODEL: z.string().min(1).default("qwen3.5:9b"),
});

export type Config = z.infer<typeof schema>;
export type WorkerConfig = z.infer<typeof workerSchema>;

function load<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);
  if (!result.success) {
    // Names only: the values are secrets.
    const names = [...new Set(result.error.issues.map((i) => i.path.join(".")))];
    throw new Error(`Missing or invalid settings: ${names.join(", ")}`);
  }
  return result.data;
}

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => load(schema, env);
export const loadWorkerConfig = (env: NodeJS.ProcessEnv = process.env): WorkerConfig => load(workerSchema, env);
