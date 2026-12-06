import { useEffect, useState } from "react";
import { App, Form, Modal, Typography } from "antd";
import * as leadApi from "../../api/lead-api";
import type { Lead } from "../../types/lead";
import { errorMessageFrom, fieldErrorsFrom } from "../../utils/api-error";
import { LeadLocationInput, leadLocationRule, locationPayload, type LeadLocationValue } from "./LeadLocationInput";

const { Text } = Typography;

// "Add the location first": shown when an action needs the lead's city
// (Mark Qualified, Send to Field Sales) and it hasn't got one. Saves the
// location to the lead, then hands the updated lead back so the action can
// carry on - instead of a dead-end error.
export function LeadLocationPrompt({
  lead,
  open,
  actionLabel,
  reason = "it's what finds the right field person",
  onCancel,
  onSaved,
}: {
  lead: Lead;
  open: boolean;
  // What happens next, e.g. "mark this lead Qualified".
  actionLabel: string;
  // Why the location is needed (shown after the action).
  reason?: string;
  onCancel: () => void;
  onSaved: (updated: Lead) => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{ location: LeadLocationValue }>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue({
      location: {
        pincode: lead.pincode ?? undefined,
        areaId: lead.areaId ?? undefined,
        districtId: lead.districtId ?? undefined,
        stateId: lead.stateId ?? undefined,
      },
    });
  }, [open, lead, form]);

  const save = async ({ location }: { location: LeadLocationValue }) => {
    setSaving(true);
    try {
      const updated = await leadApi.updateLeadLocation(lead.id, locationPayload(location));
      onSaved(updated);
    } catch (err) {
      const fieldErrors = fieldErrorsFrom(err);
      const first = fieldErrors && Object.values(fieldErrors)[0]?.[0];
      if (first) form.setFields([{ name: "location", errors: [first] }]);
      message.error(first ?? errorMessageFrom(err, "Couldn't save the location"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Add the lead's location"
      okText="Save and continue"
      onOk={() => form.submit()}
      confirmLoading={saving}
      onCancel={onCancel}
      destroyOnHidden
      width={560}
    >
      <Text type="secondary" style={{ display: "block", marginBottom: 14 }}>
        The city is needed to {actionLabel} - {reason}. The pincode fills it in.
      </Text>
      <Form form={form} layout="vertical" onFinish={save} requiredMark={false}>
        <Form.Item name="location" rules={[leadLocationRule(true)]} style={{ marginBottom: 0 }}>
          <LeadLocationInput />
        </Form.Item>
      </Form>
    </Modal>
  );
}
