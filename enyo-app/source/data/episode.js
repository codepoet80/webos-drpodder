// Episode model, ported from app/models/episode.js (Mojo). Behavior-preserving:
// same fields, same download state machine, same on-disk filename scheme.

function Episode(init) {
	if (init !== undefined) {
		this.id = init.id;
		this.displayOrder = init.displayOrder;
		this.feedId = init.feedId;
		this.title = init.title;
		this.link = init.link;
		this.description = init.description;
		this.enclosure = init.enclosure;
		this.pubDate = init.pubDate;
		this.pubDateTime = init.pubDateTime;
		this.guid = init.guid;
		this.file = init.file;
		this.downloadTicket = init.downloadTicket;
		this.downloaded = init.downloaded;
		this.listened = init.listened;
		this.length = init.length;
		this.position = init.position;
		this.type = init.type;
	} else {
		this.title = null;
		this.link = null;
		this.description = null;
		this.enclosure = null;
		this.pubDate = null;
		this.guid = null;
		this.file = null;
		this.downloadTicket = null;
		this.downloaded = false;
		this.listened = false;
		this.length = 0;
		this.position = 0;
		this.type = null;
	}
	this.downloading = false;
}

Episode.prototype.findLinks = /(\b(https?|ftp|file):\/\/[\-A-Z0-9+&@#\/%?=~_|!:,.;]*[\-A-Z0-9+&@#\/%?=~_|])/ig;
Episode.prototype.getExtension = /\.(....?)$/g;

Episode.prototype._inferTypeFromExtension = function(url) {
	var inferredType;
	try {
		this.getExtension.lastIndex = 0;
		var matches = this.getExtension.exec(url);
		if (matches && matches.length > 1) {
			switch (matches[1].toLowerCase()) {
				case "mp3": inferredType = "audio/mpeg"; break;
				case "m4a": inferredType = "audio/mp4"; break;
				case "avi": inferredType = "video/x-msvideo"; break;
				case "asf": inferredType = "video/x-ms-asf"; break;
				case "mov": inferredType = "video/quicktime"; break;
				case "mpg": inferredType = "video/mpeg"; break;
				case "mp4": inferredType = "video/mp4"; break;
				case "m4v": inferredType = "video/m4v"; break;
				case "wmv": inferredType = "video/wmv"; break;
				case "flv": inferredType = "application/x-shockwave-flash"; break;
			}
		}
	} catch (e) {
		Log.error("error with regex: (%j)", e);
	}
	if (inferredType && this.type != inferredType) {
		Log.warn("type for %s was %s, changed to %s", this.title, this.type, inferredType);
		this.type = inferredType;
	}
};

Episode.prototype.loadFromXML = function(xmlObject) {
	this.title = Util.xmlTagValue(xmlObject, "title", "NO TITLE FOUND");
	this.link = Util.xmlTagValue(xmlObject, "link");
	this.description = Util.xmlTagValue(xmlObject, "encoded") || Util.xmlTagValue(xmlObject, "description") || "";
	var itunesSummary = Util.xmlTagValue(xmlObject, "summary");
	if (itunesSummary && itunesSummary.length > this.description.length) {
		this.description = itunesSummary;
	}
	this.enclosure = Util.xmlTagAttributeValue(xmlObject, "enclosure", "url") ||
	                 Util.xmlTagAttributeValue(xmlObject, "content", "url");
	this.pubDate = Util.xmlTagValue(xmlObject, "pubDate");
	if (this.pubDate) {
		this.pubDate = new Date(this.pubDate);
	} else {
		this.pubDate = Feed.newDate;
	}
	if (this.pubDate) { this.pubDateTime = this.pubDate.getTime(); }
	this.guid = Util.xmlTagValue(xmlObject, "guid");
	if (this.guid === undefined) {
		this.guid = this.link + this.title + this.getDateString();
	}

	// Parse itunes:duration so the in-progress (bookmark) bar can render before
	// the media element has ever been loaded. The tag is either whole seconds
	// ("1934") or a clock string ("MM:SS" or "HH:MM:SS"). Only fill length when
	// we don't already have one -- a measured playback duration is more precise.
	if (!this.length) {
		var durStr = Util.xmlTagValue(xmlObject, "duration");
		if (durStr) {
			durStr = ("" + durStr).replace(/^\s+|\s+$/g, "");
			var durSecs = 0;
			if (durStr.indexOf(":") >= 0) {
				var durParts = durStr.split(":");
				for (var di = 0; di < durParts.length; di++) {
					durSecs = durSecs * 60 + (parseInt(durParts[di], 10) || 0);
				}
			} else {
				durSecs = parseInt(durStr, 10) || 0;
			}
			if (durSecs > 0) { this.length = durSecs; }
		}
	}

	this.type = Util.xmlTagAttributeValue(xmlObject, "enclosure", "type");
	this._inferTypeFromExtension(this.enclosure);
};

Episode.prototype.makeFromAudioFile = function(audioFileObject) {
	this.title = audioFileObject.title || "(no title)";
	this.link = audioFileObject.path;
	this.description = audioFileObject.searchKey + "<br><br>" + audioFileObject.path;
	this.enclosure = audioFileObject.path;
	this.pubDate = audioFileObject.modifiedTime;
	if (this.pubDate) {
		this.pubDate = new Date(this.pubDate * 1000);
	} else {
		this.pubDate = Feed.newDate;
	}
	if (this.pubDate) { this.pubDateTime = this.pubDate.getTime(); }

	this.guid = audioFileObject._id;
	if (this.guid === undefined) {
		this.guid = this.link + this.title + this.getDateString();
	}

	this._inferTypeFromExtension(this.link);
};

Episode.prototype.updateUIElements = function(ignore) {
	if (this.downloading) {
		this.indicatorColor = this.listened ? "gray" : "";
		this.statusIcon = "Knob Cancel.png";
	} else {
		if (this.listened) {
			this.indicatorColor = "gray";
			this.statusIcon = this.downloaded ? "Knob Remove Red.png" : "Knob Grey.png";
		} else {
			this.indicatorColor = "";
			this.statusIcon = this.isLocalPlayable() ? "Knob Play.png" : "Knob Download.png";
		}
		if (!this.enclosure && !this.downloaded) {
			this.statusIcon = "Knob Help.png";
		}
	}
	if (!ignore) {
		Bus.send({type: "episodeUpdated", episode: this});
	}
};

Episode.prototype.save = function(ignore, functionWhenFinished) {
	if (!ignore) { DB.saveEpisode(this, undefined, functionWhenFinished); }
};

Episode.prototype.setListened = function(ignore) {
	if (!this.listened) {
		this.listened = true;
		this.updateUIElements(ignore);
		this.save(ignore);
		this.feedObject.episodeListened(ignore);
		this.syncChanged();
	}
};

Episode.prototype.setUnlistened = function(ignore) {
	if (this.listened) {
		this.listened = false;
		this.updateUIElements(ignore);
		this.save(ignore);
		this.feedObject.episodeUnlistened(ignore);
		this.syncChanged();
	}
};

// Notify the optional Pocket Casts sync service that playback state changed.
// No-op unless the user has logged in (see data/syncservice.js).
Episode.prototype.syncChanged = function() {
	if (typeof SyncService !== "undefined") {
		try { SyncService.onEpisodeChanged(this); }
		catch (e) { Log.error("syncChanged error: %j", e); }
	}
};

Episode.prototype.setDownloaded = function(ignore) {
	if (!this.downloaded) {
		this.downloaded = true;
		this.updateUIElements(ignore);
		this.save(ignore);
		this.feedObject.episodeDownloaded(ignore);
	}
};

Episode.prototype.bookmark = function(pos, functionWhenFinished) {
	var newBookmark = (this.position === 0);

	this.position = pos;
	if (this.length) {
		this.bookmarkPercent = 100 * this.position / this.length;
	} else {
		this.bookmarkPercent = 0;
	}
	this.save(false, functionWhenFinished);

	if (newBookmark) {
		this.feedObject.episodeBookmarked();
	}
	this.syncChanged();
};

Episode.prototype.clearBookmark = function(ignore) {
	if (this.position) {
		this.position = 0;
		this.bookmarkPercent = 0;
		this.feedObject.episodeBookmarkCleared();
		this.updateUIElements(ignore);
		this.save(ignore);
		this.syncChanged();
	}
};

Episode.prototype.download = function(silent) {
	if (this.feedObject.isLocalMedia) {
		return;
	}

	if (!silent) {
		Notify.banner($L("Downloading") + ": " + this.title);
		Notify.dashboard(Notify.DOWNLOADING, $L("Downloading"), this.title);
	}
	this.deleteFile();
	var url = this.getEnclosure();
	if (url) {
		Log.warn("Downloading %s as %s", url, this.getDownloadFilename());
		this.downloadRequest = DownloadService.allow1x(this.doTheDownload.bind(this, url));
	}
};

Episode.prototype.doTheDownload = function(url) {
	Log.info("dothedownload: %s", url);
	this.downloadRequest = DownloadService.download(url,
		this.feedObject.getDownloadPath(),
		this.getDownloadFilename(),
		this.downloadingCallback.bind(this));
};

Episode.prototype.getEnclosure = function() {
	var url = this.enclosure;
	if (url) {
		if (this.feedObject.username) {
			url = url.replace(/http(s?):\/\//, "http$1://" +
				encodeURIComponent(this.feedObject.username) + ":" +
				encodeURIComponent(this.feedObject.password) + "@");
		}
	}
	return url;
};

Episode.prototype.resumeDownload = function() {
	if (this.downloadTicket) {
		Log.warn("Resuming downloadTicket(%s) for %s", this.downloadTicket, this.title);
		if (this.downloadRequest) { this.downloadRequest.cancel(); }
		this.downloadRequest = DownloadService.resumeDownload(this.downloadTicket, this.downloadingCallback.bind(this));
	}
};

Episode.prototype.getDateString = function() {
	var date = this.pubDate;
	if (date === undefined || date === null || isNaN(date)) {
		date = new Date();
	}
	var y = date.getFullYear();
	var m = (date.getMonth() + 1);
	var d = date.getDate();
	if (m < 10) { m = "0" + m; }
	if (d < 10) { d = "0" + d; }
	return "" + y + "" + m + "" + d;
};

Episode.prototype.getDownloadFilename = function() {
	var ext = "mp3";
	switch (this.type) {
		case "audio/mpeg": ext = "mp3"; break;
		case "audio/x-m4a": ext = "m4a"; break;
		case "audio/mp4": ext = "m4a"; break;
		case "video/x-msvideo": ext = "avi"; break;
		case "video/x-ms-asf": ext = "asf"; break;
		case "video/quicktime": ext = "mov"; break;
		case "video/mpeg": ext = "mpg"; break;
		case "video/mp4": ext = "mp4"; break;
		case "video/mpeg4": ext = "mp4"; break;
		case "video/x-mp4": ext = "mp4"; break;
		case "video/x-m4v": ext = "m4v"; break;
		case "video/m4v": ext = "m4v"; break;
		case "video/flv": ext = "flv"; break;
		case "video/wmv": ext = "wmv"; break;
		case "application/x-shockwave-flash": ext = "flv"; break;
		default:
			Log.error("Unknown enclosure type[%s] for episode[%s]", this.type, this.title);
	}

	return Util.escapeSpecial(this.title) + "-" + this.getDateString() + "." + ext;
};

Episode.prototype.downloadingCallback = function(event) {
	// Completion status codes: -1 general error, -2 connect timeout, -3 corrupt
	// file, -4 filesystem error, -5 HTTP error, 11 interrupted, 12 cancelled,
	// 200 success, or other HTTP codes.

	if (event.returnValue === false &&
		event.errorCode === -1 &&
		event.serviceName === "com.palm.downloadmanager") {
		Log.error("Error contacting downloadmanager");
		Notify.showError($L({value: "Error Downloading Episode", key: "errorDownloadingEpisode"}),
			$L({value: "There was an error connecting to the download manager service.  Please ensure you are running webOS 1.2 or later", key: "errorDownloadManagerService"}));
	} else if (this.downloading && event.completed &&
		(event.completionStatusCode === 302 || event.completionStatusCode === 301)) {
		Log.info("Redirecting... %s", event.target);
		this.downloading = false;
		this.downloadingPercent = 0;
		this.downloadActivity();

		this.feedObject.downloadFinished();

		// The "downloaded file" is an HTML redirect page: fish the real link
		// out of the body and retry with it.
		Http.get(event.target, {
			onFailure: function() {
				Log.error("Couldn't find %s... strange", event.target);
			},
			onComplete: function(transport) {
				var redirect;
				try {
					this.findLinks.lastIndex = 0;
					var matches = this.findLinks.exec(transport.responseText);
					if (matches) {
						redirect = matches[0];
					}
				} catch (e) {
					Log.error("error with regex: (%j)", e);
				}
				DownloadService.deleteFile(this.downloadTicket, function() {});
				this.downloadTicket = null;
				if (redirect !== undefined) {
					Log.warn("Attempting to download redirected link: [%s]", redirect);
					this.doTheDownload(redirect);
				} else {
					Log.error("No download link found! [%s]", transport.responseText);
					this.updateUIElements();
					this.save();
				}
			}.bind(this)
		});
	} else if (this.downloading && (event.state === "completed" || event.completed === true)) {
		Log.info("Download complete, completionStatusCode=%d - %s", event.completionStatusCode, this.title);
		this.downloading = false;
		this.downloadingPercent = 0;
		this.downloadActivity();

		if (event.completionStatusCode === 200) {
			this.file = event.target;
			this.setDownloaded(true);
			this.setUnlistened(true);
			Notify.dashboard(Notify.DOWNLOADED, $L("Downloaded"), this.title);
		} else if (event.completionStatusCode === -5) {  // http error
			this.downloadTicket = 0;
			Log.error("CompletionStatusCode=%d, file=%s, errorCode=%s", event.completionStatusCode, event.destPath + event.destFile, event.errorCode);
			Notify.showError($L({value: "Download Failed", key: "downloadFailed"}),
				$L.interpolate($L({value: "Failure downloading '#{title}'. HTTP-Status #{stat}", key: "downloadFailedDetail"}),
					{title: this.title, stat: event.httpStatus}));
		} else {
			this.downloadTicket = 0;
			Log.error("CompletionStatusCode=%d, file=%s, errorCode=%s", event.completionStatusCode, event.destPath + event.destFile, event.errorCode);
		}

		this.updateUIElements();
		this.feedObject.downloadFinished();
		this.save();
		Notify.removeMessage(Notify.DOWNLOADING, $L("Downloading"), this.title);

	} else if (event.returnValue && event.ticket) {
		this.downloadCanceled = false;
		this.downloadTicket = event.ticket;
		this.downloadingPercent = 0;
		if (!this.downloading) {
			Log.info("Download started (1)");
			this.downloading = true;
			this.updateUIElements();
			this.save();
			this.feedObject.downloadingEpisode();
			this.downloadActivity();
		} else {
			Log.info("Download started (x)");
		}
	} else if (this.downloading && event.completed === false) {
		Log.info("Downloading & not completed");
		if (event.interrupted) {
			this.resumeDownload();
		} else {
			this.downloading = false;
			this.downloadTicket = null;
			this.downloadingPercent = 0;
			this.downloadActivity();
			this.updateUIElements();
			this.save();
			Notify.removeMessage(Notify.DOWNLOADING, $L("Downloading"), this.title);
			// if the user didn't do this, let them know what happened
			this.feedObject.downloadFinished();
			if (!event.aborted) {
				if (event.completionStatusCode === 401) {
					Log.error("Authentication error during download. %j", event);
					Notify.showError($L({value: "Authentication Error", key: "authenticationError"}),
						$L({value: "The username and/or password for this feed is incorrect. Please correct and try your download again.", key: "authenticationErrorDetail"}));
				} else {
					Log.error("Download error=%j", event);
					Notify.showError($L({value: "Download aborted", key: "downloadAborted"}),
						$L({value: "There was an error downloading url:", key: "downloadAbortedDetail"}) + this.enclosure);
				}
			}
		}
	} else if (event.returnValue === false) {
		Log.info("Download failed (returnValue false)");
		this.downloadTicket = null;
		this.downloading = false;
		this.downloadingPercent = 0;
		this.downloadActivity();
		this.updateUIElements();
		this.save();
		Notify.removeMessage(Notify.DOWNLOADING, $L("Downloading"), this.title);
		this.feedObject.downloadFinished();
	} else if (this.downloading) {
		var per = 0;
		// if amountTotal is < 2048 or so, we'll assume it's a redirect
		if (event.amountTotal > 0 && event.amountReceived > 0 && event.amountTotal > 2048) {
			per = Math.floor(1000 * event.amountReceived / event.amountTotal) / 10;
		}
		if (this.downloadingPercent !== per) {
			// start downloading activity when the download actually starts rolling
			if (this.downloadingPercent === 0) {
				this.downloadActivity();
			}
			this.downloadingPercent = per;
			Bus.send({type: "downloadProgress", episode: this});
		}
	} else if (event.aborted || this.downloadCanceled) {
		this.downloadCanceled = false;
		Log.warn("Got the cancel event, but it has already been handled");
		Notify.removeMessage(Notify.DOWNLOADING, $L("Downloading"), this.title);
	} else {
		Log.error("Unknown error message while downloading %s (%j)", this.title, event);
		this.downloadTicket = null;
		this.downloadingPercent = 0;
		this.updateUIElements();
		this.save();
	}
};

Episode.prototype.downloadActivity = function() {
	if (this.downloading) {
		PowerService.activityStart(this.id);
	} else {
		PowerService.activityEnd(this.id);
	}
};

Episode.prototype.deleteFile = function(ignore) {
	if (this.downloaded) {
		DownloadService.deleteFile(this.downloadTicket, function() {});
		this.downloaded = false;
		this.file = null;
		this.downloadTicket = null;
		this.updateUIElements(ignore);
		this.save(ignore);
		this.feedObject.episodeDeleted();
	}
};

Episode.prototype.remove = function(ignore) {
	Log.info("removing episode %s ...", this.title);
	this.downloaded = false;
	this.file = null;
	this.downloadTicket = null;
	this.updateUIElements(ignore);
	DB.removeEpisode(this);
	var self = this;
	this.feedObject.episodes = this.feedObject.episodes.filter(function(e) {
		return e.id != self.id;
	});
	this.feedObject.episodeDeleted();
};

Episode.prototype.cancelDownload = function(ignore) {
	if (this.downloading) {
		DownloadService.cancelDownload(this.downloadTicket, function() {});
		this.downloadTicket = null;
		this.downloading = false;
		this.downloadingPercent = 0;
		this.downloadActivity();
		this.updateUIElements(ignore);
		this.save(ignore);
		this.downloadCanceled = true;
		this.feedObject.downloadFinished();
		Log.warn("Canceling download");
	}
};

Episode.prototype.isLocalPlayable = function() {
	return !this.downloading &
		(this.downloaded | this.feedObject.isLocalMedia);
};

Episode.prototype.isDownloadable = function() {
	return !this.downloaded &
		!this.downloading &
		!this.feedObject.isLocalMedia;
};

Episode.prototype.isDeletable = function() {
	return this.downloaded &
		!this.downloading &
		!this.feedObject.isLocalMedia;
};
