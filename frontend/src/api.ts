import { axiosInstance } from "@/api/axios.ts";
import {
	bansSchema,
	configSchema,
	eggsSchema,
	gamesSchema,
	queryViewSchema,
	settingsSchema,
	type PlayerAction,
	type ServerPreference,
	type Settings,
} from "./schemas.ts";

const adminBase = "/api/admin/extensions/ily.gfs.playerlisting";
const serverBase = (uuid: string) =>
	`/api/client/servers/${encodeURIComponent(uuid)}/extensions/ily.gfs.playerlisting`;

export async function getSettings(signal?: AbortSignal) {
	const { data } = await axiosInstance.get(`${adminBase}/settings`, { signal });
	return settingsSchema.parse(data);
}

export async function saveSettings(settings: Settings) {
	const { data } = await axiosInstance.put(`${adminBase}/settings`, settingsSchema.parse(settings));
	return settingsSchema.parse(data);
}

export async function getEggs(signal?: AbortSignal) {
	const items: ReturnType<typeof eggsSchema.parse>["items"] = [];
	for (let page = 1; page <= 100; page += 1) {
		const { data } = await axiosInstance.get(`${adminBase}/eggs`, { params: { page }, signal });
		const result = eggsSchema.parse(data);
		items.push(...result.items);
		if (items.length >= result.total || result.items.length === 0) break;
	}
	return items;
}

export async function getGames(signal?: AbortSignal) {
	const { data } = await axiosInstance.get(`${adminBase}/games`, { signal });
	return gamesSchema.parse(data);
}

export async function getConfig(uuid: string, signal?: AbortSignal) {
	const { data } = await axiosInstance.get(`${serverBase(uuid)}/config`, { signal });
	return configSchema.parse(data);
}

export async function queryPlayers(uuid: string, preference: ServerPreference, gameId: string, signal?: AbortSignal) {
	const { data } = await axiosInstance.post(
		`${serverBase(uuid)}/query`,
		{
			game_id: gameId,
			host: preference.host.trim() || null,
			port: preference.port,
		},
		{ signal, timeout: 15_000 },
	);
	return queryViewSchema.parse(data);
}

export async function getBans(uuid: string) {
	const { data } = await axiosInstance.get(`${serverBase(uuid)}/bans`);
	return bansSchema.parse(data).items;
}

export async function runPlayerAction(
	uuid: string,
	action: PlayerAction,
	playerName: string,
	reason = "",
) {
	await axiosInstance.post(`${serverBase(uuid)}/actions`, {
		action,
		player_name: playerName,
		reason,
	});
}

