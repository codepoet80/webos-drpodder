/* Pocket Casts playback sync (OPTIONAL). Ported from app/models/syncservice-model.js.
 *
 * Talks to the Python sync service (podcasts.webosarchive.org/sync/). Only
 * active when the user has logged in to Pocket Casts in Preferences.
 *
 * State lives in Prefs (persisted via localStorage, see data/prefs.js):
 *   Prefs.pcSyncURLBase  - service base
 *   Prefs.pcSyncEmail    - remembered for display only
 *   Prefs.pcSyncToken    - the session/bearer token (null when logged out)
 *   Prefs.pcSyncQueue    - array of pending push records
 *
 * Join keys are URLs and titles, never Pocket Casts UUIDs (tiny-feed
 * enclosures are proxied through mp3.php and won't match the publisher's URLs).
 */

function SyncServiceClass() {
	this.applyingPull = false;   // guard so applying a pull doesn't re-queue pushes
	this.busy = false;           // a flush+pull is in flight (serializes syncs)
	this.lastSyncAt = 0;         // ms timestamp of the last completed sync (throttle)
}

SyncServiceClass.prototype.DEFAULT_BASE = "http://podcasts.webosarchive.org/sync/";

// Pocket Casts playing-status vocabulary
SyncServiceClass.prototype.UNPLAYED = 0;
SyncServiceClass.prototype.IN_PROGRESS = 2;
SyncServiceClass.prototype.PLAYED = 3;

SyncServiceClass.prototype.base = function() {
	return Prefs.pcSyncURLBase || this.DEFAULT_BASE;
};

SyncServiceClass.prototype.isEnabled = function() {
	return !!Prefs.pcSyncToken;
};

// Normalize an episode title for matching. Title is the primary sync key because
// tiny-feed enclosure URLs are proxied (mp3.php) and never match Pocket Casts.
SyncServiceClass.prototype.normTitle = function(t) {
	t = (t || "").toLowerCase();
	t = t.replace(/&amp;/g, "&").replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&nbsp;/g, " ");
	return t.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
};

// Strip a leading episode-number prefix that some feeds carry but Pocket Casts
// drops, e.g. libsyn's "Episode 512: The Fifth Gate" vs plain "The Fifth Gate".
// Returns "" when no letters remain (title was only a number).
SyncServiceClass.prototype.stripEpisodeNo = function(nt) {
	var s = (nt || "").replace(
		/^(episode|ep|part|pt|chapter|ch|no|number)?\s*#?\s*\d+\s*[:.)\-–—]\s+/, "");
	return /[a-z]/.test(s) ? s : "";
};

// ---- auth ----------------------------------------------------------------

SyncServiceClass.prototype.login = function(email, password, callback) {
	var url = this.base() + "login";   // base ends in "/"
	Log.info("SyncService.login(%s)", email);
	Http.postJSON(url, {email: email, password: password}, {
		onSuccess: function(transport) {
			var resp;
			try { resp = JSON.parse(transport.responseText); }
			catch (e) { resp = {status: "error", msg: "bad response"}; }
			if (resp.status === "ok" && resp.token) {
				Prefs.pcSyncToken = resp.token;
				Prefs.pcSyncEmail = email;
				if (!Prefs.pcSyncURLBase) { Prefs.pcSyncURLBase = this.base(); }
				if (!Prefs.pcSyncQueue) { Prefs.pcSyncQueue = []; }
				DB.writePrefs();
				Log.info("SyncService.login OK");
				if (callback) { callback(true, null); }
			} else {
				Log.error("SyncService.login failed: %s", resp.msg);
				if (callback) { callback(false, resp.msg || "login failed"); }
			}
		}.bind(this),
		onFailure: function(transport) {
			Log.error("SyncService.login transport error: %d", transport.status);
			if (callback) { callback(false, "could not contact sync service (" + transport.status + ")"); }
		}
	});
};

// Number of local changes still waiting to reach Pocket Casts.
SyncServiceClass.prototype.pendingCount = function() {
	return (Prefs.pcSyncQueue || []).length;
};

SyncServiceClass.prototype.logout = function() {
	Prefs.pcSyncToken = null;
	Prefs.pcSyncQueue = [];
	DB.writePrefs();
	Log.info("SyncService.logout");
};

// ---- pull (service -> device) --------------------------------------------

SyncServiceClass.prototype.pull = function(callback) {
	if (!this.isEnabled()) { if (callback) { callback(false, "not logged in"); } return; }
	var url = this.base() + "pull?token=" + encodeURIComponent(Prefs.pcSyncToken);
	Log.info("SyncService.pull");
	Http.get(url, {
		onSuccess: function(transport) {
			var resp;
			try { resp = JSON.parse(transport.responseText); }
			catch (e) { if (callback) { callback(false, "bad response"); } return; }
			if (resp.status !== "ok") {
				if (resp.msg && /token/i.test(resp.msg)) { this.logout(); }
				if (callback) { callback(false, resp.msg || "pull failed"); }
				return;
			}
			var n = this.applyPull(resp.episodes || []);
			Log.info("SyncService.pull applied %d updates", n);
			if (callback) { callback(true, n); }
		}.bind(this),
		onFailure: function(transport) {
			if (transport.status === 401) { this.logout(); }
			if (callback) { callback(false, "sync service error (" + transport.status + ")"); }
		}.bind(this)
	});
};

// Apply pulled playback state to local episodes. Matches by enclosure URL,
// then title, then title with a leading episode-number prefix stripped.
SyncServiceClass.prototype.applyPull = function(episodes) {
	var byEnclosure = {};
	var byTitle = {};
	var stripped = {};   // stripped-title -> record; null once a key is ambiguous
	episodes.forEach(function(e) {
		if (e.enclosureUrl) { byEnclosure[e.enclosureUrl] = e; }
		if (e.title) {
			var nt = this.normTitle(e.title);
			byTitle[nt] = e;
			var st = this.stripEpisodeNo(nt);
			if (st && st !== nt) {
				stripped[st] = (stripped[st] === undefined || stripped[st] === e) ? e : null;
			}
		}
	}.bind(this));
	// Fold unambiguous stripped keys in as fallbacks, but never let one shadow
	// an exact title.
	for (var sk in stripped) {
		if (stripped[sk] && byTitle[sk] === undefined) { byTitle[sk] = stripped[sk]; }
	}

	// Newer-wins reconciliation: a local change still sitting in the push queue
	// hasn't been confirmed to Pocket Casts yet, so it must win over this pull.
	var pending = this.pendingKeys();

	var changed = 0, kept = 0;
	this.applyingPull = true;
	try {
		feedModel.items.forEach(function(feed) {
			if (!feed.episodes) { return; }
			feed.episodes.forEach(function(ep) {
				var nt = ep.title ? this.normTitle(ep.title) : null;
				var rec = (ep.enclosure && byEnclosure[ep.enclosure]) ||
					(nt && byTitle[nt]);
				if (!rec && nt) {
					var st = this.stripEpisodeNo(nt);
					if (st) { rec = byTitle[st]; }
				}
				if (!rec) { return; }
				if (this.isPending(ep, pending)) { kept++; return; }
				if (this.applyRecordToEpisode(ep, rec)) { changed++; }
			}.bind(this));
		}.bind(this));
	} finally {
		this.applyingPull = false;
	}
	if (kept) {
		Log.info("SyncService.applyPull kept %d unsynced local change(s)", kept);
	}
	return changed;
};

SyncServiceClass.prototype.pendingKeys = function() {
	var byEnclosure = {}, byTitle = {};
	(Prefs.pcSyncQueue || []).forEach(function(r) {
		if (r.enclosureUrl) { byEnclosure[r.enclosureUrl] = true; }
		if (r.episodeTitle) { byTitle[this.normTitle(r.episodeTitle)] = true; }
	}.bind(this));
	return {byEnclosure: byEnclosure, byTitle: byTitle};
};

SyncServiceClass.prototype.isPending = function(ep, pending) {
	return !!((ep.enclosure && pending.byEnclosure[ep.enclosure]) ||
		(ep.title && pending.byTitle[this.normTitle(ep.title)]));
};

SyncServiceClass.prototype.applyRecordToEpisode = function(ep, rec) {
	var changed = false;
	var status = rec.playingStatus;
	var pos = parseInt(rec.playedUpTo, 10) || 0;

	// Seed the episode duration from Pocket Casts when we don't already know it
	// so the in-progress (bookmark) bar can render immediately.
	var dur = parseInt(rec.duration, 10) || 0;
	if (dur > 0 && !ep.length) { ep.length = dur; changed = true; }

	if (status === this.PLAYED) {
		if (!ep.listened) { ep.setListened(false); changed = true; }
	} else {
		if (ep.listened) { ep.setUnlistened(false); changed = true; }
		// reflect in-progress position as a bookmark
		if (pos === 0) {
			if (ep.position) { ep.clearBookmark(false); changed = true; }
		} else {
			if (ep.position !== pos) { ep.bookmark(pos); changed = true; }
			var pct = ep.length ? (100 * pos / ep.length) : 0;
			if (ep.bookmarkPercent !== pct) { ep.bookmarkPercent = pct; ep.save(false); changed = true; }
			if (changed) { ep.updateUIElements(false); }
		}
	}
	return changed;
};

// ---- push (device -> service) --------------------------------------------

// Called from data/episode.js when playback state changes locally.
SyncServiceClass.prototype.onEpisodeChanged = function(ep) {
	if (!this.isEnabled() || this.applyingPull) { return; }
	if (!ep || !ep.enclosure || !ep.feedObject || !ep.feedObject.url) { return; }
	var status = this.UNPLAYED;
	if (ep.listened) { status = this.PLAYED; }
	else if (ep.position > 0) { status = this.IN_PROGRESS; }

	var rec = {
		feedUrl: ep.feedObject.url,
		enclosureUrl: ep.enclosure,
		title: ep.feedObject.title,       // podcast/feed title -> resolve podcast
		episodeTitle: ep.title,           // episode title -> resolve episode fallback
		playingStatus: status,
		playedUpTo: ep.position || 0
	};
	if (!Prefs.pcSyncQueue) { Prefs.pcSyncQueue = []; }
	// de-dupe by enclosure: last write wins
	Prefs.pcSyncQueue = Prefs.pcSyncQueue.filter(function(r) {
		return r.enclosureUrl !== rec.enclosureUrl;
	});
	Prefs.pcSyncQueue.push(rec);
	DB.writePrefs();
	Log.info("SyncService.queued status=%d pos=%d ep=[%s]",
		rec.playingStatus, rec.playedUpTo, rec.episodeTitle);
};

SyncServiceClass.prototype.flush = function(callback) {
	if (!this.isEnabled()) { if (callback) { callback(false, "not logged in"); } return; }
	var queue = Prefs.pcSyncQueue || [];
	if (queue.length === 0) { if (callback) { callback(true, 0); } return; }

	var url = this.base() + "push?token=" + encodeURIComponent(Prefs.pcSyncToken);
	Log.info("SyncService.flush %d records", queue.length);
	Http.postJSON(url, {episodes: queue}, {
		onSuccess: function(transport) {
			var resp;
			try { resp = JSON.parse(transport.responseText); }
			catch (e) { if (callback) { callback(false, "bad response"); } return; }
			if (resp.status !== "ok") { if (callback) { callback(false, resp.msg); } return; }
			// Drop items that succeeded; keep failures for retry.
			var failed = {};
			(resp.results || []).forEach(function(r) {
				if (!r.ok) {
					failed[r.enclosureUrl] = true;
					Log.warn("SyncService.flush push FAILED [%s]: %s", r.enclosureUrl, r.error);
				}
			});
			Prefs.pcSyncQueue = queue.filter(function(r) { return failed[r.enclosureUrl]; });
			DB.writePrefs();
			Log.info("SyncService.flush done, %d remaining", Prefs.pcSyncQueue.length);
			if (callback) { callback(true, queue.length - Prefs.pcSyncQueue.length); }
		},
		onFailure: function(transport) {
			if (transport.status === 401) { this.logout(); }
			if (callback) { callback(false, "sync service error (" + transport.status + ")"); }
		}.bind(this)
	});
};

// Queue this episode's current state and immediately flush (push only).
SyncServiceClass.prototype.pushEpisode = function(ep, callback) {
	if (!this.isEnabled()) { if (callback) { callback(false, "not logged in"); } return; }
	this.onEpisodeChanged(ep);
	this.flush(callback);
};

// Full two-way sync: push local changes, then pull remote state.
SyncServiceClass.prototype.syncNow = function(callback) {
	if (!this.isEnabled()) { if (callback) { callback(false, "not logged in"); } return; }
	if (this.busy) { if (callback) { callback(false, "sync already in progress"); } return; }
	this.busy = true;
	this.flush(function(ok, info) {
		this.pull(function(pok, pinfo) {
			this.busy = false;
			this.lastSyncAt = (new Date()).getTime();
			if (callback) { callback(pok, pinfo); }
		}.bind(this));
	}.bind(this));
};

// Automatic sync for UI triggers; throttled. Pass force=true right after a
// feed is added so the new podcast's playback state comes down at once.
SyncServiceClass.prototype.AUTO_SYNC_MIN_INTERVAL = 90000;   // ms between auto syncs
SyncServiceClass.prototype.autoSync = function(force, callback) {
	if (!this.isEnabled()) { if (callback) { callback(false, "not logged in"); } return; }
	if (this.busy) { if (callback) { callback(false, "busy"); } return; }
	if (!force && this.lastSyncAt &&
		((new Date()).getTime() - this.lastSyncAt) < this.AUTO_SYNC_MIN_INTERVAL) {
		if (callback) { callback(false, "throttled"); }
		return;
	}
	this.syncNow(callback);
};

var SyncService = new SyncServiceClass();
