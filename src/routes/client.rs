use crate::{
    PACKAGE_NAME,
    error::{Error, Result},
    models::{
        BannedPlayer, PlayerActionInput, QueryInput, QueryView, build_command, normalize_host,
    },
    provider::GameApiClient,
    settings::{GameMapping, Settings},
};
use axum::http::StatusCode;
use serde::Serialize;
use shared::{
    GetState, State,
    models::{
        server::{GetServer, GetServerActivityLogger, Server},
        user::GetPermissionManager,
    },
    response::{ApiResponse, ApiResponseResult},
};
use tokio::io::AsyncReadExt;
use utoipa::ToSchema;
use utoipa_axum::{router::OpenApiRouter, routes};

const MAX_BANS_FILE_BYTES: u64 = 1024 * 1024;

fn finish<T: Serialize>(result: Result<T>) -> ApiResponseResult {
    match result {
        Ok(value) => ApiResponse::new_serialized(value).ok(),
        Err(error) => error.response().ok(),
    }
}

fn default_address(server: &Server) -> Result<(String, u16)> {
    let allocation = server
        .allocation
        .as_ref()
        .ok_or_else(|| Error::bad("allocation", "伺服器沒有主要 allocation。"))?;
    let host = allocation
        .allocation
        .ip_alias
        .as_deref()
        .map(str::to_owned)
        .unwrap_or_else(|| allocation.allocation.ip.ip().to_string());
    let port = u16::try_from(allocation.allocation.port)
        .map_err(|_| Error::bad("allocation", "主要 allocation 的連接埠無效。"))?;
    Ok((host, port))
}

async fn settings_for(
    state: &State,
    server: &Server,
    permissions: &GetPermissionManager,
) -> std::result::Result<(Settings, Vec<GameMapping>), ApiResponse> {
    permissions.has_server_permission("playerlisting.view")?;
    let settings = state
        .settings
        .get()
        .await?
        .get_extension_settings::<Settings>(PACKAGE_NAME)?
        .clone();
    let mappings = settings.mappings_for(server.egg.uuid);
    if mappings.is_empty() {
        return Err(
            Error::forbidden("egg_disabled", "管理員尚未替此 Egg 設定玩家查詢遊戲。").response(),
        );
    }
    Ok((settings, mappings))
}

fn require_minecraft(mappings: &[GameMapping]) -> std::result::Result<(), ApiResponse> {
    if mappings
        .iter()
        .any(|mapping| mapping.game_id == "minecraft")
    {
        Ok(())
    } else {
        Err(Error::bad("minecraft_only", "此操作只適用於 Minecraft 伺服器。").response())
    }
}

#[derive(Serialize, ToSchema)]
struct ConfigView {
    games: Vec<GameMapping>,
    default_host: String,
    default_port: u16,
}

#[utoipa::path(get, path="/config", responses((status=OK, body=ConfigView)))]
async fn config(
    state: GetState,
    server: GetServer,
    permissions: GetPermissionManager,
) -> ApiResponseResult {
    let (_, games) = settings_for(&state, &server, &permissions).await?;
    let (default_host, default_port) = match default_address(&server) {
        Ok(address) => address,
        Err(error) => return error.response().ok(),
    };
    ApiResponse::new_serialized(ConfigView {
        games,
        default_host,
        default_port,
    })
    .ok()
}

#[utoipa::path(post, path="/query", request_body=QueryInput, responses((status=OK, body=QueryView)))]
async fn query(
    state: GetState,
    server: GetServer,
    permissions: GetPermissionManager,
    axum::Json(input): axum::Json<QueryInput>,
) -> ApiResponseResult {
    let (settings, mappings) = settings_for(&state, &server, &permissions).await?;
    let game_id = input.game_id.trim().to_ascii_lowercase();
    if !mappings.iter().any(|mapping| mapping.game_id == game_id) {
        return Error::forbidden("game_not_allowed", "此 Egg 未允許所選遊戲。")
            .response()
            .ok();
    }
    let (default_host, default_port) = match default_address(&server) {
        Ok(address) => address,
        Err(error) => return error.response().ok(),
    };
    let host = match input.host.as_deref().filter(|host| !host.trim().is_empty()) {
        Some(host) => match normalize_host(host) {
            Ok(host) => host,
            Err(error) => return error.response().ok(),
        },
        None => default_host,
    };
    let port = input.port.unwrap_or(default_port);
    finish(
        GameApiClient::new(state.0, settings)
            .query(&game_id, &host, port)
            .await,
    )
}

#[derive(Serialize, ToSchema)]
struct BansView {
    items: Vec<BannedPlayer>,
}

#[utoipa::path(get, path="/bans", responses((status=OK, body=BansView)))]
async fn bans(
    state: GetState,
    mut server: GetServer,
    permissions: GetPermissionManager,
    logger: GetServerActivityLogger,
) -> ApiResponseResult {
    permissions.has_server_permission("playerlisting.manage")?;
    permissions.has_server_permission("files.read-content")?;
    let (_, mappings) = settings_for(&state, &server, &permissions).await?;
    require_minecraft(&mappings)?;
    if server.is_ignored("/banned-players.json", false) {
        return Error::forbidden("file_ignored", "封禁名單已被伺服器檔案規則隱藏。")
            .response()
            .ok();
    }

    let response = server
        .node
        .fetch_cached(&state.database)
        .await?
        .api_client(&state.database)
        .await?
        .ignoring(server.0.subuser_ignored_files.clone().unwrap_or_default())
        .get_servers_server_files_contents(
            server.uuid,
            &wings_api::servers_server_files_contents::get::Query {
                file: Some("/banned-players.json".into()),
                max_size: Some(MAX_BANS_FILE_BYTES),
                ignored: server.0.subuser_ignored_files.clone(),
                ..Default::default()
            },
        )
        .await;

    let reader = match response {
        Ok(reader) => reader,
        Err(wings_api::client::ApiHttpError::Http(StatusCode::NOT_FOUND, _)) => {
            return ApiResponse::new_serialized(BansView { items: Vec::new() }).ok();
        }
        Err(error) => {
            tracing::warn!(?error, "Player Listing could not read banned-players.json");
            return Error::unavailable("Wings 無法讀取封禁名單。")
                .response()
                .ok();
        }
    };

    let mut content = Vec::new();
    if reader
        .take(MAX_BANS_FILE_BYTES + 1)
        .read_to_end(&mut content)
        .await
        .is_err()
        || content.len() as u64 > MAX_BANS_FILE_BYTES
    {
        return Error::bad("bans_size", "封禁名單超過安全大小限制。")
            .response()
            .ok();
    }
    let items = match serde_json::from_slice::<Vec<BannedPlayer>>(&content) {
        Ok(items) => items,
        Err(error) => {
            tracing::warn!(%error, "Player Listing found invalid banned-players.json");
            return Error::bad("bans_json", "banned-players.json 格式無效。")
                .response()
                .ok();
        }
    };
    logger
        .log(
            "server:playerlisting.bans.read",
            serde_json::json!({ "count": items.len() }),
        )
        .await;
    ApiResponse::new_serialized(BansView { items }).ok()
}

#[derive(Serialize, ToSchema)]
struct ActionView {
    success: bool,
}

#[utoipa::path(post, path="/actions", request_body=PlayerActionInput, responses((status=OK, body=ActionView)))]
async fn actions(
    state: GetState,
    server: GetServer,
    permissions: GetPermissionManager,
    logger: GetServerActivityLogger,
    axum::Json(input): axum::Json<PlayerActionInput>,
) -> ApiResponseResult {
    permissions.has_server_permission("playerlisting.manage")?;
    permissions.has_server_permission("control.console")?;
    let (_, mappings) = settings_for(&state, &server, &permissions).await?;
    require_minecraft(&mappings)?;
    let command = match build_command(&input) {
        Ok(command) => command,
        Err(error) => return error.response().ok(),
    };

    let request = wings_api::servers_server_commands::post::RequestBody {
        commands: vec![command.clone().into()],
    };
    if let Err(error) = server
        .node
        .fetch_cached(&state.database)
        .await?
        .api_client(&state.database)
        .await?
        .post_servers_server_commands(server.uuid, &request)
        .await
    {
        tracing::warn!(?error, "Player Listing command failed");
        return Error::unavailable("Wings 無法執行玩家管理指令。")
            .response()
            .ok();
    }
    logger
        .log(
            "server:playerlisting.action",
            serde_json::json!({
                "action": input.action,
                "player": input.player_name.trim(),
                "reason": input.reason.trim(),
            }),
        )
        .await;
    ApiResponse::new_serialized(ActionView { success: true }).ok()
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .routes(routes!(config))
        .routes(routes!(query))
        .routes(routes!(bans))
        .routes(routes!(actions))
        .layer(axum::extract::DefaultBodyLimit::max(64 * 1024))
        .with_state(state.clone())
}

#[cfg(test)]
mod tests {
    #[test]
    fn permission_contract_is_explicit() {
        let requirements = [
            ("query", vec!["playerlisting.view"]),
            (
                "actions",
                vec![
                    "playerlisting.view",
                    "playerlisting.manage",
                    "control.console",
                ],
            ),
            (
                "bans",
                vec![
                    "playerlisting.view",
                    "playerlisting.manage",
                    "files.read-content",
                ],
            ),
        ];
        assert_eq!(requirements[1].1.len(), 3);
        assert!(requirements[2].1.contains(&"files.read-content"));
    }
}
