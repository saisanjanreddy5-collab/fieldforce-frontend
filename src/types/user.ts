export type UserStatus = "active" | "on_leave" | "onboarding" | "exited";

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "agent" | "call_center";
  designation: string | null;
  managerId: string | null;
  dottedLineManagerId: string | null;
  smartfloAgentNumber: string | null;
  mobile: string | null;
  territory: string | null;
  // A Call Center Executive can be staffed on more than one team at once -
  // 0/1/2 entries.
  salesTeamIds: string[];
  zoneId: string | null;
  stateId: string | null;
  employeeCode: string | null;
  dateOfJoining: string | null;
  status: UserStatus;
  levelId: string | null;
  officeId: string | null;
  divisionChannelId: string | null;
  customerCategoryId: string | null;
  // Field employees only - pincodes typed in by hand, listed only for someone
  // with no saved locations (a whole-state location covers thousands; those
  // aren't sent). pincodeCount = how many they cover in total.
  pincodes: string[];
  pincodeCount: number;
  // The locations they cover - their pincodes are filled from these.
  territories: UserTerritory[];
  isActive: boolean;
  createdAt: string;
}

// One location a person covers: only a state = the whole state; + city =
// the whole city; + area = that one area (post office) and its pincode.
export interface UserTerritory {
  id: string;
  stateId: string;
  stateName: string;
  cityId: string | null;
  cityName: string | null;
  areaId: string | null;
  areaName: string | null;
  pincode: string | null;
}

// What create/update send - ids only.
export interface UserTerritoryInput {
  stateId: string;
  cityId?: string;
  areaId?: string;
}

// GET /users/territories
export interface UserTerritorySummary {
  userId: string;
  userName: string;
  territories: UserTerritory[];
  /** Every pincode only when one person was asked for (?userId=). */
  pincodes: string[];
  pincodeCount: number;
}

export interface CreateUserPayload {
  name: string;
  email: string;
  password: string;
  // Optional now that a Level determines the real security tier server
  // side (see auth-service.ts's registerUser) - only needed as a fallback
  // for an account with no Level (Administrator/Finance-style entries).
  role?: "admin" | "manager" | "agent" | "call_center";
  managerId?: string;
  smartfloAgentNumber?: string;
  mobile?: string;
  territory?: string;
  salesTeamIds?: string[];
  employeeCode?: string;
  status?: UserStatus;
  levelId?: string;
  pincodes?: string[];
  territories?: UserTerritoryInput[];
}

export interface UpdateUserPayload {
  name?: string;
  managerId?: string;
  smartfloAgentNumber?: string;
  mobile?: string;
  territory?: string;
  salesTeamIds?: string[];
  employeeCode?: string;
  status?: UserStatus;
  levelId?: string;
  isActive?: boolean;
  pincodes?: string[];
  territories?: UserTerritoryInput[];
}
