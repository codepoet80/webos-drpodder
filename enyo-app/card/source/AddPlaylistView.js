// Add / edit a dynamic playlist (drPodder:// URL), ported from
// addPlaylist-assistant.js. Membership is a checkbox list of real feeds;
// empty membership means "all feeds".

enyo.kind({
	name: "DrPodder.AddPlaylistView",
	kind: enyo.VFlexBox,

	events: {
		onDone: ""
	},

	components: [
		{kind: "PageHeader", components: [
			{name: "title", flex: 1, content: $L({value: "Dynamic Playlist", key: "dynamicPlaylist"}), domStyles: {"font-weight": "bold"}}
		]},
		{kind: "Scroller", flex: 1, components: [
			{name: "feedname", kind: "DrPodder.InputRow", label: $L("Name"), hint: $L("required")},
			{name: "includeAll", kind: "DrPodder.ToggleRow", label: $L({value: "Include all feeds", key: "includeAllFeeds"}), value: true, onChange: "includeAllChanged"},
			{name: "sorting", kind: "DrPodder.PickerRow", label: $L({value: "Episode order", key: "episodeOrder"}), value: 0},
			{name: "feedList", showing: false, style: "padding: 4px 0;"}
		]},
		{kind: "Toolbar", components: [
			{kind: "ToolButton", caption: $L("Cancel"), onclick: "cancelClick"},
			{kind: "Spacer"},
			{kind: "ToolButton", caption: $L("Done"), onclick: "doneClick"}
		]}
	],

	create: function() {
		this.inherited(arguments);
		this.$.sorting.setChoices(DrPodder.AddFeedView.prototype.sortChoices);
	},

	setFeed: function(feed) {
		this.feed = feed;
		this.newFeed = !feed;
		this.selected = {};

		this.$.title.setContent(this.newFeed ?
			$L({value: "Dynamic Playlist", key: "dynamicPlaylist"}) :
			$L({value: "Edit Playlist", key: "editPlaylist"}));
		this.$.feedname.setValue(feed ? feed.title : "");
		this.$.sorting.setValue(feed ? feed.maxEpisodes : 0);

		var includeAll = !feed || !feed.feedIds || feed.feedIds.length === 0;
		if (feed && feed.feedIds) {
			for (var i = 0; i < feed.feedIds.length; i++) {
				this.selected[feed.feedIds[i]] = true;
			}
		}
		this.$.includeAll.setValue(includeAll);
		this.buildFeedList();
		this.$.feedList.setShowing(!includeAll);
	},

	includeAllChanged: function(inSender, value) {
		this.$.feedList.setShowing(!value);
	},

	buildFeedList: function() {
		var container = this.$.feedList;
		container.destroyControls();
		for (var i = 0; i < feedModel.items.length; i++) {
			var f = feedModel.items[i];
			if (f.playlist) { continue; }
			container.createComponent({
				kind: "DrPodder.ToggleRow",
				label: f.title || $L("Untitled"),
				value: !!this.selected[f.id],
				pFeedId: f.id,
				onChange: "memberToggled",
				owner: this
			});
		}
		if (container.hasNode()) { container.render(); }
	},

	memberToggled: function(inSender, value) {
		if (value) { this.selected[inSender.pFeedId] = true; }
		else { delete this.selected[inSender.pFeedId]; }
	},

	cancelClick: function() {
		this.doDone({});
	},

	doneClick: function() {
		var name = this.$.feedname.getValue();
		if (!name) {
			Notify.banner($L("Please enter a name."));
			return;
		}

		var feedIds = [];
		if (!this.$.includeAll.getValue()) {
			for (var id in this.selected) {
				if (this.selected.hasOwnProperty(id)) { feedIds.push(id); }
			}
		}

		var f = this.feed;
		if (this.newFeed) {
			f = this.feed = Engine.createFeed();
			feedModel.items.push(f);
		}
		f.title = name;
		f.albumArt = f.albumArt || "images/playlist-icon.png";
		f.maxEpisodes = this.$.sorting.getValue();
		f.url = "drPodder://" + feedIds.join(",");

		Engine.rebuildPlaylist(f);
		DB.saveFeed(f);
		this.doDone(this.newFeed ? {feedAdded: true} : {feedChanged: true});
	}
});
