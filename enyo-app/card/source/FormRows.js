// Small reusable form rows (label + control) used by the add/edit and
// preferences views. Implemented with basic kinds only, so they work
// identically across Enyo 1 builds.

enyo.kind({
	name: "DrPodder.InputRow",
	kind: enyo.HFlexBox,
	align: "center",
	style: "padding: 4px 10px;",
	published: {
		label: "",
		value: "",
		hint: "",
		password: false
	},
	components: [
		{name: "label", style: "width: 110px; color: #999; font-size: 14px;"},
		{name: "input", kind: "Input", flex: 1, onchange: "inputChanged"}
	],
	create: function() {
		this.inherited(arguments);
		this.$.label.setContent(this.label);
		this.$.input.setHint(this.hint || "");
		this.$.input.setValue(this.value || "");
		if (this.password) {
			this.$.input.domAttributes = enyo.mixin(this.$.input.domAttributes || {}, {type: "password"});
		}
	},
	inputChanged: function(inSender) {
		this.value = inSender.getValue();
	},
	getValue: function() {
		this.value = this.$.input.getValue();
		return this.value;
	},
	setValue: function(v) {
		this.value = v || "";
		this.$.input.setValue(this.value);
	}
});

enyo.kind({
	name: "DrPodder.ToggleRow",
	kind: enyo.HFlexBox,
	align: "center",
	style: "padding: 4px 10px;",
	published: {
		label: "",
		value: false
	},
	events: {
		onChange: ""
	},
	components: [
		{name: "label", flex: 1, style: "font-size: 15px;"},
		{name: "btn", kind: "Button", style: "min-width: 80px;", onclick: "toggle"}
	],
	create: function() {
		this.inherited(arguments);
		this.$.label.setContent(this.label);
		this.refresh();
	},
	toggle: function() {
		this.value = !this.value;
		this.refresh();
		this.doChange(this.value);
	},
	refresh: function() {
		this.$.btn.setCaption(this.value ? $L("On") : $L("Off"));
	},
	getValue: function() { return !!this.value; },
	setValue: function(v) { this.value = !!v; this.refresh(); }
});

// label + button opening a choice popup; choices: [{label, value}]
enyo.kind({
	name: "DrPodder.PickerRow",
	kind: enyo.HFlexBox,
	align: "center",
	style: "padding: 4px 10px;",
	published: {
		label: "",
		value: null,
		choices: null
	},
	events: {
		onChange: ""
	},
	components: [
		{name: "label", flex: 1, style: "font-size: 15px;"},
		{name: "btn", kind: "Button", style: "min-width: 120px;", onclick: "openPicker"},
		{name: "popup", kind: "DrPodder.ActionPopup"}
	],
	create: function() {
		this.inherited(arguments);
		this.$.label.setContent(this.label);
		this.refresh();
	},
	labelForValue: function(v) {
		var cs = this.choices || [];
		for (var i = 0; i < cs.length; i++) {
			// == not ===: values round-trip through the DB as strings
			if (cs[i].value == v) { return cs[i].label; }
		}
		return "" + v;
	},
	openPicker: function() {
		var self = this;
		var items = (this.choices || []).map(function(c) {
			return {label: (c.value == self.value ? "✓ " : "") + c.label, command: "" + c.value};
		});
		this.$.popup.show(items, this.picked.bind(this), this.label);
	},
	picked: function(command) {
		var cs = this.choices || [];
		for (var i = 0; i < cs.length; i++) {
			if ("" + cs[i].value === command) {
				this.value = cs[i].value;
				break;
			}
		}
		this.refresh();
		this.doChange(this.value);
	},
	refresh: function() {
		this.$.btn.setCaption(this.labelForValue(this.value));
	},
	getValue: function() { return this.value; },
	setValue: function(v) { this.value = v; this.refresh(); }
});
