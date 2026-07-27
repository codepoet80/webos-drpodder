// App Museum II self-update check, ported from app/models/updater-model.js
// (webosarchive/webos-common, MIT). Install is delegated to Preware.

var UpdaterModel = {
	updateURL: "http://appcatalog.webosarchive.org/WebService/getLatestVersionInfo.php?app=",
	appVersion: "2.0.0",
	lastUpdateResponse: null,

	checkForUpdate: function(appName, callback) {
		var currVersion = this.getVersionObject(this.appVersion);
		Luna.request("palm://com.palm.preferences/systemProperties", {
			method: "Get",
			parameters: {key: "com.palm.properties.nduid"},
			onSuccess: this.performIdentifiedUpdateCheck.bind(this, appName, currVersion, callback),
			onFailure: this.performIdentifiedUpdateCheck.bind(this, appName, currVersion, callback)
		});
	},

	performIdentifiedUpdateCheck: function(appName, currVersion, callback, response) {
		var updateURL = this.updateURL + encodeURI(appName + "/" + this.appVersion);
		if (response && JSON.stringify(response).indexOf("com.palm.properties.nduid") != -1) {
			for (var k in response) {
				if (response.hasOwnProperty(k) && k !== "returnValue") {
					updateURL = updateURL + "&clientid=" + response[k];
					break;
				}
			}
		}
		var info = {};
		try { info = JSON.parse(PalmSystem.deviceInfo); } catch (e) {}
		var deviceData = (info.modelName || "unknown") + "/" + (info.platformVersion || "?") + "/" +
			(info.carrierName || "WiFi") + "/" + ((window.PalmSystem && PalmSystem.locale) || "en-us");
		updateURL = updateURL + "&device=" + encodeURIComponent(deviceData);

		var self = this;
		Log.info("Updater calling: %s", updateURL);
		Http.get(updateURL, {
			onSuccess: function(transport) {
				var text = transport.responseText;
				if (text && text.indexOf("ERROR:") !== 0) {
					var updateResponse;
					try { updateResponse = JSON.parse(text); } catch (e) { return; }
					if (updateResponse.version != null) {
						var museumVersion = self.getVersionObject(updateResponse.version);
						updateResponse.updateFound = self.isVersionHigher(currVersion, museumVersion);
					}
					self.lastUpdateResponse = updateResponse;
					if (callback) { callback(updateResponse); }
				}
			}
		});
	},

	installUpdate: function() {
		if (!this.lastUpdateResponse) { return false; }
		var app = this.lastUpdateResponse.downloadURI;
		Log.info("Asking Preware to perform update to %s", app);
		ApplicationManagerService.open("org.webosinternals.preware", {type: "install", file: app});
		return true;
	},

	getVersionObject: function(versionNum) {
		var parts = ("" + versionNum).split(".");
		if (parts.length < 3) { return false; }
		return {
			majorVersion: parts[0] * 1,
			minorVersion: parts[1] * 1,
			buildVersion: parts[2] * 1
		};
	},

	isVersionHigher: function(currVersion, compareVersion) {
		if (!currVersion || !compareVersion) { return false; }
		if (compareVersion.majorVersion > currVersion.majorVersion) { return true; }
		if (compareVersion.majorVersion == currVersion.majorVersion && compareVersion.minorVersion > currVersion.minorVersion) { return true; }
		if (compareVersion.majorVersion == currVersion.majorVersion && compareVersion.minorVersion == currVersion.minorVersion && compareVersion.buildVersion > currVersion.buildVersion) { return true; }
		return false;
	}
};
