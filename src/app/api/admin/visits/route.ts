import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { hasDatabase } from "@/lib/db";
import { clearVisits, visitHistory, visitStats } from "@/lib/visits";

/**
 * GET: thống kê + danh sách người xem; GET ?visitor=<id>: lịch sử mở thiệp của một người
 * DELETE: xóa toàn bộ lịch sử truy cập
 */
async function guard(request: NextRequest) {
  return hasDatabase() && (await isAdmin(request));
}

export async function GET(request: NextRequest) {
  if (!(await guard(request))) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const visitor = request.nextUrl.searchParams.get("visitor");
  if (visitor !== null) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(visitor)) return NextResponse.json({ error: "Mã người xem không hợp lệ" }, { status: 400 });
    return NextResponse.json({ visits: await visitHistory(visitor) });
  }
  return NextResponse.json(await visitStats());
}

export async function DELETE(request: NextRequest) {
  if (!(await guard(request))) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  await clearVisits();
  return NextResponse.json(await visitStats());
}
