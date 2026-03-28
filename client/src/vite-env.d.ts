/// <reference types="vite/client" />

/** Optional production override without rebuilding (set in a script tag before the app bundle). */
interface Window {
	__HOOPS_API_BASE__?: string;
}
