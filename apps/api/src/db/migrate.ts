import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as runMigrations } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

interface Urls {
  admin: string;
  user: string;
  auth: string;
}

/** Creates the two limited roles if needed, then applies the migrations. */
export async function migrate(urls: Urls) {
  const client = new pg.Client({ connectionString: urls.admin });
  await client.connect();
  try {
    await ensureRole(client, "app_user", urls.user);
    await ensureRole(client, "app_auth", urls.auth);
    await runMigrations(drizzle({ client }), { migrationsFolder });
  } finally {
    await client.end();
  }
}

async function ensureRole(client: pg.Client, role: string, url: string) {
  const { username, password } = new URL(url);
  if (username !== role || !password) {
    throw new Error(`The connection for ${role} must use that role and a password`);
  }
  const { rowCount } = await client.query("select 1 from pg_roles where rolname = $1", [role]);
  const secret = client.escapeLiteral(decodeURIComponent(password));
  await client.query(
    `${rowCount ? "alter" : "create"} role ${role} login nosuperuser nobypassrls nocreatedb nocreaterole password ${secret}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { DATABASE_ADMIN_URL, DATABASE_URL, AUTH_DATABASE_URL } = process.env;
  if (!DATABASE_ADMIN_URL || !DATABASE_URL || !AUTH_DATABASE_URL) {
    throw new Error("Set DATABASE_ADMIN_URL, DATABASE_URL and AUTH_DATABASE_URL");
  }
  await migrate({ admin: DATABASE_ADMIN_URL, user: DATABASE_URL, auth: AUTH_DATABASE_URL });
  console.log("Database is up to date.");
}
