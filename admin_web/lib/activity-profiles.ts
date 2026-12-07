import prisma from "@/lib/prisma";

export async function activityProfiles(ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  const users = unique.length ? await prisma.user.findMany({
    where: { id_user: { in: unique }, role: { in: ["admin", "tamu"] } },
    select: { id_user: true, nama_lengkap: true, foto_profil: true, role: true },
  }) : [];
  return new Map(users.map(user => [user.id_user.trim(), {
    name: user.nama_lengkap,
    avatar: user.foto_profil && /^\/uploads\/profiles\/[\w-]+\.(?:webp|png|jpe?g)$/i.test(user.foto_profil) ? user.foto_profil : null,
    kind: user.role === "admin" ? "ADMIN" as const : "GUEST" as const,
  }]));
}

