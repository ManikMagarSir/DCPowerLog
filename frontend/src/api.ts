import type {
  DashboardResponse,
  Inspection,
  InspectionListResponse,
  InspectionResponse,
  InspectionSummary,
  Role,
  Template,
  TemplateResponse,
  UserResponse,
  UsersResponse,
  ValidationIssue,
} from "./types";

export class ApiError extends Error {
  status: number;
  code: string;
  details: ValidationIssue[];

  constructor(message: string, status: number, code = "ERROR", details: ValidationIssue[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const init: RequestInit = {
    method: options.method ?? "GET",
    credentials: "include",
    headers: {},
  };
  if (options.body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0, "NETWORK");
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errorBody = (payload as { error?: { message?: string; code?: string; details?: ValidationIssue[] } } | null)
      ?.error;
    throw new ApiError(
      errorBody?.message ?? `Request failed (${response.status}).`,
      response.status,
      errorBody?.code ?? "ERROR",
      errorBody?.details ?? [],
    );
  }

  return payload as T;
}

export interface UpdateInspectionPayload {
  version: number;
  date: string;
  shift: string;
  inspectionTime: string;
  site: string;
  handedOverTo: string;
  answers: Inspection["answers"];
  meta: Inspection["meta"];
  dailyReadings: Inspection["dailyReadings"];
  correctiveActions: Inspection["correctiveActions"];
  safetyAck: boolean;
  escalations: Inspection["escalations"];
}

export const api = {
  me: () => request<UserResponse>("/api/auth/me"),
  login: (username: string, password: string) =>
    request<UserResponse>("/api/auth/login", {
      method: "POST",
      body: { username, password },
    }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  template: () => request<TemplateResponse>("/api/template"),
  dashboard: () => request<DashboardResponse>("/api/dashboard"),
  listInspections: (filters: { status?: string; from?: string; to?: string; q?: string; mine?: boolean } = {}) => {
    const params = new URLSearchParams();
    if (filters.status) params.set("status", filters.status);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.q) params.set("q", filters.q);
    if (filters.mine) params.set("mine", "true");
    const suffix = params.toString() ? `?${params.toString()}` : "";
    return request<InspectionListResponse>(`/api/inspections${suffix}`);
  },
  createInspection: (payload: {
    date: string;
    shift: string;
    inspectionTime: string;
    site: string;
    handedOverTo: string;
  }) => request<InspectionResponse>("/api/inspections", { method: "POST", body: payload }),
  getInspection: (id: string) =>
    request<InspectionResponse>(`/api/inspections/${encodeURIComponent(id)}`),
  updateInspection: (id: string, payload: UpdateInspectionPayload) =>
    request<InspectionResponse>(`/api/inspections/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: payload,
    }),
  submitInspection: (id: string) =>
    request<InspectionResponse>(`/api/inspections/${encodeURIComponent(id)}/submit`, {
      method: "POST",
    }),
  verifyInspection: (id: string) =>
    request<InspectionResponse>(`/api/inspections/${encodeURIComponent(id)}/verify`, {
      method: "POST",
    }),
  returnInspection: (id: string, comment: string) =>
    request<InspectionResponse>(`/api/inspections/${encodeURIComponent(id)}/return`, {
      method: "POST",
      body: { comment },
    }),

  listUsers: () => request<UsersResponse>("/api/users"),
  createUser: (payload: {
    name: string;
    username: string;
    email: string;
    role: Role;
    password: string;
  }) => request<UserResponse>("/api/users", { method: "POST", body: payload }),
  resetUserPassword: (id: string, password: string) =>
    request<UserResponse>(`/api/users/${encodeURIComponent(id)}/password`, {
      method: "PATCH",
      body: { password },
    }),
  updateUserRole: (id: string, role: Role) =>
    request<UserResponse>(`/api/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: { role },
    }),
};

export function errorDetails(error: unknown): ValidationIssue[] {
  return error instanceof ApiError ? error.details : [];
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong. Try again.";
}

export function emptyInspectionExtras(): Pick<
  Inspection,
  "answers" | "meta" | "dailyReadings" | "correctiveActions" | "safetyAck" | "escalations"
> {
  return {
    answers: {},
    meta: {},
    dailyReadings: {},
    correctiveActions: {
      incidents: "",
      actionTaken: "",
      pendingMaintenance: "",
      acActions: "",
    },
    safetyAck: false,
    escalations: [],
  };
}

export function buildUpdatePayload(inspection: Inspection): UpdateInspectionPayload {
  return {
    version: inspection.version,
    date: inspection.date,
    shift: inspection.shift,
    inspectionTime: inspection.inspectionTime,
    site: inspection.site,
    handedOverTo: inspection.handedOverTo,
    answers: inspection.answers,
    meta: inspection.meta,
    dailyReadings: inspection.dailyReadings,
    correctiveActions: inspection.correctiveActions,
    safetyAck: inspection.safetyAck,
    escalations: inspection.escalations,
  };
}

export type { Template, Inspection, InspectionSummary };
