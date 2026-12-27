use std::env;
use std::str::FromStr;

#[derive(Clone, Debug)]
pub struct Config {
    pub port: u16,
    pub cookie_secure: bool,
    pub mongodb_uri: String,
    pub mongodb_db: String,
    pub allowed_email_domain: String,
    pub admin_emails: Vec<String>,
    pub session_hours: i64,
    pub otp_ttl_minutes: i64,
    pub otp_resend_seconds: i64,
    pub smtp_host: Option<String>,
    pub smtp_port: u16,
    pub smtp_tls: String,
    pub smtp_username: String,
    pub smtp_password: String,
    pub smtp_from: String,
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
        let app_env = var_or("APP_ENV", "development");
        let smtp_host_raw = env::var("SMTP_HOST").unwrap_or_default().trim().to_string();
        let smtp_host = if smtp_host_raw.is_empty() {
            None
        } else {
            Some(smtp_host_raw)
        };

        if app_env == "production" {
            match smtp_host.as_deref() {
                None => {
                    return Err("SMTP_HOST is required when APP_ENV=production".to_string())
                }
                Some("mailpit") | Some("localhost") | Some("127.0.0.1") => {
                    return Err(
                        "SMTP_HOST must be a real mail server when APP_ENV=production, not the local test mailbox"
                            .to_string(),
                    )
                }
                _ => {}
            }
        }

        let admin_emails = env::var("ADMIN_EMAILS")
            .unwrap_or_default()
            .split(',')
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .collect();

        let allowed_email_domain = var_or("ALLOWED_EMAIL_DOMAIN", "timesglobal.com.np").to_lowercase();

        Ok(Self {
            port: parse("PORT", "8080")?,
            cookie_secure: var_or("COOKIE_SECURE", "false").eq_ignore_ascii_case("true"),
            mongodb_uri: var_or("MONGODB_URI", "mongodb://localhost:27017"),
            mongodb_db: var_or("MONGODB_DB", "dcpowerlog"),
            allowed_email_domain,
            admin_emails,
            session_hours: parse("SESSION_HOURS", "12")?,
            otp_ttl_minutes: parse("OTP_TTL_MINUTES", "10")?,
            otp_resend_seconds: parse("OTP_RESEND_SECONDS", "60")?,
            smtp_host,
            smtp_port: parse("SMTP_PORT", "1025")?,
            smtp_tls: var_or("SMTP_TLS", "none").to_lowercase(),
            smtp_username: env::var("SMTP_USERNAME").unwrap_or_default().trim().to_string(),
            smtp_password: env::var("SMTP_PASSWORD").unwrap_or_default(),
            smtp_from: var_or("SMTP_FROM", "no-reply@timesglobal.com.np"),
        })
    }

}
