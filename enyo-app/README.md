# drPodder Redux — Enyo rebuild

> ## Status — 2026-07-27 (paused here; pick up from this line)
>
> All six phases of `../ENYO-REWRITE-PLAN.md` are implemented and the ipk
> builds (`./build.sh` → `../_bin/com.drnull.drpodder_2.0.0_all.ipk`, 2.7 MB).
>
> **Smoke-tested on device by Jon: it runs, it's functional, and it looks
> right.** A few quirks were noticed but not yet written down — they were
> judged easy to fix. The full device-test checklist further down has *not*
> been run yet.
>
> **Next session should:** (1) get the specific quirk list from Jon, (2) work
> the device-test checklist below in order — items 1–4 (hidden-window audio,
> the dashboard window, DB migration over a Mojo install, Luna download
> events) are the ones that would force architectural changes if they fail,
> and (3) decide on the known gaps listed at the bottom.
>
> Nothing here has been verified against a Mojo-upgrade install yet — test
> that on a device that already has drPodder 1.6.0 data before shipping.
>
> Off-device verification that *was* done: every Enyo kind/API used was
> checked against the Enyo 1.0 framework source in
> `~/Projects/PalmSDK/0.2/share/framework/enyo/1.0`, and all JS passes
> `node --check`. That sweep found and fixed three real bugs (SwipeableItem
> `onConfirm` passes a row index rather than an event; the card window wasn't
> loading `http.js`, which would have broken add-feed; a double-wired AppMenu
> handler). It also confirmed the two architectural bets in framework code:
> `enyo.application` is shared into child windows by
> `windows/manager.js setupApplication`, and relaunches dispatch to
> `enyo.applicationRelaunchHandler` the way `engine.js` expects.

A re-imagining of drPodder as an **Enyo 1** app for legacy webOS, per
`../ENYO-REWRITE-PLAN.md`. Three headline changes from the Mojo app:

1. The podcast list is a **grid of cover art** (a classic list mode remains as
   a preference and via the View toolbar button).
2. Episode lists use **`enyo.VirtualList`** (flyweight) plus chunked RSS
   parsing, so *full-length* feeds work — no more 25-item "tiny feed"
   requirement (tiny remains an option in directory search, since the proxy
   also solves TLS for https enclosures).
3. The **playback dashboard** (persistent transport controls) is preserved,
   and improved: playback and hardware media keys now live in a hidden engine
   window, so both survive the card being closed.

## Architecture

```
index.html            hidden engine window (noWindow: true) — THE app
  depends.js          source/lib + source/data + source/engine
  ├─ <audio x-palm-media-audio-class="media">   (PlayerEngine, engine/player.js)
  ├─ models: feed/episode/db (same Web SQL db as the Mojo app!), prefs
  ├─ downloads, update alarm, Pocket Casts sync, notifications (enyo.Dashboard)
  └─ opens/closes the other windows (engine/engine.js)

card/index.html       the visible UI (Pane of views)
  card/depends.js     grid home / episode list / player / add-edit / search /
                      preferences / about  (card/source/*.js)

dashboard.html        framework-free transport strip (dashboard window)
```

Cross-window model: the engine window owns all state; UI windows reach it via
`enyo.application` (`card/source/boot.js` wires window globals). The Bus
(`source/lib/bus.js`) replaces Mojo's `sendToNotificationChain` with the same
event vocabulary. Luna calls go through `source/lib/luna.js`
(PalmServiceBridge, same success rules as `enyo.PalmService`).

**Upgrade path:** same app id (`com.drnull.drpodder`) and the identical
`ext:drPodderFeeds` Web SQL schema + migration chain, so installing 2.0.0 over
the Mojo 1.6.0 keeps all feeds, episodes, positions, and download tickets.
Prefs move from the Mojo cookie to localStorage and therefore reset once
(Pocket Casts login must be re-entered).

## Build & install

```
./build.sh                    # → ../_bin/com.drnull.drpodder_2.0.0_all.ipk
palm-install ../_bin/com.drnull.drpodder_2.0.0_all.ipk
```

The Enyo 1 framework is vendored in `enyo/` (from enyo1-bootplate), so the app
does not depend on the on-device framework. `enyo/build/g11n` (~2.7 MB) and
much of `enyo/lib/` are unused by this app and can be pruned to shrink the ipk
— verify the loader tolerates their absence on device before shipping pruned.

Fire the update alarm manually:
`luna-send -n 1 palm://com.palm.applicationManager/open '{"id":"com.drnull.drpodder","params":{"action":"updateFeeds"}}'`

## Device-test checklist (unverifiable off-device — test in this order)

1. **Boot + windows**: app launches headless, card opens, `enyo.application`
   sharing works from card and dashboard windows (the architectural bet).
2. **DB migration**: install over Mojo 1.6.0 → feeds/episodes/positions
   present; in-flight download tickets re-attach.
3. **Audio in hidden window**: play an episode, close the card → playback
   continues while the dashboard window exists; `audioClass: media` routing.
4. **Custom dashboard window**: opens on card-blur-while-playing, transport
   buttons work, `clickableWhenLocked` works on the lock screen, closes on
   card focus / playback end.
5. **Luna wrapper**: download with progress events, cancel/resume, allow1x;
   power activityStart/End; connectionmanager WiFi gate.
6. **Media/headset keys** while an episode is loaded, from any card.
7. **Full feed**: subscribe to a large feed (hundreds of episodes) directly —
   parse stays responsive (50 items/tick), VirtualList scrolls smoothly.
8. **Alarm**: enable auto-update, fire the luna-send above → feeds update
   headlessly, "Updating Feed" dashboard appears (card closed).
9. **Grid art**: extractfs thumbnailer URLs render; playlist/local icons OK.
10. **Pocket Casts**: login, push/pull, title matching on tiny feeds.
11. Rotation pref, localization (set device to de/fr/es/hu, and `tlh`).

## Known gaps vs. the Mojo app (deliberate, see plan §5/§8)

- **Web-search feed finder** (Mojo `webSearch` WebView scene): not ported.
  Use directory search or Add Feed URL. (Enyo 1 has a WebView kind; can be
  added later if missed.)
- **Copy URL to clipboard** actions: omitted (no verified Enyo 1 clipboard
  API; Mojo used `stageController.setClipboard`).
- **Drag reorder** of feeds and episodes: not implemented. Manual sort mode
  still honors stored `displayOrder`; changing order requires the Mojo app or
  a future OrderedContainer-based editor.
- **Theme preference** (`palm-dark` / `.wosaprefs` system theme): stored but
  not yet applied to the Enyo styling (single dark-ish look for now).
- **maxDisplay** per-feed field: preserved in the DB but no longer surfaced
  (it was already vestigial in Mojo; VirtualList removes the need).
- **Touch2Share**: sending works when a share URL is set from directory
  detail; the Mojo app also set it from the episode/feed scenes.
- `enableWifi` auto-enable pref: dropped (already dead code in Mojo).

## Parity checklist status (plan §8)

Feeds: RSS w/ auth ✓ · redirects ✓ · tiny+full proxy ✓ · local media ✓ ·
playlists incl. "All" ✓ · 8 sort modes ✓ · title replacements ✓ · album art
fetch/cache ✓ · hideFromOS ✓ · OPML import (file/clipboard) ✓ / export ✓ ·
default feeds ✓ · directory search/detail ✓ · web-search finder ✗ (gap).
Episodes: 9 view filters + text filter ✓ · single-tap pref ✓ ·
download/cancel/resume/delete ✓ · auto-download/-delete/maxDownloads ✓ ·
WiFi-only + 1x ✓ · progress bars ✓ · badges ✓ · reorder ✗ (gap).
Playback: stream/local ✓ · resume bookmarks (>15 s) ✓ · ±20/±60 ✓ · playlist
continuation ✓ (now works with card closed) · sleep timer ✓ · media keys ✓
(now global) · keyboard shortcuts ✓ (space/./0/sym/shift in player) · video
handoff ✓ · webOS Player handoff ✓ · dashboard incl. lock screen ✓.
Sync/system: Pocket Casts full ✓ · scheduled updates (H/D/W) ✓ · power
activities ✓ · banners/dashboards + notification pref ✓ · Touch2Share ~ ·
addFeed deep link ✓ · themes ✗ (gap) · 7 locales ✓ · App Museum updater ✓ ·
report-a-problem ✓.
