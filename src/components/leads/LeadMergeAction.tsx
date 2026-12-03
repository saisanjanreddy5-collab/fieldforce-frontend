import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { App, Button, Modal, Spin, Typography } from "antd";
import { MergeCellsOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import * as leadApi from "../../api/lead-api";
import type { Lead } from "../../types/lead";
import { useHasPermission } from "../../hooks/use-permission";
import { errorMessageFrom } from "../../utils/api-error";
import { appTokens } from "../../utils/design-system";

const { Text } = Typography;

interface LeadMergeActionProps {
  lead: Lead;
  onChanged: () => void;
}

// Shown on a lead tagged "Possible duplicate": merges it with its twin.
// Merging archives one of the two, so it needs the same right as Archive.
export function LeadMergeAction({ lead, onChanged }: LeadMergeActionProps) {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const hasPermission = useHasPermission();
  const [open, setOpen] = useState(false);

  if (!lead.duplicateOfLeadId || !hasPermission("leads.delete") || !lead.inOwnerScope) return null;

  return (
    <>
      <Button size="small" icon={<MergeCellsOutlined />} onClick={() => setOpen(true)}>
        Merge
      </Button>
      {open && (
        <MergeLeadsModal
          lead={lead}
          twinId={lead.duplicateOfLeadId}
          onClose={() => setOpen(false)}
          onMerged={(kept) => {
            setOpen(false);
            message.success(`Merged into ${kept.leadNumber ? `Lead #${kept.leadNumber}` : kept.fullName} - the other lead is archived`);
            onChanged();
            navigate(`/leads?leadId=${kept.id}&tab=history`);
          }}
        />
      )}
    </>
  );
}

function MergeLeadsModal({
  lead,
  twinId,
  onClose,
  onMerged,
}: {
  lead: Lead;
  twinId: string;
  onClose: () => void;
  onMerged: (kept: Lead) => void;
}) {
  const { message } = App.useApp();
  const [twin, setTwin] = useState<Lead | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The older lead is kept by default - it's usually the one people know.
  const [keptId, setKeptId] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);

  useEffect(() => {
    leadApi
      .getLead(twinId)
      .then((other) => {
        setTwin(other);
        setKeptId(dayjs(other.createdAt).isBefore(dayjs(lead.createdAt)) ? other.id : lead.id);
      })
      .catch((err) => setLoadError(errorMessageFrom(err, "Couldn't load the other lead")));
  }, [twinId, lead.id, lead.createdAt]);

  const pair = twin ? [lead, twin] : [];
  const kept = pair.find((l) => l.id === keptId) ?? null;
  const other = pair.find((l) => l.id !== keptId) ?? null;

  const handleMerge = async () => {
    if (!kept || !other) return;
    setMerging(true);
    try {
      onMerged(await leadApi.mergeLeads(kept.id, other.id));
    } catch (err) {
      message.error(errorMessageFrom(err, "Couldn't merge these leads"));
    } finally {
      setMerging(false);
    }
  };

  return (
    <Modal
      open
      title="Merge duplicate leads"
      okText="Merge"
      onOk={handleMerge}
      okButtonProps={{ disabled: !kept || !other }}
      confirmLoading={merging}
      onCancel={onClose}
      width={640}
      destroyOnHidden
    >
      <Text type="secondary" style={{ display: "block", marginBottom: 14 }}>
        Pick the lead to keep. Everything on the other one (calls, quotes, documents, WhatsApp, history) moves to it,
        and its empty fields are filled in. The other lead is archived, not deleted.
      </Text>

      {loadError ? (
        <Text type="danger">{loadError}</Text>
      ) : !twin ? (
        <div style={{ textAlign: "center", padding: 32 }}>
          <Spin />
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          {pair.map((l) => (
            <LeadChoiceCard key={l.id} lead={l} selected={l.id === keptId} onSelect={() => setKeptId(l.id)} />
          ))}
        </div>
      )}
    </Modal>
  );
}

function LeadChoiceCard({ lead, selected, onSelect }: { lead: Lead; selected: boolean; onSelect: () => void }) {
  const rows: [string, string | null][] = [
    ["Mobile", lead.phone],
    ["Email", lead.email],
    ["Stage", lead.status],
    ["Owner", lead.ownerName],
    ["City", lead.cityName],
    ["Created", dayjs(lead.createdAt).format("D MMM YYYY")],
  ];

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      style={{
        textAlign: "left",
        cursor: "pointer",
        padding: 14,
        borderRadius: appTokens.radius,
        border: `1.5px solid ${selected ? appTokens.primary : appTokens.borderLight}`,
        background: selected ? appTokens.primarySoft : appTokens.surface,
        font: "inherit",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <Text strong style={{ color: appTokens.textPrimary }}>
          {lead.leadNumber ? `#${lead.leadNumber} - ` : ""}
          {lead.fullName}
        </Text>
        <Text style={{ fontSize: 12, fontWeight: 600, color: selected ? appTokens.primary : appTokens.textTertiary, whiteSpace: "nowrap" }}>
          {selected ? "Keep" : "Archive"}
        </Text>
      </div>
      {rows.map(([label, value]) => (
        <div key={label} style={{ display: "flex", gap: 8, fontSize: 13, lineHeight: "22px" }}>
          <Text style={{ color: appTokens.textTertiary, width: 56, flexShrink: 0 }}>{label}</Text>
          <Text style={{ color: appTokens.textSecondary, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {value || "-"}
          </Text>
        </div>
      ))}
    </button>
  );
}
