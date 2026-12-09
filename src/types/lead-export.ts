export interface ExportLeadRow {
  id: string;
  leadNumber: number;
  fullName: string;
  contactName: string | null;
  phone: string | null;
  altPhone: string | null;
  email: string | null;
  pincode: string | null;
  website: string | null;
  // Only when the lead is with a Call Center Executive.
  callCenterExecutiveEmail: string | null;
  companyName: string | null;
  category: string | null;
  status: string;
  source: string | null;
  territory: string | null;
  expectedValue: number | null;
  ownerId: string | null;
  ownerName: string | null;
  ownerRole: string | null;
  ownerTeamName: string | null;
  createdAt: string;
  updatedAt: string;
  flcHandledBy: string;
  slcHandledBy: string;
  fieldSalesExecutive: string;
  internalNotes: string | null;
  rmRemark: string | null;
  lgRemark: string | null;
}

export interface ExportHistoryRow {
  leadNumber: number;
  leadName: string;
  date: string;
  kind: "Activity" | "Remark" | "History";
  detail: string;
  actor: string;
}

export interface LeadsExportResult {
  leads: ExportLeadRow[];
  history: ExportHistoryRow[];
}
