"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { App, Button, Card, Col, Empty, Flex, Input, Progress, Row, Space, Spin, Statistic, Table, Tag, Tooltip, Typography } from "antd";
import type { TableColumnsType } from "antd";
import { DeleteOutlined, DesktopOutlined, MobileOutlined, ReloadOutlined, RobotOutlined, SearchOutlined, TabletOutlined } from "@ant-design/icons";
import { SIDE_LABEL } from "@/config/wedding";
import { inviteeOf, type Guest } from "@/lib/guest";
import type { Visit, VisitStats } from "@/lib/visits";
import { Section, callApi, errorText, normalize, tablePagination, useMobile, vnTime } from "./ui";

const { Text } = Typography;

const deviceIcon = (device: string) => {
  if (device.startsWith("Điện thoại")) return <MobileOutlined />;
  if (device.startsWith("Máy tính bảng")) return <TabletOutlined />;
  if (device.startsWith("Bot")) return <RobotOutlined />;
  return <DesktopOutlined />;
};

const referrerHost = (ref: string | null) => {
  if (!ref) return "";
  try {
    return new URL(ref).host;
  } catch {
    return ref;
  }
};

/** Biểu đồ cột 30 ngày gần nhất (không cần thư viện biểu đồ) */
function DailyChart({ daily }: { daily: VisitStats["daily"] }) {
  const max = Math.max(1, ...daily.map((d) => d.visits));
  return (
    <div>
      <div className="flex h-40 items-end gap-[3px]">
        {daily.map((d) => (
          <Tooltip key={d.day} title={`${d.day.slice(8, 10)}/${d.day.slice(5, 7)}: ${d.visits} lượt · ${d.visitors} người`}>
            <div className="flex h-full flex-1 flex-col justify-end">
              <div
                className="w-full rounded-t bg-wine/80 transition-colors hover:bg-wine"
                style={{ height: `${(d.visits / max) * 100}%`, minHeight: d.visits ? 3 : 1, opacity: d.visits ? 1 : 0.2 }}
              />
            </div>
          </Tooltip>
        ))}
      </div>
      <Flex justify="space-between" style={{ marginTop: 6 }}>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {daily[0] && `${daily[0].day.slice(8, 10)}/${daily[0].day.slice(5, 7)}`}
        </Text>
        <Text type="secondary" style={{ fontSize: 12 }}>
          Hôm nay
        </Text>
      </Flex>
    </div>
  );
}

function Breakdown({ title, items, total }: { title: string; items: { label: string; count: number }[]; total: number }) {
  return (
    <Card size="small" title={title} style={{ height: "100%" }}>
      {items.length ? (
        <Space orientation="vertical" style={{ width: "100%" }} size={6}>
          {items.map((item) => (
            <div key={item.label}>
              <Flex justify="space-between">
                <Text>{item.label}</Text>
                <Text type="secondary">{item.count}</Text>
              </Flex>
              <Progress percent={Math.round((item.count / Math.max(1, total)) * 100)} size="small" showInfo={false} strokeColor="#6e2838" />
            </div>
          ))}
        </Space>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
      )}
    </Card>
  );
}

export function VisitManager({ guests, onUnauthorized }: { guests: Guest[]; onUnauthorized: () => void }) {
  const { message, modal } = App.useApp();
  const [stats, setStats] = useState<VisitStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const guestById = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);
  const mobile = useMobile();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/visits", { cache: "no-store" });
      if (res.status === 401) return onUnauthorized();
      if (!res.ok) throw new Error("Không tải được thống kê truy cập");
      setStats(await res.json());
    } catch (error) {
      message.error(errorText(error, "Không kết nối được tới server"));
    } finally {
      setLoading(false);
    }
  }, [message, onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const clearAll = () =>
    modal.confirm({
      title: "Xóa toàn bộ lịch sử truy cập?",
      content: "Mọi lượt truy cập đã ghi sẽ bị xóa, không hoàn tác được (trừ khi khôi phục từ backup).",
      okText: "Xóa hết",
      okButtonProps: { danger: true },
      cancelText: "Hủy",
      onOk: async () => {
        try {
          const next = await callApi<VisitStats>("/api/admin/visits", "DELETE", {}, onUnauthorized);
          if (next) {
            setStats(next);
            message.success("Đã xóa lịch sử truy cập");
          }
        } catch (error) {
          message.error(errorText(error));
        }
      },
    });

  const guestLabel = (v: Visit) => (v.guestId ? (guestById.has(v.guestId) ? inviteeOf(guestById.get(v.guestId)) : `Link ${v.guestId} (đã xóa)`) : "");

  const q = normalize(query.trim());
  const visible = !stats
    ? []
    : q
      ? stats.recent.filter((v) => normalize(`${guestLabel(v)} ${v.device} ${v.os} ${v.browser} ${v.ip} ${v.referrer ?? ""} ${v.userAgent}`).includes(q))
      : stats.recent;

  const filtersOf = (key: "browser" | "os") =>
    [...new Set(stats?.recent.map((v) => v[key]) ?? [])].sort().map((value) => ({ text: value, value }));

  const columns: TableColumnsType<Visit> = [
    {
      title: "Thời gian",
      key: "at",
      width: 170,
      sorter: (a, b) => a.at.localeCompare(b.at),
      render: (_, v) => <Text type="secondary">{vnTime(v.at)}</Text>,
    },
    {
      title: "Khách",
      key: "guest",
      width: 220,
      filters: [
        { text: "Link mời riêng", value: "guest" },
        { text: "Link chung", value: "public" },
      ],
      onFilter: (value, v) => (value === "guest" ? !!v.guestId : !v.guestId),
      render: (_, v) => (
        <>
          {v.guestId ? <Text strong>{guestLabel(v)}</Text> : <Text type="secondary">Link chung</Text>}
          {v.side && (
            <Text type="secondary" style={{ display: "block", fontSize: 12 }}>
              {SIDE_LABEL[v.side as keyof typeof SIDE_LABEL] ?? v.side}
            </Text>
          )}
        </>
      ),
    },
    {
      title: "Thiết bị",
      key: "device",
      width: 220,
      filters: ["Điện thoại", "Máy tính bảng", "Máy tính", "Bot"].map((value) => ({ text: value, value })),
      onFilter: (value, v) => v.device.startsWith(String(value)),
      render: (_, v) => (
        <Tooltip title={v.userAgent}>
          <div>
            <Space size={6}>
              {deviceIcon(v.device)}
              <span>{v.device}</span>
            </Space>
            <Text type="secondary" style={{ display: "block", fontSize: 12 }}>
              {v.screen}
            </Text>
          </div>
        </Tooltip>
      ),
    },
    { title: "Hệ điều hành", dataIndex: "os", width: 130, filters: filtersOf("os"), onFilter: (value, v) => v.os === value },
    { title: "Trình duyệt / App", dataIndex: "browser", width: 140, filters: filtersOf("browser"), onFilter: (value, v) => v.browser === value },
    { title: "IP", dataIndex: "ip", width: 140, render: (ip: string) => <Text copyable={!!ip}>{ip}</Text> },
    { title: "Nguồn", key: "referrer", width: 160, render: (_, v) => <Text type="secondary">{referrerHost(v.referrer) || "Trực tiếp"}</Text> },
    {
      title: "Ngôn ngữ / Múi giờ",
      key: "locale",
      width: 170,
      render: (_, v) => (
        <Text type="secondary">
          {v.language}
          {v.timezone && ` · ${v.timezone}`}
        </Text>
      ),
    },
    {
      title: "Người xem",
      key: "visitor",
      width: 110,
      render: (_, v) => (
        <Tooltip title="Mã ngẫu nhiên của trình duyệt, cùng mã là cùng một người">
          <Tag style={{ fontFamily: "monospace" }}>{v.visitorId.slice(0, 8)}</Tag>
        </Tooltip>
      ),
    },
  ];

  /** Điện thoại: một cột, mọi thông tin xếp chồng trong một ô */
  const mobileColumns: TableColumnsType<Visit> = [
    {
      title: "Lượt truy cập",
      key: "visit",
      render: (_, v) => (
        <Space orientation="vertical" size={2} style={{ width: "100%" }}>
          <Flex justify="space-between" gap={8} wrap>
            {v.guestId ? <Text strong>{guestLabel(v)}</Text> : <Text type="secondary">Link chung</Text>}
            <Text type="secondary" style={{ fontSize: 12 }}>
              {vnTime(v.at)}
            </Text>
          </Flex>
          <Space size={6} wrap>
            {deviceIcon(v.device)}
            <span>{v.device}</span>
            <Text type="secondary">
              · {v.os} · {v.browser}
            </Text>
          </Space>
          <Text type="secondary" style={{ fontSize: 12, wordBreak: "break-all" }}>
            {[v.ip, referrerHost(v.referrer) || "Trực tiếp", v.screen, v.language].filter(Boolean).join(" · ")}
          </Text>
        </Space>
      ),
    },
  ];

  if (!stats) {
    return (
      <Flex justify="center" style={{ padding: 64 }}>
        <Spin size="large" />
      </Flex>
    );
  }

  const deviceTotal = stats.devices.reduce((s, d) => s + d.count, 0);

  return (
    <Space orientation="vertical" size="large" style={{ width: "100%" }}>
      <Section
        title="Lượt truy cập"
        extra={
          <Space>
            <Tooltip title={mobile ? "Làm mới" : undefined}>
              <Button icon={<ReloadOutlined />} loading={loading} onClick={load} aria-label="Làm mới">
                {!mobile && "Làm mới"}
              </Button>
            </Tooltip>
            <Tooltip title={mobile ? "Xóa lịch sử" : undefined}>
              <Button danger icon={<DeleteOutlined />} onClick={clearAll} disabled={!stats.total} aria-label="Xóa lịch sử">
                {!mobile && "Xóa lịch sử"}
              </Button>
            </Tooltip>
          </Space>
        }
      >
        <Space orientation="vertical" size="large" style={{ width: "100%" }}>
          <Row gutter={[16, 16]}>
            <Col xs={12} md={6}>
              <Statistic title="Tổng lượt mở thiệp" value={stats.total} />
            </Col>
            <Col xs={12} md={6}>
              <Statistic title="Số người xem" value={stats.visitors} />
            </Col>
            <Col xs={12} md={6}>
              <Statistic title="Hôm nay" value={stats.today} suffix={<Text type="secondary" style={{ fontSize: 14 }}>lượt · {stats.todayVisitors} người</Text>} />
            </Col>
            <Col xs={12} md={6}>
              <Statistic title="Link mời riêng đã mở" value={stats.guestsOpened} suffix={<Text type="secondary" style={{ fontSize: 14 }}>/ {guests.length}</Text>} />
            </Col>
          </Row>
          <Card size="small" title="30 ngày gần nhất">
            <DailyChart daily={stats.daily} />
          </Card>
          <Row gutter={[16, 16]}>
            <Col xs={24} md={8}>
              <Breakdown title="Loại thiết bị" items={stats.devices} total={deviceTotal} />
            </Col>
            <Col xs={24} md={8}>
              <Breakdown title="Hệ điều hành" items={stats.os} total={deviceTotal} />
            </Col>
            <Col xs={24} md={8}>
              <Breakdown title="Trình duyệt / App" items={stats.browsers} total={deviceTotal} />
            </Col>
          </Row>
        </Space>
      </Section>

      <Section title={`Chi tiết (${stats.recent.length < stats.total ? `${stats.recent.length} gần nhất / ${stats.total}` : stats.total})`}>
        <Space orientation="vertical" size="middle" style={{ width: "100%" }}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Tìm theo tên khách, thiết bị, IP, nguồn..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ maxWidth: 420 }}
          />
          <Table<Visit>
            rowKey="id"
            size="middle"
            columns={mobile ? mobileColumns : columns}
            dataSource={visible}
            scroll={mobile ? undefined : { x: "max-content" }}
            pagination={tablePagination}
            locale={{ emptyText: "Chưa có lượt truy cập nào." }}
          />
        </Space>
      </Section>
    </Space>
  );
}
