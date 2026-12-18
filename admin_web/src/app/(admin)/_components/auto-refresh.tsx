"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const INTERVAL_MS = 5000;
// Halaman yang isinya formulir panjang: pembaruan otomatis tidak berguna dan berisiko mengganggu isian.
const SKIP = [/^\/akun/, /^\/pengaturan/, /^\/kebijakan/, /^\/unit\/baru/, /^\/unit\/[^/]+\/(edit|tarif)/];

function userIsTyping() {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement) return el.value !== "";
  return el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit"].includes(el.type) && el.value !== "";
}

/** Memuat ulang data halaman admin tiap beberapa detik (polling) selama tab terlihat dan tidak ada isian yang sedang diketik. */
export default function AutoRefresh() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (SKIP.some(pattern => pattern.test(pathname))) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible" && !userIsTyping()) router.refresh();
    }, INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [pathname, router]);

  return null;
}
