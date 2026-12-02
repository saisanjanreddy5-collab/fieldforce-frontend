import { useCallback, useEffect, useState } from "react";
import { App, Button, Segmented, Select, Skeleton, Switch, Tag, Tooltip, Typography } from "antd";
import { LockOutlined, ThunderboltFilled } from "@ant-design/icons";
import * as notificationApi from "../../api/notification-api";
import type { AlertManagement, AlertTypeSetting, LevelAlertDefaults } from "../../api/notification-api";
import { errorMessageFrom } from "../../utils/api-error";
import { appTokens } from "../../utils/design-system";

const { Text } = Typography;

type Mode = "off" | "on" | "required";
const modeOf = (t: AlertTypeSetting): Mode => (!t.enabled ? "off" : t.mandatory ? "required" : "on");

// Settings -> Alert management (admins). Two parts:
//  1. Company-wide: each alert is Off (nobody gets it), On (everyone, each
//     person may change it in their own alert settings) or Required
//     (everyone, on the bell and the phone, can't be turned off).
//  2. Defaults by Level: what people at a Level get until they change it
//     themselves - e.g. Field Sales get reminders on the phone, Call Center
//     only on the bell.
// Every change saves straight away and is recorded in the audit log.
export function AlertManagementTab() {
  const { message } = App.useApp();
  const [data, setData] = useState<AlertManagement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [levelId, setLevelId] = useState<string>();
  const [levelDefaults, setLevelDefaults] = useState<LevelAlertDefaults | null>(null);
  const [savingType, setSavingType] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    notificationApi
      .getAlertManagement()
      .then((d) => {
        setData(d);
        setLevelId((current) => current ?? d.levels[0]?.id);
      })
      .catch((err) => setError(errorMessageFrom(err, "Couldn't load alert management")));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    if (!levelId) return;
    let live = true;
    setLevelDefaults(null);
    notificationApi
      .getLevelAlertDefaults(levelId)
      .then((d) => live && setLevelDefaults(d))
      .catch((err) => live && message.error(errorMessageFrom(err, "Couldn't load the Level defaults")));
    return () => {
      live = false;
    };
  }, [levelId, message]);

  const setMode = (t: AlertTypeSetting, mode: Mode) => {
    if (!data) return;
    const before = data;
    const changes = { enabled: mode !== "off", mandatory: mode === "required" };
    setData({ ...data, types: data.types.map((x) => (x.type === t.type ? { ...x, ...changes } : x)) });
    setSavingType(t.type);
    notificationApi
      .updateAlertType(t.type, changes)
      .then((updated) => {
        setData((d) => (d ? { ...d, types: d.types.map((x) => (x.type === updated.type ? updated : x)) } : d));
        message.success(
          mode === "off" ? `"${t.label}" is now off for everyone` : mode === "required" ? `"${t.label}" is now required for everyone` : `"${t.label}" is on`
        );
      })
      .catch((err) => {
        setData(before);
        message.error(errorMessageFrom(err, "Couldn't change that alert"));
      })
      .finally(() => setSavingType(null));
  };

  const setLevelChannel = (type: string, inApp: boolean, push: boolean) => {
    if (!levelId || !levelDefaults) return;
    const before = levelDefaults;
    const next = { inApp, push: inApp && push };
    setLevelDefaults({ ...levelDefaults, items: levelDefaults.items.map((i) => (i.type === type ? { ...i, ...next, isCustom: true } : i)) });
    notificationApi
      .updateLevelAlertDefaults(levelId, [{ type, ...next }])
      .then((d) => {
        setLevelDefaults(d);
        setData((cur) =>
          cur ? { ...cur, levels: cur.levels.map((l) => (l.id === levelId ? { ...l, customisedAlerts: d.items.filter((i) => i.isCustom).length } : l)) } : cur
        );
      })
      .catch((err) => {
        setLevelDefaults(before);
        message.error(errorMessageFrom(err, "Couldn't save the Level default"));
      });
  };

  if (error) {
    return (
      <div className="alrt-card">
        <div className="ntf-empty">
          <div className="ntf-empty__text">{error}</div>
          <Button size="small" onClick={load}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="alrt-card" style={{ padding: 18 }}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    );
  }

  const grouped = data.categories.map((cat) => ({ cat, types: data.types.filter((t) => t.category === cat.key) })).filter((g) => g.types.length);
  const level = data.levels.find((l) => l.id === levelId);

  return (
    <div className="alrt-admin">
      <section className="alrt-card" aria-label="Company-wide alerts">
        <div className="alrt-card__head alrt-card__head--stack">
          <span className="alrt-card__title">Company-wide</span>
          <Text style={{ fontSize: 12.5, color: appTokens.textTertiary }}>
            <b>Off</b> - nobody gets it. <b>On</b> - everyone it concerns gets it and can switch it off in their own alert settings.{" "}
            <b>Required</b> - everyone gets it on the bell and the phone, and can't switch it off.
          </Text>
        </div>
        {grouped.map(({ cat, types }) => (
          <div key={cat.key}>
            <div className="alrt-group">{cat.label}</div>
            {types.map((t) => (
              <div key={t.type} className="alrt-row">
                <div className="alrt-row__text">
                  <div className="alrt-row__label">
                    {t.label}
                    {t.priority === "high" && (
                      <Tooltip title="Time-sensitive - louder on the phone">
                        <Tag className="alrt-tag alrt-tag--urgent" icon={<ThunderboltFilled />}>
                          Urgent
                        </Tag>
                      </Tooltip>
                    )}
                  </div>
                  <div className="alrt-row__desc">{t.description}</div>
                  {t.updatedByName && t.updatedAt && (
                    <div className="alrt-row__muted">
                      Changed by {t.updatedByName} on {new Date(t.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </div>
                  )}
                </div>
                <div className="alrt-row__switches">
                  <Segmented
                    size="small"
                    value={modeOf(t)}
                    disabled={savingType === t.type}
                    onChange={(v) => setMode(t, v as Mode)}
                    options={[
                      { label: "Off", value: "off" },
                      { label: "On", value: "on" },
                      { label: "Required", value: "required" },
                    ]}
                    className={`alrt-mode alrt-mode--${modeOf(t)}`}
                  />
                </div>
              </div>
            ))}
          </div>
        ))}
      </section>

      <section className="alrt-card" aria-label="Defaults by Level">
        <div className="alrt-card__head alrt-card__head--stack">
          <div className="alrt-card__row">
            <span className="alrt-card__title">Defaults by Level</span>
            <Select
              value={levelId}
              onChange={setLevelId}
              style={{ minWidth: 240 }}
              aria-label="Level"
              options={data.levels.map((l) => ({
                value: l.id,
                label: `${l.name} · ${l.people} ${l.people === 1 ? "person" : "people"}${l.customisedAlerts ? ` · ${l.customisedAlerts} changed` : ""}`,
              }))}
            />
          </div>
          <Text style={{ fontSize: 12.5, color: appTokens.textTertiary }}>
            What {level ? <b>{level.name}</b> : "this Level"} gets until a person changes it in their own alert settings. Alerts that are off or required
            company-wide follow that instead.
          </Text>
        </div>
        {!levelDefaults && <Skeleton active paragraph={{ rows: 5 }} style={{ padding: 18 }} />}
        {levelDefaults &&
          grouped.map(({ cat, types }) => (
            <div key={cat.key}>
              <div className="alrt-group">{cat.label}</div>
              {types.map((t) => {
                const d = levelDefaults.items.find((i) => i.type === t.type);
                const forced = !t.enabled || t.mandatory;
                return (
                  <div key={t.type} className={`alrt-row${!t.enabled ? " alrt-row--off" : ""}`}>
                    <div className="alrt-row__text">
                      <div className="alrt-row__label">
                        {t.label}
                        {!t.enabled && <Tag className="alrt-tag">Off for everyone</Tag>}
                        {t.mandatory && (
                          <Tag className="alrt-tag alrt-tag--lock" icon={<LockOutlined />}>
                            Required
                          </Tag>
                        )}
                      </div>
                    </div>
                    <div className="alrt-row__switches">
                      <label className="alrt-switch">
                        <span className="alrt-switch__name">Bell</span>
                        <Switch
                          size="small"
                          checked={forced ? t.enabled : d?.inApp}
                          disabled={forced}
                          aria-label={`${t.label} - bell`}
                          onChange={(on) => setLevelChannel(t.type, on, on)}
                        />
                      </label>
                      <label className="alrt-switch">
                        <span className="alrt-switch__name">Phone</span>
                        <Switch
                          size="small"
                          checked={forced ? t.enabled : d?.push}
                          disabled={forced || !d?.inApp}
                          aria-label={`${t.label} - phone`}
                          onChange={(on) => setLevelChannel(t.type, d?.inApp ?? true, on)}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
      </section>
    </div>
  );
}
