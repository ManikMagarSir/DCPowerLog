use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::extract::State;
use axum::http::{header, HeaderMap, HeaderValue};
use axum::response::{IntoResponse, Response};
use axum::Json;
use bson::doc;
use mongodb::options::ReturnDocument;
use rand::Rng;
use serde_json::json;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{
    CreateUserRequest, LoginRequest, ResetPasswordRequest, Role, Session, UpdateUserRequest, User,
};
use crate::state::{iso_after_hours, now_iso, AppState};

pub const SESSION_COOKIE: &str = "dci_session";

const LOGIN_MAX_FAILURES: u32 = 10;
const LOGIN_WINDOW_SECONDS: u64 = 15 * 60;

struct LoginFailure {
    count: u32,
    first_attempt: Instant,
}

fn login_failure_map() -> &'static Mutex<HashMap<String, LoginFailure>> {
    static FAILURES: OnceLock<Mutex<HashMap<String, LoginFailure>>> = OnceLock::new();
    FAILURES.get_or_init(|| Mutex::new(HashMap::new()))
}

fn login_key(headers: &HeaderMap, username: &str) -> String {
    let address = headers
        .get("x-real-ip")
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("unknown");
    format!("{address}|{username}")
}

fn login_blocked(key: &str) -> bool {
    let Ok(mut failures) = login_failure_map().lock() else {
        return false;
    };
    let window = Duration::from_secs(LOGIN_WINDOW_SECONDS);
    if let Some(entry) = failures.get(key) {
        if entry.first_attempt.elapsed() > window {
            failures.remove(key);
            return false;
        }
        return entry.count >= LOGIN_MAX_FAILURES;
    }
    false
}

fn record_login_failure(key: &str) {
    let Ok(mut failures) = login_failure_map().lock() else {
        return;
    };
    let window = Duration::from_secs(LOGIN_WINDOW_SECONDS);
    failures.retain(|_, entry| entry.first_attempt.elapsed() <= window);
    let entry = failures
        .entry(key.to_string())
        .or_insert(LoginFailure {
            count: 0,
            first_attempt: Instant::now(),
        });
    entry.count = entry.count.saturating_add(1);
}

fn clear_login_failures(key: &str) {
    if let Ok(mut failures) = login_failure_map().lock() {
        failures.remove(key);
    }
}

pub fn sha256_hex(value: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    hex::encode(hasher.finalize())
}

fn random_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill(&mut bytes);
    hex::encode(bytes)
}

fn invalid_email(domain: &str) -> AppError {
    AppError::bad_request(format!(
        "Use an official email address ending with @{domain}."
    ))
}

pub fn normalize_email(raw: &str, allowed_domain: &str) -> Result<String, AppError> {
    let email = raw.trim().to_lowercase();
    let Some((local, domain)) = email.split_once('@') else {
        return Err(invalid_email(allowed_domain));
    };
    if local.is_empty()
        || local.len() > 64
        || local.starts_with('.')
        || local.ends_with('.')
        || local.contains("..")
        || !local
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '+'))
    {
        return Err(invalid_email(allowed_domain));
    }
    if domain != allowed_domain {
        return Err(invalid_email(allowed_domain));
    }
    Ok(email)
}

pub fn normalize_username(raw: &str) -> Result<String, AppError> {
    let username = raw.trim().to_lowercase();
    let valid_len = (3..=32).contains(&username.len());
    let valid_chars = username
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-'));
    let alnum_ends = username
        .chars()
        .next()
        .is_some_and(|c| c.is_ascii_alphanumeric())
        && username
            .chars()
            .last()
            .is_some_and(|c| c.is_ascii_alphanumeric());

    if !valid_len || !valid_chars || !alnum_ends {
        return Err(AppError::bad_request(
            "Username must be 3 to 32 characters. Use letters, numbers, dots, underscores, or hyphens. Start and end with a letter or number.",
        ));
    }
    Ok(username)
}

pub fn validate_password(password: &str) -> Result<String, AppError> {
    let count = password.chars().count();
    if count < 8 {
        return Err(AppError::bad_request(
            "Password must be at least 8 characters.",
        ));
    }
    if count > 128 {
        return Err(AppError::bad_request(
            "Password must be 128 characters or fewer.",
        ));
    }
    if !password.chars().any(|c| !c.is_whitespace()) {
        return Err(AppError::bad_request("Password cannot be only spaces."));
    }
    Ok(password.to_string())
}

fn validate_name(raw: &str) -> Result<String, AppError> {
    let name = raw.trim();
    if name.is_empty() {
        return Err(AppError::bad_request("Enter the user's full name."));
    }
    if name.chars().count() > 100 {
        return Err(AppError::bad_request(
            "Name must be 100 characters or fewer.",
        ));
    }
    Ok(name.to_string())
}

fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    for value in headers.get_all(header::COOKIE) {
        let Ok(raw) = value.to_str() else { continue };
        for part in raw.split(';') {
            let part = part.trim();
            if let Some((key, value)) = part.split_once('=') {
                if key.trim() == name {
                    return Some(value.trim().to_string());
                }
            }
        }
    }
    None
}

fn session_cookie(token: &str, max_age_seconds: i64, secure: bool) -> String {
    let mut cookie = format!(
        "{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age_seconds}"
    );
    if secure {
        cookie.push_str("; Secure");
    }
    cookie
}

fn clear_cookie(secure: bool) -> String {
    session_cookie("", 0, secure)
}

fn header_value(cookie: String) -> HeaderMap {
    let mut headers = HeaderMap::new();
    if let Ok(value) = HeaderValue::from_str(&cookie) {
        headers.insert(header::SET_COOKIE, value);
    }
    headers
}

pub(crate) async fn hash_secret(secret: String) -> Result<String, AppError> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut OsRng);
        Argon2::default()
            .hash_password(secret.as_bytes(), &salt)
            .map(|hash| hash.to_string())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| AppError::internal("hash task failed", e))?
    .map_err(|e| AppError::internal("hash failed", e))
}

async fn verify_secret(secret: String, hash: String) -> Result<bool, AppError> {
    tokio::task::spawn_blocking(move || match PasswordHash::new(&hash) {
        Ok(parsed) => Ok(Argon2::default()
            .verify_password(secret.as_bytes(), &parsed)
            .is_ok()),
        Err(e) => Err(e.to_string()),
    })
    .await
    .map_err(|e| AppError::internal("verify task failed", e))?
    .map_err(|e| AppError::internal("verify hash failed", e))
}

pub async fn current_user(state: &AppState, headers: &HeaderMap) -> Result<User, AppError> {
    let token = cookie_value(headers, SESSION_COOKIE)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| AppError::unauthorized("Sign in to continue."))?;
    let token_hash = sha256_hex(&token);
    let Some(session) = state
        .sessions()
        .find_one(doc! { "tokenHash": &token_hash })
        .await?
    else {
        return Err(AppError::unauthorized(
            "Your session is not valid. Sign in again.",
        ));
    };
    if session.expires_at.as_str() <= now_iso().as_str() {
        let _ = state
            .sessions()
            .delete_one(doc! { "id": &session.id })
            .await;
        return Err(AppError::unauthorized(
            "Your session has expired. Sign in again.",
        ));
    }
    let Some(user) = state.users().find_one(doc! { "id": &session.user_id }).await? else {
        return Err(AppError::unauthorized(
            "Your account is not available. Sign in again.",
        ));
    };
    Ok(user)
}

async fn require_admin(state: &AppState, headers: &HeaderMap) -> Result<User, AppError> {
    let actor = current_user(state, headers).await?;
    if actor.role != Role::Admin {
        return Err(AppError::forbidden("Only admins can manage users."));
    }
    Ok(actor)
}

pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<Response, AppError> {
    let username = req.username.trim().to_lowercase();
    if username.is_empty() || req.password.is_empty() {
        return Err(AppError::bad_request("Enter your username and password."));
    }

    let key = login_key(&headers, &username);
    if login_blocked(&key) {
        return Err(AppError::too_many_requests(
            "Too many failed sign-in attempts. Wait 15 minutes and try again.",
        ));
    }

    let candidate = state.users().find_one(doc! { "username": &username }).await?;
    let valid = candidate.filter(|user| !user.password_hash.is_empty());
    // Verify against a dummy hash when no valid account exists, so response time does not show
    // whether the username exists or has a password.
    let hash = valid
        .as_ref()
        .map(|user| user.password_hash.clone())
        .unwrap_or_else(|| state.dummy_password_hash.clone());
    let password_ok = verify_secret(req.password.clone(), hash).await?;
    let Some(mut user) = valid.filter(|_| password_ok) else {
        record_login_failure(&key);
        return Err(AppError::unauthorized("Incorrect username or password."));
    };
    clear_login_failures(&key);

    let now = now_iso();
    state
        .users()
        .update_one(
            doc! { "id": &user.id },
            doc! { "$set": { "lastLoginAt": &now } },
        )
        .await?;

    user.last_login_at = Some(now.clone());

    let token = random_token();
    let session = Session {
        id: Uuid::new_v4().to_string(),
        token_hash: sha256_hex(&token),
        user_id: user.id.clone(),
        created_at: now,
        expires_at: iso_after_hours(state.cfg.session_hours),
    };
    state.sessions().insert_one(&session).await?;

    let headers = header_value(session_cookie(
        &token,
        state.cfg.session_hours * 3600,
        state.cfg.cookie_secure,
    ));

    Ok((headers, Json(json!({ "user": user.public() }))).into_response())
}

pub async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;
    Ok(Json(json!({ "user": user.public() })))
}

pub async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    if let Some(token) = cookie_value(&headers, SESSION_COOKIE) {
        let _ = state
            .sessions()
            .delete_one(doc! { "tokenHash": sha256_hex(&token) })
            .await;
    }
    let headers = header_value(clear_cookie(state.cfg.cookie_secure));
    Ok((headers, Json(json!({ "ok": true }))).into_response())
}

pub async fn get_template(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, AppError> {
    let _user = current_user(&state, &headers).await?;
    Ok(Json(json!({ "template": &*state.template })))
}

pub async fn list_users(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, AppError> {
    let _actor = require_admin(&state, &headers).await?;
    let mut cursor = state
        .users()
        .find(doc! {})
        .sort(doc! { "username": 1, "email": 1 })
        .limit(1000)
        .await?;
    let mut users = Vec::new();
    while cursor.advance().await? {
        let user: User = cursor.deserialize_current()?;
        users.push(user.public());
    }
    Ok(Json(json!({ "users": users })))
}

pub async fn create_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateUserRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let _actor = require_admin(&state, &headers).await?;

    let name = validate_name(&req.name)?;
    let username = normalize_username(&req.username)?;
    let email = normalize_email(&req.email, &state.cfg.allowed_email_domain)?;
    let password = validate_password(&req.password)?;

    if state
        .users()
        .find_one(doc! { "username": &username })
        .await?
        .is_some()
    {
        return Err(AppError::conflict(format!(
            "The username \"{username}\" is already in use."
        )));
    }
    if state
        .users()
        .find_one(doc! { "email": &email })
        .await?
        .is_some()
    {
        return Err(AppError::conflict(
            "An account with this official email already exists.",
        ));
    }

    let password_hash = hash_secret(password).await?;
    let user = User {
        id: Uuid::new_v4().to_string(),
        username,
        email,
        name,
        password_hash,
        role: req.role,
        created_at: now_iso(),
        last_login_at: None,
    };
    state.users().insert_one(&user).await?;
    tracing::info!("Admin created user account: {}", user.username);
    Ok(Json(json!({ "user": user.public() })))
}

pub async fn reset_user_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(req): Json<ResetPasswordRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let actor = require_admin(&state, &headers).await?;
    let password = validate_password(&req.password)?;

    let Some(target) = state.users().find_one(doc! { "id": &id }).await? else {
        return Err(AppError::not_found("User not found."));
    };

    let password_hash = hash_secret(password).await?;
    let Some(updated) = state
        .users()
        .find_one_and_update(
            doc! { "id": &id },
            doc! { "$set": { "passwordHash": &password_hash } },
        )
        .return_document(ReturnDocument::After)
        .await?
    else {
        return Err(AppError::not_found("User not found."));
    };

    // Revoke every session for this user. When an Admin changes their own password,
    // keep the session that made this request signed in.
    if actor.id == target.id {
        if let Some(token) = cookie_value(&headers, SESSION_COOKIE).filter(|t| !t.is_empty()) {
            let current_hash = sha256_hex(&token);
            state
                .sessions()
                .delete_many(doc! { "userId": &id, "tokenHash": { "$ne": current_hash } })
                .await?;
        }
    } else {
        state
            .sessions()
            .delete_many(doc! { "userId": &id })
            .await?;
    }

    tracing::info!("Admin reset password for user: {}", target.username);
    Ok(Json(json!({ "user": updated.public() })))
}

pub async fn update_user_role(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(req): Json<UpdateUserRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let actor = require_admin(&state, &headers).await?;
    if actor.id == id {
        return Err(AppError::bad_request(
            "You cannot change your own role. Ask another admin.",
        ));
    }
    let Some(target) = state.users().find_one(doc! { "id": &id }).await? else {
        return Err(AppError::not_found("User not found."));
    };
    if target.role == Role::Admin && req.role != Role::Admin {
        let admin_count = state
            .users()
            .count_documents(doc! { "role": "admin" })
            .await?;
        if admin_count <= 1 {
            return Err(AppError::bad_request(
                "At least one admin account is needed.",
            ));
        }
    }
    let Some(updated) = state
        .users()
        .find_one_and_update(
            doc! { "id": &id },
            doc! { "$set": { "role": req.role.as_str() } },
        )
        .return_document(ReturnDocument::After)
        .await?
    else {
        return Err(AppError::not_found("User not found."));
    };
    Ok(Json(json!({ "user": updated.public() })))
}
