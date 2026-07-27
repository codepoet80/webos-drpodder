// App-wide event bus replacing Mojo's sendToNotificationChain().
//
// Within a window: plain subscribe/send. Across windows: the engine window
// (which owns all model state) forwards events to the card and dashboard
// windows via their window references; each window's bootstrap registers a
// forwarder with Bus.addForwarder(). Model code only ever calls Bus.send().
//
// Message types (same vocabulary as the Mojo app): feedUpdated,
// feedEpisodesUpdated, episodeUpdated, downloadProgress, feedsUpdating,
// updateLoadingMessage, playEvent, pauseEvent, endEvent, onFocus, onBlur.

var Bus = {
	_subs: [],
	_forwarders: [],

	subscribe: function(fn) {
		Bus._subs.push(fn);
		return fn;
	},

	unsubscribe: function(fn) {
		for (var i = 0; i < Bus._subs.length; i++) {
			if (Bus._subs[i] === fn) {
				Bus._subs.splice(i, 1);
				return;
			}
		}
	},

	// Deliver to local subscribers and any registered cross-window forwarders.
	send: function(event) {
		Bus._deliver(event);
		for (var i = 0; i < Bus._forwarders.length; i++) {
			try { Bus._forwarders[i](event); }
			catch (e) { /* target window may be mid-close; drop */ }
		}
	},

	// Deliver locally only — used by the receiving end of a forwarder so an
	// event isn't bounced back to the window it came from.
	_deliver: function(event) {
		var subs = Bus._subs.slice();
		for (var i = 0; i < subs.length; i++) {
			try { subs[i](event); }
			catch (e) {
				if (window.enyo) { enyo.error("Bus subscriber error: " + e); }
			}
		}
	},

	addForwarder: function(fn) {
		Bus._forwarders.push(fn);
	},

	removeForwarder: function(fn) {
		for (var i = 0; i < Bus._forwarders.length; i++) {
			if (Bus._forwarders[i] === fn) {
				Bus._forwarders.splice(i, 1);
				return;
			}
		}
	}
};
