import type { ExportColumn } from "./export-xlsx";
import type { ExportLeadRow } from "../types/lead-export";

export interface ImportMappableField {
  key: string;
  label: string;
  required?: boolean;
}

// A realistic core subset of createLeadSchema's ~50 fields, not every one -
// the ones an actual bulk lead-capture spreadsheet would plausibly carry.
// Anything else stays settable the normal way (editing the lead after
// import) rather than bloating this screen.
export const IMPORT_MAPPABLE_FIELDS: ImportMappableField[] = [
  { key: "fullName", label: "Full name", required: true },
  { key: "contactName", label: "Contact name" },
  { key: "phone", label: "Phone" },
  { key: "altPhone", label: "Alternate phone" },
  { key: "email", label: "Email" },
  { key: "companyName", label: "Company name" },
  { key: "category", label: "Category" },
  // Required so the Call Center -> Field Sales pincode-matching engine
  // (lead-call-center-service.ts) has something to match against - without
  // it, a marketing lead can reach Qualified but can never actually be sent
  // to a field employee.
  { key: "pincode", label: "Pincode", required: true },
  { key: "territory", label: "Territory" },
  { key: "source", label: "Source" },
  { key: "expectedValue", label: "Expected value" },
  { key: "website", label: "Website" },
  { key: "internalNotes", label: "Internal notes" },
  // Purely a starting owner, never an access gate - every Call Center
  // Executive can see and work this lead regardless of who it's assigned to.
  // Left blank (or an email that doesn't match an active Call Center
  // Executive), it falls back to the normal round-robin assignment.
  { key: "assignedToEmail", label: "Call Center Executive (email)" },
];

// The import template and the Leads Export share these columns - same names,
// same order, from this one list - so an exported file can be edited and
// imported straight back, and the two can never drift apart again.
export const LEAD_TEMPLATE_COLUMNS: ExportColumn[] = IMPORT_MAPPABLE_FIELDS.map((f) => ({
  header: f.label,
  key: f.key,
  width: f.key === "internalNotes" ? 30 : f.key === "assignedToEmail" ? 30 : undefined,
}));

// Export only: read-only details after the template columns. Import never
// reads them (no field matches these headers), so they don't get in the way
// of re-importing an exported file.
export const LEAD_EXPORT_EXTRA_COLUMNS: ExportColumn[] = [
  { header: "Lead #", key: "leadNumber" },
  { header: "Stage", key: "status" },
  { header: "FLC Handled By", key: "flcHandledBy", width: 22 },
  { header: "SLC Handled By", key: "slcHandledBy", width: 22 },
  { header: "Field Sales Executive", key: "fieldSalesExecutive", width: 24 },
  { header: "Current Owner", key: "ownerName", width: 22 },
  { header: "Current Owner Role", key: "ownerRole" },
  { header: "Created", key: "createdAt", width: 20 },
  { header: "Last updated", key: "updatedAt", width: 20 },
  { header: "RM Remark", key: "rmRemark", width: 30 },
  { header: "LG Remark", key: "lgRemark", width: 30 },
];

// One exported lead as a sheet row (the template's keys + the extra ones).
export function leadExportSheetRow(l: ExportLeadRow): Record<string, unknown> {
  return { ...l, assignedToEmail: l.callCenterExecutiveEmail ?? "" };
}

// Same clean-up the server does on import: "560 048" -> "560048",
// "560048.0" (Excel number cell) -> "560048".
export function cleanImportedPincode(value: string): string {
  return value.replace(/\s+/g, "").replace(/^(\d{6})\.0+$/, "$1");
}

// Exact-match only (on a normalized header), not fuzzy substring matching -
// a wrong auto-guess that silently imports phone numbers into the email
// column is worse than leaving a field unmapped for the person to pick by
// hand.
const FIELD_ALIASES: Record<string, string[]> = {
  fullName: ["fullname", "name", "leadname", "customername"],
  contactName: ["contactname", "contactperson", "contact"],
  phone: ["phone", "mobile", "phonenumber", "mobilenumber", "contactnumber"],
  altPhone: ["altphone", "alternatephone", "secondaryphone", "altmobile", "alternatemobile"],
  email: ["email", "emailaddress", "mail"],
  companyName: ["companyname", "company", "business", "businessname", "firm", "firmname"],
  category: ["category", "leadcategory", "type"],
  pincode: ["pincode", "pin", "zip", "zipcode", "postalcode"],
  territory: ["territory", "area", "region"],
  source: ["source", "leadsource"],
  expectedValue: ["expectedvalue", "value", "dealvalue", "amount"],
  website: ["website", "url"],
  internalNotes: ["notes", "internalnotes", "remarks", "comment", "comments"],
  assignedToEmail: ["callcenterexecutive", "assignedto", "assignee", "owner", "owneremail"],
};

function normalize(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export type ColumnMapping = Record<string, string>; // field key -> uploaded header name

export function guessColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const normalizedHeaders = headers.map((h) => ({ original: h, normalized: normalize(h) }));

  for (const field of IMPORT_MAPPABLE_FIELDS) {
    // A field's own label counts as one of its aliases - without this, our
    // own downloadable template (handleDownloadTemplate in
    // ImportLeadsModal.tsx, which writes f.label as the column header)
    // wouldn't round-trip for any field whose label isn't already a literal
    // alias in the list above.
    const aliases = [...(FIELD_ALIASES[field.key] ?? []), normalize(field.label)];
    const match = normalizedHeaders.find((h) => aliases.includes(h.normalized));
    if (match) mapping[field.key] = match.original;
  }
  return mapping;
}

const STORAGE_KEY = "fieldforce.leadImport.columnMapping";

export function loadSavedMapping(): ColumnMapping {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ColumnMapping) : {};
  } catch {
    return {};
  }
}

export function saveMapping(mapping: ColumnMapping): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mapping));
  } catch {
    // Best-effort - a blocked/full localStorage just means next time starts
    // from a fresh auto-guess instead of the remembered mapping.
  }
}

// Builds the initial mapping for a freshly uploaded file: prefer the
// remembered mapping from last time (only for fields whose saved header
// name still exists in this file), fall back to auto-guessing the rest.
export function resolveInitialMapping(headers: string[]): ColumnMapping {
  const saved = loadSavedMapping();
  const guessed = guessColumnMapping(headers);
  const resolved: ColumnMapping = {};
  for (const field of IMPORT_MAPPABLE_FIELDS) {
    const savedHeader = saved[field.key];
    if (savedHeader && headers.includes(savedHeader)) {
      resolved[field.key] = savedHeader;
    } else if (guessed[field.key]) {
      resolved[field.key] = guessed[field.key];
    }
  }
  return resolved;
}
