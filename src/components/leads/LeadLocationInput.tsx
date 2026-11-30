import { useEffect, useMemo, useState } from "react";
import { Input, Select, Spin, Typography } from "antd";
import { CheckCircleFilled, CloseCircleFilled, EnvironmentOutlined } from "@ant-design/icons";
import * as geographyApi from "../../api/geography-api";
import type { Area, City, State } from "../../api/geography-api";

const { Text } = Typography;

// A lead's location, pincode first: type the pincode -> pick its area (post
// office) -> city and state fill themselves in from the India Post data.
// Without a pincode, pick State -> City instead. `pincodeError` is set while
// the typed pincode isn't a real one, so the form can refuse to save it.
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
        const next: LeadLocationValue = {
          pincode: pin,
          areaId: area?.id,
          districtId: area?.cityId ?? (districts.length === 1 ? districts[0] : undefined),
          stateId: area?.stateId ?? (st.length === 1 ? st[0] : undefined),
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

  const pinArea = pinAreas.find((a) => a.id === v.areaId);
  const pinCity = pinArea ?? pinAreas.find((a) => a.cityId === v.districtId);
  const stateName = states.find((s) => s.id === v.stateId)?.name ?? pinCity?.stateName;
  const fromPincode = pinComplete && !v.pincodeError && pinAreas.length > 0;
  const multiCity = useMemo(() => new Set(pinAreas.map((a) => a.cityId)).size > 1, [pinAreas]);

  const onPincode = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 6);
    // Typing a pincode replaces whatever location was there before.
    onChange?.(digits ? { pincode: digits } : { stateId: v.stateId, districtId: v.districtId });
  };

  const pinStatus = !pinComplete ? null : lookingUp ? (
    <Spin size="small" />
  ) : v.pincodeError ? (
    <CloseCircleFilled style={{ color: "#d32f2f" }} />
  ) : fromPincode ? (
    <CheckCircleFilled style={{ color: "#12a150" }} />
  ) : null;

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
          <div className="lead-loc__label">Area</div>
          <Select
            style={{ width: "100%" }}
            value={v.areaId}
            onChange={(areaId: string | undefined) => {
              const a = pinAreas.find((x) => x.id === areaId);
              onChange?.({ ...v, areaId, districtId: a?.cityId ?? v.districtId, stateId: a?.stateId ?? v.stateId });
            }}
            disabled={disabled || !fromPincode}
            allowClear
            placeholder={fromPincode ? `${pinAreas.length} area${pinAreas.length === 1 ? "" : "s"} in ${pin}` : "Enter the pincode first"}
            showSearch={{ optionFilterProp: "label" }}
            options={pinAreas.map((a) => ({ value: a.id, label: multiCity ? `${a.name} · ${a.cityName}` : a.name }))}
            aria-label="Area"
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
      </div>
      <Text type="secondary" className="lead-loc__hint">
        <EnvironmentOutlined />{" "}
        {fromPincode
          ? "City and state come from the pincode."
          : "Type the pincode to fill in area, city and state - or pick the state and city if it isn't known."}
      </Text>
    </div>
  );
}
