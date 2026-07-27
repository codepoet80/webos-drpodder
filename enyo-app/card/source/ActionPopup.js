// Generic action popup replacing Mojo's popupSubmenu: a modal popup with a
// vertical stack of buttons built from {label, command, disabled} items.
// Usage:
//   this.$.actionPopup.show(items, function(command) {...}, optionalTitle);

enyo.kind({
	name: "DrPodder.ActionPopup",
	kind: "Popup",
	lazy: false,
	scrim: true,
	modal: true,
	layoutKind: "VFlexLayout",
	style: "width: 320px; max-width: 90%;",

	components: [
		{name: "title", className: "dp-popup-title", showing: false},
		{name: "buttonScroller", kind: "BasicScroller", flex: 1, style: "max-height: 340px;", components: [
			{name: "buttons", layoutKind: "VFlexLayout"}
		]}
	],

	show: function(items, onChoose, title) {
		this.onChoose = onChoose;
		this.$.title.setContent(title || "");
		this.$.title.setShowing(!!title);

		this.$.buttons.destroyControls();
		for (var i = 0; i < items.length; i++) {
			var item = items[i];
			this.$.buttons.createComponent({
				kind: "Button",
				caption: item.label,
				disabled: !!item.disabled,
				className: "dp-popup-button" + (item.className ? " " + item.className : ""),
				command: item.command,
				onclick: "buttonClick",
				owner: this
			});
		}
		this.$.buttons.render();
		this.openAtCenter();
	},

	buttonClick: function(inSender) {
		this.close();
		if (this.onChoose && !inSender.disabled) {
			this.onChoose(inSender.command);
		}
	}
});
