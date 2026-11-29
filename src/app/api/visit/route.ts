import { NextResponse, type NextRequest } from "next/server";
import { hasDatabase } from "@/lib/db";
import { isGuestId } from "@/lib/guest";
import { clean } from "@/lib/store";
import { clientIp, recordVisit } from "@/lib/visits";

/** Thiệp gọi một lần mỗi tab khi khách mở trang; lỗi thì bỏ qua, không ảnh hưởng khách */
export async function POST(request: NextRequest) {
  if (!hasDatabase()) return new NextResponse(null, { status: 204 });
  const body = await request.json().catch(() => null);
  const visitorId = clean(body?.visitorId, 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(visitorId)) return NextResponse.json({ error: "visitorId không hợp lệ" }, { status: 400 });

  try {
    await recordVisit({
      visitorId,
      guestId: isGuestId(body?.guestId) ? body.guestId : "",
      side: clean(body?.side, 20),
      path: clean(body?.path, 300),
      referrer: clean(body?.referrer, 300),
      screen: clean(body?.screen, 40),
      language: clean(body?.language, 40),
      timezone: clean(body?.timezone, 60),
      ip: clientIp(request.headers),
      userAgent: clean(request.headers.get("user-agent"), 500),
    });
  } catch (error) {
    console.error("[visits] record failed", error);
  }
  return new NextResponse(null, { status: 204 });
}
