use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Staff,
    Verifier,
    Admin,
}

impl Role {
    pub fn as_str(self) -> &'static str {
        match self {
            Role::Staff => "staff",
            Role::Verifier => "verifier",
            Role::Admin => "admin",
        }
    }

    pub fn can_verify(self) -> bool {
        matches!(self, Role::Verifier | Role::Admin)
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct User {
    pub id: String,
    #[serde(default)]
    pub username: String,
    pub email: String,
    pub name: String,
    #[serde(default)]
    pub password_hash: String,
    pub role: Role,
    pub created_at: String,
    pub last_login_at: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PublicUser {
    pub id: String,
    pub username: String,
    pub email: String,
    pub name: String,
    pub role: Role,
    pub created_at: String,
    pub last_login_at: Option<String>,
}

impl User {
    pub fn public(&self) -> PublicUser {
        PublicUser {
            id: self.id.clone(),
            username: self.username.clone(),
            email: self.email.clone(),
            name: self.name.clone(),
            role: self.role,
            created_at: self.created_at.clone(),
            last_login_at: self.last_login_at.clone(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub token_hash: String,
    pub user_id: String,
    pub created_at: String,
    pub expires_at: String,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum InspectionStatus {
    #[default]
    Draft,
    Submitted,
    Verified,
    Returned,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChecklistAnswer {
    #[serde(default)]
    pub reading: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub remarks: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct CorrectiveActions {
    #[serde(default)]
    pub incidents: String,
    #[serde(default)]
    pub action_taken: String,
    #[serde(default)]
    pub pending_maintenance: String,
    #[serde(default)]
    pub ac_actions: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Escalation {
    #[serde(default)]
    pub equipment_fault: String,
    #[serde(default)]
    pub initial_readings: String,
    #[serde(default)]
    pub action_taken: String,
    #[serde(default)]
    pub authorization: String,
    #[serde(default)]
    pub post_readings: String,
    #[serde(default)]
    pub result: String,
    #[serde(default)]
    pub notified: String,
    #[serde(default)]
    pub ticket: String,
    #[serde(default)]
    pub owner: String,
    #[serde(default)]
    pub target_date: String,
    #[serde(default)]
    pub supervisor_verification: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Inspection {
    pub id: String,
    pub template_id: String,
    pub template_revision: String,
    pub owner_id: String,
    pub staff_name: String,
    pub staff_email: String,
    pub date: String,
    pub shift: String,
    pub inspection_time: String,
    pub site: String,
    pub handed_over_to: String,
    pub status: InspectionStatus,
    pub answers: BTreeMap<String, ChecklistAnswer>,
    pub meta: BTreeMap<String, String>,
    pub daily_readings: BTreeMap<String, String>,
    pub corrective_actions: CorrectiveActions,
    pub safety_ack: bool,
    pub escalations: Vec<Escalation>,
    pub version: i64,
    pub created_at: String,
    pub updated_at: String,
    pub submitted_at: Option<String>,
    pub verified_at: Option<String>,
    pub verified_by_name: Option<String>,
    pub verified_by_email: Option<String>,
    pub returned_at: Option<String>,
    pub returned_by_name: Option<String>,
    pub return_comment: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct InspectionSummary {
    pub id: String,
    pub date: String,
    pub shift: String,
    pub site: String,
    pub staff_name: String,
    pub staff_email: String,
    pub status: InspectionStatus,
    pub updated_at: String,
    pub submitted_at: Option<String>,
    pub not_ok_count: usize,
    pub answered_count: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CreateInspectionRequest {
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub shift: String,
    #[serde(default)]
    pub inspection_time: String,
    #[serde(default)]
    pub site: String,
    #[serde(default)]
    pub handed_over_to: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInspectionRequest {
    pub version: i64,
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub shift: String,
    #[serde(default)]
    pub inspection_time: String,
    #[serde(default)]
    pub site: String,
    #[serde(default)]
    pub handed_over_to: String,
    #[serde(default)]
    pub answers: BTreeMap<String, ChecklistAnswer>,
    #[serde(default)]
    pub meta: BTreeMap<String, String>,
    #[serde(default)]
    pub daily_readings: BTreeMap<String, String>,
    #[serde(default)]
    pub corrective_actions: CorrectiveActions,
    #[serde(default)]
    pub safety_ack: bool,
    #[serde(default)]
    pub escalations: Vec<Escalation>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CreateUserRequest {
    pub name: String,
    pub username: String,
    pub email: String,
    pub role: Role,
    pub password: String,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ResetPasswordRequest {
    pub password: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReturnInspectionRequest {
    #[serde(default)]
    pub comment: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UpdateUserRequest {
    pub role: Role,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct StatusCounts {
    pub total: usize,
    pub draft: usize,
    pub submitted: usize,
    pub verified: usize,
    pub returned: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct UserCounts {
    pub total: usize,
    pub staff: usize,
    pub verifier: usize,
    pub admin: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AdminDashboard {
    pub records: StatusCounts,
    pub users: UserCounts,
    pub recent: Vec<InspectionSummary>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DashboardResponse {
    pub role: Role,
    pub mine: StatusCounts,
    pub my_recent: Vec<InspectionSummary>,
    pub review_count: usize,
    pub review_queue: Vec<InspectionSummary>,
    pub admin: Option<AdminDashboard>,
}
