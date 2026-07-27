// Card-window sources. Model state lives in the engine window and is reached
// through enyo.application (wired up by boot.js); only stateless helpers and
// UI kinds load here.
enyo.depends(
	"../source/lib/log.js",
	"../source/lib/l10n.js",
	"../source/l10n/strings-de.js",
	"../source/l10n/strings-es.js",
	"../source/l10n/strings-es_es.js",
	"../source/l10n/strings-fr.js",
	"../source/l10n/strings-hu.js",
	"../source/l10n/strings-tlh.js",
	"../source/lib/util.js",
	"../source/lib/http.js",
	"../source/lib/device.js",
	"source/boot.js",
	"source/card.css",
	"source/ActionPopup.js",
	"source/FormRows.js",
	"source/HomeView.js",
	"source/EpisodeListView.js",
	"source/PlayerView.js",
	"source/AddFeedView.js",
	"source/AddLocalView.js",
	"source/AddPlaylistView.js",
	"source/FeedSearchView.js",
	"source/PreferencesView.js",
	"source/AboutView.js",
	"source/CardApp.js"
);
