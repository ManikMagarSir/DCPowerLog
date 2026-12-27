use std::sync::Arc;

use chrono::{DateTime, Duration, SecondsFormat, Utc};
use mongodb::Collection;
use mongodb::Database;

use crate::config::Config;
use crate::mail::Mailer;
use crate::models::{Inspection, OtpCode, Session, User};
use crate::template::Template;

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub cfg: Arc<Config>,
    pub template: Arc<Template>,
    pub mailer: Mailer,
}

impl AppState {
    pub fn users(&self) -> Collection<User> {
        self.db.collection("users")
    }

    pub fn sessions(&self) -> Collection<Session> {
        self.db.collection("sessions")
    }

    pub fn otps(&self) -> Collection<OtpCode> {
        self.db.collection("otpCodes")
    }

    pub fn inspections(&self) -> Collection<Inspection> {
        self.db.collection("inspections")
    }
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

pub fn iso_after_minutes(minutes: i64) -> String {
    (Utc::now() + Duration::minutes(minutes)).to_rfc3339_opts(SecondsFormat::Secs, true)
}

pub fn iso_after_hours(hours: i64) -> String {
    (Utc::now() + Duration::hours(hours)).to_rfc3339_opts(SecondsFormat::Secs, true)
}

pub fn parse_iso(value: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(value)
        .ok()
        .map(|d| d.with_timezone(&Utc))
}

