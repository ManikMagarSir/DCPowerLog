import type { Inspection, Template, ValidationIssue } from "./types";

function filled(value: string | undefined | null): boolean {
  return Boolean(value && value.trim());
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return false;
  const date = new Date(`${value.trim()}T00:00:00Z`);
  return !Number.isNaN(date.getTime());
}

function validTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

export function validateHeader(inspection: Inspection): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!validDate(inspection.date)) {
    issues.push({ field: "date", message: "Enter a valid inspection date." });
  }
  if (!validTime(inspection.inspectionTime)) {
    issues.push({ field: "inspectionTime", message: "Enter a valid inspection time (HH:MM)." });
  }
  if (!filled(inspection.shift)) {
    issues.push({ field: "shift", message: "Enter the shift." });
  }
  if (!filled(inspection.site)) {
    issues.push({ field: "site", message: "Enter the DC / site name." });
  }
  if (!filled(inspection.handedOverTo)) {
    issues.push({
      field: "handedOverTo",
      message: "Enter the handover person. Enter N/A if not applicable.",
    });
  }
  return issues;
}

export function validateInspection(template: Template, inspection: Inspection): ValidationIssue[] {
  const issues = validateHeader(inspection);

  let notOkCount = 0;
  let unanswered = 0;

  for (const section of template.sections) {
    if (section.kind !== "checklist") continue;
    for (const item of section.items) {
      const answer = inspection.answers[item.id];
      const status = answer?.status ?? "";
      if (status !== "ok" && status !== "not_ok") {
        unanswered += 1;
        issues.push({
          field: `answers.${item.id}`,
          message: `Choose OK or Not OK for item ${item.id}.`,
        });
        continue;
      }
      if (status === "not_ok") {
        notOkCount += 1;
        if (!filled(answer?.remarks)) {
          issues.push({
            field: `answers.${item.id}.remarks`,
            message: `Add a remark or action for Not OK item ${item.id}.`,
          });
        }
      }
    }
  }

  if (unanswered > 0) {
    // Keep the summary short. One issue per unanswered item helps mark the table rows.
  }

  for (const section of template.sections) {
    if (section.kind !== "checklist") continue;
    for (const field of section.fields) {
      if (field.required && !filled(inspection.meta[field.id])) {
        issues.push({ field: `meta.${field.id}`, message: `${field.label} is required.` });
      }
    }
    for (const table of section.tables) {
      for (const row of table.rows) {
        for (const cell of row.cells) {
          if (cell.required && !filled(inspection.meta[cell.id])) {
            issues.push({
              field: `meta.${cell.id}`,
              message: `${row.label}: ${cell.label} is required.`,
            });
          }
        }
      }
    }
  }

  for (const section of template.sections) {
    if (section.kind !== "dailyReadings") continue;
    for (const item of section.items) {
      if (!filled(inspection.dailyReadings[item.id])) {
        issues.push({
          field: `dailyReadings.${item.id}`,
          message: `Enter the daily reading for ${item.text}.`,
        });
      }
    }
  }

  const corrective = inspection.correctiveActions;
  if (!filled(corrective.incidents)) {
    issues.push({
      field: "correctiveActions.incidents",
      message: "Complete incidents / alarms / abnormal observations. Enter None if there are none.",
    });
  }
  if (!filled(corrective.actionTaken)) {
    issues.push({
      field: "correctiveActions.actionTaken",
      message: "Complete action taken / informed person. Enter None if not applicable.",
    });
  }
  if (!filled(corrective.pendingMaintenance)) {
    issues.push({
      field: "correctiveActions.pendingMaintenance",
      message: "Complete pending maintenance / responsible person / target date. Enter None if none.",
    });
  }
  if (!filled(corrective.acActions)) {
    issues.push({
      field: "correctiveActions.acActions",
      message: "Complete AC unit IDs, filter replacements and water system actions. Enter None if not applicable.",
    });
  }

  if (!inspection.safetyAck) {
    issues.push({
      field: "safetyAck",
      message: "Confirm that you have read and followed the safety rules.",
    });
  }

  if (notOkCount > 0 && inspection.escalations.length === 0) {
    issues.push({
      field: "escalations",
      message:
        "One or more items are Not OK. Add a first-level action and escalation record in section 11.",
    });
  }

  inspection.escalations.forEach((item, index) => {
    const number = index + 1;
    if (!filled(item.equipmentFault)) {
      issues.push({
        field: `escalations.${index}.equipmentFault`,
        message: `Record ${number}: enter the equipment ID or fault / alarm code.`,
      });
    }
    if (!filled(item.initialReadings)) {
      issues.push({
        field: `escalations.${index}.initialReadings`,
        message: `Record ${number}: enter the initial readings and affected services.`,
      });
    }
    if (!filled(item.actionTaken)) {
      issues.push({
        field: `escalations.${index}.actionTaken`,
        message: `Record ${number}: enter the first-level checks and action performed.`,
      });
    }
    if (!item.result) {
      issues.push({
        field: `escalations.${index}.result`,
        message: `Record ${number}: choose a result.`,
      });
    }
    if (!filled(item.notified)) {
      issues.push({
        field: `escalations.${index}.notified`,
        message: `Record ${number}: enter who was notified, or why notification was not required.`,
      });
    }
    if (item.result === "unresolved") {
      if (!filled(item.ticket)) {
        issues.push({
          field: `escalations.${index}.ticket`,
          message: `Record ${number}: enter the ticket or pending action.`,
        });
      }
      if (!filled(item.owner)) {
        issues.push({
          field: `escalations.${index}.owner`,
          message: `Record ${number}: enter the owner for the unresolved action.`,
        });
      }
      if (!validDate(item.targetDate)) {
        issues.push({
          field: `escalations.${index}.targetDate`,
          message: `Record ${number}: enter a valid target date.`,
        });
      }
    }
  });

  return issues;
}

export function progressFor(template: Template, inspection: Inspection): { answered: number; total: number; notOk: number } {
  let answered = 0;
  let total = 0;
  let notOk = 0;
  for (const section of template.sections) {
    if (section.kind !== "checklist") continue;
    for (const item of section.items) {
      total += 1;
      const status = inspection.answers[item.id]?.status;
      if (status === "ok" || status === "not_ok") answered += 1;
      if (status === "not_ok") notOk += 1;
    }
  }
  return { answered, total, notOk };
}
