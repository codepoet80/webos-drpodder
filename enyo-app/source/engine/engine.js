// DrPodder.Engine: the root component of the hidden (noWindow) engine window.
// Owns the models, the PlayerEngine, alarms, notifications, and all window
// management. Ported from app-assistant.js (Mojo) plus the show/hide dashboard
// policy from player.js / episodeDetails onBlur+onFocus.
//
// UI windows reach everything through enyo.application:
//   enyo.application.engine     - this component
//   enyo.application.player     - PlayerEngine
//   enyo.application.bus        - Bus (subscribe from any window)
//   enyo.application.feedModel / DB / Prefs / SyncService / DirectoryService

enyo.kind({
	name: "DrPodder.Engine",
	kind: enyo.Component,

	CARD_NAME: "drPodderCard",
	CARD_PATH: "card/index.html",
	PLAYER_DASH_NAME: "drPodderPlayerDash",
	PLAYER_DASH_PATH: "dashboard.html",

	components: [
		{name: "dashMain", kind: "enyo.Dashboard", smallIcon: "miniicon.png",
			onMessageTap: "dashboardTap", onIconTap: "dashboardTap"},
		{name: "dashDownloading", kind: "enyo.Dashboard", smallIcon: "miniicon.png",
			onMessageTap: "dashboardTap", onIconTap: "dashboardTap"},
		{name: "dashDownloaded", kind: "enyo.Dashboard", smallIcon: "miniicon.png",
			onMessageTap: "dashboardTap", onIconTap: "dashboardTap"}
	],

	create: function() {
		this.inherited(arguments);

		DB.readPrefs();

		this.player = new PlayerEngine();
		this.ready = false;
		this.cardActive = false;
		this.pendingLaunch = null;
		this.playerDashWindow = null;

		// share state with the UI windows
		enyo.application.engine = this;
		enyo.application.player = this.player;
		enyo.application.bus = Bus;
		enyo.application.feedModel = feedModel;
		enyo.application.DB = DB;
		enyo.application.Prefs = Prefs;
		enyo.application.SyncService = SyncService;
		enyo.application.DirectoryService = DirectoryService;
		enyo.application.Notify = Notify;
		enyo.application.Util = Util;
		enyo.application.Log = Log;
		enyo.application.UpdaterModel = UpdaterModel;

		Notify.install(this.notifyImpl());
		this.busSub = Bus.subscribe(this.busEvent.bind(this));

		// relaunches always arrive at this (root) window
		enyo.applicationRelaunchHandler = this.relaunch.bind(this);

		// re-arm the update alarm on every start, like the Mojo AppAssistant
		this.setWakeup();

		DB.waitForDB(this.dbReady.bind(this));

		// cold-start launch params
		var params = {};
		try {
			params = JSON.parse((window.PalmSystem && PalmSystem.launchParams) || "{}");
		} catch (e) {}
		this.relaunch(params, true);
	},

	// ---- launch routing ---------------------------------------------------

	relaunch: function(params, isColdStart) {
		params = params || {};
		Log.info("engine launch params: %j", params);

		if (params.launchedAtBoot) {
			// started by the system at boot: stay headless
			return true;
		}

		if (params.sendDataToShare) {
			Log.info("Launch with Touch2Share request!");
			if (enyo.application.currentShareURL) {
				this.sendDataForTouch2Share(enyo.application.currentShareURL);
			}
			return true;
		}

		if (!params.action) {
			// normal user launch: show (or focus) the card
			var cardParams = {};
			if (params.intent === "addFeed" && params.url) {
				// deep link from another app
				cardParams.addFeed = {url: params.url, title: params.title};
			}
			this.openCard(cardParams);
			return true;
		}

		// background action: needs the DB
		if (!this.ready) {
			this.pendingLaunch = params;
		} else {
			this.handleLaunchParams(params);
		}
		return true;
	},

	handleLaunchParams: function(params) {
		Log.warn("handleLaunchParams called: %s", params.action);
		switch (params.action) {
			case "updateFeeds":
				this.setWakeup();
				if (Prefs.autoUpdate && !feedModel.updatingFeeds) {
					if ((Prefs.autoUpdateFeedID === undefined) || (Prefs.autoUpdateFeedID == 'all')) {
						feedModel.updateFeeds();
					} else {
						var f = feedModel.getFeedById(Prefs.autoUpdateFeedID);
						if (f) { f.updateAndDownload(); }
					}
				}
				break;
			case "download":
				feedModel.download();
				break;
		}
	},

	dbReady: function() {
		this.ready = true;
		Bus.send({type: "engineReady"});
		if (this.pendingLaunch) {
			var p = this.pendingLaunch;
			this.pendingLaunch = null;
			this.handleLaunchParams(p);
		}
	},

	// ---- windows ----------------------------------------------------------

	openCard: function(params) {
		// absolute path, like the email app, so activation works from any window
		var path = this.CARD_PATH;
		try { path = enyo.fetchAppRootPath() + "/" + this.CARD_PATH; } catch (e) {}
		enyo.windows.activate(path, this.CARD_NAME, params || {});
	},

	// Called by the card window's ApplicationEvents handlers.
	cardActivated: function() {
		this.cardActive = true;
		this.hidePlayerDashboard();
		// close text notification channels when the user is looking at the app
		this.$.dashMain.setLayers([]);
		this.$.dashDownloading.setLayers([]);
		this.$.dashDownloaded.setLayers([]);
		Bus.send({type: "onFocus"});
	},

	cardDeactivated: function() {
		this.cardActive = false;
		Bus.send({type: "onBlur"});
		// card left while playing -> put up the transport dashboard
		if (this.player.getStatus().playing || this.player.episode) {
			this.showPlayerDashboard();
		}
	},

	cardClosed: function() {
		this.cardActive = false;
	},

	showPlayerDashboard: function() {
		if (!Prefs.playbackDashboard) { return; }
		var win = this.playerDashWindow;
		if (win && win.closed === false) {
			enyo.windows.setWindowParams(win, {refresh: true});
		} else {
			this.playerDashWindow = enyo.windows.openDashboard(
				this.PLAYER_DASH_PATH, this.PLAYER_DASH_NAME, {},
				{webosDragMode: "manual", clickableWhenLocked: true});
		}
	},

	hidePlayerDashboard: function() {
		var win = this.playerDashWindow;
		if (win && win.closed === false) {
			try { win.close(); } catch (e) {}
		}
		this.playerDashWindow = null;
	},

	// ---- bus reactions ----------------------------------------------------

	busEvent: function(event) {
		switch (event.type) {
			case "endEvent":
				// playback (or queue) finished: no need for the dashboard
				this.hidePlayerDashboard();
				break;
			case "playEvent":
				if (!this.cardActive) {
					this.showPlayerDashboard();
				}
				break;
		}
	},

	// ---- notifications (Notify implementation) ----------------------------

	notifyImpl: function() {
		var self = this;
		return {
			banner: function(message) {
				if (Prefs.enableNotifications || self.cardActive) {
					enyo.windows.addBannerMessage(message, "{}", "miniicon.png");
				}
			},
			dashboard: function(channel, title, message, clearMessages) {
				if (self.cardActive || !Prefs.enableNotifications) { return; }
				var dash = self.channelDash(channel);
				if (!dash) { return; }
				var messages = (message instanceof Array) ? message : [message];
				var layers = clearMessages ? [] : dash.layers.slice();
				for (var i = 0; i < messages.length; i++) {
					layers.push({icon: "miniicon.png", title: title, text: "" + messages[i]});
				}
				dash.setLayers(layers);
			},
			removeMessage: function(channel, title, message) {
				var dash = self.channelDash(channel);
				if (!dash) { return; }
				dash.setLayers(dash.layers.filter(function(l) {
					return !(l.title === title && l.text === message);
				}));
			},
			closeDashboard: function(channel) {
				var dash = self.channelDash(channel);
				if (dash) { dash.setLayers([]); }
			},
			showError: function(title, message) {
				// modal errors belong to the card; fall back to a banner
				if (self.cardActive) {
					Bus.send({type: "showError", title: title, message: message});
				} else {
					enyo.windows.addBannerMessage(title + ": " + ("" + message).replace(/<[^>]*>/g, " "),
						"{}", "miniicon.png");
				}
			}
		};
	},

	channelDash: function(channel) {
		switch (channel) {
			case Notify.DASHBOARD: return this.$.dashMain;
			case Notify.DOWNLOADING: return this.$.dashDownloading;
			case Notify.DOWNLOADED: return this.$.dashDownloaded;
		}
		return null;
	},

	dashboardTap: function(inSender, layer, event) {
		this.openCard({});
		inSender.setLayers([]);
	},

	// ---- update alarm (port of AppAssistant.setWakeup) ---------------------
	// Fire manually with:
	// luna-send -n 1 palm://com.palm.applicationManager/open '{"id":"com.drnull.drpodder","params":{"action":"updateFeeds"}}'

	setWakeup: function() {
		if (!Prefs.autoUpdate) { return; }

		var alarmType;
		var alarmTime;
		var alarmDate = new Date();
		var now = new Date();
		switch (Prefs.updateType) {
			case "H":
				alarmType = "in";
				alarmTime = Prefs.updateInterval;
				break;
			case "W":
				alarmType = "at";
				var dayDelta = Math.abs(Prefs.updateDay - alarmDate.getDay()) % 7;
				alarmDate.setDate(alarmDate.getDate() + dayDelta);
				alarmDate.setHours(Prefs.updateHour);
				alarmDate.setMinutes(Prefs.updateMinute);
				break;
			case "D":
				alarmType = "at";
				alarmDate.setHours(Prefs.updateHour);
				alarmDate.setMinutes(Prefs.updateMinute);
				break;
		}
		if (alarmType === "at") {
			// make sure it's not earlier today, otherwise it fires immediately
			if (now.valueOf() + 1 * 60 * 1000 > alarmDate.valueOf()) {
				alarmDate.setDate(alarmDate.getDate() + ((Prefs.updateType === "D") ? 1 : 7));
			}
			// "mm/dd/yyyy hh:mm:ss" in UTC
			var d = alarmDate;
			var mo = "" + (d.getUTCMonth() + 1); if (mo.length === 1) { mo = "0" + mo; }
			var da = "" + d.getUTCDate(); if (da.length === 1) { da = "0" + da; }
			var yy = "" + d.getUTCFullYear();
			var hh = "" + d.getUTCHours(); if (hh.length === 1) { hh = "0" + hh; }
			var mi = "" + d.getUTCMinutes(); if (mi.length === 1) { mi = "0" + mi; }
			alarmTime = mo + "/" + da + "/" + yy + " " + hh + ":" + mi + ":00";
		}
		if (alarmTime && alarmType) {
			var parameters = {
				key: DrPodder.appId + '.update',
				uri: "palm://com.palm.applicationManager/open",
				params: {id: DrPodder.appId, params: {action: "updateFeeds"}}
			};
			parameters[alarmType] = alarmTime;
			Log.info("alarm request %s: %s", alarmType, alarmTime);
			Luna.request("palm://com.palm.power/timeout", {
				method: "set",
				parameters: parameters,
				onSuccess: function(response) { Log.warn("Alarm set success"); },
				onFailure: function(response) { Log.warn("Alarm set failure: %s", response.errorText); }
			});
			return alarmTime;
		}
	},

	clearWakeup: function() {
		Luna.request("palm://com.palm.power/timeout", {
			method: "clear",
			parameters: {key: DrPodder.appId + '.update'}
		});
	},

	// ---- helpers for the card window --------------------------------------

	// Feed/Episode instances must be constructed in this window so they bind
	// to this window's DB/model singletons.
	createFeed: function(init) {
		return new Feed(init);
	},

	// Recompute a playlist pseudo-feed's membership and episodes after its
	// drPodder:// URL changed (created or edited in the card window).
	rebuildPlaylist: function(f) {
		f.playlist = true;
		f.isLocalMedia = false;
		var idPart = (f.url || "drPodder://").substring(11);
		f.feedIds = idPart.length ? idPart.split(",") : [];

		// detach from every real feed, then re-attach per the new membership
		feedModel.items.forEach(function(rf) {
			if (rf.playlist) { return; }
			rf.playlists = rf.playlists.filter(function(pf) { return pf !== f; });
		});

		f.episodes = [];
		f.guid = [];
		f.numNew = 0;
		f.numDownloaded = 0;
		f.numStarted = 0;
		f.downloadCount = 0;
		f.downloading = false;

		feedModel.items.forEach(function(rf) {
			if (rf.playlist) { return; }
			var member = (f.feedIds.length === 0) ||
				f.feedIds.some(function(id) { return rf.id == id; });
			if (member) {
				rf.playlists.push(f);
				rf.episodes.forEach(function(e) {
					f.insertEpisodeTop(e);
				});
			}
		});
		f.sortEpisodes();
	},

	playVideoExternal: function(episode) {
		var target = episode.file || episode.getEnclosure();
		Log.info("handing video to system player: %s", target);
		ApplicationManagerService.open("com.palm.app.videoplayer", {target: target});
	},

	// hand the episode to the system player (resolved by MIME handler)
	playExternal: function(episode) {
		var target = episode.file || episode.getEnclosure();
		Luna.request("palm://com.palm.applicationManager/", {
			method: "open",
			parameters: {target: target}
		});
	},

	// share an episode via email (port of episodeDetails share-cmd)
	shareEpisode: function(episode) {
		var args = {
			episodeURL: episode.enclosure,
			episodeTitle: episode.title,
			podcastURL: episode.feedObject.url,
			podcastTitle: episode.feedObject.title
		};
		var subject = $L({value: "Check out this podcast I found with drPodder!", key: "shareEpisodeSubject"});
		var message = $L.interpolate($L({value: "Hi,<br/><br/>I thought you'd like to check out this nice podcast I'm enjoying in " +
			"<a href=\"http://appcatalog.webosarchive.org/app/drPodder\">drPodder Redux</a> " +
			"on my webOS device.<br/><br/>To download the episode, just use this link: " +
			"<a href=\"#{episodeURL}\">#{episodeTitle}</a><br/><br/>" +
			"To subscribe to this podcast yourself, copy the following link and " +
			"paste it into your favorite Podcatcher!<br/><br/>" +
			"Podcast Title: <a href=\"#{podcastURL}\">#{podcastTitle}</a><br/>" +
			"Podcast URL:<br/>#{podcastURL}<br/><br/>", key: "shareEpisodeBody"}), args);
		ApplicationManagerService.email(subject, message);
	},

	openURL: function(url) {
		Luna.request("palm://com.palm.applicationManager/", {
			method: "open",
			parameters: {target: url}
		});
	},

	reportProblem: function(extraData) {
		var info = {};
		try { info = JSON.parse(PalmSystem.deviceInfo); } catch (e) {}
		var message = $L({value: "Please describe the problem you are experiencing with drPodder Redux here:", key: "reportProblemIntro"}) + "<br/><br/><br/><br/><br/><br/>";
		message += $L({value: "Report Information (please do not remove)", key: "reportInfo"}) + "<br/>";
		message += "Application: " + DrPodder.appId + " v2.0.0 (Enyo)<br/>";
		message += "Device: " + (info.modelName || "unknown") + " (" + (info.platformVersion || "?") + ")<br/>";
		message += extraData || "";
		ApplicationManagerService.email("drPodder Redux Problem Report", message, true);
	},

	// ---- OPML import/export (port of app-assistant.js) ---------------------

	importOpml: function(opml) {
		try {
			var doc = (new DOMParser()).parseFromString(opml, "text/xml");
			var nodes = document.evaluate("//outline", doc, null, XPathResult.ANY_TYPE, null);
			var node = nodes.iterateNext();
			var imported = 0;
			while (node) {
				var title = Util.xmlGetAttributeValue(node, "title") || Util.xmlGetAttributeValue(node, "text");
				var url = Util.xmlGetAttributeValue(node, "xmlUrl") || Util.xmlGetAttributeValue(node, "url");
				var autoDownload = Util.xmlGetAttributeValue(node, "autoDownload");
				var autoDelete = Util.xmlGetAttributeValue(node, "autoDelete");
				var maxDownloads = Util.xmlGetAttributeValue(node, "maxDownloads");
				var replacements = Util.xmlGetAttributeValue(node, "replacements");
				var hideFromOS = Util.xmlGetAttributeValue(node, "hideFromOS");
				var username = Util.xmlGetAttributeValue(node, "username");
				var password = Util.xmlGetAttributeValue(node, "password");
				if (title !== undefined && url !== undefined) {
					Log.warn("Importing feed: (%s)-[%s]", title, url);
					var feed = new Feed();
					feed.url = url;
					feed.title = title;
					if (autoDownload !== undefined) { feed.autoDownload = (autoDownload === '1' || autoDownload === 'true'); }
					if (autoDelete !== undefined) { feed.autoDelete = (autoDelete === '1' || autoDelete === 'true'); }
					if (maxDownloads !== undefined) { feed.maxDownloads = maxDownloads; }
					if (replacements !== undefined) { feed.replacements = replacements; }
					if (hideFromOS !== undefined) { feed.hideFromOS = hideFromOS; }
					if (username !== undefined) { feed.username = username; }
					if (password !== undefined) { feed.password = password; }
					feedModel.items.push(feed);
					feed.update(null, null, true);
					imported++;
				}
				node = nodes.iterateNext();
			}
			if (imported > 0) {
				DB.saveFeeds();
				Notify.showError($L({value: "OPML Import Finished", key: "opmlImportFinished"}),
					$L.interpolate($L({value: "The #{num} imported feed" + ((imported !== 1) ? "s" : "") + " can be found at the END of your feed list.", key: "opmlImportStatus"}), {num: imported}));
			} else {
				Notify.showError($L({value: "OPML Import Finished", key: "opmlImportFinished"}),
					$L({value: "No valid feeds found in drpodder.xml", key: "noValidFeeds"}));
			}
		} catch (e) {
			Log.error("error with OPML: (%s)", e);
			Notify.showError($L({value: "Error parsing OPML File", key: "errorParsingOPML"}),
				$L({value: "There was an error parsing the OPML file.  Please send the file to webosarchive@gmail.com.", key: "errorParsingOPMLBody"}));
		}
	},

	importOpmlFile: function() {
		var self = this;
		Http.get("/media/internal/drpodder.xml", {
			onFailure: function(transport) {
				if (transport.status === 404) {
					Notify.showError($L({value: "OPML File not found", key: "opmlNotFound"}),
						$L({value: "Please place the drpodder.xml file in the root of the WebOS device's USB directory and retry.", key: "pleasePlaceDrpodder"}));
				} else {
					Notify.showError($L({value: "Error reading OPML File", key: "errorReadingOPML"}),
						$L({value: "I don't know what happened, but we couldn't read the drpodder.xml file.", key: "couldntReadDrpodder"}));
				}
			},
			onSuccess: function(transport) {
				self.importOpml(transport.responseText);
			}
		});
	},

	exportOpml: function() {
		var message = $L({value: "Copy the following out to a file named drpodder.xml (Make sure the filename is all lowercase and Windows doesn't rename the file as drpodder.xml.txt).<br>" +
			"To restore this set of feeds to drPodder Redux, simply copy drpodder.xml to the root of the Pre's USB directory.", key: "opmlInstructions"}) +
			"<br><br>&lt;opml version='1.1'>&lt;body><br>";
		for (var i = 0; i < feedModel.items.length; i++) {
			var feed = feedModel.items[i];
			if (!feed.playlist) {
				message += "&lt;outline text='" + feed.title.replace(/&/g, "&amp;amp;").replace(/'/g, "&amp;apos;") + "'";
				message += " type='rss' xmlUrl='" + feed.url.replace(/&/g, "&amp;amp;") + "'";
				message += " autoDownload='" + feed.autoDownload + "'";
				message += " autoDelete='" + feed.autoDelete + "'";
				message += " maxDownloads='" + feed.maxDownloads + "'";
				message += " replacements='" + (feed.replacements || "").replace(/&/g, "&amp;amp;").replace(/'/g, "&amp;apos;") + "'";
				message += " hideFromOS='" + feed.hideFromOS + "'";
				if (feed.username) {
					message += " username='" + feed.username + "'";
					message += " password='" + feed.password + "'";
				}
				message += "/><br>";
			}
		}
		message += "&lt;/body>&lt;/opml>";
		ApplicationManagerService.email($L({value: "drPodder Redux OPML Export", key: "opmlSubject"}), message);
	},

	// ---- Touch2Share ------------------------------------------------------

	sendDataForTouch2Share: function(url) {
		Luna.request("palm://com.palm.stservice", {
			method: "shareData",
			parameters: {data: {target: url, type: "rawdata"}},
			onSuccess: function() { Log.info("Touch2Share shareData OK"); },
			onFailure: function(e) { Log.error("Touch2Share shareData failed: %j", e); }
		});
	}
});
