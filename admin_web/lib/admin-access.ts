import { auth } from "@/auth";
import prisma from "./prisma";

export async function currentAdminId() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") return null;
  const user = await prisma.user.findUnique({ where: { id_user: session.user.id_user }, select: { role: true } });
  return user?.role === "admin" ? session.user.id_user : null;
}

export async function isCurrentAdmin() {
  return (await currentAdminId()) !== null;
}
