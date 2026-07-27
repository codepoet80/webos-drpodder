// User-notification facade used by the model layer: banners, the three text
// dashboards (Updating / Downloading / Downloaded), and modal errors.
//
// The model code calls these exactly like the Mojo Util.* versions. The real
// windowing implementation is installed by the engine bootstrap via
// Notify.install(impl); until then (and in non-engine windows) calls are
// forwarded to the engine or logged.

var Notify = {
	// Logical channels, mirroring the Mojo stage names.
	DASHBOARD: "drPodderDashboard",
	DOWNLOADING: "drPodderDownloading",
	DOWNLOADED: "drPodderDownloaded",

	_impl: null,

	install: function(impl) {
		Notify._impl = impl;
	},

	// Transient banner across the top of the screen.
	banner: function(message) {
		if (Notify._impl) { Notify._impl.banner(message); }
		else { Log.info("banner: %s", message); }
	},

	// Persistent message in a notification dashboard channel.
	dashboard: function(channel, title, message, clearMessages) {
		if (Notify._impl) { Notify._impl.dashboard(channel, title, message, clearMessages); }
		else { Log.info("dashboard[%s]: %s - %s", channel, title, message); }
	},

	removeMessage: function(channel, title, message) {
		if (Notify._impl) { Notify._impl.removeMessage(channel, title, message); }
	},

	closeDashboard: function(channel) {
		if (Notify._impl) { Notify._impl.closeDashboard(channel); }
	},

	// Modal error dialog (falls back to a banner when no card is open).
	showError: function(title, message) {
		if (Notify._impl) { Notify._impl.showError(title, message); }
		else { Log.error("showError: %s - %s", title, message); }
	}
};
