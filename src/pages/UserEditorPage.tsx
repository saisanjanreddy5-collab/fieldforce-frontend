import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { isAxiosError } from "axios";
import { Alert, App, Avatar, Button, Dropdown, Form, Input, Result, Select, Skeleton, Tabs, Tag, Tooltip, Typography } from "antd";
import { ArrowLeftOutlined, EditOutlined, ExportOutlined, MoreOutlined, RightOutlined } from "@ant-design/icons";
import * as userApi from "../api/user-api";
import * as levelApi from "../api/level-api";
import type { CreateUserPayload, TeamMember, UserStatus } from "../types/user";
import type { Level } from "../types/level";
import { useHasPermission } from "../hooks/use-permission";
import { ladderIndex, reportingSubtreeIds, SPAN_WARNING_THRESHOLD } from "../utils/level-format";
import { initials } from "../utils/lead-format";
import { roleLabel } from "../utils/format";
import { avatarGradient } from "../utils/design-system";
import { STATUS_COLORS, STATUS_OPTIONS } from "../utils/user-status";
import { errorMessageFrom } from "../utils/api-error";
import {
  EMPTY_SELECTION,
  selectionFromTerritories,
  territoriesFromSelection,
  type TerritorySelection,
} from "../utils/territory-selection";
import { TerritoryPicker } from "../components/users/TerritoryPicker";
import { ResetPasswordModal } from "../components/ResetPasswordModal";

const { Text } = Typography;

const LIST_PATH = "/sales-force-management";
const personPath = (id: string) => `${LIST_PATH}/people/${id}`;

interface FormValues {
  name: string;
  email: string;
  password: string;
  employeeCode: string;
  mobile: string;
  status?: UserStatus;
  levelId?: string;
  managerId?: string;
  territory?: TerritorySelection;
}

type TabKey = "details" | "territory";

// A mobile as its last 10 digits ("+91 98xxx xxxxx" = "98xxxxxxxx").
const lastTen = (mobile: string | null | undefined) => (mobile ?? "").replace(/\D/g, "").slice(-10);

// Seniority by access tier - used to pick possible managers for people
// with no Level set.
const TIER_RANK: Record<string, number> = { admin: 0, manager: 1, agent: 2, call_center: 2 };

const formValuesOf = (user: TeamMember): Partial<FormValues> => ({
  name: user.name,
  employeeCode: user.employeeCode ?? undefined,
  mobile: user.mobile ?? undefined,
  status: user.status,
  levelId: user.levelId ?? undefined,
  managerId: user.managerId ?? undefined,
  territory: selectionFromTerritories(user.territories ?? []),
});

function StatusPill({ status }: { status: UserStatus }) {
  return (
    <span className="rec-pill" style={{ background: STATUS_COLORS[status]?.bg, color: STATUS_COLORS[status]?.color }}>
      {STATUS_OPTIONS.find((s) => s.value === status)?.label ?? status}
    </span>
  );
}

// One person, shown as information (avatar, name, role) - clicking it does
// nothing. Opening their record is a separate, deliberate action: the ↗
// button that appears on hover / keyboard focus (always shown on touch
// screens), labelled with whose record it opens.
function PersonChip({
  name,
  sub,
  self,
  onOpen,
}: {
  name: string;
  sub?: string | null;
  self?: boolean;
  onOpen?: () => void;
}) {
  return (
    <div className={`rec-person${self ? " rec-person--self" : ""}`}>
      <Avatar size={28} style={{ background: avatarGradient(name), fontSize: 11, fontWeight: 600, flexShrink: 0 }}>
        {initials(name)}
      </Avatar>
      <span className="rec-person__text">
        <span className="rec-person__name">{name}</span>
        {sub && <span className="rec-person__sub">{sub}</span>}
      </span>
      {onOpen && (
        <Tooltip title={`Open ${name}'s record`} placement="left" mouseEnterDelay={0.3}>
          <button type="button" className="rec-person__open" aria-label={`Open ${name}'s record`} onClick={onOpen}>
            <ExportOutlined />
          </button>
        </Tooltip>
      )}
    </div>
  );
}

// A read-only field: label over value, with a pencil on hover that switches
// the record into edit mode (Salesforce-style inline edit).
function ReadField({ label, children, onEdit }: { label: string; children: React.ReactNode; onEdit?: () => void }) {
  return (
    <div className={`rec-field${onEdit ? " rec-field--editable" : ""}`} onDoubleClick={onEdit}>
      <div className="rec-field__label">{label}</div>
      <div className="rec-field__value">{children}</div>
      {onEdit && (
        <button type="button" className="rec-field__edit" aria-label={`Edit ${label}`} onClick={onEdit}>
          <EditOutlined />
        </button>
      )}
    </div>
  );
}

const empty = <span className="rec-empty">—</span>;

function RecSection({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <section className="rec-section">
      <button type="button" className="rec-section__head" aria-expanded={open} onClick={onToggle}>
        <RightOutlined className="rec-section__chevron" rotate={open ? 90 : 0} />
        {title}
      </button>
      {open && <div className="rec-grid">{children}</div>}
    </section>
  );
}

// One person as a CRM record (/sales-force-management/people/<id>, or /new):
// a highlights bar of key facts, Details and Territory tabs with inline
// editing, and the reporting chain + direct reports alongside.
export default function UserEditorPage() {
  const { userId } = useParams<{ userId: string }>();
  const isNew = !userId || userId === "new";
  const navigate = useNavigate();
  const hasPermission = useHasPermission();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<FormValues>();

  const [users, setUsers] = useState<TeamMember[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  // Whether the territory was changed by hand on this record. A ref, so the
  // territory check reads the latest value. Locations replace the person's
  // pincodes, so they are only validated and sent when actually changed.
  const territoryChanged = useRef(false);
  const [editingDetails, setEditingDetails] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("details");
  const [closedSections, setClosedSections] = useState<Set<string>>(new Set());
  const [resettingPassword, setResettingPassword] = useState(false);

  const user = isNew ? null : users.find((u) => u.id === userId) ?? null;
  const editing = isNew || editingDetails;
  const canEdit = hasPermission(isNew ? "users.create" : "users.update");

  const levelIdWatch = Form.useWatch("levelId", form);
  const managerIdWatch = Form.useWatch("managerId", form);
  const nameWatch = Form.useWatch("name", form);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [u, l] = await Promise.all([userApi.listUsers(), levelApi.listLevels()]);
      setUsers(u);
      setLevels(l);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Fresh form, read mode and the Details tab for each person opened.
  useEffect(() => {
    if (loading) return;
    form.resetFields();
    if (user) {
      form.setFieldsValue(formValuesOf(user));
    } else if (isNew) {
      form.setFieldsValue({ status: "active", territory: EMPTY_SELECTION });
      userApi.getNextEmployeeCode().then((code) => form.setFieldValue("employeeCode", code)).catch(() => undefined);
    }
    setDirty(false);
    territoryChanged.current = false;
    setEditingDetails(false);
    setActiveTab("details");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, userId]);

  // Closing the browser tab with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const levelOf = useCallback((id: string | null | undefined) => levels.find((l) => l.id === id), [levels]);
  const levelLabel = (l: Level | undefined) => (l ? `L${ladderIndex(l, levels)} · ${l.name}` : undefined);

  // Access tier: the picked Level's (while editing), else the saved one's,
  // else the role on the account.
  const effectiveLevel = levelOf(editing ? levelIdWatch : user?.levelId);
  const tier = effectiveLevel?.securityTier ?? user?.role;
  const isField = tier === "agent";
  const isAdminLevel = tier === "admin";
  const legacyPincodes = user && (user.territories ?? []).length === 0 ? user.pincodes : [];

  const ownTeam = useMemo(() => (user ? reportingSubtreeIds(users, user.id) : new Set<string>()), [users, user]);
  const directReports = useMemo(() => (user ? users.filter((u) => u.managerId === user.id) : []), [users, user]);
  const reportCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of users) if (u.managerId) counts.set(u.managerId, (counts.get(u.managerId) ?? 0) + 1);
    return counts;
  }, [users]);

  // Who can be their manager: active, outside their own team, above the
  // picked level.
  // Admins can manage anyone. Otherwise someone qualifies by being higher
  // on the ladder - and when either of the two has no Level set, by their
  // access tier instead (admin > manager > field / call center), so people
  // saved without a Level are never left out.
  const managerCandidates = isAdminLevel
    ? []
    : users.filter((u) => {
        if (ownTeam.has(u.id) || !u.isActive || u.id === user?.id) return false;
        if (u.role === "admin") return true;
        if (!tier) return true;
        const uLevel = levelOf(u.levelId);
        if (uLevel && effectiveLevel) return uLevel.sortOrder < effectiveLevel.sortOrder;
        return (TIER_RANK[u.role] ?? 9) < (TIER_RANK[tier] ?? 9);
      });
  const currentManagerId = editing ? managerIdWatch : user?.managerId;
  const manager = isAdminLevel ? undefined : users.find((u) => u.id === currentManagerId);

  // The chain above them, top-most first (guarded against a loop).
  const chain = useMemo(() => {
    const out: TeamMember[] = [];
    const seen = new Set<string>();
    let next = manager;
    while (next && !seen.has(next.id) && out.length < 12) {
      seen.add(next.id);
      out.unshift(next);
      const parentId: string | null = next.managerId;
      next = users.find((u) => u.id === parentId);
    }
    return out;
  }, [manager, users]);

  const guard = (go: () => void) => {
    if (!dirty) return go();
    modal.confirm({
      title: "Discard unsaved changes?",
      content: "What you changed on this record will be lost.",
      okText: "Discard",
      okButtonProps: { danger: true },
      cancelText: "Keep editing",
      onOk: go,
    });
  };

  // Checks, while typing, that an email / mobile isn't already someone
  // else's - so the clash shows on the field, not as a failed Create.
  // Format problems are left to the field's own rules; an unchanged mobile
  // and a failed lookup never block (the server re-checks on save).
  const availabilityRule = (field: "email" | "mobile") => ({
    validator: async (_: unknown, value?: string) => {
      const v = value?.trim();
      if (!v) return;
      if (field === "mobile" && user && lastTen(v) === lastTen(user.mobile)) return;
      let result: userApi.AccountAvailability;
      try {
        result = await userApi.checkAvailability({ [field]: v, excludeUserId: user?.id });
      } catch {
        return;
      }
      const hit = result[field];
      if (hit.taken) {
        throw new Error(
          field === "email"
            ? `${hit.takenBy} already has an account with this email - use a different one`
            : `${hit.takenBy} already uses this mobile number - each person needs their own`
        );
      }
    },
  });

  // Their role line: designation, else level, else access tier - never blank.
  const roleOf = (p: TeamMember) => p.designation || levelOf(p.levelId)?.name || roleLabel(p.role);
  // Going to someone else's record - asks first if this one has unsaved changes.
  const openRecord = (p: TeamMember) => guard(() => navigate(personPath(p.id)));

  const startEditing = () => {
    if (!canEdit) return;
    setEditingDetails(true);
    setActiveTab("details");
  };

  const cancel = () => {
    if (isNew) return guard(() => navigate(LIST_PATH));
    guard(() => {
      form.resetFields();
      if (user) form.setFieldsValue(formValuesOf(user));
      setEditingDetails(false);
      setDirty(false);
      territoryChanged.current = false;
    });
  };

  const handleSubmit = async (submitted: FormValues) => {
    // antd only hands over the fields on screen - a save from the Territory
    // tab would otherwise send no manager and clear it. The whole record
    // (filled in on load) is what gets saved.
    const values: FormValues = { ...(form.getFieldsValue(true) as FormValues), ...submitted };
    setSaving(true);
    try {
      // Locations replace the person's pincodes, so they're only sent when
      // actually changed - an untouched record keeps what is saved
      // (including pincodes typed before locations existed).
      const sendTerritory = isField && (isNew || territoryChanged.current);
      const shared = {
        name: values.name,
        managerId: isAdminLevel ? "" : values.managerId ?? "",
        mobile: values.mobile,
        employeeCode: values.employeeCode,
        status: values.status,
        levelId: values.levelId,
        territories: sendTerritory ? territoriesFromSelection(values.territory ?? EMPTY_SELECTION) : undefined,
      };
      if (user) {
        await userApi.updateUser(user.id, shared);
        message.success("Saved");
        await load();
        setEditingDetails(false);
        setDirty(false);
        territoryChanged.current = false;
      } else {
        const payload: CreateUserPayload = { email: values.email, password: values.password, ...shared };
        const created = await userApi.createUser(payload);
        message.success(`${created.name} created`);
        setDirty(false);
        territoryChanged.current = false;
        // Loaded first, so the record page never looks for them before
        // they're in the list.
        await load();
        navigate(personPath(created.id), { replace: true });
      }
    } catch (err) {
      const text = errorMessageFrom(err, isNew ? "Couldn't create this person" : "Couldn't save changes");
      // A clash the server caught (e.g. the email was taken meanwhile) goes
      // on the field it's about, not only in a toast.
      const field = isAxiosError<{ errors?: { field?: string } }>(err) ? err.response?.data.errors?.field : undefined;
      if (field === "email" || field === "mobile") {
        setActiveTab("details");
        setEditingDetails(true);
        form.setFields([{ name: field, errors: [text] }]);
        setTimeout(() => form.scrollToField(field, { behavior: "smooth", block: "center" }), 50);
      }
      message.error(text);
    } finally {
      setSaving(false);
    }
  };

  const toggleAccess = async () => {
    if (!user) return;
    try {
      await userApi.updateUser(user.id, { isActive: !user.isActive });
      message.success(user.isActive ? "Login access disabled" : "Login access enabled");
      await load();
    } catch (err) {
      message.error(errorMessageFrom(err, "Failed to update login access"));
    }
  };

  if (!canEdit && isNew) {
    return <Result status="403" title="No access" subTitle="You don't have permission to create people." extra={<Button onClick={() => navigate(LIST_PATH)}>Back to people</Button>} />;
  }
  if (loadFailed) {
    return <Result status="error" title="Couldn't load this record" extra={<Button type="primary" onClick={load}>Try again</Button>} />;
  }
  if (!loading && !isNew && !user) {
    return <Result status="404" title="Person not found" subTitle="They may have been removed." extra={<Button onClick={() => navigate(LIST_PATH)}>Back to people</Button>} />;
  }

  const displayName = (editing ? nameWatch?.trim() : undefined) || user?.name || "New person";
  const showSaveBar = isNew || editingDetails || dirty;
  const toggleSection = (key: string) =>
    setClosedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const moreItems = user
    ? [
        ...(hasPermission("users.update")
          ? [
              user.isActive
                ? {
                    key: "disable",
                    label: "Disable login",
                    danger: true,
                    onClick: () =>
                      modal.confirm({
                        title: `Disable login for ${user.name}?`,
                        content: "They won't be able to log in until access is enabled again (an open session ends within 15 minutes).",
                        okText: "Disable login",
                        okButtonProps: { danger: true },
                        onOk: toggleAccess,
                      }),
                  }
                : { key: "enable", label: "Enable login", onClick: toggleAccess },
            ]
          : []),
        ...(hasPermission("users.reset_password") ? [{ key: "reset", label: "Reset password", onClick: () => setResettingPassword(true) }] : []),
      ]
    : [];

  const managerOptions = [
    ...managerCandidates,
    // A current manager stays visible even if no longer a candidate.
    ...(manager && !managerCandidates.some((c) => c.id === manager.id) ? [manager] : []),
  ].map((u) => ({ value: u.id, label: u.name, searchText: `${u.name} ${u.designation ?? ""} ${u.email}`, person: u }));

  const editHandler = canEdit ? startEditing : undefined;

  const details = (
    <>
      <RecSection title="Identity" open={!closedSections.has("identity")} onToggle={() => toggleSection("identity")}>
        {editing ? (
          <>
            <Form.Item name="name" label="Full name" rules={[{ required: true, whitespace: true, message: "Enter their full name" }]}>
              <Input placeholder="e.g. Neha Sharma" autoComplete="off" />
            </Form.Item>
            <Form.Item
              name="employeeCode"
              label="Employee code"
              rules={isNew ? [{ required: true, message: "Employee code is required" }] : []}
              tooltip={isNew ? "Assigned automatically - the next code in sequence" : undefined}
            >
              <Input disabled={isNew} placeholder={isNew ? "Assigning…" : "e.g. EMP-041"} />
            </Form.Item>
            {isNew ? (
              <Form.Item
                name="email"
                label="Work email"
                hasFeedback
                validateFirst
                validateDebounce={400}
                rules={[
                  { required: true, whitespace: true, message: "Enter their work email" },
                  { type: "email", message: "Enter a valid email" },
                  availabilityRule("email"),
                ]}
              >
                <Input placeholder="neha.sharma@company.com" autoComplete="off" />
              </Form.Item>
            ) : (
              <ReadField label="Work email">{user?.email}</ReadField>
            )}
            <Form.Item
              name="mobile"
              label="Mobile"
              extra="The Call button rings this number first."
              hasFeedback
              validateFirst
              validateDebounce={400}
              rules={[
                ...(isNew ? [{ required: true, message: "Enter their mobile number" }] : []),
                { pattern: /^(\+91[\s-]?)?\d{10}$/, message: "Enter a valid 10-digit mobile number" },
                availabilityRule("mobile"),
              ]}
            >
              <Input placeholder="e.g. +91 98xxx xxxxx" maxLength={14} inputMode="tel" />
            </Form.Item>
            {isNew && (
              <Form.Item name="password" label="Password" rules={[{ required: true, message: "Set a password" }, { min: 8, message: "At least 8 characters" }]}>
                <Input.Password placeholder="At least 8 characters" autoComplete="new-password" />
              </Form.Item>
            )}
            <Form.Item name="status" label="Status">
              <Select options={STATUS_OPTIONS} />
            </Form.Item>
          </>
        ) : (
          user && (
            <>
              <ReadField label="Full name" onEdit={editHandler}>{user.name}</ReadField>
              <ReadField label="Employee code" onEdit={editHandler}>{user.employeeCode ?? empty}</ReadField>
              <ReadField label="Work email">
                <a href={`mailto:${user.email}`}>{user.email}</a>
              </ReadField>
              <ReadField label="Mobile" onEdit={editHandler}>
                {user.mobile ? <a href={`tel:${user.mobile.replace(/\s/g, "")}`}>{user.mobile}</a> : empty}
              </ReadField>
              <ReadField label="Status" onEdit={editHandler}>
                <StatusPill status={user.status} />
              </ReadField>
              <ReadField label="Login">{user.isActive ? "Can log in" : <span className="rec-danger-text">Disabled</span>}</ReadField>
            </>
          )
        )}
      </RecSection>

      <RecSection title="Position" open={!closedSections.has("position")} onToggle={() => toggleSection("position")}>
        {editing ? (
          <>
            <Form.Item name="levelId" label="Level" tooltip="Their position on the ladder - also sets their access tier" rules={isNew ? [{ required: true, message: "Pick a level" }] : []}>
              <Select
                placeholder="Select a level"
                showSearch={{ optionFilterProp: "label" }}
                options={levels
                  .filter((l) => !l.isArchived || l.id === user?.levelId)
                  .map((l) => ({ value: l.id, label: `${levelLabel(l)}${l.isArchived ? " (archived)" : ""}` }))}
              />
            </Form.Item>
            <Form.Item
              name="managerId"
              label="Reports to"
              extra={isAdminLevel ? "Admins sit at the top of the org - they don't report to anyone." : undefined}
              rules={isNew && !isAdminLevel && managerCandidates.length > 0 ? [{ required: true, message: "Pick who they report to" }] : []}
            >
              <Select
                allowClear
                disabled={isAdminLevel}
                placeholder={isAdminLevel ? "No one" : managerCandidates.length === 0 ? "No one above this level yet" : "Search people…"}
                showSearch={{ optionFilterProp: "searchText" }}
                options={managerOptions}
                optionRender={(option) => {
                  const p = option.data.person as TeamMember;
                  const span = reportCounts.get(p.id) ?? 0;
                  return (
                    <div className="rec-option">
                      <Avatar size={24} style={{ background: avatarGradient(p.name), fontSize: 10, fontWeight: 600, flexShrink: 0 }}>
                        {initials(p.name)}
                      </Avatar>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="rec-option__name">{p.name}</div>
                        <div className="rec-option__sub">{roleOf(p)}</div>
                      </div>
                      {span > SPAN_WARNING_THRESHOLD && <Tag color="gold" style={{ margin: 0 }}>{span} reports</Tag>}
                    </div>
                  );
                }}
              />
            </Form.Item>
          </>
        ) : (
          user && (
            <>
              <ReadField label="Level" onEdit={editHandler}>{levelLabel(levelOf(user.levelId)) ?? empty}</ReadField>
              <ReadField label="Reports to" onEdit={editHandler}>
                {manager ? (
                  <PersonChip name={manager.name} sub={roleOf(manager)} onOpen={() => openRecord(manager)} />
                ) : (
                  <span className="rec-empty">No one - top of the hierarchy</span>
                )}
              </ReadField>
              <ReadField label="Designation">{user.designation ?? levelOf(user.levelId)?.name ?? roleLabel(user.role)}</ReadField>
              <ReadField label="Access tier">{roleLabel(user.role)}</ReadField>
            </>
          )
        )}
      </RecSection>
    </>
  );

  const territoryTab = (
    <div className="rec-territory">
      {legacyPincodes.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={`Covers pincodes typed in by hand earlier: ${legacyPincodes.join(", ")}`}
          description="Pick their states, cities and areas below - saving them replaces those pincodes."
        />
      )}
      <Form.Item
        name="territory"
        noStyle
        rules={[
          {
            // Checked when creating someone, or when their territory is
            // being changed - an unrelated edit (say, their mobile) never
            // gets blocked by it.
            validator: async (_, value: TerritorySelection | undefined) => {
              if (!isNew && !territoryChanged.current) return;
              if ((value?.states.length ?? 0) > 0) return;
              throw new Error("Pick at least one state - a field person with no territory never gets a lead");
            },
          },
        ]}
      >
        <TerritoryPicker required={isNew} />
      </Form.Item>
      <Form.Item shouldUpdate noStyle>
        {() => {
          const errors = form.getFieldError("territory");
          return errors.length > 0 ? <Alert type="error" showIcon title={errors[0]} style={{ marginTop: 4 }} /> : null;
        }}
      </Form.Item>
    </div>
  );

  return (
    <div className="rec-page">
      <header className="rec-highlights">
        <button type="button" className="rec-crumb" onClick={() => guard(() => navigate(LIST_PATH))}>
          <ArrowLeftOutlined /> People
        </button>
        <div className="rec-highlights__main">
          <Avatar size={52} style={{ background: avatarGradient(displayName), fontWeight: 600, fontSize: 18, flexShrink: 0 }}>
            {initials(displayName)}
          </Avatar>
          <div className="rec-highlights__title">
            <div className="rec-type">{isNew ? "New person" : "Person"}</div>
            <div className="rec-name-row">
              <h1 className="rec-name">{loading && !isNew ? <Skeleton.Input active size="small" style={{ width: 220 }} /> : displayName}</h1>
              {user && <StatusPill status={user.status} />}
              {user && !user.isActive && <span className="rec-pill rec-pill--muted">Login disabled</span>}
            </div>
          </div>
          {!isNew && user && (
            <div className="rec-highlights__actions">
              {canEdit && !editingDetails && (
                <Button icon={<EditOutlined />} onClick={startEditing}>
                  Edit
                </Button>
              )}
              {moreItems.length > 0 && (
                <Dropdown menu={{ items: moreItems }} trigger={["click"]} placement="bottomRight">
                  <Button icon={<MoreOutlined />} aria-label="More actions" />
                </Dropdown>
              )}
            </div>
          )}
        </div>
        {!isNew && user && (
          <dl className="rec-facts">
            <div>
              <dt>Level</dt>
              <dd>{levelLabel(levelOf(user.levelId)) ?? "—"}</dd>
            </div>
            <div>
              <dt>Reports to</dt>
              <dd>{users.find((u) => u.id === user.managerId)?.name ?? "—"}</dd>
            </div>
            <div>
              <dt>Mobile</dt>
              <dd>{user.mobile ?? "—"}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd title={user.email}>{user.email}</dd>
            </div>
            <div>
              <dt>Employee code</dt>
              <dd>{user.employeeCode ?? "—"}</dd>
            </div>
          </dl>
        )}
      </header>

      {loading ? (
        <div className="rec-body">
          <div className="rec-card">
            <Skeleton active paragraph={{ rows: 8 }} />
          </div>
          <div className="rec-card">
            <Skeleton active paragraph={{ rows: 4 }} />
          </div>
        </div>
      ) : (
        <div className={`rec-body rec-enter${activeTab === "territory" ? " rec-body--wide" : ""}`}>
          {/* Territory gets the full width - its boxes hold long lists of
              chips - so the side panel steps aside on that tab. */}
          <Form<FormValues>
            form={form}
            layout="vertical"
            className="rec-card rec-main"
            onFinish={handleSubmit}
            onValuesChange={(changed) => {
              setDirty(true);
              if ("territory" in changed) territoryChanged.current = true;
            }}
            onFinishFailed={({ errorFields }) => {
              const onTerritory = errorFields.length > 0 && errorFields.every((f) => f.name[0] === "territory");
              setActiveTab(onTerritory ? "territory" : "details");
              if (!onTerritory) {
                setEditingDetails(true);
                const first = errorFields.find((f) => f.name[0] !== "territory")?.name;
                if (first) setTimeout(() => form.scrollToField(first, { behavior: "smooth", block: "center" }), 50);
              }
            }}
          >
            <Tabs
              activeKey={activeTab}
              onChange={(k) => setActiveTab(k as TabKey)}
              className="rec-tabs"
              items={[
                { key: "details", label: "Details", children: details },
                // Built even before it's opened, so its "pick at least one
                // state" check runs on save and can bring you to this tab.
                ...(isField ? [{
                        key: "territory",
                        // Required for a new field person - marked like a required field.
                        label: isNew ? (
                          <span>
                            Territory <span className="rec-required" aria-label="required">*</span>
                          </span>
                        ) : (
                          "Territory"
                        ),
                        children: territoryTab,
                        forceRender: true,
                      }] : []),
              ]}
            />
          </Form>

          {activeTab !== "territory" && (
            <aside className="rec-side">
              <div className="rec-card">
                <div className="rec-card__title">Reporting chain</div>
                <Text type="secondary" className="rec-card__summary">
                  {chain.length === 0
                    ? isAdminLevel || (!isNew && !manager)
                      ? "Top of the hierarchy - reports to no one."
                      : "Pick who they report to - the chain shows here."
                    : chain.length === 1
                      ? `Reports directly to ${chain[0].name}.`
                      : `${chain.length} levels below ${chain[0].name}.`}
                </Text>
                <ol className="rec-chain" aria-label="Reporting chain, top first">
                  {chain.map((p) => (
                    <li key={p.id}>
                      <PersonChip name={p.name} sub={roleOf(p)} onOpen={() => openRecord(p)} />
                    </li>
                  ))}
                  <li>
                    <PersonChip
                      name={displayName}
                      sub={effectiveLevel?.name ?? (user ? roleOf(user) : undefined)}
                      self
                    />
                  </li>
                </ol>
              </div>
  
              {!isNew && (
                <div className="rec-card">
                  <div className="rec-card__title">
                    Direct reports <span className="rec-count">{directReports.length}</span>
                  </div>
                  {directReports.length === 0 ? (
                    <Text type="secondary" className="rec-card__summary">
                      No one reports to {displayName}.
                    </Text>
                  ) : (
                    // Everyone, not a cut-off "+N more" - the list scrolls.
                    <ul className="rec-reports" aria-label={`People who report to ${displayName}`}>
                      {directReports.map((p) => (
                        <li key={p.id}>
                          <PersonChip name={p.name} sub={roleOf(p)} onOpen={() => openRecord(p)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </aside>
          )}
        </div>
      )}

      {showSaveBar && !loading && (
        <div className="rec-savebar" role="region" aria-label="Save changes">
          <span className="rec-savebar__hint">
            {isNew ? "Fill in their details, position and territory" : dirty ? "You have unsaved changes" : "Editing - make your changes, then save"}
          </span>
          <Button onClick={cancel}>Cancel</Button>
          <Button type="primary" loading={saving} onClick={() => form.submit()} disabled={!isNew && !dirty}>
            {isNew ? "Create person" : "Save"}
          </Button>
        </div>
      )}

      <ResetPasswordModal user={resettingPassword ? user : null} onClose={() => setResettingPassword(false)} />
    </div>
  );
}
