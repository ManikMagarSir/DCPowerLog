use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch, post};
use axum::{Json, Router};
use bson::doc;
use serde_json::json;

use crate::auth;
use crate::inspections;
use crate::state::AppState;

async fn health(State(state): State<AppState>) -> Response {
    match state.db.run_command(doc! { "ping": 1 }).await {
        Ok(_) => (
            StatusCode::OK,
            Json(json!({ "status": "ok", "database": "up" })),
        )
            .into_response(),
        Err(err) => {
            tracing::error!("Health check database ping failed: {err}");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({ "status": "unavailable", "database": "down" })),
            )
                .into_response()
        }
    }
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/auth/login", post(auth::login))
        .route("/api/auth/me", get(auth::me))
        .route("/api/auth/logout", post(auth::logout))
        .route("/api/template", get(auth::get_template))
        .route("/api/dashboard", get(inspections::dashboard))
        .route("/api/users", get(auth::list_users).post(auth::create_user))
        .route("/api/users/{id}", patch(auth::update_user_role))
        .route("/api/users/{id}/password", patch(auth::reset_user_password))
        .route(
            "/api/inspections",
            get(inspections::list_inspections).post(inspections::create_inspection),
        )
        .route(
            "/api/inspections/{id}",
            get(inspections::get_inspection).put(inspections::update_inspection),
        )
        .route(
            "/api/inspections/{id}/submit",
            post(inspections::submit_inspection),
        )
        .route(
            "/api/inspections/{id}/verify",
            post(inspections::verify_inspection),
        )
        .route(
            "/api/inspections/{id}/return",
            post(inspections::return_inspection),
        )
        .with_state(state)
}
