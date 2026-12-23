import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Comments } from "./comments.js";
import { Gate, tokenCheck } from "./gate.js";
import { Montages } from "./montages.js";
import { createCamServer } from "./server.js";

const { env } = process;
const port = Number(env.PORT ?? 8080);
const host = env.HOST ?? "0.0.0.0";

const montages = env.MONTAGES_DIR ? await new Montages({ folder: env.MONTAGES_DIR, mostBytes: Number(env.MONTAGES_MAX_GB ?? 12) * 1e9 }).open() : null;

// A file of a few kilobytes beside the montages.
const comments = await new Comments({ file: env.MONTAGES_DIR ? join(env.MONTAGES_DIR, "comments.json") : null }).open();

const server = createCamServer({
  montages,
  comments,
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
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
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
