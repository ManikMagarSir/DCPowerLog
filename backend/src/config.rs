use std::env;
use std::str::FromStr;

#[derive(Clone, Debug)]
pub struct Config {
    pub port: u16,
    pub cookie_secure: bool,
    pub mongodb_uri: String,
    pub mongodb_db: String,
    pub allowed_email_domain: String,
    pub session_hours: i64,
    pub admin_username: String,
    pub admin_password: String,
    pub admin_email: String,
    pub admin_name: String,
}

fn var_or(key: &str, default: &str) -> String {
    env::var(key)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| default.to_string())
}

fn parse<T: FromStr>(key: &str, default: &str) -> Result<T, String> {
    var_or(key, default)
        .parse::<T>()
        .map_err(|_| format!("{key} has an invalid value"))
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        Ok(Self {
            port: parse("PORT", "8080")?,
            cookie_secure: var_or("COOKIE_SECURE", "false").eq_ignore_ascii_case("true"),
            mongodb_uri: var_or("MONGODB_URI", "mongodb://localhost:27017"),
            mongodb_db: var_or("MONGODB_DB", "dcpowerlog"),
            allowed_email_domain: var_or("ALLOWED_EMAIL_DOMAIN", "timesglobal.com.np").to_lowercase(),
            session_hours: parse("SESSION_HOURS", "12")?,
            admin_username: var_or("ADMIN_USERNAME", "admin"),
            admin_password: env::var("ADMIN_PASSWORD").unwrap_or_default(),
            admin_email: var_or("ADMIN_EMAIL", "admin@timesglobal.com.np"),
            admin_name: var_or("ADMIN_NAME", "Electrical Head"),
        })
    }
}
