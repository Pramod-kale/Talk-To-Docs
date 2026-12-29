import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { loadConfig } from "./config.js";
import { createAuthDatabase, createUserDatabase } from "./db/client.js";

const config = loadConfig();
const authDb = createAuthDatabase(config.AUTH_DATABASE_URL);
const db = createUserDatabase(config.DATABASE_URL);
const models = { writer: config.WRITER_MODEL, reviewer: config.REVIEWER_MODEL, reader: config.READER_MODEL };
const app = createApp({ auth: createAuth(authDb, config), db, models });

const server = app.listen(config.PORT, () => console.log(`API listening on port ${config.PORT}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(async () => {
      await Promise.all([db.close(), authDb.$client.end()]);
      process.exit(0);
    });
  });
}
