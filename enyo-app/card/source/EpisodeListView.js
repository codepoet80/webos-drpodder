// Episode list view: enyo.VirtualList over the full (unshortened) episode
// array of one feed. Ported behaviors from episodeList-assistant.js: the nine
// view filters, text filter, single-tap semantics, context menu, swipe-to-
// delete, prev/next feed navigation, and the feed-title action menu.

enyo.kind({
	name: "DrPodder.EpisodeListView",
	kind: enyo.VFlexBox,

	events: {
		onBack: "",
		onPlayEpisode: ""      // (episode, {autoPlay, resume, playlist})
	},

	components: [
		{kind: "PageHeader", components: [
			{name: "btnPrevFeed", kind: "IconButton", icon: "../images/menu-icon-music-rewind.png", onclick: "prevFeed"},
			{name: "feedTitle", flex: 1, onclick: "titleClick",
				domStyles: {"text-align": "center", "font-weight": "bold", "white-space": "nowrap", "overflow": "hidden"}},
			{name: "btnNextFeed", kind: "IconButton", icon: "../images/menu-icon-music-forward.png", onclick: "nextFeed"}
		]},
		{name: "searchBox", kind: "Input", hint: $L("Filter episodes..."), showing: false, onkeyup: "searchChanged"},
		{name: "list", kind: "VirtualList", flex: 1, onSetupRow: "setupRow", components: [
			{name: "epItem", kind: "SwipeableItem", className: "dp-eprow", layoutKind: "HFlexLayout",
				align: "center", onclick: "rowClick", onConfirm: "rowDelete", components: [
				{name: "epStatus", className: "dp-eprow-status", onclick: "statusClick"},
				{layoutKind: "VFlexLayout", flex: 1, components: [
					{name: "epTitle", className: "dp-eprow-title", allowHtml: false},
					{name: "epDate", className: "dp-eprow-date"},
					{name: "epBarTrack", className: "dp-eprow-bar-track", components: [
						{name: "epBar", className: "dp-eprow-bar"}
					]}
				]}
			]}
		]},
		{name: "empty", className: "dp-empty", showing: false, content: $L("No episodes match this view filter.")},
		{kind: "Toolbar", components: [
			{name: "btnBack", kind: "GrabButton", onclick: "backClick"},
			{name: "btnFilter", kind: "ToolButton", caption: $L("View"), onclick: "filterClick"},
			{kind: "Spacer"},
			{name: "btnSearch", kind: "ToolButton", caption: $L("Find"), onclick: "toggleSearch"},
			{name: "btnRefresh", kind: "ToolButton", caption: $L("Refresh"), onclick: "refreshClick"}
		]},
		{name: "filterPopup", kind: "DrPodder.ActionPopup"},
		{name: "episodePopup", kind: "DrPodder.ActionPopup"},
		{name: "titlePopup", kind: "DrPodder.ActionPopup"}
	],

	// same values as the Mojo app -- viewFilter is persisted per feed
	viewFilters: [
		{label: $L("ALL"), value: "ALL"},
		{label: $L("New"), value: "New"},
		{label: $L("Old"), value: "old"},
		{label: $L("Downloaded"), value: "downloaded"},
		{label: $L("Downloaded & New"), value: "downloaded & new"},
		{label: $L("Downloaded & Old"), value: "downloaded & old"},
		{label: $L("Downloading"), value: "downloading"},
		{label: $L("Undownloaded & New"), value: "undownloaded & new"},
		{label: $L("Paused"), value: "paused"}
	],

	create: function() {
		this.inherited(arguments);
		this.feed = null;
		this.items = [];
		this.filterText = "";
	},

	setFeed: function(feed) {
		this.feed = feed;
		this.filterText = "";
		this.$.searchBox.setValue("");
		this.$.searchBox.hide();
		this.filterEpisodes(true);
	},

	// ---- filtering (port of filterEpisodes) --------------------------------

	filterFuncFor: function(viewFilter) {
		switch (viewFilter) {
			case "old": return function(e) { return e.listened; };
			case "downloaded": return function(e) { return e.isLocalPlayable(); };
			case "undownloaded & new": return function(e) { return !e.isLocalPlayable() && !e.listened; };
			case "downloaded & new": return function(e) { return e.isLocalPlayable() && !e.listened; };
			case "downloaded & old": return function(e) { return e.isLocalPlayable() && e.listened; };
			case "downloading": return function(e) { return e.downloading; };
			case "paused": return function(e) { return e.position; };
			default: return function(e) { return !e.listened; };   // "New"
		}
	},

	filterEpisodes: function(scrollToTop) {
		if (!this.feed) { return; }
		var newModel = this.feed.episodes;

		if (this.feed.viewFilter !== "ALL") {
			newModel = newModel.filter(this.filterFuncFor(this.feed.viewFilter));
		}

		if (this.filterText !== "") {
			var exp = this.filterText.toLowerCase();
			newModel = newModel.filter(function(e) {
				return e.title && e.title.toLowerCase().indexOf(exp) >= 0;
			});
		}

		var refreshNeeded = scrollToTop || (newModel.length !== this.items.length);
		if (!refreshNeeded) {
			for (var i = 0, len = newModel.length; i < len; ++i) {
				if (this.items[i] !== newModel[i]) { refreshNeeded = true; break; }
			}
		}

		this.items = newModel;
		this.$.feedTitle.setContent((this.feed.title || "") + " (" + this.items.length + ")");
		this.$.empty.setShowing(this.items.length === 0);

		if (refreshNeeded) {
			if (scrollToTop) {
				this.$.list.punt();
			} else {
				this.$.list.refresh();
			}
		}
	},

	// ---- list rendering ----------------------------------------------------

	setupRow: function(inSender, inIndex) {
		var e = this.items[inIndex];
		if (!e) { return false; }

		var title = e.title || "";
		if (this.feed && this.feed.replacements) {
			title = this.feed.replace(title);
		}
		this.$.epTitle.setContent(title);
		this.$.epTitle.setClassName("dp-eprow-title" + (e.listened ? " listened" : ""));
		this.$.epDate.setContent(this.formatPubDate(e.pubDate));

		this.$.epStatus.applyStyle("background-image",
			"url(../images/" + encodeURIComponent(this.statusIconFor(e)) + ")");

		// one bar: download progress while downloading, else bookmark position
		var pct = 0, cls = "dp-eprow-bar";
		if (e.downloading) {
			pct = e.downloadingPercent || 0;
			cls += " downloading";
		} else if (e.bookmarkPercent) {
			pct = e.bookmarkPercent;
		}
		this.$.epBarTrack.applyStyle("display", pct > 0 ? "block" : "none");
		this.$.epBar.setClassName(cls);
		this.$.epBar.applyStyle("width", Math.min(100, Math.round(pct)) + "%");

		return true;
	},

	statusIconFor: function(e) {
		if (e.downloading) { return "Knob Cancel.png"; }
		if (e.listened) {
			return e.downloaded ? "Knob Remove Red.png" : "Knob Grey.png";
		}
		if (!e.enclosure && !e.downloaded) { return "Knob Help.png"; }
		return e.isLocalPlayable() ? "Knob Play.png" : "Knob Download.png";
	},

	formatPubDate: function(d) {
		if (!d || !d.getFullYear) { return ""; }
		var months = [$L("Jan"), $L("Feb"), $L("Mar"), $L("Apr"), $L("May"), $L("Jun"),
			$L("Jul"), $L("Aug"), $L("Sep"), $L("Oct"), $L("Nov"), $L("Dec")];
		return months[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear();
	},

	// ---- interactions ------------------------------------------------------

	rowClick: function(inSender, inEvent) {
		var e = this.items[inEvent.rowIndex];
		if (!e) { return; }
		if (this.statusClicked) {
			this.statusClicked = false;
			return;
		}
		if (Prefs.singleTap) {
			this.doPlayEpisode(e, {autoPlay: true, resume: true, playlist: []});
		} else {
			this.showEpisodeMenu(e);
		}
	},

	// tap on the status icon: quick action, mirroring Mojo's semantics
	statusClick: function(inSender, inEvent) {
		var e = this.items[inEvent.rowIndex];
		if (!e) { return true; }
		this.statusClicked = true;

		if (!Prefs.singleTap) {
			this.showEpisodeMenu(e);
			return true;
		}
		if (e.downloading) {
			e.cancelDownload();
		} else if (e.enclosure) {
			if (e.listened) {
				if (e.downloaded) {
					e.setListened();
					e.deleteFile();
				} else {
					this.showEpisodeMenu(e);
				}
			} else {
				if (e.downloaded) {
					this.doPlayEpisode(e, {autoPlay: true, resume: true, playlist: []});
				} else {
					e.download(true);
				}
			}
		} else {
			this.showEpisodeMenu(e);
		}
		return true;
	},

	showEpisodeMenu: function(e) {
		var items = [];
		if (e.downloading) {
			items.push({label: $L("Cancel"), command: "cancel-cmd"});
			items.push({label: $L("Play"), command: "resume-cmd"});
		} else {
			if (e.enclosure) {
				if (e.isDownloadable()) {
					items.push({label: $L("Download"), command: "download-cmd"});
				}
				if (e.position) {
					items.push({label: $L("Play all from here"), command: "playallfromhere-cmd"});
					items.push({label: $L("Resume"), command: "resume-cmd"});
					items.push({label: $L({value: "Clear Bookmark", key: "clearBookmark"}), command: "clear-cmd"});
					items.push({label: $L("Restart"), command: "restart-cmd"});
				} else {
					items.push({label: $L("Play"), command: "resume-cmd"});
					items.push({label: $L("Play all from here"), command: "playallfromhere-cmd"});
				}
				if (e.isDeletable()) {
					items.push({label: $L("Delete"), command: "delete-cmd"});
				}
			} else {
				items.push({label: $L({value: "No enclosure found", key: "noEnclosureFound"}), command: "noenclosure-cmd", disabled: true});
			}
			items.push(e.listened ?
				{label: $L({value: "Mark as New", key: "markNew"}), command: "unlisten-cmd"} :
				{label: $L({value: "Mark as Old", key: "markOld"}), command: "listen-cmd"});
		}
		items.push({label: $L({value: "Episode Details", key: "episodeDetails"}), command: "details-cmd"});
		this.$.episodePopup.show(items, this.menuSelection.bind(this, e), e.title);
	},

	menuSelection: function(episode, command) {
		switch (command) {
			case "listen-cmd": episode.setListened(); break;
			case "unlisten-cmd": episode.setUnlistened(); break;
			case "cancel-cmd": episode.cancelDownload(); break;
			case "download-cmd": episode.download(true); break;
			case "restart-cmd": this.doPlayEpisode(episode, {autoPlay: true, resume: false, playlist: []}); break;
			case "resume-cmd": this.doPlayEpisode(episode, {autoPlay: true, resume: true, playlist: []}); break;
			case "details-cmd": this.doPlayEpisode(episode, {autoPlay: false, resume: true, playlist: []}); break;
			case "playallfromhere-cmd": this.playFrom(false, episode); break;
			case "clear-cmd": episode.clearBookmark(); break;
			case "delete-cmd": episode.setListened(); episode.deleteFile(); break;
		}
	},

	// swipe-to-delete (port of handleDelete). SwipeableItem's onConfirm passes
	// the row index directly (SwipeableItem.js: doConfirm(this.index)).
	rowDelete: function(inSender, inIndex) {
		var e = this.items[inIndex];
		if (!e) { return; }
		if (e.downloading) {
			e.cancelDownload();
		} else {
			e.setListened(true);
			e.deleteFile(true);
			e.clearBookmark(true);
			e.updateUIElements();
			e.save();
		}
		this.filterEpisodes();
	},

	// port of playFrom: queue the visible list from an episode (or the ends)
	playFrom: function(oldest, startepisode) {
		var playlist = [];
		var i, e;
		if (startepisode === undefined) {
			for (i = 0; i < this.items.length; ++i) {
				e = this.items[i];
				if (e.enclosure) { playlist.push(e); }
			}
		} else {
			// from the tapped episode upward, exactly like the Mojo version
			var found = false;
			for (i = this.items.length - 1; i >= 0; --i) {
				e = this.items[i];
				if (e === startepisode) { found = true; }
				if (e.enclosure && found) { playlist.push(e); }
			}
		}
		if (oldest) { playlist.reverse(); }

		if (playlist.length > 0) {
			var first = playlist.shift();
			this.doPlayEpisode(first, {autoPlay: true, resume: true, playlist: playlist});
		} else {
			this.showError($L({value: "Error playing episodes", key: "errorPlayingEpisodes"}),
				$L({value: "No new Episodes found", key: "noNewEpisodes"}));
		}
	},

	showError: function(title, message) {
		Notify.showError(title, message);
	},

	// ---- header ------------------------------------------------------------

	titleClick: function() {
		this.$.titlePopup.show([
			{label: $L({value: "Play from Top", key: "playFromTop"}), command: "playall-top"},
			{label: $L({value: "Play from Bottom", key: "playFromBottom"}), command: "playall-bottom"},
			{label: $L({value: "Download New Episodes", key: "downloadNewEpisodes"}), command: "download-new"},
			{label: $L({value: "Mark Visible as New", key: "markVisibleNew"}), command: "visible-new"},
			{label: $L({value: "Mark Visible as Old", key: "markVisibleOld"}), command: "visible-old"}
		], this.titleChoice.bind(this), this.feed ? this.feed.title : "");
	},

	titleChoice: function(command) {
		var i;
		switch (command) {
			case "playall-top": this.playFrom(false); break;
			case "playall-bottom": this.playFrom(true); break;
			case "download-new":
				for (i = 0; i < this.items.length; ++i) {
					var e = this.items[i];
					if (!e.downloading && !e.downloaded && !e.listened) {
						e.download(true);
					}
				}
				break;
			case "visible-new":
				for (i = 0; i < this.items.length; ++i) { this.items[i].setUnlistened(); }
				this.filterEpisodes();
				break;
			case "visible-old":
				for (i = 0; i < this.items.length; ++i) { this.items[i].setListened(); }
				this.filterEpisodes();
				break;
		}
	},

	prevFeed: function() { this.stepFeed(-1); },
	nextFeed: function() { this.stepFeed(1); },

	stepFeed: function(dir) {
		if (!this.feed) { return; }
		var idx = feedModel.items.indexOf(this.feed);
		if (idx < 0) { return; }
		idx = (idx + dir + feedModel.items.length) % feedModel.items.length;
		this.setFeed(feedModel.items[idx]);
	},

	filterClick: function() {
		var self = this;
		var items = this.viewFilters.map(function(f) {
			return {
				label: (self.feed && self.feed.viewFilter === f.value) ? "✓ " + f.label : f.label,
				command: f.value
			};
		});
		this.$.filterPopup.show(items, this.filterChoice.bind(this), $L("View"));
	},

	filterChoice: function(value) {
		if (!this.feed) { return; }
		this.feed.viewFilter = value;
		DB.saveFeed(this.feed, undefined, undefined, true);
		this.filterEpisodes(true);
	},

	toggleSearch: function() {
		var showing = !this.$.searchBox.getShowing();
		this.$.searchBox.setShowing(showing);
		if (showing) {
			this.$.searchBox.forceFocus();
		} else {
			this.filterText = "";
			this.$.searchBox.setValue("");
			this.filterEpisodes(true);
		}
	},

	searchChanged: function(inSender) {
		this.filterText = inSender.getValue() || "";
		enyo.job("epFilter", this.filterEpisodes.bind(this, true), 200);
	},

	refreshClick: function() {
		if (this.feed && !this.feed.updating) {
			this.feed.update();
		}
	},

	backClick: function() {
		this.doBack();
	},

	// ---- bus reactions -----------------------------------------------------

	busEvent: function(event) {
		if (!this.feed) { return; }
		switch (event.type) {
			case "feedEpisodesUpdated":
				if (event.feed === this.feed) {
					enyo.job("epListRefresh", this.filterEpisodes.bind(this), 250);
				}
				break;
			case "episodeUpdated":
				if (event.episode && event.episode.feedObject === this.feed) {
					enyo.job("epListRefresh", this.filterEpisodes.bind(this), 250);
				}
				break;
			case "downloadProgress":
				if (event.episode && event.episode.feedObject === this.feed) {
					enyo.job("epListProgress", this.$.list.refresh.bind(this.$.list), 500);
				}
				break;
		}
	}
});
