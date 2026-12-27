use std::sync::Arc;
use std::time::Duration;

use lettre::message::{header::ContentType, Message};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Tokio1Executor};

use crate::config::Config;

#[derive(Clone)]
pub enum Mailer {
    Smtp {
        transport: Arc<AsyncSmtpTransport<Tokio1Executor>>,
        from: String,
    },
    Log {
        from: String,
    },
}

impl Mailer {
    pub fn from_config(cfg: &Config) -> Result<Self, String> {
        let Some(host) = cfg.smtp_host.as_deref() else {
            tracing::warn!(
                "SMTP_HOST is not set. Sign-in codes will be written to the log. Use SMTP in production."
            );
            return Ok(Mailer::Log {
                from: cfg.smtp_from.clone(),
            });
        };

        let builder = match cfg.smtp_tls.as_str() {
            "tls" => AsyncSmtpTransport::<Tokio1Executor>::relay(host)
                .map_err(|e| format!("Invalid SMTP TLS settings: {e}"))?
                .port(cfg.smtp_port),
            "starttls" => AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(host)
                .map_err(|e| format!("Invalid SMTP STARTTLS settings: {e}"))?
                .port(cfg.smtp_port),
            "none" => {
                AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(host).port(cfg.smtp_port)
            }
            other => {
                return Err(format!(
                    "SMTP_TLS must be starttls, tls, or none. Got: {other}"
                ))
            }
        };

        let mut builder = builder.timeout(Some(Duration::from_secs(15)));
        if !cfg.smtp_username.is_empty() {
            builder = builder.credentials(Credentials::new(
                cfg.smtp_username.clone(),
                cfg.smtp_password.clone(),
            ));
        }

        Ok(Mailer::Smtp {
            transport: Arc::new(builder.build()),
            from: cfg.smtp_from.clone(),
        })
    }

    pub fn describe(&self) -> String {
        match self {
            Mailer::Smtp { from, .. } => format!("SMTP ({from})"),
            Mailer::Log { from } => format!("log only ({from})"),
        }
    }

    pub async fn send_otp(&self, to: &str, code: &str, ttl_minutes: i64) -> Result<(), String> {
        let body = format!(
            "Your DCPowerLog sign-in code is: {code}\n\nThis code is valid for {ttl_minutes} minutes and can be used once.\nIf you did not ask for this code, ignore this email.\n\nMain Data Center Daily Inspection Checklist\n"
        );

        match self {
            Mailer::Smtp { transport, from } => {
                let email = Message::builder()
                    .from(
                        from.parse()
                            .map_err(|e| format!("Invalid SMTP_FROM address: {e}"))?,
                    )
                    .to(to
                        .parse()
                        .map_err(|e| format!("Invalid recipient address: {e}"))?)
                    .subject("Your DCPowerLog sign-in code")
                    .header(ContentType::TEXT_PLAIN)
                    .body(body)
                    .map_err(|e| format!("Could not build the email: {e}"))?;

                transport
                    .send(email)
                    .await
                    .map_err(|e| format!("SMTP send failed: {e}"))?;
                Ok(())
            }
            Mailer::Log { from } => {
                tracing::warn!(
                    target: "dcpowerlog::mail",
                    to = %to,
                    from = %from,
                    otp = %code,
                    "SMTP is not configured. Sign-in code for {to} is {code}"
                );
                Ok(())
            }
        }
    }
}
