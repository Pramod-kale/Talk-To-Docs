import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { migrate } from "../src/db/migrate.js";

declare module "vitest" {
  interface ProvidedContext {
    urls: { admin: string; user: string; auth: string };
  }
}

const TEST_DATABASE = "app_test";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Run ./start.sh once to create .env.`);
  return new URL(value);
}

/** Runs the tests in a fresh database beside the real one, never in it. */
export default async function setup(project: TestProject) {
  const envFile = fileURLToPath(new URL("../../../.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const admin = required("DATABASE_ADMIN_URL");
  const client = new pg.Client({ connectionString: admin.href });
  await client.connect();
  await client.query(`drop database if exists ${TEST_DATABASE} with (force)`);
  await client.query(`create database ${TEST_DATABASE}`);
  await client.end();

  const inTestDatabase = (url: URL) => {
    url.pathname = `/${TEST_DATABASE}`;
    return url.href;
  };
  const urls = {
    admin: inTestDatabase(admin),
    user: inTestDatabase(required("DATABASE_URL")),
    auth: inTestDatabase(required("AUTH_DATABASE_URL")),
  };
  await migrate(urls);
  project.provide("urls", urls);
}
