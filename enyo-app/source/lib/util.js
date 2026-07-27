// Framework-neutral helpers shared by all drPodder windows.
// Ported from javascript/utilities.js (Mojo); window/banner/dashboard helpers
// moved to the engine (source/engine/notify.js) because Enyo windowing differs.

var Util = {

	dump: function(obj) {
		for (var key in obj) {
			if (obj.hasOwnProperty(key)) {
				enyo.log("obj." + key + "=" + obj[key]);
			}
		}
	},

	xpath: function(path, node, getData, numeric) {
		var type = XPathResult.FIRST_UNORDERED_NODE_TYPE;
		var result = node.evaluate(path, node, null, type, null);
		var resultNode = (result !== undefined) ? result.singleNodeValue : result;
		if (!getData) {
			return resultNode;
		} else if (numeric) {
			return (resultNode !== undefined) ? resultNode.data : 0;
		} else {
			return (resultNode !== undefined) ? resultNode.data : "";
		}
	},

	xmlTagValue: function(node, element, def) {
		var arr = node.getElementsByTagName(element);
		var val = def;
		if (arr && arr.length > 0 && arr[0].firstChild) {
			val = arr[0].firstChild.nodeValue;
		}
		return val;
	},

	xmlTagAttributeValue: function(node, element, attr, def) {
		var arr = node.getElementsByTagName(element);
		var val = def;
		if (arr && arr.length > 0) {
			val = Util.xmlGetAttributeValue(arr[0], attr);
		}
		return val;
	},

	xmlGetAttributeValue: function(node, attr) {
		var val;
		if (node.attributes !== null) {
			for (var i = 0; i < node.attributes.length; i++) {
				var attrNode = node.attributes[i];
				if (attrNode.nodeName.toLowerCase() == attr.toLowerCase()) {
					val = attrNode.nodeValue;
					break;
				}
			}
		}
		return val;
	},

	// Sanitize a string for use as a filename on /media/internal
	escapeSpecial: function(file) {
		file = file.toString().replace(/\//g, '_').replace(/\\/g, '_').replace(/\:/g, '_').
			replace(/\*/g, '_').replace(/\?/g, '_').replace(/\"/g, '_').
			replace(/</g, '_').replace(/\>/g, '_').replace(/\|/g, '_').
			replace(/'/g, '_').replace(/\#/g, '_').replace(/\n/g, '_').
			replace(/\t/g, '_').replace(/\!/g, '_').replace(/\./g, '_').
			replace(/ /g, '_');
		// don't allow filenames longer than 200 chars
		// (matches the Mojo original, including its slice quirk)
		if (file.length > 200) {
			file = file.slice(200);
		}
		file = file.replace(/\s*$/, "");
		if (file.length === 0) {
			file = "Unknown";
		}
		return file;
	},

	formatTime: function(secs) {
		if (secs < 0) {
			return "00:00";
		}
		var mins = Math.floor(secs / 60);
		secs = Math.floor(secs % 60);
		if (mins < 10) { mins = "0" + mins; }
		if (secs < 10) { secs = "0" + secs; }
		return mins + ":" + secs;
	}
};
