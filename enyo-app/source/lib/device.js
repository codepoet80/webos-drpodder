// Device capability flags, ported from app/models/device.js (Mojo).
// Drives gesture-area/back-button decisions and button sizing.

function gDeviceVars() {
	this.thisDevice = {
		hasGesture: true,
		mojo: false,
		buttonSize: 60,
		isTP: false
	};

	var info = {};
	try {
		if (window.PalmSystem && PalmSystem.deviceInfo) {
			info = JSON.parse(PalmSystem.deviceInfo);
		}
	} catch (e) {}

	var screenWidth = info.screenWidth || window.screen.width || 320;
	var screenHeight = info.screenHeight || window.screen.height || 480;
	var versionMajor = info.platformVersionMajor;
	if (versionMajor === undefined && info.platformVersion) {
		versionMajor = parseInt(("" + info.platformVersion).split(".")[0], 10);
	}

	this.thisDevice.widthLand = screenHeight;
	this.thisDevice.widthPort = screenWidth;
	this.thisDevice.kb = !!info.keyboardAvailable;

	// TouchPad: no gesture area, swapped width/height, big buttons
	if (versionMajor >= 3) {
		this.thisDevice.isTP = true;
		this.thisDevice.hasGesture = false;
		this.thisDevice.widthLand = screenWidth;
		this.thisDevice.widthPort = screenHeight;
	}

	if (this.thisDevice.widthLand >= 700 && this.thisDevice.widthPort >= 700) {
		this.thisDevice.buttonSize = 168;
	}
	this.thisDevice.hasKeyboard = this.thisDevice.kb;
}

var _device_ = new gDeviceVars();
