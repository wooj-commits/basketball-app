import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
	appId: "app.myhoopday",
	appName: "My Hoop Stats",
	webDir: "dist",
	ios: {
		scheme: "MyHoopDay",
		// Edge-to-edge; top clearance is CSS env(safe-area-inset-top) on the shell (avoids double inset with automatic).
		contentInset: "never",
		backgroundColor: "#0A0A0B",
	},
};

export default config;
