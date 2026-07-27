// Add / edit feed form, ported from addFeed-assistant.js. Validates the URL
// by fetching and parsing it (engine-side Feed.updateCheck) before saving.

enyo.kind({
	name: "DrPodder.AddFeedView",
	kind: enyo.VFlexBox,

	events: {
		onDone: ""      // ({feedAdded} | {feedChanged, feedIndex} | {} on cancel)
	},

	sortChoices: [
		{label: $L("date, newest first"), value: 0},
		{label: $L("date, oldest first"), value: 1},
		{label: $L("title"), value: 2},
		{label: $L("title, descending"), value: 3},
		{label: $L("title, numeric"), value: 5},
		{label: $L("path"), value: 6},
		{label: $L("path, descending"), value: 4},
		{label: $L("manual"), value: -1}
	],

	maxDownloadChoices: [
		{label: $L("Unlimited"), value: "0"},
		{label: "1", value: 1}, {label: "2", value: 2}, {label: "3", value: 3},
		{label: "5", value: 5}, {label: "10", value: 10}, {label: "20", value: 20}
	],

	components: [
		{kind: "PageHeader", components: [
			{name: "title", flex: 1, content: $L({value: "Add Feed", key: "addFeed"}), domStyles: {"font-weight": "bold"}},
			{name: "checkSpinner", kind: "Spinner", showing: false}
		]},
		{kind: "Scroller", flex: 1, components: [
			{name: "url", kind: "DrPodder.InputRow", label: $L("URL"), hint: "http://"},
			{name: "username", kind: "DrPodder.InputRow", label: $L("Username"), hint: $L("optional")},
			{name: "password", kind: "DrPodder.InputRow", label: $L("Password"), hint: $L("optional"), password: true},
			{name: "feedname", kind: "DrPodder.InputRow", label: $L("Name"), hint: $L("from feed")},
			{name: "albumArt", kind: "DrPodder.InputRow", label: $L("Album Art"), hint: $L("from feed")},
			{name: "autoDownload", kind: "DrPodder.ToggleRow", label: $L({value: "Auto-Download new episodes", key: "autoDownload"}), onChange: "autoDownloadChanged"},
			{name: "maxDownloads", kind: "DrPodder.PickerRow", label: $L({value: "Max downloads to keep", key: "maxDownloads"}), showing: false},
			{name: "autoDelete", kind: "DrPodder.ToggleRow", label: $L({value: "Auto-Delete played episodes", key: "autoDelete"}), value: true},
			{name: "hideFiles", kind: "DrPodder.ToggleRow", label: $L({value: "Hide episodes from webOS Player", key: "hideFiles"}), value: true},
			{name: "sorting", kind: "DrPodder.PickerRow", label: $L({value: "Episode order", key: "episodeOrder"}), value: 0},
			{name: "replacements", kind: "DrPodder.InputRow", label: $L("Replacements"),
				hint: $L("from,to,from,to")}
		]},
		{kind: "Toolbar", components: [
			{kind: "ToolButton", caption: $L("Cancel"), onclick: "cancelClick"},
			{kind: "Spacer"},
			{name: "btnDone", kind: "ToolButton", caption: $L("Done"), onclick: "doneClick"}
		]}
	],

	create: function() {
		this.inherited(arguments);
		this.$.sorting.setChoices(this.sortChoices);
		this.$.maxDownloads.setChoices(this.maxDownloadChoices);
		this.$.maxDownloads.setValue(1);
	},

	// feed==null -> new feed; prefill = {url, title} from search/deep link
	setFeed: function(feed, prefill) {
		this.feed = feed;
		this.newFeed = !feed;
		this.checkingFeed = false;
		this.$.title.setContent(this.newFeed ?
			$L({value: "Add Feed", key: "addFeed"}) :
			$L({value: "Edit Feed", key: "editFeed"}));

		this.$.url.setValue(feed ? feed.url : (prefill && prefill.url) || "");
		this.$.username.setValue(feed ? feed.username : "");
		this.$.password.setValue(feed ? feed.password : "");
		this.$.feedname.setValue(feed ? feed.title : (prefill && prefill.title) || "");
		this.$.albumArt.setValue(feed ? feed.albumArt : "");
		this.$.autoDownload.setValue(feed ? feed.autoDownload : false);
		this.$.maxDownloads.setValue(feed ? feed.maxDownloads : 1);
		this.$.maxDownloads.setShowing(feed ? !!feed.autoDownload : false);
		this.$.autoDelete.setValue(feed ? feed.autoDelete : true);
		this.$.hideFiles.setValue(feed ? !!feed.hideFromOS : true);
		this.$.sorting.setValue(feed ? feed.maxEpisodes : 0);
		this.$.replacements.setValue(feed ? feed.replacements : "");
	},

	autoDownloadChanged: function(inSender, value) {
		this.$.maxDownloads.setShowing(!!value);
	},

	updateFields: function() {
		var f = this.feed;
		if (this.$.feedname.getValue()) { f.title = this.$.feedname.getValue(); }
		if (this.$.albumArt.getValue()) { f.albumArt = this.$.albumArt.getValue(); }
		f.autoDownload = this.$.autoDownload.getValue();
		f.autoDelete = this.$.autoDelete.getValue();
		f.hideFromOS = this.$.hideFiles.getValue() ? 1 : 0;
		f.maxDownloads = this.$.maxDownloads.getValue();
		if (this.$.sorting.getValue() != f.maxEpisodes) {
			f.maxEpisodes = this.$.sorting.getValue();
			f.sortEpisodesAndPlaylists();
		}
		f.replacements = this.$.replacements.getValue() || "";
	},

	cancelClick: function() {
		this.doDone({});
	},

	// port of checkFeed()
	doneClick: function() {
		var url = this.$.url.getValue();
		if (!url) {
			Notify.banner($L({value: "No URL Entered", key: "noURL"}));
			this.doDone({});
			return;
		}
		if (this.checkingFeed) { return; }

		if (!this.newFeed && this.feed &&
			this.feed.url === url &&
			(this.feed.username || "") === (this.$.username.getValue() || "") &&
			(this.feed.password || "") === (this.$.password.getValue() || "")) {
			// URL unchanged: just a settings edit
			this.updateFields();
			DB.saveFeed(this.feed);
			this.doDone({feedChanged: true, feedIndex: feedModel.items.indexOf(this.feed)});
			return;
		}

		Notify.banner($L({value: "Checking feed URL", key: "checkFeedURL"}));
		// prepend http:// unless there's already a scheme
		if (/^[A-Za-z]{1,5}:/.test(url) === false) {
			url = "http://" + url.replace(/^\/{1,2}/, "");
			this.$.url.setValue(url);
		}
		this.check(url);
	},

	check: function(url) {
		url = (url || this.$.url.getValue()).replace(/^\/{1,2}/, "");
		var username = this.$.username.getValue();
		if (username) {
			url = url.replace("http://", "http://" +
				encodeURIComponent(username) + ":" +
				encodeURIComponent(this.$.password.getValue()) + "@");
		}

		this.checkingFeed = true;
		this.$.checkSpinner.show();

		Http.get(url, {
			timeout: 20000,
			onSuccess: this.checkSuccess.bind(this),
			onFailure: this.checkFailure.bind(this)
		});
	},

	checkSuccess: function(transport) {
		var location = transport.getHeader("Location");
		if (location) {
			this.checkingFeed = false;
			this.check(location);
			return;
		}

		if (!transport.status) {
			this.fail($L({value: "Invalid URL. Correct URL or Cancel", key: "invalidURL"}));
			return;
		}

		if (transport.responseXML === null && transport.responseText !== null) {
			transport.responseXML = new DOMParser().parseFromString(transport.responseText, "text/xml");
		}

		if (this.newFeed) {
			this.feed = Engine.createFeed();
			this.feed.url = this.$.url.getValue();
			this.feed.username = this.$.username.getValue();
			this.feed.password = this.$.password.getValue();
			this.feed.interval = 60000;
		} else {
			this.feed.url = this.$.url.getValue();
			this.feed.username = this.$.username.getValue();
			this.feed.password = this.$.password.getValue();
		}

		this.feed.gui = true;
		this.feed.updateCheck(transport, function(feedStatus) {
			this.feed.gui = false;
			this.checkingFeed = false;
			this.$.checkSpinner.hide();

			if (feedStatus < 0) {
				this.fail($L({value: "Invalid URL. Correct URL or Cancel", key: "invalidURL"}));
				return;
			}

			this.updateFields();
			var results = {};
			if (this.newFeed) {
				feedModel.items.push(this.feed);
				results.feedAdded = true;
				DB.saveFeed(this.feed);   // assigns the id and registers it
			} else {
				results.feedChanged = true;
				results.feedIndex = feedModel.items.indexOf(this.feed);
				DB.saveFeed(this.feed);
			}
			this.doDone(results);
		}.bind(this));
	},

	checkFailure: function(transport) {
		this.fail(transport.status === 0 ?
			$L({value: "Invalid URL or server not reachable . Server timeout. Correct URL or Cancel", key: "invalidURL"}) :
			$L({value: "Invalid URL. Correct URL or Cancel", key: "invalidURL"}));
	},

	fail: function(message) {
		this.checkingFeed = false;
		this.$.checkSpinner.hide();
		Notify.showError($L({value: "Error adding feed", key: "errorAddingFeed"}), message);
	}
});
