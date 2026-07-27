// Feed model + FeedModel singleton, ported from app/models/feed.js (Mojo).
//
// Two deliberate changes from the original:
//  1. RSS item parsing is chunked (PARSE_CHUNK items per timeout tick) so a
//     full-length feed (hundreds/thousands of items, no tiny.php truncation)
//     can't freeze the UI thread during an update. updateCheck() is therefore
//     asynchronous and takes a completion callback.
//  2. Mojo plumbing (notification chain, stage names, Prototype Ajax) replaced
//     by Bus / Notify / Http. The on-disk formats -- drPodder:// and media://
//     pseudo-URLs, maxEpisodes-as-sort-mode -- are unchanged: they are the
//     persistence format shared with the Mojo app's database.

var UPDATECHECK_INVALID = -1;
var UPDATECHECK_NOUPDATES = 0;
var UPDATECHECK_UPDATES = 1;

function FeedModel(init) {
}

var feedModel = new FeedModel();

function Feed(init) {
	if (init) {
		this.id = init.id;
		this.displayOrder = init.displayOrder;
		this.url = init.url;
		this.title = init.title;
		this.albumArt = init.albumArt;
		if (this.albumArt && this.albumArt.substring(0, 15) === "/media/internal") {
			this.albumArt = this.albumArt.substring(15);
		}
		this.maxDisplay = init.maxDisplay;
		this.autoDownload = init.autoDownload;
		this.autoDelete = init.autoDelete;
		this.maxDownloads = init.maxDownloads;
		this.episodes = init.episodes;
		this.guid = init.guid;
		this.interval = init.interval;
		this.lastModified = init.lastModified;
		this.details = init.details;
		this.replacements = init.replacements;
		this.downloading = init.downloading;
		this.downloadCount = init.downloadCount;
		this.viewFilter = init.viewFilter;
		this.username = init.username;
		this.password = init.password;
		this.hideFromOS = init.hideFromOS;
		this.maxEpisodes = init.maxEpisodes;

		this.numNew = init.numNew;
		this.numDownloaded = init.numDownloaded;
		this.numStarted = init.numStarted;
		this.isLocalMedia = this.url && (this.url.indexOf("media://") === 0);
		this.playlist = this.url && (this.url.indexOf("drPodder://") === 0);

		if (this.playlist) {
			var feedIds = this.url.substring(11);
			if (feedIds.length === 0) {
				this.feedIds = [];
			} else {
				this.feedIds = feedIds.split(",");
			}
			feedModel.items.forEach(function(f) {
				if (this.feedIds.length === 0 ||
					this.feedIds.some(function(id) { return f.id == id; })) {
					f.playlists.push(this);
					f.episodes.forEach(function(e) {
						this.insertEpisodeTop(e);
					}.bind(this));
				}
			}.bind(this));
		}

	} else {
		this.url = null;
		this.title = null;
		this.albumArt = null;
		this.maxDisplay = 20;
		this.autoDownload = false;
		this.autoDelete = true;
		this.maxDownloads = 1;
		this.episodes = [];
		this.guid = [];
		this.interval = 60000;
		this.lastModified = null;
		this.details = null;
		this.replacements = "";
		this.downloading = false;
		this.downloadCount = 0;
		this.viewFilter = "New";
		this.username = null;
		this.password = null;
		this.hideFromOS = 1;
		this.maxEpisodes = 0;

		this.numNew = 0;
		this.numDownloaded = 0;
		this.numStarted = 0;
		this.feedIds = [];
	}

	this.playlists = [];

	if (!this.playlist) {
		feedModel.items.forEach(function(f) {
			if (f.playlist && (f.feedIds.length === 0 || f.feedIds.some(function(id) { return this.id == id; }.bind(this)))) {
				this.playlists.push(f);
			}
		}.bind(this));
	}

	// media:// filter grammar: media://title&&path | title||path | title
	this.pathFilterExp = "";
	this.titleFilterExp = "";
	this.filterMode = "and";
	if (this.isLocalMedia) {
		var sTmp = this.url.substr(8);
		if (sTmp.indexOf("&&") >= 0) {
			this.filterMode = "and";
			sTmp = sTmp.split("&&");
			this.titleFilterExp = sTmp[0];
			this.pathFilterExp = sTmp[1];
		} else {
			this.filterMode = "or";
			if (sTmp.indexOf("||") >= 0) {
				sTmp = sTmp.split("||");
				this.titleFilterExp = sTmp[0];
				this.pathFilterExp = sTmp[1];
			} else {
				this.filterMode = "title";
				this.titleFilterExp = sTmp;
				this.pathFilterExp = "";
			}
			if (this.titleFilterExp.length === 0) { this.filterMode = 'path'; }
			if (this.pathFilterExp.length === 0) { this.filterMode = 'title'; }
		}
		if (this.titleFilterExp.length === 0 && this.pathFilterExp.length === 0) { this.filterMode = 'none'; }
	}
}

// Items parsed per timeout tick during a feed update.
Feed.PARSE_CHUNK = 50;

Feed.prototype.updateAndDownload = function() {
	this.update(this.download.bind(this));
};

Feed.prototype.update = function(callback, url, reveal) {
	this.updating = true;
	this.updated(reveal);
	if (!callback) { callback = function() {}; }
	if (this.playlist) {
		Log.info("updating playlist %s", this.url);
		this.updateFeedIds(0, function() {
			this.updating = false;
			this.updated();
			callback();
		}.bind(this));
	} else if (this.isLocalMedia) {
		Log.info("updating local media %s", this.url);
		this.updateMedia(function() {
			this.updating = false;
			this.updated();
			callback();
		}.bind(this));
	} else {
		Log.info("updating rss feed %s", this.url);
		if (!url) {
			var feedTitle = (this.title) ? this.title : "Unknown feed title";
			Notify.dashboard(Notify.DASHBOARD, $L({value: "Updating Feed", key: "updatingFeed"}), feedTitle, true);
			Log.info("Update: %s (%s)", feedTitle, this.url);
			url = this.url;
		}

		if (this.username) {
			url = url.replace(/http(s?):\/\//, "http$1://" +
				encodeURIComponent(this.username) + ":" +
				encodeURIComponent(this.password) + "@");
		}

		Http.get(url, {
			onFailure: this.checkFailure.bind(this, callback),
			onSuccess: this.checkSuccess.bind(this, callback)
		});
	}
};

Feed.prototype.updateFeedIds = function(feedIndex, callback) {
	if (!feedIndex) { feedIndex = 0; }
	var feedIds = this.feedIds;
	if (feedIds.length === 0) {
		feedModel.items.forEach(function(f) {
			if (!f.playlist) {
				feedIds.push(f.id);
			}
		});
	}

	if (feedIndex < this.feedIds.length) {
		var feed = feedModel.getFeedById(this.feedIds[feedIndex]);

		feed.update(function() {
			feed.updated();
			feed.updatedEpisodes();
			this.updateFeedIds(feedIndex + 1, callback);
		}.bind(this));
	} else {
		this.updating = false;
		callback();
	}
};

Feed.prototype.updateMedia = function(callback) {
	var self = this;
	Log.info('calling media indexer ...');
	Luna.request('palm://com.palm.db/', {
		method: 'find',
		parameters: {
			query: {
				from: "com.palm.media.audio.file:1",
				limit: 500
			}
		},
		onSuccess: function(e) {
			Log.info('We have media permission.');
			self.media2episode(e.results, callback);
		},
		onFailure: function(e) {
			Log.info("find failure! Err = %j; requesting permission", e);
			self.requestPermission(function() {
				self.updateMedia(callback);
			}, function() {
				callback();
			});
		}
	});
};

Feed.prototype.requestPermission = function(cbPermission, cbFail) {
	Log.info('requesting media permission...');
	var didRequest = true;
	var self = this;
	Luna.request('palm://com.palm.mediapermissions/', {
		method: 'request',
		parameters: {
			rights: {
				read: ["com.palm.media.audio.file:1"]
			}
		},
		onFailure: function(response) {
			Log.info("on fail=%j", response);
			self.mediaPermissionError(response);
			if (didRequest) { didRequest = false; cbFail(); }
		},
		onComplete: function(response) {
			Log.info('completed requestPermission; %j', response);
			// this callback can fire more than once
			if (didRequest) {
				didRequest = false;
				if (response.returnValue && response.isAllowed) {
					Log.info('Got media permissions');
					cbPermission();
				} else {
					Log.error('Failed to get permissions');
					self.mediaPermissionError(response);
					cbFail();
				}
			}
		}
	});
};

Feed.prototype.mediaPermissionError = function(response) {
	Notify.showError('No media permission',
		'drPodder can not access local files.' +
		' Hint: local file access does not work with webOS 1.x.x. ' +
		(response.errorText || ""));
};

Feed.prototype.hasMatch = function(title, path) {
	if (!this.hideFromOS && ((path.length > 0) && (path.toLowerCase().indexOf('/media/internal/drpodder/') === 0))) {
		return false; // we do not want our own files here
	}
	if (path === undefined) { path = ""; }

	if (this.filterMode == "and") {
		return (((this.titleFilterExp.length !== 0) && (title.toLowerCase().indexOf(this.titleFilterExp.toLowerCase()) >= 0)) &&
			((this.pathFilterExp.length !== 0) && (path.toLowerCase().indexOf(this.pathFilterExp.toLowerCase()) >= 0)));
	}
	if (this.filterMode == "or") {
		return (((this.titleFilterExp.length !== 0) && (title.toLowerCase().indexOf(this.titleFilterExp.toLowerCase()) >= 0)) ||
			((this.pathFilterExp.length !== 0) && (path.toLowerCase().indexOf(this.pathFilterExp.toLowerCase()) >= 0)));
	}
	if (this.filterMode == "path") {
		return ((this.pathFilterExp.length !== 0) && (path.toLowerCase().indexOf(this.pathFilterExp.toLowerCase()) >= 0));
	}
	if (this.filterMode == "title") {
		return ((this.titleFilterExp.length !== 0) && (title.toLowerCase().indexOf(this.titleFilterExp.toLowerCase()) >= 0));
	}
	// none
	return true;
};

Feed.prototype.media2episode = function(arrAudioFile, callback) {
	var updateCheckStatus = UPDATECHECK_NOUPDATES;
	var self = this;

	Log.info("%d files found; media filter '%s' %s '%s'", arrAudioFile.length,
		this.titleFilterExp, this.filterMode, this.pathFilterExp);

	// check whether existing episodes still match
	this.episodes.forEach(function(e) {
		if (!self.hasMatch(e.title, e.enclosure)) {
			Log.warn("removing episode not matching anymore: '%s' - '%s'", e.title, e.enclosure);
			self.guid[e.guid] = undefined;
			e.remove(false);
		} else {
			// mark: does the episode still exist on device?
			e.tmpRemoveMark = true;
		}
	});

	for (var i = 0; arrAudioFile[i] != null; i++) {
		if (arrAudioFile[i].isRingtone) {
			continue;
		}
		if (!this.hasMatch(arrAudioFile[i].title, arrAudioFile[i].path)) {
			continue;
		}

		Feed.newDate = new Date();
		var episode = new Episode();
		episode.makeFromAudioFile(arrAudioFile[i]);

		var e = this.guid[episode.guid];
		if (e === undefined) {
			episode.newlyAddedEpisode = true;
			episode.feedId = this.id;
			episode.feedObject = this;
			episode.albumArt = this.albumArt;
			if (!episode.enclosure) { episode.listened = true; }
			this.insertEpisodeTop(episode);
			episode.updateUIElements(true);
			updateCheckStatus = UPDATECHECK_UPDATES;
			this.addToPlaylistsTop(episode);
		} else {
			// it already exists, check that the enclosure url is up to date
			e.title = episode.title;
			e.pubDate = episode.pubDate;
			e.description = episode.description;
			e.link = episode.link;
			if (episode.enclosure && e.enclosure !== episode.enclosure) {
				var hadEnclosure = e.enclosure;
				e.enclosure = episode.enclosure;
				if (!hadEnclosure) { e.listened = false; this.numNew++; e.updateUIElements(true); }
			}
			e.type = episode.type;
			e.tmpRemoveMark = undefined;
		}
	}

	this.episodes.forEach(function(e) {
		if (e.tmpRemoveMark == true) {
			e.tmpRemoveMark = undefined;
			Log.warn("removing episode that no longer exists as file: '%s' - '%s'", e.title, e.enclosure);
			self.guid[e.guid] = undefined;
			e.remove(false);
		}
	});

	this.numNew = this.numDownloaded = this.numStarted = 0;
	this.episodes.forEach(function(e) {
		if (!e.listened) { ++self.numNew; }
		if (e.downloaded) { ++self.numDownloaded; }
		if (e.position) { ++self.numStarted; }
	});

	if (updateCheckStatus == UPDATECHECK_UPDATES) {
		this.sortEpisodesAndPlaylists();
		this.updating = false;
		this.updated();
		this.updatedEpisodes();
		DB.saveFeed(this, undefined, callback);
	} else {
		if (callback) {
			callback();
		}
	}

	return updateCheckStatus;
};

Feed.prototype.download = function() {
	this.getEpisodesToDownload().forEach(function(e) {
		e.download();
	});
};

Feed.prototype.getEpisodesToDownload = function() {
	var eps = [];
	if (this.playlist) {
		this.feedIds.forEach(function(fid) {
			eps = eps.concat(feedModel.getFeedById(fid).getEpisodesToDownload());
		});
	} else if (this.autoDownload) {
		var downloaded = 0;
		this.episodes.forEach(function(e) {
			if (e.downloaded) {
				if (this.maxDownloads > 0 && downloaded >= this.maxDownloads &&
					!e.position) {
					e.deleteFile();
				} else {
					++downloaded;
				}
			} else if (e.downloading) {
				++downloaded;
			} else if ((this.maxDownloads == "0" || downloaded < this.maxDownloads) &&
				!e.listened && !e.downloadTicket && e.enclosure) {
				eps.push(e);
				++downloaded;
			}
		}.bind(this));
	}
	return eps;
};

Feed.prototype.checkFailure = function(callback, transport) {
	Log.error("Failed to request feed: %s (%s)", this.title, this.url);
	this.updating = false;
	this.updated();
	this.updatedEpisodes();
	callback();
};

Feed.prototype.checkSuccess = function(callback, transport) {
	var location = transport.getHeader("Location");
	if (location) {  // redirection
		Log.info("check success redirection to %s", location);
		this.update(callback, location);
	} else {
		this.updateCheck(transport, function() {
			this.updating = false;
			this.updated();
			this.updatedEpisodes();
			DB.saveFeed(this, undefined, callback);
		}.bind(this));
	}
};

// Asynchronous: parses the feed in chunks, then sorts and calls done(status).
Feed.prototype.updateCheck = function(transport, done) {
	this.lastModified = transport.getHeader("Last-Modified");

	var finish = function(status) {
		this.sortEpisodesAndPlaylists();
		done(status);
	}.bind(this);

	if (this.isRssFeed(transport)) {
		this.parseRssFeed(transport, finish);
	} else {
		if (this.gui) {
			Notify.showError($L({value: "Error determining feed type", key: "feedTypeError"}),
				$L({value: "Could not determine feed type for: ", key: "feedTypeErrorDetail"}) + this.url);
		}
		Log.error("Error determining feed type for %s", this.url);
		finish(UPDATECHECK_INVALID);
	}
};

Feed.prototype.validateXML = function(transport) {
	if (!transport.responseXML) {
		Log.warn("responseXML was empty, populating");
		transport.responseXML = (new DOMParser()).parseFromString(transport.responseText, "text/xml");
	}
};

Feed.prototype.isRssFeed = function(transport) {
	this.validateXML(transport);
	var isRss = false;
	try {
		var nodes = document.evaluate("/rss", transport.responseXML, null, XPathResult.ANY_TYPE, null);
		if (nodes.iterateNext()) {
			isRss = true;
		}
	} catch (e) {
		isRss = false;
	}
	Log.info("isRssFeed = %s", isRss);
	return isRss;
};

// Chunked RSS parse: collects the item nodes, then processes PARSE_CHUNK per
// timeout tick so multi-hundred-item feeds never block the UI thread.
Feed.prototype.parseRssFeed = function(transport, done) {
	Log.info("parseRssFeed");

	if (this.title === undefined || this.title === null) {
		this.title = this.getTitle(transport);
		if (this.title === undefined || this.title === null) {
			done(UPDATECHECK_INVALID);
			return;
		}
	}

	this.maybeFetchAlbumArt(transport);

	var nodes = document.evaluate("/rss/channel/item", transport.responseXML, null, XPathResult.ANY_TYPE, null);
	if (!nodes) {
		done(UPDATECHECK_INVALID);
		return;
	}

	// Materialize the iterator: XPath iterators are invalidated easily and we
	// want to release the transport before the (possibly long) chunked walk.
	var items = [];
	var result = nodes.iterateNext();
	while (result) {
		items.push(result);
		result = nodes.iterateNext();
	}

	Feed.newDate = new Date();
	var updateCheckStatus = UPDATECHECK_NOUPDATES;
	var index = 0;
	var self = this;

	var processChunk = function() {
		var end = Math.min(index + Feed.PARSE_CHUNK, items.length);
		for (; index < end; index++) {
			var episode = new Episode();
			episode.loadFromXML(items[index]);

			var e = self.guid[episode.guid];
			if (e === undefined) {
				episode.newlyAddedEpisode = true;
				episode.feedId = self.id;
				episode.feedObject = self;
				episode.albumArt = self.albumArt;
				if (!episode.enclosure) { episode.listened = true; }
				self.insertEpisodeTop(episode);
				episode.updateUIElements(true);
				updateCheckStatus = UPDATECHECK_UPDATES;
				self.addToPlaylistsTop(episode);
			} else {
				// it already exists, check that the enclosure url is up to date
				e.title = episode.title;
				e.pubDate = episode.pubDate;
				e.description = episode.description;
				e.link = episode.link;
				if (episode.enclosure && e.enclosure !== episode.enclosure) {
					var hadEnclosure = e.enclosure;
					e.enclosure = episode.enclosure;
					if (!hadEnclosure) { e.listened = false; self.numNew++; e.updateUIElements(true); }
				}
				e.type = episode.type;
			}
		}
		if (index < items.length) {
			window.setTimeout(processChunk, 0);
		} else {
			done(updateCheckStatus);
		}
	};
	processChunk();
};

// If album art points at the net, download it locally so display can resize it.
Feed.prototype.maybeFetchAlbumArt = function(transport) {
	if (this.albumArt === undefined || this.albumArt === null || this.albumArt === "") {
		this.albumArt = this.getAlbumArt(transport);
	}

	if (this.albumArt !== undefined && this.albumArt !== null &&
		this.albumArt.indexOf("http://") === 0) {
		var ext = ".JPG";
		if (this.albumArt.toLowerCase().indexOf(".jpg") > 0) { ext = ".JPG"; }
		if (this.albumArt.toLowerCase().indexOf(".bmp") > 0) { ext = ".BMP"; }
		if (this.albumArt.toLowerCase().indexOf(".png") > 0) { ext = ".PNG"; }
		if (this.albumArt.toLowerCase().indexOf(".gif") > 0) { ext = ".GIF"; }
		var newAlbumArt = Util.escapeSpecial(this.title) + ext;
		this.downloadRequest = DownloadService.download(
			this.albumArt, ".albumArt", newAlbumArt,
			function(event) {
				if (event.completed) {
					this.albumArt = "/drPodder/.albumArt/" + newAlbumArt;
					this.save();
					Bus.send({type: "feedUpdated", feed: this});
				}
			}.bind(this));
	}
};

Feed.prototype.getTitle = function(transport) {
	this.validateXML(transport);

	var title;
	try {
		var nodes = document.evaluate("/rss/channel/title", transport.responseXML, null, XPathResult.ANY_TYPE, null);
		if (nodes) {
			var node = nodes.iterateNext();
			if (node) {
				title = "";
				var firstChild = node.firstChild;
				if (firstChild) {
					title = firstChild.nodeValue;
					title = title.replace(/\n/g, '').replace(/\t/g, '').replace(/^\s*/, '').replace(/\s*$/, '');
				}
			}
		}
	} catch (e) {
		if (this.gui) {
			Notify.showError($L({value: "Error parsing feed", key: "parseFeedError"}),
				$L({value: "Could not find title in feed: ", key: "parseFeedErrorDetail"}) + this.url);
		}
		Log.error("Error finding feed title: %j", e);
	}
	if (title === undefined || title === null) {
		if (this.gui) {
			Notify.showError($L({value: "Error parsing feed", key: "parseFeedError"}),
				$L({value: "Could not find title in feed: ", key: "parseFeedErrorDetail"}) + this.url);
		}
		Log.error("Error finding feed title for feed: %s", this.url);
	}
	return title;
};

Feed.prototype.getAlbumArt = function(transport) {
	this.validateXML(transport);
	var imageUrl = "";
	try {
		var nodes = document.evaluate("/rss/channel/image/url", transport.responseXML, null, XPathResult.ANY_TYPE, null);
		var node = nodes.iterateNext();
		if (node === undefined || node === null) {
			// nonstandard rss, try to find the itunes image
			var xpe = transport.responseXML.ownerDocument || transport.responseXML;
			var nsResolver = xpe.createNSResolver(xpe.documentElement);
			nodes = document.evaluate("/rss/channel/itunes:image/@href", transport.responseXML, nsResolver, XPathResult.ANY_TYPE, null);
			node = nodes.iterateNext();
		}
		if (node) {
			var firstChild = node.firstChild;
			if (firstChild) {
				imageUrl = firstChild.nodeValue;
			}
		}
	} catch (e) {
		Log.error("Error finding feed image: %j", e);
	}
	return imageUrl;
};

Feed.prototype.sortEpisodesAndPlaylists = function() {
	this.sortEpisodes();
	this.playlists.forEach(function(f) {
		f.sortEpisodes();
	});
};

Feed.prototype.sortEpisodes = function() {
	// maxEpisodes is an alias for 'sortMode' (persistence-format legacy).
	var self = this;
	if ((this.maxEpisodes == 2) | (this.maxEpisodes == 3) | (this.maxEpisodes == 5)) {
		// apply manual substitution
		this.episodes.forEach(function(e) {
			e.titleFormatted = e.title ? self.replace(e.title) : "";
		});
	}

	if (this.maxEpisodes == 5) {
		// apply numeric guess
		var aRegexp = /\d+[.]*\d*/;
		try {
			this.episodes.forEach(function(e) {
				if (!e.titleNumber) {
					e.titleNumber = 9999999;
					if (e.titleFormatted) {
						e.titleNumber = parseFloat(e.titleFormatted.match(aRegexp));
					}
				}
			});
		} catch (ex) {
			Log.error("exception numguess %s", ex);
		}
	}

	if (this.maxEpisodes == -1) { this.episodes.sort(this.sortEpisodesManualOrder); }
	if (this.maxEpisodes == 0) { this.episodes.sort(this.sortEpisodesFunc0); } // pubdate, desc
	if (this.maxEpisodes == 1) { this.episodes.sort(this.sortEpisodesFunc1); } // pubdate, asc
	if (this.maxEpisodes == 2) { this.episodes.sort(this.sortEpisodesFunc2); } // title
	if (this.maxEpisodes == 3) { this.episodes.sort(this.sortEpisodesFunc3); } // title desc
	if (this.maxEpisodes == 4) { this.episodes.sort(this.sortEpisodesFunc4); } // path desc
	if (this.maxEpisodes == 5) { this.episodes.sort(this.sortEpisodesFuncTextNumericAsc); }
	if (this.maxEpisodes == 6) { this.episodes.sort(this.sortEpisodesFunc6); } // path

	if (this.episodes.length > 0) { this.details = this.episodes[0].title; }
	this.updated();
	this.updatedEpisodes();
};

Feed.prototype.sortEpisodesManualOrder = function(a, b) {
	return a.displayOrder - b.displayOrder;
};

Feed.prototype.sortEpisodesFunc0 = function(a, b) {
	// publication date, newest first
	if ((b.pubDate - a.pubDate) === 0) {
		return a.displayOrder - b.displayOrder;
	}
	return (b.pubDate - a.pubDate);
};

Feed.prototype.sortEpisodesFunc1 = function(a, b) {
	// publication date, oldest first
	if ((b.pubDate - a.pubDate) === 0) {
		return b.displayOrder - a.displayOrder;
	}
	return (a.pubDate - b.pubDate);
};

Feed.prototype.sortEpisodesFunc2 = function(a, b) {
	// title
	if (a.titleFormatted == b.titleFormatted) return a.displayOrder - b.displayOrder;
	if (a.titleFormatted < b.titleFormatted) return -1;
	if (a.titleFormatted > b.titleFormatted) return 1;
};

Feed.prototype.sortEpisodesFunc3 = function(a, b) {
	// title descending
	if (a.titleFormatted == b.titleFormatted) return b.displayOrder - a.displayOrder;
	if (a.titleFormatted > b.titleFormatted) return -1;
	if (a.titleFormatted < b.titleFormatted) return 1;
};

Feed.prototype.sortEpisodesFunc4 = function(a, b) {
	// path descending
	if (a.link == b.link) return b.displayOrder - a.displayOrder;
	if (a.link > b.link) return -1;
	if (a.link < b.link) return 1;
	return a.displayOrder - b.displayOrder;
};

Feed.prototype.sortEpisodesFunc6 = function(a, b) {
	// path
	if (a.link == b.link) return a.displayOrder - b.displayOrder;
	if (a.link < b.link) return -1;
	if (a.link > b.link) return 1;
	return a.displayOrder - b.displayOrder;
};

Feed.prototype.sortEpisodesFuncTextNumericAsc = function(a, b) {
	if (a.titleNumber == b.titleNumber) {
		if (a.link == b.link) return b.displayOrder - a.displayOrder;
		if (a.link < b.link) return -1;
		if (a.link > b.link) return 1;
		return a.displayOrder - b.displayOrder;
	}
	if (a.titleNumber < b.titleNumber) return -1;
	if (a.titleNumber > b.titleNumber) return 1;
	return 1;
};

Feed.prototype.addToPlaylists = function(episode) {
	this.playlists.forEach(function(pf) {
		pf.insertEpisodeSorted(episode);
	});
};

Feed.prototype.addToPlaylistsTop = function(episode) {
	this.playlists.forEach(function(pf) {
		pf.insertEpisodeTop(episode);
	});
};

Feed.prototype.insertEpisodeTop = function(episode) {
	try {
		this.episodes.unshift(episode);
		this.guid[episode.guid] = episode;
	} catch (e) {
		Log.error("Feed[%s]:Error adding episode: %j", this.title, e);
	}
	if (!episode.listened) { ++this.numNew; }
	if (episode.downloaded) { ++this.numDownloaded; }
	if (episode.position !== 0) {
		++this.numStarted;
	}
	if (episode.downloadTicket && !episode.downloaded) {
		this.downloading = true;
		++this.downloadCount;
	}
};

Feed.prototype.insertEpisodeBottom = function(episode) {
	try {
		this.episodes.push(episode);
		this.guid[episode.guid] = episode;
	} catch (e) {
		Log.error("Feed[%s]:Error adding episode: %j", this.title, e);
	}
	if (!episode.listened) { ++this.numNew; }
	if (episode.downloaded) { ++this.numDownloaded; }
	if (episode.position !== 0) {
		++this.numStarted;
	}
	if (episode.downloadTicket && !episode.downloaded) {
		this.downloading = true;
		++this.downloadCount;
	}
};

Feed.prototype.insertEpisodeSorted = function(episode) {
	var added = false;
	for (var i = 0, len = this.episodes.length; i < len; ++i) {
		if (episode.pubDate > this.episodes[i].pubDate) {
			if (i === 0) {
				this.details = episode.title;
			}
			this.episodes.splice(i, 0, episode);
			added = true;
			break;
		}
	}
	if (!added) {
		if (this.episodes.length === 0) {
			this.details = episode.title;
		}
		this.episodes.push(episode);
	}
	this.guid[episode.guid] = episode;
	if (!episode.listened) { ++this.numNew; }
	this.updated();
	this.updatedEpisodes();
};

Feed.prototype.removePlaylist = function(f) {
	this.playlists = this.playlists.filter(function(pf) { return pf !== f; });
};

Feed.prototype.removeFeedFromPlaylist = function(f) {
	this.feedIds = this.feedIds.filter(function(fid) { return f.id != fid; });
	this.episodes = this.episodes.filter(function(e) { return e.feedObject.id != f.id; });
	this.details = null;
	if (this.episodes.length > 0) { this.details = this.episodes[0].title; }
	this.numNew = 0;
	this.numDownloaded = 0;
	this.numStarted = 0;
	this.downloadCount = 0;
	this.downloading = false;
	this.episodes.forEach(function(e) {
		if (!e.listened) { ++this.numNew; }
		if (e.downloaded) { ++this.numDownloaded; }
		if (e.position) { ++this.numStarted; }
		if (e.downloading) { ++this.downloadCount; this.downloading = true; }
	}.bind(this));
	this.updated();
	this.updatedEpisodes();
};

Feed.prototype.replace = function(title) {
	var arr = this.getReplacementsArray();
	var sErr = null;
	arr.forEach(function(a) {
		try {
			if (!a.fromRegexp) {
				a.fromRegexp = new RegExp(a.from, "g");
			}
			title = title.replace(a.fromRegexp, a.to);
		} catch (ex) {
			sErr = "error in feed replacement expression. " + ex + " - " + a.from + " ('" + title + "')";
			Log.error(sErr);
		}
	});
	if (sErr) {
		Notify.showError("Replacement error", sErr);
	}
	return title;
};

Feed.prototype.getReplacementsArray = function() {
	var arr = [];
	if (this.replacements) {
		var spl = this.replacements.split(",");
		if (spl.length % 2 === 1) {
			Log.error("error parsing replacements string: %s", this.replacements);
		} else {
			for (var i = 0; i < spl.length; i += 2) {
				arr.push({from: spl[i].replace(/#COMMA#/g, ","), to: spl[i + 1].replace(/#COMMA#/g, ",")});
			}
		}
	}
	return arr;
};

Feed.prototype.setReplacements = function(arr) {
	this.replacements = "";
	arr.forEach(function(a) {
		if (a.from.length > 0) {
			if (this.replacements.length > 0) { this.replacements += ","; }
			this.replacements += a.from.replace(/,/g, "#COMMA#") + "," +
				a.to.replace(/,/g, "#COMMA#");
		}
	}.bind(this));
};

Feed.prototype.doThatUpdate = function() {
	this.updated();
	this.updatedEpisodes();
	this.playlists.forEach(function(f) {
		f.updated();
		f.updatedEpisodes();
	});
	this.save();
};

Feed.prototype.listened = function(ignore) {
	this.episodes.forEach(function(e) {
		e.setListened(true);
		e.deleteFile(true);
	});
	if (!ignore) {
		this.updated();
		this.updatedEpisodes();
		this.playlists.forEach(function(f) {
			f.updated();
			f.updatedEpisodes();
		});
	}
	this.save();
};

Feed.prototype.unlistened = function(ignore) {
	this.episodes.forEach(function(e) {
		e.setUnlistened(true);
	});
	if (!ignore) {
		this.updated();
		this.updatedEpisodes();
		this.playlists.forEach(function(f) {
			f.updated();
			f.updatedEpisodes();
		});
	}
	this.save();
};

Feed.prototype.downloadingEpisode = function(ignore) {
	this.downloadCount++;
	this.downloading = true;
	this.playlists.forEach(function(f) {
		f.downloadingEpisode(ignore);
	});
	if (!ignore) { this.updated(); }
};

Feed.prototype.downloadFinished = function(ignore) {
	this.downloadCount--;
	this.downloading = (this.downloadCount > 0);
	this.playlists.forEach(function(f) {
		f.downloadFinished(ignore);
	});
	if (!ignore) { this.updated(); }
};

Feed.prototype.episodeListened = function(ignore) {
	this.numNew--;
	this.playlists.forEach(function(f) {
		f.episodeListened(ignore);
	});
	if (!ignore) { this.updated(); }
};

Feed.prototype.episodeUnlistened = function(ignore) {
	this.numNew++;
	this.playlists.forEach(function(f) {
		f.episodeUnlistened(ignore);
	});
	if (!ignore) { this.updated(); }
};

Feed.prototype.episodeDownloaded = function(ignore) {
	this.numDownloaded++;
	this.playlists.forEach(function(f) {
		f.episodeDownloaded(ignore);
	});
	if (!ignore) { this.updated(); }
};

Feed.prototype.episodeDeleted = function(ignore) {
	this.numDownloaded--;
	this.playlists.forEach(function(f) {
		f.episodeDeleted(ignore);
	});
	if (!ignore) { this.updated(); }
};

Feed.prototype.episodeBookmarked = function(ignore) {
	this.numStarted++;
	this.playlists.forEach(function(f) {
		f.episodeBookmarked(ignore);
	});
	if (!ignore) { this.updated(); }
};

Feed.prototype.episodeBookmarkCleared = function(ignore) {
	this.numStarted--;
	this.playlists.forEach(function(f) {
		f.episodeBookmarkCleared(ignore);
	});
	if (!ignore) { this.updated(); }
};

Feed.prototype.save = function() {
	if (this.playlist) {
		if (this.feedIds.length > 0) {
			DB.saveFeed(this);
			this.feedIds.forEach(function(p) {
				feedModel.getFeedById(p).save();
			});
		} else {
			DB.saveFeeds();
		}
	} else {
		DB.saveFeed(this);
	}
};

Feed.prototype.updated = function(reveal) {
	Bus.send({type: "feedUpdated", feed: this, reveal: reveal});
};

Feed.prototype.updatedEpisodes = function() {
	Bus.send({type: "feedEpisodesUpdated", feed: this});
};

Feed.prototype.getDownloadPath = function() {
	var path = Util.escapeSpecial(this.title);
	if (this.hideFromOS) {
		path = '.' + path;
	}
	return path;
};

//------------------------------------------------------

FeedModel.prototype.items = [];
FeedModel.prototype.ids = [];

FeedModel.prototype.add = function(feed) {
	this.items.push(feed);
	this.ids[feed.id] = feed;
};

FeedModel.prototype.getFeedById = function(id) {
	return this.ids[id];
};

FeedModel.prototype._enableWifiIfDisabled = function(status) {
	if (status.returnValue && status.status === "serviceDisabled") {
		this.enabledWifi = true;
		WifiService.setState("enabled");
	}
};

FeedModel.prototype.updateFeeds = function(feedIndex) {
	if (!feedIndex) {
		this.enabledWifi = false;

		// first time through
		Notify.banner($L({value: "Updating Feeds", key: "updatingFeeds"}));
		PowerService.activityStart("FeedsUpdating");
		this.updatingFeeds = true;
		Bus.send({type: "feedsUpdating", value: true});
		feedIndex = 0;
	}

	while (feedIndex < this.items.length &&
		this.items[feedIndex].playlist) {
		++feedIndex;
	}

	if (feedIndex < this.items.length) {
		var feed = this.items[feedIndex];

		feed.update(function() {
			this.updateFeeds(feedIndex + 1);
		}.bind(this));
	} else {
		this.updatingFeeds = false;
		this.download();
		Bus.send({type: "feedsUpdating", value: false});
		PowerService.activityEnd("FeedsUpdating");

		// After every feed refresh (user-initiated or scheduled), sync playback
		// state with Pocket Casts if the user is signed in. Bannered so it's
		// visible that the sync ran.
		if (typeof SyncService !== "undefined" && SyncService.isEnabled() &&
			Prefs.pcSyncOnUpdate) {
			Notify.banner($L("Syncing with Pocket Casts") + "...");
			SyncService.syncNow(function(ok) {
				if (ok) { Notify.banner($L("Pocket Casts sync complete")); }
			});
		}
	}
};

FeedModel.prototype.getEpisodesToDownload = function() {
	var eps = [];
	this.items.forEach(function(f) {
		if (!f.playlist) {
			eps = eps.concat(f.getEpisodesToDownload());
		}
	});
	return eps;
};

FeedModel.prototype.download = function() {
	var eps = this.getEpisodesToDownload();

	if (eps.length) {
		if (Prefs.limitToWifi) {
			Log.warn("check for wifi");
			WifiService.isWifiConnected(this._wifiCheck.bind(this, eps));
		} else {
			Log.warn("no check for wifi, just download");
			this._doDownload(eps);
		}
	} else {
		Notify.closeDashboard(Notify.DASHBOARD);
		if (this.enabledWifi) {
			WifiService.setState("disabled");
		}
	}
};

FeedModel.prototype._wifiCheck = function(eps, wifiConnected) {
	if (wifiConnected) {
		this._doDownload(eps);
	} else {
		Log.warn("wifiCheck no wifi!");
		var newEps = eps.filter(function(e) { return e.newlyAddedEpisode; });
		if (newEps.length) {
			Log.warn("Skipping %d episode download because wifi isn't connected", newEps.length);
			Notify.banner($L({value: "Downloads pending WiFi", key: "downloadsPendingWifi"}) + ": " + newEps.length);
			Notify.dashboard(Notify.DASHBOARD, $L({value: "Downloads pending WiFi", key: "downloadsPendingWifi"}),
				newEps.map(function(e) { return e.title; }), true);
		} else {
			Notify.closeDashboard(Notify.DASHBOARD);
			if (this.enabledWifi) {
				WifiService.setState("disabled");
			}
		}
	}
};

FeedModel.prototype._doDownload = function(eps) {
	eps.forEach(function(e) {
		e.download();
	});
	window.setTimeout(function() {
		Notify.closeDashboard(Notify.DASHBOARD);
	}, 0);
};
