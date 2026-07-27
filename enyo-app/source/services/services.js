// Luna service wrappers, ported from javascript/*-service.js. Same method
// shapes as the Mojo originals minus the sceneController argument.

var DrPodder = window.DrPodder || {};
DrPodder.appId = "com.drnull.drpodder";

var DownloadService = {
	URI: "palm://com.palm.downloadmanager/",

	download: function(target, dir, filename, callback, subscribe) {
		Log.info("downloading: %s", target);
		if (subscribe === undefined) { subscribe = true; }
		return Luna.request(this.URI, {
			method: "download",
			onSuccess: callback,
			onFailure: callback,
			parameters: {
				target: target,
				targetDir: "/media/internal/drPodder/" + dir,
				targetFilename: filename,
				subscribe: subscribe
			}
		});
	},

	allow1x: function(callback) {
		return Luna.request(this.URI, {
			method: "allow1x",
			onSuccess: function() { Log.info("allow1x Success"); callback(); },
			onFailure: function() { Log.error("allow1x Failure"); callback(); },
			parameters: {value: true}
		});
	},

	downloadStatus: function(ticket, callback) {
		return Luna.request(this.URI, {
			method: "downloadStatusQuery",
			onSuccess: callback,
			onFailure: callback,
			parameters: {ticket: ticket, subscribe: true}
		});
	},

	resumeDownload: function(ticket, callback) {
		return Luna.request(this.URI, {
			method: "resumeDownload",
			onSuccess: callback,
			onFailure: callback,
			parameters: {ticket: ticket, subscribe: true}
		});
	},

	cancelDownload: function(ticket, callback) {
		return Luna.request(this.URI, {
			method: "cancelDownload",
			onSuccess: callback,
			onFailure: callback,
			parameters: {ticket: ticket}
		});
	},

	deleteFile: function(ticket, callback) {
		return Luna.request(this.URI, {
			method: "deleteDownloadedFile",
			onSuccess: callback,
			onFailure: callback,
			parameters: {ticket: ticket}
		});
	}
};

var PowerService = {
	URI: "palm://com.palm.power/com/palm/power",

	activityStart: function(id, duration) {
		if (duration === undefined) { duration = 900000; }
		return Luna.request(this.URI, {
			method: "activityStart",
			parameters: {id: DrPodder.appId + "." + id, duration_ms: duration}
		});
	},

	activityEnd: function(id) {
		return Luna.request(this.URI, {
			method: "activityEnd",
			parameters: {id: DrPodder.appId + "." + id}
		});
	}
};

var WifiService = {
	URI: "palm://com.palm.wifi/",
	connectionmanagerURI: "palm://com.palm.connectionmanager/",

	getStatus: function(callback) {
		return Luna.request(this.URI, {
			method: "getstatus",
			onSuccess: callback,
			parameters: {}
		});
	},

	setState: function(state) {
		return Luna.request(this.URI, {
			method: "setstate",
			parameters: {state: state}
		});
	},

	isWifiConnected: function(callback) {
		return Luna.request(this.connectionmanagerURI, {
			method: "getstatus",
			onSuccess: function(result) {
				callback(!!(result.returnValue && result.wifi && result.wifi.state === "connected"));
			},
			onFailure: function() { callback(false); },
			parameters: {}
		});
	}
};

var MediaEventsService = {
	URI: "palm://com.palm.mediaevents/",
	MEDIA_KEYS_URI: "palm://com.palm.keys/media",
	HEADSET_KEYS_URI: "palm://com.palm.keys/headset",

	// Some webOS builds refuse third-party media/headset key subscriptions
	// ("Not permitted"). Expected and harmless: swallow quietly.
	_onRegisterFailure: function(e) {
		Log.info("MediaEventsService: media keys unavailable (%s)",
			(e && e.errorText) || "not permitted");
	},

	// Returns an array of subscription handles; cancel all to unregister.
	registerForMediaEvents: function(callback) {
		var onFailure = this._onRegisterFailure;
		var handles = [];
		handles.push(Luna.request(this.MEDIA_KEYS_URI, {
			method: "status", onSuccess: callback, onFailure: onFailure,
			parameters: {subscribe: true}
		}));
		handles.push(Luna.request(this.HEADSET_KEYS_URI, {
			method: "status", onSuccess: callback, onFailure: onFailure,
			parameters: {subscribe: true}
		}));
		handles.push(Luna.request(this.URI, {
			method: "mediaEvents", onSuccess: callback, onFailure: onFailure,
			parameters: {appName: DrPodder.appId, subscribe: true}
		}));
		handles.cancel = function() {
			for (var i = 0; i < handles.length; i++) { handles[i].cancel(); }
		};
		return handles;
	},

	markAppForeground: function(callback) {
		return Luna.request("palm://com.palm.audio/media", {
			method: "lockVolumeKeys",
			onSuccess: callback,
			parameters: {foregroundApp: true, subscribe: true}
		});
	}
};

var ApplicationManagerService = {
	URI: "palm://com.palm.applicationManager/",

	open: function(id, params) {
		return Luna.request(this.URI, {
			method: "open",
			parameters: {id: id, params: params}
		});
	},

	email: function(summary, text, toSupport) {
		var recipients = [];
		if (toSupport) {
			recipients.push({
				type: "email", role: 1,
				value: "webosarchive@gmail.com",
				contactDisplay: "drPodder Support"
			});
		}
		return this.open("com.palm.app.email", {
			summary: summary, text: text, recipients: recipients
		});
	}
};
