import { useEffect, useMemo, useState } from "react";
import { Alert, App, Avatar, Button, Empty, Input, Modal, Skeleton, Tag, Typography } from "antd";
import { EnvironmentOutlined, SearchOutlined, StarFilled } from "@ant-design/icons";
import * as leadApi from "../../api/lead-api";
import type { FieldCandidate, FieldRecommendations } from "../../api/lead-api";
import type { Lead } from "../../types/lead";
import { errorMessageFrom } from "../../utils/api-error";
import { initials } from "../../utils/lead-format";
import { avatarGradient } from "../../utils/design-system";

const { Text } = Typography;

const GROUPS: { match: FieldCandidate["match"]; title: (r: FieldRecommendations) => string }[] = [
  { match: "pincode", title: (r) => `Cover pincode ${r.location.pincode}` },
  { match: "city", title: (r) => `Work in ${r.location.cityName ?? "this city"}` },
  { match: "state", title: (r) => `Work in ${r.location.stateName ?? "this state"}` },
  { match: "other", title: () => "Other field people" },
];

// An admin/manager choosing the field person by hand - the exception, since
// Send to Field Sales assigns automatically. Two uses:
//   "assign"   - a lead waiting because nobody covers its pincode or city;
//   "reassign" - moving a field lead on to someone else.
// Every field person is ranked (closest territory, then available, then
// fewest open leads) with the best one pre-selected and the reason shown.
export function FieldAssignDialog({
  lead,
  mode,
  open,
  onClose,
  onDone,
}: {
  lead: Lead;
  mode: "assign" | "reassign";
  open: boolean;
  onClose: () => void;
  onDone: (updated: Lead) => void;
}) {
  const { message } = App.useApp();
  const [data, setData] = useState<FieldRecommendations | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chosenId, setChosenId] = useState<string>();
  const [query, setQuery] = useState("");
  const [showOthers, setShowOthers] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setData(null);
    setLoadError(null);
    setQuery("");
    setShowOthers(false);
    leadApi
      .getFieldRecommendations(lead.id, mode === "reassign" ? "reassign" : "send")
      .then((r) => {
        if (!live) return;
        setData(r);
        setChosenId(r.candidates.find((c) => c.recommended)?.id);
      })
      .catch((err) => live && setLoadError(errorMessageFrom(err, "Couldn't load the field team")));
    return () => {
      live = false;
    };
  }, [open, lead.id, mode]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => (data?.candidates ?? []).filter((c) => !q || `${c.name} ${c.email} ${c.designation ?? ""}`.toLowerCase().includes(q)),
    [data, q]
  );
  const nearbyCount = filtered.filter((c) => c.match !== "other").length;
  const chosen = data?.candidates.find((c) => c.id === chosenId);

  const submit = async () => {
    if (!chosen) return;
    setSaving(true);
    try {
      const updated = mode === "assign" ? (await leadApi.sendToField(lead.id, chosen.id)).lead : await leadApi.reassignLead(lead.id, chosen.id);
      message.success(mode === "assign" ? `Assigned to ${chosen.name}` : `Reassigned to ${chosen.name}`);
      onDone(updated);
    } catch (err) {
      message.error(errorMessageFrom(err, mode === "assign" ? "Couldn't assign this lead" : "Couldn't reassign this lead"));
    } finally {
      setSaving(false);
    }
  };

  const row = (c: FieldCandidate) => {
    const selected = c.id === chosenId;
    return (
      <button
        key={c.id}
        type="button"
        role="radio"
        aria-checked={selected}
        className={`fa-person${selected ? " fa-person--selected" : ""}`}
        onClick={() => setChosenId(c.id)}
      >
        <span className={`fa-radio${selected ? " fa-radio--on" : ""}`} aria-hidden />
        <Avatar size={34} style={{ background: avatarGradient(c.name), fontSize: 12, fontWeight: 600, flexShrink: 0 }}>
          {initials(c.name)}
        </Avatar>
        <span className="fa-person__text">
          <span className="fa-person__name">
            {c.name}
            {c.recommended && (
              <span className="fa-best">
                <StarFilled /> Best match
              </span>
            )}
            {c.onLeave && <Tag style={{ margin: 0 }}>On leave</Tag>}
          </span>
          <span className="fa-person__reason">
            {c.reason}
            {c.designation ? ` · ${c.designation}` : ""}
          </span>
        </span>
        <span className={`fa-load${c.openLeads === 0 ? " fa-load--free" : ""}`} title="Open leads they're working on">
          <strong>{c.openLeads}</strong> open
        </span>
      </button>
    );
  };

  const body = () => {
    if (loadError) return <Alert type="error" showIcon title={loadError} />;
    if (!data) return <Skeleton active paragraph={{ rows: 5 }} />;
    if (data.candidates.length === 0) {
      return <Empty description="No active field people yet - add one in Sales force management." />;
    }
    return (
      <>
        {mode === "assign" && lead.fieldQueueReason ? (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            title={`${lead.fieldQueueReason} - so it wasn't assigned automatically`}
            description="Pick the best person below. To have leads like this assigned automatically, add the area to someone's territory in Sales force management."
          />
        ) : data.exactMatches === 0 && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            title={
              data.location.pincode
                ? `No one covers pincode ${data.location.pincode} yet - the nearest people are listed first`
                : `This lead has no pincode - matched by ${data.location.cityName ? "its city" : "its state"}`
            }
            description={data.location.pincode ? "An admin can add this area to someone's territory in Sales force management." : undefined}
          />
        )}
        {data.candidates.length > 6 && (
          <Input
            allowClear
            prefix={<SearchOutlined style={{ color: "#6b7280" }} />}
            placeholder="Search field people"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ marginBottom: 10 }}
          />
        )}
        <div className="fa-list" role="radiogroup" aria-label="Field person">
          {filtered.length === 0 && <Text type="secondary">No one matches “{query}”.</Text>}
          {GROUPS.map((g) => {
            const people = filtered.filter((c) => c.match === g.match);
            if (people.length === 0) return null;
            // Everyone far away stays folded while there are closer options.
            const folded = g.match === "other" && nearbyCount > 0 && !showOthers && !q;
            return (
              <section key={g.match} className="fa-group">
                <div className="fa-group__title">
                  {g.title(data)} <span className="fa-group__count">{people.length}</span>
                </div>
                {folded ? (
                  <Button type="link" size="small" style={{ padding: 0 }} onClick={() => setShowOthers(true)}>
                    Show {people.length} more
                  </Button>
                ) : (
                  people.map(row)
                )}
              </section>
            );
          })}
        </div>
      </>
    );
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width="min(640px, 94vw)"
      destroyOnHidden
      title={
        <div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>{mode === "assign" ? "Assign a field person" : "Reassign to another field person"}</div>
          <Text type="secondary" style={{ fontSize: 12.5, fontWeight: 400 }}>
            <EnvironmentOutlined /> {lead.fullName} · {data?.location.summary ?? "…"}
          </Text>
        </div>
      }
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Ranked by territory, availability and open leads
          </Text>
          <div style={{ display: "flex", gap: 8 }}>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="primary" loading={saving} disabled={!chosen} onClick={submit}>
              {chosen ? `${mode === "assign" ? "Assign" : "Reassign"} to ${chosen.name}` : mode === "assign" ? "Assign" : "Reassign"}
            </Button>
          </div>
        </div>
      }
    >
      {body()}
    </Modal>
  );
}
