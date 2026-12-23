# kevinsstuff.com

Kevin's portfolio includes his AI agent orchestrator, compute swarm, 3D smart home dashboard, small businesses and games. Live at **[kevinsstuff.com](https://kevinsstuff.com)**.

![The landing page with an animated project map on the right](docs/screenshot-desktop.png)

Each project gets a tagline, a few sentences, its tech tags, an Info list of key features and one short demo: a fast, muted, looping clip that clicks through several screens, with 0.5× and 0.25× speeds for a closer look.

![A project entry: GG Orchestrator with its description, tags, open Info list and demo clip](docs/screenshot-projects.png)

<img src="docs/screenshot-mobile.png" alt="The landing page on a phone" width="320">

The site opens in a dark theme. The sun/moon button in the top bar switches to light, and the choice is remembered in the visitor's browser.

## Stack

- **No framework, no runtime dependencies.** A Node 22 build script (`scripts/build.mjs`) renders `src/` plus the JSON content into static HTML, one hashed stylesheet and one small script in `dist/`.
- **Content is data.** Projects live in `content/projects.json`, the name, about, blog and contact copy in `content/site.json`, blog posts in `content/blog/<slug>.json`, demo media in `public/media/<slug>/`. Editing the site's words never touches code.
- **Media loading.** The first view uses HTML, CSS, JS and WebP posters. Each clip loads only when its card scrolls into view.
- **Installation enquiries.** A project can set `links.installation` to `true` for a direct email link to the address in `content/site.json`. [Garden Gnome Home](https://kevinsstuff.com/#project-ggh) uses a fictional apartment and simulated devices in its demo. Keep private plans and uploads out of the public media directory.

## Develop

```sh
npm ci              # installs the build-only image metadata reader
npm run check       # validates content and source
npm test            # content and build-output tests
npm run build       # writes dist/
npm run preview -- --port 4173   # serves dist/ at http://localhost:4173
```

## Blog

The blog lives at [kevinsstuff.com/blog/](https://kevinsstuff.com/blog/), linked from the top bar between About and Contact. It is for smaller things that aren't full projects: a measured answer, a write-up, a finding. The link appears only while `content/blog/` holds a post.

A post is one JSON file, `content/blog/<slug>.json`, served at `/blog/<slug>/`. The file name must equal its `slug`; [`content/post.schema.json`](content/post.schema.json) describes every field. The body is a list of blocks:

- `p` and `h2` hold text. Text anywhere in a post accepts `**bold**`, `` `code` `` and `[label](https://…)` or `[label](/path)` links; everything else is escaped, and any other link target fails `npm run check`.
- `list` (with `"ordered": true` for numbers), `code` (monospace `<pre><code>` block with optional `lang` and `caption`), `table` (`"numeric": true` right-aligns the number columns) and `stats` (big headline numbers with a label and a detail line).
- `chart` draws horizontal bars, stacking up to four series per row (negative values extend left of zero), with an optional measured `total` tick and a `[low, high]` `range` whisker per row. Every chart ships a legend, a hover/focus tooltip per row, a screen-reader label per row and a "Show the numbers as a table" view. Its four colours are fixed in `src/styles.css` (`--chart-0` to `--chart-3`) and pass a colour-blindness separation check against the page background; change them only after re-running that check.

Posts list newest first by `date`; reading time is counted from the words. Blog pages ship no JavaScript.

## Deploy

Every push to `main` that changes the site deploys it. The workflow is [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):

1. `npm ci`, `npm run check`, `npm test`, the receiver's own unit tests, then `npm run build`.
2. The build is stamped with `dist/release.json` (commit + build time) and packed into a tarball.
3. The tarball is streamed over SSH with a dedicated deploy key. On the server that key is bound with `restrict,command=` to [`deploy/receive.py`](deploy/receive.py), so it can only hand over a site release — no shell, no forwarding.
4. The receiver unpacks into a new `releases/<commit>` directory, rejecting any entry that isn't a plain file or directory under `dist/`, then swaps the `current` symlink in one atomic rename. If the container doesn't serve the new `release.json`, it flips back to the previous release. The last three releases are kept.
5. [`deploy/verify-live.mjs`](deploy/verify-live.mjs) fetches the public site over HTTPS and checks it serves this exact commit, that every built file matches byte for byte, and that `www.` redirects to the apex.

On the server, a small read-only `nginx:alpine` container ([`deploy/compose.yaml`](deploy/compose.yaml), [`deploy/nginx.conf`](deploy/nginx.conf)) serves the current release. It sits behind the host's existing Caddy reverse proxy, which terminates TLS with Let's Encrypt certificates. That Caddy site block lives in the reverse proxy's own repository, not here.

Docs and README edits don't trigger a deploy.

### One-time setup and key rotation

[`deploy/install.py`](deploy/install.py) is run by the owner from their own machine. It installs the container definition and receiver from the committed `HEAD`, and with `--rotate-key` it issues a new CI deploy key, installs it on the server with its forced command, and stores it as GitHub secrets (`KEVINSSTUFF_DEPLOY_SSH_KEY`, `_TARGET`, `_KNOWN_HOSTS`). Keys are never committed.

## Also in this repository

[`public/woltvalue`](public/woltvalue) is WoltValue's download page and zip, served at [kevinsstuff.com/woltvalue](https://kevinsstuff.com/woltvalue/); it is copied from `dist/site` of the WoltValue repository (`npm run release` there), so refresh it from there rather than editing it here.

[`public/voiceleveler`](public/voiceleveler) is Voice Leveler's download page, zips, signed `latest.json` and exes, served at [kevinsstuff.com/voiceleveler](https://kevinsstuff.com/voiceleveler/). The app updates itself from that folder. It is written by `node tools/voice-leveler-release/publish.cjs <build folder>` in the Discord-Voice-Normalizer repository, so publish new versions from there rather than editing the folder by hand; each release is a commit here, and the deploy puts it live.

[`apps/guildpolls`](apps/guildpolls/README.md) runs [guildpolls.kevinsstuff.com](https://guildpolls.kevinsstuff.com), the guild's poll site (Node 22 + SQLite in its own container), with its own workflow and deploy key.

[`apps/actioncam`](apps/actioncam/README.md) runs [kevinsstuff.com/actioncam/](https://kevinsstuff.com/actioncam/), the live bot action-cam behind a password, with its own workflow and deploy key. It is awake only while somebody watches.

## Work board

Open and in-flight work is tracked in [BACKLOG.md](BACKLOG.md).
