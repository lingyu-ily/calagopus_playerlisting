use crate::{
    PACKAGE_NAME,
    error::Error,
    provider::GameApiClient,
    settings::{GameMapping, Settings},
};
use axum::extract::Query;
use serde::{Deserialize, Serialize};
use shared::{
    GetState, State,
    models::{
        ByUuid, admin_activity::GetAdminActivityLogger, nest_egg::NestEgg,
        user::GetPermissionManager,
    },
    response::{ApiResponse, ApiResponseResult},
};
use sqlx::Row;
use utoipa::ToSchema;
use utoipa_axum::{router::OpenApiRouter, routes};

fn finish<T: Serialize>(result: crate::error::Result<T>) -> ApiResponseResult {
    match result {
        Ok(value) => ApiResponse::new_serialized(value).ok(),
        Err(error) => error.response().ok(),
    }
}

#[utoipa::path(get, path="/settings", responses((status=OK, body=Settings)))]
async fn get_settings(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
    permissions.has_admin_permission("extensions.manage")?;
    let settings = state
        .settings
        .get()
        .await?
        .get_extension_settings::<Settings>(PACKAGE_NAME)?
        .clone();
    ApiResponse::new_serialized(settings).ok()
}

#[derive(Deserialize, ToSchema)]
struct SettingsInput {
    api_base_url: String,
    mappings: Vec<GameMapping>,
}

#[utoipa::path(put, path="/settings", request_body=SettingsInput, responses((status=OK, body=Settings)))]
async fn put_settings(
    state: GetState,
    permissions: GetPermissionManager,
    logger: GetAdminActivityLogger,
    axum::Json(input): axum::Json<SettingsInput>,
) -> ApiResponseResult {
    permissions.has_admin_permission("extensions.manage")?;
    let mut settings = Settings {
        api_base_url: input.api_base_url,
        mappings: input.mappings,
    };
    if let Err(error) = settings.validate() {
        return error.response().ok();
    }
    for mapping in &settings.mappings {
        if NestEgg::by_uuid_optional(&state.database, mapping.egg_uuid)
            .await?
            .is_none()
        {
            return Error::bad("egg", "選擇的 Egg 已不存在。").response().ok();
        }
    }

    let mut application = state.settings.get_mut().await?;
    *application.get_mut_extension_settings::<Settings>(PACKAGE_NAME)? = settings.clone();
    application.save().await?;
    logger
        .log(
            "settings:extensions.update",
            serde_json::json!({
                "extension": PACKAGE_NAME,
                "mapping_count": settings.mappings.len(),
                "api_host": url::Url::parse(&settings.api_base_url).ok().and_then(|url| url.host_str().map(str::to_owned)),
            }),
        )
        .await;
    ApiResponse::new_serialized(settings).ok()
}

#[derive(Deserialize, ToSchema)]
struct EggsQuery {
    #[serde(default)]
    search: String,
    #[serde(default = "one")]
    page: i64,
}

fn one() -> i64 {
    1
}

#[derive(Serialize, ToSchema)]
struct EggView {
    uuid: uuid::Uuid,
    label: String,
}

#[derive(Serialize, ToSchema)]
struct EggsView {
    items: Vec<EggView>,
    total: i64,
    page: i64,
}

#[utoipa::path(get, path="/eggs", responses((status=OK, body=EggsView)))]
async fn eggs(
    state: GetState,
    permissions: GetPermissionManager,
    Query(query): Query<EggsQuery>,
) -> ApiResponseResult {
    permissions.has_admin_permission("extensions.manage")?;
    let page = query.page.clamp(1, 10_000);
    let search = query.search.chars().take(256).collect::<String>();
    let rows = sqlx::query(
        "SELECT nest_eggs.uuid, nests.name || ' / ' || nest_eggs.name AS label, COUNT(*) OVER() AS total \
         FROM nest_eggs JOIN nests ON nests.uuid=nest_eggs.nest_uuid \
         WHERE nest_eggs.name ILIKE '%' || $1 || '%' OR nests.name ILIKE '%' || $1 || '%' \
         ORDER BY nests.name, nest_eggs.name LIMIT 100 OFFSET $2",
    )
    .bind(search)
    .bind((page - 1) * 100)
    .fetch_all(state.database.read())
    .await?;
    let total = rows
        .first()
        .map(|row| row.try_get("total"))
        .transpose()?
        .unwrap_or(0);
    let items = rows
        .into_iter()
        .map(|row| {
            Ok(EggView {
                uuid: row.try_get("uuid")?,
                label: row.try_get("label")?,
            })
        })
        .collect::<Result<Vec<_>, sqlx::Error>>()?;
    ApiResponse::new_serialized(EggsView { items, total, page }).ok()
}

#[utoipa::path(get, path="/games", responses((status=OK, body=Vec<crate::models::GameCatalogEntry>)))]
async fn games(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
    permissions.has_admin_permission("extensions.manage")?;
    let settings = state
        .settings
        .get()
        .await?
        .get_extension_settings::<Settings>(PACKAGE_NAME)?
        .clone();
    finish(GameApiClient::new(state.0, settings).games().await)
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .routes(routes!(get_settings, put_settings))
        .routes(routes!(eggs))
        .routes(routes!(games))
        .with_state(state.clone())
}
