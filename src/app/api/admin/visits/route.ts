import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth";
import { hasDatabase } from "@/lib/db";
import { clearVisits, visitStats } from "@/lib/visits";

/** GET: thống kê lượt truy cập + danh sách gần nhất; DELETE: xóa toàn bộ lịch sử truy cập */
async function guard(request: NextRequest) {
  return hasDatabase() && (await isAdmin(request));
}

export async function GET(request: NextRequest) {
  if (!(await guard(request))) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  return NextResponse.json(await visitStats());
}

export async function DELETE(request: NextRequest) {
  if (!(await guard(request))) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  await clearVisits();
  return NextResponse.json(await visitStats());
}
