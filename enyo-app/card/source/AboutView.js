// About / help view, ported from about-assistant.js + support-info.js.

enyo.kind({
	name: "DrPodder.AboutView",
	kind: enyo.VFlexBox,

	events: {
		onBack: ""
	},

	components: [
		{kind: "PageHeader", components: [
			{content: $L("About"), flex: 1, domStyles: {"font-weight": "bold"}}
		]},
		{kind: "Scroller", flex: 1, components: [
			{style: "text-align: center; padding: 16px;", components: [
				{kind: "Image", src: "../icon.png"},
				{content: "drPodder Redux", style: "font-size: 20px; font-weight: bold; padding-top: 8px;"},
				{name: "version", content: "", className: "dp-feedrow-details"},
				{content: "webOS Archive", className: "dp-feedrow-details"}
			]},
			{kind: "HtmlContent", style: "padding: 0 16px;", content:
				"<p>A podcast player for webOS, originally by <b>drnull</b>, restored and " +
				"re-imagined in Enyo by the <b>webOS Archive</b>.</p>" +
				"<p>Podcast directory, tiny feeds, and Pocket Casts sync are provided by the " +
				"webOS Archive Podcast Service.</p>"},
			{layoutKind: "VFlexLayout", align: "center", style: "padding: 8px;", components: [
				{kind: "Button", caption: $L("Website"), onclick: "openSite", style: "min-width: 200px; margin: 4px;"},
				{kind: "Button", caption: $L("Help"), onclick: "openHelp", style: "min-width: 200px; margin: 4px;"},
				{kind: "Button", caption: $L({value: "Report a Problem", key: "reportProblem"}), onclick: "report", style: "min-width: 200px; margin: 4px;"}
			]}
		]},
		{kind: "Toolbar", components: [
			{kind: "GrabButton", onclick: "backClick"},
			{kind: "Spacer"}
		]}
	],

	create: function() {
		this.inherited(arguments);
		this.$.version.setContent("v2.0.0 (Enyo)");
	},

	openSite: function() {
		Engine.openURL("http://www.webosarchive.org/drpodder");
	},

	openHelp: function() {
		Engine.openURL("http://www.webosarchive.org/drpodder/help");
	},

	report: function() {
		Engine.reportProblem("");
	},

	backClick: function() {
		this.doBack();
	}
});
