// Root kind of the card window. Owns the view stack (loading -> home ->
// episode list -> player), the app menu, and the Bus subscription that fans
// events out to the visible views.

enyo.kind({
	name: "DrPodder.CardApp",
	kind: enyo.VFlexBox,

	components: [
		{kind: "ApplicationEvents",
			onWindowActivated: "windowActivated",
			onWindowDeactivated: "windowDeactivated",
			onWindowParamsChange: "windowParamsChanged",
			onUnload: "windowUnload",
			onBack: "backHandler",
			onKeydown: "keydownHandler"},

		{name: "appMenu", kind: "AppMenu", components: [
			{caption: $L("About"), onclick: "menuAbout"},
			{caption: $L({value: "Import from USB drive", key: "importUSB"}), onclick: "menuImportFile"},
			{caption: $L({value: "Import from Clipboard", key: "importClipboard"}), onclick: "menuImportClipboard"},
			{caption: $L({value: "Export via Email", key: "exportEmail"}), onclick: "menuExport"},
			{caption: $L({value: "Sync with Pocket Casts", key: "syncPocketCasts"}), onclick: "menuSync"},
			{caption: $L("Preferences"), onclick: "menuPrefs"},
			{caption: $L({value: "Report a Problem", key: "reportProblem"}), onclick: "menuReport"}
		]},

		{name: "pane", kind: "Pane", flex: 1, transitionKind: "enyo.transitions.Simple", components: [
			{name: "loading", kind: enyo.VFlexBox, pack: "center", align: "center", components: [
				{kind: "Image", src: "../icon.png"},
				{name: "loadingMsg", content: $L("Loading") + "...", domStyles: {"padding-top": "12px"}},
				{kind: "Spinner", showing: true}
			]},
			{name: "home", kind: "DrPodder.HomeView",
				onFeedSelected: "feedSelected", onAddAction: "addAction", onMenuAction: "feedMenuAction"},
			{name: "episodes", kind: "DrPodder.EpisodeListView",
				onBack: "showHome", onPlayEpisode: "playEpisode"},
			{name: "player", kind: "DrPodder.PlayerView", onBack: "playerBack"},
			{name: "addFeed", kind: "DrPodder.AddFeedView", onDone: "addFeedDone"},
			{name: "addLocal", kind: "DrPodder.AddLocalView", onDone: "addFeedDone"},
			{name: "addPlaylist", kind: "DrPodder.AddPlaylistView", onDone: "addFeedDone"},
			{name: "feedSearch", kind: "DrPodder.FeedSearchView", onBack: "back", onFeedPicked: "searchFeedPicked"},
			{name: "preferences", kind: "DrPodder.PreferencesView", onBack: "prefsDone"},
			{name: "about", kind: "DrPodder.AboutView", onBack: "back"}
		]},

		{name: "pastePopup", kind: "Popup", scrim: true, modal: true, layoutKind: "VFlexLayout",
			style: "width: 380px; max-width: 94%;", components: [
			{content: $L({value: "Paste OPML below", key: "pasteOPML"}), className: "dp-popup-title"},
			{name: "pasteArea", nodeTag: "textarea",
				style: "width: 96%; height: 140px; margin: 0 auto; display: block; font-size: 13px;"},
			{layoutKind: "HFlexLayout", pack: "center", style: "padding-top: 8px;", components: [
				{kind: "Button", caption: $L("Import"), onclick: "pasteImport"},
				{kind: "Button", caption: $L("Cancel"), onclick: "pasteCancel"}
			]}
		]},

		{name: "errorDialog", kind: "Popup", scrim: true, modal: true, layoutKind: "VFlexLayout",
			style: "width: 340px; max-width: 92%;", components: [
			{name: "errorTitle", className: "dp-popup-title"},
			{name: "errorMessage", kind: "HtmlContent", style: "padding: 6px 8px 12px 8px;"},
			{layoutKind: "HFlexLayout", pack: "center", components: [
				{kind: "Button", caption: $L("OK"), onclick: "closeError"}
			]}
		]},
		{name: "confirmPopup", kind: "DrPodder.ActionPopup"}
	],

	create: function() {
		this.inherited(arguments);
		this.viewStack = [];
		this.currentView = "loading";
		this.busSub = Bus.subscribe(this.busEvent.bind(this));

		if (Engine && Engine.ready) {
			this.engineReady();
		}
	},

	destroy: function() {
		Bus.unsubscribe(this.busSub);
		this.inherited(arguments);
	},

	// ---- view management ---------------------------------------------------

	showView: function(name, pushCurrent) {
		if (pushCurrent && this.currentView !== name) {
			this.viewStack.push(this.currentView);
		}
		var leaving = this.$[this.currentView];
		if (leaving && leaving.deactivated) { leaving.deactivated(); }
		this.currentView = name;
		this.$.pane.selectViewByName(name);
		var entering = this.$[name];
		if (entering && entering.activated) { entering.activated(); }
	},

	back: function() {
		var prev = this.viewStack.pop();
		if (prev) {
			this.showView(prev, false);
			return true;
		}
		return false;
	},

	backHandler: function(inSender, inEvent) {
		if (this.back()) {
			if (inEvent && inEvent.preventDefault) { inEvent.preventDefault(); }
			return true;
		}
		// nothing to pop: let the system minimize the card
	},

	showHome: function() {
		this.viewStack = [];
		this.$.home.rebuild();
		this.showView("home", false);
	},

	engineReady: function() {
		this.showHome();
		try {
			if (window.PalmSystem) {
				PalmSystem.setWindowOrientation(Prefs.freeRotation ? "free" : "up");
			}
		} catch (e) {}
		// pending deep link from before the DB finished loading
		if (enyo.application.incomingAddFeed) {
			var pending = enyo.application.incomingAddFeed;
			enyo.application.incomingAddFeed = null;
			this.$.addFeed.setFeed(null, pending);
			this.showView("addFeed", true);
		}
		this.maybeFirstRun();
		this.maybeCheckForUpdate();
	},

	maybeCheckForUpdate: function() {
		if (this.updateChecked) { return; }
		this.updateChecked = true;
		var self = this;
		var updater = enyo.application.UpdaterModel;
		updater.checkForUpdate("drPodder Redux", function(response) {
			if (response && response.updateFound) {
				self.$.confirmPopup.show([
					{label: $L("Update Now"), command: "update"},
					{label: $L("Later"), command: "later"}
				], function(command) {
					if (command === "update") { updater.installUpdate(); }
				}, $L("Update Available!"));
			}
		});
	},

	maybeFirstRun: function() {
		if (Prefs.firstRun && feedModel.items.length <= 1) {
			Prefs.firstRun = false;
			DB.writePrefs();
			this.$.confirmPopup.show([
				{label: $L({value: "Add Default Feeds", key: "addDefaultFeeds"}), command: "defaults"},
				{label: $L("Not now"), command: "skip"}
			], this.firstRunChoice.bind(this),
				$L({value: "Welcome to drPodder!", key: "welcome"}));
		}
	},

	firstRunChoice: function(command) {
		if (command === "defaults") {
			DB.defaultFeeds();
			feedModel.updateFeeds();
			this.$.home.rebuild();
		}
	},

	// ---- window lifecycle --------------------------------------------------

	windowActivated: function() {
		if (Engine) { Engine.cardActivated(); }
		if (SyncService && SyncService.isEnabled()) {
			SyncService.autoSync(false);
		}
		var view = this.$[this.currentView];
		if (view && view.activated) { view.activated(); }
	},

	windowDeactivated: function() {
		if (Engine) { Engine.cardDeactivated(); }
		var view = this.$[this.currentView];
		if (view && view.deactivated) { view.deactivated(); }
	},

	windowUnload: function() {
		Bus.unsubscribe(this.busSub);
		if (Engine) { Engine.cardClosed(); }
	},

	windowParamsChanged: function(inSender, inEvent) {
		var params = (inEvent && inEvent.params) || enyo.windowParams || {};
		if (params.addFeed && params.addFeed.url) {
			// deep link from another app
			Log.info("addFeed deep link: %s", params.addFeed.url);
			if (Engine && Engine.ready) {
				this.$.addFeed.setFeed(null, params.addFeed);
				this.showView("addFeed", true);
			} else {
				enyo.application.incomingAddFeed = params.addFeed;
			}
		}
	},

	// ---- navigation from views ---------------------------------------------

	feedSelected: function(inSender, feed) {
		this.$.episodes.setFeed(feed);
		this.showView("episodes", true);
	},

	playEpisode: function(inSender, episode, options) {
		if (episode.type && episode.type.indexOf("video") === 0) {
			Engine.playVideoExternal(episode);
			return;
		}
		Player.playEpisode(episode, options);
		this.$.player.setEpisode(episode);
		this.showView("player", true);
	},

	playerBack: function() {
		if (!this.back()) {
			this.showHome();
		}
	},

	// ---- home actions ------------------------------------------------------

	addAction: function(inSender, command) {
		switch (command) {
			case "add-defaults":
				DB.defaultFeeds();
				feedModel.updateFeeds();
				this.$.home.rebuild();
				break;
			case "add-search":
				this.showView("feedSearch", true);
				break;
			case "add-url":
				this.$.addFeed.setFeed(null, enyo.application.incomingAddFeed);
				enyo.application.incomingAddFeed = null;
				this.showView("addFeed", true);
				break;
			case "add-local":
				this.$.addLocal.setFeed(null);
				this.showView("addLocal", true);
				break;
			case "add-playlist":
				this.$.addPlaylist.setFeed(null);
				this.showView("addPlaylist", true);
				break;
		}
	},

	addFeedDone: function(inSender, results) {
		this.back();
		results = results || {};
		if (results.feedAdded) {
			var feed = feedModel.items[feedModel.items.length - 1];
			if (feed && !feed.playlist && !feed.isLocalMedia) {
				feed.update(null, null, true);
			}
			// a new subscription may already have state in Pocket Casts
			if (SyncService.isEnabled()) { SyncService.autoSync(true); }
		}
		this.$.home.rebuild();
	},

	searchFeedPicked: function(inSender, picked) {
		this.back();
		this.$.addFeed.setFeed(null, picked);
		this.showView("addFeed", true);
	},

	prefsDone: function() {
		this.back();
		this.$.home.rebuild();
	},

	feedMenuAction: function(inSender, command, feed) {
		switch (command) {
			case "update-feed":
				feed.update();
				break;
			case "markall-old":
				feed.listened();
				break;
			case "markall-new":
				feed.unlistened();
				break;
			case "download-new":
				feed.autoDownload ? feed.download() : this.downloadNewFor(feed);
				break;
			case "edit-feed":
				if (feed.playlist) {
					this.$.addPlaylist.setFeed(feed);
					this.showView("addPlaylist", true);
				} else if (feed.isLocalMedia) {
					this.$.addLocal.setFeed(feed);
					this.showView("addLocal", true);
				} else {
					this.$.addFeed.setFeed(feed);
					this.showView("addFeed", true);
				}
				break;
			case "delete-feed":
				this.confirmDeleteFeed(feed);
				break;
		}
	},

	downloadNewFor: function(feed) {
		feed.episodes.forEach(function(e) {
			if (!e.downloading && !e.downloaded && !e.listened && e.enclosure) {
				e.download(true);
			}
		});
	},

	confirmDeleteFeed: function(feed) {
		this.$.confirmPopup.show([
			{label: $L("Delete"), command: "delete", className: "enyo-button-negative"},
			{label: $L("Cancel"), command: "cancel"}
		], function(command) {
			if (command === "delete") {
				DB.removeFeed(feed);
				feedModel.items = feedModel.items.filter(function(f) { return f !== feed; });
				delete feedModel.ids[feed.id];
				DB.saveFeedsOnly();
				this.$.home.rebuild();
			}
		}.bind(this), $L("Delete") + " " + feed.title + "?");
	},

	// ---- app menu ----------------------------------------------------------

	// hardware keyboard transport shortcuts while the player is showing
	// (port of episodeDetails keyDownHandler: space, "."/fwd, "0"/rew, sym/shift)
	keydownHandler: function(inSender, inEvent) {
		if (this.currentView !== "player") { return; }
		var e = inEvent || window.event;
		var key = e.keyCode;
		var ch = e.charCode ? String.fromCharCode(e.charCode) : "";
		if (key === 32) { Player.togglePlay(); }
		else if (ch === "." || key === 190) { Player.skip(20); }
		else if (ch === "0" || key === 48) { Player.skip(-20); }
		else if (key === 17) { Player.skip(60); }        // sym
		else if (key === 16) { Player.skip(-60); }       // shift
	},

	// note: AppMenu wires its own onOpenAppMenu/onCloseAppMenu handlers

	menuAbout: function() {
		this.showView("about", true);
	},

	menuImportFile: function() {
		Engine.importOpmlFile();
	},

	menuImportClipboard: function() {
		var node = this.$.pasteArea.hasNode();
		if (node) { node.value = ""; }
		this.$.pastePopup.openAtCenter();
	},

	pasteImport: function() {
		var node = this.$.pasteArea.hasNode();
		var opml = node ? node.value : "";
		this.$.pastePopup.close();
		if (opml) {
			Engine.importOpml(opml);
			this.$.home.rebuild();
		}
	},

	pasteCancel: function() {
		this.$.pastePopup.close();
	},

	menuExport: function() {
		Engine.exportOpml();
	},

	menuSync: function() {
		if (!SyncService.isEnabled()) {
			this.showError($L({value: "Sync with Pocket Casts", key: "syncPocketCasts"}),
				$L("Sign in to Pocket Casts in Preferences first."));
			return;
		}
		Notify.banner($L("Syncing with Pocket Casts") + "...");
		var self = this;
		SyncService.syncNow(function(ok, info) {
			Notify.banner(ok ? $L("Pocket Casts sync complete") : ($L("Sync failed") + ": " + info));
			self.$.home.rebuild();
		});
	},

	menuPrefs: function() {
		this.showView("preferences", true);
	},

	menuReport: function() {
		Engine.reportProblem("");
	},

	// ---- errors ------------------------------------------------------------

	showError: function(title, message) {
		this.$.errorTitle.setContent(title || $L("Error"));
		this.$.errorMessage.setContent(message || "");
		this.$.errorDialog.openAtCenter();
	},

	closeError: function() {
		this.$.errorDialog.close();
	},

	// ---- bus ---------------------------------------------------------------

	busEvent: function(event) {
		switch (event.type) {
			case "engineReady":
				this.engineReady();
				return;
			case "updateLoadingMessage":
				this.$.loadingMsg.setContent(event.message);
				return;
			case "showError":
				this.showError(event.title, event.message);
				return;
		}
		// fan out to views that care
		this.$.home.busEvent(event);
		this.$.episodes.busEvent(event);
		this.$.player.busEvent(event);
	}
});
