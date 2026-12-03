import { apiClient } from "./api-client";
import { fetchAllPages } from "./fetch-all-pages";
import type { ApiSuccess } from "../types/api";
import type { CreateLeadPayload, Lead, LeadConsent, LeadListFilters, LeadListResult } from "../types/lead";
import type { LeadTimelineEntry } from "../types/lead-timeline";
import type { LeadsExportResult } from "../types/lead-export";

export async function listLeads(filters: LeadListFilters): Promise<LeadListResult> {
  const response = await apiClient.get<ApiSuccess<LeadListResult>>("/leads", { params: filters });
  return response.data.data;
}

// Drains every real page for one status filter - a caller passing a fixed
// `limit` (e.g. Call Center's own queue, scoped to one person's work) would
// otherwise silently truncate once that one status bucket grows past it.
// Every lead for a queue/status (small, personal lists - no progress banner).
// The /leads endpoint caps limit at 100 (listLeadsQuerySchema).
export function listAllLeadsForStatus(filters: Omit<LeadListFilters, "page" | "limit">): Promise<Lead[]> {
  return fetchAllPages((page, limit) => listLeads({ ...filters, page, limit }).then((r) => ({ items: r.leads, total: r.total })), 100);
}

// Same filters as listLeads, minus page/limit - returns every matching lead
// (not one page) plus its full history/remarks, for the Leads page's Export
// button to turn into a real multi-sheet workbook.
export async function exportLeads(filters: Omit<LeadListFilters, "page" | "limit">): Promise<LeadsExportResult> {
  const response = await apiClient.get<ApiSuccess<LeadsExportResult>>("/leads/export", { params: filters });
  return response.data.data;
}

export async function listTerritories(): Promise<string[]> {
  const response = await apiClient.get<ApiSuccess<string[]>>("/leads/territories");
  return response.data.data;
}

export async function listLeadSources(): Promise<string[]> {
  const response = await apiClient.get<ApiSuccess<string[]>>("/leads/sources");
  return response.data.data;
}

// "My queue"'s own second section - leads this person used to own and has
// since handed off via Send to Field. Read-only (inOwnerScope: false on
// every one), same as reopening one directly.
export async function listHandedOffLeads(): Promise<Lead[]> {
  const response = await apiClient.get<ApiSuccess<Lead[]>>("/leads/handed-off");
  return response.data.data;
}

export interface LeadQuickFilterCounts {
  all: number;
  myLeads: number;
  unassigned: number;
  overdue: number;
  fofo: number;
  highScore: number;
  duplicates: number;
  // Sent to Field Sales, waiting for an admin/manager to pick a field person.
  fieldQueue: number;
}

export async function getQuickFilterCounts(): Promise<LeadQuickFilterCounts> {
  const response = await apiClient.get<ApiSuccess<LeadQuickFilterCounts>>("/leads/quick-filter-counts");
  return response.data.data;
}

/** An existing active lead a new/edited lead would clash with. */
export interface DuplicateLeadMatch {
  id: string;
  fullName: string;
  leadNumber: number | null;
  status: string;
  ownerName: string | null;
}

export interface DuplicateCheckResult {
  /** Same mobile number - saving is blocked. */
  phone: DuplicateLeadMatch | null;
  /** Same email - only a warning. */
  email: DuplicateLeadMatch | null;
}

export async function checkLeadDuplicates(params: { phone?: string; email?: string; excludeLeadId?: string }): Promise<DuplicateCheckResult> {
  const response = await apiClient.get<ApiSuccess<DuplicateCheckResult>>("/leads/duplicate-check", { params });
  return response.data.data;
}

export async function getLead(id: string): Promise<Lead> {
  const response = await apiClient.get<ApiSuccess<Lead>>(`/leads/${id}`);
  return response.data.data;
}

export async function createLead(payload: CreateLeadPayload): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>("/leads", payload);
  return response.data.data;
}

// Call Center's own "Add lead" action - a contact who called in directly,
// not from a marketing import. Always lands in the caller's own Call Center
// queue (owner/status are decided server-side, never taken from this
// payload - see lead-call-center-service.ts's createOwnQueueLead).
export async function createOwnQueueLead(payload: CreateLeadPayload): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>("/leads/queue", payload);
  return response.data.data;
}

export async function updateLead(id: string, payload: Partial<CreateLeadPayload>): Promise<Lead> {
  const response = await apiClient.patch<ApiSuccess<Lead>>(`/leads/${id}`, payload);
  return response.data.data;
}

// Only the location - the box Mark Qualified / Send to Field Sales open.
// Allowed for anyone who may qualify or send the lead (a call center person
// without full "edit lead" rights included).
export async function updateLeadLocation(
  id: string,
  payload: Pick<Partial<CreateLeadPayload>, "pincode" | "stateId" | "districtId" | "areaId">
): Promise<Lead> {
  const response = await apiClient.patch<ApiSuccess<Lead>>(`/leads/${id}/location`, payload);
  return response.data.data;
}

export interface BulkImportResult {
  created: number;
  skipped: { row: number; reason: string }[];
  errors: { row: number; message: string }[];
}

export async function bulkImportLeads(rows: Record<string, unknown>[]): Promise<BulkImportResult> {
  const response = await apiClient.post<ApiSuccess<BulkImportResult>>("/leads/bulk-import", { rows });
  return response.data.data;
}

export async function getLeadConsent(id: string): Promise<LeadConsent | null> {
  const response = await apiClient.get<ApiSuccess<LeadConsent | null>>(`/leads/${id}/consent`);
  return response.data.data;
}

// The business's own real call-disposition values (see
// call-qualification-validator.ts on the backend) - not invented here.
export const CALL_DISPOSITIONS = [
  "Ringing",
  "Not Reachable",
  "Switched Off",
  "Language",
  "Call Back",
  "Call Done And Interested",
  "Call Done And Not Interested",
] as const;
export type CallDisposition = (typeof CALL_DISPOSITIONS)[number];

export interface SwapCandidate {
  id: string;
  name: string;
  email: string;
}

export async function logCallDisposition(
  id: string,
  payload: { disposition: CallDisposition; notes?: string; callbackAt?: string }
): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>(`/leads/${id}/call-dispositions`, payload);
  return response.data.data;
}

export async function startFlc(id: string): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>(`/leads/${id}/start-flc`);
  return response.data.data;
}

export async function claimLead(id: string): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>(`/leads/${id}/claim`);
  return response.data.data;
}

export async function qualifyLead(id: string): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>(`/leads/${id}/qualify`);
  return response.data.data;
}

export async function escalateToSlc(id: string): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>(`/leads/${id}/escalate-to-slc`);
  return response.data.data;
}

export async function getSwapCandidates(id: string): Promise<SwapCandidate[]> {
  const response = await apiClient.get<ApiSuccess<SwapCandidate[]>>(`/leads/${id}/swap-candidates`);
  return response.data.data;
}

// ownerId is only needed when more than one field employee covers the
// lead's pincode - omit it to let the backend auto-resolve the one obvious
// match (or report why it can't).
// One field person, ranked for a lead: how close their territory is
// (pincode > city > state > other), why, how busy they are.
export interface FieldCandidate {
  id: string;
  name: string;
  email: string;
  designation: string | null;
  match: "pincode" | "city" | "state" | "other";
  reason: string;
  openLeads: number;
  onLeave: boolean;
  recommended: boolean;
  // Where they work, in words ("Bengaluru Urban, Hoodi B.O +2 more"); null = no territory set.
  territory: string | null;
}

export interface FieldRecommendations {
  location: { pincode: string | null; areaName: string | null; cityName: string | null; stateName: string | null; summary: string };
  candidates: FieldCandidate[];
  exactMatches: number;
}

// Everyone who could take this lead in Field Sales, best first. "reassign"
// leaves out the current owner.
export async function getFieldRecommendations(id: string, mode: "send" | "reassign"): Promise<FieldRecommendations> {
  const response = await apiClient.get<ApiSuccess<FieldRecommendations>>(`/leads/${id}/field-recommendations`, { params: { mode } });
  return response.data.data;
}

// What Send to Field Sales did: assigned automatically to the closest
// available field person (with the reason), or - nobody covers the lead's
// pincode or city - left it waiting for an admin/manager.
export type FieldAssignmentOutcome =
  | { status: "assigned"; ownerId: string; ownerName: string; reason: string }
  | { status: "waiting"; reason: string };

// Without ownerId the field person is picked automatically. Only an
// admin/manager may pass one (placing a lead that is waiting).
export async function sendToField(id: string, ownerId?: string): Promise<{ lead: Lead; assignment: FieldAssignmentOutcome }> {
  const response = await apiClient.post<ApiSuccess<{ lead: Lead; assignment: FieldAssignmentOutcome }>>(
    `/leads/${id}/send-to-field`,
    ownerId ? { ownerId } : {}
  );
  return response.data.data;
}

export async function reassignLead(id: string, ownerId: string): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>(`/leads/${id}/reassign`, { ownerId });
  return response.data.data;
}

export async function getLeadTimeline(id: string): Promise<LeadTimelineEntry[]> {
  const response = await apiClient.get<ApiSuccess<LeadTimelineEntry[]>>(`/leads/${id}/timeline`);
  return response.data.data;
}

export async function archiveLead(id: string): Promise<void> {
  await apiClient.delete(`/leads/${id}`);
}

export async function restoreLead(id: string): Promise<void> {
  await apiClient.patch(`/leads/${id}/restore`);
}

// keptLeadId stays; duplicateLeadId's calls, quotes, documents, history etc.
// move onto it and it is archived. Returns the kept lead.
export async function mergeLeads(keptLeadId: string, duplicateLeadId: string): Promise<Lead> {
  const response = await apiClient.post<ApiSuccess<Lead>>(`/leads/${keptLeadId}/merge`, { duplicateLeadId });
  return response.data.data;
}
