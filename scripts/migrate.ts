/**
 * Optional: create/upgrade tables ahead of time (the app also does this
 * automatically on first request). Usage: npm run db:migrate
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const { migrate } = await import("../src/lib/db/schema");
  const { db } = await import("../src/lib/db/client");
  try {
    await migrate((m) => console.log(m));
    console.log("Database is up to date.");
  } finally {
    await db().end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
