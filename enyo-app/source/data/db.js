// Web SQL data layer, ported from app/models/db.js (Mojo). The database name,
// schema, and migration chain are IDENTICAL to the Mojo app's so an in-place
// upgrade keeps every feed, episode, position, and download ticket.
// (Prefs moved to localStorage -- see data/prefs.js.)

var DB;

function DBClass() {
	this.count = 0;
	this.ready = false;
}

// db version number, followed by the sql statements required to bring it up to
// the latest version
DBClass.prototype.dbVersions = [
	{version: "0.6.1", migrationSql: []},
	{version: "0.5.1", migrationSql: ["ALTER TABLE episode ADD COLUMN pubDateTime INTEGER"]},
	{version: "0.2", migrationSql: ["ALTER TABLE episode ADD COLUMN pubDateTime INTEGER",
		"ALTER TABLE feed ADD COLUMN hideFromOS BOOLEAN",
		"ALTER TABLE feed ADD COLUMN maxEpisodes INTEGER",
		"UPDATE feed SET hideFromOS=1, maxEpisodes=0",
		"DROP TABLE version"]}
];

DBClass.prototype.dbName = "ext:drPodderFeeds";

DBClass.prototype.waitForDB = function(callback) {
	this.ready = true;
	Bus.send({type: "updateLoadingMessage", message: $L({value: "Opening Database", key: "openingDatabase"})});

	this.callback = callback;

	var currentVerIndex = 0;
	do {
		var ver = this.dbVersions[currentVerIndex];
		try {
			this.db = openDatabase(this.dbName, ver.version);
		} catch (e) {
			if (e.code === e.INVALID_STATE_ERR) {
				currentVerIndex++;
			} else {
				Log.error("Exception opening db: %s", e.message);
				currentVerIndex = 999;
			}
		}
	} while (!this.db && currentVerIndex <= this.dbVersions.length);

	if (!this.db) {
		Bus.send({type: "updateLoadingMessage", message: $L({value: "Error Creating DB!", key: "errorCreatingDB"})});
		Log.error("Error creating DB");
	} else if (currentVerIndex > 0) {
		ver = this.dbVersions[currentVerIndex];
		var latestVersion = this.dbVersions[0].version;

		Bus.send({type: "updateLoadingMessage",
			message: $L.interpolate($L({value: "Upgrading Database from #{version}", key: "upgradingDB"}), ver)});

		Log.warn("We need to upgrade from v%s", ver.version);
		this.db.changeVersion(ver.version, latestVersion,
			function(transaction) {
				Log.warn("Upgrading db");
				var migrateSuccess = function() { Log.warn("Successfully executed migration statement"); };
				var migrateFail = function(transaction, error) { Log.error("Error executing migration statement: %j", error); };
				for (var i = 0; i < ver.migrationSql.length; i++) {
					transaction.executeSql(ver.migrationSql[i], [], migrateSuccess, migrateFail);
				}
				Log.warn("Finished upgrading db");
			},
			function(transaction, error) {
				Log.error("Error upgrading db: %j", error);
			},
			function() {
				Log.warn("Migration complete! calling loadFeeds");
				this.loadFeeds();
			}.bind(this)
		);
	} else {
		this.loadFeeds();
	}
};

DBClass.prototype.initDB = function(db) {
	Log.warn("entering initDB");
	var createFeedTable = "CREATE TABLE IF NOT EXISTS 'feed' " +
		"(id INTEGER PRIMARY KEY, " +
		"displayOrder INTEGER, " +
		"title TEXT, " +
		"url TEXT, " +
		"albumArt TEXT, " +
		"autoDelete BOOLEAN, " +
		"autoDownload BOOLEAN, " +
		"maxDownloads INTEGER, " +
		"interval INTEGER, " +
		"lastModified TEXT, " +
		"replacements TEXT, " +
		"maxDisplay INTEGER, " +
		"viewFilter TEXT, " +
		"username TEXT, " +
		"password TEXT, " +
		"hideFromOS BOOLEAN, " +
		"maxEpisodes INTEGER)";
	var createEpisodeTable = "CREATE TABLE IF NOT EXISTS 'episode' " +
		"(id INTEGER PRIMARY KEY, " +
		"feedId INTEGER, " +
		"displayOrder INTEGER, " +
		"title TEXT, " +
		"description TEXT, " +
		"enclosure TEXT, " +
		"guid TEXT, " +
		"link TEXT, " +
		"position REAL, " +
		"pubDate TEXT, " +
		"pubDateTime INTEGER, " +
		"downloadTicket INTEGER, " +
		"downloaded BOOLEAN, " +
		"listened BOOLEAN, " +
		"file TEXT, " +
		"length REAL, " +
		"type TEXT)";
	var allPlaylist = "INSERT INTO feed (id, title, url, albumArt, viewFilter) VALUES " +
		"(0, '" + $L("All") + "', 'drPodder://'," +
		"'images/playlist-icon.png', 'New')";
	var loadFeeds = this.loadFeeds.bind(this);
	db.transaction(function(transaction) {
		transaction.executeSql(createFeedTable, [],
			function() { Log.warn("Feed table created"); },
			function(transaction, error) { Log.error("Error creating feed table: %j", error); });
		transaction.executeSql(createEpisodeTable, [],
			function() { Log.warn("Episode table created"); },
			function(transaction, error) { Log.error("Error creating episode table: %j", error); });
		transaction.executeSql(allPlaylist, [],
			function() {
				Log.warn("Created all playlist");
				loadFeeds();
			},
			function(transaction, error) {
				if (error.message === "constraint failed") {
					Log.warn("Playlist 0 already exists, assuming we've created it already");
					loadFeeds();
				} else {
					Log.error("Error creating all playlist, %j", error);
				}
			});
	});
};

DBClass.prototype.loadFeeds = function() {
	var loadSQL = "SELECT * FROM feed ORDER BY displayOrder";
	Bus.send({type: "updateLoadingMessage", message: $L({value: "Loading Feeds", key: "loadingFeeds"})});

	this.db.transaction(function(transaction) {
		transaction.executeSql(loadSQL, [],
			this.loadFeedsSuccess.bind(this),
			function(transaction, error) {
				if (error.message === 'no such table: feed') {
					this.initDB(this.db);
				} else {
					Log.error("Error retrieving feeds: %j", error);
				}
			}.bind(this));
	}.bind(this));
};

DBClass.prototype.loadFeedsSuccess = function(transaction, results) {
	if (results.rows.length > 0) {
		for (var i = 0; i < results.rows.length; i++) {
			var f = new Feed(results.rows.item(i));
			if (f.replacements === null || f.replacements === undefined) {
				f.replacements = "";
			}
			f.downloading = false;
			f.downloadCount = 0;
			f.numNew = 0;
			f.numDownloaded = 0;
			f.numStarted = 0;
			f.episodes = [];
			f.guid = [];
			f.displayOrder = feedModel.items.length;
			feedModel.add(f);
		}
	}
	this.loadEpisodes();
};

DBClass.prototype.getEpisodeDescription = function(e, callback) {
	var sql = "SELECT description FROM episode WHERE id=?";
	this.db.transaction(function(transaction) {
		transaction.executeSql(sql, [e.id],
			function(transaction, results) {
				if (results.rows.length > 0) {
					callback(results.rows.item(0).description);
				}
			},
			function(transaction, error) {
				Log.error("Error retrieving episode description for %d: %j", e.id, error);
				callback($L({value: "Error loading description from database.  Please restart drPodder.", key: "errorLoadingDescription"}));
			});
	});
};

DBClass.prototype.loadEpisodes = function() {
	// descriptions deliberately excluded from the bulk load; fetched lazily
	var loadSQL = "SELECT id, feedId, displayOrder, title, enclosure, guid, link, position, pubDate, pubDateTime, downloadTicket, downloaded, listened, file, length, type FROM episode ORDER BY displayOrder";
	Bus.send({type: "updateLoadingMessage", message: $L({value: "Loading Episodes", key: "loadingEpisodes"})});

	this.db.transaction(function(transaction) {
		transaction.executeSql(loadSQL, [],
			this.loadEpisodesSuccess.bind(this),
			function(transaction, error) { Log.error("Error retrieving episodes: %j", error); });
	}.bind(this));
};

DBClass.prototype.loadEpisodesSuccess = function(transaction, results) {
	this.loadEpisodesChunk(results, 0);
};

DBClass.prototype.loadEpisodesChunk = function(results, startAt) {
	if (results.rows.length > startAt) {
		Bus.send({type: "updateLoadingMessage",
			message: $L({value: "Loading Episodes", key: "loadingEpisodes"}) + " " + Math.round(100 * startAt / results.rows.length) + "%"});

		try {
			for (var i = startAt, len = Math.min(results.rows.length, startAt + 100); i < len; ++i) {
				var item = results.rows.item(i);
				try {
					var f = feedModel.getFeedById(item.feedId);
					if (f) {
						var e = new Episode(item);
						e.feedObject = f;
						e.albumArt = f.albumArt;
						if (e.enclosure === "undefined") { e.enclosure = null; }
						if (e.type === "undefined") { e.type = null; }
						if (e.pubDate === "undefined" || e.pubDate === null) { e.pubDate = new Date(); }
						else { e.pubDate = new Date(e.pubDate); }
						if (e.pubDateTime) { e.pubDate = new Date(); e.pubDate.setTime(e.pubDateTime); }

						if (e.description === "undefined") { e.description = null; }
						f.addToPlaylistsTop(e);
						f.insertEpisodeBottom(e);
						if (e.position !== 0) {
							if (e.length) {
								e.bookmarkPercent = 100 * e.position / e.length;
							}
						}

						if (e.downloadTicket && !e.downloaded) {
							// re-attach to a download that outlived the last run
							e.downloading = true;
							e.downloadActivity();
							e.downloadRequest = DownloadService.downloadStatus(e.downloadTicket,
								e.downloadingCallback.bind(e));
						}

						e.updateUIElements(true);
					}
				} catch (episodeException) {
					Log.error("Error adding episode(%d): %j", item.id, episodeException);
				}
			}
		} catch (exceptionCaught) {
			Log.error("Error loading episodes: %j", exceptionCaught);
		}

		window.setTimeout(this.loadEpisodesChunk.bind(this, results, startAt + 100), 0);
	} else {
		try {
			feedModel.items.forEach(function(f) {
				f.sortEpisodes();
			});
		} catch (exceptionCaught2) {
			Log.error("Error sorting episodes: %j", exceptionCaught2);
		}
		this.callback();
	}
};

DBClass.prototype.saveFeedsOnly = function() {
	for (var i = 0; i < feedModel.items.length; i++) {
		var feed = feedModel.items[i];
		feed.displayOrder = i;
		this.saveFeed(feed, i, undefined, true);
	}
};

DBClass.prototype.saveFeeds = function() {
	for (var i = 0; i < feedModel.items.length; i++) {
		var feed = feedModel.items[i];
		feed.displayOrder = i;
		this.saveFeed(feed, i);
	}
};

DBClass.prototype.saveFeed = function(f, displayOrder, functionWhenFinished, feedOnly) {
	var saveFeedSQL = "INSERT OR REPLACE INTO feed (id, displayOrder, title, url, albumArt, " +
		"autoDelete, autoDownload, maxDownloads, interval, lastModified, replacements, maxDisplay, " +
		"viewFilter, username, password, hideFromOS, maxEpisodes) " +
		"VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";

	if (!functionWhenFinished) {
		functionWhenFinished = function() {};
	}
	if (displayOrder !== undefined) {
		f.displayOrder = displayOrder;
	}

	this.db.transaction(function(transaction) {
		if (f.id === undefined) { f.id = null; }
		if (f.maxEpisodes == -1) { f.maxEpisodes = f.maxEpisodesOriginal; }

		// pseudo-URLs are the on-disk format: re-serialize before saving
		if (f.playlist) {
			f.url = "drPodder://" + f.feedIds.join(",");
		} else if (f.isLocalMedia) {
			f.url = "media://";
			if (f.filterMode == "and") { f.url = f.url + f.titleFilterExp + "&&" + f.pathFilterExp; }
			if (f.filterMode == "or") { f.url = f.url + f.titleFilterExp + "||" + f.pathFilterExp; }
			if (f.filterMode == "title") { f.url = f.url + f.titleFilterExp + "||"; }
			if (f.filterMode == "path") { f.url = f.url + "||" + f.pathFilterExp; }
		}
		Log.info("db.savefeed: '%s' - url: '%s'", f.title, f.url);
		transaction.executeSql(saveFeedSQL, [f.id, f.displayOrder, f.title, f.url, f.albumArt,
			(f.autoDelete) ? 1 : 0, (f.autoDownload) ? 1 : 0, f.maxDownloads, f.interval, f.lastModified, f.replacements, f.maxDisplay,
			f.viewFilter, f.username, f.password, (f.hideFromOS) ? 1 : 0, f.maxEpisodes],
			function(transaction, results) {
				if (f.id === null) {
					f.id = results.insertId;
					feedModel.ids[f.id] = f;
					if (!f.playlist) {
						f.episodes.forEach(function(e) {
							e.feedId = f.id;
						});
					}
				}
				if (!f.playlist && !feedOnly) {
					for (var i = 0; i < f.episodes.length; i++) {
						f.episodes[i].displayOrder = i;
						if (i === f.episodes.length - 1) {
							this.saveEpisodeTransaction(f.episodes[i], functionWhenFinished, transaction);
						} else {
							this.saveEpisodeTransaction(f.episodes[i], null, transaction);
						}
					}
					if (!f.episodes.length) {
						functionWhenFinished();
					}
				} else {
					functionWhenFinished();
				}
			}.bind(this),
			function(transaction, error) {
				Notify.showError("Error Saving Feed", "There was an error saving feed: " + f.title);
				Log.error("Feed Save failed: (%s), %j", f.title, error);
			});
	}.bind(this));
};

DBClass.prototype.saveEpisode = function(e, displayOrder, functionWhenFinished) {
	if (displayOrder !== undefined) {
		e.displayOrder = displayOrder;
	}

	if (e.feedId) {
		this.db.transaction(this.saveEpisodeTransaction.bind(this, e, functionWhenFinished));
	}
};

DBClass.prototype.saveEpisodeTransaction = function(e, functionWhenFinished, transaction) {
	var updateSQL = "UPDATE episode SET feedId=?, displayOrder=?, title=?,                enclosure=?, guid=?, link=?, pubDateTime=?, position=?, downloadTicket=?, downloaded=?, listened=?, file=?, length=?, type=? WHERE id=?";
	var updateSQLDescription = "UPDATE episode SET feedId=?, displayOrder=?, title=?, description=?, enclosure=?, guid=?, link=?, pubDateTime=?, position=?, downloadTicket=?, downloaded=?, listened=?, file=?, length=?, type=? WHERE id=?";
	var insertSQL = "INSERT INTO episode (feedId, displayOrder, title, description, " +
		"enclosure, guid, link, pubDateTime, position, " +
		"downloadTicket, downloaded, listened, file, length, type) " +
		"VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";
	if (!functionWhenFinished) { functionWhenFinished = function() {}; }
	if (e.id === undefined) {
		transaction.executeSql(insertSQL, [e.feedId, e.displayOrder, e.title, e.description,
			e.enclosure, e.guid, e.link, e.pubDate.getTime(), e.position,
			e.downloadTicket, (e.downloaded) ? 1 : 0, (e.listened) ? 1 : 0, e.file, e.length, e.type],
			function(transaction, results) {
				e.id = results.insertId;
				e.description = null;
				functionWhenFinished();
			},
			function(transaction, error) {
				Log.error("Episode Save failed: (%s), %j", e.title, error);
				functionWhenFinished();
			});
	} else {
		var sql = updateSQL;
		var params = [e.feedId, e.displayOrder, e.title,
			e.enclosure, e.guid, e.link, e.pubDate.getTime(), e.position,
			e.downloadTicket, (e.downloaded) ? 1 : 0, (e.listened) ? 1 : 0, e.file, e.length, e.type, e.id];
		if (e.description) {
			sql = updateSQLDescription;
			params = [e.feedId, e.displayOrder, e.title, e.description,
				e.enclosure, e.guid, e.link, e.pubDate.getTime(), e.position,
				e.downloadTicket, (e.downloaded) ? 1 : 0, (e.listened) ? 1 : 0, e.file, e.length, e.type, e.id];
		}
		transaction.executeSql(sql, params,
			function() {
				e.description = null;
				functionWhenFinished();
			},
			function(transaction, error) {
				Log.error("Episode update failed: (%s), %j", e.title, error);
				functionWhenFinished();
			});
	}
};

DBClass.prototype.removeFeed = function(f) {
	var removeFeedSQL = "DELETE FROM feed WHERE id=?";
	var removeEpisodesSQL = "DELETE FROM episode WHERE feedId=?";

	if (f.playlist) {
		f.feedIds.forEach(function(fid) {
			feedModel.getFeedById(fid).removePlaylist(f);
		});
	} else {
		f.episodes.forEach(function(e) {
			if (e.downloading) {
				e.cancelDownload();
			}
			if (e.downloaded) {
				e.deleteFile(false);
			}
		});

		f.playlists.forEach(function(pf) {
			pf.removeFeedFromPlaylist(f);
		});
	}

	this.db.transaction(function(transaction) {
		transaction.executeSql(removeEpisodesSQL, [f.id],
			function() { Log.warn("Episodes removed for feed %s", f.id); },
			function(transaction, error) { Log.error("Episodes remove failed: (%s), %j", f.id, error); });
		transaction.executeSql(removeFeedSQL, [f.id],
			function() { Log.warn("Feed removed: %s", f.title); },
			function(transaction, error) { Log.error("Feed remove failed: (%s), %j", f.title, error); });
	});
};

DBClass.prototype.removeEpisode = function(episode) {
	var removeEpisodesSQL = "DELETE FROM episode WHERE id=?";
	if (!episode.feedObject.isLocalMedia) {
		Log.info("db: can't remove non local media episode");
		return;
	}
	this.db.transaction(function(transaction) {
		transaction.executeSql(removeEpisodesSQL, [episode.id],
			function() { Log.warn("db: Episode removed: %s", episode.title); },
			function(transaction, error) { Log.error("db: Episode remove failed: (%s), %j", episode.title, error); });
	});
};

// Prefs now live in localStorage (data/prefs.js); these delegates preserve the
// call sites ported from Mojo (DB.readPrefs / DB.writePrefs).
DBClass.prototype.readPrefs = function() {
	PrefsStore.read();
};

DBClass.prototype.writePrefs = function() {
	PrefsStore.write();
};

DBClass.prototype.defaultFeeds = function() {
	var feed = new Feed();
	feed.url = "http://www.webosarchive.org/podcasts/feeds/PalmCast/feed.xml?test=3";
	feed.title = "PalmCast (Restored)";
	feed.interval = 30000;
	feedModel.add(feed);

	feed = new Feed();
	feed.url = "http://podcasts.webosarchive.org/tiny.php?url=aHR0cHM6Ly9mZWVkcy50d2l0LnR2L3R3aXQueG1s&max=25";
	feed.title = "This Week in Tech (TWiT)";
	feed.interval = 30000;
	feedModel.add(feed);

	feed = new Feed();
	feed.url = "http://podcasts.webosarchive.org/tiny.php?url=aHR0cHM6Ly9vbW55Y29udGVudC5jb20vZC9wbGF5bGlzdC9lNzNjOTk4ZS02ZTYwLTQzMmYtODYxMC1hZTIxMDE0MGM1YjEvQTkxMDE4QTQtRUE0Ri00MTMwLUJGNTUtQUUyNzAxODBDMzI3LzQ0NzEwRUNDLTEwQkItNDhEMS05M0M3LUFFMjcwMTgwQzMzRS9wb2RjYXN0LnJzcw&max=25";
	feed.title = "Stuff You Should Know";
	feed.interval = 30000;
	feedModel.add(feed);

	this.saveFeeds();
};

DB = new DBClass();
