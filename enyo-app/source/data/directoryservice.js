// webOS Archive Podcast Directory search, ported from
// app/models/directoryservice-model.js.

function WosaPodcastDirectorySearch() {
}

WosaPodcastDirectorySearch.prototype.directoryURLBase = "http://podcasts.webosarchive.org/";
WosaPodcastDirectorySearch.prototype.url = "search.php?q={keyword}&max=50";
WosaPodcastDirectorySearch.prototype.detailUrl = "getdetailby.php?url={keyword}";

WosaPodcastDirectorySearch.prototype.search = function(keyword, callback) {
	var url = this.directoryURLBase + this.url.replace("{keyword}", encodeURIComponent(keyword));
	Log.info("wosaPodcastDirectorySearch.search: %s", url);

	Http.get(url, {
		onFailure: function(transport) {
			Log.error("Error contacting search service: %d", transport.status);
			Notify.banner("Error contacting search service: " + transport.status);
		},
		onSuccess: this.searchResults.bind(this, callback)
	});
};

WosaPodcastDirectorySearch.prototype.searchResults = function(callback, transport) {
	var results = [];

	var responseObj;
	try {
		responseObj = JSON.parse(transport.responseText);
	} catch (e) {
		Notify.banner("Bad response from search service");
		callback(results);
		return;
	}
	if (responseObj.status == "error") {
		Log.error("Error from server while searching for Podcasts: %s", responseObj.msg);
		Notify.banner("Search error: " + responseObj.msg);
	} else {
		if (responseObj.feeds && responseObj.feeds.length > 0) {
			for (var i = 0; i < responseObj.feeds.length; i++) {
				var title = responseObj.feeds[i].title;
				var url = responseObj.feeds[i].url;
				if (title !== undefined && url !== undefined) {
					results.push(responseObj.feeds[i]);
				}
			}
		} else {
			Notify.banner($L("The server did not report any matches for the search."));
		}
	}
	Log.info("Directory search: %d results", results.length);
	callback(results);
};

WosaPodcastDirectorySearch.prototype.getDetail = function(keyword, callback) {
	var url = this.directoryURLBase + this.detailUrl.replace("{keyword}", encodeURIComponent(keyword));
	Log.info("wosaPodcastDirectorySearch.getDetail: %s", url);

	Http.get(url, {
		onFailure: function(transport) {
			Log.error("Error contacting search service: %d", transport.status);
			Notify.banner("Error contacting search service: " + transport.status);
		},
		onSuccess: this.getDetailResults.bind(this, callback)
	});
};

WosaPodcastDirectorySearch.prototype.getDetailResults = function(callback, transport) {
	var results = null;
	var responseObj;
	try {
		responseObj = JSON.parse(transport.responseText);
	} catch (e) {
		Notify.banner("Bad response from search service");
		callback(null);
		return;
	}
	if (responseObj.status == "error") {
		Log.error("Error from server on detail search: %s", responseObj.msg);
		Notify.banner("Search error: " + responseObj.msg);
	} else {
		if (responseObj.feed) {
			results = responseObj.feed;
		} else {
			Notify.showError($L("No results"), $L("The server did not report any matches for the detail search."));
		}
	}
	callback(results);
};

var DirectoryService = new WosaPodcastDirectorySearch();
