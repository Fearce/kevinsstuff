# kevinsstuff.com/actioncam/

The [bot action-cam](https://github.com/Fearce/garden-gnome-orchestrator/tree/master/scripts/ggos/action-cam) for
friends: the same live show as on the television, behind one shared password. It is always there and mostly asleep. The
first viewer wakes it, and about half a minute after the last one leaves nothing runs any more.

## How it works

```
viewer -- https -- Caddy -- this server -- https -- bridge.mjs on the PC -- pipe -- action-cam.exe
```

1. The PC's bridge keeps one waiting request at `ingest/wanted`. Nothing else happens while nobody watches.
2. An open page asks `state` every few seconds. That ends the PC's wait: the bridge reads the running show, or starts one
   when the television is off.
3. The PC sends one piece of video a second (1080p60 H.264, about 1 MB). The newest sixteen stay in memory, never on disk.
4. The page plays them as HLS: with [hls.js](https://github.com/video-dev/hls.js), or by itself on an iPhone. The picture
   is 2 to 5 seconds behind the game.
5. A page that is hidden for 45 seconds stops by itself and goes on when it is looked at again. A small
   picture-in-picture window counts as looking.

There is one quality: a viewer needs about 10 Mbit/s and gets about 3.6 GB an hour.

## PvP montages

The bots' won fights against other players are filmed on the PC and cut into a montage once they fill ten minutes
(`web/montages.mjs` and `src/montage.rs` of the action-cam). The PC then brings it here: `ingest/montages/<number>/cover`, the
video in pieces of 4 MB (`…/video?at=<offset>`, it goes on where the last try stopped), and last its description with size and
SHA-256. Only a video that matches is shown. It lies in `~/actioncam/montages` on the host, at most 12 GB; then the oldest
goes, and the PC still has it. Watching one does not wake the PC.

## Who gets in

- One password for everybody. The host knows only its scrypt hash. After eight wrong tries a visitor waits 15 minutes.
- A signed cookie keeps a browser signed in for 30 days. A new password ends every session.
- The PC shows a token of its own; the host knows only its SHA-256.
- Search engines are told to stay away, and the site does not link here.

## Develop

```sh
cd apps/actioncam
npm test
python -m unittest discover -s deploy -p 'test_*.py'   # release receiver (Linux or WSL)
```

No dependencies and no build step. `public/hls.light.min.js` is hls.js 1.7.5 (Apache-2.0) from npm; the fonts are the
show's own (OFL), cut to Latin letters.

## Deploy

A push to `main` that touches this folder runs [`actioncam.yml`](../../.github/workflows/actioncam.yml), the same way as
[guildpolls](../guildpolls/README.md#deploy): tests, a release over a key that can do nothing else, a health check, and a
way back when it fails. The Caddy route lives in the Sprogbroen repository (`infra/Caddyfile`).

```sh
python deploy/install.py                  # host files, from the committed HEAD
python deploy/install.py --password       # change the password; signs everybody out
python deploy/install.py --pc <settings>  # a new token for the PC
```

`<settings>` is `action-cam-page.json` in the PC's living-room folder (`%LOCALAPPDATA%\GGOS\living-room`).
