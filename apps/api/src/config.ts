import { z } from "zod";

const schema = z.object({
  APP_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  DATABASE_URL: z.string().min(1),
  AUTH_DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().default(4000),
});

const workerSchema = z.object({
  DATABASE_URL: z.string().min(1),
  /** Where Ollama runs, and the model that reads scanned pages. */
  OLLAMA_URL: z.url().default("http://localhost:11434"),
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
