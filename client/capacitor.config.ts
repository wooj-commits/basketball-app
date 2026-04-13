import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
	appId: "app.hoops.basketball",
	appName: "Hoops Basketball",
	webDir: "dist",
	ios: {
		contentInset: "never",
		backgroundColor: "#0A0A0B",
	},
};

export default config;
