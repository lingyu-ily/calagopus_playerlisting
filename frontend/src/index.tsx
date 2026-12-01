import { faUsers } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { axiosInstance } from "@/api/axios.ts";
import { Extension, type ExtensionContext } from "shared";
import ConfigurationPage from "./ConfigurationPage.tsx";
import PlayerCountCard from "./PlayerCountCard.tsx";
import PlayerListingPage from "./PlayerListingPage.tsx";
import { captureServerAvailability, showForCurrentServer } from "./routeVisibility.ts";

class PlayerListingExtension extends Extension {
	public cardConfigurationPage = ConfigurationPage;
	public cardIcon = <img src="/ily_gfs_playerlisting_icon.jpg" alt="Player Listing" width={34} height={34} style={{ borderRadius: 7 }} />;

	public initialize(ctx: ExtensionContext): void {
		axiosInstance.interceptors.response.use((response) => {
			captureServerAvailability(response.config.url, response.data);
			return response;
		});
		ctx.extensionRegistry.permissionIcons.addServerPermissionIcon("playerlisting", <FontAwesomeIcon icon={faUsers} />);
		ctx.extensionRegistry.routes.addServerRoute({
			name: "玩家列表",
			path: "/players",
			icon: faUsers,
			element: PlayerListingPage,
			permission: "playerlisting.view",
			filter: showForCurrentServer,
		});
		ctx.extensionRegistry.pages.server.console.addStatCard(PlayerCountCard);
	}
}

export default new PlayerListingExtension();
