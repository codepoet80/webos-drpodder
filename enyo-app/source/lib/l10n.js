// Localization shim compatible with drPodder's Mojo call sites:
//   $L("string")  and  $L({value: "string", key: "stringsKey"})
//
// Translations are the existing resources/<locale>/strings.json tables,
// converted to JS at build time into source/l10n/strings-<locale>.js which
// set DrPodderStrings when their locale matches. Untranslated -> value as-is.
//
// Deliberately not using Enyo g11n: this keeps the exact Mojo string tables
// (including Klingon) with zero format conversion of the keys.

var DrPodderAllStrings = {};    // locale code -> table; filled by l10n/strings-*.js
var DrPodderStrings = null;     // resolved lazily on first $L call

function resolveStringsTable() {
	var code = currentLocaleCode().toLowerCase().replace("-", "_");
	// "de_de" -> try "de_de" then "de"
	var table = DrPodderAllStrings[code];
	if (!table) {
		table = DrPodderAllStrings[code.split("_")[0]];
	}
	DrPodderStrings = table || {};
}

function $L(spec) {
	var value, key;
	if (spec && typeof spec === "object") {
		value = spec.value;
		key = spec.key;
	} else {
		value = spec;
		key = spec;
	}
	if (DrPodderStrings === null) {
		try { resolveStringsTable(); } catch (e) { DrPodderStrings = {}; }
	}
	var hit = (key && DrPodderStrings[key]) || DrPodderStrings[value];
	return hit || value;
}

// Prototype's String#interpolate replacement for "#{name}" templates.
$L.interpolate = function(template, obj) {
	return ("" + template).replace(/#\{(\w+)\}/g, function(m, name) {
		return (obj && obj[name] !== undefined) ? obj[name] : m;
	});
};

// Locale detection: explicit user pref wins, else the system locale.
// (PalmSystem.locale is e.g. "en-us"; our resource dirs are "de", "fr", ...)
function currentLocaleCode() {
	var pref = null;
	try { pref = Prefs && Prefs.translation; } catch (e) {}
	if (pref) { return pref; }
	var sys = (window.PalmSystem && PalmSystem.locale) || "en-us";
	return sys;
}
