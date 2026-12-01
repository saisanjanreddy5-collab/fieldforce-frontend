import { useEffect, useMemo, useState } from "react";
import { App, Avatar, Button, Empty, Input, Modal, Skeleton } from "antd";
import { CheckOutlined, EnvironmentOutlined, ExclamationCircleFilled, SearchOutlined, StarFilled } from "@ant-design/icons";
import * as leadApi from "../../api/lead-api";
import type { FieldCandidate, FieldRecommendations } from "../../api/lead-api";
import type { Lead } from "../../types/lead";
import { errorMessageFrom } from "../../utils/api-error";
import { initials } from "../../utils/lead-format";
import { avatarGradient } from "../../utils/design-system";

type Match = FieldCandidate["match"];

const GROUP_ORDER: Match[] = ["pincode", "city", "state", "other"];

function groupTitle(match: Match, r: FieldRecommendations, onlyGroup: boolean): string {
  const { pincode, cityName, stateName } = r.location;
  if (match === "pincode") return pincode ? `Covers ${pincode}` : "Covers this location";
  if (match === "city") return `Work in ${cityName ?? "this city"}`;
  if (match === "state") return `Elsewhere in ${stateName ?? "this state"}`;
  return onlyGroup && stateName ? `Outside ${stateName}` : "Everyone else";
}

// How good the pre-selected person really is - "Best match" only when they
// actually cover the place; otherwise say what they are.
function topBadge(match: Match): { label: string; tone: "best" | "near" | "free" } {
  if (match === "pincode" || match === "city") return { label: "Best match", tone: "best" };
  if (match === "state") return { label: "Nearest", tone: "near" };
  return { label: "Least busy", tone: "free" };
}

// The second line of a row: how they cover the lead's pincode, or - when
// they don't - where they do work, so the nearest can be picked by eye.
function subline(c: FieldCandidate): string {
  if (c.match === "pincode") return c.reason;
  return c.territory ? `Works in ${c.territory}` : "No territory set";
}

// An admin/manager choosing the field person by hand - the exception, since
// Send to Field Sales assigns automatically. Two uses:
//   "assign"   - a lead waiting because nobody covers its pincode or city;
//   "reassign" - moving a field lead on to someone else.
// Every field person is ranked (closest territory, then available, then
// fewest open leads) with the top one pre-selected. The dialog always fits
// the screen: header and footer stay put, only the list scrolls.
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
    () =>
      (data?.candidates ?? []).filter(
        (c) => !q || `${c.name} ${c.email} ${c.designation ?? ""} ${c.territory ?? ""}`.toLowerCase().includes(q)
      ),
    [data, q]
  );
  const groups = GROUP_ORDER.map((match) => ({ match, people: filtered.filter((c) => c.match === match) })).filter(
    (g) => g.people.length > 0
  );
  const nearbyCount = filtered.filter((c) => c.match !== "other").length;
  const chosen = data?.candidates.find((c) => c.id === chosenId);
  const verb = mode === "assign" ? "Assign" : "Reassign";

  const submit = async () => {
    if (!chosen) return;
    setSaving(true);
    try {
      const updated = mode === "assign" ? (await leadApi.sendToField(lead.id, chosen.id)).lead : await leadApi.reassignLead(lead.id, chosen.id);
      message.success(`${mode === "assign" ? "Assigned" : "Reassigned"} to ${chosen.name}`);
      onDone(updated);
    } catch (err) {
      message.error(errorMessageFrom(err, mode === "assign" ? "Couldn't assign this lead" : "Couldn't reassign this lead"));
    } finally {
      setSaving(false);
    }
  };

  const row = (c: FieldCandidate) => {
    const selected = c.id === chosenId;
    const badge = c.recommended ? topBadge(c.match) : null;
    return (
      <button
        key={c.id}
        type="button"
        role="radio"
        aria-checked={selected}
        className={`fa-row${selected ? " fa-row--on" : ""}`}
        onClick={() => setChosenId(c.id)}
      >
        <Avatar size={32} style={{ background: avatarGradient(c.name), fontSize: 12, fontWeight: 600, flexShrink: 0 }}>
          {initials(c.name)}
        </Avatar>
        <span className="fa-row__text">
          <span className="fa-row__name">
            <span className="fa-row__nm">{c.name}</span>
            {badge && (
              <span className={`fa-badge fa-badge--${badge.tone}`}>
                {badge.tone === "best" && <StarFilled />}
                {badge.label}
              </span>
            )}
            {c.onLeave && <span className="fa-badge fa-badge--leave">On leave</span>}
          </span>
          <span className="fa-row__sub" title={subline(c)}>
            {subline(c)}
          </span>
        </span>
        <span className={`fa-load${c.openLeads === 0 ? " fa-load--free" : ""}`} title="Open leads they're working on">
          {c.openLeads} open
        </span>
        <span className="fa-check" aria-hidden>
          {selected && <CheckOutlined />}
        </span>
      </button>
    );
  };

  const notice = () => {
    if (!data) return null;
    const { pincode, cityName } = data.location;
    const where = pincode && cityName ? `${pincode} or ${cityName}` : (cityName ?? pincode ?? "this location");
    if (mode === "assign" && lead.fieldQueueReason) {
      return (
        <div className="fa-notice">
          <ExclamationCircleFilled className="fa-notice__icon" />
          <div>
            <div className="fa-notice__title">{lead.fieldQueueReason}</div>
            <div className="fa-notice__hint">
              Pick someone below. Add {cityName ?? "this area"} to someone's territory and leads here will be assigned automatically.
            </div>
          </div>
        </div>
      );
    }
    if (data.exactMatches === 0 && data.candidates.length > 0) {
      return (
        <div className="fa-notice">
          <ExclamationCircleFilled className="fa-notice__icon" />
          <div className="fa-notice__title">
            {mode === "reassign" ? `No one else covers ${where}` : `Nobody covers ${where} yet`} - the nearest people are listed first
          </div>
        </div>
      );
    }
    return null;
  };

  const list = () => {
    if (loadError) return <div className="fa-empty">{loadError}</div>;
    if (!data) return <Skeleton active avatar paragraph={{ rows: 4 }} style={{ padding: "8px 4px" }} />;
    if (data.candidates.length === 0) {
      return <Empty style={{ margin: "32px 0" }} description="No active field people yet - add one in Sales force management." />;
    }
    if (filtered.length === 0) return <div className="fa-empty">No one matches “{query}”.</div>;
    return groups.map((g) => {
      const title = groupTitle(g.match, data, groups.length === 1);
      // Everyone far away stays folded while there are closer options.
      const folded = g.match === "other" && nearbyCount > 0 && !showOthers && !q;
      return (
        <section key={g.match} className="fa-group" aria-label={title}>
          <div className="fa-group__head">
            <span>{title}</span>
            <span className="fa-group__count">{g.people.length}</span>
          </div>
          {folded ? (
            <button type="button" className="fa-more" onClick={() => setShowOthers(true)}>
              Show {g.people.length} more
            </button>
          ) : (
            g.people.map(row)
          )}
        </section>
      );
    });
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width="min(560px, calc(100vw - 32px))"
      centered
      destroyOnHidden
      className="fa-modal"
      title={
        <div className="fa-title">
          <div className="fa-title__main">{mode === "assign" ? "Assign a field person" : "Reassign to another field person"}</div>
          <div className="fa-title__sub">
            <EnvironmentOutlined />
            <span className="fa-title__loc">
              {lead.fullName}
              {data ? ` · ${data.location.summary}` : ""}
            </span>
          </div>
        </div>
      }
      footer={
        <div className="fa-foot">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" loading={saving} disabled={!chosen} onClick={submit} className="fa-foot__go">
            {chosen ? `${verb} to ${chosen.name}` : verb}
          </Button>
        </div>
      }
    >
      <div className="fa-body">
        {notice()}
        {(data?.candidates.length ?? 0) > 6 && (
          <Input
            allowClear
            prefix={<SearchOutlined style={{ color: "#8a94a6" }} />}
            placeholder="Search by name or area"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="fa-search"
          />
        )}
        <div className="fa-list" role="radiogroup" aria-label="Field person">
          {list()}
        </div>
      </div>
    </Modal>
  );
}
