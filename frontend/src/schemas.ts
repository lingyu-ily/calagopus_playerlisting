import { z } from "zod";

export const gameMappingSchema = z.object({
	egg_uuid: z.string().uuid(),
	game_id: z.string().min(1).max(64),
	game_name: z.string().min(1).max(128),
});

export const settingsSchema = z.object({
	api_base_url: z.string().url(),
	mappings: z.array(gameMappingSchema).max(5000),
});

export const eggSchema = z.object({ uuid: z.string().uuid(), label: z.string() });
export const eggsSchema = z.object({
	items: z.array(eggSchema),
	total: z.number().int().nonnegative(),
	page: z.number().int().positive(),
});

export const gameCatalogEntrySchema = z.object({
	id: z.string().min(1).max(64),
	name: z.string().min(1).max(128),
	image: z.string().nullable().optional(),
});
export const gamesSchema = z.array(gameCatalogEntrySchema);

export const configSchema = z.object({
	games: z.array(gameMappingSchema),
	default_host: z.string(),
	default_port: z.number().int().min(1).max(65535),
});

export const playerSchema = z.object({
	name: z.string(),
	uuid: z.string().nullable(),
	ping: z.number().int().nullable(),
	discord: z.string().nullable(),
	steam: z.string().nullable(),
	identifier: z.string().nullable(),
});

export const queryViewSchema = z.object({
	online: z.boolean(),
	game_id: z.string(),
	num_players: z.number().int().nonnegative(),
	max_players: z.number().int().nonnegative(),
	ping: z.number().int().nullable(),
	players: z.array(playerSchema),
});

export const bannedPlayerSchema = z.object({
	uuid: z.string(),
	name: z.string(),
	created: z.string(),
	source: z.string(),
	expires: z.string(),
	reason: z.string(),
});
export const bansSchema = z.object({ items: z.array(bannedPlayerSchema) });

export const serverPreferenceSchema = z.object({
	host: z.string().max(253),
	port: z.number().int().min(1).max(65535).nullable(),
	game_id: z.string().max(64),
});

export const defaultServerPreference: ServerPreference = { host: "", port: null, game_id: "" };

export type Settings = z.infer<typeof settingsSchema>;
export type GameMapping = z.infer<typeof gameMappingSchema>;
export type GameCatalogEntry = z.infer<typeof gameCatalogEntrySchema>;
export type Config = z.infer<typeof configSchema>;
export type QueryView = z.infer<typeof queryViewSchema>;
export type Player = z.infer<typeof playerSchema>;
export type BannedPlayer = z.infer<typeof bannedPlayerSchema>;
export type ServerPreference = z.infer<typeof serverPreferenceSchema>;
export type PlayerAction = "kick" | "ban" | "unban" | "op" | "deop";

