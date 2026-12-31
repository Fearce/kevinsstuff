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

6. A page that is open while the site changes loads itself anew within five seconds, and keeps the filled window and the open
   chat. It waits while somebody has words in a field, or watches in full screen or in the small window. `state` names the
   build, a sum over every file of the page, so a restart alone reloads nobody.

There is one quality: a viewer needs about 10 Mbit/s and gets about 3.6 GB an hour.

What the character on screen does, its health, quest and next level stand in the picture itself, in the bar across its top.
The action-cam draws it (`src/topbar.rs` there), so the television and the clips have it too.

## Votes

The list under the picture names every lane the show knows. One that is not playing stays at its end and says why (`offline`,
`game closed`, `not in the world`). Race and class stand before the name as the game's own icons, from the one strip `public/faces.webp`; `FACES` in `votes.js` names its order. Every character that is playing has a **Vote** button. The show goes to the lane with the most votes within seconds; only a
fight against another player comes first. A browser has one vote. It can be moved or taken back and ends after three
minutes; then the show decides by itself again. Several lanes with votes take turns. The PC learns the votes with every
piece of video it sends, and the rules of the show are in `src/director.rs` of the action-cam. Votes live in memory only.

## Chat

**Chat** opens a column beside the picture, on a phone under it. The viewers talk there with each other, and nobody else reads
it: neither the PC nor an agent gets to see it. An open chat keeps one request waiting at `chat?after=<number>&wait=1`, so a
message is in every window within a fraction of a second. Everybody picks a name; the colour belongs to the browser. A
browser may send five messages in eight seconds. The newest 200 are kept for a week in `chat.json` beside the montages.

## Comments for the agents

The second tab, **Ask the agents**. What a viewer writes there goes to one of the agents who look after the bots, and the answer
appears under it. Everybody behind the password reads both. The way: `comments.json` beside the montages, the PC's bridge
(`web/comments.mjs` of the action-cam), GGO's team room of the bot's repository, and back with `comments.mjs reply`. An agent
gets a comment as an outsider's text and never as an order. A browser may write six comments in ten minutes, all together
twenty-four; the newest 200 are kept.

## Keys

`W` fills the browser window with the picture and hides everything else, `Esc` brings the page back. `F` is the real full
screen, `C` opens the chat. Each has a button on the picture, too.

## Fight clips and montages

The bots' won fights against other players are filmed on the PC. Each becomes a clip of its own within a minute or so, the whole
fight, and once a single character alone has enough qualifying wins for a full two-song reel (five to eight minutes), those wins
become a per-character montage (`web/montages.mjs` and `web/montage_editor.py` of the action-cam). The first 7 historical
multi-character reels remain under **Old shared montages** with working links; no new shared montages are created. Viewers can
filter montages by class (default **All classes**) and track each character's progress towards the next montage.
Every clip and montage has a page and a link: `clips/<number>` and `montages/<number>`, with `#t=<seconds>` for a place in a
montage. A montage names its fights and links to their clips, a clip to its montage. Somebody who opens a shared link without
being signed in types the password and lands on that video.

The PC brings both in the same way: `ingest/<clips or montages>/<number>/cover`, the video in pieces of 4 MB
(`…/video?at=<offset>`, it goes on where the last try stopped), and last its description with size and SHA-256. Only a video
that matches is shown. Montages lie in `~/actioncam/montages` on the host and are never deleted. Qualifying candidate clips stay
protected until their character's solo montage is published (with a per-character surplus cap keeping the best fights); once
published, and immediately for non-candidate clips (losses, low-level stomps, surplus), clips follow the three-day rule counted
from the fight (`KEEP_CLIPS_MS` in `src/montages.js`): the server looks at its start and every 15 minutes, takes leftovers of
broken uploads along, and says in its log what went. A clip that does not say when it was fought stays, and the log names it. Old
links say that the clip is gone; the fight log and the montages stop linking to it. Should non-candidate clips exceed 12 GB
(`CLIPS_MAX_GB`), the oldest go earlier. Both PC and server warn before disk space gets tight (`< 10 GB` on server, `< 25 GB` on
PC); with less than 5 GB free on the server no video is taken (507) and the PC keeps it and tries again. Watching one does not wake the PC.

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
