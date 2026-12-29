# Kamedles

Daily guessing games for the group, in five tabs:

- **Characters** — mangadle-style character guessing (Classic, Quote, Emoji, Portrait) across 10 anime, a combined Isekai pool (the main characters of Overlord, Slime, SAO, The Eminence in Shadow, Mushoku Tensei and Re:Zero), Avatar, Korra, SpongeBob, Power Rangers, Game of Thrones and a combined TeenNick pool (iCarly, Victorious, Drake & Josh, Zoey 101, Big Time Rush), with hand-picked casts. Portrait zooms way in on a random spot of a full-body picture and pulls back on every miss.
- **Episodes** — name the episode from a zoomed-in still that zooms out on every miss (Avatar and Korra). You pick the book, then the episode.
- **Openings** — name the show from its opening theme, Heardle-style: the most popular anime on AniList plus everything one of you rated there, and the western shows' theme songs. Only real numbered openings (checked against Anime News Network) and only the original recordings.
- **Songs** — three games, six tries each:
  - *Playlists*: name the song from a 1-second clip that grows to 16 seconds. The pool is every song that shows up in at least two people's exported playlists.
  - *Hits*: the same, with Billboard's year-end Hot 100 for every year since 2005, minus artists who are only country.
  - *Album covers*: name the album from a pixelated cover that sharpens with every miss. The pool is the top 50 albums of every year since 2005; the daily sticks to each year's top 25.
- **Connections** — NYT-style: sort 16 names into four hidden groups, with red herrings. One daily puzzle per show, plus one built from your playlists.

## Run it

Open `index.html` in a browser. No build step or server needed. Portraits, episode stills and song clips load from AniList, Fandom, TVmaze, Deezer and Apple, so you need to be online. (The claude.ai preview copy blocks those outside sources, so pictures and audio only work when you open the real files or host them.)

`node tools/build.js` stamps `index.html` with file versions (so browsers never mix old and new files after a deploy) and writes `dist/index.html`, a single self-contained file. Run it before every commit.

## Folder layout

- `index.html`, `css/`, `js/`, `data/` — the site. This is everything that gets published.
  - `js/app.js` — core + Characters tab (daily seeding, comparisons, stats, search box, site tabs, routing).
  - `js/tries.js` — the six-tries game that Songs and Openings run on: the clip player, the pixelated cover, attempts, results. It also looks up a replacement when a stored clip has died.
  - `js/episodes.js` — Episodes tab.
  - `js/openings.js` — Openings tab.
  - `js/songs.js` — Songs tab (playlists, hits, album covers, party scoreboard).
  - `js/connections.js` — Connections tab and its puzzle generator.
  - `data/<series>.js` — one file per show for the Characters tab.
  - `data/images.js` — character portrait URLs (avatars in the guess list and results).
  - `data/bodies.js` — generated full-body pictures for Portrait mode.
  - `data/episodes.js` — generated episode lists + stills.
  - `data/songs.js`, `data/song-sources.js` — generated song pool + preview sources.
  - `data/hits.js`, `data/albums.js` — generated chart pools.
  - `data/openings.js` — generated opening themes (AniList + AnisongDB + Deezer/Apple).
  - `data/connections.js` — generated Connections group banks and the next 400 days of boards.
- `sources/` — raw inputs that never ship (git-ignored): `playlists/` holds everyone's Spotify exports; `tvmaze-episodes.txt` is the episode list pulled from TVmaze.
- `tools/` — build and data scripts (see below).
- `docs/DATA_SPEC.md` — the rules for a character entry.
- `docs/CONNECTIONS_SPEC.md` — the rules for a Connections group; the banks live in `tools/connections/<show>.json`.
- `test/play.js` — plays every tab in a real browser (how to run it is at the top of the file). `test/smoke.js` and `test/songs-smoke.js` are older tests that need Playwright; the songs one predates `js/tries.js` and no longer works.

## Updating the Songs pool

1. Everyone exports their main playlist or Liked Songs with [Exportify](https://exportify.net) and drops the CSV in `sources/playlists/` named `<Name> Songs.csv` (extra files for the same person: `<Name> Songs 2.csv`).
2. Run `node tools/build-songs.mjs`. It keeps every song at least two different people have (same Spotify track, or same title + lead artist, so single and album versions match) and writes `data/songs.js`.
3. New songs also need a preview source in `data/song-sources.js` (`"spotifyTrackId": [deezerId, itunesId, "alt title", "alt title"]`). Songs without one are left out of the game automatically.
4. Run `node tools/check-clips.mjs songs --fix` (see below), then `node tools/build-connections.mjs`.

## Dead clips

Labels pull previews and re-release songs under new ids, so clips die over time. `node tools/check-clips.mjs --fix` checks every song, opening and hit (about 8 minutes; add `songs`, `openings` or `hits` for one pool), swaps in the original recording found on Deezer or Apple Music, and lists what changed. Songs are also compared with the Spotify track: same length, artist and title, and no sped-up, slowed, remix, live, cover, karaoke or "Taylor's Version" stand-ins. Running it every couple of months is plenty, since the site searches for a replacement itself when a clip fails.

## Adding a year of hits and albums

Billboard's year-end charts come out in early December:

1. `node tools/fetch-charts.mjs 2027` adds the year to `tools/charts/`.
2. `node tools/build-hits.mjs` and `node tools/build-albums.mjs` look up the new entries. Read `sources/hits-review.txt` and `sources/albums-review.txt`; pin or drop a wrong match in `tools/charts/*-fixes.json`. Artists who are only country stay out of Hits (crossover acts stay in): add any new artist to `tools/charts/hits-leave-out.json` and run the build again.
3. `node tools/build-connections.mjs`, then `node tools/build.js`.

## Editing character casts

Edit `data/<series>.js`, then run `node tools/validate.js data/<series>.js`. Each character needs: `id`, `name`, `aliases`, `gender`, `hair`, `affiliation` (array, from the file's `affiliations` vocab), `age` (integer or `null` — the latest age the show gives them, or age at death), `power` (array, from `powers`), `debut` (from `arcs`, which must stay in air order), `quotes` (a list of 2-4 short lines the character says, none naming them; `[]` skips them in Quote mode), `emojis` (exactly 5), `hint`, optional `wiki` (Fandom page title). Portraits live in `data/images.js`; without one the tile shows initials.

Per-series switches: `hairLabel` + `hairVocab` replace the Hair column (SpongeBob uses body Color), `hideAge: true` drops the Age column, `maxPower` raises the 2-power cap, `tagline` adds a line under the name on the home card.

To add a series: create `data/<slug>.js`, add the slug and an accent color in `data/index.js`, and add a `<script>` line in `index.html` before `data/images.js`.

Adding or reordering characters/songs changes which one lands on which day, since the daily pick is a seeded shuffle.

## Tools

- `node tools/validate.js data/*.js` — checks character files against the spec.
- `node tools/build.js` — single-file build in `dist/`.
- `node tools/build-songs.mjs` — rebuilds the song pool from `sources/playlists/`.
- `node tools/check-clips.mjs`, `fetch-charts.mjs`, `build-hits.mjs`, `build-albums.mjs` — see the two sections above. They share `tools/lib/music.mjs`.
- `node tools/build-openings.mjs` — rebuilds `data/openings.js`: popular + rated anime from AniList, openings from AnisongDB that Anime News Network also lists (insert songs and one-episode specials dropped), clips matched to the credited artist's original recording on Deezer/Apple. Lookups are cached in `sources/`; `sources/openings-review.txt` lists every match for a manual look, and `CLIP_FIXES` in the script pins or drops a song.
- `node tools/build-connections.mjs` — checks every group bank (rules: `docs/CONNECTIONS_SPEC.md`) and rebuilds `data/connections.js` (plus the Music set from `data/songs.js`), then picks the next 400 days of boards: one solution each, one to four red herrings, and groups rested for several days between uses. Re-run it at least once a year. Banks in `tools/connections/paused/` are left out.
- `node tools/find-fullbody.mjs [show...]` — collects full-body picture candidates from each show's Fandom wiki into `sources/fullbody/<show>.json`; picks go in `sources/fullbody/picks/<show>.json` (`tools/review-fullbody.html?show=<slug>` shows them), then `node tools/build-bodies.mjs` writes `data/bodies.js`.
- `node tools/build-episodes.mjs` — rebuilds `data/episodes.js` from `sources/tvmaze-episodes.txt`.
- `node tools/download-images.mjs` — optional: copies every character portrait into `img/` so the site stops hotlinking.

## Daily mechanics

- Day number counts from `2026-09-22` in the player's local time; everything resets at midnight.
- Each game has its own daily answer (per series × mode for Characters, per show for Episodes and Connections, one each for Openings, Playlists, Hits and Album covers).
- Stats, streaks, progress and the party scoreboard live in the browser's `localStorage`.

Episode data and stills: [TVmaze](https://www.tvmaze.com) (CC BY-SA). Song clips: Deezer and Apple Music 30-second previews. Charts: Billboard (songs via Wikipedia). Album covers: Deezer and Apple Music.
