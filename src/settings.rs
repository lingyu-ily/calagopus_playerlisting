use crate::error::{Error, Result};
use serde::{Deserialize, Serialize};
use shared::extensions::settings::{
    ExtensionSettings, SettingsDeserializeExt, SettingsDeserializer, SettingsSerializeExt,
    SettingsSerializer,
};
use std::collections::HashSet;
use utoipa::ToSchema;

pub const DEFAULT_API_BASE_URL: &str = "https://api.euphoriadevelopment.uk/gameapi";

#[derive(Clone, Debug, Serialize, Deserialize, ToSchema, PartialEq, Eq)]
pub struct GameMapping {
    pub egg_uuid: uuid::Uuid,
    pub game_id: String,
    pub game_name: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, ToSchema)]
#[serde(default)]
pub struct Settings {
    pub api_base_url: String,
    pub mappings: Vec<GameMapping>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            api_base_url: DEFAULT_API_BASE_URL.into(),
            mappings: Vec::new(),
        }
    }
}

pub fn valid_game_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

impl Settings {
    pub fn validate(&mut self) -> Result<()> {
        self.api_base_url = self.api_base_url.trim().trim_end_matches('/').to_string();
        let url = url::Url::parse(&self.api_base_url)
            .map_err(|_| Error::bad("api_url", "查詢 API URL 格式無效。"))?;
        if !matches!(url.scheme(), "http" | "https")
            || url.host_str().is_none()
            || url.username() != ""
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
            || self.api_base_url.len() > 2048
        {
            return Err(Error::bad(
                "api_url",
                "查詢 API URL 必須是沒有帳密、查詢參數或片段的 HTTP(S) URL。",
            ));
        }
        if self.mappings.len() > 5000 {
            return Err(Error::bad("mappings", "Egg 對應數量超過 5000 筆限制。"));
        }

        let mut unique = HashSet::new();
        for mapping in &mut self.mappings {
            mapping.game_id = mapping.game_id.trim().to_ascii_lowercase();
            mapping.game_name = mapping.game_name.trim().to_string();
            if !valid_game_id(&mapping.game_id)
                || mapping.game_name.is_empty()
                || mapping.game_name.chars().count() > 128
                || mapping.game_name.chars().any(char::is_control)
            {
                return Err(Error::bad(
                    "mapping",
                    "Egg 對應包含無效的遊戲識別碼或名稱。",
                ));
            }
            if !unique.insert((mapping.egg_uuid, mapping.game_id.clone())) {
                return Err(Error::bad(
                    "mapping_duplicate",
                    "同一 Egg 不能重複對應相同遊戲。",
                ));
            }
        }
        self.mappings.sort_by(|left, right| {
            left.egg_uuid
                .cmp(&right.egg_uuid)
                .then_with(|| left.game_name.cmp(&right.game_name))
        });
        Ok(())
    }

    pub fn mappings_for(&self, egg_uuid: uuid::Uuid) -> Vec<GameMapping> {
        self.mappings
            .iter()
            .filter(|mapping| mapping.egg_uuid == egg_uuid)
            .cloned()
            .collect()
    }

    pub fn enabled(&self, egg_uuid: uuid::Uuid) -> bool {
        self.mappings
            .iter()
            .any(|mapping| mapping.egg_uuid == egg_uuid)
    }
}

#[async_trait::async_trait]
impl SettingsSerializeExt for Settings {
    async fn serialize(
        &self,
        serializer: SettingsSerializer,
    ) -> std::result::Result<SettingsSerializer, anyhow::Error> {
        Ok(serializer.write_serde_setting("settings", self)?)
    }
}

pub struct Deserializer;

#[async_trait::async_trait]
impl SettingsDeserializeExt for Deserializer {
    async fn deserialize_boxed(
        &self,
        deserializer: SettingsDeserializer<'_>,
    ) -> std::result::Result<ExtensionSettings, anyhow::Error> {
        let mut settings: Settings = deserializer
            .read_raw_setting("settings")
            .map(|value| serde_json::from_str(value.as_str()))
            .transpose()?
            .unwrap_or_default();
        settings.validate().map_err(anyhow::Error::from)?;
        Ok(Box::new(settings))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_is_valid() {
        let mut settings = Settings::default();
        settings.validate().unwrap();
        assert_eq!(settings.api_base_url, DEFAULT_API_BASE_URL);
    }

    #[test]
    fn rejects_unsafe_url_and_duplicate_mapping() {
        let mut unsafe_url = Settings {
            api_base_url: "file:///tmp/api".into(),
            ..Default::default()
        };
        assert!(unsafe_url.validate().is_err());

        let mapping = GameMapping {
            egg_uuid: uuid::Uuid::nil(),
            game_id: "minecraft".into(),
            game_name: "Minecraft".into(),
        };
        let mut duplicate = Settings {
            mappings: vec![mapping.clone(), mapping],
            ..Default::default()
        };
        assert!(duplicate.validate().is_err());
    }

    #[test]
    fn game_ids_are_normalized() {
        let mut settings = Settings {
            mappings: vec![GameMapping {
                egg_uuid: uuid::Uuid::nil(),
                game_id: "MineCraft".into(),
                game_name: " Minecraft ".into(),
            }],
            ..Default::default()
        };
        settings.validate().unwrap();
        assert_eq!(settings.mappings[0].game_id, "minecraft");
        assert_eq!(settings.mappings[0].game_name, "Minecraft");
    }
}
