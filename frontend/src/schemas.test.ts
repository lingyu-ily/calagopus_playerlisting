import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { queryViewSchema, serverPreferenceSchema, settingsSchema } from "./schemas.ts";

describe("Player Listing schemas", () => {
	it("accepts a normalized player response", () => {
		const value = queryViewSchema.parse({
			online: true,
			game_id: "minecraft",
			num_players: 1,
			max_players: 20,
			ping: 42,
			players: [{ name: "Steve", uuid: null, ping: null, discord: null, steam: null, identifier: null }],
		});
		assert.equal(value.players[0]?.name, "Steve");
	});

	it("rejects invalid per-server ports", () => {
		assert.equal(serverPreferenceSchema.safeParse({ host: "", port: 70000, game_id: "minecraft" }).success, false);
	});

	it("rejects malformed mappings", () => {
		assert.equal(settingsSchema.safeParse({ api_base_url: "https://example.com", mappings: [{ egg_uuid: "bad", game_id: "minecraft", game_name: "Minecraft" }] }).success, false);
	});
});

