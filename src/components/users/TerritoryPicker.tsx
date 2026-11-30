import { useEffect, useMemo, useState } from "react";
import { Button, Divider, Empty, Select, Spin, Tag, Typography } from "antd";
import type { SelectProps } from "antd";
import { DownOutlined, EnvironmentOutlined, SearchOutlined } from "@ant-design/icons";
import * as geographyApi from "../../api/geography-api";
import * as userApi from "../../api/user-api";
import type { Area, City, State } from "../../api/geography-api";
import {
  EMPTY_SELECTION,
  coverageGroups,
  territoriesFromSelection,
  type PickedArea,
  type PickedCity,
  type TerritorySelection,
} from "../../utils/territory-selection";
import { useDebouncedValue } from "../../hooks/use-debounced-value";
import { AreaSearchModal } from "./AreaSearchModal";

const { Text } = Typography;

const AREA_SUGGESTIONS = 50;

const toPickedArea = (a: Area): PickedArea => ({
  id: a.id,
  name: a.name,
  pincode: a.pincode,
  cityId: a.cityId,
  cityName: a.cityName,
  stateId: a.stateId,
  stateName: a.stateName,
});

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

type TagProps = Parameters<NonNullable<SelectProps["tagRender"]>>[0];

// A chip: main text, plus a muted hint after it (a city's state, an area's
// pincode), like Odoo's "PUNE [MAHARASHTRA]".
function renderChip({ closable, onClose }: TagProps, label: string, hint?: string | null, title?: string) {
  return (
    <Tag
      closable={closable}
      onClose={onClose}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="territory-chip"
      title={title}
    >
      {label}
      {hint && <span className="territory-chip__hint"> · {hint}</span>}
    </Tag>
  );
}

// One full-width row: label (with a count and a hint) on the left, the box
// on the right - the same shape as Odoo's Allowed States / Cities / Areas.
function Row({
  label,
  count,
  help,
  action,
  required,
  children,
}: {
  label: string;
  count: number;
  help: string;
  required?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="tp-row">
      <div className="tp-row__label">
        <div className="tp-row__title">
          {label}
          {required && <span className="rec-required" aria-label="required">*</span>}
          {count > 0 && <span className="tp-row__count">{count.toLocaleString()}</span>}
        </div>
        <Text type="secondary" className="tp-row__help">
          {help}
        </Text>
        {action}
      </div>
      <div className="tp-row__field">{children}</div>
    </div>
  );
}

// Odoo-style Allowed States / Cities / Areas, with a coverage summary on top.
// Most specific wins (see territory-selection.ts): a state with no cities
// picked is the whole state, a city with no areas picked is the whole city.
// Removing a state or city also removes what was picked under it. Works as
// a Form.Item control (value / onChange).
export function TerritoryPicker({
  value = EMPTY_SELECTION,
  onChange,
  required,
}: {
  value?: TerritorySelection;
  onChange?: (next: TerritorySelection) => void;
  // Marks States as required (a new field person needs at least one).
  required?: boolean;
}) {
  const [states, setStates] = useState<State[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);
  const [areaSearch, setAreaSearch] = useState("");
  const debouncedAreaSearch = useDebouncedValue(areaSearch, 250);
  const [areaOptions, setAreaOptions] = useState<Area[]>([]);
  const [areaTotal, setAreaTotal] = useState(0);
  const [loadingAreas, setLoadingAreas] = useState(false);
  const [areasOpen, setAreasOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [pincodeCount, setPincodeCount] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);

  const stateIds = value.states.map((s) => s.id);
  const cityIds = value.cities.map((c) => c.id);
  const stateKey = stateIds.join(",");
  const cityKey = cityIds.join(",");

  useEffect(() => {
    geographyApi.listStates().then(setStates).catch(() => undefined);
  }, []);

  // Cities of every picked state, for the Cities box.
  useEffect(() => {
    const ids = stateKey ? stateKey.split(",") : [];
    if (ids.length === 0) {
      setCities([]);
      return;
    }
    let live = true;
    setLoadingCities(true);
    geographyApi
      .listCities(ids)
      .then((r) => live && setCities(r))
      .catch(() => undefined)
      .finally(() => live && setLoadingCities(false));
    return () => {
      live = false;
    };
  }, [stateKey]);

  // Area suggestions: the first matches in the picked cities while the box
  // is open; "Search more" opens the full table.
  useEffect(() => {
    const ids = cityKey ? cityKey.split(",") : [];
    if (!areasOpen || ids.length === 0) return;
    const controller = new AbortController();
    setLoadingAreas(true);
    geographyApi
      .searchAreas({ cityIds: ids, search: debouncedAreaSearch, limit: AREA_SUGGESTIONS, signal: controller.signal })
      .then((r) => {
        setAreaOptions(r.areas);
        setAreaTotal(r.total);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoadingAreas(false);
      });
    return () => controller.abort();
  }, [areasOpen, cityKey, debouncedAreaSearch]);

  // Live "N pincodes" for what's picked right now.
  const territories = useMemo(() => territoriesFromSelection(value), [value]);
  const debouncedTerritoriesKey = useDebouncedValue(JSON.stringify(territories), 400);
  useEffect(() => {
    const list = JSON.parse(debouncedTerritoriesKey) as ReturnType<typeof territoriesFromSelection>;
    if (list.length === 0) {
      setPincodeCount(0);
      return;
    }
    const controller = new AbortController();
    setCounting(true);
    userApi
      .previewTerritories(list, controller.signal)
      .then(setPincodeCount)
      .catch(() => !controller.signal.aborted && setPincodeCount(null))
      .finally(() => !controller.signal.aborted && setCounting(false));
    return () => controller.abort();
  }, [debouncedTerritoriesKey]);

  const emit = (next: TerritorySelection) => onChange?.(next);

  const setStateIds = (ids: string[]) => {
    const keep = new Set(ids);
    const known = new Map([...states.map((s) => [s.id, { id: s.id, name: s.name }] as const), ...value.states.map((s) => [s.id, s] as const)]);
    emit({
      states: ids.map((id) => known.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s)),
      cities: value.cities.filter((c) => keep.has(c.stateId)),
      areas: value.areas.filter((a) => keep.has(a.stateId)),
    });
  };

  const setCityIds = (ids: string[]) => {
    const keep = new Set(ids);
    const known = new Map<string, PickedCity>([
      ...cities.map((c) => [c.id, { id: c.id, name: c.name, stateId: c.stateId, stateName: c.stateName }] as const),
      ...value.cities.map((c) => [c.id, c] as const),
    ]);
    emit({
      ...value,
      cities: ids.map((id) => known.get(id)).filter((c): c is PickedCity => Boolean(c)),
      areas: value.areas.filter((a) => keep.has(a.cityId)),
    });
  };

  const setAreaIds = (ids: string[]) => {
    const known = new Map<string, PickedArea>([
      ...areaOptions.map((a) => [a.id, toPickedArea(a)] as const),
      ...value.areas.map((a) => [a.id, a] as const),
    ]);
    emit({ ...value, areas: ids.map((id) => known.get(id)).filter((a): a is PickedArea => Boolean(a)) });
  };

  const cityById = new Map(value.cities.map((c) => [c.id, c]));
  const areaById = new Map(value.areas.map((a) => [a.id, a]));
  const multiState = value.states.length > 1;

  // Cities grouped under their state, in the order the states were picked.
  const cityOptions = value.states.map((s) => ({
    label: s.name,
    title: s.name,
    options: cities.filter((c) => c.stateId === s.id).map((c) => ({ value: c.id, label: c.name })),
  }));

  // Area options grouped under their city (picked ones always included, so
  // their chips keep their names even when a search hides them).
  const areaGroups = useMemo(() => {
    const byCity = new Map<string, { cityName: string; items: { id: string; name: string; pincode: string | null }[] }>();
    const add = (a: { id: string; name: string; pincode: string | null; cityId: string; cityName: string }) => {
      const group = byCity.get(a.cityId) ?? { cityName: a.cityName, items: [] };
      if (!group.items.some((i) => i.id === a.id)) group.items.push({ id: a.id, name: a.name, pincode: a.pincode });
      byCity.set(a.cityId, group);
    };
    value.areas.forEach(add);
    areaOptions.forEach(add);
    return [...byCity.values()]
      .sort((x, y) => x.cityName.localeCompare(y.cityName))
      .map((g) => ({
        label: g.cityName,
        title: g.cityName,
        options: g.items
          .sort((x, y) => x.name.localeCompare(y.name))
          .map((i) => ({ value: i.id, label: i.name, pincode: i.pincode })),
      }));
  }, [value.areas, areaOptions]);

  const groups = coverageGroups(value);
  const nothingPicked = value.states.length === 0;

  return (
    <div className="tp">
      {/* Coverage summary - stays put at the top of the tab. */}
      <div className="tp-summary" aria-live="polite">
        <span className="tp-summary__icon">
          <EnvironmentOutlined />
        </span>
        <div className="tp-summary__main">
          <div className="tp-summary__count">
            {pincodeCount === null ? "–" : pincodeCount.toLocaleString()}
            <span>pincode{pincodeCount === 1 ? "" : "s"} covered</span>
            {counting && <Spin size="small" />}
          </div>
          <Text type="secondary" className="tp-summary__stats">
            {nothingPicked
              ? "Nothing picked yet - new leads in these pincodes will be offered to this person."
              : [
                  plural(value.states.length, "state", "states"),
                  value.cities.length > 0 ? plural(value.cities.length, "city", "cities") : "all cities",
                  value.areas.length > 0 ? plural(value.areas.length, "area", "areas") : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </Text>
        </div>
        {!nothingPicked && (
          <Button
            type="text"
            size="small"
            className="tp-summary__toggle"
            onClick={() => setBreakdownOpen((v) => !v)}
            aria-expanded={breakdownOpen}
            icon={<DownOutlined rotate={breakdownOpen ? 180 : 0} />}
            iconPlacement="end"
          >
            {breakdownOpen ? "Hide breakdown" : "Show breakdown"}
          </Button>
        )}
      </div>

      {breakdownOpen && !nothingPicked && (
        <div className="tp-breakdown">
          {groups.map((g) => (
            <div key={g.state.id} className="tp-breakdown__state">
              <div className="tp-breakdown__state-name">
                {g.state.name}
                {g.cities.length === 0 && <span className="coverage-pill">Whole state</span>}
              </div>
              {g.cities.length > 0 && (
                <div className="tp-breakdown__cities">
                  {g.cities.map(({ city, areas }) => (
                    <div key={city.id} className="tp-breakdown__city">
                      <div className="tp-breakdown__city-name">
                        {city.name}
                        {areas.length === 0 ? (
                          <span className="coverage-pill">Whole city</span>
                        ) : (
                          <span className="tp-breakdown__count">{plural(areas.length, "area", "areas")}</span>
                        )}
                      </div>
                      {areas.length > 0 && (
                        <div className="tp-breakdown__areas">
                          {areas.map((a) => (
                            <span key={a.id}>
                              {a.name} <span className="tp-breakdown__pin">{a.pincode}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Row label="States" count={value.states.length} help="Every state this person works in." required={required}>
        <Select
          mode="multiple"
          className="tp-select"
          style={{ width: "100%" }}
          placeholder="Search and pick states"
          value={stateIds}
          onChange={setStateIds}
          showSearch={{ optionFilterProp: "label" }}
          options={states.map((s) => ({ value: s.id, label: s.name }))}
          tagRender={(props) => renderChip(props, String(props.label))}
          notFoundContent={states.length === 0 ? <Spin size="small" /> : undefined}
        />
      </Row>

      <Row label="Cities" count={value.cities.length} help="Leave empty to cover whole states.">
        <Select
          mode="multiple"
          className="tp-select"
          style={{ width: "100%" }}
          disabled={value.states.length === 0}
          loading={loadingCities}
          placeholder={value.states.length === 0 ? "Pick a state first" : "All cities - or search and pick specific ones"}
          value={cityIds}
          onChange={setCityIds}
          showSearch={{ optionFilterProp: "label" }}
          options={cityOptions}
          tagRender={(props) => {
            const c = cityById.get(String(props.value));
            return renderChip(props, c?.name ?? String(props.label), multiState ? c?.stateName : null);
          }}
        />
      </Row>

      <Row
        label="Areas"
        count={value.areas.length}
        help="Leave empty to cover whole cities."
        action={
          <Button
            type="link"
            size="small"
            icon={<SearchOutlined />}
            disabled={value.cities.length === 0}
            onClick={() => setModalOpen(true)}
            className="tp-row__action"
          >
            Search more…
          </Button>
        }
      >
        <Select
          mode="multiple"
          className="tp-select"
          style={{ width: "100%" }}
          disabled={value.cities.length === 0}
          placeholder={value.cities.length === 0 ? "Pick a city first" : "All areas - or search by area name or pincode"}
          value={value.areas.map((a) => a.id)}
          onChange={setAreaIds}
          // Picking an area clears what was typed, ready for the next search.
          onSelect={() => setAreaSearch("")}
          onOpenChange={(open) => {
            setAreasOpen(open);
            if (!open) setAreaSearch("");
          }}
          showSearch={{ filterOption: false, onSearch: setAreaSearch, searchValue: areaSearch, autoClearSearchValue: false }}
          loading={loadingAreas}
          options={areaGroups}
          popupMatchSelectWidth={false}
          classNames={{ popup: { root: "tp-area-popup" } }}
          optionRender={(option) => (
            <div className="tp-area-option">
              <span className="tp-area-option__name">{option.data.label}</span>
              <span className="tp-area-option__pin">{(option.data as { pincode?: string | null }).pincode ?? "—"}</span>
            </div>
          )}
          tagRender={(props) => {
            const a = areaById.get(String(props.value));
            return renderChip(props, a?.name ?? String(props.label), a?.pincode, a ? `${a.name} · ${a.cityName} · ${a.pincode ?? ""}` : undefined);
          }}
          notFoundContent={loadingAreas ? <Spin size="small" /> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No matching area" />}
          popupRender={(menu) => (
            <>
              {menu}
              <Divider style={{ margin: "4px 0" }} />
              <div className="tp-area-popup__footer">
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {areaTotal > areaOptions.length
                    ? `Showing ${areaOptions.length} of ${areaTotal.toLocaleString()} - type to narrow down`
                    : `${areaTotal.toLocaleString()} found`}
                </Text>
                <Button
                  type="link"
                  size="small"
                  icon={<SearchOutlined />}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setAreasOpen(false);
                    setModalOpen(true);
                  }}
                >
                  Search more…
                </Button>
              </div>
            </>
          )}
        />
      </Row>

      <AreaSearchModal
        open={modalOpen}
        cities={value.cities}
        selected={value.areas}
        onClose={() => setModalOpen(false)}
        onApply={(areas) => {
          emit({ ...value, areas });
          setModalOpen(false);
        }}
      />
    </div>
  );
}
