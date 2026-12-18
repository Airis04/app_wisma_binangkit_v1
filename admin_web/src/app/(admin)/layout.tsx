import { Bell } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import prisma from "@/lib/prisma";
import AdminSidebar, { AdminMobileNavigation } from "./_components/admin-sidebar";
import UserMenu from "./_components/user-menu";
import LockBodyScroll from "./_components/lock-body-scroll";
import AutoRefresh from "./_components/auto-refresh";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const [currentUser, unread] = await Promise.all([prisma.user.findUnique({
    where: { id_user: session.user.id_user },
    select: {
      nama_lengkap: true,
      email: true,
      foto_profil: true,
    },
  }), prisma.userNotice.count({ where: { recipient_id: session.user.id_user, read_at: null } })]);

  return (
    <div className="fixed inset-0 flex w-full overflow-hidden bg-[#F9FAFB]">
      <LockBodyScroll />
      <AutoRefresh />
      <AdminSidebar />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-gray-200 bg-white px-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <AdminMobileNavigation />
            <p className="min-w-0 text-sm font-bold text-gray-900 sm:text-lg">Manajemen Wisma Binangkit</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/notifikasi" aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
              className="relative grid size-11 shrink-0 place-items-center rounded-lg text-blue-950 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-800">
              <Bell aria-hidden className="size-5" />
              {unread > 0 && <span aria-hidden className="absolute top-0 right-0 grid min-h-5 min-w-5 place-items-center rounded-full bg-[#1E3A8A] px-1 text-[0.625rem] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}
            </Link>
            <UserMenu
              namaLengkap={currentUser?.nama_lengkap ?? session.user.nama_lengkap}
              email={currentUser?.email ?? session.user.email ?? ""}
              fotoProfil={currentUser?.foto_profil ?? null}
            />
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto bg-[#F9FAFB] p-3 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
