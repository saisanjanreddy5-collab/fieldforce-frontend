import { useEffect, useMemo, useState } from "react";
import { Button, Input, Modal, Select, Table, Tag, Typography } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import * as geographyApi from "../../api/geography-api";
import type { Area } from "../../api/geography-api";
import type { PickedArea, PickedCity } from "../../utils/territory-selection";
import { appTokens } from "../../utils/design-system";
import { useDebouncedValue } from "../../hooks/use-debounced-value";

const { Text } = Typography;

const PAGE_SIZE = 50;

const toPicked = (a: Area): PickedArea => ({
  id: a.id,
  name: a.name,
  pincode: a.pincode,
  cityId: a.cityId,
  cityName: a.cityName,
  stateId: a.stateId,
  stateName: a.stateName,
});

// Every area of the picked cities in one big table: search by name or
// pincode, narrow to one city, tick as many as needed across pages, then
// "Add selected". Nothing changes until then - Cancel leaves the form as it
// was.
export function AreaSearchModal({
  open,
  cities,
  selected,
  onApply,
  onClose,
}: {
  open: boolean;
  cities: PickedCity[];
  selected: PickedArea[];
  onApply: (areas: PickedArea[]) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [cityFilter, setCityFilter] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Area[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Ticked areas, kept across pages and searches until Add / Cancel.
  const [draft, setDraft] = useState<Map<string, PickedArea>>(new Map());

  // Fresh start each time it opens: the form's current areas pre-ticked.
  useEffect(() => {
    if (!open) return;
    setDraft(new Map(selected.map((a) => [a.id, a])));
    setSearch("");
    setCityFilter(undefined);
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => setPage(1), [debouncedSearch, cityFilter]);

  const cityIds = useMemo(() => (cityFilter ? [cityFilter] : cities.map((c) => c.id)), [cityFilter, cities]);

  useEffect(() => {
    if (!open || cityIds.length === 0) return;
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    geographyApi
      .searchAreas({ cityIds, search: debouncedSearch, page, limit: PAGE_SIZE, signal: controller.signal })
      .then((r) => {
        setRows(r.areas);
        setTotal(r.total);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setFailed(Boolean(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [open, cityIds, debouncedSearch, page]);

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const cityCount = cities.length;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width="min(1100px, 94vw)"
      centered
      destroyOnHidden
      title={
        <div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>Choose areas</div>
          <Text type="secondary" style={{ fontSize: 12.5, fontWeight: 400 }}>
            Post offices in the {cityCount} cit{cityCount === 1 ? "y" : "ies"} picked - tick every one this person covers
          </Text>
        </div>
      }
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Tag color={draft.size > 0 ? "blue" : "default"} style={{ margin: 0, fontWeight: 600 }}>
              {draft.size} selected
            </Tag>
            {draft.size > 0 && (
              <Button type="link" size="small" style={{ padding: 0 }} onClick={() => setDraft(new Map())}>
                Clear all
              </Button>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="primary" onClick={() => onApply([...draft.values()])}>
              Add selected
            </Button>
          </div>
        </div>
      }
      styles={{ body: { paddingTop: 8 } }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <Input
          autoFocus
          allowClear
          prefix={<SearchOutlined style={{ color: appTokens.textTertiary }} />}
          placeholder="Search area name or pincode"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: "1 1 280px", maxWidth: 420 }}
        />
        <Select
          allowClear
          placeholder={`All ${cityCount} cit${cityCount === 1 ? "y" : "ies"}`}
          value={cityFilter}
          onChange={setCityFilter}
          showSearch={{ optionFilterProp: "label" }}
          style={{ flex: "0 1 280px", minWidth: 200 }}
          options={cities.map((c) => ({ value: c.id, label: `${c.name} · ${c.stateName}` }))}
        />
        <Text type="secondary" style={{ marginLeft: "auto", fontSize: 12.5 }}>
          {loading ? "Loading…" : total === 0 ? "No areas" : `${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()}`}
        </Text>
      </div>

      <Table<Area>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        scroll={{ y: "min(52vh, 520px)" }}
        locale={{ emptyText: failed ? "Couldn't load areas - try again" : debouncedSearch ? `No area matches “${debouncedSearch}”` : "No areas" }}
        rowSelection={{
          preserveSelectedRowKeys: true,
          selectedRowKeys: [...draft.keys()],
          onSelect: (record, checked) =>
            setDraft((prev) => {
              const next = new Map(prev);
              if (checked) next.set(record.id, toPicked(record));
              else next.delete(record.id);
              return next;
            }),
          onSelectAll: (checked, _selected, changeRows) =>
            setDraft((prev) => {
              const next = new Map(prev);
              for (const r of changeRows) {
                if (checked) next.set(r.id, toPicked(r));
                else next.delete(r.id);
              }
              return next;
            }),
        }}
        onRow={(record) => ({
          onClick: () =>
            setDraft((prev) => {
              const next = new Map(prev);
              if (next.has(record.id)) next.delete(record.id);
              else next.set(record.id, toPicked(record));
              return next;
            }),
          style: { cursor: "pointer" },
        })}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total,
          showSizeChanger: false,
          size: "small",
          onChange: setPage,
        }}
        columns={[
          { title: "Area", dataIndex: "name", render: (name: string) => <Text strong>{name}</Text> },
          { title: "City", dataIndex: "cityName", width: "28%" },
          { title: "State", dataIndex: "stateName", width: "22%" },
          {
            title: "Pincode",
            dataIndex: "pincode",
            width: 110,
            render: (pin: string | null) => <span style={{ fontVariantNumeric: "tabular-nums", letterSpacing: 0.3 }}>{pin ?? "-"}</span>,
          },
        ]}
      />
    </Modal>
  );
}
