mod auth;
mod config;
mod error;
mod inspections;
mod models;
mod routes;
mod state;
mod template;
mod validation;

use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;

use bson::doc;
use mongodb::options::{ClientOptions, IndexOptions};
use mongodb::{Client, Database, IndexModel};
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;
use uuid::Uuid;

use crate::config::Config;
use crate::models::{Inspection, Role, Session, User};
use crate::state::AppState;
use crate::template::Template;

const TEMPLATE_JSON: &str = include_str!("../templates/rev05.json");

async fn ensure_indexes(db: &Database) -> Result<(), String> {
    let unique = || IndexOptions::builder().unique(true).build();

    db.collection::<User>("users")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(unique())
                .build(),
        )
        .await
        .map_err(|e| format!("users.id index: {e}"))?;
    db.collection::<User>("users")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "email": 1 })
                .options(unique())
                .build(),
        )
        .await
        .map_err(|e| format!("users.email index: {e}"))?;

    db.collection::<Session>("sessions")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(unique())
                .build(),
        )
        .await
        .map_err(|e| format!("sessions.id index: {e}"))?;
    db.collection::<Session>("sessions")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "tokenHash": 1 })
                .options(unique())
                .build(),
        )
        .await
        .map_err(|e| format!("sessions.tokenHash index: {e}"))?;
    db.collection::<Session>("sessions")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "expiresAt": 1 })
                .build(),
        )
        .await
        .map_err(|e| format!("sessions.expiresAt index: {e}"))?;

    db.collection::<Inspection>("inspections")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(unique())
                .build(),
        )
        .await
        .map_err(|e| format!("inspections.id index: {e}"))?;
    db.collection::<Inspection>("inspections")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "date": -1, "createdAt": -1 })
                .build(),
        )
        .await
        .map_err(|e| format!("inspections.date index: {e}"))?;
    db.collection::<Inspection>("inspections")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "status": 1 })
                .build(),
        )
        .await
        .map_err(|e| format!("inspections.status index: {e}"))?;
    db.collection::<Inspection>("inspections")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "ownerId": 1 })
                .build(),
        )
        .await
        .map_err(|e| format!("inspections.ownerId index: {e}"))?;

    Ok(())
}

async fn cleanup_expired_sessions(db: &Database) {
    match db
        .collection::<Session>("sessions")
        .delete_many(doc! { "expiresAt": { "$lte": state::now_iso() } })
        .await
    {
        Ok(result) if result.deleted_count > 0 => {
            tracing::info!("Removed {} expired sessions", result.deleted_count);
        }
        Ok(_) => {}
        Err(err) => tracing::warn!("Could not remove expired sessions: {err}"),
    }
}

fn username_from_email(email: &str) -> String {
    let local = email.split('@').next().unwrap_or("user").to_lowercase();
    let cleaned: String = local
        .chars()
        .filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-'))
        .collect();
    let base = cleaned
        .trim_matches(|c: char| !c.is_ascii_alphanumeric())
        .to_string();
    let base = if base.is_empty() { "user".to_string() } else { base };
    base.chars().take(28).collect::<String>().trim_end_matches(|c: char| !c.is_ascii_alphanumeric()).to_string()
}

async fn migrate_usernames(db: &Database) -> Result<(), String> {
    let users = db.collection::<User>("users");
    let mut cursor = users
        .find(doc! {})
        .await
        .map_err(|e| format!("users read failed: {e}"))?;
    let mut all = Vec::new();
    while cursor
        .advance()
        .await
        .map_err(|e| format!("users cursor failed: {e}"))?
    {
        all.push(
            cursor
                .deserialize_current()
                .map_err(|e| format!("users read failed: {e}"))?,
        );
    }

    let mut taken: HashSet<String> = all
        .iter()
        .filter(|u| !u.username.trim().is_empty())
        .map(|u| u.username.to_lowercase())
        .collect();

    for user in &all {
        if !user.username.trim().is_empty() {
            continue;
        }
        let base = username_from_email(&user.email);
        let mut candidate = base.clone();
        let mut suffix = 2;
        while taken.contains(&candidate) {
            candidate = format!("{base}-{suffix}");
            suffix += 1;
        }
        taken.insert(candidate.clone());
        users
            .update_one(
                doc! { "id": &user.id },
                doc! { "$set": { "username": &candidate } },
            )
            .await
            .map_err(|e| format!("username migration failed: {e}"))?;
        tracing::info!("Added username '{candidate}' to existing user {}", user.email);
    }
    Ok(())
}

async fn ensure_username_index(db: &Database) -> Result<(), String> {
    db.collection::<User>("users")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "username": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
        )
        .await
        .map_err(|e| format!("users.username index: {e}"))?;
    Ok(())
}

async fn ensure_bootstrap_admin(db: &Database, cfg: &Config) -> Result<(), String> {
    let users = db.collection::<User>("users");

    // Keep an existing usable Admin account. Only set up the first Admin when none can sign in.
    let usable_admin = users
        .find_one(doc! {
            "role": "admin",
            "username": { "$nin": [null, ""] },
            "passwordHash": { "$nin": [null, ""] }
        })
        .await
        .map_err(|e| format!("admin lookup failed: {e}"))?;
    if usable_admin.is_some() {
        return Ok(());
    }

    let username = auth::normalize_username(&cfg.admin_username).map_err(|e| e.message)?;
    let email = auth::normalize_email(&cfg.admin_email, &cfg.allowed_email_domain)
        .map_err(|e| e.message)?;
    if cfg.admin_password.is_empty() {
        return Err(
            "ADMIN_PASSWORD is required to create the first admin account. Set it in .env and restart."
                .to_string(),
        );
    }
    let password = auth::validate_password(&cfg.admin_password).map_err(|e| e.message)?;
    let password_hash = auth::hash_secret(password)
        .await
        .map_err(|e| e.message)?;

    let existing = users
        .find_one(doc! { "$or": [ { "email": &email }, { "username": &username } ] })
        .await
        .map_err(|e| format!("admin lookup failed: {e}"))?;

    if let Some(user) = existing {
        users
            .update_one(
                doc! { "id": &user.id },
                doc! { "$set": {
                    "role": "admin",
                    "username": &username,
                    "email": &email,
                    "passwordHash": &password_hash,
                } },
            )
            .await
            .map_err(|e| format!("admin update failed: {e}"))?;
        tracing::info!("Bootstrap admin account is ready: {username}");
    } else {
        let name: String = cfg
            .admin_name
            .trim()
            .chars()
            .take(100)
            .collect::<String>();
        let name = if name.is_empty() {
            "Electrical Head".to_string()
        } else {
            name
        };
        let user = User {
            id: Uuid::new_v4().to_string(),
            username: username.clone(),
            email,
            name,
            password_hash,
            role: Role::Admin,
            created_at: state::now_iso(),
            last_login_at: None,
        };
        users
            .insert_one(&user)
            .await
            .map_err(|e| format!("admin create failed: {e}"))?;
        tracing::info!("Bootstrap admin account created: {username}");
    }
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

async fn run() -> Result<(), String> {
    let cfg = Arc::new(Config::from_env()?);
    tracing::info!("App mode: {}", cfg.app_env);
    let template: Template = serde_json::from_str(TEMPLATE_JSON)
        .map_err(|e| format!("Checklist template JSON is invalid: {e}"))?;

    let mut options = ClientOptions::parse(&cfg.mongodb_uri)
        .await
        .map_err(|e| format!("Invalid MONGODB_URI: {e}"))?;
    options.app_name = Some("dcpowerlog-api".to_string());
    options.server_selection_timeout = Some(Duration::from_secs(10));

    let client = Client::with_options(options)
        .map_err(|e| format!("Could not create the MongoDB client: {e}"))?;
    let db = client.database(&cfg.mongodb_db);

    tokio::time::timeout(Duration::from_secs(15), db.run_command(doc! { "ping": 1 }))
        .await
        .map_err(|_| "MongoDB did not answer within 15 seconds.".to_string())?
        .map_err(|e| format!("Could not connect to MongoDB: {e}"))?;

    ensure_indexes(&db).await?;
    migrate_usernames(&db).await?;
    ensure_username_index(&db).await?;
    ensure_bootstrap_admin(&db, &cfg).await?;

    db.collection::<Template>("templates")
        .replace_one(doc! { "id": &template.id }, &template)
        .upsert(true)
        .await
        .map_err(|e| format!("Could not save the checklist template: {e}"))?;

    tracing::info!(
        "Checklist template loaded: {} ({})",
        template.title,
        template.revision
    );
    tracing::info!("Password sign-in is enabled");

    let dummy_password_hash = auth::hash_secret("dcpowerlog-timing-dummy".to_string())
        .await
        .map_err(|e| e.message)?;

    let state = AppState {
        db,
        cfg: cfg.clone(),
        template: Arc::new(template),
        dummy_password_hash,
    };

    let cleanup_db = state.db.clone();
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(15 * 60));
        loop {
            interval.tick().await;
            cleanup_expired_sessions(&cleanup_db).await;
        }
    });

    let listener = TcpListener::bind(("0.0.0.0", cfg.port))
        .await
        .map_err(|e| format!("Could not listen on port {}: {e}", cfg.port))?;
    tracing::info!("DCPowerLog API listening on port {}", cfg.port);

    axum::serve(listener, routes::router(state))
        .with_graceful_shutdown(shutdown_signal())
        .await
        .map_err(|e| format!("API server stopped with an error: {e}"))
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,dcpowerlog_api=debug"));
    tracing_subscriber::fmt().with_env_filter(filter).init();

    if let Err(err) = run().await {
        eprintln!("Startup failed: {err}");
        std::process::exit(1);
    }
}
