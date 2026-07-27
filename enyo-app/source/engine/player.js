// PlayerEngine: owns the single <audio> element for the whole app. Lives in
// the hidden engine window, so playback continues no matter which windows are
// open. Ported from app/models/player.js + the playback logic of
// episodeDetails-assistant.js (Mojo).
//
// UI windows (card player view, dashboard) are remote controls: they call
// methods here and listen on the Bus for: playEvent, pauseEvent, endEvent,
// playerStatus {message}, playerLoaded {episode}, sleepTimer {remaining}.

function PlayerEngine() {
	this.audio = null;
	this.episode = null;
	this.playlist = [];
	this.autoPlay = false;
	this.resume = false;
	this.statusMessage = null;
	this.sleepRest = 0;
	this._sleepTimerId = null;
	this._mediaKeyHandles = null;
	this._boundAudioHandler = this.handleAudioEvent.bind(this);
	this._audioEvents = ["durationchange", "canplay", "canplaythrough", "seeked",
		"waiting", "play", "pause", "ended", "error"];
}

// ---- element -------------------------------------------------------------

PlayerEngine.prototype.init = function() {
	if (this.audio) { return; }
	this.audio = document.createElement("audio");
	// route through the media channel (music volume, keeps playing in background)
	this.audio.setAttribute("x-palm-media-audio-class", "media");
	this.audio.autoplay = false;
	document.body.appendChild(this.audio);
	for (var i = 0; i < this._audioEvents.length; i++) {
		this.audio.addEventListener(this._audioEvents[i], this._boundAudioHandler, false);
	}
};

// ---- loading & queue -----------------------------------------------------

// options: {autoPlay, resume, playlist}
PlayerEngine.prototype.playEpisode = function(episode, options) {
	options = options || {};
	this.init();

	// leaving a previous episode: persist its position first
	if (this.episode && this.episode !== episode) {
		this.bookmark();
	}

	this.episode = episode;
	this.playlist = options.playlist || [];
	this.autoPlay = (options.autoPlay !== false);
	this.resume = !!options.resume && episode.position > 0;
	this.finished = false;

	if (this.audio.pause) { this.audio.pause(); }

	if (episode.file) {
		Log.info("Setting [%s] file src to:[%s]", episode.type, episode.file);
		this.setStatus(null);
		this.audio.src = episode.file;
	} else {
		var url = episode.getEnclosure();
		Log.info("Setting [%s] stream src to:[%s]", episode.type, url);
		this.setStatus($L("Connecting"));
		this.audio.src = url;
	}

	this.audio.load();
	this.audio.autoplay = this.autoPlay;

	this.registerMediaKeys();
	Bus.send({type: "playerLoaded", episode: episode});
	if (this.autoPlay) {
		Bus.send({type: "playEvent", episode: episode});
	}
};

// Stop playback and release the episode (does not clear the sleep timer).
PlayerEngine.prototype.unload = function() {
	if (!this.audio) { return; }
	this.bookmark();
	try { this.audio.pause(); } catch (e) {}
	this.audio.removeAttribute("src");
	try { this.audio.load(); } catch (e2) {}
	this.episode = null;
	this.playlist = [];
	this.unregisterMediaKeys();
	Bus.send({type: "endEvent"});
};

// ---- transport -----------------------------------------------------------

PlayerEngine.prototype.play = function() {
	if (!this.audio || !this.episode) { return; }
	this.audio.play();
	this.syncPlayback();
};

PlayerEngine.prototype.pause = function() {
	if (!this.audio) { return; }
	this.audio.pause();
	// persist position even when no UI window is open
	this.bookmark();
	this.syncPlayback();
};

PlayerEngine.prototype.togglePlay = function() {
	if (!this.audio) { return; }
	if (this.audio.paused) { this.play(); } else { this.pause(); }
};

PlayerEngine.prototype.skip = function(secs) {
	if (!this.audio) { return; }
	var wasPlaying = !this.audio.paused;
	try { this.audio.currentTime += secs; } catch (e) {}
	if (wasPlaying) { this.audio.play(); }
};

PlayerEngine.prototype.seekTo = function(seconds) {
	if (!this.audio) { return; }
	try { this.audio.currentTime = seconds; } catch (e) {}
};

// ---- state queries (same shape as the Mojo Player) -----------------------

PlayerEngine.prototype.getProgress = function() {
	var progress = {current: 0, remain: 0, duration: 0, currentPer: 0, progressStart: 0, progressEnd: 1};
	var a = this.audio;
	if (a && !isNaN(a.currentTime) &&
		isFinite(a.duration) && !isNaN(a.duration) && a.duration !== 0) {
		progress.current = a.currentTime;
		progress.duration = a.duration;
		progress.remain = progress.duration - progress.current;
		progress.currentPer = progress.current / progress.duration;
		if (this.episode && !this.episode.downloaded) {
			var buffered = a.buffered;
			if (buffered !== undefined && buffered !== null && buffered.length) {
				progress.progressStart = a.currentTime / a.duration;
				progress.progressEnd = buffered.end(0) / a.duration;
			}
		}
	}
	return progress;
};

PlayerEngine.prototype.getStatus = function() {
	return {
		playing: !!(this.audio && !this.audio.paused),
		statusMessage: this.statusMessage,
		episode: this.episode
	};
};

// ---- bookkeeping ---------------------------------------------------------

// Only saves once playback is meaningfully underway (matches Mojo's >15s rule).
PlayerEngine.prototype.bookmark = function(functionWhenFinished) {
	if (!this.audio || !this.episode) { return; }
	var cur = this.audio.currentTime;
	if (cur !== undefined && cur !== null && cur > 15) {
		if (isFinite(this.audio.duration) && !isNaN(this.audio.duration)) {
			this.episode.length = this.audio.duration;
		}
		this.episode.bookmark(Math.floor(cur), functionWhenFinished);
	}
};

PlayerEngine.prototype.syncPlayback = function() {
	if (typeof SyncService !== "undefined" && SyncService.isEnabled() && this.episode) {
		try { SyncService.pushEpisode(this.episode); }
		catch (e) { Log.error("PlayerEngine.syncPlayback error: %j", e); }
	}
};

// Episode played to the end: mark listened, clean up, advance the queue.
PlayerEngine.prototype.episodeFinished = function() {
	var episode = this.episode;
	if (!episode) { return; }
	var feed = episode.feedObject;

	this.finished = true;
	episode.setListened();
	episode.clearBookmark();
	this.syncPlayback();   // push "played" to Pocket Casts if signed in

	if (feed.autoDelete && episode.downloaded) {
		episode.deleteFile();
	}

	if (!this.playlist || this.playlist.length === 0) {
		this.episode = null;
		this.unregisterMediaKeys();
		Bus.send({type: "endEvent", episode: episode});
	} else {
		var next = this.playlist.shift();
		this.playEpisode(next, {autoPlay: true, resume: true, playlist: this.playlist});
	}
};

// ---- audio element events ------------------------------------------------

PlayerEngine.prototype.handleAudioEvent = function(event) {
	switch (event.type) {
		case "durationchange":
			if (this.resume && this.episode) {
				Log.info("resuming playback at %d", this.episode.position);
				try {
					this.setStatus($L("Seeking"));
					this.audio.currentTime = this.episode.position + 0.001;
					this.resume = false;
				} catch (e) {
					Log.error("Error resuming: setting currentTime: '%s', will retry...", e.message);
				}
			}
			break;
		case "canplay":
			if (!this.resume && this.audio.autoplay) {
				this.setStatus($L("Buffering"));
			}
			break;
		case "canplaythrough":
			this.setStatus(null);
			break;
		case "seeked":
			if (this.audio.paused && this.episode && !this.episode.downloaded) {
				this.setStatus($L("Buffering"));
			} else {
				this.setStatus(null);
			}
			break;
		case "waiting":
			this.setStatus($L("Buffering"));
			break;
		case "play":
			this.setStatus(null);
			this.autoPlay = true;
			this.syncPlayback();
			Bus.send({type: "playEvent", episode: this.episode});
			break;
		case "pause":
			this.autoPlay = false;
			Bus.send({type: "pauseEvent", episode: this.episode});
			break;
		case "ended":
			this.episodeFinished();
			break;
		case "error":
			this.handleError(event);
			break;
	}
};

PlayerEngine.prototype.handleError = function(event) {
	try {
		var error = event.currentTarget.error;
		if (!error) { return; }
		Log.error("Error playing audio! code=%s; %s", error.code, event.currentTarget.currentSrc);
		var message = $L({value: "There was a problem playing the file.", key: "errorPlaying"});
		switch (error.code) {
			case error.MEDIA_ERR_ABORTED:
				message += "<br>" + $L({value: "The audio stream was aborted by webOS.  Most often this happens when you do not have a fast enough connection to support an audio stream.", key: "errorAborted"});
				break;
			case error.MEDIA_ERR_NETWORK:
				message += "<br>" + $L({value: "A network error has occurred.  The network cannot support an audio stream at this time.", key: "errorNetwork"});
				break;
			case error.MEDIA_ERR_DECODE:
				message += "<br>" + $L({value: "An error has occurred while attempting to play the episode.  The episode is either corrupt or an unsupported format (ex: m4p, ogg, flac).", key: "errorDecode"});
				break;
			case error.MEDIA_ERR_SRC_NOT_SUPPORTED:
				message += "<br>" + $L({value: "This episode is not suitable for streaming.", key: "errorNotSupported"});
				break;
		}
		Notify.showError($L("Error"), message + " " + event.currentTarget.currentSrc);
	} catch (f) {
		Log.error("Exception in player error handler %s", f);
	}

	this.bookmark();
	this.setStatus(null);
	this.resume = true;
	Bus.send({type: "pauseEvent", episode: this.episode});
};

PlayerEngine.prototype.setStatus = function(message) {
	this.statusMessage = message;
	Bus.send({type: "playerStatus", message: message});
};

// ---- sleep timer ---------------------------------------------------------

PlayerEngine.prototype.sleepTimerStart = function(seconds) {
	if (seconds) {
		this.sleepRest = seconds;
	}
	if (!this._sleepTimerId && this.sleepRest) {
		this._sleepTimerId = window.setInterval(this._sleepTick.bind(this), 1000);
	}
	Bus.send({type: "sleepTimer", remaining: this.sleepRest});
};

PlayerEngine.prototype.sleepTimerStop = function() {
	if (this._sleepTimerId) {
		window.clearInterval(this._sleepTimerId);
		this._sleepTimerId = null;
	}
	this.sleepRest = 0;
	Bus.send({type: "sleepTimer", remaining: 0});
};

PlayerEngine.prototype._sleepTick = function() {
	if (this.sleepRest > 0) {
		// only counts down while actually playing (matches Mojo behavior)
		if (this.audio && !this.audio.paused) {
			this.sleepRest--;
		}
		Bus.send({type: "sleepTimer", remaining: this.sleepRest});
	} else {
		this.sleepTimerStop();
		this.pause();
		Notify.showError($L("Sleep Timer"), $L("Replay paused, because the Sleep Timer has expired"));
	}
};

// ---- hardware media / headset keys ---------------------------------------
// Unlike the Mojo app (which only listened while the player scene was open),
// keys are live whenever an episode is loaded -- from any card or none.

PlayerEngine.prototype.registerMediaKeys = function() {
	if (this._mediaKeyHandles) { return; }
	this._mediaKeyHandles = MediaEventsService.registerForMediaEvents(this.mediaKeyPress.bind(this));
};

PlayerEngine.prototype.unregisterMediaKeys = function() {
	if (this._mediaKeyHandles) {
		this._mediaKeyHandles.cancel();
		this._mediaKeyHandles = null;
	}
};

PlayerEngine.prototype.mediaKeyPress = function(event) {
	if (!event || event.state !== 'down') { return; }
	Log.info("received mediaKeyPress: %s", event.key);
	switch (event.key) {
		case "togglePausePlay":
		case "headset_button":
			this.togglePlay();
			break;
		case "stop":
		case "pause":
			this.pause();
			break;
		case "play":
			this.play();
			break;
		case "next":
			this.skip(20);
			break;
		case "prev":
			this.skip(-20);
			break;
		default:
			break;
	}
};
