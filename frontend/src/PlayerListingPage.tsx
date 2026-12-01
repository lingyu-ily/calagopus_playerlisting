import { faArrowsRotate, faCopy, faUserGear, faUsers } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
	Alert,
	Avatar,
	Badge,
	Button,
	Divider,
	Group,
	Modal,
	Paper,
	ScrollArea,
	Select,
	Stack,
	Tabs,
	Text,
	TextInput,
	Title,
} from "@mantine/core";
import { useEffect, useMemo, useState } from "react";
import { httpErrorToHuman } from "@/api/axios.ts";
import ServerContentContainer from "@/elements/containers/ServerContentContainer.tsx";
import { useServerCan } from "@/plugins/usePermissions.ts";
import { useToast } from "@/providers/ToastProvider.tsx";
import { getBans, runPlayerAction } from "./api.ts";
import {
	defaultServerPreference,
	serverPreferenceSchema,
	type BannedPlayer,
	type Player,
	type PlayerAction,
} from "./schemas.ts";
import { usePlayerListing } from "./usePlayerListing.ts";

const profileCache = new Map<string, string | null>();

function normalizedMinecraftUuid(value: string | null | undefined) {
	if (!value) return null;
	const compact = value.replaceAll("-", "");
	return /^[a-fA-F0-9]{32}$/.test(compact) ? compact : null;
}

export default function PlayerListingPage() {
	const {
		server,
		config,
		preference,
		setPreference,
		gameId,
		snapshot,
		loading,
		error,
		refresh,
	} = usePlayerListing();
	const { addToast } = useToast();
	const canManage = useServerCan(["playerlisting.manage", "control.console"], false);
	const canReadBans = useServerCan(["playerlisting.manage", "files.read-content"], false);
	const [tab, setTab] = useState<string | null>("players");
	const [draftHost, setDraftHost] = useState(preference.host);
	const [draftPort, setDraftPort] = useState(preference.port?.toString() ?? "");
	const [draftGame, setDraftGame] = useState(preference.game_id);
	const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
	const [reason, setReason] = useState("");
	const [actionBusy, setActionBusy] = useState(false);
	const [bansOpened, setBansOpened] = useState(false);
	const [bans, setBans] = useState<BannedPlayer[]>([]);
	const [bansLoading, setBansLoading] = useState(false);
	const [bansError, setBansError] = useState("");
	const [profileIds, setProfileIds] = useState<Record<string, string | null>>({});

	useEffect(() => {
		setDraftHost(preference.host);
		setDraftPort(preference.port?.toString() ?? "");
		setDraftGame(preference.game_id || gameId);
	}, [preference, gameId]);

	useEffect(() => {
		if (gameId !== "minecraft" || !snapshot?.players.length) return;
		const controller = new AbortController();
		for (const player of snapshot.players) {
			const direct = normalizedMinecraftUuid(player.uuid);
			if (direct) {
				setProfileIds((current) => ({ ...current, [player.name]: direct }));
				continue;
			}
			if (profileCache.has(player.name)) {
				setProfileIds((current) => ({ ...current, [player.name]: profileCache.get(player.name) ?? null }));
				continue;
			}
			fetch(`https://playerdb.co/api/player/minecraft/${encodeURIComponent(player.name)}`, {
				signal: controller.signal,
			})
				.then((response) => (response.ok ? response.json() : Promise.reject(new Error("profile"))))
				.then((data: { data?: { player?: { id?: unknown } } }) => {
					const id = typeof data.data?.player?.id === "string" ? normalizedMinecraftUuid(data.data.player.id) : null;
					profileCache.set(player.name, id);
					setProfileIds((current) => ({ ...current, [player.name]: id }));
				})
				.catch(() => {
					if (!controller.signal.aborted) profileCache.set(player.name, null);
				});
		}
		return () => controller.abort();
	}, [gameId, snapshot?.players]);

	const currentAddress = useMemo(() => {
		if (!config) return "—";
		return `${preference.host || config.default_host}:${preference.port ?? config.default_port}`;
	}, [config, preference]);

	const copy = async (value: string, label: string) => {
		try {
			await navigator.clipboard.writeText(value);
			addToast(`${label} 已複製。`, "success");
		} catch {
			addToast("無法寫入剪貼簿。", "error");
		}
	};

	const execute = async (action: PlayerAction, playerName: string, actionReason = "") => {
		setActionBusy(true);
		try {
			await runPlayerAction(server.uuid, action, playerName, actionReason);
			addToast("玩家管理指令已送出。", "success");
			setSelectedPlayer(null);
			setReason("");
			refresh();
			return true;
		} catch (cause) {
			addToast(httpErrorToHuman(cause), "error");
			return false;
		} finally {
			setActionBusy(false);
		}
	};

	const loadBans = async () => {
		setBansOpened(true);
		setBansLoading(true);
		setBansError("");
		try {
			setBans(await getBans(server.uuid));
		} catch (cause) {
			setBansError(httpErrorToHuman(cause));
		} finally {
			setBansLoading(false);
		}
	};

	const savePreference = () => {
		const parsedPort = draftPort.trim() === "" ? null : Number(draftPort);
		const parsed = serverPreferenceSchema.safeParse({
			host: draftHost.trim(),
			port: parsedPort,
			game_id: draftGame,
		});
		if (!parsed.success || (draftGame && !config?.games.some((game) => game.game_id === draftGame))) {
			addToast("伺服器查詢設定格式無效。", "error");
			return;
		}
		setPreference(parsed.data);
		addToast("個人伺服器設定已儲存。", "success");
	};

	return (
		<ServerContentContainer title="玩家列表">
			<Tabs value={tab} onChange={setTab}>
				<Tabs.List>
					<Tabs.Tab value="players" leftSection={<FontAwesomeIcon icon={faUsers} />}>玩家</Tabs.Tab>
					<Tabs.Tab value="settings">查詢設定</Tabs.Tab>
				</Tabs.List>

				<Tabs.Panel value="players" pt="md">
					<Stack>
						<Paper withBorder p="lg">
							<Group justify="space-between" align="flex-start">
								<div>
									<Title order={3}>連線玩家</Title>
									<Text c="dimmed" size="sm">{currentAddress}</Text>
								</div>
								<Group>
									{snapshot?.ping != null && <Badge variant="light">{snapshot.ping} ms</Badge>}
									<Badge color={snapshot?.online ? "green" : "gray"}>
										{snapshot?.online ? `${snapshot.num_players} / ${snapshot.max_players}` : "離線"}
									</Badge>
									<Button variant="default" loading={loading} onClick={refresh} leftSection={<FontAwesomeIcon icon={faArrowsRotate} />}>
										重新整理
									</Button>
								</Group>
							</Group>
						</Paper>

						{error && <Alert color="red">{error}</Alert>}
						{!gameId && !loading && <Alert color="yellow">請先在管理後台建立 Egg 對應，並於查詢設定選擇遊戲。</Alert>}
						{snapshot && !snapshot.online && !loading && <Alert color="gray">遊戲伺服器目前離線或無法回應查詢。</Alert>}

						{snapshot?.online && snapshot.players.length === 0 && <Text c="dimmed">目前沒有在線玩家。</Text>}
						{snapshot?.players.map((player, index) => {
							const minecraftUuid = profileIds[player.name] ?? normalizedMinecraftUuid(player.uuid);
							return (
								<Paper key={`${player.name}:${player.uuid ?? index}`} withBorder p="md">
									<Group justify="space-between" wrap="nowrap">
										<Group wrap="nowrap">
											<Avatar src={minecraftUuid ? `https://crafatar.com/avatars/${minecraftUuid}?overlay=true` : undefined} radius="sm">
												{player.name.slice(0, 2).toUpperCase()}
											</Avatar>
											<div>
												<Text fw={600}>{player.name}</Text>
												<Text size="sm" c="dimmed">{player.ping != null ? `${player.ping} ms` : "延遲未知"}</Text>
											</div>
										</Group>
										<Group gap="xs" justify="flex-end">
											{(minecraftUuid ?? player.uuid) && <Button size="xs" variant="light" onClick={() => void copy(minecraftUuid ?? player.uuid ?? "", "UUID")} leftSection={<FontAwesomeIcon icon={faCopy} />}>UUID</Button>}
											{player.discord && <Button size="xs" variant="light" color="violet" onClick={() => void copy(player.discord ?? "", "Discord")}>Discord</Button>}
											{player.steam && <Button size="xs" variant="light" color="green" onClick={() => void copy(player.steam ?? "", "Steam")}>Steam</Button>}
											{player.identifier && <Button size="xs" variant="light" color="orange" onClick={() => void copy(player.identifier ?? "", "Identifier")}>ID</Button>}
											{gameId === "minecraft" && canManage && <Button size="xs" onClick={() => setSelectedPlayer(player)} leftSection={<FontAwesomeIcon icon={faUserGear} />}>管理</Button>}
										</Group>
									</Group>
								</Paper>
							);
						})}

						{gameId === "minecraft" && canReadBans && (
							<Group justify="flex-end"><Button variant="light" onClick={() => void loadBans()}>查看封禁名單</Button></Group>
						)}
					</Stack>
				</Tabs.Panel>

				<Tabs.Panel value="settings" pt="md">
					<Paper withBorder p="lg">
						<Stack>
							<Title order={3}>個人伺服器查詢設定</Title>
							<Text c="dimmed" size="sm">設定會同步至你的 Calagopus 帳號，並只套用於這台伺服器。</Text>
							<TextInput label="自訂 IP／網域" placeholder={config?.default_host ?? "play.example.com"} value={draftHost} onChange={(event) => setDraftHost(event.currentTarget.value)} />
							<TextInput label="自訂查詢連接埠" type="number" placeholder={config?.default_port.toString() ?? "25565"} value={draftPort} onChange={(event) => setDraftPort(event.currentTarget.value)} />
							<Select label="遊戲" value={draftGame || null} data={(config?.games ?? []).map((game) => ({ value: game.game_id, label: `${game.game_name}（${game.game_id}）` }))} onChange={(value) => setDraftGame(value ?? "")} />
							<Text size="sm" c="dimmed">目前使用：{currentAddress}</Text>
							<Group justify="flex-end">
								<Button variant="default" onClick={() => {
									setPreference(defaultServerPreference);
									setDraftHost(""); setDraftPort(""); setDraftGame(config?.games[0]?.game_id ?? "");
								}}>重設</Button>
								<Button onClick={savePreference}>儲存設定</Button>
							</Group>
						</Stack>
					</Paper>
				</Tabs.Panel>
			</Tabs>

			<Modal opened={!!selectedPlayer} onClose={() => setSelectedPlayer(null)} title={`管理 ${selectedPlayer?.name ?? "玩家"}`}>
				<Stack>
					<TextInput label="Kick／Ban 原因" value={reason} maxLength={128} onChange={(event) => setReason(event.currentTarget.value)} />
					<Group grow>
						<Button color="orange" loading={actionBusy} onClick={() => selectedPlayer && void execute("kick", selectedPlayer.name, reason)}>踢出</Button>
						<Button color="red" loading={actionBusy} onClick={() => selectedPlayer && void execute("ban", selectedPlayer.name, reason)}>封禁</Button>
					</Group>
					<Divider />
					<Group grow>
						<Button color="green" loading={actionBusy} onClick={() => selectedPlayer && void execute("op", selectedPlayer.name)}>授予 OP</Button>
						<Button color="yellow" loading={actionBusy} onClick={() => selectedPlayer && void execute("deop", selectedPlayer.name)}>移除 OP</Button>
					</Group>
				</Stack>
			</Modal>

			<Modal opened={bansOpened} onClose={() => setBansOpened(false)} title="Minecraft 封禁名單" size="lg">
				<Stack>
					{bansError && <Alert color="red">{bansError}</Alert>}
					{bansLoading && <Text>載入中…</Text>}
					{!bansLoading && !bansError && bans.length === 0 && <Text c="dimmed">目前沒有封禁玩家。</Text>}
					<ScrollArea.Autosize mah={520}>
						<Stack gap="xs">
							{bans.map((player) => (
								<Paper key={`${player.uuid}:${player.name}`} withBorder p="sm">
									<Group justify="space-between" wrap="nowrap">
										<div>
											<Text fw={600}>{player.name}</Text>
											<Text size="sm">{player.reason || "未提供原因"}</Text>
											<Text size="xs" c="dimmed">來源：{player.source || "未知"}｜建立：{player.created || "未知"}｜到期：{player.expires || "永久"}</Text>
										</div>
										<Button color="green" variant="light" size="xs" loading={actionBusy} onClick={async () => {
											if (await execute("unban", player.name)) await loadBans();
										}}>解除封禁</Button>
									</Group>
								</Paper>
							))}
						</Stack>
					</ScrollArea.Autosize>
				</Stack>
			</Modal>
		</ServerContentContainer>
	);
}

