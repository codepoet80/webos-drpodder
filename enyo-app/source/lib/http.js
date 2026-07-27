// XHR helper replacing Prototype's Ajax.Request. The transport passed to
// callbacks mimics the Prototype surface the ported code touches:
// status, responseText, responseXML (lazily parsed), getHeader().

var Http = {

	get: function(url, options) {
		return Http.request("GET", url, null, null, options);
	},

	postJSON: function(url, bodyObj, options) {
		return Http.request("POST", url, JSON.stringify(bodyObj), "application/json", options);
	},

	request: function(method, url, body, contentType, options) {
		options = options || {};
		var xhr = new XMLHttpRequest();
		var transport = {
			status: 0,
			responseText: "",
			responseXML: null,
			getHeader: function(name) {
				try { return xhr.getResponseHeader(name); } catch (e) { return null; }
			}
		};

		var timeoutId = null;
		var finished = false;
		var finish = function(ok) {
			if (finished) { return; }
			finished = true;
			if (timeoutId) { window.clearTimeout(timeoutId); timeoutId = null; }
			if (ok) {
				if (options.onSuccess) { options.onSuccess(transport); }
			} else {
				if (options.onFailure) { options.onFailure(transport); }
			}
			if (options.onComplete) { options.onComplete(transport); }
		};

		xhr.onreadystatechange = function() {
			if (xhr.readyState !== 4) { return; }
			transport.status = xhr.status;
			transport.responseText = xhr.responseText || "";
			// Lazily populate responseXML the way feed.js's validateXML expects.
			transport.responseXML = xhr.responseXML;
			finish(xhr.status >= 200 && xhr.status < 300);
		};

		try {
			xhr.open(method, url, true);
			if (contentType) { xhr.setRequestHeader("Content-Type", contentType); }
			if (options.timeout) {
				timeoutId = window.setTimeout(function() {
					try { xhr.abort(); } catch (e) {}
					transport.status = 0;
					finish(false);
				}, options.timeout);
			}
			xhr.send(body);
		} catch (e) {
			Log.error("Http.request(%s) failed: %s", url, e);
			finish(false);
		}

		return {
			abort: function() {
				finished = true;
				if (timeoutId) { window.clearTimeout(timeoutId); }
				try { xhr.abort(); } catch (e) {}
			}
		};
	}
};
