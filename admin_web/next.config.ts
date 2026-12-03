import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

// Hanya alamat IPv4 privat yang dimiliki mesin ini; bukan wildcard jaringan.
const localDevHosts = [...new Set(Object.values(networkInterfaces())
  .flatMap((addresses) => addresses ?? [])
  .filter(({ family, internal, address }) => family === "IPv4" && !internal &&
    (address.startsWith("10.") || address.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[01])\./.test(address)))
  .map(({ address }) => address))];

const nextConfig: NextConfig = {
  distDir: process.env.WISMA_TEST_DIST_DIR ?? ".next",
  typescript: { tsconfigPath: process.env.WISMA_TEST_TSCONFIG ?? "tsconfig.json" },
  allowedDevOrigins: localDevHosts,
  async headers() {
    // strict-origin tetap menyembunyikan path/query, tetapi mempertahankan Origin
    // pada POST form native agar pemeriksaan CSRF Server Actions tetap bekerja.
    return [{ source: "/login/:path*", headers: [{ key: "Referrer-Policy", value: "strict-origin" }] }];
  },
  outputFileTracingExcludes: { "/*": ["./private/**/*", "./public/uploads/payments/**/*", "./.env", "./.env.*"] },
  images: { localPatterns: [{ pathname: "/uploads/units/**" }, { pathname: "/uploads/profiles/**" }] },
  experimental: {
    serverActions: {
      bodySizeLimit: "55mb",
    },
  },
};

export default nextConfig;
