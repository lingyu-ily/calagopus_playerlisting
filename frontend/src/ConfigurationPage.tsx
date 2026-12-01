import {
	Alert,
	Button,
	Group,
	Image,
	MultiSelect,
	Paper,
	Select,
	Stack,
	Text,
	TextInput,
	Title,
} from "@mantine/core";
import { useEffect, useMemo, useState } from "react";
import { httpErrorToHuman } from "@/api/axios.ts";
import { getEggs, getGames, getSettings, saveSettings } from "./api.ts";
import type { GameCatalogEntry, Settings } from "./schemas.ts";

export default function ConfigurationPage() {
	const [settings, setSettings] = useState<Settings | null>(null);
	const [eggs, setEggs] = useState<{ uuid: string; label: string }[]>([]);
	const [games, setGames] = useState<GameCatalogEntry[]>([]);
	const [selectedEggs, setSelectedEggs] = useState<string[]>([]);
	const [selectedGame, setSelectedGame] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [loadingGames, setLoadingGames] = useState(false);
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(false);

	const loadGames = async () => {
		setLoadingGames(true);
		setError("");
		try {
			setGames(await getGames());
		} catch (reason) {
			setError(httpErrorToHuman(reason));
		} finally {
			setLoadingGames(false);
		}
	};

	useEffect(() => {
		let active = true;
		Promise.all([getSettings(), getEggs(), getGames()])
			.then(([nextSettings, nextEggs, nextGames]) => {
				if (!active) return;
				setSettings(nextSettings);
				setEggs(nextEggs);
				setGames(nextGames);
			})
			.catch((reason) => active && setError(httpErrorToHuman(reason)));
		return () => {
			active = false;
		};
	}, []);

	const eggLabels = useMemo(() => new Map(eggs.map((egg) => [egg.uuid, egg.label])), [eggs]);

	const addMappings = () => {
		if (!settings || !selectedGame || selectedEggs.length === 0) return;
		const game = games.find((candidate) => candidate.id === selectedGame);
		if (!game) return;
		const mappings = [...settings.mappings];
		for (const eggUuid of selectedEggs) {
			if (!mappings.some((mapping) => mapping.egg_uuid === eggUuid && mapping.game_id === game.id)) {
				mappings.push({ egg_uuid: eggUuid, game_id: game.id, game_name: game.name });
			}
		}
		setSettings({ ...settings, mappings });
		setSelectedEggs([]);
		setSelectedGame(null);
		setSaved(false);
	};

	const removeMapping = (eggUuid: string, gameId: string) => {
		if (!settings) return;
		setSettings({
			...settings,
			mappings: settings.mappings.filter(
				(mapping) => mapping.egg_uuid !== eggUuid || mapping.game_id !== gameId,
			),
		});
		setSaved(false);
	};

	const save = async () => {
		if (!settings) return;
		setBusy(true);
		setError("");
		setSaved(false);
		try {
			setSettings(await saveSettings(settings));
			setSaved(true);
		} catch (reason) {
			setError(httpErrorToHuman(reason));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Stack>
			<Group>
				<Image src="/ily_gfs_playerlisting_icon.jpg" alt="Player Listing" w={72} h={72} radius="md" />
				<Stack gap={0}>
					<Title order={2}>Player Listing</Title>
					<Text c="dimmed">多遊戲玩家列表與 Minecraft 玩家管理</Text>
				</Stack>
			</Group>
			{error && <Alert color="red">{error}</Alert>}
			{saved && <Alert color="green">設定已儲存。</Alert>}
			{!settings ? (
				<Text>載入設定中…</Text>
			) : (
				<>
					<Paper withBorder p="lg">
						<Stack>
							<Title order={3}>查詢服務</Title>
							<TextInput
								label="API URL"
								description="伺服器端會代理此服務；一般使用者不會看到這個 URL。"
								value={settings.api_base_url}
								disabled={busy}
								onChange={(event) => {
									setSettings({ ...settings, api_base_url: event.currentTarget.value });
									setSaved(false);
								}}
							/>
							<Group justify="flex-end">
								<Button variant="default" loading={loadingGames} onClick={() => void loadGames()}>
									重新載入遊戲目錄
								</Button>
							</Group>
						</Stack>
					</Paper>

					<Paper withBorder p="lg">
						<Stack>
							<Title order={3}>Egg 與遊戲對應</Title>
							<MultiSelect
								label="選擇 Egg"
								searchable
								value={selectedEggs}
								data={eggs.map((egg) => ({ value: egg.uuid, label: egg.label }))}
								onChange={setSelectedEggs}
							/>
							<Select
								label="選擇遊戲"
								searchable
								clearable
								value={selectedGame}
								data={games.map((game) => ({ value: game.id, label: `${game.name} (${game.id})` }))}
								onChange={setSelectedGame}
							/>
							<Group justify="flex-end">
								<Button disabled={!selectedGame || selectedEggs.length === 0} onClick={addMappings}>
									加入對應
								</Button>
							</Group>
							{settings.mappings.length === 0 ? (
								<Text c="dimmed">尚未建立任何對應；未對應的 Egg 不會顯示玩家列表入口。</Text>
							) : (
								<Stack gap="xs">
									{settings.mappings.map((mapping) => (
										<Paper key={`${mapping.egg_uuid}:${mapping.game_id}`} withBorder p="sm">
											<Group justify="space-between" wrap="nowrap">
												<div>
													<Text fw={600}>{eggLabels.get(mapping.egg_uuid) ?? mapping.egg_uuid}</Text>
													<Text size="sm" c="dimmed">{mapping.game_name}（{mapping.game_id}）</Text>
												</div>
												<Button color="red" variant="light" size="xs" onClick={() => removeMapping(mapping.egg_uuid, mapping.game_id)}>
													刪除
												</Button>
											</Group>
										</Paper>
									))}
								</Stack>
							)}
						</Stack>
					</Paper>
					<Group justify="flex-end">
						<Button loading={busy} onClick={() => void save()}>儲存全部設定</Button>
					</Group>
				</>
			)}
		</Stack>
	);
}

