use std::sync::Arc;

use chrono::{Duration, SecondsFormat, Utc};
use mongodb::Collection;
use mongodb::Database;

use crate::config::Config;
use crate::models::{Inspection, Session, User};
use crate::template::Template;

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub cfg: Arc<Config>,
    pub template: Arc<Template>,
    pub dummy_password_hash: String,
}

impl AppState {
    pub fn users(&self) -> Collection<User> {
        self.db.collection("users")
    }

    pub fn sessions(&self) -> Collection<Session> {
        self.db.collection("sessions")
    }

    pub fn inspections(&self) -> Collection<Inspection> {
        self.db.collection("inspections")
    }
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

pub fn iso_after_hours(hours: i64) -> String {
    (Utc::now() + Duration::hours(hours)).to_rfc3339_opts(SecondsFormat::Secs, true)
}
