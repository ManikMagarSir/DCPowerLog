import type { CorrectiveActions, EscalationResult, InspectionStatus, Role } from "./types";

export const SHIFT_OPTIONS = ["A", "B", "C", "Day", "Night"];

export const STATUSES: Array<{ value: InspectionStatus; label: string }> = [
  { value: "draft", label: "Draft" },
  { value: "submitted", label: "Submitted" },
  { value: "verified", label: "Verified" },
  { value: "returned", label: "Returned" },
];

export function statusLabel(status: InspectionStatus): string {
  return STATUSES.find((item) => item.value === status)?.label ?? status;
}

export const ROLES: Array<{
  value: Role;
  label: string;
  withArticle: string;
  help: string;
}> = [
  {
    value: "staff",
    label: "Staff",
    withArticle: "Staff",
    help: "Staff — creates and submits own inspections",
  },
  {
    value: "verifier",
    label: "Verifier",
    withArticle: "a Verifier",
    help: "Verifier — can verify or return submitted inspections",
  },
  {
    value: "admin",
    label: "Admin",
    withArticle: "an Admin",
    help: "Admin — verifier access and user account management",
  },
];

export function roleLabel(role: Role): string {
  return ROLES.find((item) => item.value === role)?.label ?? "Staff";
}

export function roleWithArticle(role: Role): string {
  return ROLES.find((item) => item.value === role)?.withArticle ?? "Staff";
}

export const CORRECTIVE_FIELDS: Array<{
  key: keyof CorrectiveActions;
  label: string;
  placeholder: string;
}> = [
  {
    key: "incidents",
    label: "Incidents / alarms / abnormal observations",
    placeholder: "Record alarms, abnormal readings, or observations. Enter None if none.",
  },
  {
    key: "actionTaken",
    label: "Action taken / Electrical Head or Operation Head informed",
    placeholder: "Record the action and who was informed. Enter None if not applicable.",
  },
  {
    key: "pendingMaintenance",
    label: "Pending maintenance / responsible person / target date",
    placeholder: "Record the pending item, owner, and target date. Enter None if none.",
  },
  {
    key: "acActions",
    label: "AC unit IDs, filter replacements and water system actions",
    placeholder: "Record unit IDs and actions. Enter None if not applicable.",
  },
];

export const ESCALATION_RESULTS: Array<{ value: Exclude<EscalationResult, "">; label: string }> = [
  { value: "resolved", label: "Resolved" },
  { value: "unresolved", label: "Unresolved" },
  { value: "unsafe", label: "Unsafe to attempt" },
];

export function resultLabel(result: EscalationResult): string {
  return ESCALATION_RESULTS.find((item) => item.value === result)?.label ?? "—";
}

export const ESCALATION_LABELS = {
  equipmentFault: "Equipment ID / fault / alarm code",
  initialReadings: "Initial readings and affected services",
  actionTaken: "First-level checks and action performed",
  authorization:
    "Electrical Head switching authorization (name / time / reference) and SOP, if applicable",
  postReadings: "Readings after action / verification",
  notified:
    "Electrical Head / Operation Head notified (time / name / method) or reason not required",
  ticket: "Ticket / pending action",
  owner: "Owner",
  targetDate: "Target date",
  supervisorVerification: "Staff signature / supervisor verification",
} as const;
