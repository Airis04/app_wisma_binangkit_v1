import { createHash } from "node:crypto";
import { midtransFinishUrl } from "@/lib/midtrans";

const styles = `
  :root { color-scheme: light; font: 100%/1.55 system-ui, sans-serif; color: #142c44; background: #f6f5f1; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: clamp(24px, 8vh, 72px) 16px; }
  main { max-width: 460px; margin: auto; padding: clamp(20px, 6vw, 32px); background: #fff; border: 1px solid #deded6; border-radius: 16px; }
  h1 { margin: 0; font-size: 1.55rem; line-height: 1.25; text-wrap: balance; }
  p { margin: 12px 0 0; }
  .action { display: block; margin-top: 24px; padding: 13px 16px; border-radius: 8px; background: #142c44; color: #fff; font-weight: 650; text-align: center; text-decoration: none; }
  .action:hover { background: #223e58; }
  .action:focus-visible { outline: 3px solid #806321; outline-offset: 3px; }
  .help { margin-top: 24px; padding-top: 4px; border-top: 1px solid #deded6; color: #455569; font-size: 0.9375rem; }
  .fallback-message { display: none; }
  .help:target .fallback-message { display: block; }
`;

function returnPage(finishUrl: string | null) {
  const fallback = finishUrl ? encodeURIComponent(`${finishUrl}#cara-kembali`) : null;
  const appIntent = fallback
    ? `intent://payment/return#Intent;scheme=wismabinangkit;package=com.example.tamu_mobile;S.browser_fallback_url=${fallback};end`
    : null;
  const action = appIntent
    ? `<a class="action" href="${appIntent}">Buka aplikasi Wisma Binangkit</a>`
    : '';
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Kembali ke Wisma Binangkit</title>
  <style>${styles}</style>
</head>
<body>
  <main>
    <h1>Periksa pembayaran di aplikasi</h1>
    <p>Status pesanan akan diperbarui saat Anda kembali.</p>
    ${action}
    <div class="help" id="cara-kembali">
      <p class="fallback-message"><strong>Aplikasi belum terbuka.</strong> Gunakan APK terbaru agar tombol bisa membuka aplikasi.</p>
      <p>${appIntent ? 'Jika tombol tidak membuka aplikasi, pilih' : 'Untuk kembali, pilih'} <strong>Wisma Binangkit</strong> dari <strong>Aplikasi terbaru</strong> di Android.</p>
      <p>Jika status masih menunggu, pilih <strong>Periksa status pembayaran</strong> di aplikasi.</p>
    </div>
  </main>
</body>
</html>`;
}
const styleHash = createHash("sha256").update(styles).digest("base64");

export async function GET() {
  // Query redirect bukan bukti pembayaran; tidak ada mutasi/status dari browser.
  return new Response(returnPage(midtransFinishUrl()), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": `default-src 'none'; style-src 'sha256-${styleHash}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" },
  });
}
