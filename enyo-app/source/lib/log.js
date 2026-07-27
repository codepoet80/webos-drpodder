// Mojo.Log-compatible logging shim so ported model code keeps its
// format-string call sites (%s, %d, %j) unchanged.

var Log = {

	_format: function(args) {
		var msg = args[0];
		if (typeof msg !== "string") { return Array.prototype.join.call(args, " "); }
		var i = 1;
		var out = msg.replace(/%[sdij]/g, function(spec) {
			if (i >= args.length) { return spec; }
			var v = args[i++];
			if (spec === "%j") {
				try { return JSON.stringify(v); } catch (e) { return "" + v; }
			}
			return "" + v;
		});
		// append any leftover args (Mojo tolerated comma-style calls with no specs)
		for (; i < args.length; i++) {
			var extra = args[i];
			if (typeof extra === "object") {
				try { extra = JSON.stringify(extra); } catch (e2) { extra = "" + extra; }
			}
			out += " " + extra;
		}
		return out;
	},

	info: function() {
		if (window.enyo) { enyo.log(Log._format(arguments)); }
	},

	warn: function() {
		if (window.enyo) { enyo.warn(Log._format(arguments)); }
	},

	error: function() {
		if (window.enyo) { enyo.error(Log._format(arguments)); }
	}
};
