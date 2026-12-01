import { useCallback, useEffect, useMemo, useState } from "react";
import { httpErrorToHuman } from "@/api/axios.ts";
import { useUserSettingMapEntry } from "@/lib/userSettings.ts";
import { useServerStore } from "@/stores/server.ts";
import { getConfig, queryPlayers } from "./api.ts";
import {
	defaultServerPreference,
	serverPreferenceSchema,
	type Config,
	type QueryView,
} from "./schemas.ts";

const SETTINGS_KEY = "ily.gfs.playerlisting::server_config";

export function usePlayerListing(enabled = true) {
	const server = useServerStore((state) => state.server);
	const [preference, setPreference] = useUserSettingMapEntry(
		SETTINGS_KEY,
		server.uuid,
		serverPreferenceSchema,
		defaultServerPreference,
	);
	const [config, setConfig] = useState<Config | null>(null);
	const [snapshot, setSnapshot] = useState<QueryView | null>(null);
	const [loading, setLoading] = useState(enabled);
	const [error, setError] = useState("");
	const [refreshToken, setRefreshToken] = useState(0);

	useEffect(() => {
		if (!enabled) return;
		const controller = new AbortController();
		setLoading(true);
		setError("");
		getConfig(server.uuid, controller.signal)
			.then(setConfig)
			.catch((reason) => {
				if (!controller.signal.aborted) setError(httpErrorToHuman(reason));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [enabled, server.uuid]);

	const gameId = useMemo(() => {
		if (!config) return "";
		return config.games.some((game) => game.game_id === preference.game_id)
			? preference.game_id
			: (config.games[0]?.game_id ?? "");
	}, [config, preference.game_id]);

	const refresh = useCallback(() => setRefreshToken((value) => value + 1), []);

	useEffect(() => {
		if (!enabled || !config || !gameId) return;
		let active = true;
		let controller: AbortController | null = null;

		const fetchSnapshot = async () => {
			controller?.abort();
			controller = new AbortController();
			setLoading(true);
			setError("");
			try {
				const next = await queryPlayers(server.uuid, preference, gameId, controller.signal);
				if (active) setSnapshot(next);
			} catch (reason) {
				if (active && !controller.signal.aborted) setError(httpErrorToHuman(reason));
			} finally {
				if (active && !controller.signal.aborted) setLoading(false);
			}
		};

		void fetchSnapshot();
		const timer = window.setInterval(() => void fetchSnapshot(), 20_000);
		return () => {
			active = false;
			window.clearInterval(timer);
			controller?.abort();
		};
	}, [enabled, config, gameId, preference, refreshToken, server.uuid]);

	return {
		server,
		config,
		preference,
		setPreference,
		gameId,
		snapshot,
		loading,
		error,
		refresh,
	};
}

