"use client";

import { useEffect } from "react";
import { useGuest, useSide } from "./WeddingProvider";

const VISITOR_KEY = "wedding_visitor";
const SESSION_KEY = "wedding_visit_sent";

/** Mã ngẫu nhiên giữ trong trình duyệt để đếm số người (không phải số lần mở) */
function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  }
}

/** Ghi một lượt truy cập mỗi tab (tải lại trang không tính thêm) */
export function VisitTracker() {
  const guest = useGuest();
  const side = useSide();

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {}
    const body = JSON.stringify({
      visitorId: visitorId(),
      guestId: guest?.id ?? "",
      side: side ?? "",
      path: location.pathname + location.search,
      referrer: document.referrer,
      screen: `${screen.width}x${screen.height}@${window.devicePixelRatio || 1}`,
      language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    fetch("/api/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  }, [guest, side]);

  return null;
}
