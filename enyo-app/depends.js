// Engine-window sources. Order matters: adapters, then data, then engine.
// (The card and dashboard windows have their own depends files and reach this
// window's objects through enyo.application.)
enyo.depends(
	"source/lib/log.js",
	"source/lib/l10n.js",
	"source/l10n/strings-de.js",
	"source/l10n/strings-es.js",
	"source/l10n/strings-es_es.js",
	"source/l10n/strings-fr.js",
	"source/l10n/strings-hu.js",
	"source/l10n/strings-tlh.js",
	"source/lib/util.js",
	"source/lib/bus.js",
	"source/lib/luna.js",
	"source/lib/http.js",
	"source/services/services.js",
	"source/engine/notify.js",
	"source/data/prefs.js",
	"source/data/episode.js",
	"source/data/feed.js",
	"source/data/db.js",
	"source/data/syncservice.js",
	"source/data/directoryservice.js",
	"source/engine/player.js",
	"source/engine/updater.js",
	"source/engine/engine.js"
);
