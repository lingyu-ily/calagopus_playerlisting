const enabledServers = new Map<string, boolean>();

export function readServerAvailability(server: unknown): boolean | undefined {
	if (!server || typeof server !== "object") return undefined;
	const fields = server as {
		playerlistingEnabled?: unknown;
		playerlisting_enabled?: unknown;
	};
	if (typeof fields.playerlistingEnabled === "boolean") return fields.playerlistingEnabled;
	if (typeof fields.playerlisting_enabled === "boolean") return fields.playerlisting_enabled;
	return undefined;
}

export function shouldShowPlayerCount(canView: boolean) {
	return canView;
}

export function shouldQueryPlayerCount(canView: boolean, server: unknown) {
	return canView && readServerAvailability(server) === true;
}

export function setServerAvailability(server: string, enabled: boolean) {
	enabledServers.set(server, enabled);
}

export function captureServerAvailability(url: string | undefined, data: unknown) {
	const match = url?.match(/^\/api\/client\/servers\/([^/?]+)\/?(?:\?.*)?$/);
	if (!match || !data || typeof data !== "object" || !("server" in data)) return;
	const server = (data as { server?: unknown }).server;
	const enabled = readServerAvailability(server);
	if (enabled !== undefined) setServerAvailability(decodeURIComponent(match[1]), enabled);
}

export function showForServerPath(pathname: string) {
	const match = pathname.match(/^\/server\/([^/]+)(?:\/|$)/);
	return !!match && enabledServers.get(decodeURIComponent(match[1])) === true;
}

export function showForCurrentServer() {
	return showForServerPath(window.location.pathname);
}

export function clearServerAvailabilityForTests() {
	enabledServers.clear();
}
