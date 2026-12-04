/**
 * Run jobs from the command line (no time budget — good for a long-running
 * worker or an external scheduler such as GitHub Actions / Railway cron).
 *
 *   npm run job -- daily              discovery + metric refresh + processing
 *   npm run job -- discover
 *   npm run job -- refresh
 *   npm run job -- process            triage, transcribe, analyze
 *   npm run job -- add <x post url>   add a single post manually
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const { runJob } = await import("../src/lib/jobs/runner");
  const { addPostByUrl } = await import("../src/lib/discovery/engine");
  const { db } = await import("../src/lib/db/client");
  const { prepareRuntime } = await import("../src/lib/runtime");
  try {
    await prepareRuntime();
    if (cmd === "add") {
      if (!arg) throw new Error("Usage: npm run job -- add <x post url>");
      console.log(await addPostByUrl(arg));
    } else if (cmd === "daily" || cmd === "discover" || cmd === "refresh" || cmd === "process") {
      console.log(await runJob(cmd, "cli"));
    } else {
      throw new Error("Usage: npm run job -- <daily|discover|refresh|process|add <url>>");
    }
  } finally {
    await db().end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
