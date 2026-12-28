use std::env;
use std::str::FromStr;

#[derive(Clone, Debug)]
pub struct Config {
    pub app_env: String,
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

const PLACEHOLDER_ADMIN_PASSWORD: &str = "change-this-admin-password";

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let admin_password = env::var("ADMIN_PASSWORD").unwrap_or_default();
        if admin_password
            .trim()
            .eq_ignore_ascii_case(PLACEHOLDER_ADMIN_PASSWORD)
        {
            return Err(
                "ADMIN_PASSWORD still uses the example placeholder value. Set a strong password in .env and restart."
                    .to_string(),
            );
        }
        let cookie_secure = var_or("COOKIE_SECURE", "false").eq_ignore_ascii_case("true");
        let app_env = var_or("APP_ENV", "development").to_lowercase();
        if app_env == "production" && !cookie_secure {
            return Err(
                "COOKIE_SECURE must be true when APP_ENV=production. Set it in .env and restart."
                    .to_string(),
            );
        }
        Ok(Self {
            app_env,
            port: parse("PORT", "8080")?,
            cookie_secure,
            mongodb_uri: var_or("MONGODB_URI", "mongodb://localhost:27017"),
            mongodb_db: var_or("MONGODB_DB", "dcpowerlog"),
            allowed_email_domain: var_or("ALLOWED_EMAIL_DOMAIN", "timesglobal.com.np").to_lowercase(),
            session_hours: parse("SESSION_HOURS", "12")?,
            admin_username: var_or("ADMIN_USERNAME", "admin"),
            admin_password,
            admin_email: var_or("ADMIN_EMAIL", "admin@timesglobal.com.np"),
            admin_name: var_or("ADMIN_NAME", "Electrical Head"),
        })
    }
}
