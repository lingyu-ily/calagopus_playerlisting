use crate::error::{Error, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use utoipa::ToSchema;

#[derive(Clone, Debug, Serialize, ToSchema, PartialEq)]
pub struct GameCatalogEntry {
    pub id: String,
    pub name: String,
    pub image: Option<String>,
}

#[derive(Clone, Debug, Deserialize, ToSchema)]
pub struct QueryInput {
    pub game_id: String,
    #[serde(default)]
    pub host: Option<String>,
    #[serde(default)]
    pub port: Option<u16>,
}

#[derive(Clone, Debug, Serialize, ToSchema, PartialEq)]
pub struct PlayerInfo {
    pub name: String,
    pub uuid: Option<String>,
    pub ping: Option<i64>,
    pub discord: Option<String>,
    pub steam: Option<String>,
    pub identifier: Option<String>,
}

#[derive(Clone, Debug, Serialize, ToSchema, PartialEq)]
pub struct QueryView {
    pub online: bool,
    pub game_id: String,
    pub num_players: u64,
    pub max_players: u64,
    pub ping: Option<i64>,
    pub players: Vec<PlayerInfo>,
}

#[derive(Clone, Debug, Serialize, Deserialize, ToSchema, PartialEq)]
pub struct BannedPlayer {
    #[serde(default)]
    pub uuid: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub created: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub expires: String,
    #[serde(default)]
    pub reason: String,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, ToSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PlayerAction {
    Kick,
    Ban,
    Unban,
    Op,
    Deop,
}

#[derive(Clone, Debug, Deserialize, ToSchema)]
pub struct PlayerActionInput {
    pub action: PlayerAction,
    pub player_name: String,
    #[serde(default)]
    pub reason: String,
}

fn text_at<'a>(value: &'a Value, paths: &[&[&str]]) -> Option<&'a str> {
    paths.iter().find_map(|path| {
        let mut current = value;
        for key in *path {
            current = current.get(*key)?;
        }
        current.as_str()
    })
}

fn integer(value: Option<&Value>) -> Option<i64> {
    let value = value?;
    value
        .as_i64()
        .or_else(|| value.as_u64().and_then(|number| i64::try_from(number).ok()))
        .or_else(|| value.as_f64().map(|number| number.round() as i64))
        .or_else(|| value.as_str().and_then(|text| text.parse().ok()))
}

fn unsigned(value: Option<&Value>) -> u64 {
    integer(value).unwrap_or_default().max(0) as u64
}

fn clean_optional(value: Option<&str>, max: usize) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| {
            value
                .chars()
                .filter(|character| !character.is_control())
                .take(max)
                .collect()
        })
}

fn normalize_player(value: &Value) -> Option<PlayerInfo> {
    if let Some(name) = value.as_str() {
        return clean_optional(Some(name), 128).map(|name| PlayerInfo {
            name,
            uuid: None,
            ping: None,
            discord: None,
            steam: None,
            identifier: None,
        });
    }

    let name = clean_optional(
        text_at(value, &[&["name"], &["raw", "name"], &["raw", "username"]]),
        128,
    )?;
    Some(PlayerInfo {
        name,
        uuid: clean_optional(
            text_at(
                value,
                &[&["uuid"], &["id"], &["raw", "uuid"], &["raw", "id"]],
            ),
            128,
        ),
        ping: integer(
            value
                .get("ping")
                .or_else(|| value.get("raw").and_then(|raw| raw.get("ping"))),
        ),
        discord: clean_optional(text_at(value, &[&["discord"], &["raw", "discord"]]), 256),
        steam: clean_optional(text_at(value, &[&["steam"], &["raw", "steam"]]), 256),
        identifier: clean_optional(
            text_at(value, &[&["identifier"], &["raw", "identifier"]]),
            256,
        ),
    })
}

pub fn normalize_query_response(game_id: &str, payload: &Value) -> Result<QueryView> {
    let success = payload
        .get("success")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let Some(data) = payload.get("data").filter(|data| data.is_object()) else {
        return Ok(QueryView {
            online: false,
            game_id: game_id.into(),
            num_players: 0,
            max_players: 0,
            ping: None,
            players: Vec::new(),
        });
    };

    let players = data
        .get("players")
        .and_then(Value::as_array)
        .map(|players| {
            players
                .iter()
                .filter_map(normalize_player)
                .take(1000)
                .collect()
        })
        .unwrap_or_default();

    Ok(QueryView {
        online: success,
        game_id: game_id.into(),
        num_players: unsigned(data.get("numplayers").or_else(|| data.get("num_players"))),
        max_players: unsigned(data.get("maxplayers").or_else(|| data.get("max_players"))),
        ping: integer(data.get("ping")),
        players,
    })
}

pub fn normalize_host(value: &str) -> Result<String> {
    let trimmed = value
        .trim()
        .trim_matches(|character| character == '[' || character == ']');
    if trimmed.is_empty()
        || trimmed.len() > 253
        || trimmed.chars().any(char::is_control)
        || trimmed.contains(['/', '\\', '&', '=', '?', '#'])
        || url::Host::parse(trimmed).is_err()
    {
        return Err(Error::bad("host", "自訂 IP 或網域格式無效。"));
    }
    Ok(trimmed.to_string())
}

pub fn build_command(input: &PlayerActionInput) -> Result<String> {
    let player = input.player_name.trim();
    if player.is_empty()
        || player.len() > 16
        || !player
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
    {
        return Err(Error::bad("player_name", "Minecraft 玩家名稱格式無效。"));
    }

    let reason = input.reason.trim();
    if reason.chars().count() > 128 || reason.chars().any(char::is_control) {
        return Err(Error::bad(
            "reason",
            "原因不可超過 128 字，且不能包含控制字元。",
        ));
    }

    Ok(match input.action {
        PlayerAction::Kick => format!(
            "kick {player}{}",
            if reason.is_empty() {
                "".into()
            } else {
                format!(" {reason}")
            }
        ),
        PlayerAction::Ban => format!(
            "ban {player}{}",
            if reason.is_empty() {
                "".into()
            } else {
                format!(" {reason}")
            }
        ),
        PlayerAction::Unban => format!("pardon {player}"),
        PlayerAction::Op => format!("op {player}"),
        PlayerAction::Deop => format!("deop {player}"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_minecraft_and_fivem_players() {
        let result = normalize_query_response(
            "minecraft",
            &serde_json::json!({
                "success": true,
                "data": {
                    "numplayers": 2,
                    "maxplayers": 20,
                    "ping": 42.4,
                    "players": [
                        {"name": "Steve", "raw": {"id": "uuid-one"}},
                        {"name": "FiveM", "raw": {"discord": "discord:1", "steam": "steam:2", "identifier": "id:3"}}
                    ]
                }
            }),
        )
        .unwrap();
        assert!(result.online);
        assert_eq!(result.players[0].uuid.as_deref(), Some("uuid-one"));
        assert_eq!(result.players[1].discord.as_deref(), Some("discord:1"));
        assert_eq!(result.ping, Some(42));
    }

    #[test]
    fn offline_response_is_stable() {
        let result =
            normalize_query_response("minecraft", &serde_json::json!({"success": false})).unwrap();
        assert!(!result.online);
        assert!(result.players.is_empty());
    }

    #[test]
    fn commands_reject_injection() {
        let input = PlayerActionInput {
            action: PlayerAction::Ban,
            player_name: "Steve\nstop".into(),
            reason: String::new(),
        };
        assert!(build_command(&input).is_err());

        let valid = PlayerActionInput {
            action: PlayerAction::Kick,
            player_name: "Steve_123".into(),
            reason: "測試原因".into(),
        };
        assert_eq!(build_command(&valid).unwrap(), "kick Steve_123 測試原因");
    }

    #[test]
    fn host_validation_blocks_path_injection() {
        assert!(normalize_host("play.example.com").is_ok());
        assert!(normalize_host("example.com/&port=22").is_err());
    }
}
