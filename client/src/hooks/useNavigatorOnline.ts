import { useEffect, useState } from "react";

function getNavigatorOnline(): boolean {
	return typeof navigator === "undefined" ? true : navigator.onLine;
}

/**
 * Tracks `navigator.onLine` plus `online` / `offline` window events (best-effort; not guaranteed accurate on all networks).
 */
export function useNavigatorOnline(): boolean {
	const [online, setOnline] = useState(getNavigatorOnline);

	useEffect(() => {
		const onOnline = () => setOnline(true);
		const onOffline = () => setOnline(false);
		window.addEventListener("online", onOnline);
		window.addEventListener("offline", onOffline);
		return () => {
			window.removeEventListener("online", onOnline);
			window.removeEventListener("offline", onOffline);
		};
	}, []);

	return online;
}
