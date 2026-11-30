import { apiClient } from "./api-client";
import type { ApiSuccess } from "../types/api";

export interface State {
  id: string;
  name: string;
  zoneId: string | null;
  gstCode: string | null;
}

export async function listStates(): Promise<State[]> {
  const response = await apiClient.get<ApiSuccess<{ states: State[]; total: number }>>("/geography/states", {
    params: { limit: 200 },
  });
  return response.data.data.states;
}

// "City" = an India Post district.
export interface City {
  id: string;
  name: string;
  stateId: string;
  stateName: string;
}

// One post office: its name and pincode, under a city and state.
export interface Area {
  id: string;
  name: string;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  cityId: string;
  cityName: string;
  stateId: string;
  stateName: string;
}

// Every city of the given states, sorted by state then name.
export async function listCities(stateIds: string[]): Promise<City[]> {
  if (stateIds.length === 0) return [];
  const response = await apiClient.get<ApiSuccess<{ cities: City[] }>>("/geography/cities", {
    params: { stateIds: stateIds.join(",") },
  });
  return response.data.data.cities;
}

// Every area (post office) with this pincode, each with its city and state.
// Empty = not a pincode in the India Post data.
export async function areasForPincode(pincode: string, signal?: AbortSignal): Promise<Area[]> {
  const response = await apiClient.get<ApiSuccess<{ areas: Area[]; total: number }>>("/geography/areas", { params: { pincode }, signal });
  return response.data.data.areas;
}

// One page of areas in the given cities, optionally matching a name or
// pincode, plus how many match in total.
export async function searchAreas(params: {
  cityIds: string[];
  search?: string;
  page?: number;
  limit: number;
  signal?: AbortSignal;
}): Promise<{ areas: Area[]; total: number }> {
  if (params.cityIds.length === 0) return { areas: [], total: 0 };
  const response = await apiClient.get<ApiSuccess<{ areas: Area[]; total: number }>>("/geography/areas", {
    params: {
      cityIds: params.cityIds.join(","),
      search: params.search?.trim() || undefined,
      page: params.page ?? 1,
      limit: params.limit,
    },
    signal: params.signal,
  });
  return response.data.data;
}
