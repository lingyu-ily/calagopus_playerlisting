import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { resolvePlayerCountCardState } from "./playerCountCard.ts";
import type { QueryView } from "./schemas.ts";

const onlineSnapshot: QueryView = {
	online: true,
	game_id: "minecraft",
	num_players: 7,
	max_players: 20,
	ping: 42,
	players: [],
};

function resolve(overrides: Partial<Parameters<typeof resolvePlayerCountCardState>[0]> = {}) {
	return resolvePlayerCountCardState({
		mappingEnabled: true,
		loading: false,
		error: "",
		gameId: "minecraft",
		snapshot: onlineSnapshot,
		...overrides,
	});
}

describe("Player Listing console stat card", () => {
	it("formats the online count, limit, and latency", () => {
		assert.deepEqual(resolve(), {
			value: "7",
			limit: "20",
			details: "42 ms",
			progress: 7,
			total: 20,
		});
	});

	it("normalizes non-online states", () => {
		assert.equal(resolve({ mappingEnabled: false }).value, "尚未設定");
		assert.equal(resolve({ loading: true }).value, "更新中…");
		assert.equal(resolve({ error: "逾時" }).value, "查詢失敗");
		assert.equal(resolve({ gameId: "" }).value, "尚未設定");
		assert.equal(resolve({ snapshot: { ...onlineSnapshot, online: false } }).value, "伺服器離線");
	});

	it("registers only in the right-side stat card slot", async () => {
		const source = await readFile(new URL("./index.tsx", import.meta.url), "utf8");
		assert.match(source, /addStatCard\(PlayerCountCard\)/);
		assert.doesNotMatch(source, /addStatBlock\(/);
	});
});
