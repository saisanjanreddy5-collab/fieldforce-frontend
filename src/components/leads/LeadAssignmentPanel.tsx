import { useState } from "react";
import { App, Button, Popover, Select, Skeleton, Tag, Tooltip, Typography } from "antd";
import { ClockCircleOutlined, UserAddOutlined, UserSwitchOutlined } from "@ant-design/icons";
import * as leadApi from "../../api/lead-api";
import type { Lead } from "../../types/lead";
import { useAuth } from "../../context/AuthContext";
import { useHasPermission } from "../../hooks/use-permission";
import { errorMessageFrom } from "../../utils/api-error";
import { SendToFieldAction } from "./SendToFieldAction";
import { FieldAssignDialog } from "./FieldAssignDialog";
import { NextStepSlot } from "./NextStepSlot";
import { candidateOptions, renderCandidateOption } from "./candidate-options";
import { FLC_STAGE, NEW_STAGE, SLC_STAGE } from "../../utils/lead-constants";

const CALLING_TIER_STAGES: Record<string, true> = { [NEW_STAGE]: true, [FLC_STAGE]: true, [SLC_STAGE]: true };

const { Text } = Typography;

interface LeadAssignmentPanelProps {
  lead: Lead;
  // Receives the mutation's own returned lead, so a caller can patch local
  // state directly instead of refetching the whole list/page (same reasoning
  // as CallCenterStageActions' own onChanged).
  onChanged: (updated?: Lead) => void;
  // "nextStep" - Send to Field Sales, the one primary action once a lead is
  // Qualified, rendered next to the stage tag like every other stage's
  // progression button (see CallCenterStageActions). "secondary" -
  // Reassign/Pick up this lead: handing a lead to someone else, never a
  // "move the pipeline forward" action on its own.
  variant: "nextStep" | "secondary";
}

// Admin/Manager-only assignment controls (Send to Field Sales, Reassign/
// Swap), plus the Call Center role's own self-service Pick up this lead - a
// separate panel rather than folded into LeadSnapshot, which stays purely
// presentational by design (see its own file header comment). Nothing here
// renders at all for anyone without at least one of the gating permissions.
//
// Reassign opens in a small anchored popover, deliberately never growing
// inline and pushing the rest of the page down, which is what the previous
// always-expanding-inline-block version did.
export function LeadAssignmentPanel({ lead, onChanged, variant }: LeadAssignmentPanelProps) {
  const { message } = App.useApp();
  const { user } = useAuth();
  const hasPermission = useHasPermission();
  const canSendToField = hasPermission("leads.send_to_field");
  const canReassign = hasPermission("leads.reassign");
  // Self-service pickup, narrower than Reassign above (which hands a lead to
  // ANY eligible person and stays Admin/Manager only) - any Call Center
  // Executive who can already see this lead (New/FLC/SLC, per
  // TIER_TEAMMATE_CLAUSE) can claim it as their own, covering a colleague's
  // leads on a day they're out, without needing the broader Reassign
  // permission. Gated by role here same as the backend route (requireRole,
  // not a new permission row).
  const canClaim = user?.role === "call_center" && CALLING_TIER_STAGES[lead.status] && lead.inOwnerScope && lead.ownerId !== user.id;

  const [reassignOpen, setReassignOpen] = useState(false);
  const [candidates, setCandidates] = useState<leadApi.SwapCandidate[] | null>(null);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [chosenId, setChosenId] = useState<string | undefined>(undefined);
  const [reassigning, setReassigning] = useState(false);
  const [claiming, setClaiming] = useState(false);
  // A lead already in Field Sales is reassigned through the ranked field
  // team (closest, available, least busy first); a Call Center stage lead
  // through the simple picker below.
  const [fieldReassignOpen, setFieldReassignOpen] = useState(false);
  const isCallingStage = Boolean(CALLING_TIER_STAGES[lead.status]);
  // Sent to Field Sales, but nobody covers its pincode or city - an
  // admin/manager picks the person (FieldAssignDialog "assign").
  const [assignOpen, setAssignOpen] = useState(false);
  const waitingForField = Boolean(lead.fieldQueueSince) && lead.ownerRole !== "agent";

  if (variant === "nextStep") {
    if (waitingForField && lead.status === "Qualified") {
      return (
        <NextStepSlot>
          <Tooltip title={`${lead.fieldQueueReason ?? "No field person covers this location"} - a manager will assign someone`}>
            <Tag icon={<ClockCircleOutlined />} color="warning" style={{ margin: 0 }}>
              Waiting for a field person
            </Tag>
          </Tooltip>
          {canReassign && lead.inOwnerScope && (
            <>
              <Button size="small" type="primary" icon={<UserAddOutlined />} onClick={() => setAssignOpen(true)}>
                Assign field person
              </Button>
              <FieldAssignDialog
                lead={lead}
                mode="assign"
                open={assignOpen}
                onClose={() => setAssignOpen(false)}
                onDone={(updated) => {
                  setAssignOpen(false);
                  onChanged(updated);
                }}
              />
            </>
          )}
        </NextStepSlot>
      );
    }
    if (canSendToField && lead.status === "Qualified" && lead.ownerRole !== "agent" && lead.inOwnerScope) {
      return (
        <NextStepSlot>
          <SendToFieldAction lead={lead} size="small" onDone={onChanged} />
        </NextStepSlot>
      );
    }
    return null;
  }

  // variant === "secondary"
  if (!canReassign && !canClaim) return null;

  const handleClaim = async () => {
    setClaiming(true);
    try {
      const updated = await leadApi.claimLead(lead.id);
      message.success("Lead picked up");
      onChanged(updated);
    } catch (err) {
      message.error(errorMessageFrom(err, "Failed to pick up this lead"));
    } finally {
      setClaiming(false);
    }
  };

  const openReassign = (open: boolean) => {
    setReassignOpen(open);
    if (!open) return;
    setChosenId(undefined);
    setCandidatesLoading(true);
    leadApi
      .getSwapCandidates(lead.id)
      .then(setCandidates)
      .catch(() => message.error("Failed to load eligible employees"))
      .finally(() => setCandidatesLoading(false));
  };

  const submitReassign = async () => {
    if (!chosenId) return;
    setReassigning(true);
    try {
      const updated = await leadApi.reassignLead(lead.id, chosenId);
      message.success("Lead reassigned");
      setReassignOpen(false);
      onChanged(updated);
    } catch (err) {
      message.error(errorMessageFrom(err, "Failed to reassign this lead"));
    } finally {
      setReassigning(false);
    }
  };

  const reassignContent = (
    <div style={{ width: 340, maxWidth: "calc(100vw - 32px)", display: "flex", flexDirection: "column", gap: 8 }}>
      <Text type="secondary" style={{ fontSize: 12 }}>
        Any active Call Center Executive can take this lead.
      </Text>
      <Select
        loading={candidatesLoading}
        placeholder="Choose a person"
        value={chosenId}
        onChange={setChosenId}
        showSearch={{ optionFilterProp: "searchText" }}
        notFoundContent={candidatesLoading ? <Skeleton.Input active size="small" /> : "No one eligible"}
        options={candidateOptions(candidates ?? [])}
        optionRender={renderCandidateOption}
        listHeight={280}
      />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <Button size="small" onClick={() => setReassignOpen(false)}>
          Cancel
        </Button>
        <Button size="small" type="primary" loading={reassigning} disabled={!chosenId} onClick={submitReassign}>
          Confirm
        </Button>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      {canReassign && lead.inOwnerScope && !isCallingStage && !waitingForField && (
        <>
          <Button size="small" icon={<UserSwitchOutlined />} onClick={() => setFieldReassignOpen(true)}>
            Reassign
          </Button>
          <FieldAssignDialog
            lead={lead}
            mode="reassign"
            open={fieldReassignOpen}
            onClose={() => setFieldReassignOpen(false)}
            onDone={(updated) => {
              setFieldReassignOpen(false);
              onChanged(updated);
            }}
          />
        </>
      )}
      {canReassign && lead.inOwnerScope && isCallingStage && (
        <Popover
          content={reassignContent}
          open={reassignOpen}
          onOpenChange={openReassign}
          trigger="click"
          placement="bottomRight"
        >
          <Button size="small" icon={<UserSwitchOutlined />}>
            Reassign
          </Button>
        </Popover>
      )}
      {canClaim && (
        <Button size="small" icon={<UserAddOutlined />} loading={claiming} onClick={handleClaim}>
          Pick up this lead
        </Button>
      )}
    </div>
  );
}
