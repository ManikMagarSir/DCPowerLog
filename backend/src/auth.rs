use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::extract::State;
use axum::http::{header, HeaderMap, HeaderValue};
use axum::response::{IntoResponse, Response};
use axum::Json;
use bson::doc;
use chrono::Utc;
use mongodb::options::ReturnDocument;
use rand::Rng;
use serde_json::json;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{
    OtpCode, RequestOtpRequest, Role, Session, UpdateUserRequest, User, VerifyOtpRequest,
};
use crate::state::{iso_after_hours, iso_after_minutes, now_iso, parse_iso, AppState};

pub const SESSION_COOKIE: &str = "dci_session";
const MAX_OTP_ATTEMPTS: u32 = 5;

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
        "Use your official email address ending with @{domain}."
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

pub fn name_from_email(email: &str) -> String {
    let local = email.split('@').next().unwrap_or(email);
    let local = local.split('+').next().unwrap_or(local);
    let name = local
        .split(|c| c == '.' || c == '_' || c == '-')
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ");
    if name.is_empty() {
        "Staff".to_string()
    } else {
        name
    }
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

async fn hash_secret(secret: String) -> Result<String, AppError> {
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
        return Err(AppError::unauthorized("Your session is not valid. Sign in again."));
    };
    if session.expires_at.as_str() <= now_iso().as_str() {
        let _ = state
            .sessions()
            .delete_one(doc! { "id": &session.id })
            .await;
        return Err(AppError::unauthorized("Your session has expired. Sign in again."));
    }
    let Some(user) = state.users().find_one(doc! { "id": &session.user_id }).await? else {
        return Err(AppError::unauthorized("Your account is not available. Sign in again."));
    };
    Ok(user)
}

async fn latest_otp(state: &AppState, email: &str) -> Result<Option<OtpCode>, AppError> {
    let mut cursor = state
        .otps()
        .find(doc! { "email": email })
        .sort(doc! { "createdAt": -1 })
        .limit(1)
        .await?;
    if cursor.advance().await? {
        Ok(Some(cursor.deserialize_current()?))
    } else {
        Ok(None)
    }
}

pub async fn request_otp(
    State(state): State<AppState>,
    Json(req): Json<RequestOtpRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let email = normalize_email(&req.email, &state.cfg.allowed_email_domain)?;

    if let Some(latest) = latest_otp(&state, &email).await? {
        if let Some(created) = parse_iso(&latest.created_at) {
            let elapsed = Utc::now().signed_duration_since(created).num_seconds();
            if elapsed < state.cfg.otp_resend_seconds {
                let wait = state.cfg.otp_resend_seconds - elapsed;
                return Err(AppError::too_many(format!(
                    "Wait {wait} seconds before asking for a new code."
                )));
            }
        }
    }

    let code = format!("{:06}", rand::thread_rng().gen_range(0..1_000_000u32));
    let code_hash = hash_secret(code.clone()).await?;
    let now = now_iso();
    let otp = OtpCode {
        id: Uuid::new_v4().to_string(),
        email: email.clone(),
        code_hash,
        expires_at: iso_after_minutes(state.cfg.otp_ttl_minutes),
        attempts: 0,
        created_at: now,
    };

    state.otps().delete_many(doc! { "email": &email }).await?;
    state.otps().insert_one(&otp).await?;

    if let Err(err) = state
        .mailer
        .send_otp(&email, &code, state.cfg.otp_ttl_minutes)
        .await
    {
        tracing::error!("Could not send sign-in email to {email}: {err}");
        let _ = state.otps().delete_one(doc! { "id": &otp.id }).await;
        return Err(AppError::bad_gateway(
            "Could not send the sign-in email. Check the mail settings and try again.",
        ));
    }

    Ok(Json(json!({
        "message": "If this is a valid official email, a sign-in code has been sent.",
        "resendAfterSeconds": state.cfg.otp_resend_seconds,
    })))
}

pub async fn verify_otp(
    State(state): State<AppState>,
    Json(req): Json<VerifyOtpRequest>,
) -> Result<Response, AppError> {
    let email = normalize_email(&req.email, &state.cfg.allowed_email_domain)?;
    let code = req.code.trim().to_string();
    if code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::bad_request("Enter the 6-digit code from the email."));
    }

    let Some(otp) = latest_otp(&state, &email).await? else {
        return Err(AppError::bad_request(
            "No sign-in code is active for this email. Request a new code.",
        ));
    };
    if otp.expires_at.as_str() <= now_iso().as_str() {
        return Err(AppError::bad_request(
            "This code has expired. Request a new code.",
        ));
    }
    if otp.attempts >= MAX_OTP_ATTEMPTS {
        return Err(AppError::too_many(
            "Too many wrong attempts. Request a new code.",
        ));
    }

    if !verify_secret(code, otp.code_hash.clone()).await? {
        let attempts = otp.attempts + 1;
        state
            .otps()
            .update_one(
                doc! { "id": &otp.id },
                doc! { "$set": { "attempts": attempts as i64 } },
            )
            .await?;
        if attempts >= MAX_OTP_ATTEMPTS {
            return Err(AppError::too_many(
                "Too many wrong attempts. Request a new code.",
            ));
        }
        return Err(AppError::bad_request(format!(
            "The code is wrong. {} {} left.",
            MAX_OTP_ATTEMPTS - attempts,
            if MAX_OTP_ATTEMPTS - attempts == 1 { "attempt" } else { "attempts" }
        )));
    }

    state.otps().delete_many(doc! { "email": &email }).await?;

    let now = now_iso();
    let is_admin = state.cfg.admin_emails.iter().any(|e| e == &email);
    let existing = state.users().find_one(doc! { "email": &email }).await?;

    let user = if let Some(mut user) = existing {
        let mut update = doc! { "lastLoginAt": &now };
        user.last_login_at = Some(now.clone());
        if is_admin && user.role != Role::Admin {
            user.role = Role::Admin;
            update.insert("role", "admin");
        }
        state
            .users()
            .update_one(doc! { "id": &user.id }, doc! { "$set": update })
            .await?;
        user
    } else {
        let provided_name = req.name.trim();
        let name = if provided_name.is_empty() {
            name_from_email(&email)
        } else {
            provided_name.chars().take(100).collect::<String>()
        };
        let user = User {
            id: Uuid::new_v4().to_string(),
            email: email.clone(),
            name,
            role: if is_admin { Role::Admin } else { Role::Staff },
            created_at: now.clone(),
            last_login_at: Some(now.clone()),
        };
        state.users().insert_one(&user).await?;
        user
    };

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

    Ok((headers, Json(json!({ "user": user }))).into_response())
}

pub async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;
    Ok(Json(json!({ "user": user })))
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
    let actor = current_user(&state, &headers).await?;
    if actor.role != Role::Admin {
        return Err(AppError::forbidden("Only admins can manage users."));
    }
    let mut cursor = state
        .users()
        .find(doc! {})
        .sort(doc! { "email": 1 })
        .limit(1000)
        .await?;
    let mut users = Vec::new();
    while cursor.advance().await? {
        users.push(cursor.deserialize_current()?);
    }
    Ok(Json(json!({ "users": users })))
}

pub async fn update_user_role(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(req): Json<UpdateUserRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let actor = current_user(&state, &headers).await?;
    if actor.role != Role::Admin {
        return Err(AppError::forbidden("Only admins can manage users."));
    }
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
    Ok(Json(json!({ "user": updated })))
}
