import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
	appId: "app.hoops.basketball",
	appName: "Hoops Basketball",
	webDir: "dist",
	ios: {
		contentInset: "automatic",
	},
};

export default config;
