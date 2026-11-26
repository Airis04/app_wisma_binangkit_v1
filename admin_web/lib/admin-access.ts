import { auth } from "@/auth";
import prisma from "./prisma";

export async function isCurrentAdmin() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") return false;
  const user = await prisma.user.findUnique({ where: { id_user: session.user.id_user }, select: { role: true } });
  return user?.role === "admin";
}
