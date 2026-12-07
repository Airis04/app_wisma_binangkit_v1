import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { z } from "zod";

const tidyText = z.string().max(120).trim().regex(/^[^\p{Cc}\p{Cf}]+$/u).transform(value => value.replace(/\s+/g, " "));
export const refundDestinationSchema = z.object({
  bank_name: tidyText.pipe(z.string().min(2).max(60)),
  account_holder: tidyText.pipe(z.string().min(2).max(100)),
  account_number: z.string().max(48).transform(value => value.replace(/[\s-]/g, "")).pipe(z.string().regex(/^[0-9]{6,24}$/)),
}).strict();

export type RefundDestination = z.infer<typeof refundDestinationSchema>;

function destinationKey(source: "configured" | "auth") {
  const secret = source === "configured"
    ? process.env.REFUND_DESTINATION_KEY?.trim()
    : process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim() || process.env.MOBILE_JWT_SECRET?.trim();
  if (!secret) throw new Error("Refund encryption key unavailable.");
  return Buffer.from(hkdfSync("sha256", secret, "", "wisma/refund-destination/v1", 32));
}

export function sealRefundDestination(id: string, destination: RefundDestination) {
  const source = process.env.REFUND_DESTINATION_KEY?.trim() ? "configured" : "auth";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", destinationKey(source), iv);
  cipher.setAAD(Buffer.from(id, "utf8"));
  const data = Buffer.concat([cipher.update(JSON.stringify(destination), "utf8"), cipher.final()]);
  const encrypted = [iv, cipher.getAuthTag(), data].map(value => value.toString("base64url"));
  return ["v1", source, ...encrypted].join(".");
}

export function openRefundDestination(id: string, encrypted: string): RefundDestination {
  const [version, source, iv, tag, data, extra] = encrypted.split(".");
  if (version !== "v1" || (source !== "configured" && source !== "auth") || !iv || !tag || !data || extra !== undefined) {
    throw new Error("Refund destination format invalid.");
  }
  const decipher = createDecipheriv("aes-256-gcm", destinationKey(source), Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(id, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  const decoded = Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]);
  return refundDestinationSchema.parse(JSON.parse(decoded.toString("utf8")));
}
