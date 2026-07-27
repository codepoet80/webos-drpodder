// Add / edit a "local media" pseudo-feed (media:// URL grammar), ported from
// addLocal-assistant.js. The filter grammar is the on-disk format:
//   media://title&&path | media://title||path | media://title

enyo.kind({
	name: "DrPodder.AddLocalView",
	kind: enyo.VFlexBox,

	events: {
		onDone: ""
	},

	components: [
		{kind: "PageHeader", components: [
			{name: "title", flex: 1, content: $L({value: "Add Local Media", key: "addLocalMedia"}), domStyles: {"font-weight": "bold"}}
		]},
		{kind: "Scroller", flex: 1, components: [
			{name: "feedname", kind: "DrPodder.InputRow", label: $L("Name"), hint: $L("required")},
			{name: "titleFilter", kind: "DrPodder.InputRow", label: $L({value: "Title contains", key: "titleFilter"}), hint: $L("optional")},
			{name: "mode", kind: "DrPodder.PickerRow", label: $L({value: "Combine filters", key: "filterMode"}), value: "and"},
			{name: "pathFilter", kind: "DrPodder.InputRow", label: $L({value: "Path contains", key: "pathFilter"}), hint: $L("optional")},
			{name: "includeOwn", kind: "DrPodder.ToggleRow", label: $L({value: "Include drPodder's own files", key: "includeOwnFiles"}), value: true},
			{name: "sorting", kind: "DrPodder.PickerRow", label: $L({value: "Episode order", key: "episodeOrder"}), value: 0}
		]},
		{kind: "Toolbar", components: [
			{kind: "ToolButton", caption: $L("Cancel"), onclick: "cancelClick"},
			{kind: "Spacer"},
			{kind: "ToolButton", caption: $L("Done"), onclick: "doneClick"}
		]}
	],

	create: function() {
		this.inherited(arguments);
		this.$.mode.setChoices([
			{label: $L("AND (both must match)"), value: "and"},
			{label: $L("OR (either matches)"), value: "or"}
		]);
		this.$.sorting.setChoices(DrPodder.AddFeedView.prototype.sortChoices);
	},

	setFeed: function(feed) {
		this.feed = feed;
		this.newFeed = !feed;
		this.$.title.setContent(this.newFeed ?
			$L({value: "Add Local Media", key: "addLocalMedia"}) :
			$L({value: "Edit Local Media", key: "editLocalMedia"}));
		this.$.feedname.setValue(feed ? feed.title : "");
		this.$.titleFilter.setValue(feed ? feed.titleFilterExp : "");
		this.$.pathFilter.setValue(feed ? feed.pathFilterExp : "");
		this.$.mode.setValue(feed && feed.filterMode === "or" ? "or" : "and");
		this.$.includeOwn.setValue(feed ? !!feed.hideFromOS : true);
		this.$.sorting.setValue(feed ? feed.maxEpisodes : 0);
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
		var titleExp = this.$.titleFilter.getValue() || "";
		var pathExp = this.$.pathFilter.getValue() || "";

		var f = this.feed;
		if (this.newFeed) {
			f = this.feed = Engine.createFeed();
			feedModel.items.push(f);
		}
		f.title = name;
		f.isLocalMedia = true;
		f.playlist = false;
		f.albumArt = f.albumArt || "images/localmedia-icon.png";
		f.titleFilterExp = titleExp;
		f.pathFilterExp = pathExp;
		// filterMode collapses when one side is empty, like the Mojo grammar
		var mode = this.$.mode.getValue();
		if (titleExp.length === 0 && pathExp.length === 0) { mode = "none"; }
		else if (titleExp.length === 0) { mode = "path"; }
		else if (pathExp.length === 0) { mode = "title"; }
		f.filterMode = mode;
		f.hideFromOS = this.$.includeOwn.getValue() ? 1 : 0;
		f.maxEpisodes = this.$.sorting.getValue();

		DB.saveFeed(f, undefined, function() {
			f.update();
		});
		this.doDone(this.newFeed ? {feedAdded: true} : {feedChanged: true});
	}
});
