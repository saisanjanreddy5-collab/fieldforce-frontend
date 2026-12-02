import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { App, Avatar, Button, Dropdown, Input, Space, Table, Tag, Typography } from "antd";
import { MoreOutlined, PlusOutlined } from "@ant-design/icons";
import * as userApi from "../api/user-api";
import * as salesTeamApi from "../api/sales-team-api";
import * as officeApi from "../api/office-api";
import * as levelApi from "../api/level-api";
import type { TeamMember } from "../types/user";
import type { Zone } from "../types/sales-team";
import type { Office } from "../types/office";
import type { Level } from "../types/level";
import { initials } from "../utils/lead-format";
import { roleLabel } from "../utils/format";
import { errorMessageFrom } from "../utils/api-error";
import { useHasPermission } from "../hooks/use-permission";
import { OfficesCard } from "../components/OfficesCard";
import { LevelsCard } from "../components/LevelsCard";
import { PermissionsCard } from "../components/PermissionsCard";
import { RolesAccessCard } from "../components/RolesAccessCard";
import { OrgChartCard } from "../components/OrgChartCard";
import { ReportingLinesCard } from "../components/ReportingLinesCard";
import { ApprovalBandsCard } from "../components/ApprovalBandsCard";
import { TestAccessAsModal } from "../components/TestAccessAsModal";
import { ResetPasswordModal } from "../components/ResetPasswordModal";
import { STATUS_COLORS, STATUS_OPTIONS } from "../utils/user-status";
import { appTokens, avatarGradient } from "../utils/design-system";
import { ListPagination } from "../components/ListPagination";
import { usePagination } from "../hooks/use-pagination";
import { useLiveRefresh } from "../hooks/use-live-refresh";

const { Title, Text } = Typography;

type TabKey =
  | "people"
  | "offices"
  | "permissions"
  | "orgChart"
  | "levelsAxes"
  | "rolesAccess"
  | "reportingLines"
  | "approvalBands";

export default function SalesForceManagementPage() {
  const hasPermission = useHasPermission();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const [users, setUsers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [zones, setZones] = useState<Zone[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [search, setSearch] = useState("");
  const [testAccessOpen, setTestAccessOpen] = useState(false);
  const [resettingPasswordUser, setResettingPasswordUser] = useState<TeamMember | null>(null);

  const load = (quiet = false) => {
    if (!quiet) setLoading(true);
    userApi
      .listUsers()
      .then(setUsers)
      .catch(() => message.error("Failed to load team members"))
      .finally(() => setLoading(false));
  };
  // Live: people added, edited, moved or deactivated by another admin show at once.
  useLiveRefresh(["users", "levels", "offices", "sales-teams", "delegations", "scheduled-transfers", "user-permission-overrides"], () => {
    if (hasPermission("users.view")) load(true);
  });

  // Each fetch here is gated behind the same permission that already
  // decides whether its corresponding tab even renders (People ->
  // users.view). App.tsx's route Gate
  // only checks that the user holds at least one of this page's tab
  // permissions, so someone who can open the page may still lack any given
  // tab's - firing every fetch unconditionally threw 403s and an unexplained
  // "Failed to load team members" toast for content never shown anyway.
  useEffect(() => {
    if (hasPermission("users.view")) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    salesTeamApi.listZones().then(setZones).catch(() => undefined);
  }, []);
  // Fetched here rather than left to each tab's own card to populate via
  // onChange - those cards only mount when their own tab is active, so
  // relying on that left offices/levels empty everywhere else
  // (Permissions, Roles & access, Org chart, the People table's own
  // columns) until the user happened to visit that specific tab first.
  useEffect(() => {
    officeApi.listOffices().then(setOffices).catch(() => undefined);
  }, []);
  useEffect(() => {
    levelApi.listLevels().then(setLevels).catch(() => undefined);
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.name, u.email, u.mobile, u.designation, u.employeeCode].some((v) => (v ?? "").toLowerCase().includes(q))
    );
  }, [users, search]);
  const peoplePager = usePagination("people", 20, filteredUsers.length);

  // Creating / editing a person happens on its own full page.
  const openCreate = () => navigate("/sales-force-management/people/new");
  const openEdit = (user: TeamMember) => navigate(`/sales-force-management/people/${user.id}`);

  // Login access toggle. The backend enforces the two real guardrails here
  // (can't disable your own account, can't disable the last active
  // Administrator) so a rejected call surfaces that specific reason.
  const toggleAccess = async (user: TeamMember) => {
    try {
      await userApi.updateUser(user.id, { isActive: !user.isActive });
      message.success(user.isActive ? "Login access disabled" : "Login access enabled");
      load();
    } catch (err) {
      message.error(errorMessageFrom(err, "Failed to update login access"));
    }
  };

  const confirmDisable = (user: TeamMember) =>
    modal.confirm({
      title: `Disable login for ${user.name}?`,
      content: "They won't be able to log in until access is enabled again (an open session ends within 15 minutes).",
      okText: "Disable login",
      okButtonProps: { danger: true },
      onOk: () => toggleAccess(user),
    });

  const TABS: { key: TabKey; label: string; visible: boolean }[] = [
    { key: "people", label: "People", visible: hasPermission("users.view") },
    { key: "offices", label: "Offices", visible: hasPermission("offices.view") },
    { key: "permissions", label: "Permissions", visible: hasPermission("role_permissions.view") },
    { key: "orgChart", label: "Org chart", visible: hasPermission("users.view") },
    { key: "levelsAxes", label: "Levels & axes", visible: hasPermission("levels.view") },
    { key: "rolesAccess", label: "Roles & access", visible: hasPermission("role_permissions.view") },
    { key: "reportingLines", label: "Reporting lines", visible: hasPermission("manager_change_log.view") },
    { key: "approvalBands", label: "Approval bands", visible: hasPermission("approval_bands.view") },
  ];
  const visibleTabs = TABS.filter((t) => t.visible);
  const [activeTab, setActiveTab] = useState<TabKey | null>(null);
  const currentTab = activeTab && visibleTabs.some((t) => t.key === activeTab) ? activeTab : visibleTabs[0]?.key ?? null;
  const canUpdate = hasPermission("users.update");
  const canResetPassword = hasPermission("users.reset_password");

  return (
    <div className="page-fill-height" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ marginBottom: 12, flexShrink: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <Title level={3} style={{ margin: 0, letterSpacing: -0.3, color: appTokens.textPrimary }}>
              Sales force management
            </Title>
            <Text style={{ color: appTokens.textSecondary, fontSize: 13.5 }}>
              Every employee with their position, access and territory, in one place
            </Text>
          </div>
          <Space wrap>
            {hasPermission("users.view") && (
              <Button shape="round" onClick={() => setTestAccessOpen(true)}>
                Test access as...
              </Button>
            )}
            {currentTab === "people" && hasPermission("users.create") && (
              <Button shape="round" type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                Create user
              </Button>
            )}
          </Space>
        </div>

        {/* One row, never two - scrolls sideways on a narrow screen. */}
        {visibleTabs.length > 0 && (
          <div className="sfm-tabs scrollbar-hidden" role="tablist" aria-label="Sales force sections">
            {visibleTabs.map((tab) => {
              const active = currentTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`sfm-tab${active ? " sfm-tab--active" : ""}`}
                  onClick={() => setActiveTab(tab.key)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {currentTab === "people" && (
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 10, flexShrink: 0 }}>
              <Input.Search
                placeholder="Search people"
                title="Search by name, email, mobile, designation or employee code"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  peoplePager.setPage(1);
                }}
                style={{ maxWidth: 420 }}
                allowClear
              />
              <Text type="secondary" style={{ fontSize: 13, whiteSpace: "nowrap" }}>
                {search.trim() ? `${filteredUsers.length} of ${users.length} people` : `${users.length} people`}
              </Text>
            </div>

            <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
              <Table
                className="thin-scroll-table"
                size="small"
                rowKey="id"
                loading={loading}
                dataSource={peoplePager.slice(filteredUsers)}
                pagination={false}
                tableLayout="fixed"
                // Below ~880px the table scrolls sideways instead of
                // squeezing the columns.
                scroll={{ x: 880 }}
                onRow={() => ({ className: "table-row-hover" })}
                columns={[
                  {
                    title: "Employee",
                    key: "employee",
                    width: "32%",
                    render: (_, user) => {
                      const level = levels.find((l) => l.id === user.levelId);
                      const office = offices.find((o) => o.id === user.officeId);
                      const subtitle = [user.designation ?? level?.name ?? roleLabel(user.role), office?.name, user.employeeCode].filter(Boolean).join(" · ");
                      return (
                        <div style={{ display: "flex", gap: 10, alignItems: "center", overflow: "hidden" }}>
                          <Avatar size={30} style={{ background: avatarGradient(user.name), flexShrink: 0, fontSize: 12, fontWeight: 600 }}>
                            {initials(user.name)}
                          </Avatar>
                          <div style={{ minWidth: 0, overflow: "hidden" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              {canUpdate ? (
                                <a
                                  onClick={() => openEdit(user)}
                                  style={{ fontWeight: 600, fontSize: 13, color: appTokens.textPrimary, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}
                                  title={user.name}
                                >
                                  {user.name}
                                </a>
                              ) : (
                                <Text strong style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }} title={user.name}>
                                  {user.name}
                                </Text>
                              )}
                              <Tag
                                style={{
                                  fontSize: 10,
                                  lineHeight: "16px",
                                  padding: "0 6px",
                                  margin: 0,
                                  flexShrink: 0,
                                  border: "none",
                                  background: STATUS_COLORS[user.status]?.bg,
                                  color: STATUS_COLORS[user.status]?.color,
                                }}
                              >
                                {STATUS_OPTIONS.find((s) => s.value === user.status)?.label ?? user.status}
                              </Tag>
                              {/* Whether they can log in at all, not their HR
                                  status - only shown when it's actually off. */}
                              {!user.isActive && (
                                <Tag color="default" style={{ fontSize: 10, lineHeight: "16px", padding: "0 6px", margin: 0, flexShrink: 0 }}>
                                  Login disabled
                                </Tag>
                              )}
                            </div>
                            <Text
                              type="secondary"
                              style={{ fontSize: 11.5, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                              title={subtitle || undefined}
                            >
                              {subtitle || "-"}
                            </Text>
                          </div>
                        </div>
                      );
                    },
                  },
                  {
                    title: "Reports to",
                    dataIndex: "managerId",
                    width: "20%",
                    ellipsis: true,
                    render: (managerId: string | null) => users.find((u) => u.id === managerId)?.name ?? "-",
                  },
                  {
                    title: "Email",
                    dataIndex: "email",
                    width: "26%",
                    ellipsis: true,
                    render: (email: string) => (
                      <Text copyable={{ text: email, tooltips: ["Copy email", "Copied"] }} style={{ fontSize: 13 }}>
                        {email}
                      </Text>
                    ),
                  },
                  {
                    title: "Mobile",
                    dataIndex: "mobile",
                    width: "14%",
                    render: (mobile: string | null) =>
                      mobile ? (
                        <Text copyable={{ text: mobile, tooltips: ["Copy mobile", "Copied"] }} style={{ fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
                          {mobile}
                        </Text>
                      ) : (
                        <Text type="secondary">-</Text>
                      ),
                  },
                  {
                    title: "",
                    key: "action",
                    width: 96,
                    align: "right",
                    render: (_, user) => {
                      const items = [
                        ...(canUpdate
                          ? [
                              user.isActive
                                ? { key: "disable", label: "Disable login", danger: true, onClick: () => confirmDisable(user) }
                                : { key: "enable", label: "Enable login", onClick: () => toggleAccess(user) },
                            ]
                          : []),
                        ...(canResetPassword ? [{ key: "reset", label: "Reset password", onClick: () => setResettingPasswordUser(user) }] : []),
                      ];
                      return (
                        <Space size={2}>
                          {canUpdate && (
                            <Button type="link" size="small" onClick={() => openEdit(user)}>
                              Edit
                            </Button>
                          )}
                          {items.length > 0 && (
                            <Dropdown menu={{ items }} trigger={["click"]} placement="bottomRight">
                              <Button type="text" size="small" icon={<MoreOutlined />} aria-label={`More actions for ${user.name}`} />
                            </Dropdown>
                          )}
                        </Space>
                      );
                    },
                  },
                ]}
              />
            </div>

            {filteredUsers.length > 0 && (
              <div style={{ paddingTop: 12, flexShrink: 0, width: "100%" }}>
                <ListPagination {...peoplePager.props(filteredUsers.length)} />
              </div>
            )}
          </div>
        )}

        {currentTab !== "people" && (
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
            {currentTab === "offices" && <OfficesCard zones={zones} onChange={setOffices} />}
            {currentTab === "permissions" && <PermissionsCard users={users} levels={levels} onLevelsChange={setLevels} />}
            {currentTab === "orgChart" && <OrgChartCard users={users} levels={levels} />}
            {currentTab === "levelsAxes" && <LevelsCard onChange={setLevels} />}
            {currentTab === "rolesAccess" && <RolesAccessCard users={users} levels={levels} onLevelsChange={setLevels} />}
            {currentTab === "reportingLines" && <ReportingLinesCard users={users} onUsersChange={() => load()} />}
            {currentTab === "approvalBands" && <ApprovalBandsCard levels={levels} />}
          </div>
        )}
      </div>

      <TestAccessAsModal open={testAccessOpen} onClose={() => setTestAccessOpen(false)} users={users} />
      <ResetPasswordModal user={resettingPasswordUser} onClose={() => setResettingPasswordUser(null)} />
    </div>
  );
}
