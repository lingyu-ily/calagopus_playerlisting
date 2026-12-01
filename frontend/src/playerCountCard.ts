import type { QueryView } from "./schemas.ts";

export interface PlayerCountCardState {
	value: string;
	limit: string | null;
	details: string | null;
	progress: number | null;
	total: number | null;
}

interface PlayerCountCardInput {
	mappingEnabled: boolean;
	loading: boolean;
	error: string;
	gameId: string;
	snapshot: QueryView | null;
}

function status(value: string): PlayerCountCardState {
	return { value, limit: null, details: null, progress: null, total: null };
}

export function resolvePlayerCountCardState({
	mappingEnabled,
	loading,
	error,
	gameId,
	snapshot,
}: PlayerCountCardInput): PlayerCountCardState {
	if (!mappingEnabled) return status("尚未設定");
	if (loading) return status("更新中…");
	if (error) return status("查詢失敗");
	if (!gameId) return status("尚未設定");
	if (snapshot?.online === false) return status("伺服器離線");
	if (!snapshot) return status("更新中…");

	return {
		value: snapshot.num_players.toString(),
		limit: snapshot.max_players.toString(),
		details: snapshot.ping == null ? null : `${snapshot.ping} ms`,
		progress: snapshot.num_players,
		total: snapshot.max_players > 0 ? snapshot.max_players : null,
	};
}
