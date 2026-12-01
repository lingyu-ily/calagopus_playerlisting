use crate::{
    error::{Error, Result},
    models::{GameCatalogEntry, QueryView, normalize_query_response},
    settings::Settings,
};
use serde::de::DeserializeOwned;
use serde_json::Value;
use shared::State;
use std::time::Duration;

const MAX_RESPONSE_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Clone)]
pub struct GameApiClient {
    state: State,
    settings: Settings,
}

impl GameApiClient {
    pub fn new(state: State, settings: Settings) -> Self {
        Self { state, settings }
    }

    async fn json<T: DeserializeOwned>(&self, url: reqwest::Url) -> Result<T> {
        let response = shared::net::outbound_client(&self.state.env)
            .get(url)
            .timeout(Duration::from_secs(12))
            .send()
            .await
            .map_err(|error| {
                tracing::warn!(%error, "Player Listing upstream request failed");
                Error::upstream("玩家查詢服務目前無法連線。")
            })?;
        if !response.status().is_success() {
            let status = response.status().as_u16();
            tracing::warn!(status, "Player Listing upstream returned an error");
            return Err(Error::upstream(format!(
                "玩家查詢服務回傳錯誤（HTTP {status}）。"
            )));
        }
        if response
            .content_length()
            .is_some_and(|length| length > MAX_RESPONSE_BYTES)
        {
            return Err(Error::upstream("玩家查詢服務回應超過安全大小限制。"));
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|_| Error::upstream("無法讀取玩家查詢服務回應。"))?;
        if bytes.len() as u64 > MAX_RESPONSE_BYTES {
            return Err(Error::upstream("玩家查詢服務回應超過安全大小限制。"));
        }
        serde_json::from_slice(&bytes).map_err(|error| {
            tracing::warn!(%error, "Player Listing upstream returned invalid JSON");
            Error::upstream("玩家查詢服務回應格式無效。")
        })
    }

    fn base_url(&self) -> Result<reqwest::Url> {
        reqwest::Url::parse(&self.settings.api_base_url)
            .map_err(|_| Error::bad("api_url", "查詢 API URL 格式無效。"))
    }

    pub async fn games(&self) -> Result<Vec<GameCatalogEntry>> {
        let mut url = self.base_url()?;
        let path = format!("{}/", url.path().trim_end_matches('/'));
        url.set_path(&path);
        let payload: Value = self.json(url).await?;
        let object = payload
            .as_object()
            .ok_or_else(|| Error::upstream("遊戲目錄格式無效。"))?;
        let mut games = object
            .iter()
            .filter_map(|(name, value)| {
                let id = value.get("id")?.as_str()?.trim().to_ascii_lowercase();
                if !crate::settings::valid_game_id(&id) {
                    return None;
                }
                Some(GameCatalogEntry {
                    id,
                    name: name.trim().chars().take(128).collect(),
                    image: value
                        .get("image")
                        .and_then(Value::as_str)
                        .map(|image| image.chars().take(2048).collect()),
                })
            })
            .collect::<Vec<_>>();
        games.sort_by_cached_key(|game| game.name.to_lowercase());
        Ok(games)
    }

    pub async fn query(&self, game_id: &str, host: &str, port: u16) -> Result<QueryView> {
        let mut url = self.base_url()?;
        let path = format!(
            "{}/{game_id}/ip={host}&port={port}",
            url.path().trim_end_matches('/')
        );
        url.set_path(&path);
        let payload: Value = self.json(url).await?;
        normalize_query_response(game_id, &payload)
    }
}
