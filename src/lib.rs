use indexmap::IndexMap;
use serde::Serialize;
use shared::{
    State,
    extensions::{
        Extension, ExtensionPermissionsBuilder, ExtensionRouteBuilder,
        settings::ExtensionSettingsDeserializer,
    },
    permissions::PermissionGroup,
};
use std::sync::Arc;
use utoipa::ToSchema;

pub mod error;
pub mod models;
pub mod provider;
mod routes;
pub mod settings;

pub const PACKAGE_NAME: &str = "ily.gfs.playerlisting";

#[derive(Default)]
pub struct ExtensionStruct;

#[async_trait::async_trait]
impl Extension for ExtensionStruct {
    async fn initialize(&mut self, _state: State) {
        #[derive(Serialize, ToSchema)]
        struct PlayerListingServerFields {
            playerlisting_enabled: bool,
        }

        shared::models::server::ApiServer::extend(
            |server, state| {
                Box::pin(async move {
                    Ok(state
                        .settings
                        .get()
                        .await?
                        .get_extension_settings::<settings::Settings>(PACKAGE_NAME)?
                        .enabled(server.egg.uuid))
                })
            },
            |_api_server, enabled, _state| PlayerListingServerFields {
                playerlisting_enabled: enabled,
            },
        );
    }

    async fn initialize_router(
        &mut self,
        state: State,
        builder: ExtensionRouteBuilder,
    ) -> ExtensionRouteBuilder {
        builder
            .add_admin_api_router(|router| {
                router.nest(
                    "/extensions/ily.gfs.playerlisting",
                    routes::admin::router(&state),
                )
            })
            .add_client_server_api_router(|router| {
                router.nest(
                    "/extensions/ily.gfs.playerlisting",
                    routes::client::router(&state),
                )
            })
    }

    async fn initialize_permissions(
        &mut self,
        _state: State,
        builder: ExtensionPermissionsBuilder,
    ) -> ExtensionPermissionsBuilder {
        builder.add_server_permission_group(
            "playerlisting",
            PermissionGroup {
                description: "玩家列表與 Minecraft 玩家管理",
                permissions: IndexMap::from([
                    ("view", "查看線上玩家與伺服器查詢狀態"),
                    ("manage", "執行 Minecraft 玩家管理及查看封禁名單"),
                ]),
            },
        )
    }

    async fn settings_deserializer(&self, _state: State) -> ExtensionSettingsDeserializer {
        Arc::new(settings::Deserializer)
    }
}
