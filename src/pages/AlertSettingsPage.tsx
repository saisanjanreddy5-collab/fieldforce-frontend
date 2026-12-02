import { useCallback, useEffect, useState } from "react";
import { App, Button, Popconfirm, Skeleton, Switch, Tag, Tooltip, Typography } from "antd";
import { AndroidFilled, AppleFilled, ArrowLeftOutlined, DesktopOutlined, LockOutlined, UndoOutlined, WarningFilled } from "@ant-design/icons";
import { Link } from "react-router-dom";
import * as notificationApi from "../api/notification-api";
import type { AlertPreference, AlertPreferences, RegisteredPhone } from "../api/notification-api";
import { useNotifications } from "../context/NotificationContext";
import { relativeTime } from "../components/notifications/notification-visuals";
import { errorMessageFrom } from "../utils/api-error";
import { appTokens } from "../utils/design-system";

const { Title, Text } = Typography;

const channelText = (inApp: boolean, push: boolean) => (!inApp ? "off" : push ? "bell and phone" : "bell only");

// Each person's own alert settings: for every alert that concerns them,
// whether it shows on the bell and whether it also pops up on their phone.
// Changes save straight away. Plus this computer's desktop pop-ups and the
// phones that get their alerts.
export default function AlertSettingsPage() {
  const { message } = App.useApp();
  const { desktopPermission, requestDesktopPermission } = useNotifications();
  const [prefs, setPrefs] = useState<AlertPreferences | null>(null);
  const [phones, setPhones] = useState<RegisteredPhone[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    notificationApi
      .getMyAlertSettings()
      .then(setPrefs)
      .catch((err) => setError(errorMessageFrom(err, "Couldn't load your alert settings")));
    notificationApi
      .listMyPhones()
      .then(setPhones)
      .catch(() => setPhones([]));
  }, []);

  useEffect(load, [load]);

  const change = (item: AlertPreference, inApp: boolean, push: boolean) => {
    if (!prefs) return;
    const before = prefs;
    // Bell off = phone off too; bell back on brings the phone back on.
    const next = { inApp, push: inApp && push };
    setPrefs({ ...prefs, items: prefs.items.map((i) => (i.type === item.type ? { ...i, ...next, isCustom: true } : i)) });
    setSaving(item.type);
    notificationApi
      .updateMyAlertSettings([{ type: item.type, ...next }])
      .then(setPrefs)
      .catch((err) => {
        setPrefs(before);
        message.error(errorMessageFrom(err, "Couldn't save that change"));
      })
      .finally(() => setSaving(null));
  };

  const reset = () => {
    notificationApi
      .resetMyAlertSettings()
      .then((p) => {
        setPrefs(p);
        message.success("Back to the default alert settings");
      })
      .catch((err) => message.error(errorMessageFrom(err, "Couldn't reset your alert settings")));
  };

  const removePhone = (phone: RegisteredPhone) => {
    notificationApi
      .removeMyPhone(phone.id)
      .then(() => {
        setPhones((list) => (list ?? []).filter((p) => p.id !== phone.id));
        message.success("Phone removed - it won't get alerts until you log in on it again");
      })
      .catch((err) => message.error(errorMessageFrom(err, "Couldn't remove the phone")));
  };

  const customCount = prefs?.items.filter((i) => i.isCustom).length ?? 0;

  const alertRow = (item: AlertPreference) => (
    <div key={item.type} className="alrt-row">
      <div className="alrt-row__text">
        <div className="alrt-row__label">
          {item.label}
          {item.mandatory && (
            <Tooltip title="Your company requires this alert, so it can't be turned off">
              <Tag className="alrt-tag alrt-tag--lock" icon={<LockOutlined />}>
                Required
              </Tag>
            </Tooltip>
          )}
          {item.isCustom && (
            <Tooltip title={`You changed this. Default: ${channelText(item.defaultInApp, item.defaultPush)}`}>
              <Tag className="alrt-tag">Changed</Tag>
            </Tooltip>
          )}
        </div>
        <div className="alrt-row__desc">{item.description}</div>
      </div>
      <div className="alrt-row__switches">
        <label className="alrt-switch">
          <span className="alrt-switch__name">Bell</span>
          <Switch
            size="small"
            checked={item.inApp}
            disabled={item.mandatory}
            loading={saving === item.type}
            aria-label={`${item.label} - bell`}
            onChange={(on) => change(item, on, on)}
          />
        </label>
        <label className="alrt-switch">
          <span className="alrt-switch__name">Phone</span>
          <Switch
            size="small"
            checked={item.push}
            disabled={item.mandatory || !item.inApp}
            aria-label={`${item.label} - phone`}
            onChange={(on) => change(item, item.inApp, on)}
          />
        </label>
      </div>
    </div>
  );

  const desktopStatus = () => {
    if (desktopPermission === "granted") return <Tag color="green">On</Tag>;
    if (desktopPermission === "denied")
      return (
        <Text style={{ fontSize: 12.5, color: appTokens.textTertiary }}>
          Blocked in this browser - allow notifications for this site in the browser's site settings
        </Text>
      );
    if (desktopPermission === "unsupported") return <Text style={{ fontSize: 12.5, color: appTokens.textTertiary }}>Not supported in this browser</Text>;
    return (
      <Button size="small" onClick={() => void requestDesktopPermission()}>
        Turn on
      </Button>
    );
  };

  return (
    <div className="ntf-page">
      <Link to="/notifications" className="alrt-back">
        <ArrowLeftOutlined /> Notifications
      </Link>
      <div className="ntf-page__head">
        <div>
          <Title level={3} style={{ margin: 0, letterSpacing: -0.3, color: appTokens.textPrimary }}>
            Alert settings
          </Title>
          <Text style={{ color: appTokens.textSecondary, fontSize: 13.5 }}>
            Choose which alerts reach you - on the bell, and as a pop-up on your phone. Changes save straight away.
          </Text>
        </div>
        <Popconfirm
          title="Reset to the defaults?"
          description="Every alert goes back to how your company set it up."
          okText="Reset"
          onConfirm={reset}
          disabled={customCount === 0}
        >
          <Button icon={<UndoOutlined />} disabled={customCount === 0}>
            Reset to defaults
          </Button>
        </Popconfirm>
      </div>

      {error && (
        <div className="alrt-card" style={{ marginTop: 16 }}>
          <div className="ntf-empty">
            <div className="ntf-empty__text">{error}</div>
            <Button size="small" onClick={load}>
              Try again
            </Button>
          </div>
        </div>
      )}

      {!prefs && !error && (
        <div className="alrt-card" style={{ marginTop: 16, padding: 18 }}>
          <Skeleton active paragraph={{ rows: 6 }} />
        </div>
      )}

      {prefs &&
        prefs.categories
          .map((cat) => ({ cat, items: prefs.items.filter((i) => i.category === cat.key) }))
          .filter((g) => g.items.length > 0)
          .map(({ cat, items }) => (
            <section key={cat.key} className="alrt-card" aria-label={cat.label}>
              <div className="alrt-card__head">
                <span className="alrt-card__title">{cat.label}</span>
              </div>
              {items.map(alertRow)}
            </section>
          ))}

      {prefs && prefs.items.length === 0 && (
        <div className="alrt-card">
          <div className="ntf-empty">
            <div className="ntf-empty__text">There are no alerts for your role right now.</div>
          </div>
        </div>
      )}

      <section className="alrt-card" aria-label="This computer">
        <div className="alrt-card__head">
          <span className="alrt-card__title">This computer</span>
        </div>
        <div className="alrt-row">
          <span className="alrt-row__icon">
            <DesktopOutlined />
          </span>
          <div className="alrt-row__text">
            <div className="alrt-row__label">Desktop pop-ups</div>
            <div className="alrt-row__desc">A pop-up in the corner of your screen for new alerts while this CRM is open in a background tab.</div>
          </div>
          <div className="alrt-row__switches">{desktopStatus()}</div>
        </div>
      </section>

      <section className="alrt-card" aria-label="Your phones">
        <div className="alrt-card__head">
          <span className="alrt-card__title">Your phones</span>
          <span className="alrt-card__hint">Phones you're logged in on with the mobile app get your phone alerts</span>
        </div>
        {phones === null && <Skeleton active paragraph={{ rows: 1 }} style={{ padding: 18 }} />}
        {phones?.length === 0 && (
          <div className="alrt-row">
            <div className="alrt-row__desc">No phone yet - log in on the mobile app and allow notifications to get alerts on your phone.</div>
          </div>
        )}
        {phones?.map((phone) => (
          <div key={phone.id} className="alrt-row">
            <span className="alrt-row__icon">{phone.platform === "ios" ? <AppleFilled /> : <AndroidFilled />}</span>
            <div className="alrt-row__text">
              <div className="alrt-row__label">
                {phone.deviceName || (phone.platform === "ios" ? "iPhone" : "Android phone")}
                {phone.appVersion && <span className="alrt-row__muted"> · app {phone.appVersion}</span>}
              </div>
              <div className="alrt-row__desc">
                {phone.lastPushAt ? `Last alert ${relativeTime(phone.lastPushAt).toLowerCase()}` : "No alert sent yet"} · Last opened{" "}
                {relativeTime(phone.lastSeenAt).toLowerCase()}
              </div>
              {phone.lastError && (
                <div className="alrt-row__error">
                  <WarningFilled /> The last alert didn't reach this phone
                </div>
              )}
            </div>
            <div className="alrt-row__switches">
              <Popconfirm title="Stop alerts on this phone?" okText="Remove" onConfirm={() => removePhone(phone)}>
                <Button size="small">Remove</Button>
              </Popconfirm>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
