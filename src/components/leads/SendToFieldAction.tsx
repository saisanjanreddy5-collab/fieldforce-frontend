import { useState } from "react";
import { App, Button } from "antd";
import { SendOutlined } from "@ant-design/icons";
import * as leadApi from "../../api/lead-api";
import type { Lead } from "../../types/lead";
import { errorMessageFrom } from "../../utils/api-error";
import { LeadLocationPrompt } from "./LeadLocationPrompt";

interface SendToFieldActionProps {
  lead: Lead;
  size?: "small" | "middle";
  // Receives the mutation's own returned lead, so a caller can patch local
  // state directly instead of refetching the whole list/page.
  onDone: (updated?: Lead) => void;
}

// Send to Field Sales - one click, no picking: the lead goes straight to the
// closest available field person (pincode, then city; fewest open leads,
// round robin between equals), and the toast says who and why. If nobody
// covers the pincode or city it waits for an admin/manager instead. A lead
// with no city is asked for its location first - without it there's no way
// to find the right person.
export function SendToFieldAction({ lead, size = "middle", onDone }: SendToFieldActionProps) {
  const { message } = App.useApp();
  const [askLocation, setAskLocation] = useState(false);
  const [sending, setSending] = useState(false);

  const send = async (target: Lead) => {
    setSending(true);
    try {
      const { lead: updated, assignment } = await leadApi.sendToField(target.id);
      if (assignment.status === "assigned") {
        message.success({ content: `Sent to ${assignment.ownerName} - ${assignment.reason}`, duration: 5 });
      } else {
        message.warning({ content: `${assignment.reason} - it's waiting for a manager to assign a field person`, duration: 6 });
      }
      onDone(updated);
    } catch (err) {
      message.error(errorMessageFrom(err, "Couldn't send this lead to Field Sales"));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Button
        size={size}
        type="primary"
        icon={<SendOutlined />}
        loading={sending}
        onClick={() => (lead.districtId ? send(lead) : setAskLocation(true))}
      >
        Send to Field Sales
      </Button>
      <LeadLocationPrompt
        lead={lead}
        open={askLocation}
        actionLabel="send this lead to Field Sales"
        onCancel={() => setAskLocation(false)}
        onSaved={(updated) => {
          setAskLocation(false);
          onDone(updated);
          void send(updated);
        }}
      />
    </>
  );
}
