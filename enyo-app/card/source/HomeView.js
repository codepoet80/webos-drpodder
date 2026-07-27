// Home view: the podcast grid (the re-imagined feedList scene). A classic
// list mode is kept as a preference toggle. Feed data lives in the engine
// window (enyo.application.feedModel).

enyo.kind({
	name: "DrPodder.HomeView",
	kind: enyo.VFlexBox,

	events: {
		onFeedSelected: "",       // (feed)
		onAddAction: "",          // (command) add-menu choice
		onMenuAction: ""          // (command, feed) feed context menu choice
	},

	components: [
		{kind: "PageHeader", components: [
			{content: "drPodder", flex: 1, domStyles: {"font-weight": "bold"}},
			{name: "updatingSpinner", kind: "Spinner", showing: false},
			{name: "searchInput", kind: "Input", hint: $L("Filter feeds..."), showing: false,
				flex: 1, onkeyup: "searchChanged"},
			{name: "btnSearch", kind: "IconButton", icon: "../images/rss-menu.png", onclick: "toggleSearch"}
		]},
		{name: "scroller", kind: "Scroller", flex: 1, components: [
			{name: "grid", className: "dp-grid"},
			{name: "empty", className: "dp-empty", showing: false,
				content: $L("No podcasts yet. Use Add to subscribe to a feed.")}
		]},
		{kind: "Toolbar", components: [
			{kind: "GrabButton"},
			{name: "btnAdd", kind: "ToolButton", caption: "+", onclick: "addClick"},
			{kind: "Spacer"},
			{name: "btnView", kind: "ToolButton", caption: $L("View"), onclick: "toggleViewMode"},
			{name: "btnRefresh", kind: "ToolButton", caption: $L("Refresh"), onclick: "refreshClick"}
		]},
		{name: "addPopup", kind: "DrPodder.ActionPopup"},
		{name: "feedPopup", kind: "DrPodder.ActionPopup"}
	],

	create: function() {
		this.inherited(arguments);
		this.filterText = "";
	},

	// ---- rendering --------------------------------------------------------

	rebuild: function() {
		var grid = this.$.grid;
		grid.destroyControls();

		var filter = this.filterText.toLowerCase();
		var shown = 0;
		var feeds = feedModel.items;
		var gridMode = Prefs.gridView;

		grid.setClassName(gridMode ? "dp-grid" : "");

		for (var i = 0; i < feeds.length; i++) {
			var feed = feeds[i];
			if (filter && (!feed.title || feed.title.toLowerCase().indexOf(filter) < 0)) {
				continue;
			}
			shown++;
			if (gridMode) {
				this.createTile(grid, feed, i);
			} else {
				this.createRow(grid, feed, i);
			}
		}
		this.$.empty.setShowing(shown === 0 && !filter);
		grid.render();
	},

	createTile: function(container, feed, index) {
		var art = artUrl(feed.albumArt, 160);
		var tile = container.createComponent({
			className: "dp-tile" + (feed.updating ? " dp-tile-updating" : ""),
			feedIndex: index,
			onclick: "tileClick",
			onmousehold: "tileHold",
			owner: this,
			components: [
				{className: "dp-tile-art", domStyles: {"background-image": "url(" + art + ")"}},
				{className: "dp-tile-title", content: feed.title || $L("Untitled"), allowHtml: false}
			]
		});
		if (feed.numNew > 0) {
			tile.createComponent({className: "dp-tile-badge", content: "" + feed.numNew, owner: this});
		}
		if (feed.downloading) {
			tile.createComponent({className: "dp-tile-downloading", owner: this});
		}
		return tile;
	},

	createRow: function(container, feed, index) {
		var art = artUrl(feed.albumArt, 48);
		var details = Prefs.simple ? "" : (feed.details || "");
		return container.createComponent({
			kind: "Item", className: "dp-feedrow", layoutKind: "HFlexLayout", align: "center",
			feedIndex: index,
			onclick: "tileClick",
			onmousehold: "tileHold",
			owner: this,
			components: [
				{className: "dp-feedrow-art", domStyles: {"background-image": "url(" + art + ")"}},
				{layoutKind: "VFlexLayout", flex: 1, components: [
					{className: "dp-feedrow-title", content: feed.title || $L("Untitled")},
					{className: "dp-feedrow-details", content: details}
				]},
				{content: feed.numNew ? ("" + feed.numNew) : "", className: "dp-tile-badge",
					domStyles: {position: "static", display: feed.numNew ? "inline-block" : "none"}}
			]
		});
	},

	// ---- interactions ------------------------------------------------------

	tileClick: function(inSender) {
		var feed = feedModel.items[inSender.feedIndex];
		if (feed) {
			if (this.holdFired) {
				this.holdFired = false;
				return;
			}
			this.doFeedSelected(feed);
		}
	},

	tileHold: function(inSender) {
		var feed = feedModel.items[inSender.feedIndex];
		if (!feed) { return; }
		this.holdFired = true;
		var items = [
			{label: $L("Update Feed"), command: "update-feed"},
			{label: $L({value: "Mark All as Old", key: "markAllOld"}), command: "markall-old"},
			{label: $L({value: "Mark All as New", key: "markAllNew"}), command: "markall-new"},
			{label: $L("Download New Episodes"), command: "download-new"},
			{label: $L("Edit Feed"), command: "edit-feed"},
			{label: $L("Delete Feed"), command: "delete-feed", className: "enyo-button-negative"}
		];
		if (feed.playlist || feed.isLocalMedia) {
			// no downloads for pseudo-feeds
			items = items.filter(function(it) { return it.command !== "download-new"; });
		}
		this.$.feedPopup.show(items, this.feedMenuChoice.bind(this, feed), feed.title);
	},

	feedMenuChoice: function(feed, command) {
		this.doMenuAction(command, feed);
	},

	addClick: function() {
		this.$.addPopup.show([
			{label: $L({value: "Search Directory", key: "searchDirectory"}), command: "add-search"},
			{label: $L({value: "Add Feed URL", key: "addFeedURL"}), command: "add-url"},
			{label: $L({value: "Add Default Feeds", key: "addDefaultFeeds"}), command: "add-defaults"},
			{label: $L({value: "Add Local Media", key: "addLocalMedia"}), command: "add-local"},
			{label: $L({value: "Dynamic Playlist", key: "dynamicPlaylist"}), command: "add-playlist"}
		], this.addChoice.bind(this), $L("Add"));
	},

	addChoice: function(command) {
		this.doAddAction(command);
	},

	refreshClick: function() {
		if (!feedModel.updatingFeeds) {
			feedModel.updateFeeds();
		}
	},

	toggleViewMode: function() {
		Prefs.gridView = !Prefs.gridView;
		DB.writePrefs();
		this.rebuild();
	},

	toggleSearch: function() {
		var showing = !this.$.searchInput.getShowing();
		this.$.searchInput.setShowing(showing);
		if (showing) {
			this.$.searchInput.forceFocus();
		} else {
			this.filterText = "";
			this.$.searchInput.setValue("");
			this.rebuild();
		}
	},

	searchChanged: function(inSender) {
		this.filterText = inSender.getValue() || "";
		enyo.job("homeFilter", this.rebuild.bind(this), 200);
	},

	// ---- bus reactions -----------------------------------------------------

	busEvent: function(event) {
		switch (event.type) {
			case "feedUpdated":
				enyo.job("homeRebuild", this.rebuild.bind(this), 250);
				break;
			case "feedsUpdating":
				this.$.updatingSpinner.setShowing(!!event.value);
				break;
		}
	}
});
