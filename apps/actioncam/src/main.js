import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Chat } from "./chat.js";
import { Comments } from "./comments.js";
import { Gate, tokenCheck } from "./gate.js";
import { Clips, Montages } from "./montages.js";
import { PvpLog } from "./pvp.js";
import { createCamServer } from "./server.js";
import { Wishes } from "./wishes.js";

const { env } = process;
const port = Number(env.PORT ?? 8080);
const host = env.HOST ?? "0.0.0.0";

const montages = env.MONTAGES_DIR ? await new Montages({ folder: env.MONTAGES_DIR }).open() : null;
const clips = env.MONTAGES_DIR ? await new Clips({ folder: join(env.MONTAGES_DIR, "clips"), montages, mostBytes: Number(env.CLIPS_MAX_GB ?? 12) * 1e9 }).open() : null;

if (clips) await keepClipsFresh(clips);

// Files of a few kilobytes beside the montages.
const kept = (name) => (env.MONTAGES_DIR ? join(env.MONTAGES_DIR, name) : null);
const comments = await new Comments({ file: kept("comments.json") }).open();
const chat = await new Chat({ file: kept("chat.json"), log: (error) => console.error(error) }).open();
const pvp = await new PvpLog({ file: kept("pvp.json") }).open();
const wishes = await new Wishes({ file: kept("wishes.json") }).open();

const server = createCamServer({
  montages,
  clips,
  pvp,
  wishes,
  comments,
  chat,
  gate: new Gate({ passwordHash: env.ACTIONCAM_PASSWORD_HASH, secret: env.ACTIONCAM_SECRET }),
  isPc: tokenCheck(env.ACTIONCAM_PC_TOKEN_SHA256),
  publicDir: fileURLToPath(new URL("../public", import.meta.url)),
  secure: env.INSECURE_COOKIE !== "1",
  release: readRelease(fileURLToPath(new URL("../release.json", import.meta.url))),
  log: (error) => console.error(error),
});
server.listen(port, host, () => console.log(`actioncam listening on ${host}:${port}`));

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => chat.save().then(() => process.exit(0)));
    server.closeAllConnections();
  });
}

/** At the start and every quarter of an hour: the page needs neither the PC nor a visitor for it. */
async function keepClipsFresh(shelf) {
  let told = "";
  const look = async () => {
    const { deleted, strays, unclear } = await shelf.expire();
    if (deleted.length || strays) console.log(`fights three days back: deleted ${deleted.length} clips (${deleted.join(", ")}) and ${strays} leftover files`);
    if (unclear.length && String(unclear) !== told) console.log(`clips without the time of their fight stay: ${unclear.join(", ")}`);
    told = String(unclear);
  };
  const safely = () => look().catch((error) => console.error(error));
  await safely();
  setInterval(safely, 15 * 60_000).unref();
}

// CI stamps release.json into each deployed build; a local checkout has none.
function readRelease(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8")).commit ?? null;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
