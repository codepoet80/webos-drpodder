// Directory search view, ported from feedSearch-assistant.js +
// feedDetail-assistant.js (the detail card becomes a popup here). Tiny/Full
// proxy selection and the tiny.php URL construction are identical to Mojo.

enyo.kind({
	name: "DrPodder.FeedSearchView",
	kind: enyo.VFlexBox,

	events: {
		onBack: "",
		onFeedPicked: ""      // ({url, title})
	},

	components: [
		{kind: "PageHeader", components: [
			{content: $L({value: "Search Directory", key: "searchDirectory"}), flex: 1, domStyles: {"font-weight": "bold"}},
			{name: "spinner", kind: "Spinner", showing: false}
		]},
		{kind: enyo.HFlexBox, style: "padding: 4px 10px;", components: [
			{name: "keyword", kind: "Input", flex: 1, hint: $L("Search for podcasts..."), onkeyup: "keywordKey"},
			{kind: "Button", caption: $L("Go"), onclick: "searchClick"}
		]},
		{name: "feedType", kind: "DrPodder.PickerRow", label: $L({value: "Feed Type", key: "feedType"}), value: "tiny"},
		{name: "maxEpisodes", kind: "DrPodder.PickerRow", label: $L({value: "Max Episodes", key: "maxEpisodes"}), value: 25},
		{name: "scroller", kind: "Scroller", flex: 1, components: [
			{name: "results"}
		]},
		{kind: "Toolbar", components: [
			{kind: "GrabButton", onclick: "backClick"},
			{kind: "Spacer"}
		]},
		{name: "detailPopup", kind: "Popup", scrim: true, modal: true, layoutKind: "VFlexLayout",
			style: "width: 360px; max-width: 94%;", components: [
			{name: "detailTitle", className: "dp-popup-title"},
			{name: "detailScroller", kind: "BasicScroller", style: "max-height: 260px;", components: [
				{name: "detailBody", kind: "HtmlContent", style: "padding: 4px 8px;"}
			]},
			{layoutKind: "HFlexLayout", pack: "center", components: [
				{kind: "Button", caption: $L("Subscribe"), onclick: "detailSubscribe"},
				{kind: "Button", caption: $L("Close"), onclick: "detailClose"}
			]}
		]}
	],

	create: function() {
		this.inherited(arguments);
		this.resultsData = [];
		this.$.feedType.setChoices([
			{label: $L("Tiny (proxied)"), value: "tiny"},
			{label: $L("Full (direct)"), value: "full"}
		]);
		this.$.maxEpisodes.setChoices([
			{label: "10", value: 10}, {label: "25", value: 25}, {label: "50", value: 50},
			{label: "100", value: 100}, {label: "200", value: 200}
		]);
	},

	activated: function() {
		this.$.keyword.forceFocus();
	},

	keywordKey: function(inSender, inEvent) {
		if (inEvent && inEvent.keyCode === 13) {
			this.searchClick();
		}
	},

	searchClick: function() {
		var keyword = this.$.keyword.getValue();
		if (!keyword) { return; }
		this.$.spinner.show();
		this.$.results.destroyControls();
		this.$.results.render();
		DirectoryService.search(keyword, this.gotResults.bind(this));
	},

	gotResults: function(results) {
		this.$.spinner.hide();
		this.resultsData = results || [];
		var container = this.$.results;
		container.destroyControls();

		if (this.resultsData.length === 0) {
			container.createComponent({className: "dp-empty",
				content: $L({value: "Please try a different keyword, or ask the service provider to add your feed.", key: "tryDifferentKeyword"}),
				owner: this});
		}
		for (var i = 0; i < this.resultsData.length; i++) {
			var r = this.resultsData[i];
			container.createComponent({
				kind: "Item", layoutKind: "HFlexLayout", align: "center", resultIndex: i,
				onclick: "resultClick", owner: this, style: "padding: 8px 10px;",
				components: [
					{layoutKind: "VFlexLayout", flex: 1, components: [
						{content: r.title, style: "font-weight: bold;"},
						{content: r.category || "", className: "dp-feedrow-details"}
					]},
					{kind: "Button", caption: $L("Info"), resultIndex: i, onclick: "infoClick"}
				]
			});
		}
		container.render();
	},

	resultClick: function(inSender) {
		var r = this.resultsData[inSender.resultIndex];
		if (!r) { return; }
		this.pickFeed(r);
	},

	// tiny.php URL construction, identical to the Mojo app
	buildURL: function(actionType) {
		var urlBase = DirectoryService.directoryURLBase;
		var urlTest = urlBase.split("://");
		if (urlTest[urlTest.length - 1].indexOf("/") != -1) {
			urlBase = urlBase.substring(0, urlBase.length - 1);
		}
		return urlBase + "/" + actionType + ".php";
	},

	base64UrlEncode: function(url) {
		url = btoa(url);
		url = url.replace(/\+/g, '-');
		url = url.replace(/\//g, "_");
		return url;
	},

	pickFeed: function(r) {
		var url = r.url;
		if (this.$.feedType.getValue() === "tiny") {
			url = this.buildURL("tiny") + "?url=" + this.base64UrlEncode(r.url) +
				"&max=" + this.$.maxEpisodes.getValue();
		}
		this.doFeedPicked({url: url, title: r.title});
	},

	infoClick: function(inSender) {
		var r = this.resultsData[inSender.resultIndex];
		if (!r) { return true; }
		this.detailResult = r;
		this.$.detailTitle.setContent(r.title || "");
		this.$.detailBody.setContent($L("Loading") + "...");
		this.$.detailPopup.openAtCenter();
		DirectoryService.getDetail(r.url, this.gotDetail.bind(this));
		return true;
	},

	gotDetail: function(detail) {
		if (!detail) {
			this.$.detailBody.setContent($L("No details available."));
			return;
		}
		enyo.application.currentShareURL = detail.url;
		var body = "";
		if (detail.imageurl) {
			body += "<img src='" + detail.imageurl + "' style='float:left;max-width:80px;max-height:80px;margin:0 8px 4px 0;'/>";
		}
		body += (detail.description || "") + "<br style='clear:both'/>";
		if (detail.author) { body += "<br/><b>" + $L("Author") + ":</b> " + detail.author; }
		if (detail.category) { body += "<br/><b>" + $L("Category") + ":</b> " + detail.category; }
		this.$.detailBody.setContent(body);
	},

	detailSubscribe: function() {
		this.$.detailPopup.close();
		if (this.detailResult) {
			this.pickFeed(this.detailResult);
		}
	},

	detailClose: function() {
		this.$.detailPopup.close();
	},

	backClick: function() {
		this.doBack();
	}
});
