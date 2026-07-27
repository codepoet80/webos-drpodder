// Wire this window's globals to the engine window's shared state. The engine
// (hidden root window) always exists before any card is opened, and
// enyo.application is shared across all of the app's windows.

var Bus = enyo.application.bus;
var Prefs = enyo.application.Prefs;
var DB = enyo.application.DB;
var feedModel = enyo.application.feedModel;
var SyncService = enyo.application.SyncService;
var DirectoryService = enyo.application.DirectoryService;
var Notify = enyo.application.Notify;
var Engine = enyo.application.engine;
var Player = enyo.application.player;

// Resolve an albumArt value (as stored on Feed/Episode) to a displayable URL.
// Stored /drPodder/... paths live under /media/internal; run those through the
// system thumbnailer (extractfs) like the Mojo app did, sized for our tiles.
function artUrl(albumArt, size) {
	if (!albumArt) { return "../images/drpodder-icon.png"; }
	if (albumArt.charAt(0) === "/") {
		var full = "/media/internal" + albumArt;
		return "/var/luna/data/extractfs" + encodeURIComponent(full) +
			":0:0:" + size + ":" + size + ":3";
	}
	if (albumArt.indexOf("http") === 0) { return albumArt; }
	// bundled images (e.g. images/playlist-icon.png) are relative to app root
	return "../" + albumArt;
}
