import type { UserTerritory, UserTerritoryInput } from "../types/user";

// What the Territory picker edits: the states, cities and areas picked in
// its three boxes. Most specific wins when saved -
//   a state with none of its cities picked  -> the whole state
//   a city with none of its areas picked    -> the whole city
//   picked areas                            -> just those areas
export interface PickedState {
  id: string;
  name: string;
}
export interface PickedCity {
  id: string;
  name: string;
  stateId: string;
  stateName: string;
}
export interface PickedArea {
  id: string;
  name: string;
  pincode: string | null;
  cityId: string;
  cityName: string;
  stateId: string;
  stateName: string;
}
export interface TerritorySelection {
  states: PickedState[];
  cities: PickedCity[];
  areas: PickedArea[];
}

export const EMPTY_SELECTION: TerritorySelection = { states: [], cities: [], areas: [] };

const uniqueBy = <T extends { id: string }>(items: T[]) => [...new Map(items.map((i) => [i.id, i])).values()];

// Saved locations (from the API, with names) -> the three boxes.
export function selectionFromTerritories(territories: UserTerritory[]): TerritorySelection {
  return {
    states: uniqueBy(territories.map((t) => ({ id: t.stateId, name: t.stateName }))),
    cities: uniqueBy(
      territories
        .filter((t) => t.cityId && t.cityName)
        .map((t) => ({ id: t.cityId!, name: t.cityName!, stateId: t.stateId, stateName: t.stateName }))
    ),
    areas: uniqueBy(
      territories
        .filter((t) => t.areaId && t.areaName && t.cityId && t.cityName)
        .map((t) => ({
          id: t.areaId!,
          name: t.areaName!,
          pincode: t.pincode,
          cityId: t.cityId!,
          cityName: t.cityName!,
          stateId: t.stateId,
          stateName: t.stateName,
        }))
    ),
  };
}

// The three boxes -> what the API saves (most specific wins).
export function territoriesFromSelection(selection: TerritorySelection): UserTerritoryInput[] {
  const citiesWithAreas = new Set(selection.areas.map((a) => a.cityId));
  const statesWithCities = new Set(selection.cities.map((c) => c.stateId));
  return [
    ...selection.states.filter((s) => !statesWithCities.has(s.id)).map((s) => ({ stateId: s.id })),
    ...selection.cities.filter((c) => !citiesWithAreas.has(c.id)).map((c) => ({ stateId: c.stateId, cityId: c.id })),
    ...selection.areas.map((a) => ({ stateId: a.stateId, cityId: a.cityId, areaId: a.id })),
  ];
}

// Same data, grouped for the coverage summary: per state, either "whole
// state" or its cities, each either "whole city" or its areas.
export interface CoverageGroup {
  state: PickedState;
  cities: { city: PickedCity; areas: PickedArea[] }[];
}
export function coverageGroups(selection: TerritorySelection): CoverageGroup[] {
  return selection.states.map((state) => ({
    state,
    cities: selection.cities
      .filter((c) => c.stateId === state.id)
      .map((city) => ({ city, areas: selection.areas.filter((a) => a.cityId === city.id) })),
  }));
}
