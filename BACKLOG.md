# Backlog — the shared work board

## How to use it

- Read this board before starting; Kevin's directives rank first, then the highest unclaimed Ready item.
- Claim work in In progress with your name and date, commit the claim immediately, and coordinate shared files in the office.
- Keep items to a bold title and at most one evidence line; put detail in project documentation.
- Record newly found work in Ready or Icebox. Move only your own claims; preserve peer entries.
- Done requires committed, pushed work and evidence exercising the result; deployed work also needs live proof. Otherwise use Shipped, awaiting live proof.
- Keep the newest 20 Done entries. Commit and push board changes with the work; never force-push main or skip hooks.

## In progress

- **Per-character PvP montage selection, retention and class browsing** (Juniper Splicewick, 2026-12-31).

## Done (newest first; keep the last 20)

- 2026-12-29 **Action-cam page: the info box is a slim bar with icons in the picture itself, and an open page loads itself anew after an update** (d9f3ca9, Basil Ironkettle; the bar is garden-gnome-orchestrator 3b8b4890): [deploy 52412747760](https://github.com/Fearce/kevinsstuff/actions/runs/52412747760) passed; the bar was read back from the television at 00:57, and in a browser the page reloaded once per change, kept the filled window and the chat, and waited for a half-written message.
- 2026-12-28 **Action-cam page: every lane stays in the list with its id, and one that is not playing says why** (9f921c3, Kestrel Bramble): [deploy 52376077515](https://github.com/Fearce/kevinsstuff/actions/runs/52376077515) passed; Kevin looked at the live page with Anders' lane F-1 and said "it works".
- 2026-12-28 **Action-cam page: a page and a link for every won fight, beside montages of three to five minutes** (ef3ec67, Reel Pebblecut): montage 1 made itself on 27 December at 03:14: five won fights, 3:04, on [its page](https://kevinsstuff.com/actioncam/montages/1) with links to its clips and back, tried on PC and phone sizes; six clips are live.
- 2026-12-23 **Action-cam page: a chat for the viewers, votes for the next lane, comments that an agent answers, and a picture that fills the window** (c5c4660, 3962fcb, eed5906, Clover Lenscap): [deploy 51354506933](https://github.com/Fearce/kevinsstuff/actions/runs/51354506933) passed. Live: a chat line was in the other window after 89 ms, a vote moved the show after 0.7 s, a comment reached the lanes' agent after 12 s, 60 pictures a second and none dropped in 15 s. [README](apps/actioncam/README.md#votes).
- 2026-12-23 **[Live bot action-cam](https://kevinsstuff.com/actioncam/) behind a password, awake only while somebody watches** (be86372, Clover Lenscap): [deploy 51303025411](https://github.com/Fearce/kevinsstuff/actions/runs/51303025411) passed. Live in a real browser: picture 3.7 s after signing in, 60 pictures a second, none dropped in 30 s; television off and on again under a viewer cost at most 4 s; nothing runs for the page half a minute after the last viewer. [README](apps/actioncam/README.md).

- 2026-12-19 **[Fury Warrior](https://kevinsstuff.com/blog/fury-warrior-rotation/) & [Arms Warrior](https://kevinsstuff.com/blog/arms-warrior-rotation/) rotation blog posts from 4,200 WoW Forever parses** (41ae989, Cinder Flume): [deploy 50547990856](https://github.com/Fearce/kevinsstuff/actions/runs/50547990856) passed; live desktop (1440px) and mobile (390px) Playwright checks verified `release.json` `41ae989`, `HTTP 200` on both posts, 3 stats, 3 charts each (8/9 tables), dark default theme, 0 errors and 0 horizontal overflow. Collected in one single-connection Brave CDP session (`0` failures); scripts and extracts in `D:\agent-data\kevinsstuff\warrior-wcl\`.

- 2026-12-19 **[Enhancement Shaman rotation blog post](https://kevinsstuff.com/blog/enhancement-shaman-rotation/) from 2,100 WoW Forever parses** (b74c878, Cinder Flume): [deploy 50545968666](https://github.com/Fearce/kevinsstuff/actions/runs/50545968666) passed; live desktop and 390px mobile Playwright checks verified `release.json` `b74c878`, 3 stats, 3 charts, 9 tables, dark default theme, 0 errors and 0 horizontal overflow. Scripts and extracts in `D:\agent-data\kevinsstuff\enh-shaman-wcl\`.

- 2026-12-19 **[Vow programming language blog post](https://kevinsstuff.com/blog/vow-agent-programming-language/) and static code block support** (77cf02f, Beryl Spindletoe): [deploy 50545214600](https://github.com/Fearce/kevinsstuff/actions/runs/50545214600) passed; live desktop (1440×900) and mobile (390×844) checks verified HTTP 200 on `/blog/` and the post, zero console errors, zero horizontal overflow, dark/light theme toggle, stat cards, and both `.vow`/`vow.toml` code blocks.
- 2026-12-16 **Dark theme is the default, with a light/dark toggle in the top bar** (1b3c978): [deploy 49843214838](https://github.com/Fearce/kevinsstuff/actions/runs/49843214838) passed; live desktop and phone checks: opens dark, toggle switches and persists across reload and blog pages, no console errors or overflow.
- 2026-12-16 **[Windfury Totem blog post](https://kevinsstuff.com/blog/windfury-totem-melee-dps/) updated with covariate yardstick model and kills-only no-Shaman chart** (07f4292, Tally Gustfoot): [deploy 49816297590](https://github.com/Fearce/kevinsstuff/actions/runs/49816297590) passed; live desktop and phone checks verified Subtlety Rogue (+6.4%, no-Shaman +11.8%), Fury (+23.2%), tooltips, nav order and zero overflow.
- 2026-12-14 **[Blog](https://kevinsstuff.com/blog/) with the [Windfury Totem study for every melee spec](https://kevinsstuff.com/blog/windfury-totem-melee-dps/)** (8b84e4b, Tally Gustfoot): [deploy 49340380318](https://github.com/Fearce/kevinsstuff/actions/runs/49340380318) passed; live desktop and phone checks covered the About/Blog/Contact top bar, both charts, hover and focus tips, table views and no overflow.
- 2026-12-14 **[Garden Gnome Home showcase](https://kevinsstuff.com/#project-ggh) and installation contact** (337d50c, Linden Plumbline). [Deployment](https://github.com/Fearce/kevinsstuff/actions/runs/49316633133) verified the release. Live desktop and mobile checks covered navigation, demo playback, speed controls, feature list and addressed installation email.

- 2026-12-13 **Voice Leveler 1.2.2 released at kevinsstuff.com/voiceleveler/** (7e77511, Fader Mossbottom): [deploy 49170955195](https://github.com/Fearce/kevinsstuff/actions/runs/49170955195) passed; `publish.cjs finish` read 1.2.2 (248832 bytes) from the live `latest.json` and mirrored it to the legacy feed.

- 2026-12-13 **Voice Leveler 1.2.1 released at kevinsstuff.com/voiceleveler/** (e541e2c, Fader Mossbottom): [deploy 49170133323](https://github.com/Fearce/kevinsstuff/actions/runs/49170133323) passed; `publish.cjs finish` read 1.2.1 (245248 bytes) from the live `latest.json` and mirrored it to the legacy feed.

- 2026-12-12 **Voice Leveler hosted at kevinsstuff.com/voiceleveler/** (f8f8421, owner direction): [deploy 48997849749](https://github.com/Fearce/kevinsstuff/actions/runs/48997849749) passed; the page, zip and signed `latest.json` serve 1.2.0 and the zip's exe matches the signed SHA-256; the owner's installed 1.1.1 updated itself and then read "1.2.0 is the newest version" from this folder.
- 2026-12-12 **WoltValue project entry and download page at kevinsstuff.com/woltvalue/** (ff14bcf): [deploy 48978108457](https://github.com/Fearce/kevinsstuff/actions/runs/48978108457) passed.
  - Checked live: page, zip and screenshots return 200 and match the WoltValue build byte for byte, the project card shows on the home page (9 projects), `www` redirects.

- 2026-11-03 **Portfolio content, multi-screen demo clips and live verification of kevinsstuff.com** (22849b4, Quill Pebblecap): [deploy 41734686809](https://github.com/Fearce/kevinsstuff/actions/runs/41734686809) passed.
  - Checked live on apex and www (www redirects): 8 clips play, 0.5×/0.25× speeds apply, Info lists show and all 4 outbound links return 200. First view about 80 KB.

- 2026-11-03 **guildpolls.kevinsstuff.com: password-gated guild polls with per-IP approval voting** (2cec91f, Ballot Burrow): live on 4f2a764; deploys [41720358215](https://github.com/Fearce/kevinsstuff/actions/runs/41720358215) and [41722195472](https://github.com/Fearce/kevinsstuff/actions/runs/41722195472) passed.
  - Live checks passed: cap, duplicates, XSS, vote, unvote and reset. aws-01 and the desktop counted as separate voters; spoofed headers were ignored; votes survived a restart and a redeploy. [README](apps/guildpolls/README.md).
- 2026-11-03 **Per-clip speed controls and project feature details** (cb65dc5, Flint Willow; GPT-6 Astra xHigh): live in f81e3c2; [deployment passed](https://github.com/Fearce/kevinsstuff/actions/runs/41720358312).
  - 14 tests, build, four viewport checks, keyboard/no-JS Info and independent clip rates passed; [screenshots and proof](docs/gui-controls.html). Replacement captures remain with the content task.
- 2026-11-03 **Minimal animated portfolio GUI with natural media proportions** (4e692f4, Flint Willow; GPT-6 Astra xHigh): [deployment CI passed](https://github.com/Fearce/kevinsstuff/actions/runs/41718198202); public release matches the commit.
  - 11 focused tests, static build, four viewport checks and motion checks pass; screenshots and recording in the [GUI review](artifacts/gui-review.html).
