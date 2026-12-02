import { useEffect, useMemo, useRef, useState } from "react";
import { App, Avatar, Button, Input, Table, Tag, Typography } from "antd";
import { DownloadOutlined, SearchOutlined } from "@ant-design/icons";
import * as customerApi from "../api/customer-api";
import * as salesTeamApi from "../api/sales-team-api";
import type { Customer } from "../types/customer";
import type { State } from "../types/sales-team";
import { useHasPermission } from "../hooks/use-permission";
import { avatarGradient, appTokens } from "../utils/design-system";
import { StatsRow } from "../components/StatsRow";
import { ListPagination } from "../components/ListPagination";
import { usePagination } from "../hooks/use-pagination";
import { formatCompactCurrency, initials } from "../utils/lead-format";
import { categoryColor, customerRisk } from "../components/customers/customer-constants";
import { CustomerDetailPanel } from "../components/customers/CustomerDetailPanel";
import { useIsMobile } from "../hooks/use-is-mobile";
import { useLiveRefresh } from "../hooks/use-live-refresh";

const { Title, Text } = Typography;
export default function CustomersPage() {
  const { message } = App.useApp();
  const hasPermission = useHasPermission();
  // Same "md" cut-off AppLayout uses - below it there's no room for the
  // list and detail side by side, so they stack (list first, detail below).
  const isMobile = useIsMobile();
  const detailRef = useRef<HTMLDivElement>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [states, setStates] = useState<State[]>([]);
  const [loading, setLoading] = useState(true);
  const [streamProgress, setStreamProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Same race-guard as OpportunitiesPage's own multi-page load - only the
  // most recently started load's progress callbacks are allowed to touch
  // state, so a stale in-flight fetch can't overwrite newer data.
  const loadTokenRef = useRef(0);

  // quiet = a live update: no loading state, the list is swapped in once
  // it has fully arrived (no shrinking to the first page meanwhile).
  const load = (quiet = false) => {
    const token = ++loadTokenRef.current;
    if (!quiet) {
      setLoading(true);
      setStreamProgress(null);
    }
    customerApi
      .listAllCustomers((loadedSoFar, total) => {
        if (loadTokenRef.current !== token) return;
        if (quiet && loadedSoFar.length < total) return;
        setCustomers(loadedSoFar);
        setSelectedId((current) => current ?? loadedSoFar[0]?.id ?? null);
        setLoading(false);
        setStreamProgress(loadedSoFar.length < total ? { loaded: loadedSoFar.length, total } : null);
      })
      .catch(() => {
        if (loadTokenRef.current === token) message.error("Failed to load customers");
      })
      .finally(() => {
        if (loadTokenRef.current === token) setLoading(false);
      });
  };

  useEffect(() => load(), []);
  // Live: customers (and their orders, invoices, payments) changed by anyone show at once.
  useLiveRefresh(["customers","customer-contacts","customer-addresses","sales-orders","invoices","payments","opportunities","leads"], () => load(true));
  useEffect(() => {
    salesTeamApi.listStates().then(setStates).catch(() => setStates([]));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        (c.companyName ?? "").toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q)
    );
  }, [customers, search]);
  // Paged outside antd Table - an always-visible footer below a bounded,
  // internally-scrolling row area instead of inline with the table rows.
  const pager = usePagination("customers", 20, filtered.length);

  // Real counts/sums from the customers already loaded - "Over credit
  // limit" is an honest arithmetic read (outstanding > limit), same spirit
  // as the rest of this app's "no fabricated figures" stat chips.
  const stats = useMemo(() => {
    const active = customers.filter((c) => c.status === "active").length;
    const overLimit = customers.filter((c) => c.creditLimit > 0 && c.outstandingBalance > c.creditLimit).length;
    const totalOutstanding = customers.reduce((sum, c) => sum + c.outstandingBalance, 0);
    return { total: customers.length, active, overLimit, totalOutstanding };
  }, [customers]);

  // Real CSV of exactly what's on screen (respects the active search) - no
  // server round trip, since the full filtered list is already loaded.
  const handleExport = () => {
    const header = ["Customer", "Company", "Phone", "Category", "Territory", "Salesperson", "Credit limit", "Outstanding balance", "Status"];
    const rows = filtered.map((c) => [
      c.fullName,
      c.companyName ?? "",
      c.phone ?? "",
      c.category ?? "",
      c.territory ?? "",
      c.ownerName ?? "",
      String(c.creditLimit),
      String(c.outstandingBalance),
      c.status,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!hasPermission("customers.view")) {
    return (
      <div>
        <Title level={3}>Customers</Title>
        <Text type="secondary">You do not have permission to view customers.</Text>
      </div>
    );
  }

  return (
    <div className="page-fill-height" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <div>
          <Title level={3} style={{ margin: 0, letterSpacing: -0.3, color: appTokens.textPrimary }}>
            Customers
          </Title>
          <Text style={{ color: appTokens.textSecondary, fontSize: 13.5 }}>
            One address book of every converted lead - ownership, credit, and balance in one place.
          </Text>
        </div>
        <Button icon={<DownloadOutlined />} onClick={handleExport} disabled={filtered.length === 0}>
          Export
        </Button>
      </div>

      {streamProgress && (
        <div
          style={{
            marginBottom: 10,
            padding: "8px 14px",
            borderRadius: appTokens.radius,
            background: appTokens.primarySoft,
            border: `1px solid ${appTokens.border}`,
            display: "flex",
            alignItems: "center",
            gap: 10,
            overflow: "hidden",
            position: "relative",
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: "50%",
              border: `2px solid ${appTokens.primary}`,
              borderTopColor: "transparent",
              flexShrink: 0,
              animation: "customer-stream-spin 0.7s linear infinite",
            }}
          />
          <Text style={{ fontSize: 12.5, color: appTokens.textSecondary, flexShrink: 0 }}>
            Loading the rest of the customers - {streamProgress.loaded.toLocaleString()} of {streamProgress.total.toLocaleString()}
          </Text>
          <div style={{ flex: 1, height: 4, borderRadius: 999, background: appTokens.border, overflow: "hidden", minWidth: 60 }}>
            <div
              style={{
                height: "100%",
                borderRadius: 999,
                background: appTokens.primary,
                width: `${Math.min(100, (streamProgress.loaded / Math.max(1, streamProgress.total)) * 100)}%`,
                transition: "width 0.25s ease-out",
              }}
            />
          </div>
          <style>{"@keyframes customer-stream-spin { to { transform: rotate(360deg); } }"}</style>
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <StatsRow
          stats={[
            { label: "Total customers", value: String(stats.total), subtitle: "converted from leads" },
            { label: "Active", value: String(stats.active), subtitle: "in good standing" },
            { label: "Over credit limit", value: String(stats.overLimit), subtitle: "needs finance review" },
            { label: "Outstanding balance", value: formatCompactCurrency(stats.totalOutstanding), subtitle: "across all customers" },
          ]}
        />
      </div>

      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 14, alignItems: "stretch", flex: 1, minHeight: 0 }}>
        <div
          style={{
            flex: "1 1 50%",
            minWidth: 0,
            border: `1px solid ${appTokens.border}`,
            borderRadius: appTokens.radius,
            background: appTokens.surface,
            boxShadow: appTokens.shadowXs,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ padding: 14, borderBottom: `1px solid ${appTokens.borderLight}`, flexShrink: 0 }}>
            <Input
              placeholder="Search name, company, or phone"
              prefix={<SearchOutlined style={{ color: appTokens.textTertiary }} />}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                pager.setPage(1);
              }}
              allowClear
              style={{ maxWidth: 360 }}
            />
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
            <Table<Customer>
              rowKey="id"
              size="small"
              loading={loading}
              dataSource={pager.slice(filtered)}
              pagination={false}
              tableLayout="fixed"
              // A phone-width list can't fit five fixed-percentage columns -
              // scroll sideways instead of crushing every one of them.
              scroll={isMobile ? { x: 560 } : undefined}
              onRow={(record) => ({
                onClick: () => {
                  setSelectedId(record.id);
                  // Stacked layout: the detail sits below the whole list, so
                  // bring it into view or the tap looks like it did nothing.
                  if (isMobile) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                },
                style: { cursor: "pointer", background: record.id === selectedId ? appTokens.primarySoft : undefined },
              })}
              className="thin-scroll-table table-row-hover"
              locale={{ emptyText: loading ? " " : "No customers yet - converting a lead creates one automatically" }}
              columns={[
                {
                  title: "Customer",
                  key: "customer",
                  width: "34%",
                  render: (_, c) => {
                    // City, state, and the real customer code - city is
                    // either the lead's own store_city (FOFO onboarding) or
                    // the district name as an honest fallback (see
                    // customer-service.ts), never fabricated.
                    const stateName = c.stateId ? states.find((s) => s.id === c.stateId)?.name : undefined;
                    const subtitle = [[c.city, stateName].filter(Boolean).join(", "), c.customerLabel].filter(Boolean).join(" · ");
                    return (
                      <div style={{ display: "flex", gap: 7, alignItems: "center", overflow: "hidden" }}>
                        <Avatar size={24} style={{ background: avatarGradient(c.fullName), fontSize: 10, fontWeight: 600, flexShrink: 0 }}>
                          {initials(c.fullName)}
                        </Avatar>
                        <div style={{ minWidth: 0, overflow: "hidden" }}>
                          <Text
                            strong
                            style={{ color: appTokens.textPrimary, display: "block", fontSize: 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                            title={c.fullName}
                          >
                            {c.fullName}
                          </Text>
                          {subtitle && (
                            <Text type="secondary" style={{ fontSize: 11, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {subtitle}
                            </Text>
                          )}
                        </div>
                      </div>
                    );
                  },
                },
                {
                  title: "Category",
                  key: "category",
                  width: "16%",
                  render: (_, c) =>
                    c.category ? (
                      <Tag color={categoryColor(c.category)} style={{ margin: 0, fontSize: 11 }}>
                        {c.category}
                      </Tag>
                    ) : (
                      <Text type="secondary">—</Text>
                    ),
                },
                {
                  title: "Salesperson",
                  key: "owner",
                  width: "20%",
                  render: (_, c) => (
                    <Text style={{ fontSize: 12.5, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {c.ownerName ?? <Text type="secondary">Unassigned</Text>}
                    </Text>
                  ),
                },
                {
                  title: "Balance due",
                  key: "outstandingBalance",
                  width: "16%",
                  align: "right" as const,
                  render: (_, c) => (
                    <Text strong style={{ fontSize: 12.5, color: c.outstandingBalance > 0 ? appTokens.danger : appTokens.textPrimary }}>
                      {formatCompactCurrency(c.outstandingBalance)}
                    </Text>
                  ),
                },
                {
                  title: "Risk",
                  key: "risk",
                  width: "14%",
                  render: (_, c) => {
                    const risk = customerRisk(c);
                    return risk ? (
                      <Tag color={risk.color} style={{ margin: 0, fontSize: 11 }}>
                        {risk.label}
                      </Tag>
                    ) : null;
                  },
                },
              ]}
            />
          </div>

          {filtered.length > 0 && (
            <div style={{ padding: "12px 14px", flexShrink: 0, borderTop: `1px solid ${appTokens.borderLight}` }}>
              <ListPagination {...pager.props(filtered.length)} />
            </div>
          )}
        </div>

        <div
          ref={detailRef}
          style={{
            flex: "1 1 50%",
            minWidth: isMobile ? 0 : 320,
            scrollMarginTop: 8,
            border: `1px solid ${appTokens.border}`,
            borderRadius: appTokens.radius,
            background: appTokens.surface,
            boxShadow: appTokens.shadowXs,
            overflowY: "auto",
          }}
        >
          <CustomerDetailPanel customerId={selectedId} onChanged={() => load()} />
        </div>
      </div>
    </div>
  );
}
