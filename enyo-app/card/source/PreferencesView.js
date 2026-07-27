// Preferences view, ported from preferences-assistant.js. Same pref keys and
// defaults (see data/prefs.js); changes apply immediately and re-arm the
// update alarm on exit, like the Mojo scene did.

enyo.kind({
	name: "DrPodder.PreferencesView",
	kind: enyo.VFlexBox,

	events: {
		onBack: ""
	},

	components: [
		{kind: "PageHeader", components: [
			{content: $L("Preferences"), flex: 1, domStyles: {"font-weight": "bold"}}
		]},
		{kind: "Scroller", flex: 1, components: [
			{content: $L({value: "Feed Updates", key: "feedUpdates"}), className: "dp-popup-title"},
			{name: "autoUpdate", kind: "DrPodder.ToggleRow", label: $L({value: "Automatic Updates", key: "autoUpdate"}), onChange: "autoUpdateChanged"},
			{name: "updateType", kind: "DrPodder.PickerRow", label: $L({value: "Update Schedule", key: "updateSchedule"}), onChange: "updateTypeChanged"},
			{name: "updateInterval", kind: "DrPodder.PickerRow", label: $L({value: "Every", key: "updateEvery"})},
			{name: "updateDay", kind: "DrPodder.PickerRow", label: $L({value: "Day", key: "updateDay"})},
			{name: "updateHour", kind: "DrPodder.PickerRow", label: $L({value: "Hour", key: "updateHour"})},
			{name: "updateMinute", kind: "DrPodder.PickerRow", label: $L({value: "Minute", key: "updateMinute"})},
			{name: "updateFeed", kind: "DrPodder.PickerRow", label: $L({value: "Update", key: "updateWhat"})},

			{content: $L("Downloads"), className: "dp-popup-title"},
			{name: "limitToWifi", kind: "DrPodder.ToggleRow", label: $L({value: "Only download on WiFi", key: "limitToWifi"})},

			{content: $L("Playback"), className: "dp-popup-title"},
			{name: "playbackDashboard", kind: "DrPodder.ToggleRow", label: $L({value: "Show playback dashboard", key: "playbackDashboard"})},
			{name: "singleTap", kind: "DrPodder.ToggleRow", label: $L({value: "Single tap plays episode", key: "singleTap"})},

			{content: $L("Appearance"), className: "dp-popup-title"},
			{name: "gridView", kind: "DrPodder.ToggleRow", label: $L({value: "Cover art grid home", key: "gridHome"})},
			{name: "albumArt", kind: "DrPodder.ToggleRow", label: $L({value: "Album art in classic list", key: "albumArtPref"})},
			{name: "simple", kind: "DrPodder.ToggleRow", label: $L({value: "Hide feed details line", key: "simplePref"})},
			{name: "freeRotation", kind: "DrPodder.ToggleRow", label: $L({value: "Free screen rotation", key: "freeRotation"})},
			{name: "translation", kind: "DrPodder.PickerRow", label: $L({value: "Language (restart)", key: "translationPref"})},

			{content: $L({value: "Pocket Casts Sync", key: "pocketCastsSync"}), className: "dp-popup-title"},
			{name: "pcStatus", style: "padding: 0 10px 6px 10px; color: #999; font-size: 14px;"},
			{name: "pcEmail", kind: "DrPodder.InputRow", label: $L("Email")},
			{name: "pcPassword", kind: "DrPodder.InputRow", label: $L("Password"), password: true},
			{name: "pcLoginRow", layoutKind: "HFlexLayout", pack: "center", style: "padding: 4px;", components: [
				{name: "btnLogin", kind: "Button", caption: $L("Sign In"), onclick: "pcLogin"},
				{name: "btnLogout", kind: "Button", caption: $L("Sign Out"), onclick: "pcLogout", showing: false}
			]},
			{name: "pcSyncOnUpdate", kind: "DrPodder.ToggleRow", label: $L({value: "Sync after feed updates", key: "pcSyncOnUpdate"})},
			{style: "height: 20px;"}
		]},
		{kind: "Toolbar", components: [
			{kind: "GrabButton", onclick: "backClick"},
			{kind: "Spacer"},
			{kind: "ToolButton", caption: $L("Done"), onclick: "backClick"}
		]}
	],

	create: function() {
		this.inherited(arguments);
		this.$.updateType.setChoices([
			{label: $L("Hourly"), value: "H"},
			{label: $L("Daily"), value: "D"},
			{label: $L("Weekly"), value: "W"}
		]);
		this.$.updateInterval.setChoices([
			{label: "1 " + $L("hour"), value: "01:00:00"},
			{label: "2 " + $L("hours"), value: "02:00:00"},
			{label: "4 " + $L("hours"), value: "04:00:00"},
			{label: "6 " + $L("hours"), value: "06:00:00"},
			{label: "12 " + $L("hours"), value: "12:00:00"},
			{label: "24 " + $L("hours"), value: "24:00:00"}
		]);
		this.$.updateDay.setChoices([
			{label: $L("Sunday"), value: "0"}, {label: $L("Monday"), value: "1"},
			{label: $L("Tuesday"), value: "2"}, {label: $L("Wednesday"), value: "3"},
			{label: $L("Thursday"), value: "4"}, {label: $L("Friday"), value: "5"},
			{label: $L("Saturday"), value: "6"}
		]);
		var hours = [];
		for (var h = 0; h < 24; h++) { hours.push({label: "" + h + ":00", value: h}); }
		this.$.updateHour.setChoices(hours);
		this.$.updateMinute.setChoices([
			{label: ":00", value: 0}, {label: ":15", value: 15},
			{label: ":30", value: 30}, {label: ":45", value: 45}
		]);
		this.$.translation.setChoices([
			{label: $L("System"), value: Prefs.systemTranslation},
			{label: "English", value: "en_us"},
			{label: "Deutsch", value: "de_de"},
			{label: "Español", value: "es_es"},
			{label: "Français", value: "fr_fr"},
			{label: "Magyar", value: "hu_hu"},
			{label: "tlhIngan Hol", value: "tlh"}
		]);
	},

	activated: function() {
		this.$.autoUpdate.setValue(Prefs.autoUpdate);
		this.$.updateType.setValue(Prefs.updateType);
		this.$.updateInterval.setValue(Prefs.updateInterval);
		this.$.updateDay.setValue(Prefs.updateDay);
		this.$.updateHour.setValue(Prefs.updateHour);
		this.$.updateMinute.setValue(Prefs.updateMinute);
		this.$.limitToWifi.setValue(Prefs.limitToWifi);
		this.$.playbackDashboard.setValue(Prefs.playbackDashboard);
		this.$.singleTap.setValue(Prefs.singleTap);
		this.$.gridView.setValue(Prefs.gridView);
		this.$.albumArt.setValue(Prefs.albumArt);
		this.$.simple.setValue(Prefs.simple);
		this.$.freeRotation.setValue(Prefs.freeRotation);
		this.$.translation.setValue(Prefs.translation);
		this.$.pcSyncOnUpdate.setValue(Prefs.pcSyncOnUpdate);

		var feedChoices = [{label: $L("All feeds"), value: "all"}];
		feedModel.items.forEach(function(f) {
			if (!f.playlist && !f.isLocalMedia) {
				feedChoices.push({label: f.title, value: "" + f.id});
			}
		});
		this.$.updateFeed.setChoices(feedChoices);
		this.$.updateFeed.setValue(Prefs.autoUpdateFeedID || "all");

		this.autoUpdateChanged(null, Prefs.autoUpdate);
		this.refreshPcStatus();
	},

	autoUpdateChanged: function(inSender, value) {
		var type = this.$.updateType.getValue();
		this.$.updateType.setShowing(value);
		this.$.updateInterval.setShowing(value && type === "H");
		this.$.updateDay.setShowing(value && type === "W");
		this.$.updateHour.setShowing(value && type !== "H");
		this.$.updateMinute.setShowing(value && type !== "H");
		this.$.updateFeed.setShowing(value);
	},

	updateTypeChanged: function() {
		this.autoUpdateChanged(null, this.$.autoUpdate.getValue());
	},

	refreshPcStatus: function() {
		var enabled = SyncService.isEnabled();
		if (enabled) {
			var pending = SyncService.pendingCount();
			this.$.pcStatus.setContent($L("Signed in as") + " " + (Prefs.pcSyncEmail || "?") +
				(pending ? (" — " + pending + " " + $L("changes pending")) : ""));
		} else {
			this.$.pcStatus.setContent($L("Not signed in."));
		}
		this.$.pcEmail.setShowing(!enabled);
		this.$.pcPassword.setShowing(!enabled);
		this.$.btnLogin.setShowing(!enabled);
		this.$.btnLogout.setShowing(enabled);
	},

	pcLogin: function() {
		var email = this.$.pcEmail.getValue();
		var password = this.$.pcPassword.getValue();
		if (!email || !password) {
			Notify.banner($L("Enter your Pocket Casts email and password."));
			return;
		}
		Notify.banner($L("Signing in") + "...");
		SyncService.login(email, password, function(ok, msg) {
			Notify.banner(ok ? $L("Signed in to Pocket Casts") : ($L("Sign-in failed") + ": " + msg));
			this.refreshPcStatus();
			if (ok) { SyncService.syncNow(); }
		}.bind(this));
	},

	pcLogout: function() {
		SyncService.logout();
		this.refreshPcStatus();
	},

	// save everything on exit, then re-arm the alarm (like the Mojo scene)
	backClick: function() {
		Prefs.autoUpdate = this.$.autoUpdate.getValue();
		Prefs.updateType = this.$.updateType.getValue();
		Prefs.updateInterval = this.$.updateInterval.getValue();
		Prefs.updateDay = this.$.updateDay.getValue();
		Prefs.updateHour = this.$.updateHour.getValue();
		Prefs.updateMinute = this.$.updateMinute.getValue();
		Prefs.autoUpdateFeedID = this.$.updateFeed.getValue();
		Prefs.limitToWifi = this.$.limitToWifi.getValue();
		Prefs.playbackDashboard = this.$.playbackDashboard.getValue();
		Prefs.singleTap = this.$.singleTap.getValue();
		Prefs.gridView = this.$.gridView.getValue();
		Prefs.albumArt = this.$.albumArt.getValue();
		Prefs.simple = this.$.simple.getValue();
		Prefs.freeRotation = this.$.freeRotation.getValue();
		Prefs.translation = this.$.translation.getValue();
		Prefs.pcSyncOnUpdate = this.$.pcSyncOnUpdate.getValue();
		DB.writePrefs();

		this.applyRotation();
		Engine.setWakeup();
		this.doBack();
	},

	applyRotation: function() {
		try {
			if (window.PalmSystem) {
				PalmSystem.setWindowOrientation(Prefs.freeRotation ? "free" : "up");
			}
		} catch (e) {}
	}
});
