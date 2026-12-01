import { faUsers } from "@fortawesome/free-solid-svg-icons";
import StatCard from "@/elements/data-display/StatCard.tsx";
import { useServerCan } from "@/plugins/usePermissions.ts";
import { useServerStore } from "@/stores/server.ts";
import { resolvePlayerCountCardState } from "./playerCountCard.ts";
import {
	readServerAvailability,
	shouldQueryPlayerCount,
	shouldShowPlayerCount,
} from "./routeVisibility.ts";
import { usePlayerListing } from "./usePlayerListing.ts";

export default function PlayerCountCard() {
	const server = useServerStore((state) => state.server);
	const canView = useServerCan("playerlisting.view");
	const mappingEnabled = readServerAvailability(server) === true;
	const queryEnabled = shouldQueryPlayerCount(canView, server);
	const { snapshot, loading, error, gameId } = usePlayerListing(queryEnabled);
	if (!shouldShowPlayerCount(canView)) return null;

	const card = resolvePlayerCountCardState({ mappingEnabled, loading, error, gameId, snapshot });
	return (
		<StatCard
			icon={faUsers}
			label="在線玩家"
			order={90}
			value={card.value}
			limit={card.limit}
			details={card.details}
			progress={card.progress}
			total={card.total}
		/>
	);
}
