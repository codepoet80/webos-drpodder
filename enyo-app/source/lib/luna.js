// Minimal Luna bus adapter. Uses PalmServiceBridge (the primitive under both
// Mojo.Service.Request and Enyo's PalmService) so it behaves the same in the
// engine, card, and dashboard windows.
//
// Luna.request(uri, {method, parameters, onSuccess, onFailure, onComplete})
// returns {cancel: fn}. Subscriptions (parameters.subscribe true) keep the
// bridge open and fire onSuccess repeatedly; call .cancel() to unsubscribe.

var Luna = {

	available: function() {
		return (typeof PalmServiceBridge !== "undefined");
	},

	request: function(uri, options) {
		options = options || {};
		var method = options.method || "";
		var params = options.parameters || {};

		if (!Luna.available()) {
			// Desktop/browser testing: report failure asynchronously.
			Log.warn("Luna unavailable, failing call to %s%s", uri, method);
			window.setTimeout(function() {
				var resp = {returnValue: false, errorText: "PalmServiceBridge unavailable"};
				if (options.onFailure) { options.onFailure(resp); }
				if (options.onComplete) { options.onComplete(resp); }
			}, 0);
			return {cancel: function() {}};
		}

		// palm://service/ + method, tolerating a method that itself contains
		// slashes (e.g. power's "com/palm/power" + "activityStart" style URIs).
		var callUri = uri;
		if (callUri.charAt(callUri.length - 1) !== "/") { callUri += "/"; }
		callUri += method;

		var bridge = new PalmServiceBridge();
		var canceled = false;
		bridge.onservicecallback = function(payload) {
			if (canceled) { return; }
			var response;
			try {
				response = JSON.parse(payload);
			} catch (e) {
				response = {returnValue: false, errorText: "bad service payload: " + payload};
			}
			// Luna convention (same rule as enyo.PalmService): success is
			// returnValue:true or errorCode:0; failure is returnValue:false or a
			// non-zero errorCode. Subscription events with neither are success.
			var failed = (response.returnValue === false ||
			              (response.errorCode !== undefined && response.errorCode !== 0)) &&
			             response.returnValue !== true;
			if (failed) {
				if (options.onFailure) { options.onFailure(response); }
			} else {
				if (options.onSuccess) { options.onSuccess(response); }
			}
			if (options.onComplete) { options.onComplete(response); }
			if (!params.subscribe) {
				try { bridge.cancel(); } catch (e2) {}
			}
		};
		bridge.call(callUri, JSON.stringify(params));

		return {
			cancel: function() {
				canceled = true;
				try { bridge.cancel(); } catch (e) {}
			}
		};
	}
};
