// Player view: a remote control for the engine's PlayerEngine. Ported look
// and behaviors from episodeDetails-assistant.js; all audio state lives in
// the engine window and is polled here (timeupdate is unreliable on webOS).

enyo.kind({
	name: "DrPodder.PlayerView",
	kind: enyo.VFlexBox,

	events: {
		onBack: ""
	},

	components: [
		{kind: "PageHeader", components: [
			{name: "headerTitle", flex: 1, content: "drPodder",
				domStyles: {"white-space": "nowrap", "overflow": "hidden", "text-overflow": "ellipsis"}},
			{name: "btnSleep", kind: "ToolButton", caption: "Zz", onclick: "sleepClick"},
			{name: "btnMore", kind: "ToolButton", caption: "⋯", onclick: "moreClick"}
		]},
		{name: "scroller", kind: "Scroller", flex: 1, components: [
			{name: "art", className: "dp-player-art"},
			{name: "epTitle", className: "dp-player-title"},
			{name: "feedTitle", className: "dp-player-feed"},
			{name: "status", className: "dp-player-status"},
			{name: "sleepLabel", className: "dp-sleep-timer"},
			{name: "seekArea", style: "padding: 6px 14px;", components: [
				{name: "seekTrack", style: "position: relative; height: 14px; background: #333; border-radius: 7px;",
					onclick: "seekTap", components: [
					{name: "seekBuffered", style: "position: absolute; left: 0; top: 0; height: 14px; width: 0%; background: #555; border-radius: 7px;"},
					{name: "seekFill", style: "position: absolute; left: 0; top: 0; height: 14px; width: 0%; background: #4a9fe0; border-radius: 7px;"}
				]}
			]},
			{name: "times", className: "dp-player-times", layoutKind: "HFlexLayout", components: [
				{name: "timeCurrent", content: "00:00"},
				{kind: "Spacer"},
				{name: "timeRemain", content: "00:00"}
			]},
			{name: "description", className: "dp-player-description", allowHtml: true}
		]},
		{kind: "Toolbar", components: [
			{name: "btnBack", kind: "GrabButton", onclick: "backClick"},
			{kind: "Spacer"},
			{name: "btnRew60", kind: "ToolButton", caption: "-60", onclick: "rew60"},
			{name: "btnRew20", kind: "ToolButton", caption: "-20", onclick: "rew20"},
			{name: "btnPlay", kind: "ToolButton", caption: "▶", onclick: "playPauseClick"},
			{name: "btnFwd20", kind: "ToolButton", caption: "+20", onclick: "fwd20"},
			{name: "btnFwd60", kind: "ToolButton", caption: "+60", onclick: "fwd60"},
			{kind: "Spacer"}
		]},
		{name: "sleepPopup", kind: "DrPodder.ActionPopup"},
		{name: "morePopup", kind: "DrPodder.ActionPopup"}
	],

	create: function() {
		this.inherited(arguments);
		this.episode = null;
		this.pollId = null;
		this.statusIter = 2;
		this.statusTimerId = null;
	},

	// ---- lifecycle ---------------------------------------------------------

	setEpisode: function(episode) {
		this.episode = episode;
		this.$.epTitle.setContent(episode.title || "");
		this.$.feedTitle.setContent(episode.feedObject ? (episode.feedObject.title || "") : "");
		this.$.headerTitle.setContent(episode.title || "drPodder");
		this.$.art.applyStyle("background-image", "url(" + artUrl(episode.albumArt, 320) + ")");
		this.$.description.setContent("");
		this.loadDescription(episode);
		this.updateProgress();
	},

	loadDescription: function(episode) {
		var self = this;
		if (episode.description) {
			this.$.description.setContent(episode.description);
		} else if (episode.id !== undefined && episode.id !== null) {
			DB.getEpisodeDescription(episode, function(desc) {
				if (self.episode === episode) {
					self.$.description.setContent(desc || "");
				}
			});
		}
	},

	activated: function() {
		this.startPolling();
	},

	deactivated: function() {
		this.stopPolling();
	},

	startPolling: function() {
		if (!this.pollId) {
			this.pollId = window.setInterval(this.updateProgress.bind(this), 500);
		}
		this.updateProgress();
	},

	stopPolling: function() {
		if (this.pollId) {
			window.clearInterval(this.pollId);
			this.pollId = null;
		}
	},

	// ---- progress ----------------------------------------------------------

	updateProgress: function() {
		var p = Player.getProgress();
		var s = Player.getStatus();

		this.$.seekFill.applyStyle("width", Math.round(100 * (p.currentPer || 0)) + "%");
		this.$.seekBuffered.applyStyle("width", Math.round(100 * (p.progressEnd || 0)) + "%");
		this.$.timeCurrent.setContent(Util.formatTime(p.current));
		this.$.timeRemain.setContent("-" + Util.formatTime(p.remain));
		this.$.btnPlay.setCaption(s.playing ? "❚❚" : "▶");
	},

	seekTap: function(inSender, inEvent) {
		var node = this.$.seekTrack.hasNode();
		if (!node) { return; }
		var rect = node.getBoundingClientRect();
		var frac = (inEvent.clientX - rect.left) / rect.width;
		frac = Math.max(0, Math.min(1, frac));
		var p = Player.getProgress();
		if (p.duration) {
			Player.seekTo(frac * p.duration);
		}
	},

	// ---- transport ---------------------------------------------------------

	playPauseClick: function() {
		Player.togglePlay();
		this.updateProgress();
	},

	rew60: function() { Player.skip(-60); },
	rew20: function() { Player.skip(-20); },
	fwd20: function() { Player.skip(20); },
	fwd60: function() { Player.skip(60); },

	backClick: function() {
		this.doBack();
	},

	moreClick: function() {
		if (!this.episode) { return; }
		var items = [
			{label: $L({value: "Share Episode", key: "shareEpisode"}), command: "share"},
			{label: $L({value: "Play in webOS Player", key: "playExternal"}), command: "external"}
		];
		if (this.episode.isDeletable()) {
			items.push({label: $L("Delete Download"), command: "delete"});
		} else if (this.episode.isDownloadable()) {
			items.push({label: $L("Download"), command: "download"});
		}
		items.push({label: $L({value: "Report a Problem", key: "reportProblem"}), command: "report"});
		this.$.morePopup.show(items, this.moreChoice.bind(this), this.episode.title);
	},

	moreChoice: function(command) {
		var e = this.episode;
		switch (command) {
			case "share": Engine.shareEpisode(e); break;
			case "external":
				Player.pause();
				Engine.playExternal(e);
				break;
			case "delete": e.setListened(); e.deleteFile(); break;
			case "download": e.download(); break;
			case "report":
				Engine.reportProblem("Episode Information: <br/>" +
					"Title: " + e.title + "<br/>" +
					"Enclosure: " + e.enclosure + "<br/>" +
					"Type: " + e.type + "<br/>" +
					"File: " + e.file + "<br/><br/>" +
					"Feed Information:<br/>" +
					"URL: " + e.feedObject.url + "<br/>");
				break;
		}
	},

	// ---- sleep timer -------------------------------------------------------

	sleepClick: function() {
		this.$.sleepPopup.show([
			{label: $L("Off"), command: "0"},
			{label: "30 " + $L("seconds"), command: "30"},
			{label: "5 " + $L("minutes"), command: "300"},
			{label: "10 " + $L("minutes"), command: "600"},
			{label: "20 " + $L("minutes"), command: "1200"},
			{label: "30 " + $L("minutes"), command: "1800"},
			{label: "45 " + $L("minutes"), command: "2700"},
			{label: "60 " + $L("minutes"), command: "3600"}
		], this.sleepChoice.bind(this), $L({value: "Sleep Timer", key: "sleepTimer"}));
	},

	sleepChoice: function(command) {
		var secs = parseInt(command, 10);
		if (secs === 0) {
			Player.sleepTimerStop();
		} else {
			Player.sleepTimerStart(secs);
		}
	},

	// ---- status ------------------------------------------------------------

	setStatusMessage: function(message) {
		this.statusMessage = message;
		if (message) {
			if (!this.statusTimerId) {
				this.statusTimerId = window.setInterval(this.statusTick.bind(this), 400);
			}
		} else {
			if (this.statusTimerId) {
				window.clearInterval(this.statusTimerId);
				this.statusTimerId = null;
			}
			this.$.status.setContent("");
		}
	},

	statusTick: function() {
		var dots = "";
		if (Math.abs(this.statusIter - 2) === 1) { dots = " . "; }
		else if (Math.abs(this.statusIter - 2) === 2) { dots = " . . "; }
		this.statusIter = (this.statusIter + 1) % 4;
		this.$.status.setContent(dots + (this.statusMessage || "") + dots);
	},

	// ---- bus reactions -----------------------------------------------------

	busEvent: function(event) {
		switch (event.type) {
			case "playerStatus":
				this.setStatusMessage(event.message);
				break;
			case "playEvent":
			case "pauseEvent":
				this.updateProgress();
				break;
			case "playerLoaded":
				// playlist advanced in the engine: show the new episode
				if (event.episode && event.episode !== this.episode) {
					this.setEpisode(event.episode);
				}
				break;
			case "sleepTimer":
				if (event.remaining > 0) {
					var m = Math.floor(event.remaining / 60), s = event.remaining % 60;
					this.$.sleepLabel.setContent($L({value: "Sleep Timer", key: "sleepTimer"}) + ": " +
						(m < 10 ? "0" + m : m) + ":" + (s < 10 ? "0" + s : s));
				} else {
					this.$.sleepLabel.setContent("");
				}
				break;
			case "endEvent":
				// queue finished: leave the player
				this.doBack();
				break;
		}
	}
});
