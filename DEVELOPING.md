# Developing Dialed In

`index.html` at the root is still the single file GitHub Pages serves and people add to their home screens.
It is **generated** from `src/`. Don't edit it by hand; edit `src/` and build.

## Build

```
python3 build.py                 # src/ -> index.html (refuses to write if a check fails)
python3 build.py --check F.html  # confirm the build is byte-for-byte F.html
python3 build.py --bump 14.2     # set the version in all three places, then build
```

Needs Python 3. If Node is installed, the build also confirms every script parses.

Checks run on every build: the version matches in all three places (line 2, the `dialed-in-version` meta tag,
"Dialed In · vX.Y" at the bottom of Settings), the home-screen icon link is present, no app method is defined
twice, and every inline script parses.

## How `src/` works

`src/index.html` is the page: the head, the page markup and the order of everything. A line that reads exactly
`@@include <path>` is replaced by that file, unchanged. So the output is exactly these files, in this order.

| Path | What's in it |
| --- | --- |
| `src/index.html` | Head, page markup (sidebar, screens, sheets), and the include order |
| `src/js/theme-boot.js` | Picks light or dark before the page draws |
| `src/css/01-layout.css` … `10-v14.css` | Styles, oldest first; later files deliberately override earlier ones |
| `src/js/00-constants.js` | Tasting-note wheel, taste sliders, method profiles, built-in recipes |
| `src/js/01-flavor-shape.js` | The 3D flavor shape |
| `src/js/02-cloud.js` | The backend address and `Cloud`, the one door every load and save goes through |
| `src/js/03-roaster-engine.js` | Roaster matching and descriptions (no screen code) |
| `src/js/04-storage.js` | Safe localStorage helpers |
| `src/js/app/00-state.js` … `27-settings-equipment-misc.js` | The `app` object, cut into files by feature. These are pieces of one object, so a file on its own isn't valid JavaScript; keep each method whole within one file |
| `src/js/99-boot.js` | Starts the app |
| `src/js/07-learn-engine.js` | `LearnEngine` (v19.0): reads a coffee bag's words (variety, origin, process, roast) and says what kind of coffee it is. Pure, no screen code; the app, the tests and `supabase/learn_tags.js` share it |
| `src/js/app/55-learn.js` … `57-learn-coffee.js`, `src/css/26-learn.css` | Learn (v19.0, the New look only): Coffees › Learn, the Learn pages, the coffee page's tags and About card, Add a coffee's chips, the passport, the coach's first-shot line and potato rule. v19.1: a kind with no written page opens a short page (`lxShortPage`) when there's something to show: the recognizer's one sourced line (`SAY`/`PSAY`), coffees of that kind on Dialed In, or your own sessions (`lxShortOk`) |
| `src/js/08-learn-tree.js`, `src/js/app/58-learn-tree.js`, `src/css/27-learn-tree.css` | Learn's family tree (v20.0): `LearnTree` holds who grows from whom (main parent, second parent, "maybe" parents where it isn't settled, dates), draws the tree (`draw`, leaves kept to one or two shapes each so a phone can pan it) and each variety's family line (`line`). The app side is the tree screen (Learn › Varieties › The coffee tree: pan, pinch, tap a name to light its line), the family line on every variety's page (so every variety has a page), and body/acidity drawn as ranges (`lxFeelHtml`, from an entry's `feel`) |
| `src/js/app/59-learn-atlas.js`, `src/css/28-learn-atlas.css` | Learn 2 (v20.1): a page for every variety, species, process, country and region from the research in `learn/atlas.json` (`lxFromRx` turns a research record into a page; a written page in `pages.json` keeps its words and gets the research's extra parts as `rx`). The cup in depth (`lxCupSec`: notes, body/acidity, why it tastes this way, at its best, when it goes wrong, on different coffees, from prized to a fault), the plant, grown in, story, related cards; region pages lit on their country's map (`lxRegionMapHtml`); a base method's cut cherry (`LearnTree.cut`, `lxMethHtml`); How it's made (`lxMadePage`), Find a flavor (`lxFinder`, `lxFlavorPage`), the World map's filters (`lxWorldPage`), the home's four doors, and the coffee page's story in About this coffee (`lxJourney`). Learn's words are kept in IndexedDB (`learn:content`); they outgrew localStorage |
| `learn/*.json` | Learn's words, outside `index.html` so a fix doesn't need a new app version: `pages.json` (the written entries, family tree, process map, fresh-crop months), `atlas.json` (v20.1: the research, one record per variety, species, process, country and region, each claim with its sources, fact-checked Oct 28 2026; edit it directly), `guides.json`, `sources.json`, `maps.json` (made by `tools/learn_maps.py` from Natural Earth; with `--atlas learn/atlas.json --checks …` it adds the countries and region towns from the checked research). Every fact lists its sources; bump `manifest.json`'s `version` or `updated` when they change |

Saving, syncing, the outbox and merging all live in `src/js/app/05-sync-and-saving.js`.

## The data layer (`Cloud`)

Since v14.2 the app reaches the backend in exactly one place, `Cloud` in `src/js/02-cloud.js`:

- `Cloud.pull({ since, version, anchor }, { signal })` downloads what's new and resolves to the reply's text.
- `Cloud.send(event, { signal })` sends one event.
- `Cloud.id` names the backend in the on-device copy of the log and in the outbox (a different backend, or a
  different signed-in account, starts fresh).
- `Cloud.confirms` says whether a send's answer can be trusted. The Sheet's can't (it's sent no-cors), so the next
  pull confirms a save landed. Supabase answers, so a save it accepted is done.
- `Cloud.who()` is the signed-in person's name on Supabase, and null on the Sheet (where you pick who you are).

Two backends sit behind it:

- **The Google Sheet** (`SheetCloud`), what everyone uses today. `Cloud.id` is still the Sheet's address, so phones
  keep their saved copy and anything waiting in their outbox.
- **Supabase** (`SupaCloud`, with sign-in and photos in `Supa`). `SUPABASE` holds the project's address and its
  publishable key (meant to be public; sent on the `apikey` header only), with `live: false` until everyone moves.
  It turns on for everyone with `live: true`, or for one phone opened once with `?backend=supabase` (which stores
  `{ "url": ..., "anonKey": ... }` in `localStorage.dialed_supabase`; `?backend=sheet` goes back). People sign in with a code sent to their
  email, then claim their Sheet-era name with a one-time code (or make a new profile). A pull calls the database
  function `pull_events()` and gets everything that person may see, in the same event format the app already
  reads; it first asks `data_version()` (a fingerprint of your circle: you, friends, your groups, the people you follow)
  and skips the download when nothing in it changed, so an idle phone costs a few bytes per sync. A save calls `push_event(ev)`. Photos upload to the person's own storage folder and come back through
  links that expire. On Supabase the session form also asks who sees the session (Everyone, Friends, Only me) and,
  when it's for everyone, its notes and photo; a comment box asks too where people beyond your friends can see the
  thing it's on. Saves this phone made on the Sheet but never sent are sent once after signing in. None of this
  shows on the Sheet. See `supabase/README.md`.

v14.4 added the community side, each in its own file after `28-account.js` (the app object closes in
`99-end.js`, so new files go before it): `29-people.js` (the Profiles row of the people you follow, People:
search, follow, requests, block; the private-profile switch), `30-community.js` (Feed: Following | Community, the
paged community feed kept beside your circle's records in `communityIds`), `31-notifications.js` (the bell at the
top of the Feed), `32-groups.js` (People, Groups: create, join by code or `?join=` link, leave) and `33-safety.js`
(Report, Download my data, Delete account). All of it shows only on the new backend.

v14.5 added `34-community-more.js` (anyone's profile, opened by tapping any name or circle: a `data-profile`
attribute and one click listener; the Sessions tab and the coffees on a profile; suggested people; help requests
and the most helpful answer; the community feed's filters and goal; open groups' feeds; profile links `?u=`;
community guidelines; reviewing reports) and `35-push.js` (the Settings switch for notifications on this phone).
Phone notifications also use `sw.js` at the top of the repo (a service worker that only shows notifications; it
caches nothing), the `send-push` function in `supabase/functions/`, and the `supabase push` workflow that sets it
up (it needs the `SUPABASE_ACCESS_TOKEN` secret). Until that workflow has run, the switch doesn't show.

Nothing else in the app calls `fetch` for data (the only other `fetch` is the self-update check, which reads
`index.html`; the service worker is registered only when someone turns notifications on). The screens don't know which backend they're on.

To try the app against Supabase without a project, run the stand-in (`supabase/dev_server.js`, below).

## History

Up to v14.1 the app was produced by 51 patch modules in a private build kit. Phase 0 of the public-launch plan
turned that into `src/`. The first build from `src/` is byte-for-byte the live v14.1
(sha256 `023fcd2afc09ae579998a277062927c00a2b8f631c0f6241623d76efbbbf9c33`). From here on, `src/` is the
source of truth and the patch modules are frozen history.

## Tests

Here, and on every push (`.github/workflows/checks.yml`): the build check, the privacy rules
(`supabase/test_rls.py`) and the app's database calls (`supabase/test_api.js`), on a throwaway Postgres.

The server tests and the stand-in (`supabase/dev_server.js`) reach Postgres through `supabase/lib/pgsync.js` (Dec 2026):
the same output and errors as `psql -Atq -v ON_ERROR_STOP=1`, a fresh session per call, but without starting psql each
time (~30 ms a call before), so `test_api.js` takes ~9 s instead of ~30 s and a stand-in call ~18 ms instead of ~44 ms.
Anything psql treats specially (a backslash command, a `:VARIABLE`, COPY from stdin) and a server that asks for a
password still go to the real psql. `supabase/test_pgsync.js` (also on every push) checks it against psql call by call;
`DIALED_PSQL=spawn` uses the real psql for every call, to compare.

Learn (v19.0): `node tools/test_learn.js` checks the recognizer's expected results and the content files (every fact
has a source listed on its page, labels, months, ids); `node tools/learn_ids.js --check` that the database accepts exactly
the recognizer's ids; `supabase/test_learn.js` the tags on save and who's counted in Learn's community numbers.

The full test battery (the in-app self-test with about 11,400 checks, the browser suites, the 73 feature tests
and the 104 backend tests) lives in the private build kit, not here. Several suites run on a copy of the real
data, which has everyone's sessions and notes, and this repository is public. Every release still runs the full
battery before shipping.

## Shipping

1. Edit `src/`, then `python3 build.py --bump X.Y`.
2. Run the full test battery on the built `index.html`.
3. Commit `src/` and `index.html` together; the committed `index.html` must match the tested file's sha256.
4. Confirm the live site serves it, then force-close the home-screen app (GitHub caches for up to 10 minutes;
   v14.0 and later also update themselves).

## Rules that keep it working

- Anything inside a quoted string in an `onclick` goes through `app.escJs(...)`, or better, a `data-` attribute.
- Calendar days come from `dayNum()` / `localTime()`; never divide milliseconds by 86,400,000.
- Every save goes through `push()`, so it reaches the outbox. Gear saves start from `gearKeep()`.
- People are added and removed with `registerPerson()` / `unregisterPerson()`; lists of people leave out `removedPeople()`.
- Star meters carry `--whole` and `--frac` next to `--fill`, and star sizes stay whole even pixels.
- Never show or suggest one person's grind number to someone else; grinders aren't comparable.
