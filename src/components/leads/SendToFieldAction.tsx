import { useState } from "react";
import { Button } from "antd";
import { SendOutlined } from "@ant-design/icons";
import type { Lead } from "../../types/lead";
import { FieldAssignDialog } from "./FieldAssignDialog";
import { LeadLocationPrompt } from "./LeadLocationPrompt";

interface SendToFieldActionProps {
  lead: Lead;
  size?: "small" | "middle";
  // Receives the mutation's own returned lead, so a caller can patch local
  // state directly instead of refetching the whole list/page.
  onDone: (updated?: Lead) => void;
}

// Send to Field Sales: opens the ranked field team with the best match
// pre-selected (FieldAssignDialog). A lead with no city is asked for its
// location first - without it there's no way to find the right person.
export function SendToFieldAction({ lead, size = "middle", onDone }: SendToFieldActionProps) {
  const [current, setCurrent] = useState(lead);
  const [step, setStep] = useState<"idle" | "location" | "assign">("idle");

  const start = () => {
    setCurrent(lead);
    setStep(lead.districtId ? "assign" : "location");
  };

  return (
    <>
      <Button size={size} type="primary" icon={<SendOutlined />} onClick={start}>
        Send to Field Sales
      </Button>
      <LeadLocationPrompt
        lead={current}
        open={step === "location"}
        actionLabel="send this lead to Field Sales"
        onCancel={() => setStep("idle")}
        onSaved={(updated) => {
          setCurrent(updated);
          onDone(updated);
          setStep("assign");
        }}
      />
      <FieldAssignDialog
        lead={current}
        mode="send"
        open={step === "assign"}
        onClose={() => setStep("idle")}
        onDone={(updated) => {
          setStep("idle");
          onDone(updated);
        }}
      />
    </>
  );
}
