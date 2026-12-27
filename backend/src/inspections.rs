use std::collections::{BTreeMap, HashSet};

use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::Json;
use bson::doc;
use bson::{Bson, Document, Regex as BsonRegex};
use chrono::NaiveDate;
use mongodb::options::ReturnDocument;
use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

use crate::auth::current_user;
use crate::error::ValidationIssue;
use crate::error::AppError;
use crate::models::{
    AdminDashboard, ChecklistAnswer, CorrectiveActions, CreateInspectionRequest,
    DashboardResponse, Escalation, Inspection, InspectionStatus, InspectionSummary,
    ReturnInspectionRequest, Role, StatusCounts, UpdateInspectionRequest, User, UserCounts,
};
use crate::state::{now_iso, AppState};
use crate::template::Template;
use crate::validation::{count_status, validate_for_submit, validate_header};

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ListQuery {
    status: Option<String>,
    from: Option<String>,
    to: Option<String>,
    q: Option<String>,
    mine: Option<bool>,
}

fn escape_regex(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    for ch in input.chars() {
        if "\\^$.|?*+()[]{}".contains(ch) {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

async fn load(state: &AppState, id: &str) -> Result<Inspection, AppError> {
    state
        .inspections()
        .find_one(doc! { "id": id })
        .await?
        .ok_or_else(|| AppError::not_found("Inspection not found."))
}

fn normalize_answer(answer: ChecklistAnswer) -> ChecklistAnswer {
    let status = match answer.status.trim() {
        "ok" => "ok",
        "not_ok" => "not_ok",
        _ => "",
    };
    ChecklistAnswer {
        reading: answer.reading.trim().to_string(),
        status: status.to_string(),
        remarks: answer.remarks.trim().to_string(),
    }
}

fn sanitize_update(template: &Template, req: &mut UpdateInspectionRequest) {
    let answer_ids: HashSet<&str> = template
        .checklist_items()
        .into_iter()
        .map(|item| item.id.as_str())
        .collect();
    let daily_ids: HashSet<&str> = template
        .daily_items()
        .into_iter()
        .map(|item| item.id.as_str())
        .collect();

    let old_answers = std::mem::take(&mut req.answers);
    req.answers = old_answers
        .into_iter()
        .filter(|(key, _)| answer_ids.contains(key.as_str()))
        .map(|(key, value)| (key, normalize_answer(value)))
        .collect();

    let old_daily = std::mem::take(&mut req.daily_readings);
    req.daily_readings = old_daily
        .into_iter()
        .filter(|(key, _)| daily_ids.contains(key.as_str()))
        .map(|(key, value)| (key, value.trim().to_string()))
        .collect();

    let old_meta = std::mem::take(&mut req.meta);
    req.meta = old_meta
        .into_iter()
        .map(|(key, value)| (key, value.trim().to_string()))
        .collect();

    req.date = req.date.trim().to_string();
    req.shift = req.shift.trim().to_string();
    req.inspection_time = req.inspection_time.trim().to_string();
    req.site = req.site.trim().to_string();
    req.handed_over_to = req.handed_over_to.trim().to_string();
}

pub async fn list_inspections(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<ListQuery>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;

    let mut filter = Document::new();

    if query.mine.unwrap_or(false) {
        filter.insert("ownerId", &user.id);
    }

    if let Some(status) = query.status.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !matches!(status, "draft" | "submitted" | "verified" | "returned") {
            return Err(AppError::bad_request("Invalid status filter."));
        }
        filter.insert("status", status);
    }

    let mut date_filter = Document::new();
    if let Some(from) = query.from.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if NaiveDate::parse_from_str(from, "%Y-%m-%d").is_err() {
            return Err(AppError::bad_request("Invalid from date. Use YYYY-MM-DD."));
        }
        date_filter.insert("$gte", from);
    }
    if let Some(to) = query.to.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if NaiveDate::parse_from_str(to, "%Y-%m-%d").is_err() {
            return Err(AppError::bad_request("Invalid to date. Use YYYY-MM-DD."));
        }
        date_filter.insert("$lte", to);
    }
    if !date_filter.is_empty() {
        filter.insert("date", date_filter);
    }

    if let Some(q) = query.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let re = BsonRegex {
            pattern: escape_regex(q),
            options: "i".to_string(),
        };
        let or = vec![
            Bson::Document(doc! { "staffName": re.clone() }),
            Bson::Document(doc! { "staffEmail": re.clone() }),
            Bson::Document(doc! { "site": re.clone() }),
            Bson::Document(doc! { "shift": re }),
        ];
        filter.insert("$or", or);
    }

    let mut cursor = state
        .inspections()
        .find(filter)
        .sort(doc! { "date": -1, "createdAt": -1 })
        .limit(300)
        .await?;

    let mut inspections = Vec::new();
    while cursor.advance().await? {
        let inspection = cursor.deserialize_current()?;
        let (answered, not_ok) = count_status(&inspection, &state.template);
        inspections.push(InspectionSummary {
            id: inspection.id,
            date: inspection.date,
            shift: inspection.shift,
            site: inspection.site,
            staff_name: inspection.staff_name,
            staff_email: inspection.staff_email,
            status: inspection.status,
            updated_at: inspection.updated_at,
            submitted_at: inspection.submitted_at,
            not_ok_count: not_ok,
            answered_count: answered,
        });
    }

    Ok(Json(json!({ "inspections": inspections })))
}

async fn count_statuses(state: &AppState, base: Document) -> Result<StatusCounts, AppError> {
    let collection = state.inspections();
    let total = collection.count_documents(base.clone()).await? as usize;

    let mut draft_filter = base.clone();
    draft_filter.insert("status", "draft");
    let draft = collection.count_documents(draft_filter).await? as usize;

    let mut submitted_filter = base.clone();
    submitted_filter.insert("status", "submitted");
    let submitted = collection.count_documents(submitted_filter).await? as usize;

    let mut verified_filter = base.clone();
    verified_filter.insert("status", "verified");
    let verified = collection.count_documents(verified_filter).await? as usize;

    let mut returned_filter = base;
    returned_filter.insert("status", "returned");
    let returned = collection.count_documents(returned_filter).await? as usize;

    Ok(StatusCounts {
        total,
        draft,
        submitted,
        verified,
        returned,
    })
}

async fn fetch_summaries(
    state: &AppState,
    filter: Document,
    sort_field: &str,
    limit: i64,
) -> Result<Vec<InspectionSummary>, AppError> {
    let mut sort = Document::new();
    sort.insert(sort_field, -1);
    sort.insert("createdAt", -1);

    let mut cursor = state
        .inspections()
        .find(filter)
        .sort(sort)
        .limit(limit)
        .await?;

    let mut rows = Vec::new();
    while cursor.advance().await? {
        let inspection = cursor.deserialize_current()?;
        let (answered, not_ok) = count_status(&inspection, &state.template);
        rows.push(InspectionSummary {
            id: inspection.id,
            date: inspection.date,
            shift: inspection.shift,
            site: inspection.site,
            staff_name: inspection.staff_name,
            staff_email: inspection.staff_email,
            status: inspection.status,
            updated_at: inspection.updated_at,
            submitted_at: inspection.submitted_at,
            not_ok_count: not_ok,
            answered_count: answered,
        });
    }
    Ok(rows)
}

pub async fn dashboard(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;

    let mine_filter = doc! { "ownerId": &user.id };
    let mine = count_statuses(&state, mine_filter.clone()).await?;
    let my_recent = fetch_summaries(&state, mine_filter, "updatedAt", 5).await?;

    let (review_count, review_queue) = if user.role.can_verify() {
        let review_filter = doc! { "status": "submitted", "ownerId": { "$ne": &user.id } };
        let count = state
            .inspections()
            .count_documents(review_filter.clone())
            .await? as usize;
        let queue = fetch_summaries(&state, review_filter, "submittedAt", 5).await?;
        (count, queue)
    } else {
        (0, Vec::new())
    };

    let admin = if user.role == Role::Admin {
        let records = count_statuses(&state, Document::new()).await?;
        let users_collection = state.users();
        let total = users_collection.count_documents(doc! {}).await? as usize;
        let staff = users_collection
            .count_documents(doc! { "role": "staff" })
            .await? as usize;
        let verifier = users_collection
            .count_documents(doc! { "role": "verifier" })
            .await? as usize;
        let admin_count = users_collection
            .count_documents(doc! { "role": "admin" })
            .await? as usize;
        let recent = fetch_summaries(&state, Document::new(), "updatedAt", 6).await?;
        Some(AdminDashboard {
            records,
            users: UserCounts {
                total,
                staff,
                verifier,
                admin: admin_count,
            },
            recent,
        })
    } else {
        None
    };

    let dashboard = DashboardResponse {
        role: user.role,
        mine,
        my_recent,
        review_count,
        review_queue,
        admin,
    };

    Ok(Json(json!({ "dashboard": dashboard })))
}

pub async fn create_inspection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateInspectionRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;
    let now = now_iso();
    let site = if req.site.trim().is_empty() {
        "Main Data Center".to_string()
    } else {
        req.site.trim().to_string()
    };

    let inspection = Inspection {
        id: Uuid::new_v4().to_string(),
        template_id: state.template.id.clone(),
        template_revision: state.template.revision.clone(),
        owner_id: user.id.clone(),
        staff_name: user.name.clone(),
        staff_email: user.email.clone(),
        date: req.date.trim().to_string(),
        shift: req.shift.trim().to_string(),
        inspection_time: req.inspection_time.trim().to_string(),
        site,
        handed_over_to: req.handed_over_to.trim().to_string(),
        status: InspectionStatus::Draft,
        answers: BTreeMap::new(),
        meta: BTreeMap::new(),
        daily_readings: BTreeMap::new(),
        corrective_actions: CorrectiveActions::default(),
        safety_ack: false,
        escalations: Vec::new(),
        version: 1,
        created_at: now.clone(),
        updated_at: now,
        submitted_at: None,
        verified_at: None,
        verified_by_name: None,
        verified_by_email: None,
        returned_at: None,
        returned_by_name: None,
        return_comment: String::new(),
    };

    state.inspections().insert_one(&inspection).await?;
    Ok(Json(json!({ "inspection": inspection })))
}

pub async fn get_inspection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let _user = current_user(&state, &headers).await?;
    let inspection = load(&state, &id).await?;
    Ok(Json(json!({ "inspection": inspection })))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateSet<'a> {
    staff_name: &'a str,
    date: &'a str,
    shift: &'a str,
    inspection_time: &'a str,
    site: &'a str,
    handed_over_to: &'a str,
    answers: &'a BTreeMap<String, ChecklistAnswer>,
    meta: &'a BTreeMap<String, String>,
    daily_readings: &'a BTreeMap<String, String>,
    corrective_actions: &'a CorrectiveActions,
    safety_ack: bool,
    escalations: &'a [Escalation],
    version: i64,
    updated_at: String,
}

pub async fn update_inspection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(mut req): Json<UpdateInspectionRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;
    sanitize_update(&state.template, &mut req);

    let set = UpdateSet {
        staff_name: &user.name,
        date: &req.date,
        shift: &req.shift,
        inspection_time: &req.inspection_time,
        site: &req.site,
        handed_over_to: &req.handed_over_to,
        answers: &req.answers,
        meta: &req.meta,
        daily_readings: &req.daily_readings,
        corrective_actions: &req.corrective_actions,
        safety_ack: req.safety_ack,
        escalations: &req.escalations,
        version: req.version + 1,
        updated_at: now_iso(),
    };
    let set_doc =
        bson::to_document(&set).map_err(|e| AppError::internal("could not build update", e))?;

    let filter = doc! {
        "id": &id,
        "ownerId": &user.id,
        "status": { "$in": ["draft", "returned"] },
        "version": req.version,
    };

    if let Some(updated) = state
        .inspections()
        .find_one_and_update(filter, doc! { "$set": set_doc })
        .return_document(ReturnDocument::After)
        .await?
    {
        return Ok(Json(json!({ "inspection": updated })));
    }

    let existing = load(&state, &id).await?;
    if existing.owner_id != user.id {
        return Err(AppError::forbidden(
            "Only the staff member who owns this inspection can edit it.",
        ));
    }
    if !matches!(
        existing.status,
        InspectionStatus::Draft | InspectionStatus::Returned
    ) {
        return Err(AppError::conflict(
            "Only draft or returned inspections can be edited.",
        ));
    }
    Err(AppError::conflict(
        "This record changed in another window. Reload it and try again.",
    ))
}

pub async fn submit_inspection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;
    let inspection = load(&state, &id).await?;

    if inspection.owner_id != user.id {
        return Err(AppError::forbidden(
            "Only the staff member who owns this inspection can submit it.",
        ));
    }
    if !matches!(
        inspection.status,
        InspectionStatus::Draft | InspectionStatus::Returned
    ) {
        return Err(AppError::conflict(
            "Only draft or returned inspections can be submitted.",
        ));
    }
    if inspection.template_id != state.template.id {
        return Err(AppError::conflict(
            "This inspection uses an old checklist template. Contact an admin.",
        ));
    }

    let issues = validate_for_submit(&state.template, &inspection);
    if !issues.is_empty() {
        return Err(AppError::validation(issues));
    }

    let now = now_iso();
    let Some(updated) = state
        .inspections()
        .find_one_and_update(
            doc! {
                "id": &id,
                "ownerId": &user.id,
                "status": { "$in": ["draft", "returned"] },
                "version": inspection.version,
            },
            doc! {
                "$set": {
                    "status": "submitted",
                    "staffName": &user.name,
                    "submittedAt": &now,
                    "updatedAt": &now,
                    "version": inspection.version + 1,
                    "returnComment": "",
                    "returnedAt": Bson::Null,
                    "returnedByName": Bson::Null,
                    "verifiedAt": Bson::Null,
                    "verifiedByName": Bson::Null,
                    "verifiedByEmail": Bson::Null,
                }
            },
        )
        .return_document(ReturnDocument::After)
        .await?
    else {
        return Err(AppError::conflict(
            "This record changed in another window. Reload it and try again.",
        ));
    };

    Ok(Json(json!({ "inspection": updated })))
}

pub async fn verify_inspection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;
    ensure_verifier(&user)?;

    let inspection = load(&state, &id).await?;
    if inspection.owner_id == user.id {
        return Err(AppError::forbidden(
            "You cannot verify your own inspection. Ask another verifier or admin.",
        ));
    }
    if inspection.status != InspectionStatus::Submitted {
        return Err(AppError::conflict(
            "Only submitted inspections can be verified.",
        ));
    }

    let now = now_iso();
    let Some(updated) = state
        .inspections()
        .find_one_and_update(
            doc! {
                "id": &id,
                "status": "submitted",
                "version": inspection.version,
            },
            doc! {
                "$set": {
                    "status": "verified",
                    "verifiedAt": &now,
                    "verifiedByName": &user.name,
                    "verifiedByEmail": &user.email,
                    "updatedAt": &now,
                    "version": inspection.version + 1,
                }
            },
        )
        .return_document(ReturnDocument::After)
        .await?
    else {
        return Err(AppError::conflict(
            "This record changed in another window. Reload it and try again.",
        ));
    };

    Ok(Json(json!({ "inspection": updated })))
}

pub async fn return_inspection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<ReturnInspectionRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let user = current_user(&state, &headers).await?;
    ensure_verifier(&user)?;

    let comment = req.comment.trim().to_string();
    if comment.is_empty() {
        return Err(AppError::validation(vec![ValidationIssue::new(
            "comment",
            "Add a comment that explains what must be corrected.",
        )]));
    }

    let inspection = load(&state, &id).await?;
    if inspection.status != InspectionStatus::Submitted {
        return Err(AppError::conflict(
            "Only submitted inspections can be returned.",
        ));
    }

    let now = now_iso();
    let Some(updated) = state
        .inspections()
        .find_one_and_update(
            doc! {
                "id": &id,
                "status": "submitted",
                "version": inspection.version,
            },
            doc! {
                "$set": {
                    "status": "returned",
                    "returnedAt": &now,
                    "returnedByName": &user.name,
                    "returnComment": &comment,
                    "updatedAt": &now,
                    "version": inspection.version + 1,
                    "verifiedAt": Bson::Null,
                    "verifiedByName": Bson::Null,
                    "verifiedByEmail": Bson::Null,
                }
            },
        )
        .return_document(ReturnDocument::After)
        .await?
    else {
        return Err(AppError::conflict(
            "This record changed in another window. Reload it and try again.",
        ));
    };

    Ok(Json(json!({ "inspection": updated })))
}

fn ensure_verifier(user: &User) -> Result<(), AppError> {
    if !user.role.can_verify() {
        return Err(AppError::forbidden(
            "Only a Verifier or Admin can verify or return an inspection.",
        ));
    }
    Ok(())
}

#[allow(dead_code)]
pub fn validate_draft_header(inspection: &Inspection) -> Vec<ValidationIssue> {
    validate_header(inspection)
}
