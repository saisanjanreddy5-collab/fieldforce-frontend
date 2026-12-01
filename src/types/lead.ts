export interface Lead {
  id: string;
  leadNumber: number | null;
  fullName: string;
  contactName: string | null;
  profession: string | null;
  startDate: string | null;
  qualifiedPerson: string | null;
  financialStatus: string | null;
  status: string;
  prospectStatus: string | null;
  category: string | null;
  ownerId: string | null;
  ownerName: string | null;
  // Security tier of the current owner - lets the UI tell "already with
  // Field Sales" apart from "still with Call Center" without guessing from
  // status alone (sendToField never changes status, only ownerId).
  ownerRole: string | null;
  // True when this user can actually act on the lead (Call/Email/Teams/
  // WhatsApp/Edit) - false when they can only look at it, e.g. a Call
  // Center rep's read-only share on a lead they already handed to Field
  // Sales. Backed by the exact same check the backend enforces
  // (isLeadInOwnerScope) - not re-derived here, since "is this owner in my
  // subtree" can't be computed correctly on the frontend without the whole
  // org chart loaded.
  inOwnerScope: boolean;
  // Sent to Field Sales but nobody covers its pincode or city - waiting for
  // an admin/manager to pick a field person, and why.
  fieldQueueSince?: string | null;
  fieldQueueReason?: string | null;
  // Another active lead with the same mobile number (oldest first), worked
  // out live by the backend. New duplicates are blocked at save time, so this
  // mostly marks older pairs still to be cleaned up (Leads > Duplicates).
  duplicateOfLeadId: string | null;
  duplicateOfFullName?: string;
  duplicateOfLeadNumber?: number;
  salesTeamId: string | null;
  leadScore: number | null;
  phone: string | null;
  altPhone: string | null;
  welcomeMessageSent: boolean;
  email: string | null;
  website: string | null;
  preferredLanguage: string | null;
  pincode: string | null;
  zoneId: string | null;
  stateId: string | null;
  districtId: string | null;
  areaId: string | null;
  // Names behind the location ids above (city = district).
  stateName: string | null;
  cityName: string | null;
  areaName: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  territory: string | null;
  companyName: string | null;
  source: string | null;
  inquiryCategory: string | null;
  inquirySource: string | null;
  captureChannel: string | null;
  utmTags: string | null;
  campaignId: string | null;
  expectedValue: number | null;
  receivedAt: string | null;
  internalNotes: string | null;
  rmRemark: string | null;
  lgRemark: string | null;
  hasStoreLocation: boolean | null;
  storeName: string | null;
  storeAddress: string | null;
  storePincode: string | null;
  storeCity: string | null;
  storeState: string | null;
  carpetArea: number | null;
  frontage: number | null;
  ownership: string | null;
  investmentCapacity: number | null;
  existingBusiness: string | null;
  expectedOpening: string | null;
  gstNumber: string | null;
  panNumber: string | null;
  drugLicenceNumber: string | null;
  fssaiNumber: string | null;
  entityType: string | null;
  aadhaarNumber: string | null;
  nearestCocoStore: string | null;
  signageStatus: string | null;
  securityDeposit: number | null;
  openingStock: number | null;
  marginSlab: string | null;
  creditLimitRequested: number | null;
  creditCategory: string | null;
  paymentTerms: number | null;
  targetGoLive: string | null;
  pushStatus: string;
  onboardingAppId: string | null;
  pushedAt: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  // Call Center qualification tracking - callAttemptCount/lastCallOutcome
  // are a cached snapshot (the real per-attempt history lives on the
  // activities timeline), kept in sync every time a disposition is logged.
  callAttemptCount: number;
  lastCallOutcome: string | null;
  lastCallAt: string | null;
  /** Only present on list responses. */
  hasOverdueActivity?: boolean;
  /** Due date of the earliest not-yet-completed activity on this lead. Only present on list responses. */
  nextActivityDueAt?: string | null;
}

export interface LeadConsent {
  id: string;
  captured: boolean;
  method: string | null;
  purposes: string | null;
  evidenceRef: string | null;
  notes: string | null;
  status: string;
  capturedAt: string | null;
}

export interface LeadListFilters {
  status?: string;
  /** Only leads an opportunity can be created for (owned by Field Sales, not closed-lost). */
  opportunityReady?: boolean;
  ownerId?: string;
  search?: string;
  category?: string;
  source?: string;
  overdueOnly?: boolean;
  highScoreOnly?: boolean;
  unassignedOnly?: boolean;
  fieldQueueOnly?: boolean;
  /** Active leads whose mobile number another active lead also has. */
  duplicatesOnly?: boolean;
  // When the lead actually came into the CRM (created_at) - plain calendar
  // dates (YYYY-MM-DD), inclusive on both ends.
  createdFrom?: string;
  createdTo?: string;
  // Shows archived leads instead of active ones - never both mixed together.
  archived?: boolean;
  page?: number;
  limit?: number;
}

export interface LeadListResult {
  leads: Lead[];
  total: number;
}

export interface CreateLeadPayload {
  fullName: string;
  contactName?: string;
  profession?: string;
  startDate?: string;
  qualifiedPerson?: string;
  financialStatus?: string;
  prospectStatus?: string;
  category?: string;
  ownerId?: string;
  salesTeamId?: string;
  leadScore?: number;
  phone?: string;
  altPhone?: string;
  email?: string;
  website?: string;
  preferredLanguage?: string;
  // The location: "" clears a part. The server fills area / city / state
  // in from the pincode (see LeadLocationInput).
  pincode?: string;
  areaId?: string;
  districtId?: string;
  stateId?: string;
  addressLine1?: string;
  addressLine2?: string;
  territory?: string;
  companyName?: string;
  source?: string;
  inquiryCategory?: string;
  inquirySource?: string;
  captureChannel?: string;
  utmTags?: string;
  expectedValue?: number;
  receivedAt?: string;
  internalNotes?: string;
  rmRemark?: string;
  lgRemark?: string;
  hasStoreLocation?: boolean;
  storeName?: string;
  storeAddress?: string;
  storePincode?: string;
  storeCity?: string;
  storeState?: string;
  carpetArea?: number;
  frontage?: number;
  ownership?: string;
  investmentCapacity?: number;
  existingBusiness?: string;
  expectedOpening?: string;
  gstNumber?: string;
  panNumber?: string;
  drugLicenceNumber?: string;
  fssaiNumber?: string;
  entityType?: string;
  aadhaarNumber?: string;
  nearestCocoStore?: string;
  signageStatus?: string;
  securityDeposit?: number;
  openingStock?: number;
  marginSlab?: string;
  creditLimitRequested?: number;
  creditCategory?: string;
  paymentTerms?: number;
  targetGoLive?: string;
  consent?: {
    captured?: boolean;
    method?: string;
    purposes?: string;
    evidenceRef?: string;
    notes?: string;
  };
}
