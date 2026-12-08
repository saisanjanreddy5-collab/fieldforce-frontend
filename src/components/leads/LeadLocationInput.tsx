import { useEffect, useMemo, useState } from "react";
import { Input, Select, Spin, Typography } from "antd";
import { CheckCircleFilled, CloseCircleFilled, EnvironmentOutlined } from "@ant-design/icons";
import * as geographyApi from "../../api/geography-api";
import type { Area, City, State } from "../../api/geography-api";
import { useDebouncedValue } from "../../hooks/use-debounced-value";

const { Text } = Typography;

// How many areas of a city the area search shows at a time.
const AREA_PAGE = 50;

// A lead's location, entered either way round:
//   - pincode first: type the pincode -> pick its area (post office) -> city
//     and state fill themselves in from the India Post data;
//   - no pincode: pick State -> City -> search the Area, and the area's
//     pincode fills itself in.
// `pincodeError` is set while the typed pincode isn't a real one, so the
// form can refuse to save it.
export interface LeadLocationValue {
  pincode?: string;
  areaId?: string;
  districtId?: string;
  stateId?: string;
  pincodeError?: string;
}

// What the API takes (empty -> cleared).
export function locationPayload(v: LeadLocationValue | undefined) {
  return {
    pincode: v?.pincode ?? "",
    areaId: v?.areaId ?? "",
    districtId: v?.districtId ?? "",
    stateId: v?.stateId ?? "",
  };
}

// Form rule: a typed pincode must be a real one; `requireCity` additionally
// asks for at least the city.
export function leadLocationRule(requireCity = false) {
  return {
    validator: async (_: unknown, v?: LeadLocationValue) => {
      if (v?.pincodeError) throw new Error(v.pincodeError);
      if (requireCity && !v?.districtId) throw new Error("Add the city - or the pincode, which fills it in");
    },
  };
}

export function LeadLocationInput({
  value,
  onChange,
  disabled,
}: {
  value?: LeadLocationValue;
  onChange?: (next: LeadLocationValue) => void;
  disabled?: boolean;
}) {
  const v = value ?? {};
  const [states, setStates] = useState<State[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [pinAreas, setPinAreas] = useState<Area[]>([]);
  const [lookingUp, setLookingUp] = useState(false);
  // Area search inside the picked city (no-pincode path).
  const [areaSearch, setAreaSearch] = useState("");
  const debouncedAreaSearch = useDebouncedValue(areaSearch, 300);
  const [cityAreas, setCityAreas] = useState<Area[]>([]);
  const [cityAreaTotal, setCityAreaTotal] = useState(0);
  const [searchingAreas, setSearchingAreas] = useState(false);
  const pin = (v.pincode ?? "").trim();
  const pinComplete = /^\d{6}$/.test(pin);

  useEffect(() => {
    geographyApi.listStates().then(setStates).catch(() => undefined);
  }, []);

  // Look the pincode up once it has 6 digits.
  useEffect(() => {
    if (!pinComplete) {
      setPinAreas([]);
      return;
    }
    const controller = new AbortController();
    setLookingUp(true);
    geographyApi
      .areasForPincode(pin, controller.signal)
      .then((areas) => {
        setPinAreas(areas);
        const current = value ?? {};
        if (areas.length === 0) {
          onChange?.({ pincode: pin, pincodeError: `${pin} isn't a valid Indian pincode - please check it` });
          return;
        }
        const keepArea = areas.find((a) => a.id === current.areaId);
        const area = keepArea ?? (areas.length === 1 ? areas[0] : undefined);
        const districts = [...new Set(areas.map((a) => a.cityId))];
        const st = [...new Set(areas.map((a) => a.stateId))];
        // A pincode spanning two cities: a saved city that is one of them
        // (e.g. set from the mobile app without an area) is kept, not wiped.
        const keepCity = !area ? areas.find((a) => a.cityId === current.districtId) : undefined;
        const next: LeadLocationValue = {
          pincode: pin,
          areaId: area?.id,
          districtId: area?.cityId ?? keepCity?.cityId ?? (districts.length === 1 ? districts[0] : undefined),
          stateId: area?.stateId ?? keepCity?.stateId ?? (st.length === 1 ? st[0] : undefined),
        };
        if (next.areaId !== current.areaId || next.districtId !== current.districtId || next.stateId !== current.stateId || current.pincodeError) {
          onChange?.(next);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLookingUp(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, pinComplete]);

  // Cities of the chosen state, for picking a city without a pincode.
  useEffect(() => {
    if (!v.stateId || pinComplete) {
      setCities([]);
      return;
    }
    let live = true;
    geographyApi
      .listCities([v.stateId])
      .then((r) => live && setCities(r))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [v.stateId, pinComplete]);

  // Areas of the chosen city, searched by name or pincode (no-pincode path).
  const searchCityId = !pinComplete ? v.districtId : undefined;
  useEffect(() => {
    if (!searchCityId) {
      setCityAreas([]);
      setCityAreaTotal(0);
      return;
    }
    const controller = new AbortController();
    setSearchingAreas(true);
    geographyApi
      .searchAreas({ cityIds: [searchCityId], search: debouncedAreaSearch, limit: AREA_PAGE, signal: controller.signal })
      .then((r) => {
        setCityAreas(r.areas);
        setCityAreaTotal(r.total);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setSearchingAreas(false);
      });
    return () => controller.abort();
  }, [searchCityId, debouncedAreaSearch]);

  // A new city starts a fresh area search.
  useEffect(() => setAreaSearch(""), [searchCityId]);

  const pinArea = pinAreas.find((a) => a.id === v.areaId);
  const pinCity = pinArea ?? pinAreas.find((a) => a.cityId === v.districtId);
  const stateName = states.find((s) => s.id === v.stateId)?.name ?? pinCity?.stateName;
  const fromPincode = pinComplete && !v.pincodeError && pinAreas.length > 0;
  const byCity = !fromPincode && !pinComplete && Boolean(v.districtId);
  const multiCity = useMemo(() => new Set(pinAreas.map((a) => a.cityId)).size > 1, [pinAreas]);
  const cityName = cities.find((c) => c.id === v.districtId)?.name;

  const onPincode = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 6);
    // Typing a pincode replaces whatever location was there before.
    onChange?.(digits ? { pincode: digits } : { stateId: v.stateId, districtId: v.districtId });
  };

  // Picking an area from the city search fills its pincode in too - the
  // pincode lookup then confirms it and keeps this area selected.
  const onCityAreaPick = (areaId: string | undefined) => {
    const a = cityAreas.find((x) => x.id === areaId);
    if (!a) {
      onChange?.({ stateId: v.stateId, districtId: v.districtId });
      return;
    }
    if (a.pincode) setPinAreas([a]);
    onChange?.({ pincode: a.pincode ?? undefined, areaId: a.id, districtId: a.cityId, stateId: a.stateId });
  };

  const pinStatus = !pinComplete ? null : lookingUp ? (
    <Spin size="small" />
  ) : v.pincodeError ? (
    <CloseCircleFilled style={{ color: "#d32f2f" }} />
  ) : fromPincode ? (
    <CheckCircleFilled style={{ color: "#12a150" }} />
  ) : null;

  const areaSelect = fromPincode ? (
    <Select
      style={{ width: "100%" }}
      value={v.areaId}
      onChange={(areaId: string | undefined) => {
        const a = pinAreas.find((x) => x.id === areaId);
        onChange?.({ ...v, areaId, districtId: a?.cityId ?? v.districtId, stateId: a?.stateId ?? v.stateId });
      }}
      disabled={disabled}
      allowClear
      placeholder={`${pinAreas.length} area${pinAreas.length === 1 ? "" : "s"} in ${pin}`}
      showSearch={{ optionFilterProp: "label" }}
      options={pinAreas.map((a) => ({ value: a.id, label: multiCity ? `${a.name} · ${a.cityName}` : a.name }))}
      aria-label="Area"
    />
  ) : byCity ? (
    <Select
      style={{ width: "100%" }}
      value={v.areaId}
      onChange={onCityAreaPick}
      onSelect={() => setAreaSearch("")}
      disabled={disabled}
      allowClear
      placeholder={`Search an area${cityName ? ` in ${cityName}` : ""}`}
      showSearch={{ filterOption: false, onSearch: setAreaSearch, searchValue: areaSearch, autoClearSearchValue: false }}
      loading={searchingAreas}
      notFoundContent={searchingAreas ? <Spin size="small" /> : "No area by that name or pincode"}
      options={cityAreas.map((a) => ({
        value: a.id,
        label: (
          <span className="lead-loc__opt">
            <span>{a.name}</span>
            {a.pincode && <span className="lead-loc__opt-pin">{a.pincode}</span>}
          </span>
        ),
      }))}
      popupRender={(menu) => (
        <>
          {menu}
          {cityAreaTotal > cityAreas.length && (
            <div className="lead-loc__more">
              Showing {cityAreas.length} of {cityAreaTotal} - type the area name or pincode to narrow it down
            </div>
          )}
        </>
      )}
      aria-label="Area"
    />
  ) : (
    <Select style={{ width: "100%" }} disabled placeholder="Enter the pincode, or pick the city first" aria-label="Area" />
  );

  return (
    <div className="lead-loc">
      <div className="lead-loc__grid">
        <div>
          <div className="lead-loc__label">Pincode</div>
          <Input
            value={v.pincode}
            onChange={(e) => onPincode(e.target.value)}
            placeholder="e.g. 560048"
            inputMode="numeric"
            maxLength={6}
            disabled={disabled}
            suffix={pinStatus}
            status={v.pincodeError ? "error" : undefined}
            allowClear
            aria-label="Pincode"
          />
        </div>
        <div>
          <div className="lead-loc__label">State</div>
          {fromPincode ? (
            <div className="lead-loc__filled">{stateName ?? "—"}</div>
          ) : (
            <Select
              style={{ width: "100%" }}
              value={v.stateId}
              onChange={(stateId: string | undefined) => onChange?.({ stateId, districtId: undefined })}
              disabled={disabled || (pinComplete && !v.pincodeError)}
              allowClear
              placeholder="Select state"
              showSearch={{ optionFilterProp: "label" }}
              options={states.map((s) => ({ value: s.id, label: s.name }))}
              aria-label="State"
            />
          )}
        </div>
        <div>
          <div className="lead-loc__label">City</div>
          {fromPincode ? (
            <div className="lead-loc__filled">{pinCity?.cityName ?? (multiCity ? "Pick the area" : "—")}</div>
          ) : (
            <Select
              style={{ width: "100%" }}
              value={v.districtId}
              onChange={(districtId: string | undefined) => onChange?.({ stateId: v.stateId, districtId })}
              disabled={disabled || !v.stateId}
              allowClear
              placeholder={v.stateId ? "Select city" : "Select the state first"}
              showSearch={{ optionFilterProp: "label" }}
              options={cities.map((c) => ({ value: c.id, label: c.name }))}
              aria-label="City"
            />
          )}
        </div>
        <div>
          <div className="lead-loc__label">Area</div>
          {areaSelect}
        </div>
      </div>
      <Text type="secondary" className="lead-loc__hint">
        <EnvironmentOutlined />{" "}
        {fromPincode
          ? "City and state come from the pincode. Clear the pincode to pick them yourself."
          : "Type the pincode - or, if the customer doesn't know it, pick the state, city and area and the pincode fills itself in."}
      </Text>
    </div>
  );
}
