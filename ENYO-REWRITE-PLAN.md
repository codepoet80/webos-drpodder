# drPodder Redux → Enyo: Re-architecture Plan

> **Status (2026-07-27):** Implemented through Phase 5 in `enyo-app/` — engine +
> data layer, grid home, VirtualList episode list, player, dashboard window,
> secondary flows, l10n, and packaging (`enyo-app/build.sh` →
> `_bin/com.drnull.drpodder_2.0.0_all.ipk`). See `enyo-app/README.md` for the
> architecture, device-test checklist, and known gaps. Everything below this
> line is the original plan, updated for the Enyo 1 decision.

Goal: re-imagine drPodder as an Enyo app for legacy webOS without losing features, with three headline changes:

1. The podcast list becomes a **grid of cover art**.
2. Episode lists use **Enyo's virtual `List`** so we can carry *full* feeds instead of the 25-item "tiny podcast" work-around from the webOS Archive Podcast Service.
3. The **playback dashboard** (persistent transport controls in the notification area) is preserved.

---

## 1. Framework decision: Enyo 1 (vendored, bootplate pattern) — per owner's preference

**Decision (2026-07-27): Enyo 1**, chosen for performance on old devices. Vendored inside the app following the local `enyo1-bootplate` / `enyo1-flixnet` pattern (`enyo-app/enyo/enyo.js` + `build/` + `lib/`, ~7 MB source, loads via `<script src="enyo/enyo.js">`), so it runs even where the OS framework is absent, and could later target Cordova/LuneOS like the bootplate does.

- Local references: `~/Projects/enyo1-bootplate` (scaffold + build.sh), `~/Projects/enyo1-flixnet` (real app), `~/Projects/webos-appcatalog/com.palm.app.enyo-findapps` (on-device-framework app), `~/Projects/com.palm.app.email` (Palm's own Enyo 1 dashboard/background app — the canonical reference for requirement #3), `~/Projects/PalmSDK/0.2/share/framework/enyo/1.0` (framework source, authoritative API).
- `~/Projects/enyo2-claudechat` holds webOS fixes/workarounds by the same author — check for platform-wide gotchas even though it's Enyo 2.
- Enyo 1 components of record: `VFlexBox`/`HFlexBox`, `Pane`/`SlidingPane`, `VirtualList` (flyweight — requirement #2), `PageHeader`/`Toolbar`, `Popup`/`Dialog`, `PalmService`, `ApplicationEvents`, `enyo.windows` (cards + dashboards — requirement #3).
- ES5 only — `var`, no arrow functions, no Promises. Same constraint as today, so most model code ports as-is.

## 2. Target architecture: three windows

Mojo's magic — one shared JS context where the `<audio>` tag in the hidden `noWindow` document outlives every stage — does **not** carry over. In Enyo, each window (card, dashboard) loads the framework independently; only `enyo.application` and direct window references are shared. So the split must be explicit:

```
index.html   (hidden, noWindow:true)  — "the engine"
  ├─ <audio x-palm-media-audio-class="media">  ← playback lives HERE, forever
  ├─ PlayerEngine kind (play/pause/seek/queue, bookmark writes, sleep timer)
  ├─ FeedEngine (fetch/parse/update), DownloadEngine, SyncEngine (Pocket Casts)
  ├─ Alarm + relaunch handling (relaunch args always arrive at the hidden window)
  └─ Media/headset key subscriptions (com.palm.keys/media|headset, mediaevents)

card.html    — the whole visible UI (Panels: grid → episodes → player)
dashboard.html — transport strip (art, title, prev/play-pause/next, progress)
```

- The hidden window owns everything long-lived. The card and dashboard are *views* that can be opened/closed at will via `enyo.windows.openWindow(url, name, params, {windowType: "card"|"dashboard"})` — the com.palm.app.email source is the pattern reference.
- **Playback survives card teardown** exactly like today: as long as the dashboard (or any window) is open, the app process lives and the engine's `<audio>` keeps playing. This is an *improvement* on Mojo drPodder, where the audio element sat in the main stage.
- **Media keys work app-wide.** Today they only work while the `episodeDetails` scene is active (subscriptions are made in that scene's `activate`). Moving the `com.palm.keys/*` + `com.palm.mediaevents` subscriptions into the engine makes headset/BT buttons work whenever anything is playing.
- **Cross-window communication:** same-process window references (each window can reach the engine via `enyo.windows`/`window.opener`-style refs) plus a tiny pub/sub shim in the engine replacing Mojo's `sendToNotificationChain`. Within a window, use `enyo.Signals`. Verify the exact mechanism against FeedSpider2's dashboard code early (Phase 0 spike) — this is the highest-risk unknown.
- Keep `"noWindow": true` in appinfo.json; `handleLaunch`-equivalent logic (relaunch component in the engine) routes `action:updateFeeds`, `action:download`, `intent:addFeed` deep links, and Touch2Share re-entry, and opens the card when the user launches normally.

## 3. UI design (card window)

Navigation: one `Panels` stack instead of Mojo's scene stack.

- **Phone (narrow):** `CardArranger`/`LightPanels` — one panel at a time, back gesture (or on-screen back where `hasGesture` is false) pops.
- **TouchPad:** `CollapsingArranger` split view — episode list pane + player pane side by side; grid home full-bleed.
- Reuse the existing `device.js` capability logic (gesture area, button size, keyboard) as an Enyo utility.

### 3.1 Home: cover-art grid (requirement #1)

- Enyo 1 has no grid-list kind: use a `Scroller` with floated/inline-block tiles — feed counts are dozens, not thousands, so virtualization is unnecessary at this level.
- Tile = album art + title overlay + badge for `numNew` / a small download-progress ring. Art sources, in order: cached `/media/internal/drPodder/.albumArt/*` file → webOS thumbnailer URL (`/var/luna/data/extractfs...`, as `feedList-assistant.js:402` does today) → generated placeholder with feed initials.
- Tile tap → episode panel. Press-and-hold → the current per-feed popup menu (mark all listened, edit, delete, download new, etc.).
- Keep: reorder (edit mode with drag, replacing swipe-reorder), delete with confirm, the `FilterField` equivalent as a search box in the header, `Prefs.simple`/`Prefs.albumArt` become "grid vs. classic list" view toggle (keep a list mode for accessibility/tiny screens — cheap, since it's the same data source with a different flyweight template).
- Toolbar: add menu (Search Directory / Add URL / Defaults / Local Media / Playlist), refresh, spinners for updating/downloading — straight port of the command menu.

### 3.2 Episode list (requirement #2 — full feeds)

- `enyo.VirtualList`, flyweight rows: status icon/color, title, pubDate, bookmark %, download progress bar. `renderLimit` thinking goes away — the flyweight renders only visible rows, so 2,000-episode feeds are fine at the *render* layer.
- Keep all 9 view filters + text filter (`filterEpisodes` ports nearly verbatim; it's pure JS). Filter produces an index array; `list.setCount()` + `refresh()`.
- Keep: swipe-to-delete (`enableSwipe`), manual reorder for playlists (`reorderable`), single-tap-plays vs. popup (`Prefs.singleTap`), prev/next-feed header navigation, "Play from Top/Bottom", per-row download progress (use `renderRow(index)` instead of Mojo's DOM-poking `updatePercent`).
- **The real big-list bottlenecks are parse and store, not render:**
  - Chunked XML parsing: process RSS `<item>`s in batches of ~50 per `setTimeout(0)` tick (the DB loader already does 100/tick — same pattern).
  - Incremental writes: keep the guid-dedupe so refresh only inserts *new* episodes; never rewrite a whole 2,000-row feed.
  - Lazy descriptions stay (already excluded from bulk load, fetched per-episode).
  - If needed, DB-level paging (`LIMIT/OFFSET` keyed by the filter) behind the same index-array interface — implement only if a full-feed device test says so. Start without it.

### 3.3 Player view

- Big album art, title/feed, `onyx.Slider` for seek + buffered-position styling, transport row (−60/−20/play/+20/+60), scrollable description.
- The view is a *remote control* for the engine's PlayerEngine — it holds no audio element. Progress via the same 500 ms poll (the code's comment that `Media.Event.TIMEUPDATE` is unreliable still applies; poll the engine).
- Keep: resume-from-bookmark seek on `durationchange`, buffering state, auto-advance through the playlist queue (moves from `backToList()` into the engine so it works with the card closed — another improvement), sleep timer (8 durations, engine-side), share submenu, "Play in webOS Player", video handoff to `com.palm.app.videoplayer`, hardware keyboard shortcuts (space, `.`/`0`, sym/shift), bookmark-on-pause and bookmark-only-after-15 s rules.

### 3.4 Dashboard (requirement #3)

- `dashboard.html`: minimal Enyo (or even framework-free DOM for weight) — art thumb, title, prev/play-pause/next, thin progress bar. Tap-through opens/activates the card.
- Opened by the engine on card deactivation while playing (`Prefs.playbackDashboard` gate kept), closed on card focus and on playback end — same policy as today, but driven by the engine instead of scene `onBlur/onFocus`.
- `clickableWhenLocked` preserved so lock-screen controls keep working.
- Poll cadence 1 s active / 5 s backgrounded, as today.
- The three **text dashboards** (Updating / Downloading / Downloaded) collapse into one generic notification window fed by the engine, with the same suppression rules (`Prefs.enableNotifications`, card-visible check).

## 4. Data layer

- **Keep Web SQL** (`openDatabase("ext:drPodderFeeds")`) and the existing schema + `dbVersions` migration chain. It's the on-device storage that exists, and keeping it gives **in-place upgrade for existing users** — their feeds, episodes, positions, and download tickets survive.
  - Consequence: **keep the app id `com.drnull.drpodder`** (Web SQL databases are per-app). Bump version to 2.0.0. If a new id is ever wanted, the migration story becomes OPML import + Pocket Casts pull — much worse.
- Refactor `db.js` into an async DAO behind an interface, keeping: chunked load (100/tick) with progress to a splash view, lazy descriptions, `INSERT OR REPLACE` saves, download-ticket re-attach on startup.
- **Prefs move from the Mojo cookie to `localStorage`** (same JSON blob, one-time migration read of the cookie's backing store if reachable; otherwise defaults + the DB is the real state). The Pocket Casts token and push queue move with it.
- Untangle `feed.js` (1,429 lines, four jobs) into: `FeedFetcher` (XHR + redirects + auth), `RssParser` (chunked), `Feed`/`Playlist`/`LocalMedia` models, `SortModes`. **Do not change the on-disk encoding**: `drPodder://` / `media://` pseudo-URLs and `maxEpisodes`-as-sort-mode are the persistence format; hide them behind accessors instead of migrating.
- Port straight across: replacements/title-rewrite rules, local-media reconciliation via `com.palm.db` `com.palm.media.audio.file:1`, auto-delete/maxDownloads retention, per-feed auth.

## 5. Services & platform integration (Mojo → Enyo mapping)

| Concern | Today (Mojo) | Enyo 1 port |
|---|---|---|
| Luna calls | `Mojo.Service.Request` / `sceneController.serviceRequest` | `PalmService` kind / `new enyo.PalmService(...)` — the 5 wrappers in `javascript/` port almost mechanically |
| HTTP fetch | Prototype `Ajax.Request` | raw `XMLHttpRequest` or `enyo.xhrGet`/`WebService` (keep manual redirect-following + inline basic auth) |
| Downloads | `com.palm.downloadmanager` subscribe, tickets in DB | identical service, called from the engine; keep the 301/302 regex fallback, `allow1x`, resume, ticket persistence, WiFi gating via connectionmanager |
| Background updates | `com.palm.power/timeout` alarm → relaunch `action:updateFeeds` | identical; alarm set/re-arm logic moves to the engine; same H/D/W schedule prefs, UTC `at` formatting |
| Power activities | `com.palm.power` activityStart/End around updates & downloads | identical |
| Media keys | per-scene subscribe in episodeDetails | engine-global subscribe (improvement; keep the silent-failure tolerance) |
| Notifications | banners + 3 dashboard stages + `sendToNotificationChain` | banners via webos-lib; one notification window; engine pub/sub + `enyo.Signals` |
| App menu | `Mojo.Menu.appMenu` | `enyo.AppMenu` + `ApplicationEvents` onOpenAppMenu (menus are static — gray out, don't remove) |
| Localization | `$L({value,key})` + resources/ | Enyo 1 built-in `$L()` + g11n resources; carry all 7 locales (yes, including Klingon) |
| Theme | `.wosaprefs` shared file | same file, read via `enyo.Ajax`; onyx theme override CSS for light/dark |
| Touch2Share | `com.palm.stservice` shareData | identical, from engine relaunch handler |
| Self-update | App Museum II check + Preware install | port `updater-model.js` as-is (raw XHR already) |
| WebView feed finder | Mojo `WebView` widget scene | verify a WebView equivalent exists in the Enyo stack on-device; if not, degrade to "open in Browser + paste URL" (minor feature, don't block on it) |

**Don't port (confirmed dead code):** `asyncWrappers.js`, the JSON-feed path (`isJSONFeed` hard-returns false → `parseJSONFeed`/`getJSONTitle` unreachable), unused `system-model.js` bulk (keep only `LoadWOSAPrefs` + what's actually called), `downloadWhenEmpty`.

## 6. The webOS Archive Podcast Service (server side — you control this)

`tiny.php` does two jobs: (a) TLS/HTTPS-bypass proxying with enclosure rewriting through `mp3.php`, and (b) truncation to N items for Mojo's sake. The rewrite kills the need for (b) but **not** (a) — the download manager on most devices still can't do modern TLS (TouchPad with community TLS updates excepted).

Proposal:

- Add a **full-feed proxy mode** (e.g. `tiny.php?...&max=0` or `full.php`): same enclosure rewriting, no truncation. The new app's directory search defaults to it; "Tiny" remains a per-subscription option for weak devices.
- Keep `mp3.php` enclosure rewriting — Pocket Casts sync deliberately matches on titles, not URLs, *because* of it (`syncservice-model.js:41–44`); keep `normTitle`/`stripEpisodeNo` matching unchanged.
- Directory (`search.php`, `getdetailby.php`, `detail.php` share links) and sync endpoints stay as-is.

## 7. Phased roadmap

**Phase 0 — Scaffold & spikes (de-risk first)**
Build chain up (Enyo 1 vendored per enyo1-bootplate, build.sh, `.vscode` tasks updated); empty three-window app boots on a real device. Two spikes: (1) hidden-window `<audio>` + dashboard window controlling it with the card closed — *the* go/no-go test; (2) `enyo.VirtualList` with 2,000 synthetic rows on the slowest target device.

**Phase 1 — Engine & data**
Port db.js (same schema), prefs to localStorage, Feed/Episode models split per §4, feed fetch/parse chunked, alarm + relaunch routing, downloads, power/wifi wrappers. Testable headless: engine updates feeds and downloads on schedule with no UI.

**Phase 2 — Card UI core**
Splash/loading with progress → cover-art grid home → episode list (filters, swipe, popups) → player view. Panels navigation, phone + TouchPad layouts, back handling on gesture-less devices.

**Phase 3 — Playback completeness**
Dashboard window, media/headset keys, playlist auto-advance in engine, sleep timer, bookmarks/resume, video handoff, lock-screen behavior, notification window (updating/downloading/downloaded).

**Phase 4 — Secondary flows**
Add/edit feed (with validation + replacement rules), directory search + feed detail (full-feed default per §6), dynamic playlists, local media, preferences, OPML import/export (file + clipboard + email), Pocket Casts sync (port `syncservice-model.js` intact), about/help, first-run defaults, self-updater, Touch2Share, share links.

**Phase 5 — Parity audit & polish**
Walk the feature checklist below against the Mojo app side-by-side; per-device pass (Pre 2/3, Veer, TouchPad); theme + localization QA; migrate-in-place upgrade test from Mojo 1.6.0 (same app id, DB intact, tickets re-attach).

## 8. Feature-parity checklist (nothing gets lost)

Feeds: RSS w/ auth · redirects · tiny+full proxy · local media (`media://` filter grammar) · dynamic playlists (`drPodder://`, incl. built-in "All") · 8 sort modes · maxDisplay · title replacements · album art fetch/cache · hideFromOS · OPML import (file/clipboard) & export (email) · default feeds · directory search/detail/web-search finder.
Episodes: 9 view filters + text filter · single-tap pref · download/cancel/resume/delete · auto-download · auto-delete · maxDownloads retention · WiFi-only + 1x allow · progress bars · new/started/downloaded badges.
Playback: stream or local file · resume bookmarks (>15 s rule) · ±20/±60 skips · playlist continuation · sleep timer · media/headset/BT keys · keyboard shortcuts · video handoff · webOS Player handoff · dashboard transport controls incl. lock screen.
Sync & system: Pocket Casts (login/pull/push/queue/auto-sync throttle) · scheduled background updates (H/D/W) · power activities · banners & dashboards w/ notification pref · Touch2Share send/receive · `intent=addFeed` deep link · Just Type-style launch params · themes via `.wosaprefs` · 7 locales · App Museum II updater · report-a-problem email.

## 9. Open decisions

1. **Minimum OS:** vendored Enyo 1 may run below webOS 2.x; needs a device test. Mojo build stays available regardless.
2. ~~Enyo 2.5 vs Enyo 1~~ — **decided: Enyo 1** (owner preference, performance on old devices).
3. **Server work** (§6 full-feed proxy mode) — needed by Phase 4's directory flow; small change, worth doing early.
4. Keep a classic list view alongside the grid? (Recommended: yes, cheap.)
5. WebView feed-finder scene: port or degrade (see §5 table).

## 10. References

- FeedSpider2 (`com.othelloventures.feedspider2`) — dashboard window, webos-lib, build chain reference
- enyo2-checkmate (`com.webosarchive.checkmatehd`) — simpler Enyo 2 app skeleton
- webOS MCP knowledge: `enyo2`, `enyo`, `system-features` (noWindow/dashboards/keys), `application-events`, `web-fetching`, `gotchas`, `enyo-ui-guidelines`
- Enyo API mirror: `sdk.webosarchive.org/api/`
