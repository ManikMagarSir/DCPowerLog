use axum::extract::{Request, State};
use axum::http::{header, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch, post};
use axum::{Json, Router};
use bson::doc;
use serde_json::json;

use crate::auth;
use crate::error::AppError;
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

const CSRF_HEADER: &str = "x-requested-with";
const CSRF_VALUE: &str = "dcpowerlog";

// Browsers cannot send this custom header from a cross-site page without a CORS preflight.
// The API sends no CORS approval, so a cross-site form post cannot pass this check.
async fn require_csrf_header(req: Request, next: Next) -> Result<Response, AppError> {
    let changing = matches!(
        *req.method(),
        Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    );
    if changing {
        let ok = req
            .headers()
            .get(CSRF_HEADER)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.eq_ignore_ascii_case(CSRF_VALUE));
        if !ok {
            return Err(AppError::forbidden(
                "Request blocked. Reload the app and try again.",
            ));
        }
    }
    Ok(next.run(req).await)
}

async fn add_no_store(req: Request, next: Next) -> Response {
    let mut response = next.run(req).await;
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store"),
    );
    response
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
        .layer(middleware::from_fn(require_csrf_header))
        .layer(middleware::from_fn(add_no_store))
        .with_state(state)
}
