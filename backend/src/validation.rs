use std::collections::BTreeSet;

use chrono::NaiveDate;

use crate::error::ValidationIssue;
use crate::models::{Escalation, Inspection};
use crate::template::Template;

fn filled(value: &str) -> bool {
    !value.trim().is_empty()
}

fn valid_date(value: &str) -> bool {
    NaiveDate::parse_from_str(value, "%Y-%m-%d").is_ok()
}

fn valid_time(value: &str) -> bool {
    chrono::NaiveTime::parse_from_str(value, "%H:%M").is_ok()
}

pub fn validate_header(inspection: &Inspection) -> Vec<ValidationIssue> {
    let mut errors = Vec::new();
    if !valid_date(inspection.date.trim()) {
        errors.push(ValidationIssue::new(
            "date",
            "Enter a valid inspection date (YYYY-MM-DD).",
        ));
    }
    if !valid_time(inspection.inspection_time.trim()) {
        errors.push(ValidationIssue::new(
            "inspectionTime",
            "Enter a valid inspection time (HH:MM).",
        ));
    }
    if !filled(&inspection.shift) {
        errors.push(ValidationIssue::new("shift", "Select or enter the shift."));
    }
    if !filled(&inspection.site) {
        errors.push(ValidationIssue::new("site", "Enter the DC / site name."));
    }
    if !filled(&inspection.handed_over_to) {
        errors.push(ValidationIssue::new(
            "handedOverTo",
            "Enter the person this inspection is handed over to. Enter N/A if not applicable.",
        ));
    }
    errors
}

pub fn validate_for_submit(template: &Template, inspection: &Inspection) -> Vec<ValidationIssue> {
    let mut errors = validate_header(inspection);

    let mut not_ok_count = 0usize;

    for item in template.checklist_items() {
        let answer = inspection.answers.get(&item.id);
        let status = answer.map(|a| a.status.trim()).unwrap_or("");
        if status != "ok" && status != "not_ok" {
            errors.push(ValidationIssue::new(
                format!("answers.{}", item.id),
                format!("Choose OK or Not OK for item {}: {}", item.id, item.text),
            ));
            continue;
        }
        if status == "not_ok" {
            not_ok_count += 1;
            let remarks = answer.map(|a| a.remarks.trim()).unwrap_or("");
            if remarks.is_empty() {
                errors.push(ValidationIssue::new(
                    format!("answers.{}.remarks", item.id),
                    format!("Add a remark or action for Not OK item {}: {}", item.id, item.text),
                ));
            }
        }
    }

    for field in template.required_meta_fields() {
        let value = inspection.meta.get(&field.id).map(String::as_str).unwrap_or("");
        if !filled(value) {
            errors.push(ValidationIssue::new(
                format!("meta.{}", field.id),
                format!("{} is required.", field.label),
            ));
        }
    }

    for item in template.daily_items() {
        let value = inspection
            .daily_readings
            .get(&item.id)
            .map(String::as_str)
            .unwrap_or("");
        if !filled(value) {
            errors.push(ValidationIssue::new(
                format!("dailyReadings.{}", item.id),
                format!("Enter the daily reading for {}.", item.text),
            ));
        }
    }

    let corrective = &inspection.corrective_actions;
    if !filled(&corrective.incidents) {
        errors.push(ValidationIssue::new(
            "correctiveActions.incidents",
            "Complete incidents / alarms / abnormal observations. Enter None if there are none.",
        ));
    }
    if !filled(&corrective.action_taken) {
        errors.push(ValidationIssue::new(
            "correctiveActions.actionTaken",
            "Complete action taken / Electrical Head or Operation Head informed. Enter None if not applicable.",
        ));
    }
    if !filled(&corrective.pending_maintenance) {
        errors.push(ValidationIssue::new(
            "correctiveActions.pendingMaintenance",
            "Complete pending maintenance / responsible person / target date. Enter None if there is none.",
        ));
    }
    if !filled(&corrective.ac_actions) {
        errors.push(ValidationIssue::new(
            "correctiveActions.acActions",
            "Complete AC unit IDs, filter replacements and water system actions. Enter None if not applicable.",
        ));
    }

    if !inspection.safety_ack {
        errors.push(ValidationIssue::new(
            "safetyAck",
            "Confirm that you have read and followed the safety rules.",
        ));
    }

    if not_ok_count > 0 && inspection.escalations.is_empty() {
        errors.push(ValidationIssue::new(
            "escalations",
            "One or more items are Not OK. Add at least one first-level action and escalation record in section 11.",
        ));
    }

    for (index, escalation) in inspection.escalations.iter().enumerate() {
        validate_escalation(index, escalation, &mut errors);
    }

    errors
}

fn validate_escalation(index: usize, item: &Escalation, errors: &mut Vec<ValidationIssue>) {
    let prefix = format!("escalations.{index}");
    let number = index + 1;
    if !filled(&item.equipment_fault) {
        errors.push(ValidationIssue::new(
            format!("{prefix}.equipmentFault"),
            format!("Escalation record {number}: enter the equipment ID or fault / alarm code."),
        ));
    }
    if !filled(&item.initial_readings) {
        errors.push(ValidationIssue::new(
            format!("{prefix}.initialReadings"),
            format!("Escalation record {number}: enter the initial readings and affected services."),
        ));
    }
    if !filled(&item.action_taken) {
        errors.push(ValidationIssue::new(
            format!("{prefix}.actionTaken"),
            format!("Escalation record {number}: enter the first-level checks and action performed."),
        ));
    }
    if !matches!(item.result.trim(), "resolved" | "unresolved" | "unsafe") {
        errors.push(ValidationIssue::new(
            format!("{prefix}.result"),
            format!("Escalation record {number}: choose a result (resolved, unresolved, or unsafe to attempt)."),
        ));
    }
    if !filled(&item.notified) {
        errors.push(ValidationIssue::new(
            format!("{prefix}.notified"),
            format!("Escalation record {number}: enter who was notified (time / name / method), or why notification was not required."),
        ));
    }
    if item.result.trim() == "unresolved" {
        if !filled(&item.ticket) {
            errors.push(ValidationIssue::new(
                format!("{prefix}.ticket"),
                format!("Escalation record {number}: enter the ticket or pending action."),
            ));
        }
        if !filled(&item.owner) {
            errors.push(ValidationIssue::new(
                format!("{prefix}.owner"),
                format!("Escalation record {number}: enter the owner for the unresolved action."),
            ));
        }
        if !valid_date(item.target_date.trim()) {
            errors.push(ValidationIssue::new(
                format!("{prefix}.targetDate"),
                format!("Escalation record {number}: enter a valid target date for the unresolved action."),
            ));
        }
    }
}

pub fn count_status(inspection: &Inspection, template: &Template) -> (usize, usize) {
    let mut answered = 0usize;
    let mut not_ok = 0usize;
    for item in template.checklist_items() {
        if let Some(answer) = inspection.answers.get(&item.id) {
            match answer.status.trim() {
                "ok" => answered += 1,
                "not_ok" => {
                    answered += 1;
                    not_ok += 1;
                }
                _ => {}
            }
        }
    }
    (answered, not_ok)
}

#[allow(dead_code)]
pub fn duplicate_ids(items: &[&crate::template::TemplateItem]) -> BTreeSet<String> {
    let mut seen = BTreeSet::new();
    let mut duplicates = BTreeSet::new();
    for item in items {
        if !seen.insert(item.id.clone()) {
            duplicates.insert(item.id.clone());
        }
    }
    duplicates
}
