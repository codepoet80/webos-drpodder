// Preferences: same keys and defaults as the Mojo app (db.js readPrefs), but
// persisted in localStorage instead of a Mojo cookie. The Pocket Casts token
// and push queue live here too, exactly as before.
//
// NOTE: the Mojo cookie is not readable from Enyo, so prefs do not migrate on
// upgrade -- users get defaults once and re-enter their Pocket Casts login.
// (Feed/episode state migrates fully via the shared Web SQL database.)

var Prefs = {};

var PrefsStore = {
	KEY: "drPodderPrefs",

	read: function() {
		var stored = null;
		try {
			var raw = window.localStorage.getItem(PrefsStore.KEY);
			if (raw) { stored = JSON.parse(raw); }
		} catch (e) {
			Log.error("PrefsStore.read failed: %s", e);
		}
		Prefs = stored || {};

		// force-set every launch, matching the Mojo behavior
		Prefs.enableNotifications = true;

		if (Prefs.autoUpdate === undefined) { Prefs.autoUpdate = false; }
		if (Prefs.autoUpdateFeedID === undefined) { Prefs.autoUpdateFeedID = "all"; }
		if (Prefs.updateInterval === undefined) { Prefs.updateInterval = "01:00:00"; }
		if (Prefs.updateType === undefined) { Prefs.updateType = "D"; }
		if (Prefs.updateDay === undefined) { Prefs.updateDay = "0"; }
		if (Prefs.updateHour === undefined) {
			Prefs.updateHour = 4;
			Prefs.updateMinute = 0;
		}
		Prefs.updateTime = new Date();
		Prefs.updateTime.setHours(Prefs.updateHour, Prefs.updateMinute, 0);

		if (Prefs.enableWifi === undefined) { Prefs.enableWifi = false; }
		if (Prefs.playbackDashboard === undefined) { Prefs.playbackDashboard = true; }
		if (Prefs.limitToWifi === undefined) { Prefs.limitToWifi = true; }
		if (Prefs.albumArt === undefined) { Prefs.albumArt = true; }
		if (Prefs.simple === undefined) { Prefs.simple = false; }
		if (Prefs.singleTap === undefined) { Prefs.singleTap = true; }
		if (Prefs.debugSwitch === undefined) { Prefs.debugSwitch = false; }
		if (Prefs.themePreference === undefined) { Prefs.themePreference = "palm-default"; }
		if (Prefs.freeRotation === undefined) { Prefs.freeRotation = true; Prefs.firstRun = true; }
		if (Prefs.gridView === undefined) { Prefs.gridView = true; }   // new: grid vs classic list home

		// Pocket Casts sync (inert until the user signs in)
		if (Prefs.pcSyncURLBase === undefined) { Prefs.pcSyncURLBase = "http://podcasts.webosarchive.org/sync/"; }
		if (Prefs.pcSyncToken === undefined) { Prefs.pcSyncToken = null; }
		if (Prefs.pcSyncEmail === undefined) { Prefs.pcSyncEmail = ""; }
		if (Prefs.pcSyncQueue === undefined) { Prefs.pcSyncQueue = []; }
		if (Prefs.pcSyncOnUpdate === undefined) { Prefs.pcSyncOnUpdate = true; }

		Prefs.systemTranslation = (window.PalmSystem && PalmSystem.locale) || "en-us";
		if (Prefs.translation === undefined) { Prefs.translation = Prefs.systemTranslation; }

		PrefsStore.write();
	},

	write: function() {
		try {
			// updateTime is a Date; JSON round-trip would corrupt it, and it is
			// always rebuilt from updateHour/updateMinute on read.
			var out = {};
			for (var k in Prefs) {
				if (Prefs.hasOwnProperty(k) && k !== "updateTime") { out[k] = Prefs[k]; }
			}
			window.localStorage.setItem(PrefsStore.KEY, JSON.stringify(out));
		} catch (e) {
			Log.error("PrefsStore.write failed: %s", e);
		}
	}
};
