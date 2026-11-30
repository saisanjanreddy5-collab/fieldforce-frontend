import { apiClient } from "./api-client";
import { fetchAllPages } from "./fetch-all-pages";
import type { ApiSuccess } from "../types/api";
import type { CreateUserPayload, TeamMember, UpdateUserPayload, UserTerritoryInput, UserTerritorySummary } from "../types/user";

// Every caller wants the complete roster (owner pickers, assignment rules,
// People list, report filters) - never a partial page.
export function listUsers(): Promise<TeamMember[]> {
  return fetchAllPages(async (page, limit) => {
    const response = await apiClient.get<ApiSuccess<{ users: TeamMember[]; total: number }>>("/users", { params: { page, limit } });
    return { items: response.data.data.users, total: response.data.data.total };
  }, 200);
}

export async function createUser(payload: CreateUserPayload): Promise<TeamMember> {
  const response = await apiClient.post<ApiSuccess<TeamMember>>("/auth/register", payload);
  return response.data.data;
}

export async function getNextEmployeeCode(): Promise<string> {
  const response = await apiClient.get<ApiSuccess<{ employeeCode: string }>>("/users/next-employee-code");
  return response.data.data.employeeCode;
}

export async function listTerritories(userId?: string): Promise<UserTerritorySummary[]> {
  const response = await apiClient.get<ApiSuccess<UserTerritorySummary[]>>("/users/territories", { params: { userId } });
  return response.data.data;
}

export interface AccountAvailability {
  email: { taken: boolean; takenBy?: string };
  mobile: { taken: boolean; takenBy?: string };
}

// Whether an email / mobile is already on another account (excludeUserId =
// the person being edited).
export async function checkAvailability(params: { email?: string; mobile?: string; excludeUserId?: string }): Promise<AccountAvailability> {
  const response = await apiClient.get<ApiSuccess<AccountAvailability>>("/users/availability", { params });
  return response.data.data;
}

// How many pincodes these locations cover - before saving them.
export async function previewTerritories(territories: UserTerritoryInput[], signal?: AbortSignal): Promise<number> {
  const response = await apiClient.post<ApiSuccess<{ pincodeCount: number }>>("/users/territories/preview", { territories }, { signal });
  return response.data.data.pincodeCount;
}

export async function updateUser(id: string, payload: UpdateUserPayload): Promise<TeamMember> {
  const response = await apiClient.patch<ApiSuccess<TeamMember>>(`/users/${id}`, payload);
  return response.data.data;
}

// Admin-only - sets someone else's password directly (no current-password
// proof, since the admin's own session is the proof here) and logs them out
// everywhere. See user-routes.ts's own comment on why this is a separate
// permission from the general users.update above.
export async function resetPassword(id: string, newPassword: string): Promise<void> {
  await apiClient.post(`/users/${id}/reset-password`, { newPassword });
}

export interface UpdateOwnProfilePayload {
  smartfloAgentNumber: string;
}

export async function updateOwnProfile(payload: UpdateOwnProfilePayload): Promise<void> {
  await apiClient.patch<ApiSuccess<TeamMember>>("/users/me", payload);
}
