import { db } from "./db";
import { clean } from "./store";

/**
 * Lượt mở thiệp: mỗi lần khách mở trang (một tab) ghi một dòng vào bảng `visits`.
 * Để bảng riêng (không nằm trong wedding_data) vì số dòng tăng liên tục.
 * Bảng tự tạo khi cần; backup full database đã tự gồm cả bảng này.
 */
export const VISITS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS visits (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  visitor_id text NOT NULL,
  guest_id text,
  side text,
  path text,
  referrer text,
  ip text,
  user_agent text,
  device text,
  os text,
  browser text,
  screen text,
  language text,
  timezone text
);
CREATE INDEX IF NOT EXISTS visits_at_idx ON visits (at DESC);`;

const ready = globalThis as unknown as { __weddingVisitsTable?: Promise<unknown> };

function ensureTable() {
  ready.__weddingVisitsTable ??= db()
    .query(VISITS_TABLE_SQL)
    .catch((error) => {
      ready.__weddingVisitsTable = undefined;
      throw error;
    });
  return ready.__weddingVisitsTable;
}

export type DeviceInfo = { device: string; os: string; browser: string };

/** Đọc User-Agent đủ để biết loại máy, hệ điều hành, trình duyệt (không cần thư viện) */
export function parseUserAgent(ua: string): DeviceInfo {
  const match = (re: RegExp) => ua.match(re)?.[1]?.replace(/_/g, ".");

  let os = "Khác";
  if (/iPhone|iPad|iPod/.test(ua)) os = `iOS ${match(/OS (\d+[_.]\d+)/) ?? ""}`.trim();
  else if (/Android/.test(ua)) os = `Android ${match(/Android (\d+(?:\.\d+)?)/) ?? ""}`.trim();
  else if (/Windows NT/.test(ua)) os = "Windows";
  else if (/Mac OS X/.test(ua)) os = "macOS";
  else if (/CrOS/.test(ua)) os = "ChromeOS";
  else if (/Linux/.test(ua)) os = "Linux";

  let browser = "Khác";
  if (/Zalo/i.test(ua)) browser = "Zalo";
  else if (/FBAN|FBAV|FB_IAB/.test(ua)) browser = "Facebook";
  else if (/Messenger/i.test(ua)) browser = "Messenger";
  else if (/Instagram/.test(ua)) browser = "Instagram";
  else if (/TikTok|musical_ly/i.test(ua)) browser = "TikTok";
  else if (/CocCoc|coc_coc/i.test(ua)) browser = "Cốc Cốc";
  else if (/Edg\//.test(ua)) browser = "Edge";
  else if (/SamsungBrowser/.test(ua)) browser = "Samsung Internet";
  else if (/OPR\/|Opera/.test(ua)) browser = "Opera";
  else if (/Firefox|FxiOS/.test(ua)) browser = "Firefox";
  else if (/CriOS|Chrome\//.test(ua)) browser = "Chrome";
  else if (/Safari\//.test(ua)) browser = "Safari";

  let device = "Máy tính";
  if (/bot|crawler|spider|facebookexternalhit|Zalo.*Bot|preview/i.test(ua)) device = "Bot";
  else if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = "Máy tính bảng";
  else if (/Mobi|iPhone|iPod|Android/.test(ua)) device = "Điện thoại";

  // Tên máy Android thường nằm trong ngoặc: "(Linux; Android 14; SM-S918B)"
  const model = /Android/.test(ua) ? match(/Android [^;)]*; ([^;)]+?)(?: Build|\))/) : undefined;
  if (model && !/^(K|wv)$/.test(model)) device = `${device} · ${model}`;
  else if (/iPhone/.test(ua)) device = `${device} · iPhone`;

  return { device, os, browser };
}

/** IP thật của khách khi server chạy sau reverse proxy */
export function clientIp(headers: Headers) {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return clean(forwarded || headers.get("x-real-ip") || "", 64);
}

export type VisitInput = {
  visitorId: string;
  guestId: string;
  side: string;
  path: string;
  referrer: string;
  screen: string;
  language: string;
  timezone: string;
  ip: string;
  userAgent: string;
};

export async function recordVisit(v: VisitInput) {
  await ensureTable();
  const info = parseUserAgent(v.userAgent);
  await db().query(
    `INSERT INTO visits (visitor_id, guest_id, side, path, referrer, ip, user_agent, device, os, browser, screen, language, timezone)
     VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), $4, NULLIF($5, ''), $6, $7, $8, $9, $10, $11, $12, $13)`,
    [v.visitorId, v.guestId, v.side, v.path, v.referrer, v.ip, v.userAgent, info.device, info.os, info.browser, v.screen, v.language, v.timezone],
  );
}

export type Visit = {
  id: string;
  at: string;
  visitorId: string;
  guestId: string | null;
  side: string | null;
  path: string;
  referrer: string | null;
  ip: string;
  userAgent: string;
  device: string;
  os: string;
  browser: string;
  screen: string;
  language: string;
  timezone: string;
};

type Count = { label: string; count: number };

export type VisitStats = {
  total: number;
  visitors: number;
  today: number;
  todayVisitors: number;
  guestsOpened: number;
  daily: { day: string; visits: number; visitors: number }[];
  devices: Count[];
  os: Count[];
  browsers: Count[];
  recent: Visit[];
};

const RECENT_LIMIT = 1000;
const VN = "Asia/Ho_Chi_Minh";

export async function visitStats(): Promise<VisitStats> {
  await ensureTable();
  const pool = db();
  const group = (column: string) =>
    pool
      .query<{ label: string; count: string }>(
        `SELECT coalesce(${column}, 'Khác') AS label, count(*) AS count FROM visits GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
      )
      .then(({ rows }) => rows.map((r) => ({ label: r.label, count: Number(r.count) })));

  const [totals, daily, devices, os, browsers, recent] = await Promise.all([
    pool.query(
      `SELECT count(*) AS total,
              count(DISTINCT visitor_id) AS visitors,
              count(*) FILTER (WHERE (at AT TIME ZONE '${VN}')::date = (now() AT TIME ZONE '${VN}')::date) AS today,
              count(DISTINCT visitor_id) FILTER (WHERE (at AT TIME ZONE '${VN}')::date = (now() AT TIME ZONE '${VN}')::date) AS today_visitors,
              count(DISTINCT guest_id) AS guests_opened
       FROM visits`,
    ),
    pool.query(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day, count(v.id) AS visits, count(DISTINCT v.visitor_id) AS visitors
       FROM generate_series((now() AT TIME ZONE '${VN}')::date - 29, (now() AT TIME ZONE '${VN}')::date, interval '1 day') d
       LEFT JOIN visits v ON (v.at AT TIME ZONE '${VN}')::date = d::date
       GROUP BY d ORDER BY d`,
    ),
    // gộp theo loại máy (bỏ phần tên máy sau dấu ·)
    group(`split_part(device, ' · ', 1)`),
    group("split_part(os, ' ', 1)"),
    group("browser"),
    pool.query(
      `SELECT id::text, at, visitor_id AS "visitorId", guest_id AS "guestId", side, path, referrer, ip,
              user_agent AS "userAgent", device, os, browser, screen, language, timezone
       FROM visits ORDER BY at DESC LIMIT ${RECENT_LIMIT}`,
    ),
  ]);

  const t = totals.rows[0];
  return {
    total: Number(t.total),
    visitors: Number(t.visitors),
    today: Number(t.today),
    todayVisitors: Number(t.today_visitors),
    guestsOpened: Number(t.guests_opened),
    daily: daily.rows.map((r) => ({ day: r.day, visits: Number(r.visits), visitors: Number(r.visitors) })),
    devices,
    os,
    browsers,
    recent: recent.rows.map((r) => ({ ...r, at: new Date(r.at).toISOString() })),
  };
}

export async function clearVisits() {
  await ensureTable();
  await db().query("TRUNCATE visits RESTART IDENTITY");
}
