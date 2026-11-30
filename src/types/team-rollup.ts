export interface TeamRollupPerson {
  id: string;
  name: string;
  role: string;
  designation: string | null;
  territory: string | null;
  openDeals: number;
  pipeline: number;
  wonMtd: number;
}

export interface TeamRollupGroup {
  managerId: string;
  managerName: string;
  teamName: string | null;
  region: string | null;
  territories: string[];
  openDeals: number;
  pipeline: number;
  weighted: number;
  wonMtd: number;
  people: TeamRollupPerson[];
}
