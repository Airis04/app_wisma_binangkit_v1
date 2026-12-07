import prisma from "@/lib/prisma";
import { activityProfiles } from "@/lib/activity-profiles";

export async function noticeInbox(recipient: string, before?: bigint) {
  const [rows, unread] = await Promise.all([
    prisma.userNotice.findMany({ where: { recipient_id: recipient, ...(before ? { id: { lt: before } } : {}) },
      orderBy: { id: "desc" }, take: 50 }),
    prisma.userNotice.count({ where: { recipient_id: recipient, read_at: null } }),
  ]);
  const jobs = rows.length ? await prisma.outboxJob.findMany({
    where: { id: { in: rows.map(row => row.job_id) }, kind: "NOTICE" },
    select: { id: true, payload: true },
  }) : [];
  const senders = new Map(jobs.map(job => {
    const payload = job.payload;
    const id = payload && typeof payload === "object" && !Array.isArray(payload) ? payload.senderId : null;
    return [job.id, typeof id === "string" ? id.trim() : null];
  }));
  const profiles = await activityProfiles([...senders.values()]);
  return { unread, rows: rows.map(({ id, job_id, title, reservation_id, admin_path, read_at, created_at }) => {
    const senderId = senders.get(job_id);
    const profile = senderId ? profiles.get(senderId) : null;
    const sender = profile
      ? { ...profile, kind: senderId === recipient.trim() ? "SELF" as const : profile.kind }
      : { name: "Sistem Wisma Binangkit", avatar: null, kind: "SYSTEM" as const };
    return { id: id.toString(), title, reservation_id, admin_path, read_at, created_at, sender };
  }) };
}

export function markNoticeRead(recipient: string, id: bigint) {
  return prisma.userNotice.updateMany({ where: { id, recipient_id: recipient, read_at: null }, data: { read_at: new Date() } });
}
