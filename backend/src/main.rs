mod auth;
mod config;
mod error;
mod inspections;
mod mail;
mod models;
mod routes;
mod state;
mod template;
mod validation;

use std::sync::Arc;
use std::time::Duration;

use bson::doc;
use mongodb::options::{ClientOptions, IndexOptions};
use mongodb::{Client, Database, IndexModel};
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

use crate::config::Config;
use crate::mail::Mailer;
use crate::models::{Inspection, OtpCode, Session, User};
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

    db.collection::<OtpCode>("otpCodes")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "email": 1, "createdAt": -1 })
                .build(),
        )
        .await
        .map_err(|e| format!("otpCodes index: {e}"))?;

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
    let template: Template = serde_json::from_str(TEMPLATE_JSON)
        .map_err(|e| format!("Checklist template JSON is invalid: {e}"))?;
    let mailer = Mailer::from_config(&cfg)?;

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

    db.collection::<Template>("templates")
        .replace_one(doc! { "id": &template.id }, &template)
        .upsert(true)
        .await
        .map_err(|e| format!("Could not save the checklist template: {e}"))?;

    tracing::info!("Checklist template loaded: {} ({})", template.title, template.revision);
    tracing::info!("Sign-in mail: {}", mailer.describe());

    let state = AppState {
        db,
        cfg: cfg.clone(),
        template: Arc::new(template),
        mailer,
    };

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
