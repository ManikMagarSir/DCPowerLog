export type Role = "staff" | "verifier" | "admin";

export interface User {
  id: string;
  username: string;
  email: string;
  name: string;
  role: Role;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface MetaField {
  id: string;
  label: string;
  kind: "text" | "date" | "select" | string;
  options: string[];
  required: boolean;
  placeholder?: string;
}

export interface TemplateItem {
  id: string;
  text: string;
}

export interface MetaTableRow {
  id: string;
  label: string;
  cells: MetaField[];
}

export interface MetaTable {
  id: string;
  columns: string[];
  rows: MetaTableRow[];
}

export interface ReferenceTable {
  columns: string[];
  rows: string[][];
  note?: string | null;
}

export interface TemplateSection {
  id: string;
  group: string;
  number: string;
  title: string;
  kind: "checklist" | "dailyReadings" | "correctiveActions" | "reference";
  note?: string | null;
  fields: MetaField[];
  items: TemplateItem[];
  tables: MetaTable[];
  reference?: ReferenceTable | null;
}

export interface Template {
  id: string;
  revision: string;
  title: string;
  subtitle: string;
  footer: string;
  dangerNotice: string;
  sections: TemplateSection[];
  safetyRules: string[];
  safetyStop: string;
  approvalNote: string;
  escalationNumber: string;
  escalationTitle: string;
  escalationGuidance: string[];
}

export type InspectionStatus = "draft" | "submitted" | "verified" | "returned";

export interface ChecklistAnswer {
  reading: string;
  status: "ok" | "not_ok" | "";
  remarks: string;
}

export interface CorrectiveActions {
  incidents: string;
  actionTaken: string;
  pendingMaintenance: string;
  acActions: string;
}

export type EscalationResult = "" | "resolved" | "unresolved" | "unsafe";

export interface Escalation {
  equipmentFault: string;
  initialReadings: string;
  actionTaken: string;
  authorization: string;
  postReadings: string;
  result: EscalationResult;
  notified: string;
  ticket: string;
  owner: string;
  targetDate: string;
  supervisorVerification: string;
}

export interface Inspection {
  id: string;
  templateId: string;
  templateRevision: string;
  ownerId: string;
  staffName: string;
  staffEmail: string;
  date: string;
  shift: string;
  inspectionTime: string;
  site: string;
  handedOverTo: string;
  status: InspectionStatus;
  answers: Record<string, ChecklistAnswer>;
  meta: Record<string, string>;
  dailyReadings: Record<string, string>;
  correctiveActions: CorrectiveActions;
  safetyAck: boolean;
  escalations: Escalation[];
  version: number;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string | null;
  verifiedAt?: string | null;
  verifiedByName?: string | null;
  verifiedByEmail?: string | null;
  returnedAt?: string | null;
  returnedByName?: string | null;
  returnComment: string;
}

export interface InspectionSummary {
  id: string;
  date: string;
  shift: string;
  site: string;
  staffName: string;
  staffEmail: string;
  status: InspectionStatus;
  updatedAt: string;
  submittedAt?: string | null;
  notOkCount: number;
  answeredCount: number;
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface TemplateResponse {
  template: Template;
}

export interface InspectionResponse {
  inspection: Inspection;
}

export interface InspectionListResponse {
  inspections: InspectionSummary[];
}

export interface UserResponse {
  user: User;
}

export interface UsersResponse {
  users: User[];
}

export interface StatusCounts {
  total: number;
  draft: number;
  submitted: number;
  verified: number;
  returned: number;
}

export interface UserCounts {
  total: number;
  staff: number;
  verifier: number;
  admin: number;
}

export interface AdminDashboardData {
  records: StatusCounts;
  users: UserCounts;
  recent: InspectionSummary[];
}

export interface DashboardData {
  role: Role;
  mine: StatusCounts;
  myRecent: InspectionSummary[];
  reviewCount: number;
  reviewQueue: InspectionSummary[];
  admin?: AdminDashboardData | null;
}

export interface DashboardResponse {
  dashboard: DashboardData;
}
